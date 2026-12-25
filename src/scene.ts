import { clamp, hash, noise } from './grid';
import * as built from './landmarks';
import { framesOf, moving, type Sprite } from './kit';
import { HOME, PLACES, cellDice, coastAt, depthAt, gardenAt, ledgeAt, pondAt, reefAt, tableAt, terraceAt, weedAt, wobble, type Pt } from './map';
import { Scenery } from './visibility';
import { aglow } from './glow';
import * as nature from './nature';
import * as life from './nature-reef';
import { MORE_CLEAR, more, sunkAt } from './scene-more';
import type { Bed } from './scene-more';
import type { Lamp, Thing } from './things';
import { cottage, dinghy, jetty, path } from './light-scenery';
interface Foot { x0: number; y0: number; x1: number; y1: number }
const things: Thing[] = [], beds: Bed[] = [];
export const lamps: Lamp[] = [];

/** One of a few made ahead, so a wood of hundreds is drawn from a dozen trees. */
const kept = new Map<string, Sprite>();
function oneOf(name: string, seed: number, many: number, make: (seed: number) => Sprite): Sprite {
  const k = Math.floor(seed * many), id = `${name}${k}`;
  let s = kept.get(id);
  if (!s) kept.set(id, (s = make(k + 1)));
  return s;
}
/** Pixels the top of the weed on the bed is rocked to and fro by the sea. */
const ROCK = 1.6;

function stand(s: Thing['s'], x: number, y: number, extra: Partial<Thing> = {}): Thing {
  const th = { x: Math.round(x), y: Math.round(y), s, ...extra };
  things.push(th);
  return th;
}

/** Grass, flowers, ferns, reeds: what is sown last to go and first to give way. `weedOut` takes up whatever of it grows on something else. */
const grown = new Set<Thing>();
const grow = (s: Sprite, x: number, y: number, extra: Partial<Thing> = {}): void => { grown.add(stand(s, x, y, extra)); };

/** What lies flat on the ground: whatever stands on it is drawn over it, so it is sorted by its back edge, `deep` pixels up from its front one. */
const lying = (deep: number): Partial<Thing> => ({ over: -deep });

/** Boulders on the lighthouse's shore: where, how wide, and which. All of them lie on land: there is nothing in the water round it to swim into. */
const LIGHT_ROCKS: readonly (readonly [x: number, y: number, w: number, k: number])[] = [
  [1823, 1150, 22, 2], [1826, 1176, 13, 5], [1814, 1217, 18, 7], [1698, 1160, 16, 4], [1704, 1141, 12, 6], [1786, 1232, 12, 8],
];
/** The way from its door past the cottage to the jetty. */
const LIGHT_PATH = [[1762, 1225], [1742, 1220], [1712, 1207], [1718, 1222], [1724, 1238]] as const;

/* ------------------------------------------------------------------ by hand */
const far = (x: number, y: number, [px, py]: Pt, r: number): boolean => (x - px) ** 2 + ((y - py) * 1.3) ** 2 > r * r;

function setDown(): void {
  const at = PLACES;
  stand(nature.willow(), ...at.willow, { tall: true, sway: 1.6 });
  // The islets.
  stand(built.lighthouse(), ...at.lighthouse, { tall: true, mirror: true });
  lamps.push({ x: at.lighthouse[0], y: at.lighthouse[1] - built.GLASS, r: 40 }, { x: at.lighthouse[0], y: at.lighthouse[1], r: 60 });
  stand(path(80, 60, LIGHT_PATH.map(([x, y]) => [x - 1700, y - 1190] as const)), 1700, 1190, { over: -60, noShadow: true });
  stand(cottage(), 1712, 1200, { mirror: false });
  lamps.push({ x: 1712, y: 1200, r: 34 });
  stand(jetty(), 1726, 1238, { over: -46, noShadow: true });
  stand(dinghy(), 1748, 1262, { rides: 1.3, noShadow: true });
  for (const [x, y, w, k] of LIGHT_ROCKS) stand(nature.rock(k, w, 'land'), x, y);
  stand(nature.pine(9, 1.1), ...at.lonePine, { tall: true, sway: 2 });
  for (const [x, y, k] of [[1794, 500, 1], [1822, 482, 2], [1778, 484, 4]] as const) stand(life.palm(k), x, y, { tall: true, sway: 1.8, bare: true });
}

/* ------------------------------------------------------------------ sown */

/** Keep the landmarks visible. */
const CLEARINGS: readonly (readonly [Pt, number])[] = [
  [PLACES.willow, 62], [PLACES.lighthouse, 40], [PLACES.lonePine, 26], [PLACES.key, 44],
  ...MORE_CLEAR,
];
const clearOf = (x: number, y: number, k = 1): boolean => CLEARINGS.every(([p, r]) => far(x, y, p, r * k));

