import { add, unit } from '../src/film-space';
import type { Look, View } from '../src/film-stage';
import { aboveOf, drawAbove } from '../src/fish-above';
import type { Color } from '../src/kit';
import { species } from '../src/species';
import { hex, prop } from './art-pose';
import { WATER, capsule, plain, strip, type Art } from './art-scenes';
import { moved } from './art-steam';

/*
 * The key art for the game's pages on Instagram and YouTube. `node tools/art.mjs <folder> 1 social` makes it.
 */

/** The fish, full, looking at you with neither eye. A profile picture is cut to a circle and mostly seen 32 pixels across, beside a comment, so there is one face and nothing in the corners. */
const face = (water: Partial<Look>): View => ({
  from: [0, 0, 8], to: [0, 0, 0], fov: 30, look: { ...WATER, ...water, ridge: 0, rays: 0, disc: 0, lamp: [-.4, .85, .7] },
  bodies: [prop('full', [0, .02, 0], { like: 'fish', aim: [0, 0, 1], size: 1.72, jaw: .04, eyes: [0, 0, .5, 0], pop: [1.2, .36], brow: [-.24, 0], flutter: .3 })],
});
const TEAL: Partial<Look> = { top: hex('#5fe3da'), mid: hex('#17a9bd'), low: hex('#0d6d95'), fog: hex('#17a9bd') };
const PINK: Partial<Look> = { top: hex('#ff9ac0'), mid: hex('#ff4f8b'), low: hex('#d81e63'), fog: hex('#ff4f8b') };

/** Those who leave, as the game itself draws them: who, where its middle is in the banner, and how much it climbs on its way out. */
const LEAVING: readonly (readonly [id: string, x: number, y: number, climb: number])[] = [
  ['reef-3', 130, 606, .12], ['shelf-0', 338, 584, .1], ['deep-3', 172, 778, .04], ['shallows-7', 412, 716, -.06], ['deep-7', 388, 862, -.14],
  ['shelf-2', 2172, 590, .14], ['dropoff-2', 2408, 604, .1], ['reef-2', 2238, 728, .02], ['dropoff-6', 2458, 756, -.04], ['reef-1', 2318, 866, -.14],
];
/** How big a pixel of the game is here. All of them lie on one grid, as they do there. */
const PX = 6;
function leaving(g: CanvasRenderingContext2D): void {
  LEAVING.forEach(([id, x, y, climb], i) => {
    const sp = species.find(s => s.id === id)!, cx = Math.round(x / PX), cy = Math.round(y / PX), dots: [number, number, Color][] = [];
    drawAbove(aboveOf(sp, Math.max(18, sp.length * 1.25)), x < 1280 ? Math.PI + climb : -climb, i * 1.3, 0, (dx, dy, c) => { if (c) dots.push([cx + dx, cy + dy, c]); }, 0, .6);
    // The same dark line round them as round the hammerhead.
    g.fillStyle = '#090d24';
    for (const [dx, dy] of dots) { g.fillRect((dx - 1) * PX, dy * PX, PX * 3, PX); g.fillRect(dx * PX, (dy - 1) * PX, PX, PX * 3); }
    for (const [dx, dy, c] of dots) { g.fillStyle = `rgb(${c & 255} ${c >> 8 & 255} ${c >> 16 & 255})`; g.fillRect(dx * PX, dy * PX, PX, PX); }
  });
}

/**
 * A television shows all of this, a computer the 423 pixels across its middle, and a phone only 1546 of those. The hammerhead, from
 * its fin to the tail in its mouth, and the name are within that, and those who leave are beside it.
 */
function banner(t: number): View {
  const v = moved(capsule(t), 17, -2.8, -1.76);
  // The tail is lifted and turned out to the side, or a computer would cut it off. The hills stay under the name, and the light is low enough to read it by.
  const bodies = v.bodies.map(b => (b.model as string) === 'leftover' ? { ...b, roll: -1.2, aim: add(unit(b.aim!), [0, -.55, 0]) } : b);
  return { ...v, look: { ...v.look, near: 40, far: 90, rays: .45, ridge: .978 }, bodies };
}

const BANNER = plain('YouTube banner', 2560, 1440, 0, banner, { logo: strip, x: 1590, y: 720, wide: 890 });

export const SOCIAL = {
  'profile-picture': plain('Profile picture', 1080, 1080, 0, () => face(TEAL)),
  'profile-picture-pink': plain('Pink profile picture', 1080, 1080, 0, () => face(PINK)),
  'youtube-banner': { ...BANNER, paint: (g, shoot, t) => { BANNER.paint(g, shoot, t); leaving(g); } },
} as const satisfies Record<string, Art>;
