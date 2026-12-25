import { clamp, hash, lerp, smooth } from './grid';
export type Zone = 'shallows' | 'shelf' | 'dropoff' | 'deep' | 'reef';
import { closed, drawn, mix, octave, rolling, signed, soft, wobble, wobbly, type Box, type Pt } from './field';

/*
 * The island's plan, in world pixels (x east, y south). The coast and terraces are
 * drawn by hand as points and roughened with noise when the ground is baked (ground.ts), so to move a beach, move its
 * points. Coastal landmarks live in PLACES.
 */
export { soft, wobble, type Pt };

/**
 * The ends of the world, in whole tiles of ground (128 pixels). It can grow any way, below 0 too: nothing may count on it
 * beginning at 0/0, and nothing may be made that is as big as it is. HOME is the island and the sea round it, which is
 * what is sown over (scene.ts). Past that is the open sea.
 */
export const WORLD: Box = { x0: 0, y0: 0, x1: 3712, y1: 2944 };
export const HOME: Box = { x0: 0, y0: 0, x1: 2048, y1: 1536 };

const MAIN: readonly Pt[] = [
  [536, 600], [566, 500], [650, 420], [780, 388], [920, 372], [1060, 366], [1200, 388], [1330, 440], [1430, 520], [1496, 610],
  [1486, 690], [1420, 730], [1392, 790], [1420, 850], [1500, 872], [1560, 900], [1552, 956], [1470, 976], [1370, 950],
  [1290, 946], [1210, 976], [1120, 1006], [1000, 1022], [880, 1006], [790, 1030], [690, 1016], [610, 950], [530, 910], [480, 830], [490, 720],
];
/** The islets: the lighthouse's, the lone pine's, the reef's sandy key, rocks off the north, and one palm's a long way out. */
const ISLETS: readonly (readonly Pt[])[] = [
  [[1683, 1176], [1693, 1139], [1723, 1112], [1762, 1104], [1802, 1112], [1832, 1139], [1842, 1176], [1829, 1213], [1799, 1241], [1762, 1250], [1722, 1241], [1692, 1213]],
  [[232, 1090], [280, 1062], [340, 1076], [356, 1124], [312, 1160], [250, 1150]],
  [[1752, 470], [1806, 446], [1858, 470], [1852, 512], [1796, 528], [1750, 506]],
  [[980, 206], [1010, 196], [1036, 212], [1020, 234], [988, 232]],
  [[618, 1396], [636, 1384], [658, 1388], [664, 1404], [648, 1416], [626, 1413]],
];

/** Where the ground steps up, 20 rows each: the forest's bank, and the knoll on it. */
export const RISE = 20;
const TERRACES: readonly (readonly Pt[])[] = [
  [[606, 596], [640, 500], [740, 448], [900, 428], [1060, 424], [1200, 446], [1310, 494], [1396, 566], [1420, 630], [1370, 668], [1280, 656], [1210, 690], [1110, 676], [1020, 700], [930, 690], [850, 712], [770, 690], [690, 706], [630, 670]],
  [[664, 580], [690, 520], [752, 496], [816, 512], [842, 562], [812, 608], [746, 622], [690, 614]],
];

/**
 * Reef tables: rock standing up from the sea floor to just under the surface, its flat top crowded with coral and its
 * south side bare rock, `FALL` rows of it, with deep channels between one and the next. The reef is a cluster of them,
 * and one or two more stand off every shore, so there is always somewhere to swim to. Keep them few, with open water
 * between: there were 19, seven of them round the key, and Axel found it too much (22 December 2026: "for the reefs to
 * have that visual impact they need to be a bit more rare").
 */
