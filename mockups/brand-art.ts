import { orangeFish } from '../src/cast';
import { drawAbove } from '../src/fish-above';
import { clamp, hash, lerp, smooth, TAU } from '../src/grid';
import { ink, type Color } from '../src/kit';
import { P } from '../src/palette';
import { hammerhead } from '../src/shark-above';

export type Pick = 'bait' | 'fin' | 'outgulp' | 'sun' | 'bolt' | 'reef' | 'ulp';

export const META: readonly { id: Pick; label: string; note: string; peak: number; hour: number }[] = [
  { id: 'bait', label: '1 · Bait or Bite', note: 'Hammerhead bites a chunk out of Bait while the orange fish dashes clear', peak: 2.5, hour: 13 },
  { id: 'fin', label: '2 · Fin for Fin', note: 'P1 amber and P2 pink tints as fish and hammerhead circle to swap', peak: 1.1, hour: 13 },
  { id: 'outgulp', label: '3 · Outgulp', note: 'Orange fish swells as it gulps reef fry ahead of the surfacing shark', peak: 2.1, hour: 13 },
  { id: 'sun', label: '4 · Bite the Sun', note: 'Hammerhead chomps a jagged crescent right out of the setting sun', peak: 2.4, hour: 18 },
  { id: 'bolt', label: '5 · Bite & Bolt', note: 'Orange fish bolts in a trail of bubbles while jaws lunge below', peak: 1.5, hour: 13 },
  { id: 'reef', label: '6 · Reef & Teeth', note: 'Sunlit foam wordmark framed by giant pixel teeth snapping from the deep', peak: 1.8, hour: 13 },
  { id: 'ulp', label: '7 · Ulp! (orig)', note: 'Original Gulp! -> hammerhead steals the G leaving ulp!', peak: 2.6, hour: 13 },
];

/* ------------------------------------------------------------------ bubble-foam lettering */

type Stroke = readonly (readonly [number, number])[];
const LETTERS: Readonly<Record<string, { wide: number; strokes: readonly Stroke[] }>> = {
  B: { wide: 20, strokes: [[[1, 1], [1, 15], [1, 30]], [[1, 1], [13, 1], [19, 7], [13, 14], [1, 14]], [[1, 14], [15, 14], [20, 22], [14, 30], [1, 30]]] },
  F: { wide: 17, strokes: [[[1, 1], [1, 15], [1, 30]], [[1, 1], [9, 1], [17, 1]], [[1, 15], [8, 15], [14, 15]]] },
  G: { wide: 25, strokes: [[[24, 6], [16, 1], [6, 4], [2, 15], [6, 27], [16, 30], [24, 26], [25, 18], [17, 18]]] },
  O: { wide: 23, strokes: [[[12, 1], [3, 6], [0, 15], [3, 25], [12, 30], [20, 25], [23, 15], [20, 6], [12, 1]]] },
  R: { wide: 20, strokes: [[[1, 1], [1, 15], [1, 30]], [[1, 1], [13, 1], [19, 8], [13, 16], [1, 16]], [[10, 16], [15, 23], [20, 30]]] },
  S: { wide: 19, strokes: [[[18, 5], [11, 1], [3, 4], [2, 11], [10, 15], [18, 19], [18, 26], [10, 30], [1, 27]]] },
  T: { wide: 20, strokes: [[[0, 1], [10, 1], [20, 1]], [[10, 1], [10, 15], [10, 30]]] },
  a: { wide: 15, strokes: [[[15, 16], [8, 11], [1, 16], [1, 25], [8, 30], [15, 25]], [[15, 12], [15, 30]]] },
  b: { wide: 16, strokes: [[[1, 0], [1, 15], [1, 30]], [[1, 16], [8, 11], [16, 16], [15, 26], [8, 30], [1, 26]]] },
  e: { wide: 15, strokes: [[[1, 21], [15, 20], [13, 13], [8, 11], [1, 16], [1, 25], [8, 30], [15, 27]]] },
  f: { wide: 12, strokes: [[[12, 2], [7, 1], [5, 8], [5, 19], [5, 30]], [[0, 13], [6, 13], [11, 13]]] },
  g: { wide: 15, strokes: [[[15, 16], [8, 11], [1, 16], [1, 25], [8, 30], [15, 25]], [[15, 12], [15, 31], [11, 40], [4, 41], [1, 38]]] },
  h: { wide: 15, strokes: [[[1, 0], [1, 15], [1, 30]], [[1, 17], [8, 11], [14, 15], [15, 22], [15, 30]]] },
  i: { wide: 0, strokes: [[[0, 12], [0, 21], [0, 30]], [[0, 2.5], [0, 3.2]]] },
  l: { wide: 0, strokes: [[[0, 0], [0, 14], [0, 30]]] },
  n: { wide: 15, strokes: [[[1, 12], [1, 21], [1, 30]], [[1, 17], [8, 11], [14, 15], [15, 22], [15, 30]]] },
  o: { wide: 15, strokes: [[[8, 11], [1, 16], [1, 25], [8, 30], [15, 25], [15, 16], [8, 11]]] },
  p: { wide: 16, strokes: [[[0, 12], [0, 28], [0, 41]], [[0, 16], [8, 11], [16, 16], [15, 26], [8, 30], [0, 26]]] },
  r: { wide: 11, strokes: [[[1, 12], [1, 21], [1, 30]], [[1, 17], [6, 11], [11, 12]]] },
  s: { wide: 14, strokes: [[[14, 14], [7, 11], [1, 15], [7, 20], [14, 25], [8, 30], [0, 28]]] },
  t: { wide: 11, strokes: [[[4, 3], [4, 17], [5, 28], [11, 30]], [[0, 12], [5, 12], [11, 12]]] },
  u: { wide: 15, strokes: [[[1, 12], [0, 23], [5, 30], [13, 27], [15, 12]], [[15, 12], [15, 30]]] },
  '&': { wide: 21, strokes: [[[20, 29], [11, 18], [5, 9], [6, 2], [12, 1], [16, 5], [12, 12], [3, 18], [1, 25], [7, 30], [15, 27], [20, 19]]] },
  '!': { wide: 0, strokes: [[[0, 0], [0, 18]], [[0, 28.5], [0, 29]]] },
  ' ': { wide: 10, strokes: [] },
};

