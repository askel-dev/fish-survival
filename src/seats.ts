import { DualSenses, Finger, Lamp, isDualSense, type Grip, type Light } from './dualsense';
import { DASH_BUTTONS, EAST, NORTH, START, readPad, type PadRead } from './input';
import { clamp } from './grid';
import { brandOf, type Brand } from './prompts';
import type { Steering } from './player';
import { Rumble, type Feel, type Level } from './rumble';

/** Only physical controls appear in Seats.all. The bot takes no device. */
export type SeatId = 'left' | 'right' | `pad${number}` | 'bot';
/** `start` and `north` are a controller's own: in a menu `start` does what `go` does, in the sea it pauses; `north` sets how strongly it is felt. */
export type SeatPress = 'left' | 'right' | 'up' | 'down' | 'go' | 'back' | 'start' | 'north';
export interface Seat { readonly id: SeatId; readonly kind: 'left' | 'right' | 'pad'; readonly brand: Brand }

const WAYS = ['left', 'right', 'up', 'down'] as const;
type Way = typeof WAYS[number];
const HALVES = {
  left: { KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'go', KeyQ: 'back' },
  right: { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'go', Backspace: 'back' },
} as const satisfies Record<'left' | 'right', Record<string, SeatPress>>;
const KEYS = new Map<string, readonly [SeatId, SeatPress]>(
  (['left', 'right'] as const).flatMap(half => Object.entries(HALVES[half]).map(([code, what]) => [code, [half, what]] as const)));
const PAUSE = ['KeyP', 'Escape'];
/** How far a stick goes over before it counts as a press in a menu, and how far back before it can be one again. */
const OVER = .5, BACK = .3;

/**
 * The hunter's trigger is a gun's. A light pull shows where the lunge would go, for as long as it is held; at `EDGE` it
 * comes up against something, and past `FIRE` it goes off. Eased back to `RESET` it can aim again, without letting go.
 */
const AIM = .2, RELEASE = .1, RESET = .5, EDGE = .62, FIRE = .85;
/** How hard a trigger that can't push back buzzes by the time it is at the edge. */
const TENSE = .3;
/**
 * `aims`: pulled, and not gone off yet. `fired`: until it is eased back. `again`: eased back, and it aims as soon as the hunter can.
 * `off`: cancelled, until it is let go. `edge`: it has been felt. `down`: the hunter has been told it is pressed.
 */
interface Trigger { at: 'aims' | 'fired' | 'again' | 'off'; edge: boolean; down: boolean }
interface Held {
  readonly seat: Seat; readonly down: Set<SeatPress>; readonly fresh: Set<SeatPress>;
  stick: PadRead | null; stale: boolean;
  /** What its player feels. A keyboard has none. */
  readonly rumble: Rumble; readonly finger: Finger; readonly lamp: Lamp;
  pad?: Gamepad; trigger?: Trigger; cancel?: boolean; shoulder?: boolean;
}
const holder = (seat: Seat): Held => ({ seat, down: new Set(), fresh: new Set(), stick: null, stale: false, rumble: new Rumble(), finger: new Finger(), lamp: new Lamp() });

/**
 * The controls of two players on one computer, each their own. `Input` is for one, and takes whatever is touched last.
 * Call `poll` at the start of each animation frame and `drop` at its end.
 */
export class Seats {
  private readonly halves = { left: holder({ id: 'left', kind: 'left', brand: 'xbox' }), right: holder({ id: 'right', kind: 'right', brand: 'xbox' }) };
  private readonly pads = new Map<SeatId, Held>();
  /** Controllers that can do more than the browser's own rumble. */
  readonly fine = new DualSenses();
  private gone: SeatId[] = [];
  private pausing = false;

  constructor(page: EventTarget = window) {
    page.addEventListener('keydown', e => this.key(e as KeyboardEvent, true));
    page.addEventListener('keyup', e => this.key(e as KeyboardEvent, false));
    page.addEventListener('blur', () => this.clear());
  }

  /** Both halves of the keyboard, then the controllers plugged in now. */
  get all(): readonly Seat[] { return [this.halves.left, this.halves.right, ...this.pads.values()].map(h => h.seat); }
  /** P, Escape or a controller's Start, since the last frame. */
  get paused(): boolean { return this.pausing; }
  /** Controllers that went away since the last frame. */
  get lost(): readonly SeatId[] { return this.gone; }

  private held(id: SeatId): Held | undefined { return id === 'left' || id === 'right' ? this.halves[id] : this.pads.get(id); }

