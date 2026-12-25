import './highlights.css';
import { dodge, type Box } from './quip';
import type { Moment } from './announcer';
import type { DuelEvent } from './duel';
import { clamp } from './grid';

/*
 * The best moment of a match, once more, before the score. The last second or so is always kept, so when something happens
 * the run-up to it is there already. It is shown in slow motion and close by, over the whole page, and the announcer has
 * his say once it has hit.
 */

/** Seconds kept from before the moment and after it, and how many pictures there are of each. */
const LEAD = 1.12, TAIL = .66, RATE = 30;
/** The run-up goes at full speed for so long, and the rest at `SLOW`. That puts the moment itself at `HIT`, and he speaks just after. */
const RUN = .8, SLOW = .5, HIT = RUN + (LEAD - RUN) / SLOW, SAYS = HIT + .1;
/** How long it takes altogether. */
export const SHOT = HIT + TAIL / SLOW;
/** How near the hammerhead has to be for a narrow escape, in art pixels. */
const NEAR = 80;
/** The most art pixels a picture is wide or high. */
const MOST = 640;
type Frame = { image: HTMLCanvasElement; time: number; players: Box[] };
type Clip = { time: number; x: number; y: number; score: number; kind: Moment; frames: Frame[] };
type Point = { x: number; y: number };

/** A short rolling buffer, and the best of the match so far. */
export class Highlights {
  private pool: HTMLCanvasElement[] = [];
  private recent: Frame[] = [];
  private best?: Clip;
  private time = 0;
  private next = 0;

  /** A turn begins: the first of a match, or the `second`. */
  turn(second: boolean): void {
    if (!second) this.best = undefined;
    this.recent = [];
  }

  /** What is worth seeing again: a win or a dash to safety under its nose, a full belly lost, then gold, and a wall only if there was nothing else. */
  mark(e: DuelEvent, fish: Point, hunter: Point, view: Point & { w: number; h: number }): void {
    const d = Math.hypot(fish.x - hunter.x, fish.y - hunter.y), between = { x: (fish.x + hunter.x) / 2, y: (fish.y + hunter.y) / 2 };
    const offer = (p: Point, score: number, kind: Moment) => {
      if (this.best && score < this.best.score) return;
      this.best = { time: this.time, score, kind, x: (p.x - view.x) / view.w, y: (p.y - view.y) / view.h, frames: this.recent.slice() };
    };
    switch (e.kind) {
      // What it ate goes down by itself, so a win with nobody near is only a fish that swims.
      case 'won': if (d < NEAR) offer(between, 12, 'beaten'); break;
      case 'spilt': offer(e, 6 + Math.min(5, e.out.length), 'spill'); break;
      case 'miss': if (d < NEAR) offer(between, 9 - d / 16, 'miss'); else offer(e, 2, 'miss'); break;
      case 'gulp': offer(e, 6, 'gulp'); break;
      case 'bitten': offer(e, 5, 'tiny'); break;
      case 'bonk': offer(e, 3, 'bonk'); break;
    }
  }

  /** Whether this frame is one to keep, `dt` seconds of the game after the last. Once the turn is `over`, only what still belongs to the best is. */
  due(dt: number, over: boolean): boolean {
    this.time += dt;
    if (this.time < this.next || over && !this.fresh) return false;
    this.next = Math.max(this.next + 1 / RATE, this.time);
    return true;
  }
  private get fresh(): boolean { return !!this.best && this.time - this.best.time <= TAIL; }

  /** Copies the sea, `art` art pixels wide, right after it is drawn: the browser discards it. */
  capture(sea: HTMLCanvasElement, art: number, players: Box[]): void {
    this.recent = this.recent.filter(f => this.time - f.time <= LEAD);
    const used = new Set([...this.recent, ...(this.best?.frames ?? [])].map(f => f.image));
    let image = this.pool.find(c => !used.has(c));
    if (!image) this.pool.push(image = document.createElement('canvas'));
    const scale = Math.min(art / sea.width, MOST / Math.max(sea.width, sea.height)), w = Math.max(1, Math.round(sea.width * scale)), h = Math.max(1, Math.round(sea.height * scale));
    if (image.width !== w || image.height !== h) { image.width = w; image.height = h; }
    const g = image.getContext('2d', { alpha: false });
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.drawImage(sea, 0, 0, w, h);
    const frame = { image, time: this.time, players };
    this.recent.push(frame);
    if (this.fresh) this.best!.frames.push(frame);
  }

  private root = document.createElement('section');
  private screen = document.createElement('canvas');
  private skip = document.createElement('button');
  private said = false;
  private skipped = false;

  /** `keys` skip it. False if there is nothing to see. */
  open(keys: HTMLElement[]): boolean {
    if (!this.best || this.best.frames.length < 2) return false;
    this.said = this.skipped = false;
    this.root.className = 'highlights';
    this.root.ariaLabel = 'Best moment';
    this.screen.ariaLabel = 'Slow motion replay';
    this.skip.ariaLabel = 'Skip replay';
    this.skip.replaceChildren(...keys, '▶▶');
    this.skip.onclick = () => { this.skipped = true; };
    this.root.replaceChildren(this.screen, this.skip);
    document.body.append(this.root);
    return true;
  }
  close(): void { this.root.remove(); }

  /** Shows it `t` seconds in, until it is over. `say` has the announcer say something of that kind on the element it gets. */
  tick(t: number, calm: boolean, say: (kind: Moment, on: HTMLElement) => void): boolean {
    const clip = this.best;
    if (!clip || this.skipped || t >= SHOT) return true;
    const seek = clip.time - LEAD + Math.min(t, RUN) + Math.max(0, t - RUN) * SLOW;
    const { image, players } = clip.frames.find(f => f.time >= seek) ?? clip.frames[clip.frames.length - 1], w = image.width, h = image.height;
    const zoom = calm ? 1.45 : 1.05 + .85 * Math.sin(clamp(t / HIT) * Math.PI / 2);
    const out = this.screen, g = out.getContext('2d')!;
    // Twice as fine, so that it closes in smoothly.
    if (out.width !== w * 2 || out.height !== h * 2) { out.width = w * 2; out.height = h * 2; }
    g.imageSmoothingEnabled = false;
    const x = clamp(clip.x - .5 / zoom, 0, 1 - 1 / zoom), y = clamp(clip.y - .5 / zoom, 0, 1 - 1 / zoom);
    g.drawImage(image, x * w, y * h, w / zoom, h / zoom, 0, 0, w * 2, h * 2);
    if (!this.said && t >= SAYS) { this.said = true; say(clip.kind, this.root); }
    const tag = this.said && this.root.querySelector<HTMLElement>('.callout');
    if (tag) {
      // The canvas covers the page, cropping equally at opposite edges.
      const scale = Math.max(innerWidth / w, innerHeight / h), sx = w * scale / innerWidth, sy = h * scale / innerHeight;
      dodge(tag, players.map(p => ({
        left: (p.left - x) * zoom * sx + (1 - sx) / 2, top: (p.top - y) * zoom * sy + (1 - sy) / 2,
        width: p.width * zoom * sx, height: p.height * zoom * sy,
      })));
      // This close there may be no room. Then they stay where they are: the joke is half of it.
      tag.removeAttribute('data-blocked');
    }
    return false;
  }
}
