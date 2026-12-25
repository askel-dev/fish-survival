import { MODELS, PART, RIG, flesh, jawOf, smin } from '../src/film-sculpt';
import { Clay, STRIDE, ball, sculpt, sheet, stalk, type Mesh, type Shape } from '../src/film-mesh';
import type { V3 } from '../src/film-space';

/*
 * The props that the key art needs and the opening film doesn't have. Everything here is painted by the film's shaders: a
 * corner with v at FACE has the colour it is given.
 */
const FACE = .3;

/* ------------------------------------------------------------------ pieces of the cast */

/** Only the triangles of a mesh that `keep` wants, by what they are made of and where they are. */
function only({ corners, faces }: Mesh, keep: (part: number, at: V3) => boolean): Mesh {
  const out: number[] = [];
  for (let i = 0; i < faces.length; i += 3) if ([0, 1, 2].every(k => { const c = faces[i + k] * STRIDE; return keep(Math.round(corners[c + 6]), [corners[c], corners[c + 1], corners[c + 2]]); })) out.push(faces[i], faces[i + 1], faces[i + 2]);
  return { corners, faces: Uint32Array.from(out) };
}
function joined(a: Mesh, b: Mesh): Mesh {
  const corners = new Float32Array(a.corners.length + b.corners.length), faces = new Uint32Array(a.faces.length + b.faces.length);
  corners.set(a.corners); corners.set(b.corners, a.corners.length); faces.set(a.faces); faces.set(b.faces.map(i => i + a.corners.length / STRIDE), a.faces.length);
  return { corners, faces };
}
const flatly = (out: Clay, v = FACE): Mesh => { const m = out.done(); for (let i = 0; i < m.corners.length; i += STRIDE) m.corners[i + 9] = v; return m; };

