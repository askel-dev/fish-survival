import { DAZED, HOLD, STICKS, adrift, spins, type Wall } from './bonk';
import { clamp, lerp, smooth } from './grid';
import { Goggle } from './goggle';
import { between, dice } from './kit';
import { SHARK } from './shark-above';
import { MAKES, Swims, bent, type Spot } from './swims';

/*
 * What the two animals on the title get up to. The orange fish is cheeky and scares easily; the hammerhead is vain, hungry and
 * not clever. They open the show together, and then go about their own business, with a little act out of the deck every few
 * seconds. An act only says where somebody wants to be, how fast, and what they look at: the bodies get there by themselves
 * (swims.ts), so one act flows into the next. How it all looks is in backdrop.ts. No page needed.
 */
/** One step of it. It always goes on by whole ones, so it is the same however fast the frames come. */
const STEP = 1 / 120;
/** Seconds: the fish comes in, the hammerhead after it, and when that is to hit the glass. The button comes with the bang, or by `PLAY` whatever happens. */
const ENTERS = .36, CHASES = .84, BANG = 1.6, PLAY = 1.95;
/** How long before the bang the fish slips away: in the opening, where it has to turn round first, and when it has been waiting for them. */
const HOOKS = .64, HOPS = .42;
/** How much faster it comes to its senses when somebody wants to play, and in the opening, with the U still to come. */
const HURRY = 4, BRISK = 1.15;

/** The page they are on, in art pixels: the name and what is in it, the button, and how big both are. */
export interface Room {
  readonly w: number; readonly h: number;
  readonly logo: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  /** Where the bite goes, and the hole of the big O. */
  readonly mouth: Spot; readonly hole: Spot;
  /** The middles of the letters, and half their size. */
  readonly letters: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[];
  readonly button: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  /** How many times its size the hammerhead is, how long the fish, and where its eyes are: so far ahead of its middle, and so far to either side. */
  readonly size: number; readonly long: number; readonly eye: { readonly ahead: number; readonly aside: number };
}
/** Where the joining screen has an animal. */
export interface Place extends Spot { readonly h: number }
export type Act = 'bonks' | 'peeks' | 'shows' | 'snaps' | 'nibbles' | 'rounds';
/** Something has just happened at (x, y). */
export interface Did { readonly what: 'bonk' | 'bite' | 'chew' | 'gulp' | 'dash' | 'snap' | 'bop' | 'fright' | 'wobble'; readonly x: number; readonly y: number; readonly wall?: Wall; readonly letter?: number }
type Play = Generator<void, void, void>;

/** One round of the deck. Bonks come most often, and the button is shown twice. */
const DECK: readonly Act[] = ['bonks', 'peeks', 'shows', 'snaps', 'bonks', 'nibbles', 'shows', 'rounds'];

/** What one of them has in mind while nobody tells it what to do. */
interface Idle { goal: Spot; next: Spot | null; wait: number; since: number; glance: number; at: (() => Spot) | null; blink: number; twice: boolean }

export class Antics {
  readonly fish = new Swims(MAKES.fish); readonly shark = new Swims(MAKES.shark);
  readonly eyes = new Goggle();
  /** The hammerhead's: where they look, how far they are shut, how wide open, and how much of them is out: none while it is out of its wits. */
  readonly look = { x: 0, y: 0, lid: .24, wide: 0, out: 1 };
  /** How far its jaws are open. */
  jaws = 0;
  /** It is up over the letters, for a bite. */
  leaps = false;
  bitten = false;
  /** Since it hit the glass, and where. */
  dazed = -1; wall: Wall | null = null;
  did: Did[] = [];
  /** Which act is on. */
  act: Act | 'opens' | null = null;
  /** Somebody else who swims by, for them to look at. */
  passes: () => Spot | null = () => null;
  t = 0;

  private room!: Room;
  private play: Play | null = null;
  private readonly roll: () => number;
  private deck: Act[] = [];
  private spare = 0;
  private lends = { fish: false, shark: false };
  private bang = Infinity; private open: boolean;
  /** What the act has them look at, and how that feels. */
  private sees: { fish: (() => Spot) | null; shark: (() => Spot) | null } = { fish: null, shark: null };
  private fear = 0; private lid = .24; private wide = 0; private gape = 0; private snappy = 14;
  private mind: { fish: Idle; shark: Idle };
  private hand = { x: 0, y: 0, vx: 0, vy: 0, still: 9 };
  private held: { fish: () => Place; shark: () => Place } | null = null; private since = 0;
  /** How they were a step ago, for a frame that comes between two. */
  private before: { fish: number[]; shark: number[] } = { fish: [], shark: [] };

  /** `opens`: with the chase, and not in the middle of an evening like any other. */
  constructor(opens: boolean, seed = 5) {
    this.open = opens; this.bitten = !opens; this.roll = dice(seed);
    const idle = (): Idle => ({ goal: { x: 0, y: 0 }, next: null, wait: 0, since: 9, glance: 0, at: null, blink: 1 + this.roll() * 3, twice: false });
    this.mind = { fish: idle(), shark: idle() };
  }

  /** The button may come. */
  get asks(): boolean { return !this.open || this.t >= Math.min(PLAY, this.bang + .12); }
  /** What it opens with is over. */
  get settled(): boolean { return !this.open; }
  /** Both on the ground they are told to hold. */
  get mooring(): boolean { return !!this.held; }

