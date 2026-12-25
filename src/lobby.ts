import './lobby.css';
import { BOT_NAMES, type BotLevel } from './bot';
import { controller, keyboard, push, robot, strength, tick, waves } from './devices';
import { clamp, lerp } from './grid';
import pill from './pill-on.svg?raw';
import { prompt } from './prompts';
import type { Seat, SeatId, SeatPress, Seats } from './seats';

/* ------------------------------------------------------------------ who is who. No page needed. */

export interface Player {
  readonly n: 1 | 2;
  readonly seat: SeatId;
  /** Over by the hunter (-1), by the fish (1), or between them (0). */
  readonly side: -1 | 0 | 1;
  readonly ready: boolean;
}
/** `no` is a press that can't be done: a side that is settled, or ready with nobody picked. */
export interface Happening { readonly n: 1 | 2; readonly what: 'join' | 'swim' | 'ready' | 'back' | 'leave' | 'no' | 'tune' }
type Writable<T> = { -readonly [K in keyof T]: T[K] };

/** In one frame a player swims first and then gets ready, and whoever wants out gets the last word. */
const ORDER = ['up', 'down', 'left', 'right', 'go', 'start', 'back'] as const satisfies readonly SeatPress[];

/** The next stronger bot, or the next weaker. They go round: past the strongest comes the weakest. */
const besides = (level: BotLevel, way: 'up' | 'down') => ((level + (way === 'up' ? 0 : 1)) % 3 + 1) as BotLevel;

/** The rules of joining: whoever presses is in, picks a side, and gets ready. */
export class Joining {
  /** In the order they came. */
  players: readonly Writable<Player>[] = [];
  botLevel: BotLevel;
  private deaf = false;

  constructor(level: BotLevel = 2) {
    this.botLevel = level;
  }

  on(side: -1 | 1): Player | undefined { return this.players.find(p => p.side === side); }

  /** Who is who, once both sides are taken and both players are ready. */
  get start(): { fish: SeatId; hunter: SeatId } | null {
    const hunter = this.on(-1), fish = this.on(1);
    return hunter?.ready && fish?.ready ? { fish: fish.seat, hunter: hunter.seat } : null;
  }

  act(seat: SeatId, pressed: SeatPress): Happening | null {
    if (seat === 'bot' || this.start) return null;
    const what = pressed === 'start' ? 'go' : pressed;
    const me = this.players.find(p => p.seat === seat);
    const bot = this.players.find(p => p.seat === 'bot');
    if (!me) {
      if (what !== 'go') return null;
      if (this.players.length === 2) {
        if (!bot) return null;
        this.dismissBot();
      }
      const n = this.players.some(p => p.n === 1) ? 2 : 1;
      this.players = [...this.players, { n, seat, side: 0, ready: false }];
      return { n, what: 'join' };
    }
    const { n } = me;
    if (what === 'back') {
      if (me.ready) me.ready = false;
      else if (bot) { this.dismissBot(); return { n: bot.n, what: 'leave' }; }
      else if (me.side) me.side = 0;
      else return this.leave(me);
      return { n, what: 'back' };
    }
    if (what === 'go') {
      if (!me.side) return { n, what: 'no' };
      me.ready = !me.ready;
      return { n, what: me.ready ? 'ready' : 'back' };
    }
    // Up on an empty opposite side summons a ready bot; if P1 was already ready, start immediately.
    if (what === 'up' && me.side && this.players.length === 1) {
      const botN: 1 | 2 = n === 1 ? 2 : 1;
      this.players = [me, { n: botN, seat: 'bot', side: me.side === 1 ? -1 : 1, ready: true }];
      return { n: botN, what: me.ready ? 'ready' : 'join' };
    }
    // From then on up and down go round the bots.
    if (bot && !me.ready && (what === 'up' || what === 'down')) {
      this.botLevel = besides(this.botLevel, what);
      return { n: bot.n, what: 'tune' };
    }
    if (me.ready) return null;
    if (what !== 'left' && what !== 'right') return null;
    const to = clamp(me.side + (what === 'left' ? -1 : 1), -1, 1) as Player['side'];
    if (to === me.side) return null;
    if (to === 0 && bot) this.dismissBot();
    const other = this.players.find(p => p !== me && p.side === to);
    if (to && other) {
      // One hunter, one fish: a taken side is a swap, unless whoever is there has settled.
      if (other.ready) return { n, what: 'no' };
      other.side = to === 1 ? -1 : 1;
    }
    me.side = to;
    return { n, what: 'swim' };
  }

