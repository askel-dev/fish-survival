import { clamp, hash, lerp, noise, smooth } from './grid';
import { TILE, beginTerrainFrame, paintGround, tileAt } from './ground';
import { Lit, type Env } from './light';
import { finish } from './finish';
import { Shine, beamAt, haloOf, type Beam, type Halo } from './glow';
import { Mist } from './mist';
import { SKIN, SeaTables, grain, paintGlows, paintLamp, paintSea, paintStars, paintTwinkles, swell, waves } from './sea';
import { Slid, late } from './slid';
import type { Color, Sprite } from './kit';
import { P } from './palette';
import { treeAt, windAt } from './wind';

/*
 * One frame of the island. In order: the ground and the bed in view; what lies and swims under the water; the sea over
 * it (sea.ts); shadows; everything that stands, from the back to the front; rain and sparks; and the hour's light and
 * the lamps over the lot (light.ts). `Thing`s are stood at the spot their foot touches and sorted by it.
 *
 * Everything is drawn on whole art pixels, and what moves leaves beside each pixel how far off it truly is, in the
 * screen's own pixels (`push`; `cast` for shadows). The last pass (screen.ts) moves each pixel the rest of the way, so
 * the art stays crisp and square and only where it stands is finer. So give a moving thing its true place, never a
 * rounded one: `under`, `foam`, `dot`, `bedShadow` and a `Thing` all take fractions.
 */
export interface Thing {
  x: number;
  y: number;
  s: Sprite | (((t: number) => Sprite) & { frames: readonly Sprite[] });
  /** Pixels its top leans in a gust (for what hangs, its bottom). */
  sway?: number;
  /** Pixels it is carried to and fro by the sea it lies on. */
  rides?: number;
  /** Pixels its top is rocked by the swell, all of a piece, as it rides up and down on it: a buoy. */
  rocks?: number;
  /** It hangs from this row of its picture down, where it would stand on its root. */
  hangs?: number;
  /** A tree whose shade has no spots of sun in it: a palm. */
  bare?: boolean;
  /** Drawn this far up from its foot: a hop, a gull in the air. Its shadow stays on the ground. */
  lift?: number;
  /** Mirrored in the water south of its foot. */
  mirror?: boolean;
  /** Goes over things a little further south: 0 if left out. */
  over?: number;
  noShadow?: boolean;
  /** How far up from its foot the mist may hide it, in pixels, where its height isn't to say (`wadeOf`): someone's boots, or 0 for what stands on something. */
  wade?: number;
  /** Tall foliage casts dappled shadows. */
  tall?: boolean;
  /** Which pixels of its picture, by column and row, are under water. The sea has those, and they aren't stood. */
  sunk?: (i: number, j: number) => boolean;
}
export { windAt } from './wind';
/** A light: where its glass is, where its pool on the ground is centred, how far it reaches. */
export interface Lamp { x: number; y: number; r: number; /** How far it is lit, when it isn't as far as every other: 0 to 1. */ k?: number; /** For one that is carried: a number of its own for its flame to go by, or it would flicker with every step. */ own?: number }
/** Sea that shines blue after dark where something stirs it: a wake, a darting fish, a float's rings. `k` is how hard it was stirred, 0 to 1. */
export interface Glow { x: number; y: number; r: number; k: number }

/** A lamp's pool on the ground: how near it is to the glass, 0 to 255 a pixel, made once for each reach. What is under it pushes its edge in and out a little. */
interface Pool { w: number; h: number; lx: number; ly: number; px: Uint8Array }
const pools = new Map<number, Pool>();
function poolOf(r: number): Pool {
  const id = Math.round(r);
  let p = pools.get(id);
  if (p) return p;
  const w = Math.ceil(r) * 2 + 3, h = Math.ceil(r / 1.25) * 2 + 3, lx = w >> 1, ly = h >> 1;
  pools.set(id, (p = { w, h, lx, ly, px: new Uint8Array(w * h) }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - lx, (y - ly) * 1.25) / r, rough = (waves[((y >> 1) + 40) * 256 + ((x >> 1) + 70)] - 128) / 128 * .05;
    const u = 1 - d - rough * Math.min(1, d * 2.4);
    // It goes out gently at its edge.
    if (d < 1 && u > 0) p.px[y * w + x] = 255 * Math.min(1, u * smooth(Math.min(1, u * 5)));
  }
  return p;
}

/** In `cast`: a shadow lies here; it is a tree's, and lets the sun through in spots; it lies on the sea's bed, so never on the land beside it. The low ten bits are how far off it is, and the top three how soft: how many eighths of it are missing (a swimmer's, `fishShade`). */
const ON = 1 << 10, LEAFY = 1 << 11, BED = 1 << 12, SOFT = 13, OFF = 1023;
/** What is in the water or on its skin is drawn before (under) anything on land. Ranks count up from 1, and from here for what stands. */
export const LAND = 1 << 20;

/**
 * The sun through leaves, on a square that tiles: spots of it, two to six pixels long, thicker in some places than
 * in others. A second, looser square slides over the first, so as the leaves stir they shut and open again.
 * Every tree has the same spots, or one tree's shade would shut its neighbour's.
 */
