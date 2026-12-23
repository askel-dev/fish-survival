import { hex, mix, pack, toLab } from './color';
import { TONES, type Above } from './fish-above';
import { MAT } from './fish-above-plans';
import { TAU, clamp, hash, lerp } from './grid';
import { ink, lit, rgbOf } from './kit';
import type { Halo } from './glow';
import type { Painter } from './painter';
import type { Player } from './player';
import type { Fish } from './shoal';

/*
 * A fish nearly as long as the eater is a mouthful: it grows the fish fastest, but is slow to go down. Its tail sticks out
 * of the eater's jaws while it does, and a dash lets go of it. Such fish are gold, for as long as they are that and still fit.
 */

/** The share of the eater's length from which a fish is a mouthful. */
export const BIG = .7;
/** Seconds a mouthful takes to go down, and the share of its pace the eater keeps meanwhile. */
export const GULP = 1.5, LADEN = .6;

const DARK = hex('#a8561e'), GOLD = hex('#ffc83c'), PALE = hex('#fff6b8');
/** Warm light a golden fish throws after dark. */
export const GOLD_HALO: Halo = { rgb: [1, .82, .25], r: 22, k: .5 };
const GLEAM = lit(ink('#fff6b8')), GLINT = lit(ink('#ffc83c')), RIM = lit(ink('#b86218'));
/** Tone ramp from glint (0) down to bottom edge (6): thin fish keep bright gold bodies with a warm amber edge that reads over both dark sea and pale sand. */
const SLOT = [1, .86, .72, .56, .4, .26, .12, .12] as const;
const THIN_SLOT = [1, .95, .88, .78, .66, .48, .28, .28] as const;

export const isMouthful = (f: { above: { len: number } }, eater: number): boolean =>
  f.above.len < eater && f.above.len >= eater * BIG;

/** Slender fish such as eels and ribbons have few pixels across their width, so their gold needs extra brightness and gleam. */
export const isThin = (a: Above): boolean => a.wide < a.len * .55;

const gilt = new WeakMap<Above, Above>();
/** The same fish in gold: bright enough to read at a glance even on dark or slender species. */
export function golden(a: Above): Above {
  let to = gilt.get(a);
  if (!to) {
    const thin = isThin(a), slots = thin ? THIN_SLOT : SLOT;
    const tones = a.tones.map((c, i) => {
      const m = Math.floor(i / TONES), t = i % TONES;
      if (m === MAT.eye || m === MAT.white || m === MAT.black || m === MAT.glow || m === MAT.heart) return c;
      const l = toLab(rgbOf(c))[0];
      const u = clamp(lerp(slots[t], clamp((l - .18) / .72), thin ? .15 : .3));
      const gold = u < .5 ? mix(DARK, GOLD, u * 2) : mix(GOLD, PALE, u * 2 - 1);
      return ((pack(mix(rgbOf(c), gold, thin ? .95 : .88)) & 0xffffff) | (c & 0xff000000)) >>> 0;
    });
    gilt.set(a, to = { ...a, tones });
  }
  return to;
}

/** A subtle golden shimmer around a thin mouthful (eels, ribbons) so it catches the eye as clearly as a broader fish. */
export function drawThinGleam(v: Painter, f: Fish, deep: number, t: number): void {
  const { x, y, h, above, seed } = f, c = Math.cos(h), s = Math.sin(h), half = above.len * .46;
  const count = Math.max(5, Math.round(above.len / 4));
  for (let i = 0; i < count; i++) {
    const pulse = Math.sin(t * 5.2 + seed * .13 + i * 2.1);
    if (pulse < -.2) continue;
    const along = lerp(-half, half, (i + .5) / count);
    const side = (i & 1 ? 1 : -1) * (2.6 + 1.6 * hash(seed, i + 7) + Math.sin(t * 3 + i) * .7);
    const gx = x + c * along - s * side, gy = y + s * along + c * side;
    v.under(gx, gy, pulse > .4 ? GLEAM : GLINT, deep);
    v.under(gx, gy + 1, RIM, deep);
    if (pulse > .55) v.under(gx + 1, gy, GLINT, deep);
  }
}

/** The mouthful itself, nose first in the jaws and further in the longer it has been there. Draw it before the eater. */
export function drawMouthful(v: Painter, p: Player, f: Fish, left: number): void {
  const c = Math.cos(p.heading), s = Math.sin(p.heading), u = left / GULP;
  const out = p.length * .42 + f.above.len * (u * .62 - .42);
  v.fish({
    art: golden(f.above),
    x: p.x + c * out, y: p.y + s * out,
    h: p.heading + Math.PI,
    phase: left * 26, bend: Math.sin(left * TAU * 2.2) * .5, stroke: 1.2,
    down: Math.round(p.deep), deep: p.hidden ? 35 : 5, shine: .65,
  });
}
