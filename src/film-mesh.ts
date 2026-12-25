import { add, along, between, cross, scale, sub, unit, type V3 } from './film-space';

/*
 * Turns shapes into triangles for the opening film. A body is sculpted: a formula says how far from its skin any spot is,
 * and the skin is found and smoothed onto it. A fin is a sheet between two curves.
 */

/** What a corner is made of (`PART`), how much it goes with the lower jaw, and where on its fin it is. */
export const STRIDE = 10;
/** Corners, `STRIDE` numbers each: where, which way it faces, part, jaw, u and v. Then the corners of each triangle. */
export interface Mesh { readonly corners: Float32Array; readonly faces: Uint32Array }

export class Clay {
  private readonly corners: number[] = [];
  private readonly faces: number[] = [];
  get count(): number { return this.corners.length / STRIDE; }
  corner(p: V3, n: V3, part: number, jaw = 0, u = 0, v = 0): number { this.corners.push(p[0], p[1], p[2], n[0], n[1], n[2], part, jaw, u, v); return this.count - 1; }
  face(a: number, b: number, c: number): void { this.faces.push(a, b, c); }
  done(): Mesh { return { corners: Float32Array.from(this.corners), faces: Uint32Array.from(this.faces) }; }
}

/** How far from the skin a spot is: less than 0 inside. It needn't be exact, but may not change much faster than the way there. */
export type Shape = (x: number, y: number, z: number) => number;
export interface Block { readonly from: V3; readonly to: V3; readonly cell: number }

/** Which way is out. */
export function outward(f: Shape, [x, y, z]: V3, e = .012): V3 {
  return unit([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);
}

/** Finds the skin of a shape inside a block (surface nets), and draws each corner onto it. */
export function sculpt(out: Clay, f: Shape, { from, to, cell }: Block, part: number, jaw: (p: V3) => number = () => 0): void {
  const n = [0, 1, 2].map(k => Math.ceil((to[k] - from[k]) / cell) + 1), [w, h, d] = n, field = new Float32Array(w * h * d);
  const id = (i: number, j: number, k: number) => (k * h + j) * w + i, X = (i: number) => from[0] + i * cell, Y = (j: number) => from[1] + j * cell, Z = (k: number) => from[2] + k * cell;
  // Most of a block is far from any skin, and one look at its middle will do.
  const S = 4, far = S * cell * .87 * 1.7;
  for (let k = 0; k < d; k += S) for (let j = 0; j < h; j += S) for (let i = 0; i < w; i += S) {
    const m = S / 2 - .5, mid = f(X(i + m), Y(j + m), Z(k + m)), skip = Math.abs(mid) > far;
    for (let c = k; c < Math.min(d, k + S); c++) for (let b = j; b < Math.min(h, j + S); b++) for (let a = i; a < Math.min(w, i + S); a++) field[id(a, b, c)] = skip ? mid : f(X(a), Y(b), Z(c));
  }
  const here = new Int32Array(w * h * d).fill(-1);
  for (let k = 0; k < d - 1; k++) for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    let inside = 0, sx = 0, sy = 0, sz = 0, hits = 0;
    for (let c = 0; c < 8; c++) if (field[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))] < 0) inside++;
    if (!inside || inside === 8) continue;
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) {
      if (c & bit) continue;
      const o = c | bit, a = field[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))], b = field[id(i + (o & 1), j + (o >> 1 & 1), k + (o >> 2))];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      sx += (c & 1) + (bit === 1 ? t : 0); sy += (c >> 1 & 1) + (bit === 2 ? t : 0); sz += (c >> 2) + (bit === 4 ? t : 0); hits++;
    }
    let p: V3 = [X(i + sx / hits), Y(j + sy / hits), Z(k + sz / hits)];
    for (let s = 0; s < 3; s++) {
      const e = .004, gx = (f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2])) / (2 * e), gy = (f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2])) / (2 * e), gz = (f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)) / (2 * e);
      const way = f(...p) / Math.max(.2, gx * gx + gy * gy + gz * gz), most = cell * .5, k = Math.min(1, most / (Math.abs(way) * Math.hypot(gx, gy, gz) + 1e-9));
      p = [p[0] - gx * way * k, p[1] - gy * way * k, p[2] - gz * way * k];
    }
    here[id(i, j, k)] = out.corner(p, outward(f, p), part, jaw(p));
  }
  // Around each edge that goes through the skin stand four cells.
  for (let k = 1; k < d - 1; k++) for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const a = field[id(i, j, k)] < 0;
    for (const [x, y, z, b] of [
      [1, 0, 0, [id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k)]],
      [0, 1, 0, [id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1)]],
      [0, 0, 1, [id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k)]],
    ] as const) {
      if (a === field[id(i + x, j + y, k + z)] < 0) continue;
      const [p, q, r, s] = b.map(c => here[c]);
      if (p < 0 || q < 0 || r < 0 || s < 0) continue;
      if (a) { out.face(p, q, r); out.face(p, r, s); } else { out.face(p, r, q); out.face(p, s, r); }
    }
  }
}

