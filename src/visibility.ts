import { Chunks, overlaps } from './chunks';
import type { Box } from './field';
import { CELL, haloOf, RISES } from './glow';
import type { Sprite } from './kit';
import { maxShadow, type Env } from './light';
import type { Bed } from './scene-more';
import type { Lamp, Thing, View } from './view';

function extent(th: Thing, bounds: (s: Sprite) => Box): Box {
  if (typeof th.s !== 'function') return bounds(th.s);
  // Trimmed animation frames can have different anchors.
  const boxes = th.s.frames.map(bounds);
  return {
    x0: Math.min(...boxes.map(b => b.x0)), x1: Math.max(...boxes.map(b => b.x1)),
    y0: Math.min(...boxes.map(b => b.y0)), y1: Math.max(...boxes.map(b => b.y1)),
  };
}

function spriteBox(th: Thing, s: Sprite, pad: number): Box {
  const x = Math.round(th.x) - s.ax, y = Math.round(th.y - (th.lift ?? 0)) - s.ay;
  return { x0: x - pad, x1: x + s.w + pad, y0: y - (th.rocks ? 1 : 0), y1: y + s.h };
}

// The breeze can exceed one in a gust. Include sideways motion and subpixel rounding.
const sway = (th: Thing) => Math.ceil((th.sway ?? 0) * 1.4 + (th.rocks ?? 0));

function shadowBox(th: Thing, s: Sprite, sx: number, sy: number): Box {
  const { box, ax, ay } = s, pad = sway(th) + 1;
  const top = box?.height ?? ay + (th.lift ?? 0), bottom = box ? 0 : top - s.h + 1;
  const left = th.x - ax + (box?.x0 ?? 0), right = th.x - ax + (box ? box.x1 + 1 : s.w);
  return {
    x0: left + Math.min(bottom * sx, top * sx) - pad,
    x1: right + Math.max(bottom * sx, top * sx) + pad,
    y0: th.y + (box ? -box.depth : Math.round(bottom * sy)),
    y1: th.y + Math.round(top * sy) + 1,
  };
}

const bodyBox = (th: Thing, s: Sprite) => spriteBox(th, s, sway(th) + Math.ceil(th.rides ?? 0));

function mirrorBox(th: Thing, s: Sprite): Box {
  const pad = sway(th) + 1;
  return { x0: th.x - s.ax - pad, x1: th.x - s.ax + s.w + pad, y0: th.y + 1, y1: th.y + s.ay + 1 };
}

export function lampBox(l: Lamp): Box {
  const r = l.r + 1;
  return { x0: l.x - r, x1: l.x + r, y0: l.y - r, y1: l.y + r * 1.1 };
}

/** Moving sprites use their current position and frame instead of the static index. */
export function movingIn(things: Thing[], view: Box, t: number, env: Env) {
  const bodies: Thing[] = [], mirrors: Thing[] = [], shadows: Thing[] = [];
  for (const th of things) {
    const s = typeof th.s === 'function' ? th.s(t) : th.s;
    if (overlaps(view, bodyBox(th, s))) bodies.push(th);
    if (th.mirror && overlaps(view, mirrorBox(th, s))) mirrors.push(th);
    if (!th.noShadow && !s.flat && overlaps(view, shadowBox(th, s, env.sx, env.sy))) shadows.push(th);
  }
  return { bodies, mirrors, shadows };
}

/** Each pass has its own footprint. A tree can cast shade into a chunk without standing in it. */
export class Scenery {
  readonly beds = new Chunks<Bed>();
  readonly bodies = new Chunks<Thing>();
  readonly mirrors = new Chunks<Thing>();
  readonly foam = new Chunks<Thing>();
  readonly lamps = new Chunks<Lamp>();
  private readonly halos = new Chunks<Bed>();
  private readonly shadows = new Chunks<Thing>();

  constructor(things: Thing[], beds: Bed[], lamps: Lamp[]) {
    for (const b of beds) {
      this.beds.add(b, extent(b, s => spriteBox(b, s, Math.ceil(b.sway ?? 0))));
      const frames = typeof b.s === 'function' ? b.s.frames : [b.s];
      if (frames.some(haloOf)) this.halos.add(b, extent(b, s => {
        const r = (haloOf(s)?.r ?? 0) + CELL, y = b.y - s.ay + s.h / 2;
        return { x0: b.x - r, x1: b.x + r, y0: y - r, y1: y + r };
      }));
    }
    for (const th of things) {
      this.bodies.add(th, extent(th, s => bodyBox(th, s)));
      if (!th.noShadow && (typeof th.s === 'function' || !th.s.flat)) {
        this.shadows.add(th, extent(th, s => {
          const a = shadowBox(th, s, -maxShadow.x, maxShadow.y);
          const b = shadowBox(th, s, maxShadow.x, maxShadow.y);
          return { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: a.y0, y1: a.y1 };
        }));
      }
      if (!th.mirror) continue;
      this.mirrors.add(th, extent(th, s => mirrorBox(th, s)));
      if (!th.rocks && typeof th.s !== 'function' && th.s.w < 60) {
        const box = spriteBox(th, th.s, 7);
        this.foam.add(th, { ...box, y0: box.y0 + Math.floor(th.s.h * .45) - 2, y1: box.y1 + 8 });
      }
    }
    for (const l of lamps) this.lamps.add(l, lampBox(l));
  }

  drawBed(v: View, view: Box, t: number): void {
    for (const b of this.beds.visible(view)) {
      const s = typeof b.s === 'function' ? b.s(t) : b.s;
      if (typeof b.s === 'function' && !overlaps(view, spriteBox(b, s, Math.ceil(b.sway ?? 0)))) continue;
      v.underSprite(s, b.x, b.y, b.deep ?? 40, b.sway ?? 0, t, b.tuck);
    }
    if (v.env.dark > 0) for (const b of this.halos.visible(view)) {
      const s = typeof b.s === 'function' ? b.s(t) : b.s, halo = haloOf(s);
      if (halo) v.halo(b.x, b.y - s.ay + s.h / 2, halo, RISES[Math.min(255, b.deep ?? 40)]);
    }
  }

  castShadows(v: View, view: Box, t: number, env: Env): void {
    for (const th of this.shadows.visible(view)) {
      const s = typeof th.s === 'function' ? th.s(t) : th.s;
      if (overlaps(view, shadowBox(th, s, env.sx, env.sy))) v.castShadow(th, t, env);
    }
  }
}