export const FALL = 17;
const TABLES: readonly (readonly Pt[])[] = [
  // The reef, round its key.
  [[1716, 456], [1764, 420], [1832, 412], [1892, 442], [1908, 500], [1878, 550], [1812, 574], [1746, 560], [1706, 512]],
  [[1652, 618], [1722, 602], [1796, 622], [1832, 658], [1786, 694], [1702, 698], [1642, 668]],
  [[1628, 356], [1684, 334], [1746, 346], [1752, 378], [1694, 398], [1636, 390]],
  [[1880, 612], [1928, 602], [1954, 640], [1916, 668], [1872, 650]],
  // Off the home beach.
  [[1286, 1160], [1352, 1138], [1420, 1152], [1444, 1196], [1392, 1226], [1308, 1216]],
  [[868, 1176], [930, 1156], [984, 1180], [978, 1222], [906, 1238], [854, 1212]],
  [[640, 1146], [690, 1136], [716, 1170], [676, 1194], [630, 1178]],
  // West, north and by the light.
  [[244, 850], [304, 826], [352, 850], [348, 900], [288, 920], [238, 894]],
  [[690, 236], [752, 214], [806, 232], [796, 272], [730, 286], [680, 266]],
  [[1196, 212], [1252, 192], [1306, 214], [1290, 254], [1226, 262], [1186, 242]],
  [[1652, 1300], [1716, 1284], [1772, 1306], [1752, 1348], [1684, 1354], [1640, 1330]],
];

/** The pond by the willow: its middle and half sizes. */
export const POND = { x: 752, y: 862, rx: 63, ry: 35 };

export const PLACES = {
  willow: [668, 836] as Pt,
  lighthouse: [1762, 1217] as Pt, lonePine: [294, 1112] as Pt, key: [1802, 488] as Pt, onePalm: [640, 1402] as Pt,
};

/* ------------------------------------------------------------------ distances */

/** How far out the depth still goes by the coast: 336 pixels (`depthAt`), and the 30 its noise can take off. */
const COAST = 380;
const mainIn = octave(drawn(signed([MAIN], COAST))), isletIn = octave(drawn(signed(ISLETS, COAST))), tableIn = octave(drawn(signed(TABLES, 60)));
const terraceFields = TERRACES.map(t => signed([t], 40)), terraces = terraceFields.map((f, k) => mix(0, [1, drawn(f)], [5, wobbly(20, 5 + k)], [1.6, wobbly(7, 8 + k)]));

const shore = mix(0, [7, wobbly(26, 1)], [2.4, wobbly(9, 2)]);
/** How far inland (positive) or out to sea a spot is, in pixels, with the coast roughened. */
export function coastAt(x: number, y: number): number {
  const main = mainIn(x, y), islet = isletIn(x, y);
  if (main === -COAST && islet === -COAST) return -COAST;
  const rough = shore(x, y);
  const land = Math.max(main + rough, islet + rough * .8);
  return Math.min(land, streamAt(x, y) + rough * .22);
}
/** The brook from the grotto's fall over the sand to the lagoon: from its foot, widening as it goes. */
const BROOK: readonly Pt[] = [[1462, 679], [1465, 690], [1475, 698], [1489, 705]];
/** How far a spot is from the running water; a long way, anywhere else on the map. */
export function streamAt(x: number, y: number): number {
  if (x < 1420 || x > 1530 || y < 640 || y > 750) return 1e9;
  let best = 1e9;
  for (let i = 0; i + 1 < BROOK.length; i++) {
    const [ax, ay] = BROOK[i], vx = BROOK[i + 1][0] - ax, vy = BROOK[i + 1][1] - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy));
    best = Math.min(best, Math.hypot(x - ax - vx * t, (y - ay - vy * t) * 1.2) - 5.5 - (i + t) * 1.8);
  }
  return best;
}
/** The same without the noise and with the islets' slopes steep, for the depth. */
const outAt = (x: number, y: number): number => Math.min(-mainIn(x, y), -isletIn(x, y) * 2.1);

/** How far inside terrace `k` a spot is, roughened. */
export const terraceAt = (k: number, x: number, y: number): number => terraces[k](x, y);
export const TERRACE_COUNT = TERRACES.length;

