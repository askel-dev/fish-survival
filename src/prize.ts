import { clamp, hash } from './grid';
import { depthOf } from './ground';
import { zoneOf } from './map';
import type { Fish, Shoals } from './shoal';
import { species } from './species';
import type { Bounds } from './swimmer';

/*
 * The gold fish of a turn for two: worth a whole school, and there is only ever one. It swims in from out of view, keeps to
 * water where the hunter can follow, and shies from the hunter, who can chase it off or lie in wait by it.
 */

/** How many fish it counts for. */
export const WORTH = 5;
/** Seconds into a turn before the first swims in, and after one has gone down for good before the next does. None comes with less than `LATE` left. */
const FIRST = 5, AGAIN = 7, LATE = 8;
/** As long as it can be and still fit the orange fish. */
const LENGTH = 20;
/** Seconds it stays about one place, and how far off the next may be. */
const STAYS = 7, LEAST = 70, MOST = 230;
/** How near the hunter has to be for it to go elsewhere, and how far from both of them it comes in. */
export const SHIES = 78;
const CLEAR = 120;
/** The thinnest water it crosses, how far out of view it starts, and how near the edge it goes once it is in. */
const LEAST_DEEP = 22, OUTSIDE = 16, MARGIN = 20;

const KIND = species.find(s => s.id === 'shelf-1')!;
interface Spot { readonly x: number; readonly y: number }

export class Prize {
  /** The one there is, in the sea or in the fish, until it has gone down. */
  fish: Fish | null = null;
  private wait = FIRST;
  private stays = 0;
  /** It has come into view, and then well into it. */
  private seen = false;
  private inside = false;
  private rolled = 0;

  /** `open`: whether the hunter can be at a spot. The same `seed` has the first come the same way. */
  constructor(private readonly shoals: Shoals, private readonly arena: Bounds, private readonly seed: number, private readonly open: (x: number, y: number) => boolean) {}

  /** It has gone down, and in a while there is another. */
  gone(): void { this.fish = null; this.wait = AGAIN; }

  /** `left`: seconds of the turn, or 0 outside one, when none comes. Gives where one comes into view, as it does. */
  tick(dt: number, left: number, eater: Spot, hunter: Spot): Spot | undefined {
    const f = this.fish;
    if (!f) { if (left > LATE && (this.wait -= dt) <= 0) this.enter(eater, hunter); return; }
    const s = f.school;
    if (!this.shoals.has(f)) return;
    const { x0, y0, x1, y1 } = this.arena;
    if (!this.seen && f.x > x0 && f.x < x1 && f.y > y0 && f.y < y1) { this.seen = true; return { x: f.x, y: f.y }; }
    this.inside ||= f.x > x0 + MARGIN && f.x < x1 - MARGIN && f.y > y0 + MARGIN && f.y < y1 - MARGIN;
    // On its way in nothing turns it round.
    if (!this.inside) { s.fright = Math.max(s.fright, dt * 2); return; }
    f.x = clamp(f.x, x0 + MARGIN, x1 - MARGIN); f.y = clamp(f.y, y0 + MARGIN, y1 - MARGIN);
    const near = Math.hypot(f.x - hunter.x, f.y - hunter.y) < SHIES;
    // Chased off, it doesn't come back to where it was.
    if (near || f.mood === 'flee') { s.x = f.x; s.y = f.y; }
    const towards = (s.gx - f.x) * (hunter.x - f.x) + (s.gy - f.y) * (hunter.y - f.y) > 0;
    if ((this.stays -= dt) <= 0 || (near && towards)) this.wander(near ? hunter : undefined);
  }

  private roll(): number { return hash(this.seed * 17 + 5, 300 + this.rolled++); }
  private spot(): Spot { const { x0, y0, x1, y1 } = this.arena; return { x: x0 + this.roll() * (x1 - x0), y: y0 + this.roll() * (y1 - y0) }; }
  /** Whether the way is open, but for the first of it: chased into thin water, it has to get out again. */
  private clear(a: Spot, b: Spot): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10);
    for (let i = 3; i <= n; i++) if (depthOf(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n) < LEAST_DEEP) return false;
    return true;
  }

  private enter(eater: Spot, hunter: Spot): void {
    const { x0, y0, x1, y1 } = this.arena, far = (s: Spot) => [eater, hunter].every(o => Math.hypot(s.x - o.x, s.y - o.y) > CLEAR);
    // A few tries a step: some spots have no way in.
    for (let k = 0; k < 6; k++) {
      const to = this.spot();
      if (!this.open(to.x, to.y) || !far(to)) continue;
      const sides: Spot[] = [{ x: x0 - OUTSIDE, y: to.y }, { x: x1 + OUTSIDE, y: to.y }, { x: to.x, y: y0 - OUTSIDE }, { x: to.x, y: y1 + OUTSIDE }];
      const from = sides.filter(s => far(s) && this.clear(s, to)).sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y))[0];
      if (!from) continue;
      this.fish = this.shoals.add(KIND, zoneOf(to.x, to.y, depthOf(to.x, to.y)) ?? KIND.zone, from.x, from.y, Math.atan2(to.y - from.y, to.x - from.x), LENGTH);
      this.seen = this.inside = false;
      this.head(to);
      return;
    }
  }

  /** On to another place, away `from` whoever is after it. */
  private wander(from?: Spot): void {
    const f = this.fish!;
    for (let k = 0; k < 24; k++) {
      const to = this.spot(), dx = to.x - f.x, dy = to.y - f.y, d = Math.hypot(dx, dy);
      if (d < LEAST || d > MOST || !this.open(to.x, to.y) || !this.clear(f, to)) continue;
      if (from && dx * (from.x - f.x) + dy * (from.y - f.y) > 0) continue;
      this.head(to);
      return;
    }
    // Cornered: it looks again shortly.
    this.stays = .3;
  }
  private head({ x, y }: Spot): void {
    const s = this.fish!.school;
    // It rests there until it is sent on: left to itself, a school picks places the hunter can't get to.
    Object.assign(s, { hx: x, hy: y, gx: x, gy: y, leg: 0, rest: 99, pace: 2.6, zone: zoneOf(x, y, depthOf(x, y)) ?? s.zone });
    this.stays = STAYS;
  }
}
