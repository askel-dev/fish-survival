import { species, type Species, type MannerKind } from './species';
import type { Pt, Zone } from './map';
import { TAU, clamp, hash, lerp } from './grid';
import { aboveOf, type Above } from './fish-above';
import { bedOf, depthOf } from './ground';
import { WORLD, openSea, zoneOf } from './map';
import { CELL as LIGHT_CELL, RISES } from './glow';
import type { Glow, Painter } from './painter';
import { Hunt, bites, level, type HuntCue } from './hunt';
import { ink } from './kit';
import { GOLD_HALO, drawThinGleam, golden, isGold, isMouthful, isThin } from './mouthful';
import { STRIKES } from './strike';
import { START_LENGTH, type Player } from './player';
import type { FishSnap } from './net/protocol';
export interface Fish {
  readonly id: number;
  x: number; y: number;
  /** The way it faces, how fast it goes, how far through its tail's beat it is, how hard it is turning. */
  h: number; v: number; phase: number; bend: number;
  /** How deep it is now, 0–255, and the depth it keeps to where the water lets it. */
  deep: number;
  own: number;
  seed: number;
  above: Above;
  len: number;
  school: School;
  hunt?: Hunt;
  /** It has been gold since it came into view, and stays it until it is out of view. */
  gilt?: boolean;
  /** Its place in the school. */
  ox: number; oy: number;
  mood: 'swim' | 'flee';
  /** Seconds left of the mood, or since it began. */
  t: number;
  /** Seconds till its next stroke, if it swims by strokes; whether it is on its way anywhere. */
  held: number; going: boolean;
  /** Seconds it still keeps turning off from the shore, to the right or (below 0) the left. */
  veer: number;
  /** A fright: seconds till it has taken it in, the way it bolts, and how fast once it has flicked round. */
  wait: number; away: number; dash: number;
}
export interface School {
  sp: Species; zone: Zone;
  /** A visitor has its own route into the arena and belongs to no patch. */
  visitor?: boolean;
  /** Its patch of water, where it is in it, and where it is going. */
  hx: number; hy: number; x: number; y: number; gx: number; gy: number;
  h: number; v: number;
  /** The way its places are laid out, which comes round slowly after `h`; how briskly it takes this leg; seconds till it may think again about where to go. */
  face: number; pace: number; balk: number;
  rest: number;
  /** Seconds it has been on its way. */
  leg: number;
  fright: number;
  /** Seconds it still swims along with the lighthouse's light, or below 0 those until that can draw it in again (sweep.ts). */
  lured?: number;
  fish: Fish[];
}
/** Whoever eats them: all a school needs to know of it. */
export interface Eater { x: number; y: number; heading: number; deep: number; length: number }
const CELL = 168;
/** A patch's number, which its schools are rolled by. The first 13 by 10 are numbered as they were when the world was no bigger; the rest can be anywhere. */
const patchAt = (c: number, r: number): number => (c >= 0 && r >= 0 && c < 13 && r < 10 ? r * 13 + c : (r + 100) * 1000 + c + 100);
interface Patch { x: number; y: number; schools: School[] }
/** A moving animal or a fished-out spot that smaller fish steer clear of. */
interface Loom { x: number; y: number; r: number; by: Fish | null; hunter: boolean; eats: number; bare?: boolean }
/** Schools to a patch of each water, and the depth its fish swim at. */
const LIVES: Readonly<Record<string, { n: number; deep: readonly [number, number] }>> = {
  shallows: { n: 2, deep: [14, 34] }, shelf: { n: 2, deep: [26, 58] }, dropoff: { n: 2, deep: [40, 86] }, deep: { n: 1.6, deep: [52, 112] }, reef: { n: 2.6, deep: [24, 74] },
};
/** How many of the schools there would be the open sea goes without. */
const EMPTY = .9;
interface Gait { every: number; kick: number; stroke?: number; weave?: number }
const GAITS: Readonly<Record<MannerKind, Gait>> = {
  glide: { every: 1.5, kick: .34 }, stiff: { every: 1.2, kick: .18 }, paddle: { every: 1.1, kick: .22 }, drift: { every: 2.6, kick: .4 }, hover: { every: 2.2, kick: .3 },
  eel: { every: 1, kick: 0, weave: .34 }, silk: { every: 1, kick: 0, weave: .24 },
  pulse: { every: 2.1, kick: .8, stroke: 1.5 }, flap: { every: 3, kick: .6, stroke: 1.3 }, jet: { every: 2.7, kick: .9, stroke: .9 }, scuttle: { every: 2.6, kick: 1 },
};
/** How far off a fish starts to give way to something big, and to something that eats fish; how hard it makes off from that. */
const BERTH = 24, HUNTED = 46, HASTE = 1.7;
/** How much of its usual room a school that swims in the lighthouse's light takes up. */
const PACKED = .35;
const clear = (deep: number): number => (deep < 26 ? deep : Math.round(26 + (deep - 26) * .45));
/** What a player can eat has a dark line round it, and is drawn no deeper than this: the water takes less of its colour, and its shadow tells how deep it is. After dark, when no line shows, this much of it shines. */
const LINE = ink('#1b1a38'), HIGH = 8, SHINES = .35;
const lined = new WeakMap<Above, Above>();
function withLine(a: Above): Above {
  let to = lined.get(a);
  if (!to) lined.set(a, to = { ...a, outline: LINE });
  return to;
}
const BRED = 3, BRED_LONG = 44;
const OPENING_LENGTH = 18, OPENING_RADIUS = 260;
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const SPECIES_INDEX = new Map<Species, number>(species.map((s, i) => [s, i]));
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const r3 = (n: number): number => Math.round(n * 1000) / 1000;

