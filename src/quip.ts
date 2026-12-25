import { clamp } from './grid';
import { ink, type Color } from './kit';
import { P } from './palette';
import { picture } from './prompts';

/*
 * What the announcer says (announcer.ts), as the title says its name (name.ts): fat letters lit from the upper left, with
 * a side below and to the right, and a dark line round it all. The title's outlines run together this small, so these
 * are set by hand, a pixel at a time.
 */
export type Mood = 'miss' | 'bonk' | 'spree' | 'gulp' | 'spill' | 'tiny';

/** How high a letter is. */
export const HIGH = 13;
/** Every row of a letter, or a row and how many times it comes: `4x##..##`. */
const letter = (rows: string): readonly string[] => rows.split(' ').flatMap(r => { const n = /^(\d+)x(.*)$/.exec(r); return n ? Array<string>(+n[1]).fill(n[2]) : [r]; });
export const GLYPHS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(Object.entries({
  A: '...####... ..######.. .########. 4x####..#### 3x########## 3x####..####',
  B: '########.. #########. ########## 2x####..#### #########. ########.. #########. 2x####..#### ########## #########. ########..',
  C: '..######.. .########. ########## 2x####..#### 3x####...... 2x####..#### ########## .########. ..######..',
  D: '########.. #########. ########## 7x####..#### ########## #########. ########..',
  E: '3x######### 2x####..... 3x########. 2x####..... 3x#########',
  F: '3x######### 2x####..... 3x########. 5x####.....',
  G: '..######.. .########. ########## 2x####..#### ####...... 3x####.##### ####..#### ########## .########. ..######..',
  H: '5x####..#### 3x########## 5x####..####',
  I: '13x####',
  J: '8x.....#### 2x####.#### ######### .#######. ..#####..',
  K: '2x####..#### ####.##### #########. ########.. 2x#######... ########.. #########. ####.##### 3x####..####',
  L: '10x####..... 3x#########',
  M: '####.....#### #####...##### ######.###### 3x############# ####.###.#### ####..#..#### 5x####.....####',
  N: '####...#### #####..#### ######.#### 3x########### ####.###### ####..##### 5x####...####',
  O: '..######.. .########. ########## 7x####..#### ########## .########. ..######..',
  P: '########.. #########. ########## 3x####..#### ########## #########. ########.. 4x####......',
  Q: '..######.. .########. ########## 6x####..#### ####.##### ########## .######### ..#####.##',
  R: '########.. #########. ########## 2x####..#### ########## #########. ########.. #########. 4x####..####',
  S: '..#######. .######### ########## ####..#### #####..... ########.. .########. ..######## .....##### ####..#### ########## #########. .#######..',
  T: '3x########## 10x...####...',
  U: '10x####..#### ########## .########. ..######..',
  V: '7x####..#### ####..#### 2x.########. 2x..######.. ...####...',
  W: '5x####.....#### ####..#..#### ####.###.#### 3x############# ######.###### #####...##### ####.....####',
  X: '3x####..#### .########. ..######.. 3x...####... ..######.. .########. 3x####..####',
  Y: '4x####..#### ########## .########. ..######.. 6x...####...',
  Z: '3x######### ....##### ...#####. ..#####.. ..####... .#####... #####.... ####..... 3x#########',
  '!': '8x#### 2x.... 3x####',
  '?': '.#######. 2x######### ####.#### .....#### ...#####. ..#####.. ..####... 2x......... 3x..####...',
  '.': '10x.... 3x####',
  ',': '8x.... 3x#### .### ##..',
  '’': '3x#### .### ##.. 8x....',
  '-': '5x...... 3x###### 5x......',
  '−': '5x........ 3x######## 5x........',
  0: '..######.. .########. ########## 7x####..#### ########## .########. ..######..',
  1: '...####. ..#####. .######. 3x#######. 4x...####. 3x########',
  2: '..######.. .########. ########## ####..#### ......#### .....##### ....#####. ...#####.. ..#####... .#####.... 3x##########',
  3: '.#######.. #########. ########## ####..#### ......#### ..#######. ..######.. ..#######. ......#### ####..#### ########## #########. .#######..',
  4: '.....####. ....#####. ...######. ..#######. .########. 2x####.####. 3x########## 3x.....####.',
  5: '3x########## ####...... ########.. #########. ########## ......#### ......#### ####..#### ########## .########. ..######..',
  6: '..#######. .########. #########. ####...... ########.. #########. ########## 3x####..#### ########## .########. ..######..',
  7: '3x########## ......#### .....##### .....####. ....#####. ....####.. ...#####.. ...####... ..#####... 2x..####....',
  8: '..######.. .########. ########## 2x####..#### .########. ..######.. .########. 2x####..#### ########## .########. ..######..',
  9: '..######.. .########. ########## 3x####..#### ########## .######### ..######## ......#### .######### .########. .#######..',
}).map(([c, rows]) => [c, letter(rows)]));

