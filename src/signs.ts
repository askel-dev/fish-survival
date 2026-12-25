import type { BotLevel } from './bot';
import { controller, keyboard, robot, signalBadge, tick as done } from './devices';
import { clamp } from './grid';
import { ink, type Color } from './kit';
import { COLOURS, pillOf } from './lobby';
import { P } from './palette';
import { mapped, picture, prompt, type Brand } from './prompts';

/*
 * The signs a match for two is told in: big numbers, a crown, and each player's name and buttons. round.ts lays them by
 * the animals, and rivalry.ts on the board between two matches.
 */

/** Who steers: which player, and what they hold. */
export interface Holder { readonly n: 1 | 2; readonly kind: 'left' | 'right' | 'pad' | 'bot'; readonly brand: Brand; readonly remote?: boolean; readonly botLevel?: BotLevel }
/** The line round everything, the crown's gold, and half the width of the moon. */
export const LINE = P.sea[8], GOLD = P.gold[3], MOON = 82;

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
export const enum Ink { None, Line, Rim, In }
interface Glyph { w: number; h: number; px: Uint8Array }
const glyphs = new Map<string, Glyph>();
export function glyph(n: number, tall: number): Glyph {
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
export function numeral(n: number, tall: number, face: Color = P.foam[2], low: Color = P.foam[0], line: Color = LINE): HTMLCanvasElement {
  const { w, h, px } = glyph(n, tall), at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : px[y * w + x]);
  const el = picture(w, h, String(n), (x, y) => { const p = at(x, y); return p === Ink.None ? 0 : p === Ink.Line ? line : at(x, y + 2) < Ink.Rim || at(x + 1, y + 1) < Ink.Rim ? low : face; });
  el.className = 'numeral';
  return el;
}

export const CROWN = ['#.....#.....#', '##...###...##', '###.#####.###', '#############', '#############', '#############'], FRY = ['.....###.....', '##.#######...', '############.', '.############', '############.', '##.#######...', '.....###.....'];
/** P, 1 and 2 of Nibblet Line, for the sea. */
const LETTER_P = ['......', '#####.', '##..##', '##..##', '##..##', '#####.', '##....', '##....', '##....'], ONE_ = ['.....', '..##.', '.###.', '####.', '..##.', '..##.', '..##.', '..##.', '#####'], TWO_ = ['......', '.####.', '##..##', '....##', '..###.', '.##...', '##....', '##...#', '######'];
export const MARKS = {
  1: LETTER_P.map((row, i) => row + '.' + ONE_[i]),
  2: LETTER_P.map((row, i) => row + '.' + TWO_[i]),
  bot: ['.....###.....', '......#......', '..#########..', '.###########.', '##.........##', '##..#...#..##', '##..#...#..##', '.###########.', '..#########..'],
};
const JAWS = ['.#############.', '###############', '#.#.#.#.#.#.#.#', '#.#...#.#...#.#', '#.............#', '#...#.....#...#', '#.#.#.#.#.#.#.#', '###############', '.#############.'];
export const AGAIN = ['....#####..#.', '..#########.#', '.###.....####', '.##.....#####', '##...........', '##...........', '##.........##', '.##.......##.', '.###.....###.', '..#########..', '....#####....'];
export const ON = ['##.......', '####.....', '######...', '########.', '#########', '########.', '######...', '####.....', '##.......'];
export const crownAt = (x: number, y: number): Color => (y === 5 ? P.gold[2] : y === 4 && x % 3 === 0 ? P.red[3] : x % 6 < 2 ? P.gold[4] : GOLD);
export const crown = () => mapped(CROWN, '', crownAt);
export const plain = (rows: readonly string[], name: string) => mapped(rows, name, () => P.foam[2]);
/** How far the jaws in the picture stand apart, for the orange fish to fit between them. */
const GAPE = 5;
export const PREY = ink('#fd7d2b');
/** What the hunter's button is for: a bite seen from the side, teeth over and under, and the fish between them. */
export const bite = () => picture(17, 16, 'Bite the orange fish', (x, y) => {
  const jaw = (i: number, j: number) => (j < 4 || j > 4 + GAPE) && JAWS[j < 4 ? j : j - GAPE]?.[i] === '#', fry = (i: number, j: number) => FRY[j - 3]?.[13 - i] === '#', i = x - 1, j = y - 1;
  if (jaw(i, j)) return j < 2 || j > 6 + GAPE ? P.pink[2] : P.birch[4];
  if (fry(i, j)) return i === 4 && j === 5 ? LINE : PREY;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => jaw(i + a, j + b) || fry(i + a, j + b)) ? LINE : 0;
});
/** The moon: night has come, and the fish is still there. */
export const moon = () => picture(MOON * 2 + 1, MOON * 2 + 1, '', (x, y) => {
  const i = x - MOON, j = y - MOON, d = Math.hypot(i, j), sea = (cx: number, cy: number, r: number) => Math.hypot(i - cx * MOON, j - cy * MOON) < r * MOON + Math.sin(x * .7) * .6;
  if (d > MOON) return 0;
  if (d > MOON - 2) return LINE;
  return Math.hypot(i + 6, j + 6) > MOON - 1 ? P.birch[2] : sea(-.5, -.52, .18) || sea(.56, .42, .2) || sea(.46, -.64, .1) || sea(-.56, .5, .12) ? P.cream[3] : P.birch[4];
});