export class Shoals {
  readonly schools: School[] = [];
  private readonly alive = new Map<number, Patch>();
  private readonly empty = new Map<number, { until: number; salt: number }>();
  private readonly bare: Loom[] = [];
  private readonly byId = new Map<number, Fish>();
  private readonly remoteTargets = new Map<number, { tx: number; ty: number; th: number; tv: number; tbend: number; tphase: number; tdeep: number }>();
  private readonly remoteSchoolCache = new Map<number, School>();
  private nextId = 1;
  private rng = 0x6d2b79f5;
  private seed = 1;
  /** Fish still to be bred. */
  private readonly unborn: (() => number)[] = [];
  /** Until when fish may appear in plain sight: the page has just opened, or the view has jumped. */
  private fresh = 1.2;
  private readonly was = { x: NaN, y: NaN };
  /** Water a quick fish has just left. */
  private stirred: { x: number; y: number; r: number; k: number; at: number }[] = [];
  private stir = 0;
  /** The big things on the move this step, and how far out from their middles they reach. */
  private looms: Loom[] = [];
  private now = 0;

  /** `barren`: seconds a patch in view stays empty once it is eaten bare. In a view that moves on, one need never fill again. */
  constructor(private readonly barren = Infinity, private readonly start?: Pt) {}

  /** Allow a little drift while the opening schools hatch over several frames. */
  private nearStart(x: number, y: number): boolean {
    return !!this.start && this.now < 3 && Math.hypot(x - this.start[0], y - this.start[1]) <= OPENING_RADIUS + 40;
  }