  fit(room: Room): void {
    const old = this.room;
    this.room = room;
    // On a page of another size they are where they were on this one.
    if (old) for (const s of [this.fish, this.shark]) { s.x *= room.w / old.w; s.y *= room.h / old.h; }
    if (old && this.wall) this.wall = { ...this.wall, x: this.wall.nx > 0 ? 0 : room.w, y: this.wall.y * room.h / old.h };
    if (!old) { this.settle(); if (!this.open) this.starts(this.idles()); else { this.fish.put(room.w * 2, room.h / 2, Math.PI); this.shark.put(room.w * 2, room.h / 2, Math.PI); this.starts(this.opens()); } }
    // Whatever was going on had its places on the old one.
    else if (old && this.play && (old.w !== room.w || old.h !== room.h) && !(this.open && this.bang === Infinity)) { const goes = this.open && !this.bitten; this.act = null; this.frees(); this.starts(goes ? this.resumes() : this.idles()); if (!goes) this.open = false; }
    this.keep();
  }
  /** Both at home, at once. */
  settle(): void {
    const { fish, shark } = this, a = this.nook, b = this.lair;
    fish.put(a.x, a.y, -.4); shark.put(b.x, b.y, b.h);
    this.frees(); this.keep();
  }
  /** Off to the places the joining screen has for them. */
  moor(at: { fish: () => Place; shark: () => Place }, atOnce = false): void {
    const first = !this.held;
    this.held = at; this.play = null; this.act = null; this.open = false;
    if (first) this.since = 0;
    this.sees = { fish: null, shark: null }; this.fear = 0; this.gape = 0; this.lid = .24; this.wide = 0; this.leaps = false; this.did = [];
    const pull = () => lerp(4.6, 14, smooth((this.since - .85) / .7));
    this.fish.coil = this.shark.coil = 0;
    this.fish.moor(at.fish, pull); this.shark.moor(at.shark, pull);
    if (atOnce) { this.wall = null; this.dazed = -1; this.jaws = 0; this.look.out = 1; for (const k of ['fish', 'shark'] as const) { const p = at[k](); this[k].put(p.x, p.y, p.h); } this.keep(); }
  }
  /** Back to the title, where the U has long been eaten. `calm`: at once, and they only drift. */
  home(calm = false): void {
    this.held = null; this.bitten = true; this.open = false; this.did = [];
    if (calm) { this.settle(); this.drifts(); } else { this.frees(); this.starts(this.idles()); }
  }
  /** For whoever would rather have it still: they hang about at home. */
  drifts(): void {
    this.play = null; this.act = null; this.held = null; this.open = false; this.bitten = true; this.wall = null; this.dazed = -1; this.jaws = this.gape = 0; this.leaps = false; this.look.out = 1; this.did = [];
    const sway = (at: () => Place, k: number) => () => { const { x, y, h } = at(), t = this.t; return { x: x + Math.sin(t * .45 + k) * 5, y: y + Math.sin(t * .6 + k * 2) * 4, h: h + Math.sin(t * .4 + k) * .1 }; };
    this.fish.moor(sway(() => ({ ...this.nook, h: -.4 }), 0), 2); this.shark.moor(sway(() => this.lair, 1.7), 2);
    this.lends = { fish: true, shark: true };
  }
  /** Somebody's hand is at (x, y). */
  point(x: number, y: number): void {
    const { hand } = this;
    if (hand.still < .3) { hand.vx += (x - hand.x) * 9; hand.vy += (y - hand.y) * 9; }
    hand.x = x; hand.y = y; hand.still = 0;
  }
  /** One of the acts, now. For looking at them. */
  perform(act: Act): void { this.frees(); this.open = false; this.bitten = true; this.starts(this.idles(act)); }

  tick(dt: number): void {
    this.spare += dt;
    while (this.spare > STEP - 1e-7) { this.spare -= STEP; this.keep(); this.step(); }
  }
  private keep(): void { for (const k of ['fish', 'shark'] as const) { const s = this[k]; this.before[k] = [s.x, s.y, s.h, s.beat, s.bend]; } }
  /** One of them as it is just now. */
  at(who: 'fish' | 'shark'): { x: number; y: number; h: number; beat: number; bend: number; stroke: number; speed: number } {
    const s = this[who], [x, y, h, beat, bend] = this.before[who], k = clamp(this.spare / STEP);
    return { x: lerp(x, s.x, k), y: lerp(y, s.y, k), h: h + bent(s.h - h) * k, beat: lerp(beat, s.beat, k), bend: lerp(bend, s.bend, k), stroke: s.stroke, speed: s.speed };
  }

  private step(): void {
    const { fish, shark, hand } = this;
    this.t += STEP; this.since += STEP; hand.still += STEP;
    const fades = Math.exp(-STEP * 9); hand.vx *= fades; hand.vy *= fades;
    this.play?.next();
    for (const k of ['fish', 'shark'] as const) if (!this.lends[k] && !this.held) this.roams(k);
    fish.tick(STEP);
    if (this.wall) this.reels(); else shark.tick(STEP);
    this.jaws += clamp(this.gape - this.jaws, -STEP * this.snappy, STEP * 5);
    this.watch();
  }

  /* ---------------------------------------------------------------- places */

  /** Beside the U, with its nose in it. */
  get lair(): Place {
    const { mouth, size, w, h } = this.room, way = w / h > 1.3 ? -2.2 : -1.95, L = SHARK.long * size;
    return { x: mouth.x + 9 * size - Math.cos(way) * L, y: mouth.y + 13 * size - Math.sin(way) * L * SHARK.squash, h: way };
  }
  get nook(): Spot {
    const { w, h, logo, long } = this.room, broad = w / h > .95;
    return { x: broad ? Math.max(long * .62, logo.x + logo.w * .06) : w * .24, y: broad ? h * .7 : logo.y + logo.h + (h - logo.y - logo.h) * .33 };
  }
  /** The free water between the name and the button. */
  private get band(): number { const { logo, button, size } = this.room, top = logo.y + logo.h; return Math.min((top + button.y - button.h) / 2, top + 50 * size); }
  /** How big the page is, next to that of a window like most: they go as fast as that asks for. */
  private get much(): number { return clamp(this.room.w / 411, .55, 1.2); }
  private nose(more = 0): Spot { const { x, y, h } = this.shark, L = SHARK.long * this.room.size + more; return { x: x + Math.cos(h) * L, y: y + Math.sin(h) * L * SHARK.squash }; }
  /** Where the fish has to be for one of its eyes to be at a spot. */
  private eyed(to: Spot, side = 1): Spot {
    const { ahead: a, aside } = this.room.eye, { h } = this.fish, b = side * aside;
    return { x: to.x - Math.cos(h) * a + Math.sin(h) * b, y: to.y - Math.sin(h) * a - Math.cos(h) * b };
  }
  /** Open water: clear of the name, the button and the edges. */
  private clear({ x, y }: Spot, by: number): boolean {
    const { w, h, logo, button } = this.room;
    return x > by * .8 && x < w - by * .5 && y > by * .7 && y < h - by * .5
      && !(x > logo.x - by && x < logo.x + logo.w + by && y > logo.y - by && y < logo.y + logo.h + by)
      && !(x > button.x - button.w - by && x < button.x + button.w + by && y > button.y - button.h - by && y < button.y + button.h + by);
  }

