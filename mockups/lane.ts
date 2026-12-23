import { hash } from '../src/grid';
import { ink, lit } from '../src/kit';
import { eachOf, laneGlows as pulled, placeIn, ripples, type Lane } from '../src/lane';
import type { Glow, Painter } from '../src/painter';
import { P } from '../src/palette';

/*
 * The looks tried for the lane of a lunge. The ripples ('pull') were chosen and are the game's own now (src/lane.ts); the
 * other two are only here, to compare.
 */

export type Look = 'none' | 'still' | 'pull' | 'glow';

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** Tones are never mixed: a colour comes on a few pixels at a time, in this order. */
const ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const speck = (x: number, y: number, much: number): boolean => ORDER[(y & 3) * 4 + (x & 3)] < much * 16;

const DEEP = ink('#15294d'), DEEPER = ink('#070f24'), LIP = lit(P.sea[1]), PINK = lit(P.coral[2]), PALE = lit(P.coral[3]), WHITE = lit(P.foam[2]);

/** In the water, before anything that swims. */
export function laneUnder(v: Painter, look: Look, l: Lane): void {
  if (look === 'still') {
    // It falls dark at once from edge to edge, and then deeper from the middle out.
    eachOf(l, 2, (x, y, along, across, inside) => {
      const e = inside + (hash(Math.floor(along / 5), across > 0 ? 1 : 2) - .5) * 2.4, core = e - l.wide * (1 - l.k) * .9;
      // A thin pale lip, broken, or it would be lost where the sea is dark already.
      if (e > -1.2 && e <= .3 && hash(Math.floor(along / 4) + 7, across > 0 ? 3 : 4) < .45 + l.k * .4) v.under(x, y, LIP, 5);
      else if (e > .3) v.under(x, y, core > 0 && (core > 2 || speck(x, y, .5)) ? DEEPER : DEEP, 5);
    });
  } else if (look === 'glow') {
    eachOf(l, 0, (x, y, _along, _across, inside) => {
      const flash = l.off >= 0 && l.off < .07 && !still.matches;
      if (inside < 1.5) v.under(x, y, flash ? WHITE : l.k > .8 ? PINK : PALE, 5);
      else if (flash || speck(x, y, l.off >= 0 ? 1 : .25 + l.k * l.k * .8)) v.under(x, y, flash ? WHITE : PINK, 5);
    });
  }
}
/** On the water's skin, over what swims. */
export function laneOver(v: Painter, look: Look, l: Lane): void { if (look === 'pull') ripples(v, l, still.matches); }
/** After dark the sea itself shines where it is stirred. */
export function laneGlows(out: Glow[], look: Look, l: Lane): void {
  if (look === 'pull') pulled(out, l);
  if (look !== 'still') return;
  for (let a = 4; a < l.long + l.wide; a += 9) for (const side of [-1, 1]) out.push({ ...placeIn(l, a, side * (l.wide + 3)), r: 6, k: .3 + .6 * l.k });
}
