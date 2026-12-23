import { ARENA } from '../src/duel';
import { clamp, hash, lerp, smooth } from '../src/grid';
import type { Color } from '../src/kit';
import { lettering } from '../src/lettering';
import { envAt } from '../src/light';
import type { Painter } from '../src/painter';
import { P } from '../src/palette';
import { Screen } from '../src/screen';
import { hammerhead } from '../src/shark-above';

/*
 * The name as a logo: "Gulp!" in the game's own letters, until the hammerhead takes the G and "ulp!" is left. Three ways
 * for it to end, on the real sea. Pick one again to see it again.
 *
 *   ?look=under|away|bite   which to begin with
 *   ?hour=22                another time of day
 *   ?at=1.6                 held at that many seconds, 2.7 for how it ends
 */
type Look = 'under' | 'away' | 'bite';
interface Pose { x: number; y: number; h: number }
/** `size` is how much bigger than in the game the hammerhead is. `end` is where it stops, from the word's upper left corner. `box` is what the logo fills once it has. */
interface Ending { size: number; end: Pose; tilt: number; box: { x0: number; y0: number; x1: number; y1: number } }
const ENDINGS: Readonly<Record<Look, Ending>> = {
  under: { size: 2.3, end: { x: 80, y: 25, h: Math.PI }, tilt: -.16, box: { x0: -40, y0: -14, x1: 182, y1: 62 } },
  away: { size: 1.5, end: { x: 26, y: -14, h: -2.86 }, tilt: -.3, box: { x0: -62, y0: -52, x1: 147, y1: 60 } },
  bite: { size: 1.7, end: { x: -520, y: 10, h: Math.PI }, tilt: -.3, box: { x0: 0, y0: 0, x1: 147, y1: 60 } },
};
const NAMES: Readonly<Record<Look, string>> = { under: 'The word rides on its back', away: 'It swims off with the G', bite: 'Only the bite is left' };

/* ------------------------------------------------------------------ the letters */