  private key(e: KeyboardEvent, down: boolean): void {
    const mine = KEYS.get(e.code);
    // One player may rest a finger on Ctrl or Alt while the other swims, so for their own keys those don't matter. With the
    // Command key down a Mac never tells of a key let go, which would stay held. Letting go always counts.
    if (down && (e.metaKey || (!mine && (e.ctrlKey || e.altKey)))) return;
    // They would scroll the page, or click a focused button.
    if (mine) e.preventDefault();
    if (down && e.repeat) return;
    if (down && PAUSE.includes(e.code)) this.pausing = true;
    if (!mine) return;
    const h = this.halves[mine[0] as 'left' | 'right'];
    if (down) { h.down.add(mine[1]); h.fresh.add(mine[1]); } else h.down.delete(mine[1]);
  }

  /** Reads the controllers, which send no events for their sticks and buttons. */
  poll(): void {
    const here = new Set<SeatId>();
    for (const p of this.fine.pads()) {
      const stick = readPad(p);
      if (!stick) continue;
      const id: SeatId = `pad${p.index}`, on = (i: number) => i === 7 && typeof p.buttons[i]?.value === 'number'
        ? p.buttons[i].value >= .5
        : p.buttons[i]?.pressed ?? false;
      here.add(id);
      // One held down as it is plugged in, or through a `clear`, does nothing until it is let go.
      const h: Held = this.pads.get(id) ?? { ...holder({ id, kind: 'pad', brand: brandOf(p.id) }), stale: true };
      this.pads.set(id, h);
      h.pad = p;
      const pressure = p.buttons[7]?.value ?? 0;
      const cancel = on(4) || on(6);
      h.cancel = cancel && !h.stale && !h.shoulder;
      h.shoulder = cancel;
      const now = new Set<SeatPress>(), far = (way: Way) => (h.down.has(way) ? BACK : OVER);
      if (stick.x < -far('left')) now.add('left');
      if (stick.x > far('right')) now.add('right');
      if (stick.y < -far('up')) now.add('up');
      if (stick.y > far('down')) now.add('down');
      if (DASH_BUTTONS.some(on)) now.add('go');
      if (on(EAST)) now.add('back');
      if (on(START)) now.add('start');
      if (on(NORTH)) now.add('north');
      const buttons = (['go', 'back', 'start', 'north'] as const).filter(what => now.has(what));
      if (h.stale) for (const what of buttons) now.delete(what);
      if (!buttons.length && pressure < RELEASE && !cancel) h.stale = false;
      for (const what of now) if (!h.down.has(what)) h.fresh.add(what);
      if (h.fresh.has('start')) this.pausing = true;
      h.down.clear();
      for (const what of now) h.down.add(what);
      h.stick = stick;
    }
    for (const [id, h] of [...this.pads]) if (!here.has(id)) { h.rumble.stop(); this.pads.delete(id); this.gone.push(id); }
  }

  steering(id: SeatId): Steering {
    const h = this.held(id);
    if (!h) return { x: 0, y: 0, fast: false };
    // A tap between two frames still counts, even if it was let go again.
    const on = (what: SeatPress) => h.down.has(what) || h.fresh.has(what), fast = on('go');
    if (h.seat.kind === 'pad') return { x: h.stick?.x ?? 0, y: h.stick?.y ?? 0, fast };
    return { x: Number(h.down.has('right')) - Number(h.down.has('left')), y: Number(h.down.has('down')) - Number(h.down.has('up')), fast };
  }

