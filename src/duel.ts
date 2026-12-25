import { flightOf } from './balloon';
import { bites } from './hunt';
import { covers, laneOf, placeIn, pull, type Lane } from './lane';
import { GULP as SWALLOWS, LADEN } from './mouthful';
import type { DuelSnap, MatchSnap } from './net/protocol';
import type { Steering } from './player';
import { Prize, WORTH } from './prize';
import { Shoals, type Fish } from './shoal';
import type { Arena } from './spots';
import { Sweep } from './sweep';
import { KINDS, Swimmer } from './swimmer';

/** The still view of the home reef a turn is played in, unless the page asks for one of its own size about the same middle. */
export const ARENA = { x0: 900, y0: 1000, x1: 1500, y1: 1330 } as const;
/** Seconds from the start of a turn to dusk. */
export const TURN = 60;
/** Seconds without an answer to a bite: two fish can't go down in one gulp. */
const GULP = .08;
/** Seconds it can't take what it has just let go of. */
const LETS = .5;
/** Seconds a patch of water stays empty after its last fish is eaten, before a new school swims in. */
const BARREN = 4;
/** This many ordinary fish caught close together clear that water for the rest of the turn. */
const LIMIT = 5, RADIUS = 95;
/** Seconds the hunter chews after a bite, as slow as after a miss. */
const CHEWS = 1.2;
/** How near the hunter has to be to come to the fish's depth. */
const NEAR = 140;
/** How far off small fish jump when it hits a wall. */
const STARTLES = 46;
/** Seconds its head has to be out of the lighthouse's light before that dazzles it anew. */
const DAZZLES = 1;
/** Steps the sea runs before a turn, so the schools are there when it opens. */
const SETTLE = 90;

export type DuelEvent =
  | { kind: 'eat'; x: number; y: number; size: number }
  /** The gold fish swims in; the fish has it in its jaws; it has gone down and counts for `n`; or it was let go of. */
  | { kind: 'gold' | 'spit'; x: number; y: number }
  | { kind: 'mouthful'; x: number; y: number; size: number }
  | { kind: 'gulp'; x: number; y: number; n: number }
  /** `tired`: pressed with no bubble left. */
  | { kind: 'dash' | 'tired'; who: 'fish' | 'hunter'; x: number; y: number }
  /** It ran into a wall, `k` how hard and `side` on which side. */
  | { kind: 'bump'; who: 'fish' | 'hunter'; x: number; y: number; k: number; side: number }
  /** It slid along a wall a bit. */
  | { kind: 'scrape'; who: 'fish' | 'hunter'; x: number; y: number; side: number }
  /** Its button did nothing, and now it does. */
  | { kind: 'air'; who: 'fish' | 'hunter'; x: number; y: number }
  /** The lunge it aims is wound up all the way, the jaws open, the lunge begins, the lunge ends without a bite. */
  | { kind: 'wound' | 'warn' | 'lunge' | 'miss'; x: number; y: number }
  /** The lunge hits the shore or the glass. The wall in swimmer.ts records where. */
  | { kind: 'bonk'; x: number; y: number; glass: boolean }
  | { kind: 'twitch'; x: number; y: number }
  /** The lighthouse's light is in the hammerhead's eyes: it has just come there, and may have `broke` its aim, or its button was pressed in vain. */
  | { kind: 'dazzled'; x: number; y: number; broke: boolean }
  /** Outside a turn the hunter's button only has its jaws snap. */
  | { kind: 'snap'; x: number; y: number }
  /** The jaws shut on the fish. */
  | { kind: 'bitten'; x: number; y: number }
  /** Everything loose in its belly is out again, off to all sides, and counts no more. `out` has a spot for each that counted, so a gold fish has several. */
  | { kind: 'spilt'; x: number; y: number; out: readonly { x: number; y: number }[] }
  /** It has not eaten for a while, and the `n` in its belly have gone down: nothing takes those from it now. */
  | { kind: 'settled'; x: number; y: number; n: number }
  /** How a turn ends. `won`: the second fish has beaten the first one's count. */
  | { kind: 'caught' } | { kind: 'dusk' } | { kind: 'won' };
