import './round.css';
import { controller, keyboard, tick as done } from './devices';
import { BITE, TURN, type Ending } from './duel';
import { shining } from './glow';
import { clamp, hash, lerp, smooth, TAU } from './grid';
import { Jaw } from './jaw';
import { ink, lit, type Color } from './kit';
import { lettering } from './lettering';
import { COLOURS } from './lobby';
import type { Hammerhead, Painter } from './painter';
import { P } from './palette';
import pill from './pill-on.svg?raw';
import { picture, prompt, shaking, shakingName, type Brand } from './prompts';
import { SHARK, hammerhead } from './shark-above';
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
export interface Holder { readonly n: 1 | 2; readonly kind: 'left' | 'right' | 'pad'; readonly brand: Brand }
/** `air`: its bubbles, with parts of one, out of `most`. `ripe`: how near they are to being of any use, 0 to 1. */
export interface Body { x: number; y: number; heading: number; length: number; air: number; most: number; ripe: number }
/** `jaws`: how far they are open, 0 to 1. `left`: seconds of `TURN`. `food`: the mouth of each fish that would give the hunter a bubble. */
export interface Now { fish: Body; hunter: Body; aiming?: Holder; jaws: number; left: number; eaten: number; food: readonly { x: number; y: number }[] }
/** How a sign gets into the picture, a pixel at a time: in the water under whatever swims, or on top of it all. */
export interface Sea { under(x: number, y: number, c: Color, deep: number): void; over(x: number, y: number, c: Color): void }
/** Where a spot of the sea is on the page, and how many of the page's pixels an art pixel of the sea is. */
export interface Page { at(x: number, y: number): readonly [number, number]; readonly scale: number; readonly u: number; readonly w: number; readonly h: number }

/** The two signs, in the dark bay where nothing grows. All of both is in view in the smallest window: x 928 to 1472, y 1015 to 1315. */
const SUN = { x: 1096, y: 1269, r: 33 }, COUNT = { x: 1188, y: 1270, tall: 58 };
/** How high the number is that ends a turn, how high one of two digits is on the moon, and half that moon. */
const BIG = 84, SNUG = 62, MOON = 82;
/** Seconds the sun takes to go down on a win: as long as the last fish takes to reach the number, and the crown to land on it. */
export const SETS = .95;
/** Seconds of the turn that are counted out loud. */
const LAST = 10;
/** The light turns only in the last third of a turn, so that dusk itself is the warning. */
export const hourAt = (left: number): number => { const u = 1 - clamp(left / TURN); return u < .62 ? lerp(15, 17.9, u / .62) : lerp(17.9, 21.8, (u - .62) / .38); };
/** Between two turns the night goes by, `k` of it from 0 to 1, from the hour the turn ended at. Never back: it is the next day. */
export const nextDay = (from: number, k: number): number => (k >= 1 ? 15 : lerp(from, 39, smooth(k)));
const MINE = { 1: ink(COLOURS[1]), 2: ink(COLOURS[2]) } as const;
const LINE = P.sea[8], GOLD = P.gold[3];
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
const JAWS = ['.#############.', '###############', '#.#.#.#.#.#.#.#', '#.#...#.#...#.#', '#.............#', '#...#.....#...#', '#.#.#.#.#.#.#.#', '###############', '.#############.'];
const AGAIN = ['....#####..#.', '..#########.#', '.###.....####', '.##.....#####', '##...........', '##...........', '##.........##', '.##.......##.', '.###.....###.', '..#########..', '....#####....'];
const SPEAKER = ['....##.......', '...###....#..', '..####..#..#.', '######..#..##', '######..#..##', '######..#..##', '..####..#..#.', '...###....#..', '....##.......'], HUSHED = ['....##.......', '...###.......', '..####.#...#.', '######..#.#..', '######...#...', '######..#.#..', '..####.#...#.', '...###.......', '....##.......'];
const ON = ['##.......', '####.....', '######...', '########.', '#########', '########.', '######...', '####.....', '##.......'];
/** Such a map drawn with a line round it: `at` gives the colour of each of its pixels. */
const mapped = (rows: readonly string[], name: string, at: (x: number, y: number) => Color): HTMLCanvasElement => {
  const on = (x: number, y: number) => rows[y]?.[x] === '#';
  return picture(rows[0].length + 2, rows.length + 2, name, (x, y) => {
    if (on(x - 1, y - 1)) return at(x - 1, y - 1);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (on(x - 1 + i, y - 1 + j)) return LINE;
    return 0;
  });
};
const crownAt = (x: number, y: number): Color => (y === 5 ? P.gold[2] : y === 4 && x % 3 === 0 ? P.red[3] : x % 6 < 2 ? P.gold[4] : GOLD);
const crown = () => mapped(CROWN, '', crownAt);
const plain = (rows: readonly string[], name: string) => mapped(rows, name, () => P.foam[2]);
/** A bite seen from the side: teeth over and under. */
const bite = () => mapped(JAWS, 'Bite', (_, y) => (y < 2 || y > 6 ? P.pink[2] : P.birch[4]));
/** A row of the fish somebody ate, those from `gold` on in gold. They crowd up when there are many. */
function row(n: number, pitch: number, face: Color, gold = n): HTMLCanvasElement {
  const on = (x: number, y: number) => FRY[y]?.[x] === '#';
  return picture(Math.max(1, (n - 1) * pitch + 15), 9, '', (x, y) => {
    for (let k = Math.min(n - 1, Math.floor(x / pitch)); k >= 0 && x - k * pitch < 15; k--) {
      const i = x - k * pitch - 1, j = y - 1;
      if (on(i, j)) return i === 9 && j === 2 ? LINE : !on(i, j + 1) ? (k >= gold ? P.gold[2] : P.foam[0]) : k >= gold ? P.gold[4] : face;
      if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1)) return LINE;
    }
    return 0;
  });
}
/** The moon: night has come, and the fish is still there. */
const moon = () => picture(MOON * 2 + 1, MOON * 2 + 1, '', (x, y) => {
  const i = x - MOON, j = y - MOON, d = Math.hypot(i, j), sea = (cx: number, cy: number, r: number) => Math.hypot(i - cx * MOON, j - cy * MOON) < r * MOON + Math.sin(x * .7) * .6;
  if (d > MOON) return 0;
  if (d > MOON - 2) return LINE;
  return Math.hypot(i + 6, j + 6) > MOON - 1 ? P.birch[2] : sea(-.5, -.52, .18) || sea(.56, .42, .2) || sea(.46, -.64, .1) || sea(-.56, .5, .12) ? P.cream[3] : P.birch[4];
});