  /** Read once per play frame, only for the hunter. A face button or bumper still attacks on release. `ready`: it could aim now. */
  hunt(id: SeatId, aiming: boolean, ready: boolean): Steering & { cancel: boolean } {
    const h = this.held(id), input = this.steering(id);
    const cancel = this.pressed(id, 'back') || !!h?.cancel;
    if (!h?.pad || h.stale || h.seat.brand === 'nintendo') return { ...input, cancel };
    const value = h.pad.buttons[7]?.value ?? 0;
    if (!h.trigger && value >= AIM && !aiming) h.trigger = { at: 'aims', edge: false, down: false };
    const trigger = h.trigger;
    if (!trigger) return { ...input, cancel };
    if (aiming && trigger.at === 'again') trigger.at = 'aims';
    if (value < RELEASE) {
      h.trigger = undefined;
      return { ...input, fast: false, cancel: cancel || trigger.at === 'aims' };
    }
    if (cancel) trigger.at = 'off';
    if (value < RESET) { trigger.edge = false; if (trigger.at === 'fired') trigger.at = 'again'; }
    const full = value >= FIRE;
    // The hunter aims on a press and lunges on its release. One held since before it could aim is let go for a frame, to be a
    // press again. One eased back says nothing until it can, or it would complain of having no bubble.
    const fast = trigger.at !== 'off' && trigger.at !== 'fired' && (aiming ? !full : ready ? !trigger.down : full || trigger.at === 'aims');
    trigger.down = fast;
    // A squeeze straight to the stop still needs one press before its release.
    if (full && (fast || aiming) && trigger.at !== 'off') trigger.at = 'fired';
    // A trigger that pushes back does this by itself.
    if (aiming && trigger.at === 'aims' && !this.fine.of(h.pad)) {
      h.rumble.hum({ trigger: TENSE * clamp((value - AIM) / (EDGE - AIM)) ** 2 });
      if (!trigger.edge && value >= EDGE) { trigger.edge = true; h.rumble.play('edge'); }
    }
    return { ...input, fast, cancel };
  }
  /** How far the hunter's trigger is on its way to going off, 0 to 1, or nothing if they aim with a button. */
  pull(id: SeatId): number | undefined {
    const h = this.pads.get(id);
    return h?.trigger && clamp((h.pad?.buttons[7]?.value ?? 0) / FIRE);
  }

  /** Something happened that this player feels: how hard, 0 to 1, from the left (-1) to the right (1), and how heavy, 0 to 1. */
  feel(id: SeatId, what: Feel, k = 1, side = 0, heft = .5): void {
    const h = this.pads.get(id);
    // The heart only shows, in the light: again and again in the hands, it wears on them.
    if (what !== 'heart') h?.rumble.play(what, k, side, heft);
    h?.finger.feel(what); h?.lamp.feel(what, k);
  }
  /** Something goes on that this player feels. Said again each frame it does. */
  hum(id: SeatId, level: Partial<Level>, side = 0): void { this.pads.get(id)?.rumble.hum(level, side); }
  /** How this player's right trigger pushes back, this frame. */
  resist(id: SeatId, grip: Grip): void { this.pads.get(id)?.finger.resist(grip); }
  /** The light on this player's controller, this frame: whose it is, and how frightened their fish (`Lamp`). */
  own(id: SeatId, light: Light): void { this.pads.get(id)?.lamp.own(light); }
  dread(id: SeatId, fear: number, solid = false): void { this.pads.get(id)?.lamp.dread(fear, solid); }
  /** This is a DualSense the page may not speak to yet, so it only rumbles. The browser asks the player for that, on a click (`link`). */
  unlinked(id: SeatId): boolean {
    const theirs = [...this.pads.values()].filter(h => h.pad && isDualSense(h.pad.id)), h = this.pads.get(id);
    // With as many allowed as there are, it is only not known yet which is which.
    return !!h && theirs.includes(h) && this.fine.can && theirs.length > this.fine.count && !this.fine.of(h.pad);
  }
  link(): void { void this.fine.ask(); }
  /** Sends what is felt. Once each animation frame, after everything in it has happened. */
  shake(dt: number): void {
    const all = [...this.pads.values()];
    this.fine.match(all.flatMap(h => h.pad ?? []));
    for (const h of all) {
      const fine = this.fine.of(h.pad);
      h.rumble.tick(dt, h.pad, fine);
      h.finger.tick(dt, fine);
      h.lamp.tick(dt, fine);
    }
  }
  /** Nobody feels anything any more. */
  still(): void { for (const h of this.pads.values()) { h.rumble.stop(); h.finger.stop(); h.lamp.stop(); } }

  /** Whether it was pressed since the last frame. */
  pressed(id: SeatId, what: SeatPress): boolean { return this.held(id)?.fresh.has(what) ?? false; }

  /** Forgets presses nobody took, so none waits for a later frame. */
  drop(): void {
    for (const h of [this.halves.left, this.halves.right, ...this.pads.values()]) h.fresh.clear();
    this.gone = [];
    this.pausing = false;
  }

  /** On to something else in the sea: presses are over, also a dash held down, but whoever holds a direction still means it. */
  settle(): void {
    this.drop();
    for (const h of [this.halves.left, this.halves.right]) for (const what of ['go', 'back'] as const) h.down.delete(what);
    for (const h of this.pads.values()) { h.stale = true; h.trigger = undefined; }
  }

  /** Lets go of everything. */
  clear(): void {
    this.drop();
    this.still();
    this.fine.rest();
    for (const h of [this.halves.left, this.halves.right]) h.down.clear();
    for (const h of this.pads.values()) { h.stale = true; h.stick = null; h.trigger = undefined; }
  }
}
