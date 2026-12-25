import { bubbles } from '../src/bubbles';
import { drawHammerhead, drawOrange, hammerheadGlows, orangeFish, type Pose } from '../src/cast';
import { controller } from '../src/devices';
import { TURN } from '../src/duel';
import { aboveOf } from '../src/fish-above';
import { clamp, lerp } from '../src/grid';
import { ink, type Color } from '../src/kit';
import { envAt } from '../src/light';
import type { Glow, Hammerhead, Painter } from '../src/painter';
import { P } from '../src/palette';
import { picture, pressPrompts } from '../src/prompts';
import { RoundUi, hourAt, nextDay, type Body, type Holder, type Page, type Side } from '../src/round';
import { Screen } from '../src/screen';
import { Shoals } from '../src/shoal';
import { species } from '../src/species';

/*
 * A look at the round for two (src/round.ts) before there is a game under it: a sea, two animals on strings, and small
 * pictures to go through its moments with. Everything but those pictures and the strings is what the game will show.
 */

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
/** The least of the reef that is in view. It is played in no more than 700 by 380 of it. */
const LEAST = { w: 545, h: 300 }, MOST = { w: 700, h: 380 }, MIDDLE = { x: 1200, y: 1165 };
const ONE: Holder = { n: 1, kind: 'left', brand: 'xbox' }, TWO: Holder = { n: 2, kind: 'pad', brand: 'xbox' };

/* ------------------------------------------------------------------ the sea */

const seaCanvas = $<HTMLCanvasElement>('#sea'), screen = new Screen(seaCanvas), shoals = new Shoals(), ui = new RoundUi($('#round'));
shoals.reseed(31);
let view: Painter, page: Page, cx = 0, cy = 0;
let arena = { x0: 0, y0: 0, x1: 0, y1: 0 };
/** As much sea as the window has room for, in whole screen pixels where that comes near. */
function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr), most = Math.min(w / LEAST.w, h / LEAST.h);
  const whole = Math.floor(most), even = whole / most > .8, scale = even ? whole : most, fine = even ? whole : Math.ceil(most), by = fine / scale;
  view = screen.fit(Math.round(w * by), Math.round(h * by), dpr * by, fine);
  $<HTMLElement>('#sea').style.imageRendering = even ? '' : 'auto';
  cx = Math.round(MIDDLE.x - view.w / 2); cy = Math.round(MIDDLE.y - view.h / 2);
  const wide = Math.min(MOST.w, w / scale) / 2, high = Math.min(MOST.h, h / scale) / 2;
  arena = { x0: MIDDLE.x - wide, y0: MIDDLE.y - high, x1: MIDDLE.x + wide, y1: MIDDLE.y + high };
  const u = Math.max(2, Math.round(scale) / dpr);
  document.documentElement.style.setProperty('--u', `${u}px`);
  page = { at: (x, y) => [(x - cx) * scale / dpr, (y - cy) * scale / dpr], scale: scale / dpr, u, w: innerWidth, h: innerHeight };
  ui.fit(page);
}

/* ------------------------------------------------------------------ two animals on strings */

interface Beast extends Body { v: number; turn: number; phase: number; bend: number }
const beast = (x: number, y: number, heading: number, length: number, most: number): Beast => ({ x, y, heading, length, air: most || 1, most, v: 0, turn: 0, phase: 0, bend: 0 });
/** Where a turn opens (duel.ts). */
const opening = () => ({ fish: beast(arena.x1 - 110, arena.y0 + 95, Math.PI, 22, 4), hunter: beast(arena.x0 + 45, arena.y1 - 45, 0, 58, 0) });
const now = { ...opening(), sighted: false, jaws: 0, left: TURN, eaten: 0 };
const fry = aboveOf(species.find(s => s.id === 'reef-0')!, 13), orange = orangeFish(22);
/** A small fish that meets the orange one's mouth when `at` comes. */
let meals: number[] = [];
let t = 0, hour = 15, dusk = 15, began = TURN, prey = 9, frozen = false, gone = false, target = { x: 1200, y: 1120 }, chase = { x: 1100, y: 1200 }, pace = { fish: 70, hunter: 52 };