const DAPPLE = 128, DM = DAPPLE - 1, spots = new Uint8Array(DAPPLE * DAPPLE), gaps = new Uint8Array(DAPPLE * DAPPLE);
for (const [to, many, big] of [[spots, 1500, 1], [gaps, 300, 3]] as const) for (let k = 0; k < many; k++) {
  const x = hash(k, 301) * DAPPLE, y = hash(k, 302) * DAPPLE, rx = (1 + hash(k, 303) ** 2.2 * 2.2) * big, ry = rx < 1.5 ? .5 : rx * (.44 + hash(k, 304) * .16);
  if (big === 1 && noise(x / 13, y / 9) < .34) continue;
  for (let j = Math.floor(-ry); j <= ry; j++) for (let i = Math.floor(-rx); i <= rx; i++) if ((i / rx) ** 2 + (j / ry) ** 2 <= 1) to[((y + j) & DM) * DAPPLE + ((x + i) & DM)] = 1;
}
/** How much sun comes down through a tree, 0 to 1: it has to be out, and high enough. */
const sunny = (env: Env): number => clamp((.5 - env.night) * 8) * clamp((.35 - env.rain) * 8) * clamp((.6 - env.fog) * 8);
/** How far the wind has pushed the leaves. */
const pushAt = (t: number): number => Math.sin(t * .9) * 1.2 + Math.sin(t * .37 + 1) * 1.4;
/** One row of `from`, slid by parts of a pixel, into `to`: 0 to 255. */
function slid(from: Uint8Array, to: Float32Array, row: number, dx: number, dy: number): void {
  const y = row + dy, j = Math.floor(y), v = y - j, x = Math.floor(dx), u = dx - x, r0 = (j & DM) * DAPPLE, r1 = ((j + 1) & DM) * DAPPLE;
  for (let i = 0; i < DAPPLE; i++) {
    const a = (i + x) & DM, b = (a + 1) & DM;
    to[i] = (from[r0 + a] * (1 - u) + from[r0 + b] * u) * (1 - v) + (from[r1 + a] * (1 - u) + from[r1 + b] * u) * v;
  }
}
const spotRow = new Float32Array(DAPPLE), gapRow = new Float32Array(DAPPLE);
/** The first and last filled column of each row of a sprite, made once. */
const spans = new WeakMap<Sprite, Int16Array>();
function endsOf(s: Sprite): Int16Array {
  let e = spans.get(s);
  if (e) return e;
  spans.set(s, (e = new Int16Array(s.h * 2)));
  for (let j = 0; j < s.h; j++) {
    let a = 0, b = s.w - 1;
    while (a < s.w && !s.px[j * s.w + a]) a++;
    while (b >= a && !s.px[j * s.w + b]) b--;
    e[j * 2] = a; e[j * 2 + 1] = b;
  }
  return e;
}
/** How far up a thing a thick bank of mist comes, by its height, so it never hides more than the foot of it; and how far its picture goes on below where it stands (a porch), which is where the mist starts. Made once. */
interface Wade { up: number; below: number }
const wades = new WeakMap<Sprite, Wade>();
function wadeOf(s: Sprite): Wade {
  let d = wades.get(s);
  if (d) return d;
  const ends = endsOf(s);
  let a = 0, b = s.h - 1;
  while (a < s.h && ends[a * 2] > ends[a * 2 + 1]) a++;
  while (b > a && ends[b * 2] > ends[b * 2 + 1]) b--;
  wades.set(s, (d = { up: Math.max(1, Math.min(8, Math.round((b - a + 1) / 6))), below: Math.max(0, b - s.ay) }));
  return d;
}
/** Where each row's runs of pixels begin and end: [from, to] over and over, and where each row's start in that. */
interface Runs { at: Int16Array; ends: Int16Array }
const runs = new WeakMap<Sprite, Runs>();
function runsOf(s: Sprite): Runs {
  let r = runs.get(s);
  if (r) return r;
  const at = new Int16Array(s.h + 1), ends: number[] = [];
  for (let j = 0; j < s.h; j++) {
    for (let i = 0, from = -1; i <= s.w; i++) {
      const on = i < s.w && s.px[j * s.w + i] !== 0;
      if (on && from < 0) from = i;
      if (!on && from >= 0) { ends.push(from, i); from = -1; }
    }
    at[j + 1] = ends.length;
  }
  runs.set(s, (r = { at, ends: Int16Array.from(ends) }));
  return r;
}
/** The runs that fall on one row of a shadow, while they are put together. */
const spanA = new Float64Array(256), spanB = new Float64Array(256);
/** How a lamp's flame breathes, about 1: mostly still, now and then a flicker, eased from one to the next. */
function breathOf(l: Lamp, t: number): number {
  const b = t * 5 + (l.own ?? l.x) * .37, n = Math.floor(b), at = (k: number): number => { const q = hash(k, l.own ?? Math.round(l.y)); return q < .62 ? 0 : q < .86 ? 1 : -1; };
  return 1 + .05 * lerp(at(n), at(n + 1), smooth(b - n));
}

/** Seconds a tree's top goes after its trunk, so it bends as it sways and doesn't only tip. */
const LATE = .45;
/** How far the wind leans what sways, in art pixels at its top: as the trunk has it, and as the top does. Only what is small feels someone brush by. */
function leanOf(th: Thing, s: Sprite, t: number): void {
  if (th.rocks) { leant.root = leant.top = Math.sin(t * 2.5 + th.x) * th.rocks; return; }
  if (!th.sway) { leant.root = leant.top = 0; return; }
  if (th.hangs !== undefined || s.ay < 40) { leant.root = leant.top = windAt(th.x, th.y, t) * th.sway; return; }
  leant.root = treeAt(th.x, th.y, t) * th.sway; leant.top = treeAt(th.x, th.y, t - LATE) * th.sway;
}
const leant = { root: 0, top: 0 };
/** How far a row of what sways is bent, of the whole at its top (what hangs is bent most at its foot). */
const bentAt = (th: Thing, s: Sprite, j: number): number => (th.rocks ? Math.max(0, (s.ay - j) / s.ay) : th.hangs === undefined ? Math.max(0, (s.ay - j) / s.ay) ** 1.6 : Math.max(0, (j - th.hangs) / (s.h - th.hangs)));

/** Where a reflection is torn by the waves. */
const torn = new Slid(waves, 5.5, 0);
/** How the sea rocks what grows in it, −1 to 1. */
const seaAt = (x: number, y: number, t: number): number => Math.sin(t * .8 + x * .05 + y * .03);


/** The lowest row of each column of a rock's picture, or −1. */
const lows = new WeakMap<Sprite, Int16Array>();

