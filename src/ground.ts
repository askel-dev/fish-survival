import { CHUNK } from './chunks';
import { closeBlock, grain, mix, octave, openBlock, rolling, wobbly } from './field';
import { clamp, hash, lerp, noise } from './grid';
import { P } from './palette';
import { ink, type Color } from './kit';
import {
  FALL, RISE, TERRACE_COUNT, WORLD, coastAt, depthAt, gardenAt, ledgeAt, pondAt, reefAt, sideDepth, soft, steepNear, tableAt, terraceAt, topDepth, weeds,
} from './map';

/*
 * Each terrain tile caches the depth and material needed for collisions and lighting, and its colours once painted.
 * A worker makes the tiles ahead of the view (`warmTerrain`). What is asked for before it is there is made on the spot,
 * and is the same: a tile depends on nothing but its place in the world.
 */
// Smaller terrain tiles spread the cost of exploring a new chunk over several frames.
export const TILE = CHUNK / 4;
const IN = TILE - 1;
const enum M {
  Sea, Pond, Sand, Grass, Moss, Rock, Face, Mud, Table, TableRim, Ledge, Side,
  GrassEdge, SandEdge, RockEdge, EarthEdge,
}

export interface Tile {
  /** The world pixel of its top left. */
  x0: number; y0: number;
  /** The frame it was last read in. */
  used: number;
  /** Zero until this pixel is painted. */
  readonly col: Uint32Array;
  readonly material: Uint8Array;
  /** Coast distance, wall depth, lip or edge shade, depending on material. */
  readonly detail: Float32Array;
  readonly depth: Uint8Array;
  /** Pixels from the water's edge, out to sea positive, kept within ±100. */
  readonly shore: Int8Array;
  /** 1 on open grass, where the wind shows; 2 in the forest; 3 on sand; 0 elsewhere. */
  readonly kind: Uint8Array;
  /** How many pixels, from the first on, are known to be painted. */
  painted: number;
}
const area = TILE * TILE;
/** A tile whose arrays all lie in one buffer, so a worker can hand it over whole. */
const tileOn = (x0: number, y0: number, all = new ArrayBuffer(area * 12), painted = 0): Tile => ({
  x0, y0, used: 0, painted, col: new Uint32Array(all, 0, area), detail: new Float32Array(all, area * 4, area), depth: new Uint8Array(all, area * 8, area),
  shore: new Int8Array(all, area * 9, area), kind: new Uint8Array(all, area * 10, area), material: new Uint8Array(all, area * 11, area),
});
/** A spot's place in its tile's arrays. */
export const inTile = (x: number, y: number): number => (Math.floor(y) & IN) * TILE + (Math.floor(x) & IN);

/** A tile is worked out with some of what is round it: as far up as a cliff's foot can be from its lip, two rows below, and to the left. */
const PAD = RISE + 6, LEFT = 3, TW = LEFT + TILE, TH = PAD + TILE + 2;
/** Which terraces a spot is on, a bit for each. */
const risen = new Uint8Array(TW * TH);
const mat = new Uint8Array(TW * TH), tableF = new Float32Array(TW * TH), sideD = new Uint8Array(TW * TH), coastF = new Float32Array(TW * TH), faceD = new Uint8Array(TW * TH), lipF = new Float32Array(TW * TH);
/** A drop's ledges: how deep the top at a spot is (0: none); and where a ledge's south side shows, how many rows under its lip, of how many, and how deep that lip. */
const ledgeZ = new Uint8Array(TW * TH), wallD = new Uint8Array(TW * TH), wallN = new Uint8Array(TW * TH), wallZ = new Uint8Array(TW * TH);

const g = P.grass, sand = P.sand, rock = P.rock, moss = P.moss, earth = P.earth, weed = P.weed;

