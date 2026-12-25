import { mix, pack } from './color';
import { TONES, aboveOf, type Above } from './fish-above';
import { MAT } from './fish-above-plans';
import { clamp } from './grid';
import { bedOf, depthOf } from './ground';
import { hsl } from './hsl';
import { ink, rgbOf } from './kit';
import type { Glow, Hammerhead, Painter } from './painter';
import { BACK, SHARK } from './shark-above';
import { species, type Species } from './species';

/*
 * How the two big parts are drawn: the orange fish and the hammerhead. They look the same whoever moves them, a player
 * or the computer.
 */

// The long fins make the player easy to follow against schools of small fish.
const base = species.find(s => s.id === 'dropoff-2')!;
const orange: Species = {
  ...base, genome: {
    ...base.genome, family: 'classic', film: true, dorsalStart: .5,
    colors: {
      base: hsl(26, 98, 57), fin: hsl(13, 95, 54), belly: hsl(43, 98, 66),
      pattern: hsl(46, 90, 93), eye: hsl(224, 52, 16),
    },
  },
};
/** Its skin from a glint to the foot, the same slim as when it is a balloon (balloon-art.ts), and the gold of the threads on its tail. */
export const SKIN = ['#ffd9a0', '#ffb765', '#ff9a40', '#fb7b26', '#e25c1c', '#b53d17'].map(ink), FOOT = ink('#7d2418');
const THREADS = ink('#ffcf5a');
/** `full` is how full its belly is, 0 to 1. The line round it is the darkest tone of its fins, a little darker still. */
export function orangeFish(length: number, full = 0): Above {
  const art = aboveOf({ ...orange, genome: { ...orange.genome, full } }, length);
  art.tones.set([...SKIN, FOOT, FOOT], MAT.base * TONES);
  art.tones.fill(THREADS, MAT.white * TONES, (MAT.white + 1) * TONES);
  return { ...art, outline: pack(mix(rgbOf(art.tones[MAT.fin * TONES + 6]), rgbOf(BACK[0]), .45)) };
}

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
/** And the most it curls before a lunge, head and tail both to the side it will bend to. */
const COIL = .75;
/** How its body lies as a player steers it. Curled up before a lunge its tail is held out to that side, and beats again as it goes. */
export function lies({ phase, bend, coil, stage }: { readonly phase: number; readonly bend: number; readonly coil: number; readonly stage: string }): { beat: number; bend: number } {
  // Where in its beat the tail is furthest out, on either side.
  const out = 2.5 + Math.sign(coil) * Math.PI / 2, off = Math.atan2(Math.sin(out - phase), Math.cos(out - phase));
  return { beat: phase + (stage === 'warn' ? off * Math.abs(coil) : 0), bend: bend * CURVE - coil * COIL };
}
export function drawHammerhead(v: Painter, s: Hammerhead): void {
  const { x, y, h, deep } = s;
  if (!v.sees(x, y, REACH + 2)) return;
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
