import { overlaps } from './chunks';
import { lampBox, movingIn } from './visibility';
import type { Env } from './light';
import { rockLines } from './edges';
import { scenery } from './scene';
import type { Glow, Lamp, Thing, View } from './view';

/** What moves, for one frame: laid into the still scene. */
export interface Moving {
  things: Thing[];
  lamps?: Lamp[];
  /** Water stirred up, shining after dark. */
  glows?: Glow[];
  /** Draws what swims, after the weed and before the water. */
  under?: (v: View) => void;
  /** Draws on the water's skin, before anything stands on it: wakes, rings. */
  surface?: (v: View) => void;
  /** Draws over the water and the things: the line, drops, sparks. */
  over?: (v: View) => void;
}

/** One whole frame of the island with its top left at world (cx, cy). */
export function drawFrame(v: View, cx: number, cy: number, t: number, env: Env, m: Moving): void {
  v.begin(cx, cy, env);
  const view = { x0: cx, y0: cy, x1: cx + v.w, y1: cy + v.h };
  const moving = movingIn(m.things, view, t, env);
  scenery.drawBed(v, view, t);
  m.under?.(v);
  v.water(t, env);
  for (const th of scenery.mirrors.visible(view)) v.mirror(th, t);
  for (const th of moving.mirrors) v.mirror(th, t);
  for (const th of scenery.foam.visible(view)) { rockLines(v, th, t); v.collar(th, t, env); }
  m.surface?.(v);
  const lamps = env.lamp > 0 ? scenery.lamps.visible(view) : [];
  if (env.lamp > 0 && m.lamps) for (const l of m.lamps) if (overlaps(view, lampBox(l))) lamps.push(l);
  v.shining(t, env, lamps, m.glows ?? []);
  scenery.castShadows(v, view, t, env);
  v.cloudShade(t, env);
  // Someone in a tree's shade is in it too, but not in their own.
  const lights = new Map(moving.bodies.map(th => [th, v.litAt(th.x, th.y, env)]));
  for (const th of moving.shadows) v.castShadow(th, t, env);
  v.mist(t, env);
  const all = scenery.bodies.visible(view).concat(moving.bodies).sort((a, b) => a.y + (a.over ?? 0) - b.y - (b.over ?? 0));
  for (const th of all) {
    v.stand(th, t, lights.get(th) ?? Math.round(v.cloudAt(th.x, th.y + 1)) << 8);
  }
  m.over?.(v);
  v.light(env, lamps, t);
}