/** Nothing ends a turn by `caught` since a bite only empties the fish. It is left for what still draws that (round.ts, two.ts). */
export type Ending = 'caught' | 'dusk' | 'won';

/** One turn: the fish eats what it can until dusk, or until it has won. What it ate is safe once it has gone down. Until then a bite shakes out all of it. */
export class Duel {
  fish!: Swimmer;
  hunter!: Swimmer;
  lane: Lane | null = null;
  /** How hard the water draws the fish in, 0 to 1. */
  drawn = 0;
  /** Where the lighthouse's light points, if it goes round here, and whether the hammerhead has it in its eyes. */
  beam: number | null = null;
  blind = false;
  /** Seconds since it last had, and whether its button was down in the last step. */
  private seeing = Infinity; private pressed = false;
  private readonly sweep: Sweep | null;
  readonly shoals = new Shoals(BARREN);
  private happened: DuelEvent[] = [];
  private count = 0;
  private elapsed = 0;
  private ended: '' | Ending = '';
  private lastBite = -1;
  /** What is in the fish's belly, the first it ate first. */
  private pile: Fish[] = [];
  /** Catches that haven't yet cleared a spot. While out of the sea they keep their bite positions. */
  private readonly catches = new Set<Fish>();
  private readonly prize: Prize;
  private remoteGold: Fish | null | undefined = undefined;
  /** The gold fish while it is in the jaws, and the seconds until it is down. It doesn't count before that. */
  private held: { readonly fish: Fish; left: number } | null = null;
  /** Whether a bitten fish goes off without the loops, for whoever wants less motion. */
  tame = false;
  /** The sea's own clock, which starts before the turn does. */
  private t = 0;

  /** The same `seed` gives both turns of a match the same sea to start from. One more than `mark` wins. */
  constructor(seed = 31, private readonly arena: Arena = ARENA, private readonly mark = Infinity) {
    this.place();
    this.sweep = arena.sweep ? new Sweep(this.shoals) : null;
    this.beam = this.sweep?.angle ?? null;
    this.prize = new Prize(this.shoals, arena, seed, (x, y) => this.hunter.fits(x, y) && !this.shoals.depleted(x, y));
    this.shoals.reseed(seed);
    for (let i = 0; i < SETTLE; i++) this.sea(1 / 60);
  }

  /** Both where a turn opens and as they are then. */
  private place(): void {
    const { arena, arena: { x0, y0, x1, y1, starts } } = this;
    // Far enough apart that both have time to look round first, though the hunter can lunge at once.
    const { fish, hunter } = starts ?? { fish: { x: x1 - 110, y: y0 + 95, heading: Math.PI }, hunter: { x: x0 + 45, y: y1 - 45, heading: 0 } };
    this.fish = new Swimmer(KINDS.orange, arena, fish.x, fish.y, fish.heading);
    this.lane = null;
    this.hunter = new Swimmer(KINDS.hammerhead, arena, hunter.x, hunter.y, hunter.heading);
  }

  /** What happened in the last tick only. */
  get events(): readonly DuelEvent[] { return this.happened; }
  get eaten(): number { return this.count; }
  /** What the fish has to beat on the second turn, or null on the first. */
  get target(): number | null { return Number.isFinite(this.mark) ? this.mark : null; }
  /** Seconds left before dusk. */
  get left(): number { return Math.max(0, TURN - this.elapsed); }
  get over(): '' | Ending { return this.ended; }
  /** What is in its belly, for whoever draws it. */
  get meals(): readonly Fish[] { return this.pile; }
  /** How many of them a bite would take. */
  get loose(): number { return this.pile.reduce((n, f) => n + this.worth(f), 0); }
  /** The gold fish there is, wherever it is. */
  get gold(): Fish | null { return this.remoteGold !== undefined ? this.remoteGold : this.prize.fish; }
  get mouth(): { readonly fish: Fish; readonly left: number } | null { return this.held; }
  private worth(f: Fish): number { return f === this.gold ? WORTH : 1; }
  /** The fish is where the lunge would go, let go of now or just before. */
  get sighted(): boolean { return !!this.lane && covers(this.lane, this.fish); }

