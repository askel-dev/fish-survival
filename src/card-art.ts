import { Batch } from './card-gl';
import { contoursOf } from './edges';
import { RISES, haloOf } from './glow';
import { framesOf, type Moving, type Sprite } from './kit';
import { maxShadow } from './light';
import { HID, STEP, UP } from './mist';
import { scenery } from './scene';
import type { Bed } from './scene-more';
import { GLASS, STIR, patchOf, swellAt, swellGap, swellWide, thickAt, upAt } from './sea';
import { PATCHES, RECORD, ROW } from './shaders';
import { ROUND } from './shaders-scene';
import { late } from './slid';
import { lowsOf, poolOf, wadeOf, type Lamp, type Thing } from './things';
import { late as gustLate, strong } from './wind';

/*
 * What never changes, as the card keeps it: every picture on one big sheet, what is known of each, the tables the shaders
 * look things up in, and lists of everything set down in the world.
 */

interface Place { x: number; y: number }
interface Picture { w: number; h: number; px: Uint32Array | Uint8Array; place: Place }
const WIDE = 1024;
/** Lays pictures out in rows on a sheet `WIDE` across, the highest first, and says how high it comes. */
function layOut(all: readonly Picture[]): number {
  let x = 0, y = 0, row = 0;
  for (const { w, h, place } of [...all].sort((a, b) => b.h - a.h)) {
    if (x + w > WIDE) { x = 0; y += row; row = 0; }
    place.x = x; place.y = y;
    x += w; row = Math.max(row, h);
  }
  return y + row;
}

/**
 * Things to draw, from the furthest north, twelve numbers each. `a0` is the whole pixel its foot is on, and how far off
 * that it truly stands. `a1` is its picture, or the first of several that take turns, then how many, how many a second,
 * and how far on it starts. `a2` is how much it sways, then two numbers and an order that each kind has its own use for.
 */
export class Row {
  readonly batch: Batch;
  private readonly ys: Float64Array;
  /** How far any of them reaches up and down the page from the place it is sorted by. */
  private up = 0; private down = 0;
  constructor(things: readonly (Thing | Bed)[], id: (s: Sprite | Moving) => number, last: (th: Thing & Bed, n: number) => readonly [number, number, number, number], reach: (s: Sprite) => readonly [up: number, down: number], key: (th: Thing & Bed) => number = th => th.y) {
    this.batch = new Batch(12, false, Math.max(1, things.length));
    const all = things as readonly (Thing & Bed)[], sorted = all.slice().sort((a, b) => key(a) - key(b));
    this.ys = Float64Array.from(sorted, key);
    sorted.forEach((th, n) => {
      const { x, y, s } = th, X = Math.round(x), Y = Math.round(y), { frames, rate, first } = 'frames' in s ? s : { frames: [s], rate: 0, first: 0 };
      this.batch.floats.set([X, Y, x - X, y - Y, id(s), frames.length, rate, first, ...last(th, n)], this.batch.next());
      for (const f of frames) { const [up, down] = reach(f), off = key(th) - y; this.up = Math.max(this.up, up + off); this.down = Math.max(this.down, down - off); }
    });
  }
  /** Draws those that can be in view, from world row `y0` to `y1`. */
  draw(y0: number, y1: number): void {
    const from = this.first(y0 - this.down - 2);
    this.batch.draw(from, this.first(y1 + this.up + 2) - from);
  }
  private first(y: number): number {
    let a = 0, b = this.ys.length;
    while (a < b) { const m = (a + b) >> 1; if (this.ys[m] < y) a = m + 1; else b = m; }
    return a;
  }
}

/** Where a lamp's pool of light is on the sheet. */
interface Pooled { w: number; h: number; lx: number; ly: number; place: Place }
export interface Art {
  /** The sheet, 1024 wide, and the tables, 256 wide. */
  px: Uint8Array; high: number;
  tables: Float32Array; rows: number;
  beds: Row; shadows: Row; mirrors: Row; rocks: Row; bodies: Row; halos: Row;
  pools: ReadonlyMap<Lamp, Pooled>;
}

let made: Art | null = null;
/** All of it, made once. */
export function artOf(): Art { return (made ??= make()); }

