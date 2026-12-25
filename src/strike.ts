import { clamp, hash, lerp } from './grid';
import { depthOf } from './ground';
import { lit, type Color } from './kit';
import { WORLD } from './map';
import { P } from './palette';
import type { Glow, Painter } from './painter';
import { navigable, SHALLOW, type Player } from './player';

export const WIND = 1.1, RUSH = .7;
export const STRIKES = {
  hammerhead: { speed: 300, turn: 1.5 },
  stiff: { speed: 320, turn: 1 },
  bendy: { speed: 200, turn: 1.5 },
} as const;
export type Strike = typeof STRIKES[keyof typeof STRIKES];
export interface Pose { x: number; y: number; h: number }
interface Step extends Pose { jawX: number; jawY: number }
/** A tooth on the edge of the warned water: the middle of its foot, and the way it points, inward. */
interface Tooth { x: number; y: number; nx: number; ny: number }

const STEPS = 42, TURNS = 16, STEP = RUSH / STEPS;
const GATHERS = 8.5;
const GAP = 15;
/** Pixels of shore from one tooth of the warned water to the next, and how near the hunter's own jaws there are none. */
const PITCH = 10, BARE = 26;
/** Peak suction speed in pixels a second during wind-up, strongest close to the jaws. Dashing or sprinting cuts straight through it. */
const SUCTION = 42;
/** Judge a solo dodge by the middle of the fish. Growing a longer tail shouldn't close a way out. */
const jawRadius = (length: number, size: number) => 2 + Math.min(size, 30) * .18 + length * .12;

function water(x: number, y: number): boolean {
  return x >= WORLD.x0 + 24 && x <= WORLD.x1 - 24 && y >= WORLD.y0 + 24 && y <= WORLD.y1 - 24 && depthOf(x, y) >= SHALLOW;
}

/**
 * A fan of possible rushes, fixed as soon as the water starts to move. Each picks its turn
 * from the same starting point. Stop each one at its first bank, including the nose.
 */
export class StrikeWater {
  private readonly paths: Step[][] = [];
  private path: Step[] = [];
  readonly area;
  /** Representative curved paths across the fan, for swept flecks rushing into the jaws. */
  readonly streamlines: readonly (readonly Step[])[];
  /** All round the edge, as if the water were a mouth. */
  readonly teeth: readonly Tooth[];
  private readonly radius: number;

  constructor(readonly from: Pose, readonly strike: Strike, readonly length: number, size: number) {
    const { x, y, h } = from, nose = length * .41;
    this.radius = jawRadius(length, size);
    for (let i = -TURNS; i <= TURNS; i++) {
      const rate = i / TURNS * strike.turn, path: Step[] = [];
      let px = x, py = y, a = h;
      for (let k = 0; k <= STEPS; k++) {
        if (k) {
          const t = k * STEP, thrust = 1 - Math.exp(-GATHERS * (t - STEP / 2));
          // An eel can curl from rest. The hammerhead needs speed to turn its broad head.
          // A stiff body straightens into a glide after the first stroke.
          let steer = thrust;
          if (strike === STRIKES.bendy) steer = 1;
          else if (strike === STRIKES.hammerhead) steer = thrust * thrust;
          else if (t > .32) steer = 0;
          const step = strike.speed * thrust * STEP, turn = rate * STEP * steer;
          px += Math.cos(a + turn / 2) * step;
          py += Math.sin(a + turn / 2) * step;
          a += turn;
        }
        const jawX = px + Math.cos(a) * nose, jawY = py + Math.sin(a) * nose;
        if (!water(px, py) || !water(jawX, jawY)) break;
        // Don't skip a thin bank between steps.
        const last = path[k - 1];
        if (last && (!water((px + last.x) / 2, (py + last.y) / 2) ||
                     !water((jawX + last.jawX) / 2, (jawY + last.jawY) / 2))) break;
        path.push({ x: px, y: py, h: a, jawX, jawY });
      }
      this.paths.push(path);
    }
    this.area = this.paths[0].length ? this.mask() : undefined;
    this.teeth = this.area ? this.bare(nose) : [];
    const lines: Step[][] = [];
    for (let i = 0; i < this.paths.length; i += 2) {
      if (this.paths[i].length > 2) lines.push(this.paths[i]);
    }
    this.streamlines = lines;
  }

  /** Upper bound even at full speed from the first step. */
  get reach(): number { return this.strike.speed * RUSH + this.length * .41 + this.radius; }

