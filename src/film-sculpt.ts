import { clamp, hash, lerp, noise, smooth } from './grid';
import { Clay, ball, sculpt, sheet, stalk, tooth, type Mesh, type Shape } from './film-mesh';
import { along, unit, type V3 } from './film-space';

/*
 * The cast and the set of the opening film, as clay: the hammerhead (about 10 long), the orange fish (about 2) and what
 * stands on the bed. Each lies along x with its nose ahead. Colours are painted on in film-shaders.ts, by the same measures.
 */

/** What a corner is made of. The shaders have these numbers too. */
export const PART = { hide: 1, blade: 2, sharkEye: 3, tooth: 4, toothToo: 7, body: 10, fin: 11, fishEye: 12, fry: 14, fryTail: 15, rock: 20, coral: 21, kelp: 22, sand: 23 } as const;
/** Where the jaws hang, and how far apart they are sculpted, in radians under level. `half` is half the length of the body. */
export const RIG = {
  shark: { x: 2.02, y: -.4, roof: -.03, floor: -.5, half: 5 },
  fish: { x: .6, y: -.13, roof: .02, floor: -.42, half: 1 },
} as const;
type Rig = (typeof RIG)[keyof typeof RIG];

export const smin = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);
const egg = (x: number, y: number, z: number, a: number, b: number, c: number): number => { const k = Math.hypot(x / a, y / b, z / c); return (k - 1) * Math.min(a, b, c); };