function make(): Art {
  const { allThings: things, allBeds: beds, allLamps: lamps } = scenery;
  const pictures: Picture[] = [], places = new Map<object, Place>();
  const lay = (key: object, w: number, h: number, px: Picture['px']): Place => {
    let place = places.get(key);
    if (!place) { places.set(key, (place = { x: 0, y: 0 })); pictures.push({ w, h, px, place }); }
    return place;
  };
  // The frames of what moves are told of one after another, so a frame is found by counting.
  const ids = new Map<Sprite | Moving, number>(), told: Sprite[] = [];
  const id = (s: Sprite | Moving): number => {
    let at = ids.get(s);
    if (at === undefined) { ids.set(s, (at = told.length)); told.push(...framesOf(s)); }
    return at;
  };
  for (const { s } of [...things, ...beds]) { id(s); for (const f of framesOf(s)) lay(f, f.w, f.h, f.px); }

  // Round each rock in the sea: which line of foam each pixel is on, and under that the lowest row of each column.
  const rocks = things.filter(th => th.mirror && !('frames' in th.s) && th.s.w < 60), maps = new Map<Sprite, Place>();
  for (const { s } of rocks) {
    if ('frames' in s || maps.has(s)) continue;
    const w = s.w + ROUND * 2, h = s.h + ROUND * 2, px = new Uint32Array(w * (h + 1));
    contoursOf(s).forEach((spots, far) => { for (let k = 0; k < spots.length; k += 2) px[(spots[k + 1] + s.ay + ROUND) * w + spots[k] + s.ax + ROUND] = far + 1; });
    lowsOf(s).forEach((low, i) => { px[h * w + i] = low + 1; });
    maps.set(s, lay(px, w, h + 1, px));
  }
  const pools = new Map(lamps.map(l => { const { w, h, lx, ly, px } = poolOf(l.r); return [l, { w, h, lx, ly, place: lay(px, w, h, px) }]; }));

  const high = layOut(pictures), sheet = new Uint32Array(WIDE * high);
  for (const { w, h, px, place } of pictures) for (let j = 0; j < h; j++) sheet.set(px.subarray(j * w, j * w + w), (place.y + j) * WIDE + place.x);

  const rows = ROW.sprites + Math.ceil(told.length * RECORD / 256), tables = new Float32Array(rows * 256 * 4);
  const write = (row: number, k: number, ...v: readonly number[]): void => tables.set(v, (row * 256 + k) * 4);
  STIR.forEach(([rgb, k], v) => write(ROW.stir, v, ...rgb, k));
  GLASS.forEach(([rgb, k], v) => write(ROW.glass, v, ...rgb, k));
  swellAt.forEach((v, k) => write(ROW.shore, k, 0, v, swellWide[k], swellGap[k]));
  upAt.forEach((v, k) => write(ROW.surf, k, v, thickAt[k], late[k]));
  for (let row = 0; row < PATCHES; row++) for (let k = 0; k < 256; k++) write(ROW.patches + row, k, ...[0, 1, 2, 3].map(q => patchOf(k - 128, row * 4 + q)));
  strong.forEach((v, k) => write(ROW.gusts, k, v, gustLate[k]));
  STEP.forEach((v, k) => write(ROW.mist, k, v, HID[k], UP[k]));
  told.forEach((s, n) => {
    const { x, y } = places.get(s)!, { up, below } = wadeOf(s), halo = haloOf(s), map = maps.get(s), { box } = s;
    [
      [x, y, s.w, s.h], [s.ax, s.ay, up, below], halo ? [...halo.rgb, halo.r] : [], [halo?.k ?? 0, +!!s.flat, map?.x ?? 0, map?.y ?? 0],
      box ? [box.x0 - s.ax, box.x1 - s.ax, box.depth, box.height] : [], box ? [box.eave, box.pitch] : [],
    ].forEach((v, k) => write(ROW.sprites, n * RECORD + k, ...v));
  });

  const picture = (s: Sprite) => [s.ay, s.h - s.ay] as const, still = (th: Thing): boolean => !('frames' in th.s) && !!th.s.flat;
  const shining = (th: Thing): boolean => framesOf(th.s).some(s => haloOf(s));
  const under = new Set<Thing>(beds), swayOf = (th: Thing): number => th.sway ?? 0;
  return (made = {
    px: new Uint8Array(sheet.buffer), high, tables, rows, pools,
    beds: new Row(beds, id, (b, n) => [swayOf(b), b.deep ?? 40, +!!b.tuck, n + 1], picture),
    shadows: new Row(things.filter(th => !th.noShadow && !still(th)), id, th => [swayOf(th), 0, th.tall && th.sway && !th.bare ? 4 : 0, 0], s => [s.box ? s.box.depth : s.h, (s.box?.height ?? s.ay) * maxShadow.y + 1]),
    mirrors: new Row(things.filter(th => th.mirror), id, (th, n) => [swayOf(th), 0, 0, n], s => [0, s.ay + 1], th => Math.floor(th.y / 64) * 64),
    rocks: new Row(rocks, id, (_, n) => [0, 0, 0, n], s => [s.ay + ROUND, s.h - s.ay + ROUND], th => Math.floor(th.y / 64) * 64),
    bodies: new Row(things, id, (th, n) => [swayOf(th), th.rides ?? 0, +!!th.mirror * 2, n], picture, th => th.y + (th.over ?? 0)),
    halos: new Row([...beds, ...things].filter(shining), id, th => [0, under.has(th) ? RISES[Math.min(255, th.deep ?? 40)] : 1, 0, 0], s => { const r = haloOf(s)?.r ?? 0; return [s.ay + r, s.h + r]; }),
  });
}
