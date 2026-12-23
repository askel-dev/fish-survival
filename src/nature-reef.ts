import { between, dice, ellipse, ink, type Color, type Sprite } from './kit';
import { P } from './palette';
import { Paint } from './nature-paint';

/*
 * What lives on a reef's flat top, seen from straight above: corals that open like flowers, each kind growing with its
 * own (scene.ts plants them in groups), an anemone whose arms move with the water, stars and clams between them; and
 * the palm on the key. Their colours are the brightest in the game, for the water over them takes some away.
 */
const ramp = (...s: string[]): readonly Color[] => s.map(ink);
const AQUA = ramp('#1c4a6c', '#2a7290', '#43a3ac', '#7fd0c6', '#c8f2de', '#f6fff0');
const ROSE = ramp('#5c1f52', '#a02f6a', '#d9528a', '#f78bab', '#fdc6cc', '#fff0e6');
const HONEY = ramp('#6e3d22', '#b06c26', '#e39a34', '#f9c654', '#fee694', '#fffbd8');
const LETTUCE = ramp('#2a5248', '#4a7c56', '#7aa866', '#aece80', '#d6e8a6', '#f4fbd4');
const PLUM = ramp('#33225a', '#54398a', '#7e5cb8', '#ac8cdc', '#d6c0f2', '#f6ecff');
const TANG = ramp('#6a2430', '#b0402f', '#e36a3c', '#f99a5a', '#fdc88c', '#fff0cc');
export const CORALS = 6;