function swim(b: Beast, to: { x: number; y: number }, fast: number, turn: number, dt: number): void {
  const off = Math.atan2(to.y - b.y, to.x - b.x) - b.heading, near = Math.atan2(Math.sin(off), Math.cos(off));
  b.turn = lerp(b.turn, clamp(near * 5, -turn, turn), 1 - Math.exp(-dt * 9));
  b.heading += b.turn * dt;
  b.v = lerp(b.v, fast, 1 - Math.exp(-dt * (fast > 150 ? 18 : 4)));
  b.x += Math.cos(b.heading) * b.v * dt; b.y += Math.sin(b.heading) * b.v * dt;
  b.phase += dt * (3 + b.v * .1); b.bend = clamp(b.turn / 4, -1, 1);
}

function draw(): void {
  const env = envAt(hour), glows: Glow[] = [], { fish: f, hunter: h } = now;
  document.documentElement.classList.toggle('night', env.night > .5);
  const shark: Hammerhead = { x: h.x, y: h.y, h: h.heading, beat: h.phase * .8, bend: clamp(h.turn, -.6, .6), deep: 9, charge: 0 };
  const pose: Pose = { x: f.x, y: f.y, heading: f.heading, deep: 5, phase: f.phase, bend: f.bend, effort: .2 + f.v / 130 };
  shoals.glows(glows, t);
  hammerheadGlows(glows, shark);
  view.paint({
    x: cx, y: cy, t, env, glows: env.night > .3 ? glows : [],
    under(v) {
      ui.under({ under: (x, y, c, deep) => v.under(x, y, c, deep), over() {} });
      shoals.draw(v); bubbles(v, t, false);
      if (prey < 1.4 && prey > 0) {
        const d = 11 + prey * 34;
        v.fish({ art: fry, x: f.x + Math.cos(f.heading) * d, y: f.y + Math.sin(f.heading) * d, h: f.heading + Math.sin(t * 9) * .3, phase: t * 16, bend: 0, stroke: .9, down: 8, deep: 6 });
      }
      drawHammerhead(v, shark);
      if (!gone) drawOrange(v, pose, orange);
    },
    surface(v) { bubbles(v, t, true); },
    over(v) { ui.over({ under() {}, over: (x, y, c) => v.foam(x, y, c) }); },
  });
}

/* ------------------------------------------------------------------ the match, moment by moment */

interface Moment { name: string; lasts: number; holds?: boolean; face: () => HTMLElement; enter(): void; tick?(s: number, was: number): void }
let s = 0;
const at = (when: number, was: number) => was < when && s >= when;
const loop = (k: number) => ({ x: 1195 + 125 * Math.sin(k), y: 1120 + 48 * Math.sin(2 * k + .6) });
/** `left` of the turn, with `eaten` of them, both animals in open water and already on their way. In the whole match they go on from where they are. */
function set(left: number, eaten: number, turn: 1 | 2, begun = true): void {
  frozen = gone = false; meals = []; prey = 9; pace = { fish: 70, hunter: 52 }; began = now.left;
  if (playing && begun) return;
  ui.clear();
  Object.assign(now, { left, eaten, jaws: 0, ...opening() });
  began = left; hour = hourAt(left);
  if (begun) { const a = loop(.5), b = loop(.6); now.fish.x = a.x; now.fish.y = a.y; now.fish.heading = Math.atan2(b.y - a.y, b.x - a.x); now.fish.v = 60; now.hunter.x = 1060; now.hunter.y = 1190; now.hunter.v = 40; }
  ui.tick(0, now);
  if (turn === 1) ui.meet(ONE, TWO); else ui.meet(TWO, ONE, !begun, { n: 7, of: 1 });
  if (!begun) return;
  for (const side of ['fish', 'hunter'] as const) ui.answered(side);
  ui.go(); ui.tick(0, now); ui.settle();
}
/** One lunge: `k` seconds since the jaws began to open. The fish slips aside unless it is to be `caught`. */
function lunge(k: number, was: number, caught = false): void {
  const { fish: f, hunter: h } = now, on = (x: number) => was < x && k >= x;
  if (k < 0) return;
  if (on(0) || (was < 0 && k >= 0)) { h.air = 0; ui.used('hunter', true); }
  now.jaws = k < .95 ? clamp(k / .12) : clamp(1 - (k - .95) / .1);
  pace.hunter = k < .45 ? 26 : k < .95 ? 250 : k < 1.45 ? 14 : 52;
  if (k < .45) chase = { x: f.x, y: f.y };
  else if (k < .95) chase = { x: h.x + Math.cos(h.heading) * 60, y: h.y + Math.sin(h.heading) * 60 };
  if (caught) return;
  if (on(.4)) { f.air -= 1; ui.used('fish', true); }
  if (k > .4 && k < .7) { const a = h.heading - 1.3; target = { x: f.x + Math.cos(a) * 60, y: f.y + Math.sin(a) * 60 }; }
  pace.fish = k > .4 && k < .66 ? 210 : 70;
}
const roam = (k = s) => { target = loop(.75 + k * .5); const f = now.fish; chase = { x: clamp(f.x - 40, 1010, 1240), y: clamp(f.y + 70, 1110, 1290) }; };
/** Time goes by faster here than it will. */
const pass = (to: number, lasts: number) => { now.left = lerp(began, to, clamp(s / lasts)); hour = hourAt(now.left); };
const holders = { fish: TWO, hunter: ONE };