  /* ---------------------------------------------------------------- on their own */

  private starts(play: Play): void { this.play = play; }
  /** Both are their own masters again. */
  private frees(who: 'both' | 'fish' | 'shark' = 'both'): void {
    for (const k of ['fish', 'shark'] as const) if (who === 'both' || who === k) { this.lends[k] = false; this.sees[k] = null; this.mind[k].since = 9; this.mind[k].next = null; this[k].coil = 0; }
    if (who !== 'fish') { this.gape = 0; this.leaps = false; this.lid = .24; this.wide = 0; this.snappy = 14; }
    if (who !== 'shark') this.fear = 0;
  }
  private takes(...who: ('fish' | 'shark')[]): void { for (const k of who) this.lends[k] = true; }

  /** It looks at where it will go next, and then goes, by fits and starts, round its own side of the page. */
  private roams(who: 'fish' | 'shark'): void {
    const s = this[who], m = this.mind[who], { roll, room: { w, h, long, size }, hand } = this, small = who === 'fish', other = small ? this.shark : this.fish, wide = small ? long * .42 : 20 * size;
    m.since += STEP; m.wait -= STEP;
    if (!m.next && (s.far(m.goal) < (small ? 26 : 34) || m.since > (small ? 3.2 : 4.6))) {
      let best = this.nook as Spot, much = -Infinity;
      for (let i = 0; i < 14; i++) {
        const p = small ? { x: w * between(roll, .04, .4), y: h * between(roll, .1, .94) } : { x: w * between(roll, .6, 1), y: h * between(roll, .14, .96) }, far = s.far(p);
        // Not too near, rather ahead than behind, and the fish nowhere near the jaws.
        const good = (this.clear(p, wide) ? 0 : -300) - Math.abs(far - (small ? 90 : 110)) - Math.abs(bent(s.toward(p) - s.h)) * 26 - (small ? Math.max(0, 110 - Math.hypot(p.x - other.x, p.y - other.y)) * 2 : 0);
        if (good > much) { much = good; best = p; }
      }
      m.next = best; m.wait = between(roll, .12, .3); m.at = () => best; m.glance = between(roll, .5, .9);
    }
    if (m.next && m.wait <= 0) { m.goal = m.next; m.next = null; m.since = 0; }
    // Curious, the fish comes a little closer to a hand that moves. One that rushes at it is another matter.
    const near = Math.hypot(hand.x - s.x, hand.y - s.y), wooed = small && hand.still < 1.6 && near > long * .8 ? .3 : 0, rush = Math.hypot(hand.vx, hand.vy);
    if (small && hand.still < .05 && near < long * 1.5 && rush > 150 && (hand.vx * (s.x - hand.x) + hand.vy * (s.y - hand.y)) / (rush * near || 1) > .5 && m.since > .7) { this.jumps('fish', { ...hand }); m.goal = { x: clamp(s.x + (s.x - hand.x) * 2.5, long * .6, w - long * .6), y: clamp(s.y + (s.y - hand.y) * 2.5, long * .5, h - long * .5) }; m.next = null; m.since = 0; return; }
    if (this.jolt[who] > 0) return;
    const goal = { x: lerp(m.goal.x, hand.x, wooed), y: lerp(m.goal.y, hand.y, wooed) }, kick = .5 + .5 * Math.sin(this.t * (small ? 2.9 : 1.15) + Math.sin(this.t * .7) * 1.4), scared = small ? smooth(1.3 - s.far(other) / (long * 1.5)) : 0, lost = s.x < 0 || s.y < 0 || s.x > w || s.y > h ? 110 : 0;
    s.go(goal, (lost + (small ? lerp(20, 62, kick ** 2) + scared * 50 : lerp(24, 50, kick))) * this.much, { through: true, agile: small ? (lost ? 7 : 3.4) : 1.7 });
  }
  /** Seconds left of a jump: nothing else counts meanwhile. */
  private jolt = { fish: 0, shark: 0 };
  /** Startled, it is off away from there, but not out of the picture. */
  private jumps(who: 'fish' | 'shark', from: Spot, hard = 1): void {
    const s = this[who], { w, h } = this.room, far = (who === 'fish' ? 130 : 70) * hard * this.much, inside = (at: number, by: number, most: number): number => (at + by * far > most ? -Math.abs(by) : at + by * far < 0 ? Math.abs(by) : by);
    const flees = Math.atan2(s.y - from.y, s.x - from.x), away = Math.atan2(inside(s.y, Math.sin(flees), h), inside(s.x, Math.cos(flees), w)), way = s.h + clamp(bent(away - s.h), -1.9, 1.9);
    this.jolt[who] = .3; s.thrill = .5;
    s.drive((who === 'fish' ? 330 : 170) * hard * this.much, () => way, { agile: 13, grip: 13 });
    this.did.push({ what: 'fright', x: s.x, y: s.y });
  }

