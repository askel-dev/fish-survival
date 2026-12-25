import { clamp, lerp } from './grid';
import { ink, rgbOf, type Color } from './kit';
import { P } from './palette';
import { BACK, JAW, RIM, SHARK, hammerhead, jawAt } from './shark-above';

/*
 * The hammerhead close by: larger than its painters have it (cast.ts, gaze.ts), so it is worked out a pixel at a time and stays
 * as coarse as all the rest.
 */
/** Something that swims: `size` is how many times its size, `by` how much of its colour the water takes, and `deep` how deep that is. */
export interface Body { x: number; y: number; h: number; size: number; by: number; deep: number }
export type Put = (x: number, y: number, c: Color) => void;

const SEA = rgbOf(P.sea[6]), SEAS = P.sea.map(rgbOf);
/** What the water leaves of a colour: `by` of it is gone. */
export const sunk = (c: Color, by: number): Color => (by <= 0 ? c : rgbOf(c).reduce((out, v, i) => out | Math.round(lerp(v, SEA[i], by)) << i * 8, c & 0xff000000) >>> 0);
const BALL = ink('#fff0c0'), SHADE = ink('#dcb87c'), IRIS = ink('#ffab1f'), PUPIL = ink('#120c1c'), GLINT = P.foam[2];

const BOX = 118, ACROSS = BOX * 2 + 1, sheet = new Uint32Array(ACROSS * ACROSS);
/** What water `deep` pixels deep leaves of a colour on one of the players' animals (`clearAt` in shaders-sea.ts), `by` of the way: for one that comes up out of it, or goes under. */
export const veiled = (c: Color, by: number, deep: number): Color => {
  const rgb = rgbOf(c), sea = SEAS[Math.max(1, Math.min(8, Math.round(1 + deep / 34)))], much = (.14 + .3 * (1 - Math.max(...rgb) / 255)) * by;
  return rgb.reduce((out, v, i) => out | Math.round(lerp(v, sea[i], much)) << i * 8, c & 0xff000000) >>> 0;
};
/** The hammerhead with the line it has in a match round it. `stroke` is how wide it swings its tail. */
export function drawLarge(put: Put, { h, size, by }: Body, beat: number, bend: number, stroke = 1): void {
  const { long, reach, squash } = SHARK, R = Math.min(BOX - 1, Math.ceil(reach * size)), cos = Math.cos(h), sin = Math.sin(h), sun = sin * .55 - cos * .83 > 0 ? 1 : -1;
  sheet.fill(0);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const py = y / squash, a = (x * cos + py * sin) / size;
    if (a > long + 1 || a < -long - 12) continue;
    const across = (-x * sin + py * cos) / size;
    if (Math.abs(across) > 27) continue;
    const u = a / long, w = clamp((.55 - u) / 1.9);
    sheet[(y + BOX) * ACROSS + x + BOX] = hammerhead(a, across - Math.sin(beat + u * 2.5) * w * w * 9 * stroke + bend * (u - .3) ** 2 * 7, sun);
  }
  for (let y = -R - 1; y <= R + 1; y++) for (let x = -R - 1; x <= R + 1; x++) {
    const i = (y + BOX) * ACROSS + x + BOX, c = sheet[i];
    if (c) { put(x, y, sunk(c, by)); continue; }
    if (sheet[i + 1] || sheet[i + ACROSS]) put(x, y, sunk(RIM.lit, by)); else if (sheet[i - 1] || sheet[i - ACROSS]) put(x, y, sunk(RIM.dark, by));
  }
}
/** Its eyes, as gaze.ts has them, on one of any size. (lx, ly) is where they look, `lid` how far they are shut, and `shown` how much of them there is to see. */
export function drawLargeEyes(put: Put, { h, size, by }: Body, lx: number, ly: number, lid: number, wide: number, back: number, bend = 0, shown = 1): void {
  const { long, squash } = SHARK, r = (3.5 + wide * .7) * size * shown, out = Math.ceil(r + 1), c = Math.cos(h), q = Math.sin(h), a = (long - 5 - back * 4) * size, dot = r * .36, room = r * .4;
  if (r < 1) return;
  // On its head, wherever that has swung to.
  const off = bend * ((long - 5 - back * 4) / long - .3) ** 2 * 7;
  for (const side of [-1, 1]) {
    const b = (side * 13.5 - off) * size, X = Math.round(a * c - b * q), Y = Math.round((a * q + b * c) * squash);
    for (let j = -out; j <= out; j++) for (let i = -out; i <= out; i++) {
      const d = Math.hypot(i, j);
      if (d > r + 1) continue;
      const p = i - lx * room, n = j - ly * room, near = Math.hypot(p, n), shut = -(i * c + j * q) / r - 1 + lid * 2;
      put(X + i, Y + j, sunk(d > r ? PUPIL : shut > 0 ? (shut < .2 ? PUPIL : BACK[3]) : Math.abs(p) < dot * .42 && Math.abs(n) < dot * 1.5 ? PUPIL : Math.hypot(p + dot * .75, n + dot * .95) < Math.max(.8, dot * .34) ? GLINT : near < r * .64 ? IRIS : near < r * .64 + 1 ? PUPIL : i + j > r * .85 ? SHADE : BALL, by));
    }
  }
}
/** The jaws of a lunge, hinged at its nose. */
export function drawLargeJaws(put: Put, { h, size }: Body, open: number): void {
  if (open <= .02) return;
  const c = Math.cos(h), s = Math.sin(h), by = size * .82, nose = SHARK.long * size * .86, wide = .1 + open * .72, cos = Math.cos(wide), sin = Math.sin(wide), R = Math.ceil((JAW + 14) * by);
  const at = (x: number, y: number): Color => { const a = (x * c + y * s) / by, w = Math.abs(-x * s + y * c) / by - 3; return jawAt(a * cos + w * sin, w * cos - a * sin); };
  const X = Math.round(c * nose), Y = Math.round(s * nose * SHARK.squash);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const color = at(x, y); if (color) put(X + x, Y + y, color); else if (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1)) put(X + x, Y + y, RIM.dark); }
}
