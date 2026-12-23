import { CHUNK } from './chunks';
import { clamp, hash, lerp, noise } from './grid';
import { P } from './palette';
import { ink, type Color } from './kit';
import {
  FALL, RISE, TERRACE_COUNT, WORLD, coastAt, depthAt, gardenAt, ledgeAt, pondAt, reefAt, sideDepth, soft, tableAt, terraceAt, topDepth, weedAt, wobble,
} from './map';
import { waterAt } from './waters';

/*
 * Each terrain chunk caches the depth and material needed for collisions and lighting.
 * Fish can query depth outside the camera without painting the seabed. The view requests
 * colour only for pixels it copies to the frame, keeping it until the chunk is recycled.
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
  /** Zero until this pixel has been on screen. */
  readonly col: Uint32Array;
  readonly material: Uint8Array;
  /** Coast distance, wall depth, lip or edge shade, depending on material. */
  readonly detail: Float32Array;
  readonly depth: Uint8Array;
  /** Pixels from the water's edge, out to sea positive, kept within ±100. */
  readonly shore: Int8Array;
  /** 1 on open grass, where the wind shows; 2 in the forest; 3 on sand; 0 elsewhere. */
  readonly kind: Uint8Array;
}
const area = TILE * TILE;
const blank = (): Tile => ({
  x0: 0, y0: 0, used: 0, col: new Uint32Array(area), depth: new Uint8Array(area),
  shore: new Int8Array(area), kind: new Uint8Array(area), material: new Uint8Array(area), detail: new Float32Array(area),
});
/** A spot's place in its tile's arrays. */
export const inTile = (x: number, y: number): number => (Math.floor(y) & IN) * TILE + (Math.floor(x) & IN);

const PAD = RISE + 6, TW = TILE + 6, TH = TILE + PAD + 4;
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