/** The turf's five patches, each with its shade and its light: closer together than the ramp, so a meadow is one thing. */
const turf: readonly (readonly Color[])[] = [
  ['#357849', '#3f8250', '#56985a'], ['#3f8250', '#4a8e52', '#61a259'], ['#4a8e52', '#569a54', '#76b05c'], ['#569a54', '#66a857', '#8cbc5c'], ['#66a857', '#7ab45a', '#a4cb66'],
].map(t => t.map(ink));
/** Where the meadow has gone to seed: olive, then ochre, laid in broad dabs. */
const dry: readonly (readonly Color[])[] = [['#5f8a44', '#71994a', '#93b356'], ['#83994a', '#98a850', '#b9c264'], ['#a89a4c', '#bda857', '#d6c272']].map(t => t.map(ink));
/** A tone from a ramp, held to its ends. */
const tone = (r: readonly Color[], k: number): Color => r[k < 0 ? 0 : k >= r.length ? r.length - 1 : k | 0];

const beachEdge = octave(wobbly(40, 41)), beachFine = octave(wobbly(8, 42));
/** How wide the beach is at a spot: broad to the south and in the cove, a strip of stones to the north. */
function beachWidth(x: number, y: number): number {
  const south = clamp((y - 760) / 180), cove = clamp((170 - Math.hypot(x - 1420, y - 790)) / 80), west = clamp((620 - x) / 90) * clamp((y - 640) / 80);
  const islet = x < 420 || y > 1040 || x > 1600 ? .75 : 0;
  return 7 + Math.max(south * .9, cove, west * .55, islet) * 40 + beachEdge(x, y) * 9 + beachFine(x, y) * 2.5;
}

/** Little tufts drawn into the turf: how much lighter or darker than its patch a pixel is. */
function tuftAt(x: number, y: number): number {
  const cy = Math.floor(y / 6), cx = Math.floor((x + (cy & 1) * 5) / 9), h = hash(cx, cy);
  if (h > .52) return 0;
  const px = x + (cy & 1) * 5 - cx * 9 - 2 - Math.floor(hash(cx + 7, cy) * 4), py = y - cy * 6 - 2 - Math.floor(hash(cx, cy + 9) * 2);
  if (h < .3) {
    // A little V of blades with its shade at the root.
    if (py === 0 && (px === 0 || px === 2)) return 1;
    if (py === 1 && (px === 0 || px === 1 || px === 2)) return px === 1 ? -1 : 1;
    if (py === 2 && px === 1) return -1;
  } else if (py === 0 && px >= 0 && px < 3) return -1;
  return 0;
}

