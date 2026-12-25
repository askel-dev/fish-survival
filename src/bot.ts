import type { Duel } from './duel';
import { clamp, hash } from './grid';
import { covers, type Lane } from './lane';
import type { Steering } from './player';
import { SHIES as GOLD_SHIES } from './prize';
import type { Fish } from './shoal';
import { EYES, lightAt, SWEEP, TURNS as BEAM_TURNS } from './sweep';
import type { Swimmer } from './swimmer';

export type BotLevel = 1 | 2 | 3;
export const BOT_LEVELS = [1, 2, 3] as const;
export const BOT_NAMES: Readonly<Record<BotLevel, string>> = { 1: 'Breezy', 2: 'Nimble', 3: 'Cunning' };

interface Profile {
  /** Mean and spread (seconds) between deliberate looks. */
  readonly hunterReact: readonly [number, number];
  readonly fishReact: readonly [number, number];
  /** Mean and spread (seconds) before reacting to a fresh hammerhead warning. */
  readonly dodgeDelay: readonly [number, number];
  /** Extra warning delay when distracted by gold or glittering food in the beam. */
  readonly tunnelVision: number;
  /** Random aim offset (radians) for the hunter. */
  readonly aimNoise: number;
  /** Shortest time (seconds) it winds up a lunge, however near the fish is. */
  readonly minAim: number;
  /** Maximum preview-aim hold (seconds) before cancelling a stalled aim. Longer than it takes to wind up all the way (`winds` in swimmer.ts). */
  readonly maxAim: number;
  /** Foraging angle quantization in radians (0 = smooth analog steering). */
  readonly snapWay: number;
  /** Fish: minimum bubble fraction to spend a dash while the hunter is spent or dazed. */
  readonly freeSprintBubble: number;
  /** Fish: minimum bubble fraction to spend a foraging dash when a hunter that can lunge is near (0 = no reserve). */
  readonly reserveBubble: number;
  /** Hunter: how much further off than usual it takes aim (pixels). */
  readonly strikeRange: number;
  /** Hunter: blend between pure velocity lead and fish-destination intent prediction. */
  readonly intentWeight: number;
  /** Hunter: wall distance (pixels) below which to abort an unlined lunge into a wall (0 = never). */
  readonly avoidBonk: number;
  /** Hunter: look-ahead seconds for the sweeping lighthouse beam (0 = reactive only). */
  readonly avoidBeam: number;
  /** Hunter: how strongly to position between the fish and the gold fish. */
  readonly guardGold: number;
  /** Hunter: patience before going for an empty fish with full bubbles. */
  readonly greedPatience: number;
  /** Hunter: probability of trying a preview-aim feint against a fish with spare bubbles. */
  readonly feintChance: number;
  /** Hunter: how smartly to curl during the warning phase to track a dodge. */
  readonly curlSmart: number;
  /** Fish: measure open water on both sides of a warning lane before choosing a dodge direction. */
  readonly smartDodge: boolean;
  /** Fish: spit a held gold fish to dash out of a lethal lunge lane. */
  readonly spitToLive: boolean;
  /** Fish: loose count at which to kite and bank when threatened (Infinity = never). */
  readonly bankThreshold: number;
  /** Fish: distance at which the hunter triggers banking mode. */
  readonly bankThreatDist: number;
  /** Fish: bias kiting direction to put the lighthouse beam between fish and hunter. */
  readonly useBeamShield: boolean;
  /** Fish: adapt banking and gold aggression to the turn clock and turn-2 target. */
  readonly clockAggression: boolean;
}

