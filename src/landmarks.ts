import { dice, ellipse, lit, put, rect, sprite, type Color, type Sprite } from './kit';
import { P } from './palette';

export type Tones = readonly Color[];
/** A ramp's tone, held to its ends. */
export const tone = (r: Tones, i: number): Color => r[Math.max(0, Math.min(r.length - 1, Math.round(i)))];
export function boardsUp(s: Sprite, x: number, y: number, w: number, h: number, r: Tones, base: number, seed: number, wide = 6): void {
  const d = dice(seed);
  let i = 0;
  while (i < w) {
    const bw = Math.min(w - i, wide + Math.floor(d() * 3) - 1), u = d(), t = base + (u < .22 ? -1 : u > .82 ? 1 : 0);
    for (let k = 0; k < bw; k++) for (let j = 0; j < h; j++) put(s, x + i + k, y + j, tone(r, k === bw - 1 && i + bw < w ? base - 2 : k === 0 && t >= base ? t + (j < h * .7 ? 1 : 0) : t));
    for (let g = 0; g < Math.ceil(h / 14); g++) if (bw > 3 && d() < .75) {
      const gx = x + i + 1 + Math.floor(d() * (bw - 3)), gy = y + Math.floor(d() * Math.max(1, h - 6)), len = 3 + Math.floor(d() * 5);
      for (let j = 0; j < len && gy + j < y + h; j++) put(s, gx, gy + j, tone(r, t - 1));
    }
    if (bw > 3 && h > 9) { put(s, x + i + (bw >> 1), y + 1, tone(r, base - 2)); put(s, x + i + (bw >> 1), y + h - 2, tone(r, base - 2)); }
    i += bw;
  }
}

/** A smooth curve through [at, value] points, straight outside them. */
export function curve(points: readonly (readonly [number, number])[]): (v: number) => number {
  return v => {
    if (v <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [a, p] = points[i - 1], [b, q] = points[i];
      if (v <= b) return p + (q - p) * (v - a) / (b - a);
    }
    return points[points.length - 1][1];
  };
}
const R = P.rock;
/**
 * The great light, over twice as tall as the hammerhead is long: a plinth of stone, a tower in five bands that narrows on its
 * way up, a gallery on corbels, and the lamp room with its lens. The middle of its glass is `GLASS` rows above its foot.
 */