function grassColor(x: number, y: number): Color {
  // Blades: each column starts its patch a row or three sooner or later, so patches meet in tufts.
  const by = y + hash(x, y >> 3) * 4;
  const n = soft(x, by * 1.5, 44, 1) * .64 + soft(x, by * 1.5, 14, 2) * .36;
  // A dab is a dozen pixels across with a ragged end, so the edge of a dry patch is painted, not blurred.
  const row = Math.floor(by / 5), dab = Math.floor((x + hash(row, 77) * 13) / 13), warm = soft(dab * 13, row * 7.5, 62, 18) * .72 + soft(dab * 13, row * 7.5, 20, 19) * .28 + (hash(dab, row + 40) - .5) * .09;
  if (warm > .6) return dry[warm > .72 ? 2 : warm > .655 ? 1 : 0][tuftAt(x, y) + 1];
  return turf[n > .69 ? 4 : n > .56 ? 3 : n > .43 ? 2 : n > .31 ? 1 : 0][tuftAt(x, y) + 1];
}
function mossColor(x: number, y: number): Color {
  const by = y + hash(x, y >> 2) * 3, n = soft(x, by * 1.5, 28, 3) * .62 + soft(x, by * 1.5, 9, 4) * .38;
  const t = tuftAt(x, y);
  if (n > .7) return tone(g, 2 + t);
  return tone(moss, (n > .5 ? 3 : n > .3 ? 2 : 1) + t);
}
const drifts = mix(0, [.65, rolling(40, 5, 1.6)], [.35, rolling(12, 6, 1.6)]), ripply = octave(rolling(46, 7)), rippleTurn = octave(grain(16, 16));
function sandColor(x: number, y: number, coast: number): Color {
  if (coast < 4) return sand[1];
  const n = drifts(x, y);
  let k = n > .58 ? 4 : 3;
  // Wind ripples, only in patches.
  if (ripply(x, y) > .54 && Math.sin((y + x * .22 + rippleTurn(x, y) * 16) * .9) > .86) k--;
  if (coast < 9 + noise(x / 9, 3) * 4) k = 2;
  const h = hash(x, y);
  if (h > .9985) return P.cream[4];
  if (h < .003) return sand[2];
  return sand[k];
}
const plate = octave(grain(13, 8, 70)), plateFine = octave(grain(5, 4, 0, 30)), cracks = octave(grain(17, 11, 5, 5));
/** Flat stone: angular plates with cracks between them. */
function rockColor(x: number, y: number): Color {
  const n = plate(x, y), m = plateFine(x, y);
  const crack = Math.abs(cracks(x, y) - .5) < .025;
  return crack ? rock[2] : tone(rock, (n > .6 ? 5 : n > .36 ? 4 : 3) - (m > .78 ? 1 : 0));
}
/** The bank's south face, `d` rows under its lip: blocks of stone, lit at the top, mossy in the joints. */
function faceColor(x: number, d: number): Color {
  const lip = 3 + Math.floor(hash(x, 5) * 2.4) + (noise(x / 7, 9) > .55 ? 2 : 0);
  if (d <= lip) return d <= lip - 2 ? g[2] : g[1];
  // Blocks as they broke: some twice as wide as others, their courses stepping up and down along the bank.
  const course = d + Math.floor(noise(x / 23, 31) * 7), row = course < 9 ? 0 : course < 16 ? 1 : 2, top = [0, 9, 16][row], tall = [9, 7, 12][row];
  const warp = (q: number) => q + noise(q / 13 + row * 7, 3 + row) * 17, col = Math.floor(warp(x) / 12);
  const h = hash(col * 3 + row, row * 7), left = Math.floor(warp(x - 1) / 12) !== col, right = Math.floor(warp(x + 1) / 12) !== col, inY = course - top;
  let k = 3 + (h > .6 ? 1 : h < .3 ? -1 : 0);
  if (inY <= 0) k++;
  if (left) k++;
  if (right || inY === tall - 1) k -= 2;
  if (d > RISE - 5) k--;
  if (d === lip + 1) k = 1;
  if (h > .82 && inY < 3 && d < RISE - 3) return moss[2 + (inY === 0 ? 1 : 0)];
  return tone(rock, k);
}
const pale = mix(0, [.6, rolling(24, 21, 1.2)], [.4, rolling(8, 22, 1.2)]);
/** A reef table's top: pale coral sand and old rock, pitted, and stained pink where a garden grows, with a lit rim to the north and west. */
function tableColor(x: number, y: number, t: number, lip: number): Color {
  if (lip === 1) return rock[2];
  if (lip === 2) return sand[5];
  if (t < 1.6) return sand[2];
  const n = pale(x, y), h = hash(Math.floor(x / 2), Math.floor(y / 2));
  if (h > .987) return rock[3];
  if (n > .62 && gardenAt(x, y)) return P.heather[4];
  if (n > .58) return rock[5];
  if (n > .44) return sand[4];
  if (n > .3) return sand[3];
  return n > .25 ? rock[4] : P.cream[2];
}
const bare = mix(0, [.6, rolling(22, 24, 1.2)], [.4, rolling(7, 25, 1.2)]);
/** A drop's ledge: like a table's top on the highest, bare dark rock on those below, so the pale coral on it still stands out with all that water over it. */
function ledgeColor(x: number, y: number, z: number, lip: number): Color {
  if (lip || z < 60) return tableColor(x, y, 9, lip);
  const n = bare(x, y);
  return n > .7 ? sand[3] : n > .56 ? rock[3] : n > .36 ? rock[2] : rock[1];
}
const crusted = octave(rolling(11, 23, 1.6));
/** Its side: ledges of dark rock, crusted here and there. */
function sideColor(x: number, y: number, d: number): Color {
  const warp = x + noise(x / 11, 47) * 15, col = Math.floor(warp / 10), h = hash(col, 91), ledge = (d + Math.floor(h * 5)) % 6, joint = Math.floor((x - 1 + noise((x - 1) / 11, 47) * 15) / 10) !== col;
  let k = d < 3 ? 4 : d < 9 ? 3 : 2;
  if (ledge === 0) k++;
  if (ledge === 5 || joint) k--;
  const crust = crusted(x, y);
  if (crust > .68 && d > 2) return P.heather[ledge === 0 ? 3 : 2];
  if (crust < .25 && d > 2) return weed[ledge === 0 ? 3 : 2];
  return tone([rock[0], P.shingle[0], P.shingle[1], P.shingle[2], P.shingle[3], P.shingle[4]], k);
}
const rippleBend = octave(grain(22, 22, 0, 0, 20)), banks = mix(0, [.65, rolling(34, 8, 1.3)], [.35, rolling(11, 9, 1.3)]), meadow = mix(0, [.74, weeds], [.26, rolling(12, 13)]), blades = octave(grain(2.2, 4.6)), stony = octave(rolling(25, 14, 1.2)), stones = octave(grain(6, 4));
function bedColor(x: number, y: number, z: number, reef: number, coast: number): Color {
  // Ripples in the sand, their crests running along the shore.
  const w = rippleBend(x, y);
  let k = Math.sin((y * .8 + x * .35 + w) * .62) > .72 ? 4 : 3;
  const n = banks(x, y);
  if (n > .62) k++;
  if (coast < -26 && reef < .4) {
    const grass = meadow(x, y);
    const by = blades(x, y);
    if (grass > .6 && z < 170) return tone(weed, by > .66 ? 3 : by > .34 ? 2 : 1);
    if (grass > .57 && z < 170) return sand[2];
    const stone = stony(x, y);
    if (stone > .77) { const m = stones(x, y); return tone(rock, m > .6 ? 4 : m > .35 ? 3 : 2); }
  }
  if (z > 118) k -= 1;
  return tone(sand, k);
}

