import './round.css';
import { Countdown, FINAL, LAST, glowAt, type Tick } from './countdown';
import { signalIcon } from './devices';
import { TURN, type Ending } from './duel';
import { BAR, Bar, Edge, barWide } from './dusk';
import { shining } from './glow';
import { clamp, hash, lerp, smooth, TAU } from './grid';
import { Jaw } from './jaw';
import { ink, lit, type Color } from './kit';
import { lettering } from './lettering';
import { COLOURS } from './lobby';
import { P } from './palette';
import { prompt, shaking, shakingName, speaker } from './prompts';
import { lay, quip } from './quip';
import { BOARD, Rivalry, type Choice, type Cue, type Result } from './rivalry';
import { JAW, jawAt } from './shark-above';
import {
  CROWN, FRY, GOLD, Ink, LINE, MARKS, MOON, ON, backOf, bite, cancelButton, cancelKey, cancelMark, cap, crown, crownAt, device, el, glyph, goOf, huntOf, moon, numeral, plain, tag, token, type Holder,
} from './signs';
import type { Pt } from './field';
import { LOSES } from './sound';
import { HOME_SPOT, type Signs } from './spots';
import { strength } from './touch';

/*
 * What two players see from the moment a round opens until the match is won. It knows nothing of how the sea or the
 * animals are drawn, and none of the rules: it is told how things stand (`Now`) and what has happened.
 *
 * What it rests on: both players watch their own animal, so what is said to one of them is said there. What is for both,
 * the time and the count, lies big in the one dark bay of the arena, under whatever swims: a sun that sets, and a number.
 * The time is on the page too (dusk.ts), so that nobody has to look for it.
 */

export type Side = 'fish' | 'hunter';
export type { Holder };
/** `air`: its bubbles, with parts of one, out of `most`. `half`: half its width, if it is rounder than its length says. `lost`: nobody steers it just now. */
export interface Body { x: number; y: number; heading: number; length: number; air: number; most: number; half?: number; lost?: boolean }
/** `pull`: how far the trigger they aim with is on its way to going off, 0 to 1. `sighted`: the fish is where the lunge would go. `jaws`: how far they are open, 0 to 1. `left`: seconds of `TURN`. `loose`: how many of those eaten a bite would still take. */
export interface Now { fish: Body; hunter: Body; aiming?: Holder; pull?: number; sighted: boolean; jaws: number; left: number; eaten: number; loose?: number }
/** Seconds between two of those a gold fish counts for, on their way to the number. */
const TRAILS = .08;
/** How a sign gets into the picture, a pixel at a time: in the water under whatever swims, or on top of it all. */
export interface Sea { under(x: number, y: number, c: Color, deep: number): void; over(x: number, y: number, c: Color): void }
/** Where a spot of the sea is on the page, and how many of the page's pixels an art pixel of the sea is. */
export interface Page { at(x: number, y: number): readonly [number, number]; readonly scale: number; readonly u: number; readonly w: number; readonly h: number }

/** The two signs, in dark water where nothing grows: half the sun, and how high the count is. Where they lie is up to the spot (spots.ts). */
const SUN = 33, COUNT = 58;
/** How high the number is that ends a turn, how high one of two digits is on the moon, and half that moon. */
const BIG = 84, SNUG = 62;
/** How high the last seconds are, written in the water in the middle of it all, under whatever swims. */
const FINALE = 130;
/** Seconds the sun takes to go down on a win: as long as the last fish takes to reach the number, and the crown to land on it. */
export const SETS = .95;
/** The light turns only in the last third of a turn, so that dusk itself is the warning. */
export const hourAt = (left: number): number => { const u = 1 - clamp(left / TURN); return u < .62 ? lerp(15, 17.9, u / .62) : lerp(17.9, 21.8, (u - .62) / .38); };
/** Between two turns the night goes by, `k` of it from 0 to 1, from the hour the turn ended at. Never back: it is the next day. */
export const nextDay = (from: number, k: number): number => (k >= 1 ? 15 : lerp(from, 39, smooth(k)));
const MINE = { 1: ink(COLOURS[1]), 2: ink(COLOURS[2]) } as const;
/** What is lost: the rim of the number and what is in it, and the fish on their way out. */
const SORE = ink('#ffa0a4'), RED = ink('#ff3348');
/** How near each other the two are when a button that has been tried is shown again. */
const TELLS = 170;
const still = matchMedia('(prefers-reduced-motion: reduce)');

/* ------------------------------------------------------------------ in the water */

