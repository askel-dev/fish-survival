import { Input } from '../src/input';
import { ink, type Color } from '../src/kit';
import { P } from '../src/palette';
import { DASH_COST } from '../src/player';
import { picture } from '../src/prompts';

/*
 * The real game for one (src/main.ts), steered by a thumb stick. The stick comes up wherever a thumb lands, trails after
 * a thumb that goes too far, and leaves with it. Until each has been used, a drawn thumb shows how.
 *
 *   ?hour=22   after dark
 *
 * A mouse counts as a thumb here, and Space still dashes, so one hand can try it on a computer.
 */

/** In the page's pixels, since thumbs don't grow with the art: how far a full push is, and the size of the dash button. */
const REACH = 42, BUTTON = 36;
/** The part of a full push that does nothing, so a thumb at rest is at rest. */
const DEAD = .12;
/** Seconds of steering, and of swimming before the dash is shown. */
const LEARNT = .8, SETTLED = 2.5;

const LINE = P.sea[8], GOLD = ink('#ffbe70');
const DAY = { rim: P.foam[2], fill: P.sea[2], pale: P.foam[1] }, NIGHT = { rim: P.sea[0], fill: P.sea[4], pale: P.sea[1] };
const see = (c: Color, a: number): Color => ((c & 0xffffff) | Math.round(a * 255) << 24) >>> 0;
/** The size of an art pixel on the page. */
const unit = () => parseFloat(document.documentElement.style.getPropertyValue('--u')) || 2;
const isNight = () => document.documentElement.classList.contains('night');

/** The ring, the bubble under the thumb at (kx, ky) from its middle, and a gold arc on the side it is pushed to. */
function drawStick(R: number, kx: number, ky: number, push: number): HTMLCanvasElement {
  const { rim, fill } = isNight() ? NIGHT : DAY, K = Math.round(R * .46), half = R + K + 2, way = Math.atan2(ky, kx);
  return picture(half * 2 + 1, half * 2 + 1, '', (x, y) => {
    const i = x - half, j = y - half, d = Math.hypot(i, j), k = Math.hypot(i - kx, j - ky);
    if (k <= K + .3) {
      if (k > K - .7) return LINE;
      const u = i - kx, v = j - ky;
      if (k > K - 1.8 || (Math.hypot(u + K * .36, v + K * .36) < K * .2)) return rim;
      return see(fill, .92);
    }
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(j, i) - way), Math.cos(Math.atan2(j, i) - way)));
    const lit = push > 0 && off < .5 + push * .4, thick = lit ? 1.5 : .5;
    if (Math.abs(d - R) <= thick) return lit ? GOLD : see(rim, .85);
    if (Math.abs(d - R) <= thick + 1) return see(LINE, .8);
    return d < R ? see(LINE, .28) : 0;
  });
}

