import pill from '../src/pill-on.svg?raw';
import { aboveOf, drawAbove } from '../src/fish-above';
import { bubbles } from '../src/bubbles';
import { shining } from '../src/glow';
import { clamp, lerp, smooth } from '../src/grid';
import { hsl } from '../src/hsl';
import { Jaw } from '../src/jaw';
import { ink, type Color } from '../src/kit';
import { P } from '../src/palette';
import { envAt } from '../src/light';
import { brandOf, pressPrompts, prompt, type Brand } from '../src/prompts';
import { Screen } from '../src/screen';
import { Shoals } from '../src/shoal';
import { species } from '../src/species';
import type { Painter } from '../src/painter';
import { arrow, controller, keyboard, push, tick } from './devices';

/*
 * A mock-up of the screen before a round for two: whoever presses a button is in, and swims their controls over to the
 * shark or to the fish. Nothing on it is written but P1 and P2.
 *
 *   ?hour=22   another time of day
 */
const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;

/* ------------------------------------------------------------------ who holds what */

type Side = -1 | 0 | 1;
interface Device { id: string; kind: 'l' | 'r' | 'pad'; brand: Brand }
interface Player { n: 1 | 2; device: Device; side: Side; ready: boolean; el: HTMLElement }
type Act = 'left' | 'right' | 'go' | 'back';

const LEFT: Device = { id: 'l', kind: 'l', brand: 'xbox' }, RIGHT: Device = { id: 'r', kind: 'r', brand: 'xbox' };
const pads = new Map<string, Device>();
let players: Player[] = [];
let biting = false;

const COLOURS = { 1: '#ffbe70', 2: '#f3a3e0' } as const;
const pillOf = (n: 1 | 2) => `url("data:image/svg+xml,${encodeURIComponent(pill.replaceAll('#ffbe70', COLOURS[n]))}")`;
const cap = (key: string, text: string) => { const k = document.createElement('kbd'); k.dataset.key = key; k.textContent = text; return k; };
const picture = (d: Device) => (d.kind === 'pad' ? controller(d.brand) : keyboard(d.kind));
const goOn = (d: Device) => (d.kind === 'pad' ? prompt('south', d.brand) : d.kind === 'l' ? cap('Space', 'Space') : cap('Enter', 'Enter'));
const wayOn = (d: Device, way: 'left' | 'right') => (d.kind === 'pad' ? push(way) : d.kind === 'r' ? arrow(way) : way === 'left' ? cap('KeyA', 'A') : cap('KeyD', 'D'));
const span = (className: string, ...inside: Node[]) => { const s = document.createElement('span'); s.className = className; s.append(...inside); return s; };

function tokenFor(p: Omit<Player, 'el'>): HTMLElement {
  const el = document.createElement('div'), { device: d, n } = p;
  el.className = 'token';
  el.style.setProperty('--mine', COLOURS[n]); el.style.setProperty('--pill', pillOf(n));
  const who = span('who'); who.textContent = `P${n}`;
  const left = span('way left', wayOn(d, 'left')), right = span('way right', wayOn(d, 'right')), go = span('go');
  left.onclick = () => act(d, 'left'); right.onclick = () => act(d, 'right'); go.onclick = () => act(d, 'go');
  el.append(left, span('holds', picture(d), who), right, go);
  return el;
}

