import { EYE } from '../src/film-sculpt';
import { add, between, scale, sub, unit, type V3 } from '../src/film-space';
import type { Bit, Body, Look, View } from '../src/film-stage';
import { TAU, clamp, hash, lerp, smooth } from '../src/grid';
import { GOLD, INK, REEF, hex, hunter, prop, type Hunter } from './art-pose';

/*
 * What goes on behind, on and in front of the name on the main screen. The hammerhead comes out of the deep, has a bite of the
 * name, and is sorry. From then on the two of them play hide and seek round it. Everything follows from the second it is.
 * Once somebody joins they leave each other be, and each goes to its own side of the screen.
 */

/** The camera: how far from the name, and how much it sees from top to bottom. */
const AWAY = 14, FOV = 36, TALL = Math.tan(FOV * Math.PI / 360);
/** The name lies across z = 0: how wide it is there, and how high its middle. */
export const NAME = { wide: 9.7, y: -.86 } as const;

/** What a window of this shape sees of z = 0, from the middle to the side and to the top. It steps back until the name fits. */
export function frame(aspect: number): { readonly away: number; readonly wide: number; readonly tall: number } {
  const away = Math.max(AWAY, 6.3 / (TALL * aspect)), tall = away * TALL;
  return { away, tall, wide: tall * aspect };
}

/* ------------------------------------------------------------------ when */

/** When it has its bite, when it has swallowed, and when the game of hide and seek begins. */
export const BITE = 1.95, GULP = 3.5, PLAY = 5.2;
/** How long a round of that takes, and when in it the jaws shut on nothing. */
export const ROUND = 17, SNAP = 5.5;
/** The one moment that says it all, for whoever wants no motion. */
export const STILL = PLAY + 11.6;

type Key<T> = readonly [at: number, value: T];
/** From one to the next, softly. */
function keyed<T extends number | V3>(t: number, keys: readonly Key<T>[]): T {
  const i = keys.findIndex(([at]) => at > t);
  if (i === 0) return keys[0][1];
  if (i < 0) return keys.at(-1)![1];
  const [a, from] = keys[i - 1], [b, to] = keys[i], k = smooth((t - a) / (b - a));
  return (typeof from === 'number' ? lerp(from, to as number, k) : between(from, to as V3, k)) as T;
}
/** From 0 to 1 and back. */
const spell = (t: number, from: number, till: number, soft = .16): number => smooth((t - from) / soft) * (1 - smooth((t - till) / soft));
const drawn = (t: number, fps = 15): number => Math.floor(t * fps + .001) / fps;
/** Shut for a moment, now and then. */
const blink = (t: number, seed: number): number => { const n = Math.floor(t / 2.7), at = (n + .3 + .5 * hash(n, seed)) * 2.7; return Math.max(0, 1 - Math.abs(t - at) / .09); };

/* ------------------------------------------------------------------ the two of them */

interface Shark { readonly at: V3; readonly aim: V3; readonly roll: number; readonly size: number; readonly jaw: number; /** Where it looks. */ readonly gaze: V3; readonly pupil: number; readonly lid: number; readonly brow: number; /** How sorry it is, and which side of it nothing happened on: 1 is the right of the picture. */ readonly shy: number; readonly shun: number; readonly wag: number; readonly dark: number }
interface Fish { readonly at: V3; readonly aim: V3; readonly roll: number; readonly size: number; readonly long: number; readonly jaw: number; readonly eyes: readonly [x: number, y: number, pupil: number, lid: number]; readonly pop: number; readonly wag: number; readonly bend: number; readonly brow: number; readonly dark: number }

/** Where it lurks, its teeth on the edge of the name. */
const LURK: V3 = [0, 2, -10.5], YOU: V3 = [0, 0, AWAY];
const LEFT: V3 = [-4.75, -.95, 2.6], RIGHT: V3 = [4.75, -1.05, 2.6], WAY = { left: [.66, .1, .78] as V3, right: [-.66, .1, .78] as V3 };