const reefEdge = octave(wobbly(46, 21));
/** How much a spot is in the reef's waters: 0 to 1. */
export function reefAt(x: number, y: number): number {
  if (Math.abs(y - 510) > 241 || Math.abs(x - 1744) > 290) return 0;
  const d = Math.hypot((x - 1744) / 1.2, y - 510);
  return d > 240 ? 0 : smooth((212 - (d + reefEdge(x, y) * 20)) / 50);
}
/** How far a table's edge strays from its line. */
const tableRough = mix(0, [15, wobbly(44, 60)], [6, wobbly(19, 61)], [1.7, wobbly(7, 62)]);
/** How far onto a reef table's flat top a spot is, in pixels; negative off it. */
export const tableAt = (x: number, y: number): number => {
  const d = tableIn(x, y);
  return d < -40 ? d : d + tableRough(x, y);
};

/*
 * Drops: a table's reef goes on down into the dark, a ledge under a ledge, each seen through more water than the last
 * until there is nothing to see. That is what says how high over the bottom you are: the deep has no floor of its
 * own to look at. (Axel's picture of two canoes over coral began it.) Every table has one, worked out from the table:
 * the bigger it is the further its ledges go, and they go furthest the way the water deepens. Where the sea floor is
 * higher than a ledge there is only sea floor, so a table in the shallows has none to see.
 */
interface Drop {
  line: Pt[]; x: number; y: number;
  /** How far out its ledges go, how many there are, which way the deep lies (one long), and how much further they go that way than the other. */
  reach: number; ledges: number; dx: number; dy: number; leans: number;
  /** How far out of the line it is, every `NET` pixels: made when first asked for. */
  net: Float32Array | null;
  x0: number; x1: number; y0: number; y1: number;
}
/** How deep each ledge lies, the highest first. A small table has fewer, with more of a step between. */
const LEDGES = [38, 54, 71, 89, 109, 131, 156];
const deepOf = (d: Drop, k: number): number => LEDGES[Math.round(k * (LEDGES.length - 1) / Math.max(1, d.ledges - 1))];
let drops: Drop[] | null = null;
/** Every table's drop. */
export function dropsOf(): readonly Drop[] {
  return (drops ??= TABLES.map(table => {
    const line = closed(table), xs = line.map(p => p[0]), ys = line.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    // The channels between the reef's own tables stay open: there must be a way to be seen through them.
    const reach = clamp((x1 - x0 + y1 - y0) * .455, 52, 112) * (reefAt(x, y) > .5 ? .6 : 1);
    // As far as `ledgeAt` can ever put one: any less and the outermost are cut off straight.
    const far = reach * 1.9 + 24;
    let dx = 0, dy = 0, all = 0;
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, z = depthAt(x + Math.cos(a) * ((x1 - x0) / 2 + reach * .7), y + Math.sin(a) * ((y1 - y0) / 2 + reach * .7));
      dx += Math.cos(a) * z; dy += Math.sin(a) * z; all += z;
    }
    return { line, net: null, x, y, reach, ledges: clamp(Math.round(reach / 16), 3, LEDGES.length), dx: Math.cos(Math.atan2(dy, dx)), dy: Math.sin(Math.atan2(dy, dx)), leans: Math.min(.38, Math.hypot(dx, dy) / Math.max(1, all) * 2.4), x0: x0 - far, x1: x1 + far, y0: y0 - far, y1: y1 + far };
  }));
}

const NET = 4;
/**
 * How far outside a drop's closed line every fourth pixel is, negative inside it. It goes by squares of 8 x 8 of them: only
 * the few pieces of the line that can be the nearest to something in a square are looked at there.
 */