  /** Deterministic Mulberry32 PRNG seeded by `reseed`. */
  private rand(): number {
    let t = (this.rng += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Lets tomorrow's sea be another one. */
  reseed(day: number): void {
    this.seed = day;
    this.rng = (Math.imul(day, 2654435761) >>> 0) || 1;
  }

  fishById(id: number): Fish | undefined { return this.byId.get(id); }

  /** A feeding spot can straddle several of the patches schools come from. */
  depleted(x: number, y: number): boolean {
    return this.bare.some(b => Math.hypot(x - b.x, y - b.y) < b.r);
  }

  /** The survivors scatter, then keep giving the spot a wide berth. */
  deplete(x: number, y: number, r: number, eats: number): void {
    this.bare.push({ x, y, r, eats, by: null, hunter: true, bare: true });
    this.scare(x, y, r, true);
  }

  private pick(zone: Zone, u: number, night: boolean, small: boolean): Species {
    if (small && zone === 'deep') zone = 'dropoff';
    const list = species.filter(s => s.zone === zone && (!small || s.length <= OPENING_LENGTH)), w = (s: Species) => (s.weight || (night && s.night) || 0);
    let at = u * list.reduce((a, s) => a + w(s), 0);
    for (const s of list) if ((at -= w(s)) < 0) return s;
    return list[0];
  }

  private breed(zone: Zone, x: number, y: number, seed: number, night: boolean): School {
    const sp = this.pick(zone, hash(seed, 1), night, this.nearStart(x, y)), [few, many] = sp.school, n = few + Math.floor(hash(seed, 2) * (many - few + .999));
    const s: School = { sp, zone, hx: x, hy: y, x, y, gx: x, gy: y, h: hash(seed, 3) * TAU, v: 0, face: hash(seed, 3) * TAU, pace: 1, balk: 0, rest: hash(seed, 4) * 3, leg: 0, fright: 0, fish: [] };
    const [d0, d1] = LIVES[zone].deep, deep = lerp(d0, d1, hash(seed, 5)), crab = sp.genome.manner === 'scuttle';
    const hatch = (k: number): number => {

      const individual = seed * 31 + k * 101 + 7;
      const len = clamp(sp.length * (.88 + hash(individual, 8) * .36), 8, 64);
      const above = aboveOf(sp, Math.min(len * 1.15, len + 2.5)), gap = Math.max(sp.length * .82, above.wide * 1.5) + 2, a = k * 2.4 + hash(seed, 6) * .8, r = Math.sqrt(k) * gap;
      // A loose cluster, longer than it is wide, each a little out of its place.
      const ox = Math.cos(a) * r * 1.2 + (hash(seed, 80 + k) - .5) * 5, oy = Math.sin(a) * r * .8 + (hash(seed, 90 + k) - .5) * 4, c = Math.cos(s.h), q = Math.sin(s.h);
      const own = crab ? 250 : deep + (hash(seed, 50 + k) - .5) * 6;
      const f: Fish = {
        id: this.nextId++,
        x: s.x + ox * c - oy * q, y: s.y + (ox * q + oy * c) * .85, h: s.h, v: 0, phase: hash(seed, 60 + k) * TAU, bend: 0, deep: own, own, seed: individual, above, len, school: s, ox, oy,
        mood: 'swim', t: 0,
        held: 0, going: false, veer: 0, wait: 0, away: 0, dash: 0,
      };
      this.byId.set(f.id, f);
      s.fish.push(f);
      // One whose place is ashore starts as near to it as there is water.
      for (let u = .75; depthOf(f.x, f.y) < 11 && u >= 0; u -= .25) { f.x = s.x + (ox * c - oy * q) * u; f.y = s.y + (ox * q + oy * c) * .85 * u; }
      // Individual lengths and positions can both run past the school's limits.
      if (Math.max(above.len, len) > OPENING_LENGTH && this.nearStart(f.x, f.y)) {
        f.len = Math.min(len, OPENING_LENGTH);
        f.above = aboveOf(sp, OPENING_LENGTH);
      }
      if (f.above.len > START_LENGTH && sp.genome.plan === 'fish') {
        const { manner } = sp.genome;
        f.hunt = new Hunt(manner === 'glide' || manner === 'stiff' ? STRIKES.stiff : STRIKES.bendy, f.above.len);
      }
      f.deep = Math.max(6, Math.min(own, depthOf(f.x, f.y) - 4));
      return f.len;
    };
    for (let k = 0; k < n; k++) this.unborn.push(() => (this.schools.includes(s) ? hatch(k) : 0));
    this.schools.push(s);
    return s;
  }
  private hatchSome(): void {
    for (let n = 0, long = 0; n < BRED && long < BRED_LONG && this.unborn.length;) { const len = this.unborn.shift()!(); if (len) { n++; long += len; } }
  }

  /** Fills the patches round (cx, cy), a patch a step, and lets go of those left behind. */
  private people(cx: number, cy: number, w: number, h: number, t: number, night: boolean): void {
    if (!(Math.hypot(cx - this.was.x, cy - this.was.y) < 120)) this.fresh = t + 1.2;
    this.was.x = cx; this.was.y = cy;
    this.hatchSome();
    // In a view that stays put, a patch with no school left fills again a little later, from out of sight.
    if (this.barren < Infinity) for (const [cell, { schools: mine }] of this.alive) {
      if (mine.some(s => this.schools.includes(s))) continue;
      this.alive.delete(cell);
      this.empty.set(cell, { until: t + this.barren, salt: Math.floor(t * 60) });
    }
    const x0 = cx - w / 2 - 90, x1 = cx + w / 2 + 90, y0 = cy - h / 2 - 90, y1 = cy + h / 2 + 90;
    let made = this.unborn.length > 12 ? 1 : 0;
    for (let r = Math.floor(Math.max(WORLD.y0, y0) / CELL); r * CELL < Math.min(WORLD.y1, y1) && !made; r++) for (let c = Math.floor(Math.max(WORLD.x0, x0) / CELL); c * CELL < Math.min(WORLD.x1, x1) && !made; c++) {
      const cell = patchAt(c, r);
      if (this.alive.has(cell) || (this.empty.get(cell)?.until ?? 0) > t) continue;
      const mine: School[] = [];
      // A patch in plain sight fills from outside the view: nothing appears out of nowhere.
      const seen = t > this.fresh && (c + 1) * CELL > cx - w / 2 - 20 && c * CELL < cx + w / 2 + 20 && (r + 1) * CELL > cy - h / 2 - 20 && r * CELL < cy + h / 2 + 20;
      for (let k = 0; k < 4; k++) {
        const seed = 1 + Math.floor(hash(cell * 7 + k, this.seed * 13 + (this.empty.get(cell)?.salt ?? 0)) * 2 ** 28);
        const x = (c + .12 + .76 * hash(seed, 11)) * CELL, y = (r + .12 + .76 * hash(seed, 12)) * CELL;
        if (x < WORLD.x0 + 24 || y < WORLD.y0 + 24 || x > WORLD.x1 - 24 || y > WORLD.y1 - 24) continue;
        const depth = depthOf(x, y), zone = depth > 12 ? zoneOf(x, y, depth) : null;
        if (hash(seed, 14) < openSea(x, y) * EMPTY || this.depleted(x, y)) continue;
        if (!zone || mine.length >= LIVES[zone].n || hash(seed, 13) > LIVES[zone].n - mine.length) continue;
        const from = seen ? this.offstage(zone, x, y, seed, cx, cy, w, h) : { x, y };
        if (!from) continue;
        const s = this.breed(zone, from.x, from.y, seed, night);
        s.hx = s.gx = x; s.hy = s.gy = y;
        if (seen) { s.h = s.face = Math.atan2(y - from.y, x - from.x); s.rest = 0; }
        mine.push(s);
      }
      // Out on the open sea a patch with nothing in it is left so.
      if (seen && !mine.length && openSea((c + .5) * CELL, (r + .5) * CELL) < .5) { this.empty.set(cell, { until: t + 9, salt: Math.floor(t + 9) }); continue; }
      this.alive.set(cell, { x: (c + .5) * CELL, y: (r + .5) * CELL, schools: mine });
      made = mine.length;
    }
    for (const [cell, { x, y, schools: mine }] of this.alive) {
      if (Math.abs(x - cx) < w / 2 + 330 && Math.abs(y - cy) < h / 2 + 330) continue;
      for (const s of mine) this.drop(s);
      this.alive.delete(cell);
    }
  }
  /** A spot in the same water just out of view, to swim in from: the nearest of a few to where they are going. */
  private offstage(zone: Zone, x: number, y: number, seed: number, cx: number, cy: number, w: number, h: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null, gap = 420;
    for (let k = 0; k < 16; k++) {
      const u = hash(seed, 200 + k) * 2 - 1, side = k & 3, out = 34 + hash(seed, 230 + k) * 30;
      const px = side < 2 ? cx + u * (w / 2 + 30) : cx + (side === 2 ? -1 : 1) * (w / 2 + out), py = side < 2 ? cy + (side ? 1 : -1) * (h / 2 + out) : cy + u * (h / 2 + 30), d = Math.hypot(px - x, py - y);
      if (d < gap && this.fits(zone, px, py, 14) && this.fits(zone, (px + x) / 2, (py + y) / 2, 14)) { gap = d; best = { x: px, y: py }; }
    }
    return best;
  }
  private drop(s: School): void { const i = this.schools.indexOf(s); if (i >= 0) this.schools.splice(i, 1); }

  /** Whether a fish of this zone may be at a spot. */
  private fits(zone: Zone, x: number, y: number, len: number): boolean {
    if (x < WORLD.x0 + 16 || y < WORLD.y0 + 16 || x > WORLD.x1 - 16 || y > WORLD.y1 - 16) return false;
    const d = depthOf(x, y);
    return d > (len > 24 ? 22 : 12) && zoneOf(x, y, d) === zone;
  }

  /** How hard it goes at this moment for the pace it keeps: about 1 all told, most of it in the push. */
  private push(f: Fish): number {
    const manner = f.school.sp.genome.manner, g = GAITS[manner], low = 1 - g.kick;
    if (!g.kick || (f.school.fright > 0 && !g.stroke)) return 1;
    if (g.stroke) {
      // The push is the shutting of the bell, the wings' way down.
      const u = f.phase / TAU, at = u - Math.floor(u), share = .45 * g.stroke / g.every;
      return f.held <= 0 && at > .15 && at < .6 ? Math.min(4.5, (1 - low * (1 - share)) / share) : low;
    }
    const u = this.now / g.every * (.88 + .24 * hash(f.seed, 41)) + hash(f.seed, 42), at = u - Math.floor(u);
    return manner === 'scuttle' ? (at < .5 ? 2 : 0) : low + g.kick * 4.07 * Math.exp(-4 * at);
  }
  /** Goes on at the velocity asked for, as a fish can: it turns to it, and swims the way it faces. */
  private swim(f: Fish, vx: number, vy: number, dt: number, turn = 3, push = 1): void {
    let want = Math.atan2(vy, vx), speed = Math.hypot(vx, vy);
    const g = GAITS[f.school.sp.genome.manner];
    f.going = speed > 1.6;
    if (f.going) {
      const far = f.len * .6 + 7, need = f.len > 24 ? 22 : 14, here = depthOf(f.x, f.y), at = (a: number) => depthOf(f.x + Math.cos(a) * far, f.y + Math.sin(a) * far * .86), ahead = at(f.h);
      if (f.mood === 'swim' && here < 10) {
        // Left in water too thin for it, it makes for the deepest there is round it.
        let best = -1;
        f.veer = 0;
        for (let k = 0; k < 8; k++) { const a = k * TAU / 8, d = depthOf(f.x + Math.cos(a) * 22, f.y + Math.sin(a) * 19); if (d > best) { best = d; want = a; } }
      } else if ((ahead < 10 || (ahead < need && ahead < here - 1))) { if (!f.veer) f.veer = at(f.h - .8) > at(f.h + .8) ? -.45 : .45; }
      else if (f.veer) f.veer = Math.abs(f.veer) > dt ? f.veer - Math.sign(f.veer) * dt : 0;
      if (f.veer) { want = f.h + Math.sign(f.veer) * 1.6; speed *= .7; turn *= 1.6; }
      const diff = turnTo(f.h, want);
      f.h += clamp(diff * 3, -turn, turn) * dt;
      f.bend = lerp(f.bend, clamp(diff * .9, -1, 1), Math.min(1, dt * 5));
      // Turning about, it slows.
      speed *= (1 - .55 * Math.min(1, Math.abs(diff) / 2)) * push;
    } else { speed = 0; f.veer = 0; f.bend *= 1 - Math.min(1, dt * 3); }
    f.v = lerp(f.v, speed, Math.min(1, dt * (speed > f.v ? 4 + 7 * g.kick : g.kick === 1 ? 9 : 1.8)));
    this.move(f, dt);
  }
  /** Shifts a little without turning, as one can on its side fins. */
  private slide(f: Fish, dx: number, dy: number): void { const there = depthOf(f.x + dx, f.y + dy); if (there > 10 || there > depthOf(f.x, f.y)) { f.x += dx; f.y += dy; } }
  private move(f: Fish, dt: number): void {
    const nx = f.x + Math.cos(f.h) * f.v * dt, ny = f.y + Math.sin(f.h) * f.v * dt * .86, here = depthOf(f.x, f.y), there = depthOf(nx, ny), { every, stroke } = GAITS[f.school.sp.genome.manner];
    if (there > 9 || there >= here) { f.x = nx; f.y = ny; }
    else { if (here > 9 || f.mood !== 'swim') f.h += 3.4 * dt * (hash(f.seed, 3) > .5 ? 1 : -1); f.v *= .9; }
    if (stroke) {
      // One whole stroke, and then it is carried on by it. In a hurry they come quicker; with nowhere to go, only a bell goes on.
      const hurry = clamp(f.v / (f.school.sp.speed * 3), 1, 3);
      if (f.held > 0) f.held -= dt * hurry;
      else if (f.going || f.phase % TAU > .01 || stroke > 1.4) {
        const was = Math.floor(f.phase / TAU);
        f.phase += dt * hurry * TAU / stroke;
        if (Math.floor(f.phase / TAU) !== was) { f.phase = (was + 1) * TAU; f.held = (every - stroke) * (.6 + this.rand() * .8); }
      }
    } else f.phase += dt * (1.6 + f.v * .42 * (14 / Math.max(10, f.len)));
    // Off the bed, whatever it does; and back to its own depth where there is room. A frightened one goes down a little.
    const want = Math.max(6, Math.min(f.own + (f.school.fright > 0 ? 14 : 0), depthOf(f.x, f.y) - 4));
    f.deep = want < f.deep ? want : lerp(f.deep, want, Math.min(1, dt * .8));
  }

  /** It is off that way: a flick round, then as fast as its kind can go. `wait` is how long the fright takes to reach it. */
  private bolt(f: Fish, way: number, secs: number, wait: number): void {
    // Not up the beach.
    for (const k of [0, .7, -.7, 1.4, -1.4]) if (depthOf(f.x + Math.cos(way + k) * 26, f.y + Math.sin(way + k) * 22) > 12) { way += k; break; }
    f.mood = 'flee'; f.t = secs; f.wait = wait; f.away = way; f.veer = 0;
    f.dash = this.dash(f.school.sp) * (.85 + this.rand() * .3);
  }
  /** As fast as a kind can go, for a moment. */
  private dash({ speed, genome }: Species): number { return clamp(speed * 6 * (GAITS[genome.manner].stroke && speed > 4 ? 1.7 : 1), 24, 88); }
  /** Everything near a spot bolts from it, and its school with it. */
  scare(x: number, y: number, r: number, residentsOnly = false): void {
    for (const s of this.schools) {
      if (residentsOnly && s.visitor) continue;
      if (!s.fish.some(f => !f.hunt?.active && f.mood === 'swim' && Math.hypot(f.x - x, f.y - y) < r + f.len * .25)) continue;
      s.fright = 2.6 + this.rand() * 1.6;
      const way = Math.atan2(s.y - y, s.x - x);
      for (const f of s.fish) if (!f.hunt?.active && f.mood === 'swim') {
        // Each away from it, and they lean the way the school goes. It runs through them from the nearest out.
        const dx = f.x - x, dy = f.y - y, d = Math.hypot(dx, dy) || 1;
        this.bolt(f, Math.atan2(dy / d + Math.sin(way) * .6, dx / d + Math.cos(way) * .6) + (this.rand() - .5) * .6, .5 + this.rand() * .5, Math.min(.35, d / 240) + this.rand() * .05);
      }
      this.aimFor(s, way, 60);
    }
  }
  /** Something big is going by: whoever is near gives it room, and a `hunter` much more and sooner. Said again each step it does. */
  /** Nothing as long as what it `eats` or longer gives way. */
  loom(x: number, y: number, r: number, by: Fish | null = null, hunter = false, eats = Infinity): void { this.looms.push({ x, y, r, by, hunter, eats }); }
  /** Whether it is in the sea, and not in anybody. */
  has(f: Fish): boolean { return this.schools.includes(f.school) && f.school.fish.includes(f); }
  /** Out of the jaws again, and off. */
  release(f: Fish, x: number, y: number, way: number): void {
    f.x = x; f.y = y; f.h = way;
    f.deep = Math.max(6, Math.min(f.deep, depthOf(x, y) - 4));
    f.school.fish.push(f);
    if (!this.schools.includes(f.school)) this.schools.push(f.school);
    this.bolt(f, way, 1.2, 0);
  }
  /** One fish by itself that belongs to no patch, so none grows in its place once it is eaten. */
  add(sp: Species, zone: Zone, x: number, y: number, h: number, len: number): Fish {
    const seed = 1 + Math.floor(hash(Math.round(x), Math.round(y)) * 2 ** 20), deep = Math.max(6, Math.min(LIVES[zone].deep[0], depthOf(x, y) - 4));
    const s: School = { sp, zone, visitor: true, hx: x, hy: y, x, y, gx: x, gy: y, h, v: sp.speed, face: h, pace: 1, balk: 0, rest: 1, leg: 0, fright: 0, fish: [] };
    const f: Fish = { id: this.nextId++, x, y, h, v: sp.speed, phase: 0, bend: 0, deep, own: LIVES[zone].deep[0], seed, above: aboveOf(sp, len), len, school: s, ox: 0, oy: 0, mood: 'swim', t: 0, held: 0, going: true, veer: 0, wait: 0, away: 0, dash: 0 };
    this.byId.set(f.id, f);
    s.fish.push(f);
    this.schools.push(s);
    return f;
  }
  /** Captures compact tuples for every live fish for network snapshots. */
  captureShoals(): FishSnap[] {
    const out: FishSnap[] = [];
    for (const s of this.schools) {
      const spIdx = SPECIES_INDEX.get(s.sp) ?? 0;
      for (const f of s.fish) {
        out.push([f.id, spIdx, r1(f.len), r1(f.x), r1(f.y), r3(f.h), r1(f.v), r2(f.bend), r2(f.phase), Math.round(f.deep)]);
      }
    }
    return out;
  }
  /** Applies remote fish snapshots using one lightweight cached school per live fish. */
  applyShoals(snaps: readonly FishSnap[], snapNow = false): void {
    const active: School[] = [];
    for (const [id, spIdx, len, x, y, h, v, bend, phase, deep] of snaps) {
      if (id >= this.nextId) this.nextId = id + 1;
      let f = this.byId.get(id);
      let isNew = false;
      if (!f) {
        const sp = species[spIdx] ?? species[0];
        const s: School = { sp, zone: sp.zone, visitor: true, hx: x, hy: y, x, y, gx: x, gy: y, h, v, face: h, pace: 1, balk: 0, rest: 1, leg: 0, fright: 0, fish: [] };
        f = {
          id, x, y, h, v, phase, bend, deep, own: deep, seed: id * 31 + 7,
          above: aboveOf(sp, len), len, school: s, ox: 0, oy: 0,
          mood: 'swim', t: 0, held: 0, going: true, veer: 0, wait: 0, away: 0, dash: 0,
        };
        s.fish.push(f);
        this.byId.set(id, f);
        this.remoteSchoolCache.set(id, s);
        isNew = true;
      }
      let s = this.remoteSchoolCache.get(id);
      if (!s) {
        s = { sp: f.school.sp, zone: f.school.zone, visitor: true, hx: x, hy: y, x, y, gx: x, gy: y, h, v, face: h, pace: 1, balk: 0, rest: 1, leg: 0, fright: 0, fish: [f] };
        f.school = s;
        this.remoteSchoolCache.set(id, s);
      }
      if (isNew || snapNow || Math.hypot(x - f.x, y - f.y) > 40) {
        f.x = x; f.y = y; f.h = h; f.v = v; f.bend = bend; f.phase = phase; f.deep = deep;
      }
      this.remoteTargets.set(id, { tx: x, ty: y, th: h, tv: v, tbend: bend, tphase: phase, tdeep: deep });
      s.x = f.x; s.y = f.y; s.h = f.h; s.v = f.v;
      s.fish.length = 1;
      s.fish[0] = f;
      active.push(s);
    }
    this.schools.length = 0;
    this.schools.push(...active);
  }
  /** Smoothly extrapolates and eases live remote fish between snapshots. */
  stepRemote(dt: number): void {
    this.now += dt;
    const ease = 1 - Math.exp(-dt * 14);
    for (const s of this.schools) {
      for (const f of s.fish) {
        const tg = this.remoteTargets.get(f.id);
        if (!tg) continue;
        tg.tx += Math.cos(tg.th) * tg.tv * dt * 0.5;
        tg.ty += Math.sin(tg.th) * tg.tv * dt * 0.5 * 0.86;
        f.x = lerp(f.x, tg.tx, ease);
        f.y = lerp(f.y, tg.ty, ease);
        f.h += turnTo(f.h, tg.th) * ease;
        f.v = lerp(f.v, tg.tv, ease);
        f.bend = lerp(f.bend, tg.tbend, ease);
        f.deep = lerp(f.deep, tg.tdeep, ease);
        f.phase += dt * (1.6 + f.v * 0.42 * (14 / Math.max(10, f.len)));
        s.x = f.x; s.y = f.y; s.h = f.h; s.v = f.v;
      }
    }
  }
  /** Gives a school somewhere to go in its own water, about that way and at least so far. */
  private aimFor(s: School, way: number, least: number): void {
    const len = s.fish[0]?.len ?? 10, flat = s.sp.genome.manner === 'scuttle' ? .25 : .8;
    s.leg = 0; s.balk = 1.1; s.pace = .8 + this.rand() * .45;
    if (this.depleted(s.hx, s.hy)) { s.gx = s.x; s.gy = s.y; }
    else { s.gx = s.hx; s.gy = s.hy; }
    for (let k = 0; k < 12; k++) {
      const a = way + (this.rand() - .5) * (.5 + k * .5), d = least + this.rand() * 60, x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d * flat;
      if (k < 8 && Math.hypot(x - s.hx, y - s.hy) > 120) continue;
      if (this.depleted(x, y) || !this.fits(s.zone, x, y, len) || ![.66, .33].every(u => this.fits(s.zone, lerp(s.x, x, u), lerp(s.y, y, u), 10))) continue;
      s.gx = x; s.gy = y;
      return;
    }
  }
  churn(x: number, y: number, r: number, k: number, t: number): void { if (this.stirred.length < 60) this.stirred.push({ x, y, r, k, at: t }); }
  tick(dt: number, t: number, cx: number, cy: number, w: number, h: number, night: boolean, player?: Player, cue?: HuntCue): void {
    this.now = t;
    this.people(cx, cy, w, h, t, night);
    for (const b of this.bare) this.looms.push(b);
    for (const s of this.schools) for (const f of s.fish) if (f.len >= 30) this.loom(f.x, f.y, f.len * .4, f);
    for (const s of [...this.schools]) {
      s.fright = Math.max(0, s.fright - dt);
      s.balk = Math.max(0, s.balk - dt);
      const big = s.fish[0]?.len ?? 10, nimble = clamp(15 / big, .4, 1), gx = s.gx - s.x, gy = (s.gy - s.y) / .86, far = Math.hypot(gx, gy), sp = s.sp.speed * 1.25 * s.pace * (s.fright > 0 ? 2.2 : 1);
      s.leg += dt;
      // There, or just past it: a school doesn't go round and round for a spot it has missed.
      if (far < 8 || (far < 26 && s.v > 1 && gx * Math.cos(s.h) + gy * Math.sin(s.h) < 0) || s.leg > 16) {
        s.gx = s.x; s.gy = s.y;
        s.v = Math.max(0, s.v - dt * 14);
        s.rest -= dt;
        if (s.rest <= 0) { this.aimFor(s, s.h, 44); s.rest = lerp(s.sp.rest[0], s.sp.rest[1], this.rand()) * 9; }
      } else {
        // The school's own middle swims like one big fish: round to its way, and slower while it turns.
        const off = turnTo(s.h, Math.atan2(gy, gx));
        s.h += clamp(off * 2, -1.5, 1.5) * nimble * dt * (s.fright > 0 ? 2.4 : 1);
        s.v = lerp(s.v, sp * (1 - .6 * Math.min(1, Math.abs(off) / 1.6)) * Math.min(1, .35 + far / 26), Math.min(1, dt * 2));
      }
      // Its places come round after it, slower the wider it is, so nobody is swung about on the outside of a turn.
      s.face += clamp(turnTo(s.face, s.h), -.4, .4) * dt;
      const c = Math.cos(s.h), q = Math.sin(s.h), fc = Math.cos(s.face), fq = Math.sin(s.face), nx = s.x + c * s.v * dt, ny = s.y + q * s.v * dt * .86, there = depthOf(nx, ny);
      if (there > (big > 24 ? 20 : 12) || there >= depthOf(s.x, s.y)) { s.x = nx; s.y = ny; } else { s.v *= .9; if (!s.balk) this.aimFor(s, s.h + Math.PI, 30); }
      // What the light draws in keeps close, and comes to water that has been fished out too.
      const lured = (s.lured ?? 0) > 0, pack = lured ? PACKED : 1;
      for (const f of s.fish) {
        if (player && f.hunt) {
          const rushing = f.hunt.striking;
          const pose = f.hunt.tick(dt, f.x, f.y, player, 90, f.above.len > player.length, cue);
          if (pose) {
            f.mood = 'swim'; f.veer = 0;
            const turn = turnTo(f.h, pose.h);
            f.h += f.hunt.striking ? turn : clamp(turn, -5 * dt, 5 * dt);
            f.bend = lerp(f.bend, clamp(turn * 5, -1, 1), Math.min(1, dt * 9));
            f.x = pose.x; f.y = pose.y;
            f.v = f.hunt.striking ? f.hunt.strike.speed : 0;
            f.phase += dt * (f.hunt.striking ? 15 : 2);
            f.deep = lerp(f.deep, Math.min(player.deep, depthOf(f.x, f.y) - 4), Math.min(1, dt * 9));
            continue;
          }
          if (rushing) f.v = 0; // A spent rush must not carry it on through the bank.
        }
        if (f.mood === 'flee') {
          if (f.wait > 0) { f.wait -= dt; this.move(f, dt); continue; }
          f.t -= dt;
          const off = turnTo(f.h, f.away);
          if (f.dash && Math.abs(off) > .45) {
            f.h += clamp(off * 14, -15, 15) * dt;
            f.bend = lerp(f.bend, clamp(off, -1, 1), Math.min(1, dt * 24));
            f.v *= Math.exp(-dt * 4);
          } else {
            if (f.dash) {
              // A hard stroke launches it out of the turn.
              f.v = lerp(f.v, f.dash, 1 - Math.exp(-dt * 16));
              if (f.v >= f.dash * .9) f.dash = 0;
            } else f.v = Math.max(10, sp, f.v * Math.exp(-dt * 1.5));
            f.bend *= Math.exp(-dt * 6);
          }
          f.going = true;
          this.move(f, dt);
          if (f.t <= 0) { f.mood = 'swim'; f.dash = 0; }
        } else if (f.mood === 'swim') {
          let tx = s.x + (f.ox * fc - f.oy * fq) * pack + Math.sin(t * .7 + f.ox) * 2, ty = s.y + (f.ox * fq + f.oy * fc) * .85 * pack + Math.cos(t * .6 + f.oy) * 2, vx = c * s.v, vy = q * s.v;
          if (depthOf(tx, ty) < 13) { tx = lerp(tx, s.x, .65); ty = lerp(ty, s.y, .65); }
          // Something big coming by: it gives way, more the nearer it is.
          let px = 0, py = 0, near = 0;
          for (const b of this.looms) {
            if ((b.bare && (s.visitor || lured)) || b.by === f || (b.by && b.by.len < f.len * 1.8) || f.above.len >= b.eats) continue;
            const dx = f.x - b.x, dy = (f.y - b.y) / .86, berth = b.hunter ? HUNTED : BERTH, room = b.r + berth;
            if (Math.abs(dx) > room || Math.abs(dy) > room) continue;
            const d = Math.hypot(dx, dy) || 1, k = clamp((room - d) / berth) * (b.hunter ? HASTE : 1);
            px += dx / d * k; py += dy / d * k; near = Math.max(near, k);
          }
          // Its place in the school moves on; it keeps up with that, and makes good what it is behind by.
          let bx = tx - f.x, by = ty - f.y;
          const behind = Math.hypot(bx, by), dash = this.dash(s.sp), most = Math.max(sp * 1.7, Math.min(46, dash, sp + behind * .8), Math.min(near * 40, Math.max(40, dash))), { weave } = GAITS[f.school.sp.genome.manner];
          if (!near && s.v < 1.5 && behind < 11) {
            // The school hangs still, and so does it: it shifts into its place on its fins and comes round to how the rest lie.
            const k = Math.min(1, 3 / (behind || 1)) * .7 * dt;
            if (behind > 1.5) this.slide(f, bx * k, by * k);
            f.h += clamp(turnTo(f.h, s.h + Math.sin(t * .31 + f.ox) * .5), -.7, .7) * dt;
            this.swim(f, 0, 0, dt);
            continue;
          }
          if (s.v > 2 && behind < 46) {
            // Ahead of its place it only eases off, and lets that come up to it.
            const along = bx * c + by * q, ease = along < 0 ? -along - Math.min(-along, s.v * .7) : 0;
            bx += c * ease; by += q * ease;
          }
          vx += bx + px * 46; vy += by + py * 46;
          if (weave && !near) { const a = Math.sin(f.phase * .3 + f.seed % 7) * weave, x = vx; vx = x * Math.cos(a) - vy * Math.sin(a); vy = x * Math.sin(a) + vy * Math.cos(a); }
          const v = Math.hypot(vx, vy), k = v > most ? most / v : 1;
          this.swim(f, vx * k, vy * k, dt, near ? 6 : s.fright > 0 ? 5 : 2.8 * nimble, near ? 1 : this.push(f));
        }
      }
      // None lies on another.
      for (let i = 1; i < s.fish.length; i++) for (let j = 0; j < i; j++) {
        const a = s.fish[i], b = s.fish[j];
        if (a.mood !== 'swim' || b.mood !== 'swim') continue;
        const dx = a.x - b.x, dy = (a.y - b.y) / .86, room = Math.min(a.len, b.len) * .55 + 2;
        if (Math.abs(dx) > room || Math.abs(dy) > room) continue;
        const d = Math.hypot(dx, dy), way = d > .1 ? Math.atan2(dy, dx) : hash(a.seed, 5) * TAU, by = Math.max(0, room - d) * Math.min(.5, 1.6 * dt);
        this.slide(a, Math.cos(way) * by, Math.sin(way) * by); this.slide(b, -Math.cos(way) * by, -Math.sin(way) * by);
      }
    }
    this.looms.length = 0;
    // Quick fish leave the water shining behind them.
    if ((this.stir -= dt) <= 0) {
      this.stir = .07;
      this.stirred = this.stirred.filter(g => t - g.at < .75);
      if (night) for (const s of this.schools) for (const f of s.fish) if (f.v > 30 && f.x > cx - w / 2 - 20 && f.x < cx + w / 2 + 20 && f.y > cy - h / 2 - 20 && f.y < cy + h / 2 + 20) this.churn(f.x - Math.cos(f.h) * f.len * .4, f.y - Math.sin(f.h) * f.len * .4, 3 + f.len * .22, clamp((f.v - 20) / 60), t);
    }
  }
  killer(p: Player): Fish | undefined {
    for (const s of this.schools) for (const f of s.fish) {
      if (f.hunt && level(f.deep, p.deep, f.above.len) && f.hunt.caught(f.x, f.y, f.h, p)) return f;
    }
  }

  /** The nearest fish it could eat that is close in front of it. */
  ahead(p: Eater): Fish | undefined {
    const c = Math.cos(p.heading), q = Math.sin(p.heading);
    let best: Fish | undefined, gap = p.length + 60;
    for (const s of this.schools) for (const f of s.fish) {
      const dx = f.x - p.x, dy = f.y - p.y;
      if (f.above.len >= p.length || Math.abs(dx) >= gap || Math.abs(dy) >= gap) continue;
      const d = Math.hypot(dx, dy);
      if (d < gap && dx * c + dy * q > d * .5) { gap = d; best = f; }
    }
    return best;
  }

  bite(p: Eater): Fish | undefined {
    for (const s of this.schools) for (const f of s.fish) {
      if (f.above.len >= p.length || !level(p.deep, f.deep, p.length) || !bites(p.x, p.y, p.heading, p.length, f.x, f.y, f.h, f.above.len)) continue;
      s.fish.splice(s.fish.indexOf(f), 1);
      if (!s.fish.length) this.drop(s);
      return f;
    }
  }

  /** Those after the player, and how much, 0 to 1. */
  get threats(): { x: number; y: number; k: number }[] { return this.schools.flatMap(s => s.fish.flatMap(f => (f.hunt?.active ? { x: f.x, y: f.y, k: f.hunt.threat } : []))); }

  get rushing(): { x: number; y: number; h: number; speed: number; length: number }[] {
    return this.schools.flatMap(s => s.fish.flatMap(f => (f.hunt?.striking ? { x: f.x, y: f.y, h: f.h, speed: f.hunt.strike.speed, length: f.above.len } : [])));
  }

  warnings(v: Painter, p: Player, calm = false): void {
    for (const s of this.schools) for (const f of s.fish) {
      f.hunt?.warn(v, calm, p);
    }
  }

  jaws(v: Painter, calm = false, t = 0): void {
    for (const s of this.schools) for (const f of s.fish) {
      f.hunt?.jaws(v, { x: f.x, y: f.y, h: f.h }, calm, t);
    }
  }

  glows(out: Glow[], t: number, p?: Player): void {
    for (const g of this.stirred) { const u = 1 - (t - g.at) / .75; if (u > 0) out.push({ x: g.x, y: g.y, r: g.r * (.7 + .3 * u), k: g.k * u }); }
    for (const s of this.schools) for (const f of s.fish) {
      if (f.v > 30) out.push({ x: f.x, y: f.y, r: 4 + f.len * .35, k: clamp((f.v - 16) / 50) });
      if (p) f.hunt?.glows(out, p);
    }
  }

  /** Makes gold of all that are a mouthful for the `eater`. No fish loses its gold in plain sight: only one it has outgrown, once out of `view`. */
  gild(eater: number, view: { x: number; y: number; w: number; h: number }): void {
    for (const s of this.schools) for (const f of s.fish) {
      const r = f.above.len;
      if (isMouthful(f, eater)) f.gilt = true;
      else if (f.gilt && (f.x < view.x - r || f.x > view.x + view.w + r || f.y < view.y - r || f.y > view.y + view.h + r)) f.gilt = false;
    }
  }

  /** Those that are gold for the `eater` are drawn so, and so is the `prize`. They keep that colour however deep they are. With `picks`, how long somebody is, all they can eat stands out, and what is too big for them doesn't. */
  draw(v: Painter, eater = 0, prize: Fish | null = null, picks = 0): void {
    const { dark } = v.env;
    // All the shadows first, so none falls on a fish.
    for (const s of this.schools) for (const f of s.fish) {
      if (!v.sees(f.x, f.y, f.above.len * .4 + Math.max(12, f.deep * .06 + 2))) continue;
      const bed = bedOf(f.x, f.y);
      if (bed < 150) v.fishShade(f.x, f.y, f.h, f.above.len, f.above.wide, bed - f.deep);
    }
    for (const s of this.schools) for (const f of s.fish) {
      const { x, y, above } = f, deep = Math.round(f.deep);
      if (dark && above.lights) {
        const { at, halo } = above.lights;
        const lx = x + Math.cos(f.h) * at, ly = y + Math.sin(f.h) * at;
        if (v.sees(lx, ly, halo.r + LIGHT_CELL)) v.halo(lx, ly, halo, RISES[deep]);
      }
      if (!v.sees(x, y, above.radius)) continue;
      const stroke = clamp(f.v / (s.sp.speed * 1.5) + .4 * Math.abs(f.bend), .2, 1.35);
      const big = f === prize || isGold(f, eater), thin = big && isThin(above), food = above.len < picks, down = food ? Math.min(HIGH, deep) : deep, shown = big && !food ? Math.min(12, clear(deep)) : clear(down), art = big ? golden(above) : above;
      if (thin) drawThinGleam(v, f, shown, this.now);
      // One with a light of its own needs neither once that is on.
      const marked = food && !(dark && above.lights);
      v.fish({ art: marked ? withLine(art) : art, x, y, h: f.h, phase: f.phase, bend: f.bend, stroke, down, deep: shown, shine: big ? (thin ? .8 : .55) : marked ? SHINES : undefined });
      if (f === prize) v.halo(x, y, GOLD_HALO, 1.2); else if (big && dark) v.halo(x, y, GOLD_HALO, thin ? .65 : .4);
    }
  }
}
