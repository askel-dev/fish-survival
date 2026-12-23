import { between, dice, ellipse, ink, type Color, type Sprite } from './kit';
import { LEAVES, Paint, SMALL, crown, type Clump } from './nature-paint';
import { P } from './palette';

/*
 * What Axel's later pictures asked for: old fruit trees in blossom; kelp as it looks from a boat, its long gold-green
 * blades lying along the surface; and beds of big round stones under clear water.
 */
const ramp = (...s: string[]): readonly Color[] => s.map(ink);
const PETAL = ramp('#8a5470', '#c07e94', '#e6a9b0', '#f8cfc8', '#feeade', '#fffdf4');
const BLADE = ramp('#24503c', '#3f7440', '#6c9a3e', '#a2c044', '#d6dc62', '#f6f3a0');
const STONE = ramp('#2f4a66', '#4a6a80', '#6b8c98', '#93aeac', '#bccbbc', '#e2e4cc');

/** The petals' colours, for what falls from it. */
export const PETALS: readonly Color[] = [PETAL[3], PETAL[4], PETAL[5]];

/** A crooked old fruit tree in blossom, young leaves showing through. */
export function blossom(seed: number, size = 1): Sprite {
  const r = dice(seed * 13 + 40), S = size, w = Math.round(76 * S + 8), h = Math.round(70 * S + 6), p = new Paint(w, h), bark = p.use(P.bark), m = p.use(PETAL), leaf = p.use(P.leaf), cx = w / 2, foot = h - 3, way = seed % 2 ? 1 : -1;
  p.limb(cx, foot, cx + 4 * way * S, foot - 14 * S, 7 * S, 5 * S, bark, [0, 1, 2, 3]);
  p.limb(cx + 4 * way * S, foot - 14 * S, cx - 14 * way * S, foot - 30 * S, 5 * S, 3 * S, bark, [0, 1, 2, 3]);
  p.limb(cx + 4 * way * S, foot - 13 * S, cx + 22 * way * S, foot - 27 * S, 4 * S, 2 * S, bark, [0, 1, 3]);
  p.limb(cx - 4 * way * S, foot - 21 * S, cx - 26 * way * S, foot - 25 * S, 3 * S, 2 * S, bark, [0, 2]);
  for (const [dx, t] of [[-5, 2], [-4, 3], [4, 0], [5, 0]] as const) p.put(cx + dx * S, foot, bark, t);
  const whole: Clump = { x: cx, y: foot - 38 * S, rx: 33 * S, ry: 24 * S }, clumps: Clump[] = [];
  const add = (dx: number, dy: number, q: number, up = 0) => clumps.push({ x: cx + (dx * way + between(r, -1.5, 1.5)) * S, y: whole.y + (dy + between(r, -1.5, 1.5)) * S, rx: q * S * 1.15, ry: q * S * .8, up });
  add(2, -16, 11, .08); add(-14, -11, 10, .1); add(16, -9, 10); add(-26, -1, 9, .05); add(0, -4, 11, .06); add(27, 1, 8.5, -.04);
  add(-14, 6, 9); add(13, 7, 9.5, -.04); add(-29, 9, 6.5, -.04); add(1, 11, 7, -.12); add(26, 11, 6.5, -.12);
  crown(p, r, m, clumps, { whole, dabs: LEAVES, gap: 2.7, base: 2.2, contrast: 3.4, share: .36, most: 5, crease: .5, least: 1 });
  // Leaves among the flowers, and a hole or two the sky comes through.
  for (let k = 0; k < 34 * S; k++) {
    const x = cx + between(r, -34, 34) * S, y = whole.y + between(r, -20, 19) * S;
    if (p.is(Math.round(x), Math.round(y), m)) p.dab(SMALL[k % SMALL.length], x, y, leaf, 3 - (y - whole.y) / (14 * S) + between(r, -.4, .4));
  }
  p.prune(m); p.prune(leaf); p.tidy(1, m); p.edge(m, 1, whole.x, whole.y);
  return p.sprite(cx, foot);
}

