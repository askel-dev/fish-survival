import { hash, lerp, smooth } from './grid';
import type { Moving, Sprite } from './kit';
import { waves } from './sea';

/*
 * What is set down in the world, stood at the spot its foot touches and sorted by it, and what has to be known of its
 * picture to draw it.
 */
export interface Thing {
  x: number;
  y: number;
  s: Sprite | Moving;
  /** Pixels its top leans in a gust. */
  sway?: number;
  /** Pixels it is carried to and fro by the sea it lies on. */
  rides?: number;
  /** A tree whose shade has no spots of sun in it: a palm. */
  bare?: boolean;
  /** Mirrored in the water south of its foot. */
  mirror?: boolean;
  /** Goes over things a little further south: 0 if left out. */
  over?: number;
  noShadow?: boolean;
  /** Tall foliage casts dappled shadows. */
  tall?: boolean;
}
/** A light: where its glass is, where its pool on the ground is centred, how far it reaches. */
export interface Lamp { x: number; y: number; r: number }

/** A lamp's pool on the ground: how near it is to the glass, 0 to 255 a pixel, made once for each reach. What is under it pushes its edge in and out a little. */
interface Pool { w: number; h: number; lx: number; ly: number; px: Uint8Array }
const pools = new Map<number, Pool>();
export function poolOf(r: number): Pool {
  const id = Math.round(r);
  let p = pools.get(id);
  if (p) return p;
  const w = Math.ceil(r) * 2 + 3, h = Math.ceil(r / 1.25) * 2 + 3, lx = w >> 1, ly = h >> 1;
  pools.set(id, (p = { w, h, lx, ly, px: new Uint8Array(w * h) }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - lx, (y - ly) * 1.25) / r, rough = (waves[((y >> 1) + 40) * 256 + ((x >> 1) + 70)] - 128) / 128 * .05;
    const u = 1 - d - rough * Math.min(1, d * 2.4);
    // It goes out gently at its edge.
    if (d < 1 && u > 0) p.px[y * w + x] = 255 * Math.min(1, u * smooth(Math.min(1, u * 5)));
  }
  return p;
}

/** How a lamp's flame breathes, about 1: mostly still, now and then a flicker, eased from one to the next. */
export function breathOf(l: Lamp, t: number): number {
  const b = t * 5 + l.x * .37, n = Math.floor(b), at = (k: number): number => { const q = hash(k, l.y); return q < .62 ? 0 : q < .86 ? 1 : -1; };
  return 1 + .05 * lerp(at(n), at(n + 1), smooth(b - n));
}

/** The first and last filled column of each row of a sprite, made once. */
const spans = new WeakMap<Sprite, Int16Array>();
function endsOf(s: Sprite): Int16Array {
  let e = spans.get(s);
  if (e) return e;
  spans.set(s, (e = new Int16Array(s.h * 2)));
  for (let j = 0; j < s.h; j++) {
    let a = 0, b = s.w - 1;
    while (a < s.w && !s.px[j * s.w + a]) a++;
    while (b >= a && !s.px[j * s.w + b]) b--;
    e[j * 2] = a; e[j * 2 + 1] = b;
  }
  return e;
}
/** How far up a thing a thick bank of mist comes, by its height, so it never hides more than the foot of it; and how far its picture goes on below where it stands, which is where the mist starts. Made once. */
interface Wade { up: number; below: number }
const wades = new WeakMap<Sprite, Wade>();
export function wadeOf(s: Sprite): Wade {
  let d = wades.get(s);
  if (d) return d;
  const ends = endsOf(s);
  let a = 0, b = s.h - 1;
  while (a < s.h && ends[a * 2] > ends[a * 2 + 1]) a++;
  while (b > a && ends[b * 2] > ends[b * 2 + 1]) b--;
  wades.set(s, (d = { up: Math.max(1, Math.min(8, Math.round((b - a + 1) / 6))), below: Math.max(0, b - s.ay) }));
  return d;
}
/** The lowest row of each column of a rock's picture, or −1. */
const lows = new WeakMap<Sprite, Int16Array>();
export function lowsOf(s: Sprite): Int16Array {
  let low = lows.get(s);
  if (low) return low;
  lows.set(s, (low = new Int16Array(s.w).fill(-1)));
  for (let i = 0; i < s.w; i++) for (let j = s.h - 1; j >= 0; j--) if (s.px[j * s.w + i]) { low[i] = j; break; }
  return low;
}
