import { Antics, type Act, type Did } from './antics';
import { HOLD, STICKS } from './bonk';
import { bubbles } from './bubbles';
import { orangeFish } from './cast';
import { Dazed } from './dazed';
import { drawAbove, type Above } from './fish-above';
import { MAT } from './fish-above-plans';
import { eyeSize } from './goggle';
import { TAU, clamp, hash, lerp, smooth } from './grid';
import { depthOf } from './ground';
import { ink, lit, type Color } from './kit';
import type { Env } from './light';
import type { Stand } from './lobby';
import { BROAD, TALL } from './logo';
import { cut, type Cut, type Dots } from './name';
import type { Painter } from './painter';
import { P } from './palette';
import { drawLarge, drawLargeEyes, drawLargeJaws, sunk, veiled, type Body, type Put } from './shark-large';
import { Shoals } from './shoal';

/*
 * The reef behind the title and the joining screen, and the two animals in it. The name plops into the water a letter at a time,
 * and then those two come by: antics.ts has what they do, and this is how it looks and what it does to the name, the water and
 * the button. On the joining screen they swim to the places it has for them, and are dim shapes in the deep until somebody takes them.
 */
/** The middle of the view: deep water to the left of it for the hunter, the reef to the right for the fish. */
export const HERE = { x: 1218, y: 1262 } as const;
/** How long the orange fish is on the joining screen, and how many times its size the hammerhead: this close, both look their part. */
const LONG = 64, LARGE = 1.55;
/** The way it faces there. */
const SLANT = -.22;
/** Seconds the name takes to go once somebody plays. */
const CROSS = 1.15;
/** Seconds it takes the hammerhead to come up out of the water and to go under, so that its colours don't jump. */
const RISES = .1, SINKS = .3;
/** Swimming faster than this, in pixels a second, leaves foam, a puff every so many pixels. */
const FOAMS = 190, PUFFS = 8;

/** What is to be heard, and how far to the left or right. `bop` is the fish on the button, which goes down for it. */
export interface Cue { readonly what: Did['what']; readonly pan: number }

const CRUMBS = ['#ff9d2a', '#ff9d2a', '#ffc98a', '#fff6d6', '#d63a20', '#ffe27a'].map(ink);

/** `lean` is how far it has rolled over, and `turns` how fast. */
interface Afloat { readonly was: Cut; readonly now: Cut; /** Seconds until it hits the water. */ lands: number; landed: boolean; y: number; vy: number; x: number; vx: number; lean: number; turns: number; readonly jolts: { in: number; by: number; lean: number }[] }
interface Ring { readonly x: number; readonly y: number; readonly r: number; age: number; readonly lasts: number; readonly seed: number }
interface Crumb { x: number; y: number; z: number; vx: number; vy: number; vz: number; readonly c: Color; readonly big: number; wet: number }
interface Puff { x: number; y: number; readonly vx: number; readonly vy: number; age: number; readonly big: number; readonly seed: number }
interface Bubble { x: number; y: number; readonly vx: number; age: number; readonly lasts: number; readonly big: boolean }

export class Backdrop {
  /** What is to be heard of it, since the last tick. */
  cues: Cue[] = [];
  readonly antics: Antics;
  /** Seconds since it opened. */
  private t = 0;
  private readonly shoals = new Shoals(8);
  private readonly dazed = new Dazed();
  private readonly arts = new Map<number, Above>();
  private w = 440; private h = 248;
  private pad = { x: 220, y: 202, w: 79, h: 20 };
  private letters: Afloat[] = [];
  private logo = { x: 0, y: 0, w: 0, h: 0 };
  private mouth = { x: 0, y: 0 }; private hole = { x: 0, y: 0 };
  private rings: Ring[] = []; private crumbs: Crumb[] = []; private puffs: Puff[] = []; private bubbles: Bubble[] = [];
  private shake = 0;
  /** How far the name is on its way out of the picture. */
  private cross = 1;
  /** Nothing is thrown about, for whoever would rather have it still. */
  private calm = false;
  private shark: Body = { x: 0, y: 0, h: 0, size: 2, by: 0, deep: 5 }; private fish: Body = { x: 0, y: 0, h: 0, size: 64, by: 0, deep: 5 };
  /** How far the hammerhead has come up over the letters, 0 to 1. */
  private above = 0;
  private fresh = true;
  /** How far each has swum since its last puff of foam, and how many there have been. */
  private went = { fish: 0, shark: 0 }; private puffed = 0;
  private passer: { x: number; y: number } | null = null;
  private stands: readonly Stand[] = []; private u = 3;
  /** The view as it was drawn last. */
  private across = 440; private down = 248;

