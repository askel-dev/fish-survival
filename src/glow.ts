import type { RGB } from './color';
import { clamp } from './grid';
import type { Env } from './light';
import { PLACES } from './map';
import { rgbOf, type Color, type Sprite } from './kit';

/*
 * What shines by itself after dark, wherever it is. The night is dark so that these few things carry in it:
 *
 *  - A picture that lives and shines (`aglow`): its rims and tips the most. Set it down like any other, on the bed or
 *    on land; nothing else needs to be told. Or one pixel at a time (`shining`), for what is drawn that way, like a fish.
 *  - The light such a thing throws round it (`Shine`), a soft colour on whatever lies there. `View.halo` adds more of it.
 *  - The lighthouse's beam (`beamAt`), which is that same light in the shape of a long wedge.
 *
 * A pixel says how much it shines in its alpha, beside the ones in sea.ts: from `FIRST` up are `LEVELS` steps of it. By
 * day it is a colour like any other, to the last bit. How far on they all are is `env.dark`. The last pass lays them on
 * (screen.ts, and finish.ts the same).
 */
export const FIRST = 200, LEVELS = 32;
/** The same colour, lit by the hour like any other, but after dark it shines by itself, `by` of it from 0 to 1. */
export const shining = (c: Color, by: number): Color => (by <= 0 ? c : ((c & 0xffffff) | (FIRST - 1 + Math.max(1, Math.min(LEVELS, Math.round(by * LEVELS)))) << 24) >>> 0);
/** How much a colour shines by itself, 0 to 1. */
export const shineOf = (c: Color): number => { const a = c >>> 24; return a >= FIRST && a < FIRST + LEVELS ? (a - FIRST + 1) / LEVELS : 0; };

/** The light a thing throws round it: its colour (0 to 1 each), how far it reaches, and how strong it is in the middle. */
export interface Halo { rgb: RGB; r: number; k: number }
/** Each picture's own, and the shining copy of each, made once. */
const halos = new WeakMap<Sprite, Halo>(), copies = new WeakMap<Sprite, Sprite>();
export const haloOf = (s: Sprite): Halo | undefined => halos.get(s);

/**
 * A copy of a picture that shines after dark, the same one each time it is asked for. Its light tones shine, its rims
 * and tips, and the darker a tone is the less, so it keeps its drawing. `body` is what its middle tones have of it. It
 * throws `k` of its own colour `r` pixels round it.
 */