/** How wide the beach is at a spot: broad to the south and in the cove, a strip of stones to the north. */
function beachWidth(x: number, y: number): number {
  const south = clamp((y - 760) / 180), cove = clamp((170 - Math.hypot(x - 1420, y - 790)) / 80), west = clamp((620 - x) / 90) * clamp((y - 640) / 80);
  const islet = x < 420 || y > 1040 || x > 1600 ? .75 : 0;
  return 7 + Math.max(south * .9, cove, west * .55, islet) * 40 + wobble(x, y, 40, 41) * 9 + wobble(x, y, 8, 42) * 2.5;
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

function grassColor(x: number, y: number, light: number): Color {
  // Blades: each column starts its patch a row or three sooner or later, so patches meet in tufts.
  const by = y + hash(x, y >> 3) * 4;
  const n = soft(x, by * 1.5, 44, 1) * .64 + soft(x, by * 1.5, 14, 2) * .36 + light;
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
function sandColor(x: number, y: number, coast: number): Color {
  if (coast < 4) return sand[1];
  const n = soft(x, y * 1.6, 40, 5) * .65 + soft(x, y * 1.6, 12, 6) * .35;
  let k = n > .58 ? 4 : 3;
  // Wind ripples, only in patches.
  if (soft(x, y, 46, 7) > .54 && Math.sin((y + x * .22 + noise(x / 16, y / 16) * 16) * .9) > .86) k--;
  if (coast < 9 + noise(x / 9, 3) * 4) k = 2;
  const h = hash(x, y);
  if (h > .9985) return P.cream[4];
  if (h < .003) return sand[2];
  return sand[k];
}
/** Flat stone: angular plates with cracks between them. */
function rockColor(x: number, y: number): Color {
  const n = noise(x / 13 + 70, y / 8), m = noise(x / 5, y / 4 + 30);
  const crack = Math.abs(noise(x / 17 + 5, y / 11 + 5) - .5) < .025;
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
/** A reef table's top: pale coral sand and old rock, pitted, and stained pink where a garden grows, with a lit rim to the north and west. */
function tableColor(x: number, y: number, t: number, lip: number): Color {
  if (lip === 1) return rock[2];
  if (lip === 2) return sand[5];
  if (t < 1.6) return sand[2];
  const n = soft(x, y * 1.2, 24, 21) * .6 + soft(x, y * 1.2, 8, 22) * .4, h = hash(Math.floor(x / 2), Math.floor(y / 2));
  if (h > .987) return rock[3];
  if (n > .62 && gardenAt(x, y)) return P.heather[4];
  if (n > .58) return rock[5];
  if (n > .44) return sand[4];
  if (n > .3) return sand[3];
  return n > .25 ? rock[4] : P.cream[2];
}
/** A drop's ledge: like a table's top on the highest, bare dark rock on those below, so the pale coral on it still stands out with all that water over it. */
function ledgeColor(x: number, y: number, z: number, lip: number): Color {
  if (lip || z < 60) return tableColor(x, y, 9, lip);
  const n = soft(x, y * 1.2, 22, 24) * .6 + soft(x, y * 1.2, 7, 25) * .4;
  return n > .7 ? sand[3] : n > .56 ? rock[3] : n > .36 ? rock[2] : rock[1];
}
/** Its side: ledges of dark rock, crusted here and there. */
function sideColor(x: number, y: number, d: number): Color {
  const warp = x + noise(x / 11, 47) * 15, col = Math.floor(warp / 10), h = hash(col, 91), ledge = (d + Math.floor(h * 5)) % 6, joint = Math.floor((x - 1 + noise((x - 1) / 11, 47) * 15) / 10) !== col;
  let k = d < 3 ? 4 : d < 9 ? 3 : 2;
  if (ledge === 0) k++;
  if (ledge === 5 || joint) k--;
  const crust = soft(x, y * 1.6, 11, 23);
  if (crust > .68 && d > 2) return P.heather[ledge === 0 ? 3 : 2];
  if (crust < .25 && d > 2) return weed[ledge === 0 ? 3 : 2];
  return tone([rock[0], P.shingle[0], P.shingle[1], P.shingle[2], P.shingle[3], P.shingle[4]], k);
}
function bedColor(x: number, y: number, z: number, reef: number, coast: number): Color {
  // Ripples in the sand, their crests running along the shore.
  const w = noise(x / 22, y / 22) * 20;
  let k = Math.sin((y * .8 + x * .35 + w) * .62) > .72 ? 4 : 3;
  const n = soft(x, y * 1.3, 34, 8) * .65 + soft(x, y * 1.3, 11, 9) * .35;
  if (n > .62) k++;
  if (coast < -26 && reef < .4) {
    const grass = weedAt(x, y) * .74 + soft(x, y, 12, 13) * .26;
    const by = noise(x / 2.2, y / 4.6);
    if (grass > .6 && z < 170) return tone(weed, by > .66 ? 3 : by > .34 ? 2 : 1);
    if (grass > .57 && z < 170) return sand[2];
    const stone = soft(x, y * 1.2, 25, 14);
    if (stone > .77) { const m = noise(x / 6, y / 4); return tone(rock, m > .6 ? 4 : m > .35 ? 3 : 2); }
  }
  if (z > 118) k -= 1;
  return tone(sand, k);
}

/** The sea floor, a water of its own's or anywhere else's. */
function floorColor(x: number, y: number, z: number, coast: number): Color {
  const own = waterAt(x, y);
  return own?.water.floor ? own.water.floor(x, y, z, own.inn) : bedColor(x, y, z, reefAt(x, y), coast);
}

/** Build terrain data with a margin for cliff faces and neighbours across chunk boundaries. */
function prepare(to: Tile): void {
  const { x0, y0 } = to;
  const ox = x0 - 3, oy = y0 - PAD;
  let ledges = false;
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    const x = ox + i, y = oy + j, k = j * TW + i, coast = coastAt(x, y), pond = coast > 0 ? pondAt(x, y) : -30;
    coastF[k] = pond > -8 ? -pond : coast;
    faceD[k] = 0;
    tableF[k] = coast < 0 ? tableAt(x, y) : -99;
    ledgeZ[k] = coast < 0 && tableF[k] <= 0 ? ledgeAt(x, y) : 0;
    if (ledgeZ[k]) ledges = true;
    let level = 0, lip = 99;
    if (coast > 0) for (let q = 0; q < TERRACE_COUNT; q++) { const t = terraceAt(q, x, y); if (t > 0) { level = q + 1; lip = t; } else lip = Math.min(lip, -t); }
    lipF[k] = lip;
    if (coast <= 0) { mat[k] = M.Sea; continue; }
    if (pond > 0) { mat[k] = M.Pond; continue; }
    if (pond > -3.4) { mat[k] = M.Mud; continue; }
    const width = beachWidth(x, y);
    if (level === 0 && coast < width) { mat[k] = y < 640 && x > 460 && x < 1530 && soft(x, y, 24, 17) > .3 ? M.Rock : M.Sand; continue; }
    const wood = level > 0 ? soft(x, y * 1.3, 74, 15) * .7 + soft(x, y * 1.3, 20, 16) * .3 : 0;
    mat[k] = wood > .42 ? M.Moss : M.Grass;
  }
  // The reef tables' sides, under their southern lips.
  for (let i = 0; i < TW; i++) {
    let d = 99;
    for (let j = 0; j < TH; j++) {
      const k = j * TW + i;
      if (tableF[k] > 0) d = 0; else if (d < 99) d++;
      sideD[k] = d > 0 && d <= FALL + 5 ? d : 0;
    }
  }
  // The ledges' sides, under theirs: the bigger the step, the more of it shows. A table's own side comes before any.
  wallD.fill(0);
  if (ledges) for (let i = 0; i < TW; i++) {
    let d = 0, rows = 0, lip = 0, was = 255;
    for (let j = 0; j < TH; j++) {
      const k = j * TW + i, now = tableF[k] > 0 ? 0 : ledgeZ[k] || 240;
      if (was > 0 && now > was + 6) { const n = Math.round(clamp((now - was) * .3, 5, 13)); if (n > rows - d) { d = 0; rows = n; lip = was; } }
      if (now <= lip) rows = 0;
      if (d < rows) { d++; if (sideD[k] === 0 || sideD[k] > FALL) { wallD[k] = d; wallN[k] = rows; wallZ[k] = lip; } }
      was = now;
    }
  }
  // The banks' faces: under a terrace's southern lip.
  for (let q = 0; q < TERRACE_COUNT; q++) for (let i = 0; i < TW; i++) {
    let d = 99;
    for (let j = 0; j < TH; j++) {
      const k = j * TW + i, x = ox + i, y = oy + j;
      if (mat[k] === M.Sea) { d = 99; continue; }
      if (terraceAt(q, x, y) > 0) d = 0; else if (d < 99) d++;
      if (d > 0 && d <= RISE) {
        faceD[k] = d;
        mat[k] = M.Face;
      } else if (d > RISE && d <= RISE + 5 && !faceD[k]) faceD[k] = 100 + d - RISE;
    }
  }
  for (let j = PAD; j < PAD + TILE; j++) for (let i = 3; i < 3 + TILE; i++) {
    const x = ox + i, y = oy + j, k = j * TW + i, w = (j - PAD) * TILE + i - 3, m = mat[k], coast = coastF[k];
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
      const low = (v: number) => v !== M.Grass && v !== M.Moss && v !== M.Face;
      let edge = low(below) ? 1 : low(below2) ? 2 : low(above) && lipF[k] > 2 ? 4 : -1;
      if (lipF[k] < 1.2 && below !== M.Face && noise(x / 6, y / 6) > .5) edge = 1;
      if (below === M.Face) edge = 5; else if (below2 === M.Face) edge = 4;
      if (edge >= 0) { material = M.GrassEdge; detail = edge; }
    } else if (m === M.Sand || m === M.Mud || m === M.Rock) {
      const high = (v: number) => v === M.Grass || v === M.Moss;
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
}

export function paintGround(tile: Tile, i: number): Color {
  const x = tile.x0 + (i & IN), y = tile.y0 + Math.floor(i / TILE), d = tile.detail[i];
  switch (tile.material[i]) {
    case M.Sea: return floorColor(x, y, tile.depth[i], d);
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
    default: return grassColor(x, y, 0);
  }
}

/* ------------------------------------------------------------------ the tiles there are */

// A sparse cache shared by the camera and simulation. The current frame's tiles stay pinned.
const CACHE_TILES = 768; // 9 MiB at 32 x 32, plus any excess needed by a single frame.
const held = new Map<number, Tile>();
const cols = (WORLD.x1 - WORLD.x0) / TILE;
const key = (x: number, y: number) => Math.floor((y - WORLD.y0) / TILE) * cols + Math.floor((x - WORLD.x0) / TILE);
const NOWHERE = blank();
NOWHERE.col.fill(rock[1]); NOWHERE.depth.fill(255); NOWHERE.shore.fill(100);
let frames = 0;

export function beginTerrainFrame(): void { frames++; }

export function tileAt(x: number, y: number): Tile {
  if (!(x >= WORLD.x0 && y >= WORLD.y0 && x < WORLD.x1 && y < WORLD.y1)) return NOWHERE;
  const k = key(x, y);
  let tile = held.get(k);
  if (!tile) {
    if (held.size >= CACHE_TILES) {
      for (const other of held.values()) {
        if (other.used < frames && (!tile || other.used < tile.used)) tile = other;
      }
    }
    if (tile) {
      held.delete(key(tile.x0, tile.y0));
      tile.col.fill(0);
    } else tile = blank();
    tile.x0 = Math.floor(x / TILE) * TILE; tile.y0 = Math.floor(y / TILE) * TILE;
    prepare(tile);
    held.set(k, tile);
  }
  tile.used = frames;
  return tile;
}

/** Prepare at most one neighbouring tile of physics data between frames. No colour is painted
 * here. That avoids a whole row of cold collision lookups when the camera crosses a tile edge. */
export function warmTerrain(x: number, y: number, w: number, h: number): void {
  const x0 = Math.max(WORLD.x0, Math.floor(x / TILE) * TILE - TILE);
  const x1 = Math.min(WORLD.x1, Math.ceil((x + w) / TILE) * TILE + TILE);
  const y0 = Math.max(WORLD.y0, Math.floor(y / TILE) * TILE - TILE);
  const y1 = Math.min(WORLD.y1, Math.ceil((y + h) / TILE) * TILE + TILE);
  for (let ty = y0; ty < y1; ty += TILE) for (let tx = x0; tx < x1; tx += TILE) {
    if (tx !== x0 && tx !== x1 - TILE && ty !== y0 && ty !== y1 - TILE) continue;
    if (!held.has(key(tx, ty))) { tileAt(tx, ty); return; }
  }
}

export const kept = () => ({ tiles: held.size, mb: held.size * area * 12 / 1e6 });

export const depthOf = (x: number, y: number): number => tileAt(x, y).depth[inTile(x, y)];
/** The same, evened out over a few steps each way: for what hangs over the bed, like a fish's shadow, which must not jump at every stone. */
export function bedOf(x: number, y: number): number {
  let all = 0;
  for (let j = -6; j <= 6; j += 3) for (let i = -6; i <= 6; i += 3) all += depthOf(x + i, y + j);
  return all / 25;
}