  private readonly awake = { fish: 0, shark: 0 };
  /** Eyes go first, and bodies after them. */
  private watch(): void {
    const { fish, shark, eyes, look, hand, roll } = this, k = 1 - Math.exp(-STEP * 13), asks = hand.still < 1.6;
    for (const who of ['fish', 'shark'] as const) {
      const m = this.mind[who], other = who === 'fish' ? shark : fish;
      this.jolt[who] = Math.max(0, this.jolt[who] - STEP);
      m.glance -= STEP; m.blink -= STEP; this.awake[who] -= STEP;
      if (m.glance <= 0) {
        const p = roll();
        m.at = p < .42 ? () => other : p < .66 ? () => this.passes() ?? other : null; m.glance = between(roll, .5, 1.8);
      }
      // Blinks come when they come, and now and then two at once.
      if (m.blink <= 0) { this.awake[who] = .1; m.twice = !m.twice && roll() < .28; m.blink = m.twice ? .24 : between(roll, 1.4, 5.2); }
    }
    const at = (who: 'fish' | 'shark'): Spot | null => this.held ? null : this.sees[who]?.() ?? (asks ? hand : this.mind[who].at?.() ?? null);
    const seen = at('fish'), scares = this.sees.fish || this.held ? this.fear : Math.max(this.fear, .75 * smooth(1.5 - fish.far(shark) / (this.room.long * 1.3)) * (this.wall ? .3 : 1));
    // What it is afraid of it sees first of all.
    eyes.tick(STEP, { x: fish.x, y: fish.y, heading: fish.h }, scares > .25 ? { threat: this.fear && seen ? seen : shark, fear: scares } : seen ? { food: seen } : {});
    if (this.awake.fish > 0 && scares < .5 && eyes.joy <= 0) eyes.lid = 1;
    if (this.wall) { look.out = 0; look.x = look.y = 0; return; }
    look.out = Math.min(1, look.out + STEP * 5);
    const to = at('shark'), nose = this.nose(-6), d = to ? Math.hypot(to.x - nose.x, to.y - nose.y) || 1 : 1, wander = shark.h + Math.sin(this.t * .8) * .8;
    look.x = lerp(look.x, this.held ? .8 : to ? (to.x - nose.x) / d : Math.cos(wander) * .7, k); look.y = lerp(look.y, this.held ? 0 : to ? (to.y - nose.y) / d : Math.sin(wander) * .7, k);
    const keen = !this.lends.shark && asks;
    look.wide = lerp(look.wide, keen ? .5 : this.wide, k); look.lid = this.awake.shark > 0 && this.wide < .5 ? 1 : lerp(look.lid, keen ? .08 : this.lid, k);
    // A hand looks good enough to eat.
    if (!this.lends.shark && !this.held) this.gape = keen ? .1 + .05 * Math.sin(this.t * 9) : 0;
  }

  /** Out of its wits: it hangs on the glass, and then drifts off it and slowly round, as in a match (bonk.ts). */
  private reels(): void {
    const { shark, room: { size } } = this, wall = this.wall!, was = this.dazed, fast = this.held ? HURRY : this.open ? BRISK : 1;
    const age = this.dazed = was + STEP * fast;
    shark.vx = shark.vy = shark.turn = 0;
    if (this.held) { if (age > HOLD + STICKS) shark.tick(STEP); }
    else { shark.vx = wall.nx * adrift(age) * size; shark.vy = wall.ny * adrift(age) * size; shark.x += shark.vx * STEP; shark.y += shark.vy * STEP; shark.h = bent(shark.h + wall.turn * spins(age) * STEP); }
    // It wakes just as limp as it hung there: see `draw` in dazed.ts.
    shark.beat = this.t * 2; shark.stroke = 5 / 9; shark.bend = Math.sin(this.t * 2.4) * .3;
    if (age >= DAZED) { this.wall = null; this.dazed = -1; }
  }
  /** Whether its nose has met the glass on that side. */
  private hits(side: -1 | 1): boolean {
    const { shark, room: { w } } = this, nose = this.nose(), left = side < 0;
    if (left ? nose.x > 0 : nose.x < w) return false;
    const c = Math.cos(shark.h), gap = ((left ? 0 : w) - shark.x) / c, wall: Wall = { x: left ? 0 : w, y: shark.y + Math.sin(shark.h) * gap * SHARK.squash, nx: left ? 1 : -1, ny: 0, h: shark.h, glass: true, turn: left ? -1 : 1 };
    this.wall = wall; this.dazed = 0; this.jaws = this.gape = 0; this.leaps = false; shark.coil = 0; shark.vx = shark.vy = shark.turn = 0; shark.rest();
    this.did.push({ what: 'bonk', x: wall.x, y: wall.y, wall });
    return true;
  }

  /* ---------------------------------------------------------------- the acts */

  private *wait(secs: number): Play { for (let t = secs; t > STEP / 2; t -= STEP) yield; }
  private *until(is: () => boolean, most: number): Play { for (let t = 0; t < most && !is(); t += STEP) yield; }

