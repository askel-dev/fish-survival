import { sprite, trim, type Color, type Sprite } from './kit';

/*
 * How the plants are painted: first as tones, then as colours. Every pixel holds a material and how light it is, so
 * leaves can be laid down as clumps from the darkest to the lightest, a stray pixel can be tidied into its neighbours,
 * and the edge away from the light can be darkened, whatever the material. Only then is it a sprite.
 */

export type Tones = readonly Color[];

/** A small shape laid down in one tone: where its pixels are, about its middle. */
export type Dab = readonly (readonly [number, number])[];
const dab = (...rows: string[]): Dab => {
  const out: [number, number][] = [], cx = Math.floor(rows[0].length / 2), cy = Math.floor(rows.length / 2);
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') out.push([x - cx, y - cy]); }));
  return out;
};
/** Clumps of broad leaves, of small leaves, and tufts of needles. */
export const LEAVES: readonly Dab[] = [
  dab('.##.', '####', '####', '.##.'), dab('.###', '####', '###.'), dab('###.', '####', '.###'), dab('.##.', '####', '.###'), dab('.#..', '###.', '####', '.##.'),
];
export const SMALL: readonly Dab[] = [dab('.##', '###', '##.'), dab('##.', '###', '.##'), dab('.#.', '###', '.##'), dab('###', '##.'), dab('##', '##')];
export const NEEDLES: readonly Dab[] = [
  dab('##...', '.##.#', '#####', '.###.'), dab('...##', '#.##.', '#####', '..##.'), dab('.##..', '#####', '.####'), dab('..#..', '.###.', '#####', '##.##'),
];

export class Paint {
  readonly mat: Int8Array;
  readonly tone: Int8Array;
  readonly ramps: Tones[] = [];
  constructor(readonly w: number, readonly h: number) {
    this.mat = new Int8Array(w * h).fill(-1);
    this.tone = new Int8Array(w * h);
  }
  /** A material to paint with. */
  use(tones: Tones): number {
    const k = this.ramps.indexOf(tones);
    return k >= 0 ? k : this.ramps.push(tones) - 1;
  }
  put(x: number, y: number, m: number, t: number): void {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    this.mat[i] = m;
    this.tone[i] = Math.max(0, Math.min(this.ramps[m].length - 1, Math.round(t)));
  }
  has(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.mat[y * this.w + x] >= 0; }
  is(x: number, y: number, m: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.mat[y * this.w + x] === m; }
  clear(x: number, y: number): void { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.mat[y * this.w + x] = -1; }
  dab(d: Dab, x: number, y: number, m: number, t: number): void { for (const [i, j] of d) this.put(Math.round(x) + i, Math.round(y) + j, m, t); }

  /** A limb from one point to another, `a` thick at its start and `b` at its end, lit from the left; `tones` from its shade side to its lit one. */
  limb(x0: number, y0: number, x1: number, y1: number, a: number, b: number, m: number, tones: readonly number[]): void {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 1.5);
    const flatter = Math.abs(x1 - x0) > Math.abs(y1 - y0);
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u, r = Math.max(1, a + (b - a) * u);
      const from = Math.round((flatter ? y : x) - r / 2);
      for (let k = 0; k < Math.round(r); k++) {
        // The first pixel across is the lit one: the left of an upright limb, the top of a level one.
        const t = tones[Math.max(0, tones.length - 1 - Math.floor((k / Math.max(1, Math.round(r))) * tones.length))];
        if (flatter) this.put(x, from + k, m, t); else this.put(from + k, y, m, t);
      }
    }
  }

  /** A pixel unlike everything round it takes after its neighbours. */
  tidy(times = 1, only?: number): void {
    const { w, h, mat, tone } = this;
    for (let n = 0; n < times; n++) {
      const was = tone.slice();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, m = mat[i];
        if (m < 0 || (only !== undefined && m !== only)) continue;
        let same = 0, sum = 0, count = 0;
        for (const j of [i - 1, i + 1, i - w, i + w]) if (mat[j] === m) { count++; sum += was[j]; if (was[j] === was[i]) same++; }
        if (count > 1 && !same) tone[i] = Math.round(sum / count);
      }
    }
  }
  /** Lone pixels and one-pixel holes of a material's outline cleaned off. */
  prune(m: number): void {
    const { w, h, mat, tone } = this, was = mat.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const near = (dx: number, dy: number) => (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h ? was[i + dy * w + dx] : -1);
      const round = [near(-1, 0), near(1, 0), near(0, -1), near(0, 1)], n = round.filter(k => k === m).length;
      if (was[i] === m && n === 0) mat[i] = -1;
      if (was[i] < 0 && n === 4) { mat[i] = m; tone[i] = tone[i - 1]; }
    }
  }
  /** What lies outside the picture's shapes, reached from its border: a gap in the leaves is not outside. */
  private outside(): Uint8Array {
    const { w, h, mat } = this, out = new Uint8Array(w * h), todo: number[] = [];
    const visit = (x: number, y: number) => { const i = y * w + x; if (x >= 0 && y >= 0 && x < w && y < h && !out[i] && mat[i] < 0) { out[i] = 1; todo.push(i); } };
    for (let x = 0; x < w; x++) { visit(x, 0); visit(x, h - 1); }
    for (let y = 0; y < h; y++) { visit(0, y); visit(w - 1, y); }
    while (todo.length) { const i = todo.pop()!, x = i % w, y = (i - x) / w; visit(x - 1, y); visit(x + 1, y); visit(x, y - 1); visit(x, y + 1); }
    return out;
  }
  /**
   * The silhouette's edge away from the light, down and to the right, in its material's darkest tones: only where it is
   * on the far side of (cx, cy) from the light, so a lit top keeps its scallops clean.
   */
  edge(m: number, tone = 0, cx = -1e3, cy = -1e3): void {
    const { w, h, mat } = this, out = this.outside(), marks: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mat[i] !== m || (x - cx) * .55 + (y - cy) < 0) continue;
      if (x + 1 >= w || out[i + 1] || y + 1 >= h || out[i + w]) marks.push(i);
    }
    for (const i of marks) this.tone[i] = Math.min(this.tone[i], tone);
  }
  sprite(ax: number, ay: number, extra: Partial<Sprite> = {}): Sprite {
    const s = sprite(this.w, this.h, Math.round(ax), Math.round(ay), extra);
    for (let i = 0; i < s.px.length; i++) if (this.mat[i] >= 0) s.px[i] = this.ramps[this.mat[i]][this.tone[i]];
    return trim(s);
  }
}