const RIM = lit(P.foam[2]), FILL = lit(P.sea[2]), EDGE = lit(LINE), LOW = lit(ink('#8fa6dc'));
/** The fish's dashes: strokes behind its tail, bent the way it goes. How far off the first is and how far apart they are, with water between so that they are no part of its body, how round, how far the first reaches to either side, and how much less each one after it. Nothing round and pale, which the hammerhead's eyes are. */
const STROKE = { off: 8, apart: 7, round: 5, half: 4.4, less: .45 } as const;
/** What an animal has left, in its wake, in its player's colour: the hunter's one bubble, or a stroke for each of the fish's dashes. */
class Wake {
  private at: { x: number; y: number; full: boolean; burst: number }[] = [];
  private rested = 0;
  private shaken = 0;
  rim: Color = RIM;
  /** Pressed with none left. */
  shake(): void { this.shaken = .35; }
  wake(): void { this.rested = 0; }
  tick(dt: number, b: Body): void {
    const { most: n, air: has } = b, fresh = this.at.length !== n;
    if (fresh) this.at = Array.from({ length: n }, () => ({ x: b.x, y: b.y, full: true, burst: 0 }));
    this.shaken = Math.max(0, this.shaken - dt);
    this.rested = has < n || this.shaken ? 0 : this.rested + dt;
    const away = n === 1 ? b.length * .85 : STROKE.off + b.length * .52;
    this.at.forEach((o, i) => {
      const a = b.heading + Math.PI, far = away + i * STROKE.apart, near = fresh ? 1 : 1 - Math.exp(-dt * (13 - i * 1.5)), full = has >= i + 1;
      o.x = lerp(o.x, b.x + Math.cos(a) * far, near); o.y = lerp(o.y, b.y + Math.sin(a) * far, near);
      o.burst = o.full && !full ? .28 : Math.max(0, o.burst - dt);
      o.full = full;
    });
  }
  draw(sea: Sea, b: Body, page: Page): void {
    const hunter = b.most === 1;
    const shrink = hunter ? 1 : clamp((1.4 - this.rested) / .3), off = this.shaken && !still.matches ? Math.sin(this.shaken * 55) * 2 : 0;
    if (!shrink) return;
    this.at.forEach(({ x, y, burst }, i) => {
      const r = 6, air = clamp(b.air - i), ready = air === 1;
      if (!hunter) {
        // Each is bent towards the one before it, so that they follow the fish round a turn.
        const to = i ? this.at[i - 1] : b, a = Math.atan2(to.y - y, to.x - x), gone = burst > 0 ? 1 - burst / .28 : 0, half = STROKE.half - i * STROKE.less;
        if (burst > 0) stroke(sea, x - Math.cos(a) * gone * 9, y - Math.sin(a) * gone * 9, a, half + gone * 3, this.rim);
        else stroke(sea, x + off, y, a, half * shrink, ready ? this.rim : this.shaken ? RIM : LOW, ready ? 1 : air);
        return;
      }
      // The tail can leave the view, even on the first frame. Keep the one charge in sight.
      const [px, py] = page.at(x, y), pad = 10 * page.scale;
      x += (clamp(px, pad, page.w - pad) - px) / page.scale;
      y += (clamp(py, pad, page.h - pad) - py) / page.scale;
      if (burst > 0) ring(sea, x, y, r + 1 + (1 - burst / .28) * 5, 1, this.rim);
      if (!ready) {
        // Fill from below. Only a usable charge has a bright, solid rim and a glint.
        for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
          if (j * j + k * k <= r * r) sea.over(x + k + off, y + j, j >= r - air * 2 * r && j * j + k * k < (r - 1) ** 2 ? LOW : EDGE);
        }
        ring(sea, x + off, y, r, 6, this.shaken ? RIM : LOW);
        return;
      }
      bubble(sea, x + off, y, r, this.rim);
    });
  }
}
function bubble(sea: Sea, x: number, y: number, r: number, rim: Color): void {
  const out = Math.ceil(r) + 1;
  for (let j = -out; j <= out; j++) for (let k = -out; k <= out; k++) {
    const d = Math.hypot(k, j);
    if (d <= r + 1.3) sea.over(x + k, y + j, d > r + .3 ? EDGE : r >= 3 && j === -1 && (k === -1 || k === -2) ? RIM : d > r * .7 ? rim : FILL);
  }
}
/** A stroke across the way `a`, bent forward, reaching `half` to either side. As far as it is `full` it stands out, from the middle out, and the rest of it is a faint line. */
function stroke(sea: Sea, x: number, y: number, a: number, half: number, c: Color, full = 1): void {
  const cos = Math.cos(a), sin = Math.sin(a), R = STROKE.round, out = Math.ceil(half) + 3;
  for (let j = -out; j <= out; j++) for (let k = -out; k <= out; k++) {
    const along = k * cos + j * sin, side = Math.abs(j * cos - k * sin), d = Math.abs(Math.hypot(along + R, side) - R);
    if (along < -R || side > half + 1) continue;
    const on = side <= half;
    if (side > half * full + (full < 1 ? 0 : 1)) { if (on && d < .5) sea.over(x + k, y + j, LOW); }
    else if (d < 1.9) sea.over(x + k, y + j, d < .95 && on ? c : EDGE);
  }
}
/** Four dashes round a circle, each `long` tenths of a quarter. */
function ring(sea: Sea, x: number, y: number, r: number, long: number, c: Color): void {
  for (let k = 0; k < 40; k++) if (k % 10 < long) sea.over(x + Math.round(Math.cos(k / 40 * TAU) * r), y + Math.round(Math.sin(k / 40 * TAU) * r), c);
}

/** The hunter's jaws from above, hinged either side of its nose: how wide they stand is how long there still is. */
function drawJaws(sea: Sea, b: Body, open: number, shake: number): void {
  if (open <= .02) return;
  const c = Math.cos(b.heading), s = Math.sin(b.heading), nose = b.length * .42, wide = .1 + open * .72 + shake, cos = Math.cos(wide), sin = Math.sin(wide), R = JAW + 16;
  const at = (x: number, y: number): Color => {
    const a = x * c + y * s, side = -x * s + y * c, w = Math.abs(side) - 3;
    return jawAt(a * cos + w * sin, w * cos - a * sin);
  };
  const x0 = b.x + c * nose, y0 = b.y + s * nose;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const color = at(x, y);
    if (color) sea.over(x0 + x, y0 + y, lit(color));
    else if (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1)) sea.over(x0 + x, y0 + y, EDGE);
  }
}

/** A sign shines by itself once it is dark. */
const sign = (c: Color) => shining(c, 1);
const DAY = [P.gold[5], P.gold[4], ink('#ffc95c')] as const, DUSK = [ink('#ffb066'), ink('#ff8a50'), ink('#f56a4c')] as const;
const mix = (a: Color, b: Color, t: number): Color => [0, 8, 16].reduce((out, s) => out | Math.round(lerp(a >> s & 255, b >> s & 255, t)) << s, 255 << 24) >>> 0;

/** Time: the sun on the water, set by dusk. Where it has been stays as a dotted line, so what is left of it can be told. The line is whole in the last seconds. */
function drawSun(sea: Sea, [x, y]: Pt, left: number, t: number, beat: number): void {
  const r = SUN, gone = 1 - clamp(left / TURN), foot = y + r, low = smooth((gone - .55) / .35), last = left < LAST && left > 0, big = r + (beat > 0 ? Math.round(beat * 2) : 0);
  for (let k = 0; k < 240; k++) if (last || k % 12 < 6) for (const o of [0, 1]) sea.under(x + Math.round(Math.cos(k / 240 * TAU) * (r - o)), y + Math.round(Math.sin(k / 240 * TAU) * (r - o)), sign(last ? DUSK[1] : P.sea[1]), 6);
  for (let j = -big; j <= big; j++) {
    const at = y + j + gone * r * 2, half = Math.sqrt(big * big - j * j), py = Math.round(at);
    if (at > foot) break;
    // Broken by the waves in its lower half, as a low sun is.
    const down = (py - y) / r, gap = down > -.1 && (py + Math.floor(t * 2.5)) % 6 === 0, sway = Math.round(Math.sin(py * .8 + t * 2.4) * (1 + down));
    for (let i = -Math.round(half); i <= half; i++) {
      if (gap && Math.abs(i) > half * .25) continue;
      const tone = clamp(Math.floor((j / big + 1) * 1.5), 0, 2);
      sea.under(x + i + sway, py, sign(mix(DAY[tone], DUSK[tone], low)), 6);
    }
  }
  // Its light on the water in front of it.
  const half = Math.sqrt(Math.max(0, r * r - (r - gone * r * 2) ** 2));
  for (let k = 0; k < 3; k++) { const w = Math.round(half * (.8 - k * .24) + Math.sin(t * 2 + k * 2) * 2); for (let i = -w; i <= w; i++) sea.under(x + i, foot + 3 + k * 3, sign(mix(DAY[2], DUSK[1], low)), 6); }
}

/* ------------------------------------------------------------------ the jaws over the page */

const cover = (className: string): HTMLCanvasElement => { const c = document.createElement('canvas'); c.className = className; c.ariaHidden = 'true'; c.hidden = true; return c; };
/** Takes open jaws off the page: their two halves draw apart. */
function part(jaws: HTMLCanvasElement, u: number): void {
  const { width: w, height: h } = jaws, mid = h >> 1;
  jaws.hidden = true;
  if (still.matches) return;
  for (const way of [-1, 1]) {
    const half = cover(`${jaws.className} half`);
    half.hidden = false;
    half.width = w; half.height = way < 0 ? mid : h - mid;
    half.style.width = jaws.style.width; half.style.height = `${half.height * u}px`; half.style.top = way < 0 ? '0' : `${mid * u}px`;
    half.getContext('2d')!.drawImage(jaws, 0, way < 0 ? 0 : -mid);
    jaws.after(half);
    half.animate({ translate: ['0 0', `0 ${way * half.height * u}px`] }, { duration: 380, easing: 'cubic-bezier(.5, 0, 1, 1)', fill: 'forwards' }).finished.then(() => half.remove(), () => half.remove());
  }
}
/** Seconds after they begin to close at which nothing shows between them, and at which they stand open again (jaw.ts). */
const SHUT = .34, OPEN = .86;

