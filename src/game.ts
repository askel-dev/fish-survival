import { Breath } from './breath';
import { bubbles } from './bubbles';
import { clamp, lerp, TAU } from './grid';
import { depthOf } from './ground';
import { ink, lit } from './kit';
import { Tear } from './lane';
import { P } from './palette';
import { envAt, type Env } from './light';
import { WORLD } from './map';
import { GULP, LADEN, drawMouthful, isGold } from './mouthful';
import { Player, type Steering } from './player';
import { STARTS } from './seen';
import { SHARK_LENGTH, Shark } from './shark';
import { Shoals, type Fish } from './shoal';
import type { Glow, Painter } from './painter';

const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');
const gleam = lit(ink('#ffe48c'));

export class Game {
  readonly player: Player;
  /** Sounds begun on this step, panned across the view. */
  readonly heard: { what: 'warn' | 'lunge' | 'eat' | 'gulp' | 'spit'; pan: number; size: number }[] = [];
  private readonly cue = (what: 'warn' | 'lunge' | 'eat' | 'gulp' | 'spit', x: number, size = 0): void => {
    const pan = clamp((x - this.player.x) / Math.max(1, this.camera.w / 2), -1, 1);
    this.heard.push({ what, pan, size });
  };
  readonly shark = new Shark();
  readonly shoals: Shoals;
  readonly camera = { x: 0, y: 0, w: 0, h: 0 };
  private readonly breath = new Breath();
  private readonly tear = new Tear();
  private t = 0;
  private env: Env;
  elapsed = 0;
  killedBy = '';
  /** It has eaten the hammerhead, which is what it is all for. */
  won = false;
  get over(): boolean { return this.won || !!this.killedBy; }
  private lastBite = -1;
  private effects: { x: number; y: number; born: number; meal: boolean; big?: boolean }[] = [];
  /** What is in its jaws, and the seconds till it is down. */
  private mouth: { fish: Fish; left: number } | null = null;
  private pressed = false;
  get chewing(): number { return this.mouth?.left ?? 0; }

  constructor(private readonly startHour = 13, life = 0) {
    this.env = envAt(startHour);
    const start = STARTS[life % STARTS.length];
    this.player = new Player(start);
    this.shoals = new Shoals(Infinity, start.at);
    this.shoals.reseed(life ? 32 + Math.floor(Math.random() * 1e6) : 31);
  }

  get hour(): number { return this.env.hour; }
  get danger(): number {
    const { player: p, shark } = this;
    if (p.hidden || shark.outgrown(p)) return 0;
    const { x, y } = shark.at;
    return clamp(1 - Math.hypot(x - p.x, y - p.y) / 260);
  }
  /** How dark it is, 0 at noon to 1 at midnight. */
  get night(): number { return this.env.night; }

  /** Whoever is after the player most, 0 to 1, and which way it is, from the left (-1) to the right (1). */
  get threat(): { k: number; side: number } {
    const { x, k } = this.worst;
    return { k, side: k && clamp((x - this.player.x) / 90, -1, 1) * .8 };
  }
  /** Where that one is. */
  private get worst(): { x: number; y: number; k: number } {
    const { player: p } = this;
    return [this.shark.threat, ...this.shoals.threats].reduce((most, { x, y, k }) => {
      const near = k * (.5 + .5 * clamp(1 - Math.hypot(x - p.x, y - p.y) / 160));
      return near > most.k ? { x, y, k: near } : most;
    }, { x: p.x, y: p.y, k: 0 });
  }
  /** Its eyes are on what it is about to eat, or has in its jaws, until something is after it or the hammerhead comes near. */
  private look(dt: number, ahead?: Fish): void {
    const { player: p, mouth, worst } = this, near = .7 * this.danger, by = worst.k >= near ? worst : this.shark.at;
    const food = mouth ? { x: p.x + Math.cos(p.heading) * p.length, y: p.y + Math.sin(p.heading) * p.length } : ahead;
    p.eyes.tick(dt, p, { food, threat: by, fear: Math.max(worst.k, near) }, false, !!calm && calm.matches);
  }

  resize(w: number, h: number): void {
    this.camera.w = w;
    this.camera.h = h;
    this.follow(1);
  }

  private follow(ease: number): void {
    const { camera: c, player: p } = this;
    const lead = p.speed ? Math.min(.26, Math.min(c.w, c.h) * .14 / p.speed) : 0;
    const x = p.x + p.vx * lead - c.w / 2;
    const y = p.y + p.vy * lead - c.h / 2;
    c.x = lerp(c.x, clamp(x, WORLD.x0, WORLD.x1 - c.w - 1), ease);
    c.y = lerp(c.y, clamp(y, WORLD.y0, WORLD.y1 - c.h - 1), ease);
  }

