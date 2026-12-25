import { SLIM, roundOf } from './balloon';
import { FOOT, SKIN, drawOrange, orangeFish } from './cast';
import type { Above } from './fish-above';
import { shining } from './glow';
import { Goggle, eyeSize } from './goggle';
import { TAU, clamp, hash, lerp, smooth } from './grid';
import { ink, lit, type Color } from './kit';
import { Lips, type Scene } from './lips';
import type { Painter } from './painter';
import { P } from './palette';
import type { Fish } from './shoal';
import type { Swimmer } from './swimmer';

/*
 * The orange fish with something in it: a ball of stretched skin with a small face in front, a tail that can hardly push it
 * behind, and in it, seen through the skin, what it has eaten, tumbling about. It is drawn a pixel at a time, since no two
 * moments of it have the same shape: it wobbles like jelly on springs. Empty, it is the fish of cast.ts. Only looks are in
 * here; the rules (balloon.ts, duel.ts) never ask it for anything.
 */

/** Half the box it is drawn in, and how many ways round it its outline is kept. */
const HALF = 40, SIDE = HALF * 2 + 1, WAYS = 96;
/** How stiff its springs are, and how soon they come to rest: how fat it is, and how it is squashed. */
const FAT = { pull: 620, rest: 11 }, SQUASH = { pull: 420, rest: 7.5 };
/** How much a change of speed squashes it, and the most it can be. */
const GIVES = .0034, MOST = .3;
/** With more than this in it, it quivers, and with this much it is about to burst. */
const TIGHT = 7, BURSTS = 18;
/** Seconds what a bite shakes out flies as bright as it was in the belly, and how far it is thrown before it is just a fish in the sea again. */
const THROWN = .95, FAR = 74;
/** Seconds its trail lasts, and the seconds of the blow, which all but stand still (two.ts). */
const TRAIL = 1.1, BLOW = .075;
/** How much of it shines after dark: more than the slim fish, or nobody would see what is at stake. */
const SHINES = .85;
/** Seconds it shakes its head once it has whizzed, and the seconds a burp's bubble has. */
const DAZED = .4, BUBBLE = .75;

/* Its skin where it is stretched thin, its bands, and all else on it. */
const THIN = ['#ffe9b0', '#ffcb7c', '#ffb052', '#ff8c30', '#ec6720', '#bb4318'].map(ink);
const BAND = ['#fffbe8', '#fff3d0', '#ffe9b8', '#f7cf94', '#dba163', '#b0622f'].map(ink), FIN = ink('#ee3f1f'), FIN_DARK = ink('#a82318');
const WHITE = ink('#fffdf2'), LIPS = ink('#ff6f7d'), THROAT = ink('#6d1830');
/** Those in it, nose left and nose up left. They are as bright as sweets, whatever they were in the sea, so that they can be told apart in a crowd. Out in the water they have a dark line round them as well. */
const FLAT = ['.###...#', '#o####.#', '#######.', '.###..##'], SLANT = ['###...', '#o##..', '####.#', '.#####', '...##.', '..##..'], LINE = ink('#611a30');
const HUES = ['#8df3e6', '#e2a8ff', '#d9f97d', '#ffa3cb', '#a9d2ff'].map(ink), GOLD = [ink('#fffcd8'), ink('#ffe03a'), ink('#5c2408')] as const;

/**
 * Its belly is hollow, and darker than its skin, which goes round it like the peel of an orange: `PEEL` pixels of it, and one
 * more where it thins out. What is in there slips in behind that, so it is never on top of the fish, but in it.
 */
