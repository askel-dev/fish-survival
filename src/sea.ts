import { hex, mix, type RGB } from './color';
import { TAU, clamp, hash, lerp } from './grid';
import { FIRST, LEVELS, RISES } from './glow';
import { envKey, type Env } from './light';
import { HOME, POND, openSea, soft, streamAt } from './map';
import { P } from './palette';
import { rgbOf, type Color } from './kit';
import { Slid, late } from './slid';

/*
 * The sea, seen down through. Everything in it (the bed, weed, fish) is painted first in its daylight colours with how
 * deep it lies; here each pixel is seen through that much water, in clear steps from turquoise to navy, a pixel to
 * either side as the surface bends it, with the light's net dancing over the shallows and the crests catching the sky's
 * colour. Swell comes in along the coast in broken lines, closer together as it nears, and the last of it runs up the
 * sand and leaves a lace of foam that breaks up as the water draws back. By night the moon lays a path on it.
 *
 * A pixel's alpha says how it takes the light afterwards (light.ts): 255 is lit by the hour, 254 glows by itself, 253
 * shines by itself unless it lies in the shade (the moon's glitter, stirred water).
 */

const STEPS = 16;
/** Trough, still, crest, the light's net, the pale film on a swell, and the bed in the shadow of foam. */
const TONES = 6;
const enum Tone { Trough = 0, Still = 1, Crest = 2, Net = 3, Film = 4, Under = 5 }

/** Tiling textures: rolling noise for the waves, finer for the moon's glitter, the net of light on a sea floor, lace, and grain. */
const N = 256, NM = N - 1;
export const waves = new Uint8Array(N * N);
export const ripples = new Uint8Array(N * N);
export const grain = new Uint8Array(N * N);
/** Big ragged patches of deeper and shallower colour, sampled two pixels to one. */
const patches = new Uint8Array(N * N);
/** Foam's two nets, as how far each spot is from a wall (20 to a pixel): wide cells out at sea, small ones up the sand. */
const wideNet = new Uint8Array(N * N), fineNet = new Uint8Array(N * N);
const net = new Uint8Array(N * N), lace = new Uint8Array(N * N);
{
  const lattice = (p: number, seed: number) => (x: number, y: number) => hash(((x % p) + p) % p + seed * 91, ((y % p) + p) % p + seed * 37);
  /** `lean`: how many of its columns it slants by from the top of the tile to the foot. A whole number, and the row that meets the top again is moved back by it, or the tile shows a straight seam. */
  const octave = (x: number, y: number, px: number, py: number, seed: number, lean = 0) => {
    const at = lattice(Math.max(px, py), seed), fx = x / N * px + y / N * lean, fy = y / N * py, ix = Math.floor(fx), iy = Math.floor(fy);
    const u = fx - ix, v = fy - iy, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const c = (i: number, j: number) => at((((ix + i - (iy + j >= py ? lean : 0)) % px) + px) % px, (iy + j) % py);
    return lerp(lerp(c(0, 0), c(1, 0), su), lerp(c(0, 1), c(1, 1), su), sv);
  };
  // Wide, shallow waves: about three times as long as they are high. The glitter is finer, and flatter still.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = octave(x, y, 10, 30, 1, 5) * .5 + octave(x, y, 20, 56, 2) * .32 + octave(x, y, 34, 84, 3, -8) * .18;
    waves[y * N + x] = clamp((n - .5) * 1.9 + .5) * 255;
    ripples[y * N + x] = clamp((octave(x, y, 22, 86, 4) * .6 + octave(x, y, 46, 128, 5) * .4 - .5) * 1.7 + .5) * 255;
    grain[y * N + x] = hash(x + 911, y + 377) * 256;
    patches[y * N + x] = clamp((octave(x, y, 7, 13, 6) * .62 + octave(x, y, 18, 34, 7) * .26 + octave(x, y, 50, 90, 8) * .12 - .5) * 1.9 + .5) * 255;
  }
  /** How near each spot is to the wall between two cells: 1 on it, 0 `wide` away. `flat` squashes the cells. */
  const cells = (to: Uint8Array, nx: number, ny: number, wide: number, flat: number, seed: number, loose = .7, warp = 0) => {
    const pts: [number, number][] = [], near = loose > .9 ? 3 : 2;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push([(i + .5 + loose * (hash(i + seed, j + 300) - .5)) / nx * N, (j + .5 + loose * (hash(i + 300, j + seed) - .5)) / ny * N]);
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const x = (px + (waves[((py * 2) & NM) * N + px] - 128) / 128 * warp + N) % N, y = (py + (waves[((py + 90) & NM) * N + ((px * 2 + 50) & NM)] - 128) / 128 * warp * .6 + N) % N;
      let a = 1e9, b = 1e9;
      const ci = Math.floor(x / N * nx), cj = Math.floor(y / N * ny);
      for (let j = -near; j <= near; j++) for (let i = -near; i <= near; i++) {
        const p = pts[((cj + j + ny) % ny) * nx + ((ci + i + nx) % nx)];
        let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y);
        dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy) * flat;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      to[py * N + px] = clamp(1 - (b - a) / wide) * 255;
    }
  };
  /**
   * Foam's cells: how far each spot is from the nearest wall, 20 to a pixel. The corners are filled in, so the holes are
   * round, and the whole net sways a little so no row of them lines up.
   */
  const walls = (to: Uint8Array, nx: number, ny: number, flat: number, seed: number) => {
    const pts: [number, number][] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push([(i + (j & 1) * .5 + .5 + .92 * (hash(i + seed, j + 300) - .5)) / nx * N, (j + .5 + .92 * (hash(i + 300, j + seed) - .5)) / ny * N]);
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const x = (px + Math.sin(py / N * TAU * 5) * 2.4 + N) % N, y = (py + Math.sin(px / N * TAU * 4) * 2.2 + Math.sin(px / N * TAU * 11) * .8 + N) % N;
      let a = 1e9, b = 1e9, c = 1e9;
      const cj = Math.floor(y / N * ny), ci = Math.floor(x / N * nx - (cj & 1) * .5);
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const q = pts[((cj + j + ny) % ny) * nx + ((ci + i + nx * 2) % nx)];
        let dx = Math.abs(q[0] - x) % N, dy = Math.abs(q[1] - y) % N;
        dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy) * flat;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < a) { c = b; b = a; a = d; } else if (d < b) { c = b; b = d; } else if (d < c) c = d;
      }
      to[py * N + px] = clamp(((b - a) - Math.max(0, 5 - (c - a)) * .34) / 12.75) * 255;
    }
  };
  walls(wideNet, 17, 26, 1.5, 70);
  walls(fineNet, 28, 44, 1.45, 90);
  cells(net, 13, 13, 7, 1.35, 0);
  cells(lace, 21, 40, 6.6, 1.7, 40, 1.25, 7);
}

