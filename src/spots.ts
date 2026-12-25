import type { Pt } from './field';
import type { Bounds } from './swimmer';

/*
 * The places a match for two can be played at. They all lie in the one sea round the island, so a new one is a middle, where
 * both begin, and where the signs lie: on water, and in view in the smallest window (`LEAST`, and `wide` times that).
 */

/** The least of a spot that is in view, and the most of it that is played in. */
export const LEAST = { w: 545, h: 300 }, MOST = { w: 700, h: 380 };
/** How much more of the sea there is, each way, where land stands in the middle of it: as far to swim as in the home bay. */
const WIDE = 1.3;

/** Where an animal is as a turn opens, and which way it faces. */
export interface Start { readonly x: number; readonly y: number; readonly heading: number }
/** The middles of what lies in the water: the sun that goes down, the count beside it, and the last seconds. */
export interface Signs { readonly sun: Pt; readonly count: Pt; readonly finale: Pt }
/** The water a turn is played in. Without `starts` both begin near two of its corners, however big it is. `sweep`: the lighthouse's light goes round in it (sweep.ts). */
export interface Arena extends Bounds { readonly starts?: { readonly fish: Start; readonly hunter: Start }; readonly sweep?: boolean }
/** `name` is for screen readers. `wide`: how many times as much of it is in view, and played in, as of the home bay. `call` is what the announcer makes of it, with a clip in src/voice, and `half` how many seconds of that he gets out when the fish only pretends to stop there. */
export interface Spot { readonly id: string; readonly name: string; readonly call: string; readonly half: number; readonly at: Pt; readonly signs: Signs; readonly starts?: Arena['starts']; readonly sweep?: true; readonly wide?: number }

const start = (x: number, y: number, heading: number): Start => ({ x, y, heading }), EAST = 0, WEST = Math.PI;

export const HOME_SPOT: Spot = { id: 'home', name: 'The home bay', call: 'Home Sweet Home!', half: .95, at: [1200, 1165], signs: { sun: [1096, 1269], count: [1188, 1270], finale: [1200, 1140] } };
export const SPOTS: readonly Spot[] = [
  HOME_SPOT,
  { id: 'wreck', name: 'The wreck', call: 'Shipwrecked!', half: .6, at: [790, 1165], signs: { sun: [690, 1268], count: [782, 1269], finale: [770, 1200] }, starts: { fish: start(955, 1110, WEST), hunter: start(563, 1262, EAST) } },
  { id: 'pine', name: 'The lone pine', call: 'Tree’s Company!', half: .95, at: [456, 1080], signs: { sun: [430, 1212], count: [522, 1213], finale: [470, 1040] }, starts: { fish: start(620, 1060, WEST), hunter: start(165, 1205, EAST) }, wide: WIDE },
  { id: 'light', name: 'The lighthouse', call: 'Lights Out!', half: .82, at: [1740, 1160], signs: { sun: [1530, 1262], count: [1622, 1263], finale: [1925, 1160] }, starts: { fish: start(1960, 1040, WEST), hunter: start(1470, 1130, EAST) }, sweep: true, wide: WIDE },
  { id: 'key', name: 'The coral ring', call: 'Coral Quarrel!', half: .95, at: [1820, 505], signs: { sun: [2030, 630], count: [2122, 631], finale: [2060, 470] }, starts: { fish: start(2060, 400, WEST), hunter: start(1525, 420, EAST) }, wide: WIDE },
  { id: 'lagoon', name: 'The lagoon', call: 'Lagoon of Doom!', half: .6, at: [1655, 795], signs: { sun: [1790, 850], count: [1882, 851], finale: [1680, 770] }, starts: { fish: start(1500, 790, EAST), hunter: start(1880, 745, WEST) } },
  { id: 'north', name: 'The north rocks', call: 'Rock Bottom!', half: .66, at: [1000, 247], signs: { sun: [790, 112], count: [882, 113], finale: [860, 235] }, starts: { fish: start(1240, 130, WEST), hunter: start(705, 165, EAST) }, wide: WIDE },
];

/** The water round a spot's middle where the home bay has `w` by `h`: that, or as much more as the spot is wide. */
export const arenaOf = ({ at: [x, y], starts, sweep, wide = 1 }: Spot, w: number, h: number): Arena => ({ x0: x - w * wide / 2, y0: y - h * wide / 2, x1: x + w * wide / 2, y1: y + h * wide / 2, starts, sweep });

/** Deals the spots out of a shuffled pack: each comes once before any comes again, and none twice running. */
export function dealer(random: () => number = Math.random): () => Spot {
  let pack: Spot[] = [], last: Spot | undefined;
  return () => {
    if (!pack.length) {
      pack = [...SPOTS];
      for (let i = pack.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [pack[i], pack[k]] = [pack[k], pack[i]]; }
      // The next is taken off the end.
      if (pack.at(-1) === last) pack.unshift(pack.pop()!);
    }
    return (last = pack.pop()!);
  };
}
