import type { FishGenome, Species } from './species';
import type { Color } from './kit';
import { adjust, hsl, toRgb, type HSL } from './hsl';
import { pack } from './color';
import { clamp, hash, noise } from './grid';
import { MAT, plan, type Plan } from './fish-above-plans';
import { tonesOf } from './fish-clay';
import { shining, type Halo } from './glow';
export interface Above {
  /** Nose to the tail's tip, and the widest across, in art pixels. */
  len: number;
  wide: number;
  /** Furthest the animated picture and its refraction can reach from its centre. */
  radius: number;
  plan: Plan;
  /** Packed colours by material × 8, from a glint down to the line under it. */
  tones: Uint32Array;
  seed: number;
  /** How the spine swings: its height at the tail in pixels, how many waves there are along it, how early it starts. */
  swing: number;
  waves: number;
  early: number;
  /** A line of its darkest tone along the foot, on fish big enough to spare the pixels. */
  edged: boolean;
  /** How strongly its skin shows, by its size, and whether that is scales or blotches. */
  grain: number;
  bare: boolean;
  /** One that shines after dark: how much each of what it is made of does (by `MAT`), and the light it throws round it. */
  lights: Lights | null;
}
/** What of it shines (a share a material), the light it throws, and how far ahead of its middle that comes from. */
export interface Lights { by: Readonly<Record<number, number>>; halo: Halo; at: number }


/* ------------------------------------------------------------------ colour */

/** Tones to a colour: 0 a glint, 1 and 2 lit, 3 itself, 4 and 5 in shade, 6 the line under it. A power of two apart, to take apart quickly. */
const TONES = 8, STEP = 3, TONE = TONES - 1, LINE = 6;
const packed = (c: HSL): Color => pack(toRgb(c));
const glowing = (c: Color): Color => ((c & 0xffffff) | (254 << 24)) >>> 0;
const shades = (c: HSL): Color[] => { const t = tonesOf(c, true); return [6, 5, 4, 3, 2, 1, 0, 0].map(i => t[i]); };


function toneTable(g: FishGenome, p: Plan): Uint32Array {
  const c = g.colors, tones = new Uint32Array(MAT.count * TONES);
  const set = (m: number, list: readonly Color[]) => tones.set(list, m * TONES);
  const all = (v: Color): Color[] => Array(TONES).fill(v);
  const back = adjust(c.base, 0, 4, c.base.l > 40 ? -3 : 1);
  set(MAT.base, shades(back));
  set(MAT.mark, shades(c.pattern));
  set(MAT.fin, shades(adjust(c.fin, 0, 0, 2)));
  set(MAT.ridge, shades(adjust(c.fin, 0, 6, c.fin.l > c.base.l ? -4 : -12)));
  set(MAT.belly, shades(c.belly));
  set(MAT.seam, all(packed(adjust(c.base, 0, 4, -20))));
  set(MAT.pale, shades(adjust(c.base, 0, -8, 14)));
  // Eyes are dark on a pale fish and pale on a dark one, so they always look back at you.
  const dark = c.base.l < 40, eye = p.eye ?? (dark ? (c.eye.l > 55 ? c.eye : hsl(48, 60, 84)) : hsl(235, 35, 14));
  set(MAT.eye, all(packed(eye)));
  set(MAT.white, all(packed(hsl(48, 60, 92))));
  set(MAT.black, all(packed(hsl(240, 34, 16))));
  set(MAT.glow, all(glowing(packed(p.glow ?? hsl(g.lureHue ?? 45, 92, 74)))));
  set(MAT.heart, all(glowing(packed(adjust(p.glow ?? hsl(g.lureHue ?? 45, 92, 74), 0, 0, 16)))));
  set(MAT.pink, shades(p.extra ?? hsl(345, 62, 66)));
  if (p.glowMarks) for (let i = 0; i < TONES; i++) tones[MAT.mark * TONES + i] = glowing(tones[MAT.mark * TONES + i]);
  return tones;
}
/* ------------------------------------------------------------------ the fish */