/** The fish on the main screen. `front` is whether it is on this side of the name. */
function little(t: number): Fish & { readonly front: boolean } {
  const beat = drawn(t), bob = (at: V3): V3 => add(at, [.07 * Math.sin(t * 1.3), .13 * Math.sin(t * 1.9), 0]), calm = { roll: .05 * Math.sin(t * 1.6), size: 1.12, long: 1, wag: beat * 5, bend: -.06, brow: 0, dark: 0 };
  const eyes = (x: number, y: number, pupil = .95): Fish['eyes'] => [x, y, pupil, blink(t, 3) * 1.6];
  if (t < PLAY) {
    // It watches the letters come down, and then who else does.
    const jump = spell(t, BITE - .32, BITE + .7, .12), shiver = jump * .05 * Math.sin(t * 60), back = keyed<number>(t, [[BITE - .3, 0], [BITE, 1], [BITE + 1.6, .8], [PLAY - .6, 0]]);
    return { ...calm, front: true, at: add(bob(LEFT), [-.55 * back + shiver + lerp(-5, 0, 1 - (1 - clamp(t / .9)) ** 3), .15 * back, 0]), aim: WAY.left, bend: .1, jaw: lerp(.3, .85, jump), eyes: eyes(.1, .16, lerp(.95, .4, jump)), pop: lerp(.28, .55, jump), wag: beat * lerp(5, 30, jump), long: 1 - .1 * spell(t, BITE - .32, BITE - .1, .08) };
  }
  const u = (t - PLAY) % ROUND, flee = 5.27;
  if (u < flee) {
    // It takes its time to notice.
    const seen = smooth((u - 4.85) / .12);
    return { ...calm, front: true, at: add(bob(LEFT), [-.35 * smooth((u - 5.05) / .2), .1 * seen, 0]), aim: WAY.left, bend: .1, jaw: lerp(.32, .8, seen), eyes: eyes(lerp(.05, .2, seen), lerp(.02, .3, seen), lerp(.95, .35, seen)), pop: lerp(.28, .6, seen), long: 1 - .14 * smooth((u - 5.05) / .2) };
  }
  if (u < 6) { const k = (u - flee) / .5; return { ...calm, front: u < flee + .06, at: keyed<V3>(k, [[0, add(LEFT, [-.35, .1, 0])], [.24, [-3.6, -1.5, .1]], [1, [3.45, -1.2, -.7]]]), aim: [1, .02, .25 + .2 * k], jaw: .5, eyes: [.1, 0, .3, 0], pop: .5, wag: beat * 40, long: lerp(1.35, 1, smooth(k - .4)) }; }
  if (u < 9.4) {
    // Only its face shows, round the last letter.
    const out = keyed<number>(u, [[6.4, 0], [6.9, .55], [7.5, .5], [7.7, .85], [8.7, .9], [9.35, 5.6]]), up = smooth((u - 6.4) / .5);
    return { ...calm, front: false, at: add(bob([3.55 + out, -1.15, -.7]), [0, 0, 0]), aim: unit([1, .06, lerp(.45, .9, up) * (1 - smooth((u - 8.8) / .3))]), size: 1.2, jaw: .12, eyes: eyes(-.32 * spell(u, 6.9, 8.6), .22 * spell(u, 6.9, 8.6), .8), pop: .34, wag: beat * (u > 8.7 ? 28 : 6) };
  }
  // Out of sight, and back on this side.
  if (u < 14.1) {
    const k = smooth((u - 9.7) / 1.1), flip = smooth((u - 12.2) / .75), at = between([11.5, -.2, 2.6], RIGHT, 1 - (1 - k) ** 2);
    return { ...calm, front: true, at: add(bob(at), [0, .75 * Math.sin(flip * Math.PI), 0]), aim: WAY.right, roll: calm.roll - flip * TAU, jaw: lerp(.45, .75, spell(u, 11.7, 13.4)), eyes: eyes(.05, .04), pop: .3, wag: beat * lerp(22, 5, k) };
  }
  const k = smooth((u - 14.1) / 1.5), turn = smooth((u - 15.35) / .45), start = smooth((u - 14.1) / .3);
  return { ...calm, front: true, at: add(bob(between(RIGHT, LEFT, k)), [0, .12 * Math.sin(k * Math.PI), .4 * Math.sin(k * Math.PI)]), aim: unit(between(between(WAY.right, [-1, -.05, .28], start), WAY.left, turn)), jaw: .3, eyes: eyes(.1, .02), pop: .3, wag: beat * lerp(18, 6, turn), bend: lerp(-.06, .1, turn) + .4 * spell(u, 15.2, 15.8, .2) };
}