function act(device: Device, what: Act): void {
  if (biting) return;
  const me = players.find(p => p.device.id === device.id);
  if (!me) {
    if (what !== 'go' || players.length === 2) return;
    const p = { n: players.some(p => p.n === 1) ? 2 as const : 1 as const, device, side: 0 as Side, ready: false };
    players.push({ ...p, el: tokenFor(p) });
  } else if (what === 'back') {
    if (me.ready) me.ready = false; else if (me.side) me.side = 0; else { me.el.remove(); players = players.filter(p => p !== me); }
  } else if (what === 'go') {
    if (!me.side) { shake(me); return; }
    me.ready = !me.ready;
  } else if (!me.ready) {
    const to = clamp(me.side + (what === 'left' ? -1 : 1), -1, 1) as Side, other = players.find(p => p !== me && p.side === to);
    if (to === me.side) return;
    if (to && other) {
      // One shark, one fish: a taken side is a swap, unless whoever is there has settled.
      if (other.ready) { shake(me); return; }
      other.side = -to as Side;
    }
    me.side = to;
  }
  lay();
  if (players.length === 2 && players.every(p => p.ready)) start();
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
const unit = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u'));
function shake({ el }: Player): void {
  if (!still.matches) el.animate({ translate: [0, -2, 2, -1, 0].map(n => `${n * unit()}px`) }, { duration: 240, easing: 'steps(5)' });
}

/** Puts every token where it belongs. Those that were elsewhere swim over. */
function lay(): void {
  const docks = document.querySelectorAll('.dock'), lanes = $('.lanes'), before = new Map(players.map(p => [p, p.el.isConnected ? p.el.getBoundingClientRect() : null]));
  for (const p of players) {
    p.el.dataset.side = String(p.side);
    p.el.classList.toggle('ready', p.ready);
    const go = p.el.querySelector('.go')!;
    go.replaceChildren(p.ready ? tick() : goOn(p.device));
    go.classList.toggle('nudge', !p.ready);
    const home = p.side < 0 ? docks[0] : p.side > 0 ? docks[1] : lanes;
    if (p.el.parentElement !== home) home.append(p.el);
  }
  waiting();
  for (const [{ el }, was] of before) {
    const now = el.getBoundingClientRect(), u = unit();
    if (!was || still.matches || Math.hypot(was.x - now.x, was.y - now.y) < 1) continue;
    const dx = Math.round((was.x - now.x) / u) * u, dy = Math.round((was.y - now.y) / u) * u;
    el.animate({ translate: [`${dx}px ${dy}px`, '0 0'] }, { duration: 220, easing: 'cubic-bezier(.2, .8, .3, 1)' });
  }
}

/** Shows what could still join. A browser tells of a controller only once a button on it is pressed, so one always waits. */
function waiting(): void {
  const list = players.length === 2 ? [] : [LEFT, RIGHT, ...pads.values()].filter(d => !players.some(p => p.device.id === d.id));
  if (players.length < 2 && !list.some(d => d.kind === 'pad')) list.push({ id: 'none', kind: 'pad', brand: 'xbox' });
  $('#waiting').replaceChildren(...list.map(d => {
    const li = document.createElement('li');
    li.append(picture(d), span('nudge', goOn(d)));
    if (d.id !== 'none') li.onclick = () => act(d, 'go');
    return li;
  }));
}

/* ------------------------------------------------------------------ what they press */

const KEYS: Readonly<Record<string, readonly [Device, Act]>> = {
  KeyA: [LEFT, 'left'], KeyD: [LEFT, 'right'], Space: [LEFT, 'go'],
  ArrowLeft: [RIGHT, 'left'], ArrowRight: [RIGHT, 'right'], Enter: [RIGHT, 'go'], Backspace: [RIGHT, 'back'],
};
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  // Both halves share Escape: it undoes for whoever came last.
  const by = e.code === 'Escape' ? ([players.filter(p => p.device.kind !== 'pad').at(-1)?.device ?? LEFT, 'back'] as const) : KEYS[e.code];
  if (!by) return;
  e.preventDefault();
  act(...by);
});
pressPrompts();

const held = new Map<string, Set<Act>>();
function poll(): void {
  for (const p of navigator.getGamepads?.() ?? []) {
    if (!p?.connected || p.mapping !== 'standard') continue;
    const id = `pad${p.index}`;
    if (!pads.has(id)) { pads.set(id, { id, kind: 'pad', brand: brandOf(p.id) }); lay(); }
    const down = new Set<Act>(), was = held.get(id) ?? new Set();
    if (p.axes[0] < -.5 || p.buttons[14]?.pressed) down.add('left');
    if (p.axes[0] > .5 || p.buttons[15]?.pressed) down.add('right');
    if (p.buttons[0]?.pressed || p.buttons[9]?.pressed) down.add('go');
    if (p.buttons[1]?.pressed) down.add('back');
    held.set(id, down);
    for (const a of down) if (!was.has(a)) act(pads.get(id)!, a);
  }
}
addEventListener('gamepaddisconnected', e => {
  const id = `pad${e.gamepad.index}`;
  players.filter(p => p.device.id === id).forEach(p => p.el.remove());
  players = players.filter(p => p.device.id !== id);
  pads.delete(id); held.delete(id); lay();
});
for (const b of document.querySelectorAll<HTMLElement>('[data-pretend]')) {
  const brand = b.dataset.pretend as Brand;
  b.append(controller(brand));
  b.onclick = () => { pads.set(brand, { id: brand, kind: 'pad', brand }); lay(); b.blur(); };
}

