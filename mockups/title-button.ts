import { drawn } from './art-logo';

/* One big button, cut from the same stuff as the name: a slab with a side to it, that goes down when it is pressed. */
const INK = '#090d24', FACE = '#ff4a3a', LIGHT = '#ff8f6b', SIDE = '#a81a35', DEEP = 17, FAT = 9;

export function button(says: string, name: string): HTMLButtonElement {
  const words = drawn({ rows: [{ text: says, x: 0, y: 0, tall: .62 }], deep: [5, 5], fat: 4.5, line: 2.6 }), w = Math.ceil(words.w + 92), h = Math.ceil(words.h + 46), pad = FAT + 1, r = 32;
  // A little askew, as everything here is cut by hand.
  const slab = (x: number, y: number, a: number, b: number, q: number) => `M${x + q} ${y + 3}L${x + a - q} ${y}Q${x + a} ${y} ${x + a - 1} ${y + q}L${x + a - 4} ${y + b - q}Q${x + a - 4} ${y + b} ${x + a - q - 4} ${y + b - 1}L${x + q + 3} ${y + b}Q${x + 3} ${y + b} ${x + 2} ${y + b - q}L${x} ${y + q}Q${x} ${y + 3} ${x + q} ${y + 3}Z`;
  const face = slab(0, 0, w, h, r), el = document.createElement('button');
  const text = words.svg.replace('<svg ', `<svg x="${(w - words.w) / 2 - 1}" y="${(h - words.h) / 2 + 1}" `).replace(/viewBox="([^"]+)" width="[^"]+" height="[^"]+"/, `viewBox="$1" width="${words.w}" height="${words.h}"`).replaceAll(/(href="#|url\(#|id=")f(\d)/g, '$1p$2');
  el.type = 'button'; el.ariaLabel = name;
  el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${w + pad * 2} ${h + DEEP + pad * 2}" aria-hidden="true">`
    + `<g fill="${SIDE}" stroke="${INK}" stroke-width="${FAT * 2}" stroke-linejoin="round" paint-order="stroke"><path d="${face}" transform="translate(0 ${DEEP})"/></g>`
    + `<g class="top"><path d="${face}" fill="${FACE}" stroke="${INK}" stroke-width="${FAT * 2}" stroke-linejoin="round" paint-order="stroke"/><clipPath id="slab"><path d="${face}"/></clipPath>`
    + `<g clip-path="url(#slab)"><path d="${face}" fill="${LIGHT}"/><path d="${face}" fill="${FACE}" transform="translate(4 6)"/></g>${text}</g></svg>`;
  el.style.setProperty('--shape', String((w + pad * 2) / (h + DEEP + pad * 2)));
  return el;
}