/**
 * Broad bands of daylight standing in deep water, leaning the way the sun does, in three clear steps: without them the
 * deep is one flat blue. (Muhi's octopus game lights its sea floor with bands like these; ours sway and break up.)
 * Twice as tall as it is wide: they lean by half a tile in `N` rows, so it takes two to meet itself.
 */
export const beams = new Uint8Array(N * N * 2);
const BM = N * 2 - 1;
for (let y = 0; y < N * 2; y++) for (let x = 0; x < N; x++) {
  const u = ((x + y / 2) / N * 8) % 8, i = Math.floor(u), f = u - i, s = f * f * (3 - 2 * f), at = (k: number, seed: number) => hash(((k % 8) + 8) % 8, seed);
  const along = y / N * 4, j = Math.floor(along), g = along - j, sg = g * g * (3 - 2 * g);
  const wide = lerp(lerp(at(i, 501 + j % 8), at(i + 1, 501 + j % 8), s), lerp(at(i, 501 + (j + 1) % 8), at(i + 1, 501 + (j + 1) % 8), s), sg);
  beams[y * N + x] = clamp((wide - .5) * 1.5 + .5) * 255;
}

/*
 * What of them moves, and how fast. Two of the waves cross, and two of the nets: neither ever repeats itself.
 */
/** The first of the waves, and the one that everything afloat and mirrored goes by. */
export const swell = new Slid(waves, 5.5, 2.2);
const crossing = new Slid(waves, -3.4, -1.5, 57, 97), netA = new Slid(net, 4.2, 2.6), netB = new Slid(net, -3.1, -3.7, 71, 131), shoals = new Slid(patches, .9, .4);
const beamsA = new Slid(beams, 1.05, .45), beamsB = new Slid(beams, -2.1, -.45, 150);
/** The lines of the swell: how they waver, and where they are broken. */
const waver = new Slid(waves, .225, .525), broken = new Slid(waves, 1.7, 0, 0, 40);
/** Old foam: where it is let lie, and its holes. */
const patchy = new Slid(waves, .425, -.55, 20, 60), holes = new Slid(lace, 2.5, 1);
const glitterA = new Slid(ripples, 4, 1.5), glitterB = new Slid(ripples, -2.6, -1.9, 0, 31);
const pondA = new Slid(waves, 1.6, .8), pondB = new Slid(waves, 0, -1.6, 90), pondRim = new Slid(waves, .4, 0);
const stirA = new Slid(ripples, 7, 2.6), stirB = new Slid(waves, -7, -2.6), glassA = new Slid(ripples, 5, 2), glassB = new Slid(waves, 3, -3);

/** The rank of what the water draws on its skin (`View.push`): over all that swims, under whatever is put on the water afterwards. */
export const SKIN = 1 << 19;

/** How the red, green and blue of what lies under a step's water fade: red first. */
const through = (k: number): [number, number, number] => [Math.exp(-k * .42) * .86, Math.exp(-k * .235) * .95, Math.exp(-k * .2) * .97];
/** What the low sun makes of the water by its depth: gold over the sand, then green, blue and violet. */
const LOW: readonly RGB[] = ['#f7c06a', '#f2c76c', '#c9c678', '#7fc394', '#4bb0a4', '#3a97ac', '#3a80b2', '#416cb0', '#4a5cac', '#4d4ea2', '#4a4394', '#433a86', '#3b3278', '#352c6c', '#2f2762', '#2b2359'].map(hex);

/** The pond from its bank inward: green under the reeds, a lighter blue in the middle, so its koi show. */
const PONDS: readonly RGB[] = ['#3a7a62', '#2f8a7c', '#2f97a0', '#3fa6bd', '#58b6d0'].map(hex);

export class SeaTables {
  /** [step × TONES + tone] × 768. */
  readonly t = new Uint8Array(STEPS * TONES * 768);
  /** The pond's: [band × 3 + trough, still or crest] × 768, and the same again for what swims just under its skin. */
  readonly pond = new Uint8Array(PONDS.length * 6 * 768);
  glint = 0;
  private was = '';
  set(env: Env): void {
    const key = envKey(env);
    if (key === this.was) return;
    this.was = key;
    this.glint = ((254 << 24) | (env.glint[2] << 16) | (env.glint[1] << 8) | env.glint[0]) >>> 0;
    const ramp = P.sea.map(rgbOf), last = ramp.length - 1, at = (f: number) => mix(ramp[Math.floor(f)], ramp[Math.min(last, Math.floor(f) + 1)], f % 1);
    const { night, low, rain, sheen } = env;
    PONDS.forEach((c, band) => {
      for (let tone = 0; tone < 6; tone++) {
        const wave = tone % 3, body = wave === 0 ? mix(c, hex('#1f5f78'), .22 + night * .2) : wave === 2 ? mix(mix(c, hex('#c8f4e8'), .2), sheen, env.sheenBy * .35) : c;
        const keep = tone > 2 ? .86 : [.6, .46, .36, .3, .27][band];
        for (let q = 0; q < 3; q++) for (let v = 0; v < 256; v++) this.pond[(band * 6 + tone) * 768 + q * 256 + v] = clamp(v * keep + body[q] * (1 - keep), 0, 255);
      }
    });
    for (let k = 0; k < STEPS; k++) {
      const f = k / (STEPS - 1) * last, tint = (c: RGB, by = 1) => mix(c, LOW[k], low * .42 * by);
      // After dark the troughs fall away further, and the shallows keep a breath of their turquoise.
      const teal = (c: RGB) => mix(c, ramp[2], night * .3 * clamp(1 - k / 6));
      const body = teal(tint(at(f))), light = teal(tint(at(Math.max(0, f - 1.05)))), dark = teal(tint(at(Math.min(last, f + .55 + night * .8 + rain * .3)), .8));
      const T = through(k);
      T[0] *= 1 - night * .34; T[1] *= 1 - night * .06;
      for (let tone = 0; tone < TONES; tone++) {
        const water: RGB = tone === Tone.Trough ? dark : tone === Tone.Still ? body : tone === Tone.Crest ? mix(light, sheen, env.sheenBy * .55)
          : tone === Tone.Net ? mix(light, hex('#f4fff0'), .3) : tone === Tone.Film ? mix(light, mix(hex('#eafff4'), sheen, .35), .34 + night * .06) : mix(dark, hex('#3d4a9a'), .5);
        const bed = tone === Tone.Trough ? .92 : tone === Tone.Still ? 1 : tone === Tone.Crest ? 1.02 : tone === Tone.Net ? 1.18 : tone === Tone.Film ? 1.06 : .66;
        for (let c = 0; c < 3; c++) {
          // The hour's light goes over this afterwards (light.ts), so water that takes it otherwise is made up for here.
          const keep = tone === Tone.Crest ? T[c] * .72 : tone === Tone.Film ? T[c] * .66 : tone === Tone.Under ? T[c] * .8 : T[c];
          const own = tone === Tone.Crest ? 1 : lerp(1, env.water[c] / Math.max(1, env.hi[c]), Math.min(1, (k + 1) / 5));
          for (let v = 0; v < 256; v++) this.t[(k * TONES + tone) * 768 + c * 256 + v] = clamp((v * bed * keep + water[c] * (1 - keep)) * own, 0, 255);
        }
      }
    }
  }
}

