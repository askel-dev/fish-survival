import { clamp, lerp, smooth } from './grid';
import { depthOf } from './ground';
import { Hunt, bites } from './hunt';
import { WORLD } from './map';
import type { Player } from './player';
import { ink, type Color } from './kit';
import type { Shoals } from './shoal';
import type { Glow, View } from './view';
const HALF = 29, SQUASH = .86, SPEED = 25, TURN = .62;
interface Camera { x: number; y: number; w: number; h: number }
/** Its back from the shaded flank to the light one, then the pale edge of its fins. Dark: over the coral it is a shape first, and down in the navy the water between makes it paler than what is under it. */
const BACK = [ink('#0c1424'), ink('#1c2a3a'), ink('#30434e'), ink('#5c7478')], EDGE: Color = ink('#b4cbbd'), EYE: Color = ink('#e8f2d8');
/** Its round: where it goes, and how deep. The first is out of sight, down in the dark. */
const ROUND: readonly (readonly [x: number, y: number, deep: number])[] = [
  [1560, 1330, 190], [1490, 1268, 104], [1424, 1276, 32], [1350, 1272, 26], [1276, 1262, 30], [1206, 1250, 58], [1176, 1320, 112], [1236, 1408, 176], [1390, 1420, 200],
];

/** Half its width `u` along it: broad behind the head, and thin to nothing at the tail. */
const girth = (u: number): number => (u > .34 ? 7.4 - (u - .34) * 5.4 : 7.4 - 5.6 * smooth(clamp((.34 - u) / 1.2)));

function hammerhead(a: number, c: number, sun: number): Color {
  const u = a / HALF, side = Math.abs(c);
  // The hammer: a bar across its nose, swept back to an eye at either end, its front edge scalloped.
  const back = side * .2, front = HALF - side * .3 + Math.sin(side * .95) * .7;
  if (side < 13.4 && a < front && a > HALF - 7.6 - back * .5) {
    if (side > 10.6 && side < 12.4 && a > front - 3.4 && a < front - 1.2) return EYE;
    return a > front - 1.5 ? BACK[3] : c * sun > 1 ? BACK[2] : BACK[1];
  }
  const g = girth(u);
  if (u > -.98 && u < .84 && side <= g) {
    // The tall fin on its back, edge on: a pale line that throws a dark one. A small one further down.
    const fin = (u < .26 && u > -.06) || (u < -.5 && u > -.62);
    if (fin && c * sun > -.6 && c * sun <= .8) return EDGE;
    if (fin && c * sun <= -.6 && c * sun > -2.2) return BACK[0];
    const lit = c * sun / Math.max(2, g);
    // Gills.
    if (u > .42 && u < .6 && side > g - 2.6 && side < g - .6 && Math.floor(a) % 2 === 0) return BACK[0];
    return lit > .45 ? BACK[2] : lit < -.5 ? BACK[0] : BACK[1];
  }
  // The long side fins, swept back, their tips pale; then the small pair before the tail.
  for (const [root, reach, wide] of [[.3 * HALF, 14, 6.4], [-.44 * HALF, 5.5, 3.4]] as const) {
    const out = side - girth(root / HALF) * .8;
    if (out <= 0 || out >= reach) continue;
    const w = out / reach, off = a - (root - out * .66), half = wide * (1 - w * .82) / 2;
    if (Math.abs(off) < half) return w > .82 ? EDGE : off > half - 1.3 ? BACK[3] : c * sun > 0 ? BACK[2] : BACK[1];
  }
  // Its tail stands upright, so from here it is a blade, broadest halfway.
  const last = (-.98 * HALF - a) / 12;
  if (last >= 0 && last < 1 && side < 1.7 + Math.sin(last * 3.1) * 1.3 - last) return c * sun > .4 ? BACK[3] : BACK[1];
  return 0;
}

