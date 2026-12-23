import { ink, type Color } from './kit';
import { P } from './palette';
import type { Strength } from './touch';

/*
 * What to press, drawn as the thing itself: a controller's button as it looks on that make of controller, its stick,
 * a mouse, and the arrow back to the start. Keycaps are plain `kbd` elements (hud.css), since they hold text.
 */
export type Brand = 'xbox' | 'playstation' | 'nintendo';
export type Prompt = 'south' | 'east' | 'north' | 'start' | 'stick' | 'mouse' | 'back';

/** The make of a controller by the name the browser gives it. Those of other makers mostly copy the Xbox one. */
export const brandOf = (id: string): Brand =>
  /054c|dualshock|dualsense|playstation/i.test(id) ? 'playstation' : /057e|nintendo|joy-?con|switch|^pro controller/i.test(id) ? 'nintendo' : 'xbox';

const MARKS = {
  A: ['..###..', '.##.##.', '##...##', '##...##', '#######', '##...##', '##...##'],
  B: ['######.', '##...##', '##...##', '######.', '##...##', '##...##', '######.'],
  X: ['##...##', '##...##', '.##.##.', '..###..', '.##.##.', '##...##', '##...##'],
  Y: ['##...##', '##...##', '.##.##.', '..###..', '..###..', '..###..', '..###..'],
  triangle: ['...#...', '...#...', '..###..', '..#.#..', '.##.##.', '.#...#.', '#######'],
  cross: ['##...##', '###.###', '.#####.', '..###..', '.#####.', '###.###', '##...##'],
  circle: ['..###..', '.#####.', '##...##', '##...##', '##...##', '.#####.', '..###..'],
  menu: ['.......', '#######', '.......', '#######', '.......', '#######', '.......'],
  plus: ['.......', '...#...', '...#...', '.#####.', '...#...', '...#...', '.......'],
} as const;

const BUTTONS = ['south', 'east', 'north', 'start'] as const;
interface Look { face: Color; mark: Color; on: keyof typeof MARKS }
const LINE = P.sea[8], DARK = P.rock[1], PALE = P.birch[4];
const LOOKS: Readonly<Record<Brand, Readonly<Record<typeof BUTTONS[number], Look>>>> = {
  xbox: { south: { face: ink('#58a84c'), mark: PALE, on: 'A' }, east: { face: P.red[2], mark: PALE, on: 'B' }, north: { face: P.gold[2], mark: PALE, on: 'Y' }, start: { face: DARK, mark: PALE, on: 'menu' } },
  playstation: { south: { face: DARK, mark: ink('#8fc0ff'), on: 'cross' }, east: { face: DARK, mark: ink('#ff8f86'), on: 'circle' }, north: { face: DARK, mark: ink('#7fdcc0'), on: 'triangle' }, start: { face: DARK, mark: PALE, on: 'menu' } },
  nintendo: { south: { face: DARK, mark: PALE, on: 'B' }, east: { face: DARK, mark: PALE, on: 'A' }, north: { face: DARK, mark: PALE, on: 'X' }, start: { face: DARK, mark: PALE, on: 'plus' } },
};
/** What to call each when it can't be seen. */
const NAMES: Readonly<Record<Brand, readonly [south: string, east: string, north: string, start: string]>> = {
  xbox: ['A', 'B', 'Y', 'Menu'], playstation: ['Cross', 'Circle', 'Triangle', 'Options'], nintendo: ['B', 'A', 'X', 'Plus'],
};

/** A picture `w` by `h` art pixels, each shown at `--u` (hud.css). `at` gives a pixel's colour, or 0 where it is clear. */
export function picture(w: number, h: number, name: string, at: (x: number, y: number) => Color): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, image = g.createImageData(w, h), out = new Uint32Array(image.data.buffer);
  canvas.width = w; canvas.height = h;
  canvas.style.width = `calc(${w} * var(--u))`; canvas.style.height = `calc(${h} * var(--u))`;
  canvas.role = 'img'; canvas.ariaLabel = name;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = at(x, y);
  g.putImageData(image, 0, 0);
  return canvas;
}

/** A pixel icon drawn with a line round it: `at` gives the colour of each of its pixels. */
export const mapped = (rows: readonly string[], name: string, at: (x: number, y: number) => Color): HTMLCanvasElement => {
  const on = (x: number, y: number) => rows[y]?.[x] === '#';
  return picture(rows[0].length + 2, rows.length + 2, name, (x, y) => {
    if (on(x - 1, y - 1)) return at(x - 1, y - 1);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (on(x - 1 + i, y - 1 + j)) return LINE;
    return 0;
  });
};

const SPEAKER = ['....##.......', '...###....#..', '..####..#..#.', '######..#..##', '######..#..##', '######..#..##', '..####..#..#.', '...###....#..', '....##.......'], HUSHED = ['....##.......', '...###.......', '..####.#...#.', '######..#.#..', '######...#...', '######..#.#..', '..####.#...#.', '...###.......', '....##.......'];
export const speaker = (muted: boolean) => mapped(muted ? HUSHED : SPEAKER, '', () => P.foam[2]);

/** `by` parts of 255 of black or white over a colour. */
const tint = (c: Color, to: 0 | 255, by: number): Color =>
  [0, 8, 16].reduce((out, s) => out | Math.round((c >> s & 255) + (to - (c >> s & 255)) * by) << s, 255 << 24) >>> 0;

