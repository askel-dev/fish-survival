import { TAU, clamp, lerp, smooth } from './grid';

/*
 * How the two animals of the title move (antics.ts tells them where to): each has a body with a speed and a way it faces, and only
 * ever gets anywhere by swimming. So it leans into its turns, gathers way, glides, and goes a little too far. Nothing here
 * knows a page or a screen.
 */
export interface Spot { readonly x: number; readonly y: number }
type Of<T> = T | (() => T);
const of = <T>(v: Of<T>): T => (typeof v === 'function' ? (v as () => T)() : v);
export const bent = (a: number): number => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
/** How much of the way there is done in `dt`, at `rate` a second. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-dt * rate);

/** What tells one animal from the other. `low`: how much shorter it is up the page than across, as it is drawn. `tail`: how fast it beats at rest, and how much faster with each pixel a second. */
export interface Make { readonly low: number; readonly agile: number; readonly grip: number; readonly tail: readonly [number, number]; /** Which way its picture bends in a turn to the right. */ readonly curls: 1 | -1; /** The fastest it ever goes, in pixels a second. */ readonly top: number }
export const MAKES = {
  fish: { low: 1, agile: 6, grip: 5, tail: [3, .07], curls: 1, top: 700 },
  shark: { low: .86, agile: 2.6, grip: 3.2, tail: [1.9, .045], curls: -1, top: 700 },
} as const satisfies Record<string, Make>;

/** `face`: how it lies once it is there. `through`: it doesn't slow down for it. `agile` and `grip`: how fast it may turn, and how hard it holds on to the water, for now. */
interface How { readonly face?: Of<number>; readonly through?: boolean; readonly agile?: number; readonly grip?: number; /** How near counts as being there. */ readonly room?: number }
type Order =
  | { readonly kind: 'go'; readonly to: () => Spot; readonly pace: Of<number>; readonly how: How }
  /** Straight on the way it faces, or backwards. */
  | { readonly kind: 'drive'; readonly pace: Of<number>; readonly way: () => number; readonly how: How }
  /** To a place held for it, as on a string that never overshoots. */
  | { readonly kind: 'moor'; readonly at: () => Spot & { readonly h: number }; readonly pull: Of<number> };

export class Swims {
  x = 0; y = 0; vx = 0; vy = 0; h = 0;
  /** How fast it turns, in radians a second. */
  turn = 0;
  beat = 0; bend = 0; stroke = .5;
  /** Curled up for a dash, -1 to 1. */
  coil = 0;
  /** A moment longer it is more excited than its speed says. */
  thrill = 0;
  private order: Order | null = null;
  constructor(readonly make: Make) {}

  get speed(): number { return Math.hypot(this.vx, this.vy); }
  /** Set down somewhere else. */
  put(x: number, y: number, h: number, speed = 0): void {
    Object.assign(this, { x, y, h, vx: Math.cos(h) * speed, vy: Math.sin(h) * this.make.low * speed, turn: 0, bend: 0, coil: 0 });
  }
  go(to: Of<Spot>, pace: Of<number>, how: How = {}): void { this.order = { kind: 'go', to: () => of(to), pace, how }; }
  drive(pace: Of<number>, way: () => number, how: How = {}): void { this.order = { kind: 'drive', pace, way, how }; }
  moor(at: () => Spot & { readonly h: number }, pull: Of<number>): void { this.order = { kind: 'moor', at, pull }; }
  /** Stays about where it glides to. */
  rest(face?: Of<number>): void { const x = this.x + this.vx * .3, y = this.y + this.vy * .3, { h } = this; this.go({ x, y }, 30, { face: face ?? h }); }
  /** The way from here to there. */
  toward({ x, y }: Spot): number { return Math.atan2((y - this.y) / this.make.low, x - this.x); }
  far({ x, y }: Spot): number { return Math.hypot(x - this.x, y - this.y); }

  tick(dt: number): void {
    const { make, order } = this;
    if (!order) return;
    let push = 0;
    if (order.kind === 'moor') {
      const at = order.at(), w = of(order.pull), was = this.speed, dx = at.x - this.x, dy = at.y - this.y;
      this.vx += (w * w * dx - 2 * w * this.vx) * dt; this.vy += (w * w * dy - 2 * w * this.vy) * dt;
      push = this.speed - was;
      const off = smooth((Math.hypot(dx, dy) - 10) / 50) * smooth(this.speed / 60);
      this.steer(at.h + bent(Math.atan2(this.vy / make.low, this.vx) - at.h) * off, make.agile * 1.7, dt);
    } else {
      const { how } = order, grip = how.grip ?? make.grip, agile = how.agile ?? make.agile, pace = of(order.pace);
      let way = this.h, ahead = pace, wx = 0, wy = 0;
      if (order.kind === 'drive') way = order.way();
      else {
        const to = order.to(), dx = to.x - this.x, dy = to.y - this.y, far = Math.hypot(dx, dy), room = how.room ?? 24, near = how.through ? 0 : smooth(1.25 - far / room);
        const there = this.toward(to), face = how.face === undefined ? there : of(how.face);
        // Turned away from where it wants to go it hardly moves on, or it would circle round that for ever.
        const right = clamp(Math.cos(bent(there - this.h)));
        ahead = pace * (.12 + .88 * right * right) * (how.through ? 1 : clamp(far / Math.max(room, pace * .42))) * (1 - near);
        way = far < 1 ? face : there + bent(face - there) * near;
        // There, it keeps its place with its fins, and never quite.
        wx = (dx * 5 + Math.cos(this.beat * .23) * 8) * near; wy = (dy * 5 + Math.sin(this.beat * .31) * 10) * near;
      }
      this.steer(way, agile, dt);
      wx += Math.cos(this.h) * ahead; wy += Math.sin(this.h) * make.low * ahead;
      const k = ease(grip, dt), ax = (wx - this.vx) * k, ay = (wy - this.vy) * k;
      push = ax * Math.cos(this.h) + ay * Math.sin(this.h);
      this.vx += ax; this.vy += ay;
    }
    const v = this.speed, over = Math.min(1, make.top / (v || 1));
    this.vx *= over; this.vy *= over;
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.lies(dt, v * over, push / dt);
  }
  private steer(way: number, agile: number, dt: number): void {
    this.turn += (clamp(bent(way - this.h) * 7, -agile, agile) - this.turn) * ease(12, dt);
    this.h = bent(this.h + this.turn * dt);
  }
  /** What its body shows of all that: it curves into a turn, and works its tail while it gathers way, and lets it trail while it glides. */
  lies(dt: number, v: number, push: number): void {
    const { make } = this;
    this.thrill = Math.max(0, this.thrill - dt);
    this.bend = lerp(this.bend, clamp(this.turn / 5 + this.coil, -1, 1) * make.curls, ease(10, dt));
    const works = clamp(.34 + v / 420 + push / 500 + Math.abs(this.turn) * .07 + this.thrill * .8, .16, 1);
    this.stroke = lerp(this.stroke, works, ease(7, dt));
    this.beat += dt * Math.min(36, (make.tail[0] + v * make.tail[1]) * (.45 + this.stroke) + this.thrill * 14);
  }
}