/** A fin: a sheet from a `root` in the body out to an `edge`, `thick` where it grows, thin at the edge. `u` goes along it from the front, `v` outward. */
export function sheet(out: Clay, root: readonly V3[], edge: readonly V3[], thick: number, part: number, along_ = 24, out_ = 10): void {
  const at = (u: number, v: number) => between(along(root, u), along(edge, u), v), e = .01;
  const face = (u: number, v: number): V3 => unit(cross(sub(at(Math.min(1, u + e), v), at(Math.max(0, u - e), v)), sub(at(u, Math.min(1, v + e)), at(u, Math.max(0, v - e)))));
  const fat = (u: number, v: number) => thick * (1 - v) ** .8 * Math.sqrt(Math.max(0, Math.sin(u * Math.PI)));
  for (const side of [1, -1]) {
    const first = out.count, spot = (u: number, v: number) => add(at(u, v), scale(face(u, Math.min(v, .98)), side * fat(u, v)));
    for (let j = 0; j <= out_; j++) for (let i = 0; i <= along_; i++) {
      const u = i / along_, v = j / out_, a = sub(spot(Math.min(1, u + e), v), spot(Math.max(0, u - e), v)), b = sub(spot(u, Math.min(1, v + e)), spot(u, Math.max(0, v - e)));
      const n = scale(unit(cross(a, b)), side), flat = scale(face(u, Math.min(v, .98)), side);
      // Where it comes to an edge its two sides meet, and which way it faces is anybody's guess.
      out.corner(spot(u, v), unit(between(flat, Number.isFinite(n[0]) ? n : flat, .6)), part, 0, u, v);
      if (!i || !j) continue;
      const c = first + j * (along_ + 1) + i, d = c - along_ - 1;
      if (side > 0) { out.face(d - 1, d, c); out.face(d - 1, c, c - 1); } else { out.face(d - 1, c, d); out.face(d - 1, c - 1, c); }
    }
  }
}

/** A ball, for an eye. */
export function ball(out: Clay, at: V3, r: number, part: number, n = 20): void {
  const first = out.count;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n * 2; i++) {
    const a = j / n * Math.PI, b = i / n * Math.PI, d: V3 = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
    out.corner(add(at, scale(d, r)), d, part, 0, i / n / 2, j / n);
    if (!i || !j) continue;
    const c = first + j * (n * 2 + 1) + i, e = c - n * 2 - 1;
    out.face(e - 1, e, c); out.face(e - 1, c, c - 1);
  }
}

/** A tooth: `wide` along the lip, a blade with a ridge down its middle. */
export function tooth(out: Clay, at: V3, down: V3, lip: V3, long: number, wide: number, part: number, jaw: number): void {
  const n = unit(cross(down, lip)), tip = add(at, scale(down, long)), ring = [scale(lip, wide / 2), scale(n, wide * .22), scale(lip, -wide / 2), scale(n, -wide * .22)].map(o => add(at, o));
  for (let k = 0; k < 4; k++) {
    const a = ring[k], b = ring[(k + 1) % 4], face = unit(cross(sub(b, a), sub(tip, a))), out_ = sub(between(a, b, .5), at), way = face[0] * out_[0] + face[1] * out_[1] + face[2] * out_[2] < 0 ? scale(face, -1) : face;
    out.face(out.corner(a, way, part, jaw, 0, 0), out.corner(b, way, part, jaw, 1, 0), out.corner(tip, way, part, jaw, .5, 1));
  }
}

/** A stalk along a curve, `thick` at its foot and pointed or round at its end. */
export function stalk(out: Clay, points: readonly V3[], thick: number, end: number, part: number, long = 8, round = 7): void {
  const first = out.count;
  for (let j = 0; j <= long; j++) {
    const t = j / long, p = along(points, t), way = unit(sub(along(points, Math.min(1, t + .05)), along(points, Math.max(0, t - .05)))), a = unit(cross(way, Math.abs(way[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), b = cross(way, a);
    const r = (thick + (end - thick) * t) * (j === long ? .35 : 1);
    for (let i = 0; i <= round; i++) {
      const c = i / round * Math.PI * 2, n = add(scale(a, Math.cos(c)), scale(b, Math.sin(c)));
      out.corner(add(p, scale(n, r)), j === long ? unit(add(n, way)) : n, part, 0, i / round, t);
      if (!i || !j) continue;
      const q = first + j * (round + 1) + i, o = q - round - 1;
      out.face(o - 1, o, q); out.face(o - 1, q, q - 1);
    }
  }
}