/** A ring, 1 across from its middle to the middle of its rim, lying flat. */
function halo(): Mesh {
  const out = new Clay(), n = 64, m = 14, r = .17;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) {
    const a = j / n * Math.PI * 2, b = i / m * Math.PI * 2, way: V3 = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
    const c = out.corner([Math.cos(a) + way[0] * r, way[1] * r, Math.sin(a) + way[2] * r], way, PART.coral);
    if (i && j) { out.face(c - m - 2, c - m - 1, c); out.face(c - m - 2, c, c - 1); }
  }
  return flatly(out);
}
/** Every other feather of a wing, so that the two halves are inked apart. It grows from 0 and goes up and back; `s` is the side it is on. */
function wing(s: 1 | -1, half: 0 | 1): Mesh {
  const out = new Clay();
  for (const [row, n, long, w] of [[0, 6, 1.7, .21], [1, 5, .95, .19]] as const) for (let i = 0; i < n; i++) {
    if ((i + row) % 2 !== half) continue;
    const k = i / (n - 1), a = 1.62 + k * 1.15 + row * .05, l = long * (1 - .5 * k ** 1.3), x = -.05 - k * .34, y = .12 - k * .1, dx = Math.cos(a), dy = Math.sin(a);
    const spot = (f: number, side: number): V3 => [x + dx * l * f - dy * w * side, y + dy * l * f + dx * w * side, s * (.06 + row * .1 + i * .012 + f * l * .42)];
    sheet(out, [spot(0, .4), spot(0, 0), spot(0, -.4)], [spot(.1, .6), spot(.55, 1), spot(.86, .82), spot(1, 0), spot(.86, -.82), spot(.55, -1), spot(.1, -.6)], .05, PART.coral, 20, 5);
  }
  return flatly(out);
}
/** A drop of sweat, 2 across, with its point up. */
function drop(): Mesh {
  const out = new Clay(), n = 20, m = 20;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) {
    const a = j / n * Math.PI, b = i / m * Math.PI * 2, y = Math.cos(a), top = Math.max(0, y), r = Math.sin(a) * (1 - top) ** .6;
    const c = out.corner([Math.cos(b) * r, y + top * 1.1, Math.sin(b) * r], [Math.cos(b) * Math.sin(a), y, Math.sin(b) * Math.sin(a)], PART.coral);
    if (i && j) { out.face(c - m - 2, c - m - 1, c); out.face(c - m - 2, c, c - 1); }
  }
  return flatly(out);
}
/** What shines on a drop that is seen from x: a long gleam and a small one. */
function gleam(): Mesh {
  const out = new Clay(), n = 10, m = 18;
  for (const [a0, b0, tall, wide] of [[1.2, .42, .5, .24], [2.05, -.5, .19, .2]] as const) for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) {
    const f = j / n, c = i / m * Math.PI * 2, a = a0 + Math.cos(c) * f * tall, b = b0 + Math.sin(c) * f * wide, y = Math.cos(a), top = Math.max(0, y), r = Math.sin(a) * (1 - top) ** .6 + .03;
    const k = out.corner([Math.cos(b) * r, y + top * 1.1, Math.sin(b) * r], [Math.cos(b) * Math.sin(a), y, Math.sin(b) * Math.sin(a)], PART.coral);
    if (i && j) { out.face(k - m - 2, k - m - 1, k); out.face(k - m - 2, k, k - 1); }
  }
  return flatly(out);
}
/** A short stroke of a pen, seen from x, that goes round something 1 away. */
function dash(): Mesh {
  const out = new Clay(), spot = (a: number): V3 => [0, Math.cos(a), Math.sin(a)];
  for (const s of [1, -1]) stalk(out, [spot(0), spot(.11 * s), spot(.24 * s)], .034, .02, PART.coral, 10, 8);
  return flatly(out);
}
/** A ribbon tied in a bow, 2 across. */
function bow(): Mesh {
  const out = new Clay();
  for (const s of [1, -1]) {
    sheet(out, [[0, .1, 0], [0, 0, 0], [0, -.1, 0]], [[.2 * s, .22, .1], [.75 * s, .55, .22], [1.05 * s, .32, .1], [1.05 * s, -.12, .1], [.7 * s, -.34, .22], [.2 * s, -.2, .1]], .12, PART.coral, 18, 6);
    sheet(out, [[-.08, -.02, .02], [.08, -.02, .02]], [[.12 * s, -.3, .1], [.24 * s, -1.2, .16], [.46 * s, -1.02, .16], [.62 * s, -1.25, .16], [.3 * s, -.25, .1]], .05, PART.coral, 18, 6);
  }
  stalk(out, [[-.17, 0, .14], [0, 0, .2], [.17, 0, .14]], .19, .19, PART.coral, 6, 9);
  return flatly(out);
}
/** A flower 2 across that faces z: its petals, what is in the middle of it, and a stem 1 high. */
function petals(): Mesh {
  const out = new Clay(), n = 6;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + .3, x = Math.cos(a), y = Math.sin(a), spot = (f: number, side: number, z: number): V3 => [x * f - y * side, y * f + x * side, z];
    sheet(out, [spot(.12, .16, 0), spot(.1, 0, 0), spot(.12, -.16, 0)], [spot(.2, .2, .02), spot(.62, .44, .2), spot(.93, .27, .16), spot(1.02, 0, .1), spot(.93, -.27, .16), spot(.62, -.44, .2), spot(.2, -.2, .02)], .07, PART.coral, 18, 6);
  }
  return flatly(out);
}
const heart = (): Mesh => { const out = new Clay(); ball(out, [0, 0, .12], .3, PART.coral, 14); return flatly(out); };
const stem = (): Mesh => { const out = new Clay(); stalk(out, [[0, 0, 0], [.03, .5, .03], [0, 1, 0]], .045, .035, PART.coral, 6, 6); return flatly(out); };
/** The bones of a fish, about as long as it was: a skull with a hole for its eye, a spine, ribs and a tail. Its nose is at 1. */
function bones(): Mesh {
  const out = new Clay();
  // Blunt behind and pointed ahead, with a mouth that is a little open.
  const skull: Shape = (x, y, z) => {
    const f = (x - .32) / .7, tall = .46 * Math.sqrt(Math.max(.02, 1 - Math.max(0, f) ** 1.7)), head = Math.max((Math.hypot(y / tall, z / .17) - 1) * .17, .3 + .12 * Math.cos(y * 7) - x, x - 1);
    return Math.max(head, .125 - Math.hypot(x - .58, y - .1), Math.min(x - .66, .035 + (x - .66) * .16 - Math.abs(y + .13)));
  };
  sculpt(out, skull, { from: [.05, -.6, -.3], to: [1.1, .6, .3], cell: .025 }, PART.coral);
  stalk(out, [[.35, .02, 0], [-.3, .05, 0], [-1.05, 0, 0]], .075, .055, PART.coral, 12, 8);
  for (let i = 0; i < 5; i++) { const x = .12 - i * .22, l = .5 * (1 - (i / 6) ** 1.6); for (const s of [1, -1]) stalk(out, [[x, .03, 0], [x - .05, s * l * .6, 0], [x - .16, s * l, 0]], .06, .042, PART.coral, 6, 7); }
  for (const s of [1, -1]) for (const k of [0, 1, 2]) stalk(out, [[-1.02, 0, 0], [-1.25 - k * .06, s * (.42 - k * .13), 0], [-1.5 - k * .02, s * (.68 - k * .2), 0]], .06, .042, PART.coral, 6, 7);
  return flatly(out);
}

