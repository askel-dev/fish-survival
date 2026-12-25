import { lit } from './kit';
import type { Painter } from './painter';
import { P } from './palette';
import type { Fish, School } from './shoal';
import { lightAt } from './sweep';

/*
 * What is seen of the lighthouse's light besides the beam and the glint on its glass, which are in shaders-light.ts: the
 * little fish that glitter in it. The rules are in sweep.ts, and the light is where they say.
 */

/** Twinkles a second on a fish, and how much of the time there is one. */
const BLINKS = 1.5, SHINES = .45;
const TIP = lit(P.foam[1]), HEART = lit(P.foam[2]);
/** What the fish could eat glitters in the light that points along `a`: tiny and pale, since gold is for the one fish both are after. */
export function glitter(v: Painter, schools: readonly School[], a: number, edible: (f: Fish) => boolean, t: number, calm: boolean): void {
  for (const s of schools) if (!s.visitor) for (const f of s.fish) {
    if (!edible(f) || lightAt(a, f.x, f.y) <= 0) continue;
    if (calm) { v.foam(f.x, f.y - 2, HEART); continue; }
    // Each in its own time, now at its head and now at its tail.
    const beat = t * BLINKS + (f.seed % 97) / 97, u = (beat % 1) / SHINES, along = ((Math.floor(beat) + f.seed) % 3 - 1) * f.len * .28;
    if (u >= 1) continue;
    const x = f.x + Math.cos(f.h) * along, y = f.y + Math.sin(f.h) * along - 1, big = Math.round(Math.sin(u * Math.PI) * 2);
    v.foam(x, y, HEART);
    for (let d = 1; d <= big; d++) for (const [dx, dy] of ARMS) v.foam(x + dx * d, y + dy * d, d === 1 ? HEART : TIP);
  }
}
const ARMS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
