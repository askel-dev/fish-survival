import { EYE } from '../src/film-sculpt';
import { add, cross, scale, sub, unit, type V3 } from '../src/film-space';
import type { Bit, Body, Look, View } from '../src/film-stage';
import { TAU, clamp, hash, lerp, smooth } from '../src/grid';
import { SMALL } from './art-icon';
import { STACK, WIDE, drawn } from './art-logo';
import { GOLD, INK, PAPER, REEF, growing, hex, hunter, prop, turned, type Hunter } from './art-pose';

/*
 * Key art for "Sorry I Ate You", posed with the cast of the opening film and inked as it is, with the logo over it. Each piece goes round in
 * LOOP seconds, and is at its best at its `still`.
 */
export const LOOP = 6;
/** Draws one view, as big as asked in the art's own measure. */
export type Shoot = (view: View, w: number, h: number) => CanvasImageSource;
/** `calm` is for what doesn't move. */
export interface Art { readonly label: string; readonly calm?: boolean; readonly w: number; readonly h: number; readonly still: number; paint(g: CanvasRenderingContext2D, shoot: Shoot, t: number): void }

const FOAM = hex('#d8fff4'), CORALS = [hex('#f0607e'), hex('#ff8a5c'), hex('#b45fc0'), hex('#f7b24a')], WEED = [hex('#3f8a4e'), hex('#2f6d57'), hex('#7aa845')], FRY = [hex('#7d6be0'), hex('#3fa9e8'), hex('#c98bea'), hex('#59c7c0')], MOSS = [hex('#4f8f76'), hex('#8c5a9a')];
const specks = (at: V3, n: number, wide: number, size: number, seed = 0): Bit[] => Array.from({ length: n }, (_, i) => ({ at: [0, 1, 2].map(k => at[k] + (hash(i, seed + k) - .5) * 2 * wide) as unknown as V3, size: size * lerp(.5, 1.4, hash(i, seed + 5)), hue: FOAM, kind: 'speck' }));
const bubble = (at: V3, size: number): Bit => ({ at, size, hue: hex('#c9fbf0'), kind: 'bubble' });
const bed = (y: number, hue = hex('#e9cf98')): Body => prop('sand', [0, y, 0], { size: 170, hue });
/** Waves that come round again after a loop, `n` of them. */
const sway = (t: number, n: number, off = 0): number => Math.sin(t / LOOP * TAU * n + off);
/** From 0 to 1 and back, `at` its height and `long` how long it stays. */
const beat = (t: number, from: number, till: number, soft = .12): number => smooth((t - from) / soft) * (1 - smooth((t - till) / soft));
const loaded = async ({ svg, w, h }: ReturnType<typeof drawn>) => { const picture = new Image(); picture.src = `data:image/svg+xml,${encodeURIComponent(svg)}`; await picture.decode(); return { picture, w, h }; };
export const [stack, strip, small] = await Promise.all([drawn(STACK), drawn(WIDE), { svg: SMALL, w: 64, h: 64 }].map(loaded));
/** Where the logo goes: its middle, and how wide it is. */
export interface Sign { readonly logo: typeof stack; readonly x: number; readonly y: number; readonly wide: number }
export function sign(g: CanvasRenderingContext2D, { logo: { picture, w, h }, x, y, wide }: Sign): void { const tall = wide * h / w; g.drawImage(picture, x - wide / 2, y - tall / 2, wide, tall); }
export const plain = (label: string, w: number, h: number, still: number, view: (t: number) => View, logo?: Sign): Art => ({ label, w, h, still, paint: (g, shoot, t) => { g.drawImage(shoot(view(t), w, h), 0, 0, w, h); if (logo) sign(g, logo); } });
/** The name on its own, with nothing behind it. */
const alone = (label: string, logo: typeof stack): Art => { const w = 1600, m = 40, h = Math.round((w - m * 2) * logo.h / logo.w) + m * 2; return { label, calm: true, w, h, still: 0, paint: g => { g.clearRect(0, 0, w, h); sign(g, { logo, x: w / 2, y: h / 2, wide: w - m * 2 }); } }; };
/** All of it a quarter round. The hills far off are drawn by the compass, and where that starts over, against x, they don't meet. */
function quarter(v: View): View {
  const q = (p: V3): V3 => [p[2], p[1], -p[0]], { look } = v;
  return { ...v, from: q(v.from), to: q(v.to), look: { ...look, sun: q(look.sun), back: q(look.back), lamp: q(look.lamp ?? look.sun) }, bodies: v.bodies.map(b => ({ ...b, at: q(b.at), aim: q(b.aim ?? [1, 0, 0]) })), bits: v.bits?.map(b => ({ ...b, at: q(b.at), pull: b.pull && q(b.pull) })) };
}

