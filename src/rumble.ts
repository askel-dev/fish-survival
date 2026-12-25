import { clamp, lerp, TAU } from './grid';
import { strength } from './touch';

/*
 * What a controller lets its player feel. Each animal has a sense of its own: the fish feels the water move, and on a
 * phone its own heart, which a controller shows in its light; the hammerhead feels what is in front of its jaws. Nothing is felt that can't also be seen.
 *
 * It is written down once, and played as well as the controller can: as a waveform in each grip (dualsense.ts), or as
 * how hard two or three motors go, which every browser with rumble knows, or as how long a phone buzzes (phone.ts).
 */

/**
 * How strong each part is, 0 to 1: a deep thud, a light buzz, the rush of water, and what is under the right trigger.
 * `wash` is water along the skin. It is too fine for plain motors, which would only drone, so they leave it out.
 */
export interface Level { low: number; high: number; grain: number; wash: number; trigger: number }
export type Shape = 'flat' | 'fall' | 'rise' | 'swell';
/**
 * `at` and `lasts` are seconds. `hz` is where the deep part begins and ends: one that drops is a blow. `buzz` is the pitch of
 * the light part. `across` is how it moves from hand to hand meanwhile, -1 to 1.
 */
export interface Beat extends Partial<Level> {
  readonly at?: number; readonly lasts: number; readonly shape?: Shape; readonly hz?: readonly [from: number, to: number]; readonly buzz?: number; readonly across?: readonly [from: number, to: number];
}

/*
 * No two may feel alike, not even on plain motors, which have no pitch and no sides: there only the rhythm, the length and
 * which of the two motors it is tell them apart. So what is good and small is light, danger is deep, and only jaws are both
 * at once. tests/rumble.mjs measures it, for what one player can feel in one turn.
 */
