import { ink, type Color } from './kit';
import { lettersOf, type Letter, type P2, type Row } from './logo';

/*
 * The name in the game's own pixels: the outlines of the logo (logo.ts), worked out for one size, a pixel at a time and
 * with hard edges. So it is cut anew for each size, and never scaled. And the one big button, in the same letters.
 */
/** Some pixels, each `at` (x, y) in turn, and their colours. */
export interface Dots { readonly at: Int16Array; readonly color: Uint32Array }
/** One letter: its dark line, which lies behind all the letters, and the letter. (x, y) is its middle, and `wide` how wide it is. */
export interface Cut { readonly line: Dots; readonly face: Dots; readonly x: number; readonly y: number; readonly wide: number; /** The lowest pixel of each column that has any. */ readonly foot: readonly (readonly [number, number])[] }
interface Look { readonly face: readonly [light: Color, face: Color, shade: Color]; readonly side: readonly [Color, Color] }

const LINE = ink('#0b1230');
const PAPER: Look = { face: ['#ffffff', '#fff1d0', '#e6cfae'].map(ink) as unknown as Look['face'], side: [ink('#6a74c8'), ink('#434b96')] };
const FISH: Look = { face: ['#ffe27a', '#ff9d2a', '#f27a1c'].map(ink) as unknown as Look['face'], side: [ink('#d63a20'), ink('#a3211f')] };
const FLESH: readonly Color[] = [ink('#fff6d6'), ink('#ffc98a')];

let pen: CanvasRenderingContext2D | undefined;
type Mask = (x: number, y: number) => boolean;
/** Which pixels of `w` by `h` more than half of a letter's outline covers. */
function filled({ rings }: Letter, w: number, h: number, put: (p: P2) => P2): Mask {
  pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const g = pen, { canvas } = g;
  canvas.width = w; canvas.height = h;
  g.beginPath();
  for (const r of rings) { r.forEach((p, i) => { const [x, y] = put(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); }
  g.fill('evenodd');
  const { data } = g.getImageData(0, 0, w, h);
  return (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 127;
}

/** Some lines `wide` pixels wide. `bite` is the same with a bite out of them: letters that differ are then cut both ways. */
export function cut(rows: readonly Row[], wide: number, { bite, deep = 3, fat = 2 }: { bite?: readonly Row[]; deep?: number; fat?: number } = {}): { w: number; h: number; letters: readonly Cut[]; bitten: readonly Cut[]; /** Where the bite is. */ mouth: P2 } {
  const all = lettersOf(rows), other = bite ? lettersOf(bite) : all, points = all.flatMap(l => l.rings.flat()), pad = fat + 1;
  const x0 = Math.min(...points.map(p => p[0])), y0 = Math.min(...points.map(p => p[1])), x1 = Math.max(...points.map(p => p[0])), y1 = Math.max(...points.map(p => p[1]));
  const by = (wide - pad * 2 - deep) / (x1 - x0), w = wide, h = Math.ceil((y1 - y0) * by) + pad * 2 + deep;
  const put = ([x, y]: P2): P2 => [(x - x0) * by + pad, (y - y0) * by + pad];
  const make = (l: Letter, was: Letter): Cut => {
    const on = filled(l, w, h, put), whole = l === was ? on : filled(was, w, h, put), look = l.hot ? FISH : PAPER, gone: Mask = (x, y) => whole(x, y) && !on(x, y);
    const near = (is: Mask, x: number, y: number, r: number): boolean => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.abs(i) + Math.abs(j) <= r + (r > 1 ? 1 : 0) && is(x + i, y + j)) return true; return false; };
    // Its side: all that the letter covers on its way down and to the right.
    const from = (x: number, y: number): number => { for (let k = 1; k <= deep; k++) if (on(x - k, y - k)) return k; return 0; }, solid: Mask = (x, y) => on(x, y) || from(x, y) > 0;
    const line: number[] = [], lineC: number[] = [], face: number[] = [], faceC: number[] = [], foot = new Map<number, number>();
    let left = w, right = 0, top = h, bottom = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (on(x, y)) {
        const [light, mid, shade] = look.face, raw = near(gone, x, y, 1) ? 0 : near(gone, x, y, 2) ? 1 : -1;
        face.push(x, y); faceC.push(raw >= 0 ? FLESH[raw] : !on(x, y - 1) || !on(x - 1, y) && !on(x - 1, y - 1) ? light : !on(x, y + 1) || !on(x + 1, y) ? shade : mid);
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      } else if (from(x, y)) {
        const k = from(x, y), raw = gone(x, y) || gone(x - 1, y - 1);
        face.push(x, y); faceC.push(raw ? FLESH[1] : k < deep ? look.side[0] : look.side[1]);
      } else if (near(solid, x, y, 1)) { face.push(x, y); faceC.push(LINE); }
      else if (near(solid, x, y, fat)) { line.push(x, y); lineC.push(LINE); }
      else continue;
      foot.set(x, y);
    }
    return { line: { at: Int16Array.from(line), color: Uint32Array.from(lineC) }, face: { at: Int16Array.from(face), color: Uint32Array.from(faceC) }, x: (left + right) / 2, y: (top + bottom) / 2, wide: right - left, foot: [...foot] };
  };
  const last = other.at(-1)!, mark: readonly P2[] = last.mark?.map(put) ?? [[w, h / 2]], mid = (k: 0 | 1): number => mark.reduce((s, p) => s + p[k], 0) / mark.length;
  return { w, h, letters: all.map(l => make(l, l)), bitten: other.map((l, i) => make(l, all[i])), mouth: [mid(0), mid(1)] };
}

