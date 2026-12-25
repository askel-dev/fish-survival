import { Fishes } from './card-fish';
import { Batch, type GL } from './card-gl';
import { Passes, type Drawn, type Glints } from './card-passes';
import { artOf } from './card-art';
import { CELL, beamAt, shining, type Halo } from './glow';
import { clamp } from './grid';
import { beginTerrainFrame } from './ground';
import type { Color } from './kit';
import { CLOUD_BY, inksOf, type Env } from './light';
import { POND } from './map';
import { fullAt, mistInks, misty } from './mist';
import { SLIDES } from './noise';
import type { Frame, Glow, Hammerhead, Painter, Swimmer } from './painter';
import { scenery } from './scene';
import { AGES, SeaTables, tideOf } from './sea';
import { CLOUD, pushAt, sunny } from './shade';
import { FLAG, FRAME, FRAME_SIZE, GLOWS, GLOWS_AT, LAMPS, LAMPS_AT, RANK, SLOTS_AT, type Field } from './shaders';
import { WATER_SIZE } from './shaders-sea';
import { SLOT } from './slid';
import { SWEEP } from './sweep';
import { breathOf, type Lamp } from './things';

/*
 * The island on the graphics card, art pixel by art pixel, but what moves stands where it truly is and not on whole ones.
 * What never changes lies on the card already (card-art.ts, card-ground.ts). What the game draws is only
 * written down, a few numbers each, until the frame is done, and then the card does the rest (card-passes.ts).
 */
const TAU = Math.PI * 2;
const mod = (n: number, by: number): number => ((n % by) + by) % by, turn = (n: number): number => mod(n, TAU);

export class Card implements Painter {
  w = 0; h = 0; cx = 0; cy = 0;
  env!: Env;
  /** Screen pixels to an art pixel; the size of the page; how much of an art pixel the view's corner is at, and by how many whole screen pixels the picture is moved for it. */
  private fine = 1; private wide = 0; private high = 0;
  private slideX = 0; private slideY = 0; private slipX = 0; private slipY = 0;
  /** The world pixel of the first point that the light round things is worked out at. */
  private lightX = 0; private lightY = 0;

  private readonly numbers = new Float32Array(FRAME_SIZE * 4);
  private readonly whole = new Int32Array(this.numbers.buffer);
  private readonly at = Object.fromEntries(Object.keys(FRAME).map((name, k) => [name, k * 4])) as Record<Field, number>;
  private readonly tables = new SeaTables();
  private readonly water = new Float32Array(WATER_SIZE * 4);
  /** The hour's water is not on the card yet. */
  private newWater = true;

  private readonly drawn = {
    fishes: new Fishes(), sharks: new Batch(16), ovals: new Batch(12), halos: new Batch(8), under: new Batch(4, true, 256), foam: new Batch(4, true, 256), over: 0, runs: [] as { program: 'fish' | 'shark' | 'under'; batch: Batch; from: number; n: number }[],
  } satisfies Drawn;
  /** The rank of what was drawn last, and how far off its whole pixels that was, or -1 if it was no single pixel. */
  private rank = 0; private off = -1;
  private stage: 'under' | 'surface' | 'over' = 'under';
  private passes!: Passes;
  /** The frame drawn last: a game that waits in a menu won't draw it again. */
  private last: Frame | null = null;

  constructor(private readonly gl: GL) { this.build(); }

  /** Puts everything on the card that stays there: at the start, and again if the card has lost it. */
  build(): void {
    this.passes = new Passes(this.gl, this.drawn, this.numbers.length, this.water.length);
    this.newWater = true;
    if (this.w) this.passes.fit(this.w, this.h, this.wide, this.high);
    if (this.last) this.paint(this.last);
  }
  /** Fills a page of `wide` by `high` screen pixels, `fine` of them to an art pixel. */
  fit(wide: number, high: number, fine: number): void {
    // An art pixel more each way: the view's corner is seldom at a whole one.
    this.w = Math.ceil(wide / fine) + 1; this.h = Math.ceil(high / fine) + 1;
    this.wide = wide; this.high = high; this.fine = fine;
    if (!this.gl.isContextLost()) this.passes.fit(this.w, this.h, wide, high);
  }

