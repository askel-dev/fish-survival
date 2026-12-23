import { GRIPS, LIGHTS, airGrip } from './dualsense';
import { Game } from './game';
import { warmTerrain } from './ground';
import { Input } from './input';
import { Jaw } from './jaw';
import { DASH_COST } from './player';
import { Heart, strokes, turning } from './rumble';
import { lettering } from './lettering';
import { Screen } from './screen';
import { Thumbs } from './thumbs';
import { Tips } from './tips';
import { shaking, shakingName } from './prompts';
import { strength, turnStrength } from './touch';
import type { Painter } from './painter';

const canvas = document.querySelector('canvas')!;
const screen = new Screen(canvas);
const jaw = new Jaw(document.querySelector('#jaw')!);
const hour = Number(new URLSearchParams(location.search).get('hour') ?? 13);
const startHour = Number.isFinite(hour) ? hour : 13;
let game = new Game(startHour);
let view: Painter;
let ratio: number;
let paused = false;

function resize() {
  const dpr = devicePixelRatio || 1;
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  const scale = Math.max(1, Math.round(Math.sqrt(w * h / (440 * 248))));
  ratio = dpr / scale;
  // The whole UI is laid out in art pixels, so its letters are as coarse as the reef.
  document.documentElement.style.setProperty('--u', `${1 / ratio}px`);
  jaw.fit(Math.ceil(w / scale), Math.ceil(h / scale), 1 / ratio);
  view = screen.fit(w, h, dpr, scale);
  game.resize(view.w - 1, view.h - 1);
  if (game.killedBy || paused) render();
}
resize();
addEventListener('resize', resize);