function sow(): void {
  // Trees and what grows under them.
  for (let cy = Math.floor(HOME.y0 / 19); cy < HOME.y1 / 19; cy++) for (let cx = Math.floor(HOME.x0 / 25); cx < HOME.x1 / 25; cx++) {
    const x = cx * 25 + 3 + cellDice(cx, cy, 1) * 19, y = cy * 19 + 2 + cellDice(cx, cy, 2) * 15, coast = coastAt(x, y);
    if (coast < 9 || pondAt(x, y) > -9 || !clearOf(x, y)) continue;
    const up = terraceAt(0, x, y), knoll = terraceAt(1, x, y), h = cellDice(cx, cy, 3), k = cellDice(cx, cy, 4);
    // Not on a bank's edge nor just under it.
    if (Math.abs(up) < 9 || Math.abs(knoll) < 9) continue;
    if (up < 0 && terraceAt(0, x, y - 26) > -4 && y > 600) continue;
    const thick = noise(x / 90 + 13, y / 70 + 4), north = y < 560 && up < 0 && x > 480 && x < 1520;
    if (up > 0 && knoll < 0) {
      if (thick > .3 && h < .6) {
        const pick = cellDice(cx, cy, 5);
        if (pick < .62) stand(oneOf('spruce', k, 9, s => nature.spruce(s, .72 + (s % 4) * .13)), x, y, { tall: true, sway: 1.6 });
        else if (pick < .84) stand(oneOf('pine', k, 6, s => nature.pine(s, .8 + (s % 3) * .13)), x, y, { tall: true, sway: 2 });
        else stand(oneOf('birch', k, 6, s => nature.birch(s, .8 + (s % 3) * .12)), x, y, { tall: true, sway: 2.4 });
      } else if (h < .82) grow(oneOf('fern', k, 6, nature.fern), x, y);
      else if (h < .86) stand(oneOf('mush', k, 5, nature.mushroom), x, y);
      else if (h < .93) stand(oneOf('bushj', k, 4, s => nature.bush(s, 'juniper')), x, y);
    } else if (knoll > 0) {
      if (y < 545 && h < .4) stand(oneOf('pine', k, 6, s => nature.pine(s, .8 + (s % 3) * .13)), x, y, { tall: true, sway: 2 });
      else if (h < .62) stand(oneOf('heather', k, 6, s => nature.bush(s, 'heather')), x, y);
    } else if (north) {
      if (coast > 20 && h < .5) stand(oneOf('spruce', k, 9, s => nature.spruce(s, .72 + (s % 4) * .13)), x, y, { tall: true, sway: 1.6 });
      else if (h < .66) stand(oneOf('rockl', k, 8, s => nature.rock(s, 12 + (s * 5) % 20, 'land')), x, y);
    } else if (coast > 56 && thick > .56 && h < .4) {
      // The meadow keeps a few broad trees.
      if (cellDice(cx, cy, 6) < .5) stand(oneOf('oak', k, 5, s => nature.oak(s, .85 + (s % 3) * .12)), x, y, { tall: true, sway: 1.6 });
      else stand(oneOf('birch', k, 6, s => nature.birch(s, .8 + (s % 3) * .12)), x, y, { tall: true, sway: 2.4 });
    } else if (coast > 46 && h < .1) stand(oneOf('bush', k, 6, s => nature.bush(s, s % 3 ? 'leaf' : 'berry')), x, y, { sway: 1.4 });
    else if (coast > 46 && h < .13) stand(oneOf('rockl', k, 8, s => nature.rock(s, 12 + (s * 5) % 20, 'land')), x, y);
    else if (coast > 40 && h > .965) grow(oneOf('fox', k, 4, nature.foxglove), x, y, { sway: 1.8 });
  }
  // Bushes tucked under the forest's bank.
  for (let cx = 0; cx < 60; cx++) {
    const x = 620 + cx * 14 + hash(cx, 5) * 8;
    if (hash(cx, 6) < .35) continue;
    let y = 720;
    while (y > 560 && terraceAt(0, x, y) <= 0) y--;
    y += 27 + hash(cx, 7) * 5;
    if (coastAt(x, y) < 60) continue;
    const kind = hash(cx, 8);
    if (kind < .5) stand(oneOf('bush', hash(cx, 9), 6, s => nature.bush(s, s % 3 ? 'leaf' : 'berry')), x, y, { sway: 1.4 });
    else if (kind < .75) grow(oneOf('fern', hash(cx, 9), 6, nature.fern), x, y);
    else stand(oneOf('rockl', hash(cx, 9), 8, s => nature.rock(s, 12 + (s * 5) % 20, 'land')), x, y);
  }
  // Grass, flowers in drifts, the beach's finds.
  for (let cy = Math.floor(HOME.y0 / 8); cy < HOME.y1 / 8; cy++) for (let cx = Math.floor(HOME.x0 / 11); cx < HOME.x1 / 11; cx++) {
    const x = cx * 11 + cellDice(cx, cy, 11) * 9, y = cy * 8 + cellDice(cx, cy, 12) * 7, coast = coastAt(x, y);
    if (coast < 3) continue;
    const pond = pondAt(x, y), h = cellDice(cx, cy, 13), k = cellDice(cx, cy, 14);
    if (pond > 0) { if (pond > 5 && h < .1 && far(x, y, [776, 856], 34)) grow(oneOf('lily', k, 5, nature.lily), x, y, { noShadow: true, ...lying(11) }); continue; }
    if (pond > -9 && pond < -2) { if (h < .5 && (y < 850 || h < .12) && far(x, y, [776, 838], 46)) grow(oneOf('reed', k, 4, nature.reeds), x, y, { sway: 2.4 }); continue; }
    // Not on the pond's rim of mud.
    if (pond > -4) continue;
    const up = terraceAt(0, x, y), bank = Math.min(Math.abs(up), Math.abs(terraceAt(1, x, y)));
    if (bank < 5 || (up < 0 && terraceAt(0, x, y - 22) > 0)) continue;
    const beach = 7 + clamp((y - 760) / 180) * 40, near = coast < beach + 2 + wobble(x, y, 40, 41) * 9;
    if (near && y > 640) {
      // Up out of the waves' reach.
      if (coast > Math.max(beach - 9, 14) && h < .34) grow(oneOf('dune', k, 4, s => nature.tuft(s, 'dune')), x, y, { noShadow: true, sway: 1.9 });
      else if (h > .985) stand(oneOf('shell', k, 6, nature.shell), x, y, { noShadow: true, ...lying(5) });
      else if (h > .981 && coast > 8) stand(oneOf('drift', k, 4, nature.driftwood), x, y, lying(8));
      continue;
    }
    const drift = noise(x / 44 + 60, y / 32 + 12), lush = noise(x / 36 + 5, y / 26 + 77);
    if (up < 0 && drift > .63 && h < .42) {
      const kind = Math.floor(noise(x / 120 + 7, y / 90 + 3) * 5.999) % 5;
      grow(oneOf(`flower${kind}`, k, 4, s => nature.flower(s, cellDice(cx, cy, 15) < .8 ? kind : (kind + 1) % 5)), x, y, { noShadow: true, sway: 1.7 });
    } else if (lush > .5 && h < (up > 0 ? .3 : .44)) grow(oneOf(up > 0 ? 'moss' : 'tuft', k, 5, s => nature.tuft(s, up > 0 ? 'moss' : 'grass')), x, y, { noShadow: true, sway: 1.7 });
  }
  // Rocks along the water, and what grows on the bed.
  for (let cy = Math.floor(HOME.y0 / 15); cy < HOME.y1 / 15; cy++) for (let cx = Math.floor(HOME.x0 / 19); cx < HOME.x1 / 19; cx++) {
    const x = cx * 19 + cellDice(cx, cy, 21) * 15, y = cy * 15 + cellDice(cx, cy, 22) * 12, coast = coastAt(x, y);
    if (coast > -2) continue;
    const z = depthAt(x, y), h = cellDice(cx, cy, 23), k = cellDice(cx, cy, 24), reef = reefAt(x, y);
    const rocky = y < 600 && x < 1540 && x > 400 ? .2 : .012;
    if (coast > -30 && reef < .2 && h < rocky) { stand(oneOf('rocks', k, 9, s => nature.rock(s, 14 + (s * 7) % 28, 'sea')), x, y, { mirror: true }); block(x, y, 16, 7); continue; }
    if (tableAt(x, y) > -22 || sunkAt(x, y) || ledgeAt(x, y)) continue;
    if (reef > .35) { if (h < .015) beds.push({ x, y, s: oneOf('coral', k, 14, nature.coralHead), deep: Math.max(20, z - 20) }); if (weedAt(x, y) < .56) continue; }
    if (z > 170) continue;
    const weed = weedAt(x, y);
    if (z > 48 && weed > .56 && h < .5) beds.push({ x, y, s: oneOf('kelp', k, 6, nature.kelp), sway: ROCK, deep: Math.max(20, z - 34) });
    else if (z > 14 && weed > .46 && h < .42) beds.push({ x, y, s: oneOf('sgrass', k, 5, nature.seagrass), sway: ROCK, deep: Math.max(8, z - 8) });
    else if (z < 60 && h > .985) beds.push({ x, y, s: oneOf('shell', k, 6, nature.shell), deep: z });
    else if (z > 40 && h > .975) beds.push({ x, y, s: oneOf('rockl2', k, 5, s => nature.rock(s, 10 + s * 3, 'sea')), deep: Math.max(20, z - 12) });
  }
}
/** The reef tables' gardens (`gardensOf` in map.ts), thick in their middles, which shine after dark; on the bare rock between them a star, a clam or an urchin now and then. */
function plant(): void {
  for (let cy = Math.floor(HOME.y0 / 13); cy < HOME.y1 / 13; cy++) for (let cx = Math.floor(HOME.x0 / 16); cx < HOME.x1 / 16; cx++) {
    const x = cx * 16 + (cy & 1) * 8 + cellDice(cx, cy, 31) * 8, y = cy * 13 + cellDice(cx, cy, 32) * 7, t = tableAt(x, y);
    if (t < 7 || coastAt(x, y) > -12) continue;
    const h = cellDice(cx, cy, 33), k = cellDice(cx, cy, 34), bed = gardenAt(x, y), deep = 6;
    if (bed && h < bed.how * .92) {
      const kind = cellDice(cx, cy, 35) < .2 ? bed.garden.other : bed.garden.kind;
      if (kind === 1) { const all = [0, 1, 2, 3].map(f => aglow(oneOf(`rose${f}`, k, 4, s => life.coral(1, s, f)))), off = k * 4; beds.push({ x, y, s: moving(all, 1.8, off), deep }); }
      else beds.push({ x, y, s: aglow(oneOf(`coral${kind}`, k, 5, s => life.coral(kind, s))), deep });
    } else if (h > .965) beds.push({ x, y, s: oneOf('star', k, 4, life.starfish), deep: deep + 6 });
    else if (h > .95) beds.push({ x, y, s: oneOf('clam', k, 2, life.clam), deep });
    else if (h > .925) beds.push({ x, y, s: oneOf('urchin', k, 3, nature.urchin), deep: deep + 6 });
  }
}

