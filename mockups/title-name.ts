import { WIDE, drawn } from './art-logo';

/* The logo, taken apart so that each letter can move, with a last one that is whole until somebody has a bite of it. */
const LETTERS = 12;

/** The parts of each letter: what is behind all of them, and the letter itself. */
function parts(svg: string, ids: string): { root: SVGSVGElement; behind: Element[]; letters: Element[][]; defs: Element } {
  const root = new DOMParser().parseFromString(svg.replaceAll(/(href="#|url\(#|id=")f(\d)/g, `$1${ids}$2`), 'image/svg+xml').documentElement as unknown as SVGSVGElement;
  const [defs, back, ...rest] = [...root.children], letters: Element[][] = [];
  let at = 0;
  for (const el of rest) {
    // What names no letter belongs to the one before it.
    const of = (el.getAttribute('href') ?? el.getAttribute('clip-path') ?? '').match(/\d+/);
    if (of) at = +of[0];
    (letters[at] ??= []).push(el);
  }
  return { root, behind: [...back.children], letters, defs };
}
const group = (className: string, inside: readonly Element[], i: number): SVGGElement => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', className); g.style.setProperty('--i', String(i)); g.append(...inside); return g; };

export function name(): { readonly el: SVGSVGElement; readonly tall: number; /** Shakes the letters, most where it was hit: 0 is at the left, 1 at the right. */ rattle(at: number, by?: number): void } {
  const before = drawn({ ...WIDE, rows: WIDE.rows.map(r => ({ ...r, whole: true })) }), whole = parts(before.svg, 'w'), bitten = parts(drawn(WIDE).svg, 'b'), last = LETTERS - 1, back = whole.root.children[1];
  const { root } = whole;
  root.removeAttribute('width'); root.removeAttribute('height');
  whole.defs.append(...bitten.defs.children);
  // All that is behind stays behind every letter.
  const behind = whole.behind.map((el, i) => (i < last ? group('letter', [el], i) : group('letter', [group('whole', [el], i), group('bitten-off', [bitten.behind[i]], i)], i)));
  const letters = whole.letters.map((els, i) => (i < last ? group('letter', els, i) : group('letter', [group('whole', els, i), group('bitten-off', bitten.letters[i], i)], i)));
  back.replaceChildren(...behind);
  root.replaceChildren(whole.defs, back, ...letters);
  return {
    el: root, tall: before.h / before.w,
    rattle(at, by = 1) {
      const box = root.getBoundingClientRect();
      const far = letters.map(l => { const b = l.getBoundingClientRect(); return Math.abs((b.x + b.width / 2 - box.x) / box.width - at); });
      for (const set of [behind, letters]) set.forEach((g, i) => {
        const k = by * Math.exp(-far[i] * 2.2), s = i % 2 ? 1 : -1;
        g.animate({ transform: ['none', `translateY(${15 * k}px) rotate(${4 * k * s}deg) scale(${1 + .07 * k}, ${1 - .1 * k})`, `translateY(${-9 * k}px) rotate(${-3 * k * s}deg)`, `translateY(${4 * k}px) rotate(${1.5 * k * s}deg)`, 'none'], offset: [0, .16, .42, .7, 1] }, { duration: 520, delay: far[i] * 110, easing: 'ease-out' });
      });
    },
  };
}
