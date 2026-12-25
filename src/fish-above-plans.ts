import { hsl, type HSL } from './hsl';
import type { FishGenome, TailKind } from './species';
import { clamp, smooth } from './grid';
import { dice } from './kit';

/*
 * The shapes fish have from above, one painter a body plan. Each draws the animal straight, nose at x = 0 and tail
 * toward x = len, y across it (its left, up the page when it swims right, is negative), Q times finer than the art
 * pixel. fish-above.ts turns and bends it. Lengths and widths here are art pixels.
 */

/** What a point of a fish is. Up to `edged` it is the animal itself, and gets the dark line round it. */
export const MAT = {
  base: 1, mark: 2, fin: 3, ridge: 4, belly: 5, pale: 6, pink: 7, edged: 7,
  seam: 8, eye: 9, white: 10, black: 11, glow: 12, heart: 13, count: 14,
} as const;

export interface Frame { mat: Uint8Array; side: Int8Array; end: Int8Array }
/** A line a pixel wide through points on the fish (x, y, x, y, …). */
export interface Line { pts: number[]; mat: number; over?: boolean; /** Waves by itself: how fast against the tail, and how wide. */ sway?: number; wag: number; /** Shown only in this quarter of the beat. */ beat?: number }
export interface Dot { x: number; y: number; mat: number; big?: boolean; glint?: number }

export interface Plan {
  len: number;
  wide: number;
  /** Half the sheet's width, and the room before the nose and past the tail. */
  half: number;
  fore: number;
  trail: number;
  q: number;
  tw: number;
  th: number;
  /** One, or several played through each beat. They are only painted when first asked for, which takes a while: it may never come into view. */
  readonly frames: Frame[];
  lines: Line[];
  dots: Dot[];
  /** It has a right way up, and leans off it by at most `tilt` whatever way it goes. */
  upright?: boolean;
  tilt?: number;
  swing?: string;
  eye?: HSL;
  glow?: HSL;
  extra?: HSL;
  glowMarks?: boolean;
}

const Q = 4;
const later = <T>(make: () => T): (() => T) => { let made: T | undefined; return () => (made ??= make()); };

/** One frame being painted. */
class Paint {
  readonly tw: number; readonly th: number;
  readonly mat: Uint8Array; readonly side: Int8Array; readonly end: Int8Array;
  constructor(readonly len: number, readonly half: number, readonly fore: number) {
    this.tw = Math.ceil((len + fore) * Q); this.th = Math.ceil(half * 2 * Q);
    const n = this.tw * this.th;
    this.mat = new Uint8Array(n); this.side = new Int8Array(n); this.end = new Int8Array(n);
  }
  /**
   * Every point in the box for which `f` is true becomes `m`. `lean` is how the surface there falls away to the side
   * and the end, −1…1; left out, what is under it keeps its own.
   */
  fill(m: number, x0: number, x1: number, y0: number, y1: number, f: (x: number, y: number) => boolean, lean?: (x: number, y: number) => readonly [number, number], onto?: number): void {
    const i0 = Math.max(0, Math.floor((x0 + this.fore) * Q)), i1 = Math.min(this.tw - 1, Math.ceil((x1 + this.fore) * Q));
    const j0 = Math.max(0, Math.floor((y0 + this.half) * Q)), j1 = Math.min(this.th - 1, Math.ceil((y1 + this.half) * Q));
    // Column by column: what a shape works out for an x then does for all of it.
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x = (i + .5) / Q - this.fore, y = (j + .5) / Q - this.half, o = j * this.tw + i;
      if (onto !== undefined && this.mat[o] !== onto) continue;
      if (!f(x, y)) continue;
      this.mat[o] = m;
      if (lean) { const [s, e] = lean(x, y); this.side[o] = clamp(s, -1, 1) * 100; this.end[o] = clamp(e, -1, 1) * 100; }
    }
  }
  /** A blade from (x0, y0), `a` wide at its root, to (x1, y1), `b` wide at its tip. */
  blade(m: number, x0: number, y0: number, x1: number, y1: number, a: number, b: number, onto?: number): void {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1, r = Math.max(a, b) / 2 + .5;
    this.fill(m, Math.min(x0, x1) - r, Math.max(x0, x1) + r, Math.min(y0, y1) - r, Math.max(y0, y1) + r, (x, y) => {
      const t = clamp(((x - x0) * dx + (y - y0) * dy) / l2);
      return (x - x0 - dx * t) ** 2 + (y - y0 - dy * t) ** 2 <= ((a + (b - a) * t) / 2) ** 2;
    }, () => [Math.sign(y1 - y0) * .25, 0], onto);
  }
  oval(m: number, cx: number, cy: number, rx: number, ry: number, onto?: number): void {
    this.fill(m, cx - rx, cx + rx, cy - ry, cy + ry, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
      onto === undefined ? (x, y) => [(y - cy) / ry, -(x - cx) / rx] : undefined, onto);
  }
  frame(): Frame { return { mat: this.mat, side: this.side, end: this.end }; }
}

/* ------------------------------------------------------------------ an ordinary fish */

