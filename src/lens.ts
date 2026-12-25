import { TAU, clamp, lerp } from './grid';
import { lit } from './kit';
import type { Frame, Painter } from './painter';
import { P } from './palette';
import type { Fish, School } from './shoal';
import { SWEEP, lightAt } from './sweep';

/*
 * What is seen of the lighthouse's light besides the beam and the glint on its glass, which are in shaders-light.ts: how
 * it turns while the island is looked at from above and comes to rest for the match, and the little fish that glitter in
 * it. The rules are in sweep.ts, and once a turn is played the light is where they say.
 */

/** Radians it goes in a second over the island, and how far short of south it then is as the frame dives, if nobody was in a hurry. */
const SPINS = .5, SHORT = 1.2;
/** Seconds it takes from there to come to rest: that far short, and with a whole round still to go. No turn begins sooner than the second. */
const RESTS = [1.6, 2] as const;
/** Radians it needs at least to come to rest in: with less to go it takes another round. */
const BRAKES = .3;
/** Seconds it takes to go out where the match is somewhere else. */
const FADES = .4;

const round = (a: number): number => ((a % TAU) + TAU) % TAU;

export class Lens {
  private a: number = SWEEP.from;
  private by = 0;
  private fading = false;
  /** On its way to rest: how far it had to go, how long it takes, and for how long it has. */
  private rest: { readonly arc: number; readonly lasts: number; age: number } | null = null;

  /** The island comes into view, and the frame dives in so many seconds. With `still` it only stands there and shines. */
  rise(dives: number, still = false): void {
    this.a = SWEEP.from + (still ? 0 : SHORT + SPINS * dives);
    this.by = 1; this.fading = false; this.rest = null;
  }
  /** Over the island. */
  roam(dt: number, still = false): void { if (!still) this.a -= SPINS * dt; }
  /** The frame dives, `here` or anywhere else. */
  dive(here: boolean, still = false): void {
    this.fading = !here;
    if (!here || still) return;
    const left = round(this.a - SWEEP.from), arc = left < BRAKES ? left + TAU : left;
    this.rest = { arc, lasts: lerp(RESTS[0], RESTS[1], clamp((arc - SHORT) / (TAU - SHORT))), age: 0 };
  }
  tick(dt: number): void {
    if (this.fading) {
      this.by = Math.max(0, this.by - dt / FADES);
      this.a -= SPINS * dt;
    }
    const { rest } = this;
    if (!rest) return;
    // From the pace it had to none at all, without ever going back.
    const u = Math.min(1, (rest.age += dt) / rest.lasts), gone = SPINS * rest.lasts * u * (1 - u) ** 2 + rest.arc * u * u * (3 - 2 * u);
    this.a = SWEEP.from + rest.arc - gone;
    if (u === 1) this.rest = null;
  }
  /** What there is to see of it, where the rules have it point along `beam`, or have no such light. */
  shown(beam: number | null): Frame['sweep'] {
    if (beam !== null) return { a: this.rest ? this.a : beam, by: 1 };
    return this.by ? { a: this.a, by: this.by } : undefined;
  }
}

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
