import { shining } from './glow';
import { clamp, lerp } from './grid';
import { ink, lit, type Color } from './kit';
import type { Hammerhead, Painter } from './painter';
import { P } from './palette';
import { BACK, GOLD_BACK, SHARK } from './shark-above';

/*
 * The hammerhead's eyes, at the two ends of its hammer as in the film. They tell what it is after before it moves: they
 * follow what is near, open wide as it takes aim, go round when it has missed, and are squeezed shut in the lighthouse's light. Bonked, it has others (dazed.ts).
 */

/** How it is just now: it swims about, it is set on something, it has just missed that, or it has the lighthouse's light in its eyes. */
export type Mood = 'calm' | 'set' | 'missed' | 'dazzled';
/** No deeper than this they are as bright as its jaws. */
const HIGH = 12;
/** How near something is that they follow. */
const SEES = 190;
/** Seconds from one blink to the next, and how long one is. */
const BLINKS = 4.3, BLINK = .11;
/** Seconds they stay shut once the light has gone, those a shake of the head takes, how often it goes to and fro meanwhile, and how far, in radians. */
const DAZZLED = .25, SHAKES = .42, TOS = 3, FAR = .17;

/** How big they are squeezed shut: enough for a > and a < to be read from across the room, in lids as pale as its teeth. */
const SQUEEZED = 5.2;
/** Rays round each eye while the light is in them: how far off they begin, how long the least of them is, how much more every other has, and how fast they flicker. */
const RAYS = { from: 7, least: 5, more: 5, beats: 6 } as const;

export class Gaze {
  /** Where they look, up to 1 each way, and how far the lids are down. */
  x = 0; y = 0; lid = .34;
  /** How much bigger they are, how far each has gone round, its own way, and how far they have made way for the jaws. */
  big = 0; dizzy = 0; back = 0;
  /** Seconds they are still squeezed shut, and of a shake of its head. */
  private shut = 0; private shakes = 0;
  private t = 0;

  /** It shakes its head: it can't see a thing. */
  shake(): void { this.shakes = SHAKES; }
  /** How far round its head is by that, in radians. */
  get wag(): number { const u = this.shakes / SHAKES; return Math.sin((1 - u) * TOS * Math.PI * 2) * u * FAR; }

  /** `prey`: whatever it can see that it may be after. */
  tick(dt: number, s: { x: number; y: number; h: number }, prey: { x: number; y: number } | null, mood: Mood, jaws = 0): void {
    this.t += dt;
    const dx = prey ? prey.x - s.x : 0, dy = prey ? prey.y - s.y : 0, d = Math.hypot(dx, dy) || 1, near = !!prey && d < SEES, wide = mood === 'set', missed = mood === 'missed';
    // With nothing near they wander, about the way it swims.
    const way = s.h + Math.sin(this.t * .8) * 1.1, k = 1 - Math.exp(-dt * 12);
    this.x = lerp(this.x, near ? dx / d : Math.cos(way) * .7, k); this.y = lerp(this.y, near ? dy / d : Math.sin(way) * .7, k);
    this.shakes = Math.max(0, this.shakes - dt);
    this.shut = mood === 'dazzled' ? DAZZLED : Math.max(0, this.shut - dt);
    this.lid = this.shut ? 1 : this.t % BLINKS < BLINK && !wide && !missed ? 1 : lerp(this.lid, wide || missed ? 0 : near ? .16 : .34, k);
    this.big = lerp(this.big, this.shut ? -.6 : wide ? 1 : 0, k);
    this.dizzy = missed ? this.dizzy + dt * 13 : 0;
    this.back = clamp(jaws);
  }

