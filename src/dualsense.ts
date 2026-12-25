import { clamp, lerp } from './grid';
import { RATE, type Feel, type Fine, type Rumble } from './rumble';
import { strength } from './touch';

/*
 * A DualSense, spoken to directly (WebHID: Chrome and Edge, and Electron). It has a voice coil in each grip, which plays
 * a waveform, and triggers that push back. The browser's own rumble reaches neither.
 *
 * Sony documents none of this. The layouts are those the community found: the triggers' in Nielk1's TriggerEffectGenerator,
 * the waveform's as DS5Dongle and chiaki-ng send it. By cable the coils are a sound card instead, so there only the
 * triggers are used, and the grips rumble as on any other controller. The light beside its touchpad shines either way.
 *
 * Wireless, whatever is sent makes it report in a long form (0x31) until it is switched off. Chrome on Windows can't read
 * that one of a DualSense, and its gamepad stays as it last was, so there it is read here too (`DualSenses.pads`).
 */

interface HidReport { readonly reportId: number }
interface HidDevice extends EventTarget {
  readonly opened: boolean; readonly vendorId: number; readonly productId: number;
  readonly collections: readonly { readonly outputReports?: readonly HidReport[] }[];
  open(): Promise<void>; sendReport(id: number, data: Uint8Array): Promise<void>;
}
interface Hid extends EventTarget { getDevices(): Promise<HidDevice[]>; requestDevice(options: { filters: { vendorId: number; productId: number }[] }): Promise<HidDevice[]> }
const hid = (): Hid | undefined => (globalThis.navigator as (Navigator & { hid?: Hid }) | undefined)?.hid;

const SONY = 0x054c, MODELS = [0x0ce6, 0x0df2]; // The DualSense and the DualSense Edge.
const isOne = (d: HidDevice): boolean => d.vendorId === SONY && MODELS.includes(d.productId);
/** Whether a controller is one, by the name the browser gives it. */
export const isDualSense = (id: string): boolean => /0ce6|0df2|dualsense/i.test(id);

/* ------------------------------------------------------------------ what is sent */

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
/** Wireless, a report ends in a checksum of it all, with its number and a byte the radio puts before that. */
export function sign(id: number, data: Uint8Array): Uint8Array {
  let crc = 0xffffffff;
  const take = (byte: number) => { crc = TABLE[(crc ^ byte) & 255] ^ (crc >>> 8); };
  take(0xa2); take(id);
  for (let i = 0; i < data.length - 4; i++) take(data[i]);
  new DataView(data.buffer, data.byteOffset).setUint32(data.length - 4, ~crc >>> 0, true);
  return data;
}

/** Samples in one packet, for either hand. */
export const BLOCK = 32;
const WAVE = 0x32;
/** Samples the controller keeps waiting, against a radio that stutters. */
const KEEPS = 64;
/** A packet of waveform: `samples` is left and right in turn. */
export function waveReport(count: number, samples: Int8Array): Uint8Array {
  const data = new Uint8Array(141);
  data.set([(count & 15) << 4, 0x91, 4, 0x66, KEEPS, KEEPS, count & 255, 0x92, BLOCK * 2]);
  data.set(new Uint8Array(samples.buffer, samples.byteOffset, BLOCK * 2), 9);
  return sign(WAVE, data);
}

/**
 * How a trigger feels. Its travel is in ten parts, and `push` and `shake` say how strong each of them is, 0 to 8. A `wall`
 * stands between two of the parts, and gives way with a snap.
 */
export type Grip = { readonly push: readonly number[] } | { readonly shake: readonly number[]; readonly hz: number } | { readonly wall: readonly [from: number, to: number, strength: number] };
const all = (strength: number): number[] => Array<number>(10).fill(strength);

