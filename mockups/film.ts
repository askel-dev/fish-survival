import { Film } from '../src/film';
import { CUTS, LENGTH } from '../src/film-shots';
import { COLOURS } from '../src/lobby';
import { Sound } from '../src/sound';

/*
 * The opening film on its own. The bar jumps in it and has a line at every cut, Space plays and stops it, and the arrows go
 * a frame at a time. With `?at=18.4` it opens there.
 */
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const nav = $('nav'), play = $<HTMLButtonElement>('#play'), reel = $('#reel'), head = $('#reel b'), at = $('#at');
const film = new Film(), sound = new Sound(), asked = new URLSearchParams(location.search).get('at');
let playing = false, shown = false;

for (const cut of CUTS) { const i = document.createElement('i'); i.style.left = `${cut / LENGTH * 100}%`; reel.prepend(i); }
/** The score is unpacked along with what is heard while they join, so that is asked for, and not wanted after all. */
const wake = (): void => { sound.wake(); sound.music('join'); sound.music(null); };
function run(on: boolean): void { wake(); if (on && film.t >= LENGTH) film.t = 0; playing = on; play.textContent = on ? 'Stop' : 'Play'; if (!on) sound.film(null); }
function jump(to: number): void { film.t = Math.min(LENGTH, Math.max(0, to)); }
play.onclick = () => run(!playing);
const drag = (e: PointerEvent) => { const { left, width } = reel.getBoundingClientRect(); jump((e.clientX - left) / width * LENGTH); };
reel.onpointerdown = e => { reel.setPointerCapture(e.pointerId); drag(e); };
reel.onpointermove = e => { if (reel.hasPointerCapture(e.pointerId)) drag(e); };
addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); run(!playing); }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { run(false); jump(film.t + (e.code === 'ArrowLeft' ? -1 : 1) / 24); }
});
addEventListener('resize', () => film.fit());

let last = performance.now();
requestAnimationFrame(function next(now) {
  requestAnimationFrame(next);
  const dt = Math.min(.08, (now - last) / 1000);
  last = now;
  if (!shown) {
    film.prepare();
    if (!film.ready) return;
    shown = true;
    film.open(nav, { n: 1, colour: COLOURS[1] }, { n: 2, colour: COLOURS[2] });
    if (asked) jump(+asked);
  }
  film.tick(playing ? dt : 0, t => (playing ? sound.film(t) : null), null);
  if (playing && film.t >= LENGTH) run(false);
  head.style.left = `${film.t / LENGTH * 100}%`;
  at.textContent = film.t.toFixed(2);
});
