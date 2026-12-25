import { shining } from './glow';
import { clamp, lerp } from './grid';
import { ink, lit, type Color } from './kit';
import type { Hammerhead, Painter } from './painter';
import { P } from './palette';
import { BACK, GOLD_BACK, SHARK } from './shark-above';

/*
 * The hammerhead's eyes, at the two ends of its hammer as in the film. They tell what it is after before it moves: they
 * follow what is near, open wide as it takes aim, and go round when it has missed. Bonked, it has others (dazed.ts).
 */

/** How it is just now: it swims about, it is set on something, or it has just missed that. */
export type Mood = 'calm' | 'set' | 'missed';
/** No deeper than this they are as bright as its jaws. */
const HIGH = 12;
/** How near something is that they follow. */
const SEES = 190;
/** Seconds from one blink to the next, and how long one is. */
const BLINKS = 4.3, BLINK = .11;

export class Gaze {
  /** Where they look, up to 1 each way, and how far the lids are down. */
  x = 0; y = 0; lid = .34;
  /** How much bigger they are, how far each has gone round, its own way, and how far they have made way for the jaws. */
  big = 0; dizzy = 0; back = 0;
  private t = 0;

  /** `prey`: whatever it can see that it may be after. */
  tick(dt: number, s: { x: number; y: number; h: number }, prey: { x: number; y: number } | null, mood: Mood, jaws = 0): void {
    this.t += dt;
    const dx = prey ? prey.x - s.x : 0, dy = prey ? prey.y - s.y : 0, d = Math.hypot(dx, dy) || 1, near = !!prey && d < SEES, wide = mood === 'set', missed = mood === 'missed';
    // With nothing near they wander, about the way it swims.
    const way = s.h + Math.sin(this.t * .8) * 1.1, k = 1 - Math.exp(-dt * 12);
    this.x = lerp(this.x, near ? dx / d : Math.cos(way) * .7, k); this.y = lerp(this.y, near ? dy / d : Math.sin(way) * .7, k);
    this.lid = this.t % BLINKS < BLINK && !wide && !missed ? 1 : lerp(this.lid, wide || missed ? 0 : near ? .16 : .34, k);
    this.big = lerp(this.big, wide ? 1 : 0, k);
    this.dizzy = missed ? this.dizzy + dt * 13 : 0;
    this.back = clamp(jaws);
  }

  /** Draws them. They shine after dark, as its jaws do, but less of that comes up the deeper it is. `still` is for whoever wants less motion: they don't go round. `over` puts them over the jaws, while those are open. */
  draw(v: Painter, s: Hammerhead, still = false, over = false): void {
    if (!v.sees(s.x, s.y, SHARK.reach + 4)) return;
    const { long, squash } = SHARK, { x, y, h, beat, bend, deep, gold } = s, r = 4.25 + this.big * .85, out = Math.ceil(r + 1), c = Math.cos(h), q = Math.sin(h), lid = (gold ? GOLD_BACK : BACK)[3];
    // On its head, wherever that has swung to: as `sharkFragment` bends it.
    const a = long - 5 - this.back * 6, u = a / long, w = clamp((.55 - u) / 1.9), off = Math.sin(beat + u * 2.5) * w * w * 9 - bend * (u - .3) ** 2 * 7;
    for (const side of [-1, 1]) {
      const across = side * (13.5 + this.back) + off, X = Math.round(a * c - across * q), Y = Math.round((a * q + across * c) * squash);
      const turn = still ? 0 : this.dizzy * side, room = r - 2.6, lx = Math.round((this.x * Math.cos(turn) - this.y * Math.sin(turn)) * room), ly = Math.round((this.x * Math.sin(turn) + this.y * Math.cos(turn)) * room);
      for (let j = -out; j <= out; j++) for (let i = -out; i <= out; i++) {
        const d = Math.hypot(i, j);
        if (d > r + 1) continue;
        // The lid comes down from behind, with a dark line along it.
        const p = i - lx, n = j - ly, near = Math.hypot(p, n), shut = -(i * c + j * q) / r - 1 + this.lid * 2;
        const at: Color = d > r ? PUPIL : shut > 0 ? (shut < .24 ? PUPIL : lid) : p === 0 && Math.abs(n) < 3 ? PUPIL : p === -1 && n === -2 ? GLINT : near < 2.9 ? IRIS : i + j > r * .8 ? SHADE : BALL;
        if (over) v.foam(x + X + i, y + Y + j, lit(at)); else v.under(x + X + i, y + Y + j, deep > HIGH ? shining(at, 1) : lit(at), deep, true);
      }
    }
  }
}
const BALL = ink('#fff0c0'), SHADE = ink('#dcb87c'), IRIS = ink('#ffab1f'), PUPIL = ink('#120c1c'), GLINT = P.foam[2];