/** Whether a spot is on a bank's stone face, or right at its foot. */
const onFace = (x: number, y: number): boolean => [0, 1].some(q => terraceAt(q, x, y) <= 0 && [4, 8, 12, 16, 20, 22].some(d => terraceAt(q, x, y - d) > 0));

/** Remove plants rooted on a cliff face or drawn over something behind them. */
function weedOut(): void {
  const solid: { x0: number; y0: number; key: number; s: Sprite }[] = [];
  for (const th of things) {
    if (grown.has(th) || th.rides) continue;
    const s = framesOf(th.s)[0];
    solid.push({ x0: th.x - s.ax, y0: th.y - s.ay, key: th.y + (th.over ?? 0), s });
  }
  const covers = (p: Thing): boolean => {
    const s = p.s as Sprite, x0 = p.x - s.ax, y0 = p.y - s.ay, near = solid.filter(o => o.key <= p.y && o.x0 < x0 + s.w && o.x0 + o.s.w > x0 && o.y0 < y0 + s.h && o.y0 + o.s.h > y0);
    if (!near.length) return false;
    for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
      if (!s.px[j * s.w + i]) continue;
      const x = x0 + i, y = y0 + j;
      if (near.some(o => { const u = x - o.x0, v = y - o.y0; return u >= 0 && v >= 0 && u < o.s.w && v < o.s.h && o.s.px[v * o.s.w + u] !== 0; })) return true;
    }
    return false;
  };
  const stays = things.filter(th => !grown.has(th) || !([-5, 0, 5].some(d => onFace(th.x + d, th.y)) || covers(th)));
  things.length = 0;
  for (const th of stays) things.push(th);
}

/** Rocks awash block swimming. */
export const reefs: Foot[] = [];
const block = (x: number, y: number, w: number, d: number): void => { reefs.push({ x0: x - w / 2, x1: x + w / 2, y0: y - d, y1: y + 1 }); };

setDown();
sow();
plant();
more({ stand, oneOf, beds });
weedOut();
// Keep the original 64-pixel bands as the tie-breaker for overlapping shadows and reflections.
things.sort((a, b) => Math.floor(a.y / 64) - Math.floor(b.y / 64));
beds.sort((a, b) => a.y - b.y);

/* ------------------------------------------------------------------ in view */

export const scenery = new Scenery(things, beds, lamps);