export const WATER: Look = { ...REEF, top: hex('#a6f2dc'), mid: hex('#22a2b6'), low: hex('#0e3f78'), sun: [-.8, .62, -.12], rays: .9, disc: 1, ridge: 1, wet: 0, near: 24, far: 70, lamp: [.7, .7, .35], back: [-.6, .7, .3], hatch: .35 };
/** Eyes that both look to the same side of whoever they look at: to the left if `x` is less than 0. */
const glance = (x: number, y: number, pupil: number, lid: number, brow = 0): Pick<Hunter, 'left' | 'right'> => ({ left: { eyes: [-x, y, pupil, lid], brow }, right: { eyes: [x, y, pupil, lid], brow } });

/** Which side of the picture something is on: 1 is the right. */
type Side = 1 | -1;
/** Where something is on a hammerhead: how far ahead, how far up, and how far to that `side` of it. */
const upon = (at: V3, aim: V3, side: Side) => { const x = unit(aim), z = unit([x[2], 0, -x[0]]), y = cross(x, z); return (ahead: number, up: number, aside: number): V3 => add(at, add(add(scale(x, ahead), scale(y, up)), scale(z, aside * side))); };
interface Shifty { readonly at: V3; readonly aim: V3; readonly side: Side; readonly pop: number; /** Where it is seen from. */ readonly from: V3; /** Who it has to have a look at, if it isn't you. */ readonly who?: V3; /** Where on its forehead it sweats. */ readonly bead?: number; /** How far apart the strokes are. */ readonly gap?: number }
/**
 * Nobody saw anything. What it did is on that `side` of it, and it looks as far the other way as its eyes go. Once in a loop it has to
 * know whether you are still there. Comes with sweat, and with strokes that shake over its eyes.
 */
function shifty({ at, aim, side, pop, from, who = from, bead = .98, gap = .09 }: Shifty, t: number): { face: Pick<Hunter, 'left' | 'right' | 'jaw' | 'sorry' | 'pop'>; tells: Body[] } {
  const on = upon(at, aim, side), peek = beat(t, 2.4, 3.3, .07), shy = 1 - peek, hang = .12, ahead = Math.atan2(aim[2], aim[0]), climb = Math.asin(unit(aim)[1]);
  const round = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const look = (s: Side): Hunter['left'] => {
    const eye = on(EYE.shark[0], 0, -s * side * EYE.shark[2]), [x, , z] = sub(from, eye), [wx, wy, wz] = sub(who, eye);
    const off = round(Math.atan2(z, x) - ahead) + side * (.93 + .02 * sway(t, 50)), back = lerp(round(Math.atan2(z, x) - ahead), round(Math.atan2(wz, wx) - ahead), .5), up = .7 * Math.sin(Math.atan2(wy, Math.hypot(wx, wz)) - climb);
    return { eyes: [0, lerp(.02, clamp(up, -.35, .35), peek), lerp(1.9, 1.2, peek), lerp(-.05, .3, peek)], turn: lerp(off, back, peek) };
  };
  const u = (t / LOOP + .3) % 1, sweat = { aim, roll: -side * .2, size: .25 * smooth(u * 9) * (1 - smooth((u - .93) / .07)) }, drop = on(4.66, .1 - .34 * u ** 3, bead), twitch = Math.floor(t * 8) % 2;
  return {
    face: { left: look(-1), right: look(1), jaw: .18, sorry: [hang, .03 + .012 * shy * sway(t, 25), .22, .15], pop: [pop, 1] },
    tells: [prop('drop', drop, { ...sweat, hue: hex('#6fcdf2') }), prop('gleam', drop, { ...sweat, hue: hex('#ffffff') }),
      ...([1, -1] as const).flatMap(s => [0, 1, 2].map(k => prop('dash', on(EYE.shark[0] + .5 * pop, EYE.shark[1] + .12 * pop - hang, s * EYE.shark[2]), { aim, roll: -s * side * (.42 + k * .03 + twitch * .14), size: (.5 + k * gap) * smooth(shy * 2 - 1), hue: INK })))],
  };
}
/** The hammerhead, turned away by `yaw`, with what is left of somebody in the corner of its mouth on that `side`, `size` as big as it was. */
function caught(at: V3, yaw: number, side: Side, from: V3, t: number, fin = 0, size = .84): Body[] {
  const aim = unit([1, 0, yaw]), on = upon(at, aim, side), { face, tells } = shifty({ at, aim, side, pop: 1, from }, t);
  return [...hunter({ at, aim, fin, ...face }), ...tells,
    prop('leftover', on(2.83, -.55, .87), { like: 'fish', aim: sub(on(-.91, .1, -.51), at), roll: side * 1.1, size, swim: [0, 0, side * (.5 + .05 * sway(t, 3)), .05 * sway(t, 2)], flutter: .6 })];
}
export function guilty(t: number): View {
  const eye = { from: [10.6, -1.12, 0] as V3, to: [3, -1.12, 0] as V3, fov: 36 }, up = (t / LOOP * 2) % 1;
  return quarter({
    ...eye, look: WATER,
    bodies: [...caught([0, .05, -.7], .22, 1, eye.from, t),
      // Witnesses.
      ...Array.from({ length: 9 }, (_, i) => prop('fry', [-4 - hash(i, 3) * 3, -.75 + hash(i, 1) * 1.1 + .06 * sway(t, 2, i), (i % 2 ? 1 : -1) * (7.2 + hash(i, 2) * 1.5)], { aim: [.3, .1, i % 2 ? 1 : -1], size: .27, swim: [t / LOOP * TAU * 12 + i, 1, 0, 0], hue: FRY[i % 4], flutter: .4 }))],
    bits: [...specks([5, 0, 0], 50, 4, .014), ...[0, .33, .66].map((k, i) => { const u = (up + k) % 1; return bubble([4.7, -.2 + u * 2.6, -1.35 - .12 * i + .06 * Math.sin(u * 9 + i)], [.12, .07, .05][i] * smooth(u * 6)); })],
  });
}

