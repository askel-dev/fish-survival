import './chart.css';
import { landmark, pennant, reveal } from './chart-icons';
import type { ChaseSound } from './chase-sound';
import { orangeFish } from './cast';
import { drawAbove } from './fish-above';
import { Goggle } from './goggle';
import { TAU, clamp, hash, lerp, smooth } from './grid';
import { ink, type Color } from './kit';
import { FALLS, chaseTo, headingAt, placeAt, ringOf, type Chase } from './lap';
import { WORLD } from './map';
import { P } from './palette';
import { drawLarge, drawLargeEyes, drawLargeJaws, sunk, type Put } from './shark-large';
import type { Arena, Spot } from './spots';
import type { Bounds } from './swimmer';

/*
 * Where the next match is: the whole island from above, and the hammerhead after the fish all the way round it, slower and
 * slower, through a ring at every spot (lap.ts). Where the fish goes down it goes after it, and so does the view, until it is
 * the view of the match. It only says what of the sea is on the page and draws what is over it. The sea itself, and what is
 * heard and felt, are up to two.ts (`cues`).
 */

/** What of the sea is on the page: what lies in its top left corner, and how many of the page's pixels an art pixel is. */
export interface Framing { readonly x: number; readonly y: number; readonly s: number }
/** What happens: they are off, through a ring, the jaws are right behind it, it gets away, it goes down, and the hammerhead after it, and then the view. `k`: how near the end that is, 0 to 1. `pan`: on which side of the page. */
export interface Cue { readonly what: Exclude<ChaseSound, 'bell' | 'school' | 'creak'> | 'cut' | 'dive'; readonly left?: number; readonly k: number; readonly pan: number }

/** Seconds the rings take to come up before the chase, those from the fish's leap until the view goes down, and those the way down takes. */
const LOOKS = .74, STAYS = 1.16, DIVES = .64;
/** Seconds of the fish's leap into the ring, when the hammerhead's begins, and how many times as fast it all goes for somebody in a hurry. */
const HOLD = .075, LEAPS = .32, AFTER = .2, SINK = HOLD + AFTER + LEAPS, HURRIES = 7;
/** Water round the outermost spots, in art pixels. */
const ROUND = 8;

/** The part of the world, as wide to its height as the page, that has all of the arenas in it. The island is in the middle as far as there is a world to its west. */
export function viewOf(arenas: readonly Bounds[], aspect: number): { x: number; y: number; w: number; h: number } {
  const x0 = Math.max(WORLD.x0, Math.min(...arenas.map(a => a.x0)) - ROUND), y0 = Math.max(WORLD.y0, Math.min(...arenas.map(a => a.y0)) - ROUND);
  const x1 = Math.max(...arenas.map(a => a.x1)) + ROUND, y1 = Math.max(...arenas.map(a => a.y1)) + ROUND;
  const w = Math.ceil(Math.max(x1 - x0, (y1 - y0) * aspect)), h = Math.ceil(Math.max(y1 - y0, (x1 - x0) / aspect));
  return { x: Math.floor(Math.max(WORLD.x0, (x0 + x1 - w) / 2)), y: Math.floor(Math.max(WORLD.y0, (y0 + y1 - h) / 2)), w, h };
}
/** `k` of the way from one framing down to another, as fast all the way as it looks. Nothing past the first is ever on the page. */
export function between(from: Framing, to: Framing, k: number): Framing {
  const s = from.s * (to.s / from.s) ** k, g = to.s === from.s ? k : (s - from.s) / (to.s - from.s);
  // An edge of the page goes straight from where it was to where it will be, seen from above.
  const edge = (a: number, b: number) => lerp(a * from.s, b * to.s, g) / s;
  return { x: edge(from.x, to.x), y: edge(from.y, to.y), s };
}

