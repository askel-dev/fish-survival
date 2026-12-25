import { chaseBuffer, type ChaseSound } from './chase-sound';
import { clamp, lerp } from './grid';
import { SPOTS } from './spots';

/*
 * Everything there is to hear, from public/sounds: recordings, and Nibblet's sounds, which tools/sounds/nibblet.mjs plays on
 * its engine and saves. Where each one is from is in CREDITS.md there.
 *
 *   announcer + a touch of room → effects
 *   effects ─┐
 *   sea ─────┴ hush ─┐    (and the score of the film)
 *   music ─ far ─ dip┴ mouth ─┐
 *   growl, clack ─────────────┴ water ─ glue ─ limiter ─ ceiling ─ master ─ out
 *
 * It is one piece from the first press to the last: as loud on every screen, and never silent. What has to stand out makes
 * the rest duller and a little softer, and nothing takes it away. `hush` makes room for the growl, the one warning the fish
 * gets, and for the clack of the jaws, and `dip` does so more gently for the music. `far` is the music heard from deep down,
 * while nobody is playing, and `mouth` all there is, heard from inside one. `water` takes the same edge off everything, so
 * that recordings made in different places share a sea, and `glue` holds the loudness together: the music leans back by itself
 * under a blow, and comes up again after it. Times are in seconds.
 */

export type Heard = 'sea' | 'eat' | 'gulp' | 'spit' | 'dash' | 'tired' | 'warn' | 'lunge' | 'miss' | 'jaw' | 'dusk' | 'join' | 'ready' | 'tick' | 'drum' | 'hit' | 'lost' | 'pop' | 'whizz' | 'pfft' | 'burp' | 'bonk' | 'splat' | 'boing' | 'dizzy' | 'dazzled';
/** One recording to choose, or a few of the same thing to take turns. `from` is who made it and its licence. `gain` is only for one that still seems loud or quiet. */
export interface Take { readonly name: string; readonly files: readonly string[]; readonly from: string; readonly gain?: number }

const USC = 'USC film library, CC0', PARKS = 'US Park Service, public domain', NOAA = 'NOAA, CC0';
/** The sound of Nibblet, our other fishing game: voices of its synth, some over a recording. */
const NIBBLET = 'Nibblet', KENNEY = 'Nibblet; Kenney, CC0', PELUDO = 'Nibblet; Peludo, CC0';
/** Made from nothing by tools/sounds/clock.mjs, bite.mjs, balloon.mjs, bonk.mjs and dazzle.mjs. */
const OURS = 'Sorry I Ate You';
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
  // The two take turns, as a clock's do.
  tick: [{ name: 'clock', files: ['clock-tick.mp3', 'clock-tock.mp3'], from: OURS }],
  drum: [{ name: 'drum', files: ['clock-drum.mp3'], from: OURS }],
  hit: [{ name: 'blow', files: ['bite-hit.mp3'], from: OURS }],
  lost: [{ name: 'glass', files: ['bite-lost.mp3'], from: OURS }],
  // The fish as a balloon: it bursts, whizzes off with a long raspberry or a short one, or keeps it all and burps.
  pop: [{ name: 'balloon', files: ['balloon-pop.mp3'], from: OURS }],
  whizz: [{ name: 'raspberry', files: ['balloon-long.mp3'], from: OURS }],
  pfft: [{ name: 'raspberry', files: ['balloon-short.mp3'], from: OURS }],
  burp: [{ name: 'burp', files: ['balloon-burp.mp3'], from: OURS }],
  bonk: [{ name: 'coconut', files: ['bonk-reef.mp3'], from: OURS }],
  splat: [{ name: 'pane', files: ['bonk-glass.mp3'], from: OURS }],
  boing: [{ name: 'spring', files: ['bonk-boing.mp3'], from: OURS }],
  dizzy: [{ name: 'birds', files: ['bonk-dizzy.mp3'], from: OURS }],
  dazzled: [{ name: 'glass', files: ['dazzle-glass.mp3'], from: OURS }],
};