interface Glyph { w: number; h: number; px: Uint32Array }
function glyph(letter: string): Glyph {
  const c = lettering(letter), { width: w, height: h } = c;
  return { w, h, px: new Uint32Array(c.getContext('2d')!.getImageData(0, 0, w, h).data.buffer) };
}
const G = glyph('G');
/** The others, each where it stands in the whole word. */
const REST = [...'ulp!'].map(l => ({ ...glyph(l), x: { u: 47, l: 82, p: 97, '!': 133 }[l]! }));
/** The middle of the G. */
const GX = 23, GY = 23;
/** A letter made anew from where it is filled, lit and outlined as lettering.ts does it. */
function shaped(w: number, h: number, on: (x: number, y: number) => boolean): Glyph {
  const px = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (on(x, y)) px[y * w + x] = !on(x, y + 2) ? P.sea[1] : !on(x + 1, y + 1) || !on(x, y + 3) ? P.foam[0] : P.foam[2];
    else for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + Math.abs(j) < 4 && on(x + i, y + j)) px[y * w + x] = P.sea[8];
  }
  return { w, h, px };
}
const filled = ({ w, h, px }: Glyph, x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && px[y * w + x] !== 0 && px[y * w + x] !== P.sea[8];
/** What the teeth leave of the G: all that is further from the middle of the bite than its ragged edge. */
const left = (x: number, y: number): boolean => {
  const dx = x - 35, dy = y - 9, tooth = Math.abs((Math.atan2(dy, dx) * 2.6 + 40) % 1 - .5) * 2;
  return Math.hypot(dx, dy) > 19 + tooth * 6;
};
const TAKEN = shaped(G.w, G.h, (x, y) => filled(G, x, y) && !left(x, y)), CRUST = shaped(G.w, G.h, (x, y) => filled(G, x, y) && left(x, y));
/** A letter turned by `a` round its middle, on a square big enough for it. */
function turned(g: Glyph, a: number): Glyph {
  const size = Math.ceil(Math.hypot(g.w, g.h)) | 1, m = (size - 1) / 2, cos = Math.cos(a), sin = Math.sin(a);
  return shaped(size, size, (x, y) => filled(g, Math.round((x - m) * cos + (y - m) * sin + (g.w - 1) / 2), Math.round((y - m) * cos - (x - m) * sin + (g.h - 1) / 2)));
}

/* ------------------------------------------------------------------ a picture of it */

/** Seconds: the hammerhead gets to the G, and then to where it stops. */
const REACH = 1.5, DONE = 2.7, WAIT = .7;
class Sheet {
  readonly px: Uint32Array<ArrayBuffer>;
  constructor(readonly w: number, readonly h: number) { this.px = new Uint32Array(w * h); }
  dot(x: number, y: number, c: Color): void { if (c && x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c; }
  letter({ w, h, px }: Glyph, x: number, y: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, px[j * w + i]);
  }
  shark({ x, y, h }: Pose, size: number, beat: number): void {
    const cos = Math.cos(h), sin = Math.sin(h), r = Math.ceil(44 * size), sun = -sin * -.5 + cos * -.8 > 0 ? 1 : -1;
    const at = (i: number, j: number): Color => {
      const dy = j / .86, a = (i * cos + dy * sin) / size, back = clamp((12 - a) / 53);
      return hammerhead(a, (dy * cos - i * sin) / size - Math.sin(beat - back * 2.4) * back * back * 9, sun);
    };
    const X = Math.round(x), Y = Math.round(y);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const c = at(i, j);
      if (c) this.dot(X + i, Y + j, c);
      // A pale line where the light comes from and a dark one below keep it clear of the sea by day and by night.
      else if (at(i, j + 1)) this.dot(X + i, Y + j, P.sea[2]);
      else if (at(i, j - 1) || at(i - 1, j) || at(i, j - 2)) this.dot(X + i, Y + j, P.sea[8]);
    }
  }
}

/** Where the nose is, for a hammerhead at `p`. */
const nose = (p: Pose, size: number, ahead = 0) => ({ x: p.x + Math.cos(p.h) * (29 * size + ahead), y: p.y + Math.sin(p.h) * (29 * size + ahead) * .86 });
function draw(s: Sheet, look: Look, t: number, ox: number, oy: number): void {
  const { size, end, tilt } = ENDINGS[look], bite: Pose = { x: GX + 29 * size + 14, y: GY + 2, h: Math.PI }, far: Pose = { ...bite, x: bite.x + 420 };
  const came = clamp((t - WAIT) / (REACH - WAIT)), went = clamp((t - REACH) / (DONE - REACH)), off = look === 'bite' ? went : 1 - (1 - went) ** 3;
  const turn = Math.atan2(Math.sin(end.h - bite.h), Math.cos(end.h - bite.h));
  const p = went ? { x: lerp(bite.x, end.x, off), y: lerp(bite.y, end.y, off), h: bite.h + turn * smooth(off * 1.4) } : { x: lerp(far.x, bite.x, came), y: bite.y, h: bite.h };
  const beat = t < DONE ? (t - DONE) * 9 + 1 : 1, held = smooth(went * 5), piece = look === 'bite' ? TAKEN : G, mouth = nose(p, size, 17);
  if (look === 'bite' && went) s.letter(CRUST, ox, oy);
  if (went) {
    const g = turned(piece, tilt * held), m = (g.w - 1) / 2;
    s.letter(g, Math.round(ox + lerp(GX, mouth.x, held) - m), Math.round(oy + lerp(GY, mouth.y, held) - m));
  }
  else s.letter(G, ox, oy);
  if (came) s.shark({ ...p, x: ox + p.x, y: oy + p.y }, size, beat);
  // Crumbs.
  if (went > 0 && went < 1) for (let k = 0; k < 18; k++) {
    const a = hash(k, 3) * 6.3, d = 8 + (1 - (1 - went) ** 2) * (14 + hash(k, 5) * 26), x = Math.round(ox + GX + Math.cos(a) * d), y = Math.round(oy + GY + Math.sin(a) * d);
    if (hash(k, 9) > went) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s.dot(x + i, y + j, P.foam[k % 3]);
  }
  for (const [k, l] of REST.entries()) {
    // Lifted as it goes by underneath; then they see what became of the G.
    const by = came && !went ? Math.exp(-(((p.x - l.x - l.w / 2) / 40) ** 2)) * 3 : 0, fear = went && went < .55 ? Math.round(Math.sin(t * 58 + k * 2)) : 0;
    s.letter(l, ox + l.x + fear, oy - Math.round(by));
  }
}