/** Kelp come up to the surface and lying along it, combed by the current. */
export function kelpTop(seed: number): Sprite {
  const r = dice(seed * 59 + 21), p = new Paint(72, 48), m = p.use(BLADE), n = 2 + seed % 2;
  for (let k = 0; k < n; k++) {
    // A stalk, and broad blades off either side of it: long leaves, each with a lit half and a shaded one.
    const x0 = 6 + between(r, 0, 10), y0 = 13 + (k + .5) / n * 24 + between(r, -2, 2), long = between(r, 34, 46), slope = between(r, -.14, .14), roll = r() * 6;
    const at = (j: number): number => y0 + slope * j + Math.sin(j * .2 + roll) * 1.8;
    const leaves: { j: number; side: number; size: number; tone: number }[] = [];
    for (let j = 1; j < long; j += between(r, 2.6, 4.2)) leaves.push({ j, side: leaves.length % 2 ? 1 : -1, size: between(r, 9, 14) * (1 - j / long * .45), tone: between(r, 2, 3.4) });
    // The far side's first, then the stalk, then the near side's.
    const leaf = (l: (typeof leaves)[number]) => {
      const a = l.side * between(r, .5, .8), ca = Math.cos(a), sa = Math.sin(a);
      for (let q = 0; q <= l.size; q += .6) {
        const v = q / l.size, wide = Math.sin(Math.min(1, v * .92 + .1) * Math.PI) * l.size * .19, bend = v * v * 2.6 * -l.side;
        for (let i = -wide; i <= wide; i += .6) p.put(x0 + l.j + ca * q - sa * i, at(l.j) + (sa * q + ca * i) * .8 + bend * .5, m, Math.abs(i) < .4 && v < .8 ? l.tone - 1 : l.tone + (i * l.side * ca < 0 === l.side > 0 ? 1.1 : -.5) + v * .5);
      }
    };
    leaves.filter(l => l.side < 0).forEach(leaf);
    for (let j = 0; j < long; j++) { p.put(x0 + j, at(j), m, 1); if (j < long * .6) p.put(x0 + j, at(j) + 1, m, 0); }
    leaves.filter(l => l.side > 0).forEach(leaf);
  }
  p.prune(m); p.tidy(1, m);
  return p.sprite(36, 24, { flat: true });
}

/** A heap of rounded stones on the bed, the near ones over the far. */
export function cobbles(seed: number): Sprite {
  const r = dice(seed * 73 + 6), p = new Paint(62, 44), m = p.use(STONE), n = 7 + seed % 4;
  const all = Array.from({ length: n }, () => ({ x: between(r, 12, 50), y: between(r, 13, 33), q: between(r, 5, 11) })).sort((a, b) => a.y - b.y);
  for (const s of all) {
    const tilt = between(r, -.3, .3), dark = between(r, -.5, .4);
    ellipse(s.x, s.y, s.q, s.q * .74, (x, y, u, v) => {
      // Broad flat planes, as a brush would leave them.
      const sun = -u * .8 - v * 1.15 + tilt, t = 2.3 + dark + sun * 1.7;
      p.put(x, y, m, u * u + v * v > .84 && u + v > .1 ? 0 : Math.round(t));
    });
  }
  p.tidy(1, m);
  return p.sprite(31, 24, { flat: true });
}

export function SHEET(): { name: string; sprite: Sprite }[] {
  return [
    ...[1, 2, 3].map(k => ({ name: `blossom ${k}`, sprite: blossom(k, k === 3 ? .8 : 1) })),
    ...[1, 2, 3, 4].map(k => ({ name: `kelp ${k}`, sprite: kelpTop(k) })),
    ...[1, 2, 3, 4].map(k => ({ name: `cobbles ${k}`, sprite: cobbles(k) })),
  ];
}