  cancelAim(): void {
    this.hunter.cancelAim();
    if (this.lane?.preview) this.lane = null;
  }

  tick(dt: number, fish: Steering, hunter: Steering): void {
    this.happened = [];
    if (this.ended) return;
    this.elapsed += dt;
    if (this.sweep) hunter = this.dazzle(dt, this.sweep, hunter);
    const { fish: f, hunter: h } = this, could = { fish: f.ready, hunter: h.ready };
    this.move(dt, fish, hunter);
    this.pass(dt, this.left);
    this.settle();
    this.swallow(dt);
    this.eat();
    for (const who of ['fish', 'hunter'] as const) {
      const { x, y, ready, knock: { k, side, scrapes } } = this[who];
      if (k) this.happened.push({ kind: 'bump', who, x, y, k, side });
      if (scrapes) this.happened.push({ kind: 'scrape', who, x, y, side });
      if (ready && !could[who]) this.happened.push({ kind: 'air', who, x, y });
    }
    // Only what has gone down wins, so a bite can still turn it round. Nothing takes that away, not even a bite in the same moment.
    const won = this.count - this.loose > this.mark, bit = !won && !f.whizzing && (h.bursting || h.struck) && bites(h.x, h.y, h.heading, h.length, f.x, f.y, f.heading, f.length, f.girth);
    // What it got its jaws round first is a bite, however hard the wall behind it.
    if (h.struck && !bit) { const { x, y, glass } = h.wall!; this.happened.push({ kind: 'bonk', x, y, glass }); this.shoals.scare(x, y, STARTLES); }
    if (won) this.end('won');
    else if (bit) this.bite();
    else if (this.elapsed > TURN - 1e-6) { this.elapsed = TURN; this.end('dusk'); }
  }

  /**
   * The light goes on, and the little fish with it. In its eyes it breaks the hammerhead's aim, and what it had wound up is lost, and
   * its button does nothing until it can see again. One let go of runs its course. Gives what is left of its steering.
   */
  private dazzle(dt: number, sweep: Sweep, hunter: Steering): Steering {
    const { hunter: h } = this, pressed = hunter.fast && !this.pressed;
    this.pressed = hunter.fast;
    sweep.tick(dt, this.elapsed);
    this.beam = sweep.angle;
    // Knocked silly it has other things on its mind.
    this.blind = !h.wall && sweep.blinds(h);
    if (!this.blind) { this.seeing += dt; return hunter; }
    const broke = h.stage === 'aim', lunges = h.stage === 'warn' || h.bursting;
    if (broke) this.cancelAim();
    if (this.seeing > DAZZLES || (pressed && !lunges)) this.happened.push({ kind: 'dazzled', x: h.x, y: h.y, broke });
    this.seeing = 0;
    return { ...hunter, fast: false };
  }

  /** What it ate has gone down, and nothing takes that from it. */
  private settle(): void {
    const { fish: f, pile, loose: n } = this;
    if (!f.settled || !n) return;
    if (pile.some(meal => meal === this.prize.fish)) this.prize.gone();
    pile.length = 0;
    this.happened.push({ kind: 'settled', x: f.x, y: f.y, n });
  }
  /** The gold fish goes down in its own time, and only then counts. */
  private swallow(dt: number): void {
    const { held, fish: f } = this;
    if (!held || (held.left -= dt) > 1e-6) return;
    this.held = null;
    f.laden = 1;
    this.count += WORTH;
    this.pile.push(held.fish);
    f.fill(WORTH);
    this.lastBite = this.elapsed;
    this.happened.push({ kind: 'gulp', x: f.x, y: f.y, n: WORTH });
  }
  /** Out of the jaws again, the way it was going. */
  private letGo(): void {
    const { held, fish: f } = this;
    if (!held) return;
    const out = f.length * .45 + held.fish.above.len * .5, x = f.x + Math.cos(f.heading) * out, y = f.y + Math.sin(f.heading) * out, at = f.fits(x, y) ? { x, y } : { x: f.x, y: f.y };
    this.held = null;
    f.laden = 1;
    held.fish.deep = f.deep;
    this.shoals.release(held.fish, at.x, at.y, f.heading);
    this.lastBite = this.elapsed + LETS;
    this.happened.push({ kind: 'spit', ...at });
  }

