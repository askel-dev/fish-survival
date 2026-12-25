import { clamp, smooth } from './grid';
import { ink, type Color } from './kit';
import { P } from './palette';

/** The hammerhead from above. Half its length, how far round its middle it can reach, and how much shorter it is drawn up the page than across. */
export const SHARK = { long: 29, reach: 43, squash: .86 } as const;
const HALF = SHARK.long;
/** Its back from the shaded flank to the light one, then the pale edge of its fins. Dark: over the coral it is a shape first, and down in the navy the water between makes it paler than what is under it. */
export const BACK = [ink('#0c1424'), ink('#1c2a3a'), ink('#30434e'), ink('#5c7478')], EDGE: Color = ink('#b4cbbd'), EYE: Color = ink('#e8f2d8');
/** The same hammerhead in gold, once the solo fish has outgrown it. */
export const GOLD_BACK = [ink('#9a4e16'), ink('#d98824'), ink('#f8be3a'), ink('#ffe878')], GOLD_EDGE: Color = ink('#fff8cc'), GOLD_EYE: Color = ink('#1c2434');
/** The line round it: its own dark, but pale where the light hits it. One that a player steers shines all the way round, by day too, or it is lost in the water, and its charge lights that up and its side fins. */
export const RIM = { dark: BACK[0], gold: ink('#5c2f1c'), lit: ink('#8fc7c4'), night: ink('#7fd4e6'), charged: ink('#f0fff9'), fins: ink('#28f9ef') } as const;
/** Half its width `u` along it: broad behind the head, and thin to nothing at the tail. */
const girth = (u: number): number => (u > .34 ? 7.4 - (u - .34) * 5.4 : 7.4 - 5.6 * smooth(clamp((.34 - u) / 1.2)));

/** Its colour `a` along it from its middle and `c` across, lit from the side `sun` (1 or −1), or 0 where there is none of it. shaders-fish.ts has the same. */
export function hammerhead(a: number, c: number, sun: number): Color {
  const u = a / HALF, side = Math.abs(c);
  // The hammer: a bar across its nose, swept back to an eye at either end, its front edge scalloped.
  const back = side * .2, front = HALF - side * .3 + Math.sin(side * .95) * .7;
  if (side < 13.4 && a < front && a > HALF - 7.6 - back * .5) {
    if (side > 10.6 && side < 12.4 && a > front - 3.4 && a < front - 1.2) return EYE;
    return a > front - 1.5 ? BACK[3] : c * sun > 1 ? BACK[2] : BACK[1];
  }
  const g = girth(u);
  if (u > -.98 && u < .84 && side <= g) {
    // The tall fin on its back, edge on: a pale line that throws a dark one. A small one further down.
    const fin = (u < .26 && u > -.06) || (u < -.5 && u > -.62);
    if (fin && c * sun > -.6 && c * sun <= .8) return EDGE;
    if (fin && c * sun <= -.6 && c * sun > -2.2) return BACK[0];
    const lit = c * sun / Math.max(2, g);
    // Gills.
    if (u > .42 && u < .6 && side > g - 2.6 && side < g - .6 && Math.floor(a) % 2 === 0) return BACK[0];
    return lit > .45 ? BACK[2] : lit < -.5 ? BACK[0] : BACK[1];
  }
  // The long side fins, swept back, their tips pale; then the small pair before the tail.
  for (const [root, reach, wide] of [[.3 * HALF, 14, 6.4], [-.44 * HALF, 5.5, 3.4]] as const) {
    const out = side - girth(root / HALF) * .8;
    if (out <= 0 || out >= reach) continue;
    const w = out / reach, off = a - (root - out * .66), half = wide * (1 - w * .82) / 2;
    if (Math.abs(off) < half) return w > .82 ? EDGE : off > half - 1.3 ? BACK[3] : c * sun > 0 ? BACK[2] : BACK[1];
  }
  // Its tail stands upright, so from here it is a blade, broadest halfway.
  const last = (-.98 * HALF - a) / 12;
  if (last >= 0 && last < 1 && side < 1.7 + Math.sin(last * 3.1) * 1.3 - last) return c * sun > .4 ? BACK[3] : BACK[1];
  return 0;
}

/** One of its jaws as it opens over its head: how long it is, and its colour `p` along it from the hinge and `q` out from it. */
export const JAW = 25;
export function jawAt(p: number, q: number): Color {
  if (p < 0 || p > JAW) return 0;
  const u = p / JAW, mid = 4.5 * Math.sin(Math.PI * Math.min(1, u * 1.05)), half = 3 * (1 - u * .55);
  if (Math.abs(q - mid) <= half) return q > mid + half - 1.6 ? P.pink[1] : P.pink[2];
  // Teeth stand on the inner side.
  const inner = mid - half, tooth = p / 5, deep = 5.5 * (1 - Math.abs(tooth - Math.floor(tooth) - .5) * 2);
  return p > 3 && q < inner && q > inner - deep ? P.birch[4] : 0;
}