  /** The fish flees across the page, the hammerhead right behind it, and only one of them can turn. Then that one eats the U instead. */
  private *opens(): Play {
    const { fish, shark } = this;
    this.act = 'opens'; this.takes('fish', 'shark');
    yield* this.until(() => this.t >= ENTERS, 9);
    const { w, long, size, logo } = this.room, y = this.band, hook = logo.x + logo.w * .1, flees = (w + long * .5 - hook) / (BANG - HOOKS - ENTERS);
    fish.put(w + long * .5, y - 5, Math.PI, flees); this.fear = 1; this.sees.fish = () => shark; fish.thrill = 1;
    fish.drive(flees, () => Math.atan2(y - fish.y, -60) + Math.sin(this.t * 15) * .3, { agile: 9, grip: 12 });
    this.did.push({ what: 'dash', x: w, y });
    yield* this.until(() => this.t >= CHASES, 9);
    const from = w + 34 * size, comes = (from - SHARK.long * size) / (BANG - CHASES);
    shark.put(from, y + 1, Math.PI, comes); this.sees.shark = () => fish; this.wide = 1; this.lid = 0;
    yield* this.charge(-1, comes, y, .8, () => { this.ducks(); }, HOOKS);
    this.bang = Math.min(this.bang, this.t);
    // Behind the letters it finds the O to look out of.
    yield* this.wait(.12);
    yield* this.gloats();
    yield* this.resumes();
  }
  private *resumes(): Play {
    this.act = 'opens'; this.takes('fish', 'shark');
    yield* this.until(() => !this.wall, 3);
    this.fear = .5;
    yield* this.shy();
    yield* this.eats();
    this.open = false; this.act = null; this.frees();
    yield* this.idles();
  }
  /** Off round the back of the name. */
  private ducks(): void { const { logo } = this.room; this.fish.go({ x: logo.x + logo.w * .4, y: logo.y + logo.h * .5 }, 460 * this.much, { through: true, agile: 17, grip: 12 }); }
  /** One of its eyes in the hole of the O, first big with fright and then shut for joy. */
  private *gloats(): Play {
    const { fish, eyes, shark } = this;
    fish.go(() => this.eyed(this.room.hole), 260 * this.much, { face: .12, agile: 9, grip: 7, room: 44 });
    this.sees.fish = () => this.wall ? this.nose() : shark; this.fear = .8;
    yield* this.until(() => fish.far(this.eyed(this.room.hole)) < 4 && fish.speed < 25, .9);
    yield* this.wait(.25);
    this.fear = 0; yield* this.wait(.15);
    const secs = Math.max(.5, (DAZED - this.dazed) / BRISK - .1);
    eyes.glad(secs); fish.thrill = secs * .5;
    yield* this.until(() => !this.wall, 3);
  }
  /** Straight at the glass on one side, whatever was in between. `ducks` is what that does when it is nearly there. */
  private *charge(side: -1 | 1, pace: number, y: number, gape: number, ducks: () => void, hops = HOPS): Play {
    const { shark, fish } = this;
    this.gape = gape; let off = false;
    this.did.push({ what: 'dash', x: shark.x, y: shark.y });
    shark.coil = 0; shark.drive(pace, () => Math.atan2(y - shark.y, side * 70), { agile: 6, grip: 9 });
    for (let t = 0; t < 2.5; t += STEP) {
      const nose = this.nose(), left = side < 0 ? nose.x : this.room.w - nose.x;
      if (!off && (left < pace * hops || (nose.x - fish.x) * side > -pace * .12)) { off = true; ducks(); }
      if (this.hits(side)) return;
      yield;
    }
  }
  /** It looks about: nobody has seen that, has anybody? */
  private *shy(): Play {
    const { shark } = this, about = (dx: number) => () => ({ x: this.nose().x + dx, y: this.nose().y - 4 });
    shark.go({ x: shark.x + 20, y: this.band }, 34, { face: 0, agile: 5 });
    this.lid = .3; this.wide = 0; this.sees.shark = about(-60); yield* this.wait(.3);
    this.sees.shark = about(60); yield* this.wait(.3);
  }
  /** What is left is the U. */
  private *eats(): Play {
    const { shark, fish } = this, { size, mouth } = this.room;
    this.sees.shark = () => this.room.mouth; this.wide = 1; this.lid = 0;
    const back = (): Spot => { const { x, y, h } = this.lair; return { x: x - Math.cos(h) * 24 * size, y: y - Math.sin(h) * 20 * size }; };
    shark.go(back, 520 * this.much, { face: () => this.lair.h, agile: 7, grip: 5.5, room: 62 });
    // Rather not in there just now.
    yield* this.until(() => shark.x > this.room.hole.x - 60 * size, .7);
    fish.go(() => this.nook, 210 * this.much, { face: -.3 }); this.sees.fish = () => shark; this.fear = .7;
    yield* this.until(() => shark.far(back()) < 22 * size && Math.abs(bent(shark.h - this.lair.h)) < .5, 1.6);
    this.gape = 1; shark.coil = .3; shark.drive(-30, () => this.lair.h); yield* this.wait(.2);
    this.leaps = true; shark.coil = 0;
    const hit = (): Spot => { const { x, y, h } = this.lair; return { x: x + Math.cos(h) * 9 * size, y: y + Math.sin(h) * 10 * size }; };
    shark.go(hit, 420 * this.much, { through: true, agile: 8, grip: 15 });
    yield* this.until(() => shark.far(hit()) < 6 * size, .5);
    this.gape = 0; this.snappy = 30; this.bitten = true; this.did.push({ what: 'bite', x: mouth.x, y: mouth.y });
    shark.go(() => this.lair, 60, { face: () => this.lair.h, grip: 15, room: 70 });
    this.wide = 0; this.lid = .55; this.sees.shark = null;
    fish.thrill = .4; this.fear = 1;
    yield* this.wait(.3);
    this.leaps = false; this.snappy = 14; this.frees('fish');
    // Slowly backwards out of it, with its head going from side to side.
    shark.drive(() => -30 * this.much, () => this.lair.h + Math.sin(this.t * 14) * .22, { agile: 5, grip: 5 });
    // It chews, and is pleased with itself.
    for (let i = 0; i < 3; i++) { this.did.push({ what: 'chew', ...this.nose(-4) }); shark.coil = i % 2 ? -.3 : .3; this.lid = .8; yield* this.wait(.11); this.lid = .5; yield* this.wait(.12); }
    this.did.push({ what: 'gulp', ...this.nose() }); shark.coil = .35; this.lid = .9; shark.rest();
    yield* this.wait(.22); shark.coil = -.2; yield* this.wait(.2); shark.coil = 0; this.lid = .4; yield* this.wait(.2);
  }

  /** One act after another, with a pause between them. */
  private *idles(first?: Act): Play {
    if (!first) yield* this.wait(1.6);
    for (let n = 0; ; n++, first = undefined) {
      if (!first && !this.deck.length) this.shuffle();
      this.act = this.last = first ?? this.deck.shift()!;
      yield* this[this.act]();
      this.act = null; this.frees();
      yield* this.wait(between(this.roll, 1.5, n % 3 ? 3 : 4));
    }
  }
  private last: Act | null = null;
  /** The first time round they show how the button goes, and then what glass is for. After that it is anybody's guess, but never the same twice running, and never long without a bonk. */
  private shuffle(): void {
    const { roll, last } = this, good = (d: readonly Act[]) => d[0] !== last && d.every((a, i) => a !== d[i + 1]) && d.indexOf('bonks') < 3 && d.lastIndexOf('bonks') > 3;
    let deck: Act[];
    do deck = DECK.map(a => [roll(), a] as const).sort((a, b) => a[0] - b[0]).map(([, a]) => a); while (!good(deck));
    this.deck = last ? deck : ['shows', 'bonks', 'peeks', 'snaps', 'nibbles', 'bonks', 'rounds'];
  }

