import { clamp, lerp } from './grid';

/*
 * Everything there is to hear, from public/sounds: recordings, and Nibblet's sounds, which tools/sounds/nibblet.mjs plays on
 * its engine and saves. Where each one is from is in CREDITS.md there.
 *
 *   effects ─┐
 *   sea ─────┴ hush ─┐
 *   growl, clack ────┤
 *   music ─ far ─ dip┴ water ─ limiter ─ ceiling ─ master ─ out
 *
 * `hush` makes room for the growl, the one warning the fish gets, and for the clack of the jaws, and `dip` does so more
 * gently for the music. `far` is the music heard from deep down, while nobody is playing. `water` takes the same
 * edge off everything, so that recordings made in different places share a sea. Times are in seconds.
 */

export type Heard = 'sea' | 'eat' | 'gulp' | 'spit' | 'dash' | 'tired' | 'warn' | 'lunge' | 'miss' | 'jaw' | 'dusk' | 'join' | 'ready';
/** One recording to choose, or a few of the same thing to take turns. `from` is who made it and its licence. `gain` is only for one that still seems loud or quiet. */
export interface Take { readonly name: string; readonly files: readonly string[]; readonly from: string; readonly gain?: number }

const USC = 'USC film library, CC0', PARKS = 'US Park Service, public domain', NOAA = 'NOAA, CC0';
/** The sound of Nibblet, our other fishing game: voices of its synth, some over a recording. */
const NIBBLET = 'Nibblet', KENNEY = 'Nibblet; Kenney, CC0', PELUDO = 'Nibblet; Peludo, CC0';
const BITE = 'unfa, RoofDog, calebrankin, CC0', DASH = 'florianreichelt, calebrankin, CC0; ConnorM94, CC BY 3.0';
/**
 * What there is to choose from. The first of each is what the game plays.
 * To add one: put its mp3 or wav in public/sounds, a line here, and a line in CREDITS.md. Silence round it is skipped, its
 * loudness is evened out and a sea is made to loop, so it needs no preparing.
 */
