import { mix as blend, pack } from './color';
import { FINAL, LAST, WARNS } from './countdown';
import { TURN } from './duel';
import { clamp } from './grid';
import { ink, rgbOf, type Color } from './kit';
import { P } from './palette';

/*
 * How much of a turn is left, for the page itself: a bar at the top, on which the sun goes down to the moon, and a glow
 * round the edges once little is left. The sun in the water (round.ts) says the same to whoever looks there.
 */

const LINE = P.sea[8], mix = (a: Color, b: Color, t: number): Color => pack(blend(rgbOf(a), rgbOf(b), clamp(t)));
/** What is left of the light, from its bright top to its shade: by day, once it is getting late, and in the last seconds. */
const DAY = [P.gold[5], P.gold[4], P.gold[3], P.gold[2]] as const, LATE = [ink('#ffe0a8'), ink('#ffb066'), ink('#ff8a50'), ink('#d8602e')] as const, LAST_ = [ink('#ffc0a0'), ink('#ff7a5c'), ink('#f5483c'), P.red[1]] as const;
const toneAt = (left: number, i: number): Color => (left > LAST ? mix(LATE[i], DAY[i], (left - WARNS) / 12) : mix(LAST_[i], LATE[i], (left - LAST + 2) / 2));

/* ------------------------------------------------------------------ the bar */

/** How high it is, the row its middle is in, how big the sun and the moon are, and how far the middle of the moon and of a full sun are from its ends. */
export const BAR = 25;
const MID = BAR >> 1, SUN = 6, MOON = 8, END = MID;
/** How wide it is on a page of `w` art pixels. */
export const barWide = (w: number): number => Math.round(clamp(w * .36, 90, 230));
/** Where the sun is on it. */
export const sunOn = (wide: number, left: number): number => Math.round(END + (wide - 1 - END * 2) * clamp(left / TURN));

/** A pixel of it. `beat`: the sun is swollen and the frame lights up. `turn`: which way the points round the sun are turned, 0 or 1. */
export function barAt(x: number, y: number, wide: number, left: number, beat = false, turn = 0): Color {
  const sun = sunOn(wide, left), j = y - MID, i = x - sun, d = Math.hypot(i, j), r = SUN + +beat;
  if (left > 0 && d < r + 5) {
    if (d < r + .4) return toneAt(left, i + j * 1.4 < -r * .9 ? 0 : i + j * 1.4 < r * .35 ? 1 : i + j * 1.4 < r * 1.1 ? 2 : 3);
    // Eight points round it, which turn by half of one, with a dark line round them all.
    const point = r + 1 + 2.6 * Math.max(0, Math.cos(Math.atan2(j, i) * 8 + turn * Math.PI));
    if (d < point) return toneAt(left, 3);
    if (d < point + 1.3) return LINE;
  }
  // The moon waits at the end of it, a crescent.
  const m = x - END, far = Math.hypot(m, j);
  if (far < MOON + .4) return Math.hypot(m - 3, j + 2) < MOON - .8 ? P.sea[7] : m + j < -6 ? P.birch[4] : P.birch[3];
  if (far < MOON + 1.5) return LINE;
  // A pill between the two: a dark line, a pale frame, and what is in it.
  const out = Math.hypot(Math.max(0, END - x, x - (wide - 1 - END)), j);
  if (out > 6.4) return 0;
  if (out > 5.4) return LINE;
  if (out > 4.4) return beat ? P.foam[2] : left <= LAST ? toneAt(left, 1) : j < 0 ? P.foam[1] : P.foam[0];
  if (x <= sun && left > 0) return toneAt(left, j < -3 ? 0 : j < 0 ? 1 : j < 3 ? 2 : 3);
  // Where it has been is dark water, and the last seconds of it are red from the start.
  return x < sunOn(wide, LAST) ? (j < -3 ? P.red[0] : mix(P.red[0], P.red[1], .5)) : j < -3 ? P.sea[8] : P.sea[7];
}

