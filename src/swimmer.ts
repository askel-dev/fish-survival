import { clamp, lerp } from './grid';
import { depthOf } from './ground';
import { Knock } from './knock';
import { navigable, type Steering } from './player';

/** The water a swimmer is kept in: the one still view two players share. */
export interface Bounds { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

/** What sets one animal apart. Speeds are art pixels a second, turns radians a second, times seconds. */
export interface Kind {
  /** Nose to tail. */
  readonly length: number;
  readonly cruise: number;
  /** The share of its cruise it loses in the glide between strokes. */
  readonly glide: number;
  /** How hard it can turn, hanging still and at speed, and how quickly it comes round to that. */
  readonly turn: readonly [still: number, fast: number];
  readonly nimble: number;
  /** How quickly it gathers speed, and how quickly the water takes it away again, along the body and across it. */
  readonly gather: number;
  readonly coast: number;
  readonly grip: number;
  /** Its button: how fast it goes, for how long, and how hard it can turn meanwhile. */
  readonly burst: { readonly speed: number; readonly lasts: number; readonly turn: number };
  /** Its jaws open before the burst, for this long; it can still aim, this fast. Not for one that only dashes. */
  readonly warns: number;
  readonly aims: number;
  /** How long a burst that came to nothing leaves it slow. */
  readonly spent: number;
  readonly bubbles: number;
  /** Seconds to get one bubble back. */
  readonly refill: number;
  /** The thinnest water it enters, and the room it needs round its middle to stay off the beach. */
  readonly least: number;
  readonly room: number;
  /** How near the edge of the view its middle may come. */
  readonly margin: number;
  /** How deep it swims when it is after nothing. */
  readonly keeps: number;
  /** How fast its tail beats at rest, and how much faster at full effort. */
  readonly tail: readonly [rest: number, effort: number];
}

export const KINDS = {
  orange: {
    length: 22, cruise: 88, glide: .28, turn: [7.5, 3.2], nimble: 13, gather: 4.8, coast: 3.5, grip: 10,
    burst: { speed: 210, lasts: .23, turn: 3.2 }, warns: 0, aims: 0, spent: 0, bubbles: 4, refill: 4,
    least: 9, room: 8, margin: 12, keeps: 5, tail: [2.6, 11],
  },
  hammerhead: {
    length: 58, cruise: 62, glide: .14, turn: [3.2, 1.9], nimble: 7, gather: 3, coast: 1.7, grip: 6,
    burst: { speed: 250, lasts: .55, turn: .15 }, warns: .45, aims: .5, spent: .5, bubbles: 2, refill: 30,
    least: 22, room: 16, margin: 18, keeps: 18, tail: [2, 6],
  },
} as const satisfies Record<string, Kind>;

/** The speed at which an animal turns no better than `turn.fast`. */
const FAST = 122;
/** A press this long before it can answer still counts, so mashing and good timing both work. */
const EARLY = .12;
/** Share of its cruise it keeps while it takes aim, and after a miss. */
const AIMING = .4, SLOWED = .3;
/** How hard the water stops it after a miss: gliding on at speed, it would never be slow. */
const BRAKES = 9;
/** Outside a turn: the share of its cruise it answers with, and about how far that takes it. */
const NUDGE = .45, TETHER = 24;
/** Seconds it takes to digest one fish, how many make it as full as it gets, and the share of its cruise it has lost by then. */
const DIGESTS = 1.5, FULL = 10, HEAVY = .5;
/** Seconds the jaws take to open and to shut. */
const OPENS = .12, SHUTS = .16;

/** A hunter aims while held, then warns on release. */
export type Stage = 'swim' | 'aim' | 'warn' | 'burst' | 'spent';
/** What a step brought: it began to warn or burst, a burst ran out, or its button was pressed with no bubble left. */
export type Act = '' | 'warn' | 'burst' | 'done' | 'tired';

/** One animal steered by a player. Both sides move by the same rules; `Kind` holds what is different. */
export class Swimmer {
  deep: number;
  vx = 0;
  vy = 0;
  /** For whoever draws it: how far through its tail's beat, how hard it curves (-1 to 1), and how hard it swims. */
  phase = 0;
  bend = 0;
  effort = 0;
  /** How far its jaws are open, 0 to 1. */
  jaws = 0;
  /** How many fish it has yet to digest. They slow its cruise, never its burst: greed makes it easy to catch, and a dash still gets it away. */
  belly = 0;
  readonly knock = new Knock();
  private now: Stage = 'swim';
  /** Seconds left of what it is busy with. */
  private left = 0;
  private held = false;
  private early = 0;
  /** Seconds before its button does anything, however much air it has, and how many there were. */
  private wait = 0;
  private waits = 0;
  private turnRate = 0;
  /** Where it was when it began to drift. */
  private moored: { x: number; y: number } | null = null;