const PROFILES: Readonly<Record<BotLevel, Profile>> = {
  1: {
    hunterReact: [0.30, 0.08],
    fishReact: [0.38, 0.09],
    dodgeDelay: [0.36, 0.08],
    tunnelVision: 0.14,
    aimNoise: 0.20,
    minAim: 0.42,
    maxAim: 1.60,
    snapWay: Math.PI / 4,
    freeSprintBubble: 0.78,
    reserveBubble: 0,
    strikeRange: -12,
    intentWeight: 0,
    avoidBonk: 0,
    avoidBeam: 0,
    guardGold: 0,
    greedPatience: 0,
    feintChance: 0,
    curlSmart: 0,
    smartDodge: false,
    spitToLive: false,
    bankThreshold: Infinity,
    bankThreatDist: 0,
    useBeamShield: false,
    clockAggression: false,
  },
  2: {
    hunterReact: [0.15, 0.04],
    fishReact: [0.24, 0.05],
    dodgeDelay: [0.24, 0.05],
    tunnelVision: 0.08,
    aimNoise: 0.05,
    minAim: 0.22,
    maxAim: 1.35,
    snapWay: 0,
    freeSprintBubble: 0.62,
    reserveBubble: 0.72,
    strikeRange: 6,
    intentWeight: 0.35,
    avoidBonk: 115,
    avoidBeam: 0.55,
    guardGold: 0.45,
    greedPatience: 0.5,
    feintChance: 0.06,
    curlSmart: 0.65,
    smartDodge: true,
    spitToLive: true,
    bankThreshold: 7,
    bankThreatDist: 130,
    useBeamShield: false,
    clockAggression: true,
  },
  3: {
    hunterReact: [0.09, 0.02],
    fishReact: [0.13, 0.03],
    dodgeDelay: [0.12, 0.03],
    tunnelVision: 0.01,
    aimNoise: 0.012,
    minAim: 0.14,
    maxAim: 1.20,
    snapWay: 0,
    freeSprintBubble: 0.38,
    reserveBubble: 0.75,
    strikeRange: 16,
    intentWeight: 0.55,
    avoidBonk: 125,
    avoidBeam: 1.15,
    guardGold: 0.85,
    greedPatience: 0.9,
    feintChance: 0.12,
    curlSmart: 1.0,
    smartDodge: true,
    spitToLive: true,
    bankThreshold: 5,
    bankThreatDist: 130,
    useBeamShield: true,
    clockAggression: true,
  },
};

/** Pixels further the fish goes for a meal in the lighthouse's light. */
const GLITTERS = 60;

type Input = Steering & { cancel?: boolean };
const still: Input = { x: 0, y: 0, fast: false };
const steer = (angle: number, fast = false, push = 1): Input => ({ x: Math.cos(angle) * push, y: Math.sin(angle) * push, fast });
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Keep a little water ahead of the nose, turning along the bank if necessary. */
function clear(s: Swimmer, angle: number, room: number): number {
  const sign = turn(s.heading, angle) < 0 ? -1 : 1;
  for (const offset of [0, .6, -.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, Math.PI]) {
    const a = angle + offset * sign;
    if (s.fits(s.x + Math.cos(a) * room, s.y + Math.sin(a) * room)) return a;
  }
  return angle;
}

/** Measure open water distance ahead along `angle` up to `max`. */
function roomAhead(s: Swimmer, angle: number, max = 96): number {
  const c = Math.cos(angle), q = Math.sin(angle);
  for (let r = 8; r <= max; r += 8) {
    if (!s.fits(s.x + c * r, s.y + q * r)) return r - 8;
  }
  return max;
}

/** Predict whether the hammerhead's eyes will be blinded by the sweeping beam in `lookAhead` seconds. */
function beamSoon(beam: number, h: Swimmer, lookAhead: number): boolean {
  const ex = h.x + Math.cos(h.heading) * EYES.x;
  const ey = h.y + Math.sin(h.heading) * EYES.y;
  const steps = Math.max(1, Math.ceil(lookAhead / 0.25));
  for (let i = 1; i <= steps; i++) {
    const a = beam - BEAM_TURNS * (lookAhead * i / steps);
    if (lightAt(a, ex, ey) > 0) return true;
  }
  return false;
}