const HOLLOW = ['#f0893c', '#df6b28', '#c9531d', '#ad3f18', '#8d2e16', '#6d2114'].map(ink), INNER = ['#ffc070', '#ff9f4c', '#f07f30', '#d9621f', '#bd4619', '#8f2c17'].map(ink), PEEL = 2.1;
/** `HUES` and gold as they are in there, in the warm light that comes through the skin: near it, deeper in or in its shade, and in both. */
const WITHIN = [['#97e6c2', '#5fae93', '#437867'], ['#e29be0', '#ab66ac', '#77467a'], ['#dde866', '#a5ab42', '#73732f'], ['#ff9cb0', '#d4647f', '#983f58'], ['#a8c0f2', '#738bc2', '#525f92'], ['#ffe03a', '#ffe03a', '#f2b830']].map(r => r.map(ink)), GILT = ink('#fffcd8'), EYE = ink('#4a1522');
/** Where the hollow ends, at the band behind its head and the one before its tail, in shares of its width from the middle. */
const COLLAR = .5, CUFF = -.74;
/** How far from the gold fish it lights the belly up. */
const GLEAMS = 8.5;

/** One of those in it. (x, y) is from the middle of the ball, in shares of its width. */
interface Loot { readonly fish: Fish; readonly gold: boolean; /** Which of `HUES`. */ readonly hue: number; readonly c: Color; /** It lies deep in, behind the others. */ readonly low: boolean; x: number; y: number; vx: number; vy: number; h: number; spin: number }
interface Shell { readonly l: Loot; readonly way: number; readonly far: number }
interface Puff { x: number; y: number; vx: number; vy: number; r: number; age: number; lasts: number }

export class Balloon {
  private readonly slim: Above;
  private r = 0; private vr = 0;
  /** How it is squashed: along one way and across it, twice, as any squash is made up of the two. */
  private a = 0; private b = 0; private va = 0; private vb = 0;
  private t = 0; private n = 0; private ate = 0;
  /** For whoever wants less motion: nothing wobbles, flaps like mad or tumbles. */
  private calm = false;
  private wasX = 0; private wasY = 0; private wasFlying = false; private dazed = 0; private flew = 0;
  private loot: Loot[] = [];
  private puffs: Puff[] = []; private due = 0;
  /** The bite: where it was, how big the ball was and how much was in it, seconds since, and all it threw out. */
  private bang = { x: 0, y: 0, r: 0, n: 0, age: 9 }; private shells: Shell[] = [];
  private trail: { x: number; y: number; age: number }[] = [];
  private readonly rim = new Float32Array(WAYS); private readonly bumps = new Float32Array(WAYS); private readonly px = new Uint32Array(SIDE * SIDE);
  /** What of those in it lies where, before the skin is laid over them. */
  private readonly inside = new Uint8Array(SIDE * SIDE);
  private readonly eyes = new Goggle();
  private readonly lips = new Lips();

  constructor(length: number) { this.slim = orangeFish(length); }

  /** Include the tail, which moves back as the belly fills. */
  get radius(): number { return Math.max(this.r + 10, this.slim.radius + Math.max(0, this.r - 6.5)); }
  /** Half its width as it is drawn now. */
  get half(): number { return Math.max(SLIM, this.r); }
  /** Nose to tail, and half its height, for what is laid round it. */
  get long(): number { return Math.max(this.slim.len, this.r * 2 + 9); }

  /** Another turn: nothing has happened yet. */
  clear(): void { this.r = this.vr = this.a = this.b = this.va = this.vb = this.n = this.dazed = 0; this.loot = []; this.puffs = []; this.shells = []; this.trail = []; this.bang.age = 9; this.lips.clear(); }

  /** A burp, for `n` that have gone down. */
  burp(s: Swimmer, n: number, calm: boolean): void {
    const c = Math.cos(s.heading), q = Math.sin(s.heading), out = this.half + 6;
    this.puffs.push({ x: s.x + c * out, y: s.y + q * out, vx: c * 26, vy: q * 26 - 10, r: clamp(2.5 + n * .35, 3, 7), age: 0, lasts: BUBBLE });
    if (!calm) this.vr -= 60;
    this.glad();
  }

  /** Something has just delighted it, for so many seconds. */
  glad(secs?: number): void { this.eyes.glad(secs); }
  /** A meal has gone in. */
  fed(): void { this.glad(); this.lips.ate(); }
  /** A lunge has come to nothing. */
  missed(): void { this.lips.missed(); }