  /** At launch choose the turn that puts the jaws nearest the moving prey at the same instant. */
  aim(p: Player): void {
    let best = Infinity, chosen = this.paths[TURNS];
    for (const path of this.paths) for (let i = 0; i < path.length; i++) {
      const t = i * STEP, dx = path[i].jawX - p.x - p.vx * t, dy = path[i].jawY - p.y - p.vy * t;
      const miss = dx * dx + dy * dy;
      if (miss < best) { best = miss; chosen = path; }
    }
    this.path = chosen;
  }

  /** Interpolate between simulation steps for shorter frames. */
  at(time: number): Pose | undefined {
    const path = this.path;
    const step = time / STEP, i = Math.floor(step), a = path[i], b = path[i + 1];
    if (!a || !b && step > i + 1e-8) return;
    if (!b) return a;
    return { x: lerp(a.x, b.x, step - i), y: lerp(a.y, b.y, step - i), h: lerp(a.h, b.h, step - i) };
  }

  /** Union of the jaws' footprints, in world pixels. Include only water, even on a narrow spit. */
  private mask() {
    const r = this.radius, all = this.paths.flat();
    const xs = all.map(s => s.jawX), ys = all.map(s => s.jawY);
    const x = Math.floor(Math.min(...xs) - r) - 2, y = Math.floor(Math.min(...ys) - r) - 2;
    const w = Math.ceil(Math.max(...xs) + r) - x + 3, h = Math.ceil(Math.max(...ys) + r) - y + 3;
    const pixels = new Uint8Array(w * h);
    for (const { jawX, jawY } of all) {
      const cx = jawX - x, cy = jawY - y;
      for (let j = Math.ceil(cy - r); j <= cy + r; j++) {
        const half = Math.sqrt(Math.max(0, r * r - (j - cy) ** 2));
        pixels.fill(1, j * w + Math.ceil(cx - half), j * w + Math.floor(cx + half) + 1);
      }
    }
    for (let i = 0; i < pixels.length; i++) if (pixels[i] && depthOf(x + i % w, y + Math.floor(i / w)) < SHALLOW) pixels[i] = 0;
    return { pixels, x, y, w };
  }

  /** Follows the edge of the mask round, and sets a tooth every few pixels. */
  private bare(nose: number): Tooth[] {
    const { pixels, x, y, w } = this.area!, { from } = this, jawX = from.x + Math.cos(from.h) * nose, jawY = from.y + Math.sin(from.h) * nose;
    // Each side of a pixel that faces out leads from corner to corner, with the water on its right.
    const wide = w + 1, next = new Map<number, number[]>();
    const side = (a: number, b: number) => { const had = next.get(a); if (had) had.push(b); else next.set(a, [b]); };
    for (let i = 0; i < pixels.length; i++) if (pixels[i]) {
      const c = Math.floor(i / w) * wide + i % w;
      if (!pixels[i - w]) side(c, c + 1);
      if (!pixels[i + 1]) side(c + 1, c + 1 + wide);
      if (!pixels[i + w]) side(c + 1 + wide, c + wide);
      if (!pixels[i - 1]) side(c + wide, c);
    }
    const teeth: Tooth[] = [];
    for (const first of next.keys()) {
      const loop: number[] = [];
      for (let at: number | undefined = first; at !== undefined; at = next.get(at)?.pop()) loop.push(at);
      loop.pop();
      const n = loop.length, count = Math.round(n / PITCH / 1.2);
      if (count < 4) continue;
      const spot = (k: number) => { const c = loop[(Math.round(k) + n) % n]; return [x + c % wide - .5, y + Math.floor(c / wide) - .5]; };
      for (let k = 0; k < count; k++) {
        const at = k * n / count, [px, py] = spot(at), [ax, ay] = spot(at - 6), [bx, by] = spot(at + 6), long = Math.hypot(bx - ax, by - ay);
        if (long && Math.hypot(px - jawX, py - jawY) > BARE) teeth.push({ x: px, y: py, nx: -(by - ay) / long, ny: (bx - ax) / long });
      }
    }
    return teeth;
  }

  /** How far out from where it lay the jaws have come, and with them the end of the danger. */
  swept(time: number): number {
    const at = time > 0 ? this.at(time) : undefined;
    return at ? Math.hypot(at.x - this.from.x, at.y - this.from.y) + this.length * .41 : 0;
  }

  /** Whether a world point lies inside the warned water. */
  contains(px: number, py: number): boolean {
    const a = this.area;
    if (!a) return false;
    const i = Math.round(px) - a.x, j = Math.round(py) - a.y;
    return i >= 0 && i < a.w && j >= 0 && j * a.w + i < a.pixels.length && !!a.pixels[j * a.w + i];
  }