interface Build {
  /** Half its width at the widest, as a share of its body's length; where that is; how blunt the nose and how long the taper. */
  wide: number;
  nose: number;
  taper: number;
  /** Half the tail stalk's width, as a share of the widest. */
  stalk: number;
  /** The pectoral fins: how long against the body, how swept back, where. */
  pec: number;
  sweep: number;
  pecAt: number;
}
const BUILDS: Readonly<Record<string, Build>> = {
  classic: { wide: .215, nose: .5, taper: .8, stalk: .32, pec: .25, sweep: .8, pecAt: .32 },
  torpedo: { wide: .17, nose: .55, taper: .85, stalk: .28, pec: .24, sweep: 1.05, pecAt: .34 },
  round: { wide: .32, nose: .45, taper: .72, stalk: .24, pec: .24, sweep: .6, pecAt: .42 },
  tall: { wide: .18, nose: .55, taper: .65, stalk: .35, pec: .27, sweep: .9, pecAt: .34 },
  puffer: { wide: .38, nose: .5, taper: .6, stalk: .2, pec: .2, sweep: .45, pecAt: .45 },
  armoured: { wide: .23, nose: .38, taper: .85, stalk: .34, pec: .34, sweep: .8, pecAt: .26 },
  longfin: { wide: .18, nose: .5, taper: .85, stalk: .35, pec: .44, sweep: .95, pecAt: .3 },
  long: { wide: .075, nose: .3, taper: .4, stalk: .45, pec: .11, sweep: .7, pecAt: .13 },
  ribbon: { wide: .05, nose: .3, taper: .25, stalk: .5, pec: .08, sweep: .6, pecAt: .09 },
};

/** Half the tail's spread against the fish's length, and how deep it is cut. */
const TAILS: Readonly<Record<TailKind, readonly [number, number]>> = {
  fork: [.155, .5], lunate: [.15, .6], round: [.12, 0], fan: [.16, 0], point: [.05, 0], shark: [.15, .55], sickle: [.13, .6], thread: [.03, 0], veil: [.23, .3],
};

