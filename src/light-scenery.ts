import { dice, lit, put, rect, sprite, type Sprite } from './kit';
import { boardsUp, tone } from './landmarks';
import { P } from './palette';
export function cottage(): Sprite {
  const s = sprite(46, 40, 23, 36, { box: { x0: 5, x1: 41, depth: 14, height: 20, eave: 12, pitch: 1 } }), r = dice(5), C = P.cream;
  for (let y = 21; y < 37; y++) for (let x = 5; x < 41; x++) put(s, x, y, tone(C, (x < 8 ? 4 : x > 37 ? 2 : 3) - (y === 21 || y === 22 ? 1 : 0) - (y > 34 ? 1 : 0) - (r() > .94 ? 1 : 0)));
  // The roof: its back slope a strip, its front one in courses of slate.
  for (let y = 5; y < 22; y++) { const in_ = y < 8 ? 4 - (y - 5) : 0; for (let x = 3 + in_; x < 43 - in_; x++) { const c = y < 8, row = Math.floor((y - 8) / 3), joint = (x + row * 3) % 6 === 0; put(s, x, y, y === 8 ? P.red[4] : c ? P.red[1] : tone(P.red, (x < 12 ? 3 : 2) + ((y - 8) % 3 === 0 ? 1 : 0) - (joint || (y - 8) % 3 === 2 ? 1 : 0))); } }
  rect(s, 3, 21, 40, 1, P.red[0]);
  rect(s, 31, 0, 6, 9, P.rock[4]); rect(s, 35, 0, 2, 9, P.rock[2]); rect(s, 30, 0, 8, 2, P.rock[5]); rect(s, 32, 0, 4, 1, P.rock[0]);
  boardsUp(s, 20, 25, 7, 12, P.teal, 3, 3, 3); rect(s, 19, 24, 9, 1, P.cream[1]);
  for (const x of [9, 31]) { rect(s, x, 26, 7, 6, P.teal[1]); rect(s, x + 1, 27, 5, 4, lit(P.lamp[2])); rect(s, x + 3, 27, 1, 4, P.teal[1]); rect(s, x - 1, 32, 9, 1, P.red[2]); }
  return s;
}
export function jetty(): Sprite {
  const s = sprite(17, 40, 8, 4, { flat: true }), r = dice(9);
  for (let y = 0; y < 36; y++) { const gap = y % 4 === 3, t = 4 - Math.floor(r() * 2); for (let x = 2; x < 15; x++) put(s, x, y, gap ? P.grey[0] : tone(P.grey, t - (x > 12 ? 1 : 0) + (x === 2 ? 1 : 0))); }
  for (const y of [8, 21, 33]) for (const x of [0, 14]) { rect(s, x, y - 3, 3, 9, P.bark[2]); rect(s, x, y - 3, 3, 2, P.grey[5]); rect(s, x + 2, y - 1, 1, 7, P.bark[0]); }
  return s;
}
export function dinghy(): Sprite {
  const s = sprite(17, 32, 8, 16);
  for (let y = 0; y < 32; y++) { const u = y / 31, h = 7.4 * Math.min(1, Math.sqrt(Math.max(0, 1 - ((.62 - u) / .64) ** 2)) * 1.02); if (y > 29) continue; for (let x = 0; x < 17; x++) { const d = Math.abs(x - 8) / h; if (d > 1) continue; put(s, x, y, d > .74 ? (x < 8 ? P.red[3] : P.red[1]) : d > .6 ? P.cream[3] : x % 4 === 0 ? P.wood[2] : P.wood[4]); } }
  for (const y of [11, 21]) rect(s, 3, y, 11, 3, P.wood[5]), rect(s, 3, y + 2, 11, 1, P.wood[1]);
  return s;
}