/** Choose a direction to keep ahead of an oncoming beam (moving with its sweep) when open water allows, else cross back through it. */
function skirtBeam(beam: number, h: Swimmer): number {
  const ahead = beam - Math.PI / 2;
  const r = Math.hypot(h.x - SWEEP.x, (h.y - SWEEP.y) * SWEEP.squash);
  if (r < 260 && roomAhead(h, ahead, 52) >= 36) return clear(h, ahead, 40);
  return clear(h, beam + Math.PI / 2, 40);
}

/** Nearest reach heading and lateral offset of a lane at a point. */
function laneHeadingAt(lane: Lane, x: number, y: number): { h: number; across: number } {
  let best = Infinity, h = lane.reaches[0].h, across = 0;
  for (const r of lane.reaches) {
    const c = Math.cos(r.h), s = Math.sin(r.h), dx = x - r.x, dy = y - r.y;
    const a = dx * c + dy * s, b = dy * c - dx * s;
    const clampedA = clamp(a, 0, r.long);
    const d = Math.hypot(a - clampedA, b);
    if (d < best) { best = d; h = r.h; across = b; }
  }
  return { h, across };
}

/** One turn with a virtual stick. It only sees the animals and the same attack outline a player sees. */
export class Bot {
  private readonly p: Profile;
  private roll = 0;
  private wait = 0;
  private input: Input = still;
  private meal?: Fish;
  private aimed = 0;
  private feinting = false;
  private feintHold = 0;
  private feintCooldown = 0;
  private aimOffset = 0;
  private dodge?: number;
  private dodged = false;
  private wasWarn: boolean | null = null;
  private dodgeWait = 0;
  private reflexChecked = false;
  private lastFishHeading = 0;
  private fishTurnRate = 0;
  private hasFishHeading = false;

  constructor(readonly level: BotLevel = 2, private readonly seed = 1) {
    this.p = PROFILES[level];
  }

  private rand(): number {
    return hash(this.seed * 131 + this.level * 17, ++this.roll);
  }

  private jitter(spec: readonly [number, number]): number {
    return Math.max(0.03, spec[0] + (this.rand() * 2 - 1) * spec[1]);
  }

  /** After a pause let go of the button before trying to aim again. */
  release(): void {
    this.input = still;
    this.wait = this.jitter(this.p.hunterReact);
    this.aimed = 0;
    this.feinting = false;
    this.feintHold = 0;
    this.feintCooldown = Math.max(this.feintCooldown, 2.0);
    this.dodge = undefined;
    this.dodged = false;
    this.wasWarn = null;
    this.dodgeWait = 0;
    this.reflexChecked = false;
  }

