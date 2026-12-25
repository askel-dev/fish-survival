import { tick as done } from './devices';
import type { Run, Who } from './duel';
import { clamp, lerp } from './grid';
import type { Color } from './kit';
import { COLOURS, pillOf } from './lobby';
import { P } from './palette';
import { mapped, prompt } from './prompts';
import { AGAIN, FRY, LINE, PREY, backOf, cap, crown, el, goOf, numeral, plain, tag, type Holder } from './signs';

/*
 * The board between two matches, where the score of the two is settled. It opens on the score as it was. What each has
 * caught is counted side by side, whoever has more gets the point, and it lands on the other's nose. The crown is for
 * whoever leads: a draw level knocks it off, and it hangs between them until one of them takes it. Three on end and the
 * number burns. Then both say whether they go again, and meanwhile they can ram each other's number.
 *
 * It makes no sound, and says what happens (`Cue`) to whoever does.
 */

export type Choice = 'again' | 'back';
/** What the announcer has something to say about (announcer.ts). */
export type Jab = 'close' | 'win' | 'rout' | 'streak' | 'upset' | 'level' | 'draw' | 'dare' | 'leave';
/** `count`: another fish of `who`'s, `k` of the way to the end. `nag`: `who` is being waited for. `hard`: 0 to 1. */
export type Cue =
  | { readonly kind: 'count'; readonly who: Who; readonly k: number }
  | { readonly kind: 'point' | 'doused' | 'hop' | 'nag'; readonly who: Who }
  | { readonly kind: 'crown'; readonly who: Who | null }
  | { readonly kind: 'shove'; readonly who: Who; readonly hard: number }
  | { readonly kind: 'clash' }
  | { readonly kind: 'vote'; readonly who: Who; readonly on: boolean }
  | { readonly kind: 'say'; readonly what: Jab };
/** What each has caught, how many matches each has won with this one, who they are, and who is winning on end. */
export type Result = [counts: readonly [number, number], wins: readonly [number, number], holders: readonly [Holder, Holder], run?: Run | null];

/** The room it needs, in art pixels. */
export const BOARD = [190, 208] as const;
/** How far apart the middles of the two numbers are, and where the crown sits: over either, or between them. */
const APART = 104, OVER = { 0: 37, 1: 141, none: 89 } as const;
/** Seconds the old score stands, the count takes at least and at most, and each fish more than the other has takes on top, for a few of them. */
const STANDS = .5, RACE = [.35, 1.35] as const, AHEAD = .14, FEW = 3;
/** Seconds between the count and the point, the point takes to come down, and after that until the crown moves, the announcer speaks and they are asked. */
const HOLDS = .28, FALLS = .15, CROWNS = .35, SPEAKS = .4, ASKS = .75;
/** Seconds a number takes to reach the other, and until it can go again. */
const RAMS = .13, RESTS = .42;
/** Seconds one waits before their foot taps, and how often it does. */
const TAPS = 1.5, PATIENCE = 5;
/** Wins on end that set a number on fire. */
export const HOT = 3;
/** Seconds both see that they agree, before they go. */
const SEEN = { again: .42, back: .2 } as const;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const other = (who: Who): Who => (who ? 0 : 1);
const BOTH = [0, 1] as const;

const DOOR = ['#########...', '#.......#...', '#.......#...', '#....#..#...', '#....##.#...', '#.#########.', '#.##########', '#.#########.', '#....##.#...', '#....#..#...', '#.......#...', '#.......#...', '#########...'];

