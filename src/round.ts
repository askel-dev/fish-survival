import './round.css';
import { Countdown, FINAL, LAST, type Tick } from './countdown';
import { arrow, controller, keyboard, robot, tick as done } from './devices';
import { TURN, type Ending } from './duel';
import { shining } from './glow';
import { clamp, hash, lerp, smooth, TAU } from './grid';
import { Jaw } from './jaw';
import { ink, lit, type Color } from './kit';
import { lettering } from './lettering';
import { COLOURS } from './lobby';
import { P } from './palette';
import pill from './pill-on.svg?raw';
import { mapped, picture, prompt, shaking, shakingName, speaker, type Brand } from './prompts';
import { JAW, jawAt } from './shark-above';
import { LOSES } from './sound';
import { strength } from './touch';

/*
 * What two players see from the moment a round opens until the match is won. It knows nothing of how the sea or the
 * animals are drawn, and none of the rules: it is told how things stand (`Now`) and what has happened.
 *
 * What it rests on: both players watch their own animal, so what is said to one of them is said there. What is for both,
 * the time and the count, lies big in the one dark bay of the arena, under whatever swims: a sun that sets, and a number.
 */

export type Side = 'fish' | 'hunter';
/** Who steers: which player, and what they hold. */
export interface Holder { readonly n: 1 | 2; readonly kind: 'left' | 'right' | 'pad' | 'bot'; readonly brand: Brand }
/** `air`: its bubbles, with parts of one, out of `most`. `half`: half its width, if it is rounder than its length says. `lost`: nobody steers it just now. */
export interface Body { x: number; y: number; heading: number; length: number; air: number; most: number; half?: number; lost?: boolean }
/** `sighted`: the fish is where the lunge would go. `jaws`: how far they are open, 0 to 1. `left`: seconds of `TURN`. `loose`: how many of those eaten a bite would still take. */
export interface Now { fish: Body; hunter: Body; aiming?: Holder; sighted: boolean; jaws: number; left: number; eaten: number; loose?: number }
/** Seconds between two of those a gold fish counts for, on their way to the number. */
const TRAILS = .08;
/** How a sign gets into the picture, a pixel at a time: in the water under whatever swims, or on top of it all. */
export interface Sea { under(x: number, y: number, c: Color, deep: number): void; over(x: number, y: number, c: Color): void }
/** Where a spot of the sea is on the page, and how many of the page's pixels an art pixel of the sea is. */
export interface Page { at(x: number, y: number): readonly [number, number]; readonly scale: number; readonly u: number; readonly w: number; readonly h: number }

/** The two signs, in the dark bay where nothing grows. All of both is in view in the smallest window: x 928 to 1472, y 1015 to 1315. */
const SUN = { x: 1096, y: 1269, r: 33 }, COUNT = { x: 1188, y: 1270, tall: 58 };
/** How high the number is that ends a turn, how high one of two digits is on the moon, and half that moon. */
const BIG = 84, SNUG = 62, MOON = 82;
/** The last seconds, written in the water in the middle of it all, under whatever swims. */
const FINALE = { x: 1200, y: 1140, tall: 130 };
/** Seconds the sun takes to go down on a win: as long as the last fish takes to reach the number, and the crown to land on it. */
export const SETS = .95;
/** The light turns only in the last third of a turn, so that dusk itself is the warning. */
export const hourAt = (left: number): number => { const u = 1 - clamp(left / TURN); return u < .62 ? lerp(15, 17.9, u / .62) : lerp(17.9, 21.8, (u - .62) / .38); };
/** Between two turns the night goes by, `k` of it from 0 to 1, from the hour the turn ended at. Never back: it is the next day. */
export const nextDay = (from: number, k: number): number => (k >= 1 ? 15 : lerp(from, 39, smooth(k)));
const MINE = { 1: ink(COLOURS[1]), 2: ink(COLOURS[2]) } as const;
const LINE = P.sea[8], GOLD = P.gold[3];
/** What is lost: the rim of the number and what is in it, and the fish on their way out. */
const SORE = ink('#ffa0a4'), RED = ink('#ff3348');
/** How near each other the two are when a button that has been tried is shown again. */
const TELLS = 170;
const still = matchMedia('(prefers-reduced-motion: reduce)');

/* ------------------------------------------------------------------ numbers and small pictures */

