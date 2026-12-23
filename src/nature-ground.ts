import { between, dice, ellipse, pickOf, sprite, trim, type Color, type Sprite } from './kit';
import { crown, LEAVES, Paint, SMALL, type Clump, type Tones } from './nature-paint';
import { FLOWERS, P } from './palette';

/* What grows and lies on the island's ground (nature.ts): bushes, stones, dead wood, flowers and grass. */

/** A low bush: leafy, with berries, a mound of heather in bloom, or a juniper's blue-green spires. */
export function bush(seed: number, kind: 'leaf' | 'berry' | 'heather' | 'juniper' = 'leaf'): Sprite {
  const r = dice(seed * 13 + kind.length), w = 34, h = 32, p = new Paint(w, h), cx = 17, foot = 28;
  if (kind === 'juniper') {
    const m = p.use(P.pine), n = 3 + Math.floor(r() * 2), spires: { x: number; tall: number; wide: number }[] = [];
    for (let k = 0; k < n; k++) spires.push({ x: cx + (k - (n - 1) / 2) * 5 + between(r, -.8, .8), tall: between(r, 12, 17) + (k === (n >> 1) ? 6 : 0), wide: between(r, 3.4, 4.2) });
    spires.sort((a, b) => b.tall - a.tall);
    for (const s of spires) for (let j = 0; j < s.tall; j++) {
      const v = j / s.tall, half = s.wide * Math.min(1, v * 1.7 + .12) * (v > .88 ? .86 : 1);
      for (let x = -Math.round(half); x <= half; x++) {
        const a = x / Math.max(1, half), flick = Math.sin(j * 1.25 + x * 1.1 + s.x) > .35 ? 1 : 0;
        p.put(s.x + x, foot - s.tall + 1 + j - Math.round((x === -Math.round(half) || x + 1 > half ? 1 : 0) + Math.abs(s.x - cx) * .2), m, Math.max(1, Math.min(5, 3.1 - a * 1.7 - v * 1.1 + flick)));
      }
    }
    p.tidy(1, m); p.edge(m, 0, cx - 5, foot - 14);
    return p.sprite(cx, foot);
  }
  const tones = kind === 'heather' ? P.heather : P.leaf, m = p.use(tones), under = kind === 'heather' ? p.use(P.weed) : m;
  const W = between(r, 9, 11.5), H = kind === 'heather' ? 5.5 : between(r, 7.5, 9), whole: Clump = { x: cx, y: foot - H + 1, rx: W, ry: H };
  const clumps: Clump[] = kind === 'heather'
    ? [[-.45, -.3, .5], [.3, -.4, .55], [-.75, .25, .4], [0, .2, .55], [.7, .25, .42]].map(([x, y, q]) => ({ x: cx + x * W, y: whole.y + y * H, rx: q * W, ry: q * H * 1.4 }))
    : [[-.05, -.5, .5], [-.5, -.15, .46], [.48, -.12, .46], [0, .15, .55], [-.68, .42, .36], [.66, .45, .38], [.05, .55, .42]].map(([x, y, q]) => ({ x: cx + x * W, y: whole.y + y * H, rx: q * W * 1.1, ry: q * H * 1.05 }));
  for (const c of clumps) { c.x += between(r, -.8, .8); c.y += between(r, -.6, .6); }
  if (kind === 'heather') {
    // Green needles at its foot, the bloom in upright sprigs over them.
    ellipse(cx, foot - 2, W + 1, 3.4, (x, y, u, v) => p.put(x, y, under, v > .2 ? 0 : u < 0 ? 2 : 1));
    crown(p, r, m, clumps, { whole, dabs: SMALL, gap: 2.2, base: 2, contrast: 2.8, share: .5, most: 5, crease: .5 });
    for (let k = 0; k < 9; k++) { const x = cx + (k / 8 - .5) * W * 1.7, y = whole.y - Math.sqrt(1 - ((k / 8 - .5) * 1.7) ** 2) * H * between(r, .85, 1.2); p.put(x, y, m, k < 5 ? 4 : 3); p.put(x, y + 1, m, k < 5 ? 3 : 2); }
  } else crown(p, r, m, clumps, { whole, dabs: LEAVES, gap: 2.7, base: 1.6, contrast: 3.6, share: .4, most: 5, crease: .45 });
  for (let x = 0; x < w; x++) { const low = foot - Math.round(((x - cx) / W) ** 4 * 3); for (let y = low + 1; y < h; y++) p.clear(x, y); }
  p.prune(m); p.tidy(1, m); p.edge(m, 0, cx, whole.y); if (under !== m) p.edge(under, 0, cx, whole.y);
  if (kind === 'berry') {
    const red = p.use(P.red);
    for (let k = 0, set = 0; k < 60 && set < 7; k++) {
      const x = Math.round(cx + between(r, -.8, .8) * W), y = Math.round(whole.y + between(r, -.65, .75) * H);
      let free = p.is(x, y, m) && p.is(x + 1, y + 1, m);
      for (let i = -2; i < 4; i++) for (let j = -2; j < 4; j++) if (p.is(x + i, y + j, red)) free = false;
      if (!free) continue;
      p.put(x, y, red, 4); p.put(x + 1, y, red, 3); p.put(x, y + 1, red, 2); p.put(x + 1, y + 1, red, 1); set++;
    }
  }
  return p.sprite(cx, foot);
}

