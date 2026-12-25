import { spotOf, type Above } from './fish-above';
import { shining } from './glow';
import type { Sight } from './goggle';
import { clamp, lerp } from './grid';
import { ink, type Color } from './kit';
import type { Painter } from './painter';

/*
 * The orange fish's mouth in the game for two. It has one only when there is something to say with it: it opens for food that
 * is near, chatters its teeth with the hammerhead close, screams at a lunge, and sticks its tongue out at one that missed.
 * The rest of the time its eyes (goggle.ts) do the talking, so that these stand out.
 */

export type Mood = 'none' | 'food' | 'gulp' | 'fear' | 'scream' | 'tongue';
/** What it has in sight, and besides: whether the hammerhead is lunging, and whether its mouth is full, so that it can say nothing. */
export interface Scene extends Sight { readonly lunge?: boolean; readonly full?: boolean }

/** How far it is open, how wide, how much the corners go back in a smile, how far the tongue is out, and how much it trembles. Then how much of it there is at all. */
interface Shape { open: number; wide: number; smile: number; tongue: number; shakes: number; there: number }
const shape = (open: number, wide: number, smile = 0, tongue = 0, shakes = 0, there = 1): Shape => ({ open, wide, smile, tongue, shakes, there });
const SHAPES: Readonly<Record<Mood, Shape>> = {
  none: shape(0, .6, .2, 0, 0, 0), food: shape(.15, .95, .3), gulp: shape(.1, .45),
  fear: shape(.62, 1.2, -.1, 0, 1), scream: shape(1.25, 1.05, -.1, 0, .2), tongue: shape(.12, .95, .7, 1),
};

/** Food this near its nose opens it, and wider until it is in there. */
const NEAR = 30;
/** More scared than this its teeth chatter. This scared, or in the outline, a lunge is one to scream at. */
const CHATTERS = .27, SCREAMS = .5;
/** Seconds its lips are pursed over a meal, its tongue is out, and how long after a scream a miss still counts as one it got away from. */
const SMACK = .24, TAUNT = 1.3, CLOSE = 1.2;
/** How much of it shines after dark: as its eyes do. */
const SHINES = .8;

const LIP = ink('#ff6f7d'), SHEEN = ink('#ffb0a8'), THROAT = ink('#6d1830'), TOOTH = ink('#fffdf2'), TONGUE = ink('#ff3f68'), GROOVE = ink('#b8234a'), LINE = ink('#5a1524');

export class Lips {
  mood: Mood = 'none';
  private at = { ...SHAPES.none };
  private t = 0; private smack = 0; private taunt = 0; private scare = 0; private calm = false;

  /** It has just eaten. */
  ate(): void { this.smack = SMACK; }
  /** A lunge has come to nothing. It is only cheeky about one that was meant for it. */
  missed(): void { if (this.scare > 0) this.taunt = TAUNT; }
  /** Another turn. */
  clear(): void { this.smack = this.taunt = this.scare = 0; this.mood = 'none'; this.at = { ...SHAPES.none }; }

  /** `nose` is how far its nose is from (x, y), and `busy` when it whizzes about and has other things to do. `calm` is for whoever wants less motion: nothing trembles or flaps. */
  tick(dt: number, s: { readonly x: number; readonly y: number }, nose: number, { food, threat, fear = 0, lunge = false, full = false }: Scene = {}, busy = false, calm = false): void {
    this.t += dt; this.calm = calm;
    this.smack = Math.max(0, this.smack - dt); this.taunt = Math.max(0, this.taunt - dt); this.scare = Math.max(0, this.scare - dt);
    const gap = food ? Math.hypot(food.x - s.x, food.y - s.y) - nose : Infinity, scared = threat ? fear : 0;
    if (busy) this.taunt = this.scare = 0;
    if (lunge && scared > SCREAMS && !busy) { this.scare = CLOSE; this.taunt = 0; }
    this.mood = busy || full ? 'none' : lunge && scared > SCREAMS ? 'scream' : this.taunt ? 'tongue' : this.smack ? 'gulp' : scared > CHATTERS ? 'fear' : gap < NEAR ? 'food' : 'none';
    const to = SHAPES[this.mood], k = 1 - Math.exp(-dt * (this.mood === 'gulp' || this.mood === 'scream' ? 38 : 18)), { at } = this;
    // It appears in the shape it is to have, rather than growing out of the last one.
    if (at.there < .05 && this.mood !== 'none') Object.assign(at, to, { there: at.there });
    for (const n of ['open', 'wide', 'smile', 'tongue', 'shakes', 'there'] as const) {
      // On its way out it keeps its shape.
      if (this.mood === 'none' && n !== 'there') continue;
      at[n] = lerp(at[n], n === 'open' && this.mood === 'food' ? to.open + .85 * (1 - clamp(gap / NEAR)) : to[n], k);
    }
  }