const shingly = octave(rolling(24, 17)), woods = mix(0, [.7, rolling(74, 15, 1.3)], [.3, rolling(20, 16, 1.3)]), ragged = octave(grain(6, 6));
const low = (m: number): boolean => m !== M.Grass && m !== M.Moss && m !== M.Face, high = (m: number): boolean => m === M.Grass || m === M.Moss;

/** The lighthouse's islet: bare rock the sea washes over, `edge` pixels of it, with turf on top. */
const LIGHT_ISLET = { x0: 1650, y0: 1080, x1: 1870, y1: 1260, edge: 15 } as const;
const onLightIslet = (x: number, y: number): boolean => x > LIGHT_ISLET.x0 && x < LIGHT_ISLET.x1 && y > LIGHT_ISLET.y0 && y < LIGHT_ISLET.y1;

/** What a spot on land is made of, before the banks' faces are cut into it. */
function landAt(x: number, y: number, coast: number, pond: number, level: number): M {
  if (pond > 0) return M.Pond;
  if (pond > -3.4) return M.Mud;
  if (onLightIslet(x, y)) return coast < LIGHT_ISLET.edge + beachEdge(x, y) * 8 ? M.Rock : M.Grass;
  if (level === 0 && coast < beachWidth(x, y)) return y < 640 && x > 460 && x < 1530 && shingly(x, y) > .3 ? M.Rock : M.Sand;
  return level > 0 && woods(x, y) > .42 ? M.Moss : M.Grass;
}

/** Most of the world is open water with nothing standing in it, where what is round a tile can't matter. */
const steepIn = (x0: number, y0: number): boolean => steepNear(x0 - LEFT, y0 - PAD, x0 + TILE, y0 + TILE + 2);