const dash = document.querySelector<HTMLButtonElement>('#dash')!;
const end = document.querySelector<HTMLElement>('#end')!;
const pauseMenu = document.querySelector<HTMLElement>('#paused')!;
const restart = document.querySelector<HTMLButtonElement>('#restart')!;
const resume = document.querySelector<HTMLButtonElement>('#resume')!;
const hint = document.querySelector<HTMLElement>('#hint')!;
const meter = document.querySelector<HTMLElement>('#stamina')!;
const count = document.querySelector<HTMLElement>('#count')!;
const length = document.querySelector<HTMLElement>('#length')!;
const grew = document.querySelector<HTMLElement>('#grew')!;
const tips = new Tips(document.querySelector('#tips')!, document.querySelector('#mouse')!);
const thumbs = new Thumbs(document.querySelector('#stick')!, dash);
/** Where in the sea the player last grew. */
const grewAt = { x: 0, y: 0 };
const input = new Input(canvas, dash, matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');

document.querySelector('#pause-title')!.append(lettering('Paused'));
document.querySelector('#outcome')!.append(lettering('Gulp!'));

function playAgain() {
  input.clear();
  game = new Game(startHour);
  heart.rest();
  game.resize(view.w - 1, view.h - 1);
  end.hidden = true;
}
restart.onclick = playAgain;

function setPaused(on: boolean) {
  // Before the first stroke and after the last there is nothing to pause.
  if (on && (!game.elapsed || game.killedBy)) return;
  paused = on; tries = false;
  pauseMenu.hidden = !on;
  if (on) input.still();
  if (on) resume.focus({ preventScroll: true });
}
resume.onclick = () => setPaused(false);

/** How strongly a controller is felt. Another strength is felt at once, and the trigger has its wall until the swim goes on. */
const touch = document.querySelector<HTMLButtonElement>('#feel')!;
let tries = false;
function felt() {
  touch.ariaLabel = shakingName(strength());
  touch.querySelector('span')!.replaceChildren(shaking(strength(), input.device === 'touch'));
}
document.body.classList.toggle('buzzes', input.phone.can);
felt();
function stronger() {
  turnStrength();
  felt();
  tries = true;
  input.feel('eat');
}
touch.onclick = stronger;

/** To the page where two players join, unless a touchscreen is all there is. */
const twoCanPlay = !matchMedia('(hover: none) and (pointer: coarse)').matches;
function goBack() { if (twoCanPlay) location.assign('index.html'); }
const backs = document.querySelectorAll<HTMLButtonElement>('.back');
for (const b of backs) b.onclick = goBack;
addEventListener('blur', () => setPaused(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

const fromFish = (x: number, y: number) => ({
  x: x * ratio + game.camera.x - game.player.x,
  y: y * ratio + game.camera.y - game.player.y,
});

/** "+1 cm", rising off the spot where the fish grew. */
function showGrowth(by: number) {
  const { player } = game;
  grew.textContent = `+${by} cm`;
  grewAt.x = player.x; grewAt.y = player.y - player.length * .3 - 10;
  const rise = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 14;
  for (const a of grew.getAnimations()) a.cancel();
  // A whole art pixel at a time, as everything here moves.
  grew.animate({ translate: ['0 0', `0 ${-rise / ratio}px`] }, { duration: 1100, easing: 'steps(14)' });
  grew.animate({ opacity: [1, 1, 0], offset: [0, .7, 1] }, 1100);
}

function updateHud() {
  const { player, killedBy, elapsed, camera } = game;
  document.documentElement.classList.toggle('night', game.night > .5);
  backs[0].classList.toggle('gone', elapsed > 0);
  hint.classList.toggle('gone', elapsed > 3 || !!killedBy);
  if (count.textContent !== String(player.eaten)) {
    count.textContent = String(player.eaten);
    const by = player.length - Number(length.textContent);
    length.textContent = String(player.length);
    if (by > 0) showGrowth(by);
  }
  tips.update(Math.round(player.x - camera.x) / ratio, Math.round(player.y - camera.y) / ratio, input.brand, elapsed, player.dashing, !!killedBy);
  const left = Math.round(grewAt.x - camera.x) - 16, top = Math.round(grewAt.y - camera.y) - 11;
  grew.style.transform = `translate(${left / ratio}px, ${top / ratio}px)`;
  const stamina = Math.floor(player.stamina);
  if (meter.getAttribute('aria-valuenow') !== String(stamina)) meter.setAttribute('aria-valuenow', String(stamina));
  if (killedBy && end.hidden) {
    document.querySelector('#cause')!.textContent = 'Caught by a' + (/^[aeiou]/.test(killedBy) ? 'n ' : ' ') + killedBy;
    document.querySelector('#total')!.textContent = player.eaten + ' eaten';
    document.querySelector('#size')!.textContent = player.length + ' cm';
    document.querySelector('#time')!.textContent = Math.floor(elapsed / 60) + ':' + String(Math.floor(elapsed % 60)).padStart(2, '0');
    end.hidden = false;
    jaw.bite();
    restart.focus({ preventScroll: true });
  }
}

function render() {
  game.draw(view);
}

const heart = new Heart();
/** What the fish feels of a step: `was` is how it was before. */
function feel(dt: number, was: { eaten: number; length: number; dashing: boolean; stamina: number }) {
  const { player, killedBy, threat } = game, { knock } = player, ahead = .6 * Math.cos(player.heading);
  if (killedBy) { input.feel('bitten'); return; }
  if (player.eaten > was.eaten) input.feel(player.length > was.length ? 'grow' : 'eat', 1, ahead, player.ate);
  if (player.dashing && !was.dashing) input.feel('dash', 1, -ahead);
  if (player.tired) input.feel('tired');
  if (knock.k) input.feel('bump', knock.k, knock.side);
  if (knock.scrapes) input.feel('scrape', 1, knock.side);
  if (player.stamina >= DASH_COST && was.stamina < DASH_COST) input.feel('air');
  heart.tick(dt, threat.k, k => input.feel('heart', k, threat.side));
}

function play(dt: number) {
  const steering = input.steering(fromFish);
  while (dt > 0) {
    const step = Math.min(dt, 1 / 60);
    const { eaten, length, dashing, stamina } = game.player, over = game.killedBy;
    game.tick(step, steering);
    if (!over) feel(step, { eaten, length, dashing, stamina });
    dt -= step;
  }
  if (!game.killedBy) {
    input.rumble.hum(...turning(game.player));
    input.rumble.hum(...strokes(game.player, heart.fear));
    input.lamp.dread(heart.fear);
    input.finger.resist(airGrip(game.player.stamina / DASH_COST, 100 / DASH_COST));
  }
  updateHud();
  render();
  if (!game.killedBy) warmTerrain(view.cx, view.cy, view.w, view.h);
}

// One loop for the whole visit. It idles in the menus, where a controller still has to be read.
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(.08, (now - last) / 1000);
  last = now;
  input.poll();
  if (document.body.dataset.device !== input.device) { document.body.dataset.device = input.device; felt(); }
  // While swimming nothing leads out: a slip of the finger would end the run.
  const leaving = input.pressed('back') || (input.pressed('confirm') && document.activeElement?.matches('.back'));
  if (leaving && (game.killedBy || paused || !game.elapsed)) goBack();
  else if (game.killedBy) {
    jaw.tick(dt);
    if (input.pressed('restart', 'confirm')) playAgain();
  } else if (paused) {
    if (input.pressed('feel')) stronger();
    if (tries) input.finger.resist(GRIPS.ready);
    if (input.pressed('pause', 'confirm')) setPaused(false);
  } else {
    if (input.pressed('pause') || input.lost) setPaused(true);
    if (!paused) play(dt);
  }
  thumbs.tick(dt, 1 / ratio, input, game.player, !paused && !game.killedBy, game.night > .5);
  input.lamp.own(LIGHTS[1]);
  input.shake(dt);
  input.drop();
}
requestAnimationFrame(frame);