type Stroke = readonly (readonly [number, number])[];
/** The digits of the big round letters (lettering.ts), 30 high. */
const DIGITS: readonly (readonly [wide: number, strokes: readonly Stroke[]])[] = [
  [18, [[[9, 0], [2, 5], [0, 15], [2, 25], [9, 30], [16, 25], [18, 15], [16, 5], [9, 0]]]],
  [11, [[[2, 6], [9, 0]], [[9, 0], [9, 15], [9, 30]]]],
  [18, [[[1, 8], [4, 1], [11, 0], [17, 5], [15, 13], [8, 21], [1, 30]], [[1, 30], [9, 30], [18, 30]]]],
  [17, [[[1, 4], [8, 0], [16, 4], [14, 12], [7, 14]], [[7, 14], [16, 17], [17, 25], [9, 30], [0, 27]]]],
  [19, [[[12, 0], [6, 10], [0, 21]], [[0, 21], [9, 21], [19, 21]], [[14, 11], [14, 20], [14, 30]]]],
  [17, [[[16, 0], [9, 0], [3, 0]], [[3, 0], [2, 7], [2, 13]], [[2, 13], [9, 11], [17, 15], [17, 24], [10, 30], [0, 28]]]],
  [17, [[[14, 0], [5, 6], [0, 18], [3, 27], [10, 30], [17, 25], [16, 17], [9, 14], [1, 19]]]],
  [18, [[[0, 0], [9, 0], [18, 0]], [[18, 0], [11, 14], [7, 30]]]],
  [18, [[[9, 14], [2, 9], [3, 2], [9, 0], [15, 2], [16, 9], [9, 14], [1, 20], [2, 28], [9, 30], [16, 28], [17, 20], [9, 14]]]],
  [18, [[[17, 11], [9, 16], [2, 13], [1, 5], [8, 0], [15, 3], [18, 12], [13, 24], [4, 30]]]],
];
/** What each pixel of a number is: clear, the dark line round it, its rim, or inside. */
const enum Ink { None, Line, Rim, In }
interface Glyph { w: number; h: number; px: Uint8Array }
const glyphs = new Map<string, Glyph>();
function glyph(n: number, tall: number): Glyph {
  const id = `${n} ${tall}`, made = glyphs.get(id);
  if (made) return made;
  const k = tall / 30, brush = tall * .135, edge = Math.ceil(brush) + 2, dots: [number, number][] = [];
  let along = edge;
  for (const d of String(n)) {
    const [wide, strokes] = DIGITS[+d];
    for (const s of strokes) sweep(s, (x, y) => dots.push([along + x * k, edge + y * k]));
    along += wide * k + brush * 2 + tall * .07;
  }
  const w = Math.ceil(along - brush * 2 - tall * .07) + edge + 1, h = tall + edge * 2 + 1, on = new Uint8Array(w * h), px = new Uint8Array(w * h);
  for (const [x, y] of dots) for (let j = Math.ceil(y - brush); j <= y + brush; j++) for (let i = Math.ceil(x - brush); i <= x + brush; i++) if ((i - x) ** 2 + (j - y) ** 2 <= brush * brush) on[j * w + i] = 1;
  const near = (x: number, y: number, want: 0 | 1, r: number) => {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.abs(i) + Math.abs(j) <= r && x + i >= 0 && y + j >= 0 && x + i < w && y + j < h && on[(y + j) * w + x + i] === want) return true;
    return false;
  };
  const rim = tall > 40 ? 2 : 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = on[y * w + x] ? (near(x, y, 0, rim) ? Ink.Rim : Ink.In) : near(x, y, 1, 2) ? Ink.Line : Ink.None;
  const out = { w, h, px };
  glyphs.set(id, out);
  return out;
}
/** Walks a smooth curve through the points, as lettering.ts does. */
function sweep(points: Stroke, visit: (x: number, y: number) => void): void {
  const at = (i: number) => points[clamp(i, 0, points.length - 1)];
  for (let i = 0; i < points.length - 1; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const on = (k: 0 | 1, t: number) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    for (let s = 0; s <= 60; s++) visit(on(0, s / 60), on(1, s / 60));
  }
}
/** A number for the page, lit from the upper left like the big words. */
function numeral(n: number, tall: number, face: Color = P.foam[2], low: Color = P.foam[0], line: Color = LINE): HTMLCanvasElement {
  const { w, h, px } = glyph(n, tall), at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : px[y * w + x]);
  const el = picture(w, h, String(n), (x, y) => { const p = at(x, y); return p === Ink.None ? 0 : p === Ink.Line ? line : at(x, y + 2) < Ink.Rim || at(x + 1, y + 1) < Ink.Rim ? low : face; });
  el.className = 'numeral';
  return el;
}