/** Its colours: where the light falls on it, its face, the shade on that, and its side. */
interface Look { readonly light: Color; readonly face: Color; readonly shade: Color; readonly side: Color; readonly low: Color }
const look = (...c: readonly string[]): Look => { const [light, face, shade, side, low] = c.map(ink); return { light, face, shade, side, low }; };
const LINE = ink('#0b1230');
/** The title's paper, and its orange. */
const PAPER = look('#ffffff', '#fff1d0', '#e6cfae', '#6a74c8', '#434b96'), ORANGE = look('#ffe27a', '#ff9d2a', '#f27a1c', '#d63a20', '#a3211f');
const LOOKS: Readonly<Record<Mood, Look>> = {
  miss: PAPER,
  tiny: PAPER,
  spree: ORANGE,
  spill: ORANGE,
  gulp: { light: P.gold[5], face: P.gold[4], shade: P.gold[3], side: P.gold[1], low: P.gold[0] },
  // The big red button's.
  bonk: look('#ffe0cc', '#ff9a80', '#f4644e', '#a51d36', '#7c1431'),
};

/** How far its side goes down and to the right, and the line round it. */
const DEEP = 2, FAT = 2;
/** Between two letters: room for the side of the first and the whole line of the next. And between two words, on top of that. */
const GAP = DEEP + FAT, SPACE = 7;

/** One letter in its colours, with its side and the line round that. */
export function letterPixels(c: string, mood: Mood): { w: number; h: number; px: Uint32Array } {
  const rows = GLYPHS[c], { light, face, shade, side, low } = LOOKS[mood], w = rows[0].length + FAT * 2 + DEEP, h = HIGH + FAT * 2 + DEEP, px = new Uint32Array(w * h);
  const on = (x: number, y: number) => rows[y - FAT]?.[x - FAT] === '#';
  const from = (x: number, y: number): number => { for (let k = 0; k <= DEEP; k++) if (on(x - k, y - k)) return k; return -1; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = from(x, y);
    if (k === 0) px[y * w + x] = !on(x, y - 1) || !on(x - 1, y) ? light : !on(x, y + 1) || !on(x + 1, y) ? shade : face;
    else if (k > 0) px[y * w + x] = k < DEEP ? side : low;
    else for (let j = -FAT; j <= FAT; j++) for (let i = -FAT; i <= FAT; i++) if (Math.abs(i) + Math.abs(j) < FAT * 2 && from(x + i, y + j) >= 0) px[y * w + x] = LINE;
  }
  return { w, h, px };
}

const wide = (c: string): number => (c === ' ' ? SPACE - GAP : GLYPHS[c][0].length);
/** How many art pixels across some words are. */
export const across = (text: string): number => [...text].reduce((s, c) => s + wide(c) + GAP, FAT * 2 + DEEP - GAP);
/** The line in one row, or in the two that are most alike when it is wider than `room`. */
export function rowsOf(line: string, room: number): string[] {
  const words = line.toUpperCase().split(' '), whole = words.join(' ');
  if (words.length < 2 || across(whole) <= room) return [whole];
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]), most = (rows: string[]) => Math.max(...rows.map(across));
  return cuts.reduce((a, b) => (most(b) < most(a) ? b : a));
}

