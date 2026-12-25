import type { Duel } from './duel';
import { clamp, hash, TAU } from './grid';
import { covers, type Lane } from './lane';
import type { Steering } from './player';
import type { Fish } from './shoal';
import { lightAt, SWEEP } from './sweep';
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
  /** Foraging angle quantization in radians (0 = smooth analog steering). */
  readonly snapWay: number;
  /** Fish: minimum bubble fraction to spend a dash while hunter is recharging/spent/dazed. */
  readonly freeSprintBubble: number;
  /** Hunter: how much further off than usual it takes aim (pixels). From near it has less to wind up, and the fish less time to get out of the way. */
  readonly strikeRange: number;
  /** Hunter: blend between pure velocity lead and fish-destination intent prediction. */
  readonly intentWeight: number;
  /** Hunter: avoid lunges that end in a wall bonk unless the fish is pinned there. */
  readonly avoidBonk: boolean;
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
  /** Fish: spit a held gold fish to dash out of a lethal lunge lane. */
  readonly spitToLive: boolean;
  /** Fish: loose count at which to kite and bank when threatened (Infinity = never). */
  readonly bankThreshold: number;
  /** Fish: distance at which the hunter triggers banking mode. */
  readonly bankThreatDist: number;
  /** Fish: keep at least one dash bubble in reserve when a ready hunter is near. */
  readonly reserveBubble: boolean;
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
    snapWay: Math.PI / 4,
    freeSprintBubble: 0.78,
    strikeRange: -12,
    intentWeight: 0,
    avoidBonk: false,
    avoidBeam: 0,
    guardGold: 0,
    greedPatience: 0,
    feintChance: 0,
    curlSmart: 0,
    spitToLive: false,
    bankThreshold: Infinity,
    bankThreatDist: 0,
    reserveBubble: false,
    useBeamShield: false,
    clockAggression: false,
  },
  2: {
    hunterReact: [0.15, 0.04],
    fishReact: [0.24, 0.05],
    dodgeDelay: [0.26, 0.05],
    tunnelVision: 0.09,
    aimNoise: 0.05,
    minAim: 0.22,
    snapWay: 0,
    freeSprintBubble: 0.70,
    strikeRange: 8,
    intentWeight: 0.45,
    avoidBonk: true,
    avoidBeam: 0.55,
    guardGold: 0.45,
    greedPatience: 0.5,
    feintChance: 0.10,
    curlSmart: 0.65,
    spitToLive: true,
    bankThreshold: 7,
    bankThreatDist: 130,
    reserveBubble: true,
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
    snapWay: 0,
    freeSprintBubble: 0.40,
    strikeRange: -18,
    intentWeight: 0.85,
    avoidBonk: true,
    avoidBeam: 1.25,
    guardGold: 0.85,
    greedPatience: 0.9,
    feintChance: 0.20,
    curlSmart: 1.0,
    spitToLive: true,
    bankThreshold: 5,
    bankThreatDist: 130,
    reserveBubble: true,
    useBeamShield: true,
    clockAggression: true,
  },
};

/** Pixels further the fish goes for a meal in the lighthouse's light. */
const GLITTERS = 60;
/** Lighthouse beam angular speed (clockwise, matching sweep.ts). */
const BEAM_TURNS = TAU / SWEEP.round;
/** Hammerhead eye offset matching sweep.ts. */
const EYES = { x: 24, y: 20 } as const;
/** Distance at which the gold fish shies away from the hunter (prize.ts). */
const GOLD_SHIES = 78;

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

/** Predict where the hammerhead's eyes will be blinded by the sweeping beam in `lookAhead` seconds. */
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