/** A round button from above and a little in front, as the keycaps are: its face, and its side under that. */
function button({ face, mark, on }: Look, name: string): HTMLCanvasElement {
  const R = 7.4, side = tint(face, 0, .42), light = tint(face, 255, .34);
  const disc = (x: number, y: number, r: number) => Math.hypot(x - 7, y) <= r;
  return picture(15, 17, name, (x, y) => {
    if (disc(x, y - 7, R - 1)) return MARKS[on][y - 4]?.[x - 4] === '#' ? mark : !disc(x + 1, y - 6, R - 1) || !disc(x, y - 6, R - 1) ? face : !disc(x - 1, y - 8, R - 1) ? light : face;
    if (disc(x, y - 9, R - 1)) return side;
    return disc(x, y - 7, R) || disc(x, y - 9, R) || disc(x, y - 8, R) ? LINE : 0;
  });
}

/** The left stick, with a mark each way it goes. */
function stick(): HTMLCanvasElement {
  return picture(23, 23, 'Left stick', (x, y) => {
    const i = x - 11, j = y - 11, far = Math.max(Math.abs(i), Math.abs(j)), near = Math.min(Math.abs(i), Math.abs(j)), d = Math.hypot(i, j);
    if (d <= 7.4) {
      if (d > 6.4) return LINE;
      if (Math.hypot(i, j + 1) <= 4.6) return Math.hypot(i, j + 1) > 3.4 ? P.rock[4] : j < 0 && i < 1 ? P.rock[3] : P.rock[2];
      return Math.hypot(i, j - 1) <= 4.6 ? P.rock[0] : DARK;
    }
    if (far >= 9 && far <= 10 && near <= 10 - far) return PALE;
    return far >= 8 && near <= 12 - far && near <= 3 ? LINE : 0;
  });
}

/** A mouse with its left button held. */
function mouse(): HTMLCanvasElement {
  const rows = ['...ooooooo...', '..oaaaowwfo..', '.oaaaaowfffo.', '.oaaaaodfffo.', '.oaaaaodfffo.', '.oaaaaoffffo.', '.oaaaaoffffo.', '.ooooooooooo.', '.owffffffffo.', '.offfffffffo.', '.offfffffffo.', '.offfffffffo.', '.osffffffsdo.', '..osssssssdo.', '..oddddddddo.', '...oddddddo..', '....oooooo...'];
  const key: Readonly<Record<string, Color>> = { o: LINE, a: ink('#ff935b'), w: ink('#ffffff'), f: P.cream[3], s: P.cream[2], d: ink('#a08a72') };
  return picture(13, 17, 'Left mouse button', (x, y) => key[rows[y][x]] ?? 0);
}

const BACK = ['.....#.........', '...###.........', '.#####.........', '###############', '###############', '.#####.........', '...###.........', '.....#.........'];
/** Out of here, back to where the players join. Whatever it is on has the name. */
function back(): HTMLCanvasElement {
  const on = (x: number, y: number) => BACK[y]?.[x] === '#', near = [-1, 0, 1];
  return picture(17, 10, '', (x, y) => (on(x - 1, y - 1) ? P.foam[2] : near.some(j => near.some(i => on(x - 1 + i, y - 1 + j))) ? LINE : 0));
}

const PAD = ['..#########..', '.###########.', '###.#####.###', '#############', '####.....####', '###.......###', '.#.........#.'];
const PHONE = ['.###########.', '##.........##', '##.........##', '##.........##', '##.........##', '##.........##', '.###########.'];
/** A controller, or a phone, that shakes as strongly as it is set to: two waves on either side, one, or none and gone dim. */
export function shaking(k: Strength, phone = false): HTMLCanvasElement {
  const art = phone ? PHONE : PAD, waves = [0, .5, 1].indexOf(k), on = (x: number, y: number) => {
    if (art[y - 1]?.[x - 5] === '#') return true;
    const out = Math.max(4 - x, x - 18), n = out / 2;
    return (n === 1 || n === 2) && n <= waves && Math.abs(y - 4) <= n + 1;
  };
  const near = [-1, 0, 1], face = k ? P.foam[2] : P.rock[4];
  return picture(25, 11, '', (x, y) => (on(x - 1, y - 1) ? face : near.some(j => near.some(i => on(x - 1 + i, y - 1 + j))) ? LINE : 0));
}
/** What a button with that on it is called. */
export const shakingName = (k: Strength): string => `Vibration ${k === 1 ? 'strong' : k ? 'light' : 'off'}`;

export function prompt(what: Prompt, brand: Brand = 'xbox'): HTMLCanvasElement {
  if (what === 'stick') return stick();
  if (what === 'mouse') return mouse();
  if (what === 'back') return back();
  return button(LOOKS[brand][what], NAMES[brand][BUTTONS.indexOf(what)]);
}

/** Draws every `data-prompt` inside `root` as it looks on this make of controller. */
export function showPrompts(root: ParentNode, brand: Brand): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-prompt]')) el.replaceChildren(prompt(el.dataset.prompt as Prompt, brand));
}

/** Keycaps with a `data-key` go down with the key they show. */
export function pressPrompts(page: EventTarget = window): void {
  const press = (down: boolean) => (e: Event) => {
    for (const el of document.querySelectorAll(`kbd[data-key="${CSS.escape((e as KeyboardEvent).code)}"]`)) el.classList.toggle('down', down);
  };
  page.addEventListener('keydown', press(true));
  page.addEventListener('keyup', press(false));
  page.addEventListener('blur', () => { for (const el of document.querySelectorAll('kbd.down')) el.classList.remove('down'); });
}