  /** `air` is how many bubbles it starts with. Less than none keeps it waiting longer for the first. */
  constructor(readonly kind: Kind, private readonly bounds: Bounds, public x: number, public y: number, public heading: number, private air = kind.bubbles) {
    this.deep = kind.keeps;
  }

  get length(): number { return this.kind.length; }
  get speed(): number { return Math.hypot(this.vx, this.vy); }
  get stage(): Stage { return this.now; }
  get bursting(): boolean { return this.now === 'burst'; }
  /** Seconds since its jaws began to open for a lunge, until that is over. */
  get opened(): number { const { warns, burst } = this.kind; return this.now === 'warn' ? warns - this.left : this.bursting ? warns + burst.lasts - this.left : 0; }
  /** Its air, 0 to 1. A burst takes one part in `kind.bubbles`. */
  get bubbles(): number { return Math.max(0, this.air) / this.kind.bubbles; }
  /** Whether it has room for another bubble. */
  get wants(): boolean { return this.air < this.kind.bubbles; }
  /** One bubble more, for a meal. */
  breathe(): void { this.air = Math.min(this.kind.bubbles, this.air + 1); }
  /** From now on it can't burst for `secs` of play. Its bubbles are no use until then, and `ripe` says how far they are, 0 to 1. */
  rest(secs: number): void { this.wait = this.waits = secs; }
  /** Whether its button would do something. */
  get ready(): boolean { return this.air >= 1 && !this.wait; }
  get ripe(): number { return this.waits ? 1 - this.wait / this.waits : 1; }

  /** How full it is, 0 to 1. */
  get full(): number { return clamp(this.belly / FULL); }
  /** One more eaten. It gets no fuller than it can look. */
  fill(): void { this.belly = Math.min(FULL, this.belly + 1); }

  /** Whether its middle can be at a spot. */
  fits(x: number, y: number): boolean {
    const { least, room, margin } = this.kind, b = this.bounds;
    return x >= b.x0 + margin && x <= b.x1 - margin && y >= b.y0 + margin && y <= b.y1 - margin && navigable(x, y) && depthOf(x, y) >= least &&
      depthOf(x - room, y) >= 5 && depthOf(x + room, y) >= 5 && depthOf(x, y - room) >= 5 && depthOf(x, y + room) >= 5;
  }

  tick(dt: number, input: Steering): Act {
    const did = this.act(dt, input.fast);
    this.belly = Math.max(0, this.belly - dt / DIGESTS);
    this.moored = null;
    this.swim(dt, input);
    return did;
  }

  /** Keep the button held so a cancelled lunge can't start again until a fresh press. */
  cancelAim(): void {
    if (this.now === 'aim') this.begin('swim', 0);
    this.early = 0;
  }

  /** Where its nose will go if released now and steered straight on, even along a bank. */
  foresee(dt = 1 / 60): { x: number; y: number }[] {
    const it = Object.assign(Object.create(Swimmer.prototype) as Swimmer, this, { knock: new Knock() }), nose = this.length * .41, path: { x: number; y: number }[] = [];
    for (;;) {
      const cos = Math.cos(it.heading), sin = Math.sin(it.heading);
      path.push({ x: it.x + cos * nose, y: it.y + sin * nose });
      if (it.now !== 'aim' && it.now !== 'warn' && it.now !== 'burst') return path;
      it.tick(dt, { x: cos, y: sin, fast: false });
    }
  }

  /** Outside a turn it turns the way it is steered at once, but goes no further than a nudge from where it is. */
  drift(dt: number, input: Steering): void {
    this.begin('swim', 0);
    // A button still down when the turn starts is not a press.
    this.held = input.fast; this.early = 0;
    const from = this.moored ??= { x: this.x, y: this.y }, aim = Math.hypot(input.x, input.y) || 1;
    const gone = ((this.x - from.x) * input.x + (this.y - from.y) * input.y) / aim, pull = NUDGE * Math.max(.02, 1 - Math.max(0, gone) / TETHER) / Math.max(1, aim);
    this.swim(dt, { x: input.x * pull, y: input.y * pull, fast: false });
  }

  private swim(dt: number, input: Steering): void {
    this.steer(dt, input);
    const { vx, vy } = this;
    this.go(vx * dt, vy * dt);
    this.knock.tick(dt, vx - this.vx, vy - this.vy, this.speed);
    const open = this.now === 'warn' || this.now === 'burst';
    this.jaws = this.kind.warns ? clamp(this.jaws + (open ? dt / OPENS : -dt / SHUTS)) : 0;
  }

  private begin(stage: Stage, lasts: number): void { this.now = stage; this.left = lasts; }

  private launch(): Act {
    this.air--;
    if (this.kind.warns) { this.begin('warn', this.kind.warns); return 'warn'; }
    this.begin('burst', this.kind.burst.lasts);
    return 'burst';
  }