function meeting(side: Record<Side, number>, go: number, was: number): void {
  const { fish: f, hunter: h } = now;
  pace.fish = s > side.fish ? 12 : 0; pace.hunter = s > side.hunter ? 9 : 0;
  target = { x: f.x + 40, y: f.y + 20 }; chase = { x: h.x + 60, y: h.y - 30 };
  for (const [who, when, code] of [['fish', side.fish, 'KeyD'], ['hunter', side.hunter, 'KeyD']] as const) {
    const key = document.querySelector(`.ring.${who} [data-key=${code}]`);
    if (at(when - .12, was)) key?.classList.add('down');
    if (at(when + .1, was)) key?.classList.remove('down');
    if (at(when, was)) ui.answered(who);
  }
  if (at(go, was)) ui.go();
  if (s > go) { roam((s - go) * .6); pace = { fish: 70, hunter: 52 }; now.left = TURN - (s - go); }
}

const line = ink('#142a4c'), icon = (rows: readonly string[], c: Color = P.foam[2]) => picture(rows[0].length + 2, rows.length + 2, '', (x, y) => {
  const on = (i: number, j: number) => rows[j - 1]?.[i - 1] === '#';
  return on(x, y) ? c : on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1) ? line : 0;
});
/** Whether the hunter is close enough to strike, in the moment it does. */
let near = 1;
const MOMENTS: readonly Moment[] = [
  { name: 'The turn begins', lasts: 5, face: () => icon(['...###...', '...###...', '.........', '###.#.###', '###.#.###', '.........', '...###...', '...###...']), enter: () => set(TURN, 0, 1, false), tick: (_, was) => meeting({ fish: 2.2, hunter: 3.1 }, 3.5, was) },
  { name: 'The first turn', lasts: 14, face: () => icon(['.....###.....', '##.#######...', '############.', '.############', '############.', '##.#######...', '.....###.....']), enter: () => { set(57, 0, 1); meals = [1, 2.2, 3.1, 5.2, 9, 10.2, 11.4]; },
    tick: (_, was) => { pass(24, 14); roam(); if (s < 8.2) pace.hunter = 60; lunge(s - 6.4, was - 6.4); } },
  { name: 'Caught', lasts: 4, face: () => icon(['.#############.', '#.#.#.#.#.#.#.#', '#.#...#.#...#.#', '#.............#', '#...#.....#...#', '#.#.#.#.#.#.#.#', '.#############.'], P.birch[4]),
    enter: () => { near = playing ? 0 : 1; set(24, 7, 1); if (playing) return; const { fish: f, hunter: h } = now; Object.assign(h, { x: f.x - 105, y: f.y + 12, heading: 0 }); f.heading = -.1; },
    tick: (_, was) => {
      const { fish: f, hunter: h } = now;
      chase = { x: f.x, y: f.y };
      if (!near) {
        // It comes up behind the fish first.
        s = 0; pace = { fish: 40, hunter: 105 }; target = { x: clamp(f.x + 60, 1040, 1360), y: 1120 };
        if (Math.hypot(f.x - h.x, f.y - h.y) < 112) near = 1; else return;
      }
      target = { x: f.x + Math.cos(f.heading) * 50, y: f.y + Math.sin(f.heading) * 50 }; pace.fish = 46;
      if (s < 1.1) { lunge(s - .3, was - .3, true); if (s > .75) { h.x = lerp(h.x, f.x - Math.cos(h.heading) * 26, .12); h.y = lerp(h.y, f.y - Math.sin(h.heading) * 26, .12); } }
      if (at(1.1, was)) { ui.end('caught', 1, 7); frozen = gone = true; }
      // While the jaws are shut nobody sees them go back to their places.
      if (at(1.46, was)) { Object.assign(now, { jaws: 0, ...opening() }); gone = false; }
    } },
  { name: 'Swapping sides', lasts: 8.4, face: () => icon(['..#.......', '.##.......', '#########.', '.##.......', '..#....#..', '.......##.', '.#########', '.......##.', '.......#..']),
    enter: () => { dusk = hourAt(24); if (playing) return; set(24, 7, 1); Object.assign(now, opening()); ui.end('caught', 1, 7); frozen = true; },
    tick: (_, was) => {
      const open = playing ? 0 : 1.6;
      if (at(open + .01, was)) { frozen = false; now.eaten = 0; ui.carry(7, 1); ui.meet(TWO, ONE, true, { n: 7, of: 1 }); }
      if (s < open) return;
      // Another day.
      const k = clamp((s - open) / 1.5);
      hour = nextDay(dusk, k); now.left = k < 1 ? lerp(24, TURN, k) : TURN;
      meeting({ hunter: open + 3.9, fish: open + 4.7 }, open + 5.2, was);
    } },
  { name: 'The count to beat', lasts: 13, face: () => icon(['##...###...##', '###.#####.###', '#############', '#############', '#############'], P.gold[3]), enter: () => { set(50, 2, 2); meals = [...(playing ? [.3, .6] : []), 1, 2, 3.2, 4.4, 5.6, 7.6, 9.6]; },
    tick: (_, was) => { pass(11, 13); roam(s + 3); lunge(s - 2.4, was - 2.4); if (at(4.6, was)) ui.tired('hunter'); } },
  { name: 'The last seconds', lasts: 10, face: () => icon(['...#####...', '..#######..', '.#########.', '###########', '...........', '..#######..', '...........', '....###....'], P.gold[3]), enter: () => { set(10.4, 9, 2); },
    tick: (_, was) => { now.left = Math.max(.6, began - s); hour = hourAt(now.left); roam(s + 6); lunge(s - 5, was - 5); } },
  { name: 'Nightfall', lasts: 4, face: () => icon(['...####.', '..###...', '.###....', '.###....', '.###....', '..###...', '...####.'], P.birch[4]), enter: () => { set(1, 9, 2); },
    tick: (_, was) => { now.left = Math.max(0, began - s); hour = hourAt(now.left); roam(s + 12); if (s > began) pace = { fish: 30, hunter: 10 }; if (at(began, was)) ui.end('dusk', 2, 9); } },
  { name: 'Won by two', lasts: 6, holds: true, face: () => icon(['############.#', '############.#', '.............', '#######......', '#######......'], P.gold[4]), enter: () => { if (!playing) { set(0, 9, 2); ui.end('dusk', 2, 9); } target = loop(8); ui.result([7, 9], [1, 2], [ONE, TWO], { who: 1, n: 1, ended: 0 }); }, tick: () => { roam(s + 16); pace = { fish: 30, hunter: 20 }; } },
  { name: 'A draw', lasts: 6, holds: true, face: () => icon(['#########', '#########', '.........', '#########', '#########']), enter: () => { set(18, 7, 2); ui.end('caught', 2, 7); s = 1.2; frozen = true; }, tick: (_, was) => { if (at(1.6, was)) ui.result([7, 7], [2, 2], [ONE, TWO]); } },
  { name: 'Three on end', lasts: 8, holds: true, face: () => icon(['....#....', '...##....', '..###.#..', '.####.##.', '.#######.', '#########', '#########', '.#######.', '..#####..'], P.red[4]), enter: () => { set(0, 14, 2); ui.end('dusk', 2, 14); ui.result([5, 14], [1, 3], [ONE, TWO], { who: 1, n: 3, ended: 0 }); }, tick: () => { roam(s + 16); pace = { fish: 30, hunter: 20 }; } },
  { name: 'Paused', lasts: 6, holds: true, face: () => icon(['##..##', '##..##', '##..##', '##..##', '##..##', '##..##']), enter: () => { set(31, 4, 2); frozen = true; ui.pause(holders); } },
  { name: 'A controller pulled out', lasts: 6, holds: true, face: () => { const c = controller('xbox'); c.style.zoom = '.36'; return c; }, enter: () => { set(31, 4, 2); frozen = true; ui.pause(holders, TWO, [TWO, { n: 2, kind: 'right', brand: 'xbox' }]); } },
];
/** Those of one whole match, in order. */
const MATCH = [0, 1, 2, 3, 4, 5, 6, 7];
let moment = 0, playing = true;

