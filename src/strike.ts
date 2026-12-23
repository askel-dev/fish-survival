import { clamp, hash, lerp } from './grid';
import { depthOf } from './ground';
import { lit } from './kit';
import { WORLD } from './map';
import { P } from './palette';
import type { Painter } from './painter';
import { SHALLOW, type Player } from './player';

export const WIND = 1.1, RUSH = .7;
export const STRIKES = {
  hammerhead: { speed: 300, turn: 1.5 },
  stiff: { speed: 320, turn: 1 },
  bendy: { speed: 200, turn: 4 },
} as const;
export type Strike = typeof STRIKES[keyof typeof STRIKES];
export interface Pose { x: number; y: number; h: number }
interface Step extends Pose { jawX: number; jawY: number }

const STEPS = 42, TURNS = 16, STEP = RUSH / STEPS;
const GATHERS = 8.5;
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

  /** Check the very same pixel as the rim, including between simulation steps. */
  catches(x: number, y: number, h: number, p: Player): boolean {
    const nose = this.length * .41, a = this.area;
    if (!a || Math.hypot(x - p.x + Math.cos(h) * nose, y - p.y + Math.sin(h) * nose) > this.radius) return false;
    const i = Math.round(p.x) - a.x, j = Math.round(p.y) - a.y;
    return i >= 0 && i < a.w && !!a.pixels[j * a.w + i];
  }
}

const rim = lit(P.gold[3]), shadow = lit(P.sea[8]);

/** Two small pink jaws with inward teeth, like the big ones in a duel. */
function jaws(v: Painter, from: Pose, length: number, open: number): void {
  const c = Math.cos(from.h), s = Math.sin(from.h), nose = length * .41;
  const reach = 6 + length * .12, spread = .15 + .65 * open;
  const x = from.x + c * nose, y = from.y + s * nose;
  for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) {
    const along = i * c + j * s, side = Math.abs(j * c - i * s);
    if (along < -1 || along > reach) continue;
    const edge = side - (2 + spread * along + 1.5 * Math.sin(Math.PI * along / reach));
    if (Math.abs(edge) < 2) v.foam(x + i, y + j, Math.abs(edge) > 1.3 ? shadow : lit(P.pink[2]));
    else if (along > 2 && edge < 0 && edge > -4 + 1.6 * Math.abs(along % 4 - 2)) v.foam(x + i, y + j, lit(P.birch[4]));
  }
}

/** Like the two-player lane, the crests run back into the hunter, gathering speed and whitening. */
export function ripples(v: Painter, water: StrikeWater, age: number, calm: boolean, p: Player): void {
  if (!water.area) return;
  const { pixels, w, x, y } = water.area, { from, strike } = water, k = clamp(age / WIND);
  const c = Math.cos(from.h), s = Math.sin(from.h), slid = calm ? 0 : age * 46 + k * k * 46;
  const foam = lit(P.foam[k > .66 ? 2 : k > .25 ? 1 : 0]), strength = calm ? .8 : k;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const px = x + i % w, py = y + Math.floor(i / w);
    if (!pixels[i - 1] || !pixels[i + 1] || !pixels[i - w] || !pixels[i + w]) { v.foam(px, py, shadow); continue; }
    if (!pixels[i - 2] || !pixels[i + 2] || !pixels[i - 2 * w] || !pixels[i + 2 * w]) { v.foam(px, py, rim); continue; }
    const u = px - p.x, z = py - p.y;
    if (u * u + z * z < (p.length * .48) ** 2) continue;
    const dx = px - from.x, dy = py - from.y, across = dy * c - dx * s, along = dx * c + dy * s;
    // Straight combs, a flaring fan, or curling right round the hunter.
    const distance = Math.sqrt(dx * dx + dy * dy);
    const at = (strike === STRIKES.bendy ? distance : along - across * across / (strike === STRIKES.stiff ? 180 : 300)) + slid;
    const n = Math.floor(at / 15), part = at - n * 15, fleck = hash(n, Math.floor(across / 4));
    if (part > 2 + strength * 1.4 || fleck > .35 + strength * .4) continue;
    v.foam(px, py, part > 1 + strength * 1.4 ? shadow : foam);
  }
  jaws(v, from, water.length, calm ? 1 : k);
}