/** How a body swells and narrows: at each `x`, how far up, down and to either side it goes. Looked up, since it is asked for a lot. */
function girth(points: readonly (readonly [x: number, up: number, down: number, side: number])[]): (x: number) => readonly [number, number, number] {
  const N = 400, x0 = points.at(-1)![0], x1 = points[0][0], table = Array.from({ length: N + 1 }, (_, i): [number, number, number] => {
    const x = lerp(x0, x1, i / N), j = Math.max(1, points.findIndex(p => p[0] <= x)), a = points[j], b = points[j - 1], c = points[Math.max(0, j - 2)], o = points[Math.min(points.length - 1, j + 1)], t = (x - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map(k => {
      const m0 = (b[k] - o[k]) / (b[0] - o[0]) * (b[0] - a[0]), m1 = (c[k] - a[k]) / (c[0] - a[0]) * (b[0] - a[0]), t2 = t * t, t3 = t2 * t;
      return Math.max(.01, (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1);
    }) as [number, number, number];
  });
  return x => { const at = clamp((x - x0) / (x1 - x0) * N, 0, N - .001), i = Math.floor(at), k = at - i, a = table[i], b = table[i + 1]; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; };
}
/** The room between the jaws: a wedge that opens ahead from the hinge. Less than 0 in it. */
function gap({ x: hx, y: hy, roof, floor }: Rig, x: number, y: number, round: number): number {
  const a = x - hx, b = y - hy;
  return smax(smax(b * Math.cos(roof) - a * Math.sin(roof), -(b * Math.cos(floor) - a * Math.sin(floor)), round), -a, round);
}
/** How much a spot goes with the lower jaw: all of it under the gap, none over it, and less and less behind the hinge. */
export const jawOf = ({ x: hx, y: hy, roof, floor }: Rig, size: number) => ([x, y]: V3): number => {
  const a = x - hx, b = y - hy, at = Math.atan2(b, Math.max(a, 1e-4)), k = smooth((roof - .08 - at) / (roof - floor - .16));
  return a < 0 ? smooth((-b) / (.5 * size)) * smooth(1 + a / (.75 * size)) * .8 : lerp(smooth(-b / (.5 * size)) * .8, 1, smooth(a / (.35 * size))) * k;
};

/* ------------------------------------------------------------------ the hammerhead */

const TRUNK = girth([[4.5, .1, .1, .4], [4.1, .2, .2, .62], [3.5, .38, .34, .72], [2.8, .62, .5, .78], [2, .86, .66, .86], [1, 1.06, .84, .95], [0, 1.02, .88, .9], [-1.2, .8, .7, .7], [-2.4, .52, .46, .45], [-3.5, .3, .27, .26], [-4.4, .19, .18, .17], [-5, .17, .15, .1], [-5.2, .1, .1, .05]]);
/** Out along the hammer, `s` from 0 to 1: its middle ahead, half as long as it is there, and half as thick. */
export const SPAN = 2.42;
const hammerAt = (s: number): readonly [x: number, long: number, thick: number] => [4.02 - .34 * s * s + .05 * Math.cos(s * 8.4), lerp(.66, .4, smooth(s)), lerp(.36, .15, smooth(s * 1.25)) + .09 * Math.exp(-(((s - .93) / .09) ** 2))];
/** All of it but the mouth. */
const whole: Shape = (x, y, z) => {
  const [up, down, side] = TRUNK(x), h = y > 0 ? up : down, q = (Math.abs(y / h) ** 2.2 + Math.abs(z / side) ** 2.2) ** (1 / 2.2);
  const trunk = smax((q - 1) * Math.min(h, side), Math.max(x - 4.5, -5.2 - x), .1);
  const s = Math.abs(z) / SPAN, [mid, long, thick] = hammerAt(Math.min(1, s)), k = (Math.abs((x - mid) / long) ** 2.5 + Math.abs((y - .06) / thick) ** 2.1) ** (1 / 2.3);
  const hammer = smax((k - 1) * thick, Math.abs(z) - SPAN, .16);
  const jowl = egg(x - 2.86, y + .5, z, 1.12, .62, .98);
  return smin(smin(trunk, hammer, .5), jowl, .3);
};
const hide: Shape = (x, y, z) => {
  const cut = smax(whole(x, y, z), -gap(RIG.shark, x, y, .08), .07), gullet = egg(x - 2.1, y + .44, z, .8, .2, .5);
  return x > .8 && x < 4.4 ? smax(cut, -gullet, .1) : cut;
};
export const EYE = { shark: [hammerAt(1)[0] + .02, .07, SPAN - .03] as V3, sharkSize: .2, fish: [.53, .15, .23] as V3, fishSize: .2 } as const;

export function shark(): Mesh {
  const out = new Clay(), { x: hx, y: hy, roof, floor } = RIG.shark, jaw = jawOf(RIG.shark, 1);
  sculpt(out, hide, { from: [-5.4, -1.5, -2.6], to: [4.9, 1.3, 2.6], cell: .062 }, PART.hide, jaw);
  // The tall fin that everybody knows, then the small one, and the tail with its long upper half.
  sheet(out, [[1.35, .82, 0], [.7, .9, 0], [-.25, .8, 0]], [[1.5, .8, 0], [1.02, 1.7, 0], [.38, 2.75, 0], [-.42, 3.45, 0], [-.3, 2.7, 0], [-.18, 1.9, 0], [-.35, 1.15, 0], [-.6, .75, 0]], .13, PART.blade, 40, 12);
  sheet(out, [[-3, .3, 0], [-3.5, .22, 0]], [[-2.9, .28, 0], [-3.35, .75, 0], [-3.95, .85, 0], [-3.75, .5, 0], [-4, .2, 0]], .05, PART.blade, 18, 6);
  sheet(out, [[-2.75, -.34, 0], [-3.3, -.24, 0]], [[-2.65, -.3, 0], [-3.2, -.8, 0], [-3.8, -.95, 0], [-3.55, -.5, 0], [-3.8, -.18, 0]], .05, PART.blade, 18, 6);
  sheet(out, [[-4.55, .15, 0], [-4.8, 0, 0], [-4.55, -.13, 0]], [[-4.4, .14, 0], [-5.05, .9, 0], [-5.95, 1.85, 0], [-7.15, 2.75, 0], [-6.7, 1.95, 0], [-6.05, 1.05, 0], [-5.55, .25, 0], [-5.65, -.45, 0], [-6, -1.35, 0], [-5.35, -.85, 0], [-4.4, -.12, 0]], .1, PART.blade, 54, 12);
  for (const s of [1, -1]) {
    sheet(out, [[1.85, -.42, .72 * s], [1.2, -.5, .78 * s], [.55, -.45, .74 * s]], [[2, -.4, .7 * s], [1.45, -.75, 1.75 * s], [.65, -1.2, 2.7 * s], [-.45, -1.6, 3.4 * s], [-.1, -1.2, 2.4 * s], [.2, -.8, 1.5 * s], [.3, -.42, .7 * s]], .11, PART.blade, 34, 10);
    sheet(out, [[-1.7, -.5, .3 * s], [-2.3, -.4, .24 * s]], [[-1.6, -.46, .28 * s], [-2.1, -.85, .75 * s], [-2.7, -1.05, 1 * s], [-2.55, -.65, .55 * s], [-2.6, -.36, .2 * s]], .05, PART.blade, 18, 6);
    ball(out, [EYE.shark[0], EYE.shark[1], EYE.shark[2] * s], EYE.sharkSize, PART.sharkEye);
  }
  // Teeth stand along both lips: out from the middle of the mouth until the skin, and a little in from there.
  for (const under of [0, 1]) for (const row of [0, 1, 2]) {
    const slope = under ? floor : roof, n = 17 - row, cos = Math.cos(slope), sin = Math.sin(slope);
    for (let k = 0; k < n; k++) {
      const turn = ((k + .5 * (row & 1) + .5 * under) / (n - .5) - .5) * 2.75, dir: V3 = [Math.cos(turn), 0, Math.sin(turn)];
      let r = .3;
      const spot = (d: number): V3 => { const a = .62 + dir[0] * d; return [hx + a * cos, hy + a * sin, dir[2] * d]; };
      while (r < 1.6 && whole(...spot(r)) < 0) r += .015;
      const at = spot(r - .09 - row * .13), front = Math.cos(turn) * .5 + .5, down: V3 = unit(under ? [-sin - dir[0] * (.34 + row * .12), cos, -dir[2] * (.1 + row * .12)] : [sin - dir[0] * (.12 + row * .22), -cos, -dir[2] * (.12 + row * .22)]);
      const long = lerp(.16, under ? .34 : .4, front) * (1 - row * .2) * lerp(.86, 1.14, hash(k, under * 7 + row));
      tooth(out, [at[0] - down[0] * .05, at[1] - down[1] * .05, at[2] - down[2] * .05], down, unit([-dir[2], 0, dir[0]]), long, lerp(.15, .25, front) * (1 - row * .12), k + row & 1 ? PART.tooth : PART.toothToo, under);
    }
  }
  return out.done();
}

/* ------------------------------------------------------------------ the orange fish */

const BODY = girth([[.98, .05, .06, .06], [.93, .18, .17, .15], [.82, .31, .28, .23], [.6, .44, .38, .29], [.3, .53, .46, .33], [0, .55, .47, .32], [-.3, .45, .39, .25], [-.6, .28, .25, .15], [-.85, .18, .17, .09], [-1, .15, .15, .06], [-1.05, .1, .1, .03]]);
const plump: Shape = (x, y, z) => {
  const [up, down, side] = BODY(x), h = y > 0 ? up : down, q = (Math.abs(y / h) ** 2.1 + Math.abs(z / side) ** 2.1) ** (1 / 2.1);
  const trunk = smax((q - 1) * Math.min(h, side), Math.max(x - .98, -1.05 - x), .03), cheek = egg(x - .5, y + .06, Math.abs(z) - .16, .24, .24, .15), chin = egg(x - .72, y + .16, z, .25, .15, .16);
  return smin(smin(trunk, cheek, .1), chin, .08);
};
export const flesh: Shape = (x, y, z) => smax(plump(x, y, z), -gap(RIG.fish, x, y, .03), .03);

export function fish(): Mesh {
  const out = new Clay();
  sculpt(out, flesh, { from: [-1.2, -.7, -.5], to: [1.2, .75, .5], cell: .027 }, PART.body, jawOf(RIG.fish, .3));
  // The long fins of the game's own: a crest, a veil of a tail in two sweeps, and streamers under it.
  sheet(out, [[.42, .44, 0], [0, .52, 0], [-.7, .2, 0]], [[.5, .42, 0], [.3, .8, 0], [.02, 1.08, 0], [-.4, 1.12, 0], [-.85, 1.12, 0], [-1.35, 1.2, 0], [-1.02, .74, 0], [-.8, .2, 0]], .035, PART.fin, 36, 10);
  sheet(out, [[-.86, .13, 0], [-.98, .02, 0], [-.86, -.12, 0]], [[-.82, .14, 0], [-1.25, .6, 0], [-1.85, 1.02, 0], [-2.75, 1.3, 0], [-2.3, .72, 0], [-1.95, .3, 0], [-1.72, 0, 0], [-1.95, -.32, 0], [-2.3, -.7, 0], [-2.7, -1.2, 0], [-1.8, -.92, 0], [-1.22, -.52, 0], [-.82, -.13, 0]], .04, PART.fin, 56, 16);
  sheet(out, [[-.25, -.37, 0], [-.7, -.19, 0]], [[-.2, -.38, 0], [-.5, -.76, 0], [-1.1, -1.08, 0], [-1, -.62, 0], [-.8, -.17, 0]], .03, PART.fin, 24, 8);
  for (const s of [1, -1]) {
    sheet(out, [[.32, -.1, .29 * s], [.2, -.2, .3 * s], [.22, -.27, .27 * s]], [[.34, -.08, .28 * s], [.16, .02, .62 * s], [-.24, -.02, .92 * s], [-.42, -.24, .86 * s], [-.22, -.4, .62 * s], [.2, -.3, .27 * s]], .025, PART.fin, 24, 8);
    sheet(out, [[.35, -.42, .1 * s], [.12, -.45, .1 * s]], [[.38, -.42, .1 * s], [.12, -.82, .24 * s], [-.38, -1.18, .34 * s], [-.2, -.75, .22 * s], [.05, -.44, .1 * s]], .025, PART.fin, 18, 8);
    ball(out, [EYE.fish[0], EYE.fish[1], EYE.fish[2] * s], EYE.fishSize, PART.fishEye, 24);
  }
  return out.done();
}

/** A small fry: a drop with a tail. There are many, so it is simple. */
export function fry(): Mesh {
  const out = new Clay(), n = 8, round = 10;
  const at = (t: number, a: number): V3 => { const r = Math.sin(Math.min(1, t * 1.08) * Math.PI) ** .7 * lerp(1.1, .8, t); return [1 - t * 1.8, Math.cos(a) * r * .42, Math.sin(a) * r * .24]; };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= round; i++) {
    const t = j / n, a = i / round * Math.PI * 2, c = out.corner(at(t, a), unit([(.45 - t) * 1.2, Math.cos(a), Math.sin(a) * 1.6]), PART.fry, 0, i / round, t);
    if (i && j) { out.face(c - round - 2, c, c - round - 1); out.face(c - round - 2, c - 1, c); }
  }
  sheet(out, [[-.6, .07, 0], [-.6, -.07, 0]], [[-.58, .08, 0], [-1.35, .6, 0], [-1.05, 0, 0], [-1.35, -.6, 0], [-.58, -.08, 0]], .02, PART.fryTail, 16, 4);
  return out.done();
}

/* ------------------------------------------------------------------ the bed */

/** A stack of rock, about 2 across and 3 high, no side like another. */
export function rock(seed: number): Mesh {
  const out = new Clay(), shape: Shape = (x, y, z) => {
    const turn = (n: number) => Math.cos(n * 2.4 + seed) * x + Math.sin(n * 2.4 + seed) * z;
    let d = egg(x, y - .6, z, 1.05, 1.5, .95);
    for (let i = 0; i < 6; i++) d = smax(d, turn(i) - .62 - .3 * hash(i, seed) + .22 * (y - .4) * (hash(i, seed + 3) - .35), .08);
    d = smin(d, egg(x - .9 * Math.cos(seed), y + .1, z - .9 * Math.sin(seed), .7, .7, .75), .15);
    // Ledges.
    return d + .07 * Math.sin(y * 7 + noise(x * 2 + seed, z * 2) * 3) + .16 * (noise(x * 1.9 + seed * 3, y * 1.9 + z * 1.7) - .5);
  };
  sculpt(out, shape, { from: [-2, -1.4, -2], to: [2, 2.6, 2], cell: .13 }, PART.rock);
  return out.done();
}
/** A branching coral, about 2 high. */
export function coral(seed: number): Mesh {
  const out = new Clay();
  const grow = (from: V3, way: V3, long: number, thick: number, left: number): void => {
    const k = out.count, bend: V3 = [hash(k, seed) - .5, .3, hash(k, seed + 1) - .5], tip: V3 = [from[0] + way[0] * long + bend[0] * .3, from[1] + way[1] * long + .12, from[2] + way[2] * long + bend[2] * .3], mid = along([from, [from[0] + way[0] * long * .5 + bend[0] * .16, from[1] + way[1] * long * .5, from[2] + way[2] * long * .5 + bend[2] * .16], tip], .5);
    stalk(out, [from, mid, tip], thick, left ? thick * .72 : thick * .6, PART.coral, 5);
    if (left) for (let i = 0; i < (left > 2 ? 4 : 2 + +(hash(k, 5) > .5)); i++) { const a = i * 2.4 + hash(k + i, seed) * 2; grow(tip, unit([way[0] * .6 + Math.cos(a) * .75, .75, way[2] * .6 + Math.sin(a) * .75]), long * .74, thick * .7, left - 1); }
  };
  grow([0, -.3, 0], [0, 1, 0], .7, .17, 3);
  return out.done();
}
/** A blade of kelp, 1 high and wide as it is: the shaders sway it and make it long. */
export function kelp(): Mesh {
  const out = new Clay(), n = 26;
  for (let j = 0; j <= n; j++) for (const s of [0, 1]) { const c = out.corner([0, j / n, s - .5], [1, 0, 0], PART.kelp, 0, s, j / n); if (j && s) { out.face(c - 3, c - 2, c); out.face(c - 3, c, c - 1); } }
  return out.done();
}
/** The bed itself, 1 square: the shaders raise it. */
export function sand(): Mesh {
  const out = new Clay(), n = 90;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const c = out.corner([i / n - .5, 0, j / n - .5], [0, 1, 0], PART.sand, 0, i / n, j / n); if (i && j) { out.face(c - n - 2, c - n - 1, c); out.face(c - n - 2, c, c - 1); } }
  return out.done();
}

export const MODELS = { shark, fish, fry, rock0: () => rock(1), rock1: () => rock(4), coral0: () => coral(2), coral1: () => coral(9), kelp, sand } as const;
export type Model = keyof typeof MODELS;