const foam = P.foam;
const packRgb = (c: RGB, a: number): Color => ((a << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])) >>> 0;
const rgbPack = (s: string): Color => { const [r, g, b] = hex(s); return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0; };
const shine = (s: string): Color => { const [r, g, b] = hex(s); return ((253 << 24) | (b << 16) | (g << 8) | r) >>> 0; };
/** The moon as it lies in the pond: its halo, its rim and its face. */
const MOON = ['#3f68b4', '#86aae6', '#f6f2e2'].map(shine);
/**
 * Moonlight on the sea is a tint, not a paint: the water a step or two paler, so the bed and the fish still show through
 * it, and the hour's light goes over it as over any water. Only its few sparks shine by themselves.
 */
const SPARK_AT = 720, MOONLIT = hex('#bfe0ff'), MOON_SPARK = shine('#9fb3e6');
/** `c` part of the way to `to`, `k` in 256ths, its alpha kept. */
const tint = (c: Color, to: RGB, k: number): Color => {
  const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
  return ((c & 0xff000000) | (b + ((to[2] - b) * k >> 8)) << 16 | (g + ((to[1] - g) * k >> 8)) << 8 | (r + ((to[0] - r) * k >> 8))) >>> 0;
};

/** Something that shines by itself under the water (glow.ts): its own colour comes up through what the water `v` makes of it, less from further `down`: `rise`, in 256ths by the depth. */
const risen = (v: Color, own: Color, down: number): Color => {
  const k = rise[down], q = 256 - k;
  return ((((v & 0xff00ff) * q + (own & 0xff00ff) * k) >>> 8 & 0xff00ff) | (((v & 0xff00) * q + (own & 0xff00) * k) >>> 8 & 0xff00) | DIM + (((own >>> 24) - DIM) * RISES[down] | 0) << 24) >>> 0;
};
const rise = new Uint8Array(256), DIM = FIRST;

/** How far the swell has come in `shore` pixels from the land: whole numbers are its lines, closer together near the sand. */
const NEAR = 92, swellAt = new Float32Array(101), swellWide = new Float32Array(101), swellGap = new Uint8Array(101);
for (let s = 0; s <= 100; s++) {
  swellAt[s] = .62 * Math.sqrt(s);
  const apart = 2 * Math.sqrt(Math.max(1, s)) / .62;
  swellWide[s] = (s < 34 ? 2 : 1.35) / apart;
  swellGap[s] = Math.min(255, 104 + s * .72);
}
/** The cove is sheltered: its water hardly moves. */
const COVE_X = 1490, COVE_Y = 792;

/** The columns of the second wave texture, drawn a little larger than the first so the two never repeat together. */
let across = new Int32Array(0), foamed = new Uint8Array(0);

const enum Surf { None = 0, White = 1, Pale = 2, Dim = 3, Thin = 4, Clear = 5, Wet = 6, Shade = 7, Drop = 8 }
const FOAM = [0, foam[2], foam[1], foam[0]];
/** The lip's own shadow on the sand: this much of violet blue, packed, over the rest of the sand. */
const LIP_SHADE = rgbPack('#5c6cba');

/*
 * One wave's life, by its age: it comes in from `OUT` pixels off, runs up as far as it will by RUN, and slides back until
 * GONE, when the next one has already covered most of it. For each age: how far of the way up its front is, and how
 * thick the walls of its foam are.
 */
const AGES = 128, RUN = .4, GONE = 1.5, OUT = 17;
const upAt = new Float32Array(AGES * 2), thickAt = new Int16Array(AGES * 2);
for (let k = 0; k < AGES * 2; k++) {
  const a = k / AGES, u = Math.min(1, a / RUN), back = Math.max(0, (a - RUN) / (GONE - RUN));
  upAt[k] = a < RUN ? 1 - (1 - u) ** 2.2 : 1 - .72 * Math.min(1, back) ** 1.5;
  thickAt[k] = 34 - back * 40;
}
let surfT = 0;
/**
 * How far along each stretch of shore is with its wave: the wave texture eight times as large, two pixels to one, and
 * blended, or a wave coming in stands further up in one column than in the next, cut straight.
 */