  paint(frame: Frame): void {
    this.last = frame;
    if (this.gl.isContextLost()) return;
    const { x, y, t, env, glows, under, surface, over } = frame, { drawn, fine, w, h } = this, cx = (this.cx = Math.floor(x)), cy = (this.cy = Math.floor(y));
    this.env = env;
    this.slideX = (x - cx) * fine; this.slideY = (y - cy) * fine;
    this.slipX = Math.ceil(this.slideX - .5) || 0; this.slipY = Math.ceil(this.slideY - .5) || 0;
    this.lightX = Math.floor(cx / CELL) * CELL; this.lightY = Math.floor(cy / CELL) * CELL;
    beginTerrainFrame();
    this.passes.ground.show(cx, cy, w, h);

    drawn.fishes.begin();
    drawn.sharks.n = drawn.ovals.n = drawn.halos.n = drawn.under.n = drawn.foam.n = drawn.over = drawn.runs.length = 0;
    this.stage = 'under'; this.rank = RANK.swim; this.off = -1; under(this);
    this.stage = 'surface'; this.rank = RANK.laid + 3000; this.off = -1; surface(this);
    this.stage = 'over'; this.rank = RANK.over; this.off = -1; over(this);

    if (this.tables.set(env) || this.newWater) this.sendWater();
    const view = { x0: cx, y0: cy, x1: cx + w, y1: cy + h }, mirrors = scenery.mirrors.visible(view).length > 0, lamps = env.lamp > 0 ? scenery.lamps.visible(view) : [];
    this.tell(t, env, glows, lamps, mirrors);
    this.passes.draw(this.numbers, { cy, mirrors, glints: this.glintsAt(env, x, y), misty: misty(env), dark: env.dark > 0 });
  }

  /* ---------------------------------------------------------------- what the game draws */

  sees(x: number, y: number, rx: number, ry = rx): boolean { return x + rx >= this.cx && x - rx < this.cx + this.w && y + ry >= this.cy && y - ry < this.cy + this.h; }
  /** How far a place is right (or down) of the art pixel it is drawn at, in screen pixels: `n` across from the view's corner. */
  private rest(n: number, slide: number, slip: number): number { return Math.floor(n * this.fine - slide + .5) + slip - Math.round(n) * this.fine; }
  private restX(x: number): number { return this.rest(x - this.cx, this.slideX, this.slipX); }
  private restY(y: number): number { return this.rest(y - this.cy, this.slideY, this.slipY); }
  /** The next rank. Pixels one after another that are all as far off never cover each other, so they share one: there are far fewer ranks than pixels in the name of the game. */
  private next(off = -1): number { if (off < 0 || off !== this.off) this.rank++; this.off = off; return this.rank; }
  /** The next of a kind that swims is drawn with those before it, if they are the same kind. */
  private run(program: 'fish' | 'shark' | 'under', batch: Batch): void {
    const { runs } = this.drawn, last = runs[runs.length - 1];
    if (last?.program === program) last.n++; else runs.push({ program, batch, from: batch.n - 1, n: 1 });
  }
  /** A pixel of its own, in the water or on it. */
  private dot(to: Batch, x: number, y: number, color: Color, deep: number, how: number): boolean {
    const qx = Math.round(x) - this.cx, qy = Math.round(y) - this.cy;
    if (qx < 0 || qy < 0 || qx >= this.w || qy >= this.h) return false;
    const at = to.next(), { ints } = to, off = this.restX(x) & 31 | (this.restY(y) & 31) << 5;
    ints[at] = qx | qy << 16; ints[at + 1] = off | deep << 10; ints[at + 2] = color; ints[at + 3] = this.next(off) | how << 16;
    return true;
  }
  under(x: number, y: number, color: Color, deep: number, mine = false): void { if (this.dot(this.drawn.under, x, y, color, Math.max(1, deep) | +mine << 8, this.drawn.ovals.n)) this.run('under', this.drawn.under); }
  foam(x: number, y: number, color: Color, high = false): void { const over = this.stage === 'over'; if (this.dot(this.drawn.foam, x, y, color, +(high && !over) << 8, over ? FLAG.over : FLAG.laid) && over) this.drawn.over++; }
  fishShade(x: number, y: number, h: number, long: number, wide: number, above: number): void {
    const core = .56 * (1 - above / 150);
    if (core < .1) return;
    const off = 1 + Math.min(above * .06, long * .1), a = long * .4, b = Math.max(1.5, Math.min(wide * .36, a)), c = Math.cos(h), s = Math.sin(h), { ovals } = this.drawn, at = ovals.next();
    ovals.floats.set([
      Math.round(x + off) - this.cx, Math.round(y + off + 2) - this.cy, this.restX(x + off), this.restY(y + off + 2), c, s, a, b,
      core, ovals.n, Math.ceil(Math.hypot(a * c, b * s)), Math.ceil(Math.hypot(a * s, b * c)),
    ], at);
  }
  fish(f: Swimmer): void {
    const { fishes, ovals } = this.drawn, had = fishes.bodies.n;
    fishes.add(f, f.x - this.cx, f.y - this.cy, this.env.dark, this.next(), ovals.n);
    if (fishes.bodies.n > had) this.run('fish', fishes.bodies);
  }
  hammerhead({ x, y, h, beat, bend, deep, gold, charge }: Hammerhead): void {
    const { sharks, ovals } = this.drawn, at = sharks.next();
    const gleam = gold ? (shining(0, this.env.dark * .5) >>> 24 || 1) : 0;
    sharks.floats.set([Math.round(x) - this.cx, Math.round(y) - this.cy, this.restX(x), this.restY(y), Math.cos(h), Math.sin(h), turn(beat), bend, deep, this.next(), ovals.n, gleam, charge ?? 0, charge === undefined ? 0 : clamp((this.env.night - .25) / .5), 0, 0], at);
    this.run('shark', sharks);
  }
  halo(x: number, y: number, { rgb, r, k }: Halo, by = 1): void {
    if (this.env.dark <= 0) return;
    const { halos } = this.drawn, at = halos.next();
    halos.floats.set([(x - this.lightX) / CELL, (y - this.lightY) / CELL, r / CELL, 0, rgb[0], rgb[1], rgb[2], k * by], at);
  }

