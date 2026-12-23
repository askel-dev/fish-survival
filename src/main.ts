import { Game } from './game';
import { warmTerrain } from './ground';
import { DASH_COST } from './player';
import { clamp } from './grid';
import { Screen } from './screen';
import type { View } from './view';

const canvas = document.querySelector('canvas')!;
const screen = new Screen(canvas);
const hour = Number(new URLSearchParams(location.search).get('hour') ?? 13);
const startHour = Number.isFinite(hour) ? hour : 13;
let game = new Game(startHour);
let view: View;
let ratio: number;

function resize() {
  const dpr = devicePixelRatio || 1;
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  const scale = Math.max(1, Math.round(Math.sqrt(w * h / (440 * 248))));
  ratio = dpr / scale;
  view = screen.fit(w, h, dpr, scale);
  game.resize(view.w - 1, view.h - 1);
  if (game.killedBy) render();
}
resize();
addEventListener('resize', resize);

const keys = new Set<string>();
let pointer: PointerEvent | null = null;
let dashPointer: number | null = null;
let dashQueued = false;
const dash = document.querySelector<HTMLButtonElement>('#dash')!;
const end = document.querySelector<HTMLElement>('#end')!;
const restart = document.querySelector<HTMLButtonElement>('#restart')!;
const hint = document.querySelector<HTMLElement>('#hint')!;
const meter = document.querySelector<HTMLElement>('#stamina')!;
const segments = meter.querySelectorAll('i');
const count = document.querySelector<HTMLElement>('#count')!;
const length = document.querySelector<HTMLElement>('#length')!;

function clearInput() {
  keys.clear();
  pointer = null;
  dashPointer = null;
  dashQueued = false;
}

function playAgain() {
  clearInput();
  game = new Game(startHour);
  game.resize(view.w - 1, view.h - 1);
  end.hidden = true;
  last = performance.now();
  requestAnimationFrame(frame);
}
restart.onclick = playAgain;

const dashKeys = ['ShiftLeft', 'ShiftRight', 'Space'];
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  if (game.killedBy) {
    if (['KeyR', 'Space', 'Enter'].includes(e.code)) {
      e.preventDefault();
      playAgain();
    }
    return;
  }
  if (dashKeys.includes(e.code)) dashQueued = true;
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', clearInput);
dash.onpointerdown = e => {
  dash.setPointerCapture(e.pointerId);
  dashPointer = e.pointerId;
  dashQueued = true;
};
dash.onlostpointercapture = e => { if (dashPointer === e.pointerId) dashPointer = null; };
canvas.onpointerdown = e => {
  if (pointer || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  pointer = e;
};
canvas.onpointermove = e => { if (pointer?.pointerId === e.pointerId) pointer = e; };
canvas.onlostpointercapture = e => { if (pointer?.pointerId === e.pointerId) pointer = null; };

function steering() {
  const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
  const fast = dashQueued || dashPointer !== null || dashKeys.some(key => keys.has(key));
  const x = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
  const y = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
  if (x || y || !pointer) return { x, y, fast };
  const dx = pointer.clientX * ratio + game.camera.x - game.player.x;
  const dy = pointer.clientY * ratio + game.camera.y - game.player.y;
  const d = Math.hypot(dx, dy);
  if (d < 7) return { x: 0, y: 0, fast };
  return { x: dx / 38, y: dy / 38, fast };
}

function updateHud() {
  const { player, killedBy, elapsed } = game;
  hint.classList.toggle('gone', elapsed > 3 || !!killedBy);
  if (count.textContent !== String(player.eaten)) {
    count.textContent = String(player.eaten);
    length.textContent = String(player.length);
  }
  const stamina = Math.floor(player.stamina);
  if (meter.getAttribute('aria-valuenow') !== String(stamina)) {
    meter.setAttribute('aria-valuenow', String(stamina));
    meter.parentElement!.classList.toggle('low', stamina < DASH_COST);
    segments.forEach((s, i) => s.style.setProperty('--fill', String(clamp(stamina / DASH_COST - i))));
  }
  if (killedBy && end.hidden) {
    clearInput();
    document.querySelector('#cause')!.textContent = 'Caught by a' + (/^[aeiou]/.test(killedBy) ? 'n ' : ' ') + killedBy;
    document.querySelector('#total')!.textContent = String(player.eaten);
    document.querySelector('#size')!.textContent = player.length + ' cm';
    document.querySelector('#time')!.textContent = Math.floor(elapsed / 60) + ':' + String(Math.floor(elapsed % 60)).padStart(2, '0');
    end.hidden = false;
    restart.focus({ preventScroll: true });
  }
}

function render() {
  game.draw(view);
  const { x, y } = game.camera;
  screen.show(view, x, y);
}

let last = performance.now();
function frame(now: number) {
  let dt = Math.min(.08, (now - last) / 1000);
  last = now;
  const input = steering();
  while (dt > 0) {
    const step = Math.min(dt, 1 / 60);
    game.tick(step, input);
    dashQueued = false;
    dt -= step;
  }
  updateHud();
  render();
  if (game.killedBy) return;
  warmTerrain(view.cx, view.cy, view.w, view.h);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