const AN = 1024, ALONG = new Uint8Array(AN * AN);
for (let y = 0; y < AN; y++) {
  const j = y >> 2, v = (y & 3) / 4, r0 = j * N, r1 = ((j + 1) & NM) * N;
  for (let x = 0; x < AN; x++) {
    const i = x >> 2, i1 = (i + 1) & NM, u = (x & 3) / 4;
    ALONG[y * AN + x] = (waves[r0 + i] * (1 - u) + waves[r0 + i1] * u) * (1 - v) + (waves[r1 + i] * (1 - u) + waves[r1 + i1] * u) * v;
  }
}
/** How far a coast lets its waves run: all the way on the open sand, less in the cove, little against the northern rock. */
function roomAt(wx: number, wy: number): number {
  const dx = (wx - COVE_X) * .8, dy = wy - COVE_Y, cove = (30000 - dx * dx - dy * dy) * .0001;
  let room = 1 - (cove <= 0 ? 0 : cove >= 1 ? .26 : cove * .26);
  if (wy < 690 && wx > 420 && wx < 1570) room -= .48 * Math.min(1, (690 - wy) * .018, (wx - 420) * .02, (1570 - wx) * .02);
  const bx = wx - BROOK_X, by = wy - BROOK_Y;
  if (bx >= 0 && by >= 0 && bx < BROOK_N && by < BROOK_N) { const left = calm[by * BROOK_N + bx]; room *= left < 22 ? 0 : left / 64; }
  return room;
}
/**
 * What the breaking waves do `d` pixels up the sand from the water's edge (negative: out in the water). Each is a sheet
 * of foam cells with a solid lip, small cells behind it and wide ones further out, that runs up in tongues; its walls
 * thin to threads as it slides back, and the sand it leaves is dark until the next.
 */
function surf(wx: number, wy: number, d: number): Surf {
  const room = roomAt(wx, wy);
  if (room <= 0) return Surf.None;
  const along = ALONG[((wy >> 1) & AN - 1) * AN + ((wx >> 1) & AN - 1)], tongue = waves[((wy >> 1) + 33 & NM) * N + ((wx * 3 >> 2) & NM)], rag = waves[(wy & NM) * N + (wx & NM)];
  const p = surfT + along * .0046 + wx * .0013, turn = Math.floor(p), age = (p - turn) * AGES | 0;
  const edge = (tongue - 128) * .082 + (rag - 128) * .016, reach = (8 + along * .026) * room, from = -OUT * room;
  // The newest wave first; where it hasn't come yet, the one before it is still sliding back.
  let k = age, wave = turn, front = from + (reach - from) * upAt[k] + edge;
  const shaded = d > front && d < front + 2.3 && age > AGES * .2;
  if (d > front) { k = age + AGES; wave = turn - 1; front = from + (reach - from) * upAt[k] + edge; }
  const behind = front - d;
  if (behind < 0) return shaded ? Surf.Shade : d < reach + edge ? Surf.Wet : Surf.None;
  const thick = thickAt[k];
  if (behind < (k < AGES * .5 ? 2.6 : 1.5) && (thick > 14 || rag > 150 - thick)) return k < AGES * .7 ? Surf.White : Surf.Pale;
  const width = 25 * room + (tongue - 128) * .07;
  if (behind >= width) return behind < width + 1.5 + (rag >> 6) && k < AGES ? Surf.Drop : Surf.None;
  // The foam lies on the water, so it goes up and back with it, whole.
  const x = wx + wave * 91, y = wy + wave * 37 + (upAt[k] * 15 | 0), small = behind < width * .44 + (rag - 128) * .02;
  const wall = (small ? fineNet : wideNet)[(y & NM) * N + (x & NM)], out = behind > width - 2 ? 22 : 0, most = thick + out + ((tongue + along >> 1) - 128 >> 2) - (small ? 4 : 0);
  if (wall < most) return k > AGES * .95 ? Surf.Dim : wall < most - 20 && k < AGES * .7 ? Surf.White : Surf.Pale;
  return small ? Surf.Thin : Surf.Clear;
}
/** Sand with the lip's shade on it: a quarter of it is left. */
const lipShade = (c: number): number => ((c >>> 2) & 0x3f3f3f) + ((LIP_SHADE >>> 1) & 0x7f7f7f) + ((LIP_SHADE >>> 2) & 0x3f3f3f) | 0xff000000;

/**
 * The brook from the grotto to the lagoon: it runs, so no wave breaks along it, and those either side of its mouth get
 * smaller the nearer they are to it. How much of a wave is left at each spot round it, of 64.
 */
const BROOK_X = 1420, BROOK_Y = 640, BROOK_N = 110, calm = new Uint8Array(BROOK_N * BROOK_N);
for (let y = 0; y < BROOK_N; y++) for (let x = 0; x < BROOK_N; x++) {
  // Open water past its mouth is the lagoon's again.
  const mouth = clamp((x + BROOK_X - 1484) / 22), near = streamAt(x + BROOK_X, y + BROOK_Y) + (waves[((y * 2) & NM) * N + ((x * 3) & NM)] - 128) * .03;
  calm[y * BROOK_N + x] = 64 * Math.max(mouth, clamp((near - 2) / 26));
}
const POND_RIM = rgbPack('#c4e6cf');
/** Where the moon lies in the pond, and how big. */
const MOON_X = POND.x + 13, MOON_Y = POND.y - 7, MOON_R = 8.4;
/** A pixel of the pond: still water, so no surf and no foam, only slow bands from the bank in, and a thin broken line along its edge. */
function pondPixel(under: number, depth: number, inside: number, edge: boolean, wx: number, wy: number, t: number, tables: SeaTables, moon: number): number {
  const a = pondA.px[(wy & NM) * N + (wx & NM)], b = pondB.px[(wy * 2 & NM) * N + (wx & NM)];
  if (edge && pondRim.px[(wy * 3 & NM) * N + (wx * 2 & NM)] > 104) return POND_RIM;
  if (moon > .1) {
    // The moon itself lies in it, sliced by whatever ripple passes.
    const dy = (wy - MOON_Y) * 1.25, on = Math.floor(t * 9), line = ((wy * 3) & NM) * N, cut = lerp(ripples[line + (on & NM)], ripples[line + (on + 1 & NM)], t * 9 - on), slide = clamp((cut - 128) / 24, -1, 2), dx = wx - MOON_X - slide, d = dx * dx + dy * dy;
    if (d < MOON_R * MOON_R && depth > 9) { if (cut < 196) return d > 46 ? MOON[1] : dx < -1 && dy < 2 && dx * dx + dy * dy > 9 && dx > -5 && dy > -4 ? MOON[1] : MOON[2]; }
    else if (d < 260 && a + b > 344 && (wy & 1)) return MOON[0];
  }
  const in2 = inside + (a - 128) * .024, band = in2 < 2.5 ? 0 : in2 < 7 ? 1 : in2 < 13 ? 2 : in2 < 20 ? 3 : 4;
  const tone = (a + b > 338 ? 2 : a + b < 176 ? 0 : 1) + (depth < 10 && inside > 1 ? 3 : 0), at = (band * 6 + tone) * 768, T = tables.pond;
  return (T[at + (under & 255)] | T[at + 256 + ((under >> 8) & 255)] << 8 | T[at + 512 + ((under >> 16) & 255)] << 16 | 0xff000000) >>> 0;
}

