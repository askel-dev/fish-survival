import { clamp, hash, noise } from './grid';
import { at, fromMap, ink, put, rect, sprite, stamp, type Color, type Sprite } from './kit';
import { P } from './palette';

/*
 * Two old things on the bed, to be found by rowing over them: a small ship on her side between the southern reefs, and
 * the steps of a place that sank, with a stone cat at either hand. Both come from pictures Axel sent (a wreck with
 * torn sails, and sunken steps in a kelp garden), drawn anew as seen from above. Each is in layers, the lowest first,
 * since what stands higher has less water over it.
 */
export interface Sunk { s: Sprite; /** How far above the bed it reaches, in the map's depth. */ up: number }

const LONG = 100, BEAM = 17, LEAN = -.3, COS = Math.cos(LEAN), SIN = Math.sin(LEAN), W = 178, H = 118, CX = 82, CY = 46;
/** Half her width, `u` from the stern (0) to the bow (1). */
const beam = (u: number): number => (u < 0 || u > 1 ? -1 : BEAM * Math.min(1, .7 + u * 1.3) * (u > .52 ? Math.sqrt(Math.max(0, 1 - ((u - .52) / .48) ** 2.2)) : 1));
/** Where a spot on her deck is in the picture. */
const deck = (u: number, v: number): readonly [number, number] => { const a = (u - .46) * LONG; return [CX + a * COS - v * SIN, CY + (a * SIN + v * COS) * .74]; };

const thick = (s: Sprite, x0: number, y0: number, x1: number, y1: number, w: number, lit: Color, mid: Color, dark: Color): void => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)), flat = Math.abs(x1 - x0) > Math.abs(y1 - y0);
  for (let i = 0; i <= n; i++) for (let k = 0; k < w; k++) {
    const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
    put(s, x + (flat ? 0 : k), y + (flat ? k : 0), k === 0 ? lit : k === w - 1 ? dark : mid);
  }
};

