import type { DuelEvent, Match } from '../duel';
import { clamp } from '../grid';
import type { Steering } from '../player';
import type { Choice } from '../rivalry';
import {
  PROTOCOL_VERSION,
  type LinkState,
  type NetTransport,
  type OnlineLobbyPlayer,
  type FishSnap,
  type RemoteDevice,
  type WireMessage,
} from './protocol';

export type ConnectionQuality = 'good' | 'weak' | 'lost';
export type MatchStartMsg = Extract<WireMessage, { type: 'match-start' }>;
export type PhaseMsg = Extract<WireMessage, { type: 'phase' }>;
export type PauseMsg = Extract<WireMessage, { type: 'pause' }>;
export type RivalrySyncMsg = Extract<WireMessage, { type: 'rivalry-sync' }>;
type RivalryActMsg = Extract<WireMessage, { type: 'rivalry-act' }>;
type StateMsg = Extract<WireMessage, { type: 'state' }>;
export type LobbyEvent = 'join' | 'ready' | 'no' | 'swim' | 'back';

const INPUT_INTERVAL = 1 / 60;
const STATE_INTERVAL = 1 / 30;
const SHOAL_INTERVAL = 1 / 20;
const WEAK_RTT_MS = 200;
const WEAK_SILENCE_MS = 650;

const clockNow = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const clonePlayers = (list: readonly OnlineLobbyPlayer[]): OnlineLobbyPlayer[] =>
  list.map(p => ({ ...p, device: { ...p.device } }));

export class OnlineSession {
  players: OnlineLobbyPlayer[] = [];

  private localDevice: RemoteDevice;
  private readonly unsubs: Array<() => void> = [];
  private readonly lobbyListeners = new Set<(what: LobbyEvent) => void>();
  private closed = false;

  private connectedAt = 0;
  private lastPacketAt = 0;
  private peerLeftFlag = false;
  private filmSkipFlag = false;

  private inputSeq = 0;
  private lastRemoteInputSeq = 0;
  private inputAccum = 0;
  private lastSentFast = false;
  private pendingCancel = false;
  private latestRemoteInput: Steering = { x: 0, y: 0, fast: false };
  private remoteCancel = false;

  private eventsSeq = 0;
  private lastEventsSeq = 0;
  private stateSeq = 0;
  private lastStateSeq = 0;
  private stateAccum = 0;
  private shoalAccum = 0;
  private statePacketCount = 0;
  private pendingState: StateMsg | null = null;
  private pendingShoals: readonly FishSnap[] | undefined;

  private readonly eventQueue: DuelEvent[] = [];
  private readonly matchStartQueue: MatchStartMsg[] = [];
  private readonly phaseQueue: PhaseMsg[] = [];
  private readonly pauseQueue: PauseMsg[] = [];
  private readonly rivalrySyncQueue: RivalrySyncMsg[] = [];
  private readonly rivalryActQueue: RivalryActMsg[] = [];
  private readonly meetReadyQueue: Array<'fish' | 'hunter'> = [];

  constructor(readonly transport: NetTransport, initialDevice: RemoteDevice) {
    this.localDevice = { ...initialDevice };
    if (transport.role === 'host') {
      this.players = [{ n: 1, side: 0, ready: false, device: { ...initialDevice } }];
    }
    this.unsubs.push(
      transport.onMessage(msg => this.handleMessage(msg)),
      transport.onState(state => this.handleState(state)),
    );
    if (transport.state === 'connected') this.handleState('connected');
  }

  get quality(): ConnectionQuality {
    const s = this.transport.state;
    if (s === 'disconnected' || s === 'error') return 'lost';
    if (s === 'connected') {
      const silent = this.lastPacketAt > 0 && clockNow() - this.lastPacketAt > WEAK_SILENCE_MS;
      if (this.transport.rttMs > WEAK_RTT_MS || silent) return 'weak';
    }
    return 'good';
  }

  get lobbyStart(): { fish: 1 | 2; hunter: 1 | 2 } | null {
    const hunter = this.players.find(p => p.side === -1);
    const fish = this.players.find(p => p.side === 1);
    return hunter?.ready && fish?.ready ? { fish: fish.n, hunter: hunter.n } : null;
  }

  onLobbyEvent(fn: (what: LobbyEvent) => void): () => void {
    this.lobbyListeners.add(fn);
    return () => this.lobbyListeners.delete(fn);
  }