/**
 * How much of the bands of light and the big patches is missing out on the open sea, for every 16 pixels of it: none
 * here, most of it a screen further on. The deep is in turn lively and plain, and the tiles above, which meet themselves
 * every 512 pixels, are never seen to: what is there instead lies in the ground (`depthAt`). The island's waters have all of it.
 */
const DN = 64, dimmed = new Int16Array(DN * DN), dimmedAt = new Int32Array(DN * DN).fill(1 << 30);
let dims = new Int16Array(0);
/** Works out one of the 16-pixel cells, if it isn't there, and gives what is missing in it. */
function dimCell(cx: number, cy: number): number {
  const at = (cy & DN - 1) * DN + (cx & DN - 1), key = cy * 32768 + cx;
  if (dimmedAt[at] !== key) { const x = cx * 16 + 8, y = cy * 16 + 8, out = openSea(x, y); dimmedAt[at] = key; dimmed[at] = out && out * clamp(soft(x, y, 560, 41) * 170 + 5, 48, 110); }
  return dimmed[at];
}
/** Fills them in for the row of the world `wy`, every four pixels from `x4` on, each between the four cells about it: or the cells' corners would show in the water. */
function dimRow(x4: number, wy: number, n: number): void {
  const cy = wy - 8 >> 4, v = wy - 8 & 15, home = wy >= HOME.y0 && wy < HOME.y1;
  let was = 1 << 30, a = 0, b = 0, c = 0, d = 0;
  for (let q = 0; q < n; q++) {
    const px = (x4 + q) * 4 - 6, cx = px >> 4, u = px & 15;
    if (cx !== was) { was = cx; a = dimCell(cx, cy); b = dimCell(cx + 1, cy); c = dimCell(cx, cy + 1); d = dimCell(cx + 1, cy + 1); }
    // The island's own waters have nothing missing, up to their very edge.
    dims[q] = !(a | b | c | d) || (home && px + 6 >= HOME.x0 && px + 6 < HOME.x1) ? 0 : (a * (16 - u) + b * u) * (16 - v) + (c * (16 - u) + d * u) * v >> 8;
  }
}

/**
 * The water over a view `w` × `h` whose top left is world pixel (camX, camY): from the bed `c` with what is in it, its
 * depths `z` (0: land) and distances from the shore `s`, into `o`. Land is copied as it is, wet where a wave has been.
 * `push` marks what swims (view.ts), which the water leaves straight. */
