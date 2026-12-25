import type { Wall } from './bonk';
import { TAU, clamp, hash } from './grid';
import type { Glow, Painter } from './painter';
import { P } from './palette';
import type { Swimmer } from './swimmer';

/*
 * The lane follows the nose (`Swimmer.foresee`) and is as wide as the bite (hunt.ts).
 * While aiming, only its edges show, and it grows as the lunge is wound up. On release the water stirs a little beyond them.
 */

/** A straight piece of it: from (x, y) along `h`, `long`, and how far along the lane it begins. */
interface Reach { x: number; y: number; h: number; long: number; from: number }
export interface Lane {
  preview: boolean;
  /** It is as long as it gets. */
  full: boolean;
  /** From the nose on. One piece, unless a bank turns the lunge aside. */
  reaches: readonly Reach[];
  /** To the middle of its round end, and to either side. */
  long: number; wide: number;
  /** How much of the warning is over, 0 to 1, and seconds since it began. */
  k: number; age: number;
  /** Seconds since the lunge began, or -1. */
  off: number;
  /** What it would run into. */
  wall?: Wall | null;
}

/** How far off its own way, in pixels, a lunge is before that counts as another piece. */
const STRAIGHT = 1.5;
/** The lane of a hunter aiming or attacking. `prey` is how long what it hunts is, and `girth` how much rounder than that. */
export function laneOf(s: Swimmer, prey: number, girth = 0): Lane {
  const path = s.foresee(), age = s.opened, reaches: Reach[] = [];
  let from = 0;
  for (let i = 0; i < path.length - 1;) {
    // As far as one straight line will do for all of it.
    const { x, y } = path[i];
    let j = i + 1;
    for (let k = i + 2; k < path.length; k++) {
      const dx = path[k].x - x, dy = path[k].y - y, d = Math.hypot(dx, dy) || 1;
      if (path.slice(i + 1, k).some(p => Math.abs((p.x - x) * dy - (p.y - y) * dx) / d > STRAIGHT)) break;
      j = k;
    }
    const dx = path[j].x - x, dy = path[j].y - y, long = Math.hypot(dx, dy);
    if (long > .5) { reaches.push({ x, y, h: Math.atan2(dy, dx), long, from }); from += long; }
    i = j;
  }
  if (!reaches.length) reaches.push({ ...path[0], h: s.heading, long: 0, from: 0 });
  return { preview: s.stage === 'aim', full: s.wound === 1, reaches, long: from, wide: 2 + prey * .18 + s.length * .12 + girth, k: clamp(age / s.kind.warns), age, off: s.bursting ? age - s.kind.warns : -1, wall: path.wall };
}
/** The place `along` the lane and `across` it, to the right or (below 0) the left. */
export function placeIn({ reaches }: Lane, along: number, across = 0): { x: number; y: number } {
  const r = reaches.filter(r => along >= r.from).at(-1) ?? reaches[0], a = along - r.from, c = Math.cos(r.h), s = Math.sin(r.h);
  return { x: r.x + c * a - s * across, y: r.y + s * a + c * across };
}

/** Peak current in pixels a second. Most of the pull comes just before launch. */
const SUCTION = 72;
/** Extra pixels on either side that feel the current, and peak speed toward the centre at the bite's edge. */
const FRINGE = 9, INWARD = 12;