  /** `titled`: it opens with the name, and not on the joining screen. */
  constructor(private titled = true) { this.shoals.reseed(31); this.antics = new Antics(titled); this.antics.passes = () => this.passer; }

  /** Whether the button may come. */
  get asks(): boolean { return this.titled && (this.calm || this.antics.asks); }
  /** Whether all that it opens with is over, and there is time for other work. */
  get settled(): boolean { return this.antics.settled; }
  /** The middle of the title's button and half its size, in art pixels, for the water round it and for the fish. */
  get button(): { x: number; y: number; w: number; h: number } { return this.pad; }
  set button(b) { this.pad = b; this.tell(); }
  /** Somebody's hand is at (x, y), in art pixels. */
  point(x: number, y: number): void { if (this.titled && !this.calm) this.antics.point(x, y); }
  /** One of the acts, now. For looking at them. */
  perform(act: Act): void { this.antics.perform(act); }

  /** For a page of `w` by `h` art pixels. */
  fit(w: number, h: number): void {
    if (this.letters.length && w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const broad = w / h > .95, base = broad ? BROAD : TALL, whole = base.map(r => ({ ...r, whole: true }));
    const wide = Math.round(broad ? Math.min(w * .6, h * 1.12) : Math.min(w * .66, h * .42)), made = cut(whole, wide, { bite: base, deep: wide > 200 ? 3 : 2 });
    // It leaves a little more room on the right, where the hammerhead is.
    this.logo = { x: Math.round((w - made.w) / 2 - w * (broad ? .02 : .04)), y: Math.round(h * (broad ? .37 : .3) - made.h / 2), w: made.w, h: made.h };
    this.mouth = { x: this.logo.x + made.mouth[0], y: this.logo.y + made.mouth[1] };
    this.hole = holeOf(made.letters[10], this.logo);
    const old = this.letters;
    this.letters = made.letters.map((was, i) => ({ was, now: made.bitten[i], lands: old[i]?.lands ?? .2 + i * .055, landed: old[i]?.landed ?? false, y: 0, vy: 0, x: 0, vx: 0, lean: 0, turns: 0, jolts: [] }));
    this.tell();
  }

  private get scale(): number { return clamp(Math.min(this.w / 215, this.h / 122), 1.15, 2.3); }
  private get long(): number { return Math.round(clamp(Math.min(this.w / 440, this.h / 248) * 72, 46, 74)); }
  /** The page as it is now, for the two in it. */
  private tell(): void {
    const { w, h, logo, mouth, hole, pad: button, letters, scale: size, long } = this;
    if (!letters.length) return;
    const art = this.art(long), eye = art.plan.dots.find(d => d.mat === MAT.eye)!, r = eyeSize(long);
    this.antics.fit({
      w, h, logo, mouth, hole, button, size, long, eye: { ahead: art.len / 2 - eye.x - r * .55, aside: Math.abs(eye.y) + r * .42 },
      letters: letters.map(({ was }) => ({ x: logo.x + was.x, y: logo.y + was.y, w: was.wide / 2, h: Math.max(...was.foot.map(f => f[1])) - was.y })),
    });
  }

  /** To the joining screen, or back to the name. */
  go(on: boolean): void {
    // From one screen without the name to the next there is none to go.
    if (on === this.titled) this.cross = 0;
    this.titled = !on; this.cues = [];
    if (on) this.antics.moor(this.places, this.calm); else this.antics.home(this.calm);
    if (!on) this.letters.forEach((l, i) => { l.lands = this.calm ? 0 : .3 + i * .045; l.landed = this.calm; l.y = l.vy = l.lean = l.turns = 0; l.jolts.length = 0; });
  }

  private readonly places = { fish: () => this.stand('fish') ?? this.waits({ ...this.antics.nook, h: -.42 }, 0), shark: () => this.stand('hunter') ?? this.waits(this.antics.lair, 2) };
  /** Where there is no place for them they hang about at home. */
  private waits({ x, y, h }: { x: number; y: number; h: number }, k: number): { x: number; y: number; h: number } { const { t } = this; return { x: x + Math.sin(t * .7 + k) * 4, y: y + Math.sin(t * .9 + k) * 3, h: h + Math.sin(t * .6 + k) * .1 }; }
  /** Where the joining screen has one of them, and how it is lit there. */
  private stand(side: 'hunter' | 'fish'): Body | null {
    const i = this.stands.findIndex(s => s.side === side), s = this.stands[i], { t, u } = this;
    if (!s) return null;
    const x = s.x / u + s.off * 9 + Math.sin(t * .7 + i * 2) * 2, y = s.y / u + Math.sin(t * .9 + i) * 2;
    return side === 'hunter' ? { x, y, h: -.16 + s.off * .1, size: clamp(s.wide / u / 70, 1, LARGE), by: .5 * (1 - s.up), deep: lerp(85, 5, s.up) } : { x, y, h: SLANT, size: LONG, by: .62 * (1 - s.up), deep: lerp(60, 5, s.up) };
  }

  /* ---------------------------------------------------------------- what happens */

  private splash(x: number, y: number, r: number, lasts = .7): void { this.rings.push({ x, y, r, age: 0, lasts, seed: this.rings.length * 7 + Math.round(x) }); }
  /** Shakes the letters, most at `x`. */
  private rattle(x: number, by: number): void { for (const l of this.letters) { const far = Math.abs(l.was.x + this.logo.x - x) / this.logo.w; l.jolts.push({ in: far * .2, by: by * Math.exp(-far * 2.4), lean: 0 }); } }
  /** A wave from the side at `x` runs through them, and each goes up on it and rocks. */
  private wave(x: number): void { for (const l of this.letters) { const far = Math.abs(l.was.x + this.logo.x - x) / this.w; l.jolts.push({ in: .02 + far * .5, by: -1.15 * (1 - far * .45), lean: (x > 0 ? -2.6 : 2.6) * (1 - far * .4) }); } }
  private blow(x: number, y: number, n: number, wide: number): void { for (let i = 0; i < n; i++) this.bubbles.push({ x: x + (hash(i, Math.round(x)) - .5) * wide, y: y + (hash(i, Math.round(y) + 9) - .5) * wide * .6, vx: (hash(i, 77) - .5) * 16, age: -i * .05, lasts: .8 + hash(i, 5) * .7, big: hash(i, 8) > .5 }); }

  private spill(x: number, y: number, n: number, far: number): void { for (let i = 0; i < n; i++) { const k = i + n * 3, a = hash(k, 3) * TAU, v = (20 + hash(k, 4) * 75) * far; this.crumbs.push({ x, y, z: 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .7, vz: (50 + hash(k, 5) * 90) * (.4 + .6 * far), c: CRUMBS[i % CRUMBS.length], big: hash(k, 6) > .6 && far === 1 ? 3 : 2, wet: 0 }); } }
  /** What comes of something that one of them did. */
  private takes({ what, x, y, wall, letter }: Did): void {
    const { mouth, pad, shark } = this;
    this.cues.push({ what, pan: clamp(x / this.w * 2 - 1, -1, 1) });
    if (what === 'bonk') {
      this.dazed.size = this.scale;
      this.dazed.hit({ ...wall!, x: Math.round(HERE.x - this.across / 2) + x, y: Math.round(HERE.y - this.down / 2) + y });
      this.shake = 7; this.wave(x); this.blow(x + wall!.nx * 26, y, 10, 60);
    } else if (what === 'bite') {
      this.shake = 5; this.rattle(mouth.x, 1.5); this.splash(mouth.x, mouth.y + 6, 30, .9); this.splash(mouth.x, mouth.y + 6, 18, .6);
      this.spill(mouth.x, mouth.y + 4, 34, 1);
    } else if (what === 'snap') { this.rattle(shark.x, .6); this.shake = 2; this.splash(x, y, 20); }
    else if (what === 'chew') this.spill(x, y, 4, .45);
    else if (what === 'gulp') this.blow(x, y, 5, 18);
    else if (what === 'fright') this.blow(x, y, 6, 26);
    else if (what === 'bop') {
      // The water gives way all round it.
      this.splash(x, pad.y - pad.h, 13, .5); this.blow(x, pad.y - pad.h - 4, 3, 14);
      for (let i = 0; i <= 6; i++) this.splash(pad.x + (i / 3 - 1) * pad.w, pad.y + pad.h - 2, i % 6 ? 12 : 17, .75);
      for (const side of [-1, 1]) this.splash(pad.x + side * (pad.w + 2), pad.y - pad.h * .3, 13, .65);
    } else if (what === 'wobble' && letter !== undefined) this.letters[letter]?.jolts.push({ in: 0, by: -.5, lean: 2.6 }, { in: .22, by: .2, lean: -2.2 });
  }

  /** `u` is how many of the page's pixels an art pixel is. `calm` is for whoever would rather have it still: the name is there at once, bitten, and the two only drift. */
  tick(dt: number, stands: readonly Stand[], u: number, night: boolean, calm: boolean): void {
    const { logo, antics } = this;
    this.stands = stands; this.u = u;
    if (calm !== this.calm) {
      this.calm = calm;
      if (calm) for (const l of this.letters) { l.lands = 0; l.landed = true; l.jolts.length = 0; }
      if (this.titled) antics.home(calm);
    }
    if (this.fresh && !this.titled) antics.moor(this.places, true);
    this.t += dt;
    this.shoals.tick(dt, this.t, HERE.x, HERE.y, this.w, this.h, night);
    this.passer = this.nearby();

    antics.tick(dt);
    for (const d of antics.did.splice(0)) this.takes(d);
    this.dazed.tick(this.titled ? dt : dt * 3);
    // By small steps, or a slow frame would throw them about.
    for (let n = Math.ceil(dt * 90), i = 0; i < n; i++) this.rock(dt / n);
    if (this.titled) for (const l of this.letters) if (!l.landed && l.lands <= 0) { l.landed = true; l.vy = 60; this.splash(logo.x + l.was.x, logo.y + l.was.y + l.was.wide * .2, l.was.wide * .62 + 5); }
    this.shake = calm ? 0 : Math.max(0, this.shake - dt * 14);
    for (const r of this.rings) r.age += dt / r.lasts;
    this.rings = this.rings.filter(r => r.age < 1);
    for (const c of this.crumbs) {
      if (c.wet) { c.wet += dt; c.x += c.vx * dt * .04; c.y += c.vy * dt * .04; continue; }
      c.vz -= 330 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.z <= 0) { c.z = 0; c.wet = .001; this.splash(c.x, c.y, 4, .4); }
    }
    this.crumbs = this.crumbs.filter(c => c.wet < 2.6);
    for (const p of this.puffs) { p.age += dt / .6; p.x += p.vx * dt; p.y += p.vy * dt; }
    this.puffs = this.puffs.filter(p => p.age < 1);
    for (const b of this.bubbles) { b.age += dt; if (b.age > 0) { b.x += (b.vx * Math.exp(-b.age * 2) + Math.sin(b.age * 11 + b.vx) * 5) * dt; b.y -= 26 * dt; } }
    this.bubbles = this.bubbles.filter(b => b.age < b.lasts);
    this.cross = Math.min(1, this.cross + (calm ? 1 : dt / CROSS));
    this.poses(dt);
    this.fresh = false;
  }
  /** Where they are now, as large and as deep as this screen has them. */
  private poses(dt: number): void {
    const { antics } = this, k = this.fresh || this.calm ? 1 : 1 - Math.exp(-dt * 5);
    for (const who of ['fish', 'shark'] as const) {
      const body = this[who], small = who === 'fish', side = small ? 'fish' : 'hunter', stand = this.titled ? null : this.stand(side), { x, y, h, speed } = antics.at(who), to = stand ?? { size: small ? this.long : this.scale, by: 0, deep: 5 };
      Object.assign(body, { x, y, h, size: lerp(body.size, to.size, k), by: lerp(body.by, to.by, k), deep: lerp(body.deep, to.deep, k) });
      // Whoever is taken wakes up, and once they are ready it can hardly wait.
      const taken = stand && this.stands.find(s => s.side === side);
      if (taken) antics[who].thrill = Math.max(antics[who].thrill, taken.up * .17 + taken.off * .4);
      // Foam behind a dash.
      if (speed < FOAMS || this.calm || !this.titled || (!small && antics.wall)) { this.went[who] = 0; continue; }
      for (this.went[who] += speed * dt; this.went[who] > PUFFS; this.went[who] -= PUFFS) {
        const n = ++this.puffed, back = (small ? body.size * .42 : 34 * body.size) - this.went[who], aside = (hash(n, 3) - .5) * (small ? 9 : 20), c = Math.cos(h), s = Math.sin(h);
        this.puffs.push({ x: x - c * back - s * aside, y: y - s * back + c * aside, vx: -s * aside * 1.4, vy: c * aside * 1.4, age: 0, big: (small ? 4 : 6) * clamp(speed / 420, .5, 1), seed: n });
      }
    }
    this.above = clamp(this.above + (antics.leaps ? dt / RISES : -dt / SINKS));
  }
  /** One of the small fish not far from the two, to look at. */
  private nearby(): { x: number; y: number } | null {
    const x0 = HERE.x - this.w / 2, y0 = HERE.y - this.h / 2, { x, y } = this.fish;
    let best: { x: number; y: number } | null = null, least = 150;
    for (const { fish } of this.shoals.schools) for (const f of fish) { const far = Math.hypot(f.x - x0 - x, f.y - y0 - y); if (far < least && far > 30) { least = far; best = { x: f.x - x0, y: f.y - y0 }; } }
    return best;
  }
  /** The letters bob. What was thrown at them arrives, and whatever swims by under one lifts it and rolls it over, the more the faster. */
  private rock(dt: number): void {
    const { logo, titled, calm } = this, swims = titled && !calm ? [this.antics.at('fish'), this.antics.at('shark')] : [];
    for (const l of this.letters) {
      if (titled) l.lands -= dt;
      for (const j of l.jolts) if ((j.in -= dt) <= 0) { l.vy += 130 * j.by; l.vx -= 60 * Math.max(0, j.by); l.turns += j.lean; }
      for (let i = l.jolts.length; i--;) if (l.jolts[i].in <= 0) l.jolts.splice(i, 1);
      const half = l.was.wide * .5 + 6, x = logo.x + l.was.x, y = logo.y + l.was.y;
      if (l.landed) for (const s of swims) {
        const near = clamp(1.5 - Math.abs(s.x - x) / half) * clamp(1.5 - Math.abs(s.y - y) / (half * 1.2)), v = Math.min(s.speed, 420) * near;
        l.vy -= v * 3.4 * dt; l.turns += Math.cos(s.h) * v * .075 * dt;
      }
      l.vy += (-420 * l.y - 11 * l.vy) * dt; l.y += l.vy * dt; l.vx += (-420 * l.x - 11 * l.vx) * dt; l.x += l.vx * dt;
      l.turns += (-300 * l.lean - 7 * l.turns) * dt; l.lean = clamp(l.lean + l.turns * dt, -.16, .16);
    }
  }