/** Who leads, if one of them does. */
const leads = ([a, b]: readonly [number, number]): Who | null => (a === b ? null : a > b ? 0 : 1);
/** How high the two numbers are: whoever leads is the bigger one. */
export function sizes(wins: readonly [number, number]): readonly [number, number] {
  const most = Math.max(...wins), [big, even, small] = most > 99 ? [20, 20, 20] : most > 9 ? [30, 26, 21] : [40, 32, 24], first = leads(wins);
  return first === null ? [even, even] : first ? [small, big] : [big, small];
}
/** What there is to say about a match that has just been won, or not. */
export function jabOf(counts: readonly [number, number], wins: readonly [number, number], run: Run | null): Jab {
  const more = Math.max(...counts), less = Math.min(...counts);
  if (more === less) return 'draw';
  if (run && run.ended >= HOT) return 'upset';
  if (run && run.n >= HOT) return 'streak';
  if (more - less >= 6 && more >= less * 2) return 'rout';
  if (leads(wins) === null) return 'level';
  return more - less <= 2 ? 'close' : 'win';
}

/* ------------------------------------------------------------------ fire */

/** From the edge of a flame to its heart. */
const HEAT: readonly Color[] = [P.red[1], P.red[3], P.gold[2], P.gold[3], P.gold[5]];
/** Where each tongue stands beside the middle, how high it is and half how wide. Those behind come first. */
const TONGUES = [[-17, 34, 9], [17, 36, 9], [-8, 50, 10], [9, 54, 10], [-22, 20, 7], [22, 22, 7], [0, 44, 13]] as const;
/** Flames behind a number, a few pictures a second like everything that is drawn by hand. */
class Fire {
  readonly canvas = document.createElement('canvas');
  private readonly w = 64; private readonly h = 62;
  private readonly g = this.canvas.getContext('2d')!;
  private readonly image = this.g.createImageData(this.w, this.h);
  private t = 0; private shown = -1; private level = 1;
  out = false;
  constructor() {
    const { canvas, w, h } = this;
    canvas.width = w; canvas.height = h; canvas.className = 'fire'; canvas.ariaHidden = 'true';
    canvas.style.width = `calc(${w} * var(--u))`; canvas.style.height = `calc(${h} * var(--u))`;
    this.paint(0);
  }
  tick(dt: number): void {
    if (still.matches) { this.canvas.hidden = this.out; return; }
    this.t += dt;
    if (this.out) this.level = Math.max(0, this.level - dt / .45);
    const at = Math.floor(this.t * 12);
    if (at !== this.shown) this.paint(this.shown = at);
  }
  private paint(at: number): void {
    const { w, h, level } = this, out = new Uint32Array(this.image.data.buffer).fill(0), t = at / 12;
    TONGUES.forEach(([x0, high, half], i) => {
      const tall = high * level * (.86 + .14 * Math.sin(t * 9 + i * 2.3) + .1 * Math.sin(t * 15 + i * 4.1));
      for (let j = 0; j < tall; j++) {
        // Round at the foot, a point at the tip, and it leans over more the higher it is.
        const v = j / tall, wide = half * Math.sqrt(1 - v) * (1 - .45 * v) * Math.min(1, .6 + j * .12), lean = Math.sin(t * 7 + i * 1.7 - v * 4) * v * 5, y = h - 1 - j;
        for (let x = Math.ceil(w / 2 + x0 + lean - wide); x <= w / 2 + x0 + lean + wide; x++) {
          if (x < 0 || x >= w) continue;
          const deep = (1 - Math.abs(x - w / 2 - x0 - lean) / Math.max(1, wide)) * (1 - v * .8), k = HEAT[Math.min(HEAT.length - 1, Math.floor(deep * 6.5))];
          // Where two meet, the hotter one shows.
          const was = HEAT.indexOf(out[y * w + x]);
          if (HEAT.indexOf(k) > was) out[y * w + x] = k;
        }
      }
    });
    // Sparks come off it.
    for (let i = 0; i < 6 && !this.out; i++) {
      const k = (t * .9 + i / 6) % 1, x = Math.round(w / 2 + Math.sin(i * 5.1 + Math.floor(t * .9 + i / 6) * 2.7) * 25), y = Math.round((1 - k) * (h - 14));
      if (x > 0 && x < w - 1) out[y * w + x] = out[y * w + x + 1] = HEAT[k < .5 ? 3 : 1];
    }
    this.g.putImageData(this.image, 0, 0);
  }
}