interface Tone { hi: Color; mid: Color; low: Color; line: Color }
const FOAM: Tone = { hi: P.foam[2], mid: P.foam[0], low: P.sea[1], line: P.sea[8] };
const GOLD: Tone = { hi: P.gold[5], mid: P.gold[4], low: P.gold[2], line: P.sea[8] };
const P1: Tone = { hi: ink('#fff0cf'), mid: ink('#ffbe70'), low: ink('#d8803c'), line: P.sea[8] };
const P2: Tone = { hi: ink('#ffe3f6'), mid: ink('#f3a3e0'), low: ink('#b866a8'), line: P.sea[8] };
const ORANGE: Tone = { hi: ink('#ffd49e'), mid: ink('#ff8744'), low: ink('#c94726'), line: P.sea[8] };

interface Glyph { w: number; h: number; mask: Uint8Array; px: Uint32Array }

function sweep(points: Stroke, visit: (x: number, y: number) => void): void {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const on = (k: 0 | 1, t: number) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    for (let s = 0; s <= 40; s++) visit(on(0, s / 40), on(1, s / 40));
  }
}

function shade(w: number, h: number, on: (x: number, y: number) => boolean, tone: Tone): Glyph {
  const mask = new Uint8Array(w * h), px = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) mask[y * w + x] = 1;
  const has = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (has(x, y)) px[y * w + x] = !has(x, y + 2) ? tone.low : !has(x + 1, y + 1) || !has(x, y + 3) ? tone.mid : tone.hi;
    else {
      let edge = false;
      for (let j = -2; j <= 2 && !edge; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + Math.abs(j) < 4 && has(x + i, y + j)) { edge = true; break; }
      if (edge) px[y * w + x] = tone.line;
    }
  }
  return { w, h, mask, px };
}