/**
 * A stone cut like a rough gem: a few planes, whichever is lowest at each spot being its face there. It is looked down
 * on from in front, so its top is a wide lit face over two or three steep ones.
 */
export function rock(seed: number, w: number, kind: 'land' | 'sea' = 'land'): Sprite {
  const r = dice(seed * 17 + w * 3 + (kind === 'sea' ? 1 : 0)), half = w / 2, small = w < 14;
  const deep = half * between(r, .68, .86), tall = Math.max(3, w * between(r, .3, .46)), FLAT = .62;
  const W = w + 6, HH = Math.ceil(tall * 1.2 + deep * 2 * FLAT + 8), p = new Paint(W, HH), m = p.use(P.rock), green = p.use(kind === 'land' ? P.moss : P.weed), cx = W / 2, foot = HH - 3 - Math.ceil(deep * FLAT);
  interface Plane { a: number; b: number; c: number; t: number }
  const planes: Plane[] = [];
  // The faces round it, by the way they look: lit to the left, dark to the right and in front. Each leans in a
  // little on its way up, some more than others.
  const n = small ? 5 : w < 24 ? 6 : 8, spin = between(r, -.3, .3);
  for (let k = 0; k < n; k++) {
    const a = spin + (k / n) * Math.PI * 2 + between(r, -.22, .22), dx = Math.cos(a), dy = Math.sin(a), steep = tall / between(r, .16, .44), reach = between(r, .9, 1.03);
    planes.push({ a: -dx * steep / half, b: -dy * steep / deep, c: steep * reach, t: 2.35 - dx * 1.5 - dy * .35 });
  }
  // Its top, in slabs that lean different ways and meet along a ridge.
  const ridge = between(r, -.3, .3);
  planes.push({ a: .14 * tall / half, b: ridge * .3 * tall / deep, c: tall, t: 5 });
  if (!small) {
    planes.push({ a: -.26 * tall / half, b: -.06 * tall / deep, c: tall * between(r, 1, 1.05), t: 4 });
    planes.push({ a: -.05 * tall / half, b: -.34 * tall / deep, c: tall * between(r, 1.04, 1.12), t: 4.4 });
  }
  const face = new Int16Array(W * HH).fill(-1), high = new Float32Array(W * HH);
  for (let x = 0; x < W; x++) {
    const gx = x - cx + .5;
    let last = -1;
    for (let gy = -deep - 1; gy <= deep + 1; gy += .2) {
      let z = Infinity, k = 0;
      planes.forEach((q, i) => { const v = q.a * gx + q.b * gy + q.c; if (v < z) { z = v; k = i; } });
      if (z <= 0) { if (last >= 0) { for (let y = last + 1; y <= Math.round(foot + gy * FLAT); y++) if (y < HH) { face[y * W + x] = k; high[y * W + x] = 0; } last = -1; } continue; }
      const row = Math.round(foot + gy * FLAT - z);
      for (let y = last >= 0 && last < row ? last + 1 : row; y <= row; y++) if (y >= 0 && y < HH) { face[y * W + x] = k; high[y * W + x] = z / tall; }
      last = row;
    }
  }
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = face[i];
    if (k < 0) continue;
    let t = planes[k].t;
    // A steep face catches the light along its top edge; its foot sits in its own shade.
    if (k < n && y > 0 && face[i - W] >= n) t += 1; else if (k < n && high[i] < .3) t -= 1;
    // And the top's own far rim, where the sun first meets it.
    if (k >= n && x < cx + half * .25 && (y === 0 || face[i - W] < 0 || face[i - 1] < 0)) t += 1;
    p.put(x, y, m, Math.max(0, Math.min(6, t)));
  }
  // Cracks down the front, each with its lit lip, and a chip or two out of the top.
  const splits = w > 34 ? 2 : w > 18 ? 1 : 0;
  for (let k = 0; k < splits; k++) {
    let x = Math.round(cx + (splits > 1 ? (k ? between(r, .15, .5) : between(r, -.55, -.2)) : between(r, -.3, .3)) * half), y = 0;
    while (y < HH && !(face[y * W + x] >= 0 && face[y * W + x] < n)) y++;
    const long = tall * between(r, .45, .7);
    for (let j = -1; j < long; j++) {
      if (p.has(x, y + j)) { const t = p.tone[(y + j) * W + x]; p.put(x, y + j, m, Math.max(0, t - 2)); if (j > 0 && j < long - 1 && p.has(x - 1, y + j)) p.put(x - 1, y + j, m, Math.min(5, p.tone[(y + j) * W + x - 1] + 1)); }
      if (j % 3 === 2) x += r() < .35 ? -1 : 1;
    }
  }
  if (w > 24) for (let k = 0; k < Math.floor(w / 14); k++) {
    const x = Math.round(cx + between(r, -.5, .5) * half), y = Math.round(foot - tall + between(r, -.35, .25) * deep * FLAT);
    for (const [i, j, t] of [[0, 0, 3], [1, 0, 3], [2, 0, 3], [1, 1, 5], [2, 1, 5]] as const) if (face[(y + j) * W + x + i] >= n) p.put(x + i, y + j, m, t);
  }
  p.tidy(1, m);
  if (kind === 'land' && w > 11) {
    // Moss over one shoulder of its top, hanging a little way down the face.
    const mx = cx + between(r, -.45, .3) * half, my = foot - tall - deep * FLAT * between(r, .05, .4), rx = w * between(r, .2, .3), ry = deep * FLAT * between(r, .45, .7);
    const rim = (x: number) => 1 + .16 * Math.sin(x * 1.3 + seed) + .14 * Math.sin(x * .6 + seed * 2);
    for (let x = Math.floor(mx - rx * 1.3); x <= mx + rx * 1.3; x++) {
      const u = (x - mx) / rx, e = 1 - (u / rim(x)) ** 2;
      if (e <= 0) continue;
      const y0 = Math.round(my - ry * Math.sqrt(e)), y1 = Math.round(my + ry * Math.sqrt(e) + (w > 18 ? 1 + 1.5 * Math.sin(x * .72 + seed) + 1.6 * Math.sin(x * .31 + seed * 3) : 0));
      for (let y = y0; y <= y1; y++) if (p.has(x, y)) p.put(x, y, green, y >= y1 - (u > .2 ? 1 : 0) && y > y0 ? 1 : y === y0 || (u < -.1 && y < my) ? 4 : u > .55 ? 2 : 3);
    }
  }
  if (kind === 'sea') {
    // Wet to the tide's line, with weed along it.
    for (let x = 0; x < W; x++) {
      let low = -1;
      for (let y = HH - 1; y >= 0; y--) if (p.has(x, y)) { low = y; break; }
      if (low < 0) continue;
      const band = Math.max(2, tall * .2) + Math.round(Math.sin(x * .7 + seed) * .8), weed = Math.sin(x * .55 + seed * 3) > -.1;
      for (let j = 0; j < band && p.has(x, low - j); j++) { const t = p.tone[(low - j) * W + x]; p.put(x, low - j, weed && j < band - 1 ? green : m, weed && j < band - 1 ? (x < cx ? 1 + (j === band - 2 ? 1 : 0) : 0) : Math.max(0, t - 2)); }
    }
    // Barnacles, and a gull's whitewash on a big one.
    if (w > 22) for (let k = 0; k < 2; k++) { const x = Math.round(cx + between(r, -.6, .3) * half), y = Math.round(foot + deep * FLAT * .7 - tall * between(r, .3, .5)); if (p.is(x, y, m) && p.is(x + 1, y, m)) { p.put(x, y, m, 5); p.put(x + 1, y, m, 4); } }
  }
  p.edge(m, 0, cx, foot - tall * .6); p.edge(green, 0, cx, foot - tall * .6);
  return p.sprite(cx, foot + deep * FLAT * .5);
}

