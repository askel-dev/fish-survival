import './film.css';
import { CUES, FACE, LENGTH, STILL, humAt, pictureAt } from './film-shots';
import type { Mesh } from './film-mesh';
import type { Model } from './film-sculpt';
import { Stage } from './film-stage';
import { clamp } from './grid';
import { P } from './palette';
import { mapped } from './prompts';
import type { Level } from './rumble';

/*
 * The opening film, before the two of them face each other. It is drawn as it plays: film-shots.ts says what happens,
 * film-stage.ts draws it, and its cast is sculpted by film-worker.ts while the players are still joining. Where any of
 * that can't be had it is never `ready`, and the match opens without it.
 */

/** Who plays what, for their names in the last pictures. */
export interface Billed { readonly bot?: boolean; readonly n: 1 | 2; readonly colour: string }
export type Cue = (typeof CUES)[number];
/** A key or button that can skip the film. */
export interface SkipKey { readonly id: string; readonly key: () => Node }

/** It is as wide as a cinema's at least: the page has bars over and under it. */
const WIDE = 2.2;
/** Seconds a key is held before it lets the film go, and how much faster that runs out again. */
const HOLD = .6, SLACK = 2;
/** Seconds within which a second tap of the same button lets the film go at once. */
const DOUBLE = .5;
/** Seconds the one picture stays, for those who want no motion. */
const STAYS = 2.6;
/**
 * A picture is only seen a while after it is drawn: about this many frames later than the next one. Those in it hold each
 * pose for a fifteenth of a second (film-shots.ts), so on average they are half of that behind as well, in seconds.
 */
const SEEN = 1.5, POSED = 1 / 30;
/** Frames in a row that say whether the picture is too fine for this machine, the longest they may take, and the coarsest it gets. */
const TRIAL = 24, SLOW = .0215, COARSE = .45;

const el = (className: string, ...inside: Node[]): HTMLElement => { const e = document.createElement('div'); e.className = className; e.append(...inside); return e; };
/** On to what comes after. */
const onward = () => mapped(['##....##....##', '####..####..##', '##############', '####..####..##', '##....##....##'], 'Skip', () => P.foam[2]);

/** Tracks holding or double-tapping a button to skip the film. */
export class FilmSkip {
  /** How long a key has been held, 0 to 1, or 1 once double-tapped. */
  held = 0;
  private readonly taps = new Map<string, number>();

  reset(): void { this.held = 0; this.taps.clear(); }

  /** Advances by `dt` seconds. Returns which key is active this frame, if any. */
  tick<T extends { readonly id: string }>(dt: number, held: T | null, tapped: readonly T[] = []): T | null {
    for (const [id, left] of this.taps) if (left <= dt) this.taps.delete(id); else this.taps.set(id, left - dt);
    for (const tap of tapped) {
      if (this.taps.has(tap.id)) { this.held = 1; held = tap; }
      else this.taps.set(tap.id, DOUBLE);
    }
    this.held = this.held >= 1 ? 1 : clamp(this.held + (held ? dt / HOLD : -dt * SLACK / HOLD));
    return held;
  }
}

export class Film {
  private canvas: HTMLCanvasElement | null = null;
  private stage: Stage | null = null;
  private worker: Worker | null = null;
  private box: HTMLElement | null = null;
  private names: { readonly el: HTMLElement; readonly from: number }[] = [];
  private skip!: HTMLElement; private key!: HTMLElement; private keyOf = '';
  private sculpted = false; private warm = false; private broken = false;
  private readonly skipping = new FilmSkip();
  private fine = 1; private frames = 0; private spent = 0; private before = Infinity; private settled = false;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Seconds a frame takes of late, and how far into the film the hands are, which are with the ear. */
  private pace = 1 / 60; private touch = 0;
  /** Seconds into it. */
  t = 0;
  /** What is felt since the last tick, and any sustained rumble at the current audio moment. */
  cues: readonly Cue[] = [];
  hum: readonly [Partial<Level>, number] | null = null;