/** How long the fish is, how many times its size the hammerhead, and how far behind it swims and how near it comes, in the drawing's own pixels. Both are far too big for the island: they are the pieces of this game. */
const FISH = 34, SHARK = .92, BEHIND = 74, NEAR = 50;
/** Half as wide as a ring, and how much flatter it is than that. */
const RING = 16, FLAT = .74;
/** Half as wide as what stays light of the island round the spot, in art pixels. */
const LIGHT = 235;
const LINE = ink('#0b1a3c'), FOAM = P.foam[2], SPRAY = P.foam[1], WON = ink('#ffd23f'), GLOW = ink('#fff3a8'), NIGHT = 0x240a05;
const alpha = (c: Color, a: number): Color => ((c & 0xffffff) | Math.round(a * 255) << 24) >>> 0;

interface Point { readonly x: number; readonly y: number }
/** Water thrown up at (x, y) on the island: how far from there it is and how high, and how fast it goes, in the drawing's own pixels. */
interface Drop extends Point { dx: number; dy: number; vx: number; vy: number; z: number; vz: number; big: number }
interface Ripple { x: number; y: number; age: number; r: number; lasts: number }

export class Chart {
  readonly defenders = new Map<string, Color>();
  get finish() { return this.chase?.finish; }
  /** The spot where the fish only seems to stop. */
  get decoy(): Spot | undefined { const { chase } = this; return chase?.tease ? this.spots.find(s => s.id === chase.passes.at(-2)!.id) : undefined; }
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly root = document.createElement('canvas');
  private readonly ctx = this.root.getContext('2d')!;
  private frame = this.ctx.createImageData(1, 1); private out = new Uint32Array(this.frame.data.buffer);
  /** The page's pixels to one of the drawing's. */
  private u = 2;
  private readonly fish = orangeFish(FISH); private readonly small = [.75, .5, .32].map(k => orangeFish(Math.round(FISH * k)));
  private readonly eyes = new Goggle();
  private spots: readonly Spot[] = []; private arenas: readonly Arena[] = [];
  private spot = 0; private chase: Chase | null = null;
  private from: Framing = { x: 0, y: 0, s: 1 }; private to: Framing = this.from;
  private drum = 0;
  private t = 0; private passed = 0; private told = new Set<Cue['what'] | 'wet'>(); private hurried = false; private dove = false;
  /** How far along the hammerhead is, how far through their beats their tails are, and how far its jaws are open. */
  private shark = 0; private beat = 0; private lash = 0; private jaws = 0;
  /** Only the last ring the fish crossed lights up. */
  private hit: { id: string; at: number } | null = null;
  private wake: { x: number; y: number; h: number; age: number; big: number }[] = [];
  private drops: Drop[] = []; private ripples: Ripple[] = [];
  private stirred = [0, 0];
  /** What has just happened. Whoever reads them empties it. */
  readonly cues: Cue[] = [];

  constructor(parent: HTMLElement, private readonly canvas: HTMLCanvasElement) {
    this.root.className = 'chart'; this.root.hidden = true; this.root.ariaHidden = 'true';
    parent.append(this.root);
  }

  /** From `spots` it picks the `spot`th. `fit` has to have been called. */
  open(spot: number): void {
    this.spot = spot;
    this.chase = this.still.matches ? null : chaseTo(this.spots[spot].id);
    this.drum = this.t = this.passed = this.beat = this.lash = this.jaws = 0; this.hurried = this.dove = false;
    this.stirred = [0, 0];
    this.shark = -this.art(BEHIND);
    this.told.clear(); this.hit = null;
    this.wake = []; this.drops = []; this.ripples = [];
    this.cues.length = 0;
    this.root.hidden = false;
    this.show();
  }
  close(): void { this.root.hidden = true; this.canvas.style.transform = ''; }

  /** At the start, and whenever the window changes: all there is to choose from, what is on the page now, and what will be in the match. `u`: the page's pixels to one of the drawing's. */
  fit(spots: readonly Spot[], arenas: readonly Arena[], from: Framing, to: Framing, u: number): void {
    this.spots = spots; this.arenas = arenas; this.from = from; this.to = to;
    // Keep the markers apart when the whole island has to fit a narrow screen.
    u = Math.max(1, Math.min(u, from.s * 5));
    this.u = u;
    const w = Math.ceil(innerWidth / u), h = Math.ceil(innerHeight / u);
    this.root.width = w; this.root.height = h;
    this.root.style.width = `${w * u}px`; this.root.style.height = `${h * u}px`;
    this.frame = this.ctx.createImageData(w, h); this.out = new Uint32Array(this.frame.data.buffer);
    if (!this.root.hidden) this.show();
  }