/** The hammerhead on the main screen. */
function great(t: number, prey: V3): Shark & { readonly front: boolean } {
  const beat = drawn(t), sway: V3 = [.12 * Math.sin(t * .8), .1 * Math.sin(t * 1.15), 0], still = { size: 2.25, wag: beat * 2.6, dark: 0, brow: .1, shun: Math.sign(prey[0]) };
  if (t < PLAY) {
    const at = keyed<V3>(t, [[.05, [0, .4, -62]], [1.15, LURK], [1.3, LURK], [1.68, [2.5, 4.3, -9.6]], [1.75, [2.9, 4.35, -9.4]], [BITE, [4.15, 1.5, -7.6]], [BITE + .07, [4.15, 1.5, -7.6]], [BITE + .4, [2.3, 4.15, -9.6]], [BITE + .9, LURK]]);
    const chews = spell(t, BITE + .4, GULP - .3, .2), jaw = keyed<number>(t, [[.9, .1], [1.3, .22], [1.68, 1], [BITE - .07, 1.05], [BITE, .02], [BITE + .5, .02], [BITE + .8, .12]]) + chews * (.1 + .1 * Math.sin((t - BITE) * 15));
    const shy = smooth((t - GULP - .15) / .3), gulp = Math.sin(clamp((t - GULP + .35) / .4) * Math.PI);
    return { ...still, front: t > 1.68 && t < BITE + .4, at: add(at, scale(sway, smooth((t - BITE - 1) / .5))), // Rearing up, it comes straight at whoever looks, so that the rest of it is behind its head.
      aim: unit(between([0, -.05 - .05 * gulp, 1], unit(sub(YOU, at)), spell(t, 1.36, BITE + .75, .3))), roll: keyed<number>(t, [[1.3, 0], [1.68, .1], [BITE, -.07], [BITE + .9, 0]]) + chews * .02 * Math.sin((t - BITE) * 7.5),
      jaw: lerp(jaw, .18, shy) + gulp * .2, gaze: keyed<V3>(t, [[1.15, YOU], [1.35, [4.4, -.2, 0]], [BITE + .3, [4.4, -.2, 0]], [BITE + .8, prey], [GULP - .5, prey], [GULP - .2, YOU]]), pupil: lerp(lerp(.7, 1.3, chews), 1.9, shy), lid: lerp(.12 + chews * .4 + gulp, .05, shy) + blink(t, 8), shy };
  }
  const u = (t - PLAY) % ROUND, shy = Math.max(1 - smooth((u - 2.2) / .3), spell(u, 6.1, 9.6, .3)), creep = smooth((u - 3.1) / 2) * (1 - smooth((u - SNAP + .02) / .06)), after = u < SNAP ? 0 : Math.exp(-(u - SNAP) * 5), lean = smooth((u - 3) / 2.2) * (1 - smooth((u - 6) / .7));
  // It turns towards the fish as far as it dares.
  const yaw = clamp(prey[0] / 60, -.07, .07) * (1 - shy);
  return { ...still, front: false, at: add(add(LURK, sway), [-1.1 * lean + prey[0] * .06 * (1 - shy), .55 * creep - .5 * after, .7 * lean]), aim: [yaw, -.05 - .04 * creep, 1], roll: .07 * lean + .02 * Math.sin(t * .7),
    jaw: lerp(.26 + .62 * creep, .18, shy) * (1 - .95 * spell(u, SNAP, SNAP + .35, .05)), gaze: prey, pupil: lerp(lerp(1.1, .45, creep), 1.9, shy), lid: lerp(.12, .3, creep) * (1 - shy) + blink(t, 8), brow: lerp(.1, .32, creep), shy };
}