export const SLACK: Grip = { push: all(0) };
/** By how many quarters of its bubbles are left. With none, it won't be pressed. */
const AIR: readonly Grip[] = [8, 5, 3, 2, 1].map(k => ({ push: all(k) }));
/** The water a dash pushes off against: the fewer bubbles are `left` of `most`, the stiffer, so a finger at rest can tell. */
export const airGrip = (left: number, most: number): Grip => AIR[Math.ceil(clamp(Math.floor(left + 1e-6) / most) * 4)];
/** The jaws draw in, `k` of it done, 0 to 1. In four steps, since each is a packet. */
const CHARGE: readonly Grip[] = [[2, 22], [4, 28], [6, 34], [8, 40]].map(([k, hz]) => ({ shake: all(k), hz }));
export const chargeGrip = (k: number): Grip => CHARGE[Math.min(3, Math.floor(clamp(k) * 4))];
export const GRIPS = {
  /**
   * A gun's trigger: loose while it aims, then a wall, which gives way well before the lunge fires (`FIRE` in seats.ts), or
   * what comes next would take its place before it snaps. It stands from before the pull: a quick one is over in the time it
   * takes to tell the controller anything.
   */
  ready: { wall: [5, 7, 8] },
  /** The hunter has no bubble: it won't go off. The first half stays light, or it would push out a finger that waits there to aim again. */
  empty: { push: [1, 1, 1, 1, 1, 8, 8, 8, 8, 8] },
  /** The lunge, against the water. When it misses, that is gone at once. */
  ride: { push: all(5) },
} as const satisfies Record<string, Grip>;

interface Step { readonly lasts: number; readonly grip: Grip }
/** What a trigger does by itself for a moment, over whatever it was. In time with the same in rumble.ts. */
const TRICKS: Partial<Record<Feel, readonly Step[]>> = {
  // The jaws kick shut, twice, and what is between them thrashes, less and less.
  bite: [
    { lasts: .09, grip: { push: all(8) } }, { lasts: .07, grip: SLACK }, { lasts: .13, grip: { push: all(8) } }, { lasts: .03, grip: SLACK },
    { lasts: .1, grip: { shake: all(8), hz: 14 } }, { lasts: .04, grip: { push: all(3) } },
    { lasts: .09, grip: { shake: all(6), hz: 21 } }, { lasts: .05, grip: { push: all(2) } },
    { lasts: .08, grip: { shake: all(4), hz: 12 } },
  ],
  // Caught: it shakes, and then there is nothing left to press against.
  bitten: [{ lasts: .22, grip: { shake: all(8), hz: 18 } }, { lasts: .2, grip: { shake: all(4), hz: 12 } }, { lasts: .3, grip: SLACK }],
  // The wall is gone, and there is nothing under the finger for a moment, before the jaws are drawn open.
  strike: [{ lasts: .07, grip: SLACK }],
  // The water gives way, and drags as long as the dash lasts.
  dash: [{ lasts: .05, grip: SLACK }, { lasts: .18, grip: { push: all(6) } }],
  // Two knocks against a door that stays shut.
  tired: [{ lasts: .04, grip: SLACK }, { lasts: .06, grip: { push: all(8) } }, { lasts: .04, grip: SLACK }],
  // A bubble comes in under the finger.
  air: [{ lasts: .15, grip: { shake: all(2), hz: 30 } }, { lasts: .04, grip: { push: all(6) } }],
};