export const FEELS = {
  // Who you are: a fish flutters from hand to hand, a hammerhead rolls by.
  fish: [0, .09, .18, .27, .36].map((at, i) => ({ at, lasts: .04, high: .7, buzz: 200, across: i % 2 ? [.8, .8] as const : [-.8, -.8] as const })),
  hunter: [{ lasts: .9, low: .8, shape: 'swell', hz: [36, 50], across: [-1, 1] }],
  join: [{ lasts: .05, high: .6 }],
  ready: [{ lasts: .05, high: .4 }, { at: .12, lasts: .14, low: .6, high: .5, shape: 'fall' }],

  /** Lub-dub, deep, and nothing else is. For a phone: a controller has it in its light. */
  heart: [{ lasts: .1, low: .8, hz: [70, 42] }, { at: .2, lasts: .09, low: .5, hz: [58, 38] }],
  /** One crisp tick. Its weight makes it a thud (`heft`). */
  eat: [{ lasts: .05, low: .35, high: .75, shape: 'flat', hz: [150, 80], buzz: 210 }],
  grow: [{ lasts: .05, high: .75, buzz: 210 }, { at: .1, lasts: .42, high: .7, shape: 'rise', buzz: 130 }, { at: .54, lasts: .09, low: .9, high: .5, hz: [120, 70] }],
  /** A slow swallow: it goes down in two gulps, the second longer. */
  meal: [{ lasts: .07, low: .8, high: .5, hz: [110, 60] }, { at: .27, lasts: .34, low: .7, shape: 'swell', hz: [60, 34] }],
  /** The tail kicks, and the water rushes past. No thud. */
  dash: [{ lasts: .06, high: 1, grain: .7, buzz: 120 }, { at: .06, lasts: .42, high: .25, grain: .9, wash: .8, shape: 'fall', buzz: 90 }],
  /** Two dry clicks: there is nothing left. */
  tired: [{ lasts: .03, high: .5, buzz: 240 }, { at: .13, lasts: .03, high: .5, buzz: 240 }],
  /** A bubble where there was none: three clicks, each stronger and higher, like something wound up. */
  air: [{ lasts: .04, high: .3, buzz: 110 }, { at: .15, lasts: .04, high: .55, buzz: 160 }, { at: .3, lasts: .07, low: .3, high: .9, buzz: 230, trigger: .4 }],
  /** Into the reef: a crack, and pieces of it that rattle after. */
  bump: [{ lasts: .06, low: 1, grain: .8, hz: [95, 40] }, { at: .1, lasts: .04, high: .6, grain: .4, buzz: 180 }, { at: .17, lasts: .04, high: .45, grain: .3, buzz: 150 }, { at: .27, lasts: .03, high: .3, grain: .2, buzz: 170 }],
  /** One grain of the reef, for each bit of the way along it. The faster, the closer together they come. */
  scrape: [{ lasts: .03, high: .35, grain: .5, buzz: 190 }],

  /** What is in front of the jaws, as a hammerhead senses it: a spark, and the nearer the fish the more of them. */
  spark: [{ lasts: .03, high: .6, buzz: 250 }],
  /** The trigger comes up against something: squeeze past this and it attacks. */
  edge: [{ lasts: .05, high: 1, trigger: 1, buzz: 220 }],
  /** The trigger gives way, and the jaws are drawn open notch by notch, quicker and harder, until the lunge (`warns` in swimmer.ts). */
  strike: [
    { lasts: .06, high: .4, trigger: .9 },
    ...[.12, .2, .27, .33, .38, .42].map((at, i) => ({ at, lasts: .03, low: .3 + .12 * i, high: .08 * i, trigger: .3 + .1 * i, hz: [60 + 12 * i, 60 + 12 * i] as const })),
  ],
  /** All of its weight, moving. It doesn't let up until it hits or is over. */
  lunge: [{ lasts: .55, low: 1, grain: .3, hz: [48, 72] }],
  /** Nothing there: the water sags, and closes. */
  miss: [{ at: .08, lasts: .4, low: .4, wash: .6, shape: 'fall', hz: [44, 28] }],
  /** Face first into a wall: all of it at once, nothing while it is folded up, then it swings out again, less and less, and its head goes round (dazed.ts). */
  bonk: [
    { lasts: .13, low: 1, high: 1, grain: .7, trigger: 1, hz: [210, 45] },
    ...[.59, .75, .9, 1.04].map((at, i) => ({ at, lasts: .1, low: .85 - .17 * i, shape: 'swell' as const, hz: [44 + 9 * i, 80 + 9 * i] as const })),
    { at: 1.25, lasts: .34, low: .22, shape: 'swell', hz: [30, 36], across: [-1, 1] }, { at: 1.6, lasts: .34, low: .18, shape: 'swell', hz: [36, 30], across: [1, -1] },
  ],
  /** The lighthouse's light in its eyes: a bright flare in both hands that flickers out. Nothing deep: it doesn't hurt, it only can't see. */
  dazzled: [{ lasts: .2, high: 1, grain: .5, shape: 'fall', buzz: 250 }, ...[.26, .36, .47].map((at, i) => ({ at, lasts: .05, high: .5 - .12 * i, shape: 'fall' as const, buzz: 230 }))],
  /** The same for the fish, whose doing it is: a knock on the glass, and then it giggles. */
  haha: [{ lasts: .05, low: .5, high: .3, hz: [160, 90] }, ...[.45, .54, .63, .72, .81].map((at, i) => ({ at, lasts: .04, high: .75 - .1 * i, buzz: 230 - 18 * i, across: i % 2 ? [.6, .6] as const : [-.6, -.6] as const }))],
  /** Crunch. Crunch. Then what is between the jaws thrashes from side to side, less and less (`TRICKS` in dualsense.ts). */
  bite: [
    { lasts: .09, low: 1, high: 1, grain: .5, trigger: 1, hz: [150, 60] }, { at: .16, lasts: .13, low: 1, high: .7, grain: .4, trigger: .6, hz: [110, 45] },
    { at: .36, lasts: .06, high: .8, buzz: 130, across: [-.9, -.9] }, { at: .46, lasts: .06, high: .6, trigger: .5, buzz: 120, across: [.9, .9] },
    { at: .58, lasts: .05, high: .45, buzz: 105, across: [-.9, -.9] }, { at: .72, lasts: .05, high: .3, buzz: 90, across: [.9, .9] },
  ],
  /** Everything at once, then nothing at all, and then a heart that gives out. */
  bitten: [{ lasts: .24, low: 1, high: 1, grain: .8, hz: [160, 35] }, { at: .62, lasts: .1, low: .6, hz: [60, 38] }, { at: .8, lasts: .09, low: .4, hz: [52, 34] }, { at: 1.3, lasts: .12, low: .3, hz: [46, 28] }],

  /** Like a balloon somebody let go of: it flaps hard and fast from hand to hand, then slower and weaker, and is out of air. */
  whizz: [.26, .31, .36, .42, .48, .55, .62, .71, .81, .93, 1.08].map((at, i) => ({ at, lasts: .025 + .002 * i, high: .95 - .06 * i, grain: .5 - .03 * i, buzz: 190 - 10 * i, across: i % 2 ? [.7, .7] as const : [-.7, -.7] as const })),

  /** A second gone: the ratchet of a clock, three quick knocks in both hands. A heart has two, slower and deeper. */
  clock: [0, .07, .14].map(at => ({ at, lasts: .03, low: .4, high: .6, hz: [120, 90] as const, buzz: 170 })),
  dusk: [{ lasts: 1.4, low: .5, shape: 'swell', hz: [58, 32] }],
  won: [
    { lasts: .06, high: .5, buzz: 130, across: [-.8, -.8] }, { at: .13, lasts: .06, high: .6, buzz: 165, across: [.8, .8] }, { at: .26, lasts: .06, high: .75, buzz: 200, across: [-.8, -.8] },
    { at: .4, lasts: .5, low: .8, high: .9, shape: 'fall', buzz: 240 },
  ],
} as const satisfies Record<string, readonly Beat[]>;
export type Feel = keyof typeof FEELS;
/** These end whatever was going on. */
const CUTS: readonly Feel[] = ['miss', 'bite', 'bitten', 'bonk'];