/** Builds a tile's terrain, all but its colours, with a margin for cliff faces and neighbours across its edges. */
function prepare(to: Tile): void {
  const steep = steepIn(to.x0, to.y0);
  openBlock(to.x0 - LEFT, to.y0 - PAD);
  build(to, steep, 0, TILE, 0, TILE);
}
/** Builds columns `i0` to `i1` and rows `j0` to `j1` of it. */
function build(to: Tile, steep: boolean, i0: number, i1: number, j0: number, j1: number): void {
  const ox = to.x0 - LEFT, oy = to.y0 - PAD, wide = i1 + LEFT, tall = j1 + PAD + 2;
  let ledges = false;
  // How far down a side goes can hang on everything above it.
  for (let j = steep ? 0 : j0 + PAD - 2; j < tall; j++) for (let i = i0; i < wide; i++) {
    const x = ox + i, y = oy + j, k = j * TW + i, coast = coastAt(x, y), table = steep && coast < 0 ? tableAt(x, y) : -99, ledge = steep && coast < 0 && table <= 0 ? ledgeAt(x, y) : 0;
    tableF[k] = table; ledgeZ[k] = ledge; faceD[k] = 0;
    if (ledge) ledges = true;
    let level = 0, lip = 99, on = 0;
    if (steep && coast > 0) for (let q = 0; q < TERRACE_COUNT; q++) { const t = terraceAt(q, x, y); if (t > 0) { level = q + 1; lip = t; on |= 1 << q; } else lip = Math.min(lip, -t); }
    lipF[k] = lip; risen[k] = on;
    // Further up only what casts a face down here counts.
    if (coast <= 0 || j < PAD - 2) { coastF[k] = coast; mat[k] = coast <= 0 ? M.Sea : M.Grass; continue; }
    const pond = pondAt(x, y);
    coastF[k] = pond > -8 ? -pond : coast;
    mat[k] = landAt(x, y, coast, pond, level);
  }
  if (steep) cutFaces(ledges, i0, wide, tall); else { sideD.fill(0); wallD.fill(0); }
  for (let j = j0 + PAD; j < j1 + PAD; j++) for (let i = i0 + LEFT; i < wide; i++) settle(to, ox + i, oy + j, j * TW + i, (j - PAD) * TILE + i - LEFT);
}

/** Finds the south sides of whatever stands up: tables, ledges, terraces. */
function cutFaces(ledges: boolean, left: number, right: number, tall: number): void {
  // The reef tables' sides, under their southern lips.
  for (let i = left; i < right; i++) {
    let d = 99;
    for (let j = 0; j < tall; j++) {
      const k = j * TW + i;
      if (tableF[k] > 0) d = 0; else if (d < 99) d++;
      sideD[k] = d > 0 && d <= FALL + 5 ? d : 0;
    }
  }
  // The ledges' sides, under theirs: the bigger the step, the more of it shows. A table's own side comes before any.
  wallD.fill(0);
  if (ledges) for (let i = left; i < right; i++) {
    let d = 0, rows = 0, lip = 0, was = 255;
    for (let j = 0; j < tall; j++) {
      const k = j * TW + i, now = tableF[k] > 0 ? 0 : ledgeZ[k] || 240;
      if (was > 0 && now > was + 6) { const n = Math.round(clamp((now - was) * .3, 5, 13)); if (n > rows - d) { d = 0; rows = n; lip = was; } }
      if (now <= lip) rows = 0;
      if (d < rows) { d++; if (sideD[k] === 0 || sideD[k] > FALL) { wallD[k] = d; wallN[k] = rows; wallZ[k] = lip; } }
      was = now;
    }
  }
  // The banks' faces: under a terrace's southern lip.
  for (let q = 0; q < TERRACE_COUNT; q++) for (let i = left; i < right; i++) {
    let d = 99;
    for (let j = 0; j < tall; j++) {
      const k = j * TW + i;
      if (mat[k] === M.Sea) { d = 99; continue; }
      if (risen[k] >> q & 1) d = 0; else if (d < 99) d++;
      if (d > 0 && d <= RISE) {
        faceD[k] = d;
        mat[k] = M.Face;
      } else if (d > RISE && d <= RISE + 5 && !faceD[k]) faceD[k] = 100 + d - RISE;
    }
  }
}