export class Shark {
  private x = ROUND[0][0]; private y = ROUND[0][1]; private deep = ROUND[0][2];
  private h = Math.PI; private turn = 0;
  private leg = 1;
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
        gx = player.x; gy = player.y; low = this.hunt.active ? 8 : 35;
      }
    }
    const { active, striking } = this.hunt;
    const limit = striking ? 1.95 : active ? 4.8 : TURN;
    let want = Math.atan2((gy - this.y) / SQUASH, gx - this.x);
    if (!active) {
      // Follow the bank when the direct path to the next waypoint is too shallow.
      const depth = (a: number) => depthOf(this.x + Math.cos(a) * 32, this.y + Math.sin(a) * 28);
      if (depth(this.h) < 15) want = this.h + (depth(this.h + 1) > depth(this.h - 1) ? 1 : -1);
    }
    const off = Math.atan2(Math.sin(want - this.h), Math.cos(want - this.h));
    this.turn = lerp(this.turn, clamp(off * (active ? 5 : 1.4), -limit, limit), 1 - Math.exp(-dt * (active ? 10 : 1.8)));
    this.h += this.turn * dt;
    // Each sweep of its tail gives a little thrust. It loses speed in wide turns.
    const pace = striking ? 124 : active ? 12 : this.roaming ? 49 : SPEED;
    const v = pace * (1 - .18 * clamp(Math.abs(this.turn) / limit)) * (1 + .07 * Math.cos(this.beat * 2));
    this.beat += dt * (3.1 + Math.abs(this.turn) * 1.6 + (striking ? 7 : 0));
    const nx = this.x + Math.cos(this.h) * v * dt, ny = this.y + Math.sin(this.h) * v * SQUASH * dt;
    if (depthOf(nx, ny) >= 15) { this.x = nx; this.y = ny; }
    // Over a ledge it rises to clear it, and it begins to before it is there.
    const bed = Math.min(depthOf(this.x, this.y), depthOf(this.x + Math.cos(this.h) * 26, this.y + Math.sin(this.h) * 22));
    const to = Math.min(low, Math.max(20, bed - 14));
    this.deep = lerp(this.deep, to, 1 - Math.exp(-dt * (to < this.deep ? 3.4 : 1.3)));
    if (this.deep < 130) shoals.loom(this.x, this.y, 22, null, true); // Down in the dark it troubles nobody.
  }
  caught(p: Player): boolean {
    return this.hunt.striking && bites(this.x, this.y, this.h, HALF * 2, p.x, p.y, p.heading, p.length);
  }
  warning(v: View): void { this.hunt.warn(v, this.x, this.y - 22 - Math.abs(Math.sin(this.h)) * 11); }
  under(v: View): void {
    const R = HALF + 14;
    if (!v.sees(this.x, this.y, R + 1)) return;
    const cos = Math.cos(this.h), sin = Math.sin(this.h), deep = Math.round(this.deep), sun = sin * .55 - cos * .83 > 0 ? 1 : -1;
    const bend = clamp(this.turn, -TURN, TURN);
    const bed = depthOf(this.x, this.y);
    if (bed < 160) v.fishShade(this.x, this.y, this.h, HALF * 2.2, 26, bed - deep);
    const left = v.cx - Math.round(this.x), top = v.cy - Math.round(this.y);
    for (let y = Math.max(-R, top); y < Math.min(R + 1, top + v.h); y++) for (let x = Math.max(-R, left); x < Math.min(R + 1, left + v.w); x++) {
      const py = y / SQUASH, a = x * cos + py * sin;
      if (a > HALF + 1 || a < -HALF - 12) continue;
      // It swims from the shoulders back: a wave that grows toward the tail, on top of the curve of its turn.
      const u = a / HALF, w = clamp((.55 - u) / 1.9), c = -x * sin + py * cos - Math.sin(this.beat + u * 2.5) * w * w * 9 + bend * (u - .3) ** 2 * 7;
      const color = hammerhead(a, c, sun);
      // What stands higher hides it.
      if (color && v.depthAt(this.x + x, this.y + y) > deep - 6) v.under(this.x + x, this.y + y, color, deep);
    }
  }
  glows(out: Glow[]): void {
    if (this.deep > 130) return;
    const k = .5 * (1 - clamp((this.deep - 20) / 120));
    for (let i = 0; i < 4; i++) {
      const back = HALF * .7 + i * 11, sway = Math.sin(this.beat - i * .8) * 4;
      out.push({ x: this.x - Math.cos(this.h) * back - Math.sin(this.h) * sway, y: this.y - Math.sin(this.h) * back * SQUASH + Math.cos(this.h) * sway, r: 10 - i * 1.4, k: k * (1 - i * .2) });
    }
  }
}