  /** During a match a player went on with other controls. */
  reseat(n: 1 | 2, seat: SeatId): void { const me = this.players.find(p => p.n === n); if (me) me.seat = seat; }

  private leave(me: Player): Happening {
    this.players = this.players.filter(p => p !== me);
    return { n: me.n, what: 'leave' };
  }

  /** Takes in a frame's presses, and lets go of those whose controller is gone. */
  read(seats: Pick<Seats, 'all' | 'pressed'>): Happening[] {
    const all = seats.all, out = this.players.filter(p => p.seat !== 'bot' && !all.some(s => s.id === p.seat)).map(p => this.leave(p));
    if (out.length) this.dismissBot();
    if (this.deaf) { this.deaf = false; return out; }
    for (const { id } of all) {
      const horiz = seats.pressed(id, 'left') || seats.pressed(id, 'right');
      for (const what of ORDER) {
        if (horiz && (what === 'up' || what === 'down')) continue;
        const did = seats.pressed(id, what) ? this.act(id, what) : null;
        if (did) out.push(did);
      }
    }
    return out;
  }

  private dismissBot(): void { this.players = this.players.filter(p => p.seat !== 'bot'); }

  /** Back in the lobby, a friend can join again. */
  again(): void {
    this.dismissBot();
    for (const p of this.players) p.ready = false;
    // The press that brought them here is still fresh, and isn't one for this screen.
    this.deaf = true;
  }
}

/* ------------------------------------------------------------------ the screen */

/** Each player's own colour, as either animal. So neither is like the orange fish. */
export const COLOURS = { 1: '#c8f060', 2: '#f3a3e0' } as const;
export interface Stand {
  readonly side: 'hunter' | 'fish';
  /** Risen from the deep (0) to the light (1), as someone takes it. */
  readonly up: number;
  /** Surging ahead (1), as they are ready. */
  readonly off: number;
  /** The spot kept for its middle, in page pixels, and how wide the room there is. */
  readonly x: number; readonly y: number; readonly wide: number;
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const unit = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 3;
export const pillOf = (n: 1 | 2) => `url("data:image/svg+xml,${encodeURIComponent(pill.replaceAll('#ffbe70', COLOURS[n]))}")`;

const cap = (key: string, text: string) => { const k = document.createElement('kbd'); k.dataset.key = key; k.textContent = text; return k; };
const thing = ({ kind, brand }: Seat) => (kind === 'pad' ? controller(brand) : keyboard(kind));
const nameOf = (s: Seat) => thing(s).ariaLabel ?? '';
export const goOn = ({ kind, brand }: Pick<Seat, 'kind' | 'brand'>) => (kind === 'pad' ? prompt('south', brand) : kind === 'left' ? cap('Space', 'Space') : Object.assign(cap('ShiftRight', 'Shift'), { ariaLabel: 'Right Shift' }));
const WAYS = { left: { left: 'A', down: 'S', right: 'D', up: 'W' }, right: { left: 'J', down: 'K', right: 'L', up: 'I' } } as const;
const wayOn = ({ kind }: Seat, way: keyof typeof WAYS.left) => (kind === 'pad' ? push(way) : cap(`Key${WAYS[kind][way]}`, WAYS[kind][way]));

function box(className: string, ...inside: Node[]): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.append(...inside);
  return el;
}
/** A picture that can be clicked. It is out of the tab order: the keys that would press it are the players' own. */
function press(className: string, name: string, does: () => void, ...inside: Node[]): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button'; b.tabIndex = -1; b.className = `press ${className}`; b.ariaLabel = name; b.onclick = does;
  b.append(...inside);
  return b;
}
function group(name: string, el: HTMLElement, role = 'group'): HTMLElement { el.role = role; el.ariaLabel = name; return el; }

const BOT_KEY = 'fish-survival.bot';
function loadBotLevel(): BotLevel {
  try {
    const v = Number(localStorage.getItem(BOT_KEY));
    if (v === 1 || v === 2 || v === 3) return v;
  } catch { /* Unavailable storage falls back to default. */ }
  return 2;
}
function saveBotLevel(level: BotLevel): void {
  try { localStorage.setItem(BOT_KEY, String(level)); } catch { /* Lasts until the page closes. */ }
}

const PLACES = { '-1': 'hammerhead', 0: 'choosing', 1: 'orange fish' } as const;
const placeOf = (p: Player) => PLACES[p.side];
/** The bot's place: up and down roll another one into its window, and the bars beside it tell how strong it is. */
interface Reel { readonly key: string; readonly el: HTMLElement; readonly up: HTMLElement; readonly down: HTMLElement; readonly bot: HTMLElement; readonly window: HTMLElement; readonly bars: HTMLElement; level: BotLevel }
interface Token { readonly key: string; readonly el: HTMLElement; readonly left: HTMLElement; readonly right: HTMLElement; readonly go: HTMLElement; readonly link: HTMLElement }

