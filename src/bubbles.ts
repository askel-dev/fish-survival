import { hash } from './grid';
import { depthOf } from './ground';
import { tableAt } from './map';
import { P } from './palette';
import type { Painter } from './painter';

const CELL = 30;
/** Whether bubbles come up at a patch, once it has been asked. Only off the foot of a reef's wall: over dark water they show, over coral they don't. */
const vents = new Map<number, boolean>();
/** Bubbles off the reef, a few in a string, growing as they come up, that end as a ring no wider than a hand. */
export function bubbles(v: Painter, t: number, skin: boolean): void {
  // Include vents just beyond the edges whose rising bubbles can drift into view.
  const left = Math.floor((v.cx - 6) / CELL), top = Math.floor((v.cy - 2) / CELL);
  for (let cy = top; cy * CELL < v.cy + v.h + 15; cy++) for (let cx = left; cx * CELL < v.cx + v.w + 4; cx++) {
    const i = cy * 4096 + cx, h = hash(cx + 61, cy + 17);
    let up = h > .45 ? false : vents.get(i);
    if (up === false) continue;
    const x = Math.round((cx + hash(cx, cy + 5)) * CELL), y = Math.round((cy + hash(cx + 5, cy)) * CELL);
    if (x + 5 < v.cx || x - 3 >= v.cx + v.w || y + 1 < v.cy || y - 14 >= v.cy + v.h) continue;
    if (up === undefined) { const d = tableAt(x, y); vents.set(i, (up = d > -17 && d < -3 && depthOf(x, y) > 34)); if (!up) continue; }
    // A string of them, then a rest.
    const wait = 6 + h * 18, a = (t + h * 300) % wait;
    for (let k = 0; k < 5; k++) {
      const b = a - k * .34, u = b / 1.5;
      if (b < 0 || u > 1.25) continue;
      const bx = x + Math.sin(b * 5 + k) * 1.3 + (k & 1), top = y - Math.min(1, u) * 13;
      if (!v.sees(bx, top, 2.5, 1.5)) continue;
      // White where the light catches it, a dark rim below.
      if (u < 1) {
        if (skin) continue;
        v.under(bx, top, P.foam[2], 3);
        if (u > .2) { v.under(bx + 1, top, P.teal[3], 3); v.under(bx, top + 1, P.teal[3], 3); v.under(bx + 1, top + 1, P.teal[1], 3); }
        if (u > .6) { v.under(bx - 1, top, P.teal[3], 3); v.under(bx - 1, top + 1, P.teal[1], 3); v.under(bx, top - 1, P.teal[3], 3); v.under(bx + 1, top - 1, P.teal[2], 3); }
      }
      else if (skin) { v.foam(bx - 1, top, P.foam[2]); v.foam(bx + 2, top, P.foam[2]); v.foam(bx, top - 1, P.foam[1]); v.foam(bx + 1, top + 1, P.foam[2]); v.foam(bx, top + 1, P.foam[1]); }
    }
  }
}