export function aglow(s: Sprite, { body = .42, r = 24, k = .34 }: { body?: number; r?: number; k?: number } = {}): Sprite {
  const made = copies.get(s);
  if (made) return made;
  const light = (c: Color): number => (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11, px = new Uint32Array(s.px), all = [...px].filter(c => c).map(light).sort((a, b) => a - b);
  if (!all.length) return s;
  const lo = all[Math.floor(all.length * .06)], mid = all[all.length >> 1], hi = Math.max(mid + 1, all[Math.floor(all.length * .94)]), sum = [0, 0, 0];
  px.forEach((c, i) => {
    if (!c || c >>> 24 !== 255) return;
    const v = light(c), by = v < mid ? body * (.35 + .65 * clamp((v - lo) / Math.max(1, mid - lo))) : body + (1 - body) * clamp((v - mid) / (hi - mid));
    px[i] = shining(c, by);
    rgbOf(c).forEach((q, n) => { sum[n] += q * by; });
  });
  const top = Math.max(1, ...sum), out = { ...s, px };
  copies.set(s, out);
  // Its colour, a step purer than it is: light that has been through water and back looks washed out.
  halos.set(out, { rgb: sum.map(q => (q / top) ** 1.6) as unknown as RGB, r, k });
  return out;
}

/** How much of its own light reaches the top from something `deep` down (0 to 255). */
export const RISES = Float32Array.from({ length: 256 }, (_, deep) => Math.exp(-deep / 105));
/** How much brighter than by day its own colour is where it shines all it can, and how much purer. */
export const SELF = 1.14, PURE = 1.35;
/** How much of the light round a thing hangs in the water or the air there, whatever lies under it: over the deep there is nothing else to light. */
export const HANGS = .11;
/** World pixels between the points the light is worked out at; it is blended from one to the next. */
export const CELL = 4;
/**
 * The light that shining things throw round them in a view, and how brightly they all shine there: a reef breathes, a slow
 * wave of it going over (`breath`). It is worked out at points that keep their place in the world, so it never
 * swims as the view moves.
 */
export class Shine {
  readonly w: number; readonly h: number;
  /** Its points as bytes, four to a point, for the last pass: red, green and blue, and how bright it is there. */
  readonly px: Uint8Array;
  /** The world pixel of its first point. */
  x0 = 0; y0 = 0;
  private readonly sum: Float32Array;
  constructor(w: number, h: number) {
    this.w = Math.ceil(w / CELL) + 3; this.h = Math.ceil(h / CELL) + 3;
    this.px = new Uint8Array(this.w * this.h * 4); this.sum = new Float32Array(this.w * this.h * 3);
  }
  begin(cx: number, cy: number): void {
    this.x0 = Math.floor(cx / CELL) * CELL; this.y0 = Math.floor(cy / CELL) * CELL;
  }
  add(x: number, y: number, { rgb, r, k }: Halo, by = 1): void {
    const gx = (x - this.x0) / CELL, gy = (y - this.y0) / CELL, rx = r / CELL, ry = rx * .8, much = k * by, { w, h, sum } = this;
    if (much < .01) return;
    for (let j = Math.max(0, Math.ceil(gy - ry)); j <= Math.min(h - 1, gy + ry); j++) for (let i = Math.max(0, Math.ceil(gx - rx)); i <= Math.min(w - 1, gx + rx); i++) {
      const d = ((i - gx) / rx) ** 2 + ((j - gy) / ry) ** 2;
      if (d >= 1) continue;
      const v = (1 - d) * (1 - d) * much, o = (j * w + i) * 3;
      sum[o] += rgb[0] * v; sum[o + 1] += rgb[1] * v; sum[o + 2] += rgb[2] * v;
    }
  }
  /** Ready for the last pass, `night` of it lit. A crowd of them runs together, and is never more than about twice as bright as one. */
  done(t: number, night: number): void {
    const { sum, px, w, h, x0, y0 } = this;
    for (let j = 0, i = 0, o = 0; j < h; j++) {
      const a = t * .55 + (y0 + j * CELL) * .033 + x0 * .021;
      for (let k = 0; k < w; k++, i += 3, o += 4) {
        const breath = night * (.88 + .12 * Math.sin(a + k * CELL * .021)), r = sum[i], g = sum[i + 1], b = sum[i + 2];
        px[o + 3] = 255 * breath;
        if (r + g + b === 0) { px[o] = px[o + 1] = px[o + 2] = 0; continue; }
        px[o] = 255 * breath * r / (1 + r); px[o + 1] = 255 * breath * g / (1 + g); px[o + 2] = 255 * breath * b / (1 + b);
      }
    }
    sum.fill(0);
  }
}

/* ------------------------------------------------------------------ the lighthouse */

/**
 * Where its glass is; how many seconds the lamp takes to come round (it shines out both ways, so one goes by twice as
 * often); how far it carries, in world pixels; and how wide the wedge is, at the glass and for each pixel out. `k` is how
 * much of daylight it is on what it falls on, close in, and `haze` the light that hangs in the air on its way, which
 * is what keeps it one long wedge over deep water, where there is nothing to light.
 */
export const BEAM = { x: PLACES.lighthouse[0], y: PLACES.lighthouse[1] - 67, turn: 64, far: 1500, wide: 5, opens: .13, rgb: [1, .9, .68] as RGB, k: .28, haze: [.055, .075, .1] as RGB };
export interface Beam { x: number; y: number; cos: number; sin: number; /** 0 when it is out, or nowhere near the view. */ by: number }
/** The beam as it falls on a view `w` wide with its corner at world (cx, cy). */
export function beamAt(t: number, { dark, fog, rain }: Env, cx: number, cy: number, w: number, h: number): Beam {
  const a = t / BEAM.turn * Math.PI * 2, x = BEAM.x - cx, y = BEAM.y - cy, off = Math.hypot(x - clamp(x, 0, w), y - clamp(y, 0, h));
  return { x, y, cos: Math.cos(a), sin: Math.sin(a), by: off > BEAM.far ? 0 : dark * (1 - fog * .35 - rain * .25) };
}
/** How bright the beam is `dx`, `dy` from its glass, 0 to 1. The same sum is in screen.ts. */
export function beamOn(b: Beam, dx: number, dy: number): number {
  dy *= 1.2;
  const along = Math.abs(dx * b.cos + dy * b.sin);
  if (along > BEAM.far) return 0;
  const u = (dx * b.sin - dy * b.cos) / (BEAM.wide + along * BEAM.opens), side = 1 - u * u;
  return side <= 0 ? 0 : side * side * (1 - along / BEAM.far) * b.by;
}
