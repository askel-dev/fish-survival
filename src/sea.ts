import { hex, mix, type RGB } from './color';
import { TAU, clamp, hash, lerp } from './grid';
import { envKey, type Env } from './light';
import { HOME, POND, openSea, soft, streamAt } from './map';
import { P } from './palette';
import { rgbOf, type Color } from './kit';
import { Slid } from './slid';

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

export const STEPS = 16;
/** Trough, still, crest, the light's net, the pale film on a swell, and the bed in the shadow of foam. */
export const TONES = 6;
export const enum Tone { Trough = 0, Still = 1, Crest = 2, Net = 3, Film = 4, Under = 5 }

/** Tiling textures: rolling noise for the waves, finer for the moon's glitter, the net of light on a sea floor, lace, and grain. */
const N = 256, NM = N - 1;
export const waves = new Uint8Array(N * N);
const ripples = new Uint8Array(N * N);
export const grain = new Uint8Array(N * N);
/** Big ragged patches of deeper and shallower colour, sampled two pixels to one. */
const patches = new Uint8Array(N * N);
/** Foam's two nets, as how far each spot is from a wall (20 to a pixel): wide cells out at sea, small ones up the sand. */
export const wideNet = new Uint8Array(N * N), fineNet = new Uint8Array(N * N);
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
const beams = new Uint8Array(N * N * 2);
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
const swell = new Slid(waves, 5.5, 2.2);
const crossing = new Slid(waves, -3.4, -1.5, 57, 97), netA = new Slid(net, 4.2, 2.6), netB = new Slid(net, -3.1, -3.7, 71, 131), shoals = new Slid(patches, .9, .4);
const beamsA = new Slid(beams, 1.05, .45), beamsB = new Slid(beams, -2.1, -.45, 150);
/** The lines of the swell: how they waver, and where they are broken. */
const waver = new Slid(waves, .225, .525), broken = new Slid(waves, 1.7, 0, 0, 40);
/** Old foam: where it is let lie, and its holes. */
const patchy = new Slid(waves, .425, -.55, 20, 60), holes = new Slid(lace, 2.5, 1);
const glitterA = new Slid(ripples, 4, 1.5), glitterB = new Slid(ripples, -2.6, -1.9, 0, 31);
const pondA = new Slid(waves, 1.6, .8), pondB = new Slid(waves, 0, -1.6, 90), pondRim = new Slid(waves, .4, 0);
const stirA = new Slid(ripples, 7, 2.6), stirB = new Slid(waves, -7, -2.6), glassA = new Slid(ripples, 5, 2), glassB = new Slid(waves, 3, -3);

/** Where a reflection is torn by the waves. */
const torn = new Slid(waves, 5.5, 0);
/** All of them, for the graphics card (noise.ts). */
export const slides = { swell, crossing, netA, netB, shoals, beamsA, beamsB, waver, broken, patchy, holes, glitterA, glitterB, pondA, pondB, pondRim, stirA, stirB, glassA, glassB, torn };

/** How the red, green and blue of what lies under a step's water fade: red first. */
const through = (k: number): [number, number, number] => [Math.exp(-k * .42) * .86, Math.exp(-k * .235) * .95, Math.exp(-k * .2) * .97];
/** What the low sun makes of the water by its depth: gold over the sand, then green, blue and violet. */
const LOW: readonly RGB[] = ['#f7c06a', '#f2c76c', '#c9c678', '#7fc394', '#4bb0a4', '#3a97ac', '#3a80b2', '#416cb0', '#4a5cac', '#4d4ea2', '#4a4394', '#433a86', '#3b3278', '#352c6c', '#2f2762', '#2b2359'].map(hex);

const SEA = P.sea.map(rgbOf), NET = hex('#f4fff0'), FILM = hex('#eafff4'), UNDER = hex('#3d4a9a');

/** The pond from its bank inward: green under the reeds, a lighter blue in the middle, so its koi show. */
export const PONDS: readonly RGB[] = ['#3a7a62', '#2f8a7c', '#2f97a0', '#3fa6bd', '#58b6d0'].map(hex), POND_DARK = hex('#1f5f78'), POND_PALE = hex('#c8f4e8');

