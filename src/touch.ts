/*
 * How strong everything is that a controller lets its player feel: in the grips and under the triggers. Stiff triggers
 * tire a finger, so it can be turned down, and off. It is one for the whole computer, and kept between visits.
 */
export const STRENGTHS = [1, .5, 0] as const;
export type Strength = typeof STRENGTHS[number];

const KEY = 'fish-survival-feel';
const read = (): Strength => { try { const kept = localStorage.getItem(KEY); return STRENGTHS.find(s => String(s) === kept) ?? 1; } catch { return 1; } };
let now = read();

export const strength = (): Strength => now;
export function setStrength(k: Strength): void {
  now = k;
  try { localStorage.setItem(KEY, String(k)); } catch { /* It lasts until the page closes. */ }
}
/** The next one down, and from off back to the strongest. */
export function turnStrength(): Strength { setStrength(STRENGTHS[(STRENGTHS.indexOf(now) + 1) % STRENGTHS.length]); return now; }