const CLOUD = 1024;
let sky: Uint8Array | null = null;
/** A few broad clouds, each a heap of puffs run into one, on a square that tiles: how much of the sun each spot has lost, thinning away over a few pixels at the rim. */
export function clouds(): Uint8Array {
  if (sky) return sky;
  const out = (sky = new Uint8Array(CLOUD * CLOUD)), HEAPS = 7;
  for (let k = 0; k < HEAPS; k++) {
    const cx = ((k * .382 + hash(k, 71) * .16) % 1) * CLOUD, cy = (k + .3 + hash(k, 72) * .4) / HEAPS * CLOUD, long = 78 + hash(k, 73) * 64, tall = 22 + hash(k, 74) * 14;
    for (let y = Math.floor(cy - tall * 1.7); y <= cy + tall * 1.7; y++) for (let x = Math.floor(cx - long * 1.4); x <= cx + long * 1.4; x++) {
      // One long shape whose edge bulges in and out: big bulges, then small ones on them.
      const u = (x - cx) / long, v = (y - cy) / tall, a = Math.atan2(v, u), r = Math.hypot(u, v);
      const edge = .86 + .2 * Math.sin(a * 2 + k * 2.1) + .13 * Math.abs(Math.sin(a * 4.5 + k)) + .06 * Math.abs(Math.sin(a * 11 + k * 3));
      const i = (y & (CLOUD - 1)) * CLOUD + (x & (CLOUD - 1)), much = 255 * smooth(clamp((edge + .04 - r) / .24));
      if (much > out[i]) out[i] = much;
    }
  }
  return out;
}

/** How much higher the mist laps at what stands in it, two columns at a time, in sixteenths of a pixel. */
const WISPS = [0, 0, 16, 32, 16, 16, 0, -16, 0, 16, 16, 32, 32, 16, 0, -16];
/** `k` sixteenths of `b` over the rest of `a`. */
const blend = (a: Color, b: Color, k: number): Color => ((((a & 0xff00ff) * (16 - k) + (b & 0xff00ff) * k) >>> 4 & 0xff00ff) | (((a & 0xff00) * (16 - k) + (b & 0xff00) * k) >>> 4 & 0xff00) | (a & 0xff000000)) >>> 0;

/** `k` 256ths of `b` over the rest of `a`. */
const washed = (a: Color, b: Color, k: number): Color => ((((a & 0xff00ff) * (256 - k) + (b & 0xff00ff) * k) >>> 8 & 0xff00ff) | (((a & 0xff00) * (256 - k) + (b & 0xff00) * k) >>> 8 & 0xff00) | (a & 0xff000000)) >>> 0;

export class View {
  /** The picture, in daylight's colours until `light`. */
  readonly out: Uint32Array;
  /** World pixel of the view's top left. */
  cx = 0; cy = 0;
  private readonly c: Uint32Array;
  /** How deep the water is at each pixel, 0 on land. */
  readonly z: Uint8Array;
  private readonly s: Int8Array;
  /** How each pixel takes the light (`Lit`), and how much: for what stands, of the shade it is in; for the ground, how much of any shade the mist hides. */
  readonly shade: Uint8Array;
  readonly tone: Uint8Array;
  /** How near each pixel is to a lamp's glass. */
  readonly lamps: Uint8Array;
  /**
   * What was drawn last at each pixel, by rank (0 is the ground), over how far right and down of it its true place is,
   * in screen pixels: five bits each. Only what moves has any.
   */
  readonly push: Int32Array;
  /** The same for shadows: how soft, `ON`, `LEAFY` and `BED` over how far off each pixel of them is. */
  readonly cast: Uint16Array;
  /** Rows with something off its whole pixel in them. */
  readonly moved: Uint8Array;
  /** Where the sun comes through the leaves this frame, 0 to 255, on a square that tiles over the world. */
  readonly sun = new Uint8Array(DAPPLE * DAPPLE);
  private sunAt = NaN;
  /** The clouds over the view: how far they have slid, and how much of the sun they take. */
  readonly cloud = { x: 0, y: 0, much: 0 };
  env!: Env;
  /** After dark, the light that shining things throw round them, and the lighthouse's beam: glow.ts. */
  readonly shine: Shine;
  beam: Beam = { x: 0, y: 0, cos: 1, sin: 0, by: 0 };
  /** The part of an art pixel the view's corner is at, in screen pixels, and the whole ones the picture is moved by for it. */
  private sx = 0; private sy = 0;
  slipX = 0; slipY = 0;
  /** Where `at` found something belongs: its pixel in the view, and what is left over. */
  private qx = 0; private qy = 0; private rest = 0;
  private low = 0; private high = LAND;
  private readonly sea = new SeaTables();
  private readonly fog: Mist;
  /** `fine`: screen pixels to an art pixel, or 1 for a picture that keeps to art pixels, which `light` then finishes in `out`. */
  constructor(readonly w: number, readonly h: number, readonly fine = 1) {
    const n = w * h;
    this.out = new Uint32Array(n);
    this.c = new Uint32Array(n);
    this.z = new Uint8Array(n);
    this.s = new Int8Array(n);
    this.shade = new Uint8Array(n);
    this.tone = new Uint8Array(n);
    this.lamps = new Uint8Array(n);
    this.push = new Int32Array(n);
    this.cast = new Uint16Array(n);
    this.moved = new Uint8Array(h);
    this.fog = new Mist(w, h);
    this.shine = new Shine(w, h);
  }

  /** Tells it where the view's corner truly is, before a frame is drawn at the whole pixel left and up of that. */
  slide(x: number, y: number): void {
    if (this.fine === 1) return;
    this.sx = (x - Math.floor(x)) * this.fine; this.sy = (y - Math.floor(y)) * this.fine;
    this.slipX = Math.ceil(this.sx - .5) || 0; this.slipY = Math.ceil(this.sy - .5) || 0;
  }