/** Coral of one of six kinds. `frame` 0–3 moves the arms of the one that has them. */
export function coral(kind: number, seed: number, frame = 0): Sprite {
  const r = dice(seed * 83 + kind * 19 + 5), p = new Paint(38, 34), cx = 19, cy = 17;
  if (kind === 0) {
    // A table coral: petals round a cup, scalloped, each with a pale rim.
    const m = p.use(AQUA), n = 6 + Math.floor(r() * 3), q = between(r, 9, 13), spin = r() * 6;
    for (const [k, t] of [[1, 0], [.62, 1]] as const) for (let y = -14; y <= 14; y++) for (let x = -16; x <= 16; x++) {
      const a = Math.atan2(y / .84, x) + spin + t * .5, d = Math.hypot(x, y / .84), part = (((a / 6.283) * n) % 1 + 1) % 1, petal = Math.sin(part * Math.PI);
      const edge = q * k * (.66 + .34 * Math.sqrt(petal));
      if (d > edge) continue;
      const sun = (-x * .7 - y * .8) / q;
      p.put(cx + x, cy + y, m, part < .1 || part > .92 ? .6 : d > edge - 1.7 ? 3.9 + sun : d > edge - 3.2 ? 2.7 + sun * .8 : 1.7 + sun * .7);
    }
    ellipse(cx, cy, 2.3, 2, (x, y, u, v) => p.put(x, y, m, u + v < 0 ? 1 : 0));
  } else if (kind === 1) {
    // An anemone: arms out from its mouth, waving, with pale tips.
    const m = p.use(ROSE), n = 15 + Math.floor(r() * 4), q = between(r, 10, 14);
    for (const under of [true, false]) for (let k = 0; k < n; k++) {
      if ((k % 2 === 0) !== under) continue;
      const a = (k / n) * 6.283 + r() * .18, long = q * (under ? 1 : .78), wave = Math.sin(frame / 4 * 6.283 + k * 1.3) * .24;
      for (let j = 2; j <= long; j++) {
        const u = j / long, b = a + wave * u * u, x = cx + Math.cos(b) * j, y = cy + Math.sin(b) * j * .84, t = (under ? 1.1 : 2.1) + u * 1.1 - Math.cos(b) * .3 - Math.sin(b) * .3;
        p.put(x, y, m, t);
        if (u < .55 || under) p.put(x + (Math.abs(Math.sin(b)) > .7 ? 1 : 0), y + (Math.abs(Math.sin(b)) > .7 ? 0 : 1), m, t - .9);
        if (j > long - 1) p.put(x, y, m, 5);
      }
    }
    ellipse(cx, cy, 3.1, 2.6, (x, y, u, v) => p.put(x, y, m, u * u + v * v < .3 ? 0 : u + v < 0 ? 3 : 1));
  } else if (kind === 2) {
    // Staghorn: short branches, all pointing up at us, in a thicket.
    const m = p.use(HONEY), n = 15 + Math.floor(r() * 6), q = between(r, 8, 11);
    const horns = Array.from({ length: n }, (_, k) => { const a = k * 2.4, d = Math.sqrt((k + .4) / n) * q; return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * .84, a, d: d / q }; }).sort((a, b) => b.d - a.d);
    for (const h of horns) for (let j = 4; j >= 0; j--) {
      const x = h.x + Math.cos(h.a) * j * h.d * .9 - Math.cos(h.a) * 2, y = h.y + Math.sin(h.a) * j * h.d * .8 - Math.sin(h.a) * 2;
      for (const [i, k] of [[0, 0], [1, 0], [0, 1], [1, 1]]) p.put(x + i, y + k, m, j === 4 ? (i + k === 0 ? 5 : 4) : 3.2 - i * .9 - k * 1.1 - (4 - j) * .3);
    }
  } else if (kind === 3) {
    // Lettuce coral: broad thin leaves, one wrapped in another.
    const m = p.use(LETTUCE), q = between(r, 10, 14), spin = r() * 6;
    for (let k = 0; k < 4; k++) {
      const rad = q * (1 - k * .25), ox = Math.cos(spin + k * 2.2) * k * .8, oy = Math.sin(spin + k * 2.2) * k * .6;
      for (let y = -16; y <= 16; y++) for (let x = -18; x <= 18; x++) {
        const a = Math.atan2(y / .84, x), d = Math.hypot(x, y / .84) / (rad * (1 + .1 * Math.sin(a * 5 + spin * 2 + k * 2) + .05 * Math.sin(a * 11 + k)));
        if (d > 1) continue;
        const sun = -Math.cos(a) * .55 - Math.sin(a) * .65;
        p.put(cx + ox + x, cy + oy + y, m, d > .84 ? 4 + sun : d > .66 ? 2.8 + sun * .6 : 1.4);
      }
    }
  } else if (kind === 4) {
    // Brain coral: a boulder with a maze cut in it.
    const m = p.use(PLUM), q = between(r, 7, 11.5);
    ellipse(cx, cy, q, q * .86, (x, y, u, v) => {
      const w = Math.sin(x * .95 + 1.7 * Math.sin(y * .62 + seed)) + Math.sin(y * .95 + 1.7 * Math.sin(x * .55 - seed)), sun = 2.7 - u * 1.3 - v * 1.5;
      p.put(x, y, m, sun + (w > .15 ? .7 : w > -.4 ? 0 : -1.2));
    });
  } else {
    // A sea fan lying to one side: ribs from its root, laced together.
    const m = p.use(TANG), a0 = between(r, -2.6, -.5), q = between(r, 12, 15);
    for (let y = -16; y <= 16; y++) for (let x = -18; x <= 18; x++) {
      const px = x + Math.cos(a0) * q * .45, py = y + Math.sin(a0) * q * .4, d = Math.hypot(px, py / .84), a = Math.atan2(py / .84, px) - a0, turn = Math.atan2(Math.sin(a), Math.cos(a));
      if (d > q * (1 + .07 * Math.sin(turn * 9)) || Math.abs(turn) > .92) continue;
      const rib = Math.abs(((turn * 5.4) % 1 + 1) % 1 - .5) > .28, lace = Math.round(d) % 3 === 0;
      if (rib || lace || d < 4) p.put(cx + x, cy + y, m, d > q - 2 ? 4 : rib ? 2.7 - turn * .7 + d / q : 1.5);
    }
  }
  return p.sprite(cx, cy, { flat: true });
}

