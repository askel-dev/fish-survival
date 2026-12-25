import { bubbles } from '../src/bubbles';
import { CURVE, drawHammerhead, drawOrange, hammerheadGlows, orangeFish } from '../src/cast';
import { ARENA, TURN } from '../src/duel';
import { clamp, lerp } from '../src/grid';
import { bites } from '../src/hunt';
import { ink, type Color } from '../src/kit';
import { Tear, covers, laneOf, placeIn, pull, type Lane } from '../src/lane';
import { envAt } from '../src/light';
import type { Glow, Painter } from '../src/painter';
import { P } from '../src/palette';
import type { Steering } from '../src/player';
import { picture, pressPrompts } from '../src/prompts';
import { RoundUi, type Holder, type Now } from '../src/round';
import { Screen } from '../src/screen';
import { Seats, type SeatId } from '../src/seats';
import { Shoals } from '../src/shoal';
import { Sound } from '../src/sound';
import { KINDS, Swimmer, type Bounds } from '../src/swimmer';
import { laneGlows, laneOver, laneUnder, type Look } from './lane';

/*
 * What the water does before the hammerhead lunges: three looks, and the game as it is, on the real sea with the real
 * lunge. Whoever nobody steers swims by itself, so it can be watched as well as played.
 *
 *   ?look=still|pull|glow|none   which to begin with
 *   ?hour=22                     another time of day
 */

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const asked = new URLSearchParams(location.search), wanted = Number(asked.get('hour') ?? 13);
const LEAST = { w: 545, h: 300 }, MOST = { w: 700, h: 380 }, MIDDLE = { x: (ARENA.x0 + ARENA.x1) / 2, y: (ARENA.y0 + ARENA.y1) / 2 };
const HUNTER = KINDS.hammerhead;
const ONE: Holder = { n: 1, kind: 'left', brand: 'xbox' }, TWO: Holder = { n: 2, kind: 'right', brand: 'xbox' };

const canvas = $<HTMLCanvasElement>('#sea'), screen = new Screen(canvas), seats = new Seats(), sound = new Sound(), ui = new RoundUi($('#round')), orange = orangeFish(22), tear = new Tear();
let view: Painter, cx = 0, cy = 0, arena: Bounds = ARENA;
let fish: Swimmer, hunter: Swimmer, shoals: Shoals;
let look: Look = 'still', hour = Number.isFinite(wanted) ? wanted : 13, slow = false;
let t = 0, eaten = 0, over = false;
/** Seconds since the jaws began to open. */
let warned = 0, lane: Lane | null = null;
/** Who somebody steers. */
const taken = { fish: false, hunter: false };
let aimingWith = ONE;
let aimingSeat: SeatId = 'left';

function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr), most = Math.min(w / LEAST.w, h / LEAST.h);
  const whole = Math.floor(most), even = whole / most > .8, scale = even ? whole : most, fine = Math.ceil(scale), more = fine / scale;
  view = screen.fit(Math.round(w * more), Math.round(h * more), dpr * more, fine);
  canvas.style.imageRendering = even ? '' : 'auto';
  cx = Math.round(MIDDLE.x - view.w / 2); cy = Math.round(MIDDLE.y - view.h / 2);
  const wide = clamp(w / scale, LEAST.w, MOST.w) / 2, high = clamp(h / scale, LEAST.h, MOST.h) / 2;
  arena = { x0: MIDDLE.x - wide, y0: MIDDLE.y - high, x1: MIDDLE.x + wide, y1: MIDDLE.y + high };
  const u = Math.max(2, Math.round(scale) / dpr);
  document.documentElement.style.setProperty('--u', `${u}px`);
  ui.fit({ at: (x, y) => [(x - cx) * scale / dpr, (y - cy) * scale / dpr], scale: scale / dpr, u, w: innerWidth, h: innerHeight });
}

function sea(dt: number): void {
  t += dt;
  shoals.tick(dt, t, MIDDLE.x, MIDDLE.y, arena.x1 - arena.x0, arena.y1 - arena.y0, false);
}
function begin(): void {
  fish = new Swimmer(KINDS.orange, arena, MIDDLE.x + 60, MIDDLE.y - 40, Math.PI);
  hunter = new Swimmer(HUNTER, arena, arena.x0 + 60, arena.y1 - 60, 0);
  shoals = new Shoals(4); shoals.reseed(31);
  eaten = 0; over = false; lane = null; away = null; tear.clear();
  for (let i = 0; i < 90; i++) sea(1 / 60);
  ui.clear(); ui.tick(0, now());
  ui.meet(TWO, ONE); ui.go();
  // The keys stay by an animal until somebody takes it; the game would have waited for that.
  for (const side of ['fish', 'hunter'] as const) if (!taken[side]) $(`.ring.${side}`).classList.remove('moved');
}
function now(): Now {
  const body = (s: Swimmer) => ({ x: s.x, y: s.y, heading: s.heading, length: s.length, air: s.bubbles * s.kind.bubbles, most: s.kind.bubbles });
  return { fish: body(fish), hunter: body(hunter), aiming: hunter.stage === 'aim' ? aimingWith : undefined, sighted: !!lane && covers(lane, fish), jaws: hunter.jaws, left: TURN, eaten };
}

