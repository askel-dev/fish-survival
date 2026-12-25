import { clamp } from './grid';
import { depthOf } from './ground';
import { STRIKES, StrikeWater, WIND, drawJaws, ripples, strikeGlows, type Pose, type Strike } from './strike';
import type { Glow, Painter } from './painter';
import { SHALLOW, type Player } from './player';

// A bite connects at the nose, against the fleshy part of the target.
// Passing over a tail or brushing a predator's flank is safe. `girth` is how much rounder it is than its length says.
export function bites(x: number, y: number, heading: number, length: number,
                      tx: number, ty: number, facing: number, size: number, girth = 0): boolean {
  const dx = x - tx + Math.cos(heading) * length * .41;
  const dy = y - ty + Math.sin(heading) * length * .41;
  const radius = 2 + size * .18 + length * .12 + girth;
  if (Math.abs(dx) > size + radius || Math.abs(dy) > size + radius) return false;
  const c = Math.cos(facing), s = Math.sin(facing);
  const along = clamp(dx * c + dy * s, -size * .2, size * .27);
  return Math.hypot(dx - along * c, dy - along * s) < radius;
}

// And only at about the same depth: the longer the biter, the further its jaws reach.
export const level = (deep: number, other: number, length: number): boolean =>
  Math.abs(deep - other) < 10 + length * .15;

export type HuntCue = (what: 'warn' | 'lunge', x: number) => void;

const CREEP = 5, REST = 6;
/** Seconds a miss shows. */
const DAZES = 1;

export class Hunt {
  constructor(readonly strike: Strike = STRIKES.bendy, private readonly length = 30) {}
  private age = -1;
  private rest = 0;
  private water?: StrikeWater;
  get active(): boolean { return this.age >= 0; }
  get striking(): boolean { return this.age >= WIND; }
  get ready(): boolean { return !this.active && !this.rest; }

  /** It came, and came to nothing, just now. */
  get missed(): boolean { return this.rest > REST - DAZES; }
  /** How far its jaws are open, 0 to 1. */
  get open(): number { return this.striking ? 1 : this.active ? clamp(this.age / (WIND * .45)) : 0; }

  /** How much it is to be feared: it lines up, then comes. */
  get threat(): number { return this.striking ? 1 : this.active ? .45 : 0; }

  private stop(rest: number): void {
    this.age = -1;
    this.rest = rest;
    this.water = undefined;
  }

  tick(dt: number, x: number, y: number, p: Player, reach: number, larger: boolean, cue?: HuntCue): Pose | undefined {
    this.rest = Math.max(0, this.rest - dt);
    if (this.rest > 0) return;
    const launched = this.striking;
    const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
    // Once it has spotted prey, only getting completely out of reach loses it in open water.
    const escaped = !p.hidden && d >= (this.water?.reach ?? reach);
    if (!larger || escaped || (!launched && (p.hidden || !this.clear(x, y, dx, dy, d)))) {
      if (this.active) this.stop(2);
      return;
    }
    if (!this.water) {
      const h = Math.atan2(dy, dx);
      const from = { x: x + CREEP * Math.cos(h), y: y + CREEP * Math.sin(h), h };
      this.water = new StrikeWater(from, this.strike, this.length, p.length);
      if (!this.water.area) { this.stop(2); return; }
      this.age = 0;
      cue?.('warn', x);
    } else this.age += dt;
    if (this.age < WIND - 1e-8) {
      if ('dashing' in p) this.water.pull(dt, this.age, p);
      const { x, y, h } = this.water.from, left = CREEP * (1 - this.age / WIND);
      return { x: x - left * Math.cos(h), y: y - left * Math.sin(h), h };
    }
    this.age = Math.max(WIND, this.age);
    if (!launched) {
      this.water.aim(p);
      cue?.('lunge', x);
    }
    const pose = this.water.at(this.age - WIND);
    if (!pose) this.stop(REST);
    return pose;
  }

  warn(v: Painter, calm: boolean, p: Player): void {
    if (this.water) ripples(v, this.water, this.age, calm, p);
  }

  jaws(v: Painter, pose: Pose, calm: boolean, t: number): void {
    if (!this.active) return;
    const open = calm ? 1 : this.open;
    const shake = open > .9 && !calm ? Math.sin(t * 60) * .04 : 0;
    drawJaws(v, pose, this.length, open, shake);
  }

  glows(out: Glow[], p: Player): void {
    if (this.water && !this.striking) strikeGlows(out, this.water, this.age, p);
  }

  caught(x: number, y: number, h: number, p: Player): boolean {
    return this.striking && !!this.water?.catches(x, y, h, p);
  }

  private clear(x: number, y: number, dx: number, dy: number, distance: number): boolean {
    const steps = Math.ceil(distance / 8);
    for (let i = 1; i <= steps; i++) {
      if (depthOf(x + dx * i / steps, y + dy * i / steps) < SHALLOW) return false;
    }
    return true;
  }
}
