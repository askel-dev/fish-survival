import { lerp, noise } from './grid';

/*
 * How far in (positive) or out of a drawn shape a spot is, in world pixels: the coast, the terraces, the reef tables, a
 * water of its own. It is worked out ahead for every second pixel of the box round the shapes, and only as far out as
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
  for (let y = 0; y < h; y++) {
    const wy = (y + y0) * 2 + 1, xs: number[] = [];
    for (let i = 0; i < shape.length; i++) {
      const [ax, ay] = shape[i], [bx, by] = shape[(i + 1) % shape.length];
      if (ay <= wy !== by <= wy) xs.push(ax + ((wy - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k] / 2) - x0); x <= Math.min(w - 1, Math.floor(xs[k + 1] / 2) - x0); x++) mask[y * w + x] = 1;
    }
  }
}

/** Squared distance to the nearest set pixel, one line at a time (Felzenszwalb). */
function lineDistance(f: Float64Array, n: number, v: Int32Array, z: Float64Array, d: Float64Array): void {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++;
    v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}
function distanceTo(mask: Uint8Array, value: 0 | 1, { w, h }: Field): Float32Array {
  const FAR = 1e9, out = new Float32Array(w * h), n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = mask[y * w + x] === value ? 0 : FAR;
    lineDistance(f, h, v, z, d);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = out[y * w + x];
    lineDistance(f, w, v, z, d);
    for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(d[x]) * 2;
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
    f.d = distanceTo(mask, 1, f);
    const inside = distanceTo(mask, 0, f);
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