  /** The fish sticks out its tongue right up against the glass. The hammerhead falls for it. */
  private *bonks(): Play {
    const { fish, shark, eyes, roll } = this, { w, long, size } = this.room, side = roll() < .62 ? -1 : 1, y = this.band, spot = { x: side < 0 ? long * .56 : w - long * .56, y }, from = { x: side < 0 ? w * .72 : w * .3, y: y + 2 }, inward = side < 0 ? 0 : Math.PI;
    this.takes('fish', 'shark');
    this.sees.fish = () => shark; this.sees.shark = () => fish; this.lid = .12;
    // With the hammerhead in its way it goes round the back of the name.
    const past = (spot.x - shark.x) * (fish.x - shark.x) < 0;
    if (past) { const { logo } = this.room; fish.go({ x: logo.x + logo.w * (side < 0 ? .2 : .8), y: logo.y + logo.h * .5 }, 230 * this.much, { through: true, agile: 7 }); }
    else fish.go(spot, 200 * this.much, { face: inward, agile: 7 });
    yield* this.wait(.35);
    shark.go(from, 130 * this.much, { face: () => shark.toward(fish), agile: 3.2, room: 40 });
    if (past) { yield* this.until(() => (spot.x - shark.x) * (fish.x - shark.x) > 0 && Math.abs(fish.x - shark.x) > 40 * size, 2.4); fish.go(spot, 200 * this.much, { face: inward, agile: 7 }); }
    yield* this.until(() => fish.far(spot) < 14 && shark.far(from) < 34 && Math.abs(bent(shark.h - inward - Math.PI)) < .5, 4.2);
    // Na na na.
    eyes.glad(.8); fish.thrill = .9; fish.go(spot, 40, { face: () => inward + Math.sin(this.t * 17) * .5, agile: 11 });
    yield* this.wait(.45);
    this.wide = 1; this.lid = 0; this.gape = .18; shark.drive(-46 * this.much, () => shark.toward(fish), { agile: 4 });
    for (let k = 0; k < 1; k += STEP / .62) { shark.coil = smooth(k * 1.4) * .95; yield; }
    fish.go(spot, 30, { face: inward }); this.fear = 1;
    // Straight up, and the jaws go by below.
    yield* this.charge(side, 600 * this.much, y, .85, () => fish.go({ x: spot.x - side * 30 * size, y: Math.max(long * .4, y - 54 * size) }, 470 * this.much, { agile: 17, grip: 13 }));
    yield* this.wait(.3); fish.rest(); yield* this.wait(.35);
    // Is it all right? It comes back to see.
    const beside = (): Spot => { const n = this.nose(6 * size); return { x: clamp(n.x + side * 34 * size, long * .52, w - long * .52), y: clamp(n.y - 12 * size, 0, this.room.h - 20) }; };
    this.fear = 0; fish.go(beside, 190 * this.much, { face: () => fish.toward(this.nose(-8 * size)), agile: 6, room: 30 }); this.sees.fish = () => this.nose(-8 * size);
    yield* this.until(() => this.dazed > DAZED - .5 || !this.wall, 3); if (roll() < .5) eyes.glad(.35);
    yield* this.until(() => !this.wall, 2);
    this.sees.shark = () => fish; this.wide = 1; this.lid = 0; shark.rest(() => shark.toward(fish)); yield* this.wait(.1);
    this.fear = 1; this.sees.fish = () => shark; this.jumps('fish', this.nose(-8 * size)); yield* this.wait(.28);
    { const { logo } = this.room; fish.go({ x: logo.x + logo.w * .5, y: logo.y + logo.h * .4 }, 280 * this.much, { through: true, agile: 8 }); }
    this.gape = .7; yield* this.wait(.1); this.gape = 0; this.did.push({ what: 'snap', ...this.nose() }); yield* this.wait(.3);
    this.frees('fish'); this.wide = 0;
    yield* this.shy();
  }

  /** Hide and seek behind the letters, with one who looks everywhere else. */
  private *peeks(): Play {
    const { fish, shark, eyes, room } = this, { logo, hole, size, letters } = room, under = logo.y + logo.h + 30 * size;
    this.takes('fish', 'shark');
    fish.go({ x: logo.x + logo.w * .4, y: logo.y + logo.h * .55 }, 230 * this.much, { through: true, agile: 7 }); this.sees.fish = () => shark; this.fear = .5;
    this.sees.shark = () => fish; this.lid = .05;
    yield* this.until(() => fish.x > logo.x && fish.y > logo.y && fish.y < logo.y + logo.h && fish.x < logo.x + logo.w, 2.2);
    fish.go(() => this.eyed(this.room.hole), 150 * this.much, { face: .12, agile: 8, grip: 6, room: 40 });
    // Where has it gone? It goes along the name with its nose to it, and past the very spot.
    const nosing = (x: number): Spot => ({ x, y: lerp(Math.min(this.band, under), under, smooth(1.6 - Math.abs(shark.x - x) / (30 * size))) }), near = (x: number) => () => nosing(x);
    shark.go(near(hole.x + 24 * size), 130 * this.much, { face: -1.9, agile: 3 });
    yield* this.until(() => shark.far(nosing(hole.x + 24 * size)) < 26, 2.8);
    this.fear = .7; this.lid = .1; this.sees.shark = () => ({ x: this.nose().x + Math.sin(this.t * 5) * 60, y: this.nose().y - 40 }); yield* this.wait(.7);
    const wrong = logo.x + logo.w * .16; this.sees.shark = () => ({ x: wrong, y: logo.y + logo.h * .6 });
    shark.go(near(wrong), 130 * this.much, { face: -1.4, agile: 3 }); this.fear = 0; this.sees.fish = () => this.nose(-6);
    yield* this.until(() => shark.x < logo.x + logo.w * .45, 2); eyes.glad(1); fish.thrill = .5;
    yield* this.until(() => shark.far(nosing(wrong)) < 26, 2);
    // Up over the top of another letter comes the rest of its face.
    const l = letters[9], top = (): Spot => ({ x: this.room.letters[9].x - 4, y: this.room.letters[9].y - this.room.letters[9].h - 3 });
    fish.go(() => { const p = this.eyed(top(), 0), low = l.h * .9 * (1 - rise); return { x: p.x, y: p.y + low }; }, 120 * this.much, { face: -Math.PI / 2, agile: 8, grip: 7, room: 40 });
    let rise = 0;
    this.sees.shark = () => ({ x: wrong + Math.sin(this.t * 4) * 40, y: logo.y }); this.lid = .3; yield* this.wait(.8);
    for (; rise < 1; rise += STEP / .5) yield;
    rise = 1; this.sees.fish = () => shark; yield* this.wait(.5); eyes.glad(.9); fish.thrill = .7; yield* this.wait(.7);
    // Something behind it? By then there is nobody.
    this.sees.shark = () => l; this.wide = .8; this.lid = 0; yield* this.wait(.2);
    for (; rise > 0; rise -= STEP / .16) yield;
    rise = 0; shark.go(near(l.x), 110 * this.much, { face: -Math.PI / 2, agile: 3.4 }); yield* this.wait(.9);
    this.lid = .5; this.wide = 0; yield* this.wait(.5);
  }

