import type { Model } from '../src/film-sculpt';
import { MODELS } from '../src/film-sculpt';
import { Stage } from '../src/film-stage';
import { clamp, lerp, smooth } from '../src/grid';
import { Lobby } from '../src/lobby';
import { pressPrompts, speaker } from '../src/prompts';
import { Seats } from '../src/seats';
import { Sound } from '../src/sound';
import { EXTRA } from './art-models';
import { button } from './title-button';
import { Front } from './title-front';
import { name } from './title-name';
import { BITE, GULP, NAME, PLAY, ROUND, SNAP, STILL, frame, sceneAt, type Stood } from './title-scene';

/*
 * What the game opens with: the name lands, the hammerhead has a bite of it, and there is one big button. Any key, any
 * button and any click presses it. The same reef then turns into the joining screen, which is the game's own (src/lobby.ts).
 * Back, with nobody in, comes back here.
 *
 *   ?at=14      holds it at that second
 *   ?join       starts on the joining screen
 */
const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const asked = new URLSearchParams(location.search), held = asked.has('at') ? +asked.get('at')! : matchMedia('(prefers-reduced-motion: reduce)').matches ? STILL : null;
const { body } = document, behind = $<HTMLCanvasElement>('#behind'), front = $<HTMLCanvasElement>('#front'), sign = $<HTMLElement>('#name'), logo = name(), play = button('PRESS TO PLAY', 'Press to play');
sign.append(logo.el);
play.id = 'play';
sign.after(play);
body.classList.toggle('still', held !== null);

const back = new Stage(behind), near = new Front(front);
// Everybody is sculpted once and put on both. In front there is only ever one of the two, with a drop of sweat.
const shy = ['fish', 'blind', 'tall', 'eyeL', 'eyeR', 'drop', 'gleam', 'dash', 'heart'];
for (const [model, make] of Object.entries({ ...MODELS, ...Object.fromEntries(shy.slice(1).map(k => [k, EXTRA[k]])) })) {
  if (model === 'shark') continue;
  const mesh = make(), as = (model === 'blind' ? 'shark' : model) as Model;
  back.add(as, mesh);
  if (shy.includes(model)) near.stage.add(as, mesh);
}
while (!back.ready || !near.stage.ready) await new Promise(r => setTimeout(r, 10));

/* ------------------------------------------------------------------ the page */

let u = 3, fine = 1;
function resize(): void {
  const dpr = devicePixelRatio || 1, scale = Math.max(1, Math.round(Math.sqrt(innerWidth * innerHeight * dpr * dpr / (440 * 248))));
  u = scale / dpr;
  document.documentElement.style.setProperty('--u', `${u}px`);
  for (const s of [back, near.stage]) s.fit(innerWidth * dpr, innerHeight * dpr, fine);
}
addEventListener('resize', resize);
resize();
pressPrompts();

/** Puts the name where the hammerhead has it, or as `join` goes to 1, at the top. */
function hang(join: number): void {
  const each = innerHeight / 2 / frame(innerWidth / innerHeight).tall, k = smooth(join), wide = NAME.wide * each, small = Math.min(146 * u, innerWidth * .7), w = lerp(wide, small, k);
  sign.style.width = `${wide}px`;
  sign.style.transform = `translate(${(innerWidth - w) / 2}px, ${lerp(innerHeight / 2 - NAME.y * each - wide * logo.tall / 2, 5 * u, k)}px) scale(${w / wide})`;
}

const seats = new Seats(), lobby = new Lobby($('#lobby'), seats), sound = new Sound(), horn = $<HTMLButtonElement>('#sound');
const mute = () => { sound.muted = !sound.muted; $('#sound i').replaceChildren(speaker(sound.muted)); };
$('#sound i').replaceChildren(speaker(sound.muted));
horn.onclick = mute;
horn.onmousedown = e => e.preventDefault();
addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) mute(); });
for (const type of ['keydown', 'pointerup']) addEventListener(type, () => sound.wake());
document.addEventListener('visibilitychange', () => sound.silence(document.hidden));