function ordinary(g: FishGenome, len: number): Plan {
  const v = g.variant, r = dice(g.patternSeed + 1);
  const b: Build = { ...BUILDS[g.family] };
  const betta = v === 'betta-wild-type';
  if (v === 'axolotl-wild-type') Object.assign(b, { wide: .12, nose: .3, taper: .55, stalk: .4, pec: 0 });
  if (v === 'reef-shark') Object.assign(b, { wide: .135, nose: .42, taper: .95, stalk: .2, pec: .3, sweep: .95, pecAt: .34 });
  if (v === 'sailfish') Object.assign(b, { wide: .115, nose: .5, taper: .75, stalk: .24, pec: .2, sweep: 1.4, pecAt: .22 });
  if (v === 'anglerfish') Object.assign(b, { wide: .4, nose: .36, taper: .85, stalk: .2, pec: .2, pecAt: .55 });
  if (v === 'candlejaw') Object.assign(b, { wide: .4, nose: .26, taper: .8, stalk: .22, pec: .2, pecAt: .55 });
  if (v === 'lionfish') Object.assign(b, { wide: .17, pec: 0 });
  if (v === 'moonfish') Object.assign(b, { wide: .26, pec: .3 });
  if (v === 'guppy') Object.assign(b, { wide: .2, pec: .2 });
  if (betta) Object.assign(b, { wide: .19, pec: .34, sweep: .7 });
  if (v === 'parrotfish') Object.assign(b, { wide: .2, nose: .4 });
  if (v === 'glowbelly') Object.assign(b, { wide: .23 });
  const { full = 0, film = false } = g;
  if (film) Object.assign(b, { wide: .262, nose: .46, taper: .74, stalk: .3, pecAt: .4 });
  if (full) {
    // It rounds out, back over the tail as well. The stalk stays as thin as it was, which is what makes the rest look fat.
    const wide = b.wide + .25 * full;
    Object.assign(b, { wide, taper: b.taper - .25 * full, stalk: b.stalk * b.wide / wide });
  }

  const bill = g.bill ? len * .16 : 0;
  const long = g.family === 'long' || g.family === 'ribbon';
  const tailLen = (betta ? .36 : v === 'guppy' ? .38 : film ? .4 : clamp(g.tailLen / (1 + g.tailLen), long ? .1 : .19, .42)) * (len - bill) * (1 - .3 * full);
  const body = len - bill - tailLen, tb = bill + body;
  const [spread, cut] = TAILS[g.tail];
  const fan = Math.max(long ? 1.1 : 1.9, spread * len * Math.sqrt(clamp(g.tailSpread, .6, 1.5)) * (betta ? 1.75 : v === 'guppy' ? 1.2 : 1));
  const R = Math.max(long ? 1.35 : 1.75, b.wide * body + .4 + (long ? 0 : clamp((17 - len) / 14) * .4));
  const peak = b.nose / (b.nose + b.taper), top = peak ** b.nose * (1 - peak) ** b.taper;
  let lastX = NaN, lastW = 0;
  /** Half the body's width at x. */
  const w = (x: number): number => (x === lastX ? lastW : (lastW = widthAt(lastX = x)));
  const widthAt = (x: number): number => {
    const u = (x - bill) / body;
    if (u <= 0 || u > 1.04) return 0;
    const c = Math.max(u, .001) ** b.nose * Math.max(0, 1 - u) ** b.taper / top;
    return R * Math.max(c, u > peak ? b.stalk + (1 - b.stalk) * c * .6 : 0);
  };
  const pec = b.pec * body * clamp(.75 + g.pectoral * .45, .8, 1.3), rays = v === 'lionfish' ? body * .62 : 0;
  const gills = g.gills ? body * .24 : 0;
  const half = Math.max(R + Math.max(pec, rays, gills) + 1, fan + 1);
  const lines: Line[] = [], dots: Dot[] = [];
  const lean = (x: number, y: number) => { const h = Math.max(.5, w(x)), u = (x - bill) / body; return [y / h, clamp((.42 - u) * 1.5, -.75, .8)] as const; };

  const paint = (open: number): Frame => {
    const p = new Paint(len, half, 1);
    /* The fins lie under the body: pectorals, pelvics, tail. */
    const px = bill + body * b.pecAt;
    for (const s of [-1, 1]) if (pec) {
      const y = s * w(px) * .7, a = 1.22 - b.sweep * .5 * open, l = pec + w(px) * .35;
      const tx = px + Math.cos(a) * l, ty = y + s * Math.sin(a) * l, root = Math.max(1.5, body * (g.family === 'armoured' ? .2 : v === 'reef-shark' ? .18 : .16));
      p.blade(MAT.fin, px + root * .4, y, tx, ty, root, long ? 1.1 : v === 'reef-shark' ? 1.2 : Math.max(1.3, root * .72));
      if (v === 'reef-shark') p.oval(MAT.black, tx, ty, 1.4, 1.3, MAT.fin);
      if (film) p.oval(MAT.belly, tx + pec * .1, ty, Math.max(1.1, pec * .3), Math.max(1.1, pec * .3), MAT.fin);
      if (len >= 22 && !long && v !== 'reef-shark') {
        const qx = bill + body * .66, qy = s * w(qx) * .7;
        p.blade(MAT.fin, qx, qy, qx + body * .13, qy + s * body * .1 * clamp(g.pelvicLen || 1, .8, 1.6), body * .1, 1.3);
      }
    }
    if (gills) for (const s of [-1, 1]) for (let n = 0; n < 3; n++) {
      const x = bill + body * (.2 + n * .035), a = -1.05 + n * .55;
      p.blade(MAT.pink, x, s * w(x) * .7, x - Math.cos(a + Math.PI) * gills * .55 + n * .5, s * (w(x) + gills * (.95 - n * .1)), 1.5, 1.1);
    }
    if (g.gills) for (const [u, k] of [[.36, 0], [.7, 1]] as const) for (const s of [-1, 1]) {
      const x = bill + body * u, step = (open > 1 ? 1 : -1) * (k ? -s : s) * body * .06;
      p.blade(MAT.base, x, s * w(x) * .6, x + step + body * .03, s * (w(x) + Math.max(1.6, body * .1)), 1.6, 1.3);
    }
    const lunate = g.tail === 'lunate' || g.tail === 'sickle' || g.tail === 'shark';
    if (g.tail !== 'thread') p.fill(MAT.fin, tb - 1.5, len, -fan - 1, fan + 1, (x, y) => {
      const t = (x - tb + 1.2) / (len - tb + 1.2), a = Math.abs(y);
      if (t < 0 || t > 1) return false;
      const open = g.tail === 'point' ? (long ? Math.sqrt(1 - t) * 1.3 : 1 - t * .7)
        : g.tail === 'round' ? .55 + .45 * Math.sin(t * Math.PI * .8)
        : g.tail === 'veil' ? .3 + .7 * smooth(t * 1.15)
        : lunate ? .22 + .78 * t ** 1.25 : .3 + .7 * t ** .8;
      const e = Math.max(R * b.stalk, .9), h = Math.max(e * (1 - t), fan * open);
      if (a > h) return false;
      if (g.tail === 'fan' || g.tail === 'round') return t < 1 - .16 * (a / fan) ** 2;
      if (g.tail === 'veil') return t < 1 - cut * .5 * (1 + Math.cos(a / fan * Math.PI * 3)) * .5;
      return cut ? a >= (t - (1 - cut)) / cut * fan * (lunate ? .6 : .5) : true;
    }, (x, y) => [y / (fan * 1.6), (tb - x) / (len - tb) * .5]);
    // Its yellow edge is as wide at the points as between them.
    if (film) p.fill(MAT.belly, tb + (len - tb) * .4, len, -fan - 1, fan + 1, (x, y) => (x - tb + 1.2) / (len - tb + 1.2) > 1 - cut * .5 * (1 + Math.cos(Math.abs(y) / fan * Math.PI * 3)) * .5 - Math.max(.13, 1.5 / (len - tb)), undefined, MAT.fin);
    // Light rays through a broad tail, so it reads as a fin and not a paddle.
    if (fan > 3.2 && cut < .7 && g.tail !== 'point') for (const s of [-.55, 0, .55]) p.blade(MAT.ridge, tb + 1, 0, len - 1, s * fan, .8, 1.15, MAT.fin);

    /* The body, its markings, the fin along its back. */
    p.fill(MAT.base, bill - .5, tb + 1, -R - 1, R + 1, (x, y) => Math.abs(y) <= w(x), lean);
    if (v === 'upside-down-catfish') p.fill(MAT.belly, bill, tb, -R, R, (x, y) => Math.abs(y) <= w(x) * .62 && x < bill + body * .8, undefined, MAT.base);
    markings(p);
    if (g.family === 'armoured') for (let n = 0; n < 4; n++) {
      const x = bill + body * (.3 + n * .16);
      p.fill(MAT.seam, x - .5, x + 1.4, -R, R, (i, y) => Math.abs(i - x - Math.abs(y) * .35) < .55 && Math.abs(y) > .5, undefined, MAT.base);
    }
    ridge(p);
    if (v === 'candlejaw' || v === 'anglerfish') {
      // The mouth: a wide dark grin along the front.
      const m = body * .045;
      p.fill(MAT.black, bill, bill + body * .3, -R, R, (x, y) => { const e = m + (y / R) ** 2 * body * .13; return x > e && x < e + (v === 'candlejaw' ? 1.6 : 1.2) && Math.abs(y) < R * .74; }, undefined, MAT.base);
    }
    if (v === 'parrotfish') p.fill(MAT.pale, bill - .5, bill + body * .09, -R, R, () => true, undefined, MAT.base);
    return p.frame();
  };

  const markings = (p: Paint) => {
    const n = g.patternCount, on = MAT.base, m = MAT.mark;
    const x = (u: number) => bill + body * u;
    if (film) {
      // One behind its eyes, one before its tail, and one between them if there is room. The film inks them along their sides.
      const at = body < 19 ? [.53, .85] : [.45, .68, .91], bw = Math.max(.85, body * .05);
      for (const u of at) {
        const c = x(u), off = (i: number, y: number) => Math.abs(i - c + (y / R) ** 2 * body * .04);
        if (body > 23) p.fill(MAT.seam, c - bw - 3, c + bw + 2, -R, R, (i, y) => off(i, y) < bw + .55, undefined, on);
        p.fill(m, c - bw - 3, c + bw + 1, -R, R, (i, y) => off(i, y) < bw, undefined, on); if (body > 23) p.fill(m, c - bw - 3, c + bw + 1, -R, R, (i, y) => off(i, y) < bw, undefined, MAT.seam);
      }
    } else if (g.pattern === 'bands') {
      const k = clamp(n, 2, Math.max(2, Math.floor(body / 3.6))), bw = Math.max(.75, body * .2 / k);
      for (let i = 0; i < k; i++) { const c = x(.27 + (i + .1) * (.68 / k)); p.fill(m, c - bw - 1, c + bw + 1, -R, R, (i2, y) => Math.abs(i2 - c - Math.abs(y) * .2) < bw, undefined, on); }
    } else if (g.pattern === 'stripes') {
      const h = Math.max(.6, R * .19), rows = n >= 3 && R > 2.6 ? [-.62, 0, .62] : [-.52, .52];
      for (const s of rows) p.fill(m, x(.2), x(.94), -R, R, (i, y) => Math.abs(y - s * w(i)) < h, undefined, on);
    } else if (g.pattern === 'saddles') {
      const k = clamp(n, 1, Math.max(1, Math.floor(body / 4.5))), rx = Math.max(1, Math.min(body * .11, body * .3 / k + .4));
      for (let i = 0; i < k; i++) p.oval(m, x(.36 + i * (.56 / k)), 0, rx, Math.max(1.1, R * .74), on);
    } else if (g.pattern === 'patches') {
      const k = Math.max(2, n);
      for (let i = 0; i < k; i++) p.oval(m, x(.26 + i * (.62 / k) + r() * .08), (i % 2 ? .42 : -.42) * R * (.8 + r() * .5), Math.max(1.3, body * (.1 + r() * .05)), Math.max(1.1, R * (.55 + r() * .2)), on);
    } else if (g.pattern === 'spots') {
      const rad = clamp(body * .035, .72, 1.25), want = clamp(n, 2, Math.floor(body * R / (rad * 11)));
      const done: number[] = [];
      for (let t = 0; t < 90 && done.length < want * 2; t++) {
        const sx = x(.24 + r() * .66), sy = (r() * 2 - 1) * (w(sx) - rad * .4);
        let near = false;
        for (let i = 0; i < done.length; i += 2) if (Math.hypot(done[i] - sx, done[i + 1] - sy) < rad * 2.9) near = true;
        if (near) continue;
        done.push(sx, sy);
        p.oval(m, sx, sy, rad, rad, on);
      }
    }
  };

  const ridge = (p: Paint) => {
    if (len < 15) return;
    const x0 = bill + body * clamp(g.dorsalStart || .3, .15, .6), x1 = bill + body * clamp(g.dorsalEnd || .75, .55, .97);
    const tall = g.dorsal === 'sail' || g.dorsal === 'crown' || g.dorsal === 'ribbon', h = Math.max(.55, (tall ? .22 : .15) * Math.min(R, 3.4));
    if (v === 'reef-shark') {
      const x = bill + body * .42;
      p.blade(MAT.seam, x, 0, x + body * .15, 0, 2.4, .9);
      p.blade(MAT.seam, bill + body * .84, 0, bill + body * .9, 0, 1.3, .8);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.blade(MAT.seam, bill + body * (.24 + i * .035), s * R * .55, bill + body * (.24 + i * .035), s * R * .82, .75, .75, MAT.base);
      return;
    }
    if (v === 'sailfish') {
      // The sail, lying a little over to one side.
      p.fill(MAT.fin, x0, x1, -R, R * 1.4, (x, y) => { const t = (x - bill - body * .2) / (body * .55); return t > 0 && t < 1 && Math.abs(y) < Math.sin(Math.PI * t ** .7) * Math.max(1.5, R * .55); });
      for (let i = 0; i < 4; i++) p.oval(MAT.mark, bill + body * (.3 + i * .1), i % 2 ? .6 : -.6, .7, .7, MAT.fin);
      return;
    }
    const comb = g.dorsal === 'spiky' || g.dorsal === 'comb';
    p.fill(MAT.ridge, x0, x1, -h, h, (x, y) => (!comb || len < 16 || ((x - x0) % 2.6) < 1.7) && Math.abs(y) < h * Math.min(1, (x - x0) / 1.5 + .4));
  };

  const at = bill + body * clamp(g.eyeU || .16, .1, .24), big = len >= (v === 'anglerfish' || v === 'candlejaw' ? 24 : 38) && R > 3.2;
  if (len >= 12 || v === 'guppy') for (const s of [-1, 1]) {
    const wide = v === 'anglerfish' || v === 'candlejaw' ? .58 : .74;
    dots.push({ x: at + (v === 'candlejaw' || v === 'anglerfish' ? body * .16 : 0), y: s * Math.max(1, w(at) * wide), mat: MAT.eye, big: big && v !== 'sailfish', glint: v === 'reef-shark' ? MAT.black : MAT.white });
  }
  if (g.whiskers > .8 && (v || len >= 18)) for (const s of [-1, 1]) lines.push({ pts: [bill + .8, s * .8, bill - 1.2, s * (R * .7 + 1.4), bill + body * .1, s * (R + 2.2)], mat: MAT.ridge, wag: 0 });
  if (bill) lines.push({ pts: [0, 0, bill + 1, 0], mat: MAT.ridge, wag: 0, over: true });
  let fore = 1, trail = 0;
  if (g.tail === 'thread') {
    lines.push({ pts: Array.from({ length: 9 }, (_, i) => [tb - 1 + i * (len - tb) / 8, 0]).flat(), mat: MAT.fin, wag: 0 });
  }
  if (g.streamers > .1) for (const s of [-1, 1]) { lines.push({ pts: [len - tailLen * .4, s * fan * .7, len + body * .1, s * fan, len + body * .28, s * fan * .9], mat: film ? MAT.white : MAT.fin, sway: 1, wag: .7 }); trail = Math.ceil(body * .3); }
  if (g.lure) {
    // The lamp hangs out ahead of the nose on its stalk.
    const l = Math.max(2.4, body * (v === 'anglerfish' || v === 'candlejaw' ? .26 : .2));
    lines.push({ pts: [bill + 1, 0, bill - l * .4, -1, bill - l, 0], mat: g.colors.base.l < 40 ? MAT.pale : MAT.fin, wag: 0 });
    dots.push({ x: bill - l, y: 0, mat: MAT.glow, big: len >= 17, glint: MAT.heart });
    fore = Math.ceil(l) + 2;
  }
  if (v === 'candlejaw') for (const s of [-1, 1]) dots.push({ x: bill + body * .13, y: s * R * .34, mat: MAT.white });
  if (g.family === 'puffer') for (let i = 0; i < 10; i++) {
    const a = (i + .5) / 10 * Math.PI * 2, c = bill + body * peak;
    if (Math.abs(Math.cos(a)) > .93) continue;
    dots.push({ x: c - Math.cos(a) * (body * .46 + .3), y: Math.sin(a) * (R + .75), mat: MAT.pale });
  }
  if (v === 'lionfish') {
    // Its fins stand out all round it, each a ray striped like the rest of it.
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
      const a = .5 + i * .36, x = bill + body * (.26 + i * .045), l = rays * (1 - Math.abs(i - 2.5) * .06), y = s * w(x) * .7;
      for (let n = 0; n < 4; n++) {
        const t0 = n / 4, t1 = (n + 1) / 4;
        lines.push({ pts: [x - Math.cos(a) * l * t0, y + s * Math.sin(a) * l * t0, x - Math.cos(a) * l * t1, y + s * Math.sin(a) * l * t1], mat: n % 2 ? MAT.mark : MAT.fin, wag: 0 });
      }
    }
    fore = Math.max(fore, Math.ceil(rays * .5));
    trail = 3;
  }
  // Fins that scull: out and in again through the beat.
  const flutter = pec > 1.6 && !long;
  const frames = later(() => (g.gills ? [.8, 1.2] : flutter ? [.72, 1.12] : [1]).map(paint));
  return {
    len, wide: 2 * half, half, fore: 1, trail: Math.max(trail, fore), q: Q, tw: Math.ceil((len + 1) * Q), th: Math.ceil(half * 2 * Q), get frames() { return frames(); }, lines, dots,
    glowMarks: v === 'glowbelly' || v === 'moonfish',
    glow: v === 'candlejaw' ? hsl(36, 96, 70) : undefined,
    extra: g.gills ? hsl(352, 42, 52) : undefined,
    eye: v === 'reef-shark' ? hsl(235, 40, 12) : v === 'guppy' ? hsl(235, 40, 18) : undefined,
    swing: v === 'lionfish' ? 'hover' : v === 'reef-shark' ? 'stiff' : undefined,
  };
}

