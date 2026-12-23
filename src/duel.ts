import { bites } from './hunt';
import { laneOf, placeIn } from './lane';
import type { Steering } from './player';
import { Shoals } from './shoal';
import { KINDS, Swimmer, type Bounds } from './swimmer';

/** The still view of the home reef a turn is played in, unless the page asks for one of its own size about the same middle. */
export const ARENA = { x0: 900, y0: 1000, x1: 1500, y1: 1330 } as const;
/** Seconds from the start of a turn to dusk. */
export const TURN = 60;
/** Seconds without an answer to a bite: two fish can't go down in one gulp. */
const GULP = .08;
/** Seconds a patch of water stays empty after its last fish is eaten, before a new school swims in. */
const BARREN = 4;
/** Seconds into a turn before the hunter has its first bubble, so no turn is over as it begins. */
const OPENING = 10;
/** How near the hunter has to be to come to the fish's depth. */
const NEAR = 140;
/** Steps the sea runs before a turn, so the schools are there when it opens. */
const SETTLE = 90;

export type DuelEvent =
  | { kind: 'eat'; x: number; y: number; size: number }
  /** `tired`: pressed with no bubble left. */
  | { kind: 'dash' | 'tired'; who: 'fish' | 'hunter'; x: number; y: number }
  /** The jaws open, the lunge begins, the lunge ends without a bite. */
  | { kind: 'warn' | 'lunge' | 'miss'; x: number; y: number }
  /** How a turn ends. */
  | { kind: 'caught'; x: number; y: number } | { kind: 'dusk' };

/** One turn: the fish eats what it can until dusk, or until the hunter's jaws shut on it. */
export class Duel {
  readonly fish: Swimmer;
  readonly hunter: Swimmer;
  readonly shoals = new Shoals(BARREN);
  private happened: DuelEvent[] = [];
  private count = 0;
  private elapsed = 0;
  private ended: '' | 'caught' | 'dusk' = '';
  private lastBite = -1;
  /** The sea's own clock, which starts before the turn does. */
  private t = 0;

  /** The same `seed` gives both turns of a match the same sea to start from. */
  constructor(seed = 31, private readonly arena: Bounds = ARENA) {
    const { x0, y0, x1, y1 } = arena;
    // Far enough apart that both have time to look round first.
    this.fish = new Swimmer(KINDS.orange, arena, x1 - 110, y0 + 95, Math.PI);
    this.hunter = new Swimmer(KINDS.hammerhead, arena, x0 + 45, y1 - 45, 0, 1 - OPENING / KINDS.hammerhead.refill);
    this.shoals.reseed(seed);
    for (let i = 0; i < SETTLE; i++) this.sea(1 / 60);
  }

  /** What happened in the last tick only. */
  get events(): readonly DuelEvent[] { return this.happened; }
  get eaten(): number { return this.count; }
  /** Seconds left before dusk. */
  get left(): number { return Math.max(0, TURN - this.elapsed); }
  get over(): '' | 'caught' | 'dusk' { return this.ended; }

  tick(dt: number, fish: Steering, hunter: Steering): void {
    this.happened = [];
    if (this.ended) return;
    this.elapsed += dt;
    this.move(dt, fish, hunter);
    this.pass(dt);
    this.eat();
    const { fish: f, hunter: h } = this;
    if (h.bursting && bites(h.x, h.y, h.heading, h.length, f.x, f.y, f.heading, f.length)) this.end('caught');
    else if (this.elapsed > TURN - 1e-6) { this.elapsed = TURN; this.end('dusk'); }
  }

  /** Time outside the turn: the sea goes on, and each animal nudges the way its player steers. Nothing counts. */
  drift(dt: number, fish: Steering, hunter: Steering): void {
    this.happened = [];
    if (this.ended !== 'caught') this.fish.drift(dt, fish);
    this.hunter.drift(dt, hunter);
    this.pass(dt);
  }

  private end(how: 'caught' | 'dusk'): void {
    this.ended = how;
    this.happened.push(how === 'dusk' ? { kind: how } : { kind: how, x: this.fish.x, y: this.fish.y });
  }