/** As the controller is told it, `strength` being how much of it is wanted, 0 to 1. */
export function gripBytes(grip: Grip, strength = 1): number[] {
  // However little is wanted, what is there stays there.
  const much = (k: number) => (k && strength ? clamp(Math.round(k * strength), 1, 8) : 0);
  if ('wall' in grip) {
    const [from, to, k] = grip.wall, zones = 1 << from | 1 << to;
    return much(k) ? [0x25, zones & 255, zones >> 8, much(k) - 1, 0, 0, 0, 0, 0, 0, 0] : gripBytes(SLACK);
  }
  const shakes = 'shake' in grip;
  let zones = 0, force = 0;
  (shakes ? grip.shake : grip.push).forEach((k, i) => { if (much(k)) { zones |= 1 << i; force += (much(k) - 1) * 8 ** i; } });
  if (!zones) return [5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  return [shakes ? 0x26 : 0x21, zones & 255, zones >> 8, ...[0, 1, 2, 3].map(i => Math.floor(force / 256 ** i) & 255), 0, 0, shakes ? grip.hz : 0, 0];
}
/** Sets both triggers and leaves all else as it is. `count` is of the reports sent. */
export function gripReport(wireless: boolean, right: readonly number[], count = 0): { id: number; data: Uint8Array } {
  const data = new Uint8Array(wireless ? 77 : 47), at = wireless ? 2 : 0;
  if (wireless) data.set([(count & 15) << 4, 0x10]);
  // Only these two are set. That it isn't told to rumble also lets the coils play waveforms again.
  data[at] = 4 | 8;
  data.set(right, at + 10);
  data.set(gripBytes(SLACK), at + 21);
  return wireless ? { id: 0x31, data: sign(0x31, data) } : { id: 2, data };
}

/** Red, green and blue, 0 to 255. */
export type Light = readonly [red: number, green: number, blue: number];
/** The players' colours as a lamp has to be told them. The pale ones on the screen (`COLOURS` in lobby.ts) would all be white. */
export const LIGHTS = { 1: [110, 255, 0], 2: [255, 20, 120] } as const satisfies Record<1 | 2, Light>;
/** And the orange fish's own, for whoever plays alone. */
export const ORANGE: Light = [255, 80, 0];
/** The blue it has when nobody holds it. */
const IDLE: Light = [0, 0, 64];
const RED: Light = [255, 0, 0], WHITE: Light = [255, 255, 255], DARK: Light = [0, 0, 0];
const blend = (a: Light, b: Light, k: number): Light => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)].map(Math.round) as unknown as Light;

/** Sets the light and leaves all else as it is. Without a `light` it takes it over from the controller, which wireless has a show of its own on it. */
export function lightReport(wireless: boolean, light: Light | null, count = 0): { id: number; data: Uint8Array } {
  const data = new Uint8Array(wireless ? 77 : 47), at = wireless ? 2 : 0;
  if (wireless) data.set([(count & 15) << 4, 0x10]);
  if (light) { data[at + 1] = 4; data.set(light, at + 44); } else { data[at + 38] = 2; data[at + 41] = 2; }
  return wireless ? { id: 0x31, data: sign(0x31, data) } : { id: 2, data };
}

/* ------------------------------------------------------------------ what is read */