  begin(cx: number, cy: number, env: Env): void {
    this.cx = cx; this.cy = cy; this.env = env;
    this.shine.begin(cx, cy);
    beginTerrainFrame();
    const { w, h, c, z, s } = this;
    // A tile of the ground at a time.
    for (let ty = Math.floor(cy / TILE) * TILE; ty < cy + h; ty += TILE) for (let tx = Math.floor(cx / TILE) * TILE; tx < cx + w; tx += TILE) {
      const tile = tileAt(tx, ty), { col, depth, shore } = tile, x0 = Math.max(cx, tx), x1 = Math.min(cx + w, tx + TILE);
      for (let y = Math.max(cy, ty), y1 = Math.min(cy + h, ty + TILE); y < y1; y++) {
        const start = (y - ty) * TILE + x0 - tx;
        for (let k = start, end = k + x1 - x0, i = (y - cy) * w + x0 - cx; k < end; k++, i++) {
          c[i] = col[k] ||= paintGround(tile, k);
          z[i] = depth[k];
          s[i] = shore[k];
        }
      }
    }
    this.shade.fill(0); this.tone.fill(0); this.cast.fill(0); this.push.fill(0); this.moved.fill(0);
    this.low = 0; this.high = LAND;
  }

  /* ---------------------------------------------------------------- where things are */

  /** A world column or row as a screen pixel of the view: `to` is the view's own first one. */
  private px(wx: number): number { return Math.floor((wx - this.cx) * this.fine - this.sx + .5) + this.slipX; }
  private py(wy: number): number { return Math.floor((wy - this.cy) * this.fine - this.sy + .5) + this.slipY; }
  /** Finds the art pixel nearest world (x, y) and how far off it that is. */
  private at(x: number, y: number): void {
    const qx = Math.round(x), qy = Math.round(y), F = this.fine;
    this.qx = qx - this.cx; this.qy = qy - this.cy;
    this.rest = F === 1 || (qx === x && qy === y) ? 0 : ((this.py(y) - this.qy * F) & 31) << 5 | ((this.px(x) - this.qx * F) & 31);
  }

  /* ---------------------------------------------------------------- in the water */

  /** A pixel of something in the water at world (x, y), `deep` down (0–255), hidden by anything shallower. */
  under(x: number, y: number, color: Color, deep: number): void {
    this.at(x, y);
    const { qx, qy, rest } = this;
    if (qx < 0 || qy < 0 || qx >= this.w || qy >= this.h) return;
    const i = qy * this.w + qx, z = this.z[i];
    if (z === 0) return;
    this.c[i] = color;
    this.z[i] = deep < z ? (deep || 1) : z;
    this.push[i] = ++this.low << 10 | rest;
    // A swimmer's shadow lies on the bed, so never on the swimmer.
    if (this.cast[i] >> SOFT) this.cast[i] = 0;
    if (rest) this.moved[qy] = 1;
  }
  /**
   * Draws a fish whose middle is at world (x, y), seen through moving water: give it each pixel by how far off the middle
   * that is. The surface bends the fish, each row to one side and each column up or down, by parts of a pixel, more the
   * deeper it swims (`down`, where it is drawn less `deep` than that). The ripples stand in the sea and not on the fish,
   * so it swims through them. With `wash` its colours go into the water's, all but what shines by itself.
   *
   * A whole row goes sideways, then a whole column of what that gives up or down, so no two pixels land on one and none
   * is left open.
   */
  swimmer(x: number, y: number, deep: number, t: number, down = deep, wash = true): (dx: number, dy: number, color: Color) => void {
    const much = Math.min(1.2, .5 + down * .012), k = wash ? 18 + Math.min(down, 90) * .35 : 0, sea = P.sea[down < 24 ? 2 : down < 60 ? 3 : 4];
    return (dx, dy, color) => {
      const wy = y + dy, wx = x + dx + much * (.7 * Math.sin(wy * .62 + t * 2.3) + .5 * Math.sin(wy * .27 - t * 1.4)), col = Math.round(wx);
      // Its darks go first: nothing down there is black.
      if (k && color >>> 24 === 255) color = washed(color, sea, k + (255 - Math.max(color & 255, color >> 8 & 255, color >> 16 & 255)) * .3 | 0);
      this.under(wx, wy + much * (.42 * Math.sin(col * .43 + t * 1.9) + .3 * Math.sin(col * .19 - t * 1.2)), color, deep);
    };
  }
  /** A moving effect can cross the edge even when its centre is offscreen. */
  sees(x: number, y: number, rx: number, ry = rx): boolean {
    return x + rx >= this.cx && x - rx < this.cx + this.w && y + ry >= this.cy && y - ry < this.cy + this.h;
  }