/* ------------------------------------------------------------------ the others */

const ring = (n: number, f: (k: number) => number[]) => Array.from({ length: n }, (_, k) => f(k)).flat();

/** A round bell that opens and shuts, a ring and four petals in it, its arms and threads behind. */
function jelly(len: number): Plan {
  const R0 = len * .31, half = R0 + 1.5;
  const frames = later(() => [1, .9, .78, .9].map(k => {
    const p = new Paint(len, half, 1), R = R0 * k, rx = R0 * (1.02 - (1 - k) * .3), cx = R0 + .2;
    p.oval(MAT.base, cx, 0, rx, R);
    // The skirt: a pale scalloped rim.
    p.fill(MAT.pale, 0, cx + rx, -R, R, (x, y) => { const u = (x - cx) / rx, v = y / R, d = Math.hypot(u, v); return d > .74 + .05 * Math.cos(Math.atan2(v, u) * 8); }, undefined, MAT.base);
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.oval(MAT.belly, cx + i * rx * .32, j * R * .32, rx * .22, R * .22, MAT.base);
    if (R0 > 5) p.oval(MAT.mark, cx, 0, 1, 1);
    return p.frame();
  }));
  const lines: Line[] = [];
  for (let i = 0; i < 5; i++) {
    const y = (i - 2) * R0 * .27, from = R0 * 1.75, to = len * (i % 2 ? .92 : 1) - Math.abs(i - 2) * .6;
    lines.push({ pts: ring(8, k => [from + (to - from) * k / 7, y * (1 - k * .05)]), mat: i % 2 ? MAT.fin : MAT.pale, sway: 1, wag: .8 });
  }
  return { len, wide: half * 2, half, fore: 1, trail: 3, q: Q, tw: Math.ceil((len + 1) * Q), th: Math.ceil(half * 2 * Q), get frames() { return frames(); }, lines, dots: [] };
}

