import { dice, ellipse, lit, put, rect, sprite, type Sprite } from './kit';
import { boardsUp, tone } from './landmarks';
import { P } from './palette';

/* What stands round the lighthouse. All of it is small, so that the tower is great. */

/** The keeper's cottage: whitewashed, under a low roof of slate. */
export function cottage(): Sprite {
  const s = sprite(38, 33, 19, 30, { box: { x0: 4, x1: 34, depth: 12, height: 16, eave: 10, pitch: 1 } }), r = dice(5), C = P.cream, S = P.blue;
  for (let y = 16; y < 31; y++) for (let x = 4; x < 34; x++) put(s, x, y, tone(C, (x < 6 ? 4 : x > 30 ? 2 : 3) - (y < 19 ? 1 : 0) - (y > 28 ? 1 : 0) - (r() > .95 ? 1 : 0)));
  // The back of the roof is a strip, its front hangs down in courses.
  for (let y = 4; y < 17; y++) {
    const in_ = y < 7 ? 7 - y : 0;
    for (let x = 2 + in_; x < 36 - in_; x++) {
      const row = Math.floor((y - 7) / 3), low = (y - 7) % 3 === 2, joint = (x + row * 2) % 5 === 0;
      put(s, x, y, y < 7 ? S[2] : y === 7 ? S[5] : tone(S, (x < 12 ? 4 : x < 26 ? 3 : 2) - (low ? 1 : 0) - (joint && !low ? 1 : 0)));
    }
  }
  rect(s, 2, 17, 34, 1, P.ink[0]);
  // The chimney.
  rect(s, 26, 0, 6, 9, P.cream[3]); rect(s, 30, 0, 2, 9, P.cream[1]); rect(s, 25, 0, 8, 2, P.red[3]); rect(s, 31, 0, 2, 2, P.red[1]); rect(s, 27, 0, 4, 1, P.ink[0]);
  // Its door, and a window to either side with a box of flowers.
  rect(s, 15, 19, 8, 12, C[4]); boardsUp(s, 16, 20, 6, 11, P.red, 3, 3, 3); put(s, 20, 26, P.gold[4]);
  for (const x of [7, 26]) {
    rect(s, x - 1, 20, 7, 6, C[4]); rect(s, x, 21, 5, 4, lit(P.lamp[2])); rect(s, x + 2, 21, 1, 4, C[4]);
    rect(s, x - 1, 26, 7, 2, P.wood[2]); for (let k = 0; k < 7; k += 2) { put(s, x - 1 + k, 25, P.pink[k % 4 ? 3 : 2]); put(s, x + k, 25, P.leaf[3]); }
  }
  return s;
}
/** Boards on piles, bleached by the salt, out from the shore. */
export function jetty(): Sprite {
  const s = sprite(19, 46, 9, 4, { flat: true }), r = dice(9), G = P.grey;
  for (let y = 0; y < 42; y += 4) {
    const t = 3 + Math.round(r() * 1.4), over = r() > .7 ? 1 : 0, short = r() > .7 ? 1 : 0;
    for (let x = 3 - over; x < 16 - short; x++) { put(s, x, y, tone(G, t + 1)); put(s, x, y + 1, tone(G, t)); put(s, x, y + 2, tone(G, t - (x > 11 ? 1 : 0))); put(s, x, y + 3, G[0]); }
    put(s, 5, y + 1, G[1]); put(s, 13, y + 1, G[1]);
  }
  for (const y of [9, 24, 39]) for (const x of [0, 15]) { rect(s, x, y - 4, 4, 9, P.bark[2]); rect(s, x + 3, y - 3, 1, 8, P.bark[0]); rect(s, x, y - 4, 4, 2, G[5]); rect(s, x + 3, y - 4, 1, 2, G[3]); }
  return s;
}
/** A rowing boat from above, its bow to the shore, with its oars in it. */
export function dinghy(): Sprite {
  const s = sprite(19, 34, 9, 17), cx = 9;
  for (let y = 1; y < 33; y++) {
    const u = (y - 1) / 31, half = 8.4 * Math.min(1, Math.sin(Math.min(1, u * 1.7 + .06) * Math.PI / 2) ** .8) * (u > .8 ? 1 - (u - .8) * .9 : 1);
    for (let x = 0; x < 19; x++) {
      const d = Math.abs(x - cx); if (d > half) continue;
      const rim = half - d;
      put(s, x, y, rim < 1.2 || y > 31 ? P.red[x < cx ? 4 : 2] : rim < 2.4 || y > 30 ? P.cream[x < cx ? 2 : 4] : (x - 1) % 4 === 0 ? P.wood[2] : x < cx - 2 ? P.wood[3] : P.wood[4]);
    }
  }
  for (const y of [11, 20, 27]) { rect(s, 3, y, 13, 3, P.wood[5]); rect(s, 3, y, 13, 1, P.wood[6]); rect(s, 3, y + 3, 13, 1, P.wood[1]); }
  for (const x of [6, 12]) { rect(s, x, 6, 1, 23, P.grey[5]); rect(s, x - 1, 5, 3, 5, P.grey[4]); rect(s, x + 1, 5, 1, 5, P.grey[2]); }
  return s;
}
/** A trodden way of flat stones from one spot to the next, `at` in pixels of the island, with the corner of its picture at (x, y). */
export function path(w: number, h: number, way: readonly (readonly [number, number])[]): Sprite {
  const s = sprite(w, h, 0, 0, { flat: true }), r = dice(21);
  let to = 0;
  for (let i = 0; i + 1 < way.length; i++) {
    const [ax, ay] = way[i], [bx, by] = way[i + 1], long = Math.hypot(bx - ax, by - ay);
    for (; to < long; to += 6) {
      const u = to / long, side = r() - .5, x = ax + (bx - ax) * u + side * 5, y = ay + (by - ay) * u + side * 2, big = 3 + r() * 1.4;
      ellipse(x, y + 1, big, big * .62, (X, Y) => put(s, X, Y, P.grass[1]));
      ellipse(x, y, big, big * .62, (X, Y, U, V) => put(s, X, Y, P.shingle[U + V < -.3 ? 5 : U + V < .7 ? 4 : 3]));
    }
    to -= long;
  }
  return s;
}