export function paintSea(o: Uint32Array, c: Uint32Array, z: Uint8Array, s: Int8Array, push: Int32Array, w: number, h: number, camX: number, camY: number, t: number, tables: SeaTables, env: Env): void {
  const { dark } = env, T = tables.t, glint = tables.glint, noon = 1 - env.night, netMin = 200 + env.rain * 60 + env.night * 30, wet = env.rain;
  const W1 = swell.to(t), W2 = crossing.to(t), N1 = netA.to(t), N2 = netB.to(t), PATCH = shoals.to(t), B1 = beamsA.to(t), B2 = beamsB.to(t), WAVER = waver.to(t), BROKEN = broken.to(t), PATCHY = patchy.to(t), HOLES = holes.to(t);
  const crest = 366 - env.sheenBy * 34 * noon, sun = 1 - env.rain * .7, glintMin = 402 + env.night * 30 + dark * 34 + wet * 40, loose = 214 - wet * 40, rolling = t * .15, pock = wet > .15 ? 255 - wet * 2.4 : 999;
  surfT = t * .15;
  // Alphas under this are things that shine through the water; by day none are.
  const living = dark > 0 ? FIRST + LEVELS : 0;
  if (living) for (let d = 0; d < 256; d++) rise[d] = 225 * RISES[d] * dark;
  // The lip is white; at dawn whiter than the hour would have it.
  const thin = (3 * TONES + Tone.Still) * 768, clear = Tone.Still * 768, shoal = (2 * TONES + Tone.Still) * 768, drop = (3 * TONES + Tone.Trough) * 768, dawn = clamp(1 - Math.abs(env.hour - 6.3) / 1.6) * (1 - env.night) * (1 - env.rain);
  const lip = dawn > .1 ? packRgb(mix(env.hi, hex('#fffaf4'), .3 + dawn * .5), 253) : foam[2];
  if (across.length < w) across = new Int32Array(w);
  if (foamed.length < w * h) foamed = new Uint8Array(w * h);
  const dim0 = camX >> 2, dimN = (camX + w >> 2) - dim0 + 1;
  if (dims.length < dimN) dims = new Int16Array(dimN);
  for (let x = 0; x < w; x++) across[x] = ((x + camX) * 201 >> 8) & NM;
  // The moon's glade: one long soft patch of paler crests that keeps its place in the view, as moonlight does, and thins out on every side.
  const moon = env.moon * 150, half = Math.max(52, w * .17), slope = .2, moonX = env.moonX * w + h * slope * .5, moonY = h * .42, tall = h * .62;
  const G1 = moon > 8 ? glitterA.to(t) : glitterA.px, G2 = moon > 8 ? glitterB.to(t) : glitterB.px;
  if (camX < POND.x + POND.rx + 18 && camX + w > POND.x - POND.rx - 18 && camY < POND.y + POND.ry + 14 && camY + h > POND.y - POND.ry - 14) { pondA.to(t); pondB.to(t); pondRim.to(t); }
  for (let y = 0; y < h; y++) {
    const wy = y + camY, row = y * w;
    if (y === 0 || !(wy & 3)) dimRow(dim0, wy & ~3, dimN);
    const r1 = (wy & NM) * N, r2 = ((wy * 211 >> 8) & NM) * N, r3 = (wy >> 1 & NM) * N, r4 = (wy >> 1 & BM) * N, r5 = (wy >> 2 & NM) * N;
    // The glints and the rain's pocks go by a beat, each row by its own.
    const twinkle = Math.floor(t * 5 + late[wy & NM]) * 3, beat = Math.floor(t * 9 + late[wy & NM]);
    const m1 = (wy * 3 >> 1 & NM) * N, m2 = ((wy * 325 >> 8) & NM) * N, mx = moonX - y * slope, my = 1 - ((y - moonY) / tall) ** 2;
    const pondRow = wy > POND.y - POND.ry - 14 && wy < POND.y + POND.ry + 14, pond0 = POND.x - POND.rx - 18 - camX, pond1 = POND.x + POND.rx + 18 - camX;
    for (let x = 0; x < w; x++) {
      const i = row + x, wx = x + camX, depth = z[i], shore = s[i];
      foamed[i] = 0;
      if (pondRow && x > pond0 && x < pond1) {
        o[i] = depth === 0 ? c[i] : pondPixel(c[i], depth, shore, (x > 0 && z[i - 1] === 0) || (x < w - 1 && z[i + 1] === 0) || (y > 0 && z[i - w] === 0) || (y < h - 1 && z[i + w] === 0), wx, wy, t, tables, env.moon);
        if (depth && c[i] >>> 24 < living) o[i] = risen(o[i], c[i], depth);
        continue;
      }
      if (depth === 0) {
        if (shore > -19 && shore <= 0) {
          const f = surf(wx, wy, -shore);
          if (f !== Surf.None) {
            if (f <= Surf.Dim) o[i] = f === Surf.White ? lip : FOAM[f];
            else if (f === Surf.Clear) o[i] = (T[clear + (c[i] & 255)] | T[clear + 256 + ((c[i] >> 8) & 255)] << 8 | T[clear + 512 + ((c[i] >> 16) & 255)] << 16 | 0xff000000) >>> 0;
            else if (f === Surf.Thin) o[i] = (T[thin + (c[i] & 255)] | T[thin + 256 + ((c[i] >> 8) & 255)] << 8 | T[thin + 512 + ((c[i] >> 16) & 255)] << 16 | 0xff000000) >>> 0;
            else if (f === Surf.Drop) o[i] = c[i];
            else if (f === Surf.Shade) o[i] = lipShade(c[i]) >>> 0;
            else o[i] = ((((c[i] >>> 2) & 0x3f3f3f) * 3) | 0xff000000) >>> 0;
            continue;
          }
        }
        o[i] = c[i];
        continue;
      }
      if (shore < 44 && shore > -50) {
        // Inside a sheet of foam: its walls, and calm clear water in the holes, greener close behind the lip.
        const f = surf(wx, wy, -shore);
        if (f !== Surf.None && f !== Surf.Wet && f !== Surf.Shade) {
          if (f <= Surf.Dim) { o[i] = f === Surf.White ? lip : FOAM[f]; push[i] = SKIN << 10; }
          else { const u = c[i], at = f === Surf.Thin ? thin : f === Surf.Drop ? drop : depth > 13 ? shoal : clear; o[i] = (T[at + (u & 255)] | T[at + 256 + ((u >> 8) & 255)] << 8 | T[at + 512 + ((u >> 16) & 255)] << 16 | 0xff000000) >>> 0; }
          continue;
        }
      }
      const wave = W1[r1 + (wx & NM)] + W2[r2 + across[x]];
      // The surface bends what is under it a pixel to one side or the other.
      const bend = wave > 300 ? 1 : wave < 208 ? -1 : 0;
      let j = i + bend;
      if (bend && ((x + bend) < 0 || (x + bend) >= w || z[j] === 0 || push[i] || push[j])) j = i;
      const under = c[j], d = z[j], dim = dims[(wx >> 2) - dim0];
      const ragged = PATCH[r3 + (wx >> 1 & NM)] - 128;
      // Deep water: the bands of light, in steps, wider in the image than the waves and a third as fast. The patches fray their edges, or one now and then runs dead straight.
      let lit = 0;
      if (d > 84 && sun > .5) {
        const b = B1[r4 + (wx + ((wave - 255) >> 5) >> 1 & NM)] + (B2[r4 + (wx >> 1 & NM)] >> 2) + (ragged >> 2) - dim;
        lit = b > 232 ? 62 : b > 190 ? 40 : b > 150 ? 20 : 0;
        if (d < 150) lit = lit * (d - 84) >> 7;
        // Off home the floor falls away gently, and where they come up to full strength would be a line round every water.
        else if (d < 170 && dim) lit = lit * (66 + (d - 150) * 3) >> 7;
      }
      // The shallows and the depths lie in big ragged patches, a step or two apart.
      const patch = shore > 12 && d > 10 ? ragged * (d < 60 ? 144 : 224 - dim * 1.6) >> 9 : 0;
      let k = (d - lit - patch + ((wave - 255) >> 4)) >> 4;
      if (k < 0) k = 0; else if (k > 15) k = 15;
      let tone: number = Tone.Still;
      if (wave > crest) tone = Tone.Crest; else if (wave < 168) tone = Tone.Trough;
      if (d < 104) {
        // The net of light is broad and bright on pale sand close in, and gone soon after the shelf.
        const pale = d < 44 && (under & 0xff00) > 0xa000 ? 22 : 0;
        const least = netMin + (d >> 1) - pale;
        if (N1[r1 + (wx & NM)] > least && N2[r1 + (wx & NM)] + 46 > least) tone = Tone.Net;
      }
      if (shore < NEAR && shore > 3) {
        // The swell coming in: broken lines that keep to the coast and waver.
        const u = swellAt[shore] + rolling + WAVER[r5 + (wx >> 2 & NM)] * .0046, f = u - Math.floor(u);
        if (f < swellWide[shore] && BROKEN[r3 + ((wx >> 1) + ((u | 0) * 61) & NM)] > swellGap[shore]) { tone = Tone.Film; if (shore < 30 && k > 0) k--; }
      }
      if (y > 1 && x > 0 && d < 70 && (foamed[i - w * 2 - 1] || foamed[i - w - 1])) { tone = Tone.Under; if (k < 3) k++; }
      const at = (k * TONES + tone) * 768;
      let v = (T[at + (under & 255)] | T[at + 256 + ((under >> 8) & 255)] << 8 | T[at + 512 + ((under >> 16) & 255)] << 16 | (under & 0xff000000)) >>> 0;
      if (under >>> 24 < living) v = risen(v, under, d);
      if (wave > glintMin && (wy & 1) && grain[((wy * 7) & NM) * N + ((wx + twinkle >> 2) & NM)] > 200 - noon * 24) { v = glint; push[i] = SKIN << 10; }
      if (moon > 8) {
        const off = (x - mx) / half, near = my - off * off;
        if (near > 0) {
          const m = G1[m1 + (wx & NM)] + G2[m2 + ((wx * 215 >> 8) & NM)] + (wave >> 1) + near * moon;
          if (m > SPARK_AT && (wy & 1) && d > 60) v = MOON_SPARK;
          else if (m > 562) v = tint(v, MOONLIT, m > 624 ? 112 : 54);
        }
      }
      const px = wx - BROOK_X, py = wy - BROOK_Y;
      if (px >= 0 && py >= 0 && px < BROOK_N && py < BROOK_N && calm[py * BROOK_N + px] < 12) {
        // Running water: short bright strokes, down the way it goes.
        const strand = (wx - wy) * 3 & NM, run = ripples[strand * N + ((wx + wy) - Math.floor(t * 26 + late[strand]) & NM)];
        if (run > 176) v = run > 208 ? foam[1] : foam[0];
      } else if (wave > 306 && shore > 40 && d > 44 && PATCHY[r5 + (wx >> 3 & NM)] > loose) {
        // A clump of old foam, drifting, with holes in it, coming and going as the waves pass under it.
        const f = HOLES[r1 + (wx & NM)] + ((wave - 306) >> 1);
        if (f > 168 + env.night * 60) { v = f > 226 ? foam[1] : foam[0]; foamed[i] = 1; push[i] = SKIN << 10; }
      }
      if (pock < 256 && grain[((wy + beat * 53) & NM) * N + ((wx + beat * 91) & NM)] > pock) v = foam[0];
      o[i] = v;
    }
  }
}

