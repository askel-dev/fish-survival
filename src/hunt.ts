import { clamp } from './grid';
import { depthOf } from './ground';
import { ink, lit } from './kit';
import type { Painter } from './painter';
import { SHALLOW, type Player } from './player';

// A bite connects at the nose, against the fleshy part of the target.
// Passing over a tail or brushing a predator's flank is safe.
export function bites(x: number, y: number, heading: number, length: number,
                      tx: number, ty: number, facing: number, size: number): boolean {
  const dx = x - tx + Math.cos(heading) * length * .41;
  const dy = y - ty + Math.sin(heading) * length * .41;
  const radius = 2 + size * .18 + length * .12;
  if (Math.abs(dx) > size + radius || Math.abs(dy) > size + radius) return false;
  const c = Math.cos(facing), s = Math.sin(facing);
  const along = clamp(dx * c + dy * s, -size * .2, size * .27);
  return Math.hypot(dx - along * c, dy - along * s) < radius;
}

// And only at about the same depth: the longer the biter, the further its jaws reach.
export const level = (deep: number, other: number, length: number): boolean =>
  Math.abs(deep - other) < 10 + length * .15;

const red = lit(ink('#ff624d')), gold = lit(ink('#ffdd7a')), shadow = ink('#361e35');

export type HuntCue = (what: 'warn' | 'lunge', x: number) => void;

export class Hunt {
  private remaining = 0;
  private rest = 0;
  get active(): boolean { return this.remaining > 0; }
  get striking(): boolean { return this.remaining > 0 && this.remaining <= 2.4; }

  // First turn to face the player, then commit to the chase. Losing sight
  // across a bank, in coral or by being outgrown ends pursuit immediately.
  tick(dt: number, x: number, y: number, p: Player, reach: number, larger: boolean, cue?: HuntCue): void {
    this.rest = Math.max(0, this.rest - dt);
    if (this.rest > 0) return;
    const striking = this.striking;
    if (this.active) {
      this.remaining -= dt;
      if (!this.active) { this.rest = 4; return; }
    }
    const dx = p.x - x, dy = p.y - y, range = this.active ? reach + 65 : reach;
    if (larger && !p.hidden && Math.abs(dx) < range && Math.abs(dy) < range) {
      const d = Math.hypot(dx, dy);
      if (d < range && this.clear(x, y, dx, dy, d)) {
        if (!this.active) { this.remaining = 3.2; cue?.('warn', x); }
        else if (!striking && this.striking) cue?.('lunge', x);
        return;
      }
    }
    if (this.active) { this.remaining = 0; this.rest = 2; }
  }

  private clear(x: number, y: number, dx: number, dy: number, distance: number): boolean {
    const steps = Math.ceil(distance / 8);
    for (let i = 1; i <= steps; i++) {
      if (depthOf(x + dx * i / steps, y + dy * i / steps) < SHALLOW) return false;
    }
    return true;
  }

  warn(v: Painter, x: number, y: number): void {
    if (!this.active) return;
    const color = this.striking ? red : gold;
    for (let j = 0; j < 11; j++) for (let i = -2; i <= 2; i++) {
      if (Math.abs(i) === 2 && (j === 0 || j === 10)) continue;
      const mark = Math.abs(i) <= 1 && ((j >= 1 && j <= 5) || j === 8 || j === 9);
      v.foam(x + i, y + j - 11, mark ? color : shadow);
    }
  }
}