/** Settles pixel `w` of a tile, which is `k` with the margin, from what is round it. */
function settle(to: Tile, x: number, y: number, k: number, w: number): void {
  const m = mat[k], coast = coastF[k];
  const below = mat[k + TW], below2 = mat[k + TW * 2], above = mat[k - TW], above2 = mat[k - TW * 2];
  const turf = m === M.Grass || m === M.Moss;
  let material = m, detail = coast, z = 0;
  if (m === M.Sea || m === M.Pond) {
    z = Math.round(depthAt(x, y, m === M.Sea ? coast : 1));
    const side = sideD[k], ledge = ledgeZ[k] && ledgeZ[k] < z ? ledgeZ[k] : 0, floor = ledge || z;
    if (m === M.Sea && z > 40 && tableF[k] > 0) {
      z = Math.round(Math.min(z, topDepth(x, y)));
      material = tableF[k] < 1.6 ? M.TableRim : M.Table;
      detail = sideD[k + TW] === 1 ? 1 : sideD[k + TW * 2] === 1 ? 2 : 0;
    } else if (m === M.Sea && z > 40 && side && side <= FALL) {
      z = Math.round(sideDepth(side, floor));
      material = M.Side; detail = side;
    } else if (m === M.Sea && wallD[k] && wallZ[k] < floor) {
      z = Math.round(lerp(wallZ[k] + 3, floor, (wallD[k] / wallN[k]) ** 1.3));
      material = M.Side; detail = wallD[k] + 1;
    } else if (ledge) {
      z = ledge;
      material = M.Ledge;
      detail = wallD[k + TW] === 1 ? 1 : wallD[k + TW * 2] === 1 ? 2 : 0;
      const up = (q: number) => tableF[q] > 0 || (ledgeZ[q] !== 0 && ledgeZ[q] < ledge - 6);
      if (wallD[k - TW] || wallD[k - TW * 2] || wallD[k - TW * 3] || up(k - 1) || up(k - 2) || up(k - 3)) {
        material = M.RockEdge; detail = 1; z += 8;
      }
    }
    if (m === M.Sea && floor > 39 && !wallD[k] && tableF[k] <= 0 && (side > FALL || (!side && tableF[k - 2] > 0) || (!side && tableF[k - 3] > 0))) {
      material = M.RockEdge; detail = 1; z = Math.min(255, z + 22);
    }
  } else if (m === M.Face) detail = faceD[k];
  if (turf) {
    let edge = low(below) ? 1 : low(below2) ? 2 : low(above) && lipF[k] > 2 ? 4 : -1;
    if (lipF[k] < 1.2 && below !== M.Face && ragged(x, y) > .5) edge = 1;
    if (below === M.Face) edge = 5; else if (below2 === M.Face) edge = 4;
    if (edge >= 0) { material = M.GrassEdge; detail = edge; }
  } else if (m === M.Sand || m === M.Mud || m === M.Rock) {
    if (high(above)) { material = m === M.Sand ? M.SandEdge : M.RockEdge; detail = m === M.Sand ? 1 : 2; }
    else if (high(above2) && m === M.Sand) { material = M.SandEdge; detail = 2; }
  }
  if (faceD[k] > 100 && m !== M.Sea) {
    material = turf ? M.GrassEdge : M.EarthEdge;
    detail = faceD[k] < 103 ? 0 : 1;
  }
  to.material[w] = material;
  to.detail[w] = detail;
  to.depth[w] = z;
  to.shore[w] = clamp(-coast, -100, 100);
  to.kind[w] = m === M.Grass ? 1 : m === M.Moss ? 2 : m === M.Sand ? 3 : 0;
}

export function paintGround(tile: Tile, i: number): Color {
  const x = tile.x0 + (i & IN), y = tile.y0 + Math.floor(i / TILE), d = tile.detail[i];
  switch (tile.material[i]) {
    case M.Sea: return bedColor(x, y, tile.depth[i], reefAt(x, y), d);
    case M.Pond: return tone(P.moss, noise(x / 8, y / 6) > .55 ? 2 : 1);
    case M.Table: return tableColor(x, y, 9, d);
    case M.TableRim: return tableColor(x, y, 0, d);
    case M.Ledge: return ledgeColor(x, y, tile.depth[i], d);
    case M.Side: return sideColor(x, y, d);
    case M.Sand: return sandColor(x, y, d);
    case M.Mud: return noise(x / 5, y / 4) > .5 ? earth[1] : earth[0];
    case M.Rock: return d < 4 ? rock[2] : rockColor(x, y);
    case M.Face: return faceColor(x, d);
    case M.Moss: return mossColor(x, y);
    case M.GrassEdge: return g[d];
    case M.SandEdge: return sand[d];
    case M.RockEdge: return rock[d];
    case M.EarthEdge: return earth[d];
    default: return grassColor(x, y);
  }
}