/**
 * What the water makes of whatever is seen through it, at each step down and in each tone of a wave: every channel by a
 * straight line, `v * by + add`.
 */
export class SeaTables {
  /** [step × TONES + tone] × 8: `by` for red, green and blue and one to spare, then `add` the same. */
  readonly lines = new Float64Array(STEPS * TONES * 8);
  /** The pond's: [band × 6 + tone] × 4, what is added to red, green and blue, and one `by` for all. Tones are trough, still or crest, and the same again for what swims just under its skin. */
  readonly pondLines = new Float64Array(PONDS.length * 6 * 4);
  private was = NaN;
  /** Works the lines out for an hour, and says whether they are new. */
  set(env: Env): boolean {
    const key = envKey(env);
    if (key === this.was) return false;
    this.was = key;
    const ramp = SEA, last = ramp.length - 1, at = (f: number) => mix(ramp[Math.floor(f)], ramp[Math.min(last, Math.floor(f) + 1)], f % 1);
    const { night, low, sheen } = env, { lines, pondLines } = this;
    PONDS.forEach((c, band) => {
      for (let tone = 0; tone < 6; tone++) {
        const wave = tone % 3, body = wave === 0 ? mix(c, POND_DARK, .22 + night * .2) : wave === 2 ? mix(mix(c, POND_PALE, .2), sheen, env.sheenBy * .35) : c;
        const keep = tone > 2 ? .86 : [.6, .46, .36, .3, .27][band];
        pondLines.set([body[0] * (1 - keep), body[1] * (1 - keep), body[2] * (1 - keep), keep], (band * 6 + tone) * 4);
      }
    });
    for (let k = 0; k < STEPS; k++) {
      const f = k / (STEPS - 1) * last, tint = (c: RGB, by = 1) => mix(c, LOW[k], low * .42 * by);
      // After dark the troughs fall away further, and the shallows keep a breath of their turquoise.
      const teal = (c: RGB) => mix(c, ramp[2], night * .3 * clamp(1 - k / 6));
      const body = teal(tint(at(f))), light = teal(tint(at(Math.max(0, f - 1.05)))), dark = teal(tint(at(Math.min(last, f + .55 + night * .8)), .8));
      const T = through(k);
      T[0] *= 1 - night * .34; T[1] *= 1 - night * .06;
      for (let tone = 0; tone < TONES; tone++) {
        const water: RGB = tone === Tone.Trough ? dark : tone === Tone.Still ? body : tone === Tone.Crest ? mix(light, sheen, env.sheenBy * .55)
          : tone === Tone.Net ? mix(light, NET, .3) : tone === Tone.Film ? mix(light, mix(FILM, sheen, .35), .34 + night * .06) : mix(dark, UNDER, .5);
        const bed = tone === Tone.Trough ? .92 : tone === Tone.Still ? 1 : tone === Tone.Crest ? 1.02 : tone === Tone.Net ? 1.18 : tone === Tone.Film ? 1.06 : .66;
        for (let c = 0; c < 3; c++) {
          // The hour's light goes over this afterwards (light.ts), so water that takes it otherwise is made up for here.
          const keep = tone === Tone.Crest ? T[c] * .72 : tone === Tone.Film ? T[c] * .66 : tone === Tone.Under ? T[c] * .8 : T[c];
          const own = tone === Tone.Crest ? 1 : lerp(1, env.water[c] / Math.max(1, env.hi[c]), Math.min(1, (k + 1) / 5)), o = (k * TONES + tone) * 8 + c;
          lines[o] = bed * keep * own; lines[o + 4] = water[c] * (1 - keep) * own;
        }
      }
    }
    return true;
  }
}

const foam = P.foam;
const packRgb = (c: RGB, a: number): Color => ((a << 24) | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])) >>> 0;
const rgbPack = (s: string): Color => { const [r, g, b] = hex(s); return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0; };
const shine = (s: string): Color => { const [r, g, b] = hex(s); return ((253 << 24) | (b << 16) | (g << 8) | r) >>> 0; };
/** The moon as it lies in the pond: its halo, its rim and its face. */
export const MOON = ['#3f68b4', '#86aae6', '#f6f2e2'].map(shine);
/**
 * Moonlight on the sea is a tint, not a paint: the water a step or two paler, so the bed and the fish still show through
 * it, and the hour's light goes over it as over any water. Only its few sparks shine by themselves.
 */