  setLocalDevice(device: RemoteDevice): void {
    if (device.kind === this.localDevice.kind && device.brand === this.localDevice.brand) return;
    this.localDevice = { ...device };
    const localN: 1 | 2 = this.transport.role === 'host' ? 1 : 2;
    if (this.players.some(p => p.n === localN)) {
      this.players = this.players.map(p => (p.n === localN ? { ...p, device: { ...device } } : p));
    }
    if (this.transport.state !== 'connected') return;
    if (this.transport.role === 'host') {
      this.broadcastLobby();
    } else {
      this.transport.sendReliable({ type: 'lobby-device', device: { ...device } });
    }
  }

  actLocal(what: 'left' | 'right' | 'go' | 'back'): LobbyEvent | null {
    if (this.transport.role === 'host') return this.applyLobbyAct(1, what);
    if (this.transport.state === 'connected') {
      this.transport.sendReliable({ type: 'lobby-act', what });
    }
    return null;
  }

  resetLobbyAfterMatch(): void {
    if (this.transport.role !== 'host') return;
    this.players = this.players.map(p => ({ ...p, ready: false }));
    this.broadcastLobby();
  }

  sendInput(input: Steering & { cancel?: boolean }, dt: number): void {
    if (this.transport.role !== 'guest' || this.transport.state !== 'connected') return;
    if (input.cancel) this.pendingCancel = true;
    const fastChanged = input.fast !== this.lastSentFast;
    const cancelEdge = this.pendingCancel;
    this.inputAccum += dt;
    if (!fastChanged && !cancelEdge && this.inputAccum < INPUT_INTERVAL - 1e-4) return;
    this.transport.sendUnreliable({
      type: 'input',
      seq: ++this.inputSeq,
      x: r3(input.x),
      y: r3(input.y),
      fast: input.fast,
      cancel: this.pendingCancel,
    });
    this.lastSentFast = input.fast;
    this.pendingCancel = false;
    this.inputAccum = 0;
  }

  remoteInput(): Steering & { cancel: boolean } {
    const cancel = this.remoteCancel;
    this.remoteCancel = false;
    return { ...this.latestRemoteInput, cancel };
  }