/* ------------------------------------------------------------------ the tiles there are */

// A sparse cache shared by the camera and simulation. The current frame's tiles stay pinned.
let most = 768; // 9 MiB at 32 x 32, plus any excess needed by a single frame, and more once more is asked for at a time (`warmTerrain`).
const held = new Map<number, Tile>();
const cols = (WORLD.x1 - WORLD.x0) / TILE;
const key = (x: number, y: number) => Math.floor((y - WORLD.y0) / TILE) * cols + Math.floor((x - WORLD.x0) / TILE);
const cornerOf = (n: number): number => Math.floor(n / TILE) * TILE;
const inWorld = (x: number, y: number): boolean => x >= WORLD.x0 && y >= WORLD.y0 && x < WORLD.x1 && y < WORLD.y1;
const NOWHERE = tileOn(0, 0);
NOWHERE.col.fill(rock[1]); NOWHERE.depth.fill(255); NOWHERE.shore.fill(100);
let frames = 0;

export function beginTerrainFrame(): void { frames++; }

/** Lets go of the tile that has gone unread the longest, if the cache is full. */
function makeRoom(): Tile | undefined {
  let oldest: Tile | undefined;
  if (held.size >= most) for (const tile of held.values()) if (tile.used < frames && (!oldest || tile.used < oldest.used)) oldest = tile;
  if (oldest) held.delete(key(oldest.x0, oldest.y0));
  return oldest;
}

export function tileAt(x: number, y: number): Tile {
  if (!inWorld(x, y)) return NOWHERE;
  const k = key(x, y);
  let tile = held.get(k);
  if (!tile) {
    tile = makeRoom();
    if (tile) { tile.col.fill(0); tile.painted = 0; tile.x0 = cornerOf(x); tile.y0 = cornerOf(y); }
    else tile = tileOn(cornerOf(x), cornerOf(y));
    prepare(tile);
    held.set(k, tile);
  }
  tile.used = frames;
  return tile;
}

/** Whether all of a tile has its colours, whoever painted them. */
function whole(tile: Tile): boolean {
  while (tile.painted < area && tile.col[tile.painted]) tile.painted++;
  return tile.painted === area;
}
/** The tile at a spot if it is there with all its colours. Asking makes nothing, and doesn't keep the tile from being let go. */
export function readyTile(x: number, y: number): Tile | undefined {
  const tile = inWorld(x, y) ? held.get(key(x, y)) : undefined;
  return tile && whole(tile) ? tile : undefined;
}

/* ------------------------------------------------------------------ ahead of the view */

function paint(tile: Tile): void {
  openBlock(tile.x0 - LEFT, tile.y0 - PAD);
  for (let i = tile.painted; i < area; i++) tile.col[i] ||= paintGround(tile, i);
  tile.painted = area;
}
/** A tile with all its colours, as the buffer its arrays lie in: what the worker sends. Its last eight bytes say where it is. */
export function finished(x0: number, y0: number): ArrayBuffer {
  const all = new ArrayBuffer(area * 12 + 8), tile = tileOn(x0, y0, all);
  prepare(tile); paint(tile);
  new Int32Array(all, area * 12).set([x0, y0]);
  return all;
}

