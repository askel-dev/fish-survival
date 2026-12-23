import { Game } from './game';
import { warmTerrain } from './ground';
import { Input } from './input';
import { Jaw } from './jaw';
import { bestRun, goalMark, goalPicture, record } from './goal';
import { lettering } from './lettering';
import { START_LENGTH } from './player';
import { speaker } from './prompts';
import { Screen } from './screen';
import { SHARK_LENGTH } from './shark';
import { Sound } from './sound';
import { Thumbs } from './thumbs';
import { Tips } from './tips';
import { Celebration, crown } from './win';
import type { Painter } from './painter';

const canvas = document.querySelector('canvas')!;
const screen = new Screen(canvas);
const jawEl = document.querySelector<HTMLCanvasElement>('#jaw')!;
const celebrateEl = document.querySelector<HTMLCanvasElement>('#celebrate')!;
const jaw = new Jaw(jawEl);
const celebrate = new Celebration(celebrateEl);
const hour = Number(new URLSearchParams(location.search).get('hour') ?? 13);
const startHour = Number.isFinite(hour) ? hour : 13;
const sound = new Sound();
let life = 0;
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
  celebrate.fit(Math.ceil(w / scale), Math.ceil(h / scale), 1 / ratio);
  view = screen.fit(w, h, dpr, scale);
  game.resize(view.w - 1, view.h - 1);
  if (game.over || paused) render();
}
resize();
addEventListener('resize', resize);

const dash = document.querySelector<HTMLButtonElement>('#dash')!;
const end = document.querySelector<HTMLElement>('#end')!;
const outcome = document.querySelector<HTMLElement>('#outcome')!;
const pauseMenu = document.querySelector<HTMLElement>('#paused')!;
const restart = document.querySelector<HTMLButtonElement>('#restart')!;
const resume = document.querySelector<HTMLButtonElement>('#resume')!;
const goal = document.querySelector<HTMLElement>('#goal')!;
const meter = document.querySelector<HTMLElement>('#stamina')!;
const grew = document.querySelector<HTMLElement>('#grew')!;
const tips = new Tips(document.querySelector('#tips')!, document.querySelector('#mouse')!);
const thumbs = new Thumbs(document.querySelector('#stick')!, dash);
/** Where in the sea the player last grew. */
const grewAt = { x: 0, y: 0 };
/** How long the fish in the corner is. */
let shown = 0, grewWhen = 0;
const input = new Input(canvas, dash, matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys');

document.querySelector('#pause-title')!.append(lettering('Paused'));
outcome.append(lettering('Gulp!'));

function playAgain() {
  input.clear();
  game = new Game(game.hour, ++life);
  game.resize(view.w - 1, view.h - 1);
  end.hidden = true;
  end.classList.remove('won');
  celebrate.stop();
  jawEl.hidden = true;
  celebrateEl.hidden = true;
  goal.hidden = false;
  shown = 0;
}
restart.onclick = playAgain;

function setPaused(on: boolean) {
  // Before the first stroke and after the last there is nothing to pause.
  if (on && (!game.elapsed || game.over)) return;
  paused = on;
  pauseMenu.hidden = !on;
  sound.silence(on || document.hidden);
  if (on) resume.focus({ preventScroll: true });
}
resume.onclick = () => setPaused(false);

/** To the page where two players join, unless a touchscreen is all there is. */
const twoCanPlay = !matchMedia('(hover: none) and (pointer: coarse)').matches;
function goBack() { if (twoCanPlay) location.assign('index.html'); }
const backs = document.querySelectorAll<HTMLButtonElement>('.back');
for (const b of backs) b.onclick = goBack;
addEventListener('blur', () => setPaused(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
  sound.silence(document.hidden || paused);
});

const volume = document.querySelector<HTMLButtonElement>('#sound')!;
function showSpeaker() {
  volume.ariaPressed = String(sound.muted);
  volume.firstElementChild!.replaceChildren(speaker(sound.muted));
}
function mute() { sound.muted = !sound.muted; showSpeaker(); }
showSpeaker();
volume.onclick = mute;
for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchend']) addEventListener(type, () => sound.wake());
addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) mute();
});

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
  goal.hidden = game.over;
  goal.classList.toggle('lit', !elapsed || elapsed - grewWhen < .8 || player.length > SHARK_LENGTH);
  if (shown !== player.length) {
    if (shown && player.length > START_LENGTH) showGrowth(player.length - shown);
    shown = player.length;
    grewWhen = elapsed;
    goal.replaceChildren(goalMark(shown, bestRun().length));
  }
  tips.update(Math.round(player.x - camera.x) / ratio, Math.round(player.y - camera.y) / ratio, input.brand, elapsed, player.dashing, game.over);
  const left = Math.round(grewAt.x - camera.x) - 16, top = Math.round(grewAt.y - camera.y) - 11;
  grew.style.transform = `translate(${left / ratio}px, ${top / ratio}px)`;
  const stamina = Math.floor(player.stamina);
  if (meter.getAttribute('aria-valuenow') !== String(stamina)) meter.setAttribute('aria-valuenow', String(stamina));
  if (game.over && end.hidden) {
    const was = bestRun().length, best = record(player.length, elapsed, game.won), score = document.querySelector('#score')!;
    const heading = document.createElement('span');
    heading.className = 'unseen';
    heading.textContent = game.won ? 'Feast!' : 'Gulp!';
    outcome.replaceChildren(heading, ...(game.won ? [crown(), lettering('Feast!', 'gold')] : [lettering('Gulp!')]));
    document.querySelector('#cause')!.textContent = game.won ? 'Ate the hammerhead' : 'Caught by a' + (/^[aeiou]/.test(killedBy) ? 'n ' : ' ') + killedBy;
    const pic = goalPicture(player.length, was, game.won);
    if (game.won) {
      pic.style.width = `calc(${pic.width} * var(--u) * var(--goal, 1))`;
      pic.style.height = `calc(${pic.height} * var(--u) * var(--goal, 1))`;
    }
    document.querySelector('#reached')!.replaceChildren(pic);
    score.textContent = game.won ? Math.floor(elapsed / 60) + ':' + String(Math.floor(elapsed % 60)).padStart(2, '0') : player.length + ' cm';
    score.classList.toggle('best', best && (game.won || player.length > START_LENGTH));
    end.classList.toggle('won', game.won);
    jawEl.hidden = game.won;
    celebrateEl.hidden = !game.won;
    end.hidden = false;
    if (game.won) {
      celebrate.start();
      sound.dusk();
      sound.music('result', false);
    } else {
      celebrate.stop();
      jaw.bite();
      if (killedBy) sound.jaw();
    }
    restart.focus({ preventScroll: true });
  }
}

