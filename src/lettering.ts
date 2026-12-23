import { P } from './palette';

/*
 * Big round words, like something blown under water. Each letter is a few strokes of a fat brush through its points;
 * the small text on the page is Nibblet Line (hud.css).
 */
type Stroke = readonly (readonly [x: number, y: number])[];
const LETTERS: Readonly<Record<string, { wide: number; strokes: readonly Stroke[] }>> = {
  F: { wide: 17, strokes: [[[1, 1], [1, 15], [1, 30]], [[1, 1], [9, 1], [17, 1]], [[1, 15], [8, 15], [14, 15]]] },
  G: { wide: 26, strokes: [[[25, 6], [17, 1], [7, 4], [2, 15], [6, 27], [16, 30], [25, 26], [26, 18], [18, 18]]] },
  P: { wide: 20, strokes: [[[1, 1], [1, 15], [1, 30]], [[1, 2], [13, 1], [20, 9], [13, 17], [1, 17]]] },
  a: { wide: 16, strokes: [[[16, 16], [8, 11], [1, 16], [1, 25], [8, 30], [16, 25]], [[16, 12], [16, 30]]] },
  d: { wide: 16, strokes: [[[16, 16], [8, 11], [1, 16], [1, 25], [8, 30], [16, 25]], [[16, 0], [16, 15], [16, 30]]] },
  e: { wide: 16, strokes: [[[1, 21], [16, 20], [14, 13], [8, 11], [1, 16], [1, 25], [8, 30], [16, 27]]] },
  l: { wide: 0, strokes: [[[0, 0], [0, 14], [0, 30]]] },
  p: { wide: 17, strokes: [[[0, 12], [0, 28], [0, 42]], [[0, 16], [8, 11], [17, 16], [16, 26], [8, 30], [0, 26]]] },
  s: { wide: 14, strokes: [[[14, 14], [7, 11], [1, 15], [7, 20], [14, 25], [8, 30], [0, 28]]] },
  t: { wide: 10, strokes: [[[4, 3], [4, 18], [5, 28], [10, 30]], [[0, 12], [5, 12], [10, 12]]] },
  u: { wide: 16, strokes: [[[1, 12], [0, 23], [5, 30], [14, 27], [16, 12]], [[16, 12], [16, 30]]] },
  '!': { wide: 0, strokes: [[[0, 0], [0, 18]], [[0, 28.5], [0, 29]]] },
};
const WIDE = 1.24, TALL = 1.1, GAP = 12, BRUSH = 3.6, EDGE = 7;

export type LetterTone = 'foam' | 'gold';

/** A picture of the word, shown a pixel to an art pixel (`--u` in hud.css). */
export function lettering(word: string, tone: LetterTone = 'foam'): HTMLCanvasElement {
  const strokes: [number, number][][] = [];
  let along = 0, foot = 0;
  for (const letter of word) {
    const { wide, strokes: own } = LETTERS[letter];
    for (const s of own) strokes.push(s.map(([x, y]) => { foot = Math.max(foot, y); return [(along + x) * WIDE + EDGE, y * TALL + EDGE]; }));
    along += wide + GAP;
  }
  const w = Math.ceil((along - GAP) * WIDE) + EDGE * 2, h = Math.ceil(foot * TALL) + EDGE * 2;
  const air = new Uint8Array(w * h);
  for (const s of strokes) sweep(s, (x, y) => {
    for (let j = Math.ceil(y - BRUSH); j <= y + BRUSH; j++) for (let i = Math.ceil(x - BRUSH); i <= x + BRUSH; i++)
      if ((i - x) ** 2 + (j - y) ** 2 <= BRUSH * BRUSH) air[j * w + i] = 1;
  });

  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, picture = g.createImageData(w, h);
  canvas.width = w; canvas.height = h;
  canvas.style.width = `calc(${w} * var(--u))`; canvas.style.height = `calc(${h} * var(--u))`;
  canvas.ariaHidden = 'true';
  const [glint, face, mid, low] = tone === 'gold' ? [P.gold[5], P.gold[4], P.gold[3], P.gold[2]] : [P.foam[2], P.foam[2], P.foam[0], P.sea[1]];
  const out = new Uint32Array(picture.data.buffer), on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && air[y * w + x] > 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // Lit from the upper left, with a line of deep water round it.
    if (on(x, y)) out[y * w + x] = !on(x, y + 2) ? low : !on(x + 1, y + 1) || !on(x, y + 3) ? mid : !on(x - 1, y - 2) ? glint : face;
    else for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + Math.abs(j) < 4 && on(x + i, y + j)) out[y * w + x] = P.sea[8];
  }
  g.putImageData(picture, 0, 0);
  return canvas;
}

/** Walks a smooth curve through the points (Catmull-Rom), in steps shorter than a pixel. */
function sweep(points: readonly [number, number][], visit: (x: number, y: number) => void): void {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const on = (k: 0 | 1, t: number) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    for (let s = 0; s <= 40; s++) visit(on(0, s / 40), on(1, s / 40));
  }
}
