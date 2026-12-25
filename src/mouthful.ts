import { hex, mix, pack, toLab } from './color';
import { TONES, type Above } from './fish-above';
import { MAT } from './fish-above-plans';
import { TAU, clamp, hash, lerp } from './grid';
import { ink, lit, rgbOf } from './kit';
import { P } from './palette';
import type { Halo } from './glow';
import type { Painter } from './painter';
import type { Player } from './player';
import type { Fish } from './shoal';

/*
 * A fish nearly as long as the eater is a mouthful: it grows the fish fastest, but is slow to go down. Its tail sticks out
 * of the eater's jaws while it does, and a dash lets go of it. Such fish are gold. One that is gold stays so for as long as
 * it is in view, however much the eater grows meanwhile.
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

/** Whether it is gold for the eater: a mouthful, or one that was when it came into view. */
export const isGold = (f: { above: { len: number }; gilt?: boolean }, eater: number): boolean => !!f.gilt || isMouthful(f, eater);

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

/** Stars that come and go round the one gold fish two players are both after, on top of the water: seen from across a room, whatever it swims over. */
export function drawStars(v: Painter, x: number, y: number, t: number, calm: boolean): void {
  for (let i = 0; i < STARS; i++) {
    // Each shines once, somewhere else every time.
    const u = calm ? .5 : (t * .9 + i / STARS) % 1, turn = calm ? 0 : Math.floor(t * .9 + i / STARS), a = (i + hash(turn, i) * .8) * TAU / STARS, r = 13 + 5 * hash(turn, i + 9);
    const sx = Math.round(x + Math.cos(a) * r), sy = Math.round(y + Math.sin(a) * r * .8), big = Math.round(Math.sin(u * Math.PI) * 3);
    if (!big) continue;
    // A dark edge first, or gold is lost over sand.
    for (const [dx, dy] of ARMS) {
      for (let d = 1; d <= big; d++) { v.foam(sx + dx * d + dy, sy + dy * d + dx, STAR_EDGE, true); v.foam(sx + dx * d - dy, sy + dy * d - dx, STAR_EDGE, true); }
      v.foam(sx + dx * (big + 1), sy + dy * (big + 1), STAR_EDGE, true);
    }
    for (const [dx, dy] of ARMS) for (let d = 1; d <= big; d++) v.foam(sx + dx * d, sy + dy * d, d === 3 ? STAR_TIP : STAR, true);
    v.foam(sx, sy, STAR_HEART, true);
  }
}
const STARS = 5, ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, STAR_EDGE = lit(P.sea[8]), STAR = lit(ink('#ffd84a')), STAR_TIP = lit(ink('#ffb52e')), STAR_HEART = lit(ink('#fffbe0'));

/** The mouthful itself, nose first in the jaws and further in the longer it has been there. Draw it before the eater. */
export function drawMouthful(v: Painter, p: Pick<Player, 'x' | 'y' | 'heading' | 'length' | 'deep'> & { readonly hidden?: boolean }, f: Fish, left: number): void {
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