export const GLASS = 110;
export function lighthouse(): Sprite {
  const cx = 31.5, foot = 146, s = sprite(64, 153, 32, foot, { box: { x0: 12, x1: 51, depth: 26, height: 132, eave: 14, pitch: .12 } });
  /** One row of something round, `h` to either side: lit from the left, and lower in the middle, since we look down on it. */
  const round = (y0: number, y1: number, wide: (y: number) => number, bends: number, paint: (u: number, y: number, x: number) => Color) => {
    for (let y = y0; y <= y1 + bends; y++) for (let x = 0; x < s.w; x++) { const h = wide(Math.min(y, y1)), u = (x - cx) / h; if (Math.abs(u) <= 1 && y <= y1 + bends * Math.sqrt(1 - u * u)) put(s, x, y, paint(u, y - bends * Math.sqrt(1 - u * u), x)); }
  };
  const lightOn = (u: number): number => (u < -.86 ? 3 : u < -.2 ? 4 : u < .28 ? 3 : u < .68 ? 2 : 1);
  // The tower, white and red by turns, in courses of stone.
  const wide = curve([[54, 12], [80, 13.6], [112, 16.4], [134, 19.4], [foot, 22]]);
  round(54, foot - 5, wide, 4, (u, y, x) => {
    const band = Math.floor((y - 50) / 18), red = band % 2 === 1, course = Math.floor(y / 6), lies = ((y % 6) + 6) % 6 < 1, joint = Math.abs((u * 4.5 + course * .5) % 1) < .09;
    const worn = !lies && !joint && Math.sin(x * 1.7 + course * 5.3) > .93, t = lightOn(u);
    // Under the gallery it lies in shade.
    return tone(red ? P.red : P.cream, t - (y < 57 ? 2 : y < 61 ? 1 : 0) - ((lies && joint) || worn ? 1 : 0));
  });
  // The plinth, of rough blocks.
  round(foot - 8, foot - 1, () => 24, 5, (u, y) => { const course = Math.floor(y / 5); return tone(R, (u < -.5 ? 5 : u < .3 ? 4 : u < .7 ? 3 : 2) - (y % 5 < 1 || Math.abs((u * 5 + course * .5) % 1) < .1 ? 1 : 0)); });
  ellipse(cx, foot - 8, 24, 4.6, (x, y, u) => { if (y > foot - 8 && Math.abs(x - cx) > wide(y) - 1) put(s, x, y, R[u < .3 ? 6 : 5]); });
  // The gallery on its corbels.
  round(50, 54, curve([[50, 18], [54, 12.6]]), 4, (u, y, x) => tone(R, (x % 5 < 2 ? 1 : 3) - (u > .4 ? 1 : 0) - (y > 53 ? 1 : 0)));
  round(47, 49, () => 20, 5, u => tone(R, u < -.5 ? 4 : u < .4 ? 3 : 2));
  ellipse(cx, 47, 20, 5, (x, y, u, v) => put(s, x, y, R[Math.hypot(u, v) > .86 ? 6 : u < .2 ? 5 : 4]));
  // The lamp room: a sill, tall panes, and the lens in them, ring upon ring.
  round(43, 47, () => 12, 2.4, u => tone(P.red, lightOn(u)));
  round(25, 43, () => 11, 2, (u, y, x) => {
    const bar = [-.98, -.6, 0, .6, .98].some(b => Math.abs(u - b) < .055), across = Math.round(y) === 33;
    if (bar || across) return R[u < .2 ? 1 : 0];
    const lens = Math.hypot(u * 1.25, (y - 34) / 9);
    return lit(P.lamp[lens < .42 ? 3 : lens < .95 ? (Math.floor(y) % 3 === 0 ? 1 : 2) : u < -.7 ? 2 : (x + Math.floor(y)) % 9 === 0 ? 2 : 1]);
  });
  // The cap: an eave, a dome with ribs, a ball, a rod.
  round(23, 25, () => 14.4, 2.6, u => tone(P.red, lightOn(u) - 1));
  for (let y = 9; y < 25; y++) { const h = 13.4 * Math.sqrt(Math.max(0, 1 - ((24 - y) / 15.4) ** 2)); for (let x = Math.ceil(cx - h); x <= Math.floor(cx + h); x++) { const u = (x - cx) / Math.max(h, 1), t = u + (y - 14) * .03, rib = [-.62, 0, .62].some(b => Math.abs(u - b) * h < .55); put(s, x, y, tone(P.red, (t < -.45 ? 4 : t < .15 ? 3 : t < .6 ? 2 : 1) - (rib && y > 11 ? 1 : 0))); } }
  ellipse(cx, 24, 14.4, 2.4, (x, y, _u, v) => { if (v > .2) put(s, x, y, P.red[x < cx - 4 ? 4 : 2]); });
  rect(s, 30, 6, 4, 4, P.gold[3]); rect(s, 30, 6, 2, 2, P.gold[4]); rect(s, 33, 7, 1, 3, P.gold[1]); rect(s, 31, 0, 1, 6, R[5]); rect(s, 32, 1, 1, 5, R[2]);
  // The rail stands in front of the panes.
  for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10, x = Math.round(cx - Math.cos(a) * 19), y = Math.round(47 + Math.sin(a) * 4.4); rect(s, x, y - 7, 1, 7, R[x < cx ? 5 : 4]); }
  for (const up of [7, 4]) for (let i = 0; i <= 90; i++) { const a = Math.PI * i / 90, x = Math.round(cx - Math.cos(a) * 19), y = Math.round(47 + Math.sin(a) * 4.4); put(s, x, y - up, R[up === 7 ? (x < cx + 8 ? 6 : 5) : 4]); }
  // Windows up the stairs, each in a frame of stone.
  for (const [x, y] of [[25, 64], [34, 84], [27, 103]] as const) { rect(s, x - 1, y - 1, 7, 10, R[4]); rect(s, x - 1, y - 1, 7, 1, R[6]); rect(s, x, y, 5, 8, lit(P.lamp[2])); rect(s, x, y, 5, 1, lit(P.lamp[1])); rect(s, x + 2, y, 1, 8, R[1]); rect(s, x, y + 4, 5, 1, R[1]); rect(s, x - 2, y + 9, 9, 1, R[6]); rect(s, x - 2, y + 10, 9, 1, R[2]); }
  // The door under its arch, and the steps up to it.
  for (let y = 119; y < foot + 1; y++) for (let x = 23; x < 41; x++) { const d = y < 128 ? Math.hypot(x - cx, y - 128) : Math.abs(x - cx); if (d < 8.6) put(s, x, y, d > 6.4 ? R[x < cx ? 6 : 4] : 0); }
  boardsUp(s, 26, 122, 12, foot - 121, P.teal, 3, 3, 3);
  for (let y = 119; y < 128; y++) for (let x = 23; x < 41; x++) if (Math.hypot(x - cx, y - 128) > 6.4 && Math.hypot(x - cx, y - 128) < 8.6) put(s, x, y, R[x < cx ? 6 : 4]);
  rect(s, 26, 129, 12, 1, P.teal[1]); rect(s, 35, 135, 2, 2, P.gold[4]);
  for (const [y, w] of [[foot, 20], [foot + 2, 24]] as const) { rect(s, 32 - w / 2, y, w, 2, R[6]); rect(s, 32 - w / 2, y + 2, w, 1, R[3]); }
  return s;
}
