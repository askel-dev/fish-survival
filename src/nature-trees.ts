import { between, dice, type Sprite } from './kit';
import { crown, LEAVES, NEEDLES, Paint, SMALL, type Clump } from './nature-paint';
import { P } from './palette';

/* The island's trees (nature.ts), each grown from its seed. */

/** Tiers of drooping boughs round a trunk, each skirt laid over the one under it. */
export function spruce(seed: number, size = 1): Sprite {
  const r = dice(seed * 3 + 1), H = Math.round(between(r, 66, 74) * size), W = Math.round(between(r, 19, 21.5) * size);
  const w = W * 2 + 9, h = H + 8, cx = W + 4, foot = h - 3, p = new Paint(w, h);
  const bark = p.use(P.bark), m = p.use(P.pine);
  p.limb(cx - .5, foot - 12 * size, cx - .5, foot, 4 * size + 1, 5 * size + 1, bark, [0, 1, 2]);
  p.put(cx - 3, foot, bark, 1); p.put(cx + 3, foot, bark, 0);
  const tiers = Math.max(5, Math.round(7 * size)), top = foot - H + 4, low = foot - 11 * size;
  const turn = r() * 9;
  for (let k = 0; k < tiers; k++) {
    // From the lowest skirt up.
    const u = k / (tiers - 1), y = low + (top + 7 * size - low) * u ** .92, half = (W * (1 - u) ** .86 + 4.2 * size) * between(r, .95, 1.06);
    const deep = half * .3 + 1.5, rise = (low - top) / tiers * 1.75;
    // The shade it throws on the skirt below.
    for (let x = -Math.round(half * .86); x <= half * .86; x++) {
      const e = Math.sqrt(1 - (x / half) ** 2);
      const thick = 2.6 + 1.5 * Math.sin(x * .85 + k * 2 + turn) + Math.sin(x * .37 + k);
      for (let j = 0; j < 6; j++) { const yy = Math.round(y + deep * e + j - 1); if (p.is(cx + x, yy, m)) { if (j < thick) p.put(cx + x, yy, m, 0); else if (j < thick + 1.6) p.put(cx + x, yy, m, 1); } }
    }
    const n = Math.max(4, Math.round(half * .5 + (k % 2)));
    // The back boughs first, then the sides, then the ones that come toward us.
    const boughs = Array.from({ length: n }, (_, i) => ({ a: Math.PI * (.95 - .9 * (i + (r() - .5) * .3) / (n - 1)), i })).sort((a, b) => Math.sin(a.a) - Math.sin(b.a));
    for (const { a, i } of boughs) {
      const c = Math.cos(a), s = Math.sin(a), long = half * between(r, .88, 1.05) * (i % 2 ? .93 : 1.04);
      const ex = c * long, ey = deep * s * between(r, .8, 1.15) + (i % 2 ? -1 : 1.2) * s, steps = Math.ceil(long + rise);
      const fat = Math.max(2.6, half * .36);
      for (let q = 0; q <= steps; q++) {
        const v = q / steps, x = cx + ex * v, yy = y - rise * (1 - v) ** 1.25 + ey * v ** 1.1 + (c * c) * 1.6 * v * v;
        const wide = fat * (v < .75 ? .55 + v * .6 : (1 - v) * 4) * .5;
        for (let z = -Math.floor(wide); z <= Math.ceil(wide); z++) {
          // Lit along its upper left, dark along its lower right, brighter to its tip and on the tree's lit side.
          const side = z / Math.max(1, wide), sun = -c * .8 - side * 1.15 + v * 1.9 + u * .4;
          const t = Math.round(1.55 + sun * 1.05 - (v < .35 ? 1 : 0));
          p.put(x + (s > .5 ? z : z * .45), yy + (s > .5 ? 0 : z * .75), m, Math.max(1, Math.min(6, t)));
        }
      }
    }
  }
  // The leader.
  for (let j = 0; j < 6 * size; j++) p.put(cx, top - 2 + j, m, j < 2 ? 5 : 4);
  p.prune(m);
  p.tidy(2, m);
  p.edge(m, 0, cx, foot - H * .6);
  return p.sprite(cx, foot);
}

