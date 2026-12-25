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
 *  - The light such a thing throws round it (`Halo`), a soft colour on whatever lies there. `Painter.halo` adds more of it.
 *  - The lighthouse's beam (`beamAt`), which is that same light in the shape of a long wedge.
 *
 * A pixel says how much it shines in its alpha, beside the ones in sea.ts: from `FIRST` up are `LEVELS` steps of it. By
 * day it is a colour like any other, to the last bit. How far on they all are is `env.dark`. The last pass lays them on
 * (shaders-light.ts).
 */
export const FIRST = 200, LEVELS = 32;
/** The same colour, lit by the hour like any other, but after dark it shines by itself, `by` of it from 0 to 1. */
export const shining = (c: Color, by: number): Color => (by <= 0 ? c : ((c & 0xffffff) | (FIRST - 1 + Math.max(1, Math.min(LEVELS, Math.round(by * LEVELS)))) << 24) >>> 0);

/** The light a thing throws round it: its colour (0 to 1 each), how far it reaches, and how strong it is in the middle. */
export interface Halo { rgb: RGB; r: number; k: number }
/** Each picture's own, and the shining copy of each, made once. */
const halos = new WeakMap<Sprite, Halo>(), copies = new WeakMap<Sprite, Sprite>();
export const haloOf = (s: Sprite): Halo | undefined => halos.get(s);

/**
 * A copy of a picture that shines after dark, the same one each time it is asked for. Its light tones shine, its rims
 * and tips, and the darker a tone is the less, so it keeps its drawing. `BODY` is what its middle tones have of it. It
 * throws `K` of its own colour `R` pixels round it.
 */
const BODY = .42, R = 24, K = .34;
export function aglow(s: Sprite): Sprite {
  const made = copies.get(s);
  if (made) return made;
  const light = (c: Color): number => (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11, px = new Uint32Array(s.px), all = [...px].filter(c => c).map(light).sort((a, b) => a - b);
  if (!all.length) return s;
  const lo = all[Math.floor(all.length * .06)], mid = all[all.length >> 1], hi = Math.max(mid + 1, all[Math.floor(all.length * .94)]), sum = [0, 0, 0];
  px.forEach((c, i) => {
    if (!c || c >>> 24 !== 255) return;
    const v = light(c), by = v < mid ? BODY * (.35 + .65 * clamp((v - lo) / Math.max(1, mid - lo))) : BODY + (1 - BODY) * clamp((v - mid) / (hi - mid));
    px[i] = shining(c, by);
    rgbOf(c).forEach((q, n) => { sum[n] += q * by; });
  });
  const top = Math.max(1, ...sum), out = { ...s, px };
  copies.set(s, out);
  // Its colour, a step purer than it is: light that has been through water and back looks washed out.
  halos.set(out, { rgb: sum.map(q => (q / top) ** 1.6) as unknown as RGB, r: R, k: K });
  return out;
}

/** How much of its own light reaches the top from something `deep` down (0 to 255). */
export const RISES = Float32Array.from({ length: 256 }, (_, deep) => Math.exp(-deep / 105));
/** How much brighter than by day its own colour is where it shines all it can, and how much purer. */
export const SELF = 1.14, PURE = 1.35;
/** How much of the light round a thing hangs in the water or the air there, whatever lies under it: over the deep there is nothing else to light. */
export const HANGS = .11;
/** World pixels between the points that light is worked out at; it is blended from one to the next. The points keep their place in the world, so it never swims as the view moves. */
export const CELL = 4;
/* ------------------------------------------------------------------ the lighthouse */

/**
 * Where its glass is; how many seconds the lamp takes to come round (it shines out both ways, so one goes by twice as
 * often); how far it carries, in world pixels; and how wide the wedge is, at the glass and for each pixel out. `k` is how
 * much of daylight it is on what it falls on, close in, and `haze` the light that hangs in the air on its way, which
 * is what keeps it one long wedge over deep water, where there is nothing to light.
 */
export const BEAM = { x: PLACES.lighthouse[0], y: PLACES.lighthouse[1] - 110, turn: 64, far: 1500, wide: 5, opens: .13, rgb: [1, .9, .68] as RGB, k: .28, haze: [.055, .075, .1] as RGB };
export interface Beam { x: number; y: number; cos: number; sin: number; /** 0 when it is out, or nowhere near the view. */ by: number }
/** The beam as it falls on a view `w` wide with its corner at world (cx, cy). */
export function beamAt(t: number, { dark }: Env, cx: number, cy: number, w: number, h: number): Beam {
  const a = t / BEAM.turn * Math.PI * 2, x = BEAM.x - cx, y = BEAM.y - cy, off = Math.hypot(x - clamp(x, 0, w), y - clamp(y, 0, h));
  return { x, y, cos: Math.cos(a), sin: Math.sin(a), by: off > BEAM.far ? 0 : dark };
}