  /* ---------------------------------------------------------------- the picture */

  private art(size: number): Above { const n = Math.round(size), had = this.arts.get(n) ?? orangeFish(n); this.arts.set(n, had); return had; }
  private lettersAt(each: (l: Afloat, cut: Cut, x: number, y: number, i: number) => void): void {
    const { titled, cross, logo, t, h, calm } = this;
    this.letters.forEach((l, i) => {
      // Out of the air they come, and that way they go.
      const up = titled ? Math.max(0, l.lands) / .24 : Math.max(0, cross * CROSS - i * .018 - .04) / .26, rise = titled ? Math.min(1, up) : up * up;
      if (up >= 1) return;
      each(l, this.antics.bitten ? l.now : l.was, logo.x + l.x, logo.y + l.y + (l.landed && !calm ? Math.sin(t * 1.5 + i * .8) : 0) - rise * (logo.y + logo.h + h * .12), i);
    });
  }

  draw(view: Painter, env: Env): void {
    const { t, shoals, shark, fish, antics, dazed, rings, crumbs, pad: button, calm } = this, { look, eyes, wall } = antics, one = antics.at('shark'), other = antics.at('fish');
    const cx = Math.round(HERE.x - view.w / 2), cy = Math.round(HERE.y - view.h / 2), jolt = this.shake;
    this.across = view.w; this.down = view.h;
    // The letters are lit like a sign: a cloud's shadow on them would only look like dirt.
    const dots = (v: Painter, { at, color }: Dots, x: number, y: number, { was, lean }: Afloat) => { for (let i = 0; i < color.length; i++) { const [a, b] = rolled(at[i * 2], at[i * 2 + 1], was, lean); v.foam(cx + x + a, cy + y + b, lit(color[i])); } };
    const hunter = (put: Put) => { drawLarge(put, shark, one.beat, one.bend, one.stroke); drawLargeEyes(put, shark, look.x, look.y, look.lid, look.wide, antics.jaws, one.bend, look.out); };
    const deep = depthOf(cx + shark.x, cy + shark.y), reeling = wall && { x: cx + shark.x, y: cy + shark.y, heading: shark.h, wall: { ...wall, x: cx + wall.x, y: cy + wall.y }, dazed: antics.dazed, jerk: 0 };
    view.paint({
      x: cx + Math.round(Math.sin(t * 71) * jolt), y: cy + Math.round(Math.cos(t * 83) * jolt * .7), t, env, glows: [],
      under: v => {
        shoals.draw(v);
        bubbles(v, t, false);
        dazed.left(v, calm);
        const sx = cx + shark.x, sy = cy + shark.y, fx = cx + fish.x, fy = cy + fish.y;
        v.fishShade(sx, sy, shark.h, 64 * shark.size, 26 * shark.size, 40);
        for (const c of crumbs) if (c.wet > 0) for (let j = 0; j < c.big; j++) for (let i = 0; i < c.big; i++) v.under(cx + c.x + i, cy + c.y + j, sunk(c.c, c.wet / 3), Math.round(4 + c.wet * 30));
        if (reeling) dazed.draw(v, reeling, antics.t, env.night > .5, calm); else if (!this.above) hunter((x, y, c) => v.under(sx + x, sy + y, c, Math.round(shark.deep), true));
        const art = this.art(fish.size), put: Put = (x, y, c) => v.under(fx + x, fy + y, sunk(c, fish.by), Math.round(fish.deep), true), taken = this.titled ? undefined : this.stands.find(s => s.side === 'fish');
        v.fishShade(fx, fy, fish.h, art.len, art.wide, 12);
        drawAbove(art, fish.h, other.beat, other.bend, put, 0, other.stroke);
        eyes.on(art, fish.h, other.beat, other.bend, other.stroke, put);
        for (const { x, y, age, lasts, big } of this.bubbles) if (age > 0 && age < lasts - .1) {
          const dot = (i: number, j: number, c: Color) => v.under(cx + x + i, cy + y + j, c, 2, true);
          dot(0, 0, P.foam[2]); dot(1, 0, P.teal[3]); dot(0, 1, P.teal[3]); dot(1, 1, P.teal[1]);
          if (big) { dot(-1, 0, P.teal[3]); dot(-1, 1, P.teal[1]); dot(0, -1, P.teal[3]); dot(1, -1, P.teal[2]); }
        }
        if (taken && taken.up > .5) v.halo(fx, fy, { rgb: [1, .6, .24], r: 40, k: .7 * taken.up });
      },
      surface: v => {
        bubbles(v, t, true);
        for (const { x, y, r, age, seed } of rings) {
          const R = r * (.35 + .75 * Math.sqrt(age)), n = Math.ceil(R * 5);
          for (let i = 0; i < n; i++) { const a = i / n * TAU, h = hash(Math.floor(a * 7), seed); if (h > age * 1.1) for (let j = 0; j < (age < .35 ? 2 : 1); j++) v.foam(cx + x + Math.cos(a) * (R - j), cy + y + Math.sin(a) * (R - j) * .72, P.foam[age < .5 ? 2 : 1], true); }
        }
        for (const { x, y, age, big, seed } of this.puffs) for (let i = 0; i < 7; i++) {
          const a = hash(i, seed) * TAU, r = big * (.35 + Math.sqrt(age)) * (.3 + .7 * hash(seed, i));
          if (hash(seed + 3, i) > age * 1.05) v.foam(cx + x + Math.cos(a) * r, cy + y + Math.sin(a) * r * .8, P.foam[age < .35 ? 2 : 1], true);
        }
        for (const { x, y, age, lasts } of this.bubbles) if (age >= lasts - .1) for (const [i, j] of [[-1, 0], [2, 0], [0, -1], [1, 1]]) v.foam(cx + x + i, cy + y + j, P.foam[2]);
        // The water laps at the foot of whatever floats on it.
        const lap = (x: number, y: number, i: number) => { const s = Math.sin(x * .33 + t * 1.7 + i) + Math.sin(x * .13 - t * 1.1); if (s > .35) v.foam(cx + x, cy + y + 1, P.foam[s > 1.1 ? 2 : 1], true); if (s > 1.35) v.foam(cx + x, cy + y + 2, P.foam[1], true); };
        this.lettersAt((l, c, x, y, i) => { if (l.landed && this.titled) for (const [a, b] of c.foot) lap(Math.round(x) + a, Math.round(y) + b, i); });
        if (this.asks && t > 1) for (let x = -button.w; x <= button.w; x++) lap(Math.round(button.x) + x, Math.round(button.y + button.h - Math.max(0, Math.abs(x) - button.w + 6)) + 1, 3);
      },
      over: v => {
        this.lettersAt((l, c, x, y) => dots(v, c.line, x, y, l));
        this.lettersAt((l, c, x, y) => dots(v, c.face, x, y, l));
        const put: Put = (x, y, c) => v.foam(cx + shark.x + x, cy + shark.y + y, c);
        if (this.above && !wall) hunter(this.above < 1 ? (x, y, c) => put(x, y, veiled(c, 1 - this.above, deep)) : put);
        if (!wall) drawLargeJaws(put, shark, antics.jaws);
        if (reeling) {
          // Just before it is let go of and goes under again, its colours do.
          const { dazed: age } = reeling, under = age < HOLD + STICKS ? smooth((age - HOLD - STICKS + .14) / .13) : 0;
          dazed.face(v, reeling, under ? c => veiled(c, under, deep) : undefined); dazed.stars(v, reeling, antics.t, calm);
        }
        for (const c of crumbs) if (!c.wet) for (let j = 0; j < c.big; j++) for (let i = 0; i < c.big; i++) v.foam(cx + c.x + i, cy + c.y - c.z + j, c.c);
      },
    });
  }
}
/** Where a pixel of a letter is once that has rolled over by `lean`: whole rows go along, and then whole columns up or down, so no two land on one spot and no holes come. */
export function rolled(x: number, y: number, { x: mx, y: my }: { readonly x: number; readonly y: number }, lean: number): [number, number] {
  const along = x - Math.round((y - my) * lean);
  return [along, y + Math.round((along - mx) * lean * .5)];
}
/** The middle of the hole in an O: of all that has some of the letter on every side. */
function holeOf({ line, face }: Cut, logo: { readonly x: number; readonly y: number; readonly w: number }): { x: number; y: number } {
  const on = new Set<number>(), W = logo.w + 8;
  let x0 = W, x1 = 0, y0 = W, y1 = 0;
  for (const { at } of [line, face]) for (let i = 0; i < at.length; i += 2) { on.add(at[i + 1] * W + at[i]); x0 = Math.min(x0, at[i]); x1 = Math.max(x1, at[i]); y0 = Math.min(y0, at[i + 1]); y1 = Math.max(y1, at[i + 1]); }
  const some = (x: number, y: number, dx: number, dy: number): boolean => { for (; x >= x0 && x <= x1 && y >= y0 && y <= y1; x += dx, y += dy) if (on.has(y * W + x)) return true; return false; };
  let n = 0, sx = 0, sy = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!on.has(y * W + x) && some(x, y, 1, 0) && some(x, y, -1, 0) && some(x, y, 0, 1) && some(x, y, 0, -1)) { n++; sx += x; sy += y; }
  return { x: logo.x + (n ? sx / n : (x0 + x1) / 2), y: logo.y + (n ? sy / n : (y0 + y1) / 2) };
}