  /** The turn goes on. */
  private bite(): void {
    this.happened.push({ kind: 'bitten', x: this.fish.x, y: this.fish.y });
    this.letGo();
    this.spill();
    this.hunter.chew(CHEWS);
  }
  /** All that is loose gets out of the fish's belly again, and no longer counts. */
  private spill(): void {
    const { fish: f, hunter: h, shoals, loose: lost } = this, loose = this.pile.splice(0), n = loose.length;
    if (!n) return;
    const out = loose.flatMap((meal, i) => {
      // All round, and back the way it came if there are few.
      const way = f.heading + Math.PI + (i - (n - 1) / 2) * Math.min(.9, Math.PI * 2 / n), x = f.x + Math.cos(way) * 10, y = f.y + Math.sin(way) * 10, at = f.fits(x, y) ? { x, y } : { x: f.x, y: f.y };
      this.catches.delete(meal);
      shoals.release(meal, at.x, at.y, way);
      return Array.from({ length: this.worth(meal) }, () => at);
    });
    this.count -= lost;
    f.emptied();
    f.letGo(flightOf(lost, f.x, f.y, { x: h.x + h.vx * .11, y: h.y + h.vy * .11 }, Math.round(this.elapsed * 60) + lost, (x, y) => f.fits(x, y), this.tame));
    this.happened.push({ kind: 'spilt', x: f.x, y: f.y, out });
  }

  /** Time outside the turn: the sea goes on, and each animal nudges the way its player steers. Nothing counts. */
  drift(dt: number, fish: Steering, hunter: Steering): void {
    this.happened = [];
    this.fish.drift(dt, fish);
    if (this.hunter.drift(dt, hunter)) this.happened.push({ kind: 'snap', x: this.hunter.x, y: this.hunter.y });
    this.lane = null;
    this.pass(dt, 0);
  }

  private end(how: Ending): void {
    this.ended = how;
    this.happened.push({ kind: how });
  }

  private move(dt: number, fish: Steering, hunter: Steering): void {
    const { fish: f, hunter: h, shoals } = this;
    const swam = f.tick(dt, fish), hunted = h.tick(dt, hunter);
    // It can't dash with its mouth full.
    if (swam === 'burst') this.letGo();
    if (swam === 'burst' || swam === 'tired') this.happened.push({ kind: swam === 'burst' ? 'dash' : 'tired', who: 'fish', x: f.x, y: f.y });
    if (hunted === 'tired') this.happened.push({ kind: 'tired', who: 'hunter', x: h.x, y: h.y });
    else if (hunted === 'twitch' || hunted === 'wound') this.happened.push({ kind: hunted, x: h.x, y: h.y });
    else if (hunted) this.happened.push({ kind: hunted === 'done' ? 'miss' : hunted === 'burst' ? 'lunge' : 'warn', x: h.x, y: h.y });
    this.lane = h.stage === 'aim' || h.stage === 'warn' ? laneOf(h, f.length, f.girth) : null;
    this.drawn = this.lane && !f.whizzing ? pull(dt, this.lane, f) : 0;
    f.dive(dt, this.held ? undefined : shoals.ahead(f)?.deep);
    // It comes to the fish's depth by itself, so that jaws which look to be on it are.
    h.dive(dt, Math.hypot(f.x - h.x, f.y - h.y) < NEAR ? f.deep : undefined);
    if (f.speed > 95) shoals.scare(f.x, f.y, 25);
    if (hunted === 'warn' && this.lane) {
      // What swims in the way of the lunge feels the pull too, and is off.
      const lane = this.lane;
      for (let a = 10; a < lane.long + 10; a += 24) { const { x, y } = placeIn(lane, a); shoals.scare(x, y, 18); }
    }
    if (h.bursting) shoals.scare(h.x, h.y, 40);
  }