/* ------------------------------------------------------------------ whoever nobody steers */

const turned = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const toward = (from: Swimmer, x: number, y: number, fast = false): Steering => { const d = Math.hypot(x - from.x, y - from.y) || 1; return { x: (x - from.x) / d, y: (y - from.y) / d, fast }; };
let goal = { x: MIDDLE.x, y: MIDDLE.y }, bored = 0, dodges = true, rested = 0, away: { x: number; y: number } | null = null;
function wander(dt: number): Steering {
  // It slips out of the lane sideways, once it has had time to see it, and now and then not at all.
  if (lane && !lane.preview && dodges && warned > .26) {
    const { x, y, h } = lane.reaches[0], dx = fish.x - x, dy = fish.y - y, along = dx * Math.cos(h) + dy * Math.sin(h), across = dy * Math.cos(h) - dx * Math.sin(h);
    if (along > -20 && along < lane.long + 40 && Math.abs(across) < lane.wide + 16) { const a = h + (across < 0 ? -1 : 1) * 1.45; return { x: Math.cos(a), y: Math.sin(a), fast: true }; }
  }
  bored -= dt;
  if (bored < 0 || Math.hypot(goal.x - fish.x, goal.y - fish.y) < 20) {
    for (let k = 0; k < 20; k++) {
      goal = { x: MIDDLE.x + (Math.random() - .5) * 380, y: MIDDLE.y + (Math.random() - .5) * 200 };
      if (fish.fits(goal.x, goal.y) && Math.hypot(goal.x - hunter.x, goal.y - hunter.y) > 130) break;
    }
    bored = 3;
  }
  const food = shoals.ahead(fish), to = toward(fish, food?.x ?? goal.x, food?.y ?? goal.y);
  return { ...to, x: to.x * .75, y: to.y * .75 };
}
function stalk(dt: number): Steering {
  rested += dt;
  const d = Math.hypot(fish.x - hunter.x, fish.y - hunter.y), off = Math.abs(turned(Math.atan2(fish.y - hunter.y, fish.x - hunter.x) - hunter.heading));
  const go = hunter.stage === 'swim' && rested > 1.3 && d < 145 && d > 50 && off < .22;
  if (go) rested = 0;
  // Too near to take aim, or just past it: it swims off for some room first.
  if (away && (d > 125 || Math.hypot(away.x - hunter.x, away.y - hunter.y) < 30)) away = null;
  if (!away && hunter.stage === 'swim' && d < 58) {
    const spots = Array.from({ length: 24 }, () => ({ x: lerp(arena.x0 + 40, arena.x1 - 40, Math.random()), y: lerp(arena.y0 + 40, arena.y1 - 40, Math.random()) })).filter(p => hunter.fits(p.x, p.y));
    const worth = (p: { x: number; y: number }) => Math.min(170, Math.hypot(p.x - fish.x, p.y - fish.y)) - 40 * Math.abs(turned(Math.atan2(p.y - hunter.y, p.x - hunter.x) - hunter.heading));
    away = spots.sort((a, b) => worth(b) - worth(a))[0] ?? null;
  }
  if (away) return toward(hunter, away.x, away.y);
  // It winds up until the fish is in its reach.
  const winds = hunter.stage === 'aim' && hunter.wound < 1 && !(lane && covers(lane, fish));
  return toward(hunter, fish.x + fish.vx * .3, fish.y + fish.vy * .3, go || winds);
}

/* ------------------------------------------------------------------ the sea, a step at a time */

