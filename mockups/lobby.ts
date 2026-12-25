import { Backdrop } from '../src/backdrop';
import { controller } from '../src/devices';
import { envAt } from '../src/light';
import { Lobby } from '../src/lobby';
import type { Painter } from '../src/painter';
import { pressPrompts, type Brand } from '../src/prompts';
import { Screen } from '../src/screen';
import { Seats } from '../src/seats';

/*
 * A preview of the real joining screen (src/lobby.ts) over its sea (src/backdrop.ts). Once both are
 * ready it goes away for a moment, as for a match, and comes back.
 *
 *   ?night     after dark
 *
 * The small controllers in the corner plug a pretend one in and out; hold Shift and click to press its A button.
 */
const NAMES: Readonly<Record<Brand, string>> = { xbox: 'Xbox', playstation: 'DualSense', nintendo: 'Pro Controller' };
interface Pretend { index: number; id: string; connected: boolean; mapping: string; axes: number[]; buttons: { pressed: boolean }[] }
const pretend = new Map<Brand, Pretend>(), real = navigator.getGamepads.bind(navigator);
navigator.getGamepads = () => [...real(), ...pretend.values()] as Gamepad[];
document.querySelectorAll<HTMLElement>('[data-pretend]').forEach((b, i) => {
  const brand = b.dataset.pretend as Brand;
  b.append(controller(brand));
  b.onclick = e => {
    const pad = pretend.get(brand);
    if (pad && e.shiftKey) { pad.buttons[0].pressed = true; setTimeout(() => { pad.buttons[0].pressed = false; }, 100); }
    else if (pad) pretend.delete(brand);
    else pretend.set(brand, { index: 10 + i, id: NAMES[brand], connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) });
    b.classList.toggle('out', !pretend.has(brand));
    b.blur();
  };
});

const env = envAt(new URLSearchParams(location.search).has('night') ? 22 : 13), backdrop = new Backdrop(false), screen = new Screen(document.querySelector('#sea')!);
let view: Painter, u = 3;
document.documentElement.classList.toggle('night', env.night > .5);
function resize(): void {
  const dpr = devicePixelRatio || 1, scale = Math.max(1, Math.round(Math.sqrt(innerWidth * innerHeight * dpr * dpr / (440 * 248))));
  u = scale / dpr;
  document.documentElement.style.setProperty('--u', `${u}px`);
  view = screen.fit(Math.round(innerWidth * dpr), Math.round(innerHeight * dpr), dpr, scale);
  backdrop.fit(innerWidth / u, innerHeight / u);
}
resize();
addEventListener('resize', resize);
pressPrompts();

const seats = new Seats(), lobby = new Lobby(document.querySelector('#lobby')!, seats);
lobby.open();
let last = performance.now(), gone = 0;
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.08, (now - last) / 1000);
  last = now;
  seats.poll();
  lobby.tick(dt);
  if (lobby.start) {
    gone += dt;
    if (gone > .7) lobby.close();
    if (gone > 1.7) { gone = 0; lobby.open(); }
  }
  seats.drop();
  backdrop.tick(dt, lobby.stands, u, env.night > .5, matchMedia('(prefers-reduced-motion: reduce)').matches);
  backdrop.draw(view, env);
});