/** A clump of a crown: its middle, how wide and tall, and how light it is against the rest (-1…1). */
export interface Clump { x: number; y: number; rx: number; ry: number; up?: number }

const L = [-.5, -.74, .45];

/**
 * A crown of clumps, laid far to near, each a ball of leaves lit from the upper left and darkest where the next one
 * stands before it. `whole` is the crown's own middle and size, so the clumps on its lit side are lighter too.
 */
export function crown(p: Paint, r: () => number, m: number, clumps: readonly Clump[], o: {
  whole: Clump; dabs: readonly Dab[]; gap?: number; contrast?: number; base?: number; most?: number; share?: number; least?: number; crease?: number;
}): void {
  const { w, h } = p, gap = o.gap ?? 2.6, most = o.most ?? p.ramps[m].length - 1, least = o.least ?? 0;
  const field = new Float32Array(w * h).fill(-9);
  const ball = (c: Clump, x: number, y: number): number => {
    const u = (x - c.x) / c.rx, v = (y - c.y) / c.ry, d = u * u + v * v;
    return d > 1 ? -9 : u * L[0] + v * L[1] + Math.sqrt(1 - d) * L[2];
  };
  const CREASE = 1.5, k = Math.sqrt(CREASE);
  for (const c of clumps) for (let y = Math.max(0, Math.floor(c.y - c.ry * k)); y <= Math.min(h - 1, c.y + c.ry * k); y++) for (let x = Math.max(0, Math.floor(c.x - c.rx * k)); x <= Math.min(w - 1, c.x + c.rx * k); x++) {
    const b = ball(c, x, y);
    if (b < -5) {
      // The leaves just behind it are in its shade.
      const d = ((x - c.x) / c.rx) ** 2 + ((y - c.y) / c.ry) ** 2;
      if (d < CREASE && field[y * w + x] > -5) field[y * w + x] -= (o.crease ?? .3) * (CREASE - d) / (CREASE - 1);
      continue;
    }
    const u = (x - o.whole.x) / o.whole.rx, v = (y - o.whole.y) / o.whole.ry;
    const all = u * L[0] + v * L[1] + .25;
    field[y * w + x] = b * (1 - (o.share ?? .42)) + all * (o.share ?? .42) + (c.up ?? 0);
  }
  const shade = (f: number) => (o.base ?? 2.4) + f * (o.contrast ?? 3.1);
  // What shows between the leaves: the same crown, darker.
  for (let i = 0; i < field.length; i++) if (field[i] > -5) p.put(i % w, Math.floor(i / w), m, Math.max(least, Math.min(most - 2, Math.round(shade(field[i]) - 1.2))));
  const marks: { x: number; y: number; t: number; d: Dab }[] = [];
  for (let y = 0; y < h; y += gap) for (let x = 0; x < w; x += gap) {
    const px = x + (r() - .5) * gap * .9, py = y + (r() - .5) * gap * .9, i = Math.round(py) * w + Math.round(px), d = o.dabs[Math.floor(r() * o.dabs.length)];
    if (px < 0 || py < 0 || px >= w || py >= h || !(field[i] > -5)) continue;
    const t = shade(field[i]);
    marks.push({ x: px, y: py, t: Math.max(least, Math.min(most, Math.round(t))), d });
  }
  marks.sort((a, b) => a.t - b.t);
  for (const k of marks) p.dab(k.d, k.x, k.y, m, k.t);
}