const KEYS = '123456789tpu';
const nav = $('nav'), picks = MOMENTS.map((m, i) => {
  const b = document.createElement('button');
  b.append(m.face()); b.ariaLabel = b.title = `${m.name} (${KEYS[i].toUpperCase()})`;
  b.onclick = () => { show(i, false); b.blur(); };
  return b;
});
const whole = document.createElement('button');
whole.append(icon(['##.......', '####.....', '######...', '########.', '######...', '####.....', '##.......'], P.leaf[4])); whole.ariaLabel = whole.title = 'The whole match (0)';
whole.onclick = () => { show(0, true); whole.blur(); };
nav.append(whole, ...picks);

function show(i: number, all: boolean): void {
  playing = all; moment = i; s = 0;
  MOMENTS[i].enter();
  picks.forEach((b, k) => b.classList.toggle('on', k === i));
  whole.classList.toggle('on', all);
}
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const i = KEYS.indexOf(e.key.toLowerCase());
  if (e.code === 'KeyM') ui.onpick('sound'); else if (e.key === '0') show(0, true); else if (i >= 0) show(i, false);
});
let muted = false;
ui.onpick = what => {
  if (what === 'sound') ui.speaker(muted = !muted);
  else if (what === 'on') { ui.resume(); frozen = false; }
  // The jaws shut on this match and open on the next. In the game, back goes to the joining screen the same way.
  else ui.swallow(() => show(0, true));
};
pressPrompts();