  /* ---------------------------------------------------------------- what the shaders go by */

  private set(name: Field, a: number, b = 0, c = 0, d = 0): void {
    const to = FRAME[name] === 'ivec4' ? this.whole : this.numbers, k = this.at[name];
    to[k] = a; to[k + 1] = b; to[k + 2] = c; to[k + 3] = d;
  }
  private sendWater(): void {
    const { lines, pondLines } = this.tables;
    this.water.set(lines); this.water.set(pondLines, lines.length);
    this.passes.tellWater(this.water);
    this.newWater = false;
  }

  /** Stars in the deep by night, and by day glints in the shallows (`glintVertex` in shaders-scene.ts). */
  private glintsAt({ night, mist }: Env, eyeX: number, eyeY: number): Glints | null {
    const { cx, cy, w, h } = this, by = clamp((night - .8) / .2), kind = by >= .2 ? 0 : night <= .2 && mist <= .5 ? 1 : -1;
    if (kind < 0) return null;
    // The stars hang back with the sky as the view moves.
    const S = kind ? 74 : 19, ox = kind ? 0 : eyeX * .8, oy = kind ? 0 : eyeY * .8, x = Math.floor((cx - ox) / S), y = Math.floor((cy - oy) / S);
    return { kind, x, y, across: Math.floor((cx - ox + w) / S) - x + 1, down: Math.floor((cy - oy + h) / S) - y + 1, at: [x * S + ox - cx, y * S + oy - cy, by] };
  }

  /** Writes down everything the shaders go by. Clocks are kept to a turn, or a day's play would wear away their fractions. */
  private tell(t: number, env: Env, glows: readonly Glow[], lamps: readonly Lamp[], mirrors: boolean): void {
    const { cx, cy, w, h, numbers } = this, { night, dark } = env;
    const near = cx < POND.x + POND.rx + 18 && cx + w > POND.x - POND.rx - 18 && cy < POND.y + POND.ry + 14 && cy + h > POND.y - POND.ry - 14, fog = misty(env);
    const ink = inksOf(env), beam = beamAt(t, env, cx, cy, w, h), tide = tideOf(env, w, h), [pale, top] = mistInks(env), rgb = (c: readonly number[], d = 0) => [c[0] / 255, c[1] / 255, c[2] / 255, d] as const;

    /* Lamps, and water that is stirred: only those that show. */
    let lit = 0, glass = false;
    for (const l of lamps.slice(0, LAMPS)) {
      const o = (LAMPS_AT + lit++ * 3) * 4, x = l.x - cx, y = l.y - cy, { w: pw, h: ph, lx, ly, place } = artOf().pools.get(l)!, breath = breathOf(l, t), wide = Math.round(l.r * .6);
      numbers.set([x, y, l.r, env.lamp > .1 ? env.lamp * breath : 0, x - lx, y - ly, place.x | pw << 12, place.y | ph << 12, breath * 256 | 0], o);
      if (env.lamp > .1 && env.lamp * breath > .6 && !(x + wide < 0 || x - wide >= w || y + Math.round(l.r * 1.1) < 0 || y - wide * .6 >= h)) glass = true;
    }
    const by = clamp((night - .3) / .5);
    let many = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    if (by > 0) for (const g of glows) {
      const r = g.r * 1.25, gx = g.x - cx, gy = g.y - cy, a = Math.max(0, Math.floor(gx - r)), b = Math.min(w - 1, Math.ceil(gx + r)), c = Math.max(0, Math.floor(gy - r * .72)), d = Math.min(h - 1, Math.ceil(gy + r * .72));
      if (a > b || c > d || g.k <= 0 || many === GLOWS) continue;
      x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, c); y1 = Math.max(y1, d);
      const o = (GLOWS_AT + many++) * 4;
      numbers[o] = gx; numbers[o + 1] = gy; numbers[o + 2] = r; numbers[o + 3] = Math.min(1, g.k) * by * 215;
    }