const CROWN = ['#.....#.....#', '##...###...##', '###.#####.###', '#############', '#############', '#############'], FRY = ['.....###.....', '##.#######...', '############.', '.############', '############.', '##.#######...', '.....###.....'];
/** P, 1 and 2 of Nibblet Line, for the sea. */
const LETTER_P = ['......', '#####.', '##..##', '##..##', '##..##', '#####.', '##....', '##....', '##....'], ONE_ = ['.....', '..##.', '.###.', '####.', '..##.', '..##.', '..##.', '..##.', '#####'], TWO_ = ['......', '.####.', '##..##', '....##', '..###.', '.##...', '##....', '##...#', '######'];
const MARKS = {
  1: LETTER_P.map((row, i) => row + '.' + ONE_[i]),
  2: LETTER_P.map((row, i) => row + '.' + TWO_[i]),
  bot: ['.....###.....', '......#......', '..#########..', '.###########.', '##.........##', '##..#...#..##', '##..#...#..##', '.###########.', '..#########..'],
};
const JAWS = ['.#############.', '###############', '#.#.#.#.#.#.#.#', '#.#...#.#...#.#', '#.............#', '#...#.....#...#', '#.#.#.#.#.#.#.#', '###############', '.#############.'];
const AGAIN = ['....#####..#.', '..#########.#', '.###.....####', '.##.....#####', '##...........', '##...........', '##.........##', '.##.......##.', '.###.....###.', '..#########..', '....#####....'];
const ON = ['##.......', '####.....', '######...', '########.', '#########', '########.', '######...', '####.....', '##.......'];
const crownAt = (x: number, y: number): Color => (y === 5 ? P.gold[2] : y === 4 && x % 3 === 0 ? P.red[3] : x % 6 < 2 ? P.gold[4] : GOLD);
const crown = () => mapped(CROWN, '', crownAt);
const plain = (rows: readonly string[], name: string) => mapped(rows, name, () => P.foam[2]);
/** How far the jaws in the picture stand apart, for the orange fish to fit between them. */
const GAPE = 5, PREY = ink('#fd7d2b');
/** What the hunter's button is for: a bite seen from the side, teeth over and under, and the fish between them. */
const bite = () => picture(17, 16, 'Bite the orange fish', (x, y) => {
  const jaw = (i: number, j: number) => (j < 4 || j > 4 + GAPE) && JAWS[j < 4 ? j : j - GAPE]?.[i] === '#', fry = (i: number, j: number) => FRY[j - 3]?.[13 - i] === '#', i = x - 1, j = y - 1;
  if (jaw(i, j)) return j < 2 || j > 6 + GAPE ? P.pink[2] : P.birch[4];
  if (fry(i, j)) return i === 4 && j === 5 ? LINE : PREY;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => jaw(i + a, j + b) || fry(i + a, j + b)) ? LINE : 0;
});
/** The moon: night has come, and the fish is still there. */
const moon = () => picture(MOON * 2 + 1, MOON * 2 + 1, '', (x, y) => {
  const i = x - MOON, j = y - MOON, d = Math.hypot(i, j), sea = (cx: number, cy: number, r: number) => Math.hypot(i - cx * MOON, j - cy * MOON) < r * MOON + Math.sin(x * .7) * .6;
  if (d > MOON) return 0;
  if (d > MOON - 2) return LINE;
  return Math.hypot(i + 6, j + 6) > MOON - 1 ? P.birch[2] : sea(-.5, -.52, .18) || sea(.56, .42, .2) || sea(.46, -.64, .1) || sea(-.56, .5, .12) ? P.cream[3] : P.birch[4];
});