  private act(dt: number, pressed: boolean): Act {
    const { kind } = this;
    if (this.now === 'aim') {
      if (pressed) return '';
      this.held = false;
      return this.launch();
    }
    let did: Act = '';
    if (this.now === 'swim' || this.now === 'spent') this.air = Math.min(kind.bubbles, this.air + dt / kind.refill);
    // The hair's breadth is for steps that don't add up to a whole time exactly.
    if (this.now !== 'swim' && (this.left -= dt) < 1e-6) {
      if (this.now === 'warn') { this.begin('burst', kind.burst.lasts); did = 'burst'; }
      else if (this.now === 'burst') { this.begin(kind.spent ? 'spent' : 'swim', kind.spent); did = 'done'; }
      else this.begin('swim', 0);
    }
    if ((this.wait -= dt) < 1e-6) this.wait = 0;
    this.early = pressed && !this.held ? EARLY : Math.max(0, this.early - dt);
    this.held = pressed;
    if (this.now !== 'swim' || !this.early) return did;
    this.early = 0;
    if (!this.ready) return 'tired';
    if (kind.warns && pressed) { this.begin('aim', 0); return ''; }
    // A buffered tap may already have been released.
    return this.launch();
  }

  private steer(dt: number, input: Steering): void {
    const { kind, now } = this, ease = (rate: number) => 1 - Math.exp(-dt * rate);
    const aim = Math.min(1, Math.hypot(input.x, input.y)), burst = now === 'burst', strength = burst ? 1 : aim;
    const angle = Math.atan2(input.y, input.x) - this.heading, turn = aim ? Math.atan2(Math.sin(angle), Math.cos(angle)) : 0;
    // Slow, it can curl round tightly; at speed it carves an arc.
    const [still, fast] = kind.turn, limit = burst ? kind.burst.turn : now === 'warn' ? kind.aims : lerp(still, fast, clamp(this.speed / FAST));
    this.turnRate = lerp(this.turnRate, clamp(turn * 7, -limit, limit), ease(kind.nimble));
    this.heading += this.turnRate * dt;
    this.bend = lerp(this.bend, clamp(this.turnRate / (still * .67) + turn * .16, -1, 1), ease(9));

    // A few strokes at cruising pace, then a short glide.
    const stroke = .5 + .5 * Math.cos(this.phase * .5);
    const pace = burst ? kind.burst.speed : kind.cruise * (1 - HEAVY * this.full) * (1 - kind.glide * (1 - stroke)) * (now === 'aim' || now === 'warn' ? AIMING : now === 'spent' ? SLOWED : 1);
    const target = strength * pace * Math.max(.1, Math.cos(turn));
    this.effort = lerp(this.effort, strength * (burst ? 1.25 : .35 + .7 * stroke) + .35 * Math.abs(this.bend), ease(8));
    this.phase += dt * (kind.tail[0] + this.effort * kind.tail[1]);

    // Water resists motion across the body more than along it, so its old way carries it into a turn or a glide.
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
    let forward = this.vx * cos + this.vy * sin;
    const sideways = (this.vy * cos - this.vx * sin) * Math.exp(-dt * kind.grip);
    const response = burst ? 19 : now === 'spent' ? BRAKES : !strength ? kind.coast : Math.abs(turn) > .65 ? kind.gather * 1.7 : forward < target ? kind.gather : kind.gather * .85;
    forward = lerp(forward, target, ease(response));
    this.vx = cos * forward - sin * sideways;
    this.vy = sin * forward + cos * sideways;
    if (!strength && this.speed < .4) { this.vx = 0; this.vy = 0; }
  }

  private go(dx: number, dy: number): void {
    const { x, y } = this;
    if (this.fits(x + dx, y + dy)) { this.x += dx; this.y += dy; return; }
    // The bank absorbs the blocked part of the momentum.
    const along = this.fits(x + dx, y), down = this.fits(x, y + dy);
    if (along && (!down || Math.abs(dx) >= Math.abs(dy))) { this.x += dx; this.vy = 0; return; }
    if (down) { this.y += dy; this.vx = 0; return; }
    // A slanting bank blocks both. It slides along that rather than sticking to it.
    for (const k of [.5, -.5, 1, -1]) {
      const c = Math.cos(k), s = Math.sin(k), ax = (dx * c - dy * s) * c, ay = (dx * s + dy * c) * c;
      if (!this.fits(x + ax, y + ay)) continue;
      const slid = Math.hypot(ax, ay) / (Math.hypot(dx, dy) || 1) * this.speed, way = Math.atan2(ay, ax);
      this.x += ax; this.y += ay; this.vx = Math.cos(way) * slid; this.vy = Math.sin(way) * slid;
      return;
    }
    this.vx = 0; this.vy = 0;
  }

  /** Eases to the depth of what it is after, or back to its own, and never into the bed. */
  dive(dt: number, to?: number): void {
    const { keeps } = this.kind, deep = lerp(this.deep, to ?? keeps, 1 - Math.exp(-dt * (to === undefined ? 2.5 : 7)));
    this.deep = Math.max(5, Math.min(deep, depthOf(this.x, this.y) - 4));
  }
}