function take(side: 'fish' | 'hunter', seat: 'left' | 'right'): Steering {
  // A controller plays the hammerhead.
  const pad = side === 'hunter' ? seats.all.find(s => s.kind === 'pad') : undefined;
  const keys = seats.steering(seat), aiming = hunter.stage === 'aim';
  const usePad = pad && (aiming ? aimingSeat === pad.id : !keys.x && !keys.y && !keys.fast);
  let held = keys;
  if (side === 'hunter') {
    const id = usePad ? pad.id : seat, attack = seats.hunt(id, aiming);
    held = attack;
    if (attack.cancel || seats.lost.includes(aimingSeat)) {
      hunter.cancelAim();
      if (aiming && attack.cancel) ui.cancelled();
    }
    if (held.fast && !aiming) {
      aimingWith = usePad ? { ...pad, n: 1 } : ONE;
      aimingSeat = id;
    }
  }
  if ((held.x || held.y || held.fast) && !taken[side]) { taken[side] = true; ui.answered(side); }
  return held;
}
function step(dt: number, f: Steering, h: Steering): void {
  const pan = clamp((hunter.x - MIDDLE.x) / 300, -1, 1), dashed = fish.tick(dt, f), did = hunter.tick(dt, h);
  if (dashed === 'burst') { ui.used('fish', true); sound.dash(fish.length, 0); }
  warned += dt;
  lane = hunter.stage === 'aim' || hunter.stage === 'warn' || hunter.bursting ? laneOf(hunter, fish.length) : null;
  if (lane && look === 'pull') pull(dt, lane, fish);
  if (did === 'warn') {
    if (taken.hunter) seats.feel(aimingSeat, 'strike');
    ui.used('hunter', !!lane && covers(lane, fish));
    warned = 0; dodges = Math.random() < .75;
    sound.warn(pan);
    // Whatever is in the way feels it too.
    if (lane && look !== 'none') for (let a = 10; a < lane.long + 10; a += 24) { const { x, y } = placeIn(lane, a); shoals.scare(x, y, 18); }
  } else if (did === 'burst') sound.lunge(pan); else if (did === 'done') sound.miss(pan); else if (did === 'tired') { ui.tired('hunter'); sound.tired(pan); }
  fish.dive(dt, shoals.ahead(fish)?.deep);
  hunter.dive(dt, Math.hypot(fish.x - hunter.x, fish.y - hunter.y) < 140 ? fish.deep : undefined);
  if (hunter.bursting) shoals.scare(hunter.x, hunter.y, 40);
  shoals.loom(fish.x, fish.y, fish.length * .4); shoals.loom(hunter.x, hunter.y, 22, null, true);
  sea(dt);
  const meal = shoals.bite(fish);
  if (meal) { eaten++; ui.eat(meal.x, meal.y, eaten); sound.eat(meal.above.len, fish.length, 0); }
  tear.tick(dt, hunter.bursting ? hunter : undefined);
  if (hunter.bursting && bites(hunter.x, hunter.y, hunter.heading, hunter.length, fish.x, fish.y, fish.heading, fish.length)) {
    over = true;
    sound.jaw();
    ui.swallow(begin);
  }
}

function draw(): void {
  const env = envAt(hour), glows: Glow[] = [], shark = { x: hunter.x, y: hunter.y, h: hunter.heading, beat: hunter.phase, bend: hunter.bend * CURVE, deep: Math.round(Math.min(9, hunter.deep)), charge: 0 };
  document.documentElement.classList.toggle('night', env.night > .5);
  document.documentElement.classList.toggle('striking', !!lane);
  if (env.night > .3) { shoals.glows(glows, t); hammerheadGlows(glows, shark); if (lane) laneGlows(glows, look, lane); }
  view.paint({
    x: cx, y: cy, t, env, glows,
    under(v) {
      ui.under({ under: (x, y, c, deep) => v.under(x, y, c, deep), over() {} });
      if (lane) laneUnder(v, look, lane);
      shoals.draw(v);
      bubbles(v, t, false);
      drawHammerhead(v, shark);
      drawOrange(v, fish, orange, 5);
    },
    surface(v) {
      bubbles(v, t, true);
      if (lane) laneOver(v, look, lane);
      if (look !== 'none') tear.draw(v);
    },
    over(v) { ui.over({ under() {}, over: (x, y, c) => v.foam(x, y, c) }); },
  });
}

/* ------------------------------------------------------------------ choosing */