export const SPARK_AT = 720, MOONLIT = hex('#bfe0ff'), MOON_SPARK = shine('#9fb3e6');
/** How far the swell has come in `shore` pixels from the land: whole numbers are its lines, closer together near the sand. */
export const NEAR = 92, swellAt = new Float32Array(101), swellWide = new Float32Array(101), swellGap = new Uint8Array(101);
for (let s = 0; s <= 100; s++) {
  swellAt[s] = .62 * Math.sqrt(s);
  const apart = 2 * Math.sqrt(Math.max(1, s)) / .62;
  swellWide[s] = (s < 34 ? 2 : 1.35) / apart;
  swellGap[s] = Math.min(255, 104 + s * .72);
}
/** The cove is sheltered: its water hardly moves. */
export const COVE_X = 1490, COVE_Y = 792;

export const enum Surf { None = 0, White = 1, Pale = 2, Dim = 3, Thin = 4, Clear = 5, Wet = 6, Shade = 7, Drop = 8 }
/** The lip's own shadow on the sand: this much of violet blue, packed, over the rest of the sand. */
export const LIP_SHADE = rgbPack('#5c6cba');

/*
 * One wave's life, by its age: it comes in from `OUT` pixels off, runs up as far as it will by RUN, and slides back until
 * GONE, when the next one has already covered most of it. For each age: how far of the way up its front is, and how
 * thick the walls of its foam are.
 */
export const AGES = 128, OUT = 17;
const RUN = .4, GONE = 1.5;
export const upAt = new Float32Array(AGES * 2), thickAt = new Int16Array(AGES * 2);
for (let k = 0; k < AGES * 2; k++) {
  const a = k / AGES, u = Math.min(1, a / RUN), back = Math.max(0, (a - RUN) / (GONE - RUN));
  upAt[k] = a < RUN ? 1 - (1 - u) ** 2.2 : 1 - .72 * Math.min(1, back) ** 1.5;
  thickAt[k] = 34 - back * 40;
}
/**
 * The brook from the grotto to the lagoon: it runs, so no wave breaks along it, and those either side of its mouth get
 * smaller the nearer they are to it. How much of a wave is left at each spot round it, of 64.
 */
export const BROOK_X = 1420, BROOK_Y = 640, BROOK_N = 110;
export const calm = new Uint8Array(BROOK_N * BROOK_N);
for (let y = 0; y < BROOK_N; y++) for (let x = 0; x < BROOK_N; x++) {
  // Open water past its mouth is the lagoon's again.
  const mouth = clamp((x + BROOK_X - 1484) / 22), near = streamAt(x + BROOK_X, y + BROOK_Y) + (waves[((y * 2) & NM) * N + ((x * 3) & NM)] - 128) * .03;
  calm[y * BROOK_N + x] = 64 * Math.max(mouth, clamp((near - 2) / 26));
}
export const POND_RIM = rgbPack('#c4e6cf');
/** Where the moon lies in the pond, and how big. */
export const MOON_X = POND.x + 13, MOON_Y = POND.y - 7, MOON_R = 8.4;
/**
 * How much of the bands of light and the big patches is missing out on the open sea, for every 16 pixels of it: none
 * here, most of it a screen further on. The deep is in turn lively and plain, and the tiles above, which meet themselves
 * every 512 pixels, are never seen to: what is there instead lies in the ground (`depthAt`). The island's waters have all of it.
 */