  /** Where one of them is, from its middle: on its head, wherever that has swung to, as `sharkFragment` bends it. */
  private eye({ h, beat, bend }: Hammerhead, side: number): [number, number] {
    const { long, squash } = SHARK, c = Math.cos(h), q = Math.sin(h);
    const a = long - 5 - this.back * 6, u = a / long, w = clamp((.55 - u) / 1.9), off = Math.sin(beat + u * 2.5) * w * w * 9 - bend * (u - .3) ** 2 * 7;
    const across = side * (13.5 + this.back) + off;
    return [Math.round(a * c - across * q), Math.round((a * q + across * c) * squash)];
  }
  /** The glare in them, for as long as they are squeezed shut: rays all round each, by turns long and short. `still` holds those. */
  glare(v: Painter, s: Hammerhead, still = false): void {
    if (!this.shut) return;
    const beat = still ? 0 : Math.floor(this.t * RAYS.beats) % 2;
    for (const side of [-1, 1]) {
      const [X, Y] = this.eye(s, side);
      for (let k = 0; k < 8; k++) {
        const dx = Math.round(Math.cos(k * Math.PI / 4)), dy = Math.round(Math.sin(k * Math.PI / 4)), slant = dx && dy ? .71 : 1, long = RAYS.least + ((k + beat) % 2 ? RAYS.more : 0);
        for (let d = Math.round(RAYS.from * slant); d < (RAYS.from + long) * slant; d++) {
          const px = Math.round(s.x) + X + dx * d, py = Math.round(s.y) + Y + dy * d, tip = d >= (RAYS.from + long) * slant - 2;
          v.foam(px, py, tip ? RAY : FLASH);
          if (!tip) v.foam(px + (dy ? 1 : 0), py + (dy ? 0 : 1), RAY);
        }
      }
    }
  }

  /** Draws them. They shine after dark, as its jaws do, but less of that comes up the deeper it is. `still` is for whoever wants less motion: they don't go round. `over` puts them over the jaws, while those are open. */
  draw(v: Painter, s: Hammerhead, still = false, over = false): void {
    if (!v.sees(s.x, s.y, SHARK.reach + 4)) return;
    const { x, y, h, deep, gold } = s, r = this.shut ? SQUEEZED : 4.25 + this.big * .85, out = Math.ceil(r + 1), c = Math.cos(h), q = Math.sin(h), lid = (gold ? GOLD_BACK : BACK)[3];
    for (const side of [-1, 1]) {
      const [X, Y] = this.eye(s, side);
      const turn = still ? 0 : this.dizzy * side, room = r - 2.6, lx = Math.round((this.x * Math.cos(turn) - this.y * Math.sin(turn)) * room), ly = Math.round((this.x * Math.sin(turn) + this.y * Math.cos(turn)) * room);
      for (let j = -out; j <= out; j++) for (let i = -out; i <= out; i++) {
        const d = Math.hypot(i, j);
        if (d > r + 1) continue;
        // Squeezed shut it is all lid, with a crease in it: > and <.
        const fold = this.shut && Math.abs(Math.abs(i * c + j * q) * .8 - side * (j * c - i * q) - 1.4) < 1;
        // The lid comes down from behind, with a dark line along it.
        const p = i - lx, n = j - ly, near = Math.hypot(p, n), shut = -(i * c + j * q) / r - 1 + this.lid * 2;
        const at: Color = d > r ? PUPIL : this.shut ? (fold ? PUPIL : PALE) : shut > 0 ? (shut < .24 ? PUPIL : lid) : p === 0 && Math.abs(n) < 3 ? PUPIL : p === -1 && n === -2 ? GLINT : near < 2.9 ? IRIS : i + j > r * .8 ? SHADE : BALL;
        if (over) v.foam(x + X + i, y + Y + j, lit(at)); else v.under(x + X + i, y + Y + j, deep > HIGH ? shining(at, 1) : lit(at), deep, true);
      }
    }
  }
}
const PALE = P.birch[4], BALL = ink('#fff0c0'), SHADE = ink('#dcb87c'), IRIS = ink('#ffab1f'), PUPIL = ink('#120c1c'), GLINT = P.foam[2];
const FLASH = lit(P.foam[2]), RAY = lit(P.gold[4]);