  tick(dt: number, s: Swimmer, meals: readonly Fish[], gold: Fish | null, calm: boolean, sight?: Scene): void {
    this.t += dt; this.calm = calm;
    const flying = s.whizzing, { flight } = s;
    if (this.wasFlying && !flying) this.dazed = calm ? 0 : DAZED;
    this.dazed = Math.max(0, this.dazed - dt);
    if (!this.wasFlying && flying) this.pop(s, flight!.n);
    // It goes down as it whizzes, fluttering.
    const u = flying ? clamp(s.flown / flight!.lasts) : 1;
    this.n = flying ? this.flew * (1 - u) ** 1.4 : s.belly;
    const goal = this.n > .02 ? roundOf(this.n) : 0;
    if (calm) { this.r = lerp(this.r, goal, 1 - Math.exp(-dt * 18)); this.vr = this.a = this.b = this.va = this.vb = 0; }
    else {
      const from = Math.max(this.r, goal ? SLIM - 1 : 0);
      this.vr += ((goal - from) * FAT.pull - this.vr * FAT.rest) * dt;
      this.r = Math.max(0, from + this.vr * dt);
      if (!goal && this.r < SLIM) { this.r = this.vr = 0; }
      // What its speed has changed by squashes it that way.
      const dx = clamp(s.vx - this.wasX, -260, 260), dy = clamp(s.vy - this.wasY, -260, 260), d = Math.hypot(dx, dy), way = Math.atan2(dy, dx) * 2, soft = GIVES * (flying ? .4 : 1) * clamp(this.r / 14, .4, 1.3);
      // And at speed it is drawn out.
      const fast = clamp((s.speed - 90) / 260) * .16, along = Math.atan2(s.vy, s.vx) * 2;
      this.va += ((Math.cos(along) * fast - this.a) * SQUASH.pull - this.va * SQUASH.rest) * dt - Math.cos(way) * d * soft * 16;
      this.vb += ((Math.sin(along) * fast - this.b) * SQUASH.pull - this.vb * SQUASH.rest) * dt - Math.sin(way) * d * soft * 16;
      this.a += this.va * dt; this.b += this.vb * dt;
      const much = Math.hypot(this.a, this.b);
      if (much > MOST) { this.a *= MOST / much; this.b *= MOST / much; }
      this.slosh(dt, dx, dy, s.heading);
    }
    this.wasX = s.vx; this.wasY = s.vy; this.wasFlying = flying;
    this.take(s, meals, gold);
    if (calm) this.lie(s.heading);
    this.breathe(dt, s, flying, u);
    this.eyes.tick(dt, s, sight, flying || this.dazed > 0, calm);
    this.lips.tick(dt, s, Math.max(this.slim.len * .5, this.r), sight, flying || this.dazed > 0, calm);
  }

  /** The jaws are shut on it: all that was in it is off to all sides, from where it was in there. */
  private pop(s: Swimmer, n: number): void {
    this.flew = n;
    this.bang = { x: s.x, y: s.y, r: this.half, n, age: 0 };
    this.shells = this.loot.map((l, i) => ({ l, way: Math.atan2(l.fish.y - s.y, l.fish.x - s.x), far: FAR * lerp(.7, 1.25, hash(i, n)) }));
    this.loot = [];
  }

