import { between, dice, ellipse, ink, put, sprite, stamp, trim, type Color, type Sprite } from './kit';
import { rock } from './nature-ground';
import { LEAVES, Paint, crown, type Clump } from './nature-paint';
import { P } from './palette';

/*
 * The grotto on the cove's north shore: slabs of violet rock heaped over a dark mouth the water runs into, ferns on
 * their ledges, a tree that grew out sideways and hangs its leaves over the lagoon, and thrift in bloom round its feet.
 * (After a little pixel grotto Axel likes: its violet shade, leaning tree and pink flowers; the drawing is ours.)
 */
const ramp = (...s: string[]): readonly Color[] => s.map(ink);
const STONE = ramp('#2b3260', '#434f86', '#626ba0', '#868db6', '#a3b0b8', '#bfd0c0', '#e2ecd2');
const TRUNK = ramp('#5a2f3a', '#8a4a42', '#b86a48', '#dc9358', '#f2bd78');
const THRIFT = ramp('#8a3f7c', '#b45c9c', '#d886bc', '#eeb0d8', '#fbdcee');
const HOLLOW = ramp('#141c40', '#1d2a56', '#2a4070');

/** A rock in the grotto's own stone. */
function slab(seed: number, w: number): Sprite {
  const s = rock(seed, w, 'land'), out = sprite(s.w, s.h, s.ax, s.ay);
  for (let i = 0; i < s.px.length; i++) { const k = P.rock.indexOf(s.px[i]); out.px[i] = k >= 0 ? STONE[k] : s.px[i]; }
  return out;
}

/** The rocks and the mouth between them. Its foot is the front slabs'. */
export function grotto(): Sprite {
  const W = 104, H = 92, s = sprite(W, H, 50, 84), lay = (seed: number, w: number, x: number, y: number) => { const q = slab(seed, w); stamp(s, q, x - q.ax, y - q.ay); };
  // From the back: the tall one, its shoulder, the two sides.
  lay(4, 58, 45, 58); lay(9, 40, 72, 62); lay(2, 34, 20, 66);
  // The rock round the mouth, then the mouth: a low dark arch, water glimmering a little way in.
  ellipse(52, 73, 20, 17, (x, y, u) => { if (y < 81 && !s.px[y * W + x]) put(s, x, y, STONE[u < -.2 ? 1 : 0]); });
  ellipse(52, 73, 15, 13, (x, y, u, v) => { if (y < 80) put(s, x, y, HOLLOW[u * u + v * v > .72 ? 2 : v < -.1 ? 0 : 1]); });
  for (const [x, y, n] of [[45, 76, 5], [54, 77, 7], [49, 79, 9], [58, 74, 3]] as const) for (let k = 0; k < n; k++) put(s, x + k, y, k === 0 || k === n - 1 ? P.sea[4] : P.sea[2]);
  // What stands before it.
  lay(6, 36, 21, 82); lay(11, 30, 82, 82); lay(3, 16, 38, 84); lay(5, 14, 68, 84);
  return trim(s);
}

/** A tree grown out sideways from its foot, `long` pixels to the right, its leaves hanging in bunches. */
export function leaner(): Sprite {
  const r = dice(31), W = 108, H = 92, p = new Paint(W, H), wood = p.use(TRUNK), m = p.use(P.leaf), fx = 10, foot = 78;
  // The trunk goes out before it goes up: a slow S.
  const at = (u: number): [number, number] => [fx + 62 * u, foot - 12 * Math.sin(u * 1.9) - 32 * u ** 2.4];
  const branch = (u: number, dx: number, dy: number, a: number) => { const [x, y] = at(u); p.limb(x, y, x + dx, y + dy, a, 2, wood, [0, 1, 2, 3]); };
  branch(.52, 4, -30, 4); branch(.72, 22, 6, 3); branch(.95, 20, -10, 3);
  for (let u = 0; u <= 1; u += .008) {
    const [x, y] = at(u), t = 9.5 - 5.5 * u, n = Math.round(t);
    for (let k = 0; k < n; k++) { const v = k / n; p.put(x + v * 2, y - t / 2 + k, wood, v < .2 ? 4 : v < .5 ? 3 : v < .8 ? 1.6 : 0); }
    if (Math.round(u * 125) % 9 === 0) p.put(x, y, wood, 1);
  }
  for (const [dx, dy] of [[-6, 5], [3, 7], [8, 4]] as const) p.limb(fx + 2, foot - 1, fx + 2 + dx, foot + dy, 4, 2, wood, [0, 1, 3]);
  const heap = (x: number, y: number, n: number, q: number) => {
    const whole: Clump = { x, y, rx: n * 1.1, ry: n * .8 }, clumps: Clump[] = [];
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 - 1.6, d = k ? .58 : .2; clumps.push({ x: x + Math.cos(a) * n * d, y: y + Math.sin(a) * n * .62 * d, rx: q * between(r, .86, 1.1), ry: q * between(r, .66, .8), up: Math.sin(a) < 0 ? .1 : -.08 }); }
    crown(p, r, m, clumps, { whole, dabs: LEAVES, gap: 2.7, base: 1.7, contrast: 3.7, share: .36, most: 5, crease: .4 });
    // Bunches let down from its underside.
    for (let k = -2; k <= 2; k++) {
      const bx = x + k * n * .4 + between(r, -2, 2), long = between(r, 7, 17) * (k % 2 ? 1 : .6), t = 3.2 - k * .4;
      for (let j = 0; j < long; j += 2) p.dab(LEAVES[(k + j + 9) % LEAVES.length], bx + Math.sin(j * .4 + k) * 1.4, y + n * .5 + j, m, t - j / long * 1.8);
    }
  };
  heap(45, 30, 17, 11); heap(90, 44, 15, 10); heap(70, 33, 20, 12);
  p.prune(m); p.tidy(2, m); p.edge(m, 0, 60, 18);
  return p.sprite(fx, foot);
}

