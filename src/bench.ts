import './bench.css';
import { BENCH_STEP, BenchMeter, REEF, formatFps, lapSteering, seeded } from './fps';
import { Game } from './game';
import { warmTerrain } from './ground';
import type { Painter } from './painter';
import { prompt } from './prompts';
import { Screen } from './screen';

const canvas = document.querySelector('canvas')!;
const screen = new Screen(canvas);
const gl = canvas.getContext('webgl2')!;
const progress = document.querySelector<HTMLProgressElement>('#progress')!;
const result = document.querySelector<HTMLElement>('#result')!;
const readout = document.querySelector<HTMLElement>('#fps')!;
const again = document.querySelector<HTMLButtonElement>('#again')!;
const back = document.querySelector<HTMLAnchorElement>('.back')!;
const news = document.querySelector<HTMLElement>('#news')!;

back.append(prompt('back'));

const rawHour = Number(new URLSearchParams(location.search).get('hour') ?? 13);
const startHour = Number.isFinite(rawHour) ? rawHour : 13;
const pixel = new Uint8Array(4);
const meter = new BenchMeter();

let view!: Painter;
let game!: Game;
let rng = seeded(7);
let swum = 0;
let sizeKey = '';
let raf = 0;
let lost = false;

/** Waits until the graphics card has finished everything queued on this canvas. */
function sync(): void {
  if (gl.isContextLost()) return;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
}

/** Starts a fresh deterministic lap around the reef, where nothing can end the run. */
function makeGame(): Game {
  rng = seeded(7);
  const realRandom = Math.random;
  Math.random = rng;
  try {
    const next = new Game(startHour);
    Object.assign(next.player, REEF);
    next.resize(view.w - 1, view.h - 1);
    next.shoals.killer = () => undefined;
    next.shark.caught = () => false;
    next.shark.eaten = () => false;
    return next;
  } finally {
    Math.random = realRandom;
  }
}

function fit(): boolean {
  const dpr = devicePixelRatio || 1;
  const w = Math.round(innerWidth * dpr);
  const h = Math.round(innerHeight * dpr);
  const scale = Math.max(1, Math.round(Math.sqrt(w * h / (440 * 248))));
  const key = `${w}x${h}@${scale}`;
  document.documentElement.style.setProperty('--u', `${scale / dpr}px`);
  view = screen.fit(w, h, dpr, scale);
  if (game) game.resize(view.w - 1, view.h - 1);
  const changed = key !== sizeKey;
  sizeKey = key;
  return changed;
}

function showProgress(): void {
  const p = meter.progress;
  if (p === null) progress.removeAttribute('value');
  else progress.value = p;
}

function finish(): void {
  const text = formatFps(meter.fps);
  readout.textContent = text;
  progress.hidden = true;
  result.hidden = false;
  news.textContent = `Average ${text} frames per second`;
  again.focus({ preventScroll: true });
}

function start(): void {
  cancelAnimationFrame(raf);
  raf = 0;
  meter.reset();
  swum = 0;
  game = makeGame();
  document.documentElement.classList.toggle('night', game.night > .5);
  result.hidden = true;
  progress.hidden = false;
  news.textContent = '';
  showProgress();
  if (!document.hidden && !lost) raf = requestAnimationFrame(tick);
}

function tick(): void {
  raf = 0;
  if (document.hidden || lost || meter.phase === 'done') return;

  const count = meter.batch;
  const realRandom = Math.random;
  Math.random = rng;
  let elapsed = 0;
  try {
    sync();
    const from = performance.now();
    for (let i = 0; i < count; i++) {
      game.tick(BENCH_STEP, lapSteering(swum++));
      game.draw(view);
      warmTerrain(view.cx, view.cy, view.w, view.h);
    }
    sync();
    elapsed = performance.now() - from;
  } finally {
    Math.random = realRandom;
  }

  // If the tab was hidden or context dropped mid-slice, discard it rather than skewing the average.
  if (document.hidden || lost || gl.isContextLost()) return;

  const was = meter.phase;
  const phase = meter.record(count, elapsed);
  document.documentElement.classList.toggle('night', game.night > .5);

  if (was === 'warm' && phase === 'measure') {
    // Warmup compiled shaders and filled the reef cache; reset the lap so every device measures the same frames.
    swum = 0;
    game = makeGame();
  }

  showProgress();
  if (phase === 'done') {
    finish();
    return;
  }
  raf = requestAnimationFrame(tick);
}

again.onclick = start;

addEventListener('keydown', e => {
  if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && meter.phase === 'done') start();
});

addEventListener('resize', () => {
  const changed = fit();
  if (meter.phase === 'done') {
    game.draw(view);
  } else if (changed) {
    start();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else if (!lost && meter.phase !== 'done' && !raf) {
    raf = requestAnimationFrame(tick);
  }
});

canvas.addEventListener('webglcontextlost', () => {
  lost = true;
  cancelAnimationFrame(raf);
  raf = 0;
});

canvas.addEventListener('webglcontextrestored', () => {
  lost = false;
  fit();
  if (meter.phase === 'done') game.draw(view);
  else start();
});

fit();
start();