export function stump(seed: number): Sprite {
  const r = dice(seed * 19 + 5), p = new Paint(24, 20), bark = p.use(P.bark), wood = p.use(P.wood), moss = p.use(P.moss), cx = 12, foot = 17;
  for (let y = 0; y < 8; y++) { const half = 6 + (y > 5 ? (y - 5) : 0); for (let x = -half; x <= half; x++) p.put(cx + x, foot - 7 + y - (Math.abs(x) > 5 ? 1 : 0), bark, x < -4 ? 3 : (x + 20 + seed) % 3 === 0 ? 1 : x < 2 ? 2 : x < 4 ? 1 : 0); }
  ellipse(cx, foot - 8, 6.4, 3.3, (x, y, u, v) => { const d = Math.sqrt(u * u + v * v); p.put(x, y, wood, d > .86 ? 2 : Math.abs(d - .5) < .12 ? 4 : d < .2 ? 3 : 5); });
  p.put(cx + 1, foot - 8, wood, 2); p.put(cx + 2, foot - 9, wood, 2); p.put(cx + 3, foot - 9, wood, 2);
  const side = r() < .5 ? -1 : 1;
  for (const [x, y, t] of [[-6, -6, 3], [-5, -6, 4], [-5, -5, 3], [-6, -5, 2], [-4, -6, 3], [-5, -4, 1], [-4, -5, 2]] as const) p.put(cx + x * side, foot + y, moss, t);
  p.edge(bark, 0, cx, foot - 6);
  return p.sprite(cx, foot);
}

