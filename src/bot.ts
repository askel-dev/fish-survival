import type { Duel } from './duel';
import { clamp } from './grid';
import { covers } from './lane';
import type { Steering } from './player';
import type { Fish } from './shoal';
import { lightAt } from './sweep';
import type { Swimmer } from './swimmer';

/** Seconds between looks at the reef. Hold the stick and button between decisions. */
const REACT = { hunter: .14, fish: .4 };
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

/** One turn with a virtual stick. It only sees the animals and the same attack outline a player sees. */
export class Bot {
  private wait = 0;
  private input = still;
  private meal?: Fish;
  private aimed = 0;
  private dodge?: number;

  /** After a pause let go of the button before trying to aim again. */
  release(): void {
    this.input = still;
    this.wait = REACT.hunter;
    this.aimed = 0;
  }

  steer(dt: number, duel: Duel, side: 'hunter' | 'fish'): Input {
    if ((this.wait -= dt) <= 0) {
      this.wait += REACT[side];
      this.input = side === 'hunter' ? this.hunt(duel) : this.feed(duel);
    }
    return this.input;
  }

  private hunt({ fish: f, hunter: h, lane, beam, blind }: Duel): Input {
    const x = f.x - h.x, y = f.y - h.y, d = Math.hypot(x, y);
    const lead = (seconds: number) => Math.atan2(y + f.vy * seconds, x + f.vx * seconds);
    if (h.bursting || h.wall) return still;
    // Once committed it can only curl its lunge: towards where the fish will be.
    if (h.stage === 'warn') return steer(lead(.4));
    if (h.stage === 'aim' && lane) {
      this.aimed += REACT.hunter;
      const ahead = h.kind.warns + Math.max(0, d - 45) / h.kind.burst.speed;
      const at = { x: f.x + f.vx * ahead, y: f.y + f.vy * ahead };
      if (this.aimed >= .28 && covers(lane, at)) return steer(lead(ahead));
      // If the fish turns away, give chase and save the bubble.
      if (this.aimed > 1.25 || d > 175 || d < 30) return { ...still, cancel: true };
      return steer(lead(ahead), true, .75);
    }
    this.aimed = 0;
    // Blinded, it swims against the light, across it, so that it is out of it soonest.
    if (blind && beam !== null) return steer(clear(h, beam + Math.PI / 2, 40));
    // Get clear of a fish under the belly, then circle back. Hold off a little while recharging.
    if (d < 42) return steer(clear(h, h.heading, 55));
    const aim = lead(.55);
    if (h.ready && h.stage === 'swim' && d < (f.speed < 25 ? 135 : 105) && Math.abs(turn(h.heading, aim)) < .48) return steer(aim, true);
    return steer(clear(h, lead(Math.min(1.6, d / 120)), 32), false, d < 90 ? .32 : 1);
  }

  private feed({ fish: f, hunter: h, shoals, gold, mouth, lane, beam }: Duel): Input {
    if (f.whizzing) return still;
    // Choose the open side of a lunge once, so a moving outline won't turn the fish back into it.
    if (h.stage !== 'warn' && !h.bursting) this.dodge = undefined;
    if (lane && !lane.preview && this.dodge === undefined && covers(lane, f)) {
      const across = Math.sin(f.heading - h.heading) < 0 ? -1 : 1;
      this.dodge = clear(f, h.heading + across * Math.PI / 2, 60);
    }
    if (this.dodge !== undefined) {
      const linedUp = Math.abs(turn(f.heading, this.dodge)) < 1;
      return steer(this.dodge, linedUp && f.ready && !f.bursting && !mouth);
    }

    const danger = h.ready && !h.wall && Math.hypot(h.x - f.x, h.y - f.y) < 110;
    if (mouth || (danger && f.full >= .3)) return steer(clear(f, Math.atan2(f.y - h.y, f.x - h.x), 52));

    // Prefer a school already ahead, especially gold. Stick to a moving target through a turn.
    let best = Infinity, meal: Fish | undefined;
    for (const school of shoals.schools) for (const prey of school.fish) {
      if (prey.above.len >= f.length) continue;
      const dx = prey.x - f.x, dy = prey.y - f.y, d = Math.hypot(dx, dy);
      const angle = Math.abs(turn(f.heading, Math.atan2(dy, dx)));
      const risk = danger && Math.hypot(prey.x - h.x, prey.y - h.y) < 85 ? 70 : 0;
      const cost = d + 22 * angle + risk - (prey === gold ? 50 : 0) - (prey === this.meal ? 20 : 0) - (beam !== null && lightAt(beam, prey.x, prey.y) > 0 ? GLITTERS : 0);
      if (cost < best && f.fits(prey.x, prey.y)) { best = cost; meal = prey; }
    }
    this.meal = meal;
    if (!meal) return steer(clear(f, f.heading, 50));
    const dx = meal.x - f.x, dy = meal.y - f.y, d = Math.hypot(dx, dy);
    const ahead = meal.v * clamp((d - 9) / 90, 0, .3);
    const angle = Math.atan2(dy + Math.sin(meal.h) * ahead, dx + Math.cos(meal.h) * ahead);
    const dash = d > 105 && f.bubbles > .7 && Math.abs(turn(f.heading, angle)) < .25;
    // Swim between schools in the eight keyboard directions. Leave room to miss a meal.
    const step = Math.PI / 4;
    return steer(clear(f, Math.round(angle / step) * step, 30), dash);
  }
}