  /** Whether there is anything of it to see. */
  get shown(): boolean { return this.at.there > .3; }

  /** Round pixel (X, Y) of whatever is drawn on, where its nose is, on a fish that faces `heading`. `size` is 1 on a slim one. */
  mouth(put: (x: number, y: number, c: Color) => void, X: number, Y: number, size: number, heading: number): void {
    if (!this.shown) return;
    const { t, calm, at: { open, wide, smile, tongue, shakes, there } } = this, s = size * there, c = Math.cos(heading), q = Math.sin(heading);
    const W = 3.6 * wide * s, D = (.55 + open * 2.5) * s, lip = 1.25 * s, clenched = shakes > .6, box = Math.ceil(12 * s) + 1;
    // Nearly shut, or with its teeth bared, it is further out, clear of its eyes.
    const ahead = 1.5 * s * Math.max(clenched ? 1.2 : 0, 1 - open * 1.6), far = tongue > .4 ? (tongue * 6.5 + (calm ? 0 : Math.sin(t * 9) * .6)) * s : 0;
    /** How far a spot is outside of it, less than 0 in it: `u` ahead of its nose, and `v` to the side. */
    const middle = (v: number): number => D * .75 + ahead - smile * v * v / (W * 1.6) + (calm ? 0 : shakes * Math.sin(v * 1.9 / s + t * 26) * .5 * s);
    const lick = (u: number, v: number): number => (calm ? v : v - Math.sin(t * 24 - u * .6 / s) * u * .13);
    const out = (u: number, v: number): number => {
      const m = u - middle(v), k = Math.hypot(v / W, m / D), d = k * (k - 1) / (Math.hypot(v / W / W, m / D / D) || 1) - lip;
      return Math.min(k ? d : -lip, far && u > D * .4 ? Math.hypot(lick(u, v), Math.max(0, u - far)) - 1.75 * s : Infinity);
    };
    for (let j = -box; j <= box; j++) for (let i = -box; i <= box; i++) {
      const u = i * c + j * q, v = -i * q + j * c, d = out(u, v);
      if (d > 1) continue;
      // The line round it is only where it stands out from its head.
      if (d > 0) { if (u > .5) put(X + i, Y + j, LINE); continue; }
      const m = u - middle(v), w = lick(u, v);
      if (far && u > D * .4 && Math.hypot(w, Math.max(0, u - far)) < 1.75 * s) put(X + i, Y + j, Math.abs(w) < .5 && u < far - .5 ? GROOVE : TONGUE);
      else if (d > -lip) put(X + i, Y + j, i + j < -W * .55 ? SHEEN : LIP);
      else if (clenched) put(X + i, Y + j, Math.abs(m) < .5 || Math.abs(Math.round(v / s)) % 3 === 1 ? THROAT : TOOTH);
      else put(X + i, Y + j, open > .4 && m > D * .3 ? TONGUE : THROAT);
    }
  }

  /** On the slim fish, wherever its nose has swung to. */
  draw(v: Painter, s: { readonly x: number; readonly y: number; readonly heading: number; readonly phase: number; readonly bend: number; readonly effort: number }, art: Above, shown = 5): void {
    if (!this.shown || !v.sees(s.x, s.y, art.radius)) return;
    const night = v.env.dark * SHINES, [x, y] = spotOf(art, s.heading, s.phase, s.bend, .18 + s.effort, 1.2, 0);
    this.mouth((i, j, c) => v.under(s.x + i, s.y + j, shining(c, night), shown, true), Math.round(x), Math.round(y), 1, s.heading);
  }
}