/** The wind-bent Scots pine: a leaning ochre trunk, bare limbs, and flat clouds of needles. */
export function pine(seed: number, size = 1): Sprite {
  const r = dice(seed * 5 + 2), w = Math.round(76 * size + 8), h = Math.round(82 * size + 6), p = new Paint(w, h);
  const bark = p.use(P.bark), warm = p.use(P.wood), m = p.use(P.pine);
  const lean = (r() < .5 ? -1 : 1) * between(r, 7, 12) * size, foot = h - 3, fx = w / 2 - lean * .7, S = size;
  const up = (v: number): [number, number] => [fx + lean * v ** 1.5 + Math.sin(v * 5 + seed) * 1.2 * S, foot - 58 * S * v];
  const clouds: (Clump & { from: number })[] = [];
  const cloud = (v: number, dx: number, dy: number, rx: number, ry: number, up1 = 0) => {
    const [x, y] = up(v);
    clouds.push({ x: x + dx * S, y: y + dy * S, rx: rx * S, ry: ry * S, up: up1, from: v });
  };
  const s = Math.sign(lean);
  cloud(.52, -s * between(r, 15, 18), -3, between(r, 10, 12), 5.5, -.1);
  cloud(.62, s * between(r, 16, 19), -2, between(r, 12, 14), 6, -.08);
  cloud(.78, -s * between(r, 11, 14), -5, between(r, 13, 15), 7);
  cloud(.88, s * between(r, 13, 16), -6, between(r, 14, 16), 7.5);
  cloud(1, -s * between(r, 2, 4), -9, between(r, 14, 16), 8.5, .1);
  cloud(1, s * between(r, 6, 8), -15, between(r, 9, 11), 6.5, .16);
  // Limbs out to their clouds, behind the needles.
  for (const c of clouds) { const [x, y] = up(Math.max(.3, c.from - .12)); p.limb(x, y, c.x, c.y + 2, 2.4 * S, 1.4, warm, [0, 1, 2]); }
  for (let v = 0; v < 1; v += .008) {
    const [x, y] = up(v), t = (6.2 - 3.4 * v) * S, hot = v > .3;
    for (let k = 0; k < Math.round(t); k++) {
      const a = k / t;
      p.put(x - t / 2 + k, y, hot ? warm : bark, hot ? (a < .3 ? 4 : a < .65 ? 3 : 1) : a < .3 ? 3 : a < .7 ? 2 : 0);
    }
  }
  // Plates of bark, and where the old bark gives way to the warm.
  for (let j = 0; j < 8; j++) {
    const v = .04 + j * .055, [x, y] = up(v), side = j % 2 ? .8 : -1.2;
    p.put(x + side * S, y, v > .3 ? warm : bark, v > .3 ? 1 : 0); p.put(x + side * S, y - 1, v > .3 ? warm : bark, v > .3 ? 1 : 0); p.put(x + side * S + 1, y, v > .3 ? warm : bark, v > .3 ? 1 : 0);
  }
  for (const [dx, t] of [[-4, 2], [-3, 3], [3, 1], [4, 0]] as const) p.put(fx + dx * S, foot, bark, t);
  for (const c of clouds) {
    // Each cloud a flat table of smaller tufts, wide below and heaped in the middle.
    const parts: Clump[] = [];
    for (const [ox, oy, q] of [[0, -.5, .5], [-.36, -.3, .46], [.38, -.26, .46], [-.7, .12, .36], [.72, .16, .36], [-.3, .3, .4], [.26, .36, .42]] as const) {
      parts.push({ x: c.x + (ox + between(r, -.08, .08)) * c.rx, y: c.y + (oy * 1.5 + between(r, -.16, .16)) * c.ry, rx: c.rx * q * between(r, .92, 1.12), ry: c.ry * between(r, .58, .72), up: (c.up ?? 0) + (oy < 0 ? .14 : -.06) });
    }
    crown(p, r, m, parts, { whole: { ...c, rx: c.rx * 1.1, ry: c.ry * 1.15 }, dabs: NEEDLES, gap: 2.8, base: 1.9, contrast: 3.9, share: .5, most: 6, crease: .34 });
  }
  p.prune(m);
  p.tidy(2, m);
  p.edge(m, 0, up(.8)[0], up(1)[1] - 6);
  return p.sprite(fx, foot);
}

