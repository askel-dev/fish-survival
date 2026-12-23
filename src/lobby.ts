import './lobby.css';
import { orangeFish } from './cast';
import { arrow, controller, keyboard, push, tick, waves } from './devices';
import { aboveOf, drawAbove } from './fish-above';
import { clamp, lerp } from './grid';
import pill from './pill-on.svg?raw';
import { P } from './palette';
import { picture, prompt } from './prompts';
import type { Seat, SeatId, SeatPress, Seats } from './seats';
import { species } from './species';

/* ------------------------------------------------------------------ who is who. No page needed. */

export interface Player {
  readonly n: 1 | 2;
  readonly seat: SeatId;
  /** Over by the hunter (-1), by the fish (1), or between them (0). */
  readonly side: -1 | 0 | 1;
  /** Off to play without a second player. Only while there is none. */
  readonly alone: boolean;
  readonly ready: boolean;
}
/** `no` is a press that can't be done: a side that is settled, or ready with nobody picked. */
export interface Happening { readonly n: 1 | 2; readonly what: 'join' | 'swim' | 'ready' | 'back' | 'leave' | 'no' }
type Writable<T> = { -readonly [K in keyof T]: T[K] };

/** In one frame a player swims first and then gets ready, and whoever wants out gets the last word. */
const ORDER = ['up', 'down', 'left', 'right', 'go', 'start', 'back'] as const satisfies readonly SeatPress[];

/** The rules of joining: whoever presses is in, picks a side, and gets ready. Who has nobody to play with can go down and play alone. */
export class Joining {
  /** In the order they came. */
  players: readonly Writable<Player>[] = [];
  private deaf = false;

  on(side: -1 | 1): Player | undefined { return this.players.find(p => p.side === side); }

  /** Who is who, once both sides are taken and both players are ready. */
  get start(): { fish: SeatId; hunter: SeatId } | null {
    const hunter = this.on(-1), fish = this.on(1);
    return hunter?.ready && fish?.ready ? { fish: fish.seat, hunter: hunter.seat } : null;
  }

  /** Who plays alone, once they are ready. */
  get solo(): SeatId | null { const me = this.players.find(p => p.alone); return me?.ready ? me.seat : null; }

  act(seat: SeatId, pressed: SeatPress): Happening | null {
    if (this.start || this.solo) return null;
    const what = pressed === 'start' ? 'go' : pressed;
    const me = this.players.find(p => p.seat === seat);
    if (!me) {
      if (what !== 'go' || this.players.length === 2) return null;
      const n = this.players.some(p => p.n === 1) ? 2 : 1;
      // Company after all.
      for (const p of this.players) p.alone = false;
      this.players = [...this.players, { n, seat, side: 0, alone: false, ready: false }];
      return { n, what: 'join' };
    }
    const { n } = me;
    if (what === 'back') {
      if (me.ready) me.ready = false; else if (me.side) me.side = 0; else if (me.alone) me.alone = false; else return this.leave(me);
      return { n, what: 'back' };
    }
    if (what === 'go') {
      if (!me.side && !me.alone) return { n, what: 'no' };
      me.ready = !me.ready;
      return { n, what: me.ready ? 'ready' : 'back' };
    }
    if (me.ready) return null;
    if (what === 'up' || what === 'down') {
      const alone = what === 'down';
      if (me.alone === alone || this.players.length === 2) return null;
      me.alone = alone;
      me.side = 0;
      return { n, what: 'swim' };
    }
    me.alone = false;
    const to = clamp(me.side + (what === 'left' ? -1 : 1), -1, 1) as Player['side'];
    if (to === me.side) return null;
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
    const all = seats.all, out = this.players.filter(p => !all.some(s => s.id === p.seat)).map(p => this.leave(p));
    if (this.deaf) { this.deaf = false; return out; }
    for (const { id } of all) for (const what of ORDER) {
      const did = seats.pressed(id, what) ? this.act(id, what) : null;
      if (did) out.push(did);
    }
    return out;
  }