/* ------------------------------------------------------------------ on the page */

const $ = <T extends Element>(q: string) => document.querySelector<T>(q)!;
const asked = new URLSearchParams(location.search), wanted = Number(asked.get('hour') ?? 13), hour = Number.isFinite(wanted) ? wanted : 13;
const held = asked.has('at') ? Number(asked.get('at')) || 0 : matchMedia('(prefers-reduced-motion: reduce)').matches ? DONE : null;
const sea = $<HTMLCanvasElement>('#sea'), top = $<HTMLCanvasElement>('#logo'), screen = new Screen(sea), env = envAt(hour);
let view: Painter, sheet: Sheet, look: Look = 'under', from = 0;
document.documentElement.classList.toggle('night', env.night > .5);

function show(c: HTMLCanvasElement, s: Sheet, u: number): void {
  if (c.width !== s.w || c.height !== s.h) { c.width = s.w; c.height = s.h; }
  c.style.width = `${s.w * u}px`; c.style.height = `${s.h * u}px`;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(s.px.buffer), s.w, s.h), 0, 0);
}
let unit = 1;
function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr), scale = Math.max(1, Math.floor(Math.min(w / 290, h / 170)));
  view = screen.fit(w, h, dpr, scale);
  sheet = new Sheet(Math.ceil(w / scale), Math.ceil(h / scale));
  unit = scale / dpr;
  document.documentElement.style.setProperty('--u', `${unit}px`);
}
const picks = (Object.keys(ENDINGS) as Look[]).map((l, i) => {
  const { x0, y0, x1, y1 } = ENDINGS[l].box, small = new Sheet(x1 - x0, y1 - y0), c = document.createElement('canvas'), b = document.createElement('button');
  draw(small, l, DONE, -x0, -y0); show(c, small, 1);
  b.append(c); b.ariaLabel = b.title = `${NAMES[l]} (${i + 1})`;
  b.onclick = () => { choose(l); b.blur(); };
  $('nav').append(b);
  return { l, b };
});
function choose(to: Look): void {
  look = to; from = performance.now() / 1000;
  for (const { l, b } of picks) b.classList.toggle('on', l === to);
}
addEventListener('keydown', e => { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) picks[Number(e.key) - 1]?.b.click(); });
addEventListener('resize', resize);
resize();
choose(picks.find(({ l }) => l === asked.get('look'))?.l ?? 'under');
requestAnimationFrame(function frame(ms) {
  requestAnimationFrame(frame);
  const t = held ?? Math.max(0, ms / 1000 - from), { x0, y0, x1, y1 } = ENDINGS[look].box;
  view.paint({
    x: Math.round((ARENA.x0 + ARENA.x1 - sheet.w) / 2), y: Math.round((ARENA.y0 + ARENA.y1 - sheet.h) / 2), t: ms / 1000, env, glows: [],
    under() {}, surface() {}, over() {},
  });
  sheet.px.fill(0);
  draw(sheet, look, t, Math.round((sheet.w - x0 - x1) / 2), Math.round((sheet.h - y0 - y1) / 2) - 8);
  show(top, sheet, unit);
});