/** Somebody's animal, on their own side while they join. `up` is how much it is somebody's, `off` how ready. */
export interface Stood { readonly x: number; readonly y: number; readonly wide: number; readonly up: number; readonly off: number }
const PLACE = 13;
function standing(t: number, aspect: number, hunts: Stood, flees: Stood): { shark: Shark; fish: Fish } {
  const { away } = frame(aspect), beat = drawn(t), bob = (n: number) => .1 * Math.sin(t * 1.5 + n);
  /** From places on the window, 0 to 1, to what is seen there `far` away. */
  const put = (s: Stood, far: number): V3 => [(s.x * 2 - 1) * far * TALL * aspect, (1 - s.y * 2) * far * TALL, away - far];
  const room = (s: Stood, far: number, long: number) => clamp(s.wide * 2 * far * TALL * aspect / long, .35, 1.5);
  const far = away - AWAY + PLACE, size = room(hunts, far, 6.7) * (1 + .07 * hunts.off), small = room(flees, far, 4.5) * (1 + .06 * flees.off), head = put(hunts, far), at = put(flees, far), aim = unit([lerp(.32, .46, hunts.up), -.02, 1]);
  const prey = add(at, [0, bob(2), 0]), roar = hunts.off;
  return {
    shark: { at: sub(add(head, [roar * .5, bob(0) - .1 * size, 0]), scale(aim, 3.6 * size)), aim, roll: .03 * Math.sin(t * .9), size, jaw: lerp(.12, .32, hunts.up) + roar * (.5 + .05 * Math.sin(t * 30)), gaze: between(YOU, prey, .62 * smooth(hunts.up)), pupil: lerp(1.1, .6, hunts.up), lid: lerp(.5, .1, hunts.up) + blink(t, 8), brow: lerp(0, .4, hunts.up), shy: 0, shun: 1, wag: beat * lerp(2, 6, roar), dark: .4 * (1 - hunts.up) },
    fish: { at: add(prey, [-.12 * small - flees.off * .35, 0, 0]), aim: unit([-.82, .1, lerp(.7, .55, flees.up)]), roll: .04 * Math.sin(t * 1.3), size: small, long: 1 + .06 * flees.off, jaw: lerp(.08, .42, flees.up) * (1 - flees.off), eyes: [lerp(.02, .12, flees.off), .02, .92, lerp(.35, 0, flees.up) + .3 * flees.off + blink(t, 3) * 1.4], pop: lerp(.15, .3, flees.up), wag: beat * lerp(3, 16, flees.off), bend: -.2, brow: .55 * flees.off, dark: .36 * (1 - flees.up) },
  };
}

/* ------------------------------------------------------------------ and what they are made of */