const DN = 64, dimmed = new Int16Array(DN * DN), dimmedAt = new Int32Array(DN * DN).fill(1 << 30);
/** Works out one of the 16-pixel cells, if it isn't there, and gives what is missing in it. */
function dimCell(cx: number, cy: number): number {
  const at = (cy & DN - 1) * DN + (cx & DN - 1), key = cy * 32768 + cx;
  if (dimmedAt[at] !== key) { const x = cx * 16 + 8, y = cy * 16 + 8, out = openSea(x, y); dimmedAt[at] = key; dimmed[at] = out && out * clamp(soft(x, y, 560, 41) * 170 + 5, 48, 110); }
  return dimmed[at];
}
/** Fills them in for the row of the world `wy`, every four pixels from `x4` on, each between the four cells about it: or the cells' corners would show in the water. */
export function dimRow(x4: number, wy: number, n: number, dims: Int16Array): void {
  const cy = wy - 8 >> 4, v = wy - 8 & 15, home = wy >= HOME.y0 && wy < HOME.y1;
  let was = 1 << 30, a = 0, b = 0, c = 0, d = 0;
  for (let q = 0; q < n; q++) {
    const px = (x4 + q) * 4 - 6, cx = px >> 4, u = px & 15;
    if (cx !== was) { was = cx; a = dimCell(cx, cy); b = dimCell(cx + 1, cy); c = dimCell(cx, cy + 1); d = dimCell(cx + 1, cy + 1); }
    // The island's own waters have nothing missing, up to their very edge.
    dims[q] = !(a | b | c | d) || (home && px + 6 >= HOME.x0 && px + 6 < HOME.x1) ? 0 : (a * (16 - u) + b * u) * (16 - v) + (c * (16 - u) + d * u) * v >> 8;
  }
}

/** How many steps up or down the big patches of the deep take the water, where the noise is `ragged` and `dim` of the bands is missing: many come to a whole step just so, and the card has no digits to spare for those, so it looks them up. */
export const patchOf = (ragged: number, dim: number): number => ragged * (224 - dim * 1.6) >> 9;

/** The moon's glade leans by this much. */
export const SLOPE = .2;
/** What the hour asks of the sea in a view `w` × `h`: how high a wave must be for its crest to show or to glint, how bright the net of light, and the lip of the surf, white, and at dawn whiter than the hour would have it. Then the moon's glade: one long soft patch of paler crests that keeps its place in the view, as moonlight does, and thins out on every side. */
export function tideOf(env: Env, w: number, h: number) {
  const { night, dark } = env, noon = 1 - night, dawn = clamp(1 - Math.abs(env.hour - 6.3) / 1.6) * noon;
  return {
    noon, netMin: 200 + night * 30, crest: 366 - env.sheenBy * 34 * noon, glintMin: 402 + night * 30 + dark * 34,
    lip: dawn > .1 ? packRgb(mix(env.hi, hex('#fffaf4'), .3 + dawn * .5), 253) : foam[2],
    moon: env.moon * 150, half: Math.max(52, w * .17), moonX: env.moonX * w + h * SLOPE * .5, moonY: h * .42, tall: h * .62,
  };
}

/* ------------------------------------------------------------------ after dark */

/** A light on the water, and how much of it (in 256ths) goes over the sea. */
type Wash = readonly [RGB, number];
/** A light by how strong it is, 0 to 255: from one ink to the next, with nothing before the first. */
const ramp = (...stops: [at: number, ink: string, k: number][]): Wash[] => Array.from({ length: 256 }, (_, v) => {
  const k = Math.max(1, stops.findIndex(s => s[0] > v)), last = v >= stops[stops.length - 1][0], a = stops[last ? stops.length - 1 : k - 1], b = stops[last ? stops.length - 1 : k], u = last ? 0 : clamp((v - a[0]) / (b[0] - a[0]));
  return [mix(hex(a[1]), hex(b[1]), u), lerp(a[2], b[2], u)] as const;
});
/** Stirred water, from the last faint edge of it to where it was struck. */
export const FAINT = 42, STIR = ramp([FAINT, '#1c48bc', 0], [47, '#1c48bc', 104], [88, '#1f5cd2', 118], [92, '#2b80ee', 160], [142, '#3390f4', 172], [146, '#58c0ff', 205], [204, '#6ccfff', 212], [208, '#c8f4ff', 240]), SPARK = shine('#a8e8ff');
export const STAR = ['#8fa8e8', '#dce8ff', '#ffe9c0'].map(shine);
export const TWINKLE = ((254 << 24) | 0xffffff) >>> 0;
/** A lamp's light on the water, faint to bright. */
export const DULL = 50, GLASS = ramp([DULL, '#b8602a', 0], [77, '#b8602a', 92], [122, '#e08a38', 150], [178, '#ffc05c', 205]);
