import { bubbles } from './bubbles';
import { orangeFish } from './cast';
import { drawAbove } from './fish-above';
import { clamp, lerp } from './grid';
import { rgbOf, type Color } from './kit';
import type { Env } from './light';
import type { Stand } from './lobby';
import type { Painter } from './painter';
import { P } from './palette';
import { SHARK, hammerhead } from './shark-above';
import { Shoals } from './shoal';

/** The middle of the view: deep water to the left of it for the hunter, the reef to the right for the fish. */
export const HERE = { x: 1218, y: 1262 } as const;
/** How long the orange fish is here, and how many times its size the hammerhead: this close, both look their part. */
const LONG = 64, LARGE = 1.55;

/** What the water leaves of a colour: `by` of it is gone. */
const sunk = (c: Color, by: number): Color => { const sea = rgbOf(P.sea[6]); return rgbOf(c).reduce((out, v, i) => out | Math.round(lerp(v, sea[i], by)) << i * 8, c & 0xff000000) >>> 0; };
/** The game's hammerhead, larger than its painters have it: worked out a pixel at a time. */
function drawLarge(v: Painter, x0: number, y0: number, h: number, beat: number, deep: number, size: number, by: number): void {
  const { long, reach, squash } = SHARK, R = Math.ceil(reach * size), cos = Math.cos(h), sin = Math.sin(h), sun = sin * .55 - cos * .83 > 0 ? 1 : -1;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const py = y / squash, a = (x * cos + py * sin) / size;
    if (a > long + 1 || a < -long - 12) continue;
    const u = a / long, w = clamp((.55 - u) / 1.9), color = hammerhead(a, (-x * sin + py * cos) / size - Math.sin(beat + u * 2.5) * w * w * 9, sun);
    if (color) v.under(x0 + x, y0 + y, sunk(color, by), deep);
  }
}

/** The sea behind the joining screen, and the two animals waiting in it: a dim shape in the deep until somebody takes it. */
export class Backdrop {
  private readonly shoals = new Shoals(8);
  private readonly art = orangeFish(LONG);
  private readonly beats = { hunter: 0, fish: 0 };
  private t = 0;

  constructor() { this.shoals.reseed(31); }

  tick(dt: number, stands: readonly Stand[], w: number, h: number, night: boolean): void {
    this.t += dt;
    for (const { side, up, off } of stands) this.beats[side] += dt * (1.6 + up * 2.4 + off * 5) * (side === 'hunter' ? 1 : 1.7);
    this.shoals.tick(dt, this.t, HERE.x, HERE.y, w, h, night);
  }

  /** `u` is how many of the page's pixels an art pixel is. */
  draw(view: Painter, stands: readonly Stand[], u: number, env: Env): void {
    const { t, shoals, beats, art } = this, cx = Math.round(HERE.x - view.w / 2), cy = Math.round(HERE.y - view.h / 2);
    view.paint({
      x: cx, y: cy, t, env, glows: [],
      under(v) {
        shoals.draw(v);
        bubbles(v, t, false);
        stands.forEach(({ side, up, off, x: px, y: py, wide }, i) => {
          const x = cx + px / u + off * 9 + Math.sin(t * .7 + i * 2) * 2, y = cy + py / u + Math.sin(t * .9 + i) * 2;
          const deep = Math.round(lerp(side === 'hunter' ? 85 : 60, 5, up));
          if (side === 'hunter') {
            // Never wider than the room there is for it.
            const size = clamp(wide / u / 70, 1, LARGE), h = -.16 + off * .1;
            v.fishShade(x, y, h, 64 * size, 26 * size, 40);
            drawLarge(v, x, y, h, beats.hunter, deep, size, .5 * (1 - up));
            return;
          }
          v.fishShade(x, y, -.22, art.len, art.wide, 12);
          drawAbove(art, -.22, beats.fish, 0, (dx, dy, c) => v.under(x + dx, y + dy, sunk(c, .62 * (1 - up)), deep), 0, .4 + up * .3 + off * .5);
          if (up > .5) v.halo(x, y, { rgb: [1, .6, .24], r: 40, k: .7 * up });
        });
      },
      surface(v) { bubbles(v, t, true); },
      over() {},
    });
  }
}
