import { between, dice, ink, type Color, type Sprite } from './kit';
import { Paint } from './nature-paint';

/*
 * Plate corals: broad thin shelves stacked down a reef table's edge like steps, each throwing its shade on the one
 * under it. (The rowing picture Axel sent has its reefs edged with them.)
 */
const ramp = (...s: string[]): readonly Color[] => s.map(ink);
const HUES: readonly (readonly Color[])[] = [
  ramp('#1f4a58', '#2f6f6e', '#4c9a80', '#7cc48e', '#b6e2a0', '#e8f8c4'),
  ramp('#3a2f62', '#5a4d8e', '#7f74b4', '#a8a2d2', '#d0cdea', '#f2f0fb'),
  ramp('#5e3a2c', '#926030', '#c48e3c', '#e6bc58', '#f8e08c', '#fff8d2'),
  ramp('#1c3f66', '#2a648e', '#4090ac', '#6cbcc4', '#a8e0d6', '#e6faf0'),
];
export const PLATES = HUES.length;

/** Three or four shelves, the topmost at the back. */
export function plates(kind: number, seed: number): Sprite {
  const r = dice(seed * 61 + kind * 23 + 9), p = new Paint(54, 44), m = p.use(HUES[kind % HUES.length]), n = 3 + seed % 2, cx = 27;
  for (let k = n - 1; k >= 0; k--) {
    // The lowest shelf lies furthest out, to the south.
    const x0 = cx + (k - (n - 1) / 2) * between(r, 3, 7) * (seed % 2 ? 1 : -1), y0 = 13 + k * 6, q = between(r, 9, 13) + (k === 0 ? 0 : 2), turn = r() * 6;
    const rim = (a: number) => q * (1 + .13 * Math.sin(a * 3 + turn) + .07 * Math.sin(a * 7 + turn * 2));
    // Its thickness first, then its face, with rings of growth.
    for (let lift = 2; lift >= 0; lift--) for (let y = -15; y <= 15; y++) for (let x = -20; x <= 20; x++) {
      const a = Math.atan2(y / .56, x), d = Math.hypot(x, y / .56) / rim(a);
      if (d > 1) continue;
      const sun = -Math.cos(a) * .5 - Math.sin(a) * .6;
      p.put(x0 + x, y0 + y + lift, m, lift ? (lift === 2 ? 0 : 1) : d > .86 ? 4.4 + sun * .8 : d > .5 && d < .6 ? 2.2 : 3 + sun * .5);
    }
  }
  return p.sprite(cx, 26, { flat: true });
}

export function SHEET(): { name: string; sprite: Sprite }[] {
  return Array.from({ length: PLATES * 4 }, (_, k) => ({ name: `plate ${k >> 2} ${k % 4}`, sprite: plates(k >> 2, (k % 4) + 1) }));
}
