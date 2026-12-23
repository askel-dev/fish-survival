import { hsl, toRgb, type HSL } from './hsl';
import { pack } from './color';
import { clamp } from './grid';
import type { Color } from './kit';
export const TONES = 7;
/** Seven tones of one colour, from the line round it to a glint. */
export type Tones = readonly Color[];

/** Moves hue `h` toward `to`, the short way round, by at most `by`. */
const toward = (h: number, to: number, by: number): number => { const d = ((to - h + 540) % 360) - 180; return h + Math.sign(d) * Math.min(Math.abs(d), by); };

const FALL = [-31, -21, -10.5, 0, 9, 18, 28], TURN = [34, 22, 11, 0, 9, 16, 24], RICH = [0, 4, 4, 0, 0, -5, -14];
/** The ramp of a colour, its middle the colour itself, cut to the island's strength (palette.ts). `vivid` leaves it as strong as it is. */
export function tonesOf(c: HSL, vivid = false): Tones {
  const s = vivid || c.s < 52 ? c.s : 52 + (c.s - 52) * .62, down = clamp(c.l / 48, .42, 1.2), up = clamp((100 - c.l) / 44, .22, 1.1);
  return FALL.map((dl, i) => {
    const low = i < 3, l = c.l + dl * (low ? down : up);
    // A grey or a white goes to violet in its shade: that is what makes it look lit.
    return pack(toRgb(hsl(toward(c.h, low ? 248 : 52, TURN[i] * (c.s < 8 ? 6 : 1)), low ? Math.max(s + RICH[i], (3 - i) * 7) : Math.max(0, s + RICH[i]), l)));
  });
}
