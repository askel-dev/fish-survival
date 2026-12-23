import { CURVE, drawHammerhead, hammerheadGlows } from './cast';
import { clamp, lerp } from './grid';
import { depthOf } from './ground';
import { Hunt, bites, level } from './hunt';
import { WORLD } from './map';
import { SHALLOW, type Player } from './player';
import type { Shoals } from './shoal';
import type { Glow, Painter } from './painter';
import { SHARK } from './shark-above';
const { long: HALF, squash: SQUASH } = SHARK, SPEED = 25, TURN = CURVE;
interface Camera { x: number; y: number; w: number; h: number }
/** Its round: where it goes, and how deep. The first is out of sight, down in the dark. */
const ROUND: readonly (readonly [x: number, y: number, deep: number])[] = [
  [1560, 1330, 190], [1490, 1268, 104], [1424, 1276, 32], [1350, 1272, 26], [1276, 1262, 30], [1206, 1250, 58], [1176, 1320, 112], [1236, 1408, 176], [1390, 1420, 200],
];

export class Shark {
  private x = ROUND[0][0]; private y = ROUND[0][1]; private deep = ROUND[0][2];
  private h = Math.PI; private turn = 0;
  private leg = 1;
  /** Seconds it still keeps turning off from a bank, to the right or (below 0) the left, and whether one has stopped it. */
  private veer = 0; private stopped = false;
  /** How far through its tail's beat it is. */
  private beat = 0;
  private going = 0;
  private hunt = new Hunt();
  private unseen = 0;
  private roaming = false;

  // Away from the home reef, let another hammerhead enter from open water.
  // Only recycle one that has been completely out of view for a while.
  private approach(dt: number, p: Player, c: Camera): void {
    const outside = (x: number, y: number) =>
      x < c.x - 50 || x > c.x + c.w + 50 || y < c.y - 50 || y > c.y + c.h + 50;
    this.unseen = outside(this.x, this.y) && !this.hunt.active ? this.unseen + dt : 0;
    if (this.unseen < 12) return;
    this.unseen = 10;
    for (const turn of [0, .8, -.8, 1.6, -1.6, Math.PI]) {
      const a = p.heading + turn, dx = Math.cos(a), dy = Math.sin(a);
      let x = p.x, y = p.y;
      while (!outside(x, y)) { x += dx * 24; y += dy * 24; }
      if (x < 50 || x > WORLD.x1 - 50 || y < 50 || y > WORLD.y1 - 50 || depthOf(x, y) < 70) continue;
      this.x = x; this.y = y; this.deep = 55;
      this.h = a + Math.PI; this.turn = 0; this.unseen = 0;
      this.roaming = true;
      break;
    }
  }

  tick(dt: number, shoals: Shoals, player?: Player, camera?: Camera): void {
    if (player && camera) this.approach(dt, player, camera);
    let [gx, gy, low] = ROUND[this.leg];
    this.going += dt;
    // It turns wider than it could come back to a thing it has just missed: what is near and behind it counts as reached.
    const there = (x: number, y: number, near: number): boolean => {
      const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy);
      return d < near || (d < 80 && dx * Math.cos(this.h) + dy * Math.sin(this.h) < 0) || this.going > 12;
    };
    if (there(gx, gy, 26)) {
      this.going = 0;
      this.leg = (this.leg + 1) % ROUND.length;
    }
    if (player) {
      this.hunt.tick(dt, this.x, this.y, player, 160, true);
      if (this.hunt.active || this.roaming) {
        gx = player.x; gy = player.y; low = this.hunt.active ? player.deep : 35;
      }
    }
    const { active, striking } = this.hunt;
    const limit = striking ? 1.95 : active ? 4.8 : this.stopped ? 1.6 : TURN;
    let want = Math.atan2((gy - this.y) / SQUASH, gx - this.x);
    if (!active) {
      // Follow the bank when the direct path to the next waypoint is too shallow.
      // It keeps to the side it chose for a while, or it would stay facing the bank.
      const depth = (a: number) => depthOf(this.x + Math.cos(a) * 32, this.y + Math.sin(a) * 28);
      if (this.stopped || depth(this.h) < 15) {
        const side = this.veer || depth(this.h + 1) - depth(this.h - 1);
        this.veer = side > 0 ? 1.5 : -1.5;
      } else this.veer = Math.sign(this.veer) * Math.max(0, Math.abs(this.veer) - dt);
      if (this.veer) want = this.h + Math.sign(this.veer);
    }
    const off = Math.atan2(Math.sin(want - this.h), Math.cos(want - this.h));
    this.turn = lerp(this.turn, clamp(off * (active ? 5 : 1.4), -limit, limit), 1 - Math.exp(-dt * (active ? 10 : 1.8)));
    this.h += this.turn * dt;
    // Each sweep of its tail gives a little thrust. It loses speed in wide turns.
    const pace = striking ? 124 : active ? 12 : this.roaming ? 49 : SPEED;
    const v = pace * (1 - .18 * clamp(Math.abs(this.turn) / limit)) * (1 + .07 * Math.cos(this.beat * 2));
    this.beat += dt * (3.1 + Math.abs(this.turn) * 1.6 + (striking ? 7 : 0));
    const nx = this.x + Math.cos(this.h) * v * dt, ny = this.y + Math.sin(this.h) * v * SQUASH * dt;
    // It keeps off the shallows, but follows its prey in, and then has to be able to leave.
    const least = active || depthOf(this.x, this.y) < 15 ? SHALLOW : 15;
    this.stopped = depthOf(nx, ny) < least || depthOf(nx + Math.cos(this.h) * 24, ny + Math.sin(this.h) * 20) < 5;
    if (!this.stopped) { this.x = nx; this.y = ny; }
    // Over a ledge it rises to clear it, and it begins to before it is there.
    const bed = Math.min(depthOf(this.x, this.y), depthOf(this.x + Math.cos(this.h) * 26, this.y + Math.sin(this.h) * 22));
    const to = Math.min(low, Math.max(6, Math.min(bed - 4, Math.max(20, bed - 14))));
    this.deep = lerp(this.deep, to, 1 - Math.exp(-dt * (active || to < this.deep ? 3.4 : 1.3)));
    if (this.deep < 130) shoals.loom(this.x, this.y, 22, null, true); // Down in the dark it troubles nobody.
  }
  caught(p: Player): boolean {
    return this.hunt.striking && level(this.deep, p.deep, HALF * 2) && bites(this.x, this.y, this.h, HALF * 2, p.x, p.y, p.heading, p.length);
  }
  /** Where it is, and how much it is after the player, 0 to 1. */
  get threat(): { x: number; y: number; k: number } { return { x: this.x, y: this.y, k: this.hunt.threat }; }
  warning(v: Painter): void { this.hunt.warn(v, this.x, this.y - 22 - Math.abs(Math.sin(this.h)) * 11); }
  under(v: Painter): void {
    const { x, y, h, beat } = this;
    drawHammerhead(v, { x, y, h, beat, bend: clamp(this.turn, -TURN, TURN), deep: Math.round(this.deep) });
  }
  glows(out: Glow[]): void { hammerheadGlows(out, { x: this.x, y: this.y, h: this.h, beat: this.beat, deep: this.deep }); }
}