  steer(dt: number, duel: Duel, side: 'hunter' | 'fish'): Input {
    const f = duel.fish, h = duel.hunter;
    if (this.hasFishHeading && dt > 0) {
      this.fishTurnRate = clamp(turn(this.lastFishHeading, f.heading) / dt, -10, 10);
    }
    this.lastFishHeading = f.heading;
    this.hasFishHeading = true;

    if (this.feintCooldown > 0) this.feintCooldown = Math.max(0, this.feintCooldown - dt);

    if (side === 'hunter') {
      if (h.stage === 'aim') this.aimed += dt;
      else { this.aimed = 0; this.feinting = false; }
    }

    // Event-driven fish warning reflex (separate from slower foraging cadence).
    let reflexReady = false;
    if (side === 'fish') {
      const warnNow = h.stage === 'warn';
      if (warnNow) {
        if (this.wasWarn === false) {
          const aliveMeal = this.meal !== undefined && duel.shoals.has(this.meal);
          const shiny = aliveMeal && (
            (duel.gold !== null && this.meal === duel.gold) ||
            (duel.beam !== null && lightAt(duel.beam, this.meal!.x, this.meal!.y) > 0)
          );
          this.dodgeWait = this.jitter(this.p.dodgeDelay) + (shiny ? this.p.tunnelVision : 0);
          this.reflexChecked = false;
        } else if (this.wasWarn === null) {
          // Snapshot test or first observation already inside a warning: react at once.
          this.dodgeWait = 0;
          this.reflexChecked = false;
        }
        this.dodgeWait = Math.max(0, this.dodgeWait - dt);
        if (this.dodgeWait <= 0 && this.dodge === undefined && !this.reflexChecked && duel.lane && !duel.lane.preview && covers(duel.lane, f)) {
          reflexReady = true;
          this.reflexChecked = true;
        }
      } else if (h.bursting) {
        if (this.dodgeWait > 0) this.dodgeWait = Math.max(0, this.dodgeWait - dt);
      } else {
        this.dodge = undefined;
        this.dodged = false;
        this.dodgeWait = 0;
        this.reflexChecked = false;
      }
      if (this.dodge !== undefined && f.bursting) this.dodged = true;
      this.wasWarn = warnNow;
    }

    this.wait -= dt;
    if (this.wait <= 0 || reflexReady) {
      this.wait = this.jitter(side === 'hunter' ? this.p.hunterReact : this.p.fishReact);
      this.input = side === 'hunter' ? this.hunt(duel) : this.feed(duel);
    }

    // One-shot cancel: emit it on a single step and immediately resume steering shortly after.
    if (this.input.cancel) {
      const out = this.input;
      this.input = still;
      this.wait = Math.min(this.wait, 0.06);
      return out;
    }
    return this.input;
  }

  /** Estimate where the fish wants to go next based on gold/schools ahead of its nose. */
  private fishIntent(duel: Duel): { x: number; y: number } | null {
    const { fish: f, shoals, gold } = duel;
    if (duel.mouth) return null;
    let bestScore = Infinity, target: { x: number; y: number } | null = null;
    if (gold && shoals.has(gold) && f.fits(gold.x, gold.y)) {
      const dx = gold.x - f.x, dy = gold.y - f.y, d = Math.hypot(dx, dy);
      const ang = Math.abs(turn(f.heading, Math.atan2(dy, dx)));
      if (d < 150 && ang < 1.2) {
        bestScore = d - 70;
        target = { x: gold.x, y: gold.y };
      }
    }
    for (const school of shoals.schools) {
      for (const prey of school.fish) {
        if (prey === gold || prey.above.len >= f.length) continue;
        const dx = prey.x - f.x, dy = prey.y - f.y, d = Math.hypot(dx, dy);
        if (d > 110 || d < 8) continue;
        const ang = Math.abs(turn(f.heading, Math.atan2(dy, dx)));
        if (ang > 0.95) continue;
        const score = d + 30 * ang;
        if (score < bestScore && f.fits(prey.x, prey.y)) {
          bestScore = score;
          target = { x: prey.x, y: prey.y };
        }
      }
    }
    return target;
  }

