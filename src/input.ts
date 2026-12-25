import { DualSenses, Finger, Lamp } from './dualsense';
import { clamp } from './grid';
import { Phone } from './phone';
import { brandOf, type Brand } from './prompts';
import { Rumble, type Feel } from './rumble';
import { Stick } from './stick';
import type { Steering } from './player';

export type Device = 'keys' | 'touch' | 'pad';
type Press = 'pause' | 'restart' | 'confirm' | 'back' | 'cancel' | 'feel' | 'left' | 'right' | 'go';

const DASH_KEYS = ['Space', 'ShiftLeft', 'ShiftRight'];
const KEY_PRESSES: Readonly<Record<string, Press>> = {
  KeyP: 'pause', Escape: 'pause', KeyR: 'restart', Enter: 'confirm', KeyQ: 'back', Backspace: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
};

// Button numbers of the browser's "standard" gamepad layout.
export const DASH_BUTTONS = [0, 5, 7]; // A or Cross, the right bumper, the right trigger.
export const SOUTH = 0, EAST = 1, NORTH = 3, START = 9;
const UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const DEAD_ZONE = .2;
/** How far a stick goes over before it counts as a press in a menu, and how far back before it can be one again. */
const OVER = .5, BACK = .3;

/** Which way a controller points, from its D-pad or else its left stick. */
export interface PadRead { x: number; y: number }
/** Null if it can't be used. Only the standard layout: a wheel's or a joystick's axes can rest hard over to one side. */
export function readPad(p: Gamepad): PadRead | null {
  if (!p.connected || p.mapping !== 'standard') return null;
  const down = (i: number) => Number(p.buttons[i]?.pressed ?? false);
  const x = down(RIGHT) - down(LEFT), y = down(DOWN) - down(UP);
  if (x || y) return { x, y };
  const tilt = Math.hypot(p.axes[0], p.axes[1]);
  if (tilt <= DEAD_ZONE) return { x: 0, y: 0 };
  // Starts from nothing at the edge of the dead zone, so a light touch swims slowly.
  const k = clamp((tilt - DEAD_ZONE) / (1 - DEAD_ZONE)) / tilt;
  return { x: p.axes[0] * k, y: p.axes[1] * k };
}

/**
 * Keyboard, mouse, touch and controller as one: which way to swim, whether to dash, and menu presses.
 * A mouse points at where to swim; a finger on the sea gets a stick under it.
 * Call `poll` at the start of each animation frame and `drop` at its end.
 */
export class Input {
  /** What the player last used, for showing the right prompts. */
  device: Device;
  /** The make of the controller last used. */
  brand: Brand = 'xbox';
  /** The controller in use has just gone. */
  lost = false;
  readonly stick = new Stick();
  /** What the player feels in the controller last used, under its right trigger, and in a phone, and the light it has. */
  readonly rumble = new Rumble();
  readonly fine = new DualSenses();
  readonly finger = new Finger();
  readonly lamp = new Lamp();
  readonly phone = new Phone();
  private used = -1;
  private receiving?: Gamepad;
  private readonly keys = new Set<string>();
  private readonly presses = new Set<Press>();
  private pointer: PointerEvent | null = null;
  private dashPointer: number | null = null;
  /** A dash tapped since the last frame, even if it was let go again before this one. */
  private dashQueued = false;
  private readonly pad = { x: 0, y: 0, dash: false, south: false, start: false, back: false, north: false, left: false, right: false };
  /** A dash button held through a restart does nothing until it is let go. */
  private padHeld = false;