/** The worker, once `warmTerrain` has asked for it; null where there can be none. */
let worker: Worker | null | undefined;
/** The tiles it has still to send, and how often each has been sounded meanwhile. */
const ordered = new Map<number, number>();
function hire(): Worker | null {
  const none = () => { worker = null; ordered.clear(); };
  try {
    worker = new Worker(new URL('./ground-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = e => deliver(e.data as ArrayBuffer);
    worker.onerror = none;
  } catch { none(); }
  return worker ?? null;
}
function order(x: number, y: number): void {
  const k = key(x, y);
  if (ordered.has(k)) return;
  ordered.set(k, 0);
  worker!.postMessage([cornerOf(x), cornerOf(y)]);
}
function deliver(all: ArrayBuffer): void {
  const [x0, y0] = new Int32Array(all, area * 12), k = key(x0, y0), made = tileOn(x0, y0, all, area), had = held.get(k);
  ordered.delete(k);
  // One made here meanwhile stays the one: it may be in use.
  if (had) { had.col.set(made.col); had.painted = area; return; }
  makeRoom();
  made.used = frames;
  held.set(k, made);
}

/** How far past the view tiles are made ahead: about as far as fish are. */
const AHEAD = 6 * TILE;
let warmed = '';
/** Has the ground round the view made before it is needed, by the worker. Where there is none, it makes or paints one tile next to the view each time. */
export function warmTerrain(x: number, y: number, w: number, h: number): void {
  if (worker === undefined) hire();
  const missing = (by: number, found: (x: number, y: number) => boolean): void => {
    const x1 = Math.min(WORLD.x1, x + w + by), y1 = Math.min(WORLD.y1, y + h + by);
    for (let ty = Math.max(WORLD.y0, cornerOf(y - by)); ty < y1; ty += TILE) for (let tx = Math.max(WORLD.x0, cornerOf(x - by)); tx < x1; tx += TILE) {
      if (!readyTile(tx, ty) && found(tx, ty)) return;
    }
  };
  if (!worker) {
    missing(TILE, (tx, ty) => { const tile = held.get(key(tx, ty)); if (tile) paint(tile); else tileAt(tx, ty); return true; });
    return;
  }
  const here = [x, y, x + w, y + h].map(cornerOf).join();
  if (here === warmed) return;
  warmed = here;
  // Room for all of it: or the first of it would be gone before the last had come.
  most = Math.max(most, Math.ceil((w + AHEAD * 2) / TILE + 1) * Math.ceil((h + AHEAD * 2) / TILE + 1));
  // Nearest first.
  for (const by of [TILE, AHEAD]) missing(by, (tx, ty) => { order(tx, ty); return false; });
}

export const kept = () => ({ tiles: held.size, mb: held.size * area * 12 / 1e6 });

const SPOT = tileOn(0, 0);
/** How deep it is at one spot of a tile that isn't there: -1 if it is no more work to make the tile. */
function sound(x: number, y: number): number {
  const i = Math.floor(x) & IN, j = Math.floor(y) & IN, k = key(x, y);
  SPOT.x0 = cornerOf(x); SPOT.y0 = cornerOf(y);
  const steep = steepIn(SPOT.x0, SPOT.y0), times = ordered.get(k)! + 1;
  ordered.set(k, times);
  if (times > (steep ? 3 : 60)) return -1;
  closeBlock();
  if (!steep) return Math.round(depthAt(SPOT.x0 + i, SPOT.y0 + j));
  build(SPOT, true, i, i + 1, j, j + 1);
  return SPOT.depth[j * TILE + i];
}

/** The tile a depth was last read from: the next is nearly always asked for close by. */
let last = NOWHERE;
export function depthOf(x: number, y: number): number {
  const i = Math.floor(x) - last.x0, j = Math.floor(y) - last.y0;
  if (i >= 0 && i < TILE && j >= 0 && j < TILE && last !== NOWHERE) { last.used = frames; return last.depth[j * TILE + i]; }
  if (worker && inWorld(x, y) && !held.has(key(x, y))) {
    order(x, y);
    const deep = sound(x, y);
    if (deep >= 0) return deep;
  }
  last = tileAt(x, y);
  return last.depth[inTile(x, y)];
}
/** Shallow because of a submerged reef, including its lip and sides. */
export function overReef(x: number, y: number): boolean {
  const m = tileAt(x, y).material[inTile(x, y)];
  return m === M.Table || m === M.TableRim || m === M.Side;
}
/** Depth evened out over a few steps each way for shadows that must not jump at every stone. */
export function bedOf(x: number, y: number): number {
  let all = 0;
  for (let j = -6; j <= 6; j += 3) for (let i = -6; i <= 6; i += 3) all += depthOf(x + i, y + j);
  return all / 25;
}