/** The current carries the fish without changing its own momentum. A dash cuts straight through it. Returns how strong it is where the fish is, 0 to 1. */
export function pull(dt: number, lane: Lane, fish: Swimmer): number {
  if (lane.preview || lane.off >= 0 || fish.bursting) return 0;
  for (const r of lane.reaches) {
    const c = Math.cos(r.h), s = Math.sin(r.h), dx = fish.x - r.x, dy = fish.y - r.y;
    const a = dx * c + dy * s, side = dy * c - dx * s, across = Math.abs(side);
    if (a < 0 || a > r.long || across >= lane.wide + FRINGE) continue;
    const along = r.from + a, fade = Math.min(1, along / lane.wide, (lane.long - along) / lane.wide);
    const strength = dt * lane.k * (.5 + .5 * lane.k) * fade;
    const back = strength * SUCTION * Math.max(0, 1 - (across / lane.wide) ** 2);
    const inward = strength * INWARD * Math.sign(side) * Math.min(across / lane.wide, 1 - (across - lane.wide) / FRINGE);
    const x = fish.x - c * back + s * inward, y = fish.y - s * back - c * inward;
    if (fish.fits(x, y)) { fish.x = x; fish.y = y; }
    return strength / dt * (1 - Math.max(0, across - lane.wide) / FRINGE);
  }
  return 0;
}
/** Whether a lunge down the lane would go through a spot. */
export const covers = (lane: Lane, { x, y }: { x: number; y: number }): boolean => lane.reaches.some((r, i) => {
  const c = Math.cos(r.h), s = Math.sin(r.h), dx = x - r.x, dy = y - r.y, a = dx * c + dy * s;
  // Where one piece turns into the next there is a gap on the outside.
  return (a >= 0 && a <= r.long && Math.abs(dy * c - dx * s) < lane.wide) || (i > 0 && Math.hypot(dx, dy) < lane.wide);
});

/** Every pixel of the lane: how far along it is, how far across, and how far in from its edge. */
export function eachOf({ reaches, wide }: Lane, more: number, f: (px: number, py: number, along: number, across: number, inside: number) => void): void {
  const r = wide + more, all = reaches.map(({ x, y, h, long, from }) => ({ x, y, long, from, c: Math.cos(h), s: Math.sin(h) }));
  const xs = all.flatMap(o => [o.x, o.x + o.c * o.long]), ys = all.flatMap(o => [o.y, o.y + o.s * o.long]), x1 = Math.ceil(Math.max(...xs) + r), y1 = Math.ceil(Math.max(...ys) + r);
  for (let py = Math.floor(Math.min(...ys) - r); py <= y1; py++) for (let px = Math.floor(Math.min(...xs) - r); px <= x1; px++) {
    let near = Infinity, along = 0, across = 0;
    for (const o of all) {
      const dx = px - o.x, dy = py - o.y, a = dx * o.c + dy * o.s, b = dy * o.c - dx * o.s, d = Math.hypot(a < 0 ? a : Math.max(0, a - o.long), b);
      if (d < near) { near = d; along = o.from + a; across = b; }
    }
    // Nothing behind the nose.
    if (along >= 0 && wide - near > -more) f(px, py, along, across, wide - near);
  }
}

/** Pixels from one dash of the outline to the next. */
const DASH = 9;
/** Pixels from one ripple to the next. */
const GAP = 15;
/** The ripples, on the water's skin. `calm` holds them still for whoever asked for less motion. */
export function ripples(v: Painter, l: Lane, calm = false): void {
  if (l.off >= 0) return;
  // It ends flat against a wall.
  const past = (x: number, y: number) => !!l.wall && (x - l.wall.x) * l.wall.nx + (y - l.wall.y) * l.wall.ny < 0;
  if (l.preview) {
    // A broken line of still foam, with a dark rim so it shows over pale sand too. It closes once it won't grow any more.
    eachOf(l, 0, (x, y, along, _across, inside) => {
      if (inside < 2.5 && !past(x, y) && (l.full || along >= l.long || along % DASH < 5)) v.foam(x, y, inside < 1 ? P.sea[6] : P.foam[1]);
    });
    return;
  }
  // Faster, whiter and closer to whole as it is about to go.
  const slid = calm ? 0 : l.age * 46 + l.k * l.k * 46;
  eachOf(l, 0, (x, y, along, across, inside) => {
    const at = along - across * across * .055 + slid, n = Math.floor(at / GAP), part = at - n * GAP;
    if (inside < .5 || past(x, y) || part > 1 + l.k * 1.4 || hash(n, Math.floor((across + 40) / 3)) > .5 + l.k * .5) return;
    v.foam(x, y, P.foam[l.k > .66 ? 2 : l.k > .25 ? 1 : 0]);
  });
  if (calm) return;
  // Flecks beside the lane rush into the jaws as the pull peaks.
  const swept = l.age * 1.7 + .25 * l.k ** 3;
  for (let i = 0; i < 34; i++) {
    const from = hash(i, 5) * (l.long + 6), side = (hash(i, 9) - .5) * 2 * (l.wide + 22), u = (swept + hash(i, 3)) % 1, near = 1 - u * u;
    for (let k = 0; k < 2 + u * 5; k++) {
      const { x, y } = placeIn(l, from * near + k, side * near * (1 + k * .02));
      v.foam(x, y, P.foam[u > .5 ? 2 : 1]);
    }
  }
}
/** After dark the sea itself shines where it is drawn in. */
export function laneGlows(out: Glow[], l: Lane): void {
  for (let a = 4; a < l.long + l.wide; a += 9) out.push({ ...placeIn(l, a), r: Math.max(15, l.wide), k: .3 + .6 * l.k });
}