/** Along its own way, up, and to its right. */
const upon = ({ at, aim, size }: Pick<Shark, 'at' | 'aim' | 'size'>) => { const x = unit(aim), z = unit([-x[2], 0, x[0]]), y: V3 = [-x[1] * x[0], Math.hypot(x[0], x[2]), -x[1] * x[2]]; return (ahead: number, up: number, aside: number): V3 => add(at, scale(add(add(scale(x, ahead), scale(y, up)), scale(z, aside)), size)); };
function sharkOf(s: Shark, t: number): Body[] {
  const on = upon(s), ahead = Math.atan2(s.aim[2], s.aim[0]), climb = Math.asin(unit(s.aim)[1]), hang = .12 * s.shy, twitch = Math.floor(t * 8) % 2;
  const look = (side: 1 | -1): Hunter['left'] => {
    // Its eyes roll in their sockets until they look there. When it is sorry, that is anywhere else.
    const [x, y, z] = sub(s.gaze, on(EYE.shark[0], 0, EYE.shark[2] * side)), way = Math.atan2(z, x) - ahead, turn = Math.atan2(Math.sin(way), Math.cos(way)), elsewhere = s.shun * .95 + .02 * Math.sin(t * 50);
    return { eyes: [0, lerp(clamp(.7 * Math.sin(Math.atan2(y, Math.hypot(x, z)) - climb), -.34, .34), .2, s.shy), s.pupil, s.lid], brow: s.brow, turn: clamp(lerp(turn, elsewhere, s.shy), -1.05, 1.05) };
  };
  // Its body curves away behind its head, where it is only in the way.
  const seen = sub(YOU, s.at), curl = clamp((s.aim[0] / s.aim[2] - seen[0] / seen[2]) * -2.2, -1, 1);
  const u = (t * .55) % 1, sweat = { aim: s.aim, roll: .2, size: .25 * s.size * s.shy * smooth(u * 9) * (1 - smooth((u - .93) / .07)) }, bead = on(4.66, .12 - .34 * u ** 3, -.95);
  return [
    ...hunter({ at: s.at, aim: s.aim, roll: s.roll, size: s.size, fin: 1.1, jaw: s.jaw, swim: [s.wag, .35, curl, 0], sorry: [hang, .035 * s.shy + .012 * s.shy * Math.sin(t * 26), .22 * s.shy, .15 * s.shy], pop: [.9, 1], left: look(-1), right: look(1), dark: s.dark }),
    ...(s.shy > .05 ? [prop('drop', bead, { ...sweat, hue: hex('#6fcdf2') }), prop('gleam', bead, { ...sweat, hue: hex('#ffffff') }),
      ...([1, -1] as const).flatMap(side => [0, 1, 2].map(k => prop('dash', on(EYE.shark[0] + .45, EYE.shark[1] + .1 - hang, side * EYE.shark[2]), { aim: s.aim, roll: -side * (.42 + k * .03 + twitch * .14), size: (.5 + k * .11) * s.size * smooth(s.shy * 2 - 1), hue: INK })))] : []),
  ];
}
const fishOf = (f: Fish): Body => prop('fish', f.at, { aim: f.aim, roll: f.roll, size: f.size, long: f.long, swim: [f.wag, .35, f.bend, .08], jaw: f.jaw, eyes: f.eyes, brow: [f.brow, 0], pop: [f.pop, .6], flutter: .8, dark: f.dark });

const mixed = <T extends Shark | Fish>(a: T, b: T, k: number): T => (k <= 0 ? a : k >= 1 ? b : Object.fromEntries(Object.entries(a).map(([name, v]) => {
  const w = b[name as keyof T] as unknown;
  return [name, typeof v === 'number' ? lerp(v, w as number, k) : Array.isArray(v) ? v.map((n: number, i) => lerp(n, (w as number[])[i], k)) : v];
})) as unknown as T);

/* ------------------------------------------------------------------ the reef */