/** A white trunk forking into an airy crown that the light comes through. */
export function birch(seed: number, size = 1): Sprite {
  const r = dice(seed * 7 + 3), w = Math.round(48 * size + 8), h = Math.round(70 * size + 4), p = new Paint(w, h), S = size;
  const white = p.use(P.birch), m = p.use(P.leaf), foot = h - 3, cx = w / 2 + between(r, -2, 2), bend = between(r, -3, 3) * S;
  const x = (v: number) => cx + bend * v * v * 1.4, y = (v: number) => foot - 52 * S * v;
  const limb = (v: number, dx: number, dy: number) => p.limb(x(v), y(v), x(v) + dx * S, y(v) - dy * S, 2, 1, white, [1, 3]);
  limb(.42, -10, 13); limb(.5, 11, 12); limb(.64, -8, 11); limb(.7, 8, 12);
  for (let v = 0; v < .95; v += .009) {
    const t = Math.max(1, (4.6 - 3 * v) * S), n = Math.round(t);
    for (let k = 0; k < n; k++) p.put(x(v) - t / 2 + k, y(v), white, k === n - 1 ? 1 : k === 0 && n > 2 ? 4 : 3);
  }
  // The black marks, each a dash in from one edge.
  for (let v = .03, k = 0; v < .6; v += between(r, .05, .085), k++) {
    const left = k % 2 === 0, bx = x(v) - 2 * S;
    p.put(bx + (left ? 0 : 2 * S), y(v), white, 0); p.put(bx + (left ? 1 : 3 * S), y(v), white, 0);
  }
  p.put(cx - 3 * S, foot, white, 1); p.put(cx + 2.4 * S, foot, white, 0);
  const whole: Clump = { x: x(.85), y: y(.92), rx: 21 * S, ry: 25 * S }, clumps: Clump[] = [];
  const add = (dx: number, dy: number, rx: number, ry: number, up = 0) => clumps.push({ x: whole.x + (dx + between(r, -1.2, 1.2)) * S, y: whole.y + (dy + between(r, -1.2, 1.2)) * S, rx: rx * S, ry: ry * S, up });
  add(0, -17, 8, 7, .1); add(-8, -11, 8, 6.5, .08); add(8, -9, 8, 6.5); add(0, -5, 9, 7);
  add(-14, -1, 7.5, 6.5, .05); add(14, 1, 7, 6.5, -.05); add(-6, 5, 7.5, 6); add(7, 7, 8, 6, -.05);
  add(-15, 10, 6, 6.5); add(15, 11, 5.5, 6.5, -.1); add(-5, 14, 5, 5, -.1);
  crown(p, r, m, clumps, { whole, dabs: SMALL, gap: 2.5, base: 1.75, contrast: 3.6, share: .34, most: 5 });
  // Twigs that hang from the lowest clumps.
  for (const c of clumps.slice(4)) for (let k = 0; k < 3; k++) {
    const tx = c.x + (k - 1) * c.rx * .55 + between(r, -1, 1), n = Math.round(between(r, 2, 5) * S);
    for (let j = 0; j < n; j++) { p.put(tx, c.y + c.ry * .8 + j, m, k === 0 ? 3 : k === 1 ? 2 : 1); if (j < n - 1) p.put(tx + 1, c.y + c.ry * .8 + j, m, k === 0 ? 2 : 1); }
  }
  p.prune(m);
  p.tidy(2, m);
  p.edge(m, 0, whole.x, whole.y);
  return p.sprite(cx, foot);
}

