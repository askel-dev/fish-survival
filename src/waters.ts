import { smooth } from './grid';
import { sample, signed, soft, type Fields, type Pt } from './field';
import type { Color } from './kit';
import type { Hands } from './scene-more';

/*
 * Waters of their own out in the open sea. There are none now. Each is a file with one `OwnWater` in
 * it, and its name in the list `WATERS` in scene.ts. It says where the water is, how deep, what its floor looks like and
 * what stands there; the ground is baked from that and the sea drawn over it as everywhere else.
 */
export interface OwnWater {
  readonly name: string;
  /** Round it, in world pixels, eight points or so. The line is smoothed and roughened. Leave a screen of empty water (480) to the next. */
  readonly outline: readonly Pt[];
  /** Over how many pixels in from its outline the open sea's depth (some 180 to 255) goes over into its own. */
  readonly edge: number;
  /** How deep it is at a spot `inn` pixels in from the outline, 1 to 255. The fish that live there go by it: under 58 the shallows', under 114 the shelf's, under 202 the drop-off's. */
  depth(x: number, y: number, inn: number): number;
  /** What its floor looks like where it is `z` deep, by daylight and with no water over it. Nothing given: sand, with weed and stones in it (`bedColor` in ground.ts). */
  floor?(x: number, y: number, z: number, inn: number): Color;
  /** Sets down what stands in it, once, when the game starts: `beds` for what lies under water, `stand` for what comes out of it (with `mirror` it stops a boat). */
  fill?(hands: Hands): void;
}

/** How far the roughening can move the outline either way. */
const ROUGH = 44;
const all: { water: OwnWater; field: Fields }[] = [];
/** Puts a water on the map. Before anyone asks how deep the sea is. */
export function addWater(water: OwnWater): void { all.push({ water, field: signed([water.outline], ROUGH) }); }

/** The water a spot is in, how far in from its outline, and how much of the depth there is its own, 0 to 1. */
export function waterAt(x: number, y: number): { water: OwnWater; inn: number; share: number } | null {
  for (const { water, field } of all) {
    const d = sample(field, x, y);
    if (d <= -ROUGH) continue;
    // `soft`, or its bays have straight sides.
    const inn = d + (soft(x, y, 130, 71) - .5) * 64 + (soft(x, y, 42, 72) - .5) * 24;
    if (inn > 0) return { water, inn, share: smooth(inn / water.edge) };
  }
  return null;
}