  /** How deep the water in view is at world (x, y): 0 on land and out of view. */
  depthAt(x: number, y: number): number {
    const vx = Math.round(x) - this.cx, vy = Math.round(y) - this.cy;
    return vx < 0 || vy < 0 || vx >= this.w || vy >= this.h ? 0 : this.z[vy * this.w + vx];
  }
  /** A shadow lying on the bed under world (x, y), if it is shallow enough to see one. `much` of it: 1 is all, less is softer. */
  bedShadow(x: number, y: number, much = 1): void {
    const soft = Math.max(0, Math.round((1 - much) * 8));
    if (soft > 7) return;
    this.at(x, y);
    const { qx, qy } = this;
    if (qx < 0 || qy < 0 || qx >= this.w || qy >= this.h) return;
    const i = qy * this.w + qx;
    if (this.z[i] > 0 && this.z[i] < 150) this.shadow(i, qy, this.rest, soft << SOFT | ON | BED);
  }
  /**
   * The shadow of something that swims, its middle at world (x, y), heading `h`, `above` the bed. A kind not landed yet is
   * a dark fish with fins and a tail, so a shadow must never look like one: it is a pale oval with a soft edge and
   * nothing else, close under whoever throws it, and fades the higher they swim. Draw it before them.
   */
  fishShade(x: number, y: number, h: number, long: number, wide: number, above: number): void {
    const core = .56 * (1 - above / 150);
    if (core < .1) return;
    const off = 1 + Math.min(above * .06, long * .1), a = long * .4, b = Math.max(1.5, Math.min(wide * .36, a)), c = Math.cos(h), s = Math.sin(h);
    const w = Math.ceil(Math.hypot(a * c, b * s)), n = Math.ceil(Math.hypot(a * s, b * c));
    for (let j = -n; j <= n; j++) for (let i = -w; i <= w; i++) {
      const d = ((i * c + j * s) / a) ** 2 + ((j * c - i * s) / b) ** 2;
      if (d < 1) this.bedShadow(x + off + i, y + off + 2 + j, core * Math.min(1, (1 - d) * 1.8 + .2));
    }
  }
  /** A sprite lying on the bed or in the water. The sea over it rocks its ends by `sway` pixels, the further from its root the more. `tuck`: what lies higher than it hides it. */
  underSprite(s: Sprite, x: number, y: number, deep: number, sway: number, t: number, tuck = false): void {
    const x0 = Math.round(x) - s.ax - this.cx, y0 = Math.round(y) - s.ay - this.cy, { w, h, c, z, push, fine: F } = this;
    if (x0 - 2 > w || y0 > h || x0 + s.w + 2 < 0 || y0 + s.h < 0) return;
    const rock = sway ? seaAt(x, y, t) * sway : 0, ends = endsOf(s), rank = ++this.low << 10;
    for (let j = Math.max(0, -y0), to = Math.min(s.h, h - y0); j < to; j++) {
      const off = rock ? Math.round(rock * Math.min(1, Math.abs(s.ay - j) / Math.max(1, s.ay)) ** 1.5 * F) : 0, lean = off ? Math.round(off / F) : 0, rest = (off - lean * F) & 31, from = x0 + lean, mine = rest ? rank | rest : 0;
      if (rest) this.moved[y0 + j] = 1;
      for (let i = Math.max(ends[j * 2], -from), last = Math.min(ends[j * 2 + 1], w - 1 - from), k = j * s.w + i, o = (y0 + j) * w + from + i; i <= last; i++, k++, o++) {
        const d = z[o];
        if (!s.px[k] || d === 0 || (tuck && d < deep - 9)) continue;
        c[o] = s.px[k];
        z[o] = deep < d ? (deep || 1) : d;
        push[o] = mine;
      }
    }
  }
  /** After dark, light thrown round world (x, y) onto whatever lies there, `by` of it. */
  halo(x: number, y: number, light: Halo, by = 1): void { if (this.env.dark > 0) this.shine.add(x, y, light, by); }

  water(t: number, env: Env): void {
    this.sea.set(env);
    paintSea(this.out, this.c, this.z, this.s, this.push, this.w, this.h, this.cx, this.cy, t, this.sea, env);
    this.low = SKIN;
    paintStars(this.out, this.z, this.w, this.h, this.cx, this.cy, t, env, this.cx + this.sx / this.fine, this.cy + this.sy / this.fine, (x, y, c) => this.foam(x, y, c));
    paintTwinkles(this.out, this.z, this.w, this.h, this.cx, this.cy, t, env);
  }
  /** What shines on the water after dark: the lamps, broken up toward the viewer, and whatever stirs it. */
  shining(t: number, env: Env, lamps: readonly Lamp[], glows: readonly Glow[]): void {
    if (env.lamp > .1) for (const l of lamps) paintLamp(this.out, this.z, this.w, this.h, this.cx, this.cy, t, l, env.lamp * breathOf(l, t) * (l.k ?? 1), env);
    paintGlows(this.out, this.z, this.w, this.h, this.cx, this.cy, t, env, glows);
  }
  /** Low mist over the ground and the water. What stands up afterwards stands up out of it. */
  mist(t: number, env: Env): void { this.fog.lay(this.out, this.z, this.s, this.tone, this.cx, this.cy, t, env); }

  /* ---------------------------------------------------------------- shadows */

  /** The clouds' shadows, drifting over everything. They are laid on at the end, with the light. */
  cloudShade(t: number, env: Env): void {
    this.cloud.x = -t * 7; this.cloud.y = -t * 2.2;
    this.cloud.much = clamp((.6 - env.night) * 6) * clamp((.5 - env.rain) * 5);
  }
  /** How much of the sun a cloud takes at a spot, 0 to 255. */
  cloudAt(wx: number, wy: number): number {
    const { cloud } = this;
    if (cloud.much <= 0) return 0;
    const px = clouds(), x = wx + cloud.x, y = wy + cloud.y, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, m = CLOUD - 1, r0 = (j & m) * CLOUD, r1 = ((j + 1) & m) * CLOUD;
    return ((px[r0 + (i & m)] * (1 - u) + px[r0 + ((i + 1) & m)] * u) * (1 - v) + (px[r1 + (i & m)] * (1 - u) + px[r1 + ((i + 1) & m)] * u) * v) * cloud.much;
  }