export function wreck(): Sunk[] {
  const low = sprite(W, H, CX, CY), ship = sprite(W, H, CX, CY), grey = P.grey, wood = P.wood, sand = P.sand;
  // The sand she cleared as she settled, ragged where the weed has come back.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = Math.hypot((x - CX - 8) / 80, (y - CY - 10) / 50) + (noise(x / 9, y / 7) - .5) * .3;
    if (r < .9) put(low, x, y, r > .78 ? sand[2] : noise(x / 16 + 4, y / 6) > .56 ? sand[4] : sand[3]);
  }
  const inside = (x: number, y: number): readonly [number, number, number] => {
    const dx = x - CX, dy = (y - CY) / .74, u = (dx * COS + dy * SIN) / LONG + .46, v = -dx * SIN + dy * COS;
    return [u, v, beam(u) - Math.abs(v)];
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x - 9, y - 15)[2] > 0 && at(low, x, y)) put(low, x, y, P.shingle[0]);
  // Her mast has gone over the side, and lies on the sand with its yard and what is left of the sail.
  const [mx, my] = deck(.56, 2), ex = mx + 44, ey = my + 47, yx = mx + 31, yy = my + 33;
  for (let j = 0; j < 30; j++) for (let i = -25; i < 23; i++) {
    const x = Math.round(yx + i * .95 + j * .24), y = Math.round(yy - i * .42 + j * .66), torn = noise(i / 5 + 30, j / 5) + (j > 20 ? (j - 20) * .035 : 0) + (Math.abs(i) > 19 ? .1 : 0);
    if (torn > .7) continue;
    const fold = Math.sin(i * .62 + j * .09) + (noise(i / 3, j / 6) - .5);
    for (const q of [0, 1]) put(low, x + q, y, fold > .55 ? P.foam[2] : fold > -.35 ? P.blue[5] : P.blue[4]);
  }
  thick(low, yx - 25, yy + 11, yx + 25, yy - 11, 3, wood[4], wood[2], wood[0]);
  // Her anchor, thrown clear, and its chain.
  for (let i = 0; i <= 26; i++) { const [bx, by] = deck(.97, 0), u = i / 26, x = Math.round(bx + 2 + u * 24), y = Math.round(by + 8 + u * 20 - Math.sin(u * 3) * 7); if (i % 3 < 2) { put(low, x, y, P.rock[4]); put(low, x, y + 1, P.rock[1]); } }
  stamp(low, fromMap(['...kkk....', '...k.k....', '....k.....', '.jjjkjjjk.', '....kk....', '....jk....', 'j...jk...j', 'jk..jk..jk', '.kkkjkkkk.', '...kkkk...'], { j: P.rock[4], k: P.rock[1] }), Math.round(deck(.97, 0)[0] + 21), Math.round(deck(.97, 0)[1] + 26));

  // The hull: her near side first, then the deck over it.
  for (let x = 0; x < W; x++) {
    let edge = -1;
    for (let y = 0; y < H; y++) if (inside(x, y)[2] > 0) edge = y;
    if (edge < 0) continue;
    const u = inside(x, edge)[0], tall = Math.round(13 - Math.max(0, u - .7) * 14);
    for (let j = 1; j <= tall; j++) {
      const strake = Math.floor((j - 1) / 3), seam = (j - 1) % 3 === 2, q = Math.floor(u * 15 + strake * .4), gone = noise(x / 6 + 11, j / 4 + 3) > .8;
      let c: Color = seam ? wood[0] : strake === 0 ? wood[3] : strake === 1 ? wood[2] : wood[1];
      if (gone) c = P.ink[0];
      else if (j > 3 && j < 8 && (u * 15) % 3 < .72 && q > 2 && q < 11) c = P.ink[0];
      else if (hash(x >> 1, (j >> 1) + 7) > .9 && j > 4) c = P.cream[3];
      else if (j > tall - 3) c = P.weed[j & 1 ? 1 : 2];
      put(ship, x, edge + j, c);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v, e] = inside(x, y);
    if (e <= 0) continue;
    // A hole amidships, her ribs across it.
    const hole = Math.hypot((u - .5) / .15, (v - 2) / 10.5) + (noise(x / 4, y / 4) - .5) * .5, a = u * LONG;
    if (hole < .86 && e > 2.4) {
      const rib = a % 6.4;
      put(ship, x, y, rib < 1.7 ? (v < -2 ? wood[3] : wood[2]) : hash(x, y) > .985 ? P.gold[4] : v < -4 ? P.ink[0] : P.shingle[0]);
      continue;
    }
    if (e < 2) { put(ship, x, y, v < 0 ? grey[4] : grey[3]); continue; }
    if (e < 3) { put(ship, x, y, v < 0 ? wood[0] : wood[1]); continue; }
    // The cabin's roof at her stern, its boards across; the deck's run along her.
    const aft = u < .2, board = aft ? Math.floor(a / 3.4) : Math.floor((v + 40) / 3.4), into = aft ? a % 3.4 : (v + 40) % 3.4, long = aft ? v : a, h = hash(board, 31), butt = Math.abs((long + h * 20) % 21) < .9;
    if (aft && u > .186) { put(ship, x, y, wood[0]); continue; }
    let k = (aft ? 3 : 2) + (h > .62 ? 1 : 0) + (hole < 1.05 ? -1 : 0);
    if (into < 1 || butt) k = aft ? 1 : 0;
    const grown = noise(x / 7 + 60, y / 5 + 2);
    put(ship, x, y, grown > .7 ? P.weed[grown > .78 ? 3 : 2] : grown < .17 ? P.heather[3] : grey[clamp(k, 0, 5)]);
  }
  // The stump of her mast, and the rest of it leaning over the rail.
  thick(ship, mx, my, mx + (ex - mx) * .34, my + (ey - my) * .34, 4, wood[4], wood[2], wood[0]);
  thick(low, mx + (ex - mx) * .3, my + (ey - my) * .3, ex, ey, 4, wood[4], wood[2], wood[0]);
  rect(ship, Math.round(mx) - 1, Math.round(my) - 1, 6, 2, wood[5]);
  // Two hatches forward.
  for (const u of [.74]) { const [x, y] = deck(u, 0); rect(ship, Math.round(x) - 5, Math.round(y) - 3, 10, 7, wood[0]); rect(ship, Math.round(x) - 4, Math.round(y) - 2, 8, 4, wood[3]); rect(ship, Math.round(x) - 1, Math.round(y) - 2, 1, 4, wood[1]); }
  return [{ s: low, up: 3 }, { s: ship, up: 38 }];
}

/* ------------------------------------------------------------------ the sunken steps */

const STONE: readonly Color[] = [ink('#1c2f4c'), ink('#33506e'), ink('#5f8290'), ink('#a3b9a6'), ink('#d6dcb8'), ink('#fbf6d6')];
/** A block: `d` rows of worn top, `h` of front, `chip` for where it is broken. */
function block(s: Sprite, x: number, y: number, w: number, d: number, h: number, seed: number): void {
  for (let j = 0; j < d + h; j++) for (let i = 0; i < w; i++) {
    const chip = noise((x + i) / 4 + seed, (y + j) / 4), rim = i === 0 || j === 0, edge = (i === 0 || i === w - 1) && (j === 0 || j === d + h - 1);
    if (edge || (chip > .84 && (i < 3 || i > w - 4))) continue;
    const moss = noise((x + i) / 6 + seed * 2, (y + j) / 4 + 30);
    let k = j < d ? (rim ? 5 : i > w - 3 ? 3 : 4) : j === d ? 2 : i > w - 3 ? 0 : 1;
    if (j < d && chip < .2) k--;
    put(s, x + i, y + j, moss > .72 ? P.weed[j < d ? 3 : 1] : STONE[k]);
  }
}
/** A stone cat, sat up straight, its paws together. */
const CAT = ['.5.....4..', '.55...44..', '.555544431', '.555444431', '.5a54a4431', '.555444431', '..5544431.', '..5444431.', '.55544431.', '.555444331', '5555444331', '5555444331', '5554444331', '5554443331', '5545443321', '5545443221', '.55.442210'];
const CAT_KEY = { 0: STONE[0], 1: STONE[0], 2: STONE[1], 3: STONE[2], 4: STONE[4], 5: STONE[5], a: P.ink[0] };

