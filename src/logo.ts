/*
 * The name, drawn once and used everywhere: the outline of each letter, how they stand together, and the bite out of the U.
 * The game cuts it out in its own pixels (name.ts). Shops and posters have it as shapes of any size (mockups/art-logo.ts).
 */
export type P2 = readonly [number, number];

/** Outlines, 100 high from the top down. The first is the letter, the rest are holes in it. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  S: ['M75 7 L70 37 C60 30 51 28 44 28 C37 28 35 30 35 33 C35 38 43 39 54 42 C71 47 81 54 81 70 C81 91 65 102 40 102 C25 102 11 99 1 93 L6 63 C18 71 30 74 38 74 C45 74 47 72 47 69 C47 64 40 62 29 59 C11 54 1 46 1 31 C1 11 17 -2 43 -2 C56 -2 67 2 75 7 Z'],
  O: ['M49 -3 C82 -3 98 18 98 50 C98 83 81 103 49 103 C16 103 0 83 0 50 C0 18 17 -3 49 -3 Z', 'M49 28 C59 28 65 37 65 50 C65 64 59 73 49 73 C39 73 33 64 33 50 C33 37 39 28 49 28 Z'],
  R: ['M4 1 L47 0 C73 0 85 13 85 33 C85 47 78 57 67 62 L90 99 L54 101 L38 69 L36 69 L36 100 L2 99 Z', 'M34 24 L44 24 C52 24 55 28 55 34 C55 41 51 45 44 45 L34 45 Z'],
  Y: ['M0 2 L35 0 L47 31 L59 0 L94 2 L63 61 L62 100 L30 100 L31 61 Z'],
  I: ['M2 1 L37 0 L35 100 L4 99 Z'],
  A: ['M27 0 L64 1 L94 99 L60 101 L56 84 L36 84 L32 101 L0 98 Z', 'M46 28 L54 62 L38 62 Z'],
  T: ['M0 2 L80 0 L78 32 L56 31 L54 101 L23 99 L25 32 L2 33 Z'],
  E: ['M4 1 L68 0 L66 28 L36 28 L36 37 L59 36 L58 62 L35 62 L35 73 L70 71 L67 101 L2 99 Z'],
  P: ['M4 1 L47 0 C74 0 87 13 87 35 C87 57 73 69 47 69 L36 69 L36 100 L2 99 Z', 'M34 24 L45 24 C53 24 56 28 56 34 C56 41 52 45 45 45 L34 45 Z'],
  L: ['M4 1 L38 0 L37 69 L72 68 L69 101 L2 99 Z'],
  U: ['M2 2 L36 0 L36 58 C36 68 40 72 47 72 C54 72 58 68 58 58 L58 0 L92 2 L91 60 C90 88 74 103 46 103 C19 103 4 88 3 60 Z'],
};
/** The path as a ring of points. */
function ring(path: string): P2[] {
  const out: P2[] = [], n = path.match(/[MLCZ]|-?[\d.]+/g)!;
  let at: P2 = [0, 0];
  for (let i = 0; i < n.length;) {
    const go = n[i++], take = (): P2 => [+n[i++], +n[i++]];
    if (go === 'M' || go === 'L') out.push(at = take());
    else if (go === 'C') {
      const a = at, b = take(), c = take(), d = take();
      for (let k = 1; k <= 32; k++) { const t = k / 32, u = 1 - t; out.push([0, 1].map(j => u ** 3 * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t ** 3 * d[j]) as unknown as P2); }
      at = d;
    }
  }
  if (Math.hypot(out[0][0] - out.at(-1)![0], out[0][1] - out.at(-1)![1]) < .01) out.pop();
  return out;
}
const within = ([x, y]: P2, r: readonly P2[]): boolean => { let is = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) is = !is; return is; };

/** Without the points that lie on a straight line between their neighbours. */
const spare = (r: readonly P2[]): P2[] => r.filter((p, i) => { const a = r[i - 1], b = r[i + 1]; return !a || !b || Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > .004; });

