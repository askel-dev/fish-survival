import './highlights.css';
import type { DuelEvent } from './duel';
import { clamp } from './grid';
import { BROAD } from './logo';
import { cut } from './name';
import { picture } from './prompts';
import type { Sound } from './sound';

const LEAD = 1.12, TAIL = .38, SHOT = 2.45;
type Frame = { image: HTMLCanvasElement; time: number };
type Beat = { time: number; x: number; y: number; score: number; line: string };
type Clip = Beat & { frames: Frame[] };
type Point = { x: number; y: number };

function logo() {
  const { w, h, letters } = cut(BROAD, 216);
  const pixels = new Uint32Array(w * h);
  for (const layer of ['line', 'face'] as const) for (const letter of letters) {
    const { at, color } = letter[layer];
    color.forEach((c, i) => pixels[at[i * 2 + 1] * w + at[i * 2]] = c);
  }
  return picture(w, h, 'Sorry I Ate You', (x, y) => pixels[y * w + x]);
}

/** A short rolling buffer, one keeper per turn and a single all-time best for these two players. */
export class Highlights {
  private pool: HTMLCanvasElement[] = [];
  private recent: Frame[] = [];
  private clips: Clip[] = [];
  private best?: Clip;
  private first?: Clip;
  private record?: Clip;
  private time = 0;
  private next = 0;

  turn(second: boolean) {
    this.first = second ? this.best : undefined;
    this.best = undefined;
    this.recent = [];
    this.time = this.next = 0;
  }

  mark(e: DuelEvent, fish: Point, hunter: Point, view: Point & { w: number; h: number }) {
    const offer = (p: Point, score: number, line: string) => {
      if (this.best && score < this.best.score) return;
      this.best = { time: this.time, score, line, x: (p.x - view.x) / view.w, y: (p.y - view.y) / view.h, frames: this.recent.slice() };
    };
    switch (e.kind) {
      case 'caught': offer(fish, 9, 'Lunch is cancelled.'); break;
      case 'bonk': offer(e, 8, e.glass ? 'That’s a wall.' : 'Rock solid.'); break;
      case 'spilt': offer(e, 5 + Math.min(5, e.out.length), 'Free samples!'); break;
      case 'bitten': offer(e, 5, 'Ouch.'); break;
      case 'gulp': offer(e, 7, 'Jackpot!'); break;
      case 'miss': {
        const d = Math.hypot(fish.x - hunter.x, fish.y - hunter.y);
        if (d < 80) offer({ x: (fish.x + hunter.x) / 2, y: (fish.y + hunter.y) / 2 }, 9 - d / 16, 'By a fin!');
        else offer(e, 3, 'All water.');
        break;
      }
      case 'eat': offer(e, 2, 'Worth it.'); break;
      case 'won': offer(fish, 6, 'Payday!'); break;
      case 'dusk': offer(fish, 1, 'Still hungry?'); break;
    }
  }

  /** Copy the sea immediately after WebGL draws, before the browser discards it. No HUD or readPixels. */
  capture(sea: HTMLCanvasElement, dt: number, last: boolean) {
    this.time += dt;
    if (!last && this.time < this.next) return;
    this.next = Math.max(this.next + 1 / 24, this.time);
    this.recent = this.recent.filter(f => this.time - f.time <= LEAD);
    const used = new Set(this.recent.map(f => f.image));
    for (const clip of [this.best, this.first, this.record]) clip?.frames.forEach(f => used.add(f.image));
    let image = this.pool.find(c => !used.has(c));
    if (!image) {
      image = document.createElement('canvas');
      this.pool.push(image);
    }
    const scale = 448 / Math.max(sea.width, sea.height);
    const w = Math.max(1, Math.round(sea.width * scale)), h = Math.max(1, Math.round(sea.height * scale));
    if (image.width !== w || image.height !== h) { image.width = w; image.height = h; }
    const g = image.getContext('2d', { alpha: false });
    if (!g) return;
    g.drawImage(sea, 0, 0, w, h);
    const frame = { image, time: this.time };
    this.recent.push(frame);
    if (this.best && this.time - this.best.time <= TAIL) this.best.frames.push(frame);
  }

  private root = document.createElement('section');
  private screen = document.createElement('canvas');
  private call = document.createElement('div');
  private counter = document.createElement('div');
  private skip = document.createElement('button');
  private stage = -1;
  get credits() { return this.stage >= this.clips.length; }
  private called = false;
  private skipped = false;

  open(keys: HTMLElement[]) {
    this.clips = [this.record, this.first, this.best].filter((c): c is Clip => !!c && c.frames.length > 1);
    if (!this.clips.length) return false;
    this.stage = -1;
    this.skipped = false;
    this.root.className = 'highlights';
    this.root.ariaLabel = 'Match highlights';
    this.screen.ariaLabel = 'Slow motion replay';
    this.call.ariaLive = 'polite';
    this.skip.ariaLabel = 'Skip highlights';
    this.skip.replaceChildren(...keys, '▶▶');
    this.skip.onclick = () => { this.skipped = true; };
    this.root.replaceChildren(this.screen, this.counter, this.call, this.skip);
    document.body.append(this.root);
    return true;
  }

  close() {
    this.root.remove();
    for (const c of this.clips) if (!this.record || c.score >= this.record.score) this.record = c;
    this.clips = [];
  }

  tick(t: number, sound: Sound, calm: boolean): boolean {
    const i = Math.floor(t / SHOT), at = t - i * SHOT, clip = this.clips[i];
    const end = t - this.clips.length * SHOT;
    if (this.skipped || end >= 3.65) return true;
    const stage = clip ? i : this.clips.length + (end < .72 ? 0 : end < 1.44 ? 1 : end < 2.55 ? 2 : 3);
    if (stage !== this.stage) {
      this.stage = stage;
      this.called = false;
      this.screen.hidden = this.counter.hidden = !clip;
      this.root.classList.toggle('credits', !clip);
      this.call.replaceChildren();
      if (clip) {
        this.counter.textContent = 'REPLAY   ' + (i + 1) + ' / ' + this.clips.length;
        sound.drum();
      } else if (end < 2.55) {
        this.call.textContent = end < .72 ? 'Two friends.' : end < 1.44 ? 'One ocean.' : 'Absolutely no talent.';
        sound.drum(end < 1.44 ? .6 : 1);
      } else {
        this.call.append(logo());
        sound.clash();
      }
    }
    if (!clip) return false;
    // Run in at full speed, slow through impact, then hold the last frame.
    const seek = clip.time - LEAD + Math.min(at, .8) + Math.max(0, at - .8) * .5;
    const frame = clip.frames.find(f => f.time >= seek) ?? clip.frames[clip.frames.length - 1];
    if (!this.called && at >= 1.28) {
      this.called = true;
      sound.announce(clip.line);
      this.call.textContent = clip.line;
    }
    const { image } = frame, w = image.width, h = image.height;
    const zoom = calm ? 1.45 : 1.05 + .85 * Math.sin(clamp(at / 1.6) * Math.PI / 2);
    const out = this.screen, g = out.getContext('2d')!;
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    g.imageSmoothingEnabled = false;
    g.drawImage(image, clamp(clip.x - .5 / zoom, 0, 1 - 1 / zoom) * w,
      clamp(clip.y - .5 / zoom, 0, 1 - 1 / zoom) * h, w / zoom, h / zoom, 0, 0, w, h);
    out.style.opacity = String(clamp((SHOT - at) / .18));
    return false;
  }
}