/* What flies off it, from what it is about: air, stars like those round a dazed head, and glints of gold. */
const AIR = { rows: ['..###..', '.#...#.', '#.oo..#', '#.o...#', '#.....#', '.#...#.', '..###..'], key: { '#': P.foam[2], o: P.foam[2], '.': P.sea[2] } };
const STAR = { rows: ['...o...', '...o...', '..oo#..', 'ooo####', '.o####.', '.##.##.', '.#...#.'], key: { o: ink('#fff2a8'), '#': ink('#ffd84a') } };
const GLINT = { rows: ['..o..', '..o..', 'oo#oo', '..o..', '..o..'], key: { o: P.gold[5], '#': P.foam[2] } };
const CRUMB = { rows: ['.oo.', 'o###', '####', '.##.'], key: { o: ink('#ffe27a'), '#': ink('#ff9d2a') } };
interface Bit { readonly rows: readonly string[]; readonly key: Readonly<Record<string, Color>> }
const BITS: Readonly<Record<Mood, Bit>> = { miss: AIR, tiny: AIR, bonk: STAR, gulp: GLINT, spree: CRUMB, spill: CRUMB };
/** Where each comes from, as shares of the words' box and always outside it, or it would be in the way of reading, and which way it goes: a whole number of pixels in each of the 7 steps it takes (hud.css). */
const FLIES = [[0, .3, -7, -7], [.25, 0, -7, -7], [.75, 0, 7, -7], [1, .3, 7, -7], [1, .8, 7, 7], [0, .8, -7, 7]] as const;
function bitOf({ rows, key }: Bit): HTMLCanvasElement {
  // Air is clear outside its rim, and full of sea inside it.
  const at = (x: number, y: number): Color => { const row = rows[y], c = row?.[x]; return !c || c === '.' && !(row.slice(0, x).includes('#') && row.slice(x).includes('#') && key['.']) ? 0 : key[c]; };
  return picture(rows[0].length + 2, rows.length + 2, '', (x, y) => at(x - 1, y - 1) || (at(x - 2, y - 1) || at(x, y - 1) || at(x - 1, y - 2) || at(x - 1, y) ? LINE : 0));
}

/** Art pixels kept clear beside it, and between two of them one above the other: what flies off them has room there. */
export const ASIDE = 14;
const APART = 16;
export interface Box { readonly left: number; readonly top: number; readonly width: number; readonly height: number }
/** The top nearest to that of `box` with which it is `gap` clear of `other`, and its middle is between `low` and `high`. */
export function clearOf(box: Box, other: Box, gap: number, low: number, high: number): number {
  const { left, top, width, height } = box, over = other.top - gap - height, under = other.top + other.height + gap;
  if (left >= other.left + other.width + gap || left + width <= other.left - gap || top <= over || top >= under) return top;
  // How far out of bounds it would be counts for more than how far it goes.
  const cost = (t: number) => { const mid = t + height / 2; return Math.abs(mid - clamp(mid, low, high)) * 1000 + Math.abs(t - top); };
  return cost(over) < cost(under) ? over : under;
}
/** Lays a tag with words in it (`quip`) with its middle at (x, y) of the page, or as near to that as keeps it on the page and clear of `other`, if there is anything in that. */
export function lay(tag: HTMLElement, x: number, y: number, other?: HTMLElement): void {
  resetPlacement(tag);
  // On whole screen pixels, or its own would come out uneven. What flies off it has room at the sides.
  const u = unit(), width = tag.offsetWidth, height = tag.offsetHeight, fine = devicePixelRatio || 1, snap = (v: number) => `${Math.round(v * fine) / fine}px`;
  const side = Math.min(ASIDE * u, Math.max(0, (innerWidth - width) / 2)), low = .2 * innerHeight, high = .84 * innerHeight;
  const left = clamp(x - width / 2, side, innerWidth - side - width), top = clamp(y, low, high) - height / 2, box = { left, top, width, height };
  tag.style.left = snap(left);
  tag.style.top = snap(other?.firstChild ? clearOf(box, other.getBoundingClientRect(), APART * u, low, high) : top);
}
/** Screen pixels to an art pixel. */
export const unit = (): number => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 2;

