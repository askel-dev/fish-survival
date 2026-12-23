import { aboveOf, drawAbove } from './fish-above';
import { clamp, lerp } from './grid';
import { depthOf, bedOf } from './ground';
import { shining } from './glow';
import { hsl } from './hsl';
import { WORLD } from './map';
import { reefs } from './scene';
import { species, type Species } from './species';
import type { View } from './view';

// The long fins make the player easy to follow against schools of small fish.
const base = species.find(s => s.id === 'dropoff-2')!;
const orange: Species = {
  ...base, genome: {
    ...base.genome, family: 'classic', pattern: 'bands', patternCount: 3,
    colors: {
      base: hsl(23, 98, 58), fin: hsl(9, 94, 55), belly: hsl(45, 98, 82),
      pattern: hsl(46, 90, 93), eye: hsl(224, 52, 16),
    },
  },
};

export const DASH_COST = 25;
export const START_LENGTH = 22;
const MAX_LENGTH = 56;

export interface Steering { x: number; y: number; fast: boolean }

export function navigable(x: number, y: number): boolean {
  const margin = 16;
  if (x < WORLD.x0 + margin || y < WORLD.y0 + margin || x > WORLD.x1 - margin || y > WORLD.y1 - margin) return false;
  if (depthOf(x, y) < 9 || depthOf(x - 8, y) < 5 || depthOf(x + 8, y) < 5 ||
      depthOf(x, y - 7) < 5 || depthOf(x, y + 7) < 5) return false;
  return !reefs.some(r => x > r.x0 - 8 && x < r.x1 + 8 && y > r.y0 - 7 && y < r.y1 + 7);
}

export class Player {
  x = 1266;
  y = 1198;
  heading = -.25;
  vx = 0;
  vy = 0;
  eaten = 0;
  stamina = 100;
  private art = aboveOf(orange, START_LENGTH);
  private growth = .5;
  private burst = 0;
  private recovery = 0;
  private held = false;
  private sprinting = false;
  private turnRate = 0;
  private phase = 0;
  private bend = 0;
  private effort = 0;

  get speed(): number { return Math.hypot(this.vx, this.vy); }
  get length(): number { return this.art.len; }
  get dashing(): boolean { return this.burst > 0; }

  eat(size: number): void {
    this.eaten++;
    // Larger meals matter more as the fish grows. Keep fractional gains.
    this.growth += 1.8 * size / this.length * (START_LENGTH / this.length) ** 2;
    const length = Math.min(MAX_LENGTH, START_LENGTH + Math.floor(this.growth));
    if (length !== this.length) this.art = aboveOf(orange, length);
  }

  private dash(dt: number, pressed: boolean): void {
    this.burst = Math.max(0, this.burst - dt);
    if (pressed && !this.held && !this.dashing && this.stamina >= DASH_COST) {
      this.stamina -= DASH_COST;
      this.burst = .23;
      this.sprinting = true;
    }
    this.held = pressed;
    if (!pressed) this.sprinting = false;
    if (this.sprinting && !this.dashing) {
      this.stamina = Math.max(0, this.stamina - dt * 25);
      if (!this.stamina) this.sprinting = false;
    }
    if (this.dashing || this.sprinting) this.recovery = .5;
    else if (this.recovery > 0) this.recovery -= dt;
    else this.stamina = Math.min(100, this.stamina + dt * 32);
  }

  tick(dt: number, input: Steering): void {
    this.dash(dt, input.fast);
    const aim = Math.min(1, Math.hypot(input.x, input.y));
    const fast = this.dashing || this.sprinting;
    const strength = fast ? 1 : aim;
    const angle = Math.atan2(input.y, input.x) - this.heading;
    const turn = aim ? Math.atan2(Math.sin(angle), Math.cos(angle)) : 0;
    // At low speeds the fish can curl round tightly; at speed it carves an arc.
    const limit = lerp(7.5, 3.2, clamp(this.speed / 122));
    this.turnRate = lerp(this.turnRate, clamp(turn * 7, -limit, limit), 1 - Math.exp(-dt * 13));
    this.heading += this.turnRate * dt;
    this.bend = lerp(this.bend, clamp(this.turnRate / 5 + turn * .16, -1, 1), 1 - Math.exp(-dt * 9));

    // A few strokes at cruising pace, then a short glide. A sprint keeps stroking.
    const stroke = .5 + .5 * Math.cos(this.phase * .5);
    const pace = this.dashing ? 210 : fast ? 122 : 78 * (.72 + .28 * stroke);
    const target = strength * pace * Math.max(.1, Math.cos(turn));
    const effort = strength * (fast ? 1.25 : .35 + .7 * stroke) + .35 * Math.abs(this.bend);
    this.effort = lerp(this.effort, effort, 1 - Math.exp(-dt * 8));
    this.phase += dt * (2.6 + this.effort * 11);

    // Water resists motion across the body more than along it. The previous
    // velocity carries the fish into a turn or a glide until that drag takes it away.
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
    let forward = this.vx * cos + this.vy * sin;
    const sideways = (this.vy * cos - this.vx * sin) * Math.exp(-dt * 10);
    const response = this.dashing ? 19 : !strength ? 3.5 : Math.abs(turn) > .65 ? 8 : forward < target ? 4.8 : 4;
    forward = lerp(forward, target, 1 - Math.exp(-dt * response));
    this.vx = cos * forward - sin * sideways;
    this.vy = sin * forward + cos * sideways;
    if (!strength && this.speed < .4) { this.vx = 0; this.vy = 0; }

    const dx = this.vx * dt, dy = this.vy * dt;
    if (navigable(this.x + dx, this.y + dy)) {
      this.x += dx; this.y += dy;
    } else {
      // The bank absorbs the blocked part of the momentum.
      if (navigable(this.x + dx, this.y)) this.x += dx; else this.vx = 0;
      if (navigable(this.x, this.y + dy)) this.y += dy; else this.vy = 0;
    }
  }

  draw(view: View, t: number): void {
    const { x, y, heading, art: playerArt } = this;
    if (!view.sees(x, y, Math.max(playerArt.radius, 28))) return;
    const depth = 5;
    view.fishShade(x, y, heading, playerArt.len, playerArt.wide, bedOf(x, y) - depth);
    const put = view.swimmer(x, y, depth, t, depth, false);
    drawAbove(playerArt, heading, this.phase, this.bend, (dx, dy, c) =>
      put(dx, dy, shining(c, view.env.dark * .55)), 0, .18 + this.effort);
    view.halo(x, y, { rgb: [1, .6, .24], r: 24, k: .7 });
  }
}