/** Where its flowers are from where it holds them, how big and which colour. */
const BUNCH: readonly (readonly [number, number, number, number, V3])[] = [[1.25, .27, .9, .46, hex('#ff6f91')], [1.9, 0, .8, .5, hex('#ffd23f')], [2.15, -.7, .7, .42, hex('#ff8a5c')], [1.4, -.5, 1.1, .48, hex('#c77dff')], [1.7, -1.22, .8, .4, hex('#fff4f4')]];
/** It has come to say so. With flowers. */
export function flowers(t: number): View {
  const eye = { from: [1.9, 1.3, 15] as V3, to: [1.9, 2.1, 0] as V3, fov: 47 }, fish: V3 = [3.35, 4.95 + .1 * sway(t, 1), 1.2], aim: V3 = [-1, -.42, .75], hope = .05 * sway(t, 2);
  const nose = unit([.42, .4, .82]), at: V3 = [-.35, -.2 + hope, -1.6], hold = add(at, add(scale(nose, 3.62), [.45, -.6, -.3]));
  const { face, tells } = shifty({ at, aim: nose, side: 1, pop: 1.15, from: eye.from, who: fish, bead: -.9, gap: .17 }, t);
  return {
    ...eye, look: { ...REEF, sun: [.1, .72, -.62], lamp: [.35, .8, .6], near: 20, far: 60, wet: .5, rays: 1 },
    bodies: [bed(-4.4), prop('rock0', [7, -4, -4], { size: 1.7, hue: MOSS[1], seed: 2 }), prop('rock1', [-5, -4, -6], { size: 1.8, hue: MOSS[0], seed: 5 }), ...[0, 1, 2].map(k => prop('kelp', [-6.4 + k * .9, -4.8, -13 + k * .4], { size: 9 + k * 1.2, hue: WEED[k % 3], seed: k * .23 })),
      ...hunter({ at, aim: nose, roll: -.05, swim: [1 + t / LOOP * TAU, .4, .1, 0], ...face, jaw: .13 }), ...tells,
      ...BUNCH.flatMap(([x, y, z, size, hue], i): Body[] => {
        const way: V3 = [x, y, z], end = add(hold, way), face = turned(unit([1, 0, -.1 - .3 * x]), unit([.1 + .3 * x, .25, 1]));
        return [prop('stem', hold, { ...growing(way), size: Math.hypot(...way), hue: WEED[2] }), prop('petals', end, { ...face, size, hue, seed: i % 3 }), prop('heart', end, { ...face, size, hue: i === 1 ? hex('#7a2f5c') : GOLD, seed: (i + 1) % 3 })];
      }),
      prop('bow', add(hold, [.62, -.23, .95]), { ...growing([-.9, .3, 0]), size: .4, hue: hex('#4f6bff'), seed: 2 }),
      prop('fish', fish, { aim, size: 1.42, swim: [t / LOOP * TAU * 3, .35, .25, 0], jaw: .02, eyes: [.28, -.34, .75, .44], brow: [.34, 0], flutter: 1 }),
      prop('halo', add(fish, [-.62, 1.62, .55]), { aim: [1, .2, 0], size: .62, hue: GOLD, seed: 1 }),
      ...(['wingL', 'wingR'] as const).flatMap((w, i) => [0, 1].map(k => prop(`${w}${k}`, add(fish, [.22, .45, i ? .25 : -.2]), { aim, roll: (i ? -1 : 1) * (.1 + .2 * sway(t, 4)), size: 1.3, hue: PAPER, seed: k })))],
    bits: [...specks([3, 2, 3], 70, 7, .025), ...Array.from({ length: 5 }, (_, i): Bit => ({ at: add(fish, [Math.cos(i * .95 + 2.6) * (2.1 + .4 * hash(i, 1)), .3 + Math.sin(i * .95 + 2.6) * (1.9 + .4 * hash(i, 2)), 1.2]), size: .2 * (.6 + .4 * sway(t, 3, i * 2)), turn: 0, hue: hex('#fff3a0'), kind: 'glint' }))],
  };
}