/** Sticks, -1 to 1, how far L2 and R2 are pulled, 0 to 1, and whether cross, circle, L1, R1 and Options are down. */
export interface Hold { readonly axes: readonly number[]; readonly pulls: readonly number[]; readonly down: readonly boolean[] }
export function readHold(id: number, d: DataView): Hold | null {
  // It has a short report when nobody has asked for more, and a long one that starts a byte later when wireless.
  const at = id === 0x31 ? 1 : 0, buttons = id === 0x31 ? 8 : id !== 1 ? -1 : d.byteLength < 20 ? 4 : 7;
  if (buttons < 0 || d.byteLength < buttons + 2) return null;
  // The short one has the triggers last.
  const pulls = buttons === 4 ? 7 : at + 4;
  const a = d.getUint8(buttons), b = d.getUint8(buttons + 1);
  return { axes: [0, 1, 2, 3].map(i => d.getUint8(at + i) / 127.5 - 1), pulls: [0, 1].map(i => (pulls + i < d.byteLength ? d.getUint8(pulls + i) / 255 : 0)), down: [a & 32, a & 64, b & 1, b & 2, b & 32].map(Boolean) };
}
/** The long wireless report, as the browser's standard layout has it. */
export function readLong(d: DataView): { axes: number[]; buttons: GamepadButton[] } {
  const [a, b, c] = [8, 9, 10].map(i => d.getUint8(i)), pulls = [5, 6].map(i => d.getUint8(i) / 255);
  // The D-pad is a clock of eight, from the top, and anything past that is nothing.
  const way = a & 15, towards = (...ways: number[]) => ways.includes(way);
  const down = [a & 32, a & 64, a & 16, a & 128, b & 1, b & 2, b & 4, b & 8, b & 16, b & 32, b & 64, b & 128, towards(7, 0, 1), towards(3, 4, 5), towards(5, 6, 7), towards(1, 2, 3), c & 1].map(Boolean);
  return {
    axes: [1, 2, 3, 4].map(i => d.getUint8(i) / 127.5 - 1),
    buttons: down.map((pressed, i) => ({ pressed, touched: pressed, value: i === 6 || i === 7 ? pulls[i - 6] : Number(pressed) })),
  };
}
const holdOf = (p: Gamepad): Hold => ({ axes: p.axes.slice(0, 4), pulls: [6, 7].map(i => p.buttons[i]?.value ?? 0), down: [0, 1, 4, 5, 9].map(i => p.buttons[i]?.pressed ?? false) });
const same = (a: Hold, b: Hold): boolean => a.axes.every((v, i) => Math.abs(v - b.axes[i]) < .12) && a.pulls.every((v, i) => Math.abs(v - b.pulls[i]) < .2) && a.down.every((v, i) => v === b.down[i]);
/** They can't be one: more than a stick on its way, which one of them tells of a little later. */
const apart = (a: Hold, b: Hold): boolean => a.axes.some((v, i) => Math.abs(v - (b.axes[i] ?? 0)) > .5)
  || a.pulls.some((v, i) => Math.abs(v - b.pulls[i]) > .5) || a.down.some((v, i) => v !== b.down[i]);
/** Somebody is doing something with it that the other one in the room is most likely not. */
const telling = (h: Hold): boolean => h.down.some(Boolean) || [...h.axes, ...h.pulls].some(v => Math.abs(v) > .4);

/* ------------------------------------------------------------------ one of them */

/** Seconds of waveform sent ahead, so that a slow frame isn't felt. It is also how late everything is. */
const AHEAD = .012;
/** Seconds it goes on sending nothing: starting again would swallow the first beat. */
const LINGERS = 3;
/** This many reports in a row that don't get through, and it is left to the browser's own rumble. */
const FAILS = 8;
/** Seconds between two changes of the light, so that they don't crowd out the waveform. */
const BLINK = .04;

export class DualSense implements Fine {
  hold: Hold | null = null;
  /** The last of its long reports, once it sends those. */
  private long: DataView | null = null;
  private readonly wireless: boolean;
  private readonly samples = new Int8Array(BLOCK * 2);
  private from: Rumble | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** When the next packet is due, and since when there has been nothing in them. */
  private due = 0; private quiet = 0;
  private waves = 0; private grips = 0; private failed = 0;
  /** What the right trigger was last told. */
  private grip = String(gripBytes(SLACK));
  /** What the light was last told, and when. */
  private light = ''; private lit = -1;

  constructor(readonly device: HidDevice) {
    this.wireless = device.collections.some(c => c.outputReports?.some(r => r.reportId === WAVE));
    device.addEventListener('inputreport', e => { const { reportId, data } = e as Event & { reportId: number; data: DataView }; this.hold = readHold(reportId, data) ?? this.hold; if (reportId === 0x31 && data.byteLength > 10) this.long = data; });
  }

  /** Whether it has gone over to long reports. */
  get far(): boolean { return !!this.long; }
  /** As a gamepad with this number, in place of the browser's own if it has one. */
  as(index: number, own?: Gamepad): Gamepad {
    return { index, id: own?.id ?? 'DualSense Wireless Controller', connected: true, mapping: 'standard', timestamp: performance.now(), vibrationActuator: own?.vibrationActuator ?? null, ...readLong(this.long!) } as unknown as Gamepad;
  }