  /** Seconds after its opening at which the fish leaps. */
  private get lands(): number { return LOOKS + (this.chase?.lasts ?? 0); }
  /** Seconds from its opening until it goes down, if nobody is in a hurry. */
  get dives(): number { return this.lands + STAYS; }
  /** On its way down. */
  get diving(): boolean { return this.dove; }
  /** How far down it is, 0 to 1. */
  private get down(): number { return this.still.matches ? 0 : clamp((this.t - this.dives) / DIVES); }
  get over(): boolean { return this.t >= this.dives + (this.still.matches ? .3 : DIVES); }
  /** `n` of the drawing's pixels, in art pixels. */
  private art(n: number): number { return n * this.u / this.from.s; }

  /** Somebody has seen enough: the rest of the chase goes by in a rush. */
  hurry(): void { this.hurried = true; }

  private pan(x: number): number { return clamp((x - this.from.x) * this.from.s / innerWidth * 2 - 1, -1, 1); }
  private once(what: Cue['what'], x: number, k = 1): boolean {
    if (this.told.has(what)) return false;
    this.told.add(what);
    if (!this.hurried || this.t >= this.lands) this.cues.push({ what, k, pan: this.pan(x) });
    return true;
  }

  tick(dt: number): void {
    // In a rush it goes in small steps, or whoever is in it would miss the rings.
    if (this.hurried && this.t < this.lands) { for (let i = 0; i < HURRIES && this.t < this.lands; i++) this.step(dt); } else this.step(dt);
    this.show();
  }
  private step(dt: number): void {
    this.t += dt;
    const { t, chase, lands } = this, goal = placeAt(ringOf(this.spots[this.spot].id));
    if (chase && t >= LOOKS) {
      const at = t - LOOKS, d = chase.gone(at), was = chase.gone(at - dt), here = placeAt(chase.from + d), speed = (d - was) / Math.max(dt, 1e-4) / this.art(1);
      if (this.once('off', here.x)) this.splash(here, .36);
      while (this.passed < chase.passes.length - 1 && at >= chase.passes[this.passed].time) {
        const pass = chase.passes[this.passed++];
        this.hit = { id: pass.id, at: t };
        if (!this.hurried) this.cues.push({ what: 'hop', left: chase.passes.length - this.passed, k: this.passed / chase.passes.length, pan: this.pan(placeAt(chase.from + pass.at).x) });
      }
      const build = at / chase.lasts, { tease } = chase, caught = !!tease && at > tease.at && at < tease.off;
      // The drum holds its breath with the fish.
      if (caught) this.drum = at;
      else if (at >= this.drum && t < lands - .2 && !this.hurried) {
        this.cues.push({ what: 'roll', k: build, pan: 0 });
        this.drum += lerp(.24, .056, build);
      }
      if (t >= lands - .19 && t < lands) this.once('cut', here.x);
      if (caught && at > tease!.at + FALLS) this.once('lurk', here.x);
      if (tease && at >= tease.off && this.once('bolt', here.x)) { this.splash(here, .5); this.jaws = 0; }
      // The slower the fish, the nearer the jaws.
      const near = caught ? NEAR - 5 : lerp(NEAR + 4, BEHIND, clamp(Math.abs(speed) / 500)), next = lerp(this.shark, d - this.art(near), 1 - Math.exp(-dt * 22));
      const fast = Math.max(0, next - this.shark) / Math.max(dt, 1e-4) / this.art(1);
      // The hammerhead cannot brake when the fish turns back. It skids past the decoy.
      if (chase.finish === 'reverse' && tease && at >= tease.off) {
        this.shark = lerp(this.shark, chase.gone(tease.off) + this.art(52), 1 - Math.exp(-dt * 10));
      } else if (chase.finish === 'overshoot' && t > lands - .1) {
        this.shark = lerp(this.shark, chase.far + this.art(72), 1 - Math.exp(-dt * 9));
      } else if (chase.finish === 'catch' && t > lands - .23) {
        this.shark = lerp(next, chase.far - this.art(31), smooth((t - lands + .23) / .23));
      } else this.shark = Math.max(this.shark, next);
      this.beat += dt * (11 + Math.min(26, Math.abs(speed) * .06)); this.lash += dt * (6 + Math.min(16, fast * .035));
      const gape = chase.finish === 'catch' && t > lands - .25 ? (t < lands ? 1 : 0) : caught ? smooth((at - tease!.at) / .2) : t >= lands && t < lands + HOLD + AFTER ? .8 : speed < 260 && t < lands ? .3 + .3 * Math.sin(t * 13) : 0;
      this.jaws = lerp(this.jaws, gape, 1 - Math.exp(-dt * 26));
      const behindIt = placeAt(chase.from + this.shark);
      this.eyes.tick(dt, { ...here, heading: headingAt(chase.from + d) }, { threat: behindIt, fear: 1 });
      if (t < lands) this.stir(0, d, 1);
      if (t < lands + HOLD + AFTER) this.stir(1, this.shark, 1.7);
    }
    if (t >= lands && this.once('land', goal.x)) {
      this.hit = null;
      if (chase?.finish === 'catch') this.splash(goal, .72);
    }
    if (chase) {
      if (chase.finish !== 'catch' && t >= lands + HOLD + LEAPS && !this.told.has('wet')) { this.told.add('wet'); this.splash(goal, .5); }
      if (t >= lands + SINK && this.once('sink', goal.x)) this.splash(this.missed ? placeAt(chase.from + this.shark) : goal, 1.5);
    }
    if (!this.dove && t >= this.dives) { this.dove = true; this.once('dive', goal.x); }
    for (const w of this.wake) w.age += dt / .32;
    this.wake = this.wake.filter(w => w.age < 1);
    for (const r of this.ripples) r.age += dt / r.lasts;
    this.ripples = this.ripples.filter(r => r.age < 1);
    for (const p of this.drops) { p.dx += p.vx * dt; p.dy += p.vy * dt; p.z += p.vz * dt; p.vz -= 420 * dt; }
    this.drops = this.drops.filter(p => p.z > 0);
  }
  /** White water all the way along, however fast it goes. */
  private stir(who: 0 | 1, d: number, big: number): void {
    const every = this.art(5), { from } = this.chase!;
    const direction = Math.sign(d - this.stirred[who]);
    if (Math.abs(d - this.stirred[who]) > every * 100) this.stirred[who] = d;
    while (Math.abs(d - this.stirred[who]) >= every) {
      const along = from + this.stirred[who];
      this.wake.push({ ...placeAt(along), h: headingAt(along), age: 0, big });
      this.stirred[who] += direction * every;
    }
  }
  private splash({ x, y }: Point, big: number): void {
    for (const [r, lasts] of [[34, .6], [52, .85]]) this.ripples.push({ x, y, age: 0, r: r * Math.sqrt(big), lasts });
    for (let i = 0, n = Math.round(26 * big); i < n; i++) {
      const a = i / n * TAU + hash(i, 7), v = (18 + 46 * hash(i, 3)) * Math.sqrt(big);
      this.drops.push({ x, y, dx: Math.cos(a) * 7, dy: Math.sin(a) * 5, vx: Math.cos(a) * v, vy: Math.sin(a) * v * FLAT, z: 1, vz: (80 + 120 * hash(i, 5)) * Math.sqrt(big), big: hash(i, 9) < .5 * big ? 3 : 2 });
    }
  }