const el = (className: string, ...inside: (Node | string)[]): HTMLElement => { const e = document.createElement('div'); e.className = className; e.append(...inside); return e; };
const cap = (code: string, face: Node | string) => { const k = document.createElement('kbd'); k.dataset.key = code; k.append(face); return k; };
/** An arrow as it stands on its key. */
function arrow(way: 'Up' | 'Down' | 'Left' | 'Right'): HTMLElement {
  const flat = way === 'Left' || way === 'Right';
  const face = picture(7, 11, way, (x, y) => {
    const a = flat ? x : y - 2, i = way === 'Left' || way === 'Up' ? a : 6 - a, j = Math.abs(flat ? y - 5 : x - 3);
    return i < 0 || i > 6 ? 0 : j <= Math.min(i, 3) && i <= 3 || (i > 3 && j <= 1) ? LINE : 0;
  });
  const k = cap(`Arrow${way}`, face);
  k.style.lineHeight = '0';
  return k;
}
const device = (h: Holder) => (h.kind === 'pad' ? controller(h.brand) : keyboard(h.kind));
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
const tag = (n: 1 | 2) => { const t = el('tag', `P${n}`); t.style.setProperty('--mine', COLOURS[n]); return t; };
/** What a player holds in a pill of their colour, as on the joining screen. */
function token(h: Holder): HTMLElement {
  const t = el('token', el('holds', device(h)), tag(h.n), el('yes', done()));
  t.style.setProperty('--mine', COLOURS[h.n]);
  t.style.setProperty('--pill', `url("data:image/svg+xml,${encodeURIComponent(pill.replaceAll('#ffbe70', COLOURS[h.n]))}")`);
  return t;
}

/* ------------------------------------------------------------------ in the water */

