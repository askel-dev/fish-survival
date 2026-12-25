import { TAU, clamp, hash, lerp } from './grid';

/*
 * The orange fish as a balloon: how round it gets on what is loose in its belly, and how it whizzes off when a bite lets it
 * all out. Only the rules are here, the same for the same bite each time; balloon-art.ts draws it.
 */

/** Half the width of the slim fish, and how much each fish in it adds to the square of that: as air does, less to see the fuller it is, but never nothing. */
export const SLIM = 5.5, SWELLS = 20;
/** Half the width of a fish with `n` in it. */
export const roundOf = (n: number): number => Math.sqrt(SLIM * SLIM + SWELLS * Math.max(0, n));
/** The share of what it has grown by that jaws can get hold of. */
const FLESH = .8;
/** How much further from its middle than the slim fish it can be bitten (hunt.ts, lane.ts). */
export const girthOf = (n: number): number => (roundOf(n) - SLIM) * FLESH;

/** Seconds it whizzes with next to nothing in it and with a real load, and how many that is. */
const WHIZZ = [.4, 1.3] as const, LOAD = 15;
export const lastsFor = (n: number): number => lerp(WHIZZ[0], WHIZZ[1], clamp((n - 1) / (LOAD - 1)) ** .8);
/** How fast it goes off, in pixels a second, with little and with much, and the share of that left at the end. */
const SPEED = [350, 540] as const, LEFT = .35;
/** Seconds from one spot of its way to the next, how many ways it looks at, and how far from the hunter one has to end to be taken at once. */
const STEP = 1 / 120, WAYS = 48, CLEAR = 120;

interface Spot { readonly x: number; readonly y: number; readonly way: number; /** It has just bounced off something. */ readonly hit: boolean }
/** Where it goes and how long that takes. */
export interface Flight { readonly lasts: number; readonly n: number; readonly spots: readonly Spot[] }

/** The way of a fish that lets go of `n` at (x, y), with the hunter coming to rest at `from`: loops and zigzags, off the banks and the edges of the view, and to water well away from those jaws. `tame`, it all but swims there. */
export function flightOf(n: number, x: number, y: number, from: { readonly x: number; readonly y: number }, seed: number, fits: (x: number, y: number) => boolean, tame = false): Flight {
  const lasts = lastsFor(n);
  let best: Spot[] = [], most = -1;
  for (let k = 0; k < WAYS; k++) {
    const spots = wayOf(n, x, y, Math.atan2(y - from.y, x - from.x), lasts, seed * 64 + k, k / WAYS, fits, tame), end = spots.at(-1)!, far = Math.hypot(end.x - from.x, end.y - from.y);
    if (far > most) { most = far; best = spots; }
    if (far >= CLEAR) break;
  }
  return { lasts, n, spots: best };
}
function wayOf(n: number, x: number, y: number, away: number, lasts: number, seed: number, cornered: number, fits: (x: number, y: number) => boolean, tame: boolean): Spot[] {
  // The more it has tried in vain, the more ways it may set off, past the hunter too, and the straighter it goes: out of a corner before anything else.
  const wild = tame ? 0 : 1 - cornered * .85, k = clamp((n - 1) / (LOAD - 1)), top = lerp(SPEED[0], SPEED[1], k), spots: Spot[] = [];
  let i = 0;
  const roll = () => hash(seed, ++i);
  let way = away + (roll() - .5) * lerp(2.4, TAU, Math.min(1, cornered * 3)), turn = 0, next = .07, side = roll() < .5 ? -1 : 1;
  spots.push({ x, y, way, hit: false });
  for (let s = 1, steps = Math.round(lasts / STEP); s <= steps; s++) {
    const t = s * STEP, u = t / lasts, v = top * lerp(1, LEFT, u * u) * STEP;
    if (t >= next) {
      side = -side;
      // Nobody holds a balloon to a course: round and round, or off at an angle.
      if (roll() < (.35 + .25 * k) * wild && lasts - t > .3) { turn = side * lerp(15, 21, roll()); next = t + TAU / Math.abs(turn) * lerp(.8, 1.3, roll()); }
      else { way += side * lerp(.5, 1.5, roll()) * wild; turn = side * lerp(-5, 5, roll()) * (tame ? .3 : 1); next = t + lerp(.06, .16, roll()); }
    }
    way += turn * STEP;
    let hit = false;
    for (const other of [way, Math.PI - way, -way, way + Math.PI, way + 1, way - 1, way + 2, way - 2]) {
      const nx = x + Math.cos(other) * v, ny = y + Math.sin(other) * v;
      if (!fits(nx, ny)) continue;
      hit = other !== way;
      // Off a bank it goes straight on for a bit, or it would drill on into it.
      if (hit) { turn = 0; next = Math.max(next, t + .08); }
      x = nx; y = ny; way = other;
      break;
    }
    spots.push({ x, y, way, hit });
  }
  return spots;
}
/** Where it is `t` seconds after the bite, and whether it has bounced since `was`. */
export function spotOn({ spots }: Flight, t: number, was = t): Spot {
  const at = clamp(t / STEP, 0, spots.length - 1), i = Math.floor(at), a = spots[i], b = spots[Math.min(i + 1, spots.length - 1)], k = at - i;
  let hit = false;
  for (let j = Math.max(0, Math.floor(was / STEP)) + 1; j <= i; j++) hit ||= spots[j].hit;
  // Between two spots that both have room, the nearer one: halfway need not have any.
  return hit || b.hit ? { ...(k < .5 ? a : b), hit } : { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), way: b.way, hit };
}