/* ------------------------------------------------------------------ the board */

interface Ballot { choice?: Choice; readonly box: HTMLElement; readonly again: HTMLButtonElement; readonly back: HTMLButtonElement }
/** `score` holds the number, its fire and the key to ram with. `pushing`: a direction is held already. `busy` and `lands` are when it can move again, and hits. */
interface Side { readonly holder: Holder; readonly score: HTMLElement; readonly caught: HTMLElement; readonly wide: number; readonly fire?: Fire; readonly ballot?: Ballot; tip?: HTMLElement; pushing: boolean; busy: number; lands: number; hit?: Timed }
interface Timed { readonly at: number; readonly do: () => void }

const px = (n: number): string => `calc(${Math.round(n)} * var(--u))`;

export class Rivalry {
  /** Where the announcer has his say. */
  readonly stage = el('stage');
  /** They are being asked. */
  voting = false;
  /** What they have agreed on, once both have seen it. */
  decided: Choice | undefined;
  /** Fired only when the local player clicks a ballot button. */
  onLocalVote?: (choice: Choice) => void;
  private sides: Side[] = [];
  private t = 0;
  private script: Timed[] = [];
  private later: Timed[] = [];
  /** Skipped: what is left of it happens at once. */
  private rushed = false;
  private wins: readonly [number, number] = [0, 0];
  private board = el('board'); private votes = el('votes'); private crown = el('crown');
  private winner: Who | null = null;
  private counted = -1; private said = -9; private teased = new Set<Choice>();
  private idle = 0; private nags = 0;
  /** Who has rammed before. They aren't shown the key again. */
  private readonly learned = new Set<string>();

  constructor(private readonly cue: (cue: Cue) => void) {}

  close(): void {
    this.voting = false; this.decided = undefined; this.rushed = false;
    this.sides = []; this.script = []; this.later = []; this.teased.clear();
    this.counted = this.said = -9; this.idle = this.nags = 0;
    this.stage.replaceChildren();
  }

  /** Keep each player's wins, catch and controls in the same column, whichever animal went first. */
  open(...[counts, wins, holders, run = null]: Result): HTMLElement[] {
    this.close();
    this.wins = wins;
    const winner = this.winner = leads(counts), before: [number, number] = [wins[0], wins[1]];
    if (winner !== null) before[winner]--;
    const board = this.board = el('board'), votes = this.votes = el('votes wait'), start = this.t;
    this.sides = BOTH.map(who => {
      const h = holders[who], score = el('score'), caught = el('caught-by');
      const burns = !!run && (run.who === who ? run.n >= HOT : winner === run.who && run.ended >= HOT), fire = burns ? new Fire() : undefined;
      // One that is only now set on fire, or put out, is so when the point lands.
      if (fire) { score.append(fire.canvas); fire.canvas.hidden = run!.who === who && winner === who && run!.n === HOT; }
      const wide = numeral(wins[who], sizes(wins)[who]).width;
      const s: Side = { holder: h, score, caught, wide, fire, ballot: h.kind === 'bot' ? undefined : this.ballot(h), pushing: true, busy: 0, lands: 0 };
      board.append(el('standing', tag(h.n, h.kind === 'bot'), score, caught));
      if (s.ballot) votes.append(s.ballot.box);
      return s;
    });
    board.prepend(el('middle', plain(['#############', '#############', '#############'], 'Series wins'), mapped(FRY, winner === null ? 'Match drawn' : 'Fish eaten', (x, y) => x === 9 && y === 2 ? LINE : PREY)));
    votes.prepend(el('actions', plain(AGAIN, 'Play again'), plain(DOOR, 'Return to lobby')));
    this.crown = el('crown', crown());
    board.append(this.crown);
    this.wear(leads(before));
    this.score(before);
    this.tally(0, counts);

    // The two run side by side. Once one is through, each that the other has more is a step of its own.
    const most = Math.max(...counts), least = Math.min(...counts), race = lerp(RACE[0], RACE[1], clamp(most / 30));
    let at = start + STANDS;
    for (let n = 1; n <= most; n++) this.script.push({ at: at + race * (1 - (1 - n / most) ** (1 / 1.6)) + AHEAD * clamp(n - least, 0, FEW), do: () => this.tally(n, counts) });
    if (most) at += race + AHEAD * clamp(most - least, 0, FEW) + HOLDS;
    const then = (s: number, what: () => void) => this.script.push({ at: at + s, do: what });
    if (winner === null) then(0, () => this.butt());
    else {
      then(0, () => this.drop(winner, counts));
      then(FALLS, () => this.land(winner));
      if (leads(before) !== leads(wins)) then(FALLS + CROWNS, () => this.pass(leads(before), leads(wins)));
    }
    then(FALLS + SPEAKS, () => this.say(jabOf(counts, wins, run)));
    then(FALLS + ASKS, () => this.ask());
    if (still.matches) {
      // Nothing moves: it is all there, and they are asked in a moment.
      const ask = this.script.pop()!;
      this.finish();
      this.script = [{ at: start + .6, do: ask.do }];
    }
    return [this.stage, board, votes];
  }

