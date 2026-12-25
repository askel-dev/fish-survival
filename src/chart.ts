import './chart.css';
import { clamp, lerp, smooth } from './grid';
import { WORLD } from './map';
import type { Bounds } from './swimmer';

/*
 * Where the next match is: the whole island from above, as it is, and a frame that hops from one spot to another, slower and
 * slower. Where it stays the view goes down through it until it is the view of the match. It only says what of the sea is on
 * the page and draws the frame. The sea itself, and what is heard and felt, are up to two.ts (`cues`).
 */

/** What of the sea is on the page: what lies in its top left corner, and how many of the page's pixels an art pixel is. */
export interface Framing { readonly x: number; readonly y: number; readonly s: number }
/** `k`: how near the end a hop is, 0 to 1. `pan`: on which side of the page. */
export interface Cue { readonly what: 'hop' | 'land' | 'dive'; readonly k: number; readonly pan: number }

/** Seconds the island is seen before the frame comes, those the first hop and the last take, those it stays where it lands, and those the way down takes. */
const LOOKS = 1, QUICK = .09, SLOW = .36, STAYS = .5, DIVES = .8;
const HOPS = 9;
/** Water round the outermost spots, in art pixels. */
const ROUND = 8;

/** The part of the world, as wide to its height as the page, that has all of the arenas in it. The island is in the middle as far as there is a world to its west. */
export function viewOf(arenas: readonly Bounds[], aspect: number): { x: number; y: number; w: number; h: number } {
  const x0 = Math.max(WORLD.x0, Math.min(...arenas.map(a => a.x0)) - ROUND), y0 = Math.max(WORLD.y0, Math.min(...arenas.map(a => a.y0)) - ROUND);
  const x1 = Math.max(...arenas.map(a => a.x1)) + ROUND, y1 = Math.max(...arenas.map(a => a.y1)) + ROUND;
  const w = Math.ceil(Math.max(x1 - x0, (y1 - y0) * aspect)), h = Math.ceil(Math.max(y1 - y0, (x1 - x0) / aspect));
  return { x: Math.floor(Math.max(WORLD.x0, (x0 + x1 - w) / 2)), y: Math.floor(Math.max(WORLD.y0, (y0 + y1 - h) / 2)), w, h };
}
/** `k` of the way from one framing down to another, as fast all the way as it looks. Nothing past the first is ever on the page. */
export function between(from: Framing, to: Framing, k: number): Framing {
  const s = from.s * (to.s / from.s) ** k, g = to.s === from.s ? k : (s - from.s) / (to.s - from.s);
  // An edge of the page goes straight from where it was to where it will be, seen from above.
  const edge = (a: number, b: number) => lerp(a * from.s, b * to.s, g) / s;
  return { x: edge(from.x, to.x), y: edge(from.y, to.y), s };
}
/** The way the frame goes: `n` spots, none twice running, and the last is the one. */
export function wayTo(spot: number, of: number, n = HOPS, random: () => number = Math.random): number[] {
  const way = [spot];
  while (way.length < n) { const next = Math.floor(random() * of); if (next !== way[0] && (of < 3 || next !== way[1])) way.unshift(next); }
  return way;
}
/** Seconds after the first hop at which each comes, and the frame has landed. */
export const hopsAt = (n = HOPS): number[] => Array.from({ length: n }, (_, i) => Array.from({ length: i }, (_, j) => lerp(QUICK, SLOW, (j / Math.max(1, n - 2)) ** 2)).reduce((a, b) => a + b, 0));

export class Chart {
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly root = document.createElement('div');
  private readonly frame = document.createElement('div');
  private way: number[] = [];
  private at: number[] = [];
  private t = 0; private hop = -1; private landed = Infinity; private dove = false;
  private from: Framing = { x: 0, y: 0, s: 1 }; private to: Framing = this.from;
  private arenas: readonly Bounds[] = [];
  /** What has just happened. Whoever reads them empties it. */
  readonly cues: Cue[] = [];

  constructor(parent: HTMLElement, private readonly canvas: HTMLCanvasElement) {
    this.root.className = 'chart'; this.root.hidden = true;
    this.frame.className = 'frame';
    this.frame.append(...Array.from({ length: 4 }, () => document.createElement('i')));
    this.root.append(this.frame);
    parent.append(this.root);
  }

  /** From `arenas` it picks the `spot`th. `fit` has to have been called. */
  open(spot: number): void {
    this.way = this.still.matches ? [spot] : wayTo(spot, this.arenas.length);
    this.at = hopsAt(this.way.length);
    this.t = 0; this.hop = -1; this.landed = Infinity; this.dove = false;
    this.cues.length = 0;
    this.root.hidden = false;
    this.root.className = 'chart';
    this.show();
  }
  close(): void { this.root.hidden = true; this.canvas.style.transform = ''; }

  /** At the start, and whenever the window changes: all there is to choose from, what is on the page now, and what will be in the match. */
  fit(arenas: readonly Bounds[], from: Framing, to: Framing): void { this.arenas = arenas; this.from = from; this.to = to; if (this.way.length) this.show(); }

  /** Seconds from its opening until it goes down, if nobody is in a hurry. */
  get dives(): number { return LOOKS + this.at.at(-1)! + STAYS; }
  /** On its way down. */
  get diving(): boolean { return this.dove; }
  /** How far down it is, 0 to 1. */
  private get down(): number { return this.still.matches ? 0 : clamp((this.t - this.landed - STAYS) / DIVES); }
  get over(): boolean { return this.t >= this.landed + STAYS + (this.still.matches ? .3 : DIVES); }

  /** Somebody has seen enough: straight to where it lands. */
  hurry(): void { if (this.hop < this.way.length - 1) { this.hop = this.way.length - 2; this.at = this.at.map(() => 0); this.t = Math.max(this.t, LOOKS); } }

  tick(dt: number): void {
    this.t += dt;
    const { way, at } = this;
    while (this.hop < way.length - 1 && this.t >= LOOKS + at[this.hop + 1]) {
      const last = ++this.hop === way.length - 1;
      if (last) { this.landed = this.t; this.root.classList.add('landed'); }
      this.root.classList.add('on');
      this.cues.push({ what: last ? 'land' : 'hop', k: this.hop / Math.max(1, way.length - 1), pan: this.pan });
    }
    if (!this.dove && this.t >= this.landed + STAYS) { this.dove = true; this.root.classList.add('diving'); this.cues.push({ what: 'dive', k: 1, pan: this.pan }); }
    this.show();
  }
  private get pan(): number { const a = this.arenas[this.way[this.hop]], { x, s } = this.from; return clamp((((a.x0 + a.x1) / 2 - x) * s / innerWidth) * 2 - 1, -1, 1); }

  private show(): void {
    const { from, canvas: { style }, frame } = this, k = this.down, f = k ? between(from, this.to, smooth(k)) : from, a = this.arenas[this.way[Math.max(0, this.hop)]];
    style.transform = k ? `translate(${(from.x - f.x) * f.s}px, ${(from.y - f.y) * f.s}px) scale(${f.s / from.s})` : '';
    // From above many art pixels share one of the page's. On the way down each comes out, as coarse as in the match.
    style.imageRendering = k ? 'pixelated' : 'auto';
    if (!a) return;
    frame.style.left = `${(a.x0 - f.x) * f.s}px`; frame.style.top = `${(a.y0 - f.y) * f.s}px`;
    frame.style.width = `${(a.x1 - a.x0) * f.s}px`; frame.style.height = `${(a.y1 - a.y0) * f.s}px`;
  }
}