  get plays(): boolean { return this.wireless && this.failed < FAILS; }
  /** By cable the light had better not flicker: whatever is sent might cut the plain rumble off. */
  get steady(): boolean { return !this.wireless; }

  play(from: Rumble): void {
    if (from !== this.from) { this.from = from; this.quiet = 0; }
    if (this.timer !== undefined || from.silent) return;
    this.due = performance.now() / 1000;
    this.quiet = 0;
    this.pump();
  }
  private pump = (): void => {
    this.timer = undefined;
    const now = performance.now() / 1000, from = this.from!;
    // After a long wait it goes on from here, rather than making up for it.
    if (this.due < now - AHEAD) this.due = now;
    while (this.due < now + AHEAD) {
      this.quiet = from.silent ? this.quiet + BLOCK / RATE : 0;
      from.render(this.samples);
      this.device.sendReport(WAVE, waveReport(this.waves++, this.samples)).then(() => { this.failed = 0; }, () => { this.failed++; });
      this.due += BLOCK / RATE;
    }
    if (this.quiet < LINGERS && this.plays) this.timer = setTimeout(this.pump, 6);
  };

  /** How the right trigger feels from now on. */
  resist(grip: Grip): void {
    const bytes = gripBytes(grip, strength());
    if (String(bytes) === this.grip) return;
    this.grip = String(bytes);
    const { id, data } = gripReport(this.wireless, bytes, this.grips++);
    // One that didn't get through is said again, or the trigger would stay as it was until the next change.
    this.device.sendReport(id, data).catch(() => { this.grip = ''; });
  }

  /** The colour of its light from now on. Said again each frame, since it may have to wait for the next. */
  shine(light: Light, atOnce = false): void {
    const now = performance.now() / 1000;
    if (String(light) === this.light || (!atOnce && this.light && now - this.lit < BLINK)) return;
    const send = (to: Light | null) => { const { id, data } = lightReport(this.wireless, to, this.grips++); this.device.sendReport(id, data).catch(() => {}); };
    if (!this.light) send(null);
    this.light = String(light); this.lit = now;
    send(light);
  }
  /** The page goes away, and what it was told would stay. */
  leave(): void { this.resist(SLACK); if (this.light) this.shine(IDLE, true); }
  /** Nobody is known to hold it any more. */
  release(): void { clearTimeout(this.timer); this.timer = undefined; this.from = null; this.leave(); }
}

/** What is under one player's right finger: how it is from now on, and what happens to it meanwhile. */
export class Finger {
  private grip: Grip = SLACK;
  private steps: readonly Step[] = [];
  private age = 0;
  /** Something happened. Most things are felt in the grips alone. */
  feel(what: Feel): void { const steps = TRICKS[what]; if (steps) { this.steps = steps; this.age = 0; } }
  /** How it is this frame. Said again each frame, or it goes slack. */
  resist(grip: Grip): void {
    // A bubble can return just as the player aims. The wall has to be there
    // on that first squeeze, even if the recharge shake hasn't finished.
    if (this.steps === TRICKS.air && !AIR.includes(grip)) this.steps = [];
    this.grip = grip;
  }
  stop(): void { this.steps = []; this.grip = SLACK; }
  tick(dt: number, device?: DualSense): void {
    let end = 0;
    const step = this.steps.find(s => (end += s.lasts) > this.age + 1e-6);
    this.age += dt;
    device?.resist(step?.grip ?? this.grip);
    this.grip = SLACK;
  }
}

/** Seconds one heartbeat glows. Only one flash for each, or there would be more in a second than is safe to look at. */
const GLOWS = .32;
/** How much of its own colour goes as the fear grows, so that the red stands out. */
const DIMS = .75;
/** Caught: seconds of white, and then of nothing, for as long as its heart gives out (`bitten` in rumble.ts). */
const FLASH = .1, OUT = 1.5;
/** Steps a light that doesn't beat goes to red in. */
const SHADES = 8;