export type Tune = 'join' | 'first' | 'second' | 'third' | 'last' | 'result';
/** The music: one for joining, three that take turns for a first turn, one for the turn that decides and one for the result. They loop as they are. */
export const TUNES: Readonly<Record<Tune, string>> = {
  join: 'music-retro-sports-stage-3.ogg', first: 'music-stage-1.ogg', second: 'music-underwater-arena.ogg', third: 'music-stage-2.ogg', last: 'music-boss-fight.ogg', result: 'music-riverside-ride.ogg',
};
/** What the opening film sounds like, from tools/sounds/film.mjs: music and noises in one, since both are cut to the picture. */
export const SCORE = 'music-film.mp3';
/** How loud the music is, on average, where it stays under the bites, and how much of the score is heard, which is about as loud. */
const MUSIC = .062, FILM = .42;
/** Seconds in which one piece turns into the next, and in which one comes out of nothing. The one that goes sinks as it does (`SINKS`, up to what pitch), so that two tempos hardly meet. */
const TURNS = .9, COMES = .3, SINKS = 500;
/** Music from deep down: how loud it is, and up to what pitch. It is told by how dull it is: hardly any of it is lost. */
const DEEP = { loud: 1, clear: 450 }, CLEAR = 12000;
/** While a game is on, the music lies low as long as nothing is near, and comes out clear, and a little louder, as danger does. */
const CALM = { loud: .88, clear: 2200 }, TENSE = { loud: 1.15, clear: CLEAR };
/** How tense each step that time runs out makes it, however far off danger is, and how many times quicker, which is half a tone higher too. */
const PRESSES = .3, QUICKER = 2 ** (1 / 12);
/** Seconds everything goes under once time is up, before the night comes. */
const HUSH = .2;
/** All there is, heard from inside a mouth: up to what pitch, and when nothing is in the way. */
const INSIDE = 420, OUTSIDE = 18000;
/** A bite that hits slows the music like a tape somebody holds: seconds it takes, with nothing lost and with a lot, how fast it still goes, and how much of it is left. */
const HELD = [.3, .55] as const, DRAGS = .42, LEFT = .5;
/** Each fish lost sounds this many half tones under the first, and seconds after it. More than these are not told apart. */
const FALLS = [0, 2, 3, 5, 7, 8, 10, 12] as const;
export const LOSES = .075;
/** Seconds after a lunge into a wall at which whoever made it springs back, later off the glass, and at which the birds sing. The first moment of it goes by slowly (two.ts). */
const SPRINGS = { reef: .59, glass: .89 }, SINGS = .45;

/** How loud each is beside the others, once all are evened out. Bites and dashes come often, so they stay soft. */
const CHASE_LEVEL = { roll: .23, creak: .37, school: .32, bell: .32, off: .31, hop: .29, lurk: .24, bolt: .33, land: .82, sink: .43 };
const CHASE_NOTES = [0, 9, 7, 4, 2, 0, -3, -5, -8, -10, -12];
const LEVEL: Readonly<Record<Heard, number>> = {
  sea: .07, eat: .56, gulp: .58, spit: .5, dash: .45, tired: .3, warn: 1, lunge: .7, miss: .56, jaw: 1, dusk: .45, join: .5, ready: .42, tick: .44, drum: .58, hit: .85, lost: .44, pop: .8, whizz: .62, pfft: .56, burp: .46, bonk: .9, splat: .9, boing: .58, dizzy: .24, dazzled: .28,
};

/** `even` brings it to the loudness all of them share. */
interface Clip { readonly buffer: AudioBuffer; readonly from: number; readonly long: number; readonly even: number }
interface Voice { readonly source: AudioBufferSourceNode; readonly gain: GainNode; readonly nodes: readonly AudioNode[]; end: number }
/** What goes on in a game: how near danger is, 0 to 1, and how many steps time has run out (countdown.ts). */
export interface Mood { readonly danger: number; readonly hurry?: number }
interface How { pan?: number; rate?: number; loud?: number; after?: number; most?: number; front?: boolean }

const KEY = 'fish-survival-muted';
/** Works wherever the game is put, also in a folder of a site. */
// Optional dry takes, e.g. src/voice/just-missed-it.mp3. Missing lines stay text-only.
const voiceFile = (line: string) => './voice/' + line.toLowerCase().replaceAll('’', '').replace(/[^a-z]+/g, '-').replace(/-$/, '') + '.mp3';
const lines = import.meta.glob<string>('./voice/*.mp3', { eager: true, query: '?url', import: 'default' });
/** What he calls before a match. */
const CALLS = SPOTS.map(s => voiceFile(s.call)).filter(file => file in lines);
const HOME = `${import.meta.env?.BASE_URL ?? './'}sounds/`;
/** A sound that waited longer than this for the browser to allow it is old news. */
const FRESH = .4;
const MOST = 12;
/** The jaws open this long before the lunge (the rules have it too), and the growl may not run on into it. */
const WARNING = .45;
/** When the jaws in jaw.ts meet, after they start to shut. Without motion they are simply there. */
const SHUT = .3;
const FADE = .1;
/** How loud the announcer comes out of his own compressor, and how much of him the room gives back. */
const SPOKEN = .82, ROOM = .13;
/** The browser's limiter takes a moment to settle when it is first switched on, and is much too quiet until then. */
const WARM = .08;
/** From how far under full the glue leans in, in dB, and how hard: of so many dB more, one is heard. The limiter only steps in at the very top. */
const GLUE = { from: 18, ratio: 2 }, LIMIT = { from: 3, ratio: 20 };
/** What undoes the loudness the browser adds of its own accord for either. */
const undone = ({ from, ratio }: { from: number; ratio: number }): number => 10 ** (-(from * (1 - 1 / ratio) * .6) / 20);
/** What the glue takes off the music when it is alone is given back. */
const LIFT = 1.45;

