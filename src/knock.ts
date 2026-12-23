import { clamp, lerp } from './grid';

/** The least speed that has to be lost at once to be felt, and how much is as hard as it gets. */
const LEAST = 30, HARD = 150;
/** Seconds it has to be clear of the bank before it can run into it again. */
const CLEAR = .2;
/** How far it slides along the reef from one grain of it to the next. */
const GRAIN = 6;

/** Running into a bank or the reef, which happens once, and scraping along it afterwards. */
export class Knock {
  /** How hard it was this step, 0 to 1, and which way the bank is, from the left (-1) to the right (1). */
  k = 0;
  side = 0;
  /** It slid over a grain of it this step. */
  scrapes = false;
  private slid = 0;
  private clear = CLEAR;
  /** What speed the bank took away in this step, and how much is left. */
  tick(dt: number, x: number, y: number, speed: number): void {
    const lost = Math.hypot(x, y);
    this.k = lost >= LEAST && this.clear >= CLEAR ? lerp(.4, 1, clamp(lost / HARD)) : 0;
    this.side = lost ? .8 * x / lost : 0;
    this.slid = lost > 1 ? this.slid + speed * dt : 0;
    this.scrapes = !this.k && this.slid >= GRAIN;
    if (this.scrapes) this.slid -= GRAIN;
    this.clear = lost > 1 ? 0 : this.clear + dt;
  }
}