/** The kinds that shine after dark, known or not: a jelly's rim, clover and threads, a lamp on its stalk, a belly, a ring of moons. */
const SHINE: Readonly<Record<string, readonly [by: Lights['by'], halo: Halo]>> = {
  jellyfish: [{ [MAT.pale]: .9, [MAT.belly]: 1, [MAT.mark]: 1, [MAT.fin]: .6, [MAT.base]: .38 }, { rgb: [.72, .5, 1], r: 24, k: .5 }],
  anglerfish: [{ [MAT.glow]: 1, [MAT.heart]: 1 }, { rgb: [.4, 1, .85], r: 30, k: 1.6 }],
  candlejaw: [{ [MAT.glow]: 1, [MAT.heart]: 1 }, { rgb: [1, .62, .22], r: 30, k: 1.6 }],
  glowbelly: [{ [MAT.mark]: 1, [MAT.belly]: .6 }, { rgb: [.6, 1, .5], r: 14, k: .3 }],
  moonfish: [{ [MAT.mark]: 1 }, { rgb: [.66, .8, 1], r: 26, k: .4 }],
};

const SWINGS: Readonly<Record<string, readonly [number, number, number]>> = {
  // [height at the tail as a share of the length, waves along the body, how early the wave starts (1 even, 2 late)]
  glide: [.085, .62, 1.7], stiff: [.05, .5, 2.4], paddle: [.05, .5, 2.2], drift: [.075, .7, 1.5],
  eel: [.085, 1.35, .7], silk: [.075, 1.9, .55], hover: [.03, .5, 2.2], pulse: [0, .8, 1], flap: [0, .6, 1], scuttle: [0, 1, 1], jet: [0, .8, 1], still: [0, 1, 1],
};

export function aboveOf({ genome: g }: Species, len: number): Above {
  const p = plan(g, Math.max(6, len));
  const shine = SHINE[g.variant ?? ''], [amp, waves, early] = SWINGS[p.swing ?? g.manner] ?? SWINGS.glide;
  const swing = amp ? Math.max(.85, amp * p.len) : 0;
  // Bound the same spine as drawAbove, at full bend and stroke. Include trailing lines,
  // the outline and refraction, capped by the painter's scratch buffer.
  const end = Math.max(p.fore, p.trail) + 1;
  const turn = .17 * p.len * (1 + 2 * end / p.len) ** 2;
  const reach = 1.8 * swing * Math.min(1.4, 1 + end / p.len) ** early + turn;
  const radius = Math.min(HALF + 2, Math.ceil(Math.hypot(p.len / 2 + p.fore, p.half + reach)) + p.trail + 6);
  return {
    radius, len: p.len, wide: p.wide, plan: p, tones: toneTable(g, p), seed: g.seed, lights: shine ? { by: shine[0], halo: shine[1], at: p.len / 2 - (p.dots.find(d => d.mat === MAT.glow)?.x ?? p.len * .2) } : null,
    swing, waves, early, edged: p.len >= 15,
    grain: clamp((p.len - 13) / 9) * (p.wide > 5 ? 1 : .5), bare: /^(axolotl|cave|reef-shark|sailfish|upside|eel|zipper|anglerfish|candlejaw)/.test(g.variant ?? '') || g.family === 'long' || g.family === 'ribbon' || (g.plan !== undefined && g.plan !== 'fish'),
  };
}

/* ------------------------------------------------------------------ drawing */

/** The scratch the fish is laid out on before it is handed over: its material and tone, and how far along it lies. */
const S = 112, HALF = S >> 1;
const cell = new Uint8Array(S * S);
/** The spine under the fish: how far off its straight line it is, and how steep, at each half pixel along it. */
const FORE = 24, SPINE = (FORE + 120) * 2;
const off = new Float32Array(SPINE), lean = new Float32Array(SPINE);
const LX = -.55, LY = -.835;