/** The mouthful that is gone from the U. It comes out of its side, so that both its arms still stand up. */
const BITE = { x: 107, y: 42, r: 29, teeth: 9, turn: .1 } as const;
/** The ring without the bite, and the marks of teeth that it leaves. */
function bitten(whole: readonly P2[]): { ring: P2[]; marks: P2[] } {
  const { x, y, r, teeth, turn } = BITE, m = r * Math.PI / teeth * 1.08;
  const rim = (a: number): number => { let far: number = r; for (let i = 0; i < teeth; i++) { const b = turn + i / teeth * Math.PI * 2, along = Math.cos(a - b) * r, off = m * m - (Math.sin(a - b) * r) ** 2; if (off > 0) far = Math.max(far, along + Math.sqrt(off)); } return far; };
  const fine = whole.flatMap((p, i) => { const q = whole[(i + 1) % whole.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) * 2)); return Array.from({ length: n }, (_, k): P2 => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
  const gone = fine.map(([px, py]) => Math.hypot(px - x, py - y) < rim(Math.atan2(py - y, px - x))), start = gone.findIndex((g, i) => !g && gone.at(i - 1)!);
  const kept = [...fine.slice(start), ...fine.slice(0, start)].filter((_, i) => !gone[(i + start) % fine.length]), angle = (p: P2) => Math.atan2(p[1] - y, p[0] - x);
  const from = angle(kept.at(-1)!), n = 120, round = (way: number): P2[] => { let by = (angle(kept[0]) - from) * way; while (by < 0) by += Math.PI * 2; return Array.from({ length: n + 1 }, (_, i): P2 => { const a = from + way * by * i / n, d = rim(a); return [x + Math.cos(a) * d, y + Math.sin(a) * d]; }); };
  const one = round(1), marks = within(one[n / 2], whole) ? one : round(-1);
  return { ring: spare([...kept, ...marks]), marks: spare(marks) };
}

/** `mark` is where a bite's edge is. */
export interface Letter { readonly rings: readonly (readonly P2[])[]; readonly mark?: readonly P2[]; readonly hot: boolean }
/** One line: its left edge, its top and how high it is, in hundredths of a letter of size 1. `whole` is before anybody had a bite of it. */
export interface Row { readonly text: string; readonly x: number; readonly y: number; readonly tall: number; readonly hot?: boolean; readonly whole?: boolean; /** Stood up straight, for small letters. */ readonly straight?: boolean }

/** How much closer some pairs sit than the rest. */
const KERN: Readonly<Record<string, number>> = { SO: -1, OR: -1, RR: 0, RY: -9, 'I ': 0, AT: -17, TE: -2, YO: -11, OU: 1, 'S ': -4, TO: -9, LA: -7, AY: -17 };
const HOP = [2, -3, 2, -2, 3], LEAN = [-.05, .03, -.025, .035, -.03], GAP = 7, SPACE = 26;
const wide = (c: string): number => Math.max(...ring(GLYPHS[c][0]).map(p => p[0]));
/** How wide a line of size 1 is. */
const long = (text: string): number => [...text].reduce((s, c, i) => s + (c === ' ' ? SPACE : wide(c)) + (i < text.length - 1 ? GAP + (KERN[c + text[i + 1]] ?? 0) : 0), 0);

function set({ text, x, y, tall, hot = false, whole = false, straight = false }: Row, row: number): Letter[] {
  let along = 0;
  return [...text].flatMap((c, i): Letter[] => {
    const from = along, w = c === ' ' ? SPACE : wide(c), k = (i + row * 2) % 5, lean = straight ? 0 : LEAN[k], hop = straight ? 0 : HOP[k], cs = Math.cos(lean), sn = Math.sin(lean);
    along += w + GAP + (KERN[c + (text[i + 1] ?? '')] ?? 0);
    if (c === ' ') return [];
    // Leaned over round its own middle.
    const put = ([px, py]: P2): P2 => { const a = px - w / 2, b = py - 50; return [x + (from + w / 2 + a * cs - b * sn) * tall, y + (50 + hop + a * sn + b * cs) * tall]; };
    const rings = GLYPHS[c].map(ring), bit = c === 'U' && !whole ? bitten(rings[0]) : null;
    return [{ rings: (bit ? [bit.ring] : rings).map(r => r.map(put)), mark: bit?.marks.map(put), hot }];
  });
}
/** The outlines of all that these lines say. */
export const lettersOf = (rows: readonly Row[]): readonly Letter[] => rows.flatMap(set);

/** A line that is `across` wide, or `tall` high and in the middle of 0 to `across`. */
const filled = (text: string, x: number, y: number, across: number, hot = false): Row => ({ text, x, y, tall: across / long(text), hot });
const middled = (text: string, across: number, y: number, tall: number): Row => ({ text, x: (across - long(text) * tall) / 2, y, tall });
/** The logo, and the same for strips that are too low for it. */
export const TALL: readonly Row[] = [middled('SORRY', 540, 0, 1.06), middled('I ATE', 532, 121, 1.2), filled('YOU', 0, 256, 540, true)];
export const BROAD: readonly Row[] = [filled('SORRY', 0, 0, 400), filled('I ATE', 0, 100, 400), filled('YOU', 425, -4, 640, true)];