  tick(dt: number, input: Steering): void {
    this.heard.length = 0;
    if (this.over) return;
    this.t += dt;
    this.env = envAt(this.startHour + this.t / 45);
    const { camera: c, player: p, shoals } = this;
    if (this.elapsed || input.x || input.y || input.fast) this.elapsed += dt;
    this.chew(dt, input.fast);
    p.tick(dt, input);
    const ahead = shoals.ahead(p);
    p.dive(dt, this.mouth ? undefined : this.shark.ahead(p) ?? ahead);
    this.look(dt, ahead);
    this.breath.tick(dt, p, !this.elapsed);
    this.follow(1 - Math.exp(-dt * 9));
    const target = this.elapsed > 2 ? p : undefined;
    this.shark.tick(dt, shoals, target, c, this.cue);
    shoals.loom(p.x, p.y, p.length * .4, null, false, p.length);
    if (p.speed > 95) shoals.scare(p.x, p.y, 25);
    shoals.tick(dt, this.t, c.x + c.w / 2, c.y + c.h / 2, c.w, c.h, this.env.night > .5, target, this.cue);
    shoals.gild(p.length, c);
    this.tear.tick(dt);
    const sharkRush = this.shark.rushing;
    if (sharkRush) {
      this.tear.stir(dt, sharkRush.x, sharkRush.y, sharkRush.h, sharkRush.speed, sharkRush.length);
      shoals.scare(sharkRush.x, sharkRush.y, 40);
    }
    for (const r of shoals.rushing) this.tear.stir(dt, r.x, r.y, r.h, r.speed, r.length);
    if (!this.elapsed) return;
    this.effects = this.effects.filter(e => this.t - e.born < .45);
    if (p.dashing) {
      const back = p.length * .38;
      this.effects.push({ x: p.x - back * Math.cos(p.heading), y: p.y - back * Math.sin(p.heading), born: this.t, meal: false });
    }
    const killer = shoals.killer(p);
    if (this.shark.caught(p)) this.killedBy = 'hammerhead';
    else if (killer) this.killedBy = killer.school.sp.genome.variant?.replaceAll('-', ' ') ?? 'larger fish';
    else if (!this.mouth && this.shark.eaten(p)) {
      this.won = true;
      this.cue('eat', this.shark.at.x, SHARK_LENGTH);
    }
    if (this.over || this.mouth || this.t - this.lastBite < .08) return;
    const meal = shoals.bite(p);
    if (meal && isGold(meal, p.length)) this.mouth = { fish: meal, left: GULP };
    else if (meal) {
      p.eat(meal.above.len);
      this.lastBite = this.t;
      this.cue('eat', meal.x, meal.above.len);
      this.effects.push({ x: meal.x, y: meal.y, born: this.t, meal: true });
    }
  }

  /** A mouthful goes down in its own time. A dash lets go of it. */
  private chew(dt: number, fast: boolean): void {
    const { mouth, player: p } = this, spit = fast && !this.pressed;
    this.pressed = fast;
    if (mouth) {
      const { above } = mouth.fish, out = p.length * .45 + above.len * .5;
      let x = p.x + Math.cos(p.heading) * out, y = p.y + Math.sin(p.heading) * out;
      if (depthOf(x, y) < 10) { x = p.x; y = p.y; }
      mouth.left -= dt;
      if (spit) {
        mouth.fish.deep = p.deep;
        this.shoals.release(mouth.fish, x, y, p.heading);
        this.lastBite = this.t + .5;
        this.cue('spit', p.x, above.len);
        this.mouth = null;
      } else if (mouth.left <= 0) {
        p.eat(above.len, true);
        this.lastBite = this.t;
        this.cue('gulp', p.x, above.len);
        this.effects.push({ x: p.x + Math.cos(p.heading) * p.length * .4, y: p.y + Math.sin(p.heading) * p.length * .4, born: this.t, meal: true, big: true });
        this.mouth = null;
      }
    }
    p.laden = this.mouth ? LADEN : 1;
  }

  draw(view: Painter): void {
    const { camera, t, player, shoals, shark, breath, tear, env, effects, killedBy, won, mouth } = this;
    const glows: Glow[] = [];
    if (env.night > .3) {
      const live = killedBy || won ? undefined : player;
      shoals.glows(glows, t, live);
      if (!won) shark.glows(glows, live);
      if (player.speed > 30) glows.push({ x: player.x, y: player.y, r: 12, k: player.speed / 130 });
    }
    view.paint({
      x: camera.x, y: camera.y, t, env, glows,
      under(v) {
        if (!won) shark.under(v, player.length, calm && calm.matches);
        shoals.draw(v, player.length);
        bubbles(v, t, false);
        if (!killedBy && mouth) drawMouthful(v, player, mouth.fish, mouth.left);
        if (!killedBy) player.draw(v);
      },
      surface(v) {
        bubbles(v, t, true);
        if (!killedBy && !won) {
          shoals.warnings(v, player, calm && calm.matches);
          shark.warning(v, player, calm && calm.matches);
        }
        tear.draw(v);
        for (const e of effects) {
          const age = (t - e.born) / .45;
          const n = e.big ? 25 : e.meal ? 9 : 3;
          for (let i = 0; i < n; i++) {
            const a = i * TAU / n + e.born * 37;
            const r = (e.big ? 34 : e.meal ? 18 : 8) * Math.sqrt(age);
            const x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r * .8 - age * 4;
            if (age > .6 + .2 * (i % 3)) continue;
            v.foam(x, y, e.meal ? gleam : P.foam[2]);
            if (age < .4) v.foam(x + 1, y, P.foam[1]);
          }
        }
      },
      over(v) {
        // Nothing left to say once the run is over.
        if (killedBy || won) return;
        shoals.jaws(v, calm && calm.matches, t);
        shark.jaws(v, calm && calm.matches, t);
        breath.draw(v, player.stamina);
      },
    });
  }
}