/* ------------------------------------------------------------------ all of it */

/** `met`: they have moved. `tried`: they have used their button this turn. */
interface Seat { holder: Holder; side: Side; token: HTMLElement; ring: HTMLElement; x: number; y: number; from: { x: number; y: number } | null; met: boolean; tried: boolean }
/** What a click on the page asks for. */
export type Pick = 'back' | 'on' | 'sound' | 'feel';
type Rolling = { x: number; y: number; born: number; c: Color; fast: number; reach: number; thick: number };

export class RoundUi {
  private readonly wakes = { fish: new Wake(), hunter: new Wake() };
  private seats: Seat[] = [];
  private phase: 'none' | 'meet' | 'play' | 'over' = 'none';
  /** The room the news was made to fit, in art pixels. */
  private size: readonly [number, number] | null = null;
  private t = 0; private met = 0;
  /** How full the number is, 0 to 1, going to where it should be. */
  private level = 1; private bump = 0; private shown = true;
  private mark: number | null = null; private markOf: 1 | 2 = 1;
  private beatAt = -9; private count = 0;
  private readonly clock = new Countdown();
  /** How much of the last beat is still to be seen. */
  private pulse = 0;
  private rings: Rolling[] = [];
  private streaks: { x: number; y: number; born: number; gold?: boolean }[] = [];
  /** Those a bite has shaken out, on their way from the number back to where they are in the sea. */
  private lost: { x: number; y: number; born: number; gold?: boolean }[] = [];
  /** Seconds the number still is red and shakes, after a bite has taken some of it. */
  private hurts = 0;
  private jawsWere = 0; private snap = 0;
  private now!: Now;
  private readonly root = el('round');
  private readonly edge = new Edge(); private readonly bar = new Bar(); private readonly hurt = el('hurt');
  private readonly field = el('field'); private readonly veil = el('dark'); private readonly news = el('news');
  private readonly jawCanvas = cover('jaw'); private readonly jaw = new Jaw(this.jawCanvas);
  /** The jaws between two screens, over everything, and what is to be done behind them. */
  private readonly gulpCanvas = cover('gulp'); private readonly gulp = new Jaw(this.gulpCanvas);
  private behind: (() => void)[] = []; private gulping = false;
  private readonly speak = this.pick('sound', el('horn'), [cap('KeyM', 'M')]);
  private readonly netStatus = el('net-status');
  private netQuality: 'good' | 'weak' | 'lost' | null = null;
  /** How strongly a controller is felt. In the pause, for whoever holds one. */
  private readonly touch = this.pick('feel', el('shakes'), []);
  private pausePicks: { what: Pick; button: HTMLButtonElement }[] = [];
  private pauseAt = 0;
  private readonly pauseHint = el('confirm');
  private later: { at: number; do: () => void }[] = [];
  private page!: Page;
  private readonly pop = el('pop');
  /** What a bite has shaken out of the fish, in the announcer's letters (hud.css). */
  readonly toll = el('callout');
  private readonly cancel = el('cancel');
  private readonly learnedCancel = new Set<string>();
  /** Whose button has done just what its picture shows, as which animal. They aren't shown it again. */
  private readonly learned = new Set<string>();
  /** Controls outside the scoreboard. */
  onpick: (what: Pick) => void = () => {};
  /** Local mouse click on the rematch/back ballot. */
  onvote: (choice: Choice) => void = () => {};
  /** Another second of the last ones has gone, or half of one. */
  onbeat: (beat: Tick) => void = () => {};
  /** Something happens on the board between two matches. */
  oncue: (cue: Cue) => void = () => {};
  private readonly rivalry = new Rivalry(cue => this.oncue(cue));

  constructor(parent: HTMLElement) {
    this.netStatus.hidden = true;
    this.netStatus.role = 'status';
    this.rivalry.onLocalVote = choice => this.onvote(choice);
    this.field.append(this.pop, this.toll, this.cancel);
    this.toll.dataset.kind = 'bonk';
    // Its letters have animations of their own, which end sooner.
    this.toll.onanimationend = e => { if (e.target === this.toll) this.toll.replaceChildren(); };
    this.root.append(this.edge.el, this.hurt, this.bar.el, this.field, this.veil, this.jawCanvas, this.news, this.netStatus, this.speak, this.gulpCanvas);
    // A clicked button would keep the focus, and the players' own keys would press it.
    this.root.addEventListener('mousedown', e => e.preventDefault());
    parent.append(this.root);
    this.speaker(false);
    this.clear();
  }

  /** Where the signs lie from now on. */
  signs: Signs = HOME_SPOT.signs;
  /** Shows a quiet top-left signal icon when an online link is weak or lost. */
  connection(quality: 'good' | 'weak' | 'lost' | null): void {
    if (quality === this.netQuality) return;
    this.netQuality = quality;
    if (!quality || quality === 'good') {
      this.netStatus.hidden = true;
      this.netStatus.replaceChildren();
      this.netStatus.removeAttribute('data-quality');
      return;
    }
    this.netStatus.hidden = false;
    this.netStatus.dataset.quality = quality;
    this.netStatus.replaceChildren(quality === 'weak' ? signalIcon(1, false) : signalIcon(0, true));
    this.netStatus.ariaLabel = quality === 'weak' ? 'Weak connection' : 'Connection lost';
  }

  /** At the start, and whenever the window changes. */
  fit(page: Page): void {
    this.page = page;
    this.jaw.fit(Math.ceil(page.w / page.u), Math.ceil(page.h / page.u), page.u);
    this.edge.fit(Math.ceil(page.w / page.u), Math.ceil(page.h / page.u), page.u);
    this.bar.fit(page.w / page.u, page.u);
    if (this.size) this.grow(...this.size);
  }

  /** From one screen to another: the jaws shut over the whole page, `between` changes what is behind them, and they part. It runs by itself. */
  swallow(between: () => void): void {
    this.behind.push(between);
    if (this.gulping) return;
    this.gulping = true;
    const swap = () => { for (const f of this.behind.splice(0)) f(); };
    const over = () => { this.gulping = false; if (this.behind.length) this.swallow(this.behind.shift()!); };
    if (still.matches) {
      // No jaws, only the dark for a moment.
      const dark = el('dark plain');
      this.gulpCanvas.after(dark);
      setTimeout(() => { swap(); setTimeout(() => { dark.remove(); over(); }, 160); }, 160);
      return;
    }
    // It covers the page as it is now, whoever lays out what is on it.
    const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 3;
    let t = 0, was = 0, changed = false;
    this.gulp.fit(Math.ceil(innerWidth / u), Math.ceil(innerHeight / u), u);
    this.gulpCanvas.hidden = false;
    this.gulp.bite();
    const step = (at: number) => {
      const dt = was ? Math.min(.05, (at - was) / 1000) : 0;
      was = at;
      this.gulp.tick(dt); t += dt;
      // What is behind may take a while to change; the jaws wait for it.
      if (t >= SHUT && !changed) { changed = true; swap(); was = 0; }
      if (t < OPEN) { requestAnimationFrame(step); return; }
      part(this.gulpCanvas, u);
      over();
    };
    requestAnimationFrame(step);
  }