/* ------------------------------------------------------------------ the sea behind it */

const wanted = Number(new URLSearchParams(location.search).get('hour') ?? 13), env = envAt(Number.isFinite(wanted) ? wanted : 13);
/** The middle of the view: deep water to the left of it, the reef to the right. */
const HERE = { x: 1218, y: 1262 };
const screen = new Screen($<HTMLCanvasElement>('#sea')), jaw = new Jaw($<HTMLCanvasElement>('#jaw')), shoals = new Shoals();
shoals.reseed(31);
let view: Painter, ratio = 1;
function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr), scale = Math.max(1, Math.round(Math.sqrt(w * h / (440 * 248))));
  ratio = dpr / scale;
  document.documentElement.style.setProperty('--u', `${1 / ratio}px`);
  jaw.fit(Math.ceil(w / scale), Math.ceil(h / scale), 1 / ratio);
  view = screen.fit(w, h, dpr, scale);
}
document.documentElement.classList.toggle('night', env.night > .5);
$<HTMLElement>('#jaw').hidden = true;
$<HTMLElement>('#jaw').style.display = 'none';

// The game's own hammerhead (shark.ts), copied since it is not shared there, and drawn larger: it is worked out a pixel at a time.
const HALF = 29, SQUASH = .86, BACK = [ink('#0c1424'), ink('#1c2a3a'), ink('#30434e'), ink('#5c7478')], EDGE = ink('#b4cbbd'), EYE = ink('#e8f2d8');
const girth = (u: number) => (u > .34 ? 7.4 - (u - .34) * 5.4 : 7.4 - 5.6 * smooth(clamp((.34 - u) / 1.2)));
function hammerhead(a: number, c: number, sun: number): Color {
  const u = a / HALF, side = Math.abs(c), back = side * .2, front = HALF - side * .3 + Math.sin(side * .95) * .7;
  if (side < 13.4 && a < front && a > HALF - 7.6 - back * .5) {
    if (side > 10.6 && side < 12.4 && a > front - 3.4 && a < front - 1.2) return EYE;
    return a > front - 1.5 ? BACK[3] : c * sun > 1 ? BACK[2] : BACK[1];
  }
  const g = girth(u);
  if (u > -.98 && u < .84 && side <= g) {
    const fin = (u < .26 && u > -.06) || (u < -.5 && u > -.62);
    if (fin && c * sun > -.6 && c * sun <= .8) return EDGE;
    if (fin && c * sun <= -.6 && c * sun > -2.2) return BACK[0];
    const lit = c * sun / Math.max(2, g);
    if (u > .42 && u < .6 && side > g - 2.6 && side < g - .6 && Math.floor(a) % 2 === 0) return BACK[0];
    return lit > .45 ? BACK[2] : lit < -.5 ? BACK[0] : BACK[1];
  }
  for (const [root, reach, wide] of [[.3 * HALF, 14, 6.4], [-.44 * HALF, 5.5, 3.4]] as const) {
    const out = side - girth(root / HALF) * .8;
    if (out <= 0 || out >= reach) continue;
    const w = out / reach, off = a - (root - out * .66), half = wide * (1 - w * .82) / 2;
    if (Math.abs(off) < half) return w > .82 ? EDGE : off > half - 1.3 ? BACK[3] : c * sun > 0 ? BACK[2] : BACK[1];
  }
  const last = (-.98 * HALF - a) / 12;
  return last >= 0 && last < 1 && side < 1.7 + Math.sin(last * 3.1) * 1.3 - last ? (c * sun > .4 ? BACK[3] : BACK[1]) : 0;
}
/** How much of a colour the water takes from one that nobody has picked. */
const sunk = (c: Color, by: number): Color => [0, 8, 16].reduce((out, s) => out | Math.round(lerp(c >> s & 255, P.sea[6] >> s & 255, by)) << s, c & 0xff000000) >>> 0;
function drawShark(v: Painter, x0: number, y0: number, h: number, beat: number, deep: number, size: number, by: number): void {
  const R = Math.ceil((HALF + 14) * size), cos = Math.cos(h), sin = Math.sin(h), sun = sin * .55 - cos * .83 > 0 ? 1 : -1;
  v.fishShade(x0, y0, h, HALF * 2.2 * size, 26 * size, 40);
  const put = (dx: number, dy: number, c: Color) => v.under(x0 + dx, y0 + dy, c, Math.round(deep));
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const py = y / SQUASH, a = (x * cos + py * sin) / size;
    if (a > HALF + 1 || a < -HALF - 12) continue;
    const u = a / HALF, w = clamp((.55 - u) / 1.9), c = (-x * sin + py * cos) / size - Math.sin(beat + u * 2.5) * w * w * 9;
    const color = hammerhead(a, c, sun);
    if (color) put(x, y, sunk(color, by));
  }
}
const base = species.find(s => s.id === 'dropoff-2')!;
const orange = aboveOf({ ...base, genome: { ...base.genome, family: 'classic', pattern: 'bands', patternCount: 3,
  colors: { base: hsl(23, 98, 58), fin: hsl(9, 94, 55), belly: hsl(45, 98, 82), pattern: hsl(46, 90, 93), eye: hsl(224, 52, 16) } } }, 64);

