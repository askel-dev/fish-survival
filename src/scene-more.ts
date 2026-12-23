import { noise } from './grid';
import { aglow } from './glow';
import type { Sprite } from './kit';
import { HOME, PLACES, RUIN, WRECK, cellDice, coastAt, depthAt, gardenAt, ledgeAt, pondAt, reefAt, tableAt, weedAt, type Pt } from './map';
import { blossom, cobbles, kelpTop } from './nature-blossom';
import { falls, grotto, leaner, thrift } from './nature-grotto';
import { plates } from './nature-plates';
import { kelp } from './nature-ground';
import { coral, palm } from './nature-reef';
import { flatStone, type Flat } from './nature-stones';
import { ruin, wreck } from './nature-wreck';
import type { Thing } from './view';

/*
 * More to find, set down after the rest of the island (scene.ts calls `more`): the grotto and its fall on the cove's
 * north shore, the flat stones and the blossom tree at the pond, plate corals along the reef's edges, kelp that
 * reaches the top, beds of round stones off the north shore, an islet with one palm, a wreck and a flight of sunken steps. Each began as a picture Axel sent.
 */
export interface Hands {
  stand(s: Thing['s'], x: number, y: number, extra?: Partial<Thing>): Thing;
  oneOf(name: string, seed: number, many: number, make: (seed: number) => Sprite): Sprite;
  beds: Bed[];
}
/** Something on the sea's bed: how deep its top lies, and whether what is higher hides it. */
export type Bed = Thing & { deep?: number; tuck?: boolean };

const GROTTO: Pt = [1446, 676];
/** The stones at the pond: seed, across, back to front, side, and where the foot of each is. */
const STONES: readonly (Flat & { x: number; y: number })[] = ([[1, 34, 19, 7, 777, 844], [3, 22, 13, 5, 749, 836], [2, 26, 15, 6, 805, 852], [4, 15, 9, 3, 794, 861]] as const)
  .map(([seed, w, d, side, x, y]) => ({ ...flatStone(seed, w, d, side), x, y }));
/** Nothing is sown on the bed here. */
export const sunkAt = (x: number, y: number): boolean => Math.hypot((x - RUIN[0]) / 62, (y - RUIN[1] + 4) / 46) < 1 || Math.hypot((x - WRECK[0] - 6) / 74, (y - WRECK[1] - 8) / 46) < 1;
/** Trees that drop petals: where, and how high their crowns are. */
export const BLOSSOMS: readonly { at: Pt; seed: number; size: number }[] = [{ at: [816, 838], seed: 1, size: 1 }, { at: [712, 552], seed: 3, size: .9 }];

/** Nothing else is sown here. */
export const MORE_CLEAR: readonly (readonly [Pt, number])[] = [
  [GROTTO, 60], [[1490, 690], 34], [[776, 838], 40], [[752, 912], 58], [[706, 902], 34], [[800, 902], 36], ...BLOSSOMS.map(b => [b.at, 26] as const), [PLACES.onePalm, 30],
];