/** A kite with a whip behind it, its wings' tips lifting and falling. */
function ray(len: number): Plan {
  const disc = len * .62, half = len * .42 + 1;
  const frames = later(() => [1, .84, .66, .84].map(k => {
    const p = new Paint(len, half, 1), W = (half - 1) * k, tip = disc * (.5 + (1 - k) * .25);
    const w = (x: number) => { const u = x / tip; return x < 0 ? 0 : x < tip ? W * Math.min(1, u ** 1.12) : W * Math.max(0, 1 - (x - tip) / (disc - tip)) ** .8; };
    p.fill(MAT.base, 0, disc, -half, half, (x, y) => Math.abs(y) <= Math.max(w(x), x < tip && Math.abs(y) < len * .07 ? len * .07 : 0),
      (x, y) => { const d = Math.abs(y) / W; return [Math.sign(y) * (k < .8 ? .9 : .45) * (d > .3 ? 1 : 0), clamp(.6 - x / disc * 1.2, -.6, .6)]; });
    // The wings' hem, and two lines down the back.
    p.fill(MAT.fin, disc * .2, disc, -half, half, (x, y) => Math.abs(y) > w(x) - Math.max(1.1, len * .06) && x > tip * .7, undefined, MAT.base);
    for (const s of [-1, 1]) p.fill(MAT.mark, disc * .22, disc * .86, -half, half, (x, y) => Math.abs(y - s * (len * .05 + W * .16 * Math.sin(x / disc * Math.PI))) < Math.max(.6, len * .03), undefined, MAT.base);
    p.oval(MAT.belly, disc * .36, 0, disc * .08, len * .035, MAT.base);
    return p.frame();
  }));
  const lines: Line[] = [{ pts: ring(8, k => [disc * .9 + (len - disc * .9) * k / 7, 0]), mat: MAT.ridge, sway: .5, wag: 1.2 }];
  const dots: Dot[] = [-1, 1].map(s => ({ x: disc * .17, y: s * Math.max(1.2, len * .075), mat: MAT.eye }));
  return { len, wide: half * 2, half, fore: 1, trail: 3, q: Q, tw: Math.ceil((len + 1) * Q), th: Math.ceil(half * 2 * Q), get frames() { return frames(); }, lines, dots };
}

