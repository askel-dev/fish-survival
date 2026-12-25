import { Breath } from '../src/breath';
import { bubbles } from '../src/bubbles';
import { CURVE, drawHammerhead, hammerheadGlows } from '../src/cast';
import { aboveOf } from '../src/fish-above';
import { clamp, hash, lerp } from '../src/grid';
import { bedOf, depthOf } from '../src/ground';
import { ink, lit, type Color } from '../src/kit';
import { Tear, laneGlows, ripples as laneRipples, type Lane } from '../src/lane';
import { envAt } from '../src/light';
import { WORLD } from '../src/map';
import type { Glow, Painter } from '../src/painter';
import { P } from '../src/palette';
import { Player, SHALLOW, type Steering } from '../src/player';
import { picture } from '../src/prompts';
import { Screen } from '../src/screen';
import { SHARK_LENGTH } from '../src/shark';
import { Shoals } from '../src/shoal';
import { Sound } from '../src/sound';
import { species } from '../src/species';
import { RUSH, STRIKES, StrikeWater, WIND, drawJaws, ripples, strikeGlows, type Pose, type Strike } from '../src/strike';

/*
 * Solo attack warnings drawn like the two-player game, next to the current solo look, on the real sea.
 *
 *   ?look=now|pull|edge|lane         warning look to start with
 *   ?hunter=hammerhead|stiff|bendy   predator type
 *   ?hour=22                         time of day
 */

type Look = 'now' | 'pull' | 'edge' | 'lane';
type HunterId = keyof typeof STRIKES;

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const asked = new URLSearchParams(location.search);
const wantedHour = Number(asked.get('hour') ?? 13);
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Open deep water beside the turquoise home reef ledge: full fan fits cleanly with reef contrast. */
const STAGE = { x: 1290, y: 1315 };
const GATHERS = 8.5, STEPS = 42, TURNS = 16, STEP = RUSH / STEPS;
const GAP = 15, CREEP = 5, COOLDOWN = 1.6;
/** Split of the wind-up in the `lane` look: first aim with broken foam, then lock and pull. */
const AIM_SHARE = .45;

const reefSharkSp = species.find(s => s.id === 'reef-4')!;
const eelSp = species.find(s => s.id === 'deep-0')!;
const HUNTERS: Record<HunterId, { strike: Strike; length: number; name: string; art?: ReturnType<typeof aboveOf> }> = {
  hammerhead: { strike: STRIKES.hammerhead, length: SHARK_LENGTH, name: 'Hammerhead' },
  stiff: { strike: STRIKES.stiff, length: 40, name: 'Reef shark (stiff)', art: aboveOf(reefSharkSp, 40) },
  bendy: { strike: STRIKES.bendy, length: 34, name: 'Deep eel (bendy)', art: aboveOf(eelSp, 34) },
};

/* ------------------------------------------------------------------ co-op-style drawing for solo */

const OLD_RIM = lit(P.gold[3]), OLD_SHADOW = lit(P.sea[8]);
/** The former solo warning, kept here only to compare against the new co-op-style one in src/strike.ts. */
function oldSoloRipples(v: Painter, water: StrikeWater, age: number, calm: boolean, p: Player): void {
  if (!water.area) return;
  const { pixels, w, x, y } = water.area, { from, strike } = water, k = clamp(age / WIND);
  const c = Math.cos(from.h), s = Math.sin(from.h), slid = calm ? 0 : age * 46 + k * k * 46;
  const foam = lit(P.foam[k > .66 ? 2 : k > .25 ? 1 : 0]), strength = calm ? .8 : k;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const px = x + i % w, py = y + Math.floor(i / w);
    if (!pixels[i - 1] || !pixels[i + 1] || !pixels[i - w] || !pixels[i + w]) { v.foam(px, py, OLD_SHADOW); continue; }
    if (!pixels[i - 2] || !pixels[i + 2] || !pixels[i - 2 * w] || !pixels[i + 2 * w]) { v.foam(px, py, OLD_RIM); continue; }
    const u = px - p.x, z = py - p.y;
    if (u * u + z * z < (p.length * .48) ** 2) continue;
    const dx = px - from.x, dy = py - from.y, across = dy * c - dx * s, along = dx * c + dy * s;
    const at = (strike === STRIKES.bendy ? Math.hypot(dx, dy) : along - across * across / (strike === STRIKES.stiff ? 180 : 300)) + slid;
    const n = Math.floor(at / 15), part = at - n * 15;
    if (part > 2 + strength * 1.4 || hash(n, Math.floor(across / 4)) > .35 + strength * .4) continue;
    v.foam(px, py, part > 1 + strength * 1.4 ? OLD_SHADOW : foam);
  }
  const reach = 6 + water.length * .12, spread = .15 + .65 * (calm ? 1 : k);
  const nx = from.x + c * water.length * .41, ny = from.y + s * water.length * .41;
  for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) {
    const along = i * c + j * s, side = Math.abs(j * c - i * s);
    if (along < -1 || along > reach) continue;
    const edge = side - (2 + spread * along + 1.5 * Math.sin(Math.PI * along / reach));
    if (Math.abs(edge) < 2) v.foam(nx + i, ny + j, Math.abs(edge) > 1.3 ? OLD_SHADOW : lit(P.pink[2]));
    else if (along > 2 && edge < 0 && edge > -4 + 1.6 * Math.abs(along % 4 - 2)) v.foam(nx + i, ny + j, lit(P.birch[4]));
  }
}