/* ------------------------------------------------------------------ after dark */

/** A light on the water, and how much of it (in 256ths) goes over the sea. */
type Wash = readonly [RGB, number];
/**
 * Lays a light over a pixel of the sea, which shows through it. The water is first taken to what the hour will make of
 * it, and the pixel is finished here: the night's light over it would take its colour away.
 */
const lay = (o: Uint32Array, i: number, [ink, k]: Wash, { lo, hi, bend }: Env): void => {
  const c = o[i], own = c >>> 24 === 255 || c >>> 24 < FIRST + LEVELS, by = k / 256;
  const part = (v: number, q: number): number => { const w = own ? lo[q] + (hi[q] - lo[q]) * (v / 255) ** bend : v; return w + (ink[q] - w) * by; };
  o[i] = packRgb([part(c & 255, 0), part((c >> 8) & 255, 1), part((c >> 16) & 255, 2)], 253);
};
/** A light by how strong it is, 0 to 255: from one ink to the next, with nothing before the first. */
const ramp = (...stops: [at: number, ink: string, k: number][]): Wash[] => Array.from({ length: 256 }, (_, v) => {
  const k = Math.max(1, stops.findIndex(s => s[0] > v)), last = v >= stops[stops.length - 1][0], a = stops[last ? stops.length - 1 : k - 1], b = stops[last ? stops.length - 1 : k], u = last ? 0 : clamp((v - a[0]) / (b[0] - a[0]));
  return [mix(hex(a[1]), hex(b[1]), u), lerp(a[2], b[2], u)] as const;
});
/** Stirred water, from the last faint edge of it to where it was struck. */
const FAINT = 42, STIR = ramp([FAINT, '#1c48bc', 0], [47, '#1c48bc', 104], [88, '#1f5cd2', 118], [92, '#2b80ee', 160], [142, '#3390f4', 172], [146, '#58c0ff', 205], [204, '#6ccfff', 212], [208, '#c8f4ff', 240]), SPARK = shine('#a8e8ff');
let stir = new Uint8Array(0);
/**
 * Sea that shines where something stirs it. The glows run together into one light, and the waves break that up: the
 * crests catch first, and hold it last.
 */
export function paintGlows(o: Uint32Array, z: Uint8Array, w: number, h: number, camX: number, camY: number, t: number, env: Env, glows: readonly { x: number; y: number; r: number; k: number }[]): void {
  const by = clamp((env.night - .3) / .5);
  if (by <= 0 || !glows.length) return;
  if (stir.length !== w * h) stir = new Uint8Array(w * h);
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (const g of glows) {
    const r = g.r * 1.25, gx = g.x - camX, gy = g.y - camY, x0 = Math.max(0, Math.floor(gx - r)), x1 = Math.min(w - 1, Math.ceil(gx + r)), y0 = Math.max(0, Math.floor(gy - r * .72)), y1 = Math.min(h - 1, Math.ceil(gy + r * .72));
    if (x0 > x1 || y0 > y1 || g.k <= 0) continue;
    if (x0 < bx0) bx0 = x0;
    if (x1 > bx1) bx1 = x1;
    if (y0 < by0) by0 = y0;
    if (y1 > by1) by1 = y1;
    const top = Math.min(1, g.k) * by * 215;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x - gx) / r, dy = (y - gy) / (r * .72), d = dx * dx + dy * dy;
      if (d >= 1) continue;
      const i = y * w + x, a = stir[i], v = top * (1 - d) * (1 - d * .4);
      // Together they are hardly brighter than either: a wake is dozens of them, and would pile up into one solid stripe.
      const most = v > a ? v : a;
      stir[i] = most > 178 ? most : Math.min(178, most + (v > a ? a : v) * .06);
    }
  }
  if (bx1 < bx0 || by1 < by0) return;
  const S1 = stirA.to(t), S2 = stirB.to(t);
  for (let y = by0; y <= by1; y++) {
    const wy = y + camY, beat = Math.floor(t * 7 + late[wy & NM]), r1 = (wy & NM) * N, r2 = (wy * 2 & NM) * N, g1 = ((wy + (beat >> 1) * 29) & NM) * N;
    for (let x = bx0; x <= bx1; x++) {
      const i = y * w + x, v = stir[i];
      if (!v) continue;
      stir[i] = 0;
      if (z[i] === 0) continue;
      const wx = x + camX, n = v + (S1[r1 + (wx & NM)] - 128) * .95 + (S2[r2 + (wx * 2 & NM)] - 128) * .36;
      if (n <= 48 && v > 12 && grain[g1 + ((wx + beat * 7) & NM)] > 252) o[i] = SPARK;
      else if (n > FAINT) lay(o, i, STIR[n > 255 ? 255 : n | 0], env);
    }
  }
}