/** The light on one player's controller: their own colour, and what the fish they steer is going through. */
export class Lamp {
  private mine: Light = IDLE;
  private fear = 0; private solid = false;
  private beat = 0; private age = OUT;
  /** Whose it is, and how frightened, 0 to 1. In the pull of the jaws it is `solid`. Both said again each frame. */
  own(light: Light): void { this.mine = light; }
  dread(fear: number, solid = false): void { this.fear = clamp(fear); this.solid = solid; }
  /** Something happened. Most things are only felt. */
  feel(what: Feel, k = 1): void { if (what === 'heart') this.beat = k; else if (what === 'bitten') { this.age = 0; this.beat = 0; } }
  stop(): void { this.beat = 0; this.age = OUT; }
  private colour(steady: boolean): Light {
    const { mine, fear, age } = this;
    if (age < OUT) return age < FLASH && !steady ? WHITE : DARK;
    if (steady || this.solid) return blend(mine, RED, Math.round(fear * SHADES) / SHADES);
    return blend(blend(mine, DARK, DIMS * fear), RED, this.beat);
  }
  tick(dt: number, device?: DualSense): void {
    device?.shine(this.colour(device.steady || (calmer?.matches ?? false)));
    this.beat = Math.max(0, this.beat - dt / GLOWS); this.age += dt;
    this.mine = IDLE; this.fear = 0; this.solid = false;
  }
}
/** Whoever wants less motion gets no flashes either. */
const calmer = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

/* ------------------------------------------------------------------ all of them */

/** Frames a controller and a device have to do the same before they are taken to be one. */
const SURE = 3;
/** Frames in a row they have to be apart before they are taken not to be one after all. */
const DOUBTS = 20;
/** Numbers from here on are for those the browser has no working gamepad for. Its own start at 0. */
const OURS = 100;
/**
 * Those the player has let the page speak to. A browser asks once, on a click (`ask`), and remembers; Electron can say yes
 * for them. It doesn't tell which of its gamepads is which device: with two of them that is seen from what they do.
 */
export class DualSenses {
  private all: DualSense[] = [];
  private readonly pairs = new Map<number, DualSense>();
  private readonly alike = new Map<DualSense, { index: number; frames: number }>();
  /** Frames each controller has been apart from its device, and devices it turned out not to be. */
  private readonly doubts = new Map<number, number>();
  private readonly wrong = new Map<number, Set<DualSense>>();
  private readonly opening = new Set<HidDevice>();
  /** The browser doesn't hear one that sends long reports. */
  private readonly deaf = /Windows/.test(globalThis.navigator?.userAgent ?? '');
  private ours = OURS;

  constructor() {
    const h = hid();
    if (!h) return;
    h.addEventListener('connect', () => void this.find());
    // Allowed on another tab meanwhile: no event tells of that.
    globalThis.addEventListener?.('focus', () => void this.find());
    h.addEventListener('disconnect', e => {
      const { device } = e as Event & { device: HidDevice };
      this.all = this.all.filter(d => d.device !== device);
      for (const [index, d] of this.pairs) if (d.device === device) this.part(index);
    });
    // Triggers and lights would stay as they are after the page has gone.
    globalThis.addEventListener?.('pagehide', () => { for (const d of this.all) d.release(); });
    void this.find();
  }

  /** Whether there is a way to speak to one at all, and how many there are. */
  get can(): boolean { return !!hid(); }
  get count(): number { return this.all.length; }