const RIM = lit(P.foam[2]), FILL = lit(P.sea[2]), EDGE = lit(LINE), LOW = lit(ink('#8fa6dc'));
/** Seconds a bubble takes from a meal to its place. */
const FLIES = .4;
/** One animal's dashes as bubbles in its wake (breath.ts), rimmed in its player's colour. */
class Wake {
  private at: { x: number; y: number; full: boolean; burst: number }[] = [];
  private rested = 0;
  private shaken = 0;
  /** Bubbles on their way here from a meal, and the air there was before each. */
  private coming: { x: number; y: number; age: number; was: number }[] = [];
  rim: Color = RIM;
  /** Pressed with none left. */
  shake(): void { this.shaken = .35; }
  wake(): void { this.rested = 0; this.coming = []; }
  /** One comes over from (x, y). It fills its place only once it is there. */
  fetch(x: number, y: number, was: number): void { if (!still.matches) this.coming.push({ x, y, age: 0, was }); }
  private airOf(b: Body): number { return Math.min(b.air, ...this.coming.map(c => c.was)); }
  tick(dt: number, b: Body): void {
    const fresh = this.at.length !== b.most, n = b.most;
    if (fresh) this.at = Array.from({ length: n }, () => ({ x: b.x, y: b.y, full: true, burst: 0 }));
    this.shaken = Math.max(0, this.shaken - dt);
    for (const c of this.coming) c.age += dt / FLIES;
    this.coming = this.coming.filter(c => c.age < 1);
    const has = this.airOf(b);
    this.rested = has < n || b.ripe < 1 || this.shaken ? 0 : this.rested + dt;
    const away = 13 + b.length * .52;
    this.at.forEach((o, i) => {
      const a = b.heading + Math.PI + (i - (n - 1) / 2) * Math.min(.5, 13 / away), near = fresh ? 1 : 1 - Math.exp(-dt * (13 - i * 1.5)), full = has >= i + 1;
      o.x = lerp(o.x, b.x + Math.cos(a) * away, near); o.y = lerp(o.y, b.y + Math.sin(a) * away, near);
      o.burst = o.full && !full ? .28 : Math.max(0, o.burst - dt);
      o.full = full;
    });
  }
  draw(sea: Sea, b: Body): void {
    const shrink = clamp((1.4 - this.rested) / .3), off = this.shaken && !still.matches ? Math.sin(this.shaken * 55) * 2 : 0;
    if (!shrink) return;
    const has = this.airOf(b);
    this.at.forEach(({ x, y, burst }, i) => {
      const r = 4 * shrink, air = clamp(has - i), ready = air === 1 && b.ripe === 1;
      if (burst > 0) ring(sea, x, y, r + 1 + (1 - burst / .28) * 5, 1, this.rim);
      if (!ready && burst <= 0) ring(sea, x + off, y, r, 6, this.shaken ? RIM : LOW);
      if (air <= 0) return;
      // One that can't be used yet is still swelling, like one that is filling.
      bubble(sea, x + off, y, ready ? r : Math.max(1, Math.round(r * (air < 1 ? air : lerp(.5, .8, b.ripe)))), ready ? this.rim : LOW);
    });
    for (const { x, y, age, was } of this.coming) {
      const to = this.at[Math.min(b.most - 1, Math.floor(was))], k = smooth(age);
      bubble(sea, lerp(x, to.x, k), lerp(y, to.y, k) - Math.sin(k * Math.PI) * 10, 3, this.rim);
    }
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
const LONG = 25;
function jawAt(p: number, q: number): Color {
  if (p < 0 || p > LONG) return 0;
  const u = p / LONG, mid = 4.5 * Math.sin(Math.PI * Math.min(1, u * 1.05)), half = 3 * (1 - u * .55);
  if (Math.abs(q - mid) <= half) return q > mid + half - 1.6 ? P.pink[1] : P.pink[2];
  // Teeth stand on the inner side.
  const inner = mid - half, tooth = p / 5, deep = 5.5 * (1 - Math.abs(tooth - Math.floor(tooth) - .5) * 2);
  return p > 3 && q < inner && q > inner - deep ? P.birch[4] : 0;
}
function drawJaws(sea: Sea, b: Body, open: number, shake: number): void {
  if (open <= .02) return;
  const c = Math.cos(b.heading), s = Math.sin(b.heading), nose = b.length * .42, wide = .1 + open * .72 + shake, cos = Math.cos(wide), sin = Math.sin(wide), R = LONG + 16;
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

/**
 * A line of light round the hammerhead after dark, as living things that swim stir up: its back is as dark as the water,
 * and without it only its bubbles would show. `night` is 0 to 1; it comes on in specks. For cast.ts, right after `drawHammerhead`.
 */
export function hammerheadRim(v: Painter, { x, y, h, beat, bend, deep }: Hammerhead, night: number): void {
  const { long, reach, squash } = SHARK, by = clamp((night - .25) / .5);
  if (!by || !v.sees(x, y, reach + 2)) return;
  const cos = Math.cos(h), sin = Math.sin(h), side = reach * 2 + 3, on = new Uint8Array(side * side), X = Math.round(x), Y = Math.round(y);
  for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
    // As the painters place each pixel of it.
    const py = j / squash, a = i * cos + py * sin, u = a / long, w = clamp((.55 - u) / 1.9);
    if (a <= long + 1 && a >= -long - 12 && hammerhead(a, -i * sin + py * cos - Math.sin(beat + u * 2.5) * w * w * 9 + bend * (u - .3) ** 2 * 7, 1)) on[(j + reach + 1) * side + i + reach + 1] = 1;
  }
  for (let k = side; k < side * (side - 1); k++) if (!on[k] && (on[k - 1] || on[k + 1] || on[k - side] || on[k + side])) {
    const i = k % side - reach - 1, j = Math.floor(k / side) - reach - 1;
    if (hash(i, j) < by) v.under(X + i, Y + j, shining(STIRRED, 1), deep);
  }
}
const STIRRED = ink('#7fd4e6');

/** A sign shines by itself once it is dark. */
const sign = (c: Color) => shining(c, 1);
const DAY = [P.gold[5], P.gold[4], ink('#ffc95c')] as const, DUSK = [ink('#ffb066'), ink('#ff8a50'), ink('#f56a4c')] as const;
const mix = (a: Color, b: Color, t: number): Color => [0, 8, 16].reduce((out, s) => out | Math.round(lerp(a >> s & 255, b >> s & 255, t)) << s, 255 << 24) >>> 0;

/** The teeth marks in a bitten sun: how wide each is and how deep. And when what is left of it falls to the water, in seconds after the bite: once the jaws are out of its way and it has been seen to hang. */
const NICK = { wide: 11, deep: 8 }, DROPS = .95, FALLS = .3;
/** Where the jaws went through the sun, in pixels under its middle, and how far what is left has still to fall. */
interface Cut { at: number; up: number }
/** Time: the sun on the water, set by dusk. Where it has been stays as a dotted line, so what is left of it can be told. The line is whole in the last seconds. */
function drawSun(sea: Sea, left: number, t: number, beat: number, cut: Cut | null): void {
  const { x, y, r } = SUN, gone = 1 - clamp(left / TURN), foot = y + r, low = smooth((gone - .55) / .35), last = left < LAST && left > 0, big = r + (beat > 0 ? Math.round(beat * 2) : 0);
  for (let k = 0; k < 240; k++) if (last || k % 12 < 6) for (const o of [0, 1]) sea.under(x + Math.round(Math.cos(k / 240 * TAU) * (r - o)), y + Math.round(Math.sin(k / 240 * TAU) * (r - o)), sign(last ? DUSK[1] : P.sea[1]), 6);
  for (let j = -big; j <= big; j++) {
    const at = y + j + gone * r * 2 - (cut?.up ?? 0), half = Math.sqrt(big * big - j * j), py = Math.round(at);
    if (at > foot) break;
    // Broken by the waves in its lower half, as a low sun is.
    const down = (py - y) / r, gap = down > -.1 && (py + Math.floor(t * 2.5)) % 6 === 0, sway = Math.round(Math.sin(py * .8 + t * 2.4) * (1 + down));
    for (let i = -Math.round(half); i <= half; i++) {
      if (gap && Math.abs(i) > half * .25) continue;
      // The marks sink with it.
      if (cut && j > cut.at - NICK.deep * (1 - Math.abs((i + sway + 99) / NICK.wide % 1 - .5) * 2)) continue;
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

interface Seat { holder: Holder; side: Side; token: HTMLElement; ring: HTMLElement; x: number; y: number; from: { x: number; y: number } | null; met: boolean }
/** What a click on the page asks for. */
export type Pick = 'again' | 'back' | 'on' | 'sound' | 'feel';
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
  /** Where the last bite went through the sun, and when. */
  private cut: { at: number; t: number } | null = null;
  private beatAt = -9; private second = 99; private count = 0;
  private rings: Rolling[] = [];
  private streaks: { x: number; y: number; born: number }[] = [];
  private jawsWere = 0; private snap = 0;
  /** How big the bubbles on the hunter's food are, 0 to 1: they swell as it gets room for one. */
  private lure = 0;
  private now!: Now;
  private readonly root = el('round');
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
  private aimingFor = 0;
  /** Pressed on the page: again, back or on. */
  onpick: (what: Pick) => void = () => {};

  constructor(parent: HTMLElement) {
    this.field.append(this.pop, this.cancel);
    this.root.append(this.field, this.veil, this.jawCanvas, this.news, this.speak, this.gulpCanvas);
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
    this.speak.firstElementChild!.replaceChildren(plain(muted ? HUSHED : SPEAKER, ''));
  }

  /** How strongly controllers are felt has changed. */
  felt(): void {
    this.touch.ariaLabel = shakingName(strength());
    this.touch.firstElementChild!.replaceChildren(shaking(strength()));
  }

  /** Everything off the page. */
  clear(): void {
    this.cancel.hidden = true; this.aimingFor = 0;
    this.seats.forEach(s => { s.token.remove(); s.ring.remove(); });
    this.seats = []; this.later = []; this.rings = []; this.streaks = [];
    this.phase = 'none'; this.size = null;
    this.root.classList.remove('stopped', 'calm');
    this.veil.hidden = this.jawCanvas.hidden = this.news.hidden = this.pop.hidden = true;
    this.news.className = 'news'; this.news.replaceChildren();
    for (const c of this.root.querySelectorAll('.jaw.half, .flying')) c.remove();
    this.level = 1; this.bump = 0; this.shown = true; this.mark = null; this.beatAt = -9; this.second = 99; this.jawsWere = this.snap = 0; this.cut = null;
  }
  private after(s: number, what: () => void): void { this.later.push({ at: this.t + s, do: what }); }

  /**
   * A turn opens: each player's pill lies by the animal they steer, with their own keys round it. `swapped`: they come over
   * from the other animal first. `mark` is the count to beat, and whose it was.
   */
  meet(fish: Holder, hunter: Holder, swapped = false, mark: { n: number; of: 1 | 2 } | null = null): void {
    this.phase = 'meet'; this.met = this.t; this.cut = null;
    this.mark = mark?.n ?? null; this.markOf = mark?.of ?? 1;
    if (!mark) this.level = 1;
    this.seats.forEach(s => { s.token.remove(); s.ring.remove(); });
    this.seats = ([['fish', fish], ['hunter', hunter]] as const).map(([side, holder]) => {
      const s: Seat = { holder, side, token: token(holder), ring: this.ringOf(holder, side), x: 0, y: 0, from: null, met: false };
      if (swapped) s.from = { x: NaN, y: NaN };
      this.field.append(s.token, s.ring);
      this.wakes[side].rim = lit(MINE[holder.n]);
      return s;
    });
  }
  private ringOf(h: Holder, side: Side): HTMLElement {
    const ways = h.kind === 'pad' ? [prompt('stick')] : h.kind === 'left' ? [cap('KeyW', 'W'), cap('KeyA', 'A'), cap('KeyS', 'S'), cap('KeyD', 'D')] : [arrow('Up'), arrow('Left'), arrow('Down'), arrow('Right')];
    const go = el('go', goOf(h), side === 'fish' ? el('bubble') : bite());
    const keys = el(`ring ${h.kind === 'pad' ? 'stick' : 'caps'} ${side}`, ...ways, go);
    keys.role = 'img'; keys.ariaLabel = `Player ${h.n} steers the ${side === 'fish' ? 'orange fish' : 'hammerhead'}`;
    return keys;
  }
  /** That player has moved: they have found themselves, so their keys go. */
  answered(side: Side): void {
    const s = this.seats.find(s => s.side === side);
    if (!s || s.met) return;
    s.met = true;
    s.ring.classList.add('gone'); s.token.classList.add('ready');
    const b = this.now[side];
    this.ripple(b.x, b.y, lit(MINE[s.holder.n]), 70, b.length + 26, 2);
  }
  get allMet(): boolean { return this.seats.every(s => s.met); }
  /** Both have. The sun begins to set. */
  go(): void {
    this.phase = 'play';
    this.root.classList.add('calm');
    for (const s of this.seats) { s.token.classList.add('dive'); s.ring.classList.add('gone'); this.wakes[s.side].wake(); }
    this.ripple(SUN.x, SUN.y, sign(P.gold[4]), 260, 520, 2);
  }

  /** Straight into the middle of a turn, with nothing still on its way. */
  settle(): void { this.rings = []; this.count = this.now.eaten; this.level = this.mark ? clamp(this.count / this.mark) : 1; for (const s of this.seats) s.token.classList.add('gone'); }

  /* What happened (`DuelEvent`). */
  cancelled(): void {
    if (this.now.aiming) this.learnedCancel.add(cancelKey(this.now.aiming));
    this.cancel.hidden = true;
  }

  eat(x: number, y: number, count: number): void {
    this.streaks.push({ x, y, born: this.t });
    this.pop.textContent = String(count);
    this.pop.hidden = false;
    for (const a of this.pop.getAnimations()) a.cancel();
    this.pop.animate({ translate: ['0 0', `0 ${still.matches ? 0 : -12 * this.page.u}px`] }, { duration: 1000, easing: 'steps(12)', fill: 'forwards' });
    this.pop.animate({ opacity: [1, 1, 0], offset: [0, .75, 1] }, { duration: 1000, fill: 'forwards' });
  }
  /** The hunter has eaten at (x, y): its jaws snap, and the bubble is its own. Called before the next `tick`, so `now` is from before the meal. */
  meal(x: number, y: number): void { this.snap = .3; this.wakes.hunter.fetch(x, y, this.now.hunter.air); }
  tired(side: Side): void { this.wakes[side].shake(); }

  private ripple(x: number, y: number, c: Color, fast: number, reach: number, thick = 1): void { if (!still.matches) this.rings.push({ x, y, born: this.t, c, fast, reach, thick }); }

  /** Behind the shut jaws: they have bitten the sun down to `left`. As they part, what is left of it drops to the water. */
  bitten(left: number): void {
    // The count off the last fish would jump to where the next one opens.
    this.pop.hidden = true;
    this.cut = { at: SUN.r - (1 - left / TURN) * SUN.r * 2, t: this.t };
    this.after(DROPS + FALLS, () => this.ripple(SUN.x, SUN.y + SUN.r, sign(DUSK[1]), 200, 200, 2));
  }
  /** The turn is over: the jaws shut on the page, or the moon comes up, and either holds the count. A win is seen in the sea first. */
  end(how: Ending, of: 1 | 2, count: number): void {
    this.phase = 'over';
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
    this.news.replaceChildren(tag(of), won ? el('sum', n, el('crown', crown())) : n);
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

  /** The match is over. Both rows of fish run out together, and whoever has more goes on. */
  result(counts: Readonly<Record<1 | 2, number>>, holders: readonly Holder[]): void {
    this.phase = 'over';
    this.shown = false;
    this.lift(false);
    this.veil.hidden = this.news.hidden = false;
    this.veil.classList.remove('lift');
    this.root.classList.remove('calm');
    const both = ([1, 2] as const).map(n => counts[n]), least = Math.min(...both), most = Math.max(...both), won = both[0] === both[1] ? 0 : both[0] > both[1] ? 1 : 2;
    // Lines of ten under each other, so that a big catch can be compared at a glance too.
    const per = Math.max(10, Math.ceil(most / 5)), pitch = Math.min(17, Math.floor(123 / (clamp(most, 2, per) - 1))), step = Math.min(.16, 1.8 / Math.max(1, most));
    const rows = ([1, 2] as const).map(n => {
      const c = counts[n], gold = won === n ? least : c, lines = Array.from({ length: Math.ceil(c / per) }, (_, i) => el('fry', row(Math.min(per, c - i * per), pitch, MINE[n], gold - i * per))), number = el('sum', numeral(0, 30)), line = el('line', tag(n), el('catch', ...lines), number);
      for (let k = 0; k <= c; k++) this.after(.15 + k * step, () => { if (k) lines[Math.floor((k - 1) / per)].style.width = `calc(${(k - 1) % per * pitch + 15} * var(--u))`; number.replaceChildren(numeral(k, 30, won === n && k > least ? P.gold[4] : undefined, won === n && k > least ? P.gold[2] : undefined)); });
      if (won === n) this.after(.35 + most * step, () => { number.append(el('crown', crown())); line.classList.add('won'); });
      else if (won) this.after(.35 + most * step, () => line.classList.add('lost'));
      return line;
    });
    const last = el('picks', this.pick('again', plain(AGAIN, ''), holders.map(goOf)), this.pick('back', prompt('back'), holders.map(backOf)));
    this.news.className = `news result ${won ? '' : 'draw'}`;
    this.grow(228, 150);
    this.news.replaceChildren(rows[0], ...(won ? [] : [el('same', mapped(['############', '############', '............', '............', '############', '############'], 'A draw', () => P.foam[2]))]), rows[1], last);
    last.classList.add('wait');
    this.after(.6 + most * step, () => last.classList.remove('wait'));
  }
  /** What is read from the sofa is as large as the page has room for, up to three times, each art pixel still a whole number of the screen's. */
  private grow(wide: number, high: number): void {
    this.size = [wide, high];
    const { w, h, u } = this.page, dpr = devicePixelRatio || 1;
    this.news.style.setProperty('--u', `${clamp(Math.floor(Math.min(w / wide, h / high) * dpr) / dpr, u, u * 3)}px`);
  }
  private pick(what: Pick, face: HTMLElement, keys: readonly HTMLElement[]): HTMLButtonElement {
    const b = document.createElement('button');
    b.ariaLabel = { again: 'Play again', back: 'Back to the start', on: 'Keep swimming', sound: 'Sound off', feel: '' }[what];
    b.type = 'button'; b.tabIndex = -1;
    b.className = what;
    b.append(face, ...keys);
    b.onclick = () => this.onpick(what);
    return b;
  }

  /** Paused: a ring lies round each animal again. With `lost`, a player's controller is gone, and any of `free` could take its place. */
  pause(holders: Readonly<Record<Side, Holder>>, lost?: Holder, free: readonly Holder[] = []): void {
    this.cancel.hidden = true; this.aimingFor = 0;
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
    const on = new Map((['fish', 'hunter'] as const).map(s => (holders[s].kind === 'pad' ? ['pad', prompt('start', holders[s].brand)] : ['keys', cap('KeyP', 'P')]) as [string, HTMLElement]));
    this.touch.replaceChildren(el('shakes'), ...pads.map(b => prompt('north', b)));
    this.felt();
    this.news.replaceChildren(bars, el('picks', this.pick('on', plain(ON, ''), [...on.values()]), ...(pads.length ? [this.touch] : []), this.pick('back', prompt('back'), [holders.hunter, holders.fish].sort((a, b) => a.n - b.n).map(backOf))));
  }

  /** On again, from where it was. */
  resume(): void {
    this.root.classList.remove('stopped');
    this.veil.hidden = this.news.hidden = true;
    this.size = null;
    this.root.classList.toggle('calm', this.phase === 'play');
  }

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
      if (this.mark !== null && this.count === this.mark + 1) { this.beatAt = t; this.ripple(COUNT.x, COUNT.y, sign(P.gold[4]), 240, 460, 3); this.ripple(COUNT.x, COUNT.y, sign(P.foam[2]), 180, 300, 2); }
    }
    if (!this.streaks.length) this.count = now.eaten;
    this.bump = Math.max(0, this.bump - dt * 4);
    const full = this.mark === null || this.count > this.mark ? 1 : this.mark ? this.count / this.mark : 1;
    this.level += clamp(full - this.level, -dt * 1.6, dt * 1.6);
    // The last seconds go out over the whole sea, so nobody has to look away from their animal.
    const second = Math.ceil(now.left);
    if (this.phase === 'play' && second < this.second && second < LAST && now.left > 0) this.ripple(SUN.x, SUN.y, sign(second <= 5 ? P.red[4] : P.gold[4]), 330, 480, second <= 5 ? 3 : 1);
    this.second = second;
    this.snap = this.jawsWere > .5 && now.jaws < .5 ? .3 : Math.max(0, this.snap - dt);
    this.jawsWere = now.jaws;
    this.lure = now.food.length ? clamp(this.lure + (still.matches ? 1 : dt * 5)) : 0;
    this.place(dt);
  }

  private place(dt: number): void {
    const { page: { at, u, w, h, scale }, now, t } = this, since = t - this.met;
    // Skip taps. Show the hunter's own button until they have cancelled once.
    const holder = now.aiming;
    this.aimingFor = holder && this.phase === 'play' && !this.learnedCancel.has(cancelKey(holder)) ? this.aimingFor + dt : 0;
    if (holder && this.aimingFor >= .25) {
      if (this.cancel.hidden) {
        this.cancel.replaceChildren(cancelButton(holder), cancelMark());
        this.cancel.hidden = false;
      }
      const [x, y] = at(now.hunter.x, now.hunter.y), gap = now.hunter.length * .5 * scale + 12 * u;
      const below = y < gap + 10 * u || (y + gap + 10 * u < h && Math.sin(now.hunter.heading) < -.5);
      this.cancel.style.transform = `translate(${Math.round(clamp(x, 20 * u, w - 20 * u))}px, ${Math.round(y + (below ? gap : -gap))}px)`;
    } else this.cancel.hidden = true;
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
      const [px, py] = at(x, y), [bx, by] = at(b.x, b.y), snap = (v: number) => Math.round(v / u) * u;
      // The keys lie round the animal. With an edge of the page too near for that they lie together beside it, as they do on the keyboard.
      const out = b.length * .5 * scale + 10.5 * u, off = b.length * .25 * scale + 9 * u, pad = s.holder.kind === 'pad', key = (pad ? 38 : 19) * u, tall = pad ? 0 : off + 19 * u;
      const beside = bx < out + key || bx > w - out - key || by < tall || by > h - tall, left = bx > w / 2;
      s.ring.classList.toggle('beside', beside); s.ring.classList.toggle('left', beside && left);
      s.ring.style.setProperty('--out', `${snap(out)}px`); s.ring.style.setProperty('--off', `${snap(off)}px`);
      // The pill lies over the keys, or under them where there is no room above. Nothing leaves the page.
      const bare = s.ring.classList.contains('gone') || pad, over = (bare ? 26 * u + off : beside ? 50 * u : off + 44 * u) / u, below = py - (over + 32) * u < 0, ty = clamp(py + (below ? over + 14 : -over) * u, 34 * u, h - 22 * u), tx = clamp(px, 46 * u, w - 46 * u);
      s.token.style.transform = `translate(${snap(tx)}px, ${snap(ty)}px)`;
      s.token.style.setProperty('--dive', `${snap(px - tx)}px ${snap(py - ty)}px`);
      s.ring.style.transform = beside ? `translate(${snap(bx + (left ? -out : out))}px, ${snap(clamp(by, 30 * u, h - 30 * u))}px)` : `translate(${snap(bx)}px, ${snap(by)}px)`;
    }
    const [x, y] = at(now.fish.x, now.fish.y - 24);
    this.pop.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  /** In the water, before anything that swims. */
  under(sea: Sea): void {
    const { now, t } = this, beat = this.phase === 'play' && now.left < LAST ? clamp(1 - (Math.ceil(now.left) - now.left) * 2.5) : 0;
    for (const r of this.rings) this.wave(sea, r);
    const stopped = this.root.classList.contains('stopped');
    if (this.phase === 'meet' || stopped) for (const s of this.seats) if (stopped || (!s.met && !s.from)) this.circle(sea, now[s.side], MINE[s.holder.n]);
    const { cut } = this, fallen = !cut || still.matches ? 1 : clamp((t - cut.t - DROPS) / FALLS) ** 2;
    drawSun(sea, now.left, t, beat, cut && { at: cut.at, up: (1 - fallen) * BITE / TURN * SUN.r * 2 });
    if (this.shown) this.number(sea);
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
  /** The count. While there is one to beat, that is the number, hollow, and it fills. */
  private number(sea: Sea): void {
    const { t, mark, count, bump } = this, ahead = mark === null || count > mark, first = mark === null;
    const { w, h, px } = glyph(ahead ? count : mark, COUNT.tall), x0 = COUNT.x - (w >> 1), y0 = COUNT.y - (h >> 1) - Math.round(bump * 3), top = lerp(h - 4, 3, this.level), gold = !first && ahead;
    const rim = MINE[this.markOf];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = px[j * w + i];
      if (!p) continue;
      const surf = top + Math.sin(i * .22 + t * 3) * 1.6, wet = ahead || j >= surf;
      const c = p === Ink.Line ? LINE : wet ? (!ahead && j < surf + 2 ? P.foam[2] : gold ? (p === Ink.Rim ? P.gold[4] : GOLD) : p === Ink.Rim ? P.foam[2] : ahead ? P.foam[2] : P.foam[1]) : p === Ink.Rim ? rim : P.sea[7];
      sea.under(x0 + i, y0 + j, p === Ink.Line || (!wet && p === Ink.In) ? c : sign(c), 6);
    }
    if (!ahead) for (let j = -1; j <= 18; j++) for (let i = -1; i <= 26; i++) {
      const on = (a: number, b: number) => (a < 0 || b < 0 ? false : (a < 14 ? LETTER_P : this.markOf === 1 ? ONE_ : TWO_)[b >> 1]?.[a < 14 ? a >> 1 : a - 14 >> 1] === '#');
      // Whose it was.
      if (on(i, j)) sea.under(COUNT.x - 13 + i, y0 - 19 + j, sign(rim), 6);
      else if (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1)) sea.under(COUNT.x - 13 + i, y0 - 19 + j, LINE, 6);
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
    for (const s of this.streaks) {
      const k = (t - s.born) / .55, e = k * k * (2 - k), x = lerp(s.x, COUNT.x, e), y = lerp(s.y, COUNT.y, e) - Math.sin(e * Math.PI) * 26, face = COUNT.x < s.x ? -1 : 1;
      for (let j = -1; j <= 7; j++) for (let i = -1; i <= 13; i++) {
        const on = (a: number, b: number) => FRY[b]?.[a] === '#';
        if (on(i, j)) sea.over(x + (i - 6) * face, y + j - 3, lit(i === 9 && j === 2 ? LINE : P.foam[2]));
        else if (on(i + 1, j) || on(i - 1, j) || on(i, j + 1) || on(i, j - 1)) sea.over(x + (i - 6) * face, y + j - 3, EDGE);
      }
    }
    if (this.phase !== 'play') return;
    // The hunter's own bubbles, on whatever would give it one.
    if (this.lure) for (const { x, y } of now.food) bubble(sea, x, y, Math.round(3 * this.lure), this.wakes.hunter.rim);
    this.wakes.fish.draw(sea, now.fish); this.wakes.hunter.draw(sea, now.hunter);
    drawJaws(sea, now.hunter, now.jaws, now.jaws > .9 && !still.matches ? Math.sin(t * 60) * .04 : 0);
    if (this.snap > 0) { const b = now.hunter, d = b.length * .5 + 10; ring(sea, b.x + Math.cos(b.heading) * d, b.y + Math.sin(b.heading) * d, 4 + (.3 - this.snap) * 30, 5, RIM); }
  }
}