  private show(): void {
    const { from, canvas: { style } } = this, k = this.down, f = k ? between(from, this.to, smooth(k)) : from;
    style.transform = k ? `translate(${(from.x - f.x) * f.s}px, ${(from.y - f.y) * f.s}px) scale(${f.s / from.s})` : '';
    // From above many art pixels share one of the page's. On the way down each comes out, as coarse as in the match.
    style.imageRendering = k ? 'pixelated' : 'auto';
    this.out.fill(alpha(NIGHT, .16 * (1 - smooth(k * 2))));
    if (this.spots.length) this.draw(f, k);
    this.ctx.putImageData(this.frame, 0, 0);
  }
  private draw(f: Framing, k: number): void {
    const { t, u, out, lands, chase, spots, spot, still: { matches: calm } } = this, { width: W, height: H } = this.root;
    const at = ({ x, y }: Point): [number, number] => [Math.round((x - f.x) * f.s / u), Math.round((y - f.y) * f.s / u)];
    const dot = (x: number, y: number, c: Color): void => { x = Math.round(x); y = Math.round(y); if (c && x >= 0 && y >= 0 && x < W && y < H) out[y * W + x] = (c | 0xff000000) >>> 0; };
    const on = (X: number, Y: number): Put => (x, y, c) => dot(X + x, Y + y, c);
    const grown = f.s / this.from.s, since = t - lands;

    // The light narrows to the spot, past it and back a little, and opens again on the way down.
    if (since > 0 && k < 1) {
      const a = this.arenas[spot], ring = placeAt(ringOf(spots[spot].id)), [cx, cy] = at({ x: lerp((a.x0 + a.x1) / 2, ring.x, .4), y: lerp((a.y0 + a.y1) / 2, ring.y, .4) }), shut = calm ? 1 : clamp(since / .29), far = Math.hypot(W, H);
      const r = lerp(far, this.across, 1 - (1 - shut) ** 3) * (1 + .1 * Math.sin(clamp((since - .29) / .3) * Math.PI)) * grown * (1 + 2.5 * k * k), dark = clamp(1 - k * 1.6);
      const outer = alpha(NIGHT, .72 * dark), inner = alpha(NIGHT, .4 * dark), band = 7 * grown, r2 = r * r, b2 = (r + band) ** 2;
      if (dark > 0) for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const d = (x - cx) ** 2 + ((y - cy) / FLAT) ** 2; if (d > r2) out[i] = d > b2 ? outer : inner; }
    }