/**
 * The screen before a match for two: whoever presses a button is in, and swims their controls over to the hunter on
 * the left or to the fish on the right. With a side picked, up calls in a bot.
 * The sea and the animals behind it are drawn elsewhere, from `stands`.
 */
export class Lobby {
  /** What the players did since the last tick, for sounds. */
  events: readonly Happening[] = [];
  private readonly joining = new Joining(loadBotLevel());
  private savedLevel: BotLevel = this.joining.botLevel;
  private readonly beasts = (['hunter', 'fish'] as const).map(side => ({ side, up: 0, off: 0, x: 0, y: 0, wide: 0 }));
  private readonly el: HTMLElement;
  private readonly stages = [group('Hammerhead', box('stage'), 'img'), group('Orange fish', box('stage'), 'img')];
  private readonly docks = [group('Hammerhead', box('dock')), group('Orange fish', box('dock'))];
  private reel: Reel | null = null;
  private readonly lanes = box('lanes');
  private readonly waiting = document.createElement('ul');
  private readonly middle = group('Joining', box('middle', this.lanes, this.waiting));
  private readonly news = box('unseen');
  private readonly tokens = new Map<1 | 2, Token>();
  private readonly told = new Map<1 | 2, string>();
  private clicks: Happening[] = [];
  private shown = '';
  private listed = '';
  private escaped = false;

  constructor(root: HTMLElement, private readonly seats: Seats) {
    this.news.role = 'status';
    this.waiting.ariaLabel = 'Press to join';
    this.el = box('lobby', this.stages[0], this.docks[0], this.middle, this.stages[1], this.docks[1], this.news);
    this.el.hidden = true;
    // A clicked button would keep the focus, and light up at the next key.
    this.el.addEventListener('mousedown', e => e.preventDefault());
    root.append(this.el);
    addEventListener('keydown', e => { if (e.code === 'Escape' && !e.repeat && !this.el.hidden) this.escaped = true; });
    new ResizeObserver(() => this.fit()).observe(this.el);
  }

  get stands(): readonly Stand[] { return this.beasts; }
  get start(): { fish: SeatId; hunter: SeatId } | null { return this.joining.start; }
  /** Who is P1 and who is P2, in the order they came. */
  get players(): readonly Player[] { return this.joining.players; }
  get botLevel(): BotLevel { return this.joining.botLevel; }
  reseat(n: 1 | 2, seat: SeatId): void { this.joining.reseat(n, seat); }

  open(): void {
    this.joining.again();
    this.clicks = [];
    this.events = [];
    this.escaped = false;
    this.told.clear();
    this.shown = '';
    for (const b of this.beasts) b.off = 0;
    this.el.hidden = false;
    this.lay();
    this.fit();
  }
  close(): void { this.el.hidden = true; this.events = []; }

  /** Once a frame, between `seats.poll` and `seats.drop`. */
  tick(dt: number): void {
    if (this.el.hidden) return;
    const { joining } = this, did = [...this.clicks, ...joining.read(this.seats)];
    this.clicks = [];
    // Both halves of the keyboard share Escape: it undoes for whoever came last.
    const last = this.escaped && joining.players.filter(p => p.seat === 'left' || p.seat === 'right').at(-1), undone = last && joining.act(last.seat, 'back');
    if (undone) did.push(undone);
    this.escaped = false;
    this.events = did;
    this.lay();
    for (const { n, what } of did) if (what === 'no') this.shake(n);
    for (const b of this.beasts) {
      const p = joining.on(b.side === 'hunter' ? -1 : 1);
      b.up = lerp(b.up, p ? 1 : 0, 1 - Math.exp(-dt * 5));
      b.off = lerp(b.off, p?.ready ? 1 : 0, 1 - Math.exp(-dt * 7));
    }
  }

  undo(): void {
    const last = this.players.filter(p => p.seat !== 'bot').at(-1);
    if (last) this.click(last.seat, 'back');
  }

  private click(seat: SeatId, what: SeatPress): void {
    const did = this.joining.act(seat, what);
    if (did) this.clicks.push(did);
  }

  private shake(n: 1 | 2): void {
    const u = unit();
    if (!still()) this.tokens.get(n)?.el.animate({ translate: [0, -2, 2, -1, 0].map(k => `${k * u}px`) }, { duration: 240, easing: 'steps(5)' });
  }

