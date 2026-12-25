import { TAU, clamp } from './grid';
import type { School, Shoals } from './shoal';
import type { Swimmer } from './swimmer';

/*
 * The lighthouse's great lens throws one wide beam, that goes round like the hand of a clock for as long as a turn is played.
 * Little fish flock into it and travel along, and the hammerhead can't take aim with its head in it. These are the rules of
 * that, for the one spot that has it (spots.ts). What it looks like is in lens.ts and shaders-light.ts, by the same numbers.
 */

/**
 * Where the glass is; seconds to a round, so that a turn has whole ones; the way it points as a turn opens, south, off which
 * it goes east, north and west. `squash` is how much further things are up and down than they look, since the view is at a
 * slant. The light is `wide` to either side at the glass, and `opens` more for each pixel out.
 */
export const SWEEP = { x: 1762, y: 1107, round: 30, from: Math.PI / 2, squash: 1.2, wide: 10, opens: .15 } as const;
/** Radians it goes in a second. */
export const TURNS = TAU / SWEEP.round;
/** How far in front of its middle the hammerhead's eyes are: less up and down, as it is drawn. */
export const EYES = { x: 24, y: 20 } as const;

/** Radians short of a school and past it at which the light draws that in, and how near the glass it has to be. */
const CATCHES = { short: .9, past: .3, near: 240 } as const;
/** A school swims this far ahead of the middle of the light, between these two from the glass, and this much nearer to it all the time. */
const RIDES = { ahead: .1, least: 70, most: 210, closes: .985 } as const;
/** How much faster than the light it goes, to keep up, and the least and the most it swims. */
const KEEPS = { spare: 1.25, least: 20, most: 74 } as const;
/** Seconds it stays at most, radians the light may get ahead of it, calm or frightened, and seconds before it can be drawn in again. */
const STAYS = 20, LOSES = .6, FLEES = .42, TIRES = 15;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Where the light points, so many seconds into a turn. Nothing else has a say in it, so both turns of a match have the same. */
export const angleAt = (seconds: number): number => SWEEP.from - TURNS * seconds;
/** How deep in a light that points along `a` a spot is: 1 in the middle of it, 0 at its edge, less outside. */
export function lightAt(a: number, x: number, y: number): number {
  const dx = x - SWEEP.x, dy = (y - SWEEP.y) * SWEEP.squash, along = dx * Math.cos(a) + dy * Math.sin(a), across = dy * Math.cos(a) - dx * Math.sin(a);
  return along < 0 ? -1 : 1 - Math.abs(across) / (SWEEP.wide + along * SWEEP.opens);
}

/** The light of one turn, and the schools that swim with it. */
export class Sweep {
  private a = angleAt(0);
  constructor(private readonly shoals: Shoals) {}
  /** Where it points. */
  get angle(): number { return this.a; }
  lights(x: number, y: number): boolean { return lightAt(this.a, x, y) > 0; }
  blinds({ x, y, heading }: Swimmer): boolean { return this.lights(x + Math.cos(heading) * EYES.x, y + Math.sin(heading) * EYES.y); }

  /** `seconds` of the turn have gone by. */
  tick(dt: number, seconds: number): void {
    this.a = angleAt(seconds);
    for (const s of this.shoals.schools) if (!s.visitor && s.fish.length) this.draw(s, dt);
  }
  /** Draws a school in, leads it along, or lets go of it. */
  private draw(s: School, dt: number): void {
    const dx = s.x - SWEEP.x, dy = (s.y - SWEEP.y) * SWEEP.squash, out = Math.hypot(dx, dy), past = wrap(Math.atan2(dy, dx) - this.a), was = s.lured ?? 0;
    if (was < 0) { s.lured = Math.min(0, was + dt); return; }
    if (!was) {
      if (past < -CATCHES.short || past > CATCHES.past || out > CATCHES.near) return;
      s.lured = STAYS;
    } else if ((s.lured = was - dt) <= 0 || past > (s.fright > 0 ? FLEES : LOSES)) {
      s.lured = -TIRES;
      s.gx = s.x; s.gy = s.y; s.rest = .5; s.pace = 1;
      return;
    }
    const to = this.a - RIDES.ahead, far = clamp(out * RIDES.closes, RIDES.least, RIDES.most);
    s.gx = SWEEP.x + Math.cos(to) * far; s.gy = SWEEP.y + Math.sin(to) * far / SWEEP.squash;
    // Always on its way, or it would think of somewhere else to go.
    s.leg = 0; s.rest = 1;
    s.pace = clamp(far * TURNS * KEEPS.spare, KEEPS.least, KEEPS.most) / (s.sp.speed * 1.25);
  }
}