/** A fallen trunk under moss, its cut end toward us on the left. */
export function log(seed: number): Sprite {
  const r = dice(seed * 23 + 6), long = Math.round(between(r, 29, 34)), p = new Paint(long + 8, 20), bark = p.use(P.bark), wood = p.use(P.wood), moss = p.use(P.moss), foot = 16, x0 = 6;
  for (let x = x0; x < x0 + long - 2; x++) for (let y = 0; y < 9; y++) {
    const end = x > x0 + long - 5 ? 1 : 0;
    if (end && (y === 0 || y === 8)) continue;
    p.put(x, foot - 8 + y, bark, y < 2 ? 4 : y < 4 ? 3 : y < 6 ? 2 : y < 8 ? 1 : 0);
  }
  for (let k = 0; k < 6; k++) { const x = x0 + 6 + Math.floor(r() * (long - 12)), y = foot - 5 + Math.floor(r() * 4); for (let j = 0; j < 4; j++) p.put(x + j, y, bark, 1); }
  for (let k = 0; k < 3; k++) {
    const mx = x0 + 8 + k * (long - 12) / 3 + between(r, -2, 2), wide = between(r, 3, 5.5);
    for (let x = Math.round(mx - wide); x <= mx + wide; x++) { const n = Math.round(2.4 + Math.sin(x * 1.4 + seed) * 1.4 - (Math.abs(x - mx) > wide - 1.5 ? 1 : 0)); for (let j = -1; j < n; j++) p.put(x, foot - 8 + j, moss, j < 0 ? 4 : j === n - 1 ? 1 : 3); }
  }
  ellipse(x0, foot - 4, 3.4, 4.5, (x, y, u, v) => { const d = Math.sqrt(u * u + v * v); p.put(x, y, wood, d > .82 ? (u + v > 0 ? 1 : 2) : Math.abs(d - .48) < .14 ? 3 : 5); });
  // A broken branch, and mushrooms where it is dampest.
  const bx = x0 + Math.round(long * .7);
  p.limb(bx, foot - 8, bx + 3, foot - 12, 2, 1.5, bark, [1, 3]);
  p.edge(bark, 0, x0, foot - 6);
  return p.sprite(x0 + long / 2 - 2, foot);
}

export function driftwood(seed: number): Sprite {
  const r = dice(seed * 29 + 7), p = new Paint(32, 16), g = p.use(P.grey), foot = 12, long = between(r, 21, 26), rise = between(r, 2, 4);
  const y = (u: number) => foot - 2 - rise * u + Math.sin(u * 4 + seed) * 1.3;
  for (let k = 0; k <= long * 2; k++) {
    const u = k / (long * 2), t = u < .12 ? 2 + u * 14 : 3.8 - 2 * u, x = 3 + long * u;
    for (let j = 0; j < Math.round(t); j++) p.put(x, y(u) - t / 2 + j, g, j === 0 ? 5 : j < t * .6 ? 4 : j < t - 1 ? 3 : 1);
  }
  p.limb(3 + long * .55, y(.55) - 1, 3 + long * .72, y(.55) - 5, 2, 1, g, [2, 4]);
  p.limb(3 + long * .3, y(.3) + 1, 3 + long * .38, y(.3) + 3, 2, 1, g, [1, 3]);
  for (let k = 0; k < 3; k++) { const u = .2 + k * .2; p.put(3 + long * u, y(u), g, 2); p.put(4 + long * u, y(u), g, 2); }
  p.edge(g, 1, 3, foot - 4);
  return p.sprite(3 + long / 2, foot);
}

/* ------------------------------------------------------------------ small things */

