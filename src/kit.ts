import { hex, pack, type RGB } from './color';
import { hash } from './grid';

/*
 * A sprite is a small grid of packed colours, stood on the
 * ground at its anchor (ax, ay: the pixel its foot touches). A colour's alpha says how it takes the light: 255 is
 * lit by the hour (light.ts), 254 glows by itself once the lamps are lit, 200 to 231
 * shine by themselves after dark (glow.ts), 0 is clear.
 *
 * Art rules (all of the island keeps to them, so it reads as one picture):
 *  - One pixel is one pixel: no smoothing, no half-transparent pixels, no blending between two tones.
 *  - The light comes from the upper left. Tops and left edges take a ramp's light tones, undersides and right edges
 *    its dark ones. Three to five tones a material, in clusters of three pixels or more; a lone pixel is a mistake
 *    unless it is a glint, a flower or a nail.
 *  - The view is from above and a little in front: we see a thing's top and its south face. A house shows its roof
 *    and its front wall, a barrel its lid and its side, a person mostly their hat.
 *  - No black outlines. A thing's edge is its own darkest tone, along the right and the foot, and may be left out
 *    where the light hits.
 *  - Shadows lean to blue and violet, lights to yellow. All colours come from palette.ts.
 */

export type Color = number;
export const CLEAR: Color = 0;
/** A packed colour from `#rrggbb`. */
export const ink = (s: string): Color => pack(hex(s));
/** The same colour, glowing by itself after dark: a window, a lantern's glass, a firefly. */
export const lit = (c: Color): Color => ((c & 0xffffff) | (254 << 24)) >>> 0;
export const rgbOf = (c: Color): RGB => [c & 255, (c >> 8) & 255, (c >> 16) & 255];

export interface Sprite {
  w: number;
  h: number;
  /** The pixel its foot stands on. */
  ax: number;
  ay: number;
  px: Uint32Array;
  /**
   * A house's shadow is its box's, not its silhouette's: from column x0 to x1, `depth` rows of ground behind its foot
   * row and `height` tall. Over its `eave` it draws in on every side, `pitch` pixels a row: a roof. Left out, the silhouette
   * casts it.
   */
  box?: { x0: number; x1: number; depth: number; height: number; eave?: number; pitch?: number };
  /** Casts no shadow (a flower, a decal on the ground). */
  flat?: boolean;
  /** A net: gaps up to this many pixels wide are left out of its shadow, where they would only come and go as specks. */
  mesh?: number;
}

export function sprite(w: number, h: number, ax = w >> 1, ay = h - 1, extra: Partial<Sprite> = {}): Sprite {
  return { w, h, ax, ay, px: new Uint32Array(w * h), ...extra };
}

/** A sprite from rows of characters, each a colour in `key`; '.' and ' ' are clear. */
export function fromMap(rows: readonly string[], key: Readonly<Record<string, Color>>, ax?: number, ay?: number, extra?: Partial<Sprite>): Sprite {
  const h = rows.length, w = Math.max(...rows.map(r => r.length));
  const s = sprite(w, h, ax, ay, extra);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (c === '.' || c === ' ') continue;
      const v = key[c];
      if (v === undefined) throw new Error(`No colour for '${c}' in a map (row ${y}: ${row})`);
      s.px[y * w + x] = v;
    }
  });
  return s;
}

/** Turned left to right. */
export function flip(s: Sprite): Sprite {
  const out = sprite(s.w, s.h, s.w - 1 - s.ax, s.ay, { flat: s.flat, box: s.box && { ...s.box, x0: s.w - 1 - s.box.x1, x1: s.w - 1 - s.box.x0 } });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) out.px[y * s.w + x] = s.px[y * s.w + s.w - 1 - x];
  return out;
}

export const put = (s: Sprite, x: number, y: number, c: Color): void => {
  if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.px[y * s.w + x] = c;
};
export const at = (s: Sprite, x: number, y: number): Color => (x >= 0 && y >= 0 && x < s.w && y < s.h ? s.px[y * s.w + x] : 0);

export function rect(s: Sprite, x: number, y: number, w: number, h: number, c: Color): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(s, i, j, c);
}

/** A straight line a pixel wide. */
export function line(s: Sprite, x0: number, y0: number, x1: number, y1: number, c: Color): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) put(s, Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
}

/** Every pixel of an ellipse, with where it is in it: (-1…1, -1…1). */
export function ellipse(cx: number, cy: number, rx: number, ry: number, f: (x: number, y: number, u: number, v: number) => void): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const u = (x - cx) / rx, v = (y - cy) / ry;
    if (u * u + v * v <= 1) f(x, y, u, v);
  }
}

/** `from` drawn onto `to` with its top left at (x, y). */
export function stamp(to: Sprite, from: Sprite, x: number, y: number): void {
  for (let j = 0; j < from.h; j++) for (let i = 0; i < from.w; i++) {
    const c = from.px[j * from.w + i];
    if (c) put(to, x + i, y + j, c);
  }
}

/** The clear rows and columns round a sprite's edge cut off, its foot still where it was. */
export function trim(s: Sprite): Sprite {
  let x0 = s.w, y0 = s.h, x1 = -1, y1 = -1;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.px[y * s.w + x]) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return s;
  const out = sprite(x1 - x0 + 1, y1 - y0 + 1, s.ax - x0, s.ay - y0, { flat: s.flat, box: s.box && { ...s.box, x0: s.box.x0 - x0, x1: s.box.x1 - x0 } });
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.px[y * out.w + x] = s.px[(y + y0) * s.w + x + x0];
  return out;
}

/** A stream of numbers 0–1, the same for the same seed. */
export function dice(seed: number): () => number {
  let k = 0;
  return () => hash(seed * 7919 + 13, ++k * 31 + seed);
}
export const between = (r: () => number, a: number, b: number): number => a + (b - a) * r();
export const pickOf = <T>(r: () => number, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(r() * list.length))];