  /** This is how: down on the button, nose first. */
  private *shows(): Play {
    const { fish } = this, { button, long } = this.room, x = button.x - button.w * .3, top = button.y - button.h, over = { x, y: top - long * .74 }, nose = (y: number): Spot => ({ x, y: y - long * .5 - 7 });
    this.takes('fish');
    fish.go(over, 150 * this.much, { face: Math.PI / 2, agile: 6, room: 34 }); this.sees.fish = () => ({ x, y: top }); this.sees.shark = () => fish;
    yield* this.until(() => fish.far(over) < 9 && Math.abs(bent(fish.h - Math.PI / 2)) < .3, 3.4);
    // A look out of the page, at whoever is there, and down again.
    this.sees.fish = () => ({ x: fish.x + 1, y: fish.y + long * .3 + 1 }); yield* this.wait(.35); this.sees.fish = () => ({ x, y: top });
    for (let i = 0; i < 2; i++) {
      fish.drive(-52, () => Math.PI / 2, { grip: 8 }); fish.coil = i ? -.4 : .4; yield* this.wait(.26); fish.coil = 0;
      fish.drive(270, () => Math.PI / 2 + clamp((fish.x - x) * .03, -.3, .3), { grip: 16 });
      yield* this.until(() => fish.y >= nose(top).y, .7);
      this.did.push({ what: 'bop', x, y: top });
      // It gives, and throws the fish back up.
      yield* this.wait(.05); fish.drive(-190, () => Math.PI / 2, { grip: 17 }); yield* this.wait(.13);
      fish.go(over, 60, { face: Math.PI / 2, grip: 5 }); yield* this.wait(.34);
    }
    this.eyes.glad(.9); fish.thrill = .8; yield* this.wait(.8);
  }

  /** Right in front of its nose, and gone. */
  private *snaps(): Play {
    const { fish, shark, eyes } = this, { size, logo, w } = this.room, y = this.band, at = { x: Math.min(w * .78, w - 20 * size), y: y - 2 };
    this.takes('fish', 'shark');
    shark.go(at, 80 * this.much, { face: () => shark.toward(fish), agile: 2.8 }); this.sees.shark = () => fish; this.sees.fish = () => shark; this.lid = .2;
    const front = (far: number) => (): Spot => ({ x: at.x - (SHARK.long + far) * size, y: y + Math.sin(this.t * 5) * 7 });
    fish.go(front(34), 130 * this.much, { face: 0, agile: 6 });
    yield* this.until(() => fish.far(front(34)()) < 16 && shark.far(at) < 24, 4);
    eyes.glad(.7); fish.thrill = .5; this.lid = .05; yield* this.wait(.55);
    fish.go(front(22), 60, { face: 0 }); this.wide = 1; this.gape = .75; shark.drive(-26 * this.much, () => shark.toward(fish), { agile: 4 });
    for (let k = 0; k < 1; k += STEP / .6) { shark.coil = -.6 * smooth(k * 1.5); yield; }
    this.fear = 1; this.gape = 1; shark.coil = 0; shark.drive(430 * this.much, () => shark.toward(fish), { grip: 13, agile: 3 }); this.did.push({ what: 'dash', x: fish.x, y: fish.y });
    fish.go({ x: logo.x + logo.w * .42, y: logo.y + logo.h * .55 }, 430 * this.much, { through: true, agile: 13, grip: 11 });
    yield* this.wait(.17);
    this.gape = 0; this.snappy = 30; yield* this.wait(.03); this.did.push({ what: 'snap', ...this.nose(4 * size) });
    shark.go({ x: at.x - 10 * size, y: at.y }, 60, { face: () => shark.toward(fish), grip: 5 }); yield* this.wait(.3);
    // Nothing in there. It has a look.
    this.snappy = 14; this.wide = 0; this.sees.shark = () => this.nose(30); this.fear = .4; fish.go(() => this.nook, 200 * this.much, { face: 0 });
    for (let i = 0; i < 2; i++) { this.gape = .14; yield* this.wait(.14); this.gape = 0; yield* this.wait(.2); }
    this.lid = .5; this.fear = 0; eyes.glad(.8); yield* this.wait(.5);
  }

