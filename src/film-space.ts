/*
 * The little geometry the opening film needs (film.ts). x is ahead, y is up and z is to the right of whoever looks ahead.
 * A matrix is sixteen numbers, column by column, as the card has it.
 */
export type V3 = readonly [x: number, y: number, z: number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(...a) || 1));
export const between = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A smooth curve through the points, `t` from 0 to 1 along all of it (Catmull-Rom). */
export function along(points: readonly V3[], t: number): V3 {
  const n = points.length - 1, s = Math.min(Math.max(t, 0), 1) * n, i = Math.min(n - 1, Math.floor(s)), k = s - i, at = (j: number) => points[Math.max(0, Math.min(n, j))];
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
  return [0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * k + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * k * k + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * k ** 3)) as unknown as V3;
}

export function times(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}
/** Puts a body at `at`, facing `aim`, rolled over to its right by `roll`, `size` times as big and drawn out to `long` times its length: what it gains there it loses round its middle. */
export function placed(at: V3, aim: V3, roll = 0, size = 1, long = 1): Float32Array {
  const x = unit(aim), flat = unit(cross(x, Math.abs(x[1]) > .999 ? [1, 0, 0] : [0, 1, 0])), tall = cross(flat, x);
  const c = Math.cos(roll), s = Math.sin(roll), z = add(scale(flat, c), scale(tall, -s)), y = add(scale(tall, c), scale(flat, s));
  const round = size / Math.sqrt(long);
  return Float32Array.of(...scale(x, size * long), 0, ...scale(y, round), 0, ...scale(z, round), 0, ...at, 1);
}
/** The three directions of a camera at `from` that looks at `to`: right, up and back. */
export function facing(from: V3, to: V3, roll = 0): readonly [right: V3, up: V3, back: V3] {
  const back = unit(sub(from, to)), right = unit(cross(Math.abs(back[1]) > .999 ? [0, 0, -1] : [0, 1, 0], back)), up = cross(back, right), c = Math.cos(roll), s = Math.sin(roll);
  return [add(scale(right, c), scale(up, s)), add(scale(up, c), scale(right, -s)), back];
}
export function seenFrom(from: V3, [r, u, b]: readonly [V3, V3, V3]): Float32Array {
  return Float32Array.of(r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -dot(r, from), -dot(u, from), -dot(b, from), 1);
}
/** `fov` is how much is seen from top to bottom, in degrees. */
export function lens(fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fov * Math.PI / 360), d = 1 / (near - far);
  return Float32Array.of(f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * d, -1, 0, 0, 2 * far * near * d, 0);
}