  /** The schools swim on, and give way to both. `left`: seconds of the turn in which a gold fish may come. */
  private pass(dt: number, left: number): void {
    const { fish: f, hunter: h, shoals } = this;
    shoals.loom(f.x, f.y, f.length * .4 + f.girth);
    // Dazed, it scares nobody.
    if (h.dazed < 0) shoals.loom(h.x, h.y, 22, null, true);
    this.sea(dt);
    const came = this.prize.tick(dt, left, f, h);
    if (came) this.happened.push({ kind: 'gold', ...came });
  }

  private sea(dt: number): void {
    const { x0, y0, x1, y1 } = this.arena;
    this.t += dt;
    this.shoals.tick(dt, this.t, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, false);
  }

  private eat(): void {
    if (this.held || this.fish.whizzing || this.elapsed - this.lastBite < GULP) return;
    const meal = this.shoals.bite(this.fish.snout);
    if (!meal) return;
    if (meal === this.prize.fish) {
      this.held = { fish: meal, left: SWALLOWS };
      this.fish.laden = LADEN;
      // It is still eating, so what is in its belly waits.
      this.fish.fill(0);
      this.happened.push({ kind: 'mouthful', x: meal.x, y: meal.y, size: meal.above.len });
      return;
    }
    // What the light brings never runs out.
    if (!this.sweep?.lights(meal.x, meal.y)) this.overfish(meal);
    this.count++;
    this.pile.push(meal);
    this.fish.fill();
    this.lastBite = this.elapsed;
    this.happened.push({ kind: 'eat', x: meal.x, y: meal.y, size: meal.above.len });
  }

  private overfish(meal: Fish): void {
    if (this.shoals.depleted(meal.x, meal.y)) return;
    this.catches.add(meal);
    const nearby = [...this.catches].filter(f => Math.hypot(f.x - meal.x, f.y - meal.y) < RADIUS);
    if (nearby.length < LIMIT) return;
    let x = 0, y = 0;
    for (const f of nearby) { x += f.x; y += f.y; this.catches.delete(f); }
    this.shoals.deplete(x / nearby.length, y / nearby.length, RADIUS, this.fish.length);
  }

  captureState(includeShoals: boolean): DuelSnap {
    const snap: DuelSnap = {
      elapsed: this.elapsed,
      t: this.t,
      count: this.count,
      ended: this.ended,
      drawn: this.drawn,
      fish: this.fish.captureState(),
      hunter: this.hunter.captureState(),
      mealsIds: this.pile.map(f => f.id),
      goldId: this.gold?.id ?? null,
      mouth: this.held ? { id: this.held.fish.id, left: this.held.left } : null,
    };
    if (includeShoals) snap.shoals = this.shoals.captureShoals();
    return snap;
  }

  applyState(snap: DuelSnap, blend = 0.65, snapShoals = false): void {
    this.elapsed = snap.elapsed;
    this.t = snap.t;
    this.count = snap.count;
    this.ended = snap.ended;
    this.drawn = snap.drawn;
    this.fish.applyState(snap.fish, blend);
    this.hunter.applyState(snap.hunter, blend);
    this.lane = this.hunter.stage === 'aim' || this.hunter.stage === 'warn' ? laneOf(this.hunter, this.fish.length, this.fish.girth) : null;
    if (snap.shoals) this.shoals.applyShoals(snap.shoals, snapShoals);
    this.pile = [];
    for (const id of snap.mealsIds) {
      const f = this.shoals.fishById(id);
      if (f) this.pile.push(f);
    }
    this.remoteGold = snap.goldId !== null ? (this.shoals.fishById(snap.goldId) ?? null) : null;
    if (snap.mouth) {
      const mf = this.shoals.fishById(snap.mouth.id);
      this.held = mf ? { fish: mf, left: snap.mouth.left } : null;
    } else {
      this.held = null;
    }
  }