function word(text: string, scale = 1, tone: Tone = FOAM): Glyph {
  const WIDE = 1.15 * scale, TALL = 1.05 * scale, GAP = 10.5, BRUSH = 3.2 * scale, EDGE = Math.ceil(BRUSH) + 3;
  const strokes: [number, number][][] = [];
  let along = 0, foot = 30;
  for (const ch of text) {
    const def = LETTERS[ch];
    if (!def) continue;
    for (const s of def.strokes) strokes.push(s.map(([x, y]) => { foot = Math.max(foot, y); return [(along + x) * WIDE + EDGE, y * TALL + EDGE]; }));
    along += def.wide + GAP;
  }
  const w = Math.ceil(Math.max(1, along - GAP) * WIDE) + EDGE * 2, h = Math.ceil(foot * TALL) + EDGE * 2;
  const air = new Uint8Array(w * h);
  for (const s of strokes) sweep(s, (x, y) => {
    for (let j = Math.ceil(y - BRUSH); j <= y + BRUSH; j++) for (let i = Math.ceil(x - BRUSH); i <= x + BRUSH; i++)
      if (i >= 0 && j >= 0 && i < w && j < h && (i - x) ** 2 + (j - y) ** 2 <= BRUSH * BRUSH) air[j * w + i] = 1;
  });
  return shade(w, h, (x, y) => air[y * w + x] === 1, tone);
}

function bitten(g: Glyph, bx: number, by: number, r: number, tone: Tone): Glyph {
  return shade(g.w, g.h, (x, y) => {
    if (!g.mask[y * g.w + x]) return false;
    const dx = x - bx, dy = y - by, tooth = Math.abs((Math.atan2(dy, dx) * 2.8 + 40) % 1 - .5) * 2;
    return Math.hypot(dx, dy) > r + tooth * 5;
  }, tone);
}

/* ------------------------------------------------------------------ pixel canvas helpers */

