import { clamp, lerp, smooth } from './grid';

/*
 * How a turn runs out, in steps that are heard, felt and seen without looking at the sun: the music quickens, then each
 * second is a beat, and in the end each half of one. It only counts. What a beat does is up to whoever asked.
 */

/** Seconds left from which each second is a beat, and from which each half of one is too, and is written in the water. */
export const LAST = 10, FINAL = 5;
/** Seconds left at which the music goes up a step, and another. */
const QUICKENS = [20, LAST] as const;
/** How many steps the music has gone up, with `left` seconds left. */
export const hurryAt = (left: number): number => QUICKENS.filter(s => left <= s).length;

/** `n`: the second that begins with it. `whole`: not the light one between two seconds. `k`: how late it is, from 0 to 1. */
export interface Tick { readonly n: number; readonly whole: boolean; readonly k: number }

export class Countdown {
  /** In which half second it was. None yet, so it never begins with a beat. */
  private half = -1;
  /** Call it with what is left on every frame. It gives the beat that has just come, if one has. */
  tick(left: number): Tick | null {
    const was = this.half, half = this.half = Math.ceil(left * 2 - 1e-6), whole = half % 2 === 0, n = Math.ceil(half / 2);
    return half < was && half > 0 && n <= (whole ? LAST : FINAL) ? { n, whole, k: clamp(1 - left / LAST) } : null;
  }
  reset(): void { this.half = -1; }
}

/** Seconds left from which the edges of the page glow. */
export const WARNS = QUICKENS[0];
/** How strongly they do, 0 to 1. It swells and ebbs slowly at first, then with each second, and at last with each half of one, the half ones lighter. It never goes out between two, so it doesn't blink. `calm` leaves the swell out. */
export function glowAt(left: number, calm = false): number {
  if (left <= 0 || left >= WARNS) return 0;
  const late = 1 - left / WARNS, long = left <= FINAL ? .5 : left <= LAST ? 1 : 2, rise = long === 2 ? .45 : .2;
  const k = 1 - (left / long % 1 || 1), half = left <= FINAL && Math.ceil(left * 2 - 1e-6) % 2 === 1;
  const swell = calm ? .5 : smooth(k / rise) * (1 - smooth((k - rise) / (1 - rise))) * (half ? .55 : 1);
  return clamp(WARNS - left) * lerp(lerp(.15, .5, late), lerp(.45, 1, late), swell);
}