  publishEvents(events: readonly DuelEvent[]): void {
    if (this.transport.role !== 'host' || !events.length || this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'events', seq: ++this.eventsSeq, events });
  }

  publishState(phase: 'meet' | 'play' | 'over', since: number, match: Match, dt: number, force = false): void {
    if (this.transport.role !== 'host' || this.transport.state !== 'connected') return;
    this.stateAccum += dt;
    this.shoalAccum += dt;
    if (!force && this.stateAccum < STATE_INTERVAL - 1e-4) return;
    const includeShoals = force || this.statePacketCount % 2 === 0 || this.shoalAccum >= SHOAL_INTERVAL - 1e-4;
    this.stateAccum = this.stateAccum >= STATE_INTERVAL ? this.stateAccum - STATE_INTERVAL : 0;
    if (includeShoals) this.shoalAccum = 0;
    this.statePacketCount++;
    const msg: StateMsg = {
      type: 'state',
      seq: ++this.stateSeq,
      phase,
      since,
      match: match.captureState(includeShoals),
    };
    if (force) this.transport.sendReliable(msg);
    else this.transport.sendUnreliable(msg);
  }

  stepGuest(match: Match, dt: number): { phase: 'meet' | 'play' | 'over'; since: number } | null {
    if (this.pendingState) {
      const s = this.pendingState;
      this.pendingState = null;
      const shoals = s.match.duel.shoals ?? this.pendingShoals;
      this.pendingShoals = undefined;
      const snap = shoals && !s.match.duel.shoals
        ? { ...s.match, duel: { ...s.match.duel, shoals } }
        : s.match;
      match.applyState(snap, 0.65, false);
      return { phase: s.phase, since: s.since };
    }
    match.duel.stepRemote(dt);
    return null;
  }

  sendMatchStart(msg: Omit<MatchStartMsg, 'type'>): void {
    if (this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'match-start', ...msg });
  }

  sendPhase(msg: Omit<PhaseMsg, 'type'>): void {
    if (this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'phase', ...msg });
  }

  sendFilmSkip(): void {
    if (this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'film-skip' });
  }

  sendMeetReady(side: 'fish' | 'hunter'): void {
    if (this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'meet-ready', side });
  }

  sendPause(paused: boolean): void {
    if (this.transport.state !== 'connected') return;
    const by: 1 | 2 = this.transport.role === 'host' ? 1 : 2;
    this.transport.sendReliable({ type: 'pause', paused, by });
  }

  sendRivalryAct(action: 'push' | 'vote' | 'hurry', extra?: { x?: number; y?: number; choice?: Choice }): void {
    if (this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'rivalry-act', action, ...extra });
  }

  sendRivalrySync(msg: Omit<RivalrySyncMsg, 'type'>): void {
    if (this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'rivalry-sync', ...msg });
  }

  sendLeave(): void {
    if (this.closed || this.transport.state !== 'connected') return;
    this.transport.sendReliable({ type: 'leave' });
  }

  drainEvents(): DuelEvent[] {
    return this.eventQueue.splice(0);
  }

  drainMatchStarts(): MatchStartMsg[] {
    return this.matchStartQueue.splice(0);
  }

  drainPhases(): PhaseMsg[] {
    return this.phaseQueue.splice(0);
  }

  drainPauses(): PauseMsg[] {
    return this.pauseQueue.splice(0);
  }

  drainRivalrySyncs(): RivalrySyncMsg[] {
    return this.rivalrySyncQueue.splice(0);
  }

  drainRivalryActs(): Array<Extract<WireMessage, { type: 'rivalry-act' }>> {
    return this.rivalryActQueue.splice(0);
  }

  drainMeetReady(): Array<'fish' | 'hunter'> {
    return this.meetReadyQueue.splice(0);
  }

  consumeFilmSkip(): boolean {
    const was = this.filmSkipFlag;
    this.filmSkipFlag = false;
    return was;
  }

  consumePeerLeft(): boolean {
    const was = this.peerLeftFlag;
    this.peerLeftFlag = false;
    return was;
  }

  close(): void {
    if (this.closed) return;
    this.sendLeave();
    this.closed = true;
    for (const unsub of this.unsubs.splice(0)) unsub();
    this.lobbyListeners.clear();
    this.transport.close();
  }

  private handleState(state: LinkState): void {
    if (state === 'connected') {
      const now = clockNow();
      this.connectedAt = now;
      this.lastPacketAt = now;
      if (this.transport.role === 'guest') {
        this.transport.sendReliable({
          type: 'hello',
          v: PROTOCOL_VERSION,
          device: { ...this.localDevice },
        });
      }
      return;
    }
    if ((state === 'disconnected' || state === 'error') && !this.closed && this.connectedAt > 0) {
      this.peerLeftFlag = true;
    }
  }

  private handleMessage(msg: WireMessage): void {
    this.lastPacketAt = clockNow();
    switch (msg.type) {
      case 'hello': {
        if (this.transport.role !== 'host') return;
        const p1 = this.players.find(p => p.n === 1) ?? { n: 1 as const, side: 0 as const, ready: false, device: { ...this.localDevice } };
        const p2: OnlineLobbyPlayer = { n: 2, side: 0, ready: false, device: { ...msg.device } };
        this.players = [p1, p2];
        this.emitLobby('join');
        this.transport.sendReliable({
          type: 'welcome',
          v: PROTOCOL_VERSION,
          hostDevice: { ...this.localDevice },
          players: clonePlayers(this.players),
        });
        return;
      }
      case 'welcome': {
        if (this.transport.role !== 'guest') return;
        const prev = this.players;
        this.players = clonePlayers(msg.players);
        if (!prev.some(p => p.n === 2) && this.players.some(p => p.n === 2)) this.emitLobby('join');
        return;
      }
      case 'lobby-act': {
        if (this.transport.role !== 'host') return;
        this.applyLobbyAct(2, msg.what);
        return;
      }
      case 'lobby-device': {
        if (this.transport.role !== 'host') return;
        if (!this.players.some(p => p.n === 2)) return;
        this.players = this.players.map(p => (p.n === 2 ? { ...p, device: { ...msg.device } } : p));
        this.broadcastLobby();
        return;
      }
      case 'lobby-state': {
        if (this.transport.role !== 'guest') return;
        const prev = this.players;
        this.players = clonePlayers(msg.players);
        this.diffLobbyEvents(prev, this.players);
        return;
      }
      case 'input': {
        if (this.transport.role !== 'host' || msg.seq <= this.lastRemoteInputSeq) return;
        this.lastRemoteInputSeq = msg.seq;
        this.latestRemoteInput = { x: msg.x, y: msg.y, fast: msg.fast };
        if (msg.cancel) this.remoteCancel = true;
        return;
      }
      case 'events': {
        if (this.transport.role !== 'guest' || msg.seq <= this.lastEventsSeq) return;
        this.lastEventsSeq = msg.seq;
        this.eventQueue.push(...msg.events);
        return;
      }
      case 'state': {
        if (this.transport.role !== 'guest' || msg.seq <= this.lastStateSeq) return;
        this.lastStateSeq = msg.seq;
        if (msg.match.duel.shoals) this.pendingShoals = msg.match.duel.shoals;
        this.pendingState = msg;
        return;
      }
      case 'match-start':
        this.matchStartQueue.push(msg);
        return;
      case 'phase':
        this.phaseQueue.push(msg);
        return;
      case 'film-skip':
        this.filmSkipFlag = true;
        return;
      case 'meet-ready':
        this.meetReadyQueue.push(msg.side);
        return;
      case 'pause':
        this.pauseQueue.push(msg);
        return;
      case 'rivalry-act':
        this.rivalryActQueue.push(msg);
        return;
      case 'rivalry-sync':
        this.rivalrySyncQueue.push(msg);
        return;
      case 'leave':
        this.peerLeftFlag = true;
        return;
      case 'ping':
      case 'pong':
        return;
    }
  }

  private applyLobbyAct(n: 1 | 2, what: 'left' | 'right' | 'go' | 'back'): LobbyEvent | null {
    if (this.lobbyStart) return null;
    const me = this.players.find(p => p.n === n);
    if (!me) return null;
    if (what === 'back') {
      if (me.ready) {
        this.players = this.players.map(p => (p.n === n ? { ...p, ready: false } : p));
      } else if (me.side) {
        this.players = this.players.map(p => (p.n === n ? { ...p, side: 0 } : p));
      } else {
        return null;
      }
      this.broadcastLobby();
      this.emitLobby('back');
      return 'back';
    }
    if (what === 'go') {
      if (!me.side) {
        this.emitLobby('no');
        return 'no';
      }
      const ready = !me.ready;
      this.players = this.players.map(p => (p.n === n ? { ...p, ready } : p));
      const ev: LobbyEvent = ready ? 'ready' : 'back';
      this.broadcastLobby();
      this.emitLobby(ev);
      return ev;
    }
    if (me.ready) return null;
    const to = clamp(me.side + (what === 'left' ? -1 : 1), -1, 1) as -1 | 0 | 1;
    if (to === me.side) return null;
    const other = this.players.find(p => p.n !== n && p.side === to);
    if (to && other) {
      if (other.ready) {
        this.emitLobby('no');
        return 'no';
      }
      const swapped: -1 | 1 = to === 1 ? -1 : 1;
      this.players = this.players.map(p =>
        p.n === n ? { ...p, side: to } : p.n === other.n ? { ...p, side: swapped } : p,
      );
    } else {
      this.players = this.players.map(p => (p.n === n ? { ...p, side: to } : p));
    }
    this.broadcastLobby();
    this.emitLobby('swim');
    return 'swim';
  }

  private broadcastLobby(): void {
    if (this.transport.role !== 'host' || this.transport.state !== 'connected') return;
    this.transport.sendReliable({
      type: 'lobby-state',
      players: clonePlayers(this.players),
      starting: !!this.lobbyStart,
    });
  }

  private diffLobbyEvents(prev: readonly OnlineLobbyPlayer[], next: readonly OnlineLobbyPlayer[]): void {
    for (const p of next) {
      const old = prev.find(o => o.n === p.n);
      if (!old) { this.emitLobby('join'); continue; }
      if (old.side !== p.side) this.emitLobby(p.side === 0 ? 'back' : 'swim');
      else if (!old.ready && p.ready) this.emitLobby('ready');
      else if (old.ready && !p.ready) this.emitLobby('back');
    }
  }

  private emitLobby(what: LobbyEvent): void {
    for (const fn of this.lobbyListeners) fn(what);
  }
}