/** The two of them, each `up` from the deep (0) to the light (1) as somebody takes it, and `off` ahead once they are ready. */
const beasts = ([-1, 1] as const).map(side => ({ side, up: 0, off: 0, beat: 0 }));
let t = 0;
function draw(dt: number): void {
  const cx = Math.round(HERE.x - view.w / 2), cy = Math.round(HERE.y - view.h / 2), stages = document.querySelectorAll('.stage');
  shoals.tick(dt, t, HERE.x, HERE.y, view.w, view.h, env.night > .5, undefined);
  for (const b of beasts) {
    const p = players.find(p => p.side === b.side);
    b.up = lerp(b.up, p ? 1 : 0, 1 - Math.exp(-dt * 5));
    b.off = lerp(b.off, p?.ready ? 1 : 0, 1 - Math.exp(-dt * 7));
    b.beat += dt * (1.6 + b.up * 2.4 + b.off * 5) * (b.side < 0 ? 1 : 1.7);
  }
  view.paint({
    x: cx, y: cy, t, env, glows: [],
    under(v) {
      shoals.draw(v);
      bubbles(v, t, false);
      beasts.forEach((b, i) => {
        const r = stages[i].getBoundingClientRect(), x = cx + (r.x + r.width / 2) * ratio + b.off * 9 + Math.sin(t * .7 + i * 2) * 2, y = cy + (r.y + r.height * .56) * ratio + Math.sin(t * .9 + i) * 2;
        const deep = lerp(b.side < 0 ? 85 : 60, 5, b.up);
        if (b.side < 0) drawShark(v, x, y, -.16 + b.off * .1, b.beat, deep, 1.55, .5 * (1 - b.up));
        else {
          const heading = -.22;
          v.fishShade(x, y, heading, orange.len, orange.wide, 12);
          const put = (dx: number, dy: number, c: Color) => v.under(x + dx, y + dy, c, Math.round(deep));
          drawAbove(orange, heading, b.beat, 0, (dx, dy, c) => put(dx, dy, sunk(shining(c, env.dark * .55 * b.up), .62 * (1 - b.up))), 0, .4 + b.up * .3 + b.off * .5);
          if (b.up > .5) v.halo(x, y, { rgb: [1, .6, .24], r: 40, k: .7 * b.up });
        }
      });
    },
    surface(v) { bubbles(v, t, true); },
    over() {},
  });
}

/* ------------------------------------------------------------------ off they go */

/** The jaws shut on the screen. The round would open behind them; the mock-up starts over. */
let since = 0;
function start(): void { biting = true; since = 0; }
function bite(dt: number): void {
  const el = $<HTMLElement>('#jaw');
  since += dt;
  if (since > .5 && el.style.display) { el.style.display = ''; jaw.bite(); }
  if (since > .5) jaw.tick(dt);
  if (since > .9 && players.length) { for (const p of players) p.el.remove(); players = []; lay(); }
  if (since > 1.9) { el.style.display = 'none'; biting = false; }
}

resize();
addEventListener('resize', resize);
lay();
let last = performance.now();
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.08, (now - last) / 1000);
  last = now; t += dt;
  poll();
  if (biting) bite(dt);
  draw(dt);
});