/** A starfish, or a giant clam with its bright lips. */
export function starfish(seed: number): Sprite {
  const r = dice(seed * 89 + 3), p = new Paint(15, 15), m = p.use([TANG, P.blue, ROSE, HONEY][seed % 4]), spin = r() * 6;
  for (let k = 0; k < 5; k++) for (let j = 0; j <= 5.4; j += .5) {
    const a = spin + k * 1.2566, x = 7 + Math.cos(a) * j, y = 7 + Math.sin(a) * j * .86, t = 3 - Math.cos(a) * .6 - Math.sin(a) * .9;
    p.put(x, y, m, t);
    if (j < 4) { p.put(x + 1, y, m, t - 1); p.put(x, y + 1, m, t - 1.3); }
  }
  p.put(7, 7, m, 5);
  return p.sprite(7, 7, { flat: true });
}
export function clam(seed: number): Sprite {
  const p = new Paint(20, 14), m = p.use(P.shingle), lip = p.use(seed % 2 ? AQUA : PLUM);
  ellipse(10, 7, 8, 5, (x, y, u, v) => p.put(x, y, m, 3.6 - v * 2 - u - (Math.sin(u * 9) > .3 ? 1 : 0)));
  ellipse(10, 7, 6.6, 2.6, (x, y) => { const mid = 7 + Math.round(Math.sin(x * 1.5) * 1.1); if (y === mid) p.put(x, y, lip, 0); else if (Math.abs(y - mid) < 2) p.put(x, y, lip, y < mid ? 4 : 2); });
  return p.sprite(10, 7, { flat: true });
}

/** A coconut palm, leaning, its fronds a star seen from above and a little in front. */
export function palm(seed: number): Sprite {
  const r = dice(seed * 97 + 11), p = new Paint(80, 84), wood = p.use(P.bark), leaf = p.use(P.leaf), nut = p.use(P.wood), fx = 40, fy = 80, lean = seed % 2 ? 9 : -8;
  const hx = fx + lean, hy = 34;
  for (let k = 0; k <= 60; k++) {
    const u = k / 60, x = fx + lean * u * u, y = fy - (fy - hy) * u, wide = u < .1 ? 3 : 2;
    for (let i = 0; i <= wide; i++) p.put(x - 1 + i, y, wood, (i === 0 ? 4 : i === 1 ? 3 : 1.4) - (Math.round(y) % 4 === 0 ? 1 : 0));
  }
  const n = 11, fronds = Array.from({ length: n }, (_, k) => ({ a: (k / n) * 6.283 + between(r, -.15, .15), long: between(r, 21, 27) })).sort((a, b) => Math.sin(a.a) - Math.sin(b.a));
  const draw = (f: { a: number; long: number }) => {
    const c = Math.cos(f.a), s = Math.sin(f.a);
    for (let j = 0; j <= f.long * 1.6; j++) {
      const u = j / (f.long * 1.6), d = f.long * u, x = hx + c * d, y = hy + s * d * .62 - Math.sin(u * 2.4) * 9 + u * u * 10;
      const wide = Math.sin(Math.min(1, u * .9 + .14) * Math.PI) * 5.4, sun = 3.1 - s * .9 - c * .5;
      for (let i = 0; i <= wide; i++) {
        // Leaflets hang from the rib, combed with gaps toward the tips.
        const comb = i > 1.5 && (j + i) % 3 === 0;
        if (comb) continue;
        p.put(x - s * i * .3, y + i, leaf, sun - .5 - i * .35);
        if (i < wide * .6) p.put(x + s * i * .3, y - i * .7, leaf, sun + .6 - i * .1);
      }
      p.put(x, y, leaf, sun + 1.4);
    }
  };
  fronds.slice(0, 5).forEach(draw);
  for (const [x, y] of [[-2, 3], [2, 4], [0, 5]]) ellipse(hx + x, hy + y - 3, 1.8, 1.8, (i, j, u, v) => p.put(i, j, nut, u + v < -.3 ? 4 : u + v < .5 ? 2 : 1));
  fronds.slice(5).forEach(draw);
  p.tidy(1, leaf); p.prune(leaf);
  return p.sprite(fx, fy);
}

export function SHEET(): { name: string; sprite: Sprite }[] {
  const out: { name: string; sprite: Sprite }[] = [];
  for (let k = 0; k < CORALS; k++) for (let s = 1; s <= 4; s++) out.push({ name: `coral${k} ${s}`, sprite: coral(k, s, s) });
  for (let s = 1; s <= 4; s++) out.push({ name: `star ${s}`, sprite: starfish(s) });
  for (let s = 1; s <= 2; s++) out.push({ name: `clam ${s}`, sprite: clam(s) }, { name: `palm ${s}`, sprite: palm(s) });
  return out;
}
