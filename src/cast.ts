import { aboveOf, type Above } from './fish-above';
import { clamp } from './grid';
import { bedOf, depthOf } from './ground';
import { hsl } from './hsl';
import type { Glow, Hammerhead, Painter } from './painter';
import { SHARK } from './shark-above';
import { species, type Species } from './species';

/*
 * How the two big parts are drawn: the orange fish and the hammerhead. They look the same whoever moves them, a player
 * or the computer.
 */

// The long fins make the player easy to follow against schools of small fish.
const base = species.find(s => s.id === 'dropoff-2')!;
const orange: Species = {
  ...base, genome: {
    ...base.genome, family: 'classic', pattern: 'bands', patternCount: 3,
    colors: {
      base: hsl(23, 98, 58), fin: hsl(9, 94, 55), belly: hsl(45, 98, 82),
      pattern: hsl(46, 90, 93), eye: hsl(224, 52, 16),
    },
  },
};
/** `full` is how full its belly is, 0 to 1. */
export const orangeFish = (length: number, full = 0): Above => aboveOf({ ...orange, genome: { ...orange.genome, full } }, length);

/** How it swims at this moment. */
export interface Pose { x: number; y: number; heading: number; deep: number; phase: number; bend: number; effort: number }
/** `shown` is how deep it is drawn: near the top as a rule, to be easy to see. */
export function drawOrange(v: Painter, { x, y, heading, deep, phase, bend, effort }: Pose, art: Above, shown = 5, shine = 1): void {
  if (!v.sees(x, y, Math.max(art.radius, 28))) return;
  // Its shadow and the bend of the water over it tell how deep it is. It keeps its surface colours.
  v.fishShade(x, y, heading, art.len, art.wide, Math.max(0, bedOf(x, y) - deep));
  v.fish({ art, x, y, h: heading, phase, bend, stroke: .18 + effort, down: deep, deep: shown, shine: .55 * shine });
  v.halo(x, y, { rgb: [1, .6, .24], r: 24, k: .7 * shine });
}

const { long: HALF, reach: REACH, squash: SQUASH } = SHARK;
/** The most its body curves in a turn. */
export const CURVE = .62;
export function drawHammerhead(v: Painter, s: Hammerhead): void {
  const { x, y, h, deep } = s;
  if (!v.sees(x, y, REACH + 1)) return;
  const bed = depthOf(x, y);
  if (bed < 160) v.fishShade(x, y, h, HALF * 2.2, 26, bed - deep);
  v.hammerhead(s);
}
/** What it stirs shines after dark, less the deeper it is. */
export function hammerheadGlows(out: Glow[], { x, y, h, beat, deep }: Omit<Hammerhead, 'bend'>): void {
  if (deep > 130) return;
  const k = .5 * (1 - clamp((deep - 20) / 120));
  for (let i = 0; i < 4; i++) {
    const back = HALF * .7 + i * 11, sway = Math.sin(beat - i * .8) * 4;
    out.push({ x: x - Math.cos(h) * back - Math.sin(h) * sway, y: y - Math.sin(h) * back * SQUASH + Math.cos(h) * sway, r: 10 - i * 1.4, k: k * (1 - i * .2) });
  }
}
