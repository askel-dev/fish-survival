import { Chunks } from './chunks';
import type { Box } from './field';
import { framesOf } from './kit';
import type { Bed } from './scene-more';
import type { Lamp, Thing } from './things';

// The breeze can exceed one in a gust. Include sideways motion and subpixel rounding.
const sway = (th: Thing) => Math.ceil((th.sway ?? 0) * 1.4);

/** What the water shows of a thing. Trimmed animation frames can have different anchors: the box has room for them all. */
function mirrorBox(th: Thing): Box {
  const pad = sway(th) + 1, frames = framesOf(th.s);
  return {
    x0: th.x - Math.max(...frames.map(s => s.ax)) - pad, x1: th.x + Math.max(...frames.map(s => s.w - s.ax)) + pad,
    y0: th.y + 1, y1: th.y + Math.max(...frames.map(s => s.ay)) + 1,
  };
}

function lampBox(l: Lamp): Box {
  const r = l.r + 1;
  return { x0: l.x - r, x1: l.x + r, y0: l.y - r, y1: l.y + r * 1.1 };
}

/** Everything set down in the world, in the order it is laid down, and what of it a view has to ask for. */
export class Scenery {
  readonly mirrors = new Chunks<Thing>();
  readonly lamps = new Chunks<Lamp>();
  constructor(readonly allThings: readonly Thing[], readonly allBeds: readonly Bed[], readonly allLamps: readonly Lamp[]) {
    for (const th of allThings) if (th.mirror) this.mirrors.add(th, mirrorBox(th));
    for (const l of allLamps) this.lamps.add(l, lampBox(l));
  }
}