export function drawAbove(
  a: Above, heading: number, phase: number, bend: number, put: (dx: number, dy: number, c: Color) => void, dark = 0, stroke = 1,
): void {
  const { plan: p, len } = a, mid = len / 2;
  if (p.upright) {
    // It never lies over: it faces left or right and leans a little up or down the page.
    const tilt = clamp(Math.sin(heading), -1, 1) * (p.tilt ?? 0);
    heading = Math.cos(heading) < 0 ? Math.PI - tilt : tilt;
    bend = 0;
  }
  const cos = Math.cos(heading), sin = Math.sin(heading);
  // An animal with a right way up (the seahorse, the crab) keeps it: mirrored, not turned over.
  const way = p.upright && cos < 0 ? -1 : 1;
  const beat = ((phase / (Math.PI * 2)) % 1 + 1) % 1, f = p.frames[Math.min(p.frames.length - 1, Math.floor(beat * p.frames.length))];
  const { q: Q, tw, th, fore, half } = p, { mat, side, end } = f;

  /* The spine: the wave that runs down it, and the curve of a turn. */
  const from = Math.max(0, (FORE - fore) * 2 - 2), to = Math.min(SPINE - 1, (FORE + len + p.trail) * 2 + 2);
  const k = a.waves * Math.PI * 2 / len, curve = clamp(bend, -1, 1) * len * .17 * way;
  let reach = 0;
  for (let i = from; i <= to; i++) {
    const x = i / 2 - FORE, d = clamp(x / len, 0, 1.4), m = (x - mid) / mid;
    const c = a.swing * stroke * Math.pow(d, a.early) * Math.sin(phase - k * x) + curve * m * m;
    off[i] = c;
    if (c > reach) reach = c; else if (-c > reach) reach = -c;
  }
  for (let i = from; i <= to; i++) {
    const slope = i > from && i < to ? off[i + 1] - off[i - 1] : 0;
    lean[i] = 1 / Math.sqrt(1 + slope * slope);
  }

  /* The body: every pixel under it asks where it lies on the fish. */
  const wideR = half + reach, fr = mid + fore, bk = mid;
  const xs = Math.abs(sin) * wideR, ys = Math.abs(cos) * wideR;
  const bx = p.lines.length || p.trail ? p.trail : 0;
  const x0 = Math.max(-HALF + 1, Math.floor(Math.min(cos * fr, -cos * bk) - xs) - 1), x1 = Math.min(HALF - 2, Math.ceil(Math.max(cos * fr, -cos * bk) + xs) + 1);
  const y0 = Math.max(-HALF + 1, Math.floor(Math.min(sin * fr, -sin * bk) - ys) - 1), y1 = Math.min(HALF - 2, Math.ceil(Math.max(sin * fr, -sin * bk) + ys) + 1);
  // The room the lines may need as well: cleared, and read back at the end.
  const cx0 = Math.max(-HALF + 1, x0 - bx - 2), cx1 = Math.min(HALF - 2, x1 + bx + 2), cy0 = Math.max(-HALF + 1, y0 - bx - 2), cy1 = Math.min(HALF - 2, y1 + bx + 2);
  for (let y = cy0; y <= cy1 + 1; y++) cell.fill(0, (y + HALF) * S + cx0 + HALF, (y + HALF) * S + cx1 + HALF + 2);

  const { grain, bare } = a, stalk = len * .68, rays = 5 + len * .12;
  const dSide = (-sin * LX + cos * LY) * way * .01, dEnd = (cos * LX + sin * LY) * .01;
  for (let y = y0; y <= y1; y++) {
    let x = mid - (x0 * cos + y * sin), v = (-x0 * sin + y * cos) * way, o = (y + HALF) * S + x0 + HALF;
    const vs = -sin * way;
    for (let dx = x0; dx <= x1; dx++, o++, x -= cos, v += vs) {
      if (x < -fore || x >= len) continue;
      const i = ((x + FORE) * 2) | 0, w = (v - off[i]) * lean[i] + half;
      if (w < 0) continue;
      const ty = (w * Q) | 0;
      if (ty >= th) continue;
      const t = ty * tw + (((x + fore) * Q) | 0), m = mat[t];
      if (!m) continue;
      let l = side[t] * dSide + end[t] * dEnd;
      if (grain) {
        const y = w - half;
        if (m === MAT.fin) {
          // Rays: those of the tail spread from its stalk, those of a side fin lie back along it.
          const q = x > stalk ? (y / Math.max(3, x - stalk + 3)) * rays : (x + Math.abs(y) * .35) * .34;
          l += (q - Math.floor(q) < .36 ? -.3 : .1) * grain;
        } else if (m === MAT.base || m === MAT.mark) {
          if (bare) l += (noise(x * .34 + a.seed % 61, y * .5 + 40) - .5) * .62 * grain;
          else {
            // Scales: rows set half a scale off each other, each with its hind edge in shade.
            const row = Math.floor(y / 2.1 + 40), q = x / 3.1 + (row & 1) * .5, f = q - Math.floor(q);
            l += (f > .66 ? -.24 : f > .33 ? .06 : 0) * grain * (x > len * .22 && m === MAT.base ? 1 : 0) + (hash(Math.floor(q), row) - .5) * .16 * grain;
          }
          // The wet light at its shoulder.
          if (x > len * .16 && x < len * .5 && l > .16 && l < .62) l += .2;
        }
      }
      // A marking keeps its own colour in any light, or it would be lost.
      if (m === MAT.mark) l = l * .55 - .06;
      cell[o] = m * TONES + (l > .74 ? 0 : l > .4 ? 1 : l > .1 ? 2 : l > -.2 ? 3 : l > -.52 ? 4 : 5);

    }
  }

  /* The thin things, under the body or over it. */
  for (const line of p.lines) {
    if (line.beat !== undefined && line.beat !== (Math.floor(beat * 4) & 3)) continue;
    const { pts, mat: m, over } = line;
    let px = 0, py = 0;
    for (let n = 0; n < pts.length; n += 2) {
      const x = pts[n], v = pts[n + 1] + off[clamp((x + FORE) * 2, from, to) | 0] + (line.sway ? Math.sin(phase * line.sway - x * .55 + pts[1]) * line.wag : 0);
      const wx = (mid - x) * cos - v * way * sin, wy = (mid - x) * sin + v * way * cos;
      if (n) {
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(wx - px), Math.abs(wy - py))));
        for (let s = n === 2 ? 0 : 1; s <= steps; s++) {
          const ix = Math.round(px + (wx - px) * s / steps), iy = Math.round(py + (wy - py) * s / steps);
          if (ix < cx0 || ix > cx1 || iy < cy0 || iy > cy1) continue;
          const o = (iy + HALF) * S + ix + HALF;
          if (over || !cell[o]) { cell[o] = m * TONES + 3; }
        }
      }
      px = wx; py = wy;
    }
  }
  /* The dots: eyes, a lure's glow, a tooth. */
  for (const d of p.dots) {
    const v = d.y * lean[clamp((d.x + FORE) * 2, from, to) | 0] + off[clamp((d.x + FORE) * 2, from, to) | 0];
    const wx = Math.round((mid - d.x) * cos - v * way * sin), wy = Math.round((mid - d.x) * sin + v * way * cos);
    const n = d.big ? 1 : 0;
    // After dark a lure is a small round lamp.
    if (dark > .4 && d.mat === MAT.glow && a.lights) for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) {
      const ix = wx + i, iy = wy + j, edge = +(i < 0 || i > n) + +(j < 0 || j > n);
      if (edge === 1 && ix >= cx0 && ix <= cx1 && iy >= cy0 && iy <= cy1) { const o = (iy + HALF) * S + ix + HALF; cell[o] = MAT.glow * TONES + 3; }
    }
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const ix = wx + i, iy = wy + j;
      if (ix >= cx0 && ix <= cx1 && iy >= cy0 && iy <= cy1) { const o = (iy + HALF) * S + ix + HALF; cell[o] = ((n && !i && !j && d.glint) || (dark > .4 && d.mat === MAT.glow && a.lights) ? d.glint ?? d.mat : d.mat) * TONES + 3; }
    }
  }

  const by = dark > 0 && a.lights ? a.lights.by : null;
  const { tones, edged } = a;
  for (let y = cy0; y <= cy1; y++) for (let dx = cx0, o = (y + HALF) * S + cx0 + HALF; dx <= cx1; dx++, o++) {
    let c = cell[o];
    if (!c) continue;
    const m = c >> STEP, t = c & TONE;
    if (m <= MAT.edged) {
      if (!cell[o + S] || (!cell[o + 1] && t > 3)) c = m * TONES + (edged && m !== MAT.fin ? LINE : Math.max(t, edged ? 5 : 4));
      // The light along its upper edge.
      else if (!cell[o - S] && t > 0 && m !== MAT.mark) c = m * TONES + Math.min(t - 1, 2);
    }
    const own = tones[c];
    put(dx, y, by?.[m] && own >>> 24 >= 254 ? shining(own, by[m]) : own);
  }
}
