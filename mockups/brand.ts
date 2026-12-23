import { ARENA } from '../src/duel';
import { envAt } from '../src/light';
import type { Painter } from '../src/painter';
import { Screen } from '../src/screen';
import { META, Sheet, drawBrand, type Pick } from './brand-art';

/*
 * Live branding mock-ups over the real WebGL sea: six Steam-ready standalone names + the original "Ulp!" gag,
 * each drawn in the game's own bubble-foam pixel lettering with a bespoke reef animation.
 *
 *   ?pick=bait|fin|outgulp|sun|bolt|reef|ulp   which title to show
 *   ?hour=13|18|22                             day, dusk, or night
 *   ?at=2.6                                    freeze at a specific second
 */

const $ = <T extends Element>(q: string) => document.querySelector<T>(q)!;
const asked = new URLSearchParams(location.search);
const held = asked.has('at') ? Number(asked.get('at')) || 0 : matchMedia('(prefers-reduced-motion: reduce)').matches ? 2.6 : null;
const sea = $<HTMLCanvasElement>('#sea'), top = $<HTMLCanvasElement>('#logo'), screen = new Screen(sea);
let view: Painter, sheet: Sheet, unit = 1;
let pick: Pick = (META.find(m => m.id === asked.get('pick'))?.id) ?? 'bait';
let hour = Number.isFinite(Number(asked.get('hour'))) && asked.has('hour') ? Number(asked.get('hour')) : 13;
let env = envAt(hour), from = performance.now() / 1000;

function show(c: HTMLCanvasElement, s: Sheet, u: number): void {
  if (c.width !== s.w || c.height !== s.h) { c.width = s.w; c.height = s.h; }
  c.style.width = `${s.w * u}px`; c.style.height = `${s.h * u}px`;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(s.px.buffer), s.w, s.h), 0, 0);
}

function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  const scale = Math.max(1, Math.floor(Math.min(w / 320, h / 180)));
  view = screen.fit(w, h, dpr, scale);
  sheet = new Sheet(Math.ceil(w / scale), Math.ceil(h / scale));
  unit = scale / dpr;
  document.documentElement.style.setProperty('--u', `${unit}px`);
}

const pickBtns = META.map(m => {
  const b = document.createElement('button');
  b.textContent = m.label;
  b.title = m.note;
  b.onclick = () => { choose(m.id); b.blur(); };
  $('#picks').append(b);
  return { id: m.id, b };
});

const TIMES = [{ h: 13, label: 'Day' }, { h: 18, label: 'Dusk' }, { h: 22, label: 'Night' }] as const;
const timeBtns = TIMES.map(t => {
  const b = document.createElement('button');
  b.textContent = t.label;
  b.onclick = () => { setHour(t.h); b.blur(); };
  $('#times').append(b);
  return { h: t.h, b };
});

function choose(next: Pick): void {
  pick = next;
  from = performance.now() / 1000;
  for (const { id, b } of pickBtns) b.classList.toggle('on', id === next);
}

function setHour(h: number): void {
  hour = h;
  env = envAt(h);
  document.documentElement.classList.toggle('night', env.night > .5);
  for (const { h: th, b } of timeBtns) b.classList.toggle('on', th === h);
}

addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const n = Number(e.key);
  if (n >= 1 && n <= META.length) choose(META[n - 1].id);
  if (e.key === 'd' || e.key === 'D') setHour(13);
  if (e.key === 's' || e.key === 'S') setHour(18);
  if (e.key === 'n' || e.key === 'N') setHour(22);
});
addEventListener('resize', resize);
resize();
choose(pick);
setHour(hour);

requestAnimationFrame(function frame(ms) {
  requestAnimationFrame(frame);
  const t = held ?? Math.max(0, ms / 1000 - from);
  view.paint({
    x: Math.round((ARENA.x0 + ARENA.x1 - sheet.w) / 2),
    y: Math.round((ARENA.y0 + ARENA.y1 - sheet.h) / 2),
    t: ms / 1000, env, glows: [],
    under() {}, surface() {}, over() {},
  });
  sheet.px.fill(0);
  drawBrand(sheet, pick, t);
  show(top, sheet, unit);
});