/** One to three flower heads on their stems. */
export function flower(seed: number, kind: number): Sprite {
  const r = dice(seed * 31 + kind), s = sprite(13, 11, 6, 9, { flat: true }), n = 1 + Math.floor(r() * 3), [petal, heart] = FLOWERS[((kind % 5) + 5) % 5], stem = P.grass[1];
  const put = (x: number, y: number, c: Color) => { x += 2; y += 1; if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.px[y * s.w + x] = c; };
  const heads = n === 1 ? [[4, 3]] : n === 2 ? [[2, 4], [6, 2]] : [[1, 5], [4, 2], [7, 4]];
  for (const [hx, hy] of heads) {
    const y = hy + (r() < .5 ? 0 : 1);
    for (let j = y + 1; j < 9; j++) put(j > 6 ? Math.round(hx + (4 - hx) * .35) : hx, j, stem);
  }
  for (const [hx, y] of heads) {
    if (kind % 5 === 3) { put(hx, y, petal); put(hx, y + 1, petal); put(hx + 1, y + 1, heart); put(hx - 1, y + 1, petal); put(hx, y + 2, heart); continue; }
    put(hx, y - 1, petal); put(hx - 1, y, petal); put(hx + 1, y, petal); put(hx, y + 1, petal); put(hx, y, heart);
  }
  put(3, 8, P.grass[2]); put(5, 7, P.grass[2]);
  return trim(s);
}

export function foxglove(seed: number): Sprite {
  const r = dice(seed * 37 + 8), p = new Paint(11, 22), m = p.use(r() < .3 ? P.heather : P.pink), g = p.use(P.leaf), cx = 5, foot = 20;
  for (let y = 4; y < 19; y++) p.put(cx, y, g, y > 14 ? 1 : 3);
  for (const [x, y, t] of [[-3, 19, 2], [-2, 18, 3], [-1, 19, 3], [-4, 18, 3], [1, 19, 2], [2, 18, 2], [3, 19, 1], [4, 18, 2], [0, 19, 1], [-2, 19, 1], [2, 19, 1], [0, 20, 1]] as const) p.put(cx + x, y, g, t);
  p.put(cx, 2, g, 4); p.put(cx, 3, m, 3);
  for (let k = 0; k < 5; k++) {
    const y = 4 + k * 2.2, wide = k < 1 ? 0 : 1, side = k % 2 ? 1 : -1;
    p.put(cx, y, m, 4); p.put(cx + side, y, m, side < 0 ? 4 : 2); p.put(cx + side, y + 1, m, side < 0 ? 3 : 1);
    if (wide) { p.put(cx + side * 2, y + 1, m, side < 0 ? 3 : 1); p.put(cx + side * 2, y, m, side < 0 ? 4 : 2); }
    p.put(cx, y + 1, m, 2);
  }
  return p.sprite(cx, foot);
}

/** Blades fanned from one root. The view bends them, in the wind or the sea. */
function blades(w: number, h: number, list: readonly { x: number; tall: number; out: number; t: readonly [number, number, number] }[], tones: Tones, ax: number, flat: boolean): Sprite {
  const p = new Paint(w, h), m = p.use(tones), foot = h - 1;
  for (const b of list) for (let j = 0; j < b.tall; j++) {
    const v = j / Math.max(1, b.tall - 1), x = b.x + b.out * v ** 1.5;
    p.put(x, foot - j, m, v < .3 ? b.t[0] : v < .7 ? b.t[1] : b.t[2]);
  }
  return p.sprite(ax, foot, { flat });
}

export function tuft(seed: number, tone: 'grass' | 'dune' | 'moss' = 'grass'): Sprite {
  const r = dice(seed * 41 + 9), n = 5 + Math.floor(r() * 2), tones = tone === 'grass' ? P.grass : tone === 'moss' ? P.moss : DUNE, top = tones.length - 1;
  const list = Array.from({ length: n }, (_, k) => {
    const u = k / (n - 1) - .5, tall = Math.round(between(r, 4.5, 7) * (1 - Math.abs(u) * .7) + (tone === 'dune' ? 2 : 1));
    return { x: 7 + u * 5.5, tall, out: u * 3.4, t: (u < .1 ? [1, 3, top] : [1, 2, top - 1]) as [number, number, number] };
  });
  // The tallest behind, the short ones before them.
  list.sort((a, b) => b.tall - a.tall);
  return blades(16, 12, list, tones, 7, true);
}
const DUNE: Tones = [P.weed[1], P.grass[2], P.willow[3], P.willow[4], P.sand[4]];