function netOf(d: Drop, w: number, h: number): Float32Array {
  const net = new Float32Array(w * h), n = d.line.length, SQUARE = 8, half = (SQUARE - 1) * NET / 2, reach = half * Math.SQRT2 * 2 + .01;
  const ax = new Float64Array(n), ay = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n), away = new Float64Array(n), near = new Int32Array(n);
  d.line.forEach(([x, y], i) => { const [bx, by] = d.line[(i + 1) % n]; ax[i] = x; ay[i] = y; vx[i] = bx - x; vy[i] = by - y; });
  const squared = (i: number, x: number, y: number): number => {
    const t = clamp(((x - ax[i]) * vx[i] + (y - ay[i]) * vy[i]) / (vx[i] * vx[i] + vy[i] * vy[i] || 1));
    return (x - ax[i] - vx[i] * t) ** 2 + (y - ay[i] - vy[i] * t) ** 2;
  };
  for (let sj = 0; sj < h; sj += SQUARE) for (let si = 0; si < w; si += SQUARE) {
    const cx = d.x0 + si * NET + half, cy = d.y0 + sj * NET + half;
    let least = Infinity, many = 0;
    for (let i = 0; i < n; i++) { away[i] = Math.sqrt(squared(i, cx, cy)); least = Math.min(least, away[i]); }
    for (let i = 0; i < n; i++) if (away[i] <= least + reach) near[many++] = i;
    for (let j = sj; j < Math.min(h, sj + SQUARE); j++) for (let i = si; i < Math.min(w, si + SQUARE); i++) {
      let best = 1e9;
      for (let k = 0; k < many; k++) best = Math.min(best, squared(near[k], d.x0 + i * NET, d.y0 + j * NET));
      net[j * w + i] = Math.sqrt(best);
    }
  }
  // Inside is where a line to the west crosses it an odd number of times.
  for (let j = 0; j < h; j++) {
    const y = d.y0 + j * NET, over: number[] = [];
    for (let i = 0; i < n; i++) { const by = d.line[(i + 1) % n][1]; if (ay[i] > y !== by > y) over.push(ax[i] + (y - ay[i]) / (by - ay[i]) * vx[i]); }
    if (over.length) for (let i = 0; i < w; i++) { let inn = false; for (const x of over) if (d.x0 + i * NET < x) inn = !inn; if (inn) net[j * w + i] *= -1; }
  }
  return net;
}
function outOf(d: Drop, x: number, y: number): number {
  const w = Math.ceil((d.x1 - d.x0) / NET) + 2, net = (d.net ??= netOf(d, w, Math.ceil((d.y1 - d.y0) / NET) + 2));
  const fx = (x - d.x0) / NET, fy = (y - d.y0) / NET, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * w + i;
  return lerp(lerp(net[k], net[k + 1], u), lerp(net[k + w], net[k + w + 1], u), v);
}
const spurs = octave(rolling(46, 72, 1.15)), steps = octave(rolling(21, 73)), stepsFine = octave(rolling(13, 74));
/** Whether anything that stands up, a table, a ledge or a terrace, can be in a box. */
export const steepNear = (x0: number, y0: number, x1: number, y1: number): boolean =>
  dropsOf().some(d => x0 <= d.x1 && x1 >= d.x0 && y0 <= d.y1 && y1 >= d.y0) || terraceFields.some(t => t.all.some(f => x0 <= (f.x0 + f.w) * 2 && x1 >= f.x0 * 2 && y0 <= (f.y0 + f.h) * 2 && y1 >= f.y0 * 2));
/** How deep the top of the highest ledge at a spot lies, or 0 where there is none: on a table itself, round what lies sunk, and past the last of them. */
export function ledgeAt(x: number, y: number): number {
  let top = 0;
  for (const d of dropsOf()) {
    if (x < d.x0 || x > d.x1 || y < d.y0 || y > d.y1) continue;
    const far = outOf(d, x, y);
    if (far - 24 > d.reach * 1.81) continue; // Further than it goes any way.
    // Broad toward the deep, narrow at its back; and it runs out in spurs with gullies between.
    const wx = x - d.x, wy = y - d.y, way = d.reach * (1 - d.leans + d.leans * (wx * d.dx + wy * d.dy) / Math.sqrt(wx * wx + wy * wy));
    if (far - 24 > way * 1.8) continue;
    const out = far - tableRough(x, y);
    if (out <= 0) return 0;
    const wide = way * (.42 + 1.16 * spurs(x, y)) * openAt(x, y);
    if (out > wide * 1.2) continue;
    const k = Math.floor(out / wide * d.ledges + (steps(x, y) - .5) * 1.7 + (stepsFine(x, y) - .5) * .7);
    if (k < d.ledges) { const z = deepOf(d, Math.max(0, k)); if (!top || z < top) top = z; }
  }
  return top;
}
/*
 * Gardens: coral grows on a reef in one to three places on its rim and nowhere else, thick in the middle, and from
 * there it spills over the lip and down the drop's ledges. The rest is bare rock, so a garden is something to come
 * upon. Each reef has two kinds of its own and one colour of plates; its neighbours have others.
 */
