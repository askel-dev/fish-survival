import { DAZED, HOLD, SHAKES, STICKS, type Wall } from './bonk';
import { shining } from './glow';
import { TAU, clamp, hash, lerp, smooth } from './grid';
import { depthOf } from './ground';
import { ink, lit, type Color } from './kit';
import type { Painter } from './painter';
import { P } from './palette';
import { BACK, EDGE, SHARK, hammerhead } from './shark-above';

/*
 * What a lunge into a wall looks like. The hammerhead folds up like an accordion, holds, and springs back; then it hangs
 * there belly up with its eyes out on stalks, and stars go round its head, one fewer the longer it lasts. It is drawn a
 * pixel at a time from the same animal as ever (shark-above.ts), so the card's own drawing of it knows nothing of this. On the
 * title it is larger: then it is worked out at that size, and what is a line stays one pixel wide.
 */
/** All that this needs to know of whoever hit it: where it is, which way it faces, seconds since then, and how much it twitches. */
export interface Reeling { readonly x: number; readonly y: number; readonly heading: number; readonly wall: Wall | null; readonly dazed: number; readonly jerk: number }

const { long: HALF, squash: SQUASH } = SHARK;
/** From its nose to the tip of its tail, and how much of that is left when it is folded, against the reef and behind its own flat face on the glass. */
const WHOLE = HALF * 1.98 + 12, FOLDED = { reef: .4, glass: .3 } as const;
/** Seconds the folding takes; how quickly it swings when it is let go, in radians a second, and how quickly that dies away. */
const FOLDS = .06, SWINGS = 15, SETTLES = 4.2;
/** How many pleats it has, and pixels across half of the box it is drawn in at its own size. */
const PLEATS = 5, REACH = 78;
/** Seconds after `HOLD` at which it rolls over, and how long that takes it. */
const ROLLS = .22, ROLLED = .3;
/** Stars round its head, how far out they go, clear of its eyes, and their pixels. */
const STARS = 5, ORBIT = 36;
const STAR = ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.###.###.', '.#.....#.'];

const INK = lit(ink('#0b1428')), WHITE = lit(ink('#fffdf0')), GOLD = lit(ink('#ffd84a')), PALE = lit(ink('#fff2a8')), RED = lit(P.pink[2]), TONGUE = lit(ink('#ff6f86')), LICK = lit(ink('#d8425f'));
/** Its belly, from the shaded side to the light one. */
const BELLY = [ink('#8fa9ad'), ink('#c3d6cd'), ink('#e6f0de'), ink('#fbfff0')].map(c => shining(c, .5));
const GLASS = [lit(ink('#ffffff')), lit(ink('#bfeef2')), lit(ink('#2a6a86'))] as const, STIRRED = ink('#7fd4e6');
/** What comes off a reef: coral, sand and stone. */
const BITS = [P.coral[1], P.coral[2], P.coral[3], P.sand[3], P.sand[4], P.rock[4], P.gold[3]];

/** How long it is, as a share of its own length, `age` seconds after it hit. */
export function folded(age: number, glass: boolean, calm = false): number {
  const least = FOLDED[glass ? 'glass' : 'reef'];
  if (age < HOLD) return lerp(1, least, smooth(.35 + age / FOLDS));
  const t = age - HOLD;
  return calm ? lerp(least, 1, smooth(t / .3)) : 1 - (1 - least) * Math.exp(-t * SETTLES) * Math.cos(t * SWINGS);
}
/** How many of the stars are still there. */
export const starsLeft = (age: number): number => Math.ceil(STARS * clamp((DAZED - SHAKES * .5 - age) / (DAZED - SHAKES * .5 - HOLD - STICKS)));

/** Whether its face is still where it hit. */
const stuckAt = (age: number, { glass }: Wall): boolean => age < HOLD + (glass ? STICKS : 0);

interface Mark { readonly wall: Wall; readonly n: number; age: number }