export function more({ stand, oneOf, beds }: Hands): void {
  // The pond's stones: whoever stands on one is drawn over it, so each is sorted by its back edge.
  for (const s of STONES) {
    stand(s.top, s.x, s.y, { noShadow: true, over: -(s.d + s.side) });
    beds.push({ x: s.x, y: s.y, s: s.foot, deep: 18 });
  }
  for (const b of BLOSSOMS) stand(blossom(b.seed, b.size), ...b.at, { tall: true, sway: 1.6 });

  const [gx, gy] = GROTTO, fall = Array.from({ length: 8 }, (_, f) => falls(f));
  stand(grotto(), gx, gy, { mirror: true });
  stand(leaner(), gx + 34, gy - 4, { sway: 1.4, mirror: true });
  stand(Object.assign((t: number) => fall[Math.floor(t * 9) & 7], { frames: fall }), gx + 16, gy + 3, { noShadow: true });
  for (const [x, y, k] of [[-40, 6, 1], [-52, -3, 3], [40, 9, 4], [56, 3, 2]] as const) stand(oneOf('thrift', k / 6, 6, thrift), gx + x, gy + y, { noShadow: true, sway: 1.3 });


  const [px, py] = PLACES.onePalm;
  stand(palm(3), px, py, { tall: true, mirror: true, sway: 1.8, bare: true });

  for (const [at, layers] of [[RUIN, ruin()], [WRECK, wreck()]] as const) {
    const bed = depthAt(...at);
    for (const l of layers) beds.push({ x: at[0], y: at[1] - (layers.length - layers.indexOf(l)) * .01, s: l.s, deep: Math.max(10, bed - l.up) });
  }
  // Corals have the wreck's lee, and weed stands round the steps.
  for (const [x, y, kind, k] of [[-62, 26, 0, 1], [-52, 34, 0, 3], [66, -18, 4, 2], [56, -26, 4, 4], [2, 56, 2, 1], [-14, 60, 2, 3], [84, 48, 3, 2]] as const) beds.push({ x: WRECK[0] + x, y: WRECK[1] + y, s: coral(kind, k), deep: depthAt(...WRECK) - 12 });
  for (const [x, y, k] of [[-48, -18, 1], [-54, 8, 2], [44, -26, 3], [52, -4, 4], [58, 18, 5], [-44, 44, 6], [30, 48, 2]] as const) beds.push({ x: RUIN[0] + x, y: RUIN[1] + y, s: oneOf('kelp', k / 7, 6, kelp), sway: 1.6, deep: 16 });

  // A garden goes on down the drop's ledges, thickest at their lips, where it hangs out over the next ledge down. The other ledges are bare, but for one here and there.
  for (let cy = Math.floor(HOME.y0 / 9); cy < HOME.y1 / 9; cy++) for (let cx = Math.floor(HOME.x0 / 13); cx < HOME.x1 / 13; cx++) {
    const x = cx * 13 + (cy & 1) * 6 + Math.floor(cellDice(cx, cy, 71) * 7), y = cy * 9 + Math.floor(cellDice(cx, cy, 72) * 6), z = ledgeAt(x, y);
    if (!z || depthAt(x, y) < z + 8 || coastAt(x, y) > -12) continue;
    // Not in the shade right under a step.
    const over = ledgeAt(x, y - 8), lip = ledgeAt(x, y + 8) > z || ledgeAt(x, y + 8) === 0, h = cellDice(cx, cy, 73), k = cellDice(cx, cy, 74);
    if (tableAt(x, y - 16) > 0 || (over && over < z)) continue;
    const bed = gardenAt(x, y, z);
    if (h > (bed ? bed.how * (lip ? .8 : .5) : 0) + (lip ? .03 : .01)) continue;
    const kind = !bed ? 3 : cellDice(cx, cy, 75) < .2 ? bed.garden.other : bed.garden.kind;
    if (lip && bed && k < .3) { const hue = bed.garden.plate; beds.push({ x, y: y + 4, s: aglow(oneOf(`plate${hue}`, k / .3, 4, s => plates(hue, s))), deep: z - 6, tuck: true }); }
    else { const s = oneOf(`coral${kind}`, k, 5, s => coral(kind, s)); beds.push({ x, y, s: bed ? aglow(s) : s, deep: z - 7, tuck: true }); }
  }

  for (let cy = Math.floor(HOME.y0 / 13); cy < HOME.y1 / 13; cy++) for (let cx = Math.floor(HOME.x0 / 17); cx < HOME.x1 / 17; cx++) {
    const x = cx * 17 + Math.floor(cellDice(cx, cy, 61) * 9), y = cy * 13 + Math.floor(cellDice(cx, cy, 62) * 6), coast = coastAt(x, y);
    if (coast > -8 || pondAt(x, y) > -9 || sunkAt(x, y)) continue;
    const h = cellDice(cx, cy, 63), k = cellDice(cx, cy, 64), t = tableAt(x, y);
    // Plate corals lean out over a table's southern lip where a garden comes to it.
    const bed = t > 0 && t < 9 && tableAt(x, y + 12) < -1 ? gardenAt(x, y) : null;
    if (bed && h < bed.how * .5) {
      const kind = bed.garden.plate;
      beds.push({ x, y: y + 6, s: aglow(oneOf(`plate${kind}`, k, 4, s => plates(kind, s))), deep: 12 });
      continue;
    }
    if (t > -10 || reefAt(x, y) > .3 || ledgeAt(x, y)) continue;
    const z = depthAt(x, y);
    // Where the weed is thickest it reaches the top and lies along it.
    if (z > 58 && z < 150 && weedAt(x, y) > .68 && noise(x / 40, y / 30 + 50) > .52 && tableAt(x, y) < -26 && h < .22) {
      stand(oneOf('kelptop', k, 5, kelpTop), x, y, { noShadow: true, over: -26, rides: 1.3 });
      continue;
    }
    // Round stones, heaped where the north shore's rocks have rolled down.
    if (y < 640 && x > 420 && x < 1540 && coast > -78 && z > 14 && noise(x / 38 + 9, y / 30) > .52 && h < .5) beds.push({ x, y, s: oneOf('cobble', k, 6, cobbles), deep: Math.max(10, z - 12) });
  }
}