export class Sheet {
  readonly px: Uint32Array<ArrayBuffer>;
  constructor(readonly w: number, readonly h: number) { this.px = new Uint32Array(w * h); }
  dot(x: number, y: number, c: Color): void {
    const ix = Math.round(x), iy = Math.round(y);
    if (c && ix >= 0 && iy >= 0 && ix < this.w && iy < this.h) this.px[iy * this.w + ix] = c;
  }
  glyph(g: Glyph, x: number, y: number): void {
    const ox = Math.round(x), oy = Math.round(y);
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
      const c = g.px[j * g.w + i];
      if (c) this.dot(ox + i, oy + j, c);
    }
  }
  bubble(x: number, y: number, r: number, rim: Color = P.foam[2]): void {
    const out = Math.ceil(r) + 1;
    for (let j = -out; j <= out; j++) for (let i = -out; i <= out; i++) {
      const d = Math.hypot(i, j);
      if (d <= r + 1.2) this.dot(x + i, y + j, d > r + .25 ? P.sea[8] : r >= 3 && j === -1 && (i === -1 || i === -2) ? P.foam[2] : d > r * .68 ? rim : P.sea[2]);
    }
  }
  shark(x: number, y: number, h: number, size: number, beat: number): void {
    const cos = Math.cos(h), sin = Math.sin(h), r = Math.ceil(44 * size), sun = -sin * -.5 + cos * -.8 > 0 ? 1 : -1;
    const at = (i: number, j: number): Color => {
      const dy = j / .86, a = (i * cos + dy * sin) / size, back = clamp((12 - a) / 53);
      return hammerhead(a, (dy * cos - i * sin) / size - Math.sin(beat - back * 2.4) * back * back * 9, sun);
    };
    const X = Math.round(x), Y = Math.round(y);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const c = at(i, j);
      if (c) this.dot(X + i, Y + j, c);
      else if (at(i, j + 1)) this.dot(X + i, Y + j, P.sea[2]);
      else if (at(i, j - 1) || at(i - 1, j) || at(i, j - 2)) this.dot(X + i, Y + j, P.sea[8]);
    }
  }
  fish(x: number, y: number, h: number, beat: number, full = 0, len = 34): void {
    const art = orangeFish(len, full), X = Math.round(x), Y = Math.round(y);
    const box = new Map<number, Color>();
    drawAbove(art, h, beat, 0, (dx, dy, c) => { if (c) box.set((dy + 60) * 128 + (dx + 60), c); }, 0, .65);
    for (const [k, c] of box) {
      const dx = (k % 128) - 60, dy = Math.floor(k / 128) - 60;
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!box.has((dy + oy + 60) * 128 + (dx + ox + 60))) this.dot(X + dx + ox, Y + dy + oy, P.sea[8]);
      this.dot(X + dx, Y + dy, c);
    }
  }
  sun(cx: number, cy: number, r: number, t: number, bite?: { x: number; y: number; r: number }): void {
    const tones = [P.gold[5], P.gold[4], ink('#ffb854'), ink('#f57e4c')];
    for (let j = -r - 2; j <= r + 2; j++) for (let i = -r - 2; i <= r + 2; i++) {
      const d = Math.hypot(i, j);
      if (d > r + 2) continue;
      if (bite) {
        const dx = i - bite.x, dy = j - bite.y, tooth = Math.abs((Math.atan2(dy, dx) * 3 + 40) % 1 - .5) * 2;
        if (Math.hypot(dx, dy) < bite.r + tooth * 4.5) continue;
      }
      if (d > r) { this.dot(cx + i, cy + j, P.sea[8]); continue; }
      const sway = j > 4 && (j + Math.floor(t * 2)) % 5 === 0 ? Math.round(Math.sin(j * .7 + t * 2.5)) : 0;
      const idx = clamp(Math.floor(((j / r + 1) * .5) * tones.length), 0, tones.length - 1);
      this.dot(cx + i + sway, cy + j, tones[idx]);
    }
  }
  teethRow(yLip: number, dir: 1 | -1, open: number): void {
    const gumDepth = Math.round(14 * (1 - open));
    if (gumDepth <= 0) return;
    const toothW = 22, toothH = Math.round(18 * (1 - open));
    for (let x = 0; x < this.w; x++) {
      const curve = Math.round((((x - this.w / 2) / (this.w / 2)) ** 2) * 10);
      const lip = yLip + dir * curve;
      for (let d = 0; d < gumDepth + 8; d++) {
        const y = lip - dir * d;
        this.dot(x, y, d < 2 ? P.pink[2] : d < 6 ? P.pink[1] : d < 11 ? P.pink[0] : P.sea[8]);
      }
      const phase = ((x + (dir < 0 ? toothW / 2 : 0)) % toothW) / toothW;
      const tri = 1 - Math.abs(phase - .5) * 2;
      const len = Math.round(tri * toothH);
      for (let d = 0; d < len; d++) {
        const y = lip + dir * d;
        this.dot(x, y, d >= len - 2 ? P.sea[8] : phase > .55 ? P.birch[3] : P.birch[4]);
      }
    }
  }
  crumbs(cx: number, cy: number, k: number, c0: Color = P.foam[2], c1: Color = P.foam[0]): void {
    if (k <= 0 || k >= 1) return;
    for (let n = 0; n < 18; n++) {
      const a = hash(n, 3) * TAU, d = 8 + (1 - (1 - k) ** 2) * (14 + hash(n, 5) * 28);
      if (hash(n, 9) > k) {
        const x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d), c = n % 2 ? c0 : c1;
        this.dot(x, y, c); this.dot(x + 1, y, c); this.dot(x, y + 1, c); this.dot(x + 1, y + 1, c);
      }
    }
  }
}

/* ------------------------------------------------------------------ pre-built glyphs */

const G = {
  bait: word('Bait', .92, FOAM),
  baitBitten: bitten(word('Bait', .92, FOAM), 76, 13, 9, FOAM),
  or: word('or', .62, GOLD),
  bite: word('Bite', .92, ORANGE),
  fin1: word('Fin', .92, P1),
  forWord: word('for', .62, FOAM),
  fin2: word('Fin', .92, P2),
  outgulp: word('Outgulp', .94, FOAM),
  biteSun1: word('Bite', .88, FOAM),
  theSun: word('the', .58, GOLD),
  sunWord: word('Sun', .92, GOLD),
  biteBolt1: word('Bite', .9, FOAM),
  amp: word('&', .8, GOLD),
  bolt: word('Bolt', .9, ORANGE),
  reef: word('Reef', .88, FOAM),
  teeth: word('Teeth', .88, FOAM),
  ulpG: word('G', 1, FOAM),
  ulpRest: word('ulp!', 1, FOAM),
};