export function reeds(seed: number): Sprite {
  const r = dice(seed * 43 + 10), p = new Paint(22, 24), g = p.use(P.willow), b = p.use(P.bark), foot = 22;
  const stems = Array.from({ length: 6 }, (_, k) => ({ x: 6 + k * 2 + between(r, -.4, .4), tall: Math.round(between(r, 12, 19)), out: (k - 2.5) * .9, head: k % 2 === 0 || r() < .3 })).sort((a, c) => c.tall - a.tall);
  for (const s of stems) {
    const at = (j: number) => s.x + s.out * (j / s.tall) ** 1.8;
    for (let j = 0; j < s.tall; j++) p.put(at(j), foot - j, g, j < 4 ? 0 : j < s.tall * .6 ? 1 : 3);
    if (s.head) for (let j = s.tall - 5; j < s.tall; j++) { p.put(at(s.tall - 2), foot - j, b, 3); p.put(at(s.tall - 2) + 1, foot - j, b, 1); }
  }
  for (let k = 0; k < 5; k++) { const x = 5 + k * 2.7, n = 7 + ((k * 3 + seed) % 5); for (let j = 0; j < n; j++) p.put(x + (k - 2) * (j / n) ** 1.6 * 1.8, foot - j, g, j < 3 ? 1 : j < n - 2 ? 2 : 4); }
  return p.sprite(11, foot);
}

export function fern(seed: number): Sprite {
  const r = dice(seed * 47 + 11), p = new Paint(24, 18), m = p.use(P.leaf), cx = 12, foot = 14;
  // Fronds arched out from one crown, the ones behind first, each a spine with its leaflets lit on the upper side.
  const fronds = [[-1.57, 8, 2], [-2.2, 9.5, 3], [-.95, 9.5, 1], [-2.75, 10, 4], [-.35, 10, 2], [2.8, 8, 3], [.4, 8, 1]] as const;
  for (const [a0, n0, t] of fronds) {
    const a = a0 + between(r, -.16, .16), n = n0 * between(r, .85, 1.12), steps = Math.round(n * 1.4);
    let ox = cx, oy = foot - 2;
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, x = Math.round(cx + Math.cos(a) * n * u), y = Math.round(foot - 2 + Math.sin(a) * n * u * .95 + u * u * 5.5);
      const leaf = u > .2 && u < .85 && (x !== ox || y !== oy) && k % 2 === 0;
      if (leaf) { p.put(x, y - 1, m, t + 1); p.put(x, y + 1, m, Math.max(0, t - 2)); }
      p.put(x, y, m, u > .8 ? t + 1 : t);
      ox = x; oy = y;
    }
  }
  p.prune(m);
  return p.sprite(cx, foot);
}

export function mushroom(seed: number): Sprite {
  const r = dice(seed * 53 + 12), p = new Paint(16, 13), c = p.use(P.cream), cap = p.use(seed % 3 === 2 ? P.gold : P.red), brown = seed % 3 === 2, foot = 11;
  const one = (x: number, y: number, big: boolean) => {
    const w = big ? 3 : 2, tall = big ? 4 : 2;
    for (let j = 0; j < tall; j++) { p.put(x, y - j, c, 3); p.put(x + 1, y - j, c, j === 0 ? 1 : 2); }
    for (let i = -w + 1; i <= w; i++) { p.put(x + i, y - tall, cap, i < 0 ? 3 : i < w ? 2 : 1); if (big) p.put(x + i, y - tall - 1, cap, i < 1 ? 3 : 2); }
    for (let i = -w + 2; i < w; i++) p.put(x + i, y - tall - (big ? 2 : 1), cap, i < 1 ? 4 : 3);
    if (!brown) { p.put(x - 1, y - tall - (big ? 1 : 0), c, 4); if (big) { p.put(x + 1, y - tall - 2, c, 4); p.put(x + 2, y - tall, c, 3); } }
  };
  one(6, foot - 1, true);
  if (r() < .75) one(11, foot, false);
  return p.sprite(7, foot);
}

export function shell(seed: number): Sprite {
  const maps: { rows: string[]; key: Record<string, Color> }[] = [
    { rows: ['.ab.', 'abac', 'bacb', '.cc.'], key: { a: P.cream[4], b: P.pink[4], c: P.pink[3] } },
    { rows: ['..a..', '.aab.', 'aabbb', '.b.b.', 'b...b'], key: { a: P.coral[3], b: P.coral[2] } },
    { rows: ['.aa.', 'abca', 'accb', '.bb.'], key: { a: P.cream[3], b: P.cream[1], c: P.wood[4] } },
    { rows: ['ab.', 'aab', '.bc'], key: { a: P.cream[4], b: P.cream[3], c: P.cream[1] } },
    { rows: ['..a..', 'aaaab', '.aab.', '.a.b.'], key: { a: P.gold[3], b: P.gold[2] } },
  ];
  const { rows, key } = maps[((seed % 5) + 5) % 5], s = sprite(5, rows.length, 2, rows.length - 1, { flat: true });
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') s.px[y * s.w + x] = key[c]; }));
  return s;
}

