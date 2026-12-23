import { at, dice, ellipse, lit, put, rect, sprite, type Color, type Sprite } from './kit';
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
export const once = <A extends unknown[]>(f: (...a: A) => Sprite): ((...a: A) => Sprite) => {
  const kept = new Map<string, Sprite>();
  return (...a) => {
    const k = a.join();
    let s = kept.get(k);
    if (!s) kept.set(k, (s = f(...a)));
    return s;
  };
};
const R = P.rock;
export const lighthouse = once(() => {
  const s = sprite(42, 92, 21, 87, { box: { x0: 8, x1: 33, depth: 18, height: 78, eave: 8, pitch: .1 } }), C = P.cream, cx = 20.5;
  const wide = curve([[30, 9.2], [36, 9.6], [60, 11.2], [80, 13], [88, 14.4]]);
  for (let y = 30; y < 90; y++) for (let x = 0; x < 42; x++) {
    const h = wide(y), u = (x - cx) / h;
    if (Math.abs(u) > 1 || y > 87 - 3.4 * u * u + 2) continue;
    const curveY = y + 3.2 * u * u, red = curveY > 50 && curveY < 65, course = Math.floor(curveY / 5), brick = Math.floor((curveY % 5)) === 0 && (Math.floor((u + 2) * 5 + course * .5) % 4 === 0);
    const t: Tones = red ? P.red : C;
    put(s, x, y, tone(t, (u < -.72 ? (red ? 3 : 3) : u < .1 ? (red ? 3 : 4) : u < .5 ? (red ? 2 : 3) : u < .8 ? (red ? 2 : 2) : 1) + (red && u > -.72 && u < -.3 ? 1 : 0) - (brick ? 1 : 0) - (y < 34 ? 1 : 0)));
  }
  // The gallery and its rail, the lamp room, the cap.
  ellipse(cx, 29.5, 13.4, 4.2, (x, y, _u, v) => { put(s, x, y + 2, v > .1 ? R[1] : R[2]); });
  ellipse(cx, 29.5, 13.4, 4.2, (x, y, u, v) => put(s, x, y, Math.hypot(u, v) > .84 ? R[v < 0 ? 3 : 5] : R[u < 0 ? 4 : 3]));
  for (let y = 13; y < 30; y++) for (let x = 0; x < 42; x++) {
    const u = (x - cx) / 7.4;
    if (Math.abs(u) > 1 || y > 30 - 2 * u * u) continue;
    const bar = [-.82, -.28, .28, .82].some(b => Math.abs(u - b) < .08), glass = y > 14 && y < 26;
    put(s, x, y, !glass ? tone(P.red, u < -.4 ? 3 : u < .4 ? 2 : 1) : bar ? R[1] : lit(P.lamp[Math.hypot(u * 1.2, (y - 20) / 7) < .5 ? 3 : u > .6 ? 1 : 2]));
  }
  for (let y = 3; y < 14; y++) { const h = 9.4 * Math.sqrt(Math.max(0, 1 - ((13 - y) / 10.4) ** 2)); for (let x = Math.ceil(cx - h); x <= Math.floor(cx + h); x++) { const u = (x - cx) / 9.4; put(s, x, y, tone(P.red, y === 13 ? 1 : u + (y - 6) * .06 < -.35 ? 4 : u < .2 ? 3 : u < .6 ? 2 : 1)); } }
  rect(s, 20, 0, 2, 3, P.gold[3]); put(s, 21, 1, P.gold[1]); put(s, 20, 0, P.gold[4]);
  for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8, x = Math.round(cx - Math.cos(a) * 12.6), y = Math.round(29.5 + Math.sin(a) * 3.4); rect(s, x, y - 5, 1, 5, R[x < cx ? 2 : 1]); }
  for (let i = 0; i <= 50; i++) { const a = Math.PI * i / 50, x = Math.round(cx - Math.cos(a) * 12.6), y = Math.round(29.5 + Math.sin(a) * 3.4); put(s, x, y - 5, R[x < cx + 4 ? 5 : 3]); }
  // The door, its step, a window with someone's light in it.
  for (let y = 70; y < 88; y++) for (let x = 15; x < 26; x++) { const arch = y < 74 && Math.hypot(x - 20, (y - 74)) > 5.4; if (!arch) put(s, x, y, x === 15 || (y < 74 && Math.hypot(x - 20, y - 74) > 4.2) ? R[4] : x === 25 ? R[2] : 0); }
  boardsUp(s, 16, 74, 9, 14, P.teal, 3, 3, 3);
  for (let y = 70; y < 74; y++) for (let x = 16; x < 25; x++) if (at(s, x, y) === 0) put(s, x, y, P.teal[2]);
  put(s, 23, 81, P.gold[4]); put(s, 23, 82, P.gold[1]); rect(s, 13, 88, 15, 2, R[5]); rect(s, 13, 90, 15, 1, R[2]);
  for (const [x, y] of [[18, 40], [26, 66 - 24]] as const) if (x === 18) { rect(s, x, y, 5, 7, R[3]); rect(s, x + 1, y + 1, 3, 5, lit(P.lamp[2])); put(s, x + 1, y + 1, lit(P.lamp[3])); rect(s, x + 2, y + 1, 1, 5, R[1]); rect(s, x - 1, y + 7, 7, 1, R[5]); }
  return s;
});
