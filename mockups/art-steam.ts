import { add, cross, scale, sub, unit } from '../src/film-space';
import type { View } from '../src/film-stage';
import { bars, capsule, flowers, guilty, plain, sign, stack, strip, type Art } from './art-scenes';

/*
 * The key art cut for every place a Steam page shows it, each at the size Steam asks for. `node tools/art.mjs <folder> 1 steam`
 * makes them. Besides the art they may only have the name on them, and `library-hero` not even that.
 */

/** Seen from further off by `back`, with all of it moved `right` and `up` in the picture. */
export function moved(v: View, back: number, right = 0, up = 0): View {
  const ahead = unit(sub(v.to, v.from)), aside = unit(cross(ahead, [0, 1, 0])), by = add(scale(aside, -right), [0, -up, 0]);
  return { ...v, from: add(add(v.from, by), scale(ahead, -back)), to: add(v.to, by) };
}
/** Only the water, for behind a page that has a lot on it already. */
const BEHIND = plain('Page background', 1438, 810, 0, () => ({ ...guilty(0), bodies: [], bits: [] }));

export const STEAM = {
  'header-capsule': plain('Header', 920, 430, 0, t => capsule(t), { logo: stack, x: 709, y: 215, wide: 407 }),
  'small-capsule': plain('Small', 462, 174, 0, t => moved(guilty(t), -2.2, 0, -.55), { logo: strip, x: 231, y: 117, wide: 446 }),
  'main-capsule': plain('Main', 1232, 706, 0, guilty, { logo: stack, x: 262, y: 500, wide: 440 }),
  'vertical-capsule': plain('Vertical', 748, 896, 0, t => moved(guilty(t), 6.4, -.15, 1.35), { logo: stack, x: 374, y: 632, wide: 570 }),
  'library-capsule': plain('Library', 600, 900, 0, flowers, { logo: strip, x: 300, y: 739, wide: 565 }),
  'library-hero': plain('Library hero', 3840, 1240, 0, t => moved(guilty(t), 1.7, .5, -.45)),
  'page-background': { ...BEHIND, paint: (g, shoot, t) => {
    BEHIND.paint(g, shoot, t);
    // Dim, and darker the further down: the page's words and pictures lie over it.
    const dim = g.createLinearGradient(0, 0, 0, 810); dim.addColorStop(0, '#0b244080'); dim.addColorStop(1, '#0b1a30f5');
    g.fillStyle = dim; g.fillRect(0, 0, 1438, 810);
  } },
  'shortcut-icon': plain('Shortcut icon', 512, 512, 2, bars),
  'app-icon': plain('App icon', 184, 184, 2, bars),
  'library-logo': { label: 'Library logo', calm: true, w: 1280, h: Math.round(1280 * strip.h / strip.w), still: 0, paint: g => { g.clearRect(0, 0, 1280, 720); sign(g, { logo: strip, x: 640, y: 640 * strip.h / strip.w, wide: 1280 }); } },
} as const satisfies Record<string, Art>;
