import { clamp, hash, noise, smooth } from './grid';
import type { Env } from './light';

/* What moves over the ground and takes the sun away: the shade of leaves, and the clouds'. */

/**
 * The sun through leaves, on a square that tiles: spots of it, two to six pixels long, thicker in some places than
 * in others. A second, looser square slides over the first, so as the leaves stir they shut and open again.
 * Every tree has the same spots, or one tree's shade would shut its neighbour's.
 */
const DAPPLE = 128, DM = DAPPLE - 1;
export const spots = new Uint8Array(DAPPLE * DAPPLE), gaps = new Uint8Array(DAPPLE * DAPPLE);
for (const [to, many, big] of [[spots, 1500, 1], [gaps, 300, 3]] as const) for (let k = 0; k < many; k++) {
  const x = hash(k, 301) * DAPPLE, y = hash(k, 302) * DAPPLE, rx = (1 + hash(k, 303) ** 2.2 * 2.2) * big, ry = rx < 1.5 ? .5 : rx * (.44 + hash(k, 304) * .16);
  if (big === 1 && noise(x / 13, y / 9) < .34) continue;
  for (let j = Math.floor(-ry); j <= ry; j++) for (let i = Math.floor(-rx); i <= rx; i++) if ((i / rx) ** 2 + (j / ry) ** 2 <= 1) to[((y + j) & DM) * DAPPLE + ((x + i) & DM)] = 1;
}
/** How much sun comes down through a tree, 0 to 1: it has to be out, and high enough. */
export const sunny = (env: Env): number => clamp((.5 - env.night) * 8);
/** How far the wind has pushed the leaves. */
export const pushAt = (t: number): number => Math.sin(t * .9) * 1.2 + Math.sin(t * .37 + 1) * 1.4;

export const CLOUD = 1024;
let sky: Uint8Array | null = null;
/** A few broad clouds, each a heap of puffs run into one, on a square that tiles: how much of the sun each spot has lost, thinning away over a few pixels at the rim. */
export function clouds(): Uint8Array {
  if (sky) return sky;
  const out = (sky = new Uint8Array(CLOUD * CLOUD)), HEAPS = 7;
  for (let k = 0; k < HEAPS; k++) {
    const cx = ((k * .382 + hash(k, 71) * .16) % 1) * CLOUD, cy = (k + .3 + hash(k, 72) * .4) / HEAPS * CLOUD, long = 78 + hash(k, 73) * 64, tall = 22 + hash(k, 74) * 14;
    for (let y = Math.floor(cy - tall * 1.7); y <= cy + tall * 1.7; y++) for (let x = Math.floor(cx - long * 1.4); x <= cx + long * 1.4; x++) {
      // One long shape whose edge bulges in and out: big bulges, then small ones on them.
      const u = (x - cx) / long, v = (y - cy) / tall, a = Math.atan2(v, u), r = Math.hypot(u, v);
      const edge = .86 + .2 * Math.sin(a * 2 + k * 2.1) + .13 * Math.abs(Math.sin(a * 4.5 + k)) + .06 * Math.abs(Math.sin(a * 11 + k * 3));
      const i = (y & (CLOUD - 1)) * CLOUD + (x & (CLOUD - 1)), much = 255 * smooth(clamp((edge + .04 - r) / .24));
      if (much > out[i]) out[i] = much;
    }
  }
  return out;
}
