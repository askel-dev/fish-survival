import { BROAD, TALL, lettersOf, type P2, type Row } from '../src/logo';

/*
 * The name (src/logo.ts) for everything outside the game: flat shapes with their depth always going the same way, so that it is the
 * same logo in a shop, on a poster and in a corner. `STACK` is the logo; `WIDE` is for strips that are too low for it. It is made as
 * SVG, which every size is drawn from.
 */
interface Lockup { readonly rows: readonly Row[]; /** How far back it goes, right and down. */ readonly deep: P2; /** The line round all of it. */ readonly fat: number; readonly line: number }

const n = (v: number): string => String(Math.round(v * 100) / 100);
const path = (r: readonly P2[], shut = true): string => `M${r.map(p => `${n(p[0])} ${n(p[1])}`).join('L')}${shut ? 'Z' : ''}`;
const area = (r: readonly P2[]): number => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0);
const round = (r: readonly P2[], way: number): readonly P2[] => area(r) * way < 0 ? [...r].reverse() : r;
const moved = (r: readonly P2[], [x, y]: P2, by = 1): P2[] => r.map(p => [p[0] + x * by, p[1] + y * by]);
/** All that a line covers on its way to `deep`. */
const swept = (r: readonly P2[], deep: P2, shut = true): string => r.slice(0, shut ? undefined : -1).map((p, i) => { const q = r[(i + 1) % r.length]; return path(round([p, q, [q[0] + deep[0], q[1] + deep[1]], [p[0] + deep[0], p[1] + deep[1]]], 1)); }).join('');

const INK = '#090d24', PAPER = { face: '#fff4d8', light: '#ffffff', side: '#5159a8' }, FISH = { face: '#ff9a24', light: '#ffe873', side: '#d42f1c' }, FLESH = { face: '#fff4cf', side: '#f2b06a' };

const INKED = { deep: [12, 11], fat: 11, line: 3.4 } as const;
export const STACK: Lockup = { ...INKED, rows: TALL };
export const WIDE: Lockup = { ...INKED, rows: BROAD };

/** The logo as SVG, and how big it is. */
export function drawn({ rows, deep, fat, line }: Lockup): { svg: string; w: number; h: number } {
  const letters = lettersOf(rows), all = letters.flatMap(l => l.rings.flatMap(r => [...r, ...moved(r, deep)])), pad = fat + 2;
  const x0 = Math.min(...all.map(p => p[0])) - pad, y0 = Math.min(...all.map(p => p[1])) - pad, w = Math.max(...all.map(p => p[0])) + pad - x0, h = Math.max(...all.map(p => p[1])) + pad - y0;
  const shapes = letters.map((l, i) => {
    const rings = l.rings.map((r, k) => round(r, k ? -1 : 1)), face = rings.map(r => path(r)).join('');
    return { ...l, id: `f${i}`, face, block: face + rings.map(r => path(moved(r, deep))).join('') + rings.map(r => swept(r, deep)).join('') };
  });
  const lit = line * .62;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x0)} ${n(y0)} ${n(w)} ${n(h)}" width="${n(w * 4)}" height="${n(h * 4)}" role="img" aria-label="Sorry I Ate You"><defs>${shapes.map(s => `<clipPath id="${s.id}"><use href="#${s.id}f"/></clipPath><path id="${s.id}f" d="${s.face}"/><path id="${s.id}b" d="${s.block}"/>`).join('')}</defs>`
    + `<g fill="${INK}" stroke="${INK}" stroke-width="${n(fat * 2)}" stroke-linejoin="round">${shapes.map(s => `<use href="#${s.id}b"/>`).join('')}</g>`
    + shapes.map(({ id, hot, mark }) => {
      const c = hot ? FISH : PAPER;
      return `<use href="#${id}b" fill="${INK}" stroke="${INK}" stroke-width="${n(line * 2)}" stroke-linejoin="round"/><use href="#${id}b" fill="${c.side}"/>${mark ? `<path d="${swept(mark, deep, false)}" fill="${FLESH.side}"/>` : ''}`
        + `<use href="#${id}f" fill="${c.face}" stroke="${INK}" stroke-width="${n(line * 2)}" stroke-linejoin="round"/>`
        // Light along its upper left edges: all of it is light, but for the same shape a little further down and right.
        + `<g clip-path="url(#${id})"><use href="#${id}f" fill="${c.light}"/><use href="#${id}f" fill="${c.face}" transform="translate(${n(lit)} ${n(lit * 1.25)})"/>${mark ? `<path d="${path(mark, false)}" fill="none" stroke="${FLESH.face}" stroke-width="${n(line * 3.4)}" stroke-linejoin="round"/>` : ''}</g>`;
    }).join('') + '</svg>';
  return { svg, w, h };
}