  stepRemote(dt: number): void {
    this.shoals.stepRemote(dt);
    for (const s of [this.fish, this.hunter]) {
      if (s.dazed >= 0 || s.wall || s.whizzing) continue;
      const nx = s.x + s.vx * dt * 0.5;
      const ny = s.y + s.vy * dt * 0.5;
      if (s.fits(nx, ny)) { s.x = nx; s.y = ny; }
      s.phase += dt * (s.kind.tail[0] + s.effort * s.kind.tail[1]) * 0.5;
    }
  }
}

/** One of the two players, whichever animal they are just now. */
export type Who = 0 | 1;
const other = (who: Who): Who => (who ? 0 : 1);
/** `n` matches won on end by `who`, which put an end to `ended` of the other's. */
export interface Run { readonly who: Who; readonly n: number; readonly ended: number }

/** Two turns, each player once the fish and once the hunter. Most eaten wins, and the second turn is over as soon as that is settled. */
export class Match {
  private current: Duel;
  private second = false;
  private readonly victories: [number, number] = [0, 0];
  get wins(): readonly [number, number] { return this.victories; }
  private streak: Run | null = null;
  /** Who is winning them on end. A draw changes nothing. */
  get run(): Run | null { return this.streak; }
  /** What the first fish ate, once its turn is over. */
  private set = 0;

  /** `first` is the fish in the first turn. */
  constructor(private first: Who = 0, private seed = 31, private arena: Arena = ARENA) { this.current = new Duel(seed, arena); }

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
  tick(dt: number, steering: readonly [Steering, Steering]): void {
    if (this.done) return;
    this.current.tick(dt, steering[this.fish], steering[this.hunter]);
    const winner = this.winner;
    if (winner === null || winner === 'draw') return;
    this.victories[winner]++;
    const was = this.streak;
    this.streak = was?.who === winner ? { who: winner, n: was.n + 1, ended: 0 } : { who: winner, n: 1, ended: was?.n ?? 0 };
  }

  /** After a turn: the sides swap, in the same sea. After a match: another, in another sea, at another place if one is given, and the other player is the fish first. */
  next(arena = this.arena): void {
    if (!this.current.over) return;
    if (this.second) { this.first = other(this.first); this.seed++; this.set = 0; this.arena = arena; }
    else this.set = this.current.eaten;
    this.second = !this.second;
    this.current = new Duel(this.seed, this.arena, this.mark ?? undefined);
  }

  captureState(includeShoals: boolean): MatchSnap {
    return {
      first: this.first,
      second: this.second,
      seed: this.seed,
      set: this.set,
      wins: [this.victories[0], this.victories[1]],
      streak: this.streak ? { ...this.streak } : null,
      duel: this.current.captureState(includeShoals),
    };
  }

  applyState(snap: MatchSnap, blend = 0.65, snapShoals = false): void {
    if (snap.second !== this.second || snap.seed !== this.seed || snap.first !== this.first) {
      this.current = new Duel(snap.seed, this.arena, snap.second ? snap.set : undefined);
      blend = 1;
      snapShoals = true;
    }
    this.first = snap.first;
    this.second = snap.second;
    this.seed = snap.seed;
    this.set = snap.set;
    this.victories[0] = snap.wins[0];
    this.victories[1] = snap.wins[1];
    this.streak = snap.streak ? { ...snap.streak } : null;
    this.current.applyState(snap.duel, blend, snapShoals);
  }
}