/* ------------------------------------------------------------------ the button */

const RED = { light: ink('#ff9a76'), face: ink('#ff4b3a'), shade: ink('#e23230'), side: ink('#a51d36'), low: ink('#7c1431') } as const;
/** How far it goes down, which title.css has too. */
const PRESS = 5;

/** One picture, `u` in hud.css to a pixel. */
function picture(w: number, h: number, at: (x: number, y: number) => Color): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, image = g.createImageData(w, h), out = new Uint32Array(image.data.buffer);
  canvas.width = w; canvas.height = h; canvas.ariaHidden = 'true';
  canvas.style.width = `calc(${w} * var(--u))`; canvas.style.height = `calc(${h} * var(--u))`;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = at(x, y);
  g.putImageData(image, 0, 0);
  return canvas;
}
/** One big button with `says` on it, in the letters of the name: a slab in a socket, that goes down into it. */
export function slab(says: string, name: string, wide: number): { el: HTMLButtonElement; w: number; h: number } {
  const words = cut([{ text: says, x: 0, y: 0, tall: 1, straight: true }], wide, { deep: 1, fat: 1 });
  const w = words.w + 26, h = words.h + 17, r = 7, tall = h + PRESS;
  /** How far in from the edge of a round-cornered box: 0 is the line round it. */
  const into = (x: number, y: number, high: number): number => { const ex = Math.min(x, w - 1 - x), ey = Math.min(y, high - 1 - y); return ex < r && ey < r ? Math.floor(r - Math.hypot(r - ex, r - ey) + .35) : Math.min(ex, ey); };
  const face = new Map<number, Color>();
  for (const { face: f, line } of words.letters) for (const { at: dots, color } of [line, f]) color.forEach((c, i) => face.set((dots[i * 2 + 1] + 9) * w + dots[i * 2] + 13, c));
  const side = picture(w, tall, (x, y) => { const k = into(x, y, tall); return k < 0 ? 0 : k < 2 ? LINE : y > tall - 5 ? RED.low : RED.side; });
  const top = picture(w, h, (x, y) => { const k = into(x, y, h); return k < 0 ? 0 : k < 2 ? LINE : face.get(y * w + x) ?? (k === 2 ? (y < h / 2 ? RED.light : RED.shade) : y > h - 6 ? RED.shade : RED.face); });
  const el = document.createElement('button');
  top.className = 'top';
  el.type = 'button'; el.ariaLabel = name;
  el.append(side, top);
  return { el, w, h: tall };
}