  /** What has been eaten since goes in by the mouth. What is no longer in it is gone. */
  private take(s: Swimmer, meals: readonly Fish[], gold: Fish | null): void {
    if (!meals.length) { if (s.whizzing || !this.r) this.loot = []; return; }
    this.loot = this.loot.filter(l => meals.includes(l.fish));
    for (const fish of meals) if (!this.loot.some(l => l.fish === fish)) {
      const { seed } = fish.above, c = Math.cos(s.heading), q = Math.sin(s.heading), side = (hash(seed, this.loot.length) - .5) * 5;
      const hue = this.ate++ % HUES.length;
      this.loot.push({
        fish, gold: fish === gold, hue, c: HUES[hue], low: fish !== gold && this.ate % 5 > 2,
        x: c * .7, y: q * .7, vx: -c * 5 - q * side, vy: -q * 5 + c * side, h: s.heading + Math.PI, spin: side * 2,
      });
    }
  }
  /** Or they lie still, spread out evenly behind its face, and turn with it. */
  private lie(heading: number): void {
    const { loot, r } = this, back = .1 + 1.2 / Math.max(6, r), room = 1 - back - 2.6 / Math.max(6, r);
    for (const [i, l] of loot.entries()) {
      const far = Math.sqrt((i + .5) / loot.length) * room, way = heading + i * 2.4;
      l.x = Math.cos(way) * far - Math.cos(heading) * back; l.y = Math.sin(way) * far - Math.sin(heading) * back; l.h = heading + i * 2.4;
    }
  }
  /** They tumble about in there, are thrown against the skin as it turns and stops, and off each other. */
  private slosh(dt: number, dx: number, dy: number, heading: number): void {
    // The face has the front of it to itself.
    const { loot, r } = this, back = .1 + 1.2 / Math.max(6, r), ox = -Math.cos(heading) * back, oy = -Math.sin(heading) * back, room = 1 - back - 2.6 / Math.max(6, r);
    for (const [i, l] of loot.entries()) {
      l.vx -= dx * .02; l.vy -= dy * .02;
      // None of them wants to be there.
      const kick = Math.sin(this.t * (5 + i % 4) + i * 2.4);
      l.vx += Math.cos(l.h) * kick * 9 * dt; l.vy += Math.sin(l.h) * kick * 9 * dt;
      for (const o of loot.slice(0, i)) {
        const x = l.x - o.x, y = l.y - o.y, d = Math.hypot(x, y) || .01, near = 9 / Math.max(7, r) - d;
        if (near > 0) { const f = near * 150 * dt / d; l.vx += x * f; l.vy += y * f; o.vx -= x * f; o.vy -= y * f; }
      }
      const v = Math.hypot(l.vx, l.vy), slow = v > 2.2 ? Math.exp(-dt * 4) : 1;
      l.vx *= slow; l.vy *= slow; l.x += l.vx * dt; l.y += l.vy * dt; l.h += l.spin * dt; l.spin *= Math.exp(-dt * .6);
      const d = Math.hypot(l.x - ox, l.y - oy);
      if (d <= room) continue;
      const x = (l.x - ox) / d, y = (l.y - oy) / d, out = l.vx * x + l.vy * y;
      l.x = ox + x * room; l.y = oy + y * room;
      if (out > 0) { l.vx -= x * out * 1.8; l.vy -= y * out * 1.8; l.spin = clamp((l.vx * y - l.vy * x) * 4 + (i % 2 ? 2 : -2), -9, 9); }
    }
  }
  /** The bubbles that stream from its mouth as it whizzes, and those that are out. */
  private breathe(dt: number, s: Swimmer, flying: boolean, u: number): void {
    for (const p of this.puffs) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-dt * 4); p.vy = p.vy * Math.exp(-dt * 4) - 14 * dt; }
    this.puffs = this.puffs.filter(p => p.age < p.lasts);
    for (const p of this.trail) p.age += dt / TRAIL;
    this.trail = this.trail.filter(p => p.age < 1);
    this.bang.age += dt;
    if (this.bang.age > THROWN) this.shells = [];
    if (!flying) { this.due = 0; return; }
    if (dt > .004) this.trail.push({ x: s.x, y: s.y, age: 0 });
    this.due -= dt;
    if (this.due > 0) return;
    this.due = lerp(.012, .05, u);
    const i = this.puffs.length + Math.round(this.t * 100), c = Math.cos(s.heading), q = Math.sin(s.heading), out = this.half + 5, side = (hash(i, 3) - .5) * 60;
    this.puffs.push({ x: s.x + c * out, y: s.y + q * out, vx: c * 90 - q * side, vy: q * 90 + c * side, r: 1 + 3.2 * hash(i, 7) * (1 - u * .6), age: 0, lasts: .35 + .4 * hash(i, 5) });
  }

  /** The fish, `shown` deep. */
  draw(v: Painter, s: Swimmer, shown: number, calm: boolean): void {
    const shake = this.dazed ? Math.sin(this.dazed / DAZED * TAU * 2.5) * this.dazed / DAZED : 0;
    if (this.r < SLIM + .3) {
      const pose = { x: s.x, y: s.y, heading: s.heading + shake * .5, deep: s.deep, phase: s.phase, bend: shake || s.bend, effort: s.effort };
      drawOrange(v, pose, this.slim, shown); this.lips.draw(v, pose, this.slim, shown); this.eyes.draw(v, pose, this.slim, shown);
      return;
    }
    if (!v.sees(s.x, s.y, HALF)) return;
    const { slim, r } = this, c = Math.cos(s.heading), q = Math.sin(s.heading), at = Math.max(0, r - 6.5), full = clamp((r - 7) / 9);
    // The slim fish sticks out behind, and with little in it in front as well: then it is a fish with a pot belly.
    const pose = { heading: s.heading, deep: s.deep, phase: s.phase * (1 + full), bend: s.bend, effort: s.effort * .8 + .3 * full };
    drawOrange(v, { ...pose, x: s.x - c * at, y: s.y - q * at }, slim, shown);
    this.outline(calm);
    this.paint(s, full);
    const { px } = this, night = v.env.dark * SHINES, X = Math.round(s.x), Y = Math.round(s.y);
    const line = shining(slim.outline!, night * .4), dot = (o: number, c: Color) => v.under(X + o % SIDE - HALF, Y + Math.floor(o / SIDE) - HALF, c, shown, true);
    // The slim fish has a line round it, so the ball has the same.
    for (let o = SIDE; o < SIDE * (SIDE - 1); o++) if (px[o]) dot(o, shining(px[o], night)); else if (px[o - 1] || px[o + 1] || px[o - SIDE] || px[o + SIDE]) dot(o, line);
  }

  /** How far out the skin is each way round: squashed, bumped out by what is pressed against it, and quivering when it is about to burst. */
  private outline(calm: boolean): void {
    const { rim, bumps, r, a, b, n, t } = this, tight = calm ? 0 : clamp((n - TIGHT) / (BURSTS - TIGHT)), flaps = this.wasFlying && !calm ? 1 : 0;
    for (let i = 0; i < WAYS; i++) {
      const w = i / WAYS * TAU;
      rim[i] = r * (1 + a * Math.cos(2 * w) + b * Math.sin(2 * w) + tight * .022 * Math.sin(3 * w + t * 47) + tight * .014 * Math.sin(5 * w - t * 61) + flaps * .07 * Math.sin(4 * w + t * 90));
    }
    bumps.fill(0);
    for (const l of this.loot) {
      const d = Math.hypot(l.x, l.y), out = d * r + (l.gold ? 6 : 4) - r + 1;
      if (out <= 0) continue;
      const way = Math.atan2(l.y, l.x) / TAU * WAYS, wide = l.gold ? 5 : 3.6;
      for (let k = -8; k <= 8; k++) { const i = Math.round(way) + k, e = (i - way) / WAYS * TAU * r / wide; const at = (i + WAYS * 2) % WAYS; bumps[at] = Math.max(bumps[at], Math.min(2.4, out) * Math.exp(-e * e)); }
    }
    for (let i = 0; i < WAYS; i++) rim[i] += bumps[i];
  }

  private paint(s: Swimmer, full: number): void {
    const { px, rim, r, loot } = this, c = Math.cos(s.heading), q = Math.sin(s.heading), box = Math.min(HALF, Math.ceil(r * 1.4) + 6);
    px.fill(0);
    const set = (x: number, y: number, color: Color): void => { const i = Math.round(x) + HALF, j = Math.round(y) + HALF; if (i >= 0 && j >= 0 && i < SIDE && j < SIDE) px[j * SIDE + i] = color; };
    // Two fins far too small for it, going like mad.
    for (const side of [-1, 1]) {
      const flap = Math.sin(s.phase * 1.7 + this.t * (this.calm ? 0 : 26) * full + side) * .55, way = s.heading + side * (Math.PI / 2 + .25 + flap), long = 5.5, fx = c * 1.5 - q * side * (r - 1.5), fy = q * 1.5 + c * side * (r - 1.5);
      for (let k = 0; k <= long * 2; k++) for (let w = -1.6 * (.4 + k / long / 2.2); w <= 1.6 * (.4 + k / long / 2.2); w += .5) set(fx + Math.cos(way) * k / 2 - Math.sin(way) * w, fy + Math.sin(way) * k / 2 + Math.cos(way) * w, w > .9 ? FIN_DARK : FIN);
    }
    this.lay();
    const { inside } = this, skin = full > .45 ? THIN : SKIN, glow = loot.find(l => l.gold);
    for (let y = -box; y <= box; y++) for (let x = -box; x <= box; x++) {
      const d = Math.hypot(x, y);
      if (d > r * 1.45 + 3) continue;
      const turn = (Math.atan2(y, x) / TAU * WAYS + WAYS) % WAYS, i = turn | 0, edge = lerp(rim[i % WAYS], rim[(i + 1) % WAYS], turn - i);
      if (d > edge) continue;
      const nx = x / edge, ny = y / edge, along = nx * c + ny * q, across = -nx * q + ny * c, bulge = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), o = (y + HALF) * SIDE + x + HALF;
      if (d > edge - 1.15 && nx * .5 + ny > .1) { px[o] = FOOT; continue; }
      // The light comes from the upper left, and some of it gets through and lights the far side from within.
      const l = -(nx * .55 + ny * .835) * .72 + bulge * .42 + (glow && Math.hypot(x - glow.x * r, y - glow.y * r) < GLEAMS ? .34 : 0);
      const tone = l > .92 ? 0 : l > .62 ? 1 : l > .22 ? 2 : l > -.12 ? 3 : l > -.45 ? 4 : 5;
      // Two of its bands run round it like those of a beach ball, one behind its head and one before its tail. The hollow is between them, or all of it is skin and it has the third as well.
      const m = along / Math.sqrt(Math.max(.06, 1 - across * across)), deep = loot.length && m < COLLAR && m > CUFF ? Math.min(edge - d - PEEL, (COLLAR - m) * r, (m - CUFF) * r) : -1, band = (m >= COLLAR && m < COLLAR + .15) || (m <= CUFF && m > CUFF - .13) || (!loot.length && Math.abs(m + .1) < .1);
      px[o] = deep < 0 ? (band ? BAND : skin)[tone] : deep < 1 ? INNER[tone] : within(inside[o], tone);
    }
    // Gold gleams through all of it, but not out past its skin.
    if (glow) {
      const star = this.calm ? 3 : Math.round(1 + 3 * Math.abs(Math.sin(this.t * 3.4))), x = glow.x * r - 2, y = glow.y * r - 2;
      const gleam = (x: number, y: number): void => { if (Math.hypot(x, y) < rim[Math.round(Math.atan2(y, x) / TAU * WAYS + WAYS) % WAYS] - PEEL) set(x, y, WHITE); };
      for (let k = -star; k <= star; k++) { gleam(x + k, y); gleam(x, y + k); }
    }
    // Wet light on the tight skin, over all that is in it.
    const g = r * .52, big = Math.max(1, r * .14);
    for (let y = -big; y <= big; y++) for (let x = -big * 1.7; x <= big * 1.7; x++) if ((x / big / 1.7) ** 2 + (y / big) ** 2 <= 1 && r > 8) { const w = -.55, X = x * Math.cos(w) - y * Math.sin(w), Y = x * Math.sin(w) + y * Math.cos(w); set(-g * .75 + X, -g * 1.1 + Y, WHITE); }
    this.face(s, full, set);
  }
  /** Those in it, the deepest first and gold last of all. */
  private lay(): void {
    const { inside, loot, r } = this;
    inside.fill(0);
    for (const pass of [0, 1, 2]) for (const l of loot) if (pass === (l.gold ? 2 : l.low ? 0 : 1)) {
      const X = Math.round(l.x * r) + HALF, Y = Math.round(l.y * r) + HALF;
      for (const [x, y, what] of stampOf(l.gold, eighthOf(l.h))) inside[(Y + y) * SIDE + X + x] = 1 + what + 4 * ((l.gold ? HUES.length : l.hue) + (l.low ? HUES.length + 1 : 0));
    }
  }
  /** Its eyes, which stand out more the fuller it is and lag behind whatever it does, and a mouth held shut, unless it has something to say. */
  private face(s: Swimmer, full: number, set: (x: number, y: number, c: Color) => void): void {
    const { r, rim, eyes } = this, c = Math.cos(s.heading), q = Math.sin(s.heading), big = lerp(eyeSize(this.slim.len), 3.6, full), shut = !this.wasFlying;
    const out = (off: number): number => rim[Math.round((s.heading + off) / TAU * WAYS + WAYS * 64) % WAYS];
    // Not behind the snout that sticks out, while one does.
    const snout = this.slim.len * .5, nose = Math.max(out(0), snout - 1.2), lip = shut ? lerp(1.3, 2.4, full) : 3.4;
    if (shut && this.lips.shown) this.lips.mouth(set, Math.round(c * nose), Math.round(q * nose), lerp(1, 1.45, full), s.heading);
    else for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { const d = Math.hypot(x, y); if (d <= lip + 1) set(c * nose + x, q * nose + y, d > lip ? FOOT : d < lip - 1.4 ? THROAT : LIPS); }
    const apart = clamp((big + 1.6) / r, .3, .8);
    for (const side of [-1, 1]) {
      const far = out(side * apart) - big * .75, on = Math.max(Math.cos(apart) * far, snout - big - 1), off = Math.sin(apart) * far * side;
      eyes.eye(set, Math.round(c * on - q * off), Math.round(q * on + c * off), big, side, s.heading);
    }
  }
  /** The blow as a comic has it: a star of spikes all round the ball, bigger the more was in it. */
  private blow(v: Painter): void {
    const { x, y, r, n, age } = this.bang, u = age / BLOW, spikes = 9 + Math.min(9, n), from = r + 5 + u * 10, long = lerp(8, 30, clamp(n / 14)) * Math.sin((.25 + .75 * u) * Math.PI);
    for (let i = 0; i < spikes; i++) {
      const a = (i + hash(i, n) * .5) / spikes * TAU, c = Math.cos(a), q = Math.sin(a), far = long * (i % 2 ? .6 : 1), wide = i % 2 ? 1.6 : 2.6;
      for (let k = 0; k < far; k += .7) { const w = wide * (1 - k / far) + .4; for (let e = -w; e <= w; e += .7) v.foam(x + c * (from + k) - q * e, y + q * (from + k) + c * e, Math.abs(e) > w - .9 ? BLAST[1] : BLAST[0], true); }
    }
  }
  /** One of them out in the water, turned by `h`. */
  private meal(l: Loot, h: number, put: (x: number, y: number, c: Color) => void): void {
    for (const [x, y, what] of stampOf(l.gold, eighthOf(h))) put(x, y, l.gold ? GOLD[Math.min(2, what)] : what > 1 ? LINE : l.c);
  }

  /** On the water: the way it has whizzed, and over the animals too the blow, what it has thrown out and its bubbles. */
  surface(v: Painter, calm: boolean): void {
    const { bang, trail } = this;
    trail.forEach(({ x, y, age }, i) => {
      // Wide and white, then a dotted line that comes apart.
      const next = trail[i + 1] ?? { x, y }, d = Math.hypot(next.x - x, next.y - y), steps = Math.max(1, Math.ceil(d));
      if (d > 30) return;
      for (let k = 0; k < steps; k++) for (const w of [-2, -1, 0, 1, 2]) {
        const g = hash(i * 8 + k + Math.round(x), w + 5);
        if (g < age * (w ? 1.5 : 1.1) - .1 + (w % 2 ? 0 : w && .35)) continue;
        const c = d ? (next.x - x) / d : 0, q = d ? (next.y - y) / d : 0, off = w * (1 + age * 1.8);
        v.foam(lerp(x, next.x, k / steps) - q * off, lerp(y, next.y, k / steps) + c * off, w && age > .3 ? P.foam[1] : FOAM);
      }
    });
    if (bang.age < BLOW && bang.n && !calm) this.blow(v);
    for (const { l, way, far } of this.shells) {
      const u = bang.age / THROWN, out = bang.r * .5 + far * (1 - Math.exp(-u * 5)), k = smooth((u - .35) / .55), hop = Math.sin(Math.min(1, u * 1.6) * Math.PI) * 9;
      // Thrown, it comes down where the fish really is, which is off by itself by then.
      const x = lerp(bang.x + Math.cos(way) * out, l.fish.x, k), y = lerp(bang.y + Math.sin(way) * out - hop, l.fish.y, k);
      if (u > .8 && Math.floor(u * 40) % 2) continue;
      this.meal(l, calm ? l.h : l.h + bang.age * (9 + l.spin), (i, j, c) => v.foam(x + i, y + j, lit(c), true));
    }
    for (const { x, y, r, age, lasts } of this.puffs) {
      const u = age / lasts, R = r * (.6 + .6 * u), burst = u > .85, n = Math.ceil(R * 8);
      for (let k = 0; k < n; k++) if (!burst || k % 4 === 0) { const w = k / n * TAU, out = R + (burst ? 2 : 0); v.foam(x + Math.cos(w) * out, y + Math.sin(w) * out, Math.sin(w) > .3 && !burst ? P.sea[1] : FOAM, true); }
      if (!burst && R > 1.6) v.foam(x - R * .4, y - R * .4, FOAM, true);
    }
  }
}
/** The hollow of its belly in one of its tones, or `what` lies there (`inside`), in that light. */
function within(what: number, tone: number): Color {
  const part = (what - 1) % 4, sort = (what - 1) >> 2, low = +(sort > HUES.length), hue = sort % (HUES.length + 1);
  // They have no line round them, only a shade of the belly's own colour.
  if (!what || part === 2) return HOLLOW[Math.min(5, tone + (what && !low ? 1 : 0))];
  return part === 3 ? EYE : hue === HUES.length && !part ? GILT : WITHIN[hue][low + +(tone > 3)];
}
const FOAM = lit(P.foam[2]), BLAST = [lit(ink('#fffbe0')), lit(ink('#ffc21f'))] as const;
/**
 * The pixels of one of those in it, each a glint (0), itself (1), the line round it (2) or its eye (3), facing one of eight ways: turned
 * by any other angle there would be no telling what it is. Each is made once.
 */
