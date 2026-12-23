import { clamp, hash, lerp, TAU } from './grid';
import type { Color } from './kit';
import { P } from './palette';
import { mapped } from './prompts';

/*
 * How a winning run ends: sunlit water, golden ripples and rising bubbles round the news that you ate the hammerhead.
 * Drawn at the size of the art, solid pixel for solid pixel, for a page of any shape.
 */

const CROWN = [
  '..#........#........#..',
  '.###......###......###.',
  '.###.....#####.....###.',
  '.####...#######...####.',
  '.#####.#########.#####.',
  '..###################..',
  '..###################..',
  '..###################..',
  '..###################..',
  '..###################..',
  '...#################...',
] as const;

const GEM = (x: number, y: number): boolean =>
  (y === 7 || y === 8) && (x === 5 || x === 6 || (x >= 10 && x <= 12) || x === 16 || x === 17);

/** A golden crown in art pixels, lit from the upper left, with ruby stones along its band. */
export function crown(): HTMLCanvasElement {
  const el = mapped(CROWN, '', (x, y) => {
    if (GEM(x, y)) return y === 7 && (x === 5 || x === 10 || x === 16) ? P.red[4] : P.red[3];
    if (y === 10) return P.gold[1];
    if (y === 9) return P.gold[2];
    if (y <= 1 || (y <= 4 && (x === 1 || x === 9 || x === 10 || x === 19))) return P.gold[5];
    return x < 12 ? P.gold[4] : P.gold[3];
  });
  el.className = 'crown';
  el.ariaHidden = 'true';
  return el;
}

/** The clear room kept in the middle of the page so bubbles and glints never cross the news. */
export function clearBox(w: number, h: number): { hw: number; hh: number } {
  return { hw: Math.min(w * .36, 98), hh: Math.min(h * .36, 86) };
}