  /** Check the very same pixel as the warned water, including between simulation steps. */
  catches(x: number, y: number, h: number, p: Player): boolean {
    const nose = this.length * .41;
    if (!this.area || Math.hypot(x - p.x + Math.cos(h) * nose, y - p.y + Math.sin(h) * nose) > this.radius) return false;
    return this.contains(p.x, p.y);
  }

  /** Current pulling a non-dashing, non-sprinting fish toward the hunter's jaws as the strike peaks, strongest close to the mouth. */
  pull(dt: number, age: number, p: Player): number {
    if (age >= WIND || p.fast || !this.contains(p.x, p.y)) return 0;
    const k = clamp((age / WIND - .35) / .65);
    if (!k) return 0;
    const { from, length } = this;
    const nx = from.x + Math.cos(from.h) * length * .41, ny = from.y + Math.sin(from.h) * length * .41;
    const dx = p.x - nx, dy = p.y - ny, d = Math.hypot(dx, dy);
    if (d < 4) return 0;
    const near = Math.min(1, d / (this.radius * 1.4));
    const far = (1 - clamp(d / (this.reach * .72))) ** 2;
    const strength = k * k * near * far;
    const by = dt * SUCTION * strength;
    const x = p.x - (dx / d) * by, y = p.y - (dy / d) * by;
    if (navigable(x, y)) { p.x = x; p.y = y; }
    return strength;
  }
}

const EDGE = lit(P.sea[8]);
const JAW_LONG = 25;
const SHARK_SCALE = 58;

/** Co-op's hinged pink jaws from round.ts, scaled to the hunter's length. */
function jawAt(p: number, q: number, scale: number): Color {
  const long = JAW_LONG * scale;
  if (p < 0 || p > long) return 0;
  const u = p / long, mid = 4.5 * scale * Math.sin(Math.PI * Math.min(1, u * 1.05)), half = 3 * scale * (1 - u * .55);
  if (Math.abs(q - mid) <= half) return q > mid + half - 1.6 * scale ? P.pink[1] : P.pink[2];
  const inner = mid - half, pitch = 5 * scale, tooth = p / pitch;
  const deep = 5.5 * scale * (1 - Math.abs(tooth - Math.floor(tooth) - .5) * 2);
  return p > 3 * scale && q < inner && q > inner - deep ? P.birch[4] : 0;
}

/** Draws hinged jaws in front of a hunter's nose, opening during wind-up and holding wide through the rush. */
export function drawJaws(v: Painter, pose: Pose, length: number, open: number, shake = 0): void {
  if (open <= .02) return;
  const scale = clamp(length / SHARK_SCALE, .55, 1);
  const c = Math.cos(pose.h), s = Math.sin(pose.h), nose = length * .42;
  const wide = .1 + open * .72 + shake, cos = Math.cos(wide), sin = Math.sin(wide);
  const R = Math.ceil(JAW_LONG * scale) + 14;
  const at = (x: number, y: number): Color => {
    const a = x * c + y * s, side = -x * s + y * c, w = Math.abs(side) - 3 * scale;
    return jawAt(a * cos + w * sin, w * cos - a * sin, scale);
  };
  const x0 = pose.x + c * nose, y0 = pose.y + s * nose;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const color = at(x, y);
    if (color) v.foam(x0 + x, y0 + y, lit(color));
    else if (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1)) v.foam(x0 + x, y0 + y, EDGE);
  }
}

/** Blood in the water, and the same while the player is in it. */
const BLOOD = [lit(P.red[0]), lit(P.red[1])] as const, HOT = [lit(P.red[1]), lit(P.red[3])] as const;
const RIM = lit(P.red[2]), HOT_RIM = lit(P.red[3]), DARK = lit(P.ink[0]), TOOTH = lit(P.birch[4]), TOOTH_SHADE = lit(P.birch[2]);

/**
 * All the water it can bite in is a mouth: red, with a hard edge and teeth that grow inward till it comes. It is brighter
 * while the player is in it. The rush uses it up, from the hunter outward: what is behind the jaws is safe again.
 */