const SHAPES: Readonly<Record<Shape, (u: number) => number>> = { flat: () => 1, fall: u => (1 - u) ** 1.4, rise: u => u, swell: u => Math.sin(u * Math.PI) };
const MOTORS = ['low', 'high', 'trigger'] as const;
type Motors = Record<typeof MOTORS[number], number>;
const PARTS = ['low', 'high', 'grain', 'wash'] as const;
type Ear = Record<typeof PARTS[number], number>;
const none = (): Motors => ({ low: 0, high: 0, trigger: 0 }), ear = (): Ear => ({ low: 0, high: 0, grain: 0, wash: 0 });
/** How much of something at `side`, -1 to 1, is in the left hand and in the right. In the middle it is whole in both. */
const hands = (side: number): readonly [number, number] => [Math.min(1, 1 - side), Math.min(1, 1 + side)];

/** What weight does to the deep part and to the light one. */
const deep = (heft: number): number => 2 * heft, light = (heft: number): number => 1.6 - 1.2 * heft;

/** Seconds one effect lasts at most. It stops by itself soon after nobody asks for more, even if the page hangs. */
const HOLD = .15;
/** Seconds between two changes: more often than this and a wireless controller falls behind. */
const GAP = .04;
/** The least change worth sending, and the least anybody feels. */
const STEP = .08, FAINT = .03;
/** How strong it all is, as a waveform and on plain motors. More than this and the strongest is cut off, so that all of it feels the same. */
const LOUD = { wave: 1.25, motors: 1 };
/** Samples a second of a waveform, and the pitch of its deep part and its light one. */
export const RATE = 3000;
const LOW = 62, HIGH = 160;
/** How much of each new bit of noise gets into the wash, which makes it soft, and what that costs in strength. */
const SOFT = .27, WET = 2.5;
/** How far weight moves the pitch, up for the lightest and down for the heaviest. */
const WEIGHS = 1.6;
/** Seconds a waveform takes to come and go, so it doesn't crack, and to follow something that goes on. */
const ON = .002, OFF = .004, FOLLOWS = .012;

