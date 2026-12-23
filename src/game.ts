import { Breath } from './breath';
import { bubbles } from './bubbles';
import { clamp, lerp, TAU } from './grid';
import { ink, lit } from './kit';
import { P } from './palette';
import { envAt, type Env } from './light';
import { WORLD } from './map';
import { Player, type Steering } from './player';
import { STARTS } from './seen';
import { SHARK_LENGTH, Shark } from './shark';
import { Shoals } from './shoal';
import type { Glow, Painter } from './painter';

const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');
const gleam = lit(ink('#ffe48c'));

export class Game {
  readonly player: Player;
  /** Sounds begun on this step, panned across the view. */
  readonly heard: { what: 'warn' | 'lunge' | 'eat'; pan: number; size: number }[] = [];
  private readonly cue = (what: 'warn' | 'lunge' | 'eat', x: number, size = 0): void => {
    const pan = clamp((x - this.player.x) / Math.max(1, this.camera.w / 2), -1, 1);
    this.heard.push({ what, pan, size });
  };
  readonly shark = new Shark();
  readonly shoals: Shoals;
  readonly camera = { x: 0, y: 0, w: 0, h: 0 };
  private readonly breath = new Breath();
  private t = 0;
  private env: Env;
  elapsed = 0;
  killedBy = '';
  /** It has eaten the hammerhead, which is what it is all for. */
  won = false;
  get over(): boolean { return this.won || !!this.killedBy; }
  private lastBite = -1;
  private effects: { x: number; y: number; born: number; meal: boolean }[] = [];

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
    p.tick(dt, input);
    p.dive(dt, this.shark.ahead(p) ?? shoals.ahead(p));
    this.breath.tick(dt, p, !this.elapsed);
    this.follow(1 - Math.exp(-dt * 9));
    const target = this.elapsed > 2 ? p : undefined;
    this.shark.tick(dt, shoals, target, c, this.cue);
    shoals.loom(p.x, p.y, p.length * .4);
    if (p.speed > 95) shoals.scare(p.x, p.y, 25);
    shoals.tick(dt, this.t, c.x + c.w / 2, c.y + c.h / 2, c.w, c.h, this.env.night > .5, target, this.cue);
    if (!this.elapsed) return;
    this.effects = this.effects.filter(e => this.t - e.born < .45);
    if (p.dashing) {
      const back = p.length * .38;
      this.effects.push({ x: p.x - back * Math.cos(p.heading), y: p.y - back * Math.sin(p.heading), born: this.t, meal: false });
    }
    const killer = shoals.killer(p);
    if (this.shark.caught(p)) this.killedBy = 'hammerhead';
    else if (killer) this.killedBy = killer.school.sp.genome.variant?.replaceAll('-', ' ') ?? 'larger fish';
    else if (this.shark.eaten(p)) {
      this.won = true;
      this.cue('eat', this.shark.at.x, SHARK_LENGTH);
    }
    if (this.over || this.t - this.lastBite < .08) return;
    const meal = shoals.bite(p);
    if (meal) {
      p.eat(meal.above.len);
      this.lastBite = this.t;
      this.cue('eat', meal.x, meal.above.len);
      this.effects.push({ x: meal.x, y: meal.y, born: this.t, meal: true });
    }
  }

  draw(view: Painter): void {
    const { camera, t, player, shoals, shark, breath, env, effects, killedBy, won } = this;
    const glows: Glow[] = [];
    if (env.night > .3) {
      shoals.glows(glows, t);
      if (!won) shark.glows(glows);
      if (player.speed > 30) glows.push({ x: player.x, y: player.y, r: 12, k: player.speed / 130 });
    }
    view.paint({
      x: camera.x, y: camera.y, t, env, glows,
      under(v) {
        if (!won) shark.under(v);
        shoals.draw(v);
        bubbles(v, t, false);
        if (!killedBy) player.draw(v);
      },
      surface(v) {
        bubbles(v, t, true);
        for (const e of effects) {
          const age = (t - e.born) / .45;
          const n = e.meal ? 9 : 3;
          for (let i = 0; i < n; i++) {
            const a = i * TAU / n + e.born * 37;
            const r = (e.meal ? 18 : 8) * Math.sqrt(age);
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
        shoals.warnings(v, player, calm && calm.matches);
        shark.warning(v, player, calm && calm.matches);
        breath.draw(v, player.stamina);
      },
    });
  }
}