/** Rebuilds the curved streamline for a normalised turn rate (-1..1), for flecks rushing into the jaws. */
function fanPoint(from: Pose, strike: Strike, length: number, turnFrac: number, u: number): { x: number; y: number } {
  const nose = length * .41, rate = turnFrac * strike.turn;
  let px = from.x, py = from.y, a = from.h;
  const steps = Math.max(1, Math.round(clamp(u, 0, 1) * STEPS));
  for (let k = 1; k <= steps; k++) {
    const t = k * STEP, thrust = 1 - Math.exp(-GATHERS * (t - STEP / 2));
    let steer = thrust;
    if (strike === STRIKES.bendy) steer = 1;
    else if (strike === STRIKES.hammerhead) steer = thrust * thrust;
    else if (t > .32) steer = 0;
    const step = strike.speed * thrust * STEP, turn = rate * STEP * steer;
    px += Math.cos(a + turn / 2) * step;
    py += Math.sin(a + turn / 2) * step;
    a += turn;
  }
  return { x: px + Math.cos(a) * nose, y: py + Math.sin(a) * nose };
}

/** Precomputes a few curved streamlines across the fan so flecks rush smoothly along real paths. */
function makeStreamlines(water: StrikeWater): { x: number; y: number }[][] {
  const lines: { x: number; y: number }[][] = [];
  const N = 15;
  for (let i = 0; i < N; i++) {
    const frac = (i / (N - 1)) * 2 - 1;
    const pts: { x: number; y: number }[] = [];
    for (let k = 0; k <= 24; k++) {
      const pt = fanPoint(water.from, water.strike, water.length, frac, k / 24);
      if (depthOf(pt.x, pt.y) < SHALLOW) break;
      pts.push(pt);
    }
    if (pts.length > 2) lines.push(pts);
  }
  return lines;
}