    // The badge surfaces in front of the spray after the shark goes under.
    const surfaced = since >= SINK;
    const markers = () => {
      // Only the fish's current stop flashes turquoise. Gold belongs to the winner.
      if (!k) for (const [i, s] of spots.entries()) {
        const mine = i === spot && since >= 0, up = calm ? 1 : clamp((t - .1 - i * .045) / .21);
        if (up <= 0 || (since >= 0 && !mine)) continue;
        const [X, Y] = at(placeAt(ringOf(s.id)));
        const lit = this.hit?.id === s.id ? 1 - clamp((t - this.hit.at) / .17) : 0;
        const impact = surfaced ? .6 * Math.sin(Math.PI * clamp((since - SINK) / .23)) : 1 - clamp(since / .23);
        const pulse = mine && !calm ? impact : lit;
        const r = Math.round(RING * (up + .29 * Math.sin(up * Math.PI)) * (mine ? 1.22 : 1) * (1 + .26 * pulse));
        const rim = mine ? WON : lit ? P.sea[1] : P.foam[0], edge = mine || lit ? 3 : 1;
        const put = on(X, Y);
        for (let y = -r - 1; y <= r + 2; y++) for (let x = -r - 1; x <= r + 1; x++) {
          const d = x * x + y * y;
          if (d <= (r - edge) ** 2) put(x, y, y < -r * .35 ? P.sea[7] : P.sea[8]);
          else if (d <= r * r) put(x, y, (mine || lit) && y < -r * .5 ? FOAM : rim);
          else if (x * x + (y - 1) ** 2 <= (r + 1) ** 2 || d <= (r + 1) ** 2) put(x, y, LINE);
        }
        if (up > .55) {
          // Brass studs and a small reflection on the upper lip.
          if (mine) for (let j = 0; j < 8; j++) {
            const a = j * TAU / 8, x = Math.cos(a) * (r - 1), y = Math.sin(a) * (r - 1);
            put(x, y + 1, P.gold[1]); put(x, y, FOAM);
          }
          const tilt = mine && !calm && s.id === 'wreck' ? .42 * Math.sin(since * 15) * Math.exp(-since * 1.7) : 0;
          const paint: Put = tilt ? (x, y, c) => put(x - y * tilt, y + x * tilt, c) : put;
          landmark(s.id, paint, Math.round((mine ? 14 : 11) * up));
          const owner = this.defenders.get(s.id);
          if (owner) pennant(on(X - 17, Y - r - 6), owner, calm ? 0 : t);
        }
        if (mine && !calm) {
          const burst = clamp((since - HOLD) / .37);
          for (let j = 0; j < 8 && burst < 1; j++) {
            const a = TAU * (j + .5) / 8;
            for (let l = 0; l < 10 * (1 - burst); l++) {
              const d = r + 4 + 19 * burst + l;
              put(Math.cos(a) * d, Math.sin(a) * d, l < 4 ? GLOW : WON);
            }
          }
        }
      }
    };
    if (!surfaced) markers();

