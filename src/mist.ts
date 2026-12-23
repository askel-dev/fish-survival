import type { RGB } from './color';
import { clamp, hash, lerp } from './grid';
import type { Env } from './light';
import { Slid } from './slid';

/*
 * Mist: low banks of it lying on the sea and the meadow at dawn. It is three clear steps
 * of pale over what is under it, each running into the next, with a lit upper edge, so a bank looks heaped; it drifts,
 * opens in holes, and thins as the sun comes. What stands in it stands up out of it, and only its feet are left in it. It
 * is laid by `MISTED` (shaders.ts).
 */
const N = 256;
/** Long, low heaps of cloud, tiling. */
const banks = new Uint8Array(N * N);
{
  const at = (x: number, y: number, px: number, py: number, seed: number) => hash(((x % px) + px) % px + seed * 53, ((y % py) + py) % py + seed * 29);
  const octave = (x: number, y: number, px: number, py: number, seed: number) => {
    const fx = x / N * px, fy = y / N * py, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return lerp(lerp(at(ix, iy, px, py, seed), at(ix + 1, iy, px, py, seed), su), lerp(at(ix, iy + 1, px, py, seed), at(ix + 1, iy + 1, px, py, seed), su), sv);
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // Its edges billow: the finer noise is folded, so it makes rounds and not grains.
    const n = octave(x, y, 4, 9, 1) * .56 + octave(x, y, 9, 21, 2) * .26 + Math.abs(octave(x, y, 18, 40, 3) - .5) * .36;
    banks[y * N + x] = clamp((n - .46) * 1.9 + .5) * 255;
  }
}

export const near = new Slid(banks, 3.1, .5), far = new Slid(banks, -1.7, -.5, 0, 90);
/** How thick it is, 0 to `MOST`, counted in eighths, or all of it would be seen to thin at once: through nothing, thin, half and thick, with a short slope up to each. */
const E = 8, MOST = 63 * E, HEAPED = 20 * E, slope = (v: number, at: number, wide: number): number => { const u = clamp((v / E - at) / wide + .5); return u * u * (3 - 2 * u); };
/** By that: how much of it lies over what is there, of 256; how much of the shade there it hides, of 255; and how far up what stands in it it comes, in sixteenths of a pixel. */
export const STEP = Int32Array.from({ length: MOST + 1 }, (_, v) => Math.round(60 * slope(v, 3, 6) + 64 * slope(v, 20, 9) + 62 * slope(v, 46, 14)));
export const HID = Uint8Array.from({ length: MOST + 1 }, (_, v) => 170 * slope(v, 20, 9) + 85 * slope(v, 46, 14)), UP = Uint8Array.from({ length: MOST + 1 }, (_, v) => 64 * slope(v, 20, 9) + 32 * slope(v, 46, 14));

export const MIST = { eighths: E, most: MOST, heaped: HEAPED } as const;
/** How thick the banks have to be for any mist to show, and its colours: of all of it, and of the lit upper side of a bank. */
export const fullAt = (env: Env): number => (268 - env.mist * 204) * E;
export const mistInks = (env: Env): readonly [RGB, RGB] => (env.night > .6 ? [[150, 168, 206], [184, 202, 240]] : [[234, 238, 238], [252, 254, 250]]);
/** Whether there is any worth drawing. */
export const misty = (env: Env): boolean => env.mist > .04;
/** How much higher the mist laps at what stands in it, two columns at a time, in sixteenths of a pixel. */
export const WISPS = [0, 0, 16, 32, 16, 16, 0, -16, 0, 16, 16, 32, 32, 16, 0, -16];