/** The words as a picture, for the announcer's tag (hud.css moves its parts). The words themselves are for screen readers. */
export function quip(line: string, mood: Mood, room: number): HTMLElement[] {
  const said = document.createElement('span'), art = document.createElement('div');
  said.className = 'unseen'; said.textContent = line;
  art.className = 'words'; art.ariaHidden = 'true';
  const rows = rowsOf(line, room), w = Math.max(...rows.map(across)), h = rows.length * (HIGH + FAT * 2 + DEEP);
  for (const [j, text] of rows.entries()) {
    const row = document.createElement('div');
    let n = j;
    for (const c of text) {
      if (c === ' ') { const gap = document.createElement('i'); gap.style.width = `calc(${SPACE + FAT} * var(--u))`; row.append(gap); continue; }
      const { w, h, px } = letterPixels(c, mood), el = picture(w, h, '', (x, y) => px[y * w + x]);
      // Full stops and the like come with the letter they follow.
      if (/[A-Z\d−]/.test(c)) n++;
      el.style.setProperty('--n', `${n}`);
      row.append(el);
    }
    art.append(row);
  }
  for (const [x, y, dx, dy] of FLIES) {
    const bit = bitOf(BITS[mood]);
    bit.className = 'bit';
    bit.style.left = `calc(${Math.round(x === 0 ? -bit.width : x === 1 ? w : x * w - bit.width / 2)} * var(--u))`; bit.style.top = `calc(${Math.round(y === 0 ? -bit.height : y * h - bit.height / 2)} * var(--u))`;
    bit.style.setProperty('--dx', `calc(${dx} * var(--u))`); bit.style.setProperty('--dy', `calc(${dy} * var(--u))`);
    art.append(bit);
  }
  return [said, art];
}

/** Fractions of the rendered frame, so replays can crop and zoom the same bounds. */
export function playerBox(p: { x: number; y: number }, radius: number, camera: { x: number; y: number; w: number; h: number }): Box {
  const r = radius + 3;
  return { left: (p.x - camera.x - r) / camera.w, top: (p.y - camera.y - r) / camera.h, width: 2 * r / camera.w, height: 2 * r / camera.h };
}

/** Stay put until blocked. Every free region has an edge at the viewport or an obstacle. */
export function safePlace(box: Box, obstacles: Box[], w: number, h: number, gap: number): Box | undefined {
  const { width, height } = box, right = w - width, bottom = h - height;
  if (right < 0 || bottom < 0) return;
  const free = (x: number, y: number) => obstacles.every(b =>
    x + width <= b.left - gap || x >= b.left + b.width + gap || y + height <= b.top - gap || y >= b.top + b.height + gap);
  const x = clamp(box.left, 0, right), y = clamp(box.top, 0, bottom);
  if (free(x, y)) return { left: x, top: y, width, height };
  const xs = [x, 0, right], ys = [y, 0, bottom];
  for (const b of obstacles) {
    xs.push(Math.floor(b.left - width - gap), Math.ceil(b.left + b.width + gap));
    ys.push(Math.floor(b.top - height - gap), Math.ceil(b.top + b.height + gap));
  }
  let best: Box | undefined, cost = Infinity;
  for (const left of xs) for (const top of ys) {
    if (left < 0 || left > right || top < 0 || top > bottom || !free(left, top)) continue;
    const distance = Math.hypot(left - x, top - y);
    if (distance < cost) { cost = distance; best = { left, top, width, height }; }
  }
  return best;
}

export function resetPlacement(tag: HTMLElement): void {
  tag.style.transform = '';
  tag.removeAttribute('data-blocked');
}

/** Leave room for the animated letters and flying bits. Hide only the artwork if boxed in. */
export function dodge(tag: HTMLElement, players: Box[], other?: Box): Box | undefined {
  if (!tag.firstChild) return;
  const box = tag.getBoundingClientRect(), letter = tag.querySelector('canvas')!;
  const u = letter.getBoundingClientRect().width / letter.width;
  const obstacles = players.map(p => ({
    left: p.left * innerWidth, top: p.top * innerHeight, width: p.width * innerWidth, height: p.height * innerHeight,
  }));
  if (other) obstacles.push(other);
  const gap = APART * u + 1;
  let next = safePlace(box, obstacles, innerWidth, innerHeight, gap);
  tag.toggleAttribute('data-blocked', !next);
  if (!next) return;
  if (next.left !== box.left || next.top !== box.top) {
    // Give a moving player some headroom before the words need to move again.
    next = safePlace(box, obstacles, innerWidth, innerHeight, gap + 10 * u) ?? next;
    const offset = new DOMMatrix(tag.style.transform || undefined);
    tag.style.transform = `translate(${offset.e + next.left - box.left}px, ${offset.f + next.top - box.top}px)`;
  }
  return next;
}