export class Dazed {
  private marks: Mark[] = [];
  private n = 0;
  /** Where on the glass its face is. */
  private spot = { x: 0, y: 0 };
  /** Its pixels round its middle, as they were last drawn, which of them lie on top of the water, and where that middle was. */
  private px!: Uint32Array; private top!: Uint8Array;
  private X = 0; private Y = 0; private line: Color = 0;
  /** Half the box, and the part of it that has anything in it. */
  private R = 0; private x0 = 0; private y0 = 0; private x1 = 0; private y1 = 0;
  private S = 0;
  /** `size` is how many times its size it is. */
  constructor(size = 1) { this.size = size; }
  get size(): number { return this.S; }
  set size(size: number) {
    if (size === this.S) return;
    this.S = size; this.R = Math.ceil(REACH * size);
    this.px = new Uint32Array((2 * this.R + 1) ** 2); this.top = new Uint8Array((2 * this.R + 1) ** 2);
  }
  clear(): void { this.marks = []; }
  hit(wall: Wall): void {
    // Nothing is drawn on dry land, so where the glass stands in some its face lands beside that.
    const dry = (q: number) => depthOf(wall.x - wall.ny * q + wall.nx * 8, wall.y + wall.nx * q + wall.ny * 8) < 1, { S } = this;
    let q = 0;
    if (wall.glass) while (Math.abs(q) < 30 * S && dry(q - 34 * S) !== dry(q + 34 * S)) q += dry(q - 34 * S) ? 2 : -2;
    this.spot = { x: wall.x - wall.ny * q, y: wall.y + wall.nx * q };
    this.marks.push({ wall: { ...wall, ...this.spot }, n: ++this.n, age: 0 });
  }
  tick(dt: number): void { for (const m of this.marks) m.age += dt; this.marks = this.marks.filter(m => m.age < 4); }

  private put(x: number, y: number, c: Color): void {
    const { R } = this, i = Math.round(x) + R, j = Math.round(y) + R;
    if (i > 0 && j > 0 && i < 2 * R && j < 2 * R) { const o = j * (2 * R + 1) + i; this.px[o] = c; this.top[o] = 1; this.holds(i, j); }
  }
  private holds(i: number, j: number): void { if (i < this.x0) this.x0 = i; if (i > this.x1) this.x1 = i; if (j < this.y0) this.y0 = j; if (j > this.y1) this.y1 = j;
  }