/** Nearest reach heading of a lane to a point. */
function laneHeadingAt(lane: Lane, x: number, y: number): { h: number; across: number; along: number } {
  let best = Infinity, h = lane.reaches[0].h, across = 0, along = 0;
  for (const r of lane.reaches) {
    const c = Math.cos(r.h), s = Math.sin(r.h), dx = x - r.x, dy = y - r.y;
    const a = dx * c + dy * s, b = dy * c - dx * s;
    const clampedA = clamp(a, 0, r.long);
    const d = Math.hypot(a - clampedA, b);
    if (d < best) { best = d; h = r.h; across = b; along = r.from + a; }
  }
  return { h, across, along };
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
  private wasWarn: boolean | null = null;
  private dodgeWait = 0;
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
    this.wasWarn = null;
    this.dodgeWait = 0;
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
          const shiny = (duel.gold !== null && duel.shoals.has(duel.gold) && this.meal === duel.gold) ||
            (duel.beam !== null && this.meal !== undefined && lightAt(duel.beam, this.meal.x, this.meal.y) > 0);
          this.dodgeWait = this.jitter(this.p.dodgeDelay) + (shiny ? this.p.tunnelVision : 0);
        } else if (this.wasWarn === null) {
          // Snapshot test or first observation already inside a warning: react at once.
          this.dodgeWait = 0;
        }
        this.dodgeWait = Math.max(0, this.dodgeWait - dt);
        if (this.dodgeWait <= 0 && this.dodge === undefined) reflexReady = true;
      } else if (!h.bursting) {
        this.dodge = undefined;
        this.dodgeWait = 0;
      }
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

    const leadPos = (seconds: number): { x: number; y: number } => {
      let lx = f.x + f.vx * seconds;
      let ly = f.y + f.vy * seconds;
      if (p.intentWeight > 0 && f.speed > 10 && seconds > 0.05) {
        const intent = this.fishIntent(duel);
        if (intent) {
          const ix = intent.x - f.x, iy = intent.y - f.y, id = Math.hypot(ix, iy);
          if (id > 6) {
            const travel = Math.min(id, f.kind.cruise * seconds);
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
      // Track dodge velocity perpendicular to the hunter's heading.
      const hc = Math.cos(h.heading), hs = Math.sin(h.heading);
      const latVel = -f.vx * hs + f.vy * hc;
      const latPos = -dx * hs + dy * hc;
      const predictedLat = latPos + latVel * 0.56 + Math.sign(this.fishTurnRate) * (Math.abs(this.fishTurnRate) > 1.2 ? 14 * p.curlSmart : 0);
      const curlBias = clamp(predictedLat / 18, -1, 1) * 1.15 * p.curlSmart;
      return steer(h.heading + curlBias);
    }

    if (h.stage === 'aim' && lane) {
      // Feint logic: hold preview to pressure/bait a dash, cancel cleanly if fish bites on the bait.
      if (this.feinting) {
        if (f.bursting || (!covers(lane, f) && d < 165 && this.aimed > 0.14)) {
          this.feinting = false;
          this.feintCooldown = 2.6;
          return { ...still, cancel: true };
        }
        if (this.aimed >= this.feintHold) {
          this.feinting = false;
          this.feintCooldown = 3.2;
          // Fish didn't dodge: if still lined up, commit to the lunge; otherwise cancel.
          if (!covers(lane, f)) return { ...still, cancel: true };
        } else {
          return steer(lead(0.45) + this.aimOffset, true, 0.7);
        }
      }

      const ahead = h.kind.warns + Math.max(0, d - 45) / h.kind.burst.speed;
      const at = leadPos(ahead);

      // Avoid lunging straight into a wall unless the fish is closely pinned in front of it.
      let willBonk = false;
      if (p.avoidBonk && lane.wall) {
        const wallDist = Math.hypot(lane.wall.x - h.x, lane.wall.y - h.y);
        const pinned = covers(lane, f) && d < wallDist + 8 && Math.hypot(lane.wall.x - f.x, lane.wall.y - f.y) < 52;
        const limit = this.level === 3 ? 130 : 115;
        if (!pinned && wallDist < Math.max(limit, d + 20)) willBonk = true;
      }

      // Abort an aim if the lighthouse beam is right about to break it anyway.
      if (p.avoidBeam > 0 && beam !== null && beamSoon(beam, h, 0.25)) {
        return { ...still, cancel: true };
      }

      if (this.aimed >= p.minAim && covers(lane, at) && !willBonk) {
        return steer(lead(ahead) + this.aimOffset);
      }

      // If the fish gets away from all of its reach, or we're stuck aiming at a wall, cancel: a miss would leave it slow.
      const maxAim = willBonk ? 0.35 : (h.kind.winds?.secs ?? 0) + (this.level === 1 ? 0.6 : this.level === 2 ? 0.35 : 0.2);
      if (this.aimed > maxAim || d > 175 || d < 30) return { ...still, cancel: true };

      if (willBonk) {
        return steer(clear(h, lead(ahead), 40), true, 0.65);
      }
      return steer(lead(ahead) + this.aimOffset, true, 0.75);
    }

    // Blinded, swim across the light to get out soonest.
    if (blind && beam !== null) return steer(clear(h, beam + Math.PI / 2, 40));

    // Anticipate the sweeping beam before starting an aim or swimming into it.
    const incomingBeam = p.avoidBeam > 0 && beam !== null && beamSoon(beam, h, p.avoidBeam);
    if (incomingBeam && beam !== null && h.stage === 'spent') {
      return steer(clear(h, beam + Math.PI / 2, 40));
    }

    // Get clear of a fish under the belly, then circle back.
    if (d < 42) return steer(clear(h, h.heading, 55));

    const fat = f.full >= 0.25 || mouth !== null;
    const lowAir = f.bubbles <= 0.35;
    const eager = fat || lowAir;

    // Gold guarding when slow after a miss or when the fish is actively moving toward the gold fish.
    const hasGold = gold !== null && shoals.has(gold) && h.fits(gold.x, gold.y);
    if (p.guardGold > 0 && hasGold && gold) {
      const fdGold = Math.hypot(gold.x - f.x, gold.y - f.y);
      const hdGold = Math.hypot(gold.x - h.x, gold.y - h.y);
      const approaching = (gold.x - f.x) * f.vx + (gold.y - f.y) * f.vy > 0;
      if ((h.stage === 'spent' && fdGold < 170 && d > 80) || (approaching && fdGold < 145 && d > 115 && !eager)) {
        // Hold position between fish and gold without getting close enough to scare gold off.
        const gAngle = Math.atan2(f.y - gold.y, f.x - gold.x);
        const standOff = Math.max(GOLD_SHIES + 14, Math.min(115, fdGold * 0.55));
        const gx = gold.x + Math.cos(gAngle) * standOff;
        const gy = gold.y + Math.sin(gAngle) * standOff;
        if (Math.hypot(gx - h.x, gy - h.y) > 22 && (hdGold > GOLD_SHIES - 4 || d < 120)) {
          const toGuard = Math.atan2(gy - h.y, gx - h.x);
          return steer(clear(h, toGuard, 34), false, hdGold < GOLD_SHIES + 10 ? 0.55 : 0.9);
        }
      }
    }

    const aim = lead(0.55);
    const maxDist = (f.speed < 25 ? 135 : 105) + p.strikeRange + (eager ? 16 * p.greedPatience : -6 * p.greedPatience);
    const maxTurn = 0.48 + (eager ? 0.1 * p.greedPatience : -0.04 * p.greedPatience);
    const canAim = h.stage === 'swim' && !incomingBeam && d < maxDist && Math.abs(turn(h.heading, aim)) < maxTurn;
    if (canAim) {
      this.aimOffset = (this.rand() * 2 - 1) * p.aimNoise;
      // Consider a feint to bait out a dash when the fish is healthy with spare bubbles.
      const shouldFeint = p.feintChance > 0 && !fat && f.bubbles >= 0.5 && f.speed > 15 && d >= 75 && d <= 150 &&
        this.feintCooldown <= 0 && !f.whizzing && this.rand() < p.feintChance;
      if (shouldFeint) {
        this.feinting = true;
        this.feintHold = 0.25 + this.rand() * 0.20;
      } else {
        this.feinting = false;
      }
      return steer(aim + this.aimOffset, true);
    }

    // If beam is sweeping into our nose while ready and closing in, skirt across it.
    if (incomingBeam && beam !== null) {
      const escape = clear(h, beam + Math.PI / 2, 40);
      const blend = Math.atan2(Math.sin(escape) + Math.sin(aim) * 0.4, Math.cos(escape) + Math.cos(aim) * 0.4);
      return steer(clear(h, blend, 32), false, 0.85);
    }

    return steer(clear(h, lead(Math.min(1.6, d / 120)), 32), false, d < 90 ? 0.32 : 1);
  }

  private feed(duel: Duel): Input {
    const { fish: f, hunter: h, shoals, gold, mouth, lane, beam, loose, target, left } = duel;
    const p = this.p;
    if (f.whizzing) return still;

    // Active warning/lunge dodge: choose the open side once so we never oscillate into the bite.
    if ((h.stage === 'warn' || h.bursting) && this.dodgeWait <= 0) {
      if (lane && !lane.preview && this.dodge === undefined && covers(lane, f)) {
        const { h: lh, across } = laneHeadingAt(lane, f.x, f.y);
        if (this.level === 1) {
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
        const linedUp = Math.abs(turn(f.heading, this.dodge)) < 1;
        let allowDash = linedUp && f.ready && !f.bursting && !mouth;
        // L2/L3 spit a held gold fish to dash clear if caught deep inside a lethal warning lane.
        if (linedUp && f.ready && !f.bursting && mouth && p.spitToLive && lane && !lane.preview) {
          const { across } = laneHeadingAt(lane, f.x, f.y);
          if (lane.k > 0.15 || Math.abs(across) < lane.wide * 0.7) allowDash = true;
        }
        return steer(this.dodge, allowDash);
      }
    }

    const hd = Math.hypot(h.x - f.x, h.y - f.y);
    // It can always lunge, but for a while after a miss and with its wits knocked out.
    const hunterThreat = h.stage !== 'spent' && !h.wall;
    const danger = hunterThreat && hd < 110;
    const lateUrgent = p.clockAggression && (left < 12 || (target !== null && left < 22 && duel.eaten <= target));

    // Turn-2 instant win bank: if our loose fish already push us past the target, kite safely to settle!
    const winningBank = this.level >= 2 && target !== null && duel.eaten > target && loose > 0;
    // Don't bail out on a gold fish sitting right within reach unless already carrying enough to win.
    const goldNear = gold !== null && shoals.has(gold) && Math.hypot(gold.x - f.x, gold.y - f.y) < 70 && hd > 85;
    // Risk-aware banking: when carrying a lot of loose fish with the hunter nearby, let it settle.
    const wantBank = winningBank || (
      !lateUrgent && !goldNear && loose >= p.bankThreshold && hunterThreat && hd < p.bankThreatDist && left > 4
    );

    if (mouth || wantBank || (danger && f.full >= 0.3)) {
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
      const panicDash = !mouth && f.ready && !f.bursting && hd < 70 && (h.stage === 'aim' || !p.reserveBubble || f.bubbles >= 0.5);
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
    const reserve = p.reserveBubble && hunterThreat ? (this.level === 3 ? 0.55 : 0.5) : 0;
    const minBubble = Math.max(0.7, reserve);
    const freeSprint = !hunterThreat;
    const dash = d > (freeSprint ? 96 : 105) && (freeSprint ? f.bubbles > p.freeSprintBubble : f.bubbles > minBubble) && Math.abs(turn(f.heading, angle)) < .25;
    const steered = p.snapWay > 0 ? Math.round(angle / p.snapWay) * p.snapWay : angle;
    return steer(clear(f, steered, 30), dash);
  }
}