const HEAD = 9, WATER = P.sea[3];
/** The hammerhead's head at the left, and its lane as that look has it. */
const face = (at: (x: number, y: number) => Color) => picture(34, 17, '', (x, y) => {
  if (x < 3 && Math.abs(y - 8) < 3 || x >= 3 && x < 7 && Math.abs(y - 8) < 7) return ink(x === 6 ? '#5c7478' : '#1c2a3a');
  return x >= HEAD && at(x - HEAD, y - 8) || WATER;
});
const LOOKS: readonly { look: Look; name: string; face: HTMLCanvasElement }[] = [
  { look: 'still', name: 'Dark, still water', face: face((x, y) => (Math.abs(y) < 5 && x < 23 ? P.sea[8] : 0)) },
  { look: 'pull', name: 'Ripples drawn into the mouth', face: face((x, y) => (Math.abs(y) < 6 && Math.round(x - y * y * .12) % 6 === 2 ? P.foam[2] : 0)) },
  { look: 'glow', name: 'A glow that fills up', face: face((x, y) => (Math.abs(y) < 5 && x < 23 ? (Math.abs(y) === 4 || x === 22 ? P.coral[4] : (x + y & 1) ? P.coral[2] : 0) : 0)) },
  { look: 'none', name: 'As the game is now', face: face(() => 0) },
];
const nav = $('nav');
function button(name: string, key: string, inside: HTMLElement, on: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.append(inside); b.ariaLabel = b.title = `${name} (${key})`;
  b.onclick = () => { on(); b.blur(); };
  nav.append(b);
  return b;
}
const picks = LOOKS.map((l, i) => button(l.name, String(i + 1), l.face, () => choose(l.look)));
const snail = button('Slow motion', 'Z', picture(17, 17, '', (x, y) => {
  const d = Math.hypot(x - 9, y - 7);
  return d < 5.4 ? (Math.floor(d) % 2 ? P.wood[4] : P.wood[2]) : (y > 11 && y < 15 && x > 1 && x < 16) || (x > 0 && x < 4 && y > 5 && y < 15) ? P.gold[4] : 0;
}), () => { slow = !slow; snail.classList.toggle('on', slow); });
const moon = button('Night', 'N', picture(17, 17, '', (x, y) => (Math.hypot(x - 8, y - 8) < 7 && Math.hypot(x - 11.5, y - 6) > 6 ? P.gold[4] : 0)), () => { hour = hour > 20 ? 13 : 22; moon.classList.toggle('on', hour > 20); });
snail.classList.add('apart');
moon.classList.toggle('on', hour > 20);
function choose(to: Look): void { look = to; picks.forEach((b, i) => b.classList.toggle('on', LOOKS[i].look === to)); }
choose(LOOKS.find(l => l.look === asked.get('look'))?.look ?? 'pull');
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyZ') snail.click(); else if (e.code === 'KeyN') moon.click(); else if (e.code === 'KeyM') ui.onpick('sound'); else picks[Number(e.key) - 1]?.click();
});
ui.onpick = what => { if (what === 'sound') { sound.muted = !sound.muted; ui.speaker(sound.muted); } };
ui.speaker(sound.muted);
pressPrompts();

resize();
begin();
addEventListener('blur', () => { hunter.cancelAim(); });
addEventListener('resize', () => { resize(); begin(); });
let last = performance.now(), pace = 1, held = false;
/** For looking at one instant: `mock.hold('still', .3)` stops .3 seconds after the jaws began to open, in open water. */
(window as unknown as { mock: object }).mock = {
  hold(to: Look, until: number, heading = 0) {
    choose(to); begin(); held = true;
    hunter.x = MIDDLE.x - 90; hunter.y = MIDDLE.y + 20; hunter.heading = heading; fish.x = MIDDLE.x + 30; fish.y = MIDDLE.y + 24;
    const way = { x: Math.cos(heading), y: Math.sin(heading), fast: false }, rest = { x: 0, y: 0, fast: false };
    for (let k = 0; k < 30; k++) step(1 / 60, rest, way);
    step(1 / 60, rest, { ...way, fast: true });
    step(1 / 60, rest, way);
    while (warned < until && !over) step(1 / 60, rest, way);
    ui.tick(0, now());
  },
  run() { held = false; },
  /** Both by themselves for `s` seconds, at once: how many lunges, how many caught it, and milliseconds to write down a frame with a lane in it. */
  watch(s: number) {
    let lunges = 0, caught = 0, was = '', took = 0, frames = 0;
    for (let k = 0; k < s * 60; k++) {
      step(1 / 60, wander(1 / 60), stalk(1 / 60));
      if (hunter.stage === 'warn' && was !== 'warn') lunges++;
      was = hunter.stage;
      if (lane && k % 6 === 0) { const from = performance.now(); draw(); took += performance.now() - from; frames++; }
      if (over) { caught++; begin(); }
    }
    return { lunges, caught, ms: took / frames };
  },
  /** Where the nose is, and where the lane says it ends. */
  get state() { return { x: hunter.x + Math.cos(hunter.heading) * hunter.length * .41, y: hunter.y + Math.sin(hunter.heading) * hunter.length * .41, stage: hunter.stage, lane, warned, taken, eaten, look }; },
};
document.fonts.load('10px "Nibblet Line"').finally(() => requestAnimationFrame(function frame(at) {
  requestAnimationFrame(frame);
  const real = Math.min(.05, (at - last) / 1000);
  last = at;
  seats.poll();
  const mine = { fish: take('fish', 'right'), hunter: take('hunter', 'left') };
  seats.drop();
  pace = lerp(pace, slow ? .2 : 1, 1 - Math.exp(-real * 14));
  const dt = real * pace;
  if (!held && !over) step(dt, taken.fish ? mine.fish : wander(dt), taken.hunter ? mine.hunter : stalk(dt));
  if (!held) ui.tick(dt, now());
  seats.shake(real);
  draw();
}));