  /** Whether the sound is off. */
  speaker(muted: boolean): void {
    this.speak.ariaPressed = String(muted);
    this.speak.firstElementChild!.replaceChildren(speaker(muted));
  }

  /** How strongly controllers are felt has changed. */
  felt(): void {
    this.touch.ariaLabel = shakingName(strength());
    this.touch.firstElementChild!.replaceChildren(shaking(strength()));
  }

  /** Everything off the page. */
  clear(): void {
    this.cancel.hidden = true;
    this.clearPause();
    this.seats.forEach(s => { s.token.remove(); s.ring.remove(); });
    this.seats = []; this.later = []; this.rings = []; this.streaks = []; this.lost = [];
    this.phase = 'none'; this.size = null;
    this.rivalry.close();
    this.root.classList.remove('stopped', 'calm');
    this.veil.hidden = this.jawCanvas.hidden = this.news.hidden = this.pop.hidden = this.bar.el.hidden = true;
    this.toll.replaceChildren();
    this.news.className = 'news'; this.news.replaceChildren();
    for (const c of this.root.querySelectorAll('.jaw.half, .flying')) c.remove();
    this.level = 1; this.bump = 0; this.shown = true; this.mark = null; this.beatAt = -9; this.clock.reset(); this.pulse = this.jawsWere = this.snap = this.hurts = 0;
    this.connection(null);
    for (const a of this.hurt.getAnimations()) a.cancel();
    this.edge.draw(0, 0);
  }
  private after(s: number, what: () => void): void { this.later.push({ at: this.t + s, do: what }); }

  /**
   * A turn opens: each player's pill lies by the animal they steer, with their own keys round it. `swapped`: they come over
   * from the other animal first. `mark` is the count to beat, and whose it was.
   */
  meet(fish: Holder, hunter: Holder, swapped = false, mark: { n: number; of: 1 | 2 } | null = null): void {
    this.phase = 'meet'; this.met = this.t; this.bar.el.hidden = false;
    this.mark = mark?.n ?? null; this.markOf = mark?.of ?? 1;
    if (!mark) this.level = 1;
    this.seats.forEach(s => { s.token.remove(); s.ring.remove(); });
    this.seats = ([['fish', fish], ['hunter', hunter]] as const).map(([side, holder]) => {
      const s: Seat = { holder, side, token: token(holder), ring: this.ringOf(holder, side), x: 0, y: 0, from: null, met: false, tried: false };
      if (holder.kind === 'bot') { s.met = true; s.token.classList.add('ready'); }
      if (swapped) s.from = { x: NaN, y: NaN };
      this.field.append(s.token, s.ring);
      this.wakes[side].rim = lit(MINE[holder.n]);
      return s;
    });
  }
  private ringOf(h: Holder, side: Side): HTMLElement {
    if (h.kind === 'bot' || h.remote) return el('ring gone');
    const ways = h.kind === 'pad' ? [prompt('stick')] : h.kind === 'left' ? [cap('KeyW', 'W'), cap('KeyA', 'A'), cap('KeyS', 'S'), cap('KeyD', 'D')] : [cap('KeyI', 'I'), cap('KeyJ', 'J'), cap('KeyK', 'K'), cap('KeyL', 'L')];
    const go = side === 'fish' ? el('go', goOf(h), el('dash')) : el('go', huntOf(h), bite());
    const keys = el(`ring ${h.kind === 'pad' ? 'stick' : 'caps'} ${side}`, ...ways, go);
    keys.role = 'img'; keys.ariaLabel = `Player ${h.n} steers the ${side === 'fish' ? 'orange fish' : 'hammerhead'}`;
    return keys;
  }
  /** That player has moved: they have found themselves, so the keys for that go. The one that is shown to do something stays until it has. */
  answered(side: Side): void {
    const s = this.seats.find(s => s.side === side);
    if (!s || s.met) return;
    s.met = true;
    s.ring.classList.add('moved'); s.token.classList.add('ready');
    const b = this.now[side];
    this.ripple(b.x, b.y, lit(MINE[s.holder.n]), 70, b.length + 26, 2);
  }
  /** That player's button has done something. `worked`: just what its picture shows. */
  used(side: Side, worked: boolean): void {
    const s = this.seats.find(s => s.side === side)!;
    s.tried = true;
    if (worked) this.learned.add(`${side} ${cancelKey(s.holder)}`);
  }
  private knows(s: Seat): boolean { return this.learned.has(`${s.side} ${cancelKey(s.holder)}`); }
  get allMet(): boolean { return this.seats.every(s => s.met); }
  /** Both have. The sun begins to set. */
  go(): void {
    this.phase = 'play';
    this.root.classList.add('calm');
    for (const s of this.seats) { s.token.classList.add('dive'); s.ring.classList.add('moved'); this.wakes[s.side].wake(); }
    this.ripple(this.signs.sun[0], this.signs.sun[1], sign(P.gold[4]), 260, 520, 2);
  }

  /** Straight into the middle of a turn, with nothing still on its way. */
  settle(): void { this.rings = []; this.count = this.now.eaten; this.level = this.mark ? clamp(this.count / this.mark) : 1; for (const s of this.seats) s.token.classList.add('gone'); }

  /* What happened (`DuelEvent`). */
  cancelled(): void {
    if (this.now.aiming) this.learnedCancel.add(cancelKey(this.now.aiming));
    this.cancel.hidden = true;
  }