const el = (className: string, ...inside: (Node | string)[]): HTMLElement => { const e = document.createElement('div'); e.className = className; e.append(...inside); return e; };
const cap = (code: string, face: Node | string) => { const k = document.createElement('kbd'); k.dataset.key = code; k.append(face); return k; };
const device = (h: Holder) => (h.kind === 'bot' ? robot() : h.kind === 'pad' ? controller(h.brand) : keyboard(h.kind));
const goOf = (h: Holder): HTMLElement => (h.kind === 'pad' ? prompt('south', h.brand) : h.kind === 'left' ? cap('Space', 'Space') : cap('Enter', 'Enter'));
const backOf = (h: Holder): HTMLElement => (h.kind === 'pad' ? prompt('east', h.brand) : h.kind === 'left' ? cap('KeyQ', 'Q') : cap('Backspace', '⌫'));
const cancelKey = (h: Holder) => `${h.n}-${h.kind}-${h.brand}`;
function cancelButton(h: Holder): HTMLElement {
  if (h.kind !== 'pad') return backOf(h);
  const button = el('shoulder', { xbox: 'LT', playstation: 'L2', nintendo: 'ZL' }[h.brand]);
  button.role = 'img'; button.ariaLabel = 'Left trigger';
  return button;
}
const cancelMark = () => mapped(['##.....##', '###...###', '.###.###.', '..#####..', '...###...', '..#####..', '.###.###.', '###...###', '##.....##'], 'Cancel attack', () => P.pink[2]);
const tag = (n: 1 | 2, bot = false) => { const t = el('tag', bot ? 'Bot' : `P${n}`); t.style.setProperty('--mine', COLOURS[n]); return t; };
/** What a player holds in a pill of their colour, as on the joining screen. */
function token(h: Holder): HTMLElement {
  const t = el('token', el('holds', device(h)), tag(h.n, h.kind === 'bot'), el('yes', done()));
  t.style.setProperty('--mine', COLOURS[h.n]);
  t.style.setProperty('--pill', `url("data:image/svg+xml,${encodeURIComponent(pill.replaceAll('#ffbe70', COLOURS[h.n]))}")`);
  return t;
}

/* ------------------------------------------------------------------ in the water */