export function ripples(v: Painter, water: StrikeWater, age: number, calm: boolean, p: Player): void {
  if (!water.area) return;
  const { pixels, w, x, y } = water.area, { from, strike, streamlines, teeth } = water, k = clamp(age / WIND), rush = age >= WIND;
  const c = Math.cos(from.h), s = Math.sin(from.h), slid = calm ? 0 : age * 46 + k * k * 46;
  const strength = calm ? .8 : k, hot = water.contains(p.x, p.y), [low, high] = hot ? HOT : BLOOD, rim = hot ? HOT_RIM : RIM;
  const fishClear = (p.length * .5) ** 2, swept = water.swept(age - WIND), thick = 3 + strength * 5;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const px = x + i % w, py = y + Math.floor(i / w), dx = px - from.x, dy = py - from.y, distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < swept) continue;
    if (!pixels[i - 1] || !pixels[i + 1] || !pixels[i - w] || !pixels[i + w]) { v.foam(px, py, DARK); continue; }
    if (!pixels[i - 3] || !pixels[i + 3] || !pixels[i - 3 * w] || !pixels[i + 3 * w]) { v.foam(px, py, rim); continue; }
    const u = px - p.x, z = py - p.y;
    if (u * u + z * z < fishClear) continue;
    const across = dy * c - dx * s, along = dx * c + dy * s;
    // Cupped combs, a flaring fan, or rings round the hunter.
    const at = (strike === STRIKES.bendy ? distance : along - across * across / (strike === STRIKES.stiff ? 95 : 155)) + slid;
    const n = Math.floor(at / GAP), part = at - n * GAP;
    if (part > thick || hash(n, Math.floor((across + 200) / 3)) > .5 + strength * .5) continue;
    v.foam(px, py, part < 1.5 ? high : low);
  }
  const long = 4 + 8 * strength;
  for (const { x: tx, y: ty, nx, ny } of teeth) {
    if (Math.hypot(tx - from.x, ty - from.y) < swept) continue;
    const r = Math.ceil(long) + 2;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const px = Math.round(tx) + i, py = Math.round(ty) + j, ox = px - tx, oy = py - ty, up = ox * nx + oy * ny - 2, off = oy * nx - ox * ny;
      if (up < 0 || up > long || Math.abs(off) > 4 * (1 - up / long) + .3 || !water.contains(px, py)) continue;
      v.foam(px, py, off * (nx - ny) > 1 ? TOOTH_SHADE : TOOTH);
    }
  }
  if (rush) return;
  if (calm || !streamlines.length) return;
  // Flecks stream inward along the hunter's curved reach paths into its jaws as the pull peaks.
  const flow = age * 1.7 + .25 * k ** 3;
  const count = strike === STRIKES.bendy ? 42 : 34;
  const noseX = from.x + c * water.length * .42, noseY = from.y + s * water.length * .42;
  for (let i = 0; i < count; i++) {
    const line = streamlines[Math.floor(hash(i, 7) * streamlines.length)];
    const u = (flow + hash(i, 3)) % 1, near = 1 - u * u, maxIdx = line.length - 1;
    const baseIdx = (.3 + hash(i, 5) * .7) * maxIdx * near;
    const jitter = (hash(i, 9) - .5) * 16 * near;
    const len = 2 + Math.floor(u * 4);
    for (let step = 0; step < len; step++) {
      const idx = clamp(baseIdx + step * .45, 0, maxIdx);
      const j = Math.floor(idx), f = idx - j;
      const a = line[j], b = line[Math.min(maxIdx, j + 1)];
      const bx = lerp(a.jawX, b.jawX, f), by = lerp(a.jawY, b.jawY, f);
      const tx = b.jawX - a.jawX, ty = b.jawY - a.jawY, td = Math.hypot(tx, ty) || 1;
      const fx = bx - (ty / td) * jitter, fy = by + (tx / td) * jitter;
      if (Math.hypot(fx - noseX, fy - noseY) < 12) continue;
      if (depthOf(fx, fy) >= SHALLOW) v.foam(fx, fy, P.foam[u > .5 ? 2 : 1]);
    }
  }
}

/** After dark the stirred water shines a little blue across the fan, too faint to hide its teeth or the orange fish. */
export function strikeGlows(out: Glow[], water: StrikeWater, age: number, p: Player): void {
  if (!water.area) return;
  const { pixels, w, x, y } = water.area, k = clamp(age / WIND);
  const h = Math.floor(pixels.length / w);
  let area = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i]) area += 4;
  const stride = Math.max(15, Math.min(24, Math.round(Math.sqrt(area / 55))));
  const r = Math.round(stride * 1.15);
  for (let j = stride >> 1; j < h; j += stride) for (let i = stride >> 1; i < w; i += stride) {
    const jx = Math.round((hash(i, j) - .5) * (stride * .45));
    const jy = Math.round((hash(j, i + 17) - .5) * (stride * .45));
    const lx = clamp(i + jx, 0, w - 1), ly = clamp(j + jy, 0, h - 1);
    if (!pixels[ly * w + lx]) continue;
    const gx = x + lx, gy = y + ly;
    const nearPlayer = clamp(Math.hypot(gx - p.x, gy - p.y) / 22);
    out.push({ x: gx, y: gy, r, k: (.08 + .1 * k) * (.25 + .75 * nearPlayer) });
  }
}
