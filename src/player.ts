import { drawOrange, orangeFish } from './cast';
import { Goggle } from './goggle';
import { clamp, lerp } from './grid';
import { depthOf } from './ground';
import { Knock } from './knock';
import { WORLD } from './map';
import { BIG } from './mouthful';
import type { Painter } from './painter';
import { reefs } from './scene';
import { coralAt, STARTS } from './seen';

export const DASH_COST = 25;
export const START_LENGTH = 22;
/** Long enough to have outgrown the hammerhead. */
export const MAX_LENGTH = 60;

/** The thinnest water the player can swim in, and so the thinnest a hunter sees and follows it through. */
export const SHALLOW = 9;
/** How deep the player swims when it is after nothing. */
const SURFACE = 5;

export interface Steering { x: number; y: number; fast: boolean }

export function navigable(x: number, y: number): boolean {
  const margin = 16;
  if (x < WORLD.x0 + margin || y < WORLD.y0 + margin || x > WORLD.x1 - margin || y > WORLD.y1 - margin) return false;
  if (depthOf(x, y) < SHALLOW || depthOf(x - 8, y) < 5 || depthOf(x + 8, y) < 5 ||
      depthOf(x, y - 7) < 5 || depthOf(x, y + 7) < 5) return false;
  return !reefs.some(r => x > r.x0 - 8 && x < r.x1 + 8 && y > r.y0 - 7 && y < r.y1 + 7);
}

export class Player {
  x: number;
  y: number;
  heading: number;
  hidden: boolean;
  /** Only the drawing eases down into cover. Hunters lose sight at once. */
  private sunk = 0;
  deep = SURFACE;
  vx = 0;
  vy = 0;
  eaten = 0;
  /** The share of its pace it keeps, and below 1 it can't sprint: something is in its jaws. */
  laden = 1;
  stamina = 100;
  /** Dash was pressed this step, with nothing left for it. */
  tired = false;
  /** How big the last meal was next to the fish, 0 to 1. */
  ate = 0;
  readonly knock = new Knock();
  readonly eyes = new Goggle();
  /** How far through its tail's beat, how hard it curves (-1 to 1), and how hard it swims. */
  phase = 0;
  bend = 0;
  effort = 0;
  private art = orangeFish(START_LENGTH);
  private growth = .5;
  private burst = 0;
  private recovery = 0;
  private held = false;
  private sprinting = false;
  private turnRate = 0;

  constructor({ at, heading } = STARTS[0]) {
    [this.x, this.y] = at;
    this.heading = heading;
    this.hidden = coralAt(this.x, this.y);
  }

  get speed(): number { return Math.hypot(this.vx, this.vy); }
  get radius(): number { return this.art.radius; }
  get length(): number { return this.art.len; }
  get dashing(): boolean { return this.burst > 0; }
  /** Dashing or sprinting: cuts straight through a hunter's pull. */
  get fast(): boolean { return this.burst > 0 || this.sprinting; }

  /** `gold`: it was a mouthful when it came into view, and is worth as much still. */
  eat(size: number, gold = false): void {
    this.eaten++;
    this.eyes.glad();
    this.ate = clamp(size / this.length);
    // Mouthfuls (70–99% of our length) grow the fish fastest; smaller fish give little. Keep fractional gains.
    const ratio = size / this.length;
    this.growth += gold || ratio >= BIG
      ? 2 * ratio * ratio * (START_LENGTH / this.length) ** .7
      : .4 * ratio * ratio * (START_LENGTH / this.length);
    const length = Math.min(MAX_LENGTH, START_LENGTH + Math.floor(this.growth));
    if (length !== this.length) this.art = orangeFish(length);
  }

  private dash(dt: number, pressed: boolean): void {
    this.burst = Math.max(0, this.burst - dt);
    this.tired = pressed && !this.held && !this.dashing && this.stamina < DASH_COST;
    if (pressed && !this.held && !this.dashing && this.stamina >= DASH_COST) {
      this.stamina -= DASH_COST;
      this.burst = .23;
      this.sprinting = true;
    }
    this.held = pressed;
    if (!pressed || this.laden < 1) this.sprinting = false;
    if (this.laden < 1) this.burst = 0;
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
    // At low speeds the fish can curl round tightly; at speed it carves an arc, and a dash is stiffer still.
    // Swimming, it turns as the orange fish does in the game for two (swimmer.ts).
    const [still, atSpeed] = this.dashing ? [7.5, 3.2] : [10, 6], limit = lerp(still, atSpeed, clamp(this.speed / 122));
    this.turnRate = lerp(this.turnRate, clamp(turn * 9, -limit, limit), 1 - Math.exp(-dt * 18));
    this.heading += this.turnRate * dt;
    this.bend = lerp(this.bend, clamp(this.turnRate / 6.7 + turn * .16, -1, 1), 1 - Math.exp(-dt * 9));

    // A few strokes at cruising pace, then a short glide. A sprint keeps stroking.
    const stroke = .5 + .5 * Math.cos(this.phase * .5);
    const pace = this.dashing ? 210 : fast ? 122 : 78 * (.72 + .28 * stroke);
    const target = strength * pace * this.laden * Math.max(.1, Math.cos(turn));
    const effort = strength * (fast ? 1.25 : .35 + .7 * stroke) + .35 * Math.abs(this.bend);
    this.effort = lerp(this.effort, effort, 1 - Math.exp(-dt * 8));
    this.phase += dt * (2.6 + this.effort * 11);

    // Water resists motion across the body more than along it. The previous
    // velocity carries the fish into a turn or a glide until that drag takes it away.
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
    let forward = this.vx * cos + this.vy * sin;
    const sideways = (this.vy * cos - this.vx * sin) * Math.exp(-dt * 13);
    const response = this.dashing ? 19 : !strength ? 3.5 : Math.abs(turn) > .65 ? 8 : forward < target ? 4.8 : 4;
    forward = lerp(forward, target, 1 - Math.exp(-dt * response));
    this.vx = cos * forward - sin * sideways;
    this.vy = sin * forward + cos * sideways;
    if (!strength && this.speed < .4) { this.vx = 0; this.vy = 0; }

    const { vx, vy } = this, dx = vx * dt, dy = vy * dt;
    if (navigable(this.x + dx, this.y + dy)) {
      this.x += dx; this.y += dy;
    } else {
      // The bank absorbs the blocked part of the momentum.
      if (navigable(this.x + dx, this.y)) this.x += dx; else this.vx = 0;
      if (navigable(this.x, this.y + dy)) this.y += dy; else this.vy = 0;
    }
    this.knock.tick(dt, vx - this.vx, vy - this.vy, this.speed);
    this.hidden = coralAt(this.x, this.y);
    this.sunk = lerp(this.sunk, this.hidden ? 1 : 0, 1 - Math.exp(-dt * 14));
  }

  /** Eases down to the fish it is about to eat, or back up, and never into the bed. */
  dive(dt: number, prey?: { deep: number }): void {
    const deep = lerp(this.deep, prey ? prey.deep : SURFACE, 1 - Math.exp(-dt * (prey ? 7 : 2.5)));
    this.deep = Math.max(SURFACE, Math.min(deep, depthOf(this.x, this.y) - 4));
  }

  draw(view: Painter): void {
    const { art, sunk } = this, shown = Math.round(lerp(SURFACE, 70, sunk)), shine = lerp(1, .4, sunk);
    drawOrange(view, this, art, shown, shine);
    this.eyes.draw(view, this, art, shown, shine);
  }
}