/** It isn't in there. Its eye is between two teeth. */
export function bars(t: number): View {
  const you = beat(t, 1.4, 4.4, .1), look = lerp(-.3, 0, you);
  return quarter({
    from: [6.35, -.45, 0], to: [3, -.42, 0], fov: 37, look: { ...WATER, lamp: [.9, .5, .3], ridge: 0, rays: 0, disc: 0, top: hex('#38c0c4'), mid: hex('#1b93ab'), low: hex('#11558c') },
    bodies: [...hunter({ at: [0, 0, 0], jaw: .6 + .03 * sway(t, 2), pop: [.9, 1], ...glance(0, 0, .8, .4) }),
      prop('fishFace', [2.36, -.745 + .015 * sway(t, 3), -.215], { aim: [.62, .04, 1 + look * .3], size: .84, eyes: [.08, .06, .8, .1], pop: [.35, .5], brow: [-.3, 0] })],
    bits: specks([5, 0, 0], 30, 3, .01),
  });
}

/** It works the other way round as well, if you are hungry enough. */
function backwards(t: number): View {
  const eye = { from: [1.15, -.1, 9.4] as V3, to: [1.15, -.1, 0] as V3, fov: 36 }, gulp = beat(t, 3, 3.2, .16) * .1;
  // Its tail comes out along the fish's own middle.
  const fish: V3 = [-.15, .72 + .05 * sway(t, 1), 0], aim = unit([1, .06, .3]), out = unit([1, .02, .24 + .05 * sway(t, 6)]), size = .6;
  return {
    ...eye, look: { ...REEF, sun: [-.42, .75, -.6], near: 20, wet: .3, lamp: [.3, .75, .65] },
    bodies: [bed(-3.7), prop('coral0', [-5.6, -3.3, -4], { size: 1.2, hue: CORALS[0], seed: 2 }), prop('rock1', [6.8, -3.6, -5], { size: 1.5, hue: MOSS[1], seed: 5 }), prop('coral1', [6.5, -3.4, -2.6], { size: 1, hue: CORALS[3], seed: 1 }),
      prop('stuffed', fish, { like: 'fish', aim, size: 1.6, long: .82 - gulp, swim: [t / LOOP * TAU * 3, .35, 0, 0], jaw: .74, eyes: [.2, 0, .75, .6 + beat(t, 4.6, 4.7, .08) * .6], brow: [0, 0], pop: [.12, .3], flutter: .9 }),
      prop('sharkTail', add(add(fish, add(scale(aim, .78), [0, -.34, 0])), scale(out, -2.7 * size - gulp * 3)), { aim: scale(out, -1), roll: .06, size })],
    bits: [...specks([2, 0, 2], 50, 5, .018), bubble([2.1, 2.3 + .1 * sway(t, 1, 1), .8], .12), bubble([2.32, 2.62 + .1 * sway(t, 1, 2), .8], .07)],
  };
}

