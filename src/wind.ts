import { hash } from './grid';

/*
 * The wind over the island: a light breeze that comes and goes, and gusts. A gust is a front that crosses from the west
 * at `pace`, bowed a little as it comes; it hits at once, dies away over three seconds, and what it bent swings back. In
 * between are calm spells, some of them long. Everything that bends asks the same wind (`windAt` and `treeAt`, shaders.ts),
 * so a gust is seen coming: over the grass, then the trees.
 */

/** Pixels a second a front goes, seconds from one turn for a gust to the next, how long one is felt once it has hit, and how many there are before they come round again. */
export const GUST = { pace: 150, every: 13, last: 3.1, many: 64 } as const;
/** How hard each is, and how late in its turn. */
export const strong = new Float32Array(GUST.many), late = new Float32Array(GUST.many);
// Two turns in five are let go by; the rest are anything from a puff to a real gust.
for (let k = 0; k < GUST.many; k++) { const h = hash(k * 5 + 3, 91); strong[k] = h < .4 ? 0 : .5 + (h - .4) * .84; late[k] = hash(k * 3 + 1, 47) * (GUST.every - GUST.last - 1); }
/** Seconds a tree's top goes after its trunk, so it bends as it sways and doesn't only tip. */
export const LATE = .45;