export function lily(seed: number): Sprite {
  const r = dice(seed * 59 + 13), p = new Paint(34, 22), g = p.use(P.leaf), f = p.use(P.pink), y0 = 10;
  const pads = ([[9, y0, 5.6], [21, y0 - 3, 5], [18, y0 + 5, 4.2], [28, y0 + 3, 3.2]] as const).slice(0, 2 + Math.floor(r() * 3)).map(([x, y, q]) => [x + between(r, -1, 1), y + between(r, -.6, .6), q] as const);
  for (const [x, y, q] of pads) {
    const notch = pickOf(r, [-.7, .5, 2.6, 3.8]);
    ellipse(x, y, q, q * .66, (i, j, u, v) => {
      const a = Math.atan2(v, u) - notch, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), d = u * u + v * v;
      // The slit in from its edge; a dark rim away from the light; the veins' pale star.
      if (off < .36 && d > .05) return;
      p.put(i, j, g, d > .62 && u * .5 + v > .25 ? 1 : off < .75 && d < .8 ? 2 : u * .6 + v < -.35 ? 4 : 3);
    });
  }
  if (r() < .7) {
    const [x, y] = pads[pads.length - 1], gold = p.use(P.gold);
    for (const [i, j, t] of [[0, -3, 4], [-1, -2, 4], [0, -2, 4], [1, -2, 3], [-2, -1, 4], [-1, -1, 3], [1, -1, 3], [2, -1, 2], [-2, 0, 3], [-1, 0, 3], [0, 0, 2], [1, 0, 2], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1]] as const) p.put(x + i, y + j, f, t);
    p.put(x, y - 1, gold, 4);
  }
  p.prune(g);
  return p.sprite(15, y0, { flat: true });
}

/* ------------------------------------------------------------------ under the water, from above */

export function kelp(seed: number): Sprite {
  const r = dice(seed * 61 + 14), p = new Paint(34, 30), m = p.use(P.weed), cx = 17, cy = 15, n = 8, spin = r() * 6;
  const ribbons = Array.from({ length: n }, (_, k) => ({ a: spin + (k / n) * 6.28 + between(r, -.22, .22), long: k % 2 ? between(r, 9.5, 12) : between(r, 6.5, 8.5), curl: between(r, .35, .9) * (seed % 2 ? 1 : -1), low: k % 2 })).sort((a, b) => b.low - a.low);
  for (const b of ribbons) {
    // The long ribbons lie under the short ones, each swept round by the same slow turn and rippled at its edges.
    const steps = Math.ceil(b.long * 2), light = b.low ? -.5 : .5;
    let x = cx, y = cy;
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, a = b.a + b.curl * u * 1.4;
      x += Math.cos(a) * b.long / steps; y += Math.sin(a) * b.long / steps * .8;
      const up = Math.abs(Math.cos(a)) > .7, t = 1.7 + light + (Math.sin(u * 9) > .1 ? .6 : 0) + u * .6;
      p.put(x, y, m, t);
      if (u > .14 && u < .88) p.put(x + (up ? 0 : 1), y + (up ? 1 : 0), m, t - 1.2);
    }
  }
  p.dab([[0, 0], [1, 0], [0, 1], [1, 1]], cx, cy, m, 0);
  p.prune(m); p.tidy(1, m);
  return p.sprite(cx, cy, { flat: true });
}

export function seagrass(seed: number): Sprite {
  const r = dice(seed * 67 + 15), n = 7, list = Array.from({ length: n }, (_, k) => {
    const u = k / (n - 1) - .5;
    return { x: 9 + u * 8, tall: Math.round(between(r, 4, 7)), out: u * 3 + between(r, -.6, .6), t: (k % 3 === 0 ? [0, 1, 2] : k % 3 === 1 ? [0, 2, 3] : [1, 2, 4]) as [number, number, number] };
  });
  return blades(20, 9, list, P.weed, 9, true);
}