/** Co-op-style water ripples on solo's StrikeWater with a broken foam perimeter. */
function coopFanRipples(v: Painter, water: StrikeWater, lines: { x: number; y: number }[][], age: number, calm: boolean, withEdge: boolean, p: Player): void {
  if (!water.area) return;
  const { pixels, w, x, y } = water.area, { from, strike } = water;
  const k = clamp(age / WIND), strength = calm ? .8 : k;
  const c = Math.cos(from.h), s = Math.sin(from.h);
  const slid = calm ? 0 : age * 46 + k * k * 46;
  const foam = P.foam[strength > .66 ? 2 : strength > .25 ? 1 : 0];
  const rimDark = P.sea[6], rimLight = P.foam[1];
  const fishClear = (p.length * .36) ** 2;

  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const px = x + i % w, py = y + Math.floor(i / w);
    const outer = !pixels[i - 1] || !pixels[i + 1] || !pixels[i - w] || !pixels[i + w];
    const inner = !outer && (!pixels[i - 2] || !pixels[i + 2] || !pixels[i - 2 * w] || !pixels[i + 2 * w]);
    if (withEdge && (outer || inner)) {
      // Broken dashed foam border like co-op's aiming preview, rather than a solid yellow wireframe.
      const dash = (px + py + Math.round(Math.hypot(px - from.x, py - from.y))) % 9;
      if (dash < 5) v.foam(px, py, outer ? rimDark : rimLight);
      continue;
    }
    if (outer) continue;
    const u = px - p.x, z = py - p.y;
    if (u * u + z * z < fishClear) continue;
    const dx = px - from.x, dy = py - from.y, across = dy * c - dx * s, along = dx * c + dy * s;
    const distance = Math.sqrt(dx * dx + dy * dy);
    // Cup the crests toward the jaws like co-op's lane ripples, scaled to each hunter's flare.
    const at = (strike === STRIKES.bendy ? distance : along - across * across / (strike === STRIKES.stiff ? 95 : 155)) + slid;
    const n = Math.floor(at / GAP), part = at - n * GAP;
    if (part > 1 + strength * 1.4 || hash(n, Math.floor((across + 200) / 3)) > .5 + strength * .5) continue;
    v.foam(px, py, foam);
  }

  if (calm || !lines.length) return;
  // Swept flecks rushing inward along the hunter's curved reach paths into the jaws, like co-op's lane.ts.
  const swept = age * 1.7 + .25 * k ** 3;
  const count = strike === STRIKES.bendy ? 42 : 34;
  const noseX = from.x + c * water.length * .42, noseY = from.y + s * water.length * .42;
  for (let i = 0; i < count; i++) {
    const line = lines[Math.floor(hash(i, 7) * lines.length)];
    const u = (swept + hash(i, 3)) % 1;
    const near = 1 - u * u;
    const maxIdx = line.length - 1;
    const fromIdx = (.3 + hash(i, 5) * .7) * maxIdx;
    const baseIdx = fromIdx * near;
    const jitter = (hash(i, 9) - .5) * 16 * near;
    const len = 2 + Math.floor(u * 4);
    for (let step = 0; step < len; step++) {
      const idx = clamp(baseIdx + step * .28, 0, maxIdx);
      const j = Math.floor(idx), f = idx - j;
      const a = line[j], b = line[Math.min(maxIdx, j + 1)];
      const bx = lerp(a.x, b.x, f), by = lerp(a.y, b.y, f);
      const tx = b.x - a.x, ty = b.y - a.y, td = Math.hypot(tx, ty) || 1;
      const fx = bx - (ty / td) * jitter, fy = by + (tx / td) * jitter;
      if (Math.hypot(fx - noseX, fy - noseY) < 12) continue;
      if (depthOf(fx, fy) >= SHALLOW) v.foam(fx, fy, P.foam[u > .5 ? 2 : 1]);
    }
  }
}

/** Builds a co-op-style straight narrow Lane from a hunter pose, stopping at banks. */
function narrowLane(from: Pose, strike: Strike, length: number, preyLen: number, age: number, preview: boolean): Lane {
  const nose = length * .41, c = Math.cos(from.h), s = Math.sin(from.h);
  const sx = from.x + c * nose, sy = from.y + s * nose;
  const maxLong = strike.speed * RUSH * .86;
  let long = 0;
  for (let d = 4; d <= maxLong; d += 4) {
    const px = sx + c * d, py = sy + s * d;
    if (px < WORLD.x0 + 24 || px > WORLD.x1 - 24 || py < WORLD.y0 + 24 || py > WORLD.y1 - 24 || depthOf(px, py) < SHALLOW) break;
    long = d;
  }
  const warnStart = WIND * AIM_SHARE, warnDur = WIND * (1 - AIM_SHARE);
  const warnAge = Math.max(0, age - warnStart);
  return {
    preview,
    reaches: [{ x: sx, y: sy, h: from.h, long, from: 0 }],
    long,
    wide: 2 + Math.min(preyLen, 30) * .18 + length * .12,
    k: preview ? 0 : clamp(warnAge / warnDur),
    age: warnAge,
    off: age >= WIND ? age - WIND : -1,
  };
}