/** A broad round tree, heaped with leaves. */
export function oak(seed: number, size = 1): Sprite {
  const r = dice(seed * 11 + 4), w = Math.round(66 * size + 6), h = Math.round(72 * size + 4), p = new Paint(w, h), S = size;
  const bark = p.use(P.bark), m = p.use(P.leaf), cx = w / 2, foot = h - 3;
  p.limb(cx, foot - 26 * S, cx, foot, 7 * S, 9 * S, bark, [0, 1, 1, 2, 3]);
  p.limb(cx - 1, foot - 14 * S, cx - 15 * S, foot - 28 * S, 4 * S, 3 * S, bark, [0, 1, 2]);
  p.limb(cx + 1, foot - 15 * S, cx + 15 * S, foot - 27 * S, 4 * S, 3 * S, bark, [0, 1, 2]);
  for (const [dx, t] of [[-6, 2], [-5, 3], [5, 0], [6, 0]] as const) p.put(cx + dx * S, foot, bark, t);
  for (const [dx, a, b] of [[-1.5, 4, 11], [1.5, 7, 15]] as const) for (let j = a; j < b; j++) p.put(cx + dx * S, foot - j * S, bark, 0);
  const whole: Clump = { x: cx, y: foot - 38 * S, rx: 29 * S, ry: 26 * S }, clumps: Clump[] = [];
  const add = (dx: number, dy: number, q: number, up = 0) => clumps.push({ x: cx + (dx + between(r, -1.5, 1.5)) * S, y: whole.y + (dy + between(r, -1.5, 1.5)) * S, rx: q * S * 1.12, ry: q * S * .92, up });
  add(3, -17, 11, .06); add(-10, -13, 11, .1); add(14, -10, 10.5); add(-19, -3, 10, .06); add(1, -5, 12, .06);
  add(20, 1, 9.5, -.04); add(-11, 5, 10.5, .02); add(9, 7, 11, -.03); add(-20, 9, 7.5, -.03); add(-2, 13, 9, -.1); add(19, 11, 7.5, -.12);
  crown(p, r, m, clumps, { whole, dabs: LEAVES, gap: 2.9, base: 1.5, contrast: 3.9, share: .36, most: 5, crease: .4 });
  p.prune(m);
  p.tidy(2, m);
  p.edge(m, 0, whole.x, whole.y);
  return p.sprite(cx, foot);
}