  private hunt(duel: Duel): Input {
    const { fish: f, hunter: h, lane, beam, blind, shoals, gold, mouth } = duel;
    const p = this.p;
    const dx = f.x - h.x, dy = f.y - h.y, d = Math.hypot(dx, dy);
    const fishCruise = f.kind.cruise * (1 - 0.5 * f.full);

    const leadPos = (seconds: number): { x: number; y: number } => {
      const speed = f.speed;
      let lx: number, ly: number;
      if (f.bursting && speed > 10 && seconds > 0.18) {
        const dist = 0.18 * speed + (seconds - 0.18) * fishCruise;
        lx = f.x + (f.vx / speed) * dist;
        ly = f.y + (f.vy / speed) * dist;
      } else {
        lx = f.x + f.vx * seconds;
        ly = f.y + f.vy * seconds;
      }
      const fleeing = mouth !== null || (f.full >= 0.3 && d < 120 && (dx * f.vx + dy * f.vy) > 0);
      if (p.intentWeight > 0 && !f.bursting && !fleeing && speed > 10 && seconds > 0.05) {
        const intent = this.fishIntent(duel);
        if (intent) {
          const ix = intent.x - f.x, iy = intent.y - f.y, id = Math.hypot(ix, iy);
          if (id > 6) {
            const travel = Math.min(id, fishCruise * seconds);
            const tx = f.x + (ix / id) * travel, ty = f.y + (iy / id) * travel;
            lx = lx * (1 - p.intentWeight) + tx * p.intentWeight;
            ly = ly * (1 - p.intentWeight) + ty * p.intentWeight;
          }
        }
      }
      return { x: lx, y: ly };
    };
    const lead = (seconds: number) => {
      const at = leadPos(seconds);
      return Math.atan2(at.y - h.y, at.x - h.x);
    };

    if (h.bursting || h.wall) return still;

    // Once committed it can only curl its lunge: towards where the fish will be, countering dodges.
    if (h.stage === 'warn') {
      const baseAngle = lead(0.42);
      if (p.curlSmart <= 0) return steer(baseAngle);
      const warnLeft = Math.max(0, h.kind.warns - h.opened);
      const burstTime = clamp((d - h.length * 0.41) / h.kind.burst.speed, 0.08, h.lasts);
      const hitTime = warnLeft + burstTime;
      const speed = f.speed;
      let px = f.x, py = f.y;
      if (speed > 10) {
        const travel = f.bursting
          ? Math.min(hitTime, 0.20) * speed + Math.max(0, hitTime - 0.20) * fishCruise
          : speed * hitTime;
        const turnStep = clamp(this.fishTurnRate * Math.min(hitTime, 0.28) * 0.5 * p.curlSmart, -0.75, 0.75);
        const moveHeading = (speed > 20 ? Math.atan2(f.vy, f.vx) : f.heading) + turnStep;
        px = f.x + Math.cos(moveHeading) * travel;
        py = f.y + Math.sin(moveHeading) * travel;
      }
      // Swimmer curls so the full lunge ends at the steered angle; scale by inverse lunge fraction to hit mid-arc.
      const rawOffset = turn(h.heading, Math.atan2(py - h.y, px - h.x));
      const frac = clamp(burstTime / h.lasts, 0.35, 1);
      const scaledOffset = rawOffset / (1 + (frac - 1) * p.curlSmart);
      const smartAngle = h.heading + clamp(scaledOffset, -1.2, 1.2);
      return steer(baseAngle + turn(baseAngle, smartAngle) * p.curlSmart);
    }

    if (h.stage === 'aim' && lane) {
      // Feint logic: hold preview briefly to bait a dash, cancel cleanly if the fish burns a dash on the bait.
      if (this.feinting) {
        if (f.bursting) {
          this.feinting = false;
          this.feintCooldown = 2.6;
          return { ...still, cancel: true };
        }
        if (this.aimed >= this.feintHold) {
          this.feinting = false;
          this.feintCooldown = 3.2;
        } else {
          return steer(lead(0.45) + this.aimOffset, true, 0.7);
        }
      }

      const ahead = h.kind.warns + Math.max(0, d - 45) / h.kind.burst.speed;
      const at = leadPos(ahead);

      // Avoid lunging into a close wall unless the fish is pinned near it or out of dashes (a hit stops the lunge before the wall).
      let willBonk = false;
      if (p.avoidBonk > 0 && lane.wall) {
        const wallDist = Math.hypot(lane.wall.x - h.x, lane.wall.y - h.y);
        const atDist = Math.hypot(at.x - h.x, at.y - h.y);
        const pinned = covers(lane, at) && atDist < wallDist - 6 && (!f.ready || Math.hypot(lane.wall.x - at.x, lane.wall.y - at.y) < 48);
        if (!pinned && wallDist < p.avoidBonk) willBonk = true;
      }

      if (this.aimed >= p.minAim && covers(lane, at) && !willBonk) {
        return steer(lead(ahead) + this.aimOffset);
      }

      // Abort an unready aim if the lighthouse beam is about to break it anyway (a released lunge is immune).
      if (p.avoidBeam > 0 && beam !== null && beamSoon(beam, h, 0.25)) {
        return { ...still, cancel: true };
      }

      // If the fish gets away from all of its reach, or we're stuck aiming at a wall, cancel: a miss would leave it slow.
      const maxAim = willBonk ? 0.35 : p.maxAim;
      if (this.aimed > maxAim || d > 175 || d < 30) return { ...still, cancel: true };

      if (willBonk) {
        return steer(clear(h, lead(ahead), 40), true, 0.65);
      }
      return steer(lead(ahead) + this.aimOffset, true, 0.75);
    }

    // Blinded, swim across the light to get out soonest.
    if (blind && beam !== null) return steer(clear(h, beam + Math.PI / 2, 40));

    // Anticipate the sweeping beam before swimming into it or starting an aim it would immediately break.
    const incomingBeam = p.avoidBeam > 0 && beam !== null && beamSoon(beam, h, p.avoidBeam);
    const beamImminent = p.avoidBeam > 0 && beam !== null && beamSoon(beam, h, p.minAim + 0.18);
    if (incomingBeam && beam !== null && h.stage === 'spent') {
      return steer(skirtBeam(beam, h));
    }

    // Get clear of a fish under the belly, then circle back.
    if (d < 42) return steer(clear(h, h.heading, 55));

    const fat = f.full >= 0.25 || mouth !== null;
    const lowAir = f.bubbles <= 0.35;
    const eager = fat || lowAir;

    // Gold guarding scaled by profile strength, slow after a miss or as the fish makes for it: hold between fish and gold without scaring the gold off.
    const hasGold = gold !== null && shoals.has(gold) && h.fits(gold.x, gold.y);
    if (p.guardGold > 0 && hasGold && gold) {
      const fdGold = Math.hypot(gold.x - f.x, gold.y - f.y);
      const hdGold = Math.hypot(gold.x - h.x, gold.y - h.y);
      const approaching = (gold.x - f.x) * f.vx + (gold.y - f.y) * f.vy > 0;
      const guardDist = 110 + 70 * p.guardGold;
      const readyGuard = p.guardGold >= 0.6 && approaching && fdGold < guardDist * 0.9 && d > 115 && !eager;
      if ((h.stage === 'spent' && fdGold < guardDist && d > 80) || readyGuard) {
        const gAngle = Math.atan2(f.y - gold.y, f.x - gold.x);
        const standOff = Math.max(GOLD_SHIES + 14, Math.min(115, fdGold * (0.65 - 0.15 * p.guardGold)));
        const gx = gold.x + Math.cos(gAngle) * standOff;
        const gy = gold.y + Math.sin(gAngle) * standOff;
        if (Math.hypot(gx - h.x, gy - h.y) > 22 && (hdGold > GOLD_SHIES - 4 || d < 120)) {
          const toGuard = Math.atan2(gy - h.y, gx - h.x);
          const push = hdGold < GOLD_SHIES + 10 ? 0.55 : 0.65 + 0.3 * p.guardGold;
          return steer(clear(h, toGuard, 34), false, push);
        }
      }
    }

    const aim = lead(0.55);
    const maxDist = (f.speed < 25 ? 132 : 106) + p.strikeRange + (eager ? 14 * p.greedPatience : -6 * p.greedPatience);
    const maxTurn = 0.48 + (eager ? 0.1 * p.greedPatience : -0.04 * p.greedPatience);
    const canAim = h.stage === 'swim' && !beamImminent && d < maxDist && Math.abs(turn(h.heading, aim)) < maxTurn;
    if (canAim) {
      this.aimOffset = (this.rand() * 2 - 1) * p.aimNoise;
      // Consider a short feint to bait a dash when the fish is healthy with spare bubbles.
      const shouldFeint = p.feintChance > 0 && !fat && f.bubbles >= 0.5 && f.speed > 15 && d >= 75 && d <= 145 &&
        this.feintCooldown <= 0 && !f.whizzing && this.rand() < p.feintChance;
      if (shouldFeint) {
        this.feinting = true;
        this.feintHold = 0.18 + this.rand() * 0.12;
      } else {
        this.feinting = false;
      }
      return steer(aim + this.aimOffset, true);
    }

    // If beam is sweeping into our nose while ready and closing in, skirt ahead of it.
    if (incomingBeam && beam !== null) {
      const escape = skirtBeam(beam, h);
      const blend = Math.atan2(Math.sin(escape) + Math.sin(aim) * 0.45, Math.cos(escape) + Math.cos(aim) * 0.45);
      return steer(clear(h, blend, 32), false, 0.85);
    }

    return steer(clear(h, lead(Math.min(1.6, d / 120)), 32), false, d < 90 ? 0.32 : 1);
  }