/** Suction pull for the solo Player in the `lane` look, matching co-op's pull() in src/lane.ts. */
function pullPlayer(dt: number, lane: Lane, p: Player): void {
  if (lane.preview || lane.off >= 0 || p.dashing) return;
  const r = lane.reaches[0], c = Math.cos(r.h), s = Math.sin(r.h);
  const dx = p.x - r.x, dy = p.y - r.y;
  const a = dx * c + dy * s, side = dy * c - dx * s, across = Math.abs(side);
  if (a < 0 || a > r.long || across >= lane.wide + 9) return;
  const fade = Math.min(1, a / lane.wide, (lane.long - a) / lane.wide);
  const strength = dt * lane.k * (.5 + .5 * lane.k) * fade;
  const back = strength * 72 * Math.max(0, 1 - (across / lane.wide) ** 2);
  const inward = strength * 12 * Math.sign(side) * Math.min(across / lane.wide, 1 - (across - lane.wide) / 9);
  const nx = p.x - c * back + s * inward, ny = p.y - s * back - c * inward;
  if (depthOf(nx, ny) >= SHALLOW) { p.x = nx; p.y = ny; }
}

/* ------------------------------------------------------------------ mockup state */

const canvas = $<HTMLCanvasElement>('#sea'), screen = new Screen(canvas), sound = new Sound();
let view: Painter;
const camera = { x: 0, y: 0, w: 0, h: 0 };

let look: Look = (['now', 'pull', 'edge', 'lane'] as const).find(l => l === asked.get('look')) ?? 'pull';
let hunterId: HunterId = (['hammerhead', 'stiff', 'bendy'] as const).find(h => h === asked.get('hunter')) ?? 'hammerhead';
let hour = Number.isFinite(wantedHour) ? wantedHour : 13;
let slow = false, held = false, t = 0;

let player: Player, breath: Breath, shoals: Shoals;
const tear = new Tear();

interface Predator {
  x: number; y: number; h: number; beat: number; bend: number; deep: number;
  age: number; rest: number;
  water?: StrikeWater;
  lines: { x: number; y: number }[][];
  lane: Lane | null;
  lanePose?: Pose;
  jaws: number;
}
let pred: Predator;

const keys = new Set<string>();
let playerTaken = false;
addEventListener('keydown', e => {
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
    keys.add(e.code);
    playerTaken = true;
  }
});
addEventListener('keyup', e => keys.delete(e.code));

function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  const scale = Math.max(1, Math.round(Math.sqrt(w * h / (440 * 248))));
  document.documentElement.style.setProperty('--u', `${scale / dpr}px`);
  view = screen.fit(w, h, dpr, scale);
  camera.w = view.w - 1; camera.h = view.h - 1;
  centerCamera(1);
}

function centerCamera(ease: number): void {
  const tx = (player ? lerp(player.x, pred.x, .35) : STAGE.x) - camera.w / 2;
  const ty = (player ? lerp(player.y, pred.y, .35) : STAGE.y) - camera.h / 2;
  camera.x = lerp(camera.x, clamp(tx, WORLD.x0, WORLD.x1 - camera.w - 1), ease);
  camera.y = lerp(camera.y, clamp(ty, WORLD.y0, WORLD.y1 - camera.h - 1), ease);
}

function reset(atHeading = 0): void {
  player = new Player({ at: [STAGE.x + 35, STAGE.y], heading: atHeading });
  player.stamina = 100;
  breath = new Breath();
  shoals = new Shoals(4);
  shoals.reseed(31);
  tear.clear();
  pred = {
    x: STAGE.x - 65, y: STAGE.y, h: atHeading, beat: 0, bend: 0, deep: 14,
    age: -1, rest: .25, lines: [], lane: null, jaws: 0,
  };
  for (let i = 0; i < 60; i++) shoals.tick(1 / 60, t += 1 / 60, STAGE.x, STAGE.y, 440, 260, hour > 20);
  centerCamera(1);
}

function startAttack(heading?: number): void {
  const info = HUNTERS[hunterId];
  const h = heading ?? Math.atan2(player.y - pred.y, player.x - pred.x);
  const from = { x: pred.x + CREEP * Math.cos(h), y: pred.y + CREEP * Math.sin(h), h };
  pred.water = new StrikeWater(from, info.strike, info.length, player.length);
  pred.lines = makeStreamlines(pred.water);
  pred.lanePose = from;
  pred.lane = look === 'lane' ? narrowLane(from, info.strike, info.length, player.length, 0, true) : null;
  pred.age = 0;
  pred.rest = 0;
  sound.warn(0);
}