type What = 0 | 1 | 2 | 3;
const eighthOf = (h: number): number => ((Math.round(h / TAU * 8) % 8) + 8) % 8;
const stamps = new Map<number, readonly (readonly [x: number, y: number, what: What])[]>();
function stampOf(gold: boolean, eighth: number): readonly (readonly [number, number, What])[] {
  const id = eighth + (gold ? 8 : 0), made = stamps.get(id);
  if (made) return made;
  const art = eighth % 2 ? SLANT : FLAT, turn = [2, 2, 3, 3, 0, 0, 1, 1][eighth], k = gold ? .62 : 1, R = gold ? 8 : 5, out: [number, number, What][] = [];
  const at = (x: number, y: number): string => {
    const [u, v] = turn === 0 ? [x, y] : turn === 1 ? [y, -x] : turn === 2 ? [-x, -y] : [-y, x];
    return art[Math.round(v * k + (art.length - 1) / 2)]?.[Math.round(u * k + (art[0].length - 1) / 2)] ?? '.';
  };
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const c = at(x, y);
    if (c === '#') out.push([x, y, at(x, y - 1) === '.' ? 0 : 1]);
    else if (c === 'o') out.push([x, y, 3]);
    else if (at(x + 1, y) !== '.' || at(x - 1, y) !== '.' || at(x, y + 1) !== '.' || at(x, y - 1) !== '.') out.push([x, y, 2]);
  }
  stamps.set(id, out);
  return out;
}