  private tokenFor(n: 1 | 2, seat: Seat, key: string): Token {
    const who = document.createElement('span');
    who.className = 'who'; who.textContent = `P${n}`;
    const way = (to: 'left' | 'right') => press(`way ${to}`, '', () => this.click(seat.id, to), wayOn(seat, to));
    const left = way('left'), right = way('right'), go = press('go', '', () => this.click(seat.id, 'go'));
    // A DualSense that only rumbles shakes in their hands: a click on it has the browser ask whether the page may do more with it.
    const link = press('link', `P${n}: connect the DualSense`, () => this.seats.link(), waves(), box('nudge', prompt('mouse')));
    const el = box('token', left, box('holds', thing(seat), who, link), right, go);
    el.role = 'group';
    el.style.setProperty('--mine', COLOURS[n]); el.style.setProperty('--pill', pillOf(n));
    return { key, el, left, right, go, link };
  }

  private reelFor(seat: Seat, key: string, level: BotLevel): Reel {
    const way = (to: 'up' | 'down') => press(`way ${to}`, '', () => this.click(seat.id, to), wayOn(seat, to));
    const up = way('up'), down = way('down'), window = box('window', robot(level)), bars = box('bars', strength(level));
    const bot = press('bot-is', '', () => this.click(seat.id, 'up'), window, bars);
    return { key, el: group('Bot', box('opponent', up, box('holds', bot), down, box('go', tick()))), up, down, bot, window, bars, level };
  }

  /** The next bot comes in from the side of the key that called it, and pushes the last one out. */
  private roll(reel: Reel, level: BotLevel): void {
    const up = level === besides(reel.level, 'up'), last = reel.window.firstElementChild!, next = robot(level);
    reel.level = level;
    reel.window.replaceChildren(next);
    reel.bars.replaceChildren(strength(level));
    if (still()) return;
    const u = unit(), far = (up ? -30 : 30) * u, timing = { duration: 240, easing: 'cubic-bezier(.3, .7, .3, 1)' };
    last.ariaHidden = 'true';
    reel.window.append(last);
    next.animate({ translate: [`0 ${far}px`, `0 ${-Math.sign(far) * 2 * u}px`, '0 0'], offset: [0, .75, 1] }, timing);
    last.animate({ translate: ['0 0', `0 ${-far}px`, `0 ${-far}px`], offset: [0, .75, 1] }, timing).finished.then(() => last.remove(), () => last.remove());
    (up ? reel.up : reel.down).animate({ translate: [`0 ${2 * u}px`, '0 0'] }, { duration: 240, easing: 'steps(2, jump-none)' });
  }

