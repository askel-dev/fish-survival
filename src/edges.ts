import type { Color, Sprite } from './kit';
import { P } from './palette';
import type { Thing, View } from './view';

const LINE: readonly Color[] = [P.foam[2], P.foam[1], P.foam[0]];

/** The spots that lie so many pixels off a rock's foot, for a few distances: dx and dy from its anchor, over and over. */
const OFF = [3, 4, 5, 6] as const, contours = new WeakMap<Sprite, readonly Int16Array[]>();
function contoursOf(s: Sprite): readonly Int16Array[] {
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

/** Pale lines off a rock in the sea, the outer one fainter and more broken; they breathe in and out with the swell. */
export function rockLines(v: View, th: Thing, t: number): void {
  if (typeof th.s === 'function') return;
  const s = th.s, x = Math.round(th.x), y = Math.round(th.y);
  if (x + s.w < v.cx || x - s.w > v.cx + v.w || y + 12 < v.cy || y - s.h > v.cy + v.h) return;
  const all = contoursOf(s);
  for (let far = 0; far < 4; far++) {
    // A line goes from one distance to the next a little at a time, along the rock.
    const px = all[far], o = far & 2, share = o ? .36 : .62, c = LINE[o ? 2 : 1];
    for (let k = 0; k < px.length; k += 2) {
      const i = px[k], j = px[k + 1];
      if (Math.sin(t * 1.05 + x * .7 + i * .16 - j * .1) > 0 !== (far & 1) > 0) continue;
      if (Math.sin(i * .42 + j * .3 + x + t * .6) * .55 + Math.sin(i * .19 - j * .5 + y - t * .37 + far * 2) * .45 > share * 2 - 1) continue;
      v.foam(x + i, y + j, c);
    }
  }
}