/** How fast a bite plays: a small mouth is high and quick, a big one low and slow, 1.75 times apart from 22 to 56 cm. */
export const biteRate = (length: number): number => clamp((26 / Math.max(1, length)) ** .6, .5, 2);

export class Sound {
  private ctx: BaseAudioContext | null = null;
  private effects!: GainNode; private front!: GainNode; private hush!: GainNode; private master!: GainNode;
  private wash!: GainNode; private veil!: BiquadFilterNode; private mouth!: BiquadFilterNode;
  private far!: BiquadFilterNode; private near!: GainNode; private dip!: GainNode;
  /** The sea that is playing. */
  private water: { clip: Clip; ears: { source: AudioBufferSourceNode; gain: GainNode }[] } | null = null;
  /** The music there should be, and what is playing. */
  private tune: Tune | null = null; private deep = false;
  /** The piece that comes after it, if it is known, and whether the game waits. */
  private next: Tune | null = null; private held = false;
  /** How tense the music is, 0 to 1, or null where there is nothing to fear, and how fast it plays. */
  private tense: number | null = null; private pace = 1;
  private band: { tune: Tune; voice: Voice; edge: BiquadFilterNode } | null = null;
  private chosen = Object.fromEntries(Object.entries(TAKES).map(([k, v]) => [k, v[0]])) as Record<Heard, Take | undefined>;
  private bytes = new Map<string, Promise<ArrayBuffer | null>>();
  private decoded = new Map<string, Promise<void>>();
  private clips = new Map<string, Clip>();
  private last = new Map<Heard, string>();
  private voices: Voice[] = [];
  private fading: Voice[] = [];
  private charge: Voice | null = null;
  /** The score of the film, and when its first second would have been. */
  private reel: { voice: Voice; began: number } | null = null;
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

  /** The game waits: what was going on dies away, and the music plays on deep down, with the sea. */
  pause(on: boolean): void {
    if (this.held === on) return;
    this.held = on;
    const c = this.ctx;
    if (c) this.attempt(() => { if (on) this.stopAll(.3); this.place(c); });
  }