  /** Puts every player where they belong, if anything changed. Those that were elsewhere swim over. */
  private lay(): void {
    const { players } = this, all = this.seats.all, level = this.joining.botLevel;
    if (level !== this.savedLevel) {
      this.savedLevel = level;
      saveBotLevel(level);
    }
    const now = JSON.stringify([players, all, players.map(p => this.seats.unlinked(p.seat)), level]);
    if (now === this.shown) return;
    this.shown = now;
    const before = new Map([...this.tokens.values()].map(({ el }) => [el, el.getBoundingClientRect()]));
    for (const [n, { el }] of this.tokens) if (!players.some(p => p.n === n && p.seat !== 'bot')) { el.remove(); this.tokens.delete(n); }
    for (const p of players) {
      const seat = all.find(s => s.id === p.seat);
      if (!seat) continue;
      const key = seat.id + seat.brand, old = this.tokens.get(p.n);
      if (old?.key !== key) { old?.el.remove(); this.tokens.set(p.n, this.tokenFor(p.n, seat, key)); }
      const { el, left, right, go, link } = this.tokens.get(p.n)!;
      link.hidden = !this.seats.unlinked(p.seat);
      el.dataset.side = String(p.side);
      el.classList.toggle('ready', p.ready);
      el.ariaLabel = `P${p.n}, ${nameOf(seat)}`;
      left.ariaLabel = `P${p.n}: ${PLACES[p.side > 0 ? 0 : '-1']}`; right.ariaLabel = `P${p.n}: ${PLACES[p.side < 0 ? 0 : 1]}`;
      go.ariaLabel = `P${p.n}: ready`; go.ariaPressed = String(p.ready);
      go.replaceChildren(p.ready ? tick() : goOn(seat));
      go.classList.toggle('nudge', !p.ready);
      const home = p.side < 0 ? this.docks[0] : p.side > 0 ? this.docks[1] : this.lanes;
      if (el.parentElement !== home) home.append(el);
    }
    const bot = players.find(p => p.seat === 'bot'), human = players.find(p => p.seat !== 'bot');
    const seat = human?.side && (bot || players.length === 1) ? all.find(s => s.id === human.seat) : undefined;
    if (human && seat) {
      const key = seat.id + seat.brand;
      if (this.reel?.key !== key) { this.reel?.el.remove(); this.reel = this.reelFor(seat, key, level); }
      const { reel } = this, n = human.n === 1 ? 2 : 1, dock = this.docks[human.side === 1 ? 0 : 1];
      if (reel.level !== level) this.roll(reel, level);
      reel.el.classList.toggle('bot', !!bot);
      reel.el.classList.toggle('starting', !!this.start);
      reel.el.dataset.level = String(level);
      reel.el.style.setProperty('--pill', pillOf(n));
      reel.up.classList.toggle('nudge', !bot);
      reel.up.ariaLabel = bot ? `Bot: ${BOT_NAMES[besides(level, 'up')]}` : `Play against a bot as the ${placeOf(human)}`;
      reel.down.ariaLabel = `Bot: ${BOT_NAMES[besides(level, 'down')]}`;
      reel.bot.ariaLabel = bot ? `${BOT_NAMES[level]} bot, ${placeOf(bot)}` : reel.up.ariaLabel;
      // Gone and back in the middle of a roll, it shows only the bot that came in.
      if (reel.el.parentElement !== dock) { reel.window.replaceChildren(reel.window.firstElementChild!); dock.append(reel.el); }
    } else this.reel?.el.remove();
    this.list();
    this.tell();
    if (still()) return;
    const u = unit();
    for (const { el } of this.tokens.values()) {
      const was = before.get(el), is = el.getBoundingClientRect();
      if (!was?.width || Math.hypot(was.x - is.x, was.y - is.y) < 1) continue;
      const dx = Math.round((was.x - is.x) / u) * u, dy = Math.round((was.y - is.y) / u) * u;
      el.animate({ translate: [`${dx}px ${dy}px`, '0 0'] }, { duration: 220, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    }
  }

  /** Shows what could still join. A browser tells of a controller only once a button on it is pressed, so one always waits. */
  private list(): void {
    const { players } = this, all = this.seats.all, full = players.length === 2;
    const free = full ? [] : all.filter(s => !players.some(p => p.seat === s.id)), pad = full || free.some(s => s.kind === 'pad');
    const now = JSON.stringify([free, pad]);
    if (now !== this.listed) {
      this.listed = now;
      const row = (inside: HTMLElement) => { const li = document.createElement('li'); li.append(inside); return li; };
      const both = (s: Seat) => [thing(s), box('nudge', goOn(s))];
      this.waiting.replaceChildren(...free.map(s => row(press('', nameOf(s), () => this.click(s.id, 'go'), ...both(s)))));
      if (!pad) this.waiting.append(row(box('press', ...both({ id: 'pad0', kind: 'pad', brand: 'xbox' }))));
    }
    // With more controllers than there is room for, the last go unseen. They can still join.
    const rows = [...this.waiting.children] as HTMLElement[];
    for (const li of rows) li.hidden = false;
    // P1 stands a little above what is measured here, so some room is kept.
    const over = () => this.waiting.getBoundingClientRect().bottom > this.middle.getBoundingClientRect().bottom - 7 * unit();
    for (let i = rows.length - 1; i > 1 && over(); i--) rows[i].hidden = true;
  }

  /** Says what changed to those who can't see it. */
  private tell(): void {
    const news: string[] = [];
    for (const n of [1, 2] as const) {
      const p = this.players.find(p => p.n === n), was = this.told.get(n) ?? '';
      const is = p ? `${p.seat === 'bot' ? `Bot, ${BOT_NAMES[this.joining.botLevel]}` : 'P' + n}, ${placeOf(p)}${p.ready ? ', ready' : ''}` : '';
      if (is !== was) news.push(is || `${was.startsWith('Bot,') ? 'Bot' : `P${n}`} left`);
      this.told.set(n, is);
    }
    if (news.length) this.news.textContent = news.join('. ');
  }

  /** Lays the screen out for the window, in art pixels: beside each other while there is room, else the animals on top. */
  private fit(): void {
    if (this.el.hidden) return;
    const w = this.el.clientWidth / unit();
    this.el.dataset.fit = w >= 368 ? 'wide' : w >= 292 ? 'close' : 'tall';
    this.list();
    this.beasts.forEach((b, i) => {
      const r = this.stages[i].getBoundingClientRect();
      b.x = r.x + r.width / 2; b.y = r.y + r.height * .56; b.wide = r.width;
    });
  }
}
