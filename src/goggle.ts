import { spotOf, type Above } from './fish-above';
import { MAT } from './fish-above-plans';
import { shining } from './glow';
import { clamp, lerp } from './grid';
import { ink, type Color } from './kit';
import type { Painter } from './painter';

/*
 * The orange fish's eyes, as the film has them: white, amber round the pupil, and far too big for it. They tell what it
 * thinks: they follow what it could eat, stick to whoever is after it with the pupils shrunk to dots, and squeeze shut for
 * joy over a meal. It has the same pair slim and as a balloon (balloon-art.ts), so it is the same fish all the way.
 */

interface Spot { readonly x: number; readonly y: number }
/** What it has in sight: a fish it could eat, whoever is after it, and how much that scares it, 0 to 1. */
export interface Sight { readonly food?: Spot | null; readonly threat?: Spot | null; readonly fear?: number }

/** Seconds a meal delights it, from one blink to the next, and how long one is. */
const JOY = .34, BLINKS = 3.7, BLINK = .1;
/** Scared more than this it has eyes for nothing else. */
const MINDS = .22;
/** Half the width of an eye on a fish of 22, and how it grows with the fish: slower, or a big one would be all eyes. */
const SIZE = 2.35, GROWS = .62;
/** How much of them shines after dark. */
const SHINES = .8;
export const eyeSize = (length: number): number => SIZE * (length / 22) ** GROWS;

const WHITE = ink('#fffdf2'), SHADE = ink('#e6cfae'), AMBER = ink('#ffa21c'), PUPIL = ink('#1b1a38'), LINE = ink('#5a1524'), LID = ink('#f4702c'), CHEEK = ink('#ffb765'), CREASE = ink('#c2441a');

export class Goggle {
  /** Where they look, up to 1 each way. */
  x = .8; y = 0;
  /** How big the pupils are, how much wider the eyes, and how far the lids are down. */
  pupil = .8; wide = 0; lid = .1;
  /** Seconds left of its joy, and how far round they have gone while it reels. */
  joy = 0; dizzy = 0;
  private t = 0;

  /** Something has just delighted it: a meal, unless told how long. */
  glad(secs = JOY): void { this.joy = secs; }

  /** `reels`: it whizzes about, and sees nothing. `calm` is for whoever wants less motion: then they don't go round. */
  tick(dt: number, s: { readonly x: number; readonly y: number; readonly heading: number }, { food, threat, fear = 0 }: Sight = {}, reels = false, calm = false): void {
    this.t += dt;
    const scared = !!threat && fear > MINDS, at = scared ? threat : food, dx = at ? at.x - s.x : 0, dy = at ? at.y - s.y : 0, d = Math.hypot(dx, dy) || 1;
    // With nothing in sight they wander, about the way it swims.
    const way = s.heading + Math.sin(this.t * .9) * .9, k = 1 - Math.exp(-dt * 16), dread = scared ? clamp((fear - MINDS) / (1 - MINDS)) : 0;
    this.x = lerp(this.x, at ? dx / d : Math.cos(way) * .7, k); this.y = lerp(this.y, at ? dy / d : Math.sin(way) * .7, k);
    this.pupil = lerp(this.pupil, scared ? lerp(.6, .2, dread) : food ? 1 : .8, k);
    this.wide = lerp(this.wide, reels ? 1 : dread, k);
    this.lid = this.t % BLINKS < BLINK && !scared && !reels ? 1 : lerp(this.lid, scared || food || reels ? 0 : .22, k);
    this.dizzy = reels && !calm ? this.dizzy + dt * 17 : 0;
    // Nobody grins with those jaws behind them.
    this.joy = scared || reels ? 0 : Math.max(0, this.joy - dt);
  }

  /** One of them, `r` half its width, round pixel (X, Y) of whatever is drawn on. `side` is which of the two, and `heading` the way the fish faces. */
  eye(put: (x: number, y: number, c: Color) => void, X: number, Y: number, r: number, side: number, heading: number): void {
    r *= 1 + .12 * this.wide;
    // Between these two a disc of whole pixels is a square.
    if (r > 2.8 && r < 3) r = r < 2.9 ? 2.8 : 3;
    const out = Math.ceil(r + 1), c = Math.cos(heading), q = Math.sin(heading), turn = this.dizzy * side, cos = Math.cos(turn), sin = Math.sin(turn);
    const iris = r * .68, room = r - iris * .72, dot = Math.max(.75, iris * (.28 + .5 * this.pupil)), lx = (this.x * cos - this.y * sin) * room, ly = (this.x * sin + this.y * cos) * room, glad = this.joy > 0;
    for (let j = -out; j <= out; j++) for (let i = -out; i <= out; i++) {
      const d = Math.hypot(i, j);
      if (d > r + 1) continue;
      if (d > r) { put(X + i, Y + j, glad ? CREASE : LINE); continue; }
      // Shut for joy it is a bow, as a cartoon has it. Else the lid comes down from behind, with its line along it.
      if (glad) { const bow = j + r * .3 - i * i / (r * 1.25); put(X + i, Y + j, Math.abs(bow) < .6 ? PUPIL : CHEEK); continue; }
      const shut = -(i * c + j * q) / r - 1 + this.lid * 2, n = Math.hypot(i - lx, j - ly);
      put(X + i, Y + j, shut > 0 ? (shut < .42 / r * 2.4 && this.lid > .5 ? PUPIL : LID) : n <= dot ? PUPIL : n <= iris ? AMBER : i + j > r * .95 ? SHADE : WHITE);
    }
    // A glint, up where the light comes from.
    if (!glad && this.lid < .6 && r > 3) put(X + Math.round(lx - dot * .5), Y + Math.round(ly - dot * .5), WHITE);
  }

  /** Both on the slim fish, wherever its head has swung to. `shine` is how much of its light is left to it. */
  draw(v: Painter, s: { readonly x: number; readonly y: number; readonly heading: number; readonly phase: number; readonly bend: number; readonly effort: number }, art: Above, shown = 5, shine = 1): void {
    if (!v.sees(s.x, s.y, art.radius)) return;
    const night = v.env.dark * SHINES * shine;
    this.on(art, s.heading, s.phase, s.bend, .18 + s.effort, (x, y, c) => v.under(s.x + x, s.y + y, shining(c, night), shown, true));
  }
  /** The same, from the middle of the fish, on whatever `put` draws on. */
  on(art: Above, heading: number, phase: number, bend: number, stroke: number, put: (x: number, y: number, c: Color) => void): void {
    const r = eyeSize(art.len);
    for (const { x, y, mat } of art.plan.dots) if (mat === MAT.eye) {
      const side = Math.sign(y), [ex, ey] = spotOf(art, heading, phase, bend, stroke, x + r * .55, y + side * r * .42);
      this.eye(put, Math.round(ex), Math.round(ey), r, side, heading);
    }
  }
}