/** Draws one frame of the victory backdrop into a `w` by `h` art-pixel buffer. */
export function celebrationPixels(w: number, h: number, t: number, reduced = false): Uint32Array {
  const out = new Uint32Array(w * h);
  if (w <= 0 || h <= 0) return out;
  const cx = w / 2, cy = h / 2;
  const { hw, hh } = clearBox(w, h);
  const put = (x: number, y: number, c: Color) => {
    const i = Math.round(x), j = Math.round(y);
    if (i >= 0 && j >= 0 && i < w && j < h) out[j * w + i] = c;
  };
  const inside = (x: number, y: number, pad = 0) => Math.abs(x - cx) < hw + pad && Math.abs(y - cy) < hh + pad;
  const phase = reduced ? 0 : t;

  // Sunlit wave dashes dancing along the bright surface near the top.
  const bands = Math.max(8, Math.round(w / 32));
  for (let i = 0; i < bands; i++) {
    const sway = Math.sin(phase * 1.1 + i * 2.1) * 4;
    const x = Math.round(hash(i + 11, 3) * (w - 16) + 8 + sway);
    const y = Math.round(6 + hash(i + 3, 19) * Math.max(8, Math.min(28, cy - hh - 6)));
    if (inside(x, y, 6)) continue;
    const len = 3 + Math.floor(hash(i + 7, 29) * 5);
    const tone = i % 3 === 0 ? P.gold[5] : i % 3 === 1 ? P.gold[4] : P.foam[2];
    for (let dx = -len; dx <= len; dx++) put(x + dx, y, tone);
  }

  // Two expanding broken rings of gold and foam on the moment of victory.
  if (!reduced && t < 2.1) {
    const reach = Math.hypot(cx, cy) * .98;
    for (const [delay, fast, color, thick] of [[0, 165, P.gold[4], 2], [.2, 128, P.foam[2], 1]] as const) {
      const age = t - delay;
      if (age <= 0) continue;
      const r = 28 + age * fast, k = clamp(r / reach);
      if (k >= 1) continue;
      const n = Math.ceil(r * 5);
      for (let s = 0; s < thick; s++) for (let i = 0; i < n; i++) {
        if (hash(i >> 3, thick + delay * 10) < k * k * .9) continue;
        const a = i / n * TAU, px = cx + Math.cos(a) * (r - s), py = cy + Math.sin(a) * (r - s) * .86;
        if (!inside(px, py, 2)) put(px, py, color);
      }
    }
  }

  // A steady broken ring of golden water-light framing the centerpiece, even once the burst settles or under reduced motion.
  const rx = Math.min(w * .44, hw + 34), ry = Math.min(h * .44, hh + 24);
  if (rx > hw + 5 || ry > hh + 5) {
    const n = Math.ceil(Math.max(rx, ry) * 6);
    for (let i = 0; i < n; i++) {
      const seg = (i / n * 16 + phase * .12) % 1;
      if (seg > .42) continue;
      const a = i / n * TAU, px = cx + Math.cos(a) * rx, py = cy + Math.sin(a) * ry;
      if (!inside(px, py, 3)) put(px, py, seg < .14 ? P.gold[5] : P.gold[4]);
    }
  }

  // Rising bubbles and four-point golden glints framing the news.
  const count = clamp(Math.round(w * h / 1700), 34, 72);
  for (let i = 0; i < count; i++) {
    const h0 = hash(i + 1, 7), h1 = hash(i + 1, 23), h2 = hash(i + 1, 41), h3 = hash(i + 1, 59);
    const speed = 9 + h2 * 14;
    const baseX = lerp(6, w - 7, h0);
    const y = (((h1 * (h + 24) - phase * speed) % (h + 24)) + (h + 24)) % (h + 24) - 12;
    const x = baseX + Math.sin(phase * (1.1 + h3 * .7) + h0 * TAU) * (reduced ? 0 : 2.5);
    if (inside(x, y, 6)) continue;

    if (i % 3 === 0) {
      // A calm four-point golden star-glint.
      const big = reduced ? h3 > .38 : Math.sin(phase * 1.9 + h0 * TAU) > -.1;
      const r = big ? (h2 > .72 ? 3 : 2) : 1;
      put(x, y, P.gold[5]);
      for (let d = 1; d <= r; d++) {
        const tone = d === 1 ? P.gold[4] : P.gold[3];
        put(x - d, y, tone); put(x + d, y, tone); put(x, y - d, tone); put(x, y + d, tone);
      }
    } else {
      // A pixel bubble, lit from the upper left like bubbles.ts.
      const large = h3 > .45;
      if (large) {
        for (const [dx, dy, c] of [
          [-1, -2, P.sea[8]], [0, -2, P.sea[8]], [1, -2, P.sea[8]],
          [-2, -1, P.sea[8]], [-1, -1, P.foam[2]], [0, -1, P.foam[2]], [1, -1, P.sea[1]], [2, -1, P.sea[8]],
          [-2, 0, P.sea[8]], [-1, 0, P.foam[2]], [0, 0, P.sea[2]], [1, 0, P.teal[2]], [2, 0, P.sea[8]],
          [-2, 1, P.sea[8]], [-1, 1, P.sea[1]], [0, 1, P.teal[2]], [1, 1, P.teal[1]], [2, 1, P.sea[8]],
          [-1, 2, P.sea[8]], [0, 2, P.sea[8]], [1, 2, P.sea[8]],
        ] as const) put(x + dx, y + dy, c);
      } else {
        for (const [dx, dy, c] of [
          [0, -1, P.sea[8]], [1, -1, P.sea[8]],
          [-1, 0, P.sea[8]], [0, 0, P.foam[2]], [1, 0, P.sea[1]], [2, 0, P.sea[8]],
          [-1, 1, P.sea[8]], [0, 1, P.sea[1]], [1, 1, P.teal[1]], [2, 1, P.sea[8]],
          [0, 2, P.sea[8]], [1, 2, P.sea[8]],
        ] as const) put(x + dx, y + dy, c);
      }
    }
  }
  return out;
}

export class Celebration {
  private readonly g: CanvasRenderingContext2D;
  private picture!: ImageData;
  private out!: Uint32Array;
  private w = 0; private h = 0;
  private t = 0;
  private active = false;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }

  /** `size` is the width of an art pixel on the page. */
  fit(w: number, h: number, size: number): void {
    const { canvas: c } = this;
    this.w = c.width = w; this.h = c.height = h;
    c.style.width = `${w * size}px`; c.style.height = `${h * size}px`;
    this.picture = new ImageData(w, h);
    this.out = new Uint32Array(this.picture.data.buffer);
    if (this.active) this.draw();
  }

  start(): void {
    this.active = true;
    this.t = 0;
    this.draw();
  }

  stop(): void {
    this.active = false;
  }

  tick(dt: number): void {
    if (!this.active || this.still.matches) return;
    this.t += dt;
    this.draw();
  }

  private draw(): void {
    this.out.set(celebrationPixels(this.w, this.h, this.t, this.still.matches));
    this.g.putImageData(this.picture, 0, 0);
  }
}