  private move(dt: number, fish: Steering, hunter: Steering): void {
    const { fish: f, hunter: h, shoals } = this;
    const swam = f.tick(dt, fish), hunted = h.tick(dt, hunter);
    if (swam === 'burst' || swam === 'tired') this.happened.push({ kind: swam === 'burst' ? 'dash' : 'tired', who: 'fish', x: f.x, y: f.y });
    if (hunted === 'tired') this.happened.push({ kind: 'tired', who: 'hunter', x: h.x, y: h.y });
    else if (hunted) this.happened.push({ kind: hunted === 'done' ? 'miss' : hunted === 'burst' ? 'lunge' : 'warn', x: h.x, y: h.y });
    f.dive(dt, shoals.ahead(f)?.deep);
    // It comes to the fish's depth by itself, so that jaws which look to be on it are.
    h.dive(dt, Math.hypot(f.x - h.x, f.y - h.y) < NEAR ? f.deep : undefined);
    if (f.speed > 95) shoals.scare(f.x, f.y, 25);
    if (hunted === 'warn') {
      // What swims in the way of the lunge feels the pull too, and is off.
      const lane = laneOf(h, f.length);
      for (let a = 10; a < lane.long + 10; a += 24) { const { x, y } = placeIn(lane, a); shoals.scare(x, y, 18); }
    }
    if (h.bursting) shoals.scare(h.x, h.y, 40);
  }

  /** The schools swim on, and give way to both. */
  private pass(dt: number): void {
    const { fish: f, hunter: h, shoals } = this;
    shoals.loom(f.x, f.y, f.length * .4);
    shoals.loom(h.x, h.y, 22, null, true);
    this.sea(dt);
  }

  private sea(dt: number): void {
    const { x0, y0, x1, y1 } = this.arena;
    this.t += dt;
    this.shoals.tick(dt, this.t, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, false);
  }

  private eat(): void {
    if (this.elapsed - this.lastBite < GULP) return;
    const meal = this.shoals.bite(this.fish);
    if (!meal) return;
    this.count++;
    this.lastBite = this.elapsed;
    this.happened.push({ kind: 'eat', x: meal.x, y: meal.y, size: meal.above.len });
  }
}

/** One of the two players, whichever animal they are just now. */
export type Who = 0 | 1;
const other = (who: Who): Who => (who ? 0 : 1);

/** Two turns, each player once the fish and once the hunter. Most eaten wins. */
export class Match {
  private current: Duel;
  private second = false;
  /** What the first fish ate, once its turn is over. */
  private set = 0;

  /** `first` is the fish in the first turn. */
  constructor(private first: Who = 0, private seed = 31, private readonly arena: Bounds = ARENA) { this.current = new Duel(seed, arena); }

  get duel(): Duel { return this.current; }
  get turn(): 1 | 2 { return this.second ? 2 : 1; }
  get fish(): Who { return this.second ? other(this.first) : this.first; }
  get hunter(): Who { return other(this.fish); }
  /** What each player has eaten, this turn's so far included. */
  get counts(): readonly [number, number] {
    const now = this.current.eaten, [a, b] = this.second ? [this.set, now] : [now, 0];
    return this.first ? [b, a] : [a, b];
  }
  /** What the second fish has to beat. There is none in the first turn. */
  get mark(): number | null { return this.second ? this.set : null; }
  /** Both turns are over. */
  get done(): boolean { return this.second && this.current.over !== ''; }
  get winner(): Who | 'draw' | null {
    if (!this.done) return null;
    const [a, b] = this.counts;
    return a === b ? 'draw' : a > b ? 0 : 1;
  }

  /** `steering` is by player, not by animal: this knows who is which. */
  tick(dt: number, steering: readonly [Steering, Steering]): void { this.current.tick(dt, steering[this.fish], steering[this.hunter]); }

  /** After a turn: the sides swap, in the same sea. After a match: another, in another sea, and the other player is the fish first. */
  next(): void {
    if (!this.current.over) return;
    if (this.second) { this.first = other(this.first); this.seed++; this.set = 0; }
    else this.set = this.current.eaten;
    this.second = !this.second;
    this.current = new Duel(this.seed, this.arena);
  }
}