/** A controller that plays waveforms. `play` is said each frame, and asks for what it needs through `render`. */
export interface Fine { readonly plays: boolean; play(from: Rumble): void }
interface Voice { readonly beat: Beat; readonly k: number; readonly side: number; readonly heft: number; age: number; begun: boolean; turn: number }

/**
 * One controller. A browser plays one effect at a time on it, and a new one ends the one before, so everything is mixed
 * here and sent as one. Call `tick` once each animation frame.
 */
export class Rumble {
  private voices: Voice[] = [];
  private fresh: Voice[] = [];
  /** What goes on in either hand, as last said, and under the trigger. */
  private held = [ear(), ear()] as const; private pressed = 0;
  /** What the motors were last told, for how long, and how long ago. */
  private sent = none(); private lasts = 0; private since = 0;
  private motors?: GamepadHapticActuator;
  /** One driver's missing trigger mustn't turn it off for the next controller. */
  private readonly plain = new WeakSet<GamepadHapticActuator>();
  /** For a waveform: what goes on, what of it has come through, and seconds since it was said. */
  private goal = [ear(), ear()] as const; private now = [ear(), ear()] as const; private stale = 0;
  private turns = { low: 0, high: 0 }; private wet = 0;

  /** Something that happens. `k` is how hard, 0 to 1, `side` where, from the left (-1) to the right (1), and `heft` how heavy: 0 is a tick, 1 a thud, and halfway as it is written. */
  play(what: Feel, k = 1, side = 0, heft = .5): void {
    if (CUTS.includes(what)) { this.voices = []; this.fresh = []; }
    for (const beat of FEELS[what] as readonly Beat[]) this.fresh.push({ beat, k, side, heft, age: -(beat.at ?? 0), begun: false, turn: 0 });
  }
  /** Something that goes on. Said again each frame it does. */
  hum(level: Partial<Level>, side = 0): void {
    hands(side).forEach((k, i) => { for (const p of PARTS) this.held[i][p] += (level[p] ?? 0) * k; });
    this.pressed += level.trigger ?? 0;
  }
  /** Blur can be the last thing we hear before frames stop. */
  stop(): void {
    this.voices = []; this.fresh = []; this.hush();
    for (const e of [...this.goal, ...this.now]) Object.assign(e, ear());
    this.resetMotors();
  }
  private resetMotors(): void {
    if (this.lasts > this.since) void this.motors?.reset?.().catch(() => {});
    this.sent = none(); this.lasts = 0; this.motors = undefined;
  }
  private hush(): void { for (const e of this.held) Object.assign(e, ear()); this.pressed = 0; }

