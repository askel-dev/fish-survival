import type { Sprite } from './kit';

/** Where the pale lines off a rock in the sea go: the spots that lie so many pixels off a rock's foot, for a few distances: dx and dy from its anchor, over and over. */
const OFF = [3, 4, 5, 6] as const, contours = new WeakMap<Sprite, readonly Int16Array[]>();
export function contoursOf(s: Sprite): readonly Int16Array[] {
  let all = contours.get(s);
  if (all) return all;
  const pad = 8, w = s.w + pad * 2, h = s.h + pad * 2, from = s.h * .5, solid: number[] = [];
  // Its foot is the lower half of the picture: only that is at the water.
  for (let j = Math.floor(from); j < s.h; j++) for (let i = 0; i < s.w; i++) {
    if (s.px[j * s.w + i] && !(s.px[j * s.w + i - 1] && i && s.px[j * s.w + i + 1] && i < s.w - 1 && j < s.h - 1 && s.px[(j + 1) * s.w + i])) solid.push(i, j);
  }
  const out: number[][] = OFF.map(() => []);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = x - pad, j = y - pad;
    if (j < from + 1 || (i >= 0 && j >= 0 && i < s.w && j < s.h && s.px[j * s.w + i])) continue;
    let d = 1e9;
    for (let k = 0; k < solid.length; k += 2) d = Math.min(d, Math.hypot(i - solid[k], (j - solid[k + 1]) * 1.35));
    const at = OFF.findIndex(o => Math.abs(d - o) < .5);
    if (at >= 0) out[at].push(i - s.ax, j - s.ay);
  }
  contours.set(s, (all = out.map(o => Int16Array.from(o))));
  return all;
}