  /** Nothing at all is heard, and time stands still: for a page that nobody sees. */
  silence(on: boolean): void {
    if (this.silent === on) return;
    this.silent = on;
    if (on && this.spoken && this.speaking) this.attempt(() => this.stop(this.spoken!, .03));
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

  /** The music from now on, whether it is heard from `deep` down, and in a game what it has to follow. The same again changes nothing, so it may be set on every frame. */
  music(tune: Tune | null, deep = false, mood?: Mood): void {
    const hurry = mood?.hurry ?? 0, pace = QUICKER ** hurry;
    // In steps too small to hear, so that it isn't set for every bit that danger moves.
    const tense = mood ? Math.round(clamp(Math.max(mood.danger || 0, hurry * PRESSES)) * 20) / 20 : null;
    const c = this.ctx, other = tune !== this.tune, moved = deep !== this.deep || tense !== this.tense, eases = deep === this.deep && (tense ?? 0) < (this.tense ?? 0), paced = pace !== this.pace;
    this.tune = tune; this.deep = deep; this.tense = tense; this.pace = pace;
    if (other && !this.hushed) this.gather();
    if (c && moved) this.attempt(() => this.place(c, eases));
    if (c && paced) this.attempt(() => { const rate = this.band?.voice.source.playbackRate; rate?.cancelScheduledValues(c.currentTime); rate?.setTargetAtTime(pace, c.currentTime, .2); });
    if (c && other) this.attempt(() => this.strike(c));
  }

  /** The piece that comes next, so that it is there by then. */
  soon(tune: Tune): void {
    if (this.next === tune) return;
    this.next = tune;
    if (!this.hushed) this.gather();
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

  /** A rising pair by the hunter, distinct from the single ready note in the lobby. */
  recharged(pan: number): void {
    this.play('ready', { pan, rate: .8, loud: .8, most: .14 });
    this.play('ready', { pan, rate: 1.2, after: .1, most: .32 });
  }

  /** The one sound that has to be heard, so the rest makes way for it. Over by the time the lunge begins. */
  warn(pan: number): void {
    this.play('warn', { pan, front: true, most: WARNING - .02 });
    const c = this.ctx;
    if (c && this.heard) this.attempt(() => {
      const { gain } = this.hush, now = c.currentTime;
      gain.cancelScheduledValues(now); gain.setTargetAtTime(.22, now, .015); gain.setTargetAtTime(1, now + WARNING - .05, .04);
      this.dive(c, .45, .04, WARNING, .2);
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

  /** The jaws have hit, and shaken `n` out of the fish: a blow, a falling note for each, and the music drags like a held tape, and is let go of. */
  bitten(n: number, pan: number): void {
    const { charge, ctx: c, band } = this, hard = clamp(n / 5);
    if (charge) this.attempt(() => this.stop(charge, .06));
    this.charge = null;
    this.play('hit', { pan: pan * .5, front: true, loud: lerp(.6, 1, hard), rate: lerp(1.12, .94, hard) });
    for (const [i, down] of FALLS.slice(0, n).entries()) this.play('lost', { pan, front: true, rate: 2 ** (-down / 12), after: .1 + i * LOSES });
    if (c && this.heard) this.attempt(() => {
      const { gain } = this.dip, now = c.currentTime, back = now + lerp(HELD[0], HELD[1], hard);
      // It comes forward as it slows, or nobody would hear that it does.
      gain.cancelScheduledValues(now); gain.setTargetAtTime(1.3, now, .02); gain.setTargetAtTime(LEFT, now + (back - now) * .6, .06); gain.setTargetAtTime(1, back, .1);
      const rate = band?.voice.source.playbackRate;
      rate?.cancelScheduledValues(now); rate?.setTargetAtTime(DRAGS, now, (back - now) * .35); rate?.setTargetAtTime(this.pace, back, .04);
    });
  }

  /** The fish goes off like a balloon let go of, for `secs`, `after` a moment in which the sea stands still: the raspberry is as long as that, so a small one is a squeak. */
  whizz(secs: number, after: number, pan: number): void {
    const long = secs > .65;
    this.play('pop', { pan, front: true, rate: lerp(1.35, .85, clamp((secs - .4) / .9)) });
    this.play(long ? 'whizz' : 'pfft', { pan, front: true, after, loud: this.speaking ? .48 : 1, rate: (long ? 1.1 : .5) / secs });
  }
  /** What it ate has gone down, `n` of them: the more, the deeper and the prouder. */
  burp(n: number, pan: number): void { this.play('burp', { pan, rate: lerp(1.5, .8, clamp((n - 1) / 11)) * lerp(.95, 1.05, Math.random()), loud: lerp(.6, 1.15, clamp(n / 10)) }); }
  /** A lunge ends in the reef or on the `glass`: a knock, a stumble in the music while it hangs there, a spring, and birds. */
  bonk(glass: boolean, pan: number): void {
    const { charge, ctx: c, band } = this, springs = SPRINGS[glass ? 'glass' : 'reef'];
    if (charge) this.attempt(() => this.stop(charge, .02));
    this.charge = null;
    this.play(glass ? 'splat' : 'bonk', { pan: pan * .6, front: true });
    this.play('boing', { pan, front: true, after: springs, loud: this.speaking ? .38 : 1 });
    this.play('dizzy', { pan, after: springs + SINGS });
    if (c && this.heard) this.attempt(() => {
      const { gain } = this.dip, now = c.currentTime, back = now + SPRINGS.reef;
      gain.cancelScheduledValues(now); gain.setTargetAtTime(LEFT, now + .02, .05); gain.setTargetAtTime(1, back, .1);
      const rate = band?.voice.source.playbackRate;
      rate?.cancelScheduledValues(now); rate?.setTargetAtTime(DRAGS, now, .06); rate?.setTargetAtTime(this.pace, back - .1, .07);
    });
  }

  /** The lighthouse's light in the hammerhead's eyes: a shimmer of glass, brighter if it `broke` its aim. */
  dazzled(broke: boolean, pan: number): void { this.play('dazzled', { pan, loud: broke ? 1 : .6, rate: (broke ? 1 : 1.18) * lerp(.97, 1.03, Math.random()) }); }

  /** Call it as the jaws start to shut on the screen: all else is swallowed at once, and goes on in there, and the clack comes as they meet. */
  jaw(): void {
    let shut = SHUT;
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) shut = .04; } catch { /* Not in a browser. */ }
    const c = this.ctx;
    if (c && this.heard) this.attempt(() => {
      this.stopAll(.12);
      this.swallow(c, shut + .3);
    });
    this.play('jaw', { front: true, after: shut });
  }

  /** The day is over. If its time ran `out`, everything goes under first, for a moment. */
  dusk(out = false): void {
    const c = this.ctx;
    if (c && this.heard) this.attempt(() => {
      this.stopAll(out ? .1 : .2);
      if (out) this.swallow(c, HUSH);
      this.dive(c, .6, .1, 1.6, .5);
    });
    this.play('dusk', { front: true, after: out ? HUSH : 0 });
  }

  private lapBus!: GainNode;
  private onChart = false;
  /** Keep the match track loading behind the roll. Cut the surf and music until the splash. */
  chart(on: boolean): void {
    this.onChart = on;
    const c = this.ctx;
    if (c) this.attempt(() => {
      this.dip.gain.cancelScheduledValues(c.currentTime);
      this.dip.gain.setTargetAtTime(on ? 0 : 1, c.currentTime, on ? .04 : .28);
      this.tide(c, .05);
    });
  }

  cutLap(): void {
    const c = this.ctx;
    if (c) this.attempt(() => {
      const g = this.lapBus.gain;
      g.cancelScheduledValues(c.currentTime);
      g.setTargetAtTime(0, c.currentTime, .005);
    });
  }
  private readonly lap = new Map<ChaseSound, Clip>();
  /** Each pass moves up one pentatonic step. Start lower on longer laps so the last note always leads into the same chord. */
  chase(what: ChaseSound, pan: number, left = 0): void {
    const c = this.ctx;
    if (!c || !this.heard) return;
    this.attempt(() => {
      if (what === 'land' || what === 'off') {
        this.lapBus.gain.cancelScheduledValues(c.currentTime);
        this.lapBus.gain.setValueAtTime(1, c.currentTime);
      }
      let clip = this.lap.get(what);
      if (!clip) {
        clip = trimmed(chaseBuffer(c, what));
        this.lap.set(what, clip);
      }
      const rate = what === 'hop' ? 2 ** ((CHASE_NOTES[left] ?? -12) / 12) : 1;
      const build = what === 'roll' ? .45 + .65 * left : 1;
      this.startClip(c, clip, CHASE_LEVEL[what] * build, { pan: pan * .65, rate }, this.lapBus);
    });
  }

  /** The clock of the last seconds, louder the later it is (`k`, 0 to 1), and light between two seconds. The growl still drowns it. */
  tick(k = 1, whole = true): void { this.play('tick', { loud: lerp(.6, 1, k) * (whole ? 1 : .75) }); }
  /** The drum under it. */
  drum(k = 1, whole = true): void { this.play('drum', { loud: lerp(.5, 1, k) * (whole ? 1 : .45), rate: whole ? 1 : 1.12 }); }

  /**
   * The score of the opening film from `at` seconds into it, or an end to it. Called on every frame: it starts it, sets it
   * right when it is far off, and says where in it the ear is, so that the picture can keep to it. Null while it can't be heard.
   */
  film(at: number | null): number | null {
    const c = this.ctx, clip = this.clips.get(SCORE);
    if (at !== null && (!c || !this.heard || !clip || at >= clip.long)) return null;
    let ear: number | null = null;
    this.attempt(() => {
      const { reel } = this, lag = (c as AudioContext).outputLatency || 0;
      if (reel && (at === null || Math.abs(c!.currentTime - reel.began - lag - at) > .5)) this.stop(reel.voice, at === null ? .12 : .03);
      if (at === null) return;
      if (!this.reel) {
        const source = c!.createBufferSource(), gain = c!.createGain(), start = Math.max(c!.currentTime + .005, WARM);
        // Some speakers are late, those without a wire most of all. It starts as far on, to come out of them where the film is.
        const from = Math.min(at + lag, clip!.long);
        source.buffer = clip!.buffer;
        gain.gain.value = 0;
        gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(FILM, start + .01);
        source.connect(gain).connect(this.mouth);
        source.start(start, from);
        const voice = { source, gain, nodes: [source, gain], end: start + clip!.long - from };
        this.voices.push(voice);
        this.reel = { voice, began: start - from };
      }
      ear = c!.currentTime - this.reel!.began - lag;
    });
    return ear;
  }

  /** Whether the score is there. The music may play on until it is. */
  get scored(): boolean { return this.clips.has(SCORE); }

  join(): void { this.play('join', { front: true }); }
  ready(): void { this.play('ready', { front: true }); }
  /** Feedback while typing the room code: climbing pop on add, soft low pop on delete, brief dud on invalid submit. */
  typeKey(kind: 'add' | 'del' | 'no', len: number): void {
    if (kind === 'no') { this.play('tired', { front: true, rate: 1.1, loud: .35, most: .18 }); return; }
    const k = clamp((kind === 'add' ? len - 1 : len) / 5);
    this.play('join', {
      front: true,
      pan: lerp(-.25, .25, k),
      rate: kind === 'add' ? lerp(1.0, 1.5, k) : lerp(.7, .9, k),
      loud: kind === 'add' ? .45 : .3,
      most: kind === 'add' ? .16 : .14,
    });
  }

  /* The board between two matches (rivalry.ts), with one player on either side. */
  /** Another fish is counted, `k` of the way to the last: higher and higher. */
  counted(k: number, pan: number): void { this.play('eat', { pan, rate: lerp(.85, 1.9, clamp(k)), loud: .8, most: .2 }); }
  /** The point comes down, and the music ducks. */
  point(pan: number): void {
    const c = this.ctx;
    this.play('hit', { pan: pan * .5, front: true });
    if (c && this.heard) this.attempt(() => this.dive(c, .5, .01, .3, .2));
  }
  /** One number runs into the other: a tap from whoever is behind, a real knock from whoever leads. */
  knock(hard: number, pan: number): void {
    this.play('bonk', { pan, rate: lerp(1.7, 1, hard), loud: lerp(.3, .7, hard), most: lerp(.16, .4, hard) });
    if (hard > .5) this.play('boing', { pan, after: .12, rate: 1.25, loud: .5 });
  }
  /** Both at once. */
  clash(): void { this.play('hit', { front: true, rate: 1.25, loud: .7 }); this.play('bonk', { rate: .85, loud: .6 }); }
  hop(pan: number): void { this.play('join', { pan, rate: lerp(1.2, 1.45, Math.random()), loud: .55 }); }
  /** A fire goes out. */
  doused(pan: number): void { this.play('pfft', { pan, rate: 1.15, loud: .8 }); }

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
    // Give the title and film priority. A turn always opens with a few quiet seconds. Where they play is called before the first.
    if (c && this.tune) for (const file of this.tune === 'join' || this.tune === 'result' ? CALLS : Object.keys(lines)) {
      if (!this.bytes.has(file)) this.bytes.set(file, this.fetch(file));
      if (!this.decoded.has(file)) this.decoded.set(file, this.unpack(c, file, 'voice'));
    }
    // All of the music is fetched as soon as any is wanted, but a piece takes a lot of room unpacked, so that waits for its turn.
    const { tune } = this;
    if (tune) for (const file of [TUNES[tune], SCORE, ...Object.values(TUNES)]) if (!this.bytes.has(file)) this.bytes.set(file, this.fetch(file));
    // The film follows the joining at once, and is cut to its score, which has to be there by then.
    if (c) for (const file of [tune && TUNES[tune], tune === 'join' && SCORE, this.next && TUNES[this.next]]) if (file && !this.decoded.has(file)) this.decoded.set(file, this.unpack(c, file, 'music'));
  }

  private async fetch(file: string): Promise<ArrayBuffer | null> {
    // The score keeps its name when the film is cut anew, so an old one that the browser has kept would no longer fit.
    try { const r = await fetch(lines[file] ?? HOME + file, file === SCORE ? { cache: 'no-cache' } : undefined); return r.ok ? await r.arrayBuffer() : null; } catch { return null; }
  }

  private async unpack(c: BaseAudioContext, file: string, what: Heard | 'music' | 'voice'): Promise<void> {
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

  /** Turns the music that plays into what is wanted, once that is there. Until then it plays on, so that there is always some. */
  private strike(c: BaseAudioContext): void {
    const { band, tune } = this, clip = tune && this.clips.get(TUNES[tune]), now = c.currentTime;
    if (band?.tune === tune || (tune && !clip)) return;
    // Together the two are as loud as one all the way: as much is won here as is lost there.
    const fade = (p: AudioParam, from: number, over: number, way: (k: number) => number) => {
      p.setValueAtTime(way(0), from);
      for (let i = 1; i <= 12; i++) p.linearRampToValueAtTime(way(i / 12), from + over * i / 12);
    };
    if (band) {
      const { voice, edge } = band;
      fade(voice.gain.gain, now, TURNS, k => (k < 1 ? Math.cos(k * Math.PI / 2) : 0));
      edge.frequency.setTargetAtTime(SINKS, now, TURNS / 6);
      voice.source.stop(now + TURNS + .02); voice.end = now + TURNS + .02;
      this.fading.push(voice);
      this.band = null;
    }
    if (!tune || !clip) return;
    // It comes and goes by a fader each, so that it can go while it is still coming.
    const source = c.createBufferSource(), rise = c.createGain(), edge = c.createBiquadFilter(), gain = c.createGain(), full = MUSIC * clip.even;
    source.buffer = clip.buffer; source.loop = true; source.playbackRate.value = this.pace;
    edge.type = 'lowpass'; edge.frequency.value = OUTSIDE; edge.Q.value = .5;
    rise.gain.value = 0;
    const at = Math.max(now, WARM);
    fade(rise.gain, at, band ? TURNS : COMES, k => full * Math.sin(k * Math.PI / 2));
    source.connect(rise).connect(edge).connect(gain).connect(this.far);
    source.start(at);
    this.band = { tune, edge, voice: { source, gain, nodes: [source, rise, edge, gain], end: Infinity } };
  }

  /** How loud and how clear the music is where it is now. */
  private get air(): { loud: number; clear: number } {
    const { tense } = this, deep = this.deep || this.held;
    // An even way up to the ear, which hears pitch in steps of so many times.
    return deep ? DEEP : tense === null ? { loud: 1, clear: CLEAR } : { loud: lerp(CALM.loud, TENSE.loud, tense), clear: CALM.clear * (TENSE.clear / CALM.clear) ** tense };
  }
  /** Down into the deep, or up out of it, which is quicker. Danger is there at once too, and is got over slowly (`eases`). */
  private place(c: BaseAudioContext, eases = false): void {
    const { air } = this, deep = this.deep || this.held, now = c.currentTime;
    this.near.gain.setTargetAtTime(air.loud, now, eases ? .7 : deep ? .35 : .15);
    this.far.frequency.setTargetAtTime(air.clear, now, eases ? .7 : deep ? .2 : .4);
  }

  /** The music makes way: down to `to`, and up again `after` seconds. `down` and `up` are how gently. */
  private dive(c: BaseAudioContext, to: number, down: number, after: number, up: number): void {
    const { gain } = this.dip, now = c.currentTime;
    gain.cancelScheduledValues(now); gain.setTargetAtTime(to, now, down); gain.setTargetAtTime(1, now + after, up);
  }

  /** Everything but what is in front is heard from inside a mouth for `long`, and comes out of it. */
  private swallow(c: BaseAudioContext, long: number): void {
    const { gain } = this.hush, { frequency } = this.mouth, now = c.currentTime;
    gain.cancelScheduledValues(now); gain.setTargetAtTime(.5, now, .03); gain.setTargetAtTime(1, now + long, .15);
    this.dive(c, .85, .03, long, .15);
    frequency.cancelScheduledValues(now); frequency.setTargetAtTime(INSIDE, now, .03); frequency.setTargetAtTime(OUTSIDE, now + long, .5);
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
    return this.startClip(c, clip, LEVEL[what] * (take.gain ?? 1), how);
  }

  private spoken: Voice | null = null;
  private booth?: BiquadFilterNode;

  /** The announcer, close to the mic: no rumble, clear consonants, every word about as loud. The room is only felt, never heard as an echo. */
  private announcerBus(c: BaseAudioContext): AudioNode {
    if (this.booth) return this.booth;
    const band = (type: BiquadFilterType, f: number, q: number, db = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; return b; };
    const rumble = band('highpass', 95, .7), mud = band('peaking', 280, .9, -2.5), words = band('peaking', 2600, 1, 3.5);
    const even = c.createDynamicsCompressor(), level = c.createGain(), room = c.createConvolver();
    even.threshold.value = -24; even.knee.value = 10; even.ratio.value = 3; even.attack.value = .005; even.release.value = .12;
    level.gain.value = SPOKEN;
    room.normalize = false; room.buffer = booth(c);
    rumble.connect(mud).connect(words).connect(even).connect(level).connect(this.effects);
    level.connect(room).connect(this.effects);
    return this.booth = rumble;
  }

  private get speaking(): boolean {
    return !!this.spoken && !!this.ctx && this.spoken.end > this.ctx.currentTime;
  }

  /** He calls a spot, over whatever he was still saying. `soon`: at once, rather than after the splash. */
  call(line: string, soon = false): void { this.falter(); this.announce(line, soon ? 0 : .14); }
  /** He stops in the middle of a word. */
  falter(): void { if (this.speaking) this.attempt(() => { this.stop(this.spoken!, .03); this.spoken = null; }); }

  snap(pan: number): void { this.play('jaw', { pan, loud: .7 }); }

  announce(line: string, after = .14): void {
    const clip = this.clips.get(voiceFile(line));
    const c = this.ctx;
    if (!clip || !c || !this.heard) return;
    this.attempt(() => {
      this.spoken = this.startClip(c, clip, .78, { after }, this.announcerBus(c));
    });
  }

  private startClip(c: BaseAudioContext, clip: Clip, level: number, how: How, output: AudioNode = how.front ? this.front : this.effects): Voice | null {
    let made: Voice | null = null;
    this.attempt(() => {
      const { pan, rate = 1, loud = 1, after = 0, most = Infinity } = how;
      const source = c.createBufferSource(), gain = c.createGain(), nodes: AudioNode[] = [source, gain];
      const at = Math.max(c.currentTime + .005, WARM) + after, long = Math.min(most, clip.long / rate), full = level * clip.even * loud, fade = Math.min(.08, long * .3);
      this.sweep(c.currentTime);
      while (this.voices.length >= MOST) this.stop(this.voices[0], .02);
      source.buffer = clip.buffer; source.playbackRate.value = rate;
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(full, at + .002);
      gain.gain.setValueAtTime(full, at + long - fade); gain.gain.linearRampToValueAtTime(0, at + long);
      source.connect(gain);
      // Both players share the speakers, so nothing goes all the way to one side.
      this.toSide(c, gain, pan === undefined ? undefined : clamp(pan, -1, 1) * .75 || 0, output, nodes);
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
    if (this.reel?.voice === v) this.reel = null;
    if (v.end <= now) { this.fading.push(v); return; }
    // From wherever its loudness is: a fader of its own, since a ramp that is under way can't be taken over everywhere.
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now); else gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0, now, over / 5);
    v.source.stop(now + over);
    v.end = now + over;
    this.fading.push(v);
  }

  /** The score of the film is music, so it takes longer to go, and meets what comes after it. */
  private stopAll(over: number): void {
    if (this.ctx) for (const v of this.voices) this.stop(v, v === this.reel?.voice && over > .03 ? over + TURNS : over);
    this.charge = this.spoken = null;
  }

  /** Lets go of what has finished. */
  private sweep(now: number): void {
    const goes = (v: Voice) => { if (v.end + .05 > now) return true; for (const n of v.nodes) n.disconnect(); return false; };
    this.voices = this.voices.filter(goes);
    this.fading = this.fading.filter(goes);
  }

  /** Fades out for a mute or a page that nobody sees, then stops the clock, so that whatever was playing goes on from there. */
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
      // The music swells back in, instead of bursting out where it was.
      if (!quiet) this.dive(c, 0, .001, .03, .12);
      if (quiet) this.timer = setTimeout(() => this.attempt(() => { c.suspend?.()?.catch(() => {}); }), FADE * 1000);
    });
  }