  /** Somebody has seen enough: the rest of it happens at once. */
  finish(): void {
    if (!this.script.length) return;
    this.rushed = true;
    for (const s of this.script.splice(0)) s.do();
    this.rushed = false;
    if (this.board.isConnected) for (const a of this.board.getAnimations({ subtree: true })) if (a.effect!.getComputedTiming().endTime !== Infinity) a.finish();
  }

  tick(dt: number): void {
    this.t += dt;
    if (!this.sides.length) return;
    for (const list of [this.script, this.later]) while (list.length && list[0].at <= this.t) list.shift()!.do();
    for (const s of this.sides) if (s.fire && !s.fire.canvas.hidden) s.fire.tick(dt);
    if (!this.voting) return;
    const choice = this.agreed;
    if (choice) { this.settle(choice); return; }
    this.wait(dt);
  }

  /* ---------------------------------------------------------------- how it is told */

  private move(what: HTMLElement, frames: Keyframe[], seconds: number, how: KeyframeAnimationOptions = {}): void {
    if (still.matches || this.rushed) return;
    for (const a of what.getAnimations()) a.cancel();
    what.animate(frames, { duration: seconds * 1000, easing: 'ease-out', ...how });
  }
  /** Things to come, in the order they do. */
  private after(s: number, what: () => void): Timed {
    const one = { at: this.t + s, do: what };
    this.later.push(one);
    this.later.sort((a, b) => a.at - b.at);
    return one;
  }
  private name(who: Who): string { const { n, kind } = this.sides[who].holder; return kind === 'bot' ? 'Bot' : `P${n}`; }

