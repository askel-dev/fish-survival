import { clamp, hash, lerp, smooth } from './grid';
import type { Color } from './kit';
import { P } from './palette';

/*
 * How a run ends: seen from inside the mouth. It snaps shut over the whole page, then opens far enough to read
 * what happened. Drawn at the size of the art, for a page of any shape.
 */
const WAIT = .12, SHUT = .3, HELD = .42, OPEN = .85;
/** Where the lips are: shut, at rest round the news, and off the page. */
const CLOSED = 0, REST = 1, AWAY = 2;
/** The most of the page it leaves clear on a tall one, in art pixels. */
const ROOMY = 236;

/**
 * The mouth on a page `w` by `h` art pixels: how far either lip is from the middle at `x`, and the size of its teeth.
 * Shut, its lips are half a tooth from the middle, so that the two rows lock together.
 */
export function mouth(w: number, h: number): { lip: (x: number, open: number) => number; tooth: number; wide: number } {
  const size = clamp((h - 128) / 120, .3, 1), mid = Math.min(h / 2 - 14 * size, ROOMY / 2), corner = Math.min(26 * size, mid);
  const tooth = Math.min(40 * size, w * .14), off = h / 2 + tooth - corner;
  return {
    lip: (x, open) => {
      const v = ((x - w / 2) / (w / 2)) ** 2;
      return lerp(tooth * .5, lerp(mid, corner, .15 * v + .85 * v * v), Math.min(REST, open)) + Math.max(0, open - REST) * off;
    },
    tooth, wide: Math.round(lerp(16, 26, size)),
  };
}

const TOOTH = { back: [P.grey[2], P.grey[2], P.grey[1]], front: [P.birch[4], P.birch[3], P.birch[2]] } as const;
/** The gums from the lip in: a tone, how deep it goes, and how ragged its edge is. */
const GUMS: readonly (readonly [Color, number, number])[] = [[P.pink[2], 2, 0], [P.pink[1], 6, 3], [P.pink[0], 13, 4], [P.heather[0], 22, 5]];

export class Jaw {
  private readonly g: CanvasRenderingContext2D;
  private picture!: ImageData;
  private out!: Uint32Array;
  private w = 0; private h = 0;
  /** Seconds since the bite. */
  private t = Infinity;
  private still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }

  /** `size` is the width of an art pixel on the page. */
  fit(w: number, h: number, size: number): void {
    const { canvas: c } = this;
    this.w = c.width = w; this.h = c.height = h;
    c.style.width = `${w * size}px`; c.style.height = `${h * size}px`;
    this.picture = new ImageData(w, h);
    this.out = new Uint32Array(this.picture.data.buffer);
    if (this.t >= OPEN) this.draw(REST);
  }

  bite(): void {
    this.t = this.still.matches ? OPEN : 0;
    this.draw(this.t ? REST : AWAY);
  }

  tick(dt: number): void {
    if (this.t >= OPEN) return;
    this.t += dt;
    const { t } = this;
    this.draw(t < SHUT ? lerp(AWAY, CLOSED, clamp((t - WAIT) / (SHUT - WAIT)) ** 2) : lerp(CLOSED, REST, smooth((t - HELD) / (OPEN - HELD))));
  }

  private draw(open: number): void {
    const { w, h, out } = this, { lip } = mouth(w, h);
    out.fill(0);
    const [upper, lower] = [1, -1].map(way => {
      const gum = Float32Array.from({ length: w }, (_, x) => h / 2 - way * lip(x, open));
      for (let x = 0; x < w; x++) {
        let y = Math.round(gum[x]) - way;
        for (let k = 0; k <= GUMS.length; k++) {
          const [tone, deep, by] = GUMS[k] ?? [P.sea[8], h * 3, 0], end = Math.round(gum[x]) - way * (1 + Math.ceil(deep + hash(x >> 3, k + way * 9) * by));
          if (way > 0) y = Math.min(y, h - 1); else y = Math.max(y, 0);
          for (; (y - end) * way > 0 && y >= 0 && y < h; y -= way) out[y * w + x] = tone;
        }
      }
      return gum;
    });
    // Teeth over both gums, so that they lock together when it shuts. Those of one jaw stand between those of the other.
    for (const front of [false, true]) { this.teeth(upper, 1, front); this.teeth(lower, -1, front); }
    this.g.putImageData(this.picture, 0, 0);
  }

  /** A row of teeth along a gum, each standing square to its bit of it. `way` is 1 for the upper jaw, -1 for the lower. */
  private teeth(gum: Float32Array, way: number, front: boolean): void {
    const { w, h, out } = this, { tooth, wide } = mouth(w, h), tones = TOOTH[front ? 'front' : 'back'], half = wide / 2 - .5;
    for (let k = -1; k * wide < w + wide; k++) {
      const x0 = (k + (front === way > 0 ? 0 : .5)) * wide, root = Math.round(clamp(x0, 3, w - 4)), y0 = gum[root];
      const long = tooth * (front ? 1 : .75) * (.8 + .35 * hash(k + 2, way + 1)) * (1 - .3 * Math.abs(clamp(x0 / w) * 2 - 1));
      // Which way is out of the gum here. Less than the full lean, or the last ones would lie flat.
      const slope = (gum[root + 3] - gum[root - 3]) / 6 * .6, size = Math.hypot(slope, 1), nx = -slope * way / size, ny = way / size;
      const xTip = x0 + nx * long, yTip = y0 + ny * long;
      const top = Math.max(0, Math.floor(Math.min(y0, yTip) - half)), bottom = Math.min(h - 1, Math.ceil(Math.max(y0, yTip) + half));
      const left = Math.max(0, Math.floor(Math.min(x0, xTip) - half)), right = Math.min(w - 1, Math.ceil(Math.max(x0, xTip) + half));
      for (let x = left; x <= right; x++) {
        const lip = Math.round(gum[x]);
        for (let y = top; y <= bottom; y++) {
          const dx = x - x0, dy = y - y0, along = dx * nx + dy * ny, across = (dx * ny - dy * nx) * way, deep = (y - lip) * way;
          if (along >= long || deep < 0 || Math.abs(across) > half) continue;
          const reach = along > 0 ? half * (1 - along / long) ** .82 : half, u = across / Math.max(1, reach);
          if (Math.abs(u) > 1) continue;
          out[y * w + x] = Math.abs(u) > .99 - 1 / Math.max(2, reach) ? P.ink[0] : front && deep < 3 ? P.pink[3] : tones[u > .35 ? 2 : u > -.45 ? 1 : 0];
        }
      }
    }
  }
}