  /** Just one more letter. But somebody is watching. */
  private *nibbles(): Play {
    const { fish, shark } = this, { size, letters } = this.room, n = 10, l = letters[n], way = -1.75, spot = (gap: number) => (): Spot => ({ x: l.x + 9 * size - Math.cos(way) * (SHARK.long + gap) * size, y: l.y + l.h - Math.sin(way) * (SHARK.long + gap) * size * SHARK.squash });
    this.takes('shark'); this.sees.shark = () => l; this.lid = .1;
    shark.go(spot(20), 95 * this.much, { face: way, agile: 3 });
    yield* this.until(() => shark.far(spot(20)()) < 14 && Math.abs(bent(shark.h - way)) < .25, 4.5);
    // Has anybody seen?
    this.sees.shark = () => ({ x: this.nose().x + 80, y: this.nose().y }); yield* this.wait(.3); this.sees.shark = () => ({ x: this.nose().x - 80, y: this.nose().y }); yield* this.wait(.3);
    this.takes('fish'); const watch = (): Spot => ({ x: l.x - 62 * size, y: l.y + l.h + 30 * size });
    fish.go(watch, 170 * this.much, { face: () => fish.toward(this.nose()) }); this.sees.fish = () => this.nose();
    this.sees.shark = () => l; this.wide = .8; this.lid = 0; this.leaps = true; shark.go(spot(4), 17, { face: way, grip: 6, room: 4 });
    for (let k = 0; k < 1; k += STEP / 1.3) { this.gape = .8 * smooth(k); yield; }
    this.did.push({ what: 'wobble', x: l.x, y: l.y, letter: n }); yield* this.until(() => fish.far(watch()) < 20, 1.4); yield* this.wait(.12);
    // Its eyes go to the fish. Nothing else moves.
    shark.rest(way); this.sees.shark = () => fish; yield* this.wait(.65);
    this.snappy = 1.8; this.gape = 0; yield* this.wait(.5);
    this.leaps = false; this.wide = 0; this.lid = .35; this.sees.shark = () => ({ x: this.nose().x + 60, y: this.nose().y - 70 });
    shark.go(() => { const p = spot(26)(); return { x: p.x + 24 * size, y: p.y }; }, 30, { face: way + .9, agile: 1.6 }); yield* this.wait(.7);
    this.sees.shark = () => fish; yield* this.wait(.22); this.sees.shark = () => ({ x: this.nose().x + 60, y: this.nose().y - 70 }); yield* this.wait(.5);
  }

  /** Round the name after it, until nobody knows who is after whom. */
  private *rounds(): Play {
    const { fish, shark, eyes, room: { logo, size, long, w } } = this, y = this.band, snaps = (): void => { this.gape = .24 + .2 * Math.sin(this.t * 11); };
    this.takes('fish', 'shark'); this.sees.fish = () => shark; this.sees.shark = () => fish; this.wide = .6; this.lid = 0; this.fear = .6;
    // Both into the open water under the name, the fish in front.
    fish.go({ x: logo.x + logo.w * .42, y }, 170 * this.much, { face: Math.PI - .3 }); shark.go({ x: Math.min(w * .84, w - 16 * size), y: y + 3 }, 170 * this.much, { face: Math.PI, agile: 3.6 });
    yield* this.until(() => shark.y > y - 26 * size && Math.abs(bent(shark.h - Math.PI)) < .5 && fish.far({ x: logo.x + logo.w * .42, y }) < 40, 3);
    this.fear = 1; this.did.push({ what: 'dash', x: fish.x, y: fish.y });
    fish.drive(150 * this.much, () => Math.atan2(y - fish.y, -60) + Math.sin(this.t * 14) * .25, { agile: 9 }); shark.go({ x: -w, y: y + 3 }, 205 * this.much, { through: true, agile: 3.6, grip: 4 });
    yield* this.until(() => { snaps(); return fish.x < logo.x + logo.w * .2 || shark.far(fish) < 78 * size; }, 1.8);
    // Up behind the letters and down again further back, and then it is last.
    fish.go({ x: fish.x + 6, y: logo.y + logo.h * .55 }, 330 * this.much, { through: true, agile: 14, grip: 10 });
    yield* this.until(() => { snaps(); return fish.y < logo.y + logo.h * .8; }, .8);
    const halt = Math.max(logo.x + logo.w * .4, SHARK.long * size + 34 * size), tail = (): Spot => ({ x: Math.min(shark.x + 50 * size + long * .4, w - long * .5), y: y + 2 });
    shark.go({ x: halt, y: y + 3 }, () => (shark.x - halt > 60 * size ? 150 : 62) * this.much, { face: Math.PI, agile: 3 });
    fish.go(() => ({ x: tail().x + 12, y: logo.y + logo.h * .6 }), 300 * this.much, { through: true, agile: 12, grip: 8 });
    yield* this.until(() => { snaps(); return fish.x > tail().x - 6; }, 1.3);
    // Now where did it go?
    const from = this.t, on = (): number => halt - (this.t - from) * 7 * size;
    shark.go(() => ({ x: on(), y: y + 3 + Math.sin(this.t * 2.2) * 3 }), 60 * this.much, { face: () => Math.PI + Math.sin(this.t * 3.4) * .13, agile: 3 });
    this.gape = 0; this.wide = .15; this.fear = 0; this.sees.shark = () => ({ x: shark.x - 60, y: shark.y + Math.sin(this.t * 5) * 60 });
    fish.go(tail, 210 * this.much, { face: () => Math.PI + Math.sin(this.t * 6) * .12, agile: 11, grip: 7, room: 30 });
    yield* this.until(() => fish.far(tail()) < 14 && Math.abs(bent(fish.h - Math.PI)) < .5, 1.8);
    eyes.glad(.8); yield* this.wait(1);
    // It has a feeling.
    this.sees.shark = () => fish; this.lid = 0; yield* this.wait(.4);
    this.wide = 1; this.fear = 1; yield* this.wait(.25);
    const midway = { x: (fish.x + shark.x) / 2, y: y + 14 }; this.jumps('fish', midway); this.jumps('shark', midway, .8); yield* this.wait(.34);
    fish.go(() => this.nook, 200 * this.much, { through: true }); shark.rest(() => shark.toward(fish)); yield* this.wait(.5);
  }
}