export const TAKES: Readonly<Record<Heard, readonly Take[]>> = {
  sea: [
    { name: 'waves', files: ['sea-waves.mp3'], from: `${USC}; ${NOAA}` },
    { name: 'reef', files: ['sea-reef.mp3'], from: NOAA },
    { name: 'whales', files: ['sea-whales.mp3'], from: NOAA },
  ],
  eat: [
    { name: 'pop', files: ['eat-pop-1.mp3', 'eat-pop-2.mp3', 'eat-pop-3.mp3', 'eat-pop-4.mp3'], from: BITE },
    { name: 'crunch', files: ['eat-crunch-1.mp3', 'eat-crunch-2.mp3', 'eat-crunch-3.mp3', 'eat-crunch-4.mp3'], from: BITE },
    { name: 'gulp', files: ['eat-gulp-1.mp3', 'eat-gulp-2.mp3', 'eat-gulp-3.mp3', 'eat-gulp-4.mp3'], from: 'unfa, calebrankin, CC0' },
    { name: 'bloop', files: ['nibblet-eat-bloop-1.mp3', 'nibblet-eat-bloop-2.mp3', 'nibblet-eat-bloop-3.mp3', 'nibblet-eat-bloop-4.mp3'], from: NIBBLET },
    { name: 'bubble', files: ['nibblet-eat-bubble-1.mp3', 'nibblet-eat-bubble-2.mp3', 'nibblet-eat-bubble-3.mp3', 'nibblet-eat-bubble-4.mp3'], from: NIBBLET },
    { name: 'glub', files: ['nibblet-eat-glub-1.mp3', 'nibblet-eat-glub-2.mp3', 'nibblet-eat-glub-3.mp3', 'nibblet-eat-glub-4.mp3'], from: NIBBLET },
  ],
  gulp: [
    { name: 'gulp', files: ['eat-gulp-1.mp3', 'eat-gulp-2.mp3', 'eat-gulp-3.mp3', 'eat-gulp-4.mp3'], from: 'unfa, calebrankin, CC0' },
    { name: 'glub', files: ['nibblet-eat-glub-1.mp3', 'nibblet-eat-glub-2.mp3', 'nibblet-eat-glub-3.mp3', 'nibblet-eat-glub-4.mp3'], from: NIBBLET },
  ],
  spit: [
    { name: 'cork', files: ['join-cork.mp3'], from: USC },
    { name: 'snort', files: ['tired-horse.mp3'], from: USC },
    { name: 'puff', files: ['tired-air.mp3'], from: USC },
    { name: 'aww', files: ['nibblet-miss-aww.mp3'], from: PELUDO },
  ],
  dash: [
    { name: 'jet', files: ['nibblet-dash-jet-1.mp3', 'nibblet-dash-jet-2.mp3', 'nibblet-dash-jet-3.mp3'], from: NIBBLET },
    { name: 'leap', files: ['nibblet-dash-leap-1.mp3', 'nibblet-dash-leap-2.mp3', 'nibblet-dash-leap-3.mp3'], from: PELUDO },
    { name: 'cast', files: ['nibblet-dash-cast-1.mp3', 'nibblet-dash-cast-2.mp3', 'nibblet-dash-cast-3.mp3'], from: KENNEY },
    { name: 'swish', files: ['dash-swish-1.mp3', 'dash-swish-2.mp3', 'dash-swish-3.mp3'], from: DASH },
    { name: 'water', files: ['dash-water-1.mp3', 'dash-water-2.mp3', 'dash-water-3.mp3'], from: DASH },
    { name: 'bubbles', files: ['dash-bubbles-1.mp3', 'dash-bubbles-2.mp3', 'dash-bubbles-3.mp3'], from: 'calebrankin, florianreichelt, CC0' },
  ],
  tired: [
    { name: 'uh-oh', files: ['nibblet-tired-uhoh.mp3'], from: NIBBLET },
    { name: 'croak', files: ['nibblet-tired-croak.mp3'], from: NIBBLET },
    { name: 'horse', files: ['tired-horse.mp3'], from: USC },
    { name: 'air', files: ['tired-air.mp3'], from: USC },
    { name: 'bear', files: ['tired-bear.mp3'], from: PARKS },
  ],
  warn: [
    { name: 'heart', files: ['nibblet-warn-heart.mp3'], from: NIBBLET },
    { name: 'groan', files: ['nibblet-warn-groan.mp3'], from: NIBBLET },
    { name: 'alligator', files: ['warn-alligator.mp3'], from: USC },
    { name: 'lion', files: ['warn-lion.mp3'], from: USC },
    { name: 'beast', files: ['warn-beast.mp3'], from: USC },
  ],
  lunge: [
    { name: 'surge', files: ['nibblet-lunge-surge.mp3'], from: NIBBLET },
    { name: 'fin', files: ['nibblet-lunge-fin.mp3'], from: NIBBLET },
    { name: 'tanks', files: ['lunge-tanks.mp3'], from: USC },
    { name: 'water', files: ['lunge-water.mp3'], from: USC },
    { name: 'torpedo', files: ['lunge-torpedo.mp3'], from: USC },
  ],
  miss: [
    { name: 'splash', files: ['nibblet-miss-splash.mp3'], from: PELUDO },
    { name: 'aww', files: ['nibblet-miss-aww.mp3'], from: PELUDO },
    { name: 'hiss', files: ['miss-hiss.mp3'], from: USC },
    { name: 'surf', files: ['miss-surf.mp3'], from: USC },
    { name: 'gurgle', files: ['miss-gurgle.mp3'], from: USC },
  ],
  jaw: [
    { name: 'clack', files: ['nibblet-jaw-clack.mp3'], from: NIBBLET },
    { name: 'snap', files: ['nibblet-jaw-snap.mp3'], from: NIBBLET },
    { name: 'trap', files: ['jaw-trap.mp3'], from: `${USC}; ${PARKS}` },
    { name: 'drawer', files: ['jaw-drawer.mp3'], from: USC },
    { name: 'bear', files: ['jaw-bear.mp3'], from: PARKS },
  ],
  dusk: [
    { name: 'fanfare', files: ['nibblet-dusk-fanfare.mp3'], from: KENNEY },
    { name: 'zone', files: ['nibblet-dusk-zone.mp3'], from: KENNEY },
    { name: 'buoy', files: ['dusk-buoy.mp3'], from: USC },
    { name: 'glass', files: ['dusk-glass.mp3'], from: USC },
    { name: 'whale', files: ['dusk-whale.mp3'], from: NOAA },
  ],
  join: [
    { name: 'pop', files: ['nibblet-join-pop.mp3'], from: KENNEY },
    { name: 'meter', files: ['nibblet-join-meter.mp3'], from: KENNEY },
    { name: 'hop', files: ['nibblet-join-hop.mp3'], from: NIBBLET },
    { name: 'drip', files: ['join-drip.mp3'], from: USC },
    { name: 'cork', files: ['join-cork.mp3'], from: USC },
    { name: 'bubble', files: ['join-bubble.mp3'], from: USC },
  ],
  ready: [
    { name: 'perfect', files: ['nibblet-ready-perfect.mp3'], from: KENNEY },
    { name: 'lock', files: ['nibblet-ready-lock.mp3'], from: KENNEY },
    { name: 'stake', files: ['nibblet-ready-stake.mp3'], from: NIBBLET },
    { name: 'bell', files: ['ready-bell.mp3'], from: USC },
    { name: 'chime', files: ['ready-chime.mp3'], from: USC },
    { name: 'wood', files: ['ready-wood.mp3'], from: USC },
  ],
};