export interface Garden { x: number; y: number; r: number; kind: number; other: number; plate: number }
/** The kinds that go together (`coral` in nature-reef.ts), and the plates that go with them (nature-plates.ts). */
const PAIRS: readonly (readonly [kind: number, other: number, plate: number])[] = [[4, 0, 1], [1, 3, 0], [0, 2, 3], [2, 4, 2], [3, 1, 0], [5, 4, 1]];
let gardens: Garden[] | null = null;
export function gardensOf(): readonly Garden[] {
  return (gardens ??= dropsOf().flatMap((d, n) => {
    const xs = d.line.map(p => p[0]), ys = d.line.map(p => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const many = clamp(Math.round((w + h) / 115), 1, 3), [kind, other, plate] = PAIRS[n % PAIRS.length], from = Math.PI * (.25 + hash(n, 81) * .5);
    // The first is on its south side, where its wall shows; the others stand well away from it.
    return Array.from({ length: many }, (_, k) => {
      const a = from + (k / many + (k && (hash(n * 7 + k, 82) - .5) * .16)) * Math.PI * 2, swap = k === 1;
      return { x: d.x + Math.cos(a) * w * .4, y: d.y + Math.sin(a) * h * .4, r: (k ? 25 : 35) + hash(n * 7 + k, 83) * 9, kind: swap ? other : kind, other: swap ? kind : other, plate };
    });
  }));
}
const patch = octave(wobbly(17, 84));
/** The garden a spot is in and how thick it grows there, 0 to 1. Down a drop (`z` deep) it reaches further out and thins. */
export function gardenAt(x: number, y: number, z = 0): { garden: Garden; how: number } | null {
  let best: { garden: Garden; how: number } | null = null;
  for (const g of gardensOf()) {
    const r = g.r * (1 + z / 110), far = Math.hypot(x - g.x, (y - g.y) * 1.2);
    if (far > r * 1.5) continue;
    const how = clamp((1.12 - (far + patch(x, y) * 9) / r) * 3) * (1 - z / 260);
    if (how > (best?.how ?? 0)) best = { garden: g, how };
  }
  return best;
}
/** What lies on the bed to be found: the steps in the kelp off the north shore, the wreck between the southern reefs. */
export const RUIN: Pt = [592, 336], WRECK: Pt = [806, 1138];
const beyond = (x: number, y: number, [px, py]: Pt, r: number): boolean => Math.abs(x - px) > r || Math.abs(y - py) > r;
/** How much room a ledge has: none round what lies sunk, so nothing buries it. */
const openAt = (x: number, y: number): number => beyond(x, y, RUIN, 99) && beyond(x, y, WRECK, 125) ? 1 : smooth(clamp((Math.min(Math.hypot((x - RUIN[0]) / 66, (y - RUIN[1] + 4) / 50), Math.hypot((x - WRECK[0] - 6) / 78, (y - WRECK[1] - 8) / 52)) - 1) / .5));

const fall = octave(wobbly(70, 11)), fallFine = octave(wobbly(24, 12)), lagoonBed = octave(wobbly(30, 14)), soundBed = octave(wobbly(60, 15));
/** How deep the water is, 0 at the shore to 255 in the deep. */
export function depthAt(x: number, y: number, coast = coastAt(x, y)): number {
  const pond = pondAt(x, y);
  if (pond > 0) return Math.min(74, 10 + pond * 4.4);
  if (coast > 0) return 0;
  const out = outAt(x, y);
  // Past 366 the noise makes no difference any more.
  const d = out > 366.5 ? out : Math.max(-coast, out + fall(x, y) * 24 + fallFine(x, y) * 6);
  let z = d >= 336 ? 255 : d < 70 ? lerp(2, 58, (d / 70) ** .85) : d < 178 ? lerp(58, 112, (d - 70) / 108) : d < 226 ? lerp(112, 200, smooth((d - 178) / 48)) : lerp(200, 255, clamp((d - 226) / 110));
  // Off the home beach's east the cove is a wide, clear lagoon.
  if (Math.abs(x - 1490) < 157 && Math.abs(y - 792) < 131) {
    const lagoon = smooth((130 - Math.hypot((x - 1490) / 1.2, y - 792)) / 60);
    z = lerp(z, Math.min(z, 34 + lagoonBed(x, y) * 8), lagoon);
  }
  // Between its tables the reef is a sound of its own: clear, but well over anyone's head.
  const reef = reefAt(x, y);
  if (reef > 0) z = lerp(z, Math.min(z, 138 + soundBed(x, y) * 26), reef);
  const past = openSea(x, y);
  // The open sea's floor rises and falls slowly, a screen or two from one swell of it to the next. It stays the deep's: never a bottom to see.
  if (past > 0) z = Math.min(z, lerp(255, openFloor(x, y), past));
  return clamp(z, 1, 255);
}
// The two finer ones lie slantwise, as the light falls.
const swell = mix(60, [120, rolling(940, 33)], [135, rolling(250, 34, 1.5, .5)], [66, rolling(84, 35, 1.5, .5)]);
const openFloor = (x: number, y: number): number => Math.max(170, swell(x, y));
const seaEdge = octave(wobbly(190, 31));
/** How much a spot is open sea, where there is next to nothing: 0 in the island's waters, 1 from some 350 pixels past HOME's end, which comes and goes so that no line shows. */
export function openSea(x: number, y: number): number {
  const out = Math.max(HOME.x0 - x, x - HOME.x1, HOME.y0 - y, y - HOME.y1);
  return out <= 0 ? 0 : out >= 420 ? 1 : smooth((out - 70 + seaEdge(x, y) * 70) / 280);
}
const pondEdge = octave(wobbly(15, 31));
/** How far inside the pond a spot is. */
export function pondAt(x: number, y: number): number {
  if (Math.abs(x - POND.x) > POND.rx * 1.61 || Math.abs(y - POND.y) > POND.ry * 1.61) return -30;
  const r = Math.hypot((x - POND.x) / POND.rx, (y - POND.y) / POND.ry);
  return r > 1.6 ? -30 : (1 - r) * POND.ry + pondEdge(x, y) * 3.4;
}

const topBed = octave(wobbly(30, 63));
/** How deep a table's top lies, and its side `d` rows under its lip. */
export const topDepth = (x: number, y: number): number => 19 + topBed(x, y) * 7;
export const sideDepth = (d: number, floor: number): number => Math.min(floor, lerp(16, Math.max(58, floor * .62), (d / FALL) ** 1.3));

/** The zone the water at a spot belongs to, or null on land. */
export function zoneOf(x: number, y: number, depth: number): Zone | null {
  if (depth <= 0) return null;
  if (reefAt(x, y) > .5) return 'reef';
  if (tableAt(x, y) > 0) return 'shelf';
  // What lives over a drop is what lived there before it had ledges.
  if (depth < 202 && (ledgeAt(x, y) || ledgeAt(x, y - 6) || ledgeAt(x, y - 13))) {
    const floor = depthAt(x, y);
    let side = 1;
    while (side <= FALL && tableAt(x, y - side) <= 0) side++;
    depth = side <= FALL ? Math.round(sideDepth(side, floor)) : floor;
  }
  return depth < 58 ? 'shallows' : depth < 114 ? 'shelf' : depth < 202 ? 'dropoff' : 'deep';
}

export const weeds = rolling(50, 12, 1.25);
/** How thick the weed grows on a spot of the bed, 0 to 1: over .58 it is a meadow. */
export const weedAt = octave(weeds);

/** A number for a cell, always the same: where things stand. */
export const cellDice = (cx: number, cy: number, k: number): number => hash(cx * 131 + k * 17, cy * 197 + k * 5);
