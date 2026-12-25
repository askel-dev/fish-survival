import { Batch, put, texture, type GL } from './card-gl';
import { TONES, boxOf, poseOf, roomOf, seenThrough, threads, type Above } from './fish-above';
import { MAT } from './fish-above-plans';
import { shining } from './glow';
import type { Swimmer } from './painter';
import { FISH } from './shaders-fish';

/*
 * The fish, for the card. A fish's plan, what it is made of a quarter of a pixel at a time, goes onto a sheet the first
 * time it is seen. Each frame it is then only told how the fish lies, and where on another sheet to lay it out before it
 * is drawn into the water (shaders-fish.ts).
 */
/** The sheet the plans lie on, and the one the fish are laid out on. */
const SHEET = 2048;
export const CELLS = [2048, 1024] as const;
/**
 * A fish that swims all but straight along a row or a column has its pixels right between two points of its plan, and which
 * one it takes goes by the last trace of a turn in its heading. The card's numbers are too coarse for that trace, so it is
 * made just large enough for them.
 */
const kept = (v: number): number => { const a = Math.abs(v); return a > 0 && a < 1e-5 ? Math.sign(v) * 1e-5 : a < 1 && a > 1 - 1e-6 ? Math.sign(v) * (1 - 1e-6) : v; };
const TAU = Math.PI * 2, HEAD = MAT.count * TONES;

export class Fishes {
  readonly bodies = new Batch(FISH);
  /** The thin things of them all, under their bodies and over them. */
  readonly behind = new Batch(4, true, 256); readonly before = new Batch(4, true, 256);
  private gl!: GL;
  /** Which rows of the sheet each plan has, the oldest first. */
  private readonly plans = new Map<Above, { from: number; to: number }>();
  private row = 0;
  /** Where the next fish is laid out, and how high this row of them is. */
  private x = 0; private y = 0; private high = 0;

  make(gl: GL): void {
    this.gl = gl;
    texture(gl, 'sheets', 'RGBA8UI', SHEET, SHEET);
    this.plans.clear(); this.row = 0;
    for (const b of [this.bodies, this.behind, this.before]) b.make(gl);
  }
  begin(): void { this.x = this.y = this.high = this.bodies.n = this.behind.n = this.before.n = 0; }

  /** The first pixel of a fish's plan on the sheet: its colours, how each part shines after dark, then its frames. */
  private planOf(a: Above): number {
    const had = this.plans.get(a);
    if (had) return had.from * SHEET;
    const { plan: { frames, tw, th }, tones, lights } = a, each = tw * th, rows = Math.ceil((HEAD + MAT.count + each * frames.length) / SHEET);
    if (this.row + rows > SHEET) this.row = 0;
    const from = this.row, to = (this.row += rows);
    // The oldest make way.
    for (const [other, at] of this.plans) if (at.from < to && at.to > from) this.plans.delete(other);
    this.plans.set(a, { from, to });
    const px = new Uint8Array(rows * SHEET * 4);
    px.set(new Uint8Array(tones.buffer, tones.byteOffset, HEAD * 4));
    for (let m = 0; m < MAT.count; m++) px[(HEAD + m) * 4] = shining(0, lights?.by[m] ?? 0) >>> 24;
    frames.forEach(({ mat, side, end }, f) => {
      for (let k = 0, o = (HEAD + MAT.count + f * each) * 4; k < each; k++, o += 4) { px[o] = mat[k]; px[o + 1] = side[k] + 128; px[o + 2] = end[k] + 128; }
    });
    put(this.gl, 'sheets', 0, from, SHEET, rows, px);
    return from * SHEET;
  }

  /** Writes a fish down, its middle (x, y) of the view, `rank` and `turn` as the water has them. */
  add({ art, h, phase, bend, stroke, down, deep, shine }: Swimmer, x: number, y: number, dark: number, rank: number, turn: number): void {
    const { plan: p, len, waves, early } = art, q = poseOf(art, h, phase, bend, stroke);
    // The furthest its spine can be off its line, at either end of it.
    const past = Math.max(p.fore, p.trail) + 1, reach = Math.abs(q.amp) * Math.min(1.4, 1 + past / len) ** early + Math.abs(q.curve) * (1 + 2 * past / len) ** 2;
    boxOf(art, q, reach, roomOf(art));
    const w = q.x1 - q.x0 + 3, high = q.y1 - q.y0 + 3;
    if (this.x + w > CELLS[0]) { this.x = 0; this.y += this.high; this.high = 0; }
    if (this.y + high > CELLS[1]) return;
    const cx = this.x + 1, cy = this.y + 1;
    this.x += w; this.high = Math.max(this.high, high);

    const { behind, before } = this, first = behind.n;
    threads(art, q, shine === undefined ? dark : 0, (px, py, what, over) => {
      const to = over ? before : behind, at = to.next();
      to.ints[at] = cx + px - q.x0; to.ints[at + 1] = cy + py - q.y0; to.ints[at + 2] = what;
    });
    // Of those behind, what came first stays: the card keeps what comes last.
    for (let a = first * 4, b = (behind.n - 1) * 4; a < b; a += 4, b -= 4) for (let k = 0; k < 3; k++) { const v = behind.ints[a + k]; behind.ints[a + k] = behind.ints[b + k]; behind.ints[b + k] = v; }

    const { much, wash, blue } = seenThrough(down), at = this.bodies.next();
    this.bodies.floats.set([
      x, y, kept(q.cos), kept(q.sin), q.x0, q.y0, q.x1, q.y1, cx, cy, q.way, this.planOf(art), q.beat * TAU, q.amp, early, waves * TAU / len,
      q.curve, len, p.half, q.frame, p.tw, p.th, art.bare ? -art.grain : art.grain, art.seed % 61, much, shine === undefined ? wash : 0, blue, Math.max(1, deep),
      shine === undefined ? 0 : shining(0, dark * shine) >>> 24, rank, turn, art.outline ? -(art.outline & 0xffffff) : +(shine === undefined && dark > 0 && art.lights !== null),
    ], at);
  }
}