  private score(wins: readonly [number, number]): void {
    const tall = sizes(wins);
    for (const who of BOTH) {
      const { score } = this.sides[who], n = numeral(wins[who], tall[who]);
      n.ariaLabel = `${this.name(who)} wins: ${wins[who]}`;
      score.querySelector('.numeral')?.remove();
      score.append(n);
    }
  }
  /** `n` of what each has caught are counted. */
  private tally(n: number, counts: readonly [number, number], gold: Who | null = null): void {
    for (const who of BOTH) {
      const has = Math.min(n, counts[who]), { caught } = this.sides[who], won = gold === who;
      if (n > counts[who] && gold === null) continue;
      const number = won ? numeral(has, 14, P.gold[4], P.gold[2]) : numeral(has, 14);
      number.ariaLabel = `${this.name(who)} fish: ${counts[who]}${won ? ', match winner' : ''}`;
      caught.replaceChildren(number);
      if (!n || gold !== null) continue;
      this.move(caught, [{ translate: `0 ${px(-3)}` }, { translate: '0 0' }], .1);
      // Quicker than this and it is only a rattle.
      if (!this.rushed && (this.t - this.counted > .055 || n > Math.min(...counts))) { this.counted = this.t; this.cue({ kind: 'count', who, k: n / Math.max(...counts) }); }
    }
  }
  /** The point comes down. */
  private drop(who: Who, counts: readonly [number, number]): void {
    this.tally(Math.max(...counts), counts, who);
    this.score(this.wins);
    const { score } = this.sides[who];
    score.classList.add('up');
    this.move(score.querySelector('.numeral')!, [{ translate: `0 ${px(-70)}`, scale: 2.4, opacity: 0 }, { opacity: 1, offset: .3 }, { translate: '0 0', scale: 1 }], FALLS, { easing: 'cubic-bezier(.6, 0, 1, .7)' });
  }
  private land(who: Who): void {
    const away = who ? -1 : 1, mine = this.sides[who], theirs = this.sides[other(who)];
    this.cue({ kind: 'point', who });
    this.move(mine.score.querySelector('.numeral')!, [{ scale: '1.35 .6', translate: `0 ${px(8)}` }, { scale: '.9 1.15', translate: `0 ${px(-3)}`, offset: .45 }, { scale: '1 1', translate: '0 0' }], .3);
    this.move(this.board, [0, 5, -4, 3, -2, 1, 0].map(y => ({ translate: `0 ${px(y)}` })), .3, { easing: 'steps(1)' });
    // The other's is knocked over by it, and gets up slowly.
    this.move(theirs.score.querySelector('.numeral')!, [{ translate: '0 0', rotate: '0deg' }, { translate: `${px(away * 13)} ${px(-6)}`, rotate: `${away * 24}deg`, offset: .16 }, { translate: `${px(away * 9)} 0`, rotate: `${away * 18}deg`, offset: .55 }, { translate: '0 0', rotate: '0deg' }], .75);
    if (mine.fire) mine.fire.canvas.hidden = false;
    if (theirs.fire && !theirs.fire.out) { theirs.fire.out = true; this.cue({ kind: 'doused', who: other(who) }); }
  }
  /** As many each: they run into each other, and neither gets anything. */
  private butt(): void {
    this.cue({ kind: 'clash' });
    for (const who of BOTH) this.bounce(who, this.gap / 2);
  }

  private wear(who: Who | null): void {
    this.crown.classList.toggle('loose', who === null);
    this.crown.style.left = px(OVER[who ?? 'none']);
    this.crown.role = 'img'; this.crown.ariaLabel = who === null ? 'Nobody leads' : `${this.name(who)} leads`;
  }
  /** The crown goes from one to where it belongs now. */
  private pass(from: Who | null, to: Who | null): void {
    this.wear(to);
    this.cue({ kind: 'crown', who: to });
    const back = OVER[from ?? 'none'] - OVER[to ?? 'none'], turns = to === null ? 540 : 360;
    // Up and over in a bow. Knocked off, it tumbles on the way.
    this.move(this.crown, Array.from({ length: 11 }, (_, i) => { const k = i / 10; return { translate: `${px(back * (1 - k))} ${px(-26 * Math.sin(k * Math.PI))}`, rotate: `${-Math.sign(back) * turns * (1 - k)}deg` }; }), .5, { easing: 'linear' });
  }
  private say(what: Jab): void {
    if (this.rushed) return;
    this.said = this.t;
    this.cue({ kind: 'say', what });
  }

  /* ---------------------------------------------------------------- what they say to it */

  private ballot(h: Holder): Ballot {
    const option = (choice: Choice): HTMLButtonElement => {
      const button = document.createElement('button');
      button.type = 'button'; button.tabIndex = -1;
      button.className = choice;
      button.ariaLabel = `P${h.n} ${choice === 'again' ? 'play again' : 'return to lobby'}`;
      button.ariaPressed = 'false';
      button.style.setProperty('--mine', COLOURS[h.n]); button.style.setProperty('--pill', pillOf(h.n));
      button.append(choice === 'again' ? goOf(h) : backOf(h), el('check', done()));
      button.onclick = () => {
        if (h.remote) return;
        this.vote(h.n, choice);
        this.onLocalVote?.(choice);
      };
      return button;
    };
    const again = option('again'), back = option('back');
    return { box: el(h.remote ? 'ballot remote' : 'ballot', again, back), again, back };
  }