  constructor(canvas: HTMLElement, dash: HTMLElement, device: Device, page: EventTarget = window) {
    this.device = device;
    page.addEventListener('keydown', e => this.keyDown(e as KeyboardEvent));
    page.addEventListener('keyup', e => {
      const { code } = e as KeyboardEvent;
      // Or letting go of dash would press the focused menu button.
      if (code === 'Space') e.preventDefault();
      this.keys.delete(code);
    });
    page.addEventListener('blur', () => this.clear());

    canvas.addEventListener('pointerdown', e => {
      if (this.pointer || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      this.pointer = e;
      this.device = e.pointerType === 'touch' ? 'touch' : 'keys';
      if (this.device === 'touch') this.stick.put(e.clientX, e.clientY);
    });
    canvas.addEventListener('pointermove', e => {
      if (this.pointer?.pointerId !== e.pointerId) return;
      this.pointer = e;
      if (this.stick.held) this.stick.move(e.clientX, e.clientY);
    });
    canvas.addEventListener('lostpointercapture', e => {
      if (this.pointer?.pointerId !== e.pointerId) return;
      this.pointer = null;
      this.stick.drop();
    });
    dash.addEventListener('pointerdown', e => {
      dash.setPointerCapture(e.pointerId);
      this.dashPointer = e.pointerId;
      this.dashQueued = true;
    });
    dash.addEventListener('lostpointercapture', e => { if (this.dashPointer === e.pointerId) this.dashPointer = null; });
  }

  private keyDown(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Enter and Space would also click a focused menu button; the game answers them itself.
    if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Enter') e.preventDefault();
    if (e.repeat) return;
    this.device = 'keys';
    this.keys.add(e.code);
    if (DASH_KEYS.includes(e.code)) this.dashQueued = true;
    const press = KEY_PRESSES[e.code];
    if (press) this.presses.add(press);
  }

  /** Reads the controllers, which send no events for their sticks and buttons. */
  poll(): void {
    const { pad } = this, before = { dash: pad.dash, south: pad.south, start: pad.start, back: pad.back, north: pad.north, left: pad.left, right: pad.right };
    pad.x = pad.y = 0;
    pad.dash = pad.south = pad.start = pad.back = pad.north = false;
    let reach = 0;
    const pads: Gamepad[] = [];
    for (const p of this.fine.pads()) {
      const read = readPad(p);
      if (!read) continue;
      pads.push(p);
      const down = (i: number) => p.buttons[i]?.pressed ?? false;
      const far = Math.hypot(read.x, read.y);
      if (far || DASH_BUTTONS.some(down) || down(START) || down(EAST) || down(NORTH)) { this.brand = brandOf(p.id); this.used = p.index; }
      if (far > reach) { reach = far; pad.x = read.x; pad.y = read.y; }
      pad.dash ||= DASH_BUTTONS.some(down);
      pad.south ||= down(SOUTH);
      pad.start ||= down(START);
      pad.back ||= down(EAST);
      pad.north ||= down(NORTH);
    }
    if (reach || pad.dash || pad.start || pad.back || pad.north) this.device = 'pad';
    pad.left = pad.x < -(before.left ? BACK : OVER);
    pad.right = pad.x > (before.right ? BACK : OVER);
    if (!pad.dash) this.padHeld = false;
    else if (!before.dash) this.dashQueued = true;
    if (pad.start && !before.start) this.presses.add('pause').add('confirm');
    if (pad.back && !before.back) this.presses.add('back').add('cancel');
    if (pad.north && !before.north) this.presses.add('feel');
    if (pad.south && !before.south) this.presses.add('go');
    if (pad.left && !before.left) this.presses.add('left');
    if (pad.right && !before.right) this.presses.add('right');
    // Let go before this frame's events. Otherwise two wireless controllers
    // can keep reading (and advancing) the same waveform.
    const next = this.device === 'pad' ? pads.find(p => p.index === this.used) : undefined;
    if (this.receiving && (!next || this.receiving.index !== next.index)) {
      this.fine.of(this.receiving)?.release();
      this.still();
      if (!next && this.device === 'pad') this.lost = true;
    }
    this.receiving = next;
    this.fine.match(pads);
  }

  /** Something happened that the player feels: how hard, 0 to 1, from the left (-1) to the right (1), and how heavy, 0 to 1. */
  feel(what: Feel, k = 1, side = 0, heft = .5): void {
    if (this.device === 'touch') { this.phone.play(what, k, heft); return; }
    // The heart only shows, in the light: again and again in the hands, it wears on them.
    if (what !== 'heart') this.rumble.play(what, k, side, heft);
    this.finger.feel(what); this.lamp.feel(what, k);
  }
  /** Nothing is felt any more. */
  still(): void { this.rumble.stop(); this.finger.stop(); this.lamp.stop(); this.phone.stop(); }

  /** Sends what is felt. Once each animation frame, after everything in it has happened. */
  shake(dt: number): void {
    const pad = this.receiving;
    const fine = this.fine.of(pad);
    this.rumble.tick(dt, pad, fine);
    this.finger.tick(dt, fine);
    this.lamp.tick(dt, fine);
  }

  /** Whether a finger is on the dash button. */
  get dashHeld(): boolean { return this.dashPointer !== null; }

  /** Whether any of these was pressed since the last frame. */
  pressed(...any: Press[]): boolean { return any.some(p => this.presses.has(p)); }

  /** `towards` turns a spot on the page into how far off it is from the fish, in world pixels. */
  steering(towards: (x: number, y: number) => { x: number; y: number }): Steering {
    const { keys, pad, pointer } = this;
    const fast = this.dashQueued || this.dashPointer !== null || (pad.dash && !this.padHeld) || DASH_KEYS.some(k => keys.has(k));
    const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
    const x = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const y = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
    if (x || y) return { x, y, fast };
    if (pad.x || pad.y || !pointer) return { x: pad.x, y: pad.y, fast };
    if (this.stick.held) return { ...this.stick.push, fast };
    const to = towards(pointer.clientX, pointer.clientY);
    return Math.hypot(to.x, to.y) < 7 ? { x: 0, y: 0, fast } : { x: to.x / 38, y: to.y / 38, fast };
  }

  /** Forgets taps nobody took, so none waits for a later frame. */
  drop(): void {
    this.presses.clear();
    this.dashQueued = false;
    this.lost = false;
  }

  /** Lets go of everything. */
  clear(): void {
    this.drop();
    this.still();
    this.fine.rest();
    this.keys.clear();
    this.pointer = null;
    this.stick.drop();
    this.dashPointer = null;
    this.padHeld = this.pad.dash;
  }
}