  /** Gets it ready a little at a time. For every frame of the joining screen: once it is, this does nothing. */
  prepare(): void {
    if (this.broken || this.warm) return;
    try {
      if (!this.stage) {
        const canvas = this.canvas = document.createElement('canvas');
        canvas.role = 'img'; canvas.ariaLabel = 'A small fish and a hammerhead come face to face';
        // It is also told so when the film itself gives the card back.
        canvas.addEventListener('webglcontextlost', () => { if (this.canvas === canvas) this.fail(); });
        this.stage = new Stage(canvas);
        this.worker = new Worker(new URL('./film-worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data }: MessageEvent<[Model, Mesh] | null>) => { if (data) this.stage?.add(...data); else this.sculpted = true; };
        this.worker.onerror = () => this.fail();
      } else if (this.sculpted && this.stage.ready) {
        // The card takes its time over the first picture, so that is a tiny one that nobody sees.
        this.stage.fit(44, 20);
        this.stage.draw(pictureAt(STILL), STILL);
        this.warm = true;
      }
    } catch { this.fail(); }
  }
  get ready(): boolean { return this.warm && !this.broken; }
  /** Whether there is no more of it. */
  get over(): boolean { return this.broken || this.skipping.held >= 1 || this.t >= (this.calm.matches ? STAYS : LENGTH); }

  /** Puts it on the page, under `under`. */
  open(under: Element, shark: Billed, fish: Billed): void {
    const name = (who: Billed, what: 'shark' | 'fish') => {
      const e = el(`who ${what}`);
      e.textContent = who.bot ? 'Bot' : `P${who.n}`; e.style.setProperty('--mine', who.colour);
      return { el: e, from: FACE[what] };
    };
    this.t = 0; this.touch = 0; this.cues = []; this.hum = null; this.skipping.reset();
    this.names = [name(shark, 'shark'), name(fish, 'fish')];
    this.key = el('key');
    this.skip = el('skip', this.key, el('bar'), onward());
    this.keyOf = '';
    this.box = el('film', this.canvas!, ...this.names.map(n => n.el), this.skip);
    under.before(this.box);
    this.fit();
    this.draw();
  }

  fit(): void {
    if (!this.box) return;
    const dpr = devicePixelRatio || 1, w = innerWidth, h = Math.min(innerHeight, w / WIDE);
    this.canvas!.style.height = `${h}px`;
    this.box.style.setProperty('--tall', `${h}px`);
    this.stage!.fit(w * dpr, h * dpr, this.fine);
  }

  /**
   * On by `dt` seconds. `listen` is told where the film is and says where its score is, which it keeps to. `held` is the key
   * somebody has down, and `tapped` any keys newly pressed this frame.
   */
  tick(dt: number, listen: (at: number) => number | null, held: SkipKey | null, tapped: readonly SkipKey[] = []): void {
    if (!this.box) return;
    const was = this.t;
    if (!this.calm.matches) {
      if (dt) this.pace += (dt - this.pace) * .1;
      // What is drawn now is for the moment it is seen, so it is ahead of what is heard now.
      const ahead = this.pace * SEEN + POSED, ear = listen(Math.max(0, was - ahead)), felt = this.touch;
      // The ear notices a jump and the eye a stop, so it only runs a little faster or slower until they agree.
      this.t += dt + (ear === null ? 0 : clamp((ear + ahead - was) * 4, -.6, .6) * dt);
      // Lock haptics directly to the score's playback clock whenever audio is active.
      this.touch = Math.max(felt, ear ?? this.t - ahead);
      this.cues = CUES.filter(c => c.at > felt && c.at <= this.touch);
      this.hum = humAt(this.touch);
    } else { this.t += dt; this.cues = []; this.hum = null; }
    const shown = this.skipping.tick(dt, held, tapped);
    if (shown && shown.id !== this.keyOf) { this.keyOf = shown.id; this.key.replaceChildren(shown.key()); }
    this.skip.classList.toggle('on', !!shown);
    this.skip.style.setProperty('--held', String(Math.round(this.skipping.held * 16) / 16));
    this.draw();
    this.judge(dt);
  }

  /** Takes it off the page, and gives the card its memory back. */
  close(): void {
    this.box?.remove();
    this.box = null;
    this.free();
  }

  private draw(): void {
    const still = this.calm.matches, t = still ? STILL : this.t;
    for (const { el, from } of this.names) el.classList.toggle('on', still || (t >= from && t < FACE.off));
    try { this.stage!.draw(pictureAt(t), t); } catch { this.fail(); }
  }

  /** A picture too fine for the machine is made coarser, as long as that helps. */
  private judge(dt: number): void {
    if (this.settled || this.calm.matches) return;
    this.spent += dt;
    if (++this.frames < TRIAL) return;
    const each = this.spent / this.frames;
    this.frames = this.spent = 0;
    if (each < SLOW) return;
    if (each > this.before * .92 || this.fine <= COARSE) { this.settled = true; return; }
    this.before = each;
    this.fine = Math.max(COARSE, this.fine * .75);
    this.fit();
  }

  private fail(): void { this.broken = true; if (!this.box) this.free(); }
  private free(): void {
    const { stage, worker } = this;
    this.stage = null; this.worker = null; this.canvas = null;
    this.sculpted = false; this.warm = false;
    worker?.terminate();
    stage?.close();
  }
}