const WEED = [hex('#3f8a4e'), hex('#2f6d57'), hex('#7aa845')], CORALS = [hex('#f0607e'), hex('#ff8a5c'), hex('#b45fc0'), hex('#f7b24a')], MOSS = [hex('#4f8f76'), hex('#8c5a9a')], FRY = [hex('#7d6be0'), hex('#3fa9e8'), hex('#c98bea'), hex('#59c7c0')], FOAM = hex('#c9fbf0');
const LOOK: Look = { ...REEF, top: hex('#d8fbe2'), mid: hex('#2bb0c0'), low: hex('#0e4a84'), sun: [0, .5, -.86], lamp: [-.25, .8, .62], back: [.2, .7, -.6], near: 26, far: 70, wet: .5, hatch: .32, rays: 1, disc: 1 };
/** Stands on either side of the view, `wide` from its middle, so that the middle is always free. */
function garden(wide: number): Body[] {
  const out: Body[] = [prop('sand', [0, -5.2, 0], { size: 190, hue: hex('#e9cf98') })];
  for (const s of [-1, 1]) {
    const h = (i: number, k: number) => hash(i + (s > 0 ? 40 : 0), k), x = (at: number) => s * (wide + at);
    out.push(prop(s < 0 ? 'rock1' : 'rock0', [x(1.1), -5.1, -2], { aim: [1, 0, s * .4], size: 1.6, hue: MOSS[s < 0 ? 0 : 1], seed: 2 + s }), prop(s < 0 ? 'coral0' : 'coral1', [x(-1.5), -4.95, -.4], { size: 1.35, hue: CORALS[s < 0 ? 0 : 3], seed: 2 }), prop(s < 0 ? 'coral1' : 'coral0', [x(-.2), -4.9, .9], { aim: [.4, 0, 1], size: .95, hue: CORALS[s < 0 ? 1 : 2], seed: 1 }));
    for (let i = 0; i < 6; i++) out.push(prop('kelp', [s * (wide * 1.42 + h(i, 1) * 5.5), -5.7, -8 - h(i, 2) * 6], { size: 6 + h(i, 3) * 7, hue: WEED[i % 3], seed: h(i, 4) }));
    // Right up against the glass, and in the shade.
    out.push(prop(s < 0 ? 'coral1' : 'coral0', [s * (wide * .7 + .15), -4.1, 4.4], { aim: [s, 0, .6], size: .95, hue: CORALS[2], seed: 1, dark: .62 }));
    for (let i = 0; i < 3; i++) out.push(prop('kelp', [s * (wide * .7 + .55 - i * .3), -4.4, 4 - i * .3], { size: 2.5 - i * .6, hue: WEED[1], seed: .37 * i + (s > 0 ? .2 : 0), dark: .5 }));
  }
  return out;
}
/** A school that has other things to do, a long way behind. */
const passing = (t: number, wide: number): Body[] => Array.from({ length: 22 }, (_, i) => {
  const over = wide * 2.2 + 6, x = ((t * .9 + hash(i, 6) * 7) % (over * 2)) - over;
  return prop('fry', [x, 2.6 + hash(i, 7) * 2.6 + .15 * Math.sin(t * 1.3 + i), -15 - hash(i, 8) * 3], { aim: [1, .12 * Math.sin(t + i), .15], size: .34 * lerp(.7, 1.2, hash(i, 9)), swim: [drawn(t) * 14 + i, 1, 0, 0], hue: FRY[i % 4], flutter: .4 });
});
const water = (t: number, wide: number): Bit[] => [
  ...Array.from({ length: 70 }, (_, i): Bit => ({ at: [(hash(i, 1) - .5) * 2.4 * wide, ((hash(i, 2) * 10 + t * .12) % 10) - 5, lerp(-6, 7, hash(i, 3))], size: lerp(.01, .034, hash(i, 4)), hue: hex('#f4ffe0'), kind: 'speck' })),
  ...Array.from({ length: 12 }, (_, i): Bit => { const s = i % 2 ? 1 : -1, y = (hash(i, 5) * 11 + t * lerp(.8, 1.7, hash(i, 6))) % 11; return { at: [s * (wide - .4 - hash(i, 7) * 1.6) + .1 * Math.sin(t * 2 + i), y - 5.4, -.5], size: lerp(.04, .13, hash(i, 8)), hue: FOAM, kind: 'bubble' }; }),
];
/** Thrown out from `at`, fast at first, and then it sinks. */
function burst(age: number, at: V3, n: number, far: number, hue: (i: number) => V3, size: number, lasts: number, sinks: number, kind: Bit['kind'] = 'speck'): Bit[] {
  if (age < 0 || age > lasts) return [];
  const k = 1 - Math.exp(-age * 5);
  return Array.from({ length: n }, (_, i) => { const a = hash(i, 11) * TAU, r = far * lerp(.3, 1, hash(i, 12)); return { at: add(at, [Math.cos(a) * r * k, Math.sin(a) * r * k - sinks * age * age, hash(i, 13) * k]), size: size * lerp(.4, 1.5, hash(i, 14)) * (1 - (age / lasts) ** 3), hue: hue(i), kind }; });
}
/** Where on the name it bites. */
const MOUTHFUL: V3 = [4.4, .2, 1.2], CRUMBS = [hex('#ff9a24'), hex('#ffe9b0'), hex('#d42f1c'), hex('#ff9a24')];
/** What falls off, turning as it goes. */
const crumbs = (age: number): Body[] => (age < 0 || age > 1.5 ? [] : Array.from({ length: 17 }, (_, i) => {
  const way = -.35 + hash(i, 21) * 3.3, fast = lerp(4, 10.5, hash(i, 22)), k = (1 - Math.exp(-age * 2.6)) / 2.6, a = hash(i, 23) * TAU + age * lerp(-9, 9, hash(i, 24));
  return prop('heart', add(MOUTHFUL, [Math.cos(way) * fast * k, Math.sin(way) * fast * k - 2.4 * age * age, hash(i, 25) * 2 * k]), { aim: [Math.cos(a), Math.sin(a), .3], size: lerp(.4, 1.05, hash(i, 26) ** 2) * (1 - smooth((age - 1.1) / .4)), long: lerp(1.1, 1.9, hash(i, 27)), hue: CRUMBS[i % 4], seed: i % 3 });
}));

