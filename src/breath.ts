import { clamp, lerp, TAU } from './grid';
import { ink, lit, type Color } from './kit';
import { P } from './palette';
import { DASH_COST, type Player } from './player';
import type { Painter } from './painter';

/*
 * The player's stamina as bubbles in its wake: one a dash. A spent one bursts, then swells back.
 * With all of them full there is nothing to tell, and they go.
 */
const BUBBLES = 100 / DASH_COST;
/** Seconds they stay once full, and the last of those in which they shrink away. */
const STAYS = 1.4, GOES = .3;
/** Seconds a burst takes. */
const BURST = .28;

const RIM = lit(P.foam[2]), RIM_NIGHT = lit(P.sea[0]), FILL = lit(P.sea[2]), FILL_NIGHT = lit(P.sea[4]);
const EDGE = lit(P.sea[8]), EMPTY = lit(P.foam[1]), EMPTY_NIGHT = lit(ink('#8fa6dc')), LOW = lit(ink('#ff935b')), LOW_FILL = lit(P.wood[2]);

export class Breath {
  private readonly at = Array.from({ length: BUBBLES }, () => ({ x: 0, y: 0, full: true, burst: 0 }));
  private placed = false;
  /** Seconds since they were last all full. */
  private rested = 0;
  get shown(): boolean { return this.rested < STAYS; }

  tick(dt: number, p: Player, waiting: boolean): void {
    this.rested = waiting || p.stamina < 100 ? 0 : this.rested + dt;
    const away = 12 + p.length * .5;
    this.at.forEach((b, i) => {
      const a = p.heading + Math.PI + (i - (BUBBLES - 1) / 2) * .5;
      // Each hangs back a little more than the last, so they string out behind a dash.
      const near = this.placed ? 1 - Math.exp(-dt * (13 - i * 1.5)) : 1;
      b.x = lerp(b.x, p.x + Math.cos(a) * away, near);
      b.y = lerp(b.y, p.y + Math.sin(a) * away, near);
      const full = p.stamina >= DASH_COST * (i + 1);
      b.burst = b.full && !full ? BURST : Math.max(0, b.burst - dt);
      b.full = full;
    });
    this.placed = true;
  }

  draw(v: Painter, stamina: number): void {
    if (!this.shown) return;
    const shrink = clamp((STAYS - this.rested) / GOES), night = v.env.night > .5;
    this.at.forEach(({ x, y, burst }, i) => {
      const r = (i === BUBBLES - 1 ? 3 : 4) * shrink, air = clamp(stamina / DASH_COST - i);
      if (burst > 0) ring(v, x, y, r + 1 + (1 - burst / BURST) * 4, 1, night ? RIM_NIGHT : RIM);
      if (air <= 0) { if (burst <= 0) ring(v, x, y, r, 6, night ? EMPTY_NIGHT : EMPTY); return; }
      // Too little for a dash: the one that is filling says so.
      const low = stamina < DASH_COST;
      bubble(v, x, y, air < 1 ? Math.max(1, Math.round(r * air)) : r, low ? LOW : night ? RIM_NIGHT : RIM, low ? LOW_FILL : night ? FILL_NIGHT : FILL);
    });
  }
}

/** Four dashes round a circle, each `long` tenths of a quarter. */
function ring(v: Painter, x: number, y: number, r: number, long: number, c: Color): void {
  for (let k = 0; k < 40; k++) if (k % 10 < long) v.foam(x + Math.round(Math.cos(k / 40 * TAU) * r), y + Math.round(Math.sin(k / 40 * TAU) * r), c);
}

function bubble(v: Painter, x: number, y: number, r: number, rim: Color, fill: Color): void {
  const out = Math.ceil(r) + 1;
  for (let j = -out; j <= out; j++) for (let i = -out; i <= out; i++) {
    const d = Math.hypot(i, j);
    if (d > r + 1.3) continue;
    const glint = r >= 3 && j === -1 && (i === -1 || i === -2);
    v.foam(x + i, y + j, d > r + .3 ? EDGE : d > r * .8 || glint ? rim : fill);
  }
}