export type Tune = 'join' | 'first' | 'second' | 'third' | 'last' | 'result';
/** The music: one for joining, three that take turns for a first turn, one for the turn that decides and one for the result. They loop as they are. */
export const TUNES: Readonly<Record<Tune, string>> = {
  join: 'music-stage-select.ogg', first: 'music-stage-1.ogg', second: 'music-underwater-arena.ogg', third: 'music-stage-2.ogg', last: 'music-boss-fight.ogg', result: 'music-riverside-ride.ogg',
};
/** How loud the music is, on average. It stays under the bites. */
const MUSIC = .05;
/** Seconds a piece takes to go, and the next to come. It waits a moment for the other, so that two tempos hardly meet. */
const GO = .9, COME = 1.6, WAIT = .4;
/** Music from deep down: how much of it is left, and up to what pitch. */
const DEEP = { loud: .5, clear: 450 }, CLEAR = 12000;

/** How loud each is beside the others, once all are evened out. Bites and dashes come often, so they stay soft. */
const LEVEL: Readonly<Record<Heard, number>> = {
  sea: .042, eat: .42, gulp: .52, spit: .48, dash: .42, tired: .2, warn: 1, lunge: .75, miss: .5, jaw: 1, dusk: .5, join: .4, ready: .4,
};

/** `even` brings it to the loudness all of them share. */
interface Clip { readonly buffer: AudioBuffer; readonly from: number; readonly long: number; readonly even: number }
interface Voice { readonly source: AudioBufferSourceNode; readonly gain: GainNode; readonly nodes: readonly AudioNode[]; end: number }
interface How { pan?: number; rate?: number; loud?: number; after?: number; most?: number; front?: boolean }

const KEY = 'fish-survival-muted';
/** Works wherever the game is put, also in a folder of a site. */
const HOME = `${import.meta.env?.BASE_URL ?? './'}sounds/`;
/** A sound that waited longer than this for the browser to allow it is old news. */
const FRESH = .4;
const MOST = 12;
/** The jaws open this long before the lunge (the rules have it too), and the growl may not run on into it. */
const WARNING = .45;
/** When the jaws in jaw.ts meet, after they start to shut. Without motion they are simply there. */
const SHUT = .3;
const FADE = .1;
/** The browser's limiter takes a moment to settle when it is first switched on, and is much too quiet until then. */
const WARM = .08;
/** How far under full the limiter steps in, in dB, and what undoes the loudness the browser adds of its own accord for that. */
const LIMIT = 3, LIFT = 10 ** (-(LIMIT * (1 - 1 / 20) * .6) / 20);

/** How fast a bite plays: a small mouth is high and quick, a big one low and slow, 1.75 times apart from 22 to 56 cm. */
export const biteRate = (length: number): number => clamp((26 / Math.max(1, length)) ** .6, .5, 2);