/** A stone with eyes: it walks along its own width, its face and claws to us. */
function crab(len: number): Plan {
  const rx = len * .33, ry = len * .25, cx = len / 2, half = len * .46, lines: Line[] = [];
  const frames = later(() => [0, 1].map(k => {
    const p = new Paint(len, half, 1);
    for (const s of [-1, 1]) {
      // Arms forward, a claw on each.
      const ax = cx + s * rx * .82, cxx = cx + s * (rx * .98 + (k ? .4 : 0)), cy = ry * 1.12 + (k === (s > 0 ? 1 : 0) ? .7 : 0);
      p.blade(MAT.fin, ax, ry * .4, cxx, cy, 1.8, 1.8);
      p.oval(MAT.fin, cxx - s * .4, cy + len * .05, len * .115, len * .095);
      p.fill(MAT.black, cxx - 3, cxx + 3, cy, cy + len * .2, (x, y) => Math.abs(x - cxx + s * .5) < .5 && y > cy + len * .07);
    }
    p.oval(MAT.base, cx, 0, rx, ry);
    p.fill(MAT.pale, cx - rx, cx + rx, -ry, 0, (x, y) => ((x - cx + rx * .15) / (rx * .72)) ** 2 + ((y + ry * .25) / (ry * .55)) ** 2 < 1, undefined, MAT.base);
    // Lichen on its back.
    p.oval(MAT.mark, cx - rx * .3, -ry * .3, rx * .26, ry * .24, MAT.pale);
    p.oval(MAT.mark, cx + rx * .4, ry * .1, rx * .2, ry * .2);
    return p.frame();
  }));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let b = 0; b < 4; b++) {
    const y = -ry * .5 + i * ry * .5, step = [-.8, 0, .8, 0][(b + i * 2) & 3];
    lines.push({ beat: b, wag: 0, mat: MAT.ridge, pts: [cx + s * rx * .85, y, cx + s * (rx + len * .1), y - 1 + step, cx + s * (rx + len * .16), y + 1.4 + step] });
  }
  const dots: Dot[] = [-1, 1].map(s => ({ x: cx + s * rx * .3, y: ry * .95, mat: MAT.eye }));
  return { len, wide: half * 2, half, fore: 1, trail: 2, q: Q, tw: Math.ceil((len + 1) * Q), th: Math.ceil(half * 2 * Q), get frames() { return frames(); }, lines, dots, upright: true, tilt: .22, eye: hsl(235, 35, 14) };
}

