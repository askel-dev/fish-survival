import { CURVE, drawHammerhead, hammerheadGlows } from './cast';
import { clamp, lerp } from './grid';
import { Gaze } from './gaze';
import { depthOf } from './ground';
import { Hunt, bites, level, type HuntCue } from './hunt';
import { STRIKES, type Pose } from './strike';
import { WORLD } from './map';
import { SHALLOW, type Player } from './player';
import type { Shoals } from './shoal';
import type { Glow, Hammerhead, Painter } from './painter';
import { GOLD_HALO } from './mouthful';
import { SHARK } from './shark-above';
const { long: HALF, squash: SQUASH } = SHARK, SPEED = 25, TURN = CURVE;
/** Who is longer than this eats it, as with every other fish here. */
export const SHARK_LENGTH = HALF * 2;
/** How near one that has outgrown it may come before it makes off; how fast it is then, fresh and worn out; and the seconds of flight that wear it out. */
const WARY = 150, FRESH = 190, WORN = 72, WIND = 8;
/** Keeps the hammerhead inside the sea the player can reach, treating the edge of the world like a bank. */
const open = (x: number, y: number): number =>
  x < WORLD.x0 + 24 || x > WORLD.x1 - 24 || y < WORLD.y0 + 24 || y > WORLD.y1 - 24 ? 0 : depthOf(x, y);
interface Camera { x: number; y: number; w: number; h: number }
/** Its round: where it goes, and how deep. The first is out of sight, down in the dark. */
const ROUND: readonly (readonly [x: number, y: number, deep: number])[] = [
  [1560, 1330, 190], [1490, 1268, 104], [1424, 1276, 32], [1350, 1272, 26], [1276, 1262, 30], [1206, 1250, 58], [1176, 1320, 112], [1236, 1408, 176], [1390, 1420, 200],
];

export class Shark {
  // Out beyond all six starts, heading further out before turning onto its round.
  private x = 1390; private y = 1800; private deep = 200;
  private h = Math.PI / 2; private turn = 0;
  private leg = 0;
  /** Seconds it still keeps turning off from a bank, to the right or (below 0) the left, and whether one has stopped it. */
  private veer = 0; private stopped = false;
  /** How far through its tail's beat it is. */
  private beat = 0;
  private going = 0;
  private hunt = new Hunt(STRIKES.hammerhead, SHARK_LENGTH);
  private near = 70 + 90 * Math.random();
  /** Four extra seconds out at sea before it first comes looking. */
  private unseen = -4;
  private roaming = false;
  /** How worn out its flight has left it, 0 to 1. */
  private worn = 0;
  private readonly gaze = new Gaze();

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