export class Sound {
  private ctx: BaseAudioContext | null = null;
  private effects!: GainNode; private front!: GainNode; private hush!: GainNode; private master!: GainNode;
  private wash!: GainNode; private veil!: BiquadFilterNode; private muffle!: BiquadFilterNode;
  private far!: BiquadFilterNode; private near!: GainNode; private dip!: GainNode;
  /** The sea that is playing. */
  private water: { clip: Clip; ears: { source: AudioBufferSourceNode; gain: GainNode }[] } | null = null;
  /** The music there should be, and what is playing. */
  private tune: Tune | null = null; private deep = false;
  /** When the next piece may come in: a moment after the last one began to go, however long it took to load. */
  private free = 0;
  private band: { tune: Tune; voice: Voice } | null = null;
  private chosen = Object.fromEntries(Object.entries(TAKES).map(([k, v]) => [k, v[0]])) as Record<Heard, Take | undefined>;
  private bytes = new Map<string, Promise<ArrayBuffer | null>>();
  private decoded = new Map<string, Promise<void>>();
  private clips = new Map<string, Clip>();
  private last = new Map<Heard, string>();
  private voices: Voice[] = [];
  private fading: Voice[] = [];
  private charge: Voice | null = null;
  private asked = false; private silent = false; private hushed: boolean;
  private late: { at: number; play: () => void } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private night = 0; private danger = 0;
  /** The sea as it was last set, and when. */
  private was = { night: -1, danger: -1, at: -1 };

  /** `make` is for the tests, and for rendering a sound faster than it plays. */
  constructor(private readonly make: () => BaseAudioContext = () => new AudioContext()) {
    try { this.hushed = localStorage.getItem(KEY) === '1'; } catch { this.hushed = false; }
    // Fetched ahead of the first press, so that the press itself can be heard.
    if (!this.hushed) this.gather();
  }

  wake(): void {
    this.asked = true;
    if (this.silent || this.hushed) return;
    this.attempt(() => {
      if (!this.ctx) {
        const c = this.make();
        this.build(c);
        this.ctx = c;
        c.onstatechange = () => this.catchUp();
        this.gather();
      }
      const c = this.ctx as AudioContext;
      if (c.state !== 'running' && c.resume) c.resume().then(() => this.catchUp(), () => {});
      this.catchUp();
    });
  }

  silence(on: boolean): void {
    if (this.silent === on) return;
    this.silent = on;
    this.settle();
  }

