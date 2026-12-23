import { clamp, lerp, smooth } from './grid';
import { ink, type Color } from './kit';
import { P } from './palette';
import { DASH_COST, type Player } from './player';
import { picture } from './prompts';
import { REACH } from './stick';
import type { Input } from './input';

/*
 * What a touchscreen has under the thumbs: the stick and the dash button. Until each has been used, a drawn thumb shows
 * how.
 */

/** The dash button's size from its middle, in the page's pixels. */
const BUTTON = 36;
/** Seconds of steering after which the player has got the idea, and of swimming before the dash is shown. */
const LEARNT = .8, SETTLED = 2.5;

const LINE = P.sea[8], GOLD = ink('#ffbe70');
const DAY = { rim: P.foam[2], fill: P.sea[2] }, NIGHT = { rim: P.sea[0], fill: P.sea[4] };
const see = (c: Color, a: number): Color => ((c & 0xffffff) | Math.round(a * 255) << 24) >>> 0;

/** The ring, the bubble under the thumb at (kx, ky) from its middle, and a gold arc on the side it is pushed to. */
function drawStick(R: number, kx: number, ky: number, push: number, night: boolean): HTMLCanvasElement {
  const { rim, fill } = night ? NIGHT : DAY, K = Math.round(R * .46), half = R + K + 2, way = Math.atan2(ky, kx);
  const el = picture(half * 2 + 1, half * 2 + 1, '', (x, y) => {
    const i = x - half, j = y - half, u = i - kx, v = j - ky, d = Math.hypot(i, j), k = Math.hypot(u, v);
    if (k <= K + .3) {
      if (k > K - .7) return LINE;
      return k > K - 1.8 || Math.hypot(u + K * .36, v + K * .36) < K * .2 ? rim : see(fill, .92);
    }
    const turn = Math.atan2(j, i) - way, off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    const lit = push > 0 && off < .5 + push * .4, thick = lit ? 1.5 : .5;
    if (Math.abs(d - R) <= thick) return lit ? GOLD : see(rim, .85);
    if (Math.abs(d - R) <= thick + 1) return see(LINE, .8);
    return d < R ? see(LINE, .28) : 0;
  });
  el.style.translate = `calc(${-half} * var(--u)) calc(${-half} * var(--u))`;
  return el;
}

/** The fish at full tilt, streaks behind it. */
const FISH = [
  '.............oo......',
  '............ooo......',
  's.ssss.o...ooooooo...',
  '.......oo.oogggggoo..',
  '.......ooooogwooookoo',
  'ssssss.oooooowoooooo.',
  '.......oo.ooowooowww.',
  '..ssss.o...ooooooo...',
  '............ooo......',
];

/** `spent`: there is no breath left for a dash. */
function drawDash(R: number, down: boolean, spent: boolean, night: boolean): HTMLCanvasElement {
  const { rim, fill } = night ? NIGHT : DAY, sink = down ? 2 : 0, size = R * 2 + 1;
  const inks: Readonly<Record<string, Color>> = { o: ink('#ff7237'), g: ink('#ffbf52'), w: ink('#fff3cd'), k: LINE, s: rim };
  const fish = (x: number, y: number) => FISH[y - sink - R + 4]?.[x - R + 10] ?? '.';
  const body = (x: number, y: number) => /[ogwk]/.test(fish(x, y));
  return picture(size, size + 3, '', (x, y) => {
    const d = Math.hypot(x - R, y - sink - R), at = fish(x, y);
    if (d <= R - 1) {
      if (at !== '.') return spent ? see(at === 'k' ? LINE : P.sea[1], .55) : inks[at];
      // The dark line every letter and fish has round it.
      if (body(x + 1, y) || body(x - 1, y) || body(x, y + 1) || body(x, y - 1)) return see(LINE, spent ? .3 : 1);
      if (d > R - 2.2) return spent ? see(rim, .5) : rim;
      return see(spent ? LINE : down ? P.sea[5] : fill, spent ? .45 : .82);
    }
    // Its side, seen a little from the front. Pressed, it sinks into that.
    for (let n = 0; n <= 3 - sink; n++) if (Math.hypot(x - R, y - sink - n - R) <= R) return LINE;
    return 0;
  });
}

/** Its shades, dark to light, and the nail's. */
const SKIN = ['#b5806a', '#d9a384', '#f0c6a2', '#fbdfc0'].map(ink), NAIL = ['#e8b49c', '#fbe3d3', '#fffaf0'].map(ink);
/** Bone by bone from the tip down, for the left hand: how far each goes and how thick it is at its two ends. */
const BONES = [{ x: -11, y: 25, from: 10.3, to: 11.5 }, { x: -46, y: 66, from: 11.5, to: 17 }] as const;

/** A thumb come up from below, seen from its back, leaning right for the left hand (1) and left for the right (-1). */
class Thumb {
  readonly el: HTMLCanvasElement;
  /** Where its tip is in the picture. */
  private readonly x: number;
  private readonly y = 13;

