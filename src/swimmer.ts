import { girthOf, roundOf, spotOn, type Flight } from './balloon';
import { DAZED, adrift, spins, wallAt, type Wall } from './bonk';
import { clamp, lerp, TAU } from './grid';
import { depthOf, overReef } from './ground';
import { Knock } from './knock';
import type { SwimmerSnap } from './net/protocol';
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
  /** How hard it can turn, hanging still and at speed, how quickly it comes round to that, and how late it eases off as it nears the way it is steered. */
  readonly turn: readonly [still: number, fast: number];
  readonly nimble: number;
  readonly keen: number;
  /** How quickly it gathers speed, and how quickly the water takes it away again, along the body and across it. */
  readonly gather: number;
  readonly coast: number;
  readonly grip: number;
  /** Its button: how fast it goes, for how long, and how hard it can turn meanwhile. A lunge turns that hard when it is fully curled, and only as it was curled. */
  readonly burst: { readonly speed: number; readonly lasts: number; readonly turn: number };
  /** For one that winds its burst up while its button is held: how long the shortest lasts, and how long it takes to wind up to `burst.lasts`. */
  readonly winds?: { readonly least: number; readonly secs: number };
  /** Its jaws open before the burst, for this long. Meanwhile it curls up the way it will go, this many times from straight to fully curled in a second. Not for one that only dashes. */
  readonly warns: number;
  readonly curls: number;
  /** How long a burst that came to nothing leaves it slow. For one that winds up, that is all a miss costs, so it has to be enough that nobody lunges just to get about. */
  readonly spent: number;
  /** How many bursts it has in it, or 0 if it can always do another. */
  readonly bubbles: number;
  /** Seconds to get one bubble back. */
  readonly refill: number;
  /** The thinnest coastal water it enters, and the room it needs round its middle to stay off the beach. */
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
    length: 22, cruise: 88, glide: .28, turn: [10, 6], nimble: 18, keen: 9, gather: 4.8, coast: 3.5, grip: 13,
    burst: { speed: 210, lasts: .23, turn: 3.2 }, warns: 0, curls: 0, spent: 0, bubbles: 4, refill: 4,
    least: 9, room: 8, margin: 12, keeps: 5, tail: [2.6, 11],
  },
  hammerhead: {
    length: 58, cruise: 62, glide: .14, turn: [4, 2.8], nimble: 10, keen: 7, gather: 3, coast: 1.7, grip: 8,
    burst: { speed: 250, lasts: .55, turn: Math.PI / 4 / .55 }, winds: { least: .1, secs: 1 }, warns: .45, curls: 5.2, spent: 1.8, bubbles: 0, refill: 0,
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
/** Seconds after its last meal before all it ate goes down, and how long that takes to show. How many make it as full as it gets, and the share of its cruise it has lost by then. */
const SETTLES = 2.5, SLIMS = .3, FULL = 10, HEAVY = .5;
/** How fast it still goes when it has whizzed. */
const DRIFTS = 45;
/** Seconds the jaws take to open and to shut. */
const OPENS = .12, SHUTS = .16;
/** Seconds a twitch lasts. */
const JERKS = .28;
/** How many times quicker a dazed one comes round once the turn is over. */
const HURRIES = 2.5;

/** A hunter aims while held, and winds up its lunge meanwhile, then warns on release. */
export type Stage = 'swim' | 'aim' | 'warn' | 'burst' | 'spent' | 'dazed';
/** What a step brought: it is wound up all the way, it began to warn or burst, a burst ran out, its button was pressed with no bubble left, or its player tries in vain to wake it. */
export type Act = '' | 'wound' | 'warn' | 'burst' | 'done' | 'tired' | 'twitch';

/** How far round it feels for a bank it swims into, in pixels, which ways, and how far out from that it may be moved in a step to clear what sticks up. */
const FEELS = 7, CLEARS = [0, .5, 1, 1.5, 2] as const;
const ROUND = Array.from({ length: 24 }, (_, k) => [Math.cos(k / 24 * TAU), Math.sin(k / 24 * TAU)] as const);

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
  /** Which way its lunge will bend and how much, -1 to 1: set as its jaws open, and fixed once it is off. `coil` is how much of that its body shows. */
  curl = 0;
  coil = 0;
  /** How far its lunge is wound up, 0 to 1, from when it takes aim until that lunge is over. */
  wound = 0;
  /** How many fish are in its belly, as far as it shows. They slow its cruise, never its burst, and stay there for as long as it goes on eating. */
  belly = 0;
  /** The share of its cruise it keeps with something in its jaws. A burst is as fast as ever. */
  laden = 1;
  /** Seconds since its last meal. */
  private fasted = 0;
  readonly knock = new Knock();
  /** Where a bite that emptied it sends it whizzing (balloon.ts), and the seconds it has. */
  flight: Flight | null = null;
  flown = 0;
  private now: Stage = 'swim';
  /** Seconds left of what it is busy with. */
  private left = 0;
  private held = false;
  private early = 0;
  /** For one that winds up: its button went down while it couldn't answer, and still is. It begins as soon as it can. */
  private waits = false;
  /** Its bubbles, with parts of one. */
  private air: number;
  private turnRate = 0;
  /** Where it was when it began to drift. */
  private moored: { x: number; y: number } | null = null;
  /** What its last lunge ended at, for as long as it is dazed by that (bonk.ts). */
  wall: Wall | null = null;
  /** How much of its last twitch is left, 0 to 1, and which way its player pushed then. */
  jerk = 0;
  private pushed = 0;
  /** Seconds its jaws still stay open for a snap, which goes nowhere. */
  private snaps = 0;

  constructor(readonly kind: Kind, private readonly bounds: Bounds, public x: number, public y: number, public heading: number) {
    this.deep = kind.keeps;
    this.air = kind.bubbles;
  }

  get length(): number { return this.kind.length; }
  get speed(): number { return Math.hypot(this.vx, this.vy); }
  get stage(): Stage { return this.now; }
  get bursting(): boolean { return this.now === 'burst'; }
  /** Seconds since it hit a wall, or -1. `struck`: it did just now. */
  get dazed(): number { return this.now === 'dazed' ? DAZED - this.left : -1; }
  get struck(): boolean { return this.now === 'dazed' && this.left === DAZED; }
  /** Seconds since its jaws began to open for a lunge, until that is over. */
  get opened(): number { const { warns } = this.kind; return this.now === 'warn' ? warns - this.left : this.bursting ? warns + this.lasts - this.left : 0; }
  /** How long its burst would last, let go of now, or does. */
  get lasts(): number { const { burst, winds } = this.kind; return winds ? lerp(winds.least, burst.lasts, this.wound) : burst.lasts; }
  /** Its air, 0 to 1. A burst takes one part in `kind.bubbles`. */
  get bubbles(): number { return this.kind.bubbles ? this.air / this.kind.bubbles : 1; }
  /** Whether it has the air for what its button does. */
  get ready(): boolean { return !this.kind.bubbles || this.air >= 1; }

  /** It whizzes about like a balloon let go of: nobody steers it, and nothing gets hold of it. */
  get whizzing(): boolean { return !!this.flight; }
  /** How much further out it can be bitten for what is in it. */
  get girth(): number { return this.whizzing ? 0 : girthOf(this.belly); }
  /** The same, as far forward as its mouth is on a ball that round: what eats, and what is held in its jaws. */
  get snout(): { x: number; y: number; heading: number; length: number; deep: number } {
    const { heading, length, deep } = this, on = Math.max(0, roundOf(this.belly) - length * .41);
    return { x: this.x + Math.cos(heading) * on, y: this.y + Math.sin(heading) * on, heading, length, deep };
  }
  /** How full it is, 0 to 1, as far as that slows it. */
  get full(): number { return clamp(this.belly / FULL); }
  /** `n` more eaten. It gets rounder with each, however many there are. */
  fill(n = 1): void { this.belly += n; this.fasted = 0; }
  /** Whether what it ate has gone down. */
  get settled(): boolean { return this.fasted > SETTLES; }
  /** All of it got out again. */
  emptied(): void { this.belly = 0; }
  /** And it whizzes off. */
  letGo(flight: Flight): void { this.begin('swim', 0); this.flight = flight; this.flown = 0; }
  /** Its jaws have shut on something: it is as slow as after a miss, for `secs`. */
  chew(secs: number): void { this.begin('spent', secs); }

  /** Whether its middle can be at a spot. */
  fits(x: number, y: number): boolean {
    const { margin } = this.kind, b = this.bounds;
    return x >= b.x0 + margin && x <= b.x1 - margin && y >= b.y0 + margin && y <= b.y1 - margin && this.swims(x, y);
  }
  /** The same, whatever the edges of the view say. */
  private swims(x: number, y: number): boolean {
    const { least, room } = this.kind;
    // Both can skim over submerged coral. The hammerhead still needs more room at the shore.
    return navigable(x, y) && (depthOf(x, y) >= least || overReef(x, y)) &&
      depthOf(x - room, y) >= 5 && depthOf(x + room, y) >= 5 && depthOf(x, y - room) >= 5 && depthOf(x, y + room) >= 5;
  }

  tick(dt: number, input: Steering): Act {
    if (this.flight) { this.fly(dt, this.flight, input.fast); return ''; }
    const did = this.act(dt, input.fast) || this.stirs(input);
    this.fasted += dt;
    if (this.settled) this.belly = Math.max(0, this.belly - dt * Math.max(FULL, this.belly) / SLIMS);
    this.moored = null;
    this.swim(dt, input);
    return did;
  }

  /** Keep the button held so a cancelled lunge can't start again until a fresh press. */
  cancelAim(): void {
    if (this.now === 'aim') this.begin('swim', 0);
    this.early = 0; this.waits = false;
  }

  /** Where its nose will go if released now, curled as it is, even along a bank, and the wall that ends it, if one does. */
  foresee(dt = 1 / 60): { x: number; y: number }[] & { wall?: Wall | null } {
    const it = Object.assign(Object.create(Swimmer.prototype) as Swimmer, this, { knock: new Knock() }), nose = this.length * .41, path: { x: number; y: number }[] & { wall?: Wall | null } = [];
    for (;;) {
      const cos = Math.cos(it.heading), sin = Math.sin(it.heading);
      path.push({ x: it.x + cos * nose, y: it.y + sin * nose });
      if (it.now !== 'aim' && it.now !== 'warn' && it.now !== 'burst') { path.wall = it.wall; return path; }
      const way = it.heading + it.curl * it.kind.burst.turn * it.lasts / 2;
      it.tick(dt, { x: Math.cos(way), y: Math.sin(way), fast: false });
    }
  }

  /**
   * Outside a turn it turns the way it is steered at once, but goes no further than a nudge from where it is. Its button,
   * let go of, opens its jaws and they snap shut, as they do in a turn, but it stays there. Gives whether they began to.
   */
  drift(dt: number, input: Steering): boolean {
    if (this.flight) { this.fly(dt, this.flight, input.fast); return false; }
    // Dazed as the turn ended, it comes round by itself, and quickly, before anybody goes home.
    if (this.now === 'dazed' && (this.left -= dt * HURRIES) > 1e-6) { this.held = input.fast; this.loll(dt); return false; }
    this.begin('swim', 0);
    // One that was down as the turn ended has nothing to do with this.
    const { warns } = this.kind, snaps = warns > 0 && !!this.moored && this.held && !input.fast && !this.snaps;
    if (snaps) this.snaps = warns;
    // A button still down when the turn starts is not a press.
    this.held = input.fast; this.early = 0; this.waits = false;
    const from = this.moored ??= { x: this.x, y: this.y }, aim = Math.hypot(input.x, input.y) || 1;
    const gone = ((this.x - from.x) * input.x + (this.y - from.y) * input.y) / aim, pull = NUDGE * Math.max(.02, 1 - Math.max(0, gone) / TETHER) / Math.max(1, aim);
    this.swim(dt, { x: input.x * pull, y: input.y * pull, fast: false });
    return snaps;
  }

  /** Tail first, since the air gets out by its mouth. Where it ends its player has it back, with a press made just before. */
  private fly(dt: number, flight: Flight, pressed: boolean): void {
    const { x, y, vx, vy } = this, was = this.flown, at = spotOn(flight, this.flown += dt, was);
    this.x = at.x; this.y = at.y;
    this.vx = (at.x - x) / dt; this.vy = (at.y - y) / dt;
    this.heading = at.way + Math.PI;
    this.air = Math.min(this.kind.bubbles, this.air + dt / this.kind.refill);
    this.early = pressed && !this.held ? EARLY : Math.max(0, this.early - dt);
    this.held = pressed;
    this.bend = this.turnRate = 0; this.effort = 1.2; this.phase += dt * 40;
    this.moored = null;
    this.knock.tick(dt, at.hit ? vx - this.vx : 0, at.hit ? vy - this.vy : 0, 0);
    if (this.flown < flight.lasts - 1e-6) return;
    this.flight = null;
    this.heading = Math.atan2(Math.sin(this.heading), Math.cos(this.heading));
    this.vx = Math.cos(at.way) * DRIFTS; this.vy = Math.sin(at.way) * DRIFTS;
  }

  private swim(dt: number, input: Steering): void {
    if (this.now === 'dazed') { this.loll(dt); return; }
    this.steer(dt, input);
    const { vx, vy } = this, { warns } = this.kind;
    // Only a lunge is fast and heavy enough for that.
    const wall = this.bursting && warns ? wallAt(this.x, this.y, this.heading, this.length, vx * dt, vy * dt, this.bounds, (x, y) => this.swims(x, y)) : null;
    if (wall) { this.begin('dazed', DAZED); this.wall = wall; this.jerk = this.pushed = 0; this.loll(0); return; }
    this.go(vx * dt, vy * dt);
    this.knock.tick(dt, vx - this.vx, vy - this.vy, this.speed);
    const open = this.now === 'warn' || this.now === 'burst' || this.snaps > 0;
    this.jaws = this.kind.warns ? clamp(this.jaws + (open ? dt / OPENS : -dt / SHUTS)) : 0;
    this.snaps = Math.max(0, this.snaps - dt);
  }

  /** Out of its wits: it drifts off the wall and slowly round, as far as there is room. */
  private loll(dt: number): void {
    const { x, y, dazed } = this, { nx, ny, turn } = this.wall!, v = adrift(dazed) * dt;
    for (const [dx, dy] of [[nx * v, ny * v], [nx * v, 0], [0, ny * v]]) if (this.fits(x + dx, y + dy)) { this.x += dx; this.y += dy; break; }
    this.vx = dt ? (this.x - x) / dt : 0; this.vy = dt ? (this.y - y) / dt : 0;
    this.heading += turn * spins(dazed) * dt;
    this.turnRate = this.bend = this.coil = this.effort = this.snaps = 0;
    this.jaws = clamp(this.jaws - dt / SHUTS);
    this.jerk = Math.max(0, this.jerk - dt / JERKS);
    this.knock.tick(dt, 0, 0, 0);
  }
  /** Dazed, all its player gets out of it is a twitch: one for each press, and for each new way they push. */
  private stirs({ x, y }: Steering): Act {
    if (this.now !== 'dazed') return '';
    const way = Math.hypot(x, y) < .5 ? 0 : 1 + Math.round(Math.atan2(y, x) / Math.PI * 2 + 2) % 4, fresh = this.early >= EARLY || (way > 0 && way !== this.pushed);
    this.pushed = way;
    if (!fresh || this.jerk > .4) return '';
    this.jerk = 1;
    return 'twitch';
  }

  private begin(stage: Stage, lasts: number): void {
    this.now = stage; this.left = lasts;
    if (stage !== 'dazed') this.wall = null;
    if (stage !== 'burst') this.curl = 0;
    if (stage !== 'warn' && stage !== 'burst') this.wound = 0;
  }

  private launch(): Act {
    if (this.kind.bubbles) this.air--;
    if (this.kind.warns) { this.begin('warn', this.kind.warns); return 'warn'; }
    this.begin('burst', this.lasts);
    return 'burst';
  }

  private act(dt: number, pressed: boolean): Act {
    const { kind } = this;
    if (this.now === 'aim') {
      if (pressed) {
        const was = this.wound;
        if (kind.winds) this.wound = Math.min(1, was + dt / kind.winds.secs);
        return was < 1 && this.wound === 1 ? 'wound' : '';
      }
      this.held = false;
      return this.launch();
    }
    let did: Act = '';
    if (kind.bubbles && (this.now === 'swim' || this.now === 'spent' || this.now === 'dazed')) this.air = Math.min(kind.bubbles, this.air + dt / kind.refill);
    // The hair's breadth is for steps that don't add up to a whole time exactly.
    if (this.now !== 'swim' && (this.left -= dt) < 1e-6) {
      if (this.now === 'warn') { this.begin('burst', this.lasts); did = 'burst'; }
      else if (this.now === 'burst') { this.begin(kind.spent ? 'spent' : 'swim', kind.spent); did = 'done'; }
      else this.begin('swim', 0);
    }
    this.waits = !!kind.winds && pressed && (this.waits || !this.held);
    this.early = pressed && !this.held ? EARLY : Math.max(0, this.early - dt);
    this.held = pressed;
    if (this.now !== 'swim' || (!this.early && !this.waits)) return did;
    this.early = 0; this.waits = false;
    if (!this.ready) return 'tired';
    if (kind.warns && pressed) { this.begin('aim', 0); return ''; }
    // A buffered tap may already have been released.
    return this.launch();
  }

  private steer(dt: number, input: Steering): void {
    const { kind, now } = this, ease = (rate: number) => 1 - Math.exp(-dt * rate);
    // Once let go of, a lunge goes its whole way. As its jaws open the stick only curls it, and after that does nothing.
    const lunge = kind.warns > 0 && (now === 'warn' || now === 'burst');
    const aim = Math.min(1, Math.hypot(input.x, input.y)), burst = now === 'burst', strength = burst || lunge ? 1 : aim;
    const angle = Math.atan2(input.y, input.x) - this.heading, turn = aim ? Math.atan2(Math.sin(angle), Math.cos(angle)) : 0;
    // Slow, it can curl round tightly; at speed it carves an arc.
    const [still, fast] = kind.turn, limit = burst ? kind.burst.turn : lerp(still, fast, clamp(this.speed / FAST));
    // Scale *after* limiting, so a light tilt across the nose is a small adjustment even at a right angle.
    // Brake quickly as the stick centres, before the far end of the lane swings past the target.
    const attacking = now === 'aim' || lunge;
    const pressure = attacking ? aim * (.4 + .6 * aim) : 1;
    // Pushed at a spot, it curls until its lunge would end there: half as far round as it will face by then.
    if (now === 'warn') { const to = clamp(turn * 2 / (kind.burst.turn * this.lasts), -1, 1) * pressure; this.curl += clamp(to - this.curl, -dt * kind.curls, dt * kind.curls); }
    this.coil = lerp(this.coil, lunge ? this.curl : 0, ease(lunge ? 24 : 7));
    const wanted = lunge ? 0 : clamp(turn * kind.keen, -limit, limit) * pressure;
    const braking = attacking && (this.turnRate * wanted <= 0 || Math.abs(wanted) < Math.abs(this.turnRate));
    this.turnRate = lunge && burst ? this.curl * limit : lerp(this.turnRate, wanted, ease(braking ? 36 : kind.nimble));
    this.heading += this.turnRate * dt;
    this.bend = lerp(this.bend, lunge ? 0 : clamp(this.turnRate / (still * .67) + turn * pressure * .16, -1, 1), ease(9));

    // A few strokes at cruising pace, then a short glide.
    const stroke = .5 + .5 * Math.cos(this.phase * .5);
    const pace = burst ? kind.burst.speed : kind.cruise * this.laden * (1 - HEAVY * this.full) * (1 - kind.glide * (1 - stroke)) * (now === 'aim' || now === 'warn' ? AIMING : now === 'spent' ? SLOWED : 1);
    const target = lunge ? pace : strength * pace * Math.max(.1, Math.cos(turn));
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
    if (this.now !== 'burst' && this.slide(dx, dy)) return;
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

  /**
   * Swimming, it goes on along whatever is in its way, by how that lies on the whole: a rough shore has nothing in it to
   * catch on. A lunge doesn't: that goes where its outline said.
   */
  private slide(dx: number, dy: number): boolean {
    let nx = 0, ny = 0;
    for (const [cx, cy] of ROUND) if (!this.fits(this.x + cx * FEELS, this.y + cy * FEELS)) { nx -= cx; ny -= cy; }
    const n = Math.hypot(nx, ny);
    if (n < .5) return false;
    nx /= n; ny /= n;
    const into = Math.min(0, dx * nx + dy * ny), ax = dx - into * nx, ay = dy - into * ny;
    // Out round what sticks up in its way.
    for (const out of CLEARS) {
      const x = this.x + ax + nx * out, y = this.y + ay + ny * out;
      if (!this.fits(x, y)) continue;
      const k = this.speed / (Math.hypot(dx, dy) || 1);
      this.x = x; this.y = y; this.vx = ax * k; this.vy = ay * k;
      return true;
    }
    return false;
  }

  /** Eases to the depth of what it is after, or back to its own, and never into the bed. */
  dive(dt: number, to?: number): void {
    const { keeps } = this.kind, deep = lerp(this.deep, to ?? keeps, 1 - Math.exp(-dt * (to === undefined ? 2.5 : 7)));
    this.deep = Math.max(5, Math.min(deep, depthOf(this.x, this.y) - 4));
  }

  captureState(): SwimmerSnap {
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      heading: this.heading,
      deep: this.deep,
      phase: this.phase,
      bend: this.bend,
      effort: this.effort,
      jaws: this.jaws,
      curl: this.curl,
      coil: this.coil,
      wound: this.wound,
      belly: this.belly,
      laden: this.laden,
      stage: this.now,
      left: this.left,
      air: this.air,
      turnRate: this.turnRate,
      fasted: this.fasted,
      jerk: this.jerk,
      snaps: this.snaps,
      wall: this.wall ? { ...this.wall } : null,
      flight: this.flight ? { lasts: this.flight.lasts, n: this.flight.n } : null,
      flown: this.flown,
    };
  }

  applyState(snap: SwimmerSnap, blend = 1): void {
    this.vx = snap.vx;
    this.vy = snap.vy;
    this.deep = snap.deep;
    this.phase = snap.phase;
    this.bend = snap.bend;
    this.effort = snap.effort;
    this.jaws = snap.jaws;
    this.curl = snap.curl;
    this.coil = snap.coil;
    this.wound = snap.wound;
    this.belly = snap.belly;
    this.laden = snap.laden;
    this.left = snap.left;
    this.air = snap.air;
    this.turnRate = snap.turnRate;
    this.fasted = snap.fasted;
    this.jerk = snap.jerk;
    this.snaps = snap.snaps;
    this.wall = snap.wall ? { ...snap.wall } : null;
    this.flown = snap.flown;

    const shouldSnap = blend >= 1 || snap.stage !== this.now || !!snap.flight || !!this.flight || Math.hypot(snap.x - this.x, snap.y - this.y) >= 40;
    if (shouldSnap) {
      this.x = snap.x;
      this.y = snap.y;
      this.heading = snap.heading;
    } else {
      this.x = lerp(this.x, snap.x, blend);
      this.y = lerp(this.y, snap.y, blend);
      this.heading += Math.atan2(Math.sin(snap.heading - this.heading), Math.cos(snap.heading - this.heading)) * blend;
    }
    this.now = snap.stage;
    if (snap.flight) {
      if (!this.flight || this.flight.lasts !== snap.flight.lasts || this.flight.n !== snap.flight.n) {
        this.flight = { lasts: snap.flight.lasts, n: snap.flight.n, spots: [] };
      }
    } else {
      this.flight = null;
    }
  }
}