function step(dt: number): void {
  const m = MOMENTS[moment], was = s;
  s += dt; t += dt;
  if (s > m.lasts && !m.holds) {
    const next = MATCH[MATCH.indexOf(moment) + 1];
    if (playing && next !== undefined) { show(next, true); return; }
    if (s > m.lasts + .8) { show(moment, playing); return; }
  }
  m.tick?.(s, was);
  if (!frozen) {
    swim(now.fish, target, pace.fish, 4.5, dt); swim(now.hunter, chase, pace.hunter, now.jaws && pace.hunter > 100 ? .8 : 2.4, dt);
    for (const b of [now.fish, now.hunter]) b.air = Math.min(b.most || 1, b.air + dt / (b === now.fish ? 2 : 2.8));
    prey = Math.min(9, ...meals.map(a => a - s).filter(a => a > 0));
    if (meals.some(a => was < a && s >= a)) { const f = now.fish; now.eaten++; ui.eat(f.x + Math.cos(f.heading) * 10, f.y + Math.sin(f.heading) * 10, now.eaten); }
    shoals.tick(dt, t, MIDDLE.x, MIDDLE.y, view.w, view.h, envAt(hour).night > .5);
  }
  ui.tick(dt, now);
}

resize();
addEventListener('resize', resize);
show(0, true);
let last = performance.now();
/** For looking at one instant: `mock.hold(3, 2.4)` shows the fourth moment 2.4 seconds in, and stops there. */
let held = false;
(window as unknown as { mock: object }).mock = {
  hold(i: number, until: number) { held = false; show(i, false); while (s < until && moment === i) step(1 / 60); held = true; draw();
    // What the page itself moves is at its end too.
    for (const a of document.getAnimations()) if (a.effect!.getComputedTiming().endTime !== Infinity) a.finish(); },
  run() { held = false; },
  get hour() { return hour; }, get moment() { return moment; },
};
document.fonts.load('10px "Nibblet Line"').finally(() => requestAnimationFrame(function frame(at) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (at - last) / 1000);
  last = at;
  if (!held) step(dt);
  draw();
}));