  get muted(): boolean { return this.hushed; }
  set muted(on: boolean) {
    if (this.hushed === on) return;
    this.hushed = on;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* It lasts until the page closes. */ }
    // Paused sounds go on where they were, but nobody wants half a growl from before they muted it.
    if (on) this.attempt(() => this.stopAll(.03)); else this.gather();
    this.settle();
  }

  sea(night: number, danger: number): void {
    this.night = clamp(night) || 0; this.danger = clamp(danger) || 0;
    const { ctx: c, was } = this;
    if (!c || c.currentTime < was.at + .1) return;
    if (this.voices.length || this.fading.length) this.attempt(() => this.sweep(c.currentTime));
    if (Math.abs(this.night - was.night) < .01 && Math.abs(this.danger - was.danger) < .01) return;
    this.attempt(() => this.tide(c, .35));
  }

  /** The music from now on, and whether it is heard from `deep` down. The same again changes nothing, so it may be set on every frame. */
  music(tune: Tune | null, deep = false): void {
    const c = this.ctx, other = tune !== this.tune, moved = deep !== this.deep;
    this.tune = tune; this.deep = deep;
    if (other && !this.hushed) this.gather();
    if (c && moved) this.attempt(() => this.place(c));
    if (c && other) this.attempt(() => this.strike(c));
  }

  /** A pop and a soft crunch: `size` is the prey, `length` whoever eats it. Something big takes a second crunch. */
  eat(size: number, length: number, pan: number): void {
    const big = clamp((size - 6) / 34), rate = biteRate(length) * lerp(.94, 1.06, Math.random()), loud = lerp(.85, 1.1, Math.random());
    this.play('eat', { pan, rate, loud, most: lerp(.26, .36, big) });
    if (big > .4) this.play('eat', { pan, rate: rate * .9, loud: loud * .8, after: .11, most: .3 });
  }

  /** A mouthful finally going down: fuller and deeper than a quick nibble. */
  gulp(length: number, pan: number): void {
    this.play('gulp', { pan, rate: biteRate(length) * lerp(.88, .96, Math.random()), loud: lerp(.95, 1.1, Math.random()), most: .45 });
  }

  /** Spitting a mouthful back out to dash clear. */
  spit(length: number, pan: number): void {
    this.play('spit', { pan, rate: biteRate(length) * lerp(.95, 1.08, Math.random()), loud: lerp(.95, 1.08, Math.random()), most: .3 });
  }

  dash(length: number, pan: number): void {
    this.play('dash', { pan, rate: clamp((30 / Math.max(1, length)) ** .4, .6, 1.4) * lerp(.95, 1.05, Math.random()) });
  }

  tired(pan: number): void { this.play('tired', { pan, most: .3 }); }

  /** The one sound that has to be heard, so the rest makes way for it. Over by the time the lunge begins. */
  warn(pan: number): void {
    this.play('warn', { pan, front: true, most: WARNING - .02 });
    const c = this.ctx;
    if (c && this.heard) this.attempt(() => {
      const { gain } = this.hush, now = c.currentTime;
      gain.cancelScheduledValues(now); gain.setTargetAtTime(.22, now, .015); gain.setTargetAtTime(1, now + WARNING - .05, .04);
      this.dive(c, .35, .04, WARNING, .3);
    });
  }

  lunge(pan: number): void { this.charge = this.play('lunge', { pan }); }

  /** It lets go: whatever is left of the rush is dropped. */
  miss(pan: number): void {
    const { charge } = this;
    if (charge) this.attempt(() => this.stop(charge, .06));
    this.charge = null;
    this.play('miss', { pan });
  }

  /** Call it as the jaws start to shut on the screen: all else goes quiet at once, and the clack comes as they meet. */
  jaw(): void {
    let shut = SHUT;
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) shut = .04; } catch { /* Not in a browser. */ }
    const c = this.ctx;
    if (c && this.heard) this.attempt(() => {
      const { gain } = this.hush, { frequency } = this.muffle, now = c.currentTime;
      this.stopAll(.03);
      gain.cancelScheduledValues(now); gain.setTargetAtTime(0, now, .008); gain.setTargetAtTime(1, now + shut + .25, .3);
      this.dive(c, 0, .008, shut + .35, .5);
      // Inside a mouth: only the low end of the sea, clearing over a couple of seconds.
      frequency.cancelScheduledValues(now); frequency.setTargetAtTime(170, now, .01); frequency.setTargetAtTime(12000, now + shut + .9, .7);
    });
    this.play('jaw', { front: true, after: shut });
  }

  dusk(): void {
    const c = this.ctx;
    if (c && this.heard) this.attempt(() => { this.stopAll(.2); this.dive(c, .4, .15, 1.8, .6); });
    this.play('dusk', { front: true });
  }

  join(): void { this.play('join', { front: true }); }
  ready(): void { this.play('ready', { front: true }); }

  /** Plays another of the TAKES from now on. For the page where they are chosen. */
  choose(what: Heard, which: number): void {
    this.chosen[what] = TAKES[what][which];
    this.gather();
  }

  /** Settles once everything chosen is ready to play, or has failed to load. */
  get loaded(): Promise<unknown> { return Promise.all([...this.bytes.values(), ...this.decoded.values()]); }

  /* ------------------------------------------------------------------ the recordings */

  /** Fetches what is chosen, and unpacks it once there is something to play it with. One that fails is not heard, no more. */
  private gather(): void {
    const { ctx: c } = this;
    for (const [what, take] of Object.entries(this.chosen)) for (const file of take?.files ?? []) {
      if (!this.bytes.has(file)) this.bytes.set(file, this.fetch(file));
      if (!c) continue;
      if (!this.decoded.has(file)) this.decoded.set(file, this.unpack(c, file, what as Heard));
      else if (what === 'sea') this.attempt(() => this.flood(c));
    }
    // All of the music is fetched as soon as any is wanted, but a piece takes a lot of room unpacked, so that waits for its turn.
    const { tune } = this;
    if (tune) for (const file of [TUNES[tune], ...Object.values(TUNES)]) if (!this.bytes.has(file)) this.bytes.set(file, this.fetch(file));
    if (tune && c && !this.decoded.has(TUNES[tune])) this.decoded.set(TUNES[tune], this.unpack(c, TUNES[tune], 'music'));
  }

  private async fetch(file: string): Promise<ArrayBuffer | null> {
    try { const r = await fetch(HOME + file); return r.ok ? await r.arrayBuffer() : null; } catch { return null; }
  }

  private async unpack(c: BaseAudioContext, file: string, what: Heard | 'music'): Promise<void> {
    try {
      const bytes = await this.bytes.get(file);
      if (!bytes) return;
      const buffer = await c.decodeAudioData(bytes);
      this.clips.set(file, what === 'sea' ? looped(c, buffer) : what === 'music' ? whole(buffer) : trimmed(buffer));
      if (what === 'sea') this.flood(c); else if (what === 'music') this.strike(c); else this.catchUp();
    } catch { /* Not a sound this browser knows. */ }
  }

  /** The sea, twice over from different places in it, one to each side: wide, from a recording with one microphone. */
  private flood(c: BaseAudioContext): void {
    const take = this.chosen.sea, clip = take && this.clips.get(take.files[0]);
    if (!clip || clip === this.water?.clip) return;
    for (const { source, gain } of this.water?.ears ?? []) { gain.gain.setTargetAtTime(0, c.currentTime, .05); source.stop(c.currentTime + .4); }
    this.water = { clip, ears: [] };
    for (const side of [-1, 1]) {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = clip.buffer; s.loop = true;
      g.gain.value = LEVEL.sea * clip.even * (take.gain ?? 1);
      s.connect(g);
      this.toSide(c, g, side * .8, this.veil, []);
      s.start(0, side > 0 ? clip.buffer.duration * .47 : 0);
      this.water.ears.push({ source: s, gain: g });
    }
  }

  /** Fades out music that is no longer wanted, and brings in what is once it is there. */
  private strike(c: BaseAudioContext): void {
    const { band, tune } = this, clip = tune && this.clips.get(TUNES[tune]), now = c.currentTime;
    if (band && band.tune !== tune) {
      band.voice.gain.gain.setTargetAtTime(0, now, GO / 6);
      band.voice.source.stop(now + GO); band.voice.end = now + GO;
      this.fading.push(band.voice);
      this.band = null; this.free = now + WAIT;
    }
    if (!tune || !clip || this.band) return;
    // It comes and goes by a fader each, so that it can go while it is still coming.
    const source = c.createBufferSource(), rise = c.createGain(), gain = c.createGain(), at = Math.max(now, WARM, this.free);
    source.buffer = clip.buffer; source.loop = true;
    rise.gain.value = 0;
    rise.gain.setValueAtTime(0, at);
    // An even swell to the ear, where a straight line would jump out of the silence.
    for (let i = 1; i <= 16; i++) rise.gain.linearRampToValueAtTime(MUSIC * clip.even * (i / 16) ** 2, at + COME * i / 16);
    source.connect(rise).connect(gain).connect(this.far);
    source.start(at);
    this.band = { tune, voice: { source, gain, nodes: [source, rise, gain], end: Infinity } };
  }

  /** Down into the deep, or up out of it, which is quicker. */
  private place(c: BaseAudioContext): void {
    const { deep } = this, now = c.currentTime;
    this.near.gain.setTargetAtTime(deep ? DEEP.loud : 1, now, deep ? .35 : .15);
    this.far.frequency.setTargetAtTime(deep ? DEEP.clear : CLEAR, now, deep ? .2 : .4);
  }

  /** The music makes way: down to `to`, and up again `after` seconds. `down` and `up` are how gently. */
  private dive(c: BaseAudioContext, to: number, down: number, after: number, up: number): void {
    const { gain } = this.dip, now = c.currentTime;
    gain.cancelScheduledValues(now); gain.setTargetAtTime(to, now, down); gain.setTargetAtTime(1, now + after, up);
  }

  /* ------------------------------------------------------------------ underneath */

  private attempt(what: () => void): void { try { what(); } catch { /* A missing sound must never stop the game. */ } }

  /** One that renders to a buffer never says it runs. */
  private get running(): boolean { const c = this.ctx; return !!c && (c.state === 'running' || 'startRendering' in c); }
  private get heard(): boolean { return this.running && !this.silent && !this.hushed; }

  /** Starts a sound now, or as soon as the browser lets it if that is soon. */
  private play(what: Heard, how: How): Voice | null {
    if (this.silent || this.hushed) return null;
    const c = this.ctx, take = this.chosen[what];
    if (!take) return null;
    // Never the same one twice running, if there are more.
    const fresh = take.files.filter(f => f !== this.last.get(what)), files = fresh.length ? fresh : take.files;
    const file = files[Math.floor(Math.random() * files.length)], clip = this.clips.get(file);
    if (!c || !this.running || !clip) {
      if (!c || !this.running || !take.files.some(f => this.clips.has(f))) this.late = { at: performance.now(), play: () => { this.play(what, how); } };
      return null;
    }
    this.last.set(what, file);
    let made: Voice | null = null;
    this.attempt(() => {
      const { pan, rate = 1, loud = 1, after = 0, most = Infinity, front } = how;
      const source = c.createBufferSource(), gain = c.createGain(), nodes: AudioNode[] = [source, gain];
      const at = Math.max(c.currentTime + .005, WARM) + after, long = Math.min(most, clip.long / rate), full = LEVEL[what] * clip.even * (take.gain ?? 1) * loud, fade = Math.min(.08, long * .3);
      this.sweep(c.currentTime);
      while (this.voices.length >= MOST) this.stop(this.voices[0], .02);
      source.buffer = clip.buffer; source.playbackRate.value = rate;
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(full, at + .002);
      gain.gain.setValueAtTime(full, at + long - fade); gain.gain.linearRampToValueAtTime(0, at + long);
      source.connect(gain);
      // Both players share the speakers, so nothing goes all the way to one side.
      this.toSide(c, gain, pan === undefined ? undefined : clamp(pan, -1, 1) * .75 || 0, front ? this.front : this.effects, nodes);
      source.start(at, clip.from); source.stop(at + long + .01);
      made = { source, gain, nodes, end: at + long + .01 };
      this.voices.push(made);
    });
    return made;
  }

  private toSide(c: BaseAudioContext, from: AudioNode, pan: number | undefined, to: AudioNode, nodes: AudioNode[]): void {
    if (pan === undefined || !c.createStereoPanner) { from.connect(to); return; }
    // It shares a sound between the sides, so what is in the middle comes out quieter than without it.
    const p = c.createStereoPanner(), both = c.createGain();
    p.pan.value = pan; both.gain.value = Math.SQRT2;
    from.connect(p).connect(both).connect(to);
    nodes.push(p, both);
  }

  private catchUp(): void {
    const { late } = this;
    if (!late || !this.running) return;
    this.late = null;
    if (performance.now() - late.at >= FRESH * 1000) return;
    late.play();
    // Its recording may still be on the way. It keeps its place, but gets no younger.
    if (this.late) (this.late as { at: number }).at = late.at;
  }

  private stop(v: Voice, over: number): void {
    const now = this.ctx!.currentTime, { gain } = v.gain;
    this.voices = this.voices.filter(o => o !== v);
    if (v.end <= now) { this.fading.push(v); return; }
    // From wherever its loudness is: a fader of its own, since a ramp that is under way can't be taken over everywhere.
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now); else gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0, now, over / 5);
    v.source.stop(now + over);
    v.end = now + over;
    this.fading.push(v);
  }

  private stopAll(over: number): void {
    if (this.ctx) for (const v of this.voices) this.stop(v, over);
    this.charge = null;
  }

  /** Lets go of what has finished. */
  private sweep(now: number): void {
    const goes = (v: Voice) => { if (v.end + .05 > now) return true; for (const n of v.nodes) n.disconnect(); return false; };
    this.voices = this.voices.filter(goes);
    this.fading = this.fading.filter(goes);
  }

  /** Fades out for a pause or a mute, then stops the clock, so that whatever was playing goes on from there after a pause. */
  private settle(): void {
    clearTimeout(this.timer);
    const quiet = this.silent || this.hushed, c = this.ctx as AudioContext | null;
    this.late = null;
    this.attempt(() => {
      if (!quiet && this.asked) this.wake();
      if (!c) return;
      const { gain } = this.master;
      gain.cancelScheduledValues(c.currentTime);
      gain.setTargetAtTime(quiet ? 0 : 1, c.currentTime, .012);
      // The music swells back in after a pause, instead of bursting out where it was.
      if (!quiet) this.dive(c, 0, .001, .03, .25);
      if (quiet) this.timer = setTimeout(() => this.attempt(() => { c.suspend?.()?.catch(() => {}); }), FADE * 1000);
    });
  }

  /** Quieter and duller at night, and further off the closer danger is. */
  private tide(c: BaseAudioContext, over: number): void {
    const { night, danger } = this;
    this.wash.gain.setTargetAtTime(lerp(1, .55, night) * lerp(1, .25, danger), c.currentTime, over);
    this.veil.frequency.setTargetAtTime(lerp(3200, 1400, night) * lerp(1, .6, danger), c.currentTime, over);
    this.was = { night, danger, at: c.currentTime };
  }

  private build(c: BaseAudioContext): void {
    const gain = (value: number) => { const g = c.createGain(); g.gain.value = value; return g; };
    const low = (f: number) => { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = .5; return b; };
    this.effects = gain(1); this.front = gain(1); this.hush = gain(1); this.master = gain(1); this.wash = gain(0);
    this.veil = low(3200); this.muffle = low(12000);
    this.far = low(this.deep ? DEEP.clear : CLEAR); this.near = gain(this.deep ? DEEP.loud : 1); this.dip = gain(1);
    const water = low(9000), limiter = c.createDynamicsCompressor(), back = gain(LIFT), ceiling = c.createWaveShaper();
    // It only works when several sounds meet.
    limiter.threshold.value = -LIMIT; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = .002; limiter.release.value = .12;
    // What still gets past it is rounded off instead of cut.
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1, a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .22 * Math.tanh((a - .7) / .22)); });
    this.effects.connect(this.hush);
    this.veil.connect(this.wash).connect(this.muffle).connect(this.hush);
    this.far.connect(this.near).connect(this.dip).connect(water);
    this.hush.connect(water); this.front.connect(water);
    water.connect(limiter).connect(back).connect(ceiling).connect(this.master).connect(c.destination);
    this.tide(c, .5);
  }
}