  /** Another match: everyone stays who they were, and gets ready anew. */
  again(): void {
    for (const p of this.players) p.ready = false;
    // The press that brought them here is still fresh, and isn't one for this screen.
    this.deaf = true;
  }
}

/* ------------------------------------------------------------------ the screen */

/** Each player's own colour. */
export const COLOURS = { 1: '#ffbe70', 2: '#f3a3e0' } as const;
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
const pillOf = (n: 1 | 2) => `url("data:image/svg+xml,${encodeURIComponent(pill.replaceAll('#ffbe70', COLOURS[n]))}")`;

const cap = (key: string, text: string) => { const k = document.createElement('kbd'); k.dataset.key = key; k.textContent = text; return k; };
const thing = ({ kind, brand }: Seat) => (kind === 'pad' ? controller(brand) : keyboard(kind));
const nameOf = (s: Seat) => thing(s).ariaLabel ?? '';
const goOn = ({ kind, brand }: Seat) => (kind === 'pad' ? prompt('south', brand) : kind === 'left' ? cap('Space', 'Space') : cap('Enter', 'Enter'));
const WASD = { left: 'A', down: 'S', right: 'D' } as const;
const wayOn = ({ kind }: Seat, way: keyof typeof WASD) => (kind === 'pad' ? push(way) : kind === 'right' ? arrow(way) : cap(`Key${WASD[way]}`, WASD[way]));

/** The game for one: the orange fish, and smaller ones to eat. */
function hunt(): HTMLCanvasElement {
  const W = 59, H = 24, at = new Uint32Array(W * H), small = aboveOf(species.find(s => s.id === 'reef-0')!, 9);
  const put = (x0: number, y0: number) => (x: number, y: number, c: number) => { const i = x0 + x, j = y0 + y; if (c && i > 0 && j > 0 && i < W - 1 && j < H - 1) at[j * W + i] = c; };
  drawAbove(orangeFish(30), 0, 1, 0, put(18, 12));
  for (const [x, y] of [[42, 6], [51, 12], [42, 18]]) drawAbove(small, 0, x, 0, put(x, y));
  return picture(W, H, '', (x, y) => at[y * W + x] || ((x && at[y * W + x - 1]) || (x < W - 1 && at[y * W + x + 1]) || at[(y - 1) * W + x] || at[(y + 1) * W + x] ? P.sea[8] : 0));
}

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

const PLACES = { '-1': 'hammerhead', 0: 'choosing', 1: 'orange fish' } as const;
const placeOf = (p: Player) => (p.alone ? 'alone' : PLACES[p.side]);
interface Token { readonly key: string; readonly el: HTMLElement; readonly left: HTMLElement; readonly right: HTMLElement; readonly go: HTMLElement }

/**
 * The screen before a match for two: whoever presses a button is in, and swims their controls over to the hunter on
 * the left or to the fish on the right. As long as nobody else is in, they can go down and play alone. Nothing on it
 * is written but P1 and P2. The sea and the animals behind it are drawn elsewhere, from `stands`.
 */
export class Lobby {
  /** What the players did since the last tick, for sounds. */
  events: readonly Happening[] = [];
  private readonly joining = new Joining();
  private readonly beasts = (['hunter', 'fish'] as const).map(side => ({ side, up: 0, off: 0, x: 0, y: 0, wide: 0 }));
  private readonly el: HTMLElement;
  private readonly stages = [group('Hammerhead', box('stage'), 'img'), group('Orange fish', box('stage'), 'img')];
  private readonly docks = [group('Hammerhead', box('dock')), group('Orange fish', box('dock'))];
  private readonly lanes = box('lanes');
  private readonly waiting = document.createElement('ul');
  /** Down below, for whoever plays alone: the way there, or once they went, their controls. */
  private readonly alone = group('Alone', box('alone'));
  /** A DualSense that only rumbles: a click has the browser ask whether the page may do more with it. */
  private readonly link = press('link', 'Connect the DualSense', () => this.seats.link(), box('quake', waves(), controller('playstation')), box('nudge', prompt('mouse')));
  private readonly middle = group('Joining', box('middle', this.lanes, this.waiting, this.link, this.alone));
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
  get solo(): SeatId | null { return this.joining.solo; }
  /** Who is P1 and who is P2, in the order they came. */
  get players(): readonly Player[] { return this.joining.players; }
  reseat(n: 1 | 2, seat: SeatId): void { this.joining.reseat(n, seat); }