/* ------------------------------------------------------------------ per-brand scenes */

export function drawBrand(s: Sheet, pick: Pick, t: number): void {
  const cx = Math.round(s.w / 2), cy = Math.round(s.h / 2) - 4;

  if (pick === 'bait') {
    const biteT = clamp((t - .5) / .8), after = clamp((t - 1.3) / 1.1);
    const gap = 5, totalW = G.bait.w + G.or.w + G.bite.w + gap * 2;
    const x0 = cx - Math.round(totalW / 2), y0 = cy - Math.round(G.bait.h / 2);
    const sharkX = after ? lerp(x0 + G.bait.w + 38, x0 + G.bait.w - 4, smooth(after)) : lerp(s.w + 90, x0 + G.bait.w + 38, biteT);
    const sharkY = after ? lerp(y0 + 18, y0 + 52, smooth(after)) : y0 + 18;
    const shake = after > 0 && after < .4 ? Math.round(Math.sin(t * 60)) : 0;
    s.shark(sharkX, sharkY, Math.PI - .32 * smooth(after), 1.4, t * 7);
    s.fish(lerp(x0 - 20, x0 + totalW + 22, smooth(clamp((t - .2) / 1.8))), y0 - 16 + Math.sin(t * 4) * 3, -.08, t * 11, .15, 34);
    for (let k = 0; k < 4; k++) s.bubble(x0 - 8 + k * 11, y0 - 12 + Math.sin(t * 3 + k) * 2, 3.2 - k * .4, ink('#ffbe70'));
    s.glyph(after > 0 ? G.baitBitten : G.bait, x0 + shake, y0);
    s.glyph(G.or, x0 + G.bait.w + gap, y0 + 10);
    s.glyph(G.bite, x0 + G.bait.w + G.or.w + gap * 2, y0);
    s.crumbs(x0 + 76, y0 + 13, after);
    return;
  }

  if (pick === 'fin') {
    const ang = t * .9, rx = 86, ry = 38;
    const fx = cx + Math.cos(ang) * rx, fy = cy + Math.sin(ang) * ry;
    const sx = cx + Math.cos(ang + Math.PI) * rx, sy = cy + Math.sin(ang + Math.PI) * ry;
    s.sun(cx, cy, 28, t);
    s.shark(sx, sy, Math.atan2(Math.cos(ang + Math.PI) * ry, -Math.sin(ang + Math.PI) * rx), 1.3, t * 6);
    s.fish(fx, fy, Math.atan2(Math.cos(ang) * ry, -Math.sin(ang) * rx), t * 11, .3, 36);
    const gap = 5, totalW = G.fin1.w + G.forWord.w + G.fin2.w + gap * 2, x0 = cx - Math.round(totalW / 2), y0 = cy - Math.round(G.fin1.h / 2);
    s.glyph(G.fin1, x0, y0);
    s.glyph(G.forWord, x0 + G.fin1.w + gap, y0 + 10);
    s.glyph(G.fin2, x0 + G.fin1.w + G.forWord.w + gap * 2, y0);
    return;
  }

  if (pick === 'outgulp') {
    const grow = smooth(clamp((t - .3) / 1.4));
    const x0 = cx - Math.round(G.outgulp.w / 2), y0 = cy - Math.round(G.outgulp.h / 2);
    s.shark(lerp(cx + 150, cx + 22, smooth(clamp((t - .6) / 1.5))), cy + 34, Math.PI + .1, 1.65, t * 6.5);
    const fx = lerp(x0 - 30, cx + 62, grow);
    s.fish(fx, y0 - 14 + Math.sin(t * 5) * 2, .05, t * 12, grow, 38);
    for (let k = 0; k < 5; k++) s.bubble(fx - 26 - k * 9, y0 - 12 + Math.sin(t * 4 + k) * 3, 3.6 - k * .45, P.foam[2]);
    s.glyph(G.outgulp, x0, y0 + Math.round(Math.sin(t * 2.5) * 1.5));
    return;
  }

  if (pick === 'sun') {
    const lunge = smooth(clamp((t - .4) / 1.0)), after = clamp((t - 1.35) / 1.0);
    const sunX = cx + 6, sunY = cy - 6;
    s.sun(sunX, sunY, 40, t, after > 0 ? { x: 24, y: -12, r: 18 } : undefined);
    const sx = after ? lerp(sunX + 54, sunX + 6, smooth(after)) : lerp(s.w + 90, sunX + 54, lunge);
    const sy = after ? lerp(sunY - 14, sunY - 38, smooth(after)) : sunY - 14;
    s.shark(sx, sy, Math.PI + .38 * smooth(after), 1.35, t * 6.5);
    s.fish(cx - 58 + Math.sin(t * 1.6) * 18, sunY + 34, -.12, t * 10, .2, 32);
    const gap = 5, w1 = G.biteSun1.w + G.theSun.w + G.sunWord.w + gap * 2, x0 = cx - Math.round(w1 / 2), y0 = cy - Math.round(G.biteSun1.h / 2) + 6;
    s.glyph(G.biteSun1, x0, y0);
    s.glyph(G.theSun, x0 + G.biteSun1.w + gap, y0 + 10);
    s.glyph(G.sunWord, x0 + G.biteSun1.w + G.theSun.w + gap * 2, y0);
    s.crumbs(sunX + 24, sunY - 12, after, P.gold[5], P.gold[3]);
    return;
  }

  if (pick === 'bolt') {
    const bolt = smooth(clamp((t - .2) / 1.2));
    const gap = 5, totalW = G.biteBolt1.w + G.amp.w + G.bolt.w + gap * 2, x0 = cx - Math.round(totalW / 2), y0 = cy - Math.round(G.biteBolt1.h / 2);
    s.shark(lerp(cx - 160, cx - 18, bolt), cy + 32, -.22, 1.5, t * 7.5);
    const fx = lerp(cx - 95, cx + 92, bolt), fy = lerp(cy + 14, cy - 26, bolt);
    for (let k = 0; k < 4; k++) s.bubble(fx - 22 - k * 12, fy + 6 + k * 4, 3.6 - k * .45, ink('#ffbe70'));
    s.fish(fx, fy, -.28, t * 13, 0, 36);
    s.glyph(G.biteBolt1, x0, y0 + 2);
    s.glyph(G.amp, x0 + G.biteBolt1.w + gap, y0 + 3);
    s.glyph(G.bolt, x0 + G.biteBolt1.w + G.amp.w + gap * 2, y0 - 2);
    return;
  }

  if (pick === 'reef') {
    const snap = smooth(clamp((t - .5) / .65));
    const open = 1 - .75 * snap;
    s.shark(cx + 36, cy + 30, Math.PI + .15, 1.35, t * 5.5);
    s.fish(cx - 56 + Math.sin(t * 2) * 14, cy - 28, .1, t * 10, .25, 34);
    const gap = 5, totalW = G.reef.w + G.amp.w + G.teeth.w + gap * 2, x0 = cx - Math.round(totalW / 2), y0 = cy - Math.round(G.reef.h / 2);
    s.glyph(G.reef, x0, y0);
    s.glyph(G.amp, x0 + G.reef.w + gap, y0 + 2);
    s.glyph(G.teeth, x0 + G.reef.w + G.amp.w + gap * 2, y0);
    s.teethRow(4, 1, open);
    s.teethRow(s.h - 5, -1, open);
    return;
  }

  const came = clamp((t - .5) / .9), went = clamp((t - 1.4) / 1.1);
  const totalW = G.ulpG.w + G.ulpRest.w - 4, x0 = cx - Math.round(totalW / 2), y0 = cy - Math.round(G.ulpG.h / 2);
  const sx = went ? lerp(x0 + 58, cx - 10, smooth(went)) : lerp(s.w + 90, x0 + 58, came);
  s.shark(sx, y0 + 24, Math.PI, 1.85, t * 7);
  if (!went) s.glyph(G.ulpG, x0, y0);
  else s.glyph(G.ulpG, sx - 64, y0 - 2);
  s.crumbs(x0 + 18, y0 + 20, went);
  const fear = went > 0 && went < .5 ? Math.round(Math.sin(t * 58)) : 0;
  s.glyph(G.ulpRest, x0 + G.ulpG.w - 4 + fear, y0);
}
