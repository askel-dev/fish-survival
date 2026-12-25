import { ASIDE, lay, quip, resetPlacement, unit, type Mood } from './quip';
import type { Jab } from './rivalry';

const calls = {
  miss: ['Just missed it.', 'Too slow!', 'All water.', 'Airball.', 'So close.', 'Nice dodge!', 'By a fin!', 'Slippery!', 'That’s sad.', 'Denied!'],
  bonk: ['That’s a wall.', 'Nailed it.', 'Head first.', 'Solid hit.', 'Use your head.', 'Ouch.', 'Wall wins.', 'Still there.', 'Awkward.', 'Rock solid.'],
  spree: ['Relax.', 'Save some.', 'Feeding frenzy!', 'Still hungry?', 'No crumbs.', 'Pace yourself.', 'Chew first.', 'Family size!', 'Domination!!', 'Unstoppable!'],
  gulp: ['Payday!', 'Solid gold.', 'Jackpot!', 'Fancy.', 'Big spender.', 'Worth it.', 'Rich taste.', 'Cha-ching!', 'Money talks.'],
  spill: ['Refund.', 'Catch and release.', 'Lunch is cancelled.', 'Spill the beans.', 'Free samples!', 'Check, please.', 'To go!', 'Party platter!', 'Easy come, easy go.', 'Clean up, aisle sea.'],
  beaten: ['Payday!', 'Too slow!', 'No crumbs.', 'Denied!', 'Worth it.', 'Nailed it.'],
  tiny: ['Real brave.', 'Bite size.', 'Poor guy.', 'Big bully.', 'Tiny snack.', 'Was that necessary?', 'A whole crumb!', 'Picking on plankton?', 'Monster!', 'Too easy.'],
};
export type Moment = keyof typeof calls;
/** What he says between two matches: mostly lines from above that mean something else there, and how they look. */
export const JABS: Readonly<Record<Jab, { readonly mood: Mood; readonly lines: readonly string[] }>> = {
  close: { mood: 'miss', lines: ['So close.', 'By a fin!', 'Just missed it.'] },
  win: { mood: 'spree', lines: ['Too slow!', 'No crumbs.', 'Nailed it.', 'Solid hit.', 'Ouch.', 'Denied!'] },
  rout: { mood: 'bonk', lines: ['Picking on plankton?', 'Was that necessary?', 'Poor guy.', 'Big bully.', 'Tiny snack.', 'Domination!!', 'That’s sad.', 'Too easy.'] },
  streak: { mood: 'spree', lines: ['Still hungry?', 'Relax.', 'Save some.', 'Pace yourself.', 'Unstoppable!', 'Domination!!'] },
  upset: { mood: 'gulp', lines: ['Payday!', 'Lunch is cancelled.', 'Worth it.', 'Plot twist!'] },
  level: { mood: 'spill', lines: ['Refund.', 'Still there.', 'Easy come, easy go.'] },
  draw: { mood: 'miss', lines: ['Airball.', 'All water.', 'Awkward.', 'That’s sad.'] },
  dare: { mood: 'tiny', lines: ['Real brave.', 'Still hungry?', 'Use your head.', 'Bring it!'] },
  leave: { mood: 'spill', lines: ['Check, please.', 'To go!', 'Bye-bye.'] },
};
type Point = { x: number; y: number };
/** Art pixels a line may be wide before it breaks in two. */
const ROOM = 145;
const chance = { miss: .28, bonk: .45, spree: .8, gulp: .75, spill: .65, tiny: .05, beaten: 0 };

/** Keep the decks across lives and role swaps. Only time spent playing counts. */
export class Commentary {
  private decks = new Map<Moment | Jab, string[]>();
  private last = '';
  private wait = 3;
  private now = 0;
  private bites: number[] = [];

  constructor(private random = Math.random) {}

  reset(): void {
    this.wait = Math.max(3, this.wait);
    this.bites.length = 0;
  }

  tick(dt: number): void {
    this.wait -= dt;
    this.now += dt;
  }

  meal(size: number, length: number): Mood | undefined {
    this.bites = this.bites.filter(t => this.now - t <= 3);
    this.bites.push(this.now);
    if (this.bites.length === 5) { this.bites.length = 0; return 'spree'; }
    if (size < length * .35 && this.bites.length === 1) return 'tiny';
  }

  pick(kind: Moment): string | undefined {
    if (this.wait > 0 || this.random() >= chance[kind]) return;
    this.wait = 13 + this.random() * 7;
    return this.draw(kind, calls[kind]);
  }
  /** So he does about what is shown again. */
  again(kind: Moment): string { return this.draw(kind, calls[kind]); }
  /** Between two matches he always has something to say. */
  jab(kind: Jab): string { return this.draw(kind, JABS[kind].lines); }

  private draw(kind: Moment | Jab, lines: readonly string[]): string {
    let deck = this.decks.get(kind);
    if (!deck?.length) {
      deck = [...lines];
      this.decks.set(kind, deck);
      // Keep the last line out of the first draw when refilling.
      const i = deck.indexOf(this.last);
      if (i >= 0) deck.push(...deck.splice(i, 1));
    }
    const n = deck.length - Number(deck.at(-1) === this.last);
    return this.last = deck.splice(Math.floor(this.random() * n), 1)[0];
  }
}

export class Announcer extends Commentary {
  readonly tag = document.createElement('div');
  constructor(private speak: (line: string) => void) {
    super();
    this.tag.className = 'callout';
    this.tag.setAttribute('role', 'status');
    document.body.append(this.tag);
    // Its letters have animations of their own, which end sooner.
    this.tag.onanimationend = e => { if (e.target === this.tag) this.clear(); };
  }

  clear(): void { this.tag.replaceChildren(); }
  override reset(): void { super.reset(); this.clear(); }

  /** Where it happened, but clear of `other`, which was there first. */
  react(kind: Mood | undefined, at: Point, camera: Point & { w: number; h: number }, other?: HTMLElement): void {
    if (!kind) return;
    const line = this.pick(kind);
    if (!line) return;
    const x = (at.x - camera.x) / camera.w, y = (at.y - camera.y) / camera.h;
    const gap = Math.min(.25, 55 / camera.h);
    const { tag } = this;
    if (tag.parentNode !== document.body) document.body.append(tag);
    tag.dataset.kind = kind;
    tag.replaceChildren(...quip(line, kind, Math.min(ROOM, innerWidth / unit() - 2 * ASIDE)));
    lay(tag, x * innerWidth, (y < .2 + gap ? y + gap : y - gap) * innerHeight, other);
    this.speak(line);
  }

  /** In a row of its own on the board (rivalry.ts), as large as the rest of that. */
  tease(kind: Jab, stage: HTMLElement): void {
    this.put(this.jab(kind), JABS[kind].mood, stage, Infinity);
  }
  /** Over the best moment of a match (highlights.ts). */
  replay(kind: Moment, on: HTMLElement): void { this.put(this.again(kind), kind === 'beaten' ? 'gulp' : kind, on, ROOM); }
  private put(line: string, mood: Mood, on: HTMLElement, room: number): void {
    const { tag } = this;
    tag.dataset.kind = mood;
    resetPlacement(tag);
    tag.style.left = tag.style.top = '';
    // One that is still there is said over: its letters start again.
    tag.replaceChildren();
    on.append(tag);
    tag.replaceChildren(...quip(line, mood, room));
    this.speak(line);
  }
}