  private ask(): void {
    this.votes.classList.remove('wait');
    this.voting = true;
    for (const who of BOTH) {
      const s = this.sides[who], { holder: h } = s;
      if (h.kind === 'bot' || h.remote || this.learned.has(`${h.n} ${h.kind}`)) continue;
      // The way to the other, on what they steer with.
      s.tip = el('tip', h.kind === 'pad' ? prompt('stick') : h.kind === 'left' ? who ? cap('KeyA', 'A') : cap('KeyD', 'D') : who ? cap('KeyJ', 'J') : cap('KeyL', 'L'));
      s.tip.style.setProperty('--clear', String(Math.max(Math.ceil(s.wide / 2), s.fire && !s.fire.out ? 30 : 0) + 3));
      s.score.append(s.tip);
    }
  }

  vote(n: 1 | 2, choice: Choice): void {
    const who: Who = n === 1 ? 0 : 1, ballot = this.sides[who]?.ballot;
    if (!this.voting || !ballot) return;
    const on = ballot.choice !== choice, theirs = this.sides[other(who)].ballot?.choice;
    ballot.choice = on ? choice : undefined;
    ballot.again.ariaPressed = String(ballot.choice === 'again');
    ballot.back.ariaPressed = String(ballot.choice === 'back');
    this.idle = this.nags = 0;
    this.cue({ kind: 'vote', who, on });
    if (!on) return;
    this.move(ballot[choice].querySelector<HTMLElement>('.check')!, [{ scale: 1.7 }, { scale: .9, offset: .6 }, { scale: 1 }], .2);
    // Whoever lost and wants more is a brave one. Whoever goes first is told so too. Each once.
    if (theirs === choice || this.teased.has(choice) || this.t - this.said < 1.5 || (choice === 'again' && (theirs || who === this.winner || this.winner === null))) return;
    this.teased.add(choice);
    this.say(choice === 'again' ? 'dare' : 'leave');
  }

  /** What everybody who is asked wants, if it is the same. */
  get agreed(): Choice | undefined {
    let answer: Choice | undefined;
    for (const { ballot } of this.sides) {
      if (!ballot) continue;
      if (!ballot.choice || (answer && ballot.choice !== answer)) return;
      answer = ballot.choice;
    }
    return answer;
  }
  /** Both want the same, and see that they do: for another match they go at each other at once. */
  private settle(choice: Choice): void {
    this.voting = false;
    this.later = [];
    this.untold();
    if (choice === 'again') this.after(RAMS, () => this.cue({ kind: 'clash' }));
    if (choice === 'again') for (const who of BOTH) this.bounce(who, this.gap / 2);
    this.after(SEEN[choice], () => { this.decided = choice; });
  }
  /** One has answered, and taps their foot at the other. */
  private wait(dt: number): void {
    const asked = BOTH.filter(who => this.sides[who].ballot), slow = asked.filter(who => !this.sides[who].ballot!.choice), waits = asked.length === 2 && slow.length === 1;
    for (const who of asked) this.sides[who].ballot!.box.classList.toggle('awaited', waits && who === slow[0]);
    if (!waits || this.nags >= PATIENCE || (this.idle += dt) < TAPS) return;
    this.idle = 0; this.nags++;
    this.cue({ kind: 'nag', who: slow[0] });
    this.move(this.sides[other(slow[0])].score, [0, -4, 0, -4, 0].map(y => ({ translate: `0 ${px(y)}` })), .36, { easing: 'steps(1)' });
  }

  /* ---------------------------------------------------------------- number against number */

  /** How much water is between the two numbers. */
  private get gap(): number { return Math.max(8, APART - (this.sides[0].wide + this.sides[1].wide) / 2 + 4); }