  tick(dt: number, shoals: Shoals, player?: Player, camera?: Camera, cue?: HuntCue): void {
    if (player?.hidden) this.roaming = false;
    else if (player && camera) this.approach(dt, player, camera);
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
    let pose: Pose | undefined, closing = false;
    if (player) {
      const was = this.hunt.active;
      pose = this.hunt.tick(dt, this.x, this.y, player, this.near, !this.outgrown(player), cue);
      if (was && !pose) this.near = 70 + 90 * Math.random();
      closing = this.hunt.ready && !player.hidden && !this.outgrown(player) && Math.hypot(player.x - this.x, player.y - this.y) < 160;
      if (pose || this.roaming || closing) {
        gx = player.x; gy = player.y; low = pose ? player.deep : 35;
      }
    }
    const { active, striking } = this.hunt;
    const fleeing = !!player && !player.hidden && this.outgrown(player) && Math.hypot(player.x - this.x, player.y - this.y) < WARY;
    if (fleeing) { gx = this.x * 2 - player.x; gy = this.y * 2 - player.y; low = 20; }
    this.worn = clamp(this.worn + (fleeing ? dt : -dt * .5) / WIND);
    if (pose) {
      const off = Math.atan2(Math.sin(pose.h - this.h), Math.cos(pose.h - this.h));
      this.turn = dt > 0 ? clamp(off / dt, -5, 5) : 0;
      this.h += this.turn * dt;
      this.x = pose.x; this.y = pose.y;
    } else {
      const limit = closing || fleeing ? 4.8 : this.stopped ? 1.6 : TURN;
      let want = Math.atan2((gy - this.y) / SQUASH, gx - this.x);
      // Follow the bank when the direct path to the next waypoint is too shallow.
      // It keeps to the side it chose for a while, or it would stay facing the bank.
      const depth = (a: number) => open(this.x + Math.cos(a) * 32, this.y + Math.sin(a) * 28);
      if (this.stopped || depth(this.h) < 15) {
        const side = this.veer || depth(this.h + 1) - depth(this.h - 1);
        this.veer = side > 0 ? 1.5 : -1.5;
      } else this.veer = Math.sign(this.veer) * Math.max(0, Math.abs(this.veer) - dt);
      if (this.veer) want = this.h + Math.sign(this.veer);
      const off = Math.atan2(Math.sin(want - this.h), Math.cos(want - this.h));
      this.turn = lerp(this.turn, clamp(off * (closing || fleeing ? 5 : 1.4), -limit, limit), 1 - Math.exp(-dt * (closing || fleeing ? 10 : 1.8)));
      this.h += this.turn * dt;
      // Each sweep of its tail gives a little thrust. It loses speed in wide turns.
      const pace = closing ? 110 : fleeing ? lerp(WORN, FRESH, (1 - this.worn) ** 2) : this.roaming ? 49 : SPEED;
      const v = pace * (1 - .18 * clamp(Math.abs(this.turn) / limit)) * (1 + .07 * Math.cos(this.beat * 2));
      const nx = this.x + Math.cos(this.h) * v * dt, ny = this.y + Math.sin(this.h) * v * SQUASH * dt;
      // It keeps off the shallows, but follows its prey in, and then has to be able to leave.
      const least = depthOf(this.x, this.y) < 15 ? SHALLOW : 15;
      this.stopped = open(nx, ny) < least || open(nx + Math.cos(this.h) * 24, ny + Math.sin(this.h) * 20) < 5;
      if (!this.stopped) { this.x = nx; this.y = ny; }
    }
    this.beat += dt * (3.1 + Math.abs(this.turn) * 1.6 + (striking ? 7 : fleeing ? lerp(2.5, 9, 1 - this.worn) : 0));
    // Over a ledge it rises to clear it, and it begins to before it is there.
    const bed = Math.min(depthOf(this.x, this.y), depthOf(this.x + Math.cos(this.h) * 26, this.y + Math.sin(this.h) * 22));
    const to = Math.min(low, Math.max(6, Math.min(bed - 4, Math.max(20, bed - 14))));
    this.deep = lerp(this.deep, to, 1 - Math.exp(-dt * (active || to < this.deep ? 3.4 : 1.3)));
    this.gaze.tick(dt, this.at, player && !player.hidden && this.deep < 100 ? player : null, active || fleeing ? 'set' : this.hunt.missed ? 'missed' : 'calm', this.hunt.open);
    if (this.deep < 130) shoals.loom(this.x, this.y, 22, null, true); // Down in the dark it troubles nobody.
  }
  outgrown(p: Player): boolean { return p.length > SHARK_LENGTH; }
  /** In front of a fish that has outgrown it, so that fish dives to meet it like any other prey. */
  ahead(p: Player): { deep: number } | undefined {
    if (!this.outgrown(p) || this.deep >= 100) return undefined;
    const dx = this.x - p.x, dy = this.y - p.y, gap = p.length + 60;
    if (Math.abs(dx) >= gap || Math.abs(dy) >= gap) return undefined;
    const d = Math.hypot(dx, dy);
    return d < gap && dx * Math.cos(p.heading) + dy * Math.sin(p.heading) > d * .5 ? { deep: this.deep } : undefined;
  }
  /** Where it is, and how much it is after the player, 0 to 1. */
  get threat(): { x: number; y: number; k: number } { return { x: this.x, y: this.y, k: this.hunt.threat }; }
  /** Whether the player's jaws have shut on it. */
  eaten(p: Player): boolean {
    return this.outgrown(p) && level(p.deep, this.deep, p.length) && bites(p.x, p.y, p.heading, p.length, this.x, this.y, this.h, SHARK_LENGTH);
  }
  /** Where it is, for whoever is after it. */
  get at(): { x: number; y: number; deep: number; h: number } { const { x, y, deep, h } = this; return { x, y, deep, h }; }
  caught(p: Player): boolean {
    return !this.outgrown(p) && level(this.deep, p.deep, SHARK_LENGTH) && this.hunt.caught(this.x, this.y, this.h, p);
  }
  get rushing(): { x: number; y: number; h: number; speed: number; length: number } | undefined {
    return this.hunt.striking ? { x: this.x, y: this.y, h: this.h, speed: this.hunt.strike.speed, length: SHARK_LENGTH } : undefined;
  }
  warning(v: Painter, p: Player, calm = false): void { this.hunt.warn(v, calm, p); }
  jaws(v: Painter, calm = false, t = 0): void {
    if (!this.hunt.active) return;
    this.hunt.jaws(v, { x: this.x, y: this.y, h: this.h }, calm, t);
    this.gaze.draw(v, this.body(false), calm, true);
  }
  private body(gold: boolean): Hammerhead {
    const { x, y, h, beat } = this, deep = Math.round(this.deep);
    return { x, y, h, beat, bend: clamp(this.turn, -TURN, TURN), deep: gold ? Math.min(12, deep) : deep, gold };
  }
  under(v: Painter, eater = 0, calm = false): void {
    const { x, y } = this, gold = eater > SHARK_LENGTH, body = this.body(gold);
    drawHammerhead(v, body);
    this.gaze.draw(v, body, calm);
    if (gold) v.halo(x, y, { ...GOLD_HALO, r: 34 }, 1);
  }
  glows(out: Glow[], p?: Player): void {
    hammerheadGlows(out, { x: this.x, y: this.y, h: this.h, beat: this.beat, deep: this.deep });
    if (p) this.hunt.glows(out, p);
  }
}