/** Thrift: a cushion of leaves with pink heads standing over it. */
export function thrift(seed: number): Sprite {
  const r = dice(seed * 41 + 7), p = new Paint(30, 30), leaf = p.use(P.moss), pink = p.use(THRIFT), n = 2 + seed % 3;
  ellipse(15, 24, 7.5 + n, 3.6, (x, y, u, v) => { if (u * u + v * v < .8 + r() * .3) p.put(x, y, leaf, 2.6 - u - v * 1.6 + (r() < .25 ? 1 : 0)); });
  for (let k = 0; k < n; k++) {
    const x = 15 + (k - (n - 1) / 2) * 7 + between(r, -1, 1), top = 24 - between(r, 9, 15);
    for (let y = 23; y > top; y--) p.put(x, y, leaf, 3);
    ellipse(x, top, 4.4, 2.6, (i, j, u, v) => p.put(i, j, pink, v < -.3 ? (u < .2 ? 4 : 3) : v < .35 ? 2.4 - u * .6 : 1));
    p.put(x - 2, top + 2, pink, 0); p.put(x + 2, top + 2, pink, 0);
  }
  return p.sprite(15, 26, { flat: true });
}

/** The spring's fall down the rocks beside the mouth, eight frames round: white strands sliding down a dark slip, and its foam. */
export function falls(frame: number): Sprite {
  const s = sprite(20, 52, 9, 47, { flat: true }), W = P.sea, f = ((frame % 8) + 8) % 8;
  for (let y = 0; y < 42; y++) {
    // It leaves the ledge in a sheet, is parted by a stone and comes down in two.
    const wide = y < 6 ? 7 : y < 18 ? 6 : 8, x0 = 6 - (y > 17 ? 1 : 0) + Math.round(Math.sin(y * .3) * .6);
    for (let i = 0; i < wide; i++) {
      if (y > 17 && y < 27 && i >= 3 && i < 5) continue;
      const strand = (y * 1 + i * 11 + (i % 3) * 5 - f * 3 + 96) % 12;
      put(s, x0 + i, y, y < 2 ? P.foam[2] : strand < 4 ? P.foam[2] : strand < 6 ? P.foam[1] : strand < 9 ? W[1] : i === wide - 1 ? W[4] : W[2]);
    }
  }
  for (let k = 0; k < 9; k++) {
    // The foam heaps up at its foot and falls back.
    const x = 2 + k * 2, up = Math.round(1.6 + 1.6 * Math.sin(k * 2.4 + f * .785));
    ellipse(x, 44 - up * .5, 2.2, 1.4 + up * .4, (i, j, u, v) => put(s, i, j, v < .1 ? P.foam[2] : u < .4 ? P.foam[1] : P.foam[0]));
  }
  return s;
}

export function SHEET(): { name: string; sprite: Sprite }[] {
  return [
    { name: 'grotto', sprite: grotto() }, { name: 'leaner', sprite: leaner() }, ...[0, 2, 4, 6].map(k => ({ name: `falls ${k}`, sprite: falls(k) })),
    ...[1, 2, 3, 4].map(k => ({ name: `thrift ${k}`, sprite: thrift(k) })),
  ];
}