  /** Which way that player pushes, on every frame. Towards the other is a ram, and any other way a hop. */
  push(n: 1 | 2, x: number, y: number): void {
    const who: Who = n === 1 ? 0 : 1, s = this.sides[who], far = Math.hypot(x, y);
    if (!s) return;
    if (far < .35) s.pushing = false;
    if (far < .6 || s.pushing) return;
    s.pushing = true;
    if (!this.voting || this.t < s.busy) return;
    if ((who ? -x : x) > .5) { this.untold(who); this.ram(who); return; }
    s.busy = this.t + .26;
    this.cue({ kind: 'hop', who });
    this.move(s.score, [{ scale: '1.15 .8' }, { scale: '.9 1.15', translate: `0 ${px(-11)}`, offset: .4 }, { scale: '1.1 .9', translate: '0 0', offset: .8 }, { scale: '1 1' }], .26);
  }
  /** They know how now, or it is of no more use. */
  private untold(who?: Who): void {
    for (const w of who === undefined ? BOTH : [who]) {
      const { tip, holder: h } = this.sides[w];
      if (who !== undefined) this.learned.add(`${h.n} ${h.kind}`);
      tip?.classList.add('gone');
    }
  }

  private ram(who: Who): void {
    const s = this.sides[who], foe = this.sides[other(who)], { t } = this;
    s.busy = t + RESTS;
    if (foe.lands > t) {
      // The other is on the way too: they meet, and both fly back.
      const meets = foe.lands - t;
      this.later = this.later.filter(l => l !== foe.hit);
      foe.lands = 0;
      this.after(meets, () => this.cue({ kind: 'clash' }));
      for (const w of BOTH) this.bounce(w, this.gap / 2);
      return;
    }
    const way = who ? -1 : 1, first = leads(this.wins), hard = first === null ? .6 : first === who ? 1 : .3;
    s.lands = t + RAMS;
    s.score.classList.add('up'); foe.score.classList.remove('up');
    // It takes a run-up. Whoever is behind bounces off.
    const back = hard < .5 ? -14 : 0;
    this.move(s.score, [{ translate: '0 0' }, { translate: `${px(-way * 5)} 0`, scale: '.85 1.1', offset: .1 }, { translate: `${px(way * this.gap)} 0`, scale: '1.1 .95', offset: RAMS / RESTS }, { translate: `${px(way * back)} ${px(back ? -8 : 0)}`, rotate: `${back ? -way * 25 : 0}deg`, scale: '1 1', offset: .75 }, { translate: '0 0', rotate: '0deg' }], RESTS, { easing: 'linear' });
    s.hit = this.after(RAMS, () => {
      s.lands = 0;
      foe.busy = this.t + .14 + .2 * hard;
      this.cue({ kind: 'shove', who, hard });
      const far = lerp(3, 24, hard), turn = lerp(4, 38, hard);
      this.move(foe.score, [{ translate: '0 0' }, { translate: `${px(way * far)} ${px(-far * .4)}`, rotate: `${way * turn}deg`, offset: .22 }, { translate: `${px(way * far * .5)} 0`, rotate: `${-way * turn * .3}deg`, offset: .6 }, { translate: '0 0', rotate: '0deg' }], lerp(.2, .5, hard));
      // A bot doesn't take that lying down.
      if (foe.holder.kind === 'bot') this.after(.55, () => { if (this.voting && s.holder.kind !== 'bot') this.ram(other(who)); });
    });
  }
  /** Out to the middle, into the other, and back. */
  private bounce(who: Who, far: number): void {
    const way = who ? -1 : 1, s = this.sides[who];
    s.busy = this.t + RESTS; s.lands = 0;
    this.move(s.score, [{ translate: '0 0' }, { translate: `${px(way * far)} 0`, scale: '1.1 .95', offset: RAMS / RESTS }, { translate: `${px(-way * 10)} ${px(-9)}`, rotate: `${-way * 22}deg`, scale: '1 1', offset: .65 }, { translate: '0 0', rotate: '0deg' }], RESTS, { easing: 'linear' });
  }
}