function steerAuto(): Steering {
  const active = pred.age >= 0 && pred.age < WIND;
  if (active && pred.age > .42) {
    // Dodge perpendicular to the hunter once the warning has had time to show.
    const a = pred.h + Math.PI / 2;
    return { x: Math.cos(a), y: Math.sin(a), fast: pred.age > .52 && pred.age < .8 };
  }
  // Gently drift back near the stage so attacks stay framed cleanly.
  const dx = STAGE.x + 35 - player.x, dy = STAGE.y - player.y, d = Math.hypot(dx, dy);
  if (d > 24) return { x: (dx / d) * .6, y: (dy / d) * .6, fast: false };
  return { x: Math.cos(t * .7) * .25, y: Math.sin(t * .9) * .25, fast: false };
}

function steerKeys(): Steering {
  const x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const y = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  const m = Math.hypot(x, y) || 1;
  return { x: x / m, y: y / m, fast: keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') };
}

function step(dt: number): void {
  t += dt;
  const info = HUNTERS[hunterId];
  const steering = playerTaken ? steerKeys() : steerAuto();
  player.tick(dt, steering);
  breath.tick(dt, player, false);

  // Predator wind-up, rush, and reset.
  if (pred.age < 0) {
    pred.rest -= dt;
    const dx = player.x - pred.x, dy = player.y - pred.y, d = Math.hypot(dx, dy) || 1;
    const want = Math.atan2(dy, dx);
    const off = Math.atan2(Math.sin(want - pred.h), Math.cos(want - pred.h));
    pred.h += clamp(off * 3, -2.5, 2.5) * dt;
    pred.bend = lerp(pred.bend, clamp(off, -1, 1), 1 - Math.exp(-dt * 6));
    if (d > 110) {
      pred.x += Math.cos(pred.h) * 70 * dt;
      pred.y += Math.sin(pred.h) * 70 * dt;
    } else if (d < 70) {
      pred.x -= Math.cos(pred.h) * 40 * dt;
      pred.y -= Math.sin(pred.h) * 40 * dt;
    }
    pred.beat += dt * 3.5;
    pred.jaws = Math.max(0, pred.jaws - dt / .1);
    if (pred.rest <= 0 && d < 155) startAttack();
  } else {
    const wasStriking = pred.age >= WIND;
    pred.age += dt;
    if (pred.age < WIND) {
      const k = pred.age / WIND;
      if (look === 'lane') {
        const preview = k < AIM_SHARE;
        if (preview) {
          // Track player while aiming, like co-op's hammerhead.
          const want = Math.atan2(player.y - pred.y, player.x - pred.x);
          const off = Math.atan2(Math.sin(want - pred.h), Math.cos(want - pred.h));
          pred.h += clamp(off * 4, -2.4, 2.4) * dt;
          pred.lanePose = { x: pred.x + CREEP * Math.cos(pred.h), y: pred.y + CREEP * Math.sin(pred.h), h: pred.h };
        }
        pred.lane = narrowLane(pred.lanePose!, info.strike, info.length, player.length, pred.age, preview);
        pullPlayer(dt, pred.lane, player);
        pred.jaws = preview ? 0 : clamp((k - AIM_SHARE) / (.35 * (1 - AIM_SHARE)));
      } else {
        const { x, y, h } = pred.water!.from, left = CREEP * (1 - k);
        pred.x = x - left * Math.cos(h);
        pred.y = y - left * Math.sin(h);
        pred.h = h;
        pred.jaws = clamp(pred.age / (WIND * .45));
      }
      pred.beat += dt * 4;
    } else {
      if (!wasStriking) {
        pred.water?.aim(player);
        sound.lunge(0);
        if (pred.lane) pred.lane = { ...pred.lane, off: 0 };
      }
      const rushT = pred.age - WIND;
      if (look === 'lane' && pred.lane) {
        const r = pred.lane.reaches[0];
        const speed = info.strike.speed * .88;
        const along = speed * rushT;
        if (along > r.long || rushT > RUSH) {
          pred.age = -1; pred.rest = COOLDOWN; pred.water = undefined; pred.lane = null;
        } else {
          pred.x = pred.lanePose!.x + Math.cos(r.h) * along;
          pred.y = pred.lanePose!.y + Math.sin(r.h) * along;
          pred.h = r.h;
          pred.beat += dt * 11;
          pred.jaws = 1;
          tear.tick(dt, { x: pred.x, y: pred.y, heading: pred.h, speed, length: info.length } as never);
        }
      } else {
        const pose = pred.water?.at(rushT);
        if (!pose) {
          pred.age = -1; pred.rest = COOLDOWN; pred.water = undefined; pred.lane = null;
        } else {
          const off = Math.atan2(Math.sin(pose.h - pred.h), Math.cos(pose.h - pred.h));
          pred.bend = clamp(off / Math.max(dt, 1 / 60) * .2, -1, 1);
          const speed = Math.hypot(pose.x - pred.x, pose.y - pred.y) / Math.max(dt, 1 / 60);
          pred.x = pose.x; pred.y = pose.y; pred.h = pose.h;
          pred.beat += dt * 11;
          pred.jaws = 1;
          if (look !== 'now') tear.tick(dt, { x: pred.x, y: pred.y, heading: pred.h, speed, length: info.length } as never);
        }
      }
    }
  }
  if (pred.age < WIND) tear.tick(dt);
  shoals.loom(player.x, player.y, player.length * .4);
  shoals.loom(pred.x, pred.y, info.length * .4, null, true);
  shoals.tick(dt, t, camera.x + camera.w / 2, camera.y + camera.h / 2, camera.w, camera.h, hour > 20);
  centerCamera(1 - Math.exp(-dt * 7));
}

function drawPredator(v: Painter): void {
  const info = HUNTERS[hunterId];
  if (hunterId === 'hammerhead') {
    const shark = { x: pred.x, y: pred.y, h: pred.h, beat: pred.beat, bend: pred.bend * CURVE, deep: Math.round(pred.deep), charge: 0 };
    drawHammerhead(v, shark);
  } else {
    const art = info.art!;
    const bed = bedOf(pred.x, pred.y);
    if (bed < 150) v.fishShade(pred.x, pred.y, pred.h, art.len, art.wide, Math.max(0, bed - pred.deep));
    v.fish({ art, x: pred.x, y: pred.y, h: pred.h, phase: pred.beat * 1.4, bend: pred.bend, stroke: pred.age >= WIND ? 1.3 : .4, down: pred.deep, deep: Math.round(pred.deep) });
  }
}

function draw(): void {
  const env = envAt(hour), glows: Glow[] = [], info = HUNTERS[hunterId];
  const warning = pred.age >= 0 && pred.age < WIND;
  document.documentElement.classList.toggle('night', env.night > .5);
  if (env.night > .3) {
    shoals.glows(glows, t);
    if (hunterId === 'hammerhead') hammerheadGlows(glows, { x: pred.x, y: pred.y, h: pred.h, beat: pred.beat, deep: pred.deep });
    if (player.speed > 30) glows.push({ x: player.x, y: player.y, r: 12, k: player.speed / 130 });
    if (warning && look === 'lane' && pred.lane) laneGlows(glows, pred.lane);
    else if (warning && (look === 'pull' || look === 'edge') && pred.water) strikeGlows(glows, pred.water, pred.age, player);
  }
  view.paint({
    x: camera.x, y: camera.y, t, env, glows,
    under(v) {
      drawPredator(v);
      shoals.draw(v, player.length);
      bubbles(v, t, false);
      player.draw(v);
    },
    surface(v) {
      bubbles(v, t, true);
      if (warning) {
        if (look === 'pull') ripples(v, pred.water!, pred.age, still.matches, player);
        else if (look === 'edge') coopFanRipples(v, pred.water!, pred.lines, pred.age, still.matches, true, player);
        else if (look === 'lane' && pred.lane) laneRipples(v, pred.lane, still.matches);
      }
      if (look !== 'now') tear.draw(v);
    },
    over(v) {
      if (warning && look === 'now' && pred.water) oldSoloRipples(v, pred.water, pred.age, still.matches, player);
      if (look !== 'now' && pred.jaws > .02) {
        const shake = pred.jaws > .9 && !still.matches ? Math.sin(t * 60) * .04 : 0;
        drawJaws(v, { x: pred.x, y: pred.y, h: pred.h }, info.length, pred.jaws, shake);
      }
      breath.draw(v, player.stamina);
    },
  });
}

/* ------------------------------------------------------------------ toolbar icons */

const HEAD = 9, WATER = P.sea[3];
const lookIcon = (at: (x: number, y: number) => Color) => picture(34, 17, '', (x, y) => {
  if ((x < 3 && Math.abs(y - 8) < 3) || (x >= 3 && x < 7 && Math.abs(y - 8) < 7)) return ink(x === 6 ? '#5c7478' : '#1c2a3a');
  return x >= HEAD && at(x - HEAD, y - 8) || WATER;
});

const LOOKS: readonly { look: Look; name: string; face: HTMLCanvasElement }[] = [
  {
    look: 'now', name: 'Current solo (gold rim)',
    face: lookIcon((x, y) => {
      const spread = 2 + x * .26;
      if (x > 22 || Math.abs(y) > spread + 1) return 0;
      if (x === 22 || Math.abs(Math.abs(y) - spread) < 1) return P.gold[3];
      return Math.round(x) % 5 === 2 ? P.foam[2] : 0;
    }),
  },
  {
    look: 'pull', name: 'Co-op ripples on fan',
    face: lookIcon((x, y) => {
      const spread = 2 + x * .26;
      if (x > 22 || Math.abs(y) > spread) return 0;
      return Math.round(x - y * y * .08) % 5 === 2 ? P.foam[2] : 0;
    }),
  },
  {
    look: 'edge', name: 'Co-op ripples + foam edge',
    face: lookIcon((x, y) => {
      const spread = 2 + x * .26;
      if (x > 22 || Math.abs(y) > spread + 1) return 0;
      if (x === 22 || Math.abs(Math.abs(y) - spread) < 1) return (x + Math.abs(y)) % 4 < 2 ? P.foam[1] : P.sea[6];
      return Math.round(x - y * y * .08) % 5 === 2 ? P.foam[2] : 0;
    }),
  },
  {
    look: 'lane', name: 'Co-op narrow lane',
    face: lookIcon((x, y) => (Math.abs(y) < 4 && x < 23 && Math.round(x - y * y * .12) % 5 === 2 ? P.foam[2] : 0)),
  },
];

const HUNTER_ICONS: readonly { id: HunterId; key: string; name: string; face: HTMLCanvasElement }[] = [
  {
    id: 'hammerhead', key: '5', name: 'Hammerhead',
    face: picture(19, 17, '', (x, y) => {
      const dy = Math.abs(y - 8);
      if (x >= 12 && x <= 15 && dy <= 6) return ink(x === 15 ? '#5c7478' : '#1c2a3a');
      if (x >= 4 && x < 13 && dy <= 2.5 - (12 - x) * .18) return ink('#2a3d4e');
      if (x < 5 && dy <= 4 - x * .6) return ink('#1c2a3a');
      return 0;
    }),
  },
  {
    id: 'stiff', key: '6', name: 'Reef shark (stiff)',
    face: picture(19, 17, '', (x, y) => {
      const dy = Math.abs(y - 8);
      if (x >= 5 && x <= 16 && dy <= Math.sin((x - 4) / 13 * Math.PI) * 3.5) return ink('#587082');
      if (x >= 9 && x <= 12 && dy <= 5.5) return ink('#455b6b');
      if (x < 6 && dy <= 4.5 - x * .7) return ink('#455b6b');
      return 0;
    }),
  },
  {
    id: 'bendy', key: '7', name: 'Deep eel (bendy)',
    face: picture(19, 17, '', (x, y) => {
      const cy = 8 + Math.sin(x * .55) * 3.2;
      return x >= 2 && x <= 16 && Math.abs(y - cy) < 1.8 ? ink('#7c93a1') : 0;
    }),
  },
];

const nav = $('nav');
function button(name: string, key: string, inside: HTMLElement, on: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.append(inside); b.ariaLabel = b.title = `${name} (${key})`;
  b.onclick = () => { on(); b.blur(); };
  nav.append(b);
  return b;
}

const lookBtns = LOOKS.map((l, i) => button(l.name, String(i + 1), l.face, () => chooseLook(l.look)));
const hunterBtns = HUNTER_ICONS.map((h, i) => {
  const b = button(h.name, h.key, h.face, () => chooseHunter(h.id));
  if (i === 0) b.classList.add('apart');
  return b;
});
const snail = button('Slow motion', 'Z', picture(17, 17, '', (x, y) => {
  const d = Math.hypot(x - 9, y - 7);
  return d < 5.4 ? (Math.floor(d) % 2 ? P.wood[4] : P.wood[2]) : (y > 11 && y < 15 && x > 1 && x < 16) || (x > 0 && x < 4 && y > 5 && y < 15) ? P.gold[4] : 0;
}), () => { slow = !slow; snail.classList.toggle('on', slow); });
const moon = button('Night', 'N', picture(17, 17, '', (x, y) => (Math.hypot(x - 8, y - 8) < 7 && Math.hypot(x - 11.5, y - 6) > 6 ? P.gold[4] : 0)), () => { hour = hour > 20 ? 13 : 22; moon.classList.toggle('on', hour > 20); });
snail.classList.add('apart');
moon.classList.toggle('on', hour > 20);

function chooseLook(to: Look): void {
  look = to;
  lookBtns.forEach((b, i) => b.classList.toggle('on', LOOKS[i].look === to));
  if (pred?.age >= 0 && pred.age < WIND && look === 'lane') {
    const info = HUNTERS[hunterId];
    pred.lanePose = pred.water?.from ?? { x: pred.x, y: pred.y, h: pred.h };
    pred.lane = narrowLane(pred.lanePose, info.strike, info.length, player.length, pred.age, pred.age / WIND < AIM_SHARE);
  }
}
function chooseHunter(to: HunterId): void {
  hunterId = to;
  hunterBtns.forEach((b, i) => b.classList.toggle('on', HUNTER_ICONS[i].id === to));
  reset();
  startAttack(0);
}

chooseLook(look);
hunterBtns.forEach((b, i) => b.classList.toggle('on', HUNTER_ICONS[i].id === hunterId));

addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyZ') snail.click();
  else if (e.code === 'KeyN') moon.click();
  else if (e.code === 'KeyM') sound.muted = !sound.muted;
  else if (e.key >= '1' && e.key <= '4') lookBtns[Number(e.key) - 1]?.click();
  else if (e.key >= '5' && e.key <= '7') hunterBtns[Number(e.key) - 5]?.click();
});
for (const type of ['keydown', 'pointerup', 'touchend']) addEventListener(type, () => sound.wake());

