import { clamp } from './grid';

/*
 * The noise the water and the mist are made of, moving. Each is a tile that slides at its own pace, by parts of a pixel
 * and not a whole one at a time: then a crest gains a pixel here and loses one there, a few each frame, where the whole
 * sea used to change at once. Only some of its rows are moved on in any one frame, never two that touch.
 */
const N = 256, NM = N - 1;
/** How much a pixel of a tile is like the next across, down and aslant, 1 for the same: what two of them blended lose. */
interface Alike { mean: number; across: number; down: number; aslant: number }
const known = new WeakMap<Uint8Array, Alike>();
function alikeIn(px: Uint8Array): Alike {
  let k = known.get(px);
  if (k) return k;
  let sum = 0, own = 0, across = 0, down = 0, aslant = 0;
  for (const v of px) sum += v;
  const mean = sum / px.length;
  for (let i = 0; i < px.length; i++) {
    const a = px[i] - mean, row = i & ~NM, next = (row + N) % px.length, x = i & NM, x1 = (x + 1) & NM;
    own += a * a; across += a * (px[row + x1] - mean); down += a * (px[next + x] - mean); aslant += a * (px[next + x1] - mean);
  }
  known.set(px, (k = { mean, across: across / own, down: down / own, aslant: aslant / own }));
  return k;
}

export class Slid {
  readonly px: Uint8ClampedArray;
  private at = NaN;
  private turn = 0;
  private readonly every: number;
  private readonly alike: Alike;
  /** `from`, a tile 256 wide, sliding `vx` and `vy` pixels a second from (x0, y0) of it. */
  constructor(private readonly from: Uint8Array, private readonly vx: number, private readonly vy: number, private readonly x0 = 0, private readonly y0 = 0) {
    this.px = new Uint8ClampedArray(from.length);
    this.alike = alikeIn(from);
    // The slow ones need seeing to less often: a row goes about a third of a pixel at a time.
    this.every = 2 ** clamp(Math.round(Math.log2(18 / Math.max(.1, Math.hypot(vx, vy)))), 1, 4);
  }
  /** The tile as it lies at `t`. */
  to(t: number): Uint8ClampedArray {
    if (t === this.at) return this.px;
    const all = !(t > this.at && t - this.at < .12), step = all ? 1 : this.every, { from, px } = this, high = from.length / N;
    this.at = t; this.turn++;
    const dx = this.x0 + t * this.vx, dy = this.y0 + t * this.vy, ix = Math.floor(dx), iy = Math.floor(dy), u = Math.round((dx - ix) * 256), v = Math.round((dy - iy) * 256), u0 = 256 - u, v0 = 256 - v;
    // Between two pixels the noise would be paler than on one, and the sea would pant as it slid: it is drawn out again by as much.
    const { mean, across, down, aslant } = this.alike, a = u / 256, b = v / 256, p = 2 * a * (1 - a), q = 2 * b * (1 - b), gain = 1 / Math.sqrt((1 - p) * (1 - q) + p * (1 - q) * across + q * (1 - p) * down + p * q * aslant);
    const scale = gain / 65536, base = mean * (1 - gain);
    // Rows are taken in an order that keeps those done together apart.
    for (let k = all ? 0 : this.turn % step; k < high; k += step) {
      const y = all ? k : (k & ~15) + (k * 5 & 15), r0 = (y + iy & high - 1) * N, r1 = (y + iy + 1 & high - 1) * N, to = y * N;
      let l = from[r0 + (ix & NM)] * v0 + from[r1 + (ix & NM)] * v;
      for (let x = 0; x < N; x++) {
        const c = x + ix + 1 & NM, r = from[r0 + c] * v0 + from[r1 + c] * v;
        px[to + x] = base + (l * u0 + r * u) * scale;
        l = r;
      }
    }
    return px;
  }
}
/** When each row's own beat falls, 0 to 1: what twinkles by a beat does it a row at a time. */
export const late = Float32Array.from({ length: N }, (_, y) => (y * 157 & NM) / N);
