import type { Above } from './fish-above';
import type { Halo } from './glow';
import type { Color } from './kit';
import type { Env } from './light';

/*
 * What the game draws on: `Card` (card.ts), or something in its place in the tests. The island itself is drawn by the
 * painter, so a frame says only where the camera is, what time it is, and what moves.
 */

/** Sea that shines blue after dark where something stirs it: a wake, a darting fish. `k` is how hard it was stirred, 0 to 1. */
export interface Glow { x: number; y: number; r: number; k: number }

/** A fish as it is this moment, its middle at world (x, y). */
export interface Swimmer {
  art: Above;
  x: number; y: number;
  /** The way it faces, how far through its tail's beat it is, how hard it turns, and how wide it swings its tail. */
  h: number; phase: number; bend: number; stroke: number;
  /** How deep it is, 0 to 255, and how deep it is drawn: less, or nobody would find it. */
  down: number; deep: number;
  /** How much all of it shines after dark, 0 to 1. One that does keeps its own colours by day, with none of the water's in them. */
  shine?: number;
}
/** The hammerhead: how far through its tail's beat it is, and how hard it turns. `charge` is for one that a player steers: how brightly the lunge it has ready shines, 0 to 1. */
export interface Hammerhead { x: number; y: number; h: number; beat: number; bend: number; deep: number; gold?: boolean; charge?: number }

export interface Painter {
  /** Its size in art pixels, and the world pixel at its top left. */
  readonly w: number; readonly h: number;
  readonly cx: number; readonly cy: number;
  readonly env: Env;
  /** Draws a frame. */
  paint(frame: Frame): void;
  /** Whether something `rx` by `ry` round world (x, y) can be seen: a moving thing can cross the edge with its middle outside. */
  sees(x: number, y: number, rx: number, ry?: number): boolean;

  /* What moves, drawn one over the other as it comes. All of it takes fractions of a pixel. */
  /** A pixel of something in the water at world (x, y), `deep` down (0–255). `mine`: it is part of one of the players' animals, so near the top nothing on the water lies over it. */
  under(x: number, y: number, color: Color, deep: number, mine?: boolean): void;
  /** One pixel on the water, in whatever shade lies there; nothing on land. The players' animals show through it, unless it is thrown up `high`. */
  foam(x: number, y: number, color: Color, high?: boolean): void;
  /** The shadow on the bed of something that swims `above` it, heading `h`. Draw it before them. */
  fishShade(x: number, y: number, h: number, long: number, wide: number, above: number): void;
  fish(f: Swimmer): void;
  hammerhead(s: Hammerhead): void;
  /** After dark, light thrown round world (x, y) onto whatever lies there, `by` of it. */
  halo(x: number, y: number, light: Halo, by?: number): void;
}

/** One moment: the camera's top left in the world, the clock, the hour's light, and what moves, laid into the still scene. */
export interface Frame {
  x: number; y: number; t: number; env: Env;
  /** How far to soften the colours of the scenery behind the swimmers, 0 to 1. */
  reefFade?: number;
  /** The lighthouse's light where it goes round in a match (sweep.ts), in place of its slow one: the way it points, and how strong it is, 0 to 1. */
  sweep?: { readonly a: number; readonly by: number };
  /** Water stirred up, shining after dark. */
  glows: readonly Glow[];
  /** Draws what swims, after the weed and before the water. */
  under(p: Painter): void;
  /** Draws on the water's skin, before anything stands on it: bubbles, foam. */
  surface(p: Painter): void;
  /** Draws over the water and the things: warnings. */
  over(p: Painter): void;
}