const RIM = lit(P.foam[2]), FILL = lit(P.sea[2]), EDGE = lit(LINE), LOW = lit(ink('#8fa6dc'));
/** One animal's dashes as bubbles in its wake (breath.ts), rimmed in its player's colour. */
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
    const away = n === 1 ? b.length * .85 : 13 + b.length * .52;
    this.at.forEach((o, i) => {
      const a = b.heading + Math.PI + (i - (n - 1) / 2) * Math.min(.5, 13 / away), near = fresh ? 1 : 1 - Math.exp(-dt * (13 - i * 1.5)), full = has >= i + 1;
      o.x = lerp(o.x, b.x + Math.cos(a) * away, near); o.y = lerp(o.y, b.y + Math.sin(a) * away, near);
      o.burst = o.full && !full ? .28 : Math.max(0, o.burst - dt);
      o.full = full;
    });
  }
  draw(sea: Sea, b: Body, page: Page): void {
    const hunter = b.most === 1;
    const shrink = hunter ? 1 : clamp((1.4 - this.rested) / .3), off = this.shaken && !still.matches ? Math.sin(this.shaken * 55) * 2 : 0;
    if (!shrink) return;
    this.at.forEach(({ x, y, burst }, i) => {
      const r = hunter ? 6 : 4 * shrink, air = clamp(b.air - i), ready = air === 1;
      if (hunter) {
        // The tail can leave the view, even on the first frame. Keep the one charge in sight.
        const [px, py] = page.at(x, y), pad = 10 * page.scale;
        x += (clamp(px, pad, page.w - pad) - px) / page.scale;
        y += (clamp(py, pad, page.h - pad) - py) / page.scale;
      }
      if (burst > 0) ring(sea, x, y, r + 1 + (1 - burst / .28) * 5, 1, this.rim);
      if (hunter && !ready) {
        // Fill from below. Only a usable charge has a bright, solid rim and a glint.
        for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
          if (j * j + k * k <= r * r) sea.over(x + k + off, y + j, j >= r - air * 2 * r && j * j + k * k < (r - 1) ** 2 ? LOW : EDGE);
        }
        ring(sea, x + off, y, r, 6, this.shaken ? RIM : LOW);
        return;
      }
      if (!ready && burst <= 0) ring(sea, x + off, y, r, 6, this.shaken ? RIM : LOW);
      if (air > 0) bubble(sea, x + off, y, ready ? r : Math.max(1, Math.round(r * air)), ready ? this.rim : LOW);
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
function drawSun(sea: Sea, left: number, t: number, beat: number): void {
  const { x, y, r } = SUN, gone = 1 - clamp(left / TURN), foot = y + r, low = smooth((gone - .55) / .35), last = left < LAST && left > 0, big = r + (beat > 0 ? Math.round(beat * 2) : 0);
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
type Choice = 'again' | 'back';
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
  /** How much of the last beat is still to be seen, and how dark the edge is drawn. */
  private pulse = 0; private dim = 0;
  private rings: Rolling[] = [];
  private streaks: { x: number; y: number; born: number; gold?: boolean }[] = [];
  /** Those a bite has shaken out, on their way from the number back to where they are in the sea. */
  private lost: { x: number; y: number; born: number; gold?: boolean }[] = [];
  /** Seconds the number still is red and shakes, after a bite has taken some of it. */
  private hurts = 0; private robbed: { x: number; y: number } | null = null;
  private jawsWere = 0; private snap = 0;
  private now!: Now;
  private readonly root = el('round');
  private readonly edge = el('edge'); private readonly hurt = el('hurt');
  private readonly field = el('field'); private readonly veil = el('dark'); private readonly news = el('news');
  private readonly jawCanvas = cover('jaw'); private readonly jaw = new Jaw(this.jawCanvas);
  /** The jaws between two screens, over everything, and what is to be done behind them. */
  private readonly gulpCanvas = cover('gulp'); private readonly gulp = new Jaw(this.gulpCanvas);
  private behind: (() => void)[] = []; private gulping = false;
  private readonly speak = this.pick('sound', el('horn'), [cap('KeyM', 'M')]);
  /** How strongly a controller is felt. In the pause, for whoever holds one. */
  private readonly touch = this.pick('feel', el('shakes'), []);
  private later: { at: number; do: () => void }[] = [];
  private page!: Page;
  private readonly pop = el('pop');
  private readonly cancel = el('cancel');
  private readonly learnedCancel = new Set<string>();
  /** Whose button has done just what its picture shows, as which animal. They aren't shown it again. */
  private readonly learned = new Set<string>();
  /** Controls outside the scoreboard. */
  onpick: (what: Pick) => void = () => {};
  /** Another second of the last ones has gone, or half of one. */
  onbeat: (beat: Tick) => void = () => {};

  constructor(parent: HTMLElement) {
    this.field.append(this.pop, this.cancel);
    this.root.append(this.edge, this.hurt, this.field, this.veil, this.jawCanvas, this.news, this.speak, this.gulpCanvas);
    // A clicked button would keep the focus, and the players' own keys would press it.
    this.root.addEventListener('mousedown', e => e.preventDefault());
    parent.append(this.root);
    this.speaker(false);
    this.clear();
  }

  /** At the start, and whenever the window changes. */
  fit(page: Page): void {
    this.page = page;
    this.jaw.fit(Math.ceil(page.w / page.u), Math.ceil(page.h / page.u), page.u);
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
    this.seats.forEach(s => { s.token.remove(); s.ring.remove(); });
    this.seats = []; this.later = []; this.rings = []; this.streaks = []; this.lost = [];
    this.phase = 'none'; this.size = null;
    this.voting = false;
    this.ballots.clear();
    this.root.classList.remove('stopped', 'calm');
    this.veil.hidden = this.jawCanvas.hidden = this.news.hidden = this.pop.hidden = true;
    this.news.className = 'news'; this.news.replaceChildren();
    for (const c of this.root.querySelectorAll('.jaw.half, .flying')) c.remove();
    this.level = 1; this.bump = 0; this.shown = true; this.mark = null; this.beatAt = -9; this.clock.reset(); this.pulse = this.jawsWere = this.snap = this.hurts = 0;
    for (const a of this.hurt.getAnimations()) a.cancel();
    this.darken(0);
  }
  private after(s: number, what: () => void): void { this.later.push({ at: this.t + s, do: what }); }

  /**
   * A turn opens: each player's pill lies by the animal they steer, with their own keys round it. `swapped`: they come over
   * from the other animal first. `mark` is the count to beat, and whose it was.
   */
  meet(fish: Holder, hunter: Holder, swapped = false, mark: { n: number; of: 1 | 2 } | null = null): void {
    this.phase = 'meet'; this.met = this.t;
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
    if (h.kind === 'bot') return el('ring gone');
    const ways = h.kind === 'pad' ? [prompt('stick')] : h.kind === 'left' ? [cap('KeyW', 'W'), cap('KeyA', 'A'), cap('KeyS', 'S'), cap('KeyD', 'D')] : [arrow('up'), arrow('left'), arrow('down'), arrow('right')];
    const go = el('go', goOf(h), side === 'fish' ? el('bubble') : bite());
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
    this.ripple(SUN.x, SUN.y, sign(P.gold[4]), 260, 520, 2);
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
  /** These are out of its belly again: they leave the number for where they are now, and it falls to `count`. */
  spilt(out: readonly { x: number; y: number }[], count: number): void {
    // Whatever was still on its way to the number is in the sea again too.
    this.streaks = [];
    // One by one, each with its note (`bitten` in sound.ts).
    out.forEach((o, i) => this.lost.push({ ...o, born: this.t + .1 + i * LOSES }));
    this.count = count + out.length; this.hurts = .9 + out.length * LOSES;
    this.robbed = { x: this.now.fish.x, y: this.now.fish.y - 34 };
    this.say(-out.length);
    this.ripple(COUNT.x, COUNT.y, sign(RED), 200, 160, 3);
  }
  /** What the fish at (x, y) ate has gone down: a ring from it, and one from the number that has them for good. */
  settled(x: number, y: number): void {
    this.ripple(x, y, lit(P.foam[2]), 60, 34, 2);
    this.ripple(COUNT.x, COUNT.y, sign(P.foam[2]), 110, 90, 1);
  }
  /** A count over the fish, for a moment, or how many it has lost: that is red, big, and shakes first. */
  private say(count: number): void {
    const loss = count < 0;
    // A bite of its own right after doesn't wipe that away.
    if (!loss && this.hurts > .4) return;
    if (!loss) this.robbed = null;
    this.pop.textContent = loss ? `\u2212${-count}` : String(count);
    this.pop.classList.toggle('loss', loss);
    this.pop.hidden = false;
    for (const a of this.pop.getAnimations()) a.cancel();
    const duration = loss ? 1500 : 1000;
    this.pop.animate({ translate: ['0 0', `0 ${still.matches ? 0 : -12 * this.page.u}px`] }, { duration, easing: 'steps(12)', fill: 'forwards' });
    this.pop.animate({ opacity: [1, 1, 0], offset: [0, .75, 1] }, { duration, fill: 'forwards' });
    if (loss && !still.matches) this.pop.animate({ scale: [2, .9, 1], rotate: ['-8deg', '6deg', '0deg'] }, { duration: 260, easing: 'ease-out' });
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
    this.pop.hidden = true; this.shown = false; this.size = null;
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
    const [x, y] = this.page.at(SUN.x, SUN.y), { w, h } = this.page;
    this.news.animate({ translate: [`${x - w / 2}px ${y - h / 2}px`, '0 0'], scale: [this.page.scale / this.page.u * .5, 1] }, { duration: 900, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  }
  /** The jaws part, and the count goes down into the sea: now it is the one to beat. */
  carry(count: number, of: 1 | 2): void {
    const n = this.news.querySelector<HTMLElement>('.numeral')!, from = n.getBoundingClientRect(), fly = numeral(count, COUNT.tall), [x, y] = this.page.at(COUNT.x, COUNT.y);
    this.mark = count; this.markOf = of; this.shown = false; this.count = 0;
    fly.classList.add('flying');
    this.field.append(fly);
    const to = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${this.page.scale / this.page.u})`, big = from.height / fly.getBoundingClientRect().height;
    fly.animate({ transform: [`translate(${from.x + from.width / 2}px, ${from.y + from.height / 2}px) translate(-50%, -50%) scale(${big})`, to] }, { duration: still.matches ? 0 : 700, easing: 'cubic-bezier(.5, 0, .7, 1)', fill: 'forwards' });
    this.after(still.matches ? 0 : .7, () => { fly.remove(); this.shown = true; this.level = 1.08; this.bump = 1; this.ripple(COUNT.x, COUNT.y, sign(MINE[of]), 150, 120, 2); });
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

  voting = false;
  private readonly ballots = new Map<1 | 2, { choice?: Choice; again: HTMLButtonElement; back: HTMLButtonElement }>();

  vote(n: 1 | 2, choice: Choice): void {
    const ballot = this.ballots.get(n);
    if (!this.voting || !ballot) return;
    ballot.choice = ballot.choice === choice ? undefined : choice;
    ballot.again.ariaPressed = String(ballot.choice === 'again');
    ballot.back.ariaPressed = String(ballot.choice === 'back');
  }

  get agreed(): Choice | undefined {
    let answer: Choice | undefined;
    for (const { choice } of this.ballots.values()) {
      if (!choice || (answer && choice !== answer)) return;
      answer = choice;
    }
    return answer;
  }

  private option(h: Holder, choice: Choice): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button'; button.tabIndex = -1;
    button.className = choice;
    button.ariaLabel = `P${h.n} ${choice === 'again' ? 'play again' : 'return to lobby'}`;
    button.ariaPressed = 'false';
    button.style.setProperty('--mine', COLOURS[h.n]);
    button.append(choice === 'again' ? goOf(h) : backOf(h), el('check', done()));
    button.onclick = () => this.vote(h.n, choice);
    return button;
  }

  /** Keep each player's wins, catch and controls in the same column, whichever animal went first. */
  result(counts: readonly [number, number], wins: readonly [number, number], holders: readonly [Holder, Holder]): void {
    this.phase = 'over';
    this.shown = false;
    this.lift(false);
    this.veil.hidden = this.news.hidden = false;
    this.veil.classList.remove('lift');
    this.root.classList.remove('calm');
    this.voting = false;
    this.ballots.clear();
    const most = Math.max(...counts), draw = counts[0] === counts[1];
    const board = el('board'), choices = el('votes wait');
    const tall = Math.max(...wins) > 99 ? 20 : 32;
    holders.forEach((h, i) => {
      const won = !draw && counts[i] === most, name = tag(h.n, h.kind === 'bot');
      const score = numeral(wins[i], tall), fish = won ? numeral(counts[i], 14, P.gold[4], P.gold[2]) : numeral(counts[i], 14);
      score.ariaLabel = `${name.textContent} wins: ${wins[i]}`;
      fish.ariaLabel = `${name.textContent} fish: ${counts[i]}${won ? ', match winner' : ''}`;
      if (won) {
        name.append(el('crown', crown()));
        score.classList.add('won');
      }
      board.append(el('standing', name, score, fish));
      if (h.kind === 'bot') return;
      const again = this.option(h, 'again'), back = this.option(h, 'back');
      this.ballots.set(h.n, { again, back });
      choices.append(el('ballot', again, back));
    });
    const dash = plain(['#############', '#############', '#############'], 'Series wins');
    const catchIcon = mapped(FRY, draw ? 'Match drawn' : 'Fish eaten', (x, y) => x === 9 && y === 2 ? LINE : PREY);
    board.prepend(el('middle', dash, catchIcon));
    choices.prepend(el('actions', plain(AGAIN, 'Play again'), prompt('back')));
    this.news.className = 'news result';
    this.grow(190, 186);
    this.news.replaceChildren(board, choices);
    this.after(.6, () => { choices.classList.remove('wait'); this.voting = true; });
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

  /** Paused: a ring lies round each animal again. With `lost`, a player's controller is gone, and any of `free` could take its place. */
  pause(holders: Readonly<Record<Side, Holder>>, lost?: Holder, free: readonly Holder[] = []): void {
    this.cancel.hidden = true;
    this.root.classList.add('stopped'); this.root.classList.remove('calm');
    this.veil.hidden = this.news.hidden = false;
    this.veil.className = 'dark';
    this.news.className = `news ${lost ? 'offers' : 'paused'}`;
    // The label over the lost one, that one, and a line for each that could take its place.
    const pads = lost ? [] : [...new Set((['hunter', 'fish'] as const).map(s => holders[s]).filter(h => h.kind === 'pad').map(h => h.brand))];
    this.grow(pads.length ? 230 + 20 * pads.length : 200, lost ? Math.max(130, 66 + 36 * free.length) : 130);
    if (lost) {
      const theirs = token(lost);
      theirs.classList.add('lost');
      this.news.replaceChildren(theirs, ...free.map(h => el('offer', device(h), el('nudge', goOf(h)))));
      return;
    }
    const bars = lettering('ll');
    bars.role = 'img'; bars.ariaLabel = 'Paused'; bars.ariaHidden = 'false';
    const people = [holders.fish, holders.hunter].filter(h => h.kind !== 'bot');
    const on = new Map(people.map(h => (h.kind === 'pad' ? ['pad', prompt('start', h.brand)] : ['keys', cap('KeyP', 'P')]) as [string, HTMLElement]));
    this.touch.replaceChildren(el('shakes'), ...pads.map(b => prompt('north', b)));
    this.felt();
    this.news.replaceChildren(bars, el('picks', this.pick('on', plain(ON, ''), [...on.values()]), ...(pads.length ? [this.touch] : []), this.pick('back', prompt('back'), people.sort((a, b) => a.n - b.n).map(backOf))));
  }

  /** On again, from where it was. */
  resume(): void {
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
    if (this.mark !== null && this.ahead && this.beatAt < 0) { this.beatAt = t; this.ripple(COUNT.x, COUNT.y, sign(P.gold[4]), 240, 460, 3); this.ripple(COUNT.x, COUNT.y, sign(P.foam[2]), 180, 300, 2); }
    this.bump = Math.max(0, this.bump - dt * 4);
    const full = this.mark === null || this.count > this.mark ? 1 : this.mark ? this.count / this.mark : 1;
    this.level += clamp(full - this.level, -dt * 1.6, dt * 1.6);
    // The last seconds go out over the whole sea, so nobody has to look away from their animal.
    const beat = this.clock.tick(now.left), counts = this.phase === 'play' && now.left > 0 && now.left <= LAST;
    this.pulse = Math.max(0, this.pulse - dt * 2.6);
    if (beat && counts) {
      const { n, whole } = beat;
      this.pulse = whole ? 1 : .6;
      if (whole) this.ripple(SUN.x, SUN.y, sign(n <= FINAL ? P.red[4] : P.gold[4]), 330, 480, n <= FINAL ? 3 : 1);
      // The big numbers take a moment to draw, so each is made ready before it is needed.
      if (n > FINAL) glyph(n - FINAL, FINALE.tall);
      this.onbeat(beat);
    }
    this.edge.classList.toggle('final', now.left <= FINAL);
    this.darken(counts ? lerp(.3, 1, 1 - now.left / LAST) * (still.matches ? .7 : .45 + .55 * this.pulse) : 0);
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
      if (this.phase === 'play' && s.holder.kind !== 'bot') {
        // Only a button that would do something is shown, and one they have tried only when it is of use. The hunter sees theirs held, and when to let go.
        const held = s.side === 'hunter' && !!now.aiming, near = Math.hypot(o.x - b.x, o.y - b.y) < TELLS;
        s.ring.classList.toggle('gone', busy || this.knows(s) || !(held || (b.air >= 1 && (near || !s.tried))));
        s.ring.classList.toggle('held', held);
        s.ring.classList.toggle('now', held && now.sighted);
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
    // What it has lost is said where it lost it.
    const spot = this.robbed && this.hurts ? this.robbed : { x: now.fish.x, y: now.fish.y - 18.5 - (now.fish.half ?? 5.5) }, [x, y] = at(spot.x, spot.y);
    this.pop.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  /** The edge of the page, `by` of it from 0 to 1: the middle, where they swim, stays clear. */
  private darken(by: number): void {
    const dim = Math.round(by * 24) / 24;
    if (dim !== this.dim) { this.dim = dim; this.edge.style.opacity = String(dim); }
  }

  /** In the water, before anything that swims. */
  under(sea: Sea): void {
    const { now, t } = this, beat = this.phase === 'play' && now.left < LAST ? clamp(1 - (Math.ceil(now.left) - now.left) * 2.5) : 0;
    for (const r of this.rings) this.wave(sea, r);
    const stopped = this.root.classList.contains('stopped');
    if (this.phase === 'meet' || stopped) for (const s of this.seats) if (stopped || (!s.met && !s.from)) this.circle(sea, now[s.side], MINE[s.holder.n]);
    if (this.phase === 'play' && now.left > 0 && now.left <= FINAL) this.finale(sea);
    drawSun(sea, now.left, t, beat);
    if (this.shown) this.number(sea);
  }
  /** The second that is left, faint and huge. It breaks up as it goes by. */
  private finale(sea: Sea): void {
    const n = Math.ceil(this.now.left), gone = clamp((n - this.now.left - .45) / .55), { w, h, px } = glyph(n, FINALE.tall), x0 = FINALE.x - (w >> 1), y0 = FINALE.y - (h >> 1), rim = sign(P.red[4]), fill = sign(P.red[3]);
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
    const { w, h, px } = glyph(mark === null || ahead ? count : mark, COUNT.tall), x0 = COUNT.x - (w >> 1) + sway, y0 = COUNT.y - (h >> 1) - Math.round(bump * 3), top = lerp(h - 4, 3, this.level), gold = !first && ahead;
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
        if (on(i, j)) sea.under(COUNT.x - 13 + i, y0 - 19 + j, sign(rim), 6);
        else if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1)) sea.under(COUNT.x - 13 + i, y0 - 19 + j, LINE, 6);
      }
    }
    if (!gold) return;
    // Ahead: it wears the crown, dropped on it as it passes.
    const drop = Math.round((1 - smooth((t - this.beatAt) / .3)) * 26);
    for (let j = -1; j <= 12; j++) for (let i = -1; i <= 26; i++) {
      const on = CROWN[j >> 1]?.[i >> 1] === '#', by = !on && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => CROWN[j + b >> 1]?.[i + a >> 1] === '#');
      if (on || by) sea.under(COUNT.x - 13 + i, y0 - 9 - drop + j, on ? sign(crownAt(i >> 1, j >> 1)) : LINE, 6);
    }
  }
  /** On top of it all. */
  over(sea: Sea): void {
    const { now, t } = this;
    for (const s of [...this.streaks, ...this.lost]) {
      // Not out of the number yet.
      if (s.born > t) continue;
      const out = this.lost.includes(s), k = clamp((t - s.born) / .55), u = out ? 1 - k : k, e = u * u * (2 - u), x = lerp(s.x, COUNT.x, e), y = lerp(s.y, COUNT.y, e) - Math.sin(e * Math.PI) * 26, face = COUNT.x < s.x !== out ? -1 : 1;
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