resize();
reset();
startAttack(0);
addEventListener('resize', resize);

/* ------------------------------------------------------------------ deterministic freeze for comparison */

(window as unknown as { mock: object }).mock = {
  hold(toLook: Look, toHunter: HunterId, atAge = .78, atHour = 13) {
    held = true;
    hour = atHour;
    moon.classList.toggle('on', hour > 20);
    hunterId = toHunter;
    hunterBtns.forEach((b, i) => b.classList.toggle('on', HUNTER_ICONS[i].id === toHunter));
    look = toLook;
    lookBtns.forEach((b, i) => b.classList.toggle('on', LOOKS[i].look === toLook));
    reset(0);
    // Position predator and player clearly framed on open water.
    pred.x = STAGE.x - 95; pred.y = STAGE.y; pred.h = 0;
    player.x = STAGE.x + 10; player.y = STAGE.y + 4; player.heading = 0; player.vx = 0; player.vy = 0;
    playerTaken = true;
    startAttack(0);
    for (let s = 0; s < atAge; s += 1 / 60) step(Math.min(1 / 60, atAge - s));
    centerCamera(1);
    draw();
  },
  run() { held = false; playerTaken = false; },
};

let last = performance.now(), pace = 1;
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(.05, (now - last) / 1000);
  last = now;
  pace = lerp(pace, slow ? .2 : 1, 1 - Math.exp(-real * 14));
  if (!held) step(real * pace);
  draw();
});