  /** Lays shade on a pixel, so far off it. Where two fall on one pixel it keeps the more of either: both are shade. */
  private shadow(i: number, y: number, rest: number, how: number): void {
    const was = this.cast[i], had = was >> SOFT, soft = how >> SOFT;
    // A swimmer's soft shadow is lost in any other.
    if (was & ON && soft && !had) return;
    if (was & ON && (soft || !had)) {
      if (!(was & OFF)) rest = 0;
      else if (rest) {
        const ax = was << 27 >> 27, ay = was << 22 >> 27, bx = rest << 27 >> 27, by = rest << 22 >> 27, most = (a: number, b: number) => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b);
        rest = (most(ay, by) & 31) << 5 | (most(ax, bx) & 31);
      }
      how = (how & was & (LEAFY | BED)) | ON | Math.min(soft, had) << SOFT;
    }
    this.cast[i] = how | rest;
    if (rest) this.moved[y] = 1;
  }
  /** A row of shade from screen pixel `a` of the view to `b`, its ends just where they fall. `ry`: how far below the row it is. */
  private span(a: number, b: number, y: number, ry: number, how: number): void {
    if (y < 0 || y >= this.h || b <= a) return;
    const F = this.fine, l = Math.round(a / F), r = Math.max(l, Math.round(b / F) - 1), left = a - l * F, right = b - (r + 1) * F, down = (ry & 31) << 5, row = y * this.w;
    for (let q = Math.max(l, 0), to = Math.min(r, this.w - 1); q <= to; q++) {
      this.shadow(row + q, y, down | ((q === l ? left : q === r ? right : 0) & 31), q === l || q === r ? how & ~LEAFY : how);
    }
  }
  /**
   * A thing's shadow on the ground. It lies on a grid of its own that slides with the thing's foot, so it never crawls
   * as they move together; along each row its ends go by the sun and by how far the wind leans what casts it.
   */
  castShadow(th: Thing, t: number, env: Env): void {
    if (th.noShadow) return;
    const s = typeof th.s === 'function' ? th.s(t) : th.s, { sx, sy } = env, lift = th.lift ?? 0, box = s.box, { fine: F } = this;
    const roof = box?.eave !== undefined ? box : null, X = th.x + (box ? 0 : lift * sx), Y = th.y + (box ? 0 : lift * sy);
    this.at(X, Y);
    const y0 = this.qy, ry = this.rest << 22 >> 27, col = F === 1 ? (v: number) => Math.round(X + v) - this.cx : (v: number) => this.px(X + v);
    if (roof) {
      // The widest each row gets, over slices of the house from its foot to its ridge.
      const { depth, height, eave, pitch } = roof as Required<typeof roof>, x0 = roof.x0 - s.ax, x1 = roof.x1 - s.ax;
      for (let y = -depth; y <= height * sy; y++) {
        let l = 1e9, r = -1e9;
        for (let k = 0; k <= height; k += 2) {
          const inn = Math.max(0, k - eave) * pitch, back = Math.min(depth / 2 - 1, inn), at = y - k * sy;
          if (at < back - depth || at > .5 - back) continue;
          l = Math.min(l, x0 + inn + k * sx); r = Math.max(r, x1 - inn + k * sx);
        }
        if (r >= l) this.span(col(l), col(r + 1), y0 + y, ry, ON);
      }
      return;
    }
    if (box) {
      const H = box.height;
      for (let y = -box.depth; y <= H * sy; y++) {
        const k0 = Math.max(0, y / sy), k1 = Math.min(H, (y + box.depth) / sy);
        if (k0 > k1) continue;
        const l = Math.min(k0 * sx, k1 * sx), r = Math.max(k0 * sx, k1 * sx), x0 = box.x0 - s.ax, x1 = box.x1 - s.ax;
        this.span(col(x0 + l), col(x1 + r + 1), y0 + y, ry, ON);
      }
      return;
    }
    if (s.flat) return;
    const reach = s.h * Math.abs(sx) + s.w;
    if (X + reach < this.cx || X - reach > this.cx + this.w || Y + s.h < this.cy || Y - s.h > this.cy + this.h) return;
    // A tree's crown lets the sun through in spots; its trunk doesn't, nor its rim, which would only look ragged.
    const crown = th.tall && th.sway && !th.bare && sunny(env) > 0 ? s.ay * .22 : 1e9, { at: from, ends } = runsOf(s);
    leanOf(th, s, t);
    const { root, top } = leant;
    if (crown < 1e9) this.dapple(t, env);
    for (let j = 0; j < s.h;) {
      // Several rows of the picture fall on one of the shadow: their runs are put together.
      const y = Math.round((s.ay - j) * sy), how = s.ay - j < crown ? ON : ON | LEAFY;
      let n = 0;
      do {
        const high = s.ay - j, off = high * sx - s.ax + (th.sway ? (root + (top - root) * high / s.ay) * bentAt(th, s, j) : 0);
        for (let k = from[j]; k < from[j + 1] && n < 256; k += 2) {
          let q = n++;
          const a = ends[k] + off, b = ends[k + 1] + off;
          while (q > 0 && spanA[q - 1] > a) { spanA[q] = spanA[q - 1]; spanB[q] = spanB[q - 1]; q--; }
          spanA[q] = a; spanB[q] = b;
        }
      } while (++j < s.h && Math.round((s.ay - j) * sy) === y);
      const at = y0 + y;
      if (at < 0 || at >= this.h) continue;
      const gap = (s.mesh ?? 0) + .01;
      for (let k = 0; k < n;) {
        const a = spanA[k];
        let b = spanB[k++];
        while (k < n && spanA[k] <= b + gap) b = Math.max(b, spanB[k++]);
        this.span(col(a), col(b), at, ry, how);
      }
    }
  }
  /** The shadow of a flat shape in the air, as it lies on the ground at world (x, y). */
  castFlat(s: Sprite, x: number, y: number): void {
    this.at(x, y);
    const y0 = this.qy - s.ay, ry = this.rest << 22 >> 27, x0 = (this.qx - s.ax) * this.fine + (this.rest << 27 >> 27), { at, ends } = runsOf(s);
    for (let j = 0; j < s.h; j++) for (let k = at[j]; k < at[j + 1]; k += 2) this.span(x0 + ends[k] * this.fine, x0 + ends[k + 1] * this.fine, y0 + j, ry, ON);
  }
  /** One pixel of shade on the ground or the water. */
  shadowAt(x: number, y: number): void {
    this.at(x, y);
    const { qx, qy } = this;
    if (qx >= 0 && qy >= 0 && qx < this.w && qy < this.h) this.shadow(qy * this.w + qx, qy, this.rest, ON);
  }

  /** Works out where the sun comes through this frame, once. Every tree has the same spots, or one tree's shade would shut its neighbour's. */
  private dapple(t: number, env: Env): void {
    if (this.sunAt === t) return;
    this.sunAt = t;
    const { sun } = this, push = pushAt(t), much = sunny(env) * 255;
    for (let y = 0; y < DAPPLE; y++) {
      slid(spots, spotRow, y, -push, 0); slid(gaps, gapRow, y, push * 2 + t * 1.6, t * .7);
      for (let x = 0, o = y * DAPPLE; x < DAPPLE; x++, o++) sun[o] = spotRow[x] * gapRow[x] * much;
    }
  }

  /**
   * How the light falls on whoever stands at a spot, for `stand`. The shade comes over them by degrees as they walk
   * into it: it is asked of the patch of ground they stand on.
   */
  litAt(wx: number, wy: number, env: Env): number {
    const x = Math.round(wx) - this.cx, y = Math.round(wy) - this.cy, { w, h, cast } = this;
    let dark = 0, leaves = 0;
    for (let j = -4; j <= 4; j++) for (let i = -8; i <= 8; i++) {
      const vx = x + i, vy = y + j;
      if (vx < 0 || vy < 0 || vx >= w || vy >= h) continue;
      const c = cast[vy * w + vx];
      if (!(c & ON) || c & BED) continue;
      if (i > -5 && i < 5 && j > -3 && j < 3) dark++;
      if (c & LEAFY) leaves++;
    }
    const sun = dark >= 45 ? clamp((leaves / 153 - .7) * 4) * sunny(env) : 0;
    if (sun > 0) return Lit.Leafy | Math.round(sun * 255) << 8;
    const cloud = this.cloudAt(wx, wy + 1);
    return dark ? Lit.Figure | Math.round(Math.max(dark / 45 * 255, cloud * .55)) << 8 : Math.round(cloud) << 8;
  }

  /** A thing's picture turned over in the water at its foot, broken up by the waves. */
  mirror(th: Thing, t: number): void {
    const s = typeof th.s === 'function' ? th.s(t) : th.s, { w, h, out, z, fine: F } = this;
    this.at(th.x, th.y);
    const x0 = this.qx - s.ax, y0 = this.qy + 1, wobble = swell.to(t), gaps = torn.to(t), down = this.rest & (31 << 5), right = this.rest << 27 >> 27;
    if (x0 > w + 2 || x0 + s.w < -2 || y0 >= h || y0 + s.ay < 0) return;
    leanOf(th, s, t);
    const { root, top } = leant;
    for (let k = 0; k < s.ay; k++) {
      const vy = y0 + k;
      if (vy < 0 || vy >= h) continue;
      const j = s.ay - k, wave = wobble[((vy + this.cy) & 255) * 256 + ((x0 + this.cx) & 255)], off = right + Math.round((clamp((wave - 125) / 26, -1, 1) + (root + (top - root) * k / s.ay) * bentAt(th, s, j)) * F), lean = Math.round(off / F), rest = down | ((off - lean * F) & 31);
      if (rest) this.moved[vy] = 1;
      for (let i = 0; i < s.w; i++) {
        const c = s.px[j * s.w + i], vx = x0 + i + lean;
        if (!c || vx < 0 || vx >= w) continue;
        const q = vy * w + vx;
        if (z[q] === 0) continue;
        if (gaps[((vy + this.cy) * 2 & 255) * 256 + ((vx + this.cx) & 255)] > 176) continue;
        // Half the water's colour, half the thing's: a clean step, the same all over.
        out[q] = (((out[q] & 0xfefefe) >>> 1) + ((c & 0xfefefe) >>> 1) | 0xff000000) >>> 0;
        if (rest) this.push[q] = ++this.low << 10 | rest;
      }
    }
  }

  /** Stands a thing at its foot, in the light `light` (`litAt`). */
  stand(th: Thing, t: number, light: number): void {
    const s = typeof th.s === 'function' ? th.s(t) : th.s, { w, h, fine: F, out, shade, tone: tones, push: pushes, moved } = this, lift = th.lift ?? 0;
    this.at(th.rides ? th.x + seaAt(th.x, th.y, t) * th.rides : th.x, th.y - lift - (th.rocks ? .5 + .5 * Math.sin(t * 1.9 + th.x) : 0));
    const x0 = this.qx - s.ax, y0 = this.qy - s.ay, down = this.rest & (31 << 5), right = this.rest << 27 >> 27, dips = th.sunk;
    if (x0 - 4 > w || x0 + s.w + 4 < 0 || y0 > h || y0 + s.h < 0) return;
    const halo = haloOf(s);
    if (halo) this.halo(th.x, th.y - lift - s.ay + s.h / 2, halo);
    leanOf(th, s, t);
    const { root, top } = leant, sways = root !== 0 || top !== 0;
    const veil = this.fog.on && !s.flat && th.wade !== 0 ? this.fog.veil : null, wade = veil ? th.wade ?? wadeOf(s).up : 0, below = veil && th.wade === undefined && !th.mirror ? wadeOf(s).below : 0;
    // Under a tree the spots of sun run over them as they do over the ground.
    const kind = light & 255, leafy = kind === Lit.Leafy, much = light >> 8, mark = kind | Lit.Raised, spun = Math.round(th.y);
    // What stands in the water goes on a little below its foot, and the mist hides that too.
    const sunk = th.mirror ? -9 : 0, ends = endsOf(s), px = s.px, rank = ++this.high << 10;
    for (let j = Math.max(0, -y0), to = Math.min(s.h, h - y0); j < to; j++) {
      const vy = y0 + j, high = s.ay + below - j + lift, row = vy * w, off = sways ? right + Math.round((root + (top - root) * (s.ay - j) / s.ay) * bentAt(th, s, j) * F) : right;
      // The whole pixels of its lean are drawn here; what is left over is the last pass's.
      const lean = off ? Math.round(off / F) : 0, rest = down | ((off - lean * F) & 31), mine = rank | rest;
      if (rest) moved[vy] = 1;
      const from = x0 + lean, i0 = Math.max(ends[j * 2], -from), i1 = Math.min(ends[j * 2 + 1], w - 1 - from), base = j * s.w;
      // Nearly every row of nearly everything has nothing special about it, and is only copied.
      if (!leafy && !(veil && high < wade && high >= sunk) && !dips) {
        for (let i = i0, o = row + from + i0; i <= i1; i++, o++) { const c = px[base + i]; if (c) { out[o] = c; shade[o] = mark; tones[o] = much; pushes[o] = mine; } }
        continue;
      }
      for (let i = i0, o = row + from + i0; i <= i1; i++, o++) {
        let c = px[base + i];
        if (!c || dips?.(i, j)) continue;
        const vx = from + i;
        // Its foot is in the mist: up to the shin in a thick bank, along a ragged edge.
        if (veil && high < wade && high >= sunk && veil[o] > 20) {
          const over = ((veil[o] + WISPS[(vx + this.cx) >> 1 & 15]) * wade >> 3) - high * 16;
          if (over >= 16) continue;
          if (over > 0) c = blend(c, out[o], over);
        }
        out[o] = c; shade[o] = mark; pushes[o] = mine;
        tones[o] = leafy ? this.sun[((vy + this.cy) * 2 - spun & DM) * DAPPLE + (vx + this.cx & DM)] * much >> 8 : much;
      }
    }
  }

  /** One pixel on the water, in whatever shade lies there; nothing on land. */
  foam(wx: number, wy: number, c: Color): void {
    this.at(wx, wy);
    const { qx, qy, rest } = this;
    if (qx < 0 || qy < 0 || qx >= this.w || qy >= this.h) return;
    const i = qy * this.w + qx;
    if (this.z[i] === 0) return;
    this.out[i] = c;
    this.push[i] = ++this.low << 10 | rest;
    if (rest) this.moved[qy] = 1;
    // What lies on the water is over a shadow on the bed, not in it.
    if (this.cast[i] & BED) this.shade[i] = Lit.Free;
  }
  /** Foam worrying at the foot of a rock in the sea: a ragged white collar along its lower edge, coming and going with the swell. */
  collar(th: Thing, t: number, env: Env): void {
    if (typeof th.s === 'function') return;
    const s = th.s, { w, h, out, z } = this, x0 = Math.round(th.x) - s.ax - this.cx, y0 = Math.round(th.y) - s.ay - this.cy;
    if (x0 >= w || x0 + s.w < 0 || y0 >= h || y0 + s.h + 4 < 0) return;
    let low = lows.get(s);
    if (!low) {
      lows.set(s, (low = new Int16Array(s.w).fill(-1)));
      for (let i = 0; i < s.w; i++) for (let j = s.h - 1; j >= 0; j--) if (s.px[j * s.w + i]) { low[i] = j; break; }
    }
    const swell = .5 + .5 * Math.sin(t * 1.25 + th.x * .7);
    for (let i = -3; i < s.w + 3; i++) {
      const at = low[Math.max(0, Math.min(s.w - 1, i))], vx = x0 + i;
      if (at < s.h * .45 || vx < 0 || vx >= w) continue;
      // Each column has a beat of its own, or every rock's foam would change at once.
      const beat = Math.floor(t * 4 + late[(vx + this.cx) & 255]);
      const out3 = i < 0 ? -i : i >= s.w ? i - s.w + 1 : 0, rough = waves[((beat + 30) & 255) * 256 + ((i * 5 + Math.round(th.x)) & 255)] / 255, deep = Math.round((1.2 + swell * 2.2) * (.35 + rough) + env.rain) - out3;
      for (let j = -1; j <= deep; j++) {
        const vy = y0 + at + 1 + j - (out3 ? 2 : 0);
        if (vy < 0 || vy >= h) continue;
        const k = vy * w + vx;
        if (z[k] === 0) continue;
        // A hole here and there, more of them further out.
        if (j > 0 && grain[((vy + this.cy) & 255) * 256 + ((vx + this.cx + (beat >> 1) * 7) & 255)] > 226 - j * 34) continue;
        out[k] = j < 1 ? P.foam[2] : j < 3 ? P.foam[1] : P.foam[0];
      }
    }
  }
  wet(wx: number, wy: number): boolean {
    const vx = Math.round(wx) - this.cx, vy = Math.round(wy) - this.cy;
    return vx >= 0 && vy >= 0 && vx < this.w && vy < this.h && this.z[vy * this.w + vx] > 0;
  }

  /** The lamps' light, and the picture done: at the size of its art, in `out`, or left for the page's last pass. */
  light(env: Env, lamps: readonly Lamp[], t: number): void {
    this.env = env;
    const { w, h, lamps: L } = this;
    L.fill(0);
    if (env.lamp > 0) for (const lamp of lamps) {
      const p = poolOf(lamp.r), by = breathOf(lamp, t) * 256 * (lamp.k ?? 1) | 0, gx = lamp.x - this.cx - p.lx, gy = lamp.y - this.cy - p.ly, x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0;
      const from = Math.max(0, -x0), to = Math.min(p.w, w - x0);
      if (from >= to) continue;
      for (let j = Math.max(0, -y0); j < Math.min(p.h, h - y0); j++) for (let i = from, k = j * p.w + from, at = (y0 + j) * w + x0 + from; i < to; i++, k++, at++) {
        // One that moves is between two pixels, and so is its light.
        const near = (u || v ? (p.px[k] * (1 - u) + (p.px[k - 1] || 0) * u) * (1 - v) + ((p.px[k - p.w] || 0) * (1 - u) + (p.px[k - p.w - 1] || 0) * u) * v : p.px[k]) * by >> 8;
        if (near > L[at]) L[at] = near > 255 ? 255 : near;
      }
    }
    if (env.dark > 0) this.shine.done(t, env.dark);
    this.beam = beamAt(t, env, this.cx, this.cy, w, h);
    if (this.fine === 1) finish(this);
  }
}