const STAR = ['#8fa8e8', '#dce8ff', '#ffe9c0'].map(shine);
/** Stars lying in calm, deep water. They hang back with the sky as the view moves, twinkle in steps, and go out as a wave passes over them. (atX, atY) is where the view's corner truly is, and `put` a pixel on the water. */
export function paintStars(o: Uint32Array, z: Uint8Array, w: number, h: number, camX: number, camY: number, t: number, env: Env, atX: number, atY: number, put: (x: number, y: number, c: Color) => void): void {
  const by = clamp((env.night - .8) / .2) * (1 - env.rain) * (1 - env.fog);
  if (by < .2) return;
  const S = 19, ox = atX * .8, oy = atY * .8, W1 = swell.to(t);
  for (let cy = Math.floor((camY - oy) / S); cy <= (camY - oy + h) / S; cy++) for (let cx = Math.floor((camX - ox) / S); cx <= (camX - ox + w) / S; cx++) {
    const k = hash(cx + 17, cy + 83);
    if (k > .42 * by) continue;
    const sx = cx * S + hash(cx, cy + 5) * S + ox, sy = cy * S + hash(cx + 9, cy) * S + oy, x = Math.round(sx) - camX, y = Math.round(sy) - camY;
    if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) continue;
    const i = y * w + x, wx = x + camX, wy = y + camY;
    if (z[i] < 128 || o[i] >>> 24 === 253) continue;
    const wave = W1[(wy & NM) * N + (wx & NM)];
    if (wave > 172 || wave < 64) continue;
    const blink = Math.floor(t * (1.1 + k * 3) + k * 90) % 7, big = k < .03;
    if (blink === 0 && !big) continue;
    const c = blink === 1 || k > .2 ? STAR[0] : k > .05 && k < .07 ? STAR[2] : STAR[1];
    put(sx, sy, c);
    if (big && blink > 1) { put(sx - 1, sy, STAR[0]); put(sx + 1, sy, STAR[0]); put(sx, sy - 1, STAR[0]); put(sx, sy + 1, STAR[0]); }
  }
}

const TWINKLE = ((254 << 24) | 0xffffff) >>> 0;
/** In sunny shallows a few of the glints open into little stars, for a moment each. */
export function paintTwinkles(o: Uint32Array, z: Uint8Array, w: number, h: number, camX: number, camY: number, t: number, env: Env): void {
  if (env.night > .2 || env.rain > .2 || env.mist > .5) return;
  const S = 74, pale = foam[2], halo = foam[1];
  for (let cy = Math.floor(camY / S); cy <= (camY + h) / S; cy++) for (let cx = Math.floor(camX / S); cx <= (camX + w) / S; cx++) {
    const own = hash(cx + 3, cy + 29), time = t * .42 + own * 40, turn = Math.floor(time), u = (time - turn) * 5.2;
    if (u >= 1 || hash(cx * 7 + turn, cy * 5 + 3) > .5) continue;
    const x = Math.floor((cx + hash(cx + turn, cy)) * S) - camX, y = Math.floor((cy + hash(cx, cy + turn)) * S) - camY;
    if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) continue;
    const i = y * w + x, d = z[i];
    if (d === 0 || d > 74) continue;
    const step = Math.floor(u * 4), arm = step === 1 || step === 2 ? 2 : 1;
    o[i] = TWINKLE;
    for (const q of [1, -1, w, -w]) for (let k = 1; k <= arm; k++) if (z[i + q * k]) o[i + q * k] = k === 1 ? pale : halo;
  }
}

/** A lamp's light on the water, faint to bright. */
const DULL = 50, GLASS = ramp([DULL, '#b8602a', 0], [77, '#b8602a', 92], [122, '#e08a38', 150], [178, '#ffc05c', 205]);
/**
 * A lamp in the water: a few short bars of its light under the glass, wavering, thinner as they come toward whoever
 * looks, and a crest here and there round about catching a little. The sea shows through all of it.
 */
export function paintLamp(o: Uint32Array, z: Uint8Array, w: number, h: number, camX: number, camY: number, t: number, lamp: { x: number; y: number; r: number }, by: number, env: Env): void {
  // Not while the sea is still brighter than the lamp: its light would only be a brown stain.
  if (by <= .6) return;
  const lx = lamp.x - camX, ly = lamp.y - camY, long = Math.round(lamp.r * 1.1), wide = Math.round(lamp.r * .6);
  if (lx + wide < 0 || lx - wide >= w || ly + long < 0 || ly - wide * .6 >= h) return;
  const G1 = glassA.to(t), G2 = glassB.to(t);
  for (let y = Math.max(0, Math.ceil(ly - wide * .6)); y <= Math.min(h - 1, ly + long); y++) {
    const wy = y + camY, dy = y - ly, down = clamp(dy / long), r1 = (wy & NM) * N, r2 = (wy * 2 & NM) * N;
    // The column sways by whole pixels from row to row, more the further it reaches.
    const sway = Math.sin(wy * .55 + t * 1.6) * (.8 + down * 1.8) + Math.sin(wy * .21 - t * 1.1) * (.8 + down * 1.4), core = (2.2 + down * 2.6) * 2.2;
    for (let x = Math.max(0, Math.ceil(lx - wide)); x <= Math.min(w - 1, lx + wide); x++) {
      const i = y * w + x;
      if (z[i] === 0) continue;
      const side = Math.abs(x - lx - sway), sx = (x - lx) / wide, sy = dy / (wide * .6), round = 1 - sx * sx - sy * sy, inCore = dy > -4 && side < core, dim = dy < 0 ? 1 + dy / 4 : 1;
      if (round <= 0 && !inCore) continue;
      const wx = x + camX, rip = G1[r1 + (wx & NM)] + (G2[r2 + (wx & NM)] >> 1);
      let v = round > 0 ? round * 84 - 46 : -90;
      if (inCore) v = Math.max(v, (1 - side / core) * 214 * (1 - down * .66) * dim - 22);
      v = (v + (rip - 190) * .8) * by;
      if (v > DULL) lay(o, i, GLASS[v > 255 ? 255 : v | 0], env);
    }
  }
}
