import type { Wall } from '../bonk';
import type { DuelEvent, Ending, Run, Who } from '../duel';
import type { Brand } from '../prompts';
import type { Choice } from '../rivalry';
import type { Bounds, Stage } from '../swimmer';

export const PROTOCOL_VERSION = 2;

export type Role = 'host' | 'guest';
export type LinkState = 'idle' | 'connecting' | 'waiting' | 'connected' | 'disconnected' | 'error';

export interface RemoteDevice {
  readonly kind: 'left' | 'right' | 'pad';
  readonly brand: Brand;
}

export interface OnlineLobbyPlayer {
  readonly n: 1 | 2;
  readonly side: -1 | 0 | 1;
  readonly ready: boolean;
  readonly device: RemoteDevice;
}

export interface SwimmerSnap {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  deep: number;
  phase: number;
  bend: number;
  effort: number;
  jaws: number;
  curl: number;
  coil: number;
  wound: number;
  belly: number;
  laden: number;
  stage: Stage;
  left: number;
  air: number;
  turnRate: number;
  fasted: number;
  jerk: number;
  snaps: number;
  wall: Wall | null;
  flight: { lasts: number; n: number } | null;
  flown: number;
}

export type FishSnap = readonly [
  id: number,
  spIdx: number,
  len: number,
  x: number,
  y: number,
  h: number,
  v: number,
  bend: number,
  phase: number,
  deep: number,
];

export interface DuelSnap {
  elapsed: number;
  t: number;
  count: number;
  ended: '' | Ending;
  drawn: number;
  fish: SwimmerSnap;
  hunter: SwimmerSnap;
  mealsIds: readonly number[];
  goldId: number | null;
  mouth: { id: number; left: number } | null;
  shoals?: readonly FishSnap[];
}

export interface MatchSnap {
  first: Who;
  second: boolean;
  seed: number;
  set: number;
  wins: readonly [number, number];
  streak: Run | null;
  duel: DuelSnap;
}

export type WireMessage =
  | { type: 'hello'; v: number; device: RemoteDevice }
  | { type: 'welcome'; v: number; hostDevice: RemoteDevice; players: OnlineLobbyPlayer[] }
  | { type: 'lobby-act'; what: 'left' | 'right' | 'go' | 'back' }
  | { type: 'lobby-device'; device: RemoteDevice }
  | { type: 'lobby-state'; players: OnlineLobbyPlayer[]; starting: boolean }
  | {
      type: 'match-start';
      first: Who;
      seed: number;
      arena: Bounds;
      begun: number;
      playFilm: boolean;
      devices: readonly [RemoteDevice, RemoteDevice];
    }
  | { type: 'film-skip' }
  | {
      type: 'phase';
      phase: 'meet' | 'play' | 'over' | 'result' | 'lobby';
      ended?: { how: Ending; left: number } | null;
      match?: MatchSnap;
      swapped?: boolean;
      mark?: { n: number; of: 1 | 2 } | null;
      begun?: number;
    }
  | { type: 'input'; seq: number; x: number; y: number; fast: boolean; cancel: boolean }
  | { type: 'state'; seq: number; phase: 'meet' | 'play' | 'over'; since: number; match: MatchSnap }
  | { type: 'events'; seq: number; events: readonly DuelEvent[] }
  | { type: 'meet-ready'; side: 'fish' | 'hunter' }
  | { type: 'pause'; paused: boolean; by: 1 | 2 }
  | { type: 'rivalry-act'; action: 'push' | 'vote' | 'hurry'; x?: number; y?: number; choice?: Choice }
  | { type: 'rivalry-sync'; who: Who; action: 'push' | 'vote' | 'hurry'; x?: number; y?: number; choice?: Choice }
  | { type: 'leave' }
  | { type: 'ping'; at: number }
  | { type: 'pong'; at: number };

export interface NetTransport {
  readonly role: Role;
  readonly roomId: string;
  readonly state: LinkState;
  readonly rttMs: number;
  readonly inviteUrl: string | null;
  sendReliable(msg: WireMessage): void;
  sendUnreliable(msg: WireMessage): void;
  onMessage(fn: (msg: WireMessage) => void): () => void;
  onState(fn: (state: LinkState, reason?: string) => void): () => void;
  close(): void;
}

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Generates a 6-character invite room code (no ambiguous 0/O/1/I/L, all valid Nibblet Line chars). */
export function makeRoomId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < 6; i++) out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  return out;
}

/** Normalizes and validates a room code; returns null if invalid. */
export function sanitizeRoomId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return cleaned.length >= 4 && cleaned.length <= 12 ? cleaned : null;
}

/** Extracts an invite room code from `?join=CODE`, `#join=CODE`, or `#invite=CODE`. */
export function parseInviteFromUrl(
  search = typeof location !== 'undefined' ? location.search : '',
  hash = typeof location !== 'undefined' ? location.hash : '',
): string | null {
  const fromSearch = new URLSearchParams(search).get('join');
  const parsedSearch = sanitizeRoomId(fromSearch);
  if (parsedSearch) return parsedSearch;
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  const match = /^(?:join|invite)=([^&]+)$/i.exec(h);
  if (match) return sanitizeRoomId(decodeURIComponent(match[1]));
  const params = new URLSearchParams(h);
  return sanitizeRoomId(params.get('join') ?? params.get('invite'));
}

/** Builds a shareable invite URL, preserving `?signal=...` when present for local/dev testing. */
export function buildInviteUrl(
  roomId: string,
  base = typeof location !== 'undefined' ? location.href : 'http://localhost/',
): string {
  const url = new URL(base);
  const signal = url.searchParams.get('signal');
  url.search = '';
  url.hash = '';
  url.searchParams.set('join', roomId);
  if (signal) url.searchParams.set('signal', signal);
  return url.toString();
}