/** The bar on the page. */
export class Bar {
  readonly el = document.createElement('canvas');
  private readonly on = this.el.getContext('2d')!;
  private image = this.on.createImageData(1, 1);
  private drawn = '';
  constructor() {
    this.el.className = 'bar';
    this.el.role = 'meter'; this.el.ariaLabel = 'Time left'; this.el.ariaValueMin = '0'; this.el.ariaValueMax = String(TURN);
    this.el.hidden = true;
  }
  /** On a page of `w` art pixels, `u` of the page's to each. */
  fit(w: number, u: number): void {
    const wide = barWide(w);
    this.el.width = wide; this.el.height = BAR;
    this.el.style.width = `${wide * u}px`; this.el.style.height = `${BAR * u}px`;
    this.image = this.on.createImageData(wide, BAR);
    this.drawn = '';
  }
  /** `beat`: how much of the last one is still to be seen, 0 to 1. `t` turns the points round the sun, if anything may move. */
  draw(left: number, beat: number, t: number): void {
    const { width: wide } = this.el, up = beat > .45, turn = Math.floor(t * (left <= LAST ? 4 : 1.5)) & 1, key = `${sunOn(wide, left)} ${left > 0 ? Math.ceil(left * 2) : 0} ${up} ${turn}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const px = new Uint32Array(this.image.data.buffer);
    for (let y = 0; y < BAR; y++) for (let x = 0; x < wide; x++) px[y * wide + x] = barAt(x, y, wide, left, up, turn);
    this.on.putImageData(this.image, 0, 0);
    this.el.ariaValueNow = String(Math.ceil(left));
  }
}

/* ------------------------------------------------------------------ the glow */

/** Art pixels it reaches in from the edge, and how round its corners are. */
const REACH = 46, ROUND = 70, STEPS = 7;
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** How strong it is at a pixel of a page `w` by `h`, 0 to 1, in a few steps with a dither between two. The middle, where they swim, is clear. */
export function edgeAt(x: number, y: number, w: number, h: number): number {
  const reach = Math.min(REACH, Math.min(w, h) * .2), qx = Math.abs(x + .5 - w / 2) - w / 2 + ROUND, qy = Math.abs(y + .5 - h / 2) - h / 2 + ROUND;
  const inside = ROUND - Math.min(Math.max(qx, qy), 0) - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)), k = clamp(1 - inside / reach);
  return Math.min(STEPS, Math.floor(k ** 1.8 * STEPS + (DITHER[(y & 3) * 4 + (x & 3)] + .5) / 16)) / STEPS;
}
const AMBER = ink('#ffb347'), EMBER = ink('#ff7038'), FIRE = ink('#ff3b2e');

/** The glow over the page. Its shape is drawn once for a page, and only its colour and how much of it shows change after that. */
export class Edge {
  readonly el = document.createElement('canvas');
  private readonly on = this.el.getContext('2d')!;
  private tint = ''; private by = -1;
  constructor() { this.el.className = 'edge'; this.el.ariaHidden = 'true'; }
  fit(w: number, h: number, u: number): void {
    const { el, on } = this;
    if (el.width !== w || el.height !== h) {
      el.width = w; el.height = h;
      const image = on.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) image.data[(y * w + x) * 4 + 3] = edgeAt(x, y, w, h) * 165;
      on.putImageData(image, 0, 0);
      this.tint = '';
    }
    el.style.width = `${w * u}px`; el.style.height = `${h * u}px`;
  }
  /** `by` of it, 0 to 1, in the colour for `left` seconds. */
  draw(by: number, left: number): void {
    const dim = Math.round(by * 48) / 48;
    if (dim !== this.by) { this.by = dim; this.el.style.opacity = String(dim); }
    if (!dim) return;
    const at = Math.round(left * 2) / 2, [r, g, b] = rgbOf(at > LAST ? mix(EMBER, AMBER, (at - LAST) / LAST) : mix(FIRE, EMBER, (at - FINAL) / (LAST - FINAL))), tint = `rgb(${r}, ${g}, ${b})`;
    if (tint === this.tint) return;
    this.tint = tint;
    this.on.globalCompositeOperation = 'source-in';
    this.on.fillStyle = tint;
    this.on.fillRect(0, 0, this.el.width, this.el.height);
    this.on.globalCompositeOperation = 'source-over';
  }
}