  tick(dt: number, pad?: Gamepad | null, fine?: Fine | null): void {
    const wanted = strength();
    if (!wanted) this.stop();
    if (fine?.plays) {
      this.voices.push(...this.fresh);
      this.held.forEach((e, i) => Object.assign(this.goal[i], e));
      this.fresh = []; this.stale = 0;
      if (this.motors) this.resetMotors();
      this.hush();
      fine.play(this);
      return;
    }
    // Not every browser has it, whatever the types say.
    const motors = pad?.vibrationActuator as (GamepadHapticActuator & { effects?: readonly string[] }) | null | undefined;
    if (!motors?.playEffect) { this.stop(); return; }
    for (const v of this.voices) {
      v.age += dt;
      // A whole click can fall between frames. Give it its full width on the
      // first frame that can play it. Later clicks keep their original times.
      if (!v.begun && v.age >= -1e-6 && (v.beat.shape ?? 'flat') === 'flat' && v.beat.lasts <= .06) v.age = 0;
    }
    this.voices = [...this.voices, ...this.fresh].filter(v => v.age < v.beat.lasts - 1e-6);
    this.fresh = [];
    this.since += dt;

    // Two motors of different weight can't tell left from right.
    const [l, r] = this.held, level: Motors = { low: Math.max(l.low, r.low), high: Math.max(l.high, r.high) + .5 * Math.max(l.grain, r.grain), trigger: this.pressed };
    this.hush();
    let left = MOTORS.some(m => level[m] > FAINT) ? HOLD : 0, begins = false;
    for (const v of this.voices) {
      if (v.age < -1e-6) continue;
      const { lasts, shape = 'flat', low = 0, high = 0, grain = 0, trigger = 0 } = v.beat, k = v.k * SHAPES[shape](Math.max(0, v.age) / lasts);
      level.low += low * k * deep(v.heft); level.high += (high * light(v.heft) + .5 * grain) * k; level.trigger += trigger * k;
      left = Math.max(left, lasts - v.age);
      if (!v.begun) begins = v.begun = true;
    }
    // The trigger's own motor is right under the finger, and strong enough.
    for (const m of MOTORS) level[m] = clamp(level[m] * wanted * (m === 'trigger' ? 1 : LOUD.motors));

    const rest = this.lasts - this.since;
    if (MOTORS.every(m => level[m] <= FAINT)) {
      if (this.motors) this.resetMotors();
      return;
    }
    const differs = this.since >= GAP - 1e-6 && MOTORS.some(m => Math.abs(level[m] - this.sent[m]) > STEP), runsOut = rest < GAP && left > rest + .01;
    if (!begins && !differs && !runsOut) return;
    this.motors = motors; this.sent = level; this.since = 0; this.lasts = Math.min(HOLD, left);
    void this.send(motors, level, Math.round(this.lasts * 1000));
  }

  private async send(motors: GamepadHapticActuator & { effects?: readonly string[] }, level: Motors, duration: number): Promise<void> {
    const { low, high, trigger } = level;
    if (!this.plain.has(motors) && motors.effects?.includes('trigger-rumble')) {
      try { await motors.playEffect('trigger-rumble', { duration, strongMagnitude: low, weakMagnitude: high, leftTrigger: 0, rightTrigger: trigger }); return; }
      catch {
        // Never replay a superseded beat, including after a pause.
        if (this.sent !== level || !strength()) return;
        this.plain.add(motors);
        duration -= Math.round(this.since * 1000);
        if (duration <= 0) return;
      }
    }
    // Without a motor in the trigger, it is felt in the grips.
    try { await motors.playEffect('dual-rumble', { duration, strongMagnitude: clamp(low + Math.max(0, trigger - .5) * .7), weakMagnitude: clamp(high + trigger * .6) }); }
    catch { /* Feedback is optional. */ }
  }

  /** Whether a waveform would be flat. */
  get silent(): boolean { return !this.voices.length && [...this.goal, ...this.now].every(e => PARTS.every(p => e[p] < .01)); }

