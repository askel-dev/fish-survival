import { hash, lerp, noise } from './grid';

/*
 * How far in (positive) or out of a drawn shape a spot is, in world pixels: the coast, the terraces, the reef tables. It is worked out ahead for every second pixel of the box round the shapes, and only as far out as
 * anyone asks (`past`), so the sea between them costs nothing however big it is.
 */
export type Pt = readonly [number, number];
export interface Box { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

/** A closed smooth line through `pts` (Catmull-Rom), as many short straight ones. */
export function closed(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    for (let k = 0; k < 10; k++) {
      const t = k / 10, t2 = t * t, t3 = t2 * t;
      const q = (j: 0 | 1) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      out.push([q(0), q(1)]);
    }
  }
  return out;
}

interface Field { x0: number; y0: number; w: number; h: number; d: Float32Array }
export interface Fields { past: number; all: Field[] }

/** Fills the shape into a field's mask. */
function fill(mask: Uint8Array, { x0, y0, w, h }: Field, shape: readonly Pt[]): void {
  const n = shape.length, px = Float64Array.from(shape, p => p[0]), py = Float64Array.from(shape, p => p[1]);
  for (let y = 0; y < h; y++) {
    const wy = (y + y0) * 2 + 1, xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0, ay = py[i], by = py[j];
      if (ay <= wy !== by <= wy) xs.push(px[i] + ((wy - ay) / (by - ay)) * (px[j] - px[i]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k] / 2) - x0); x <= Math.min(w - 1, Math.floor(xs[k + 1] / 2) - x0); x++) mask[y * w + x] = 1;
    }
  }
}

/**
 * How far every cell is from the nearest one holding `value`, up to `far` cells: past that the number is only sure to be more.
 * First straight up and down each column, then along each row over what the columns found (Felzenszwalb).
 */