/** The Old Willow: a gnarled trunk with a hollow under curtains of hanging leaves. */
export function willow(): Sprite {
  const r = dice(77), w = 134, h = 122, p = new Paint(w, h), bark = p.use(P.bark), m = p.use(P.willow), cx = 66, foot = h - 5;
  const top = 34;
  // A curtain hangs from the crown: strands side by side, each a wavy thread of leaves, longer at the outside.
  const curtain = (x0: number, x1: number, y0: (u: number) => number, long: (u: number) => number, light: number, gaps: number) => {
    let hung = 0, tuft = 0, len = 0, tone = 0, sway = 0;
    for (let x = x0; x <= x1; x++) {
      const u = (x - x0) / (x1 - x0);
      if (hung-- <= 0) { hung = 2 + Math.floor(r() * 2.4); tuft = r() < gaps ? 0 : 1; len = between(r, .8, 1.08); tone = between(r, -.7, .7); sway = r() * 6; }
      if (!tuft) continue;
      const n = long(u) * len, from = y0(u), sun = light - (x - cx) / 62;
      for (let j = 0; j < n; j++) {
        const v = j / n, xx = x + Math.sin(j * .16 + sway) * .9 * v * 1.4;
        // The tip narrows to its left strand alone.
        if (v > .86 && hung > 0 && hung !== 2) continue;
        const bead = Math.floor((j + sway * 3) / 4) % 2;
        const t = 2.1 + sun * 1.35 + tone + (hung === 0 ? -1.15 : .35) - v * 1.25 + (bead ? .4 : -.25) + (v < .12 ? .5 : 0);
        p.put(xx, from + j, m, Math.max(0, Math.min(5, t)));
      }
    }
  };
  const dome = (half: number, drop: number) => (u: number) => top + drop + (Math.abs(u - .5) * 2) ** 2.2 * half;
  curtain(cx - 42, cx + 42, dome(8, -2), u => 38 + 14 * Math.abs(u - .5) * 2, -1.15, .3);
  // The trunk: two twisted stems grown into one, over spread roots.
  for (let y = 0; y < 51; y++) {
    const v = y / 58, half = 9 - 3.4 * Math.sin(v * 2.6) + (v < .14 ? (.14 - v) * 46 : 0), mid = cx + Math.sin(v * 3.2) * 3.5;
    for (let x = -Math.round(half); x <= half; x++) {
      const a = x / half, twist = Math.sin(x * .95 + y * .2 + Math.sin(y * .13) * 2);
      let t = a < -.62 ? 4 : a < -.1 ? 3 : a < .5 ? 2 : 1;
      if (twist > .72) t -= 1; if (twist < -.9) t -= 2;
      if (a > .8) t = 0;
      p.put(mid + x, foot - y, bark, t);
    }
  }
  for (const [dx, dy, ex, ey] of [[-8, 2, -19, 1], [-4, 0, -10, 4], [6, 1, 18, 2], [3, 0, 8, 4]] as const) p.limb(cx + dx, foot - 3 - dy, cx + ex, foot - 3 + ey, 4, 2, bark, dx < 0 ? [1, 2, 4] : [0, 1, 2]);
  p.limb(cx - 3, foot - 44, cx - 34, foot - 66, 7, 4, bark, [0, 1, 2, 3]);
  p.limb(cx + 3, foot - 44, cx + 34, foot - 64, 7, 4, bark, [0, 1, 1, 3]);
  // The hollow.
  for (let y = -6; y <= 6; y++) for (let x = -4; x <= 4; x++) {
    const d = (x / 3.8) ** 2 + (y / 6) ** 2;
    if (d <= 1) p.put(cx + 1 + x, foot - 20 + y, bark, 0); else if (d <= 1.7) p.put(cx + 1 + x, foot - 20 + y, bark, x < 0 || y > 0 ? 4 : 1);
  }
  curtain(cx - 61, cx - 22, u => top + 10 - u * 12, u => 60 - u * 18, .1, .14);
  curtain(cx + 22, cx + 60, u => top - 2 + u * 13, u => 42 + u * 17, .1, .14);
  curtain(cx - 26, cx - 8, () => top + 2, u => 33 - u * 12, .15, .22);
  curtain(cx - 13, cx + 13, () => top + 2, u => 33 + 5 * Math.sin(u * 7), -.35, .06);
  curtain(cx + 8, cx + 27, () => top + 2, u => 18 + u * 16, 0, .22);
  const whole: Clump = { x: cx, y: top, rx: 62, ry: 32 }, clumps: Clump[] = [];
  const add = (dx: number, dy: number, rx: number, ry: number, up = 0) => clumps.push({ x: cx + dx, y: top + dy, rx, ry, up });
  add(-6, -21, 21, 11, .1); add(18, -18, 20, 11); add(-28, -14, 19, 12, .1); add(38, -9, 17, 12, -.02); add(4, -9, 20, 12, .05);
  add(-46, 0, 15, 11, .05); add(-20, -2, 17, 11, .02); add(26, -1, 17, 11, -.05); add(49, 4, 12, 10, -.1); add(3, 3, 14, 9, -.05);
  crown(p, r, m, clumps, { whole, dabs: LEAVES, gap: 3, base: 1.8, contrast: 3.5, share: .36, most: 5 });
  // Strands that spill over the crown's own heaps.
  for (const c of clumps) for (let k = 0; k < 6; k++) {
    const x = c.x + (k / 5 - .5) * c.rx * 1.7 + between(r, -1, 1), n = between(r, 6, 13), y0 = c.y + c.ry * .35 + Math.abs(k - 2.5), t = 3.3 - (x - cx) / 46 + between(r, -.5, .5);
    for (let j = 0; j < n; j++) { const v = j / n; p.put(x, y0 + j, m, t - v * 1.6); if (v < .7) p.put(x + 1, y0 + j, m, t - 1.3 - v * 1.2); }
  }
  p.prune(m);
  p.tidy(1, m);
  p.edge(m, 0, cx, top + 10);
  return p.sprite(cx, foot);
}