export interface Scene { readonly behind: View; /** What is on this side of the name, if anything is. */ readonly front: View | null }
/** All of it, `t` seconds after the screen came up. `join` goes from 0 to 1 as it turns into the joining screen. */
export function sceneAt(t: number, aspect: number, join = 0, stands?: { readonly hunts: Stood; readonly flees: Stood }): Scene {
  const { away, wide } = frame(aspect), fish = little(t), shark = great(t, fish.at), own = stands && join > 0 ? standing(t, aspect, stands.hunts, stands.flees) : null, k = smooth(join);
  const f = own ? { ...mixed<Fish>(fish, own.fish, k), front: fish.front && k < .5 } : fish, s = own ? { ...mixed<Shark>(shark, own.shark, k), front: shark.front && k < .2 } : shark;
  const view = { from: [0, 0, away] as V3, to: [0, 0, 0] as V3, fov: FOV, look: { ...LOOK, near: LOOK.near + away - AWAY, far: LOOK.far + away - AWAY } }, title = k < .5;
  const bitten = title ? t - BITE : -1, bubbles: Bit[] = title && t > PLAY ? burst((t - PLAY) % ROUND - 5.3, [-5.1, -1, 2.4], 16, 1.3, () => FOAM, .13, .9, -.8, 'bubble') : [];
  const near: Bit[] = [...bubbles, ...burst(bitten, MOUTHFUL, 12, 2.2, () => FOAM, .1, .8, -.6, 'bubble'), ...(bitten >= 0 && bitten < .12 ? [{ at: add(MOUTHFUL, [0, 0, .4]), size: 1.7 + bitten * 7, turn: 1, hue: GOLD, kind: 'burst' as const }] : [])];
  const front: Body[] = [...(s.front ? sharkOf(s, t) : []), ...(f.front ? [fishOf(f)] : []), ...crumbs(bitten)];
  return {
    behind: { ...view, bodies: [...garden(wide), ...passing(t, wide), ...(s.front ? [] : sharkOf(s, t)), ...(f.front ? [] : [fishOf(f)])], bits: water(t, wide) },
    front: front.length || near.length ? { ...view, bodies: front, bits: near } : null,
  };
}