function render() {
  game.draw(view);
}

function play(dt: number) {
  const steering = input.steering(fromFish);
  while (dt > 0) {
    const step = Math.min(dt, 1 / 60);
    game.tick(step, steering);
    for (const { what, pan, size } of game.heard) {
      if (what === 'eat') sound.eat(size, game.player.length, pan);
      else if (what === 'gulp') sound.gulp(game.player.length, pan);
      else if (what === 'spit') sound.spit(game.player.length, pan);
      else sound[what](pan);
    }
    dt -= step;
  }
  sound.sea(game.night, game.danger);
  if (!game.over) sound.music('first', game.player.hidden);
  updateHud();
  render();
  if (!game.over) warmTerrain(view.cx, view.cy, view.w, view.h);
}

// One loop for the whole visit. It idles in the menus, where a controller still has to be read.
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(.08, (now - last) / 1000);
  last = now;
  input.poll();
  if (document.body.dataset.device !== input.device) {
    document.body.dataset.device = input.device;
    if (input.device === 'pad') sound.wake();
  }
  // While swimming nothing leads out: a slip of the finger would end the run.
  const leaving = input.pressed('back') || (input.pressed('confirm') && document.activeElement?.matches('.back'));
  if (leaving && (game.over || paused || !game.elapsed)) goBack();
  else if (game.over) {
    if (game.won) celebrate.tick(dt);
    else jaw.tick(dt);
    if (input.pressed('restart', 'confirm')) playAgain();
  } else if (paused) {
    if (input.pressed('pause', 'confirm')) setPaused(false);
  } else {
    if (input.pressed('pause') || input.lost) setPaused(true);
    if (!paused) play(dt);
  }
  thumbs.tick(dt, 1 / ratio, input, game.player, !paused && !game.over, game.night > .5);
  input.drop();
}
requestAnimationFrame(frame);

// For looking into a run from the browser's console. It is left out of what is built.
if (import.meta.env.DEV) Object.defineProperty(window, 'one', { configurable: true, get: () => ({ game, playAgain }) });
