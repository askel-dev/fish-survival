import { clamp } from './grid';
import { FEELS, type Beat, type Feel, type Shape } from './rumble';
import { strength } from './touch';

/*
 * What a phone lets its player feel. Its motor is on or off, so how strong something is becomes how long it lasts. It
 * plays the same list as a controller (`FEELS`), but nothing that goes on: a phone that never stops buzzing says nothing.
 * Android has it. Safari doesn't, so an iPhone stays still.
 */

/** How much of a beat there is under each shape. */
const MEAN: Readonly<Record<Shape, number>> = { flat: 1, fall: .42, rise: .5, swell: .64 };
/** Milliseconds a motor needs to be felt at all, and to come to rest between two beats. */
const LEAST = 10, REST = 15;

/** These come by themselves, so they give way to what is already playing. */
const YIELDS: readonly Feel[] = ['heart', 'scrape', 'spark'];

/** On, off, on and so forth, in milliseconds. */
export function pulses(what: Feel, k = 1, heft = .5): number[] {
  const much = k * strength(), out: number[] = [];
  if (!much) return out;
  let t = 0;
  for (const { at = 0, lasts, shape = 'flat', low = 0, high = 0, trigger = 0 } of FEELS[what] as readonly Beat[]) {
    const on = Math.max(LEAST, Math.round(1000 * lasts * MEAN[shape] * much * clamp(Math.max(low, high * .8, trigger * .6)) * (.6 + .8 * heft)));
    if (out.length) { const off = Math.max(REST, Math.round(at * 1000) - t); out.push(off); t += off; }
    out.push(on); t += on;
  }
  return out;
}

export class Phone {
  /** When what it plays is over. */
  private until = 0;
  get can(): boolean { return typeof navigator.vibrate === 'function'; }
  play(what: Feel, k = 1, heft = .5): void {
    const now = performance.now(), pattern = pulses(what, k, heft);
    // One thing at a time, and a new one ends the last.
    if (!this.can || !pattern.length || (YIELDS.includes(what) && now < this.until)) return;
    this.until = now + pattern.reduce((sum, ms) => sum + ms, 0);
    navigator.vibrate(pattern);
  }
  stop(): void { if (performance.now() < this.until) navigator.vibrate(0); this.until = 0; }
}