  private feed(duel: Duel): Input {
    const { fish: f, hunter: h, shoals, gold, mouth, lane, beam, loose, target, left } = duel;
    const p = this.p;
    if (f.whizzing) return still;

    // Active warning/lunge dodge: choose the open side once, and spend at most one dash per lunge.
    if ((h.stage === 'warn' || h.bursting) && this.dodgeWait <= 0) {
      if (lane && !lane.preview && this.dodge === undefined && covers(lane, f)) {
        const { h: lh, across } = laneHeadingAt(lane, f.x, f.y);
        if (!p.smartDodge) {
          const sideSign = Math.sin(f.heading - lh) < 0 ? -1 : 1;
          this.dodge = clear(f, lh + sideSign * Math.PI / 2, 60);
        } else {
          const leftA = lh - Math.PI / 2, rightA = lh + Math.PI / 2;
          const leftRoom = roomAhead(f, leftA, 92) + (Math.cos(f.heading - leftA) > 0 ? 18 : 0) + (across < -2 ? 12 : 0);
          const rightRoom = roomAhead(f, rightA, 92) + (Math.cos(f.heading - rightA) > 0 ? 18 : 0) + (across > 2 ? 12 : 0);
          this.dodge = clear(f, leftRoom >= rightRoom ? leftA : rightA, 60);
        }
      }
      if (this.dodge !== undefined) {
        const stillInLane = lane && !lane.preview ? covers(lane, f) : true;
        const linedUp = Math.abs(turn(f.heading, this.dodge)) < 1;
        let allowDash = !this.dodged && stillInLane && linedUp && f.ready && !f.bursting && !mouth;
        // L2/L3 spit a held gold fish to dash clear if caught deep inside a lethal warning lane.
        if (!this.dodged && stillInLane && linedUp && f.ready && !f.bursting && mouth && p.spitToLive && lane && !lane.preview) {
          const { across } = laneHeadingAt(lane, f.x, f.y);
          if (lane.k > 0.15 || Math.abs(across) < lane.wide * 0.7) allowDash = true;
        }
        if (allowDash) this.dodged = true;
        return steer(this.dodge, allowDash);
      }
    }

    const hd = Math.hypot(h.x - f.x, h.y - f.y);
    // It can always lunge, but for a while after a miss and with its wits knocked out.
    const hunterThreat = h.stage !== 'spent' && !h.wall;
    const danger = hunterThreat && hd < 110;
    const lateUrgent = p.clockAggression && (left < 12 || (target !== null && left < 22 && duel.eaten <= target));

    // Turn-2 instant win bank: if our loose fish already push us past the target, kite safely to settle!
    const winningBank = p.clockAggression && target !== null && duel.eaten > target && loose > 0;
    // Don't bail out on a gold fish sitting right within reach unless already carrying enough to win.
    const goldNear = gold !== null && shoals.has(gold) && Math.hypot(gold.x - f.x, gold.y - f.y) < 70 && hd > 85;
    // Risk-aware banking: when carrying a lot of loose fish with the hunter nearby, let it settle.
    const wantBank = winningBank || (
      !lateUrgent && !goldNear && loose >= p.bankThreshold && hunterThreat && hd < p.bankThreatDist && left > 4
    );

    if (mouth || wantBank || (danger && f.full >= 0.3)) {
      this.meal = undefined;
      let away = Math.atan2(f.y - h.y, f.x - h.x);
      // On L3 at the lighthouse, try putting the active beam between fish and hunter while kiting.
      if (p.useBeamShield && beam !== null && hunterThreat && !h.wall) {
        const bx = SWEEP.x, by = SWEEP.y;
        const beamAngle = beam - BEAM_TURNS * 0.6;
        const shieldDist = clamp(Math.hypot(f.x - bx, f.y - by), 85, 200);
        const sx = bx + Math.cos(beamAngle) * shieldDist;
        const sy = by + Math.sin(beamAngle) * shieldDist / SWEEP.squash;
        if (f.fits(sx, sy) && Math.hypot(sx - h.x, sy - h.y) > 95) {
          const toShield = Math.atan2(sy - f.y, sx - f.x);
          away = Math.atan2(Math.sin(away) + Math.sin(toShield) * 0.5, Math.cos(away) + Math.cos(toShield) * 0.5);
        }
      }
      const chosen = clear(f, away, 56);
      // Avoid dashing unnecessarily while banking unless the hunter is very close and lunging/aiming.
      const panicDash = !mouth && f.ready && !f.bursting && hd < 70 && (h.stage === 'aim' || p.reserveBubble <= 0 || f.bubbles >= 0.5);
      return steer(chosen, panicDash);
    }

    // Prefer a school already ahead, especially gold. Stick to a moving target through a turn.
    const goldBonus = lateUrgent ? 78 : 50;
    let best = Infinity, meal: Fish | undefined;
    for (const school of shoals.schools) for (const prey of school.fish) {
      if (prey.above.len >= f.length) continue;
      const dx = prey.x - f.x, dy = prey.y - f.y, d = Math.hypot(dx, dy);
      const angle = Math.abs(turn(f.heading, Math.atan2(dy, dx)));
      const risk = danger && Math.hypot(prey.x - h.x, prey.y - h.y) < 85 ? 70 : 0;
      const cost = d + 22 * angle + risk - (prey === gold ? goldBonus : 0) - (prey === this.meal ? 20 : 0) - (beam !== null && lightAt(beam, prey.x, prey.y) > 0 ? GLITTERS : 0);
      if (cost < best && f.fits(prey.x, prey.y)) { best = cost; meal = prey; }
    }
    this.meal = meal;
    if (!meal) return steer(clear(f, f.heading, 50));

    const dx = meal.x - f.x, dy = meal.y - f.y, d = Math.hypot(dx, dy);
    const ahead = meal.v * clamp((d - 9) / 90, 0, .3);
    const angle = Math.atan2(dy + Math.sin(meal.h) * ahead, dx + Math.cos(meal.h) * ahead);
    const freeSprint = !hunterThreat;
    const minBubble = freeSprint ? p.freeSprintBubble : (p.reserveBubble > 0 && hd < 180 ? p.reserveBubble : Math.max(0.55, p.freeSprintBubble));
    const dash = d > (freeSprint ? 96 : 105) && f.bubbles > minBubble && Math.abs(turn(f.heading, angle)) < .25;
    const steered = p.snapWay > 0 ? Math.round(angle / p.snapWay) * p.snapWay : angle;
    return steer(clear(f, steered, 30), dash);
  }
}