  /** Quieter and duller at night, and further off the closer danger is. */
  private tide(c: BaseAudioContext, over: number): void {
    const { night, danger } = this;
    this.wash.gain.setTargetAtTime(this.onChart ? 0 : lerp(1, .55, night) * lerp(1, .25, danger), c.currentTime, over);
    this.veil.frequency.setTargetAtTime(lerp(3200, 1400, night) * lerp(1, .6, danger), c.currentTime, over);
    this.was = { night, danger, at: c.currentTime };
  }

  private build(c: BaseAudioContext): void {
    const gain = (value: number) => { const g = c.createGain(); g.gain.value = value; return g; };
    const low = (f: number) => { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = .5; return b; };
    this.effects = gain(1); this.front = gain(1); this.hush = gain(1); this.master = gain(1); this.wash = gain(0);
    this.veil = low(3200); this.mouth = low(OUTSIDE);
    this.far = low(this.air.clear); this.near = gain(this.air.loud); this.dip = gain(this.onChart ? 0 : 1);
    this.lapBus = gain(1); this.lapBus.connect(this.effects);
    const water = low(9000), back = gain(LIFT * undone(GLUE)), lift = gain(undone(LIMIT)), ceiling = c.createWaveShaper();
    const press = ({ from, ratio }: { from: number; ratio: number }, attack: number, release: number) => {
      const p = c.createDynamicsCompressor();
      p.threshold.value = -from; p.knee.value = 0; p.ratio.value = ratio; p.attack.value = attack; p.release.value = release;
      return p;
    };
    // Slow enough to let the first knock of a blow through.
    const glue = press(GLUE, .008, .25), limiter = press(LIMIT, .002, .12);
    // What still gets past it is rounded off instead of cut.
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1, a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .22 * Math.tanh((a - .7) / .22)); });
    this.effects.connect(this.hush);
    this.veil.connect(this.wash).connect(this.hush).connect(this.mouth);
    this.far.connect(this.near).connect(this.dip).connect(this.mouth);
    this.mouth.connect(water); this.front.connect(water);
    water.connect(glue).connect(back).connect(limiter).connect(lift).connect(ceiling).connect(this.master).connect(c.destination);
    this.tide(c, .5);
  }
}

/** A small room, a little different to each ear: over in a fifth of a second, and far under the voice itself. */
function booth(c: BaseAudioContext): AudioBuffer {
  const hz = c.sampleRate, room = c.createBuffer(2, Math.ceil(hz * .2), hz), start = Math.round(.012 * hz);
  let seed = 41;
  for (let ear = 0; ear < 2; ear++) {
    const samples = room.getChannelData(ear);
    let energy = 0, soft = 0;
    for (let i = start; i < samples.length; i++) {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      // Dull, as walls are, so that it adds no hiss to an s.
      soft += (seed / 2147483648 - soft) * .35;
      samples[i] = soft * Math.exp(-26 * (i - start) / hz);
      energy += samples[i] ** 2;
    }
    for (let i = start; i < samples.length; i++) samples[i] *= ROOM / Math.sqrt(energy);
  }
  return room;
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