  /** The waveform from here on: left and right in turn, `RATE` of each a second. Time goes by as it is made. */
  render(out: Int8Array): void {
    const step = 1 / RATE, ease = 1 - Math.exp(-step / FOLLOWS), loud = LOUD.wave * strength(), { turns } = this;
    for (let i = 0; i < out.length; i += 2) {
      let l = 0, r = 0;
      const noise = Math.random() * 2 - 1, soft = (this.wet += (noise - this.wet) * SOFT) * WET;
      for (const v of this.voices) {
        const { age, beat: { lasts, shape = 'flat', hz, buzz: tone = HIGH, across, low = 0, high = 0, grain = 0, wash = 0, trigger = 0 } } = v;
        v.age += step;
        if (age < 0 || age >= lasts) continue;
        v.begun = true;
        const u = age / lasts, k = v.k * SHAPES[shape](u) * Math.min(1, age / ON, (lasts - age) / OFF), [a, b] = hands(clamp(v.side + (across ? lerp(across[0], across[1], u) : 0), -1, 1));
        const pitch = WEIGHS ** (1 - 2 * v.heft);
        v.turn += (hz ? lerp(hz[0], hz[1], u) : LOW) * pitch * step;
        const buzz = Math.sin(age * tone * pitch * TAU), s = k * (low * deep(v.heft) * Math.sin(v.turn * TAU) + high * light(v.heft) * buzz + grain * noise + wash * soft);
        l += s * a; r += s * b + k * trigger * buzz;
      }
      // What isn't said again fades out.
      if ((this.stale += step) > HOLD) for (const e of this.goal) Object.assign(e, ear());
      turns.low = (turns.low + LOW * step) % 1; turns.high = (turns.high + HIGH * step) % 1;
      const thud = Math.sin(turns.low * TAU), buzz = Math.sin(turns.high * TAU);
      this.now.forEach((e, j) => { for (const p of PARTS) e[p] += (this.goal[j][p] - e[p]) * ease; });
      const [a, b] = this.now;
      l += a.low * thud + a.high * buzz + a.grain * noise + a.wash * soft; r += b.low * thud + b.high * buzz + b.grain * noise + b.wash * soft;
      // Too much at once is rounded off, not cut.
      out[i] = Math.round(Math.tanh(l * loud) * 127); out[i + 1] = Math.round(Math.tanh(r * loud) * 127);
    }
    this.voices = this.voices.filter(v => v.age < v.beat.lasts);
  }
}

/** How far a fish has to curl before the water is felt, and the speed at which it is felt in full. */
const CURLS = .4, SWIFT = 90;
/** How much of the water each stroke of its tail is, at full effort. */
const STROKE = .16;
/** Its own swimming: the water sways from hand to hand with its tail, and rests while it glides. The more `danger`, the stiller: it holds its breath. For `hum`. */
export function strokes({ phase, effort }: { phase: number; effort: number }, danger: number): readonly [Partial<Level>, number] {
  const sway = Math.sin(phase);
  return [{ wash: STROKE * clamp(effort) * Math.abs(sway) * (1 - danger) }, .9 * Math.sign(sway)];
}
/** The water a fish throws aside in a hard turn, on the outside of it. For `hum`. */
export function turning({ heading, bend, speed }: { heading: number; bend: number; speed: number }): readonly [Partial<Level>, number] {
  return [{ wash: .45 * clamp((Math.abs(bend) - CURLS) / (1 - CURLS)) * clamp(speed / SWIFT) }, .8 * Math.sign(bend) * Math.sin(heading)];
}

/** Seconds from one heartbeat to the next, at ease and in the greatest danger. */
const CALM = 1.05, RACING = .4;
/** Less danger than this is not felt. */
const UNEASY = .12;
/** Seconds it takes to get over the worst fright. */
const SETTLES = 4;
/** The fish's heart: louder and quicker the nearer the danger, 0 to 1. It is up at once, and comes down slowly: a narrow escape is felt for a while. */
export class Heart {
  private due = 0; private dread = 0;
  /** How frightened it is, 0 to 1. */
  get fear(): number { return this.dread; }
  tick(dt: number, danger: number, beat: (k: number) => void): void {
    this.dread = Math.max(danger, this.dread - dt / SETTLES);
    this.due = Math.max(0, this.due - dt / lerp(CALM, RACING, this.dread));
    if (this.dread < UNEASY || this.due) return;
    this.due = 1;
    beat(lerp(.35, 1, this.dread));
  }
  /** Another life: nothing has happened yet. */
  rest(): void { this.due = this.dread = 0; }
}

/** Seconds from one spark to the next, with the fish at the far end of the outline and right at the jaws. */
const FAR = .3, NEAR = .09;
/** What a hammerhead senses of the fish it aims at, `near` being how near, 0 to 1. */
export class Sparks {
  private due = 0;
  tick(dt: number, near: number | null, spark: (k: number) => void): void {
    // Crossing the edge of the outline mustn't bypass the gap between sparks.
    this.due = Math.max(0, this.due - dt);
    if (near === null || this.due > 1e-6) return;
    this.due = lerp(FAR, NEAR, near);
    spark(lerp(.6, 1, near));
  }
}
