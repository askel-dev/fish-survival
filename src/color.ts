/*
 * Colour maths for the world. Colours are sRGB triples (0–255). Mixing happens
 * in OKLab, so a ramp from teal to navy stays clean instead of passing through
 * grey, and a palette blended between two times of day keeps its saturation.
 */

export type RGB = readonly [number, number, number];
/** OKLab: lightness 0–1, then the green–red and blue–yellow axes. */
export type Lab = readonly [number, number, number];

export const hex = (s: string): RGB => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) as unknown as RGB;

/** An sRGB channel (0–255) as linear light (0–1), and back. */
export const toLinear = (c: number) => { const v = c / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export const toSrgb = (v: number) => {
  const c = v <= .0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - .055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
};

export function toLab([r8, g8, b8]: RGB): Lab {
  const r = toLinear(r8), g = toLinear(g8), b = toLinear(b8);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [
    .2104542553 * l + .793617785 * m - .0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s,
  ];
}

export function fromLab([L, A, B]: Lab): RGB {
  const l = (L + .3963377774 * A + .2158037573 * B) ** 3;
  const m = (L - .1055613458 * A - .0638541728 * B) ** 3;
  const s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
  return [
    toSrgb(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s),
    toSrgb(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s),
    toSrgb(-.0041960863 * l - .7034186147 * m + 1.707614701 * s),
  ];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixLab = (a: Lab, b: Lab, t: number): Lab => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** `a` toward `b` by `t`, through OKLab. */
export const mix = (a: RGB, b: RGB, t: number): RGB => t <= 0 ? a : t >= 1 ? b : fromLab(mixLab(toLab(a), toLab(b), t));

export const pack = ([r, g, b]: RGB): number => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