/** A fish at full tilt, streaks behind it. */
const FISH = [
  '.............oo......',
  '............ooo......',
  's.ssss.o...ooooooo...',
  '.......oo.oogggggoo..',
  '.......ooooogwooookoo',
  'ssssss.oooooowoooooo.',
  '.......oo.ooowooowww.',
  '..ssss.o...ooooooo...',
  '............ooo......',
];
function drawDash(R: number, down: boolean, spent: boolean): HTMLCanvasElement {
  const { rim, fill } = isNight() ? NIGHT : DAY, sink = down ? 2 : 0, size = R * 2 + 1;
  const ink_: Readonly<Record<string, Color>> = { o: ink('#ff7237'), g: ink('#ffbf52'), w: ink('#fff3cd'), k: LINE, s: rim };
  const fx = R - 10, fy = R - 4;
  return picture(size, size + 3, '', (x, y) => {
    const d = Math.hypot(x - R, y - sink - R);
    if (d <= R - 1) {
      const at = FISH[y - sink - fy]?.[x - fx] ?? '.';
      if (at !== '.') return spent ? see(at === 'k' ? LINE : P.sea[1], .55) : ink_[at];
      // The dark line every letter and fish has round it.
      for (const [i, n] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (/[ogwk]/.test(FISH[y - sink - fy + n]?.[x - fx + i] ?? '')) return see(LINE, spent ? .3 : 1);
      if (d > R - 2.2) return spent ? see(rim, .5) : rim;
      return see(spent ? LINE : down ? P.sea[5] : fill, spent ? .45 : .82);
    }
    if (d <= R) return LINE;
    const side = Math.min(...[1, 2, 3].filter(n => n <= 3 - sink).map(n => Math.hypot(x - R, y - sink - n - R)));
    return side <= R ? LINE : 0;
  });
}

/** A thumb come up from below, its tip at the picture's (tip, tip): the left one leans right. */
const THUMB = (() => {
  const make = (lean: 1 | -1) => {
    const W = 64, H = 84, tip = lean > 0 ? W - 12 : 11, top = 11;
    const inside = (x: number, y: number) => {
      const bx = tip - lean * 42, by = top + 80, t = Math.max(0, Math.min(1, ((x - tip) * (bx - tip) + (y - top) * (by - top)) / ((bx - tip) ** 2 + (by - top) ** 2)));
      return Math.hypot(x - tip - (bx - tip) * t, y - top - (by - top) * t) - 8.5 - t * 2.5;
    };
    const el = picture(W, H, '', (x, y) => {
      const d = inside(x, y);
      if (d > .5) return 0;
      if (d > -.7) return LINE;
      // The nail, turned the way the thumb leans.
      const u = (x - tip) * .89 + (y - top) * .46 * lean, v = -(x - tip) * .46 * lean + (y - top) * .89;
      const nail = Math.hypot(u / 4.6, (v + 1.5) / 5.6);
      if (nail < 1) return nail > .74 ? P.cream[2] : P.cream[4];
      return inside(x + lean * 3, y + 1) > -.7 || d > -2.6 && (x - tip) * lean > 0 ? P.cream[2] : P.cream[3];
    });
    return { el, tip, top };
  };
  return { left: make(1), right: make(-1) };
})();

class Stick {
  /** Where it stands and where the thumb is, on the page. */
  private base = { x: 0, y: 0 };
  private thumb = { x: 0, y: 0 };
  private id: number | null = null;
  /** Seconds it has been steered with. */
  private used = 0;
  private shown = '';
  get held(): boolean { return this.id !== null; }
  get learnt(): boolean { return this.used > LEARNT; }

  constructor(private readonly root: HTMLElement, sea: HTMLElement) {
    sea.addEventListener('pointerdown', e => {
      if (this.held || e.button !== 0) return;
      sea.setPointerCapture(e.pointerId);
      this.id = e.pointerId;
      this.base = { x: e.clientX, y: e.clientY };
      this.thumb = { ...this.base };
    });
    sea.addEventListener('pointermove', e => {
      if (e.pointerId !== this.id) return;
      this.thumb = { x: e.clientX, y: e.clientY };
      // Past its reach the stick comes along, so turning back answers at once.
      const x = this.thumb.x - this.base.x, y = this.thumb.y - this.base.y, over = Math.hypot(x, y) - REACH;
      if (over > 0) { const k = over / (over + REACH); this.base.x += x * k; this.base.y += y * k; }
    });
    for (const type of ['lostpointercapture', 'pointerup', 'pointercancel'] as const) sea.addEventListener(type, e => { if (e.pointerId === this.id) this.drop(); });
  }

  drop(): void { this.id = null; }

  /** The push, each way from -1 to 1. */
  read(): { x: number; y: number } {
    if (!this.held) return { x: 0, y: 0 };
    const x = (this.thumb.x - this.base.x) / REACH, y = (this.thumb.y - this.base.y) / REACH, d = Math.hypot(x, y);
    if (d <= DEAD) return { x: 0, y: 0 };
    const k = (d - DEAD) / (1 - DEAD) / d;
    return { x: x * k, y: y * k };
  }

  tick(dt: number, now: number, playing: boolean): void {
    const u = unit(), R = Math.round(REACH / u), push = this.read(), far = Math.hypot(push.x, push.y);
    if (this.held && far > .3) this.used += dt;
    const teaching = playing && !this.held && !this.learnt;
    if (!playing || (!this.held && !teaching)) { if (this.shown) { this.shown = ''; this.root.replaceChildren(); } return; }
    let { x, y } = this.base, kx = this.thumb.x - x, ky = this.thumb.y - y, hard = far;
    if (teaching) {
      const show = demo(now);
      x = Math.max(R * u * 1.75, 78); y = innerHeight - Math.max(R * u * 1.6, 72);
      kx = show.x * REACH; ky = show.y * REACH; hard = Math.hypot(show.x, show.y);
    }
    // By whole art pixels, as everything here moves.
    const i = Math.round(kx / u), j = Math.round(ky / u), as = [R, i, j, Math.round(hard * 10), isNight(), teaching].join();
    if (as !== this.shown) {
      this.shown = as;
      const el = drawStick(R, i, j, hard > .05 ? hard : 0), half = (el.width - 1) / 2;
      el.style.translate = `${-half * u}px ${-half * u}px`;
      this.root.replaceChildren(el);
      if (teaching) { place(THUMB.left, i, j, u); this.root.append(THUMB.left.el); }
    }
    this.root.style.transform = `translate(${Math.round(x / u) * u}px, ${Math.round(y / u) * u}px)`;
  }
}

function place(t: { el: HTMLElement; tip: number; top: number }, i: number, j: number, u: number): void {
  t.el.style.translate = `${(i - t.tip) * u}px ${(j - t.top) * u}px`;
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** What the drawn thumb does: rests, pushes to one side, sweeps round, lets go. */
function demo(now: number): { x: number; y: number } {
  if (still.matches) return { x: .9, y: 0 };
  const t = now / 1000 % 3.2, ease = (a: number, b: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const far = ease(.4, .75) - ease(2.6, 2.9), way = ease(1.1, 2.1) * -Math.PI * .75;
  return { x: Math.cos(way) * far, y: Math.sin(way) * far };
}

function desk(): void {
  const phone = document.createElement('iframe'), turn = document.createElement('button');
  phone.className = 'phone'; phone.title = 'Phone'; phone.src = location.href;
  let [w, h] = [844, 390];
  const fit = () => { phone.width = String(w); phone.height = String(h); const k = Math.min(1, (innerWidth - 40) / (w + 24), (innerHeight - 110) / (h + 24)); phone.style.zoom = String(k); };
  turn.className = 'turn'; turn.ariaLabel = 'Turn the phone';
  turn.innerHTML = '<svg viewBox="0 0 22 22" fill="#fbfff4" shape-rendering="crispEdges"><path d="M4 9h7v1H4zM3 10h1v9H3zM11 10h1v9h-1zM4 19h7v1H4zM12 4h4v1h-4zM16 5h1v1h-1zM17 6h1v5h-1zM15 9h1v1h-1zM19 9h1v1h-1zM16 10h3v1h-3zM17 11h1v1h-1z"/></svg>';
  turn.onclick = () => { [w, h] = [h, w]; fit(); };
  addEventListener('resize', fit);
  fit();
  document.body.append(phone, turn);
}

async function play(): Promise<void> {
  const sea = document.querySelector<HTMLElement>('#sea')!, dash = document.querySelector<HTMLElement>('#dash')!;
  const stick = new Stick(document.querySelector('#stick')!, sea);
  const { steering, poll, clear } = Input.prototype;
  Input.prototype.steering = function (towards) {
    const own = steering.call(this, towards);
    // The game takes a finger on the sea for a place to swim to; the stick stands in for that.
    return stick.held ? { ...stick.read(), fast: own.fast } : own;
  };
  Input.prototype.poll = function () { poll.call(this); this.device = 'touch'; };
  Input.prototype.clear = function () { clear.call(this); stick.drop(); };
  await import('../src/main');

  let down = false, dashed = false, swum = 0, shown = '', last = performance.now();
  dash.addEventListener('pointerdown', () => { down = dashed = true; });
  dash.addEventListener('lostpointercapture', () => { down = false; });
  const meter = document.querySelector('#stamina')!, menus = document.querySelectorAll<HTMLElement>('.veil');
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.08, (now - last) / 1000), playing = [...menus].every(m => m.hidden);
    last = now;
    stick.tick(dt, now, playing);
    if (playing && stick.learnt) swum += dt;
    const u = unit(), R = Math.max(13, Math.round(BUTTON / u)), teaching = playing && !dashed && swum > SETTLED;
    // The drawn thumb taps: down for a third of each beat.
    const tap = teaching && !still.matches && now % 1100 < 360, spent = !down && Number(meter.getAttribute('aria-valuenow') ?? 100) < DASH_COST;
    const as = [u, R, down || tap, spent, teaching, isNight(), playing].join();
    if (as === shown) return;
    shown = as;
    const el = drawDash(R, down || tap, spent);
    dash.style.width = `${el.width * u}px`; dash.style.height = `${el.height * u}px`;
    dash.style.visibility = playing ? '' : 'hidden';
    dash.replaceChildren(el);
    if (teaching) { place(THUMB.right, R + 2, R + (tap ? 4 : 10), u); dash.append(THUMB.right.el); }
  });
}

if (document.documentElement.classList.contains('desk')) desk(); else void play();