/** It hangs upright in the water, so it is drawn upright, whichever way it drifts: its head, its belly, its curl. */
function seahorse(len: number): Plan {
  const L = len, W = L * .62, half = L / 2 + 1, p = new Paint(W, half, 1), top = -L / 2;
  const spine = (t: number): readonly [number, number, number] => {
    if (t < .68) { const u = t / .68; return [W * (.44 + .2 * Math.sin(u * Math.PI * 1.05)), top + L * (.17 + u * .52), L * (.075 + .055 * Math.sin(u * Math.PI))]; }
    const u = (t - .68) / .32, a = Math.PI * (1 - u * 1.55), r = L * .135 * (1 - u * .45);
    return [W * .4 + L * .13 + Math.cos(a) * r - L * .1, top + L * .73 + Math.sin(a) * r, L * (.055 - u * .02)];
  };
  const frames = later(() => {
    // The little fin on its back that does the paddling.
    p.oval(MAT.fin, W * .86, top + L * .42, L * .1, L * .13);
    for (let i = 0; i <= 70; i++) { const [x, y, r] = spine(i / 70), q = Math.max(.95, r); p.fill(MAT.base, x - q, x + q, y - q, y + q, (a, b) => Math.hypot(a - x, b - y) < q, (a, b) => [(b - y) / q * .5 + .1, (x - a) / q]); }
    for (let i = 0; i < 4; i++) { const [x, y, r] = spine(.24 + i * .13); p.blade(MAT.belly, x - r, y, x - r * .1, y + .3, 1, 1, MAT.base); }
    p.oval(MAT.base, W * .42, top + L * .15, L * .115, L * .1);
    p.blade(MAT.base, W * .36, top + L * .17, W * .02, top + L * .22, 1.9, 1.5);
    for (const [x, y] of [[.42, .02], [.6, .05]]) p.blade(MAT.ridge, W * x, top + L * .1, W * (x + .05), top + L * y, 1.4, 1);
    return [p.frame()];
  });
  return { len: W, wide: L, half, fore: 1, trail: 1, q: Q, tw: p.tw, th: p.th, get frames() { return frames(); }, lines: [], dots: [{ x: W * .36, y: top + L * .14, mat: MAT.eye }], upright: true, tilt: .3, swing: 'still' };
}

/** A lemon with corners (fish-odd-cute.ts): a leaf along its back, a slice of itself for a tail, two little fins going like a hummingbird's. */
function boxfish(len: number): Plan {
  const body = len * .78, R = len * .27, half = R + len * .16 + 1;
  const frames = later(() => [.55, 1].map(k => {
    const p = new Paint(len, half, 1);
    for (const s of [-1, 1]) p.oval(MAT.fin, body * .52, s * (R + len * .05 * k), len * .075, len * .1 * k);
    p.oval(MAT.fin, len - len * .12, 0, len * .12, len * .16);
    p.oval(MAT.pale, len - len * .12, 0, len * .075, len * .1);
    p.fill(MAT.base, 0, body + 1, -R, R, (x, y) => (Math.abs((x - body / 2) / (body / 2))) ** 3.4 + (Math.abs(y) / R) ** 3.4 < 1 || (x < body * .2 && Math.abs(y) < R * .34 && x > -.6),
      (x, y) => [Math.abs(y) > R * .55 ? y / R : 0, x < body * .25 ? .8 : x > body * .8 ? -.8 : 0]);
    for (const [u, v] of [[.4, -.62], [.46, .6], [.78, -.6], [.8, .56]]) p.oval(MAT.mark, body * u, v * R, .6, .6, MAT.base);
    const leaf = len * .1;
    p.fill(MAT.pink, body * .36, body * .98, -leaf, leaf, (x, y) => { const u = (x - body * .36) / (body * .62); return u > 0 && u < 1 && Math.abs(y - len * .02) < leaf * Math.sin(Math.PI * u ** .8); }, (_x, y) => [y > len * .02 ? .3 : -.2, 0]);
    p.blade(MAT.pale, 0, 0, body * .1, 0, 1.6, 1.8, MAT.base);
    return p.frame();
  }));
  const dots: Dot[] = [-1, 1].map(s => ({ x: body * .22, y: s * R * .68, mat: MAT.eye }));
  return { len, wide: half * 2, half, fore: 1, trail: 1, q: Q, tw: Math.ceil((len + 1) * Q), th: Math.ceil(half * 2 * Q), get frames() { return frames(); }, lines: [], dots, swing: 'hover', extra: hsl(104, 46, 47) };
}

