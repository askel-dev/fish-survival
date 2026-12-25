import { createLocalSignal } from './local-signal';
import { createMqttSignal, type SignalChannel, type SignalEnvelope } from './mqtt-signal';
import {
  buildInviteUrl,
  makeRoomId,
  sanitizeRoomId,
  type LinkState,
  type NetTransport,
  type Role,
  type WireMessage,
} from './protocol';

export interface WebRtcOptions {
  mode?: 'auto' | 'local' | 'mqtt';
  brokers?: readonly string[];
  iceServers?: RTCIceServer[];
  timeoutMs?: number;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
];

const DEFAULT_TIMEOUT_MS = 15_000;
const HELLO_INTERVAL_MS = 1_200;
const PING_INTERVAL_MS = 2_000;
const SILENCE_TIMEOUT_MS = 7_000;
const MAX_BUFFERED_BYTES = 65_536;
const MAX_SEEN_MIDS = 512;

function makeId(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function resolveMode(opt?: 'auto' | 'local' | 'mqtt'): 'auto' | 'local' | 'mqtt' {
  if (opt) return opt;
  if (typeof location !== 'undefined') {
    const param = new URLSearchParams(location.search).get('signal');
    if (param === 'local') return 'local';
    if (param === 'mqtt') return 'mqtt';
  }
  return 'auto';
}

export class WebRtcTransport implements NetTransport {
  readonly role: Role;
  readonly roomId: string;
  readonly inviteUrl: string | null;

  private _state: LinkState;
  private _rttMs = 0;

  private readonly peerId = makeId();
  private readonly iceServers: RTCIceServer[];
  private readonly timeoutMs: number;
  private readonly signalers: SignalChannel[] = [];
  private readonly signalUnsubs: Array<() => void> = [];
  private readonly seenMids = new Set<string>();
  private readonly msgListeners = new Set<(msg: WireMessage) => void>();
  private readonly stateListeners = new Set<(state: LinkState, reason?: string) => void>();

  private pc: RTCPeerConnection | null = null;
  private rel: RTCDataChannel | null = null;
  private fast: RTCDataChannel | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private activePeerId: string | null = null;
  private offerApplied = false;

  private helloTimer: ReturnType<typeof setInterval> | null = null;
  private timeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastHeardAt = 0;
  private closed = false;

  constructor(role: Role, roomId: string, opts: WebRtcOptions = {}) {
    this.role = role;
    this.roomId = roomId;
    this.inviteUrl = role === 'host' ? buildInviteUrl(roomId) : null;
    this._state = role === 'host' ? 'waiting' : 'connecting';
    this.iceServers = opts.iceServers ?? DEFAULT_ICE_SERVERS;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const mode = resolveMode(opts.mode);
    if (mode === 'local' || mode === 'auto') {
      this.attachSignaler(createLocalSignal(roomId, role));
    }
    if (mode === 'mqtt' || mode === 'auto') {
      this.attachSignaler(createMqttSignal(roomId, role, opts.brokers));
    }

    if (role === 'guest') {
      this.startGuestHandshake();
    }
  }

  get state(): LinkState {
    return this._state;
  }

  get rttMs(): number {
    return this._rttMs;
  }

  sendReliable(msg: WireMessage): void {
    if (this.closed || !this.rel || this.rel.readyState !== 'open') return;
    try {
      this.rel.send(JSON.stringify(msg));
    } catch {
      // Ignore send errors on closing channel.
    }
  }

  sendUnreliable(msg: WireMessage): void {
    if (this.closed) return;
    if (this.fast && this.fast.readyState === 'open' && this.fast.bufferedAmount <= MAX_BUFFERED_BYTES) {
      try {
        this.fast.send(JSON.stringify(msg));
      } catch {
        // Drop silently on transient send error.
      }
      return;
    }
    if (this.rel && this.rel.readyState === 'open' && this.rel.bufferedAmount <= MAX_BUFFERED_BYTES) {
      try {
        this.rel.send(JSON.stringify(msg));
      } catch {
        // Drop silently on transient send error.
      }
    }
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
    this.closeSignalers();
    this.closePeer();
    this.msgListeners.clear();
    this.stateListeners.clear();
  }

  private setState(next: LinkState, reason?: string): void {
    if (this._state === next) return;
    this._state = next;
    for (const fn of this.stateListeners) fn(next, reason);
  }

  private attachSignaler(channel: SignalChannel): void {
    this.signalers.push(channel);
    this.signalUnsubs.push(channel.onMessage(env => this.handleSignal(env)));
  }

  private sendSignal(kind: SignalEnvelope['kind'], peerId: string, data?: unknown): void {
    if (this.closed) return;
    const envelope: SignalEnvelope = {
      mid: makeId(),
      from: this.role,
      peerId,
      kind,
      ...(data !== undefined ? { data } : {}),
    };
    for (const s of this.signalers) s.send(envelope);
  }

  private closeSignalers(): void {
    for (const unsub of this.signalUnsubs) unsub();
    this.signalUnsubs.length = 0;
    for (const s of this.signalers) s.close();
    this.signalers.length = 0;
  }

  private clearTimers(): void {
    if (this.helloTimer !== null) {
      clearInterval(this.helloTimer);
      this.helloTimer = null;
    }
    if (this.timeoutTimer !== null) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private closePeer(): void {
    if (this.fast) {
      try {
        this.fast.close();
      } catch {}
      this.fast = null;
    }
    if (this.rel) {
      try {
        this.rel.close();
      } catch {}
      this.rel = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {}
      this.pc = null;
    }
  }

  private fail(reason: string): void {
    if (this.closed) return;
    this.clearTimers();
    this.closeSignalers();
    this.closePeer();
    this.setState('error', reason);
  }

  private disconnect(reason: string): void {
    if (this.closed || this._state === 'disconnected') return;
    this.clearTimers();
    this.closeSignalers();
    this.closePeer();
    this.setState('disconnected', reason);
  }

  private startGuestHandshake(): void {
    this.sendSignal('hello', this.peerId);
    this.helloTimer = setInterval(() => {
      if (this.closed || this.offerApplied || this._state !== 'connecting') {
        if (this.helloTimer !== null) {
          clearInterval(this.helloTimer);
          this.helloTimer = null;
        }
        return;
      }
      this.sendSignal('hello', this.peerId);
    }, HELLO_INTERVAL_MS);

    this.timeoutTimer = setTimeout(() => {
      if (!this.closed && this._state === 'connecting') {
        this.fail('timeout');
      }
    }, this.timeoutMs);
  }

  private recordMid(mid: string): boolean {
    if (this.seenMids.has(mid)) return false;
    if (this.seenMids.size >= MAX_SEEN_MIDS) {
      const oldest = this.seenMids.values().next().value;
      if (oldest !== undefined) this.seenMids.delete(oldest);
    }
    this.seenMids.add(mid);
    return true;
  }

  private ensurePeerConnection(targetPeerId: string): RTCPeerConnection {
    if (this.pc) return this.pc;

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;

    pc.onicecandidate = event => {
      if (this.closed || !event.candidate) return;
      const cand =
        typeof event.candidate.toJSON === 'function' ? event.candidate.toJSON() : event.candidate;
      this.sendSignal('ice', targetPeerId, cand);
    };

    pc.oniceconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.iceConnectionState === 'failed') {
        if (this._state === 'connected') {
          this.disconnect('ice-failed');
        } else if (this._state === 'connecting' || this._state === 'waiting') {
          this.disconnect('ice-failed');
        }
      }
    };

    pc.ondatachannel = event => {
      if (this.closed) return;
      this.bindChannel(event.channel);
    };

    return pc;
  }

  private bindChannel(channel: RTCDataChannel): void {
    if (channel.label === 'rel') {
      this.rel = channel;
      channel.onopen = () => {
        if (this.closed) return;
        this.lastHeardAt = Date.now();
        if (this.helloTimer !== null) {
          clearInterval(this.helloTimer);
          this.helloTimer = null;
        }
        if (this.timeoutTimer !== null) {
          clearTimeout(this.timeoutTimer);
          this.timeoutTimer = null;
        }
        this.closeSignalers();
        this.setState('connected');
        this.startKeepAlive();
      };
      channel.onclose = () => {
        if (this.closed) return;
        if (this._state === 'connected') {
          this.disconnect('closed');
        }
      };
      channel.onmessage = event => this.handleDataMessage(event.data);
    } else if (channel.label === 'fast') {
      this.fast = channel;
      channel.onmessage = event => this.handleDataMessage(event.data);
    }
  }

  private startKeepAlive(): void {
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    this.sendReliable({ type: 'ping', at: Date.now() });
    this.pingTimer = setInterval(() => {
      if (this.closed || this._state !== 'connected') return;
      if (Date.now() - this.lastHeardAt > SILENCE_TIMEOUT_MS) {
        this.disconnect('timeout');
        return;
      }
      this.sendReliable({ type: 'ping', at: Date.now() });
    }, PING_INTERVAL_MS);
  }

  private handleDataMessage(raw: unknown): void {
    if (this.closed || typeof raw !== 'string') return;
    this.lastHeardAt = Date.now();

    let msg: WireMessage;
    try {
      msg = JSON.parse(raw) as WireMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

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
      this.disconnect('leave');
      return;
    }

    for (const fn of this.msgListeners) fn(msg);
  }

  private async flushPendingIce(pc: RTCPeerConnection): Promise<void> {
    if (this.pendingIce.length === 0) return;
    const queued = this.pendingIce.splice(0);
    for (const cand of queued) {
      if (this.closed) return;
      try {
        await pc.addIceCandidate(cand);
      } catch {
        // Ignore stale or invalid ICE candidates.
      }
    }
  }

  private handleSignal(env: SignalEnvelope): void {
    if (this.closed || env.from === this.role) return;
    if (!this.recordMid(env.mid)) return;

    if (this.role === 'host') {
      void this.handleHostSignal(env);
    } else {
      void this.handleGuestSignal(env);
    }
  }

  private async handleHostSignal(env: SignalEnvelope): Promise<void> {
    if (env.kind === 'hello') {
      if (this.activePeerId !== null && this.activePeerId !== env.peerId) {
        this.sendSignal('full', env.peerId);
        return;
      }

      if (this.activePeerId === env.peerId && this.pc) {
        // Retry hello from same peer before answer arrived: re-send existing offer.
        if (this.pc.localDescription && this.pc.signalingState === 'have-local-offer') {
          this.sendSignal('offer', this.peerId, this.pc.localDescription.toJSON());
        }
        return;
      }

      this.activePeerId = env.peerId;
      this.setState('connecting');

      const pc = this.ensurePeerConnection(this.peerId);
      const rel = pc.createDataChannel('rel', { ordered: true });
      const fast = pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 });
      this.bindChannel(rel);
      this.bindChannel(fast);

      try {
        const offer = await pc.createOffer();
        if (this.closed) return;
        await pc.setLocalDescription(offer);
        if (this.closed || !pc.localDescription) return;
        this.sendSignal('offer', this.peerId, pc.localDescription.toJSON());
      } catch {
        this.fail('offer-failed');
      }
      return;
    }

    if (env.kind === 'answer' && env.data) {
      if (!this.pc || this.pc.signalingState !== 'have-local-offer') return;
      try {
        await this.pc.setRemoteDescription(env.data as RTCSessionDescriptionInit);
        if (this.closed) return;
        await this.flushPendingIce(this.pc);
      } catch {
        this.fail('answer-failed');
      }
      return;
    }

    if (env.kind === 'ice' && env.data) {
      const candidate = env.data as RTCIceCandidateInit;
      if (this.pc && this.pc.remoteDescription) {
        try {
          await this.pc.addIceCandidate(candidate);
        } catch {
          // Ignore invalid candidate.
        }
      } else {
        this.pendingIce.push(candidate);
      }
    }
  }

  private async handleGuestSignal(env: SignalEnvelope): Promise<void> {
    if (env.kind === 'full') {
      if (this._state === 'connecting' && (env.peerId === this.peerId || !env.peerId)) {
        this.fail('full');
      }
      return;
    }

    if (env.kind === 'offer' && env.data) {
      if (this.offerApplied) return;
      this.offerApplied = true;
      if (this.helloTimer !== null) {
        clearInterval(this.helloTimer);
        this.helloTimer = null;
      }

      const pc = this.ensurePeerConnection(this.peerId);
      try {
        await pc.setRemoteDescription(env.data as RTCSessionDescriptionInit);
        if (this.closed) return;
        await this.flushPendingIce(pc);
        if (this.closed) return;
        const answer = await pc.createAnswer();
        if (this.closed) return;
        await pc.setLocalDescription(answer);
        if (this.closed || !pc.localDescription) return;
        this.sendSignal('answer', this.peerId, pc.localDescription.toJSON());
      } catch {
        this.fail('answer-failed');
      }
      return;
    }

    if (env.kind === 'ice' && env.data) {
      const candidate = env.data as RTCIceCandidateInit;
      if (this.pc && this.pc.remoteDescription) {
        try {
          await this.pc.addIceCandidate(candidate);
        } catch {
          // Ignore invalid candidate.
        }
      } else {
        this.pendingIce.push(candidate);
      }
    }
  }
}

/** Creates a host WebRTC room and immediately enters `'waiting'` with a shareable invite URL. */
export function createWebRtcRoom(roomId?: string, opts?: WebRtcOptions): NetTransport {
  const clean = sanitizeRoomId(roomId) ?? makeRoomId();
  return new WebRtcTransport('host', clean, opts);
}

/** Joins an existing host WebRTC room as guest. */
export function joinWebRtcRoom(roomId: string, opts?: WebRtcOptions): NetTransport {
  const clean = sanitizeRoomId(roomId) ?? roomId.trim().toUpperCase();
  return new WebRtcTransport('guest', clean, opts);
}