    for (const { x, y, age, r } of this.ripples) {
      const [X, Y] = at({ x, y }), R = r * grown * (.3 + .7 * Math.sqrt(age)), n = Math.ceil(R * 6);
      for (let i = 0; i < n; i++) { const a = i / n * TAU; if (hash(Math.floor(a * 9), Math.round(r)) > age * 1.05) for (let j = 0; j < (age < .5 ? 2 : 1); j++) dot(X + Math.cos(a) * (R - j), Y + Math.sin(a) * (R - j) * FLAT, age < .55 ? FOAM : SPRAY); }
    }
    // The wake boils behind the tail, spreads to both sides and falls apart.
    for (const { x, y, h, age, big } of this.wake) {
      const [X, Y] = at({ x, y }), wide = (2 + 9 * Math.sqrt(age)) * big, seed = Math.round(x * 3 + y);
      const blot = (px: number, py: number, n: number, c: Color): void => { for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) dot(px + a, py + b, c); };
      if (age < .55) for (let j = 0; j < 2 * big; j++) if (hash(seed, j + 9) > .15 + age * 1.6) blot(X + (hash(seed, j) - .5) * wide * 1.5, Y + (hash(j, seed) - .5) * wide * 1.2, age < .25 ? 2 : 1, age < .2 ? FOAM : SPRAY);
      for (const side of [-1, 1]) {
        const left = hash(seed, side + 5) - age * age, off = wide + (hash(side + 3, seed) - .5) * (2 + 5 * age);
        if (left > 0) blot(X - Math.sin(h) * off * side, Y + Math.cos(h) * off * side * FLAT, left > .45 && age < .4 ? 2 : 1, age < .22 ? FOAM : P.foam[0]);
      }
    }

    if (chase && t > LOOKS) {
      const goal = placeAt(ringOf(spots[spot].id)), up = clamp((t - LOOKS) / .16);
      this.drawShark(on, at, goal, up, since - HOLD - AFTER);
      this.drawFish(on, at, goal, up, since - HOLD);
    }
    for (const p of this.drops) {
      const [X, Y] = at(p);
      for (let j = 0; j < p.big; j++) for (let i = 0; i < p.big; i++) dot(X + p.dx * grown + i, Y + p.dy * grown - p.z + j, FOAM);
      dot(X + p.dx * grown, Y + p.dy * grown - p.z + p.big, SPRAY);
    }
    if (surfaced) markers();
    if (!calm && since >= .22 && since < 1.06) {
      const [x, y] = at(placeAt(ringOf(spots[spot].id)));
      reveal(spots[spot].id, on(x, y), since - .22);
    }
  }
  /** Half as wide as the light on the spot, in the drawing's own pixels. */
  private get across(): number { return LIGHT * this.from.s / this.u; }

  private get missed(): boolean { return this.finish === 'overshoot' || this.finish === 'reverse'; }

  private drawFish(on: (x: number, y: number) => Put, at: (p: Point) => [number, number], goal: Point, up: number, leap: number): void {
    const chase = this.chase!, d = chase.gone(this.t - LOOKS), turn = chase.finish === 'reverse' ? smooth((this.t - LOOKS - chase.tease!.off + .12) / .15) : 0,
      h = headingAt(chase.from + d) + Math.PI * turn, j = clamp(leap / LEAPS);
    if (j >= 1 || (chase.finish === 'catch' && leap >= -HOLD)) return;
    // It leaps, and goes in nose first, smaller and smaller.
    const [X, Y] = at(leap > 0 ? goal : placeAt(chase.from + d)), high = Math.sin(j * Math.PI) * 26, art = j > .55 ? this.small[Math.min(2, Math.floor((j - .55) / .15))] : this.fish, bend = clamp(turnAt(chase.from + d) * 90, -1, 1);
    // What it has to go is a shiver while the jaws are behind it.
    const { tease } = chase, hangs = !!tease && this.t - LOOKS > tease.at && this.t - LOOKS < tease.off, shiver = hangs ? Math.round(Math.sin(this.t * 70)) : 0;
    const put = on(X + shiver, Y - Math.round(high)), wet: Put = up < 1 ? (x, y, c) => put(x, y, sunk(c, .7 * (1 - up))) : put;
    outlined(wet, draw => { drawAbove(art, h, this.beat, bend, draw, 0, 1.1); this.eyes.on(art, h, this.beat, bend, 1.1, draw); });
  }
  private drawShark(on: (x: number, y: number) => Put, at: (p: Point) => [number, number], goal: Point, up: number, leap: number): void {
    const chase = this.chase!, d = chase.from + this.shark, h = headingAt(d), j = clamp(leap / LEAPS);
    if (j >= 1) return;
    const p = placeAt(d), into = this.missed ? 0 : smooth(j * 2), [X, Y] = at({ x: lerp(p.x, goal.x, into), y: lerp(p.y, goal.y, into) }), size = SHARK * (j > .4 ? lerp(1, .3, (j - .4) / .6) : 1 + .15 * Math.sin(j / .4 * Math.PI)), high = Math.round(Math.sin(j * Math.PI) * (this.missed ? 5 : 20));
    const body = { x: 0, y: 0, h, size, by: .7 * (1 - up), deep: 0 }, bend = clamp(-turnAt(d) * 90, -.9, .9), chasing = this.chase!.gone(this.t - LOOKS) + chase.from, f = placeAt(chasing), far = Math.hypot(f.x - p.x, f.y - p.y) || 1;
    const put = on(X, Y - high);
    drawLarge(put, body, this.lash, bend, 1);
    drawLargeEyes(put, body, (f.x - p.x) / far, (f.y - p.y) / far, 0, 1, this.jaws, bend);
    drawLargeJaws(put, body, this.jaws * (1 - j));
  }
}

/** How hard the lap turns, in radians a pixel. */
const turnAt = (d: number): number => { const a = headingAt(d + 20) - headingAt(d - 20); return Math.atan2(Math.sin(a), Math.cos(a)) / 40; };
/** Whatever `draw` draws, with a dark line round it. */
const SIDE = 128, sheet = new Uint32Array(SIDE * SIDE);
function outlined(put: Put, draw: (put: Put) => void): void {
  sheet.fill(0);
  draw((x, y, c) => { if (c && Math.abs(x) < SIDE / 2 - 1 && Math.abs(y) < SIDE / 2 - 1) sheet[(y + SIDE / 2) * SIDE + x + SIDE / 2] = c; });
  for (let i = SIDE + 1; i < sheet.length - SIDE - 1; i++) {
    const c = sheet[i] || (sheet[i - 1] || sheet[i + 1] || sheet[i - SIDE] || sheet[i + SIDE] ? LINE : 0);
    if (c) put(i % SIDE - SIDE / 2, Math.floor(i / SIDE) - SIDE / 2, c);
  }
}