  /** The animal itself, instead of `drawHammerhead`. `t` is the clock, and `calm` leaves out what shakes and spins. Its face comes with `face`. */
  draw(v: Painter, s: Reeling, t: number, night: number, calm: boolean): void {
    const { wall, dazed: age } = s;
    if (!wall) return;
    const { px, R, S } = this, side = 2 * R + 1, k = folded(age, wall.glass, calm), fold = clamp((1 - k) / .6), free = age - HOLD;
    px.fill(0);
    // Folded, all of it lies on top, clear of the surf. Then only its face does, so that a fish can swim over the rest.
    this.top.fill(+stuckAt(age, wall));
    // The last of it: it shakes its head.
    const wakes = clamp((age - (DAZED - SHAKES)) / SHAKES), jerk = calm ? 0 : s.jerk;
    const h = s.heading + (calm ? 0 : Math.sin(wakes * Math.PI * 5) * .34 * Math.sin(wakes * Math.PI) + Math.sin(jerk * 14) * .16 * jerk), c = Math.cos(h), sn = Math.sin(h);
    // Its face stays against the wall as long as the rest of it is folded, and on the glass a little longer.
    const gap = Math.max(4, ((wall.x - s.x) * Math.cos(wall.h) + (wall.y - s.y) * Math.sin(wall.h)) / S), stuck = stuckAt(age, wall);
    const front = stuck ? gap - (wall.glass ? 8 : 0) : Math.min(gap, lerp(gap, HALF, smooth((free - (wall.glass ? STICKS : 0)) / .12)));
    const wide = k < 1 ? 1 + (1 / k - 1) * .5 : 1 / Math.sqrt(k), roll = smooth((free - ROLLS) / ROLLED) * (1 - smooth(wakes * 1.6)), over = roll > .5, thin = lerp(.3, 1, Math.abs(Math.cos(roll * Math.PI)));
    const sun = sn * .55 - c * .83 > 0 ? 1 : -1, limp = Math.sin(t * 2.4) * (calm ? 0 : 1);
    // The box round it as it lies there: from its tail to its nose, and out to its widest pleats.
    this.x0 = this.y0 = side; this.x1 = this.y1 = 0;
    const back = front - WHOLE * k - 2, out = (27 * wide * (1 + fold * .5) + 30) * S, reach = (a: number, b: number, w: number, by: number): [number, number] => [Math.max(-R + 1, Math.floor(Math.min(a, b) * by - w * by)), Math.min(R - 1, Math.ceil(Math.max(a, b) * by + w * by))];
    const [ia, ib] = reach(back * S * c, (front + 2) * S * c, out * Math.abs(sn), 1), [ja, jb] = reach(back * S * sn, (front + 2) * S * sn, out * Math.abs(c), SQUASH);
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const x = i / S, y = j / S / SQUASH, along = front - (x * c + y * sn);
      if (along < -1 || along > WHOLE * k + 1) continue;
      const a = HALF - along / k, u = a / HALF, w = clamp((.55 - u) / 1.9);
      let q = -x * sn + y * c - (Math.sin(t * 2 + u * 2.5) * w * w * 5 + (limp * .3 + jerk * Math.sin(t * 40)) * (u - .3) ** 2 * 7) * (1 - fold);
      // Each pleat juts out to a point and draws in again.
      const pleat = Math.abs((along / (WHOLE * k) * PLEATS + .5) % 1 - .5) * 2, body = along > 7 * Math.min(1, k * 1.6);
      if (fold > .15 && body) q /= wide * (1 + fold * .8 * (pleat - .45)); else q /= wide;
      const fin = Math.abs(q) > 7.5 && a < HALF - 9;
      if (fin || a > HALF - 9) q /= fin ? thin : lerp(1, thin, .5);
      let tone = hammerhead(a, q, sun);
      if (!tone) continue;
      if (over) tone = tone === BACK[0] || tone === EDGE ? BELLY[1] : BELLY[Math.max(0, BACK.indexOf(tone))];
      else if (fold > .3 && body) tone = pleat > .66 ? EDGE : pleat > .4 ? BACK[3] : pleat > .2 ? BACK[1] : INK;
      px[(j + R) * side + i + R] = tone; this.holds(i + R, j + R);
    }
    const at = (a: number, q: number): [number, number] => [(a * c - q * sn) * S, (a * sn + q * c) * SQUASH * S];
    if (stuck && wall.glass) this.pressed(wall, s, age);
    else {
      if (over) this.mouth(at, front, t, jerk, calm);
      this.eyes(at, front, age, fold, wakes, t, wide, calm);
    }
    // A dark line round it all, or after dark a light one.
    this.line = night > .5 ? shining(STIRRED, 1) : INK; this.X = Math.round(s.x); this.Y = Math.round(s.y);
    this.lay(0, (x, y, c) => v.under(x, y, c, 1, true));
  }
  /** Its face, over everything that swims. `tint` is what becomes of its colours, for one that is about to go under. */
  face(v: Painter, s: Reeling, tint?: (c: Color) => Color): void { if (s.wall) this.lay(1, tint ? (x, y, c) => v.foam(x, y, tint(c)) : (x, y, c) => v.foam(x, y, c)); }
  private lay(on: 0 | 1, dot: (x: number, y: number, c: Color) => void): void {
    const { px, top, X, Y, line, R } = this, side = 2 * R + 1, has = (o: number) => px[o] && top[o] === on;
    for (let j = Math.max(1, this.y0 - 1); j <= Math.min(side - 2, this.y1 + 1); j++) for (let i = Math.max(1, this.x0 - 1); i <= Math.min(side - 2, this.x1 + 1); i++) {
      const o = j * side + i;
      if (has(o)) dot(X + i - R, Y + j - R, px[o]);
      else if (!px[o] && (has(o - 1) || has(o + 1) || has(o - side) || has(o + side))) dot(X + i - R, Y + j - R, line);
    }
  }

  /** Eyes out on stalks at either end of the hammer, going round, each its own way. Folded up, they only stare. */
  private eyes(at: (a: number, q: number) => [number, number], front: number, age: number, fold: number, wakes: number, t: number, wide: number, calm: boolean): void {
    const free = age - HOLD, pops = fold > .3 && free < .1 ? .8 : clamp(free / .12) * (1 + (calm ? 0 : .35 * Math.exp(-free * 5) * Math.sin(free * 22))) * (1 - smooth(wakes * 1.5)), { S } = this, r = 8 * pops * S, box = Math.ceil(9 * S), thick = Math.ceil(S), steps = Math.ceil(12 * S);
    if (r < 2) return;
    const shut = age > .22 && age < .31;
    for (const side of [-1, 1]) {
      const out = side * (10 * Math.min(1.5, wide) + 9 * pops), bob = calm ? 0 : Math.sin(t * 7 + side) * 1.2 * (1 - fold), [ex, ey] = at(front - 4 + bob, out), [rx, ry] = at(front - 5, side * 9);
      for (let k = 0; k <= steps; k++) for (let w = -thick; w <= thick; w++) this.put(lerp(rx, ex, k / steps), lerp(ry, ey, k / steps) + w, Math.abs(w) > (S - 1) * .6 ? BACK[3] : EDGE);
      for (let j = -box; j <= box; j++) for (let i = -box; i <= box; i++) {
        const px = Math.hypot(i, j), d = px / S;
        if (px > r + 1) continue;
        // A spiral, or while it is still taking it in, a very small pupil.
        const turn = Math.atan2(j, i) / TAU * side, swirl = ((d / 4.2 - turn + (calm ? 0 : t * 1.5)) % 1 + 1) % 1 < .42;
        const dark = free < .1 ? (shut ? Math.abs(j) < 1 || j < 0 : d < 1.8) : swirl && d > .8;
        this.put(ex + i, ey + j, px > r ? INK : free < .1 && shut && j < 0 ? BACK[2] : dark ? INK : WHITE);
      }
    }
  }

  /** The mouth of a hammerhead is on its underside. It hangs open, and its tongue out of it. */
  private mouth(at: (a: number, q: number) => [number, number], front: number, t: number, jerk: number, calm: boolean): void {
    const wag = calm ? 0 : Math.sin(t * 4.5) * 2.5, open = jerk > .5 ? .4 : 1, by = .5 / this.S;
    for (let a = -7; a <= 7; a += by) for (let q = -10; q <= 10; q += by) {
      const d = Math.hypot(a / (6 * open), q / 9), [x, y] = at(front - 13 + a, q);
      // Two teeth will do, far apart.
      if (d < 1) this.put(x, y, d > .74 ? RED : a > 1 && Math.abs(Math.abs(q) - 3.4) < 1.6 ? WHITE : INK);
    }
    for (let k = 0; k <= 17; k += by) for (let w = -3; w <= 3; w += by) {
      if (Math.abs(w) > (k > 15.5 ? 1.8 : 2.6)) continue;
      const [x, y] = at(front - 14 - k * .72 + w * .5, 2 + k * .75 + wag * (k / 17) ** 2 + w * .6);
      this.put(x, y, Math.abs(w) < .5 && k < 13 ? LICK : TONGUE);
    }
  }

  /** Flat against the glass, seen through it: two eyes and all of its teeth. */
  private pressed({ nx, ny }: Wall, s: Reeling, age: number): void {
    const { spot: { x, y }, S } = this, by = .5 / S;
    // It spreads out as it hits, and is drawn in again as the rest of it pulls.
    const spread = smooth(.4 + age / .09) * (1 - .45 * smooth((age - HOLD) / STICKS)), W = 37 * spread, T = 14 + 5 * smooth((age - HOLD) / STICKS), tx = -ny, ty = nx, shut = age > .22 && age < .31;
    for (let q = -W; q <= W; q += by) for (let d = 0; d <= T; d += by) {
      const u = q / W, edge = T * Math.sqrt(1 - u * u * .96) * (1 + .1 * Math.sin(q * .5));
      if (d > edge) continue;
      let c: Color = d > edge - 2.5 ? BACK[2] : d < 2 ? BELLY[3] : BELLY[2];
      // Teeth, all of them, in lips.
      const m = Math.hypot(q / 13, (d - 7) / 4.6);
      if (m < 1) c = m > .72 ? RED : Math.abs(d - 7) * S < .6 || ((q + 40) % 4) * S < .9 ? INK : WHITE;
      for (const side of [-1, 1]) {
        const eq = q - side * W * .62, ed = d - 8, e = Math.hypot(eq / 8.4, ed / 7.4);
        if (e < 1) c = e > 1 - .16 / S ? INK : shut ? (Math.abs(ed) * S < 1 ? INK : BACK[3]) : Math.hypot(eq + side * 2.5, ed) < 2.2 ? INK : WHITE;
      }
      this.put(x - s.x + (tx * q + nx * d) * S, y - s.y + (ty * q + ny * d) * S, c);
    }
  }

  /** Stars round its head, on top of the water. `behind`: only those on the far side of it. */
  stars(v: Painter, s: Reeling, t: number, calm: boolean): void {
    const { wall, dazed: age } = s;
    if (!wall || age < HOLD + .1) return;
    const { S } = this, orbit = ORBIT * S, n = starsLeft(age), out = smooth((age - HOLD - .1) / .2), hx = s.x + Math.cos(s.heading) * HALF * S * .7, hy = s.y + Math.sin(s.heading) * HALF * S * .7 * SQUASH;
    // All of the way round has to be this side of the wall.
    const near = Math.max(0, orbit + 4 * S - (hx - wall.x) * wall.nx - (hy - wall.y) * wall.ny), x = hx + wall.nx * near, y = hy + wall.ny * near;
    for (let i = 0; i < n; i++) {
      const a = i / STARS * TAU + (calm ? .3 : t * 3.4), sx = Math.round(x + Math.cos(a) * orbit * out), sy = Math.round(y + Math.sin(a) * orbit * SQUASH * out);
      if (S === 1) star(v, sx, sy); else bigStar(v, sx, sy, 5 * S);
    }
  }

  /** What it leaves where it hit: a flash, and then pieces of the reef, or cracks in the glass and the print of its face. Under the animals, or nobody would see their faces for it. */
  left(v: Painter, calm: boolean): void {
    for (const m of this.marks) { this.flash(v, m); if (m.wall.glass) this.cracks(v, m); else this.chips(v, m, calm); }
  }
  private flash(v: Painter, { wall: { x, y, nx, ny }, age, n }: Mark): void {
    if (age > .07) return;
    const way = Math.atan2(ny, nx), { S } = this, box = Math.ceil(50 * S);
    for (let j = -box; j <= box; j++) for (let i = -box; i <= box; i++) {
      const d = Math.hypot(i, j) / S, a = (Math.atan2(j, i) - way + TAU * 2) / TAU * 13, k = Math.abs(a % 1 - .5) * 2, r = 19 + (20 + 11 * hash(Math.round(a), n)) * k ** 1.6;
      if (d < r) v.under(x + i, y + j, d > r - 2.5 / S ? INK : d > r * .72 ? GOLD : d > r * .5 ? PALE : WHITE, 3);
    }
  }
  private chips(v: Painter, { wall: { x, y, nx, ny }, age, n }: Mark, calm: boolean): void {
    // Sand, that hangs where it was thrown up.
    const cloud = age / 1.1;
    if (cloud < 1) for (let k = 0; k < 9; k++) {
      const a = Math.atan2(ny, nx) + (k / 8 - .5) * 3.4, far = 4 + 24 * (1 - Math.exp(-age * 5)) * (.6 + .5 * hash(k, n)), r = 5 + 6 * Math.sqrt(cloud), cx = x + Math.cos(a) * far, cy = y + Math.sin(a) * far;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) < r && hash(Math.round(cx + i), Math.round(cy + j)) > .25 + cloud * .8) v.under(cx + i, cy + j, j < -r * .2 ? P.sand[4] : P.sand[3], 3);
    }
    const u = age / 1.7;
    if (u > 1) return;
    for (let k = 0; k < 20; k++) {
      const tooth = k < 3, a = Math.atan2(ny, nx) + (hash(k, n) - .5) * 2.9, far = (24 + 52 * hash(k, n + 50)) * (1 - Math.exp(-age * 3.6)), size = tooth ? 4 : 2 + Math.floor(hash(k, n + 9) * 3);
      if (u > .55 + .45 * hash(k, n + 7)) continue;
      const cx = x + Math.cos(a) * far, cy = y + Math.sin(a) * far + u * u * 9, spin = calm ? k : k + age * (5 - 9 * hash(k, 3)) * (1 - u), c = Math.cos(spin), s = Math.sin(spin), tone = tooth ? WHITE : lit(BITS[k % BITS.length]);
      for (const rim of [true, false]) for (let j = -size - 1; j <= size + 1; j++) for (let i = -size - 1; i <= size + 1; i++) {
        const p = i * c + j * s, q = -i * s + j * c, more = rim ? 1 : 0;
        if (tooth ? p > -size - more && p < size + more && Math.abs(q) < (size - p) * .42 + more : Math.abs(p) < size * .75 + more && Math.abs(q) < size * .55 + more) v.under(cx + i, cy + j, rim ? INK : tone, 3);
      }
    }
  }
  private cracks(v: Painter, { wall: { x, y, nx, ny }, age, n }: Mark): void {
    const gone = clamp((age - 1.1) / 1.2), grown = smooth(age / .07), tx = -ny, ty = nx;
    const dot = (px: number, py: number, c: Color) => { if (hash(Math.round(px) >> 1, Math.round(py) >> 1) >= gone) v.under(px, py, c, 3); };
    const line = (ax: number, ay: number, bx: number, by: number, thick: boolean) => {
      const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)));
      for (let k = 0; k <= steps; k++) { const px = lerp(ax, bx, k / steps), py = lerp(ay, by, k / steps); dot(px + 1, py + 1, GLASS[2]); dot(px, py, GLASS[0]); if (thick) dot(px + 1, py, GLASS[1]); }
    };
    // Out from the spot in jagged lines, with rungs between them, as a pane goes.
    const ways = 8, knee = (k: number, ring: number): [number, number] => {
      const a = (k + .5 + (hash(k, n + ring) - .5) * .7) / ways * Math.PI, far = [22, 34, 54, 88][ring] * (.75 + .5 * hash(k + 9, n + ring)) * grown * this.S;
      return [x + tx * Math.cos(a) * far + nx * Math.sin(a) * far, y + ty * Math.cos(a) * far + ny * Math.sin(a) * far];
    };
    for (let k = 0; k < ways; k++) {
      const long = hash(k, n + 77) > .4 ? 3 : 2;
      for (let ring = 0; ring < long; ring++) line(...knee(k, ring), ...knee(k, ring + 1), ring === 0);
      if (k && hash(k, n + 31) > .45) line(...knee(k - 1, 1), ...knee(k, 1), false);
      if (k && hash(k, n + 41) > .7) line(...knee(k - 1, 2), ...knee(k, 2), false);
    }
    // The pane itself rings: a line of light runs out along it both ways.
    const run = age * 420 * this.S;
    if (age < .5) for (let q = -run; q <= run; q++) if (Math.abs(q) > run - 60 * this.S) for (let d = 0; d < 3; d++) v.under(x + tx * q + nx * (d + 1), y + ty * q + ny * (d + 1), GLASS[d ? 1 : 0], 3);
    this.print(v, { wall: { x, y, nx, ny } as Wall, age, n });
  }
  /** The grease its face leaves: a pale oval, two eyes and a row of teeth. */
  private print(v: Painter, { wall: { x, y, nx, ny }, age }: Mark): void {
    const since = age - HOLD - STICKS, fades = clamp(since / 2.4);
    if (since < 0 || fades >= 1) return;
    const { S } = this;
    for (let i = -Math.floor(33 * S); i <= 33 * S; i++) for (let j = 1; j <= 17 * S; j++) {
      const q = i / S, d = j / S, edge = 17 * Math.sqrt(1 - (q / 34) ** 2), px = Math.round(x - ny * i + nx * j), py = Math.round(y + nx * i + ny * j);
      if (d > edge) continue;
      const eye = Math.min(...[-1, 1].map(s => Math.abs(Math.hypot((q - s * 21) / 7, (d - 8) / 6) - .85))) < .2, teeth = Math.abs(q) < 12 && Math.abs(d - 7) < 4 && (S === 1 ? (q + 40) % 4 === 0 || d === 7 || Math.abs(d - 7) > 2 : (q + 40) % 4 < 1 / S || Math.abs(d - 7) < .6 / S || Math.abs(d - 7) > 3), rim = d > edge - 2 / S;
      if (eye || teeth || rim ? hash(px, py) > fades * 1.1 : (px + py) % 3 === 0 && hash(px, py) > fades * 1.4) v.under(px, py, eye || teeth || rim ? GLASS[0] : GLASS[1], 3);
    }
  }
}