/** A small green fish with a flower for a tail, opening and closing as it goes. */
function flowerFish(len: number): Plan {
  const body = len * .56, R = len * .13, F = len * .25, half = F + 1.2, cx = len - F - .3;
  const frames = later(() => [1, .88].map(k => {
    const p = new Paint(len, half, 1);
    for (const s of [-1, 1]) p.blade(MAT.fin, body * .36, s * R * .6, body * .62, s * (R + len * .1), 1.8, 1.7);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + Math.PI; p.oval(MAT.mark, cx + Math.cos(a) * F * .55 * k, Math.sin(a) * F * .55 * k, F * .46, F * .46); }
    p.fill(MAT.pink, cx - F, cx + F, -F, F, (x, y) => { const a = Math.atan2(y, x - cx), d = Math.hypot(x - cx, y); return d < F * .85 && d > F * .3 && Math.abs(((a / (Math.PI * 2) * 5 + 10) % 1) - .5) > .42 && F > 3; }, undefined, MAT.mark);
    p.fill(MAT.base, 0, body + 1.5, -R - 1, R + 1, (x, y) => { const u = x / (body + 1.5); return Math.abs(y) < (R + .3) * Math.max(Math.sqrt(u) * (1 - u) ** .7 * 1.75, .3); }, (_x, y) => [y / R, .1]);
    p.oval(MAT.belly, cx, 0, F * .27, F * .27);
    return p.frame();
  }));
  const dots: Dot[] = [-1, 1].map(s => ({ x: body * .2, y: s * R * .9, mat: MAT.eye }));
  return { len, wide: half * 2, half, fore: 1, trail: 1, q: Q, tw: Math.ceil((len + 1) * Q), th: Math.ceil(half * 2 * Q), get frames() { return frames(); }, lines: [], dots, extra: hsl(332, 52, 50), eye: hsl(235, 35, 14) };
}

/** It goes tail first: an arrow of a mantle, two big eyes, a bundle of arms behind. */
function squid(len: number): Plan {
  const m = len * .56, R = len * .135, half = len * .27;
  const frames = later(() => [1, .86, .74, .88].map(k => {
    const p = new Paint(len, half, 1), r = R * k;
    p.fill(MAT.fin, 0, m * .55, -half, half, (x, y) => { const u = x / (m * .5); return u > 0 && u < 1 && Math.abs(y) < half * .92 * Math.min(1, u ** .8 * 1.5) * (1 - u ** 4); }, (_x, y) => [Math.sign(y) * .5, 0]);
    p.fill(MAT.base, 0, m, -half, half, (x, y) => { const u = x / m; return Math.abs(y) < r * Math.min(1, (u * 1.7) ** .7) * (u > .9 ? .9 : 1); }, (x, y) => [y / r, .5 - x / m]);
    p.fill(MAT.belly, m * .2, m * .85, -r, r, (x, y) => Math.abs(y) < r * .28 && x > m * .3 && x < m * .75, undefined, MAT.base);
    p.oval(MAT.base, m + len * .06, 0, len * .09, r * 1.05);
    return p.frame();
  }));
  const lines: Line[] = [], from = m + len * .12;
  for (let i = 0; i < 6; i++) {
    const y = (i - 2.5) * R * .42, long = i === 1 || i === 4, to = long ? len : len * .88;
    lines.push({ pts: ring(7, k => [from + (to - from) * k / 6, y * (1 + (k / 6) * .5)]), mat: i % 2 ? MAT.fin : MAT.base, sway: 1, wag: .8 });
  }
  const dots: Dot[] = [-1, 1].map(s => ({ x: m + len * .06, y: s * (R + .2), mat: MAT.eye, big: len >= 22, glint: MAT.white }));
  return { len, wide: half * 2, half, fore: 1, trail: 3, q: Q, tw: Math.ceil((len + 1) * Q), th: Math.ceil(half * 2 * Q), get frames() { return frames(); }, lines, dots, eye: hsl(235, 40, 16) };
}

export function plan(g: FishGenome, len: number): Plan {
  switch (g.plan) {
    case 'jelly': return jelly(len);
    case 'ray': return ray(len);
    case 'crab': return crab(len);
    case 'seahorse': return seahorse(len);
    case 'boxfish': return boxfish(len);
    case 'flowerfish': return flowerFish(len);
    case 'squid': return squid(len);
    default: return ordinary(g, len);
  }
}