/** The two of them, and then the one. */
function pals(gone: boolean, t: number): View {
  const from: V3 = [15, .4, -.55], at: V3 = [0, .55, .35], { face, tells } = shifty({ at, aim: [1, 0, 0], side: 1, pop: .9, from, gap: .15 }, t);
  return quarter({
    from, to: [0, .05, -.55], fov: 33.5, look: { ...REEF, sun: [-.8, .5, .3], lamp: [.75, .7, .35], back: [-.6, .7, -.3], near: 24, far: 70, wet: 0 },
    bodies: [bed(-3.2), ...[0, 1, 2].map(k => prop('kelp', [-7 + k, -3.2, 5.2 + k * .8], { size: 8 + k * .8, hue: WEED[k % 3], seed: k * .23 })), prop('coral0', [-1, -2.9, 3.2], { size: 1.3, hue: CORALS[0], seed: 2 }),
      ...(gone ? [...hunter({ at, fin: 1.1, ...face }), ...tells] : hunter({ at, fin: 1.1, roll: -.08, jaw: .45, pop: [.9, 1], ...glance(.06, -.05, 1.6, 0) })),
      // Just as the fish was, and just where it was.
      ...(gone ? [prop('bones', [5.6, -1.2 + .05 * sway(t, 1), -2.2], { ...turned(unit([.2, .12, 1]), unit([-1, 0, .2])), size: 1.2, hue: PAPER, seed: 1 })]
        : [prop('fish', [6, -.85, -2.1], { aim: [.6, .14, 1], roll: -.08, size: .98, swim: [1, .3, -.2, .1], jaw: .6, eyes: [.05, .04, .95, 0], pop: [.3, .6], flutter: .7 })])],
    bits: [...specks([3, 0, 0], 40, 4, .016), ...(gone ? [bubble([5, -.55, -.35], .2), bubble([5, -.12, -.68], .1), bubble([5, .16, -.5], .06)] : [])],
  });
}
/** What is written under a photo with a fat pen, in strokes over a square. */
const PEN: Readonly<Record<string, readonly (readonly V2[])[]>> = {
  u: [[[.08, .4], [.1, .8], [.4, 1], [.72, .78], [.76, .38]], [[.76, .4], [.78, .8], [.95, 1.02]]], s: [[[.74, .46], [.4, .34], [.16, .5], [.42, .68], [.74, .82], [.46, 1.03], [.1, .94]]],
  m: [[[.02, .4], [.06, 1.02]], [[.05, .62], [.22, .38], [.42, .5], [.44, 1]], [[.44, .6], [.62, .38], [.84, .5], [.88, 1.02]]], e: [[[.12, .7], [.72, .66], [.62, .38], [.3, .38], [.1, .7], [.32, 1.02], [.78, .92]]],
};
type V2 = readonly [number, number];
function scrawl(g: CanvasRenderingContext2D, word: string, x: number, y: number, tall: number): void {
  g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1b1d3a'; g.lineWidth = tall * .13;
  for (const [i, c] of [...word].entries()) for (const s of PEN[c]) {
    const p = s.map(([a, b]): V2 => [x + (i * 1.12 + a) * tall, y + b * tall]);
    g.beginPath(); g.moveTo(...p[0]);
    for (let k = 1; k < p.length - 1; k++) g.quadraticCurveTo(...p[k], (p[k][0] + p[k + 1][0]) / 2, (p[k][1] + p[k + 1][1]) / 2);
    g.lineTo(...p.at(-1)!); g.stroke();
  }
  g.restore();
}
/** Nothing but one colour behind it, and dots of another that grow towards a corner. */
const flat = (hue: V3): Look => ({ ...WATER, top: hue, mid: hue, low: hue, fog: hue, rays: 0, disc: 0, ridge: 0 });
const css = (c: V3, a = 1): string => `rgb(${c.map(v => Math.round(v * 255)).join(' ')} / ${a})`;
const YELLOW = hex('#ffc62e');
const photos: Art = {
  label: 'Us', w: 1920, h: 1080, still: 0,
  paint(g, shoot, t) {
    const eye = { from: [0, 0, 10] as V3, to: [0, 0, 0] as V3, fov: 36 };
    g.drawImage(shoot({ ...eye, look: { ...flat(YELLOW), lamp: [.4, .7, .7] }, bodies: [] }, 1920, 1080), 0, 0, 1920, 1080);
    g.fillStyle = '#f59a1b';
    for (let j = -1; j < 62; j++) for (let i = -1; i < 108; i++) { const x = i * 18 + (j % 2) * 9, y = j * 18, r = 9.5 * clamp(1.05 - Math.hypot(x - 960, (y - 400) * 1.5) / 900) ** .6; if (y < 800 && r < 8.2) { g.beginPath(); g.arc(x, y, Math.max(0, 8.2 - r) * .92 * clamp((800 - y) / 120), 0, TAU); g.fill(); } }
    for (const [gone, x, y, a, word] of [[false, 535, 412, -.065, 'us'], [true, 1385, 424, .05, 'me']] as const) {
      const w = 760, h = 740, m = 34, pic = w - m * 2, tall = 550;
      g.save(); g.translate(x, y); g.rotate(a); g.translate(-w / 2, -h / 2);
      g.fillStyle = css(INK, .9); g.beginPath(); g.roundRect(14, 18, w, h, 8); g.fill();
      g.fillStyle = '#fffaf0'; g.strokeStyle = css(INK); g.lineWidth = 7; g.beginPath(); g.roundRect(0, 0, w, h, 8); g.fill(); g.stroke();
      g.drawImage(shoot(pals(gone, t), pic, tall), m, m, pic, tall);
      g.lineWidth = 5; g.strokeRect(m, m, pic, tall);
      scrawl(g, word, w / 2 - 98, h - 152, 96);
      // Tape.
      g.translate(w / 2, 2); g.rotate(gone ? .05 : -.06); g.fillStyle = 'rgb(255 247 214 / .82)'; g.strokeStyle = css(INK); g.lineWidth = 4;
      g.beginPath(); g.moveTo(-88, -27); g.lineTo(88, -27); for (let k = 0; k < 6; k++) g.lineTo(k % 2 ? 88 : 80, -27 + (k + .5) * 9); g.lineTo(88, 27); g.lineTo(-88, 27); for (let k = 0; k < 6; k++) g.lineTo(k % 2 ? -88 : -80, 27 - (k + .5) * 9); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    sign(g, { logo: strip, x: 960, y: 935, wide: 1010 });
  },
};

/** What a shop shows of it, where it is seldom wider than a hand. Most of a shop is blue, so there is a yellow one too. */
export function capsule(t: number, water: Partial<Look> = {}): View {
  const eye = { from: [12.2, -.35, -2.55] as V3, to: [3, -.35, -2.55] as V3, fov: 36 };
  return quarter({
    ...eye, look: { ...WATER, sun: [-.8, .55, .28], ...water },
    bodies: caught([0, .55, .95], -.38, -1, eye.from, t, 1.05, .76),
    bits: specks([5, 0, -2], 50, 5, .016),
  });
}

export const TITLE: Sign = { logo: stack, x: 1418, y: 430, wide: 815 }, SUNNY: Partial<Look> = { top: hex('#fff0a8'), mid: hex('#ffd23f'), low: hex('#ffab24'), fog: hex('#ffd23f'), ray: hex('#fffbe0'), ridge: 0, disc: 0, rays: .7 };

export const ART = {
  nothing: plain('Nothing', 1920, 1080, 0, guilty, { logo: stack, x: 400, y: 772, wide: 670 }), us: photos, flowers: plain('Flowers', 1200, 1800, 0, flowers, { logo: strip, x: 600, y: 1478, wide: 1130 }), backwards: plain('Backwards', 1920, 1080, 0, backwards, { logo: strip, x: 930, y: 896, wide: 1240 }),
  icon: plain('Icon', 1024, 1024, 2, bars), 'icon-small': { label: 'Small icon', calm: true, w: 1024, h: 1024, still: 0, paint: g => sign(g, { logo: small, x: 512, y: 512, wide: 1024 }) },
  capsule: plain('Capsule', 1840, 860, 0, t => capsule(t), TITLE), 'capsule-yellow': plain('Yellow capsule', 1840, 860, 0, t => capsule(t, SUNNY), TITLE),
  logo: alone('Logo', stack), 'logo-wide': alone('Wide logo', strip),
} as const satisfies Record<string, Art>;
export type ArtName = keyof typeof ART;
