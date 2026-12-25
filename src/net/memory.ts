import {
  buildInviteUrl,
  makeRoomId,
  type LinkState,
  type NetTransport,
  type Role,
  type WireMessage,
} from './protocol';

export interface MemoryPairOptions {
  latencyMs?: number;
  jitterMs?: number;
  dropRate?: number;
  seed?: number;
}

export interface MemoryPair {
  host: NetTransport;
  guest: NetTransport;
  connect(): void;
  dropPeer(who: Role): void;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class MemoryEndpoint implements NetTransport {
  readonly role: Role;
  readonly roomId: string;
  readonly inviteUrl: string | null;

  private _state: LinkState;
  private _rttMs = 0;

  private readonly msgListeners = new Set<(msg: WireMessage) => void>();
  private readonly stateListeners = new Set<(state: LinkState, reason?: string) => void>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reliableQueue: Array<{ deliverAt: number; msg: WireMessage; target: MemoryEndpoint }> = [];
  private reliableTimer: ReturnType<typeof setTimeout> | null = null;
  private nextReliableAt = 0;
  private closed = false;

  peer: MemoryEndpoint | null = null;

  private readonly latencyMs: number;
  private readonly jitterMs: number;
  private readonly dropRate: number;
  private readonly rng: () => number;

  constructor(
    role: Role,
    roomId: string,
    latencyMs: number,
    jitterMs: number,
    dropRate: number,
    rng: () => number,
  ) {
    this.role = role;
    this.roomId = roomId;
    this.inviteUrl = role === 'host' ? buildInviteUrl(roomId) : null;
    this._state = role === 'host' ? 'waiting' : 'connecting';
    this.latencyMs = latencyMs;
    this.jitterMs = jitterMs;
    this.dropRate = dropRate;
    this.rng = rng;
  }

  get state(): LinkState {
    return this._state;
  }

  get rttMs(): number {
    return this._rttMs;
  }

  setState(next: LinkState, reason?: string): void {
    if (this._state === next) return;
    this._state = next;
    if (next === 'connected') {
      this.startPing();
    } else if (next === 'disconnected' || next === 'error') {
      this.clearTimers();
    }
    for (const fn of this.stateListeners) fn(next, reason);
  }

  sendReliable(msg: WireMessage): void {
    if (this.closed || this._state !== 'connected' || !this.peer || this.peer._state !== 'connected') {
      return;
    }
    const copy = structuredClone(msg);
    const delay = this.sampleDelay();
    if (this.latencyMs === 0 && this.jitterMs === 0) {
      this.peer.receive(copy);
      return;
    }
    const now = Date.now();
    const deliverAt = Math.max(now + delay, this.nextReliableAt);
    this.nextReliableAt = deliverAt;
    this.reliableQueue.push({ deliverAt, msg: copy, target: this.peer });
    this.scheduleReliableFlush();
  }

  private scheduleReliableFlush(): void {
    if (this.reliableTimer !== null || !this.reliableQueue.length) return;
    const wait = Math.max(0, this.reliableQueue[0].deliverAt - Date.now());
    this.reliableTimer = setTimeout(() => {
      this.reliableTimer = null;
      const now = Date.now();
      while (this.reliableQueue.length && this.reliableQueue[0].deliverAt <= now) {
        const item = this.reliableQueue.shift()!;
        item.target.receive(item.msg);
      }
      this.scheduleReliableFlush();
    }, wait);
  }

  sendUnreliable(msg: WireMessage): void {
    if (this.closed || this._state !== 'connected' || !this.peer || this.peer._state !== 'connected') {
      return;
    }
    if (this.dropRate > 0 && this.rng() < this.dropRate) {
      return;
    }
    const copy = structuredClone(msg);
    const delay = this.sampleDelay();
    if (this.latencyMs === 0 && this.jitterMs === 0) {
      this.peer.receive(copy);
      return;
    }
    const target = this.peer;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      target.receive(copy);
    }, delay);
    this.timers.add(timer);
  }

  onMessage(fn: (msg: WireMessage) => void): () => void {
    this.msgListeners.add(fn);
    return () => this.msgListeners.delete(fn);
  }

  onState(fn: (state: LinkState, reason?: string) => void): () => void {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimers();
    const other = this.peer;
    if (other && !other.closed && other._state === 'connected') {
      other.setState('disconnected', 'closed');
    }
    this.setState('disconnected', 'closed');
    this.msgListeners.clear();
    this.stateListeners.clear();
  }

  drop(reason: string): void {
    this.clearTimers();
    this.setState('disconnected', reason);
  }

  private sampleDelay(): number {
    if (this.latencyMs === 0 && this.jitterMs === 0) return 0;
    const jitter = this.jitterMs > 0 ? (this.rng() * 2 - 1) * this.jitterMs : 0;
    return Math.max(0, Math.round(this.latencyMs + jitter));
  }

  private startPing(): void {
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    if (this.latencyMs > 0 || this.jitterMs > 0) {
      const initial = setTimeout(() => {
        this.timers.delete(initial);
        if (!this.closed && this._state === 'connected') {
          this.sendReliable({ type: 'ping', at: Date.now() });
        }
      }, 0);
      this.timers.add(initial);
    } else {
      this._rttMs = 0;
    }
    this.pingTimer = setInterval(() => {
      if (this.closed || this._state !== 'connected') return;
      this.sendReliable({ type: 'ping', at: Date.now() });
    }, 2_000);
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reliableTimer !== null) {
      clearTimeout(this.reliableTimer);
      this.reliableTimer = null;
    }
    this.reliableQueue = [];
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  private receive(msg: WireMessage): void {
    if (this.closed || this._state !== 'connected') return;

    if (msg.type === 'ping') {
      this.sendReliable({ type: 'pong', at: msg.at });
      return;
    }
    if (msg.type === 'pong') {
      this._rttMs = Math.max(0, Math.round(Date.now() - msg.at));
      return;
    }
    if (msg.type === 'leave') {
      for (const fn of this.msgListeners) fn(msg);
      const other = this.peer;
      this.setState('disconnected', 'leave');
      if (other && other._state === 'connected') other.setState('disconnected', 'leave');
      return;
    }

    for (const fn of this.msgListeners) fn(msg);
  }
}

/** Creates an in-memory host/guest transport pair for deterministic tests. */
export function createMemoryPair(
  roomId = makeRoomId(),
  opts: MemoryPairOptions = {},
): MemoryPair {
  const latencyMs = opts.latencyMs ?? 0;
  const jitterMs = opts.jitterMs ?? 0;
  const dropRate = opts.dropRate ?? 0;
  const rng = makeRng(opts.seed ?? 0x51ae2026);

  const host = new MemoryEndpoint('host', roomId, latencyMs, jitterMs, dropRate, rng);
  const guest = new MemoryEndpoint('guest', roomId, latencyMs, jitterMs, dropRate, rng);
  host.peer = guest;
  guest.peer = host;

  return {
    host,
    guest,
    connect() {
      host.setState('connected');
      guest.setState('connected');
    },
    dropPeer(who: Role) {
      if (who === 'host') {
        host.drop('dropped');
        guest.drop('peer-dropped');
      } else {
        guest.drop('dropped');
        host.drop('peer-dropped');
      }
    },
  };
}