export const el = (className: string, ...inside: (Node | string)[]): HTMLElement => { const e = document.createElement('div'); e.className = className; e.append(...inside); return e; };
export const cap = (code: string, face: Node | string) => { const k = document.createElement('kbd'); k.dataset.key = code; k.append(face); return k; };
export const device = (h: Holder) => (h.kind === 'bot' ? robot(h.botLevel) : h.kind === 'pad' ? controller(h.brand) : keyboard(h.kind));
export const goOf = (h: Holder): HTMLElement => (h.kind === 'pad' ? prompt('south', h.brand) : h.kind === 'left' ? cap('Space', 'Space') : Object.assign(cap('ShiftRight', 'Shift'), { ariaLabel: 'Right Shift' }));
export const backOf = (h: Holder): HTMLElement => (h.kind === 'pad' ? prompt('east', h.brand) : h.kind === 'left' ? cap('KeyQ', 'Q') : cap('KeyU', 'U'));
export const cancelKey = (h: Holder) => `${h.n}-${h.kind}-${h.brand}`;
const shoulder = (name: string, label: string): HTMLElement => { const button = el('shoulder', name); button.role = 'img'; button.ariaLabel = label; return button; };
export const cancelButton = (h: Holder): HTMLElement => (h.kind === 'pad' ? shoulder({ xbox: 'LT', playstation: 'L2', nintendo: 'ZL' }[h.brand], 'Left trigger') : backOf(h));
/** What the hunter attacks with: on a controller its trigger, which fills up as it is squeezed, or the button if that is what they hold (`pull` in round.ts). Nintendo's only goes on and off. */
export const huntOf = (h: Holder): HTMLElement => (h.kind === 'pad' && h.brand !== 'nintendo' ? el('press', shoulder(h.brand === 'xbox' ? 'RT' : 'R2', 'Right trigger'), goOf(h)) : goOf(h));
export const cancelMark = () => mapped(['##.....##', '###...###', '.###.###.', '..#####..', '...###...', '..#####..', '.###.###.', '###...###', '##.....##'], 'Cancel attack', () => P.pink[2]);
export const tag = (n: 1 | 2, bot = false) => { const t = el('tag', bot ? 'Bot' : `P${n}`); t.style.setProperty('--mine', COLOURS[n]); return t; };
/** What a player holds in a pill of their colour, as on the joining screen. */
export function token(h: Holder): HTMLElement {
  const holds = el('holds', device(h));
  if (h.remote) {
    const badge = signalBadge();
    badge.className = 'remote-badge';
    holds.append(badge);
  }
  const t = el('token', holds, tag(h.n, h.kind === 'bot'), el('yes', done()));
  t.style.setProperty('--mine', COLOURS[h.n]);
  t.style.setProperty('--pill', pillOf(h.n));
  return t;
}