  constructor(lean: 1 | -1) {
    const W = 86, H = 104, tip = this.x = lean > 0 ? W - 14 : 13;
    /** How far (x, y) from the tip is outside of it. */
    const edge = (x: number, y: number) => {
      let out = Infinity, x0 = 0, y0 = 0;
      for (const { x: bx, y: by, from, to } of BONES) {
        const t = clamp(((x - x0) * bx + (y - y0) * by) / (bx * bx + by * by)), d = Math.hypot(x - x0 - bx * t, y - y0 - by * t) - lerp(from, to, t);
        // Rounded where they meet, or the joint would have a corner.
        const k = clamp(.5 + (out - d) / 8);
        out = out === Infinity ? d : lerp(out, d, k) - 4 * k * (1 - k);
        x0 += bx; y0 += by;
      }
      return out;
    };
    const [{ x: ax, y: ay }] = BONES, long = Math.hypot(ax, ay);
    this.el = picture(W, H, '', (px, y0) => {
      // Both hands are lit from the upper left, so only the shape is turned over.
      const x = (px - tip) * lean, y = y0 - this.y, d = edge(x, y);
      if (d > .5) return 0;
      if (d > -.7) return LINE;
      // Along the last bone from the tip, and across it.
      const down = (x * ax + y * ay) / long, over = (x * ay - y * ax) / long;
      const nx = Math.abs(over) / 6.4, ny = (down - 2.2) / 8.8, nail = (nx ** 3 + Math.abs(ny) ** (ny < 0 ? 2 : 3)) ** (1 / 3);
      if (nail < 1) return nail > .84 ? NAIL[0] : down < -4 || (over * lean < -2 && over * lean > -4 && down < 6) ? NAIL[2] : NAIL[1];
      // The folds over the joint.
      for (const [at, wide] of [[22, 4.5], [25.5, 6]]) if (Math.abs(down - at - over * over * .025) < .5 && Math.abs(over) < wide) return SKIN[1];
      const light = edge(x - lean * 3.2, y - 2.4) - d;
      return d > -2.6 && light < -1 ? SKIN[0] : d > -5 && light < -.6 ? SKIN[1] : d > -3 && light > 1 ? SKIN[3] : SKIN[2];
    });
  }

  /** Puts its tip (i, j) art pixels into what it is on. */
  at(i: number, j: number): HTMLCanvasElement {
    this.el.style.translate = `calc(${i - this.x} * var(--u)) calc(${j - this.y} * var(--u))`;
    return this.el;
  }
}

/** What the drawn thumb does on the stick at `t` seconds: rests, pushes to one side, sweeps round, lets go. */
function show(t: number): { x: number; y: number } {
  const from = (a: number, b: number) => smooth((t % 3.2 - a) / (b - a));
  const far = from(.4, .75) - from(2.6, 2.9), way = from(1.1, 2.1) * -Math.PI * .75;
  return { x: Math.cos(way) * far, y: Math.sin(way) * far };
}

export class Thumbs {
  private readonly left = new Thumb(1);
  private readonly right = new Thumb(-1);
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private time = 0;
  /** Seconds steered, and seconds swum since that was learnt. */
  private steered = 0;
  private swum = 0;
  private dashed = false;
  private stickNow = '';
  private dashNow = '';

  constructor(private readonly stick: HTMLElement, private readonly dash: HTMLElement) {}

  /** `u` is the size of an art pixel on the page. In the menus there is nothing under the thumbs. */
  tick(dt: number, u: number, input: Input, player: Player, playing: boolean, night: boolean): void {
    if (input.device !== 'touch') return;
    this.time += dt;
    this.dashed ||= player.dashing;
    if (playing && this.steered > LEARNT) this.swum += dt;
    this.tickStick(dt, u, input.stick, playing, night);
    this.tickDash(u, input.dashHeld, player.stamina < DASH_COST, playing, night);
  }

  private tickStick(dt: number, u: number, stick: Input['stick'], playing: boolean, night: boolean): void {
    const { push, held } = stick, teaching = playing && !held && this.steered <= LEARNT;
    let hard = Math.hypot(push.x, push.y), x = (stick.thumb.x - stick.base.x) / u, y = (stick.thumb.y - stick.base.y) / u;
    if (held && hard > .3) this.steered += dt;
    if (teaching) {
      const to = this.still.matches ? { x: .9, y: 0 } : show(this.time);
      x = to.x * REACH / u; y = to.y * REACH / u; hard = Math.hypot(to.x, to.y);
    }
    // By whole art pixels, as everything here moves.
    const R = Math.round(REACH / u), i = Math.round(x), j = Math.round(y), shown = playing && (held || teaching);
    const now = shown ? [R, i, j, Math.round(hard * 10), night, teaching].join() : '';
    if (now !== this.stickNow) {
      this.stickNow = now;
      this.stick.classList.toggle('teaching', teaching);
      this.stick.replaceChildren(...(shown ? [drawStick(R, i, j, hard > .05 ? hard : 0, night)] : []), ...(teaching ? [this.left.at(i, j)] : []));
    }
    this.stick.style.transform = held ? `translate(${Math.round(stick.base.x / u) * u}px, ${Math.round(stick.base.y / u) * u}px)` : '';
  }

  private tickDash(u: number, held: boolean, short: boolean, playing: boolean, night: boolean): void {
    const teaching = playing && !this.dashed && this.swum > SETTLED;
    // The drawn thumb taps: down for a third of each beat, and off the fish in between.
    const tap = teaching && !this.still.matches && this.time % 1.1 < .36, down = held || tap;
    const R = Math.round(BUTTON / u), spent = short && !held, now = [R, down, spent, teaching, night, playing].join();
    if (now === this.dashNow) return;
    this.dashNow = now;
    this.dash.style.visibility = playing ? '' : 'hidden';
    this.dash.replaceChildren(drawDash(R, down, spent, night), ...(teaching ? [this.right.at(R + 4, R + (tap ? 9 : 17))] : []));
  }
}
