import { hash, noise } from './grid';
import { dice, put, sprite, type Color, type Sprite } from './kit';
import { P } from './palette';

/*
 * Big flat stones at the water's edge, to sit on and fish from: a pale, worn top in two or three planes, a side that
 * goes straight down, and the same side carrying on under the water until the bed takes it. (From a picture Axel sent
 * of a cat fishing off stones like these.)
 */
export interface Flat { top: Sprite; foot: Sprite; w: number; d: number; side: number }

/** `w` across, `d` from back to front, `side` tall above the water, `under` rows of it below. */
export function flatStone(seed: number, w: number, d: number, side: number, under = 7): Flat {
  const r = dice(seed * 71 + 5), rock = P.rock, pad = 3, W = w + pad * 2, top = sprite(W, d + side + 3, W >> 1, d + side - 1), foot = sprite(W, d + side + under + 3, W >> 1, d + side - 1);
  // An outline with flat runs and soft corners: a few corners pulled in or out.
  const n = 6 + Math.floor(r() * 2), turn = r() * 6, pull = Array.from({ length: n }, () => .8 + r() * .28);
  const inside = (x: number, y: number): number => {
    const u = (x - W / 2 + .5) / (w / 2), v = (y - d / 2 + .5) / (d / 2), a = (Math.atan2(v, u) / 6.2832 * n + turn + n * 4) % n, k = Math.floor(a), e = a - k, mix = pull[k] + (pull[(k + 1) % n] - pull[k]) * e, flat = 1 - Math.sin(e * Math.PI) * .13;
    return mix * flat - Math.pow(Math.abs(u) ** 2.5 + Math.abs(v) ** 2.5, .4);
  };
  // The top breaks along one line into a high plane and a lower one, a step darker, with a chipped edge between them.
  const cut = .08 + r() * .4, lean = .35 + r() * .9, warm: readonly Color[] = [rock[2], rock[3], P.shingle[3], P.sand[2], rock[5], P.sand[4], rock[6]];
  for (let x = 0; x < W; x++) {
    let last = -1;
    for (let y = 0; y < d + 1; y++) {
      const e = inside(x, y);
      if (e <= 0) continue;
      last = y;
      const u = (x - W / 2) / (w / 2), v = (y - d / 2) / (d / 2), plane = u * lean + v + (Math.floor(noise(x / 5 + seed, y / 5) * 3) - 1) * .12;
      let k = plane > cut + .62 ? 3 : plane > cut ? 4 : 5;
      // The rim: worn bright to the north-west, a step darker to the south-east.
      if (e < .1 && u * .7 + v < -.15) k = 6;
      if (plane > cut && plane < cut + .11) k = 2;
      const pit = noise(x / 3.4 + seed * 3, y / 2.2);
      if (pit > .82 && k > 3) k--;
      put(top, x, y, warm[k]);
    }
    if (last < 0) continue;
    // The side, in broad upright facets.
    const u = (x - W / 2) / (w / 2), facet = Math.floor((x + noise(x / 7, seed) * 7) / 7), light = hash(facet, seed), joint = Math.floor((x - 1 + noise((x - 1) / 7, seed) * 7) / 7) !== facet;
    for (let j = 1; j <= side + under; j++) {
      let k = u < -.45 ? 4 : u < .3 ? 3 : 2;
      if (light > .7) k++; else if (light < .25) k--;
      if (joint) k--;
      if (j === 1) k = Math.min(5, k + 1);
      if (j >= side - 1) k--;
      const c: Color = rock[Math.max(1, Math.min(5, k))];
      if (j <= side) put(top, x, last + j, c);
      // Under water it is stained green, and goes a column at a time.
      else if (j < side + under - hash(x >> 1, seed + 4) * 4) put(foot, x, last + j, j - side > under * .55 ? P.weed[1] : k > 2 ? P.moss[2] : P.moss[1]);
    }
  }
  return { top, foot, w, d, side };
}

export function SHEET(): { name: string; sprite: Sprite }[] {
  return [[1, 34, 19, 7], [2, 26, 15, 6], [3, 22, 13, 5], [4, 15, 9, 3], [5, 30, 17, 8]].flatMap(([s, w, d, h]) => { const f = flatStone(s, w, d, h); return [{ name: `stone ${s}`, sprite: f.top }, { name: `foot ${s}`, sprite: f.foot }]; });
}