  open(): void {
    this.joining.again();
    this.clicks = [];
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
      const p = joining.on(b.side === 'hunter' ? -1 : 1) ?? (b.side === 'fish' ? joining.players.find(p => p.alone) : undefined);
      b.up = lerp(b.up, p ? 1 : 0, 1 - Math.exp(-dt * 5));
      b.off = lerp(b.off, p?.ready ? 1 : 0, 1 - Math.exp(-dt * 7));
    }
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
    const el = box('token', left, box('holds', thing(seat), who), right, go);
    el.role = 'group';
    el.style.setProperty('--mine', COLOURS[n]); el.style.setProperty('--pill', pillOf(n));
    return { key, el, left, right, go };
  }

  /** Puts every player where they belong, if anything changed. Those that were elsewhere swim over. */
  private lay(): void {
    const { players } = this, all = this.seats.all, now = JSON.stringify([players, all, this.seats.unlinked]);
    if (now === this.shown) return;
    this.shown = now;
    const before = new Map([...this.tokens.values()].map(({ el }) => [el, el.getBoundingClientRect()]));
    for (const [n, { el }] of this.tokens) if (!players.some(p => p.n === n)) { el.remove(); this.tokens.delete(n); }
    for (const p of players) {
      const seat = all.find(s => s.id === p.seat);
      if (!seat) continue;
      const key = seat.id + seat.brand, old = this.tokens.get(p.n);
      if (old?.key !== key) { old?.el.remove(); this.tokens.set(p.n, this.tokenFor(p.n, seat, key)); }
      const { el, left, right, go } = this.tokens.get(p.n)!;
      el.dataset.side = String(p.side);
      el.classList.toggle('lone', p.alone);
      el.classList.toggle('ready', p.ready);
      el.ariaLabel = `P${p.n}, ${nameOf(seat)}`;
      left.ariaLabel = `P${p.n}: ${PLACES[p.side > 0 ? 0 : '-1']}`; right.ariaLabel = `P${p.n}: ${PLACES[p.side < 0 ? 0 : 1]}`;
      go.ariaLabel = `P${p.n}: ready`; go.ariaPressed = String(p.ready);
      go.replaceChildren(p.ready ? tick() : goOn(seat));
      go.classList.toggle('nudge', !p.ready);
      const home = p.alone ? this.alone : p.side < 0 ? this.docks[0] : p.side > 0 ? this.docks[1] : this.lanes;
      if (el.parentElement !== home) home.append(el);
    }
    const [one] = players, seat = players.length === 1 && all.find(s => s.id === one.seat);
    this.alone.hidden = !seat;
    if (seat && one.alone) this.alone.replaceChildren(hunt(), this.tokens.get(one.n)!.el);
    else if (seat) this.alone.replaceChildren(press('', `P${one.n}: alone`, () => this.click(seat.id, 'down'), hunt(), box('nudge', wayOn(seat, 'down'))));
    this.link.hidden = !this.seats.unlinked;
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
    const { players } = this, all = this.seats.all, full = players.length === 2 || players.some(p => p.alone);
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
    const last = !this.alone.hidden ? this.alone : !this.link.hidden ? this.link : this.waiting;
    const over = () => last.getBoundingClientRect().bottom > this.middle.getBoundingClientRect().bottom - 7 * unit();
    for (let i = rows.length - 1; i > 1 && over(); i--) rows[i].hidden = true;
  }

  /** Says what changed to those who can't see it. */
  private tell(): void {
    const news: string[] = [];
    for (const n of [1, 2] as const) {
      const p = this.players.find(p => p.n === n), is = p ? `P${n}, ${placeOf(p)}${p.ready ? ', ready' : ''}` : '';
      if (is !== (this.told.get(n) ?? '')) news.push(is || `P${n} left`);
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