export function ruin(): Sunk[] {
  const w = 136, h = 104, ax = 66, ay = 58, low = sprite(w, h, ax, ay), mid = sprite(w, h, ax, ay), top = sprite(w, h, ax, ay);
  // A court of big flags, sunk in the sand and gone at its edges.
  for (let y = 44; y < h; y++) for (let x = 0; x < w; x++) {
    // Rows of unlike height, flags of unlike width; one in five has gone, and the sand shows.
    const q = y - 44, row = q < 13 ? 0 : q < 22 ? 1 : q < 36 ? 2 : q < 45 ? 3 : 4, y0 = [0, 13, 22, 36, 45][row], tall = [13, 9, 14, 9, 15][row], warp = x + hash(row, 3) * 30, wide = [23, 17, 27, 19, 25][row], col = Math.floor(warp / wide), ix = warp - col * wide, iy = q - y0;
    const gone = Math.hypot((x - ax) / 62, (y - 68) / 36) + (hash(col, row + 9) - .5) * .6;
    if (gone > .88 || hash(col * 3 + 1, row + 20) < .18) { if (gone < 1.15 && noise(x / 9, y / 6) > .36) put(low, x, y, P.sand[noise(x / 7, y / 4) > .6 ? 5 : 4]); continue; }
    const grass = noise(x / 5 + 9, y / 4), worn = noise(x / 3, y / 3 + 70) * 1.6, tilt = hash(col, row);
    if (ix < 1 + worn || iy < 1 + worn * .5) { put(low, x, y, grass > .56 ? P.weed[2] : P.sand[3]); continue; }
    put(low, x, y, iy >= tall - 1 || ix >= wide - 1 ? STONE[1] : grass > .8 ? P.weed[3] : ix < 3 + worn ? STONE[5] : STONE[tilt > .66 ? 4 : tilt > .3 ? 3 : 2]);
  }
  // Seven steps up to a landing, each narrower than the one below, with a low wall down either side.
  for (let q = 0; q < 6; q++) {
    const y = 50 - q * 6, x0 = 34 + q, x1 = w - 38 - q, to = q < 2 ? low : q < 4 ? mid : top;
    for (let x = x0; x < x1; x++) for (let j = 0; j < 6; j++) {
      const chip = noise(x / 5 + q * 9, 4), k = j < 1 ? 5 : j < 3 ? 4 : j === 3 ? 2 : j === 4 ? 1 : 0, grown = noise(x / 6 + q * 5, j / 3 + 50);
      if (chip > .86 && j < 2) { put(to, x, y + j, STONE[1]); continue; }
      put(to, x, y + j, grown > .76 ? P.weed[j < 3 ? 3 : 1] : STONE[k]);
    }
  }
  block(top, 36, 4, 62, 16, 0, 5);
  for (let x = 36; x < 98; x++) if ((x - 36) % 15 === 0) for (let y = 5; y < 20; y++) put(top, x, y, STONE[2]);
  for (const [x, s] of [[24, 7], [96, 12]] as const) { block(mid, x, 26, 12, 24, 7, s); block(low, x - 3, 48, 16, 9, 8, s + 1); block(top, x, 6, 12, 14, 8, s + 2); }
  // What fell: a drum of a column, some blocks, and one of the two cats.
  block(low, 106, 66, 17, 8, 7, 21); block(low, 12, 78, 13, 7, 6, 23); block(low, 88, 88, 10, 5, 5, 27);
  for (let k = 0; k < 3; k++) for (let y = -5; y <= 5; y++) for (let x = 0; x < 9; x++) { const cy = 66 - k * 2 + (k === 2 ? 3 : 0), u = y / 5.4; put(low, 3 + k * 10 + x, cy + y, x === 0 ? STONE[2] : u < -.5 ? STONE[5] : u < .1 ? STONE[4] : u < .55 ? STONE[2] : STONE[0]); }
  const cat = fromMap(CAT, CAT_KEY);
  for (let y = 0; y < 22; y++) for (let x = 0; x < 13; x++) if (at(mid, 23 + x, 34 + y)) put(mid, 23 + x, 34 + y, STONE[x + y > 26 ? 0 : 1]);
  stamp(top, cat, 22, 35);
  // The other lies on its side in the sand, where it rolled.
  for (let j = 0; j < cat.h; j++) for (let i = 0; i < cat.w; i++) { const c = at(cat, i, j); if (c) put(low, 126 - j, 84 + i, c); }
  return [{ s: low, up: 30 }, { s: mid, up: 44 }, { s: top, up: 56 }];
}

export function SHEET(): { name: string; sprite: Sprite }[] {
  const all = (name: string, l: Sunk[]) => { const s = sprite(l[0].s.w, l[0].s.h, l[0].s.ax, l[0].s.ay, { flat: true }); for (const q of l) stamp(s, q.s, 0, 0); return { name, sprite: s }; };
  return [all('wreck', wreck()), all('ruin', ruin())];
}