  /** `n` at once, as a gold fish counts for, swim to the number one behind the other, gold. */
  eat(x: number, y: number, count: number, n = 1): void {
    for (let i = 0; i < n; i++) this.streaks.push({ x, y, born: this.t + i * TRAILS, gold: n > 1 });
    if (n > 1) this.ripple(x, y, lit(P.gold[4]), 130, 60, 2);
    this.say(count);
  }
  /** The gold fish swims in here: a ring at the edge of the sea says where to look. */
  gold(x: number, y: number): void {
    this.ripple(x, y, lit(P.gold[4]), 120, 90, 3);
    this.ripple(x, y, lit(P.gold[2]), 80, 60, 2);
  }
  /** The jaws have hit, and `lost` came out: the edges flash red, and the more it was the further the blow goes out. */
  bitten(x: number, y: number, lost = 0): void {
    const hard = clamp(lost / 5);
    this.ripple(x, y, lit(RED), 200 + 120 * hard, 90 + 170 * hard, 2 + Math.round(2 * hard));
    if (lost) this.ripple(x, y, lit(P.foam[2]), 170, 120, 2);
    for (const a of this.hurt.getAnimations()) a.cancel();
    this.hurt.animate({ opacity: [lerp(.35, 1, hard) * (still.matches ? .5 : 1), 0] }, { duration: lerp(350, 900, hard), easing: 'ease-out' });
  }
  /** These are out of its belly again: they leave the number for where they are now, and it falls to `count`. How many is said where it lost them, clear of what the announcer (`other`) is saying. */
  spilt(out: readonly { x: number; y: number }[], count: number, other: HTMLElement): void {
    // Whatever was still on its way to the number is in the sea again too.
    this.streaks = [];
    // One by one, each with its note (`bitten` in sound.ts).
    out.forEach((o, i) => this.lost.push({ ...o, born: this.t + .1 + i * LOSES }));
    this.count = count + out.length; this.hurts = .9 + out.length * LOSES;
    this.pop.hidden = true;
    this.toll.replaceChildren(...quip(`\u2212${out.length}`, 'bonk', Infinity));
    // Put in again, it starts from the beginning even if the last one is still there.
    this.field.append(this.toll);
    lay(this.toll, ...this.page.at(this.now.fish.x, this.now.fish.y - 34), other);
    this.ripple(this.signs.count[0], this.signs.count[1], sign(RED), 200, 160, 3);
  }
  /** What the fish at (x, y) ate has gone down: a ring from it, and one from the number that has them for good. */
  settled(x: number, y: number): void {
    this.ripple(x, y, lit(P.foam[2]), 60, 34, 2);
    this.ripple(this.signs.count[0], this.signs.count[1], sign(P.foam[2]), 110, 90, 1);
  }
  /** A count over the fish, for a moment. */
  private say(count: number): void {
    // A bite of its own right after doesn't wipe away what it has lost.
    if (this.hurts > .4) return;
    this.toll.replaceChildren();
    this.pop.textContent = String(count);
    this.pop.hidden = false;
    for (const a of this.pop.getAnimations()) a.cancel();
    const duration = 1000;
    this.pop.animate({ translate: ['0 0', `0 ${still.matches ? 0 : -12 * this.page.u}px`] }, { duration, easing: 'steps(12)', fill: 'forwards' });
    this.pop.animate({ opacity: [1, 1, 0], offset: [0, .75, 1] }, { duration, fill: 'forwards' });
  }
  tired(side: Side): void { this.wakes[side].shake(); }

  private ripple(x: number, y: number, c: Color, fast: number, reach: number, thick = 1): void { if (!still.matches) this.rings.push({ x, y, born: this.t, c, fast, reach, thick }); }