const CORAL: readonly (readonly Color[])[] = [P.coral, P.pink, P.heather, P.gold, [P.red[0], P.wood[2], P.wood[3], P.wood[4], P.wood[5], P.wood[6]]];
export function coralHead(seed: number): Sprite {
  const r = dice(seed * 71 + 16), kind = Math.floor(r() * 4), tones = pickOf(r, CORAL), p = new Paint(30, 26), m = p.use(tones), top = tones.length - 1, cx = 15, cy = 13;
  if (kind === 0) {
    // Brain coral: a dome with winding grooves.
    const q = between(r, 5, 9);
    ellipse(cx, cy, q, q * .82, (x, y, u, v) => {
      const sun = 2.6 - u * 1.2 - v * 1.5, groove = ((Math.round(y + 1.6 * Math.sin(x * .8 + seed) + 40)) % 3) === 0 && (x + Math.round(y / 3) * 3 + seed) % 7 !== 0;
      p.put(x, y, m, Math.max(0, Math.min(top, sun - (groove && u * u + v * v < .78 ? 1.4 : 0))));
    });
  } else if (kind === 1) {
    // Branching: antlers out from the middle, their tips pale.
    const n = 5 + Math.floor(r() * 2);
    const arms = Array.from({ length: n }, (_, k) => (k / n) * 6.28 + between(r, -.25, .25)).sort((a, b) => Math.sin(a) - Math.sin(b));
    const arm = (x: number, y: number, a: number, long: number, fork: boolean) => {
      for (let k = 0; k <= long; k++) { const i = x + Math.cos(a) * k, j = y + Math.sin(a) * k * .82, t = 1.8 - Math.cos(a) * .7 - Math.sin(a) * .5 + k / long; p.put(i, j, m, t); p.put(i + 1, j, m, t - .6); p.put(i, j + 1, m, t - 1); }
      const ex = x + Math.cos(a) * long, ey = y + Math.sin(a) * long * .82;
      if (fork) { arm(ex, ey, a - .55, long * .55, false); arm(ex, ey, a + .55, long * .55, false); } else p.put(ex, ey, m, top);
    };
    for (const a of arms) arm(cx, cy, a, between(r, 4.4, 6), true);
    p.dab([[0, 0], [1, 0], [0, 1]], cx, cy, m, 1);
  } else if (kind === 2) {
    // Plate coral: frilled fans spread one over another, each with a pale rim.
    const q = between(r, 7.5, 10.5), turn = r() * 6;
    for (let k = 0; k < 3; k++) {
      const rad = q * (1 - k * .29), ox = -k * .9, oy = -k * 1.1;
      for (let y = -12; y <= 12; y++) for (let x = -14; x <= 14; x++) {
        const a = Math.atan2(y / .8, x), d = Math.hypot(x, y / .8) / (rad * (1 + .07 * Math.sin(a * 8 + turn + k * 1.7) + .08 * Math.sin(a * 3 - turn * 2 + k)));
        if (d > 1) continue;
        const sun = -Math.cos(a) * .7 - Math.sin(a) * .8;
        p.put(cx + ox + x, cy + oy + y, m, Math.max(0, Math.min(top, d > .82 ? 3.1 + sun : d > .6 || k === 2 ? 1.9 + sun * .6 : .6)));
      }
    }
  } else {
    // Tubes: open mouths looking up, each a ring round the dark.
    const n = 5 + Math.floor(r() * 3), tubes = Array.from({ length: n }, (_, k) => ({ x: cx + Math.cos((k / n) * 6.28) * (k ? 5.2 : 0) + between(r, -1, 1), y: cy + Math.sin((k / n) * 6.28) * (k ? 4 : 0) + between(r, -.8, .8), q: between(r, 1.9, 2.9) })).sort((a, b) => a.y - b.y);
    for (const t of tubes) {
      for (let j = 0; j < 4; j++) for (let x = -Math.round(t.q); x <= t.q; x++) p.put(t.x + x, t.y + j, m, x < 0 ? 2 : 1);
      ellipse(t.x, t.y, t.q, t.q * .8, (x, y, u, v) => p.put(x, y, m, u * u + v * v > .34 ? (u + v < .2 ? top : top - 1) : 0));
    }
  }
  p.prune(m); p.edge(m, 0, cx, cy - 2);
  return p.sprite(cx, cy, { flat: true });
}

export function urchin(seed: number): Sprite {
  const r = dice(seed * 73 + 17), p = new Paint(13, 13), m = p.use([P.heather[0], P.blue[1], P.heather[1], P.heather[2], P.heather[4]]), q = seed % 2 ? 5 : 4, n = 12;
  for (let k = 0; k < n; k++) { const a = (k / n) * 6.28 + r() * .1, long = q + (k % 2 ? 0 : .8); for (let j = 0; j <= long; j++) p.put(6 + Math.cos(a) * j, 6 + Math.sin(a) * j, m, Math.cos(a) + Math.sin(a) < 0 ? 2 : 0); }
  ellipse(6, 6, q * .55, q * .55, (x, y, u, v) => p.put(x, y, m, u + v < -.6 ? 3 : u + v < .4 ? 1 : 0));
  p.put(5, 5, m, 4);
  return p.sprite(6, 6, { flat: true });
}
