import { staged } from './art-pose';
import { ART, LOOP, type Art, type ArtName, type Shoot } from './art-scenes';

/*
 * The key art, moving. The number keys and the arrows go through the pieces; `?pick=flowers` opens one and `?at=0` holds it
 * still. `node tools/art.mjs <folder>` makes pictures of them.
 */
const names = Object.keys(ART) as ArtName[], asked = new URLSearchParams(location.search), nav = document.querySelector('nav')!;
const canvas = document.querySelector<HTMLCanvasElement>('#art')!, g = canvas.getContext('2d')!, own = document.createElement('canvas');
const held = asked.has('at') ? +asked.get('at')! : null, calm = matchMedia('(prefers-reduced-motion: reduce)');
let pick = Math.max(0, names.indexOf(asked.get('pick') as ArtName)), stale = true;

const buttons = names.map((name, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = ART[name].label; b.onclick = () => choose(i); nav.append(b); return b; });
function choose(i: number): void { pick = (i + names.length) % names.length; stale = true; buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === pick))); }
choose(pick);
addEventListener('resize', () => { stale = true; });
addEventListener('keydown', e => { if (e.key === 'ArrowRight') choose(pick + 1); else if (e.key === 'ArrowLeft') choose(pick - 1); else if (+e.key >= 1 && +e.key <= names.length) choose(+e.key - 1); });

const stage = await staged(own);
requestAnimationFrame(function next(now) {
  requestAnimationFrame(next);
  const art: Art = ART[names[pick]], still = art.calm || calm.matches || held !== null;
  if (still && !stale) return;
  const by = Math.min(innerWidth / art.w, innerHeight / art.h), k = by * devicePixelRatio, t = still ? held ?? art.still : now / 1000 % LOOP;
  if (stale) { canvas.width = Math.round(art.w * k); canvas.height = Math.round(art.h * k); canvas.style.width = `${art.w * by}px`; canvas.style.height = `${art.h * by}px`; }
  stale = false;
  const shoot: Shoot = (view, w, h) => { stage.fit(w * k, h * k); stage.draw({ views: [view], lens: {} }, t); return own; };
  g.setTransform(k, 0, 0, k, 0, 0);
  art.paint(g, shoot, t);
});