/** The fish with a hammerhead in it, down to where its tail begins: the hammer stands up in it, and the skin has to go round. */
function stuffed(): Mesh {
  const out = new Clay(), top: V3 = [-.32, .7, .3], foot: V3 = [-.14, -.8, .3], mid: V3 = [-.23, -.05, .3];
  const bar = ([ax, ay, az]: V3, [bx, by, bz]: V3, r0: number, r1: number): Shape => {
    const mx = bx - ax, my = by - ay, mz = bz - az, m = mx * mx + my * my + mz * mz;
    return (x, y, z) => { const h = Math.min(1, Math.max(0, ((x - ax) * mx + (y - ay) * my + (z - az) * mz) / m)); return Math.hypot(x - ax - mx * h, y - ay - my * h, z - az - mz * h) - r0 - (r1 - r0) * h; };
  };
  const up = bar(mid, top, .21, .14), down = bar(mid, foot, .21, .14), neck = bar([.6, -.08, .1], mid, .14, .17), eye = ([ex, ey, ez]: V3): Shape => (x, y, z) => Math.hypot(x - ex, y - ey, z - ez) - .3, over = eye(top), under = eye(foot);
  const swollen: Shape = (x, y, z) => smin(flesh(x, y, z), smin(smin(smin(up(x, y, z), down(x, y, z), .05), Math.min(over(x, y, z), under(x, y, z)), .08), neck(x, y, z), .1), .07);
  // Its face stays as it was.
  sculpt(out, (x, y, z) => (x > .52 ? flesh : swollen)(x, y, z), { from: [-1.2, -1.3, -.6], to: [1.2, 1.2, .8], cell: .025 }, PART.body, jawOf(RIG.fish, .3));
  // The fins along its middle, with the crest pushed up by what is under it.
  const fins = only(MODELS.fish(), (part, at) => part === PART.fishEye || part === PART.fin && Math.abs(at[2]) < .09), corners = fins.corners.slice();
  for (let i = 0; i < corners.length; i += STRIDE) if (corners[i + 6] === PART.fin) {
    if (corners[i + 1] > 0) corners[i + 1] += .15 * Math.exp(-(((corners[i] + .25) / .6) ** 2)) * Math.min(1, corners[i + 1] / .4); else if (corners[i] > -.8) corners[i] = -.8 + (corners[i] + .8) * .4;
  }
  return joined(out.done(), { corners, faces: fins.faces });
}

/** The fish as round as it gets: a ball under its chin, with its tail and its crest moved out to where the skin now is. */
function full(): Mesh {
  const out = new Clay();
  sculpt(out, (x, y, z) => smin(flesh(x, y, z), Math.hypot(x + .38, y + .27, z) - .94, .145), { from: [-1.5, -1.4, -1.1], to: [1.2, .9, 1.1], cell: .027 }, PART.body, jawOf(RIG.fish, .3));
  const rest = only(MODELS.fish(), part => part !== PART.body), corners = rest.corners.slice();
  for (let i = 0; i < corners.length; i += STRIDE) if (corners[i + 6] === PART.fin) {
    if (corners[i] < -.8) { corners[i] = -.8 + (corners[i] + .8) * .72 - .16; corners[i + 1] -= .24; }
    if (Math.abs(corners[i + 2]) > .25) corners[i + 2] *= 1.28;
  }
  return joined(out.done(), { corners, faces: rest.faces });
}

const shark = MODELS.shark();
const tall = (part: number, at: V3): boolean => part === PART.blade && at[1] > .6 && at[0] > -1 && Math.abs(at[2]) < .2;
const eyes = (s: number): Mesh => only(shark, (part, at) => part === PART.sharkEye && at[2] * s > 0);

export const EXTRA: Readonly<Record<string, () => Mesh>> = {
  // The hammerhead with its eyes out, so that each can look where it wants, and its tall fin off, so that it can be turned. Its tail and the small fins would only stick out behind it as spikes.
  blind: () => only(shark, (part, at) => part !== PART.sharkEye && !tall(part, at) && !(part === PART.blade && at[0] < -1.5)), tall: () => only(shark, tall), eyeL: () => eyes(-1), eyeR: () => eyes(1),
  sharkTail: () => only(shark, (part, at) => at[0] < -2.3 && part !== PART.sharkEye && !(part === PART.blade && Math.abs(at[2]) > .16)),
  // What sticks out of a mouth: no eyes, and none of the fins that hang between the teeth.
  leftover: () => only(MODELS.fish(), (part, at) => at[0] < .4 && (part === PART.body || part === PART.fin && Math.abs(at[2]) < .09)), stuffed, full,
  // Its face alone, for where its fins would be in the way.
  fishFace: () => only(MODELS.fish(), (part, at) => at[0] > -.92 && (part === PART.body || part === PART.fishEye)),
  petals, heart, stem, drop, gleam, dash, halo, wingL0: () => wing(-1, 0), wingL1: () => wing(-1, 1), wingR0: () => wing(1, 0), wingR1: () => wing(1, 1), bow, bones,
};