    /* What slides is moved on only where it is looked at: each keeps its own count of turns. */
    for (const [name, { slide, at: from }] of Object.entries(SLIDES)) {
      const asked = name.startsWith('glitter') ? tide.moon > 8 : name.startsWith('pond') ? near : name.startsWith('stir') ? many > 0 : name.startsWith('glass') ? glass : name === 'near' || name === 'far' ? fog : name === 'torn' ? mirrors : true;
      if (!asked) continue;
      slide.move(t);
      const { slots, every } = slide, high = slide.from.length / 256 - 1;
      for (let k = 0, s = 0, o = (SLOTS_AT + from) * 4; k < every; k++, s += SLOT, o += 4) {
        numbers[o] = slots[s] & 255 | (slots[s + 1] & high) << 8; numbers[o + 1] = slots[s + 2] + slots[s + 3] * 512; numbers[o + 2] = slots[s + 4]; numbers[o + 3] = slots[s + 5];
      }
    }

    this.set('view', cx, cy, w, h);
    this.set('page', this.fine, this.slipX, this.slipY, this.high);
    this.set('slide', this.slideX, this.slideY, t);
    this.set('sun', env.sx, env.sy, sunny(env));
    this.set('many', many, lit, +fog, +near);
    this.set('hour', night, dark, env.lamp, env.mist);
    this.set('eyes', ink.bend, ink.grey, this.last?.reefFade ?? 0);
    this.set('lo', ...rgb(ink.lo)); this.set('hi', ...rgb(ink.hi)); this.set('inkShade', ...rgb(ink.deep)); this.set('inkSea', ...rgb(ink.sea)); this.set('inkSpot', ...rgb(ink.spot));
    const sun = clamp((.6 - night) * 6);
    this.set('cloud', mod(cx - t * 7, CLOUD), mod(cy - t * 2.2, CLOUD), sun * CLOUD_BY, sun);
    // One light at a time comes out of the lighthouse.
    const sweep = this.last?.sweep;
    this.set('beam', beam.x, beam.y, beam.cos, beam.sin);
    this.set('sweep', SWEEP.x - cx, SWEEP.y - cy, sweep === undefined ? 0 : Math.cos(sweep), sweep === undefined ? 0 : Math.sin(sweep));
    this.set('lights', cx - this.lightX, cy - this.lightY, sweep === undefined ? beam.by : 0, turn(t * .55 + this.lightY * .033 + this.lightX * .021));
    this.set('water', tide.crest, tide.glintMin, tide.netMin, tide.noon);
    this.set('glint', env.glint[0], env.glint[1], env.glint[2], 254);
    this.set('lip', tide.lip & 255, tide.lip >> 8 & 255, tide.lip >> 16 & 255, tide.lip >>> 24);
    this.set('glade', tide.moon, tide.half, tide.moonX, tide.moonY); this.set('moon', tide.tall, env.moon);
    const beats = [t * 5, t * 26, t * 4, t * 7], rolls = [t * .15, 0, 0, t * 9], floor = (n: number, by: number): number => Math.floor(n) % by, part = (n: number): number => n - Math.floor(n);
    this.set('beats', floor(beats[0], 1024), floor(beats[1], 256), floor(beats[2], 512), floor(beats[3], 512)); this.set('parts', part(beats[0]), part(beats[1]), part(beats[2]), part(beats[3]));
    this.set('beats2', floor(rolls[0], 256), Math.floor(part(rolls[0]) * AGES * 10000), 0, floor(rolls[3], 256)); this.set('parts2', part(rolls[0]), 0, 0, part(rolls[3]));
    this.set('wind', turn(t * .13), turn(t * 1.5), turn(t * 2.6), turn(t * 9)); this.set('trees', turn(t * 1.05), turn(t * 1.9), turn(t * 2.7), t % 832);
    this.set('rocking', turn(t * .8), turn(t * 1.6), turn(t * 1.1)); this.set('foam', turn(t * 1.25), turn(t * 1.05), turn(t * .6), turn(t * .37));
    this.set('bent', turn(cy * .62 + t * 2.3), turn(cy * .27 - t * 1.4), turn(cx * .43 + t * 1.9), turn(cx * .19 - t * 1.2));
    const push = pushAt(t), gx = push * 2 + t * 1.6, gy = t * .7;
    this.set('dapple', Math.floor(-push), part(-push), mod(Math.floor(gx), 128) + 1000 * mod(Math.floor(gy), 128), Math.floor(part(gx) * 4096) + part(gy));
    this.set('pale', pale[0], pale[1], pale[2], fullAt(env)); this.set('top', top[0], top[1], top[2]);
    this.set('stirred', x0, y0, x1, y1);
  }
}