/** Where a recording really starts and ends. Encoders and people both leave silence round it, which would make it late. */
function trimmed(buffer: AudioBuffer): Clip {
  const d = buffer.getChannelData(0), rate = buffer.sampleRate;
  let peak = 0, a = 0, b = d.length - 1;
  for (const x of d) peak = Math.max(peak, Math.abs(x));
  while (a < b && Math.abs(d[a]) < peak * .02) a++;
  while (b > a && Math.abs(d[b]) < peak * .003) b--;
  const from = Math.max(0, a / rate - .003);
  return { buffer, from, long: Math.max(.02, b / rate - from), even: evened(d, Math.round(rate * .05)) };
}

/** Music, which is played as it is. `even` brings its average to 1. */
function whole(buffer: AudioBuffer): Clip {
  const d = buffer.getChannelData(0);
  let sum = 0;
  for (const x of d) sum += x * x;
  return { buffer, from: 0, long: buffer.duration, even: 1 / Math.max(.01, Math.sqrt(sum / d.length)) };
}

/** What brings the loudest `span` of a recording to a quarter of full, without its sharpest point going over the top. */
function evened(d: Float32Array, span: number): number {
  let most = 0, peak = 0;
  for (let i = 0; i < d.length; i += span) {
    let sum = 0;
    for (let k = i; k < Math.min(d.length, i + span); k++) { sum += d[k] * d[k]; peak = Math.max(peak, Math.abs(d[k])); }
    most = Math.max(most, Math.sqrt(sum / span));
  }
  return most ? Math.min(.25 / most, 1 / peak) : 1;
}

/** Blends the end of a recording into its start, so that it goes round without a seam. */
function looped(c: BaseAudioContext, buffer: AudioBuffer): Clip {
  const rate = buffer.sampleRate, edge = Math.round(rate * .06), seam = Math.round(Math.min(1.5, buffer.duration / 4) * rate);
  const long = buffer.length - 2 * edge - seam, out = c.createBuffer(buffer.numberOfChannels, long, rate);
  for (let ear = 0; ear < buffer.numberOfChannels; ear++) {
    const from = buffer.getChannelData(ear), to = out.getChannelData(ear);
    for (let i = 0; i < long; i++) to[i] = i < seam ? from[edge + i] * Math.sqrt(i / seam) + from[edge + long + i] * Math.sqrt(1 - i / seam) : from[edge + i];
  }
  return { buffer: out, from: 0, long: long / rate, even: evened(out.getChannelData(0), long) };
}