/** Seconds a broken outline takes to fall to pieces, how far those fly, and how long one is that never came to anything. */
const FALLS = .55, FLIES = 16, STUB = 58;
/** The outline of a lunge that the light broke off, or never let begin: its dashes fly apart. */
export class Shards {
  private broken: { lane: Lane; age: number; n: number }[] = [];
  private n = 0;
  clear(): void { this.broken = []; }
  /** `lane` is what it was aiming along. Without one it gets no further than a stub. */
  add(s: Swimmer, prey: number, lane?: Lane | null): void {
    const c = Math.cos(s.heading), q = Math.sin(s.heading), nose = s.length * .5;
    const stub = (): Lane => ({ preview: true, full: false, reaches: [{ x: s.x + c * nose, y: s.y + q * nose, h: s.heading, long: STUB, from: 0 }], long: STUB, wide: 2 + prey * .18 + s.length * .12, k: 0, age: 0, off: -1 });
    this.broken.push({ lane: lane ?? stub(), age: 0, n: ++this.n });
  }
  tick(dt: number): void {
    for (const b of this.broken) b.age += dt / FALLS;
    this.broken = this.broken.filter(b => b.age < 1);
  }
  /** `calm`: they stay where they are and only go. */
  draw(v: Painter, calm = false): void {
    for (const { lane, age, n } of this.broken) eachOf(lane, 0, (x, y, along, across, inside) => {
      const dash = Math.floor(along / DASH), side = across < 0 ? -1 : 1;
      if (inside >= 2.5 || (along < lane.long && along % DASH >= 5) || hash(n, dash * 2 + side) < age * 1.2 - .2) return;
      const way = hash(dash, n + side) * TAU, far = calm ? 0 : FLIES * Math.sqrt(age) * (.4 + .6 * hash(n + dash, side + 5));
      v.foam(x + Math.cos(way) * far, y + Math.sin(way) * far, inside < 1 ? P.sea[6] : age < .5 ? P.foam[2] : P.gold[4]);
    });
  }
}

/** Seconds the white water lasts. */
const LASTS = .55;
/** The lane torn open: white water thrown to both sides of where the lunge went through. */
export class Tear {
  private torn: { x: number; y: number; h: number; age: number; n: number }[] = [];
  private n = 0;
  clear(): void { this.torn = []; }
  /** `s` is whoever lunges just now. */
  tick(dt: number, s?: Swimmer): void {
    for (const t of this.torn) t.age += dt / LASTS;
    this.torn = this.torn.filter(t => t.age < 1);
    if (s) this.stir(dt, s.x, s.y, s.heading, s.speed, s.length);
  }
  /** Adds white water thrown to both sides of any rushing hunter. */
  stir(dt: number, x: number, y: number, h: number, speed: number, length: number): void {
    // One for every few pixels it has come, however fast that was.
    const steps = Math.max(1, Math.round(speed * dt / 2));
    for (let k = 0; k < steps; k++) {
      const at = length * .36 - speed * dt * k / steps;
      this.torn.push({ x: x + Math.cos(h) * at, y: y + Math.sin(h) * at, h, age: 0, n: this.n++ });
    }
  }
  draw(v: Painter): void {
    for (const { x, y, h, age, n } of this.torn) for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
      const r = hash(n, k * 2 + side);
      if (r < age * 1.15) continue;
      const out = side * (6 + k * 1.3 + Math.sqrt(age) * (9 + r * 9)), c = Math.cos(h), s = Math.sin(h);
      v.foam(x - s * out - c * r * 5, y + c * out - s * r * 5, P.foam[age < .35 ? 2 : age < .7 ? 1 : 0]);
    }
  }
}