/** Where the outline of a lunge ends in a wall: a burst drawn there in the same still foam, for both to see what that would be. */
export function thud(v: Painter, { x, y, nx, ny }: Wall): void {
  const way = Math.atan2(ny, nx), edge = (i: number, j: number) => Math.hypot(i, j) - 9 - 9 * (Math.abs(((Math.atan2(j, i) - way + TAU * 2) / TAU * 11) % 1 - .5) * 2) ** 1.4;
  for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) {
    const d = edge(i, j);
    if (d > -2.4 && d < 1.2 && i * nx + j * ny > -3) v.foam(x + i, y + j, d > -.2 ? P.sea[7] : P.foam[2]);
  }
}
function star(v: Painter, x: number, y: number): void {
  const on = (i: number, j: number) => STAR[j]?.[i] === '#';
  for (let j = -1; j <= 9; j++) for (let i = -1; i <= 9; i++) {
    if (on(i, j)) v.foam(x + i - 4, y + j - 4, j < 4 && i < 5 ? PALE : GOLD);
    else if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1)) v.foam(x + i - 4, y + j - 4, INK);
  }
}
/** The same, worked out for any size: `r` is how far out its points are. */
function bigStar(v: Painter, x: number, y: number, r: number): void {
  const on = (i: number, j: number): boolean => { const a = ((Math.atan2(i, -j) / TAU * 5 % 1) + 1.5) % 1 - .5; return Math.hypot(i, j) * (Math.cos(a / 5 * TAU) + Math.abs(Math.sin(a / 5 * TAU)) * 2.1) < r; };
  const box = Math.ceil(r + 1);
  for (let j = -box; j <= box; j++) for (let i = -box; i <= box; i++) {
    if (on(i, j)) v.foam(x + i, y + j, i + j < -r * .1 ? PALE : GOLD);
    else if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1)) v.foam(x + i, y + j, INK);
  }
}