  /** Has the browser ask the player. Only on a click or a key. */
  async ask(): Promise<void> {
    try { await hid()?.requestDevice({ filters: MODELS.map(productId => ({ vendorId: SONY, productId })) }); } catch { /* Then not. */ }
    await this.find();
  }
  private async find(): Promise<void> {
    const devices = await hid()!.getDevices().catch(() => []);
    for (const device of devices) {
      if (!isOne(device) || this.opening.has(device) || this.all.some(d => d.device === device)) continue;
      this.opening.add(device);
      try { if (!device.opened) await device.open(); this.all.push(new DualSense(device)); } catch { /* Something else holds it. */ }
      this.opening.delete(device);
    }
  }

  /** The controllers there are: those of the browser, and in place of any it no longer hears, what they say here. Once each frame. */
  pads(): Gamepad[] {
    const given = [...(navigator.getGamepads?.() ?? [])].filter(p => !!p);
    if (!this.deaf) return given;
    // It was already like that when the page came, so no gamepad will ever move with it. It gets a number of its own.
    const known = new Set(this.pairs.values());
    for (const d of this.all) if (d.far && !known.has(d)) this.pair(this.ours++, d);
    const own = [...this.pairs].filter(([index]) => index >= OURS);
    // Those it leaves behind never move again. With more than that, one may be somebody's who still has to allow it.
    const left = given.filter(p => isDualSense(p.id) && !this.pairs.has(p.index)), dead = left.length <= own.length ? left : [];
    return [
      ...given.filter(p => !dead.includes(p)).map(p => { const d = this.pairs.get(p.index); return d?.far ? d.as(p.index, p) : p; }),
      ...own.map(([index, d]) => d.as(index)),
    ];
  }

  private pair(index: number, d: DualSense): void { this.pairs.set(index, d); this.doubts.delete(index); this.alike.delete(d); }
  private part(index: number): void { this.pairs.get(index)?.release(); this.pairs.delete(index); this.doubts.delete(index); }

  /** Which of the controllers is which. Once each frame, with all that are there. */
  match(pads: readonly Gamepad[]): void {
    const theirs = pads.filter(p => isDualSense(p.id)), here = (index: number) => theirs.some(p => p.index === index);
    for (const index of [...this.pairs.keys()]) if (!here(index)) this.part(index);
    for (const index of [...this.wrong.keys()]) if (!here(index)) this.wrong.delete(index);
    // The only one there was may have been taken for another, which shows as soon as somebody plays.
    for (const p of theirs) {
      const d = this.pairs.get(p.index);
      if (!d?.hold) continue;
      const doubts = apart(d.hold, holdOf(p)) ? (this.doubts.get(p.index) ?? 0) + 1 : 0;
      this.doubts.set(p.index, doubts);
      if (doubts < DOUBTS) continue;
      this.part(p.index);
      this.wrong.set(p.index, (this.wrong.get(p.index) ?? new Set()).add(d));
    }
    const taken = new Set(this.pairs.values()), free = this.all.filter(d => !taken.has(d)), open = theirs.filter(p => !this.pairs.has(p.index));
    if (!free.length || !open.length) return;
    // Only one of each is left, and none is still to come.
    if (free.length === 1 && open.length === 1 && this.all.length === theirs.length && !this.opening.size && !this.wrong.get(open[0].index)?.has(free[0])) { this.pair(open[0].index, free[0]); return; }
    for (const d of free) {
      const fits = d.hold && telling(d.hold) ? open.filter(p => same(d.hold!, holdOf(p))) : [];
      // Two that do the same say nothing.
      const only = fits.length === 1 && free.filter(o => o.hold && same(o.hold, holdOf(fits[0]))).length === 1 ? fits[0].index : -1, was = this.alike.get(d);
      if (only < 0) { this.alike.delete(d); continue; }
      const frames = was?.index === only ? was.frames + 1 : 1;
      this.alike.set(d, { index: only, frames });
      if (frames >= SURE) { this.pair(only, d); return; }
    }
  }
  of(pad?: Gamepad | null): DualSense | undefined { return pad ? this.pairs.get(pad.index) : undefined; }
  /** Lets go of every trigger. */
  rest(): void { for (const d of this.all) d.resist(SLACK); }
}
