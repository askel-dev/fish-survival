import { hash } from './grid';

/*
 * The wind over the island: a light breeze that comes and goes, and gusts. A gust is a front that crosses from the west
 * at `PACE`, bowed a little as it comes; it hits at once, dies away over three seconds, and what it bent swings back. In
 * between are calm spells, some of them long. Everything that bends, falls or blows asks here, so a gust is seen coming:
 * over the sea, then the grass, then the trees.
 *
 */

/** Pixels a second a front goes, and seconds from one turn for a gust to the next. */
export const PACE = 150, EVERY = 13;
/** How long a gust is felt once it has hit. */
const LAST = 3.1;
const MANY = 64, strong = new Float32Array(MANY), late = new Float32Array(MANY);
// Two turns in five are let go by; the rest are anything from a puff to a real gust.
for (let k = 0; k < MANY; k++) { const h = hash(k * 5 + 3, 91); strong[k] = h < .4 ? 0 : .5 + (h - .4) * .84; late[k] = hash(k * 3 + 1, 47) * (EVERY - LAST - 1); }

/** 0 on a fair day to 1 in a storm: then no gust is let go by, and there is always some wind. */
export const air = { storm: 0 };

/** The clock along a row: a gust hits a spot when `rowAt(y, t) - x / PACE` passes its turn. */
export const rowAt = (y: number, t: number): number => t + 3.2 - Math.sin(y * .0095 + .6) * .5 - Math.sin(y * .027) * .14;

/** The last gust to pass, as `passed` left it: its number, to roll by, and how hard it was. */
export const last = { n: 0, hard: 0 };
/** Seconds since a front passed the spot, for the row clock `row - x / PACE`; very long if the turn was let go by or is still to come. */
export function passed(u: number): number {
  const n = Math.floor(u / EVERY), k = ((n % MANY) + MANY) % MANY, since = u - n * EVERY - late[k];
  last.n = n;
  last.hard = Math.max(strong[k], air.storm * .85);
  return since < 0 || !last.hard ? 99 : since;
}
/** How a gust goes, `s` seconds after it hits: up at once, a second push, then away. */
const swell = (s: number): number => (s > LAST ? 0 : s < .28 ? s / .28 : s < .8 ? 1 : s < 1.5 ? 1 - (s - .8) * .8 : .44 * (1 - (s - 1.5) / (LAST - 1.5)));
/** The gust on the row clock, 0 to 1. */
export const gustOn = (u: number): number => { const s = passed(u); return s > LAST ? 0 : swell(s) * last.hard; };
/** The gust at a spot, 0 to 1. */
export const gustAt = (x: number, y: number, t: number): number => gustOn(rowAt(y, t) - x / PACE);

/** 0 to 1, starting and stopping gently. */
const soft = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** How hard the wind leans on a spot, −1 to 1 and a little over in a gust: what is small and bends at once (grass, reeds, bushes, washing) asks this. */
export function windAt(x: number, y: number, t: number): number {
  const u = rowAt(y, t) - x / PACE, s = passed(u);
  // The breeze: slow, and gone altogether now and then.
  const calm = .55 + .45 * Math.sin(t * .13 + x * .0012), breeze = (.12 + .34 * Math.sin(u * 1.5 + Math.sin(y * .02) * 1.2) + .12 * Math.sin(t * 2.6 + x * .06 + y * .045)) * (calm + air.storm * .6);
  let w = breeze;
  if (s < LAST) { const g = swell(s) * soft(s / .4) * last.hard; w = breeze * (1 - g) + g * (.92 + .22 * Math.sin(t * 9 + x * .21 + y * .13)); }
  // What it bent swings back, and is done before the soonest the next can come.
  else if (s < LAST + 1) w -= Math.sin((s - LAST) * Math.PI) ** 2 * .4 * last.hard;
  return w;
}

/**
 * The same for a tree. It is heavy: it swings slower than the grass, takes most of a second to give to a gust, comes
 * back past upright once and settles, and nobody walking by moves it. It is still again within four seconds of the
 * front, which is the soonest the next can come.
 */
export function treeAt(x: number, y: number, t: number): number {
  const u = rowAt(y, t) - x / PACE, s = passed(u), hard = last.hard, calm = .55 + .45 * Math.sin(t * .13 + x * .0012);
  const breeze = (.1 + .3 * Math.sin(u * 1.05 + Math.sin(y * .02) * 1.2) + .08 * Math.sin(t * 1.9 + x * .06 + y * .045)) * (calm + air.storm * .6);
  if (s >= 4) return breeze;
  const g = soft(s / .9) * (1 - soft((s - 1.2) / 1.9)) * hard, back = s > 2.7 ? Math.sin((s - 2.7) / 1.3 * Math.PI) ** 2 * .26 * hard : 0;
  return breeze * (1 - g) + g * (.92 + .08 * Math.sin(t * 2.7 + x * .21 + y * .13)) - back;
}