function distanceTo(mask: Uint8Array, value: 0 | 1, w: number, h: number, far: number): Float32Array {
  const NONE = 1e4, up = new Int32Array(w * h).fill(NONE), out = new Float32Array(w * h).fill(far * 2 + 2);
  for (let i = 0; i < w * h; i++) up[i] = mask[i] === value ? 0 : i < w ? NONE : up[i - w] + 1;
  for (let i = w * (h - 1) - 1; i >= 0; i--) if (up[i + w] + 1 < up[i]) up[i] = up[i + w] + 1;
  // The parabolas nearest along the row: where each stands, its height, and where it takes over from the one before.
  const v = new Int32Array(w), f = new Float64Array(w), z = new Float64Array(w + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    // A row that holds nothing else is all 0.
    if (!mask.subarray(row, row + w).includes(value ? 0 : 1)) { out.fill(0, row, row + w); continue; }
    let k = -1;
    for (let q = 0; q < w; q++) {
      const d = up[row + q];
      if (d > far) continue;
      let s = -Infinity;
      for (; k >= 0; k--) {
        s = (d * d + q * q - (f[k] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        if (s > z[k]) break;
      }
      if (k < 0) s = -Infinity;
      k++;
      v[k] = q; f[k] = d * d; z[k] = s; z[k + 1] = Infinity;
    }
    if (k < 0) continue;
    k = 0;
    for (let q = 0; q < w; q++) {
      while (z[k + 1] < q) k++;
      out[row + q] = Math.sqrt((q - v[k]) ** 2 + f[k]) * 2;
    }
  }
  return out;
}
/** The fields of some shapes, good for `past` pixels round them. Those near each other share one. */
export function signed(shapes: readonly (readonly Pt[])[], past: number): Fields {
  let near = shapes.map(shape => {
    const line = closed(shape), xs = line.map(p => p[0]), ys = line.map(p => p[1]);
    return { lines: [line], x0: Math.min(...xs) - past, y0: Math.min(...ys) - past, x1: Math.max(...xs) + past, y1: Math.max(...ys) + past };
  });
  for (let met = true; met;) {
    met = false;
    for (let i = 0; i < near.length && !met; i++) for (let j = i + 1; j < near.length && !met; j++) {
      const a = near[i], b = near[j];
      if (a.x0 > b.x1 + 4 || b.x0 > a.x1 + 4 || a.y0 > b.y1 + 4 || b.y0 > a.y1 + 4) continue;
      near = near.filter(q => q !== a && q !== b);
      near.push({ lines: [...a.lines, ...b.lines], x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
      met = true;
    }
  }
  return { past, all: near.map(({ lines, ...b }) => {
    const x0 = Math.floor(b.x0 / 2), y0 = Math.floor(b.y0 / 2), f: Field = { x0, y0, w: Math.ceil(b.x1 / 2) - x0 + 1, h: Math.ceil(b.y1 / 2) - y0 + 1, d: new Float32Array(0) }, mask = new Uint8Array(f.w * f.h);
    for (const l of lines) fill(mask, f, l);
    f.d = distanceTo(mask, 1, f.w, f.h, past / 2 + 4);
    // From inside, the edge can be as far off as the shape is wide.
    const inside = distanceTo(mask, 0, f.w, f.h, Math.max(f.w, f.h));
    for (let i = 0; i < inside.length; i++) f.d[i] = inside[i] > 0 ? inside[i] : -f.d[i];
    return f;
  }) };
}
/** How far in a spot is: −`past` anywhere past that. */
export function sample({ past, all }: Fields, x: number, y: number): number {
  const fx = x / 2 - .5, fy = y / 2 - .5, ix = Math.floor(fx), iy = Math.floor(fy);
  for (const { x0, y0, w, h, d } of all) {
    const i = ix - x0, j = iy - y0;
    if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) continue;
    const u = fx - ix, v = fy - iy, k = j * w + i, a = lerp(lerp(d[k], d[k + 1], u), lerp(d[k + w], d[k + w + 1], u), v);
    return a < -past ? -past : a;
  }
  return -past;
}

/** Smooth noise about 0, −1 to 1. */
export const wobble = (x: number, y: number, size: number, seed = 0): number => noise(x / size + seed * 17.3, y / size + seed * 9.1) * 2 - 1;

/** Rolling noise 0 to 1 with no grain of its own: two turned lattices, so no patch has a straight side. */
export const soft = (x: number, y: number, size: number, seed = 0): number => {
  const a = noise((x * .82 + y * .57) / size + seed * 7.7, (y * .82 - x * .57) / size + seed * 3.1);
  const b = noise((x * .39 - y * .92) / (size * .83) + seed * 5.3 + 40, (y * .39 + x * .92) / (size * .83) + seed * 2.9 + 40);
  const v = (a + b - 1) * .72 + .5;
  return v < 0 ? 0 : v > 1 ? 1 : v;
};

/*
 * The ground is made a block at a time from some forty such noises. An `Octave` is asked for by the pixel, but inside the
 * block that is open it works out a whole row at once and keeps it. That takes a tenth of the time, since pixels in a row
 * share their lattice, and the numbers are the same to the last bit, block or no block.
 */
export type Octave = (x: number, y: number) => number;
/** What an octave is made of: `spot` for any spot, `row` for the `BLOCK_W` whole pixels from (x, y) on. */
interface Grain { spot: Octave; row: (out: Float64Array, at: number, x: number, y: number) => void }

/** A tile of ground with its margin (`TW` and `TH` in ground.ts). Outside it everything still works, only slower. */
export const BLOCK_W = 35, BLOCK_H = 60;
const SHUT = -1e8;
let blockX = SHUT, blockY = SHUT, opened = 0;
/** Opens the block with its top left at a whole pixel. */
export function openBlock(x: number, y: number): void {
  if (x === blockX && y === blockY) return;
  blockX = x; blockY = y; opened++;
}
/** From here on every pixel is worked out by itself: better for a few of them here and there. */
export function closeBlock(): void { blockX = SHUT; }

export function octave({ spot, row }: Grain): Octave {
  const grid = new Float64Array(BLOCK_W * BLOCK_H), done = new Int32Array(BLOCK_H);
  return (x, y) => {
    const wx = x | 0, wy = y | 0, i = wx - blockX, j = wy - blockY;
    if (i < 0 || i >= BLOCK_W || j < 0 || j >= BLOCK_H || wx !== x || wy !== y) return spot(x, y);
    if (done[j] !== opened) { done[j] = opened; row(grid, j * BLOCK_W, blockX, wy); }
    return grid[j * BLOCK_W + i];
  };
}

/** `noise(x / w + ox, y / h + oy)`, times `by` and `plus` something. */
export function grain(w: number, h: number, ox = 0, oy = 0, by = 1, plus = 0): Grain {
  const cell = new Int32Array(BLOCK_W), ease = new Float64Array(BLOCK_W);
  let from = NaN;
  return {
    spot: (x, y) => noise(x / w + ox, y / h + oy) * by + plus,
    row(out, at, x0, y0) {
      if (from !== x0) {
        from = x0;
        for (let i = 0; i < BLOCK_W; i++) { const x = (x0 + i) / w + ox, ix = Math.floor(x), f = x - ix; cell[i] = ix; ease[i] = f * f * (3 - 2 * f); }
      }
      const y = y0 / h + oy, iy = Math.floor(y), fy = y - iy, sy = fy * fy * (3 - 2 * fy);
      for (let i = 0; i < BLOCK_W;) {
        const ix = cell[i], a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1), right = b - a, down = (c - a) * sy, both = a - b - c + d;
        for (; i < BLOCK_W && cell[i] === ix; i++) out[at + i] = (a + right * ease[i] + down + both * ease[i] * sy) * by + plus;
      }
    },
  };
}
/** `wobble(x, y, size, seed)`. */
export const wobbly = (size: number, seed = 0): Grain => grain(size, size, seed * 17.3, seed * 9.1, 2, -1);

/** One turned lattice along a row: `noise((x * c + y * s) / size + ox + more, (y * c - x * s) / size + oy + more)`, added to what is there. */
function turned(out: Float64Array, at: number, x0: number, y: number, c: number, s: number, size: number, ox: number, oy: number, more: number): void {
  const across = y * s, along = y * c;
  let ix = NaN, iy = NaN, a = 0, right = 0, down = 0, both = 0;
  for (let i = 0; i < BLOCK_W; i++) {
    const wx = x0 + i, u = (wx * c + across) / size + ox + more, v = (along - wx * s) / size + oy + more;
    let fx = u - ix, fy = v - iy;
    if (!(fx >= 0 && fx < 1 && fy >= 0 && fy < 1)) {
      ix = Math.floor(u); iy = Math.floor(v); fx = u - ix; fy = v - iy;
      const b = hash(ix + 1, iy), q = hash(ix, iy + 1);
      a = hash(ix, iy); right = b - a; down = q - a; both = a - b - q + hash(ix + 1, iy + 1);
    }
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    out[at + i] += a + right * sx + down * sy + both * sx * sy;
  }
}
/** `soft(x + y * lean, y * tall, size, seed)`. */
export const rolling = (size: number, seed = 0, tall = 1, lean = 0): Grain => ({
  spot: (x, y) => soft(x + y * lean, y * tall, size, seed),
  row(out, at, x0, y0) {
    const x = x0 + y0 * lean, y = y0 * tall, end = at + BLOCK_W;
    out.fill(0, at, end);
    turned(out, at, x, y, .82, .57, size, seed * 7.7, seed * 3.1, 0);
    turned(out, at, x, y, .39, -.92, size * .83, seed * 5.3, seed * 2.9, 40);
    for (let i = at; i < end; i++) { const v = (out[i] - 1) * .72 + .5; out[i] = v < 0 ? 0 : v > 1 ? 1 : v; }
  },
});
/** `base` and so much of each grain, added up in that order. */
export function mix(base: number, ...parts: readonly (readonly [much: number, of: Grain])[]): Octave {
  const one = new Float64Array(BLOCK_W);
  return octave({
    spot(x, y) { let sum = base; for (const [much, of] of parts) sum += of.spot(x, y) * much; return sum; },
    row(out, at, x, y) {
      out.fill(base, at, at + BLOCK_W);
      for (const [much, of] of parts) { of.row(one, 0, x, y); for (let i = 0; i < BLOCK_W; i++) out[at + i] += one[i] * much; }
    },
  });
}
/** `sample` of some fields. */
export const drawn = (fields: Fields): Grain => ({
  spot: (x, y) => sample(fields, x, y),
  row(out, at, wx, wy) {
    const { past, all } = fields, iy = Math.floor(wy / 2 - .5), v = wy / 2 - .5 - iy;
    out.fill(-past, at, at + BLOCK_W);
    // The last of them goes first: where two boxes meet, the first one's numbers count.
    for (let q = all.length - 1; q >= 0; q--) {
      const { x0, y0, w, h, d } = all[q], j = iy - y0;
      if (j < 0 || j >= h - 1) continue;
      for (let i = Math.max(0, x0 * 2 + 1 - wx), end = Math.min(BLOCK_W, (x0 + w - 1) * 2 + 1 - wx); i < end; i++) {
        const fx = (wx + i) / 2 - .5, ix = Math.floor(fx), u = fx - ix, k = j * w + ix - x0, a = lerp(lerp(d[k], d[k + 1], u), lerp(d[k + w], d[k + w + 1], u), v);
        out[at + i] = a < -past ? -past : a;
      }
    }
  },
});
