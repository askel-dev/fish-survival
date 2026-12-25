import { clamp } from './grid';
import { depthOf } from './ground';
import { navigable } from './player';

/*
 * The rules of a lunge that ends in a wall: what counts as one, and how whoever did it drifts about afterwards, out of
 * its wits. How that looks is in dazed.ts. All of it goes by the steering alone, so the same lunge ends the same way.
 */

/** Seconds it is out of it, all in all. The first `HOLD` of them it is folded up against the wall, and in the last `SHAKES` it shakes its head. */
export const DAZED = 2.3, HOLD = .45, SHAKES = .32;
/** Seconds its face still sticks to the glass once the rest of it lets go. */
export const STICKS = .3;
/** How squarely it has to hit, as the cosine of how far off it is: from about fifty degrees on it glances off. */
const SQUARE = .62;
/** How far its nose is from its middle, and the least that is ever left of that, as a share of its length. */
const TIP = .5, STUB = .17;
/** It is pushed off the wall this fast, in pixels a second, and how quickly the water stops that. */
const PUSH = 52, STOPS = 1.5;
/** How fast it goes round meanwhile, in radians a second. */
const TURNS = 1.25;

/** What it ran into: the spot its face is against, the way out of there, the way it came, and whether it is the glass the sea ends at. */
export interface Wall {
  readonly x: number; readonly y: number; readonly nx: number; readonly ny: number; readonly h: number; readonly glass: boolean;
  /** Which way round it goes afterwards, 1 or -1. */
  readonly turn: number;
}
interface Edges { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

/** The wall in the way of a step by (dx, dy), if it is met head on. `swims`: whether the water there is any good, whatever the edges say. */
export function wallAt(x: number, y: number, h: number, length: number, dx: number, dy: number, edges: Edges, swims: (x: number, y: number) => boolean): Wall | null {
  const c = Math.cos(h), s = Math.sin(h), tip = length * TIP, tx = x + dx + c * tip, ty = y + dy + s * tip;
  const make = (nx: number, ny: number, far: number, glass: boolean): Wall | null => {
    const cross = c * ny - s * nx;
    // Dead straight on, either way will do.
    return -(c * nx + s * ny) < SQUARE ? null : { x: x + c * far, y: y + s * far, nx, ny, h, glass, turn: cross > .02 ? 1 : cross < -.02 ? -1 : Math.floor(x + y) & 1 ? 1 : -1 };
  };
  // The glass stops its nose.
  for (const [over, nx, ny, far] of [[edges.x0 - tx, 1, 0, (edges.x0 - x) / c], [tx - edges.x1, -1, 0, (edges.x1 - x) / c], [edges.y0 - ty, 0, 1, (edges.y0 - y) / s], [ty - edges.y1, 0, -1, (edges.y1 - y) / s]] as const) {
    const wall = over >= 0 && make(nx, ny, clamp(far, length * STUB, tip), true);
    if (wall) return wall;
  }
  if (swims(x + dx, y + dy)) return null;
  // A bank is ragged: which way is out of it goes by all the good water round here.
  let nx = 0, ny = 0;
  for (let k = 0; k < 16; k++) for (const r of [5, 11]) {
    const a = k * Math.PI / 8, i = Math.cos(a), j = Math.sin(a), way = swims(x + i * r, y + j * r) ? 1 : -1;
    nx += i * way; ny += j * way;
  }
  const size = Math.hypot(nx, ny);
  if (size < 1) { nx = -c; ny = -s; } else { nx /= size; ny /= size; }
  let far = length * STUB;
  while (far < tip && navigable(x + c * (far + 4), y + s * (far + 4)) && depthOf(x + c * far, y + s * far) >= 9) far++;
  return make(nx, ny, far, false);
}

/** Its speed off the wall, and round, `age` seconds after it hit. */
export const adrift = (age: number): number => (age < HOLD ? 0 : PUSH * Math.exp(-(age - HOLD) * STOPS));
export const spins = (age: number): number => TURNS * clamp((age - HOLD - STICKS) / .3) * clamp((DAZED - SHAKES - age) / .2);