/* ------------------------------------------------------------------ from the main screen to who is who */

let titled = true, pressed = false, left = false;
/** Whatever it is pressed with. Only what a browser or the sound wants for itself is no press. */
const NOT = /^(KeyM|Tab|Escape|F\d+|(Shift|Control|Alt|Meta|OS)(Left|Right)|CapsLock)$/;
addEventListener('keydown', e => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape') left = true; else if (titled && !NOT.test(e.code)) pressed = true; });
for (const el of [play, behind]) el.addEventListener('click', () => { pressed = true; });
play.onmousedown = e => e.preventDefault();
/** To the joining screen, or back to the name. */
function turn(on: boolean): void {
  titled = !on;
  body.classList.toggle('titled', titled);
  play.classList.toggle('down', on);
  if (on) { sound.join(); lobby.open(); } else lobby.close();
}

const stood = (side: 'hunter' | 'fish'): Stood => { const s = lobby.stands.find(s => s.side === side)!; return { ...s, x: s.x / innerWidth, y: s.y / innerHeight + (lobby.stands[0].wide > innerWidth * .4 ? .04 : .06), wide: s.wide / innerWidth }; };
/** What is heard of the two, and what the letters feel. */
function happens(was: number, t: number): void {
  const at = (when: number) => was < when && t >= when, round = (when: number) => t > PLAY && (was - PLAY) % ROUND < when && (t - PLAY) % ROUND >= when;
  if (at(BITE)) { logo.rattle(.97, 1.5); sound.eat(90, 90, .5); }
  if (at(GULP)) sound.gulp(90, 0);
  if (round(SNAP)) { logo.rattle(.42, 1.2); sound.eat(60, 90, 0); }
  if (round(5.27)) sound.dash(40, -.4);
}

if (asked.has('join')) turn(true);
let last = performance.now(), t = held ?? 0, join = 0, gone = 0, spent = 0, frames = 0;
requestAnimationFrame(function next(now) {
  requestAnimationFrame(next);
  const gap = (now - last) / 1000, dt = Math.min(.08, gap), was = t;
  last = now;
  if (held === null) t += dt;
  seats.poll();
  const some = (what: 'go' | 'start' | 'back') => seats.all.some(s => seats.pressed(s.id, what)), empty = !lobby.players.length;
  if (titled ? pressed || some('go') || some('start') : empty && (left || some('back'))) turn(titled);
  pressed = left = false;
  lobby.tick(dt);
  for (const { what } of lobby.events) { if (what === 'join') sound.join(); else if (what === 'ready') sound.ready(); }
  if (lobby.start || lobby.solo) { gone += dt; body.classList.toggle('off', gone > .7); if (gone > 1.8) { gone = 0; turn(false); body.classList.remove('off'); } } else gone = 0;
  seats.drop();
  sound.sea(0, 0); sound.music('join');

  join = clamp(join + (titled ? -1 : 1) * dt / (held === null ? .7 : .01));
  if (titled && held === null) happens(was, t);
  sign.classList.toggle('bitten', t >= BITE || !titled);
  if (titled) play.classList.toggle('here', t >= BITE + .12);
  hang(join);
  const scene = sceneAt(t, innerWidth / innerHeight, join, { hunts: stood('hunter'), flees: stood('fish') });
  back.draw({ views: [scene.behind], lens: {} }, t);
  front.style.visibility = scene.front ? '' : 'hidden';
  if (scene.front) near.draw({ views: [scene.front], lens: {} }, t);
  body.classList.add('up');

  // A picture too fine for the machine is made coarser.
  if (document.hidden || gap > .5) { spent = frames = 0; return; }
  spent += gap;
  if (++frames === 40) { if (spent / frames > .0225 && fine > .5) { fine *= .8; resize(); } spent = frames = 0; }
});