  /** The turn is over: the jaws shut on the page, or the moon comes up, and either holds the count. A win is seen in the sea first. */
  end(how: Ending, of: 1 | 2, count: number): void {
    this.phase = 'over';
    for (const s of this.seats) s.ring.classList.add('gone');
    if (how === 'won') this.after(SETS, () => this.tell(how, of, count)); else this.tell(how, of, count);
  }
  private tell(how: Ending, of: 1 | 2, count: number): void {
    const night = how !== 'caught', won = how === 'won';
    // The number leaves the sea for whatever holds it now.
    this.toll.replaceChildren();
    this.pop.hidden = this.bar.el.hidden = true; this.shown = false; this.size = null;
    this.root.classList.remove('calm');
    this.veil.hidden = this.news.hidden = false;
    this.news.style.removeProperty('--u');
    this.veil.className = `dark ${night ? 'dusk' : how}`;
    this.news.className = `news ${night ? 'dusk' : how}`;
    const tall = night && count > 9 ? SNUG : BIG, n = won ? numeral(count, tall, P.gold[4], P.gold[2]) : night ? numeral(count, tall, P.sea[7], P.sea[6], P.birch[4]) : numeral(count, tall);
    // Whose it is stands clear of it, however wide it is.
    this.news.style.setProperty('--half', String(Math.max(38, n.width / 2)));
    this.news.replaceChildren(tag(of, this.isBot(of)), won ? el('sum', n, el('crown', crown())) : n);
    if (!night) { this.jawCanvas.hidden = false; this.jaw.bite(); return; }
    this.news.prepend(el('moon', moon()));
    if (still.matches) return;
    // It comes up where the sun went down.
    const [x, y] = this.page.at(this.signs.sun[0], this.signs.sun[1]), { w, h } = this.page;
    this.news.animate({ translate: [`${x - w / 2}px ${y - h / 2}px`, '0 0'], scale: [this.page.scale / this.page.u * .5, 1] }, { duration: 900, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  }
  /** The jaws part, and the count goes down into the sea: now it is the one to beat. */
  carry(count: number, of: 1 | 2): void {
    const n = this.news.querySelector<HTMLElement>('.numeral')!, from = n.getBoundingClientRect(), fly = numeral(count, COUNT), [x, y] = this.page.at(this.signs.count[0], this.signs.count[1]);
    this.mark = count; this.markOf = of; this.shown = false; this.count = 0;
    fly.classList.add('flying');
    this.field.append(fly);
    const to = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${this.page.scale / this.page.u})`, big = from.height / fly.getBoundingClientRect().height;
    fly.animate({ transform: [`translate(${from.x + from.width / 2}px, ${from.y + from.height / 2}px) translate(-50%, -50%) scale(${big})`, to] }, { duration: still.matches ? 0 : 700, easing: 'cubic-bezier(.5, 0, .7, 1)', fill: 'forwards' });
    this.after(still.matches ? 0 : .7, () => { fly.remove(); this.shown = true; this.level = 1.08; this.bump = 1; this.ripple(this.signs.count[0], this.signs.count[1], sign(MINE[of]), 150, 120, 2); });
    this.lift();
  }
  /** Whatever held the news goes: the jaws part, or the moon sinks. */
  private lift(all = true): void {
    const moon = this.news.querySelector<HTMLElement>('.moon');
    if (moon && !still.matches) {
      moon.classList.add('flying');
      this.veil.after(moon);
      moon.animate({ translate: ['-50% -50%', `-50% ${this.page.h * .5 + MOON * this.page.u}px`] }, { duration: 600, easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'forwards' }).finished.then(() => moon.remove(), () => moon.remove());
    }
    if (!this.jawCanvas.hidden) part(this.jawCanvas, this.page.u);
    if (!all) return;
    this.news.hidden = true;
    this.veil.classList.add('lift');
    this.after(.5, () => { this.veil.hidden = true; });
  }

  /* The board between two matches (rivalry.ts). */
  get voting(): boolean { return this.rivalry.voting; }
  get agreed(): Choice | undefined { return this.rivalry.agreed; }
  /** What both have agreed on, once they have seen that they have. */
  get decided(): Choice | undefined { return this.rivalry.decided; }
  /** Where the announcer has his say, over the board. */
  get stage(): HTMLElement { return this.rivalry.stage; }
  vote(n: 1 | 2, choice: Choice): void { this.rivalry.vote(n, choice); }
  /** Somebody can't wait. */
  hurry(): void { this.rivalry.finish(); }
  /** Which way that player pushes, on every frame. */
  push(n: 1 | 2, x: number, y: number): void { this.rivalry.push(n, x, y); }

  /** Who won, and what that does to the score between the two. */
  result(...how: Result): void {
    this.phase = 'over';
    this.shown = false;
    this.lift(false);
    this.veil.hidden = this.news.hidden = false;
    this.veil.classList.remove('lift');
    this.root.classList.remove('calm');
    this.news.className = 'news result';
    this.grow(...BOARD);
    this.news.replaceChildren(...this.rivalry.open(...how));
  }
  /** What is read from the sofa is as large as the page has room for, up to three times, each art pixel still a whole number of the screen's. */
  private grow(wide: number, high: number): void {
    this.size = [wide, high];
    const { w, h, u } = this.page, dpr = devicePixelRatio || 1;
    this.news.style.setProperty('--u', `${clamp(Math.floor(Math.min(w / wide, h / high) * dpr) / dpr, u, u * 3)}px`);
  }
  private pick(what: Pick, face: HTMLElement, keys: readonly HTMLElement[]): HTMLButtonElement {
    const b = document.createElement('button');
    b.ariaLabel = { back: 'Back to the start', on: 'Keep swimming', sound: 'Sound off', feel: '' }[what];
    b.type = 'button'; b.tabIndex = -1;
    b.className = what;
    b.append(face, ...keys);
    b.onclick = () => this.onpick(what);
    return b;
  }

  private clearPause(): void {
    this.pausePicks = [];
    this.pauseAt = 0;
    this.touch.classList.remove('selected');
    this.touch.removeAttribute('aria-current');
    this.touch.onpointermove = null;
    this.pauseHint.remove();
  }

  private selectPause(at: number): void {
    if (!this.pausePicks.length) return;
    this.pauseAt = clamp(at, 0, this.pausePicks.length - 1);
    this.pausePicks.forEach(({ button }, i) => {
      const active = i === this.pauseAt;
      button.classList.toggle('selected', active);
      button.ariaCurrent = String(active);
    });
    if (this.pauseHint.childElementCount) this.pausePicks[this.pauseAt].button.append(this.pauseHint);
  }

  /** Moves the pause selection left or right. */
  movePause(by: -1 | 1): void { this.selectPause(this.pauseAt + by); }

  /** Activates whichever pause button is selected. */
  choosePause(): void {
    const pick = this.pausePicks[this.pauseAt];
    if (pick) this.onpick(pick.what);
  }

  /** Paused: a ring lies round each animal again. With `lost`, a player's controller is gone, and any of `free` could take its place. */
  pause(holders: Readonly<Record<Side, Holder>>, lost?: Holder, free: readonly Holder[] = [], opts?: { disconnected?: Holder }): void {
    this.cancel.hidden = true;
    this.clearPause();
    this.root.classList.add('stopped'); this.root.classList.remove('calm');
    this.veil.hidden = this.news.hidden = false;
    this.veil.className = 'dark';
    const disconnected = opts?.disconnected;
    if (disconnected) {
      this.news.className = 'news offers disconnected';
      this.grow(200, 140);
      const theirs = token(disconnected);
      theirs.classList.add('lost');
      const people = [holders.fish, holders.hunter].filter(h => h.kind !== 'bot' && !h.remote);
      this.news.replaceChildren(theirs, signalIcon(0, true), this.pick('back', prompt('back'), people.sort((a, b) => a.n - b.n).map(backOf)));
      return;
    }
    this.news.className = `news ${lost ? 'offers' : 'paused'}`;
    // The label over the lost one, that one, and a line for each that could take its place.
    const pads = lost ? [] : [...new Set((['hunter', 'fish'] as const).map(s => holders[s]).filter(h => h.kind === 'pad' && !h.remote).map(h => h.brand))];
    this.grow(pads.length ? 230 + 20 * pads.length : 200, lost ? Math.max(130, 66 + 36 * free.length) : pads.length ? 150 : 130);
    if (lost) {
      const theirs = token(lost);
      theirs.classList.add('lost');
      this.news.replaceChildren(theirs, ...free.map(h => el('offer', device(h), el('nudge', goOf(h)))));
      return;
    }
    const bars = lettering('ll');
    bars.role = 'img'; bars.ariaLabel = 'Paused'; bars.ariaHidden = 'false';
    const people = [holders.fish, holders.hunter].filter(h => h.kind !== 'bot' && !h.remote);
    const keys = people.filter(h => h.kind !== 'pad').sort((a, b) => a.n - b.n);
    const on = this.pick('on', plain(ON, ''), [...(keys.length ? [cap('KeyP', 'P')] : []), ...pads.map(b => prompt('east', b))]);
    const leave = this.pick('back', prompt('back'), keys.map(backOf));
    this.touch.replaceChildren(el('shakes'), ...pads.map(b => prompt('north', b)));
    this.felt();
    this.pausePicks = [{ what: 'on', button: on }, ...(pads.length ? [{ what: 'feel' as const, button: this.touch }] : []), { what: 'back', button: leave }];
    this.pauseHint.replaceChildren(...pads.map(b => prompt('south', b)));
    this.pausePicks.forEach(({ button }, i) => { button.onpointermove = () => this.selectPause(i); });
    this.selectPause(0);
    this.news.replaceChildren(bars, el('picks', ...this.pausePicks.map(p => p.button)));
  }

  /** On again, from where it was. */
  resume(): void {
    this.clearPause();
    this.root.classList.remove('stopped');
    this.veil.hidden = this.news.hidden = true;
    this.size = null;
    this.root.classList.toggle('calm', this.phase === 'play');
  }

  /** Nothing takes the lead from it any more, or there is none to take. */
  private get ahead(): boolean { return this.mark === null || this.count - (this.now.loose ?? 0) > this.mark; }

  tick(dt: number, now: Now): void {
    this.now = now; this.t += dt;
    const { t } = this;
    for (const l of this.later.filter(l => l.at <= t)) { this.later.splice(this.later.indexOf(l), 1); l.do(); }
    if (!this.jawCanvas.hidden) this.jaw.tick(dt);
    this.rivalry.tick(dt);
    for (const side of ['fish', 'hunter'] as const) this.wakes[side].tick(dt, now[side]);
    this.rings = this.rings.filter(r => (t - r.born) * r.fast < r.reach);
    // What was eaten swims into the number, and only then does it count there.
    for (const s of this.streaks.filter(s => t - s.born > .55)) {
      this.streaks.splice(this.streaks.indexOf(s), 1);
      this.count++; this.bump = 1;
    }
    this.lost = this.lost.filter(s => t - s.born < .55);
    // What a bite took goes from it one at a time.
    if (!this.streaks.length) this.count = now.eaten + this.lost.filter(s => s.born > t).length;
    this.hurts = Math.max(0, this.hurts - dt);
    // Full to the brim is not won yet: what is loose can still be shaken out.
    if (this.mark !== null && this.ahead && this.beatAt < 0) { this.beatAt = t; this.ripple(this.signs.count[0], this.signs.count[1], sign(P.gold[4]), 240, 460, 3); this.ripple(this.signs.count[0], this.signs.count[1], sign(P.foam[2]), 180, 300, 2); }
    this.bump = Math.max(0, this.bump - dt * 4);
    const full = this.mark === null || this.count > this.mark ? 1 : this.mark ? this.count / this.mark : 1;
    this.level += clamp(full - this.level, -dt * 1.6, dt * 1.6);
    // The last seconds go out over the whole sea, so nobody has to look away from their animal.
    const beat = this.clock.tick(now.left), counts = this.phase === 'play' && now.left > 0 && now.left <= LAST;
    this.pulse = Math.max(0, this.pulse - dt * 2.6);
    if (beat && counts) {
      const { n, whole } = beat;
      this.pulse = whole ? 1 : .6;
      if (whole) this.ripple(this.signs.sun[0], this.signs.sun[1], sign(n <= FINAL ? P.red[4] : P.gold[4]), 330, 480, n <= FINAL ? 3 : 1);
      // The big numbers take a moment to draw, so each is made ready before it is needed.
      if (n > FINAL) glyph(n - FINAL, FINALE);
      this.onbeat(beat);
    }
    this.edge.draw(this.phase === 'play' ? glowAt(now.left, still.matches) : 0, now.left);
    this.bar.draw(now.left, still.matches ? 0 : this.pulse, still.matches ? 0 : t);
    this.snap = this.jawsWere > .5 && now.jaws < .5 ? .3 : Math.max(0, this.snap - dt);
    this.jawsWere = now.jaws;
    this.place(dt);
  }

  /** Show both choices on the first aim. Stack them beside a vertical lane or lay them across a horizontal one. */
  private aimKeys(s: Seat, holder: Holder, x: number, y: number): void {
    const { u, w, h, scale } = this.page, { hunter } = this.now;
    const cancel = !this.learnedCancel.has(cancelKey(holder)), attack = !this.knows(s);
    if (cancel && this.cancel.hidden) this.cancel.replaceChildren(cancelButton(holder), cancelMark());
    this.cancel.hidden = !cancel;
    const vertical = Math.abs(Math.sin(hunter.heading)) > .72, gap = hunter.length * .5 * scale;
    const a = attack ? 36 * u : 0, c = cancel ? 23 * u : 0;
    const wide = vertical ? Math.max(a, c) : a + c, tall = (vertical && attack && cancel ? 28 : 14) * u;
    const cx = vertical ? x + (x < gap + 2 * wide ? 1 : -1) * (gap + wide) : clamp(x, wide, w - wide);
    const cy = vertical ? clamp(y, tall, h - tall) : y + (y < gap + 2 * tall ? 1 : -1) * (gap + tall);
    const move = (dx: number, dy: number) => `translate(${Math.round(cx + dx)}px, ${Math.round(cy + dy)}px)`;
    if (cancel) this.cancel.style.transform = vertical ? move(0, attack ? -14 * u : 0) : move(-a, 0);
    if (attack) s.ring.style.transform = vertical ? move(0, cancel ? 14 * u : 0) : move(c, 0);
  }

  private place(dt: number): void {
    const { page: { at, u, w, h, scale }, now, t } = this, since = t - this.met;
    if (!now.aiming || this.phase !== 'play') this.cancel.hidden = true;
    // While one is hit or out of its wits, both keys make way for the sight of it.
    const busy = this.hurts > 0 || !!now.fish.lost || !!now.hunter.lost;
    for (const s of this.seats) {
      const b = now[s.side], o = now[s.side === 'fish' ? 'hunter' : 'fish'];
      let x = b.x, y = b.y;
      if (s.from) {
        // Over from the other animal, one round the top and one round the bottom, so they pass and don't run together.
        const k = still.matches ? +(since > .8) : smooth((since - .8) / 1.1), up = s.side === 'fish' ? -1 : 1, arc = Math.sin(k * Math.PI) * 46 * up;
        x = lerp(o.x, b.x, k); y = lerp(o.y, b.y, k) + arc;
        if (k > .02 && k < .98 && hash(Math.floor(t * 30), up) < dt * 26) this.ripple(x + (hash(Math.floor(t * 60), 3) - .5) * 20, y, lit(MINE[s.holder.n]), 14, 7);
        if (k >= 1) { s.from = null; this.ripple(b.x, b.y, lit(MINE[s.holder.n]), 80, b.length + 26, 2); }
      }
      s.ring.classList.toggle('away', !!s.from);
      if (this.phase === 'play' && s.holder.remote) s.ring.classList.add('gone');
      if (this.phase === 'play' && s.holder.kind !== 'bot' && !s.holder.remote) {
        // Only a button that would do something is shown, and one they have tried only when it is of use. The hunter sees theirs held, and when to let go.
        const held = s.side === 'hunter' && !!now.aiming, near = Math.hypot(o.x - b.x, o.y - b.y) < TELLS;
        s.ring.classList.toggle('gone', busy || this.knows(s) || !(held || (b.air >= 1 && (near || !s.tried))));
        s.ring.classList.toggle('held', held);
        s.ring.classList.toggle('now', held && now.sighted);
        s.ring.classList.toggle('pulled', held && now.pull !== undefined);
        if (held) s.ring.style.setProperty('--pull', String(now.pull ?? 0));
        if (held && now.aiming) {
          s.ring.classList.remove('beside', 'left');
          this.aimKeys(s, now.aiming, ...at(x, y));
          continue;
        }
      }
      const [px, py] = at(x, y), [bx, by] = at(b.x, b.y), snap = (v: number) => Math.round(v / u) * u;
      // The keys lie round the animal. With an edge of the page too near for that they lie together beside it, as they do on the keyboard.
      const out = b.length * .5 * scale + 10.5 * u, off = (b.half ?? b.length * .25) * scale + 9 * u, pad = s.holder.kind === 'pad', key = (pad ? 38 : 19) * u, tall = pad ? 0 : off + 19 * u;
      const beside = bx < out + key || bx > w - out - key || by < tall || by > h - tall, left = bx > w / 2;
      s.ring.classList.toggle('beside', beside); s.ring.classList.toggle('left', beside && left);
      s.ring.style.setProperty('--out', `${snap(out)}px`); s.ring.style.setProperty('--off', `${snap(off)}px`);
      // The pill lies over the keys, or under them where there is no room above. Nothing leaves the page.
      const bare = s.ring.classList.contains('gone') || pad, over = (bare ? 26 * u + off : beside ? 50 * u : off + 44 * u) / u, below = py - (over + 32) * u < 0, ty = clamp(py + (below ? over + 14 : -over) * u, 34 * u, h - 22 * u), tx = clamp(px, 46 * u, w - 46 * u);
      s.token.style.transform = `translate(${snap(tx)}px, ${snap(ty)}px)`;
      s.token.style.setProperty('--dive', `${snap(px - tx)}px ${snap(py - ty)}px`);
      s.ring.style.transform = beside ? `translate(${snap(bx + (left ? -out : out))}px, ${snap(clamp(by, 30 * u, h - 30 * u))}px)` : `translate(${snap(bx)}px, ${snap(by)}px)`;
    }
    // Whoever swims under the bar is seen through it.
    const wide = (barWide(w / u) / 2 + 8) * u;
    this.bar.el.classList.toggle('over', [now.fish, now.hunter].some(b => { const [x, y] = at(b.x, b.y), r = b.length * .5 * scale; return Math.abs(x - w / 2) < wide + r && y - r < (BAR + 6) * u; }));
    const [x, y] = at(now.fish.x, now.fish.y - 18.5 - (now.fish.half ?? 5.5));
    this.pop.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  /** In the water, before anything that swims. */
  under(sea: Sea): void {
    const { now, t } = this, beat = this.phase === 'play' && now.left < LAST ? clamp(1 - (Math.ceil(now.left) - now.left) * 2.5) : 0;
    for (const r of this.rings) this.wave(sea, r);
    const stopped = this.root.classList.contains('stopped');
    if (this.phase === 'meet' || stopped) for (const s of this.seats) if (stopped || (!s.met && !s.from)) this.circle(sea, now[s.side], MINE[s.holder.n]);
    if (this.phase === 'play' && now.left > 0 && now.left <= FINAL) this.finale(sea);
    drawSun(sea, this.signs.sun, now.left, t, beat);
    if (this.shown) this.number(sea);
  }
  /** The second that is left, faint and huge. It breaks up as it goes by. */
  private finale(sea: Sea): void {
    const n = Math.ceil(this.now.left), gone = clamp((n - this.now.left - .45) / .55), { w, h, px } = glyph(n, FINALE), x0 = this.signs.finale[0] - (w >> 1), y0 = this.signs.finale[1] - (h >> 1), rim = sign(P.red[4]), fill = sign(P.red[3]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = px[j * w + i];
      if (p < Ink.Rim || (p === Ink.In && (i + j & 1 || j & 1)) || hash(i >> 2, j >> 2) < gone) continue;
      sea.under(x0 + i, y0 + j, p === Ink.Rim ? rim : fill, 6);
    }
  }
  /** Dashes of a player's colour turning round the animal that is theirs. */
  private circle(sea: Sea, b: Body, c: Color): void {
    const r = b.length * .5 + 9 + Math.round(Math.sin(this.t * 4) + 1), n = Math.ceil(r * 9);
    for (let i = 0; i < n; i++) if ((i / n * 8 + this.t * .5) % 1 < .6) for (let w = 0; w < 4; w++) {
      const a = i / n * TAU, d = r + (w === 3 ? -1 : w);
      sea.under(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d * .86, w > 1 ? LINE : sign(c), 5);
    }
  }
  private wave(sea: Sea, r: Rolling): void {
    const age = (this.t - r.born) * r.fast, n = Math.ceil(age * 5), k = age / r.reach;
    for (let w = 0; w < r.thick; w++) for (let i = 0; i < n; i++) {
      // It breaks up as it goes.
      if (hash(i >> 3, r.thick) < k * k * .9) continue;
      const a = i / n * TAU;
      sea.under(r.x + Math.cos(a) * (age - w), r.y + Math.sin(a) * (age - w) * .86, r.c, 5);
    }
  }
  private isBot(n: 1 | 2): boolean { return this.seats.some(s => s.holder.n === n && s.holder.kind === 'bot'); }

  /** The count. While there is one to beat, that is the number, hollow, and it fills. */
  private number(sea: Sea): void {
    const { t, mark, count, bump, ahead, hurts } = this, first = mark === null, sore = hurts > 0, sway = sore && !still.matches ? Math.round(Math.sin(t * 60) * Math.min(1, hurts) * 4) : 0;
    const { w, h, px } = glyph(mark === null || ahead ? count : mark, COUNT), x0 = this.signs.count[0] - (w >> 1) + sway, y0 = this.signs.count[1] - (h >> 1) - Math.round(bump * 3), top = lerp(h - 4, 3, this.level), gold = !first && ahead;
    const rim = MINE[this.markOf];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = px[j * w + i];
      if (!p) continue;
      const surf = top + Math.sin(i * .22 + t * 3) * 1.6, wet = ahead || j >= surf;
      const c = p === Ink.Line ? LINE : sore && (wet || p === Ink.Rim) ? (p === Ink.Rim ? SORE : RED) : wet ? (!ahead && j < surf + 2 ? P.foam[2] : gold ? (p === Ink.Rim ? P.gold[4] : GOLD) : p === Ink.Rim ? P.foam[2] : ahead ? P.foam[2] : P.foam[1]) : p === Ink.Rim ? rim : P.sea[7];
      sea.under(x0 + i, y0 + j, p === Ink.Line || (!wet && p === Ink.In) ? c : sign(c), 6);
    }
    if (!ahead) {
      const mark = MARKS[this.isBot(this.markOf) ? 'bot' : this.markOf];
      const on = (a: number, b: number) => mark[b >> 1]?.[a >> 1] === '#';
      for (let j = -1; j <= 18; j++) for (let i = -1; i <= 26; i++) {
        if (on(i, j)) sea.under(this.signs.count[0] - 13 + i, y0 - 19 + j, sign(rim), 6);
        else if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1)) sea.under(this.signs.count[0] - 13 + i, y0 - 19 + j, LINE, 6);
      }
    }
    if (!gold) return;
    // Ahead: it wears the crown, dropped on it as it passes.
    const drop = Math.round((1 - smooth((t - this.beatAt) / .3)) * 26);
    for (let j = -1; j <= 12; j++) for (let i = -1; i <= 26; i++) {
      const on = CROWN[j >> 1]?.[i >> 1] === '#', by = !on && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => CROWN[j + b >> 1]?.[i + a >> 1] === '#');
      if (on || by) sea.under(this.signs.count[0] - 13 + i, y0 - 9 - drop + j, on ? sign(crownAt(i >> 1, j >> 1)) : LINE, 6);
    }
  }
  /** On top of it all. */
  over(sea: Sea): void {
    const { now, t } = this;
    for (const s of [...this.streaks, ...this.lost]) {
      // Not out of the number yet.
      if (s.born > t) continue;
      const out = this.lost.includes(s), k = clamp((t - s.born) / .55), u = out ? 1 - k : k, e = u * u * (2 - u), x = lerp(s.x, this.signs.count[0], e), y = lerp(s.y, this.signs.count[1], e) - Math.sin(e * Math.PI) * 26, face = this.signs.count[0] < s.x !== out ? -1 : 1;
      for (let j = -1; j <= 7; j++) for (let i = -1; i <= 13; i++) {
        const on = (a: number, b: number) => FRY[b]?.[a] === '#';
        if (on(i, j)) sea.over(x + (i - 6) * face, y + j - 3, lit(i === 9 && j === 2 ? LINE : out ? RED : s.gold ? P.gold[4] : P.foam[2]));
        else if (on(i + 1, j) || on(i - 1, j) || on(i, j + 1) || on(i, j - 1)) sea.over(x + (i - 6) * face, y + j - 3, EDGE);
      }
    }
    if (this.phase !== 'play' && this.phase !== 'meet') return;
    if (this.phase === 'play') { this.wakes.fish.draw(sea, now.fish, this.page); this.wakes.hunter.draw(sea, now.hunter, this.page); }
    drawJaws(sea, now.hunter, now.jaws, now.jaws > .9 && !still.matches ? Math.sin(t * 60) * .04 : 0);
    if (this.snap > 0) { const b = now.hunter, d = b.length * .5 + 10; ring(sea, b.x + Math.cos(b.heading) * d, b.y + Math.sin(b.heading) * d, 4 + (.3 - this.snap) * 30, 5, RIM); }
  }
}
