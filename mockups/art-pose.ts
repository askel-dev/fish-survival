import { EYE, MODELS, RIG, SPAN, type Model } from '../src/film-sculpt';
import { add, cross, dot, placed, scale, sub, unit, type V3 } from '../src/film-space';
import { Stage, type Body, type Look } from '../src/film-stage';
import { clamp, smooth } from '../src/grid';
import { EXTRA } from './art-models';

/*
 * Posing for the key art: a hammerhead whose eyes look where they like.
 */

export const hex = (s: string): V3 => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255) as unknown as V3;
export const PAPER = hex('#fff6dc'), INK = hex('#090d24'), GOLD = hex('#ffc93c');

/** A stage with the whole cast on it. The film's own hammerhead gives its eyes up here. */
export async function staged(canvas: HTMLCanvasElement): Promise<Stage> {
  const stage = new Stage(canvas);
  for (const [name, make] of Object.entries(MODELS)) if (name !== 'shark') stage.add(name as Model, make());
  for (const [name, make] of Object.entries(EXTRA)) stage.add((name === 'blind' ? 'shark' : name) as Model, make());
  while (!stage.ready) await new Promise(r => setTimeout(r, 10));
  return stage;
}

/** A thing of clay by any name, `hue` its colour. */
export const prop = (model: string, at: V3, rest: Omit<Body, 'model' | 'at'> = {}): Body => ({ model: model as Model, at, ...rest });
/** Puts a body so that its own x, y and z point these ways. */
export function turned(x: V3, z: V3): Pick<Body, 'aim' | 'roll'> {
  const flat = unit(cross(x, Math.abs(x[1]) > .999 ? [1, 0, 0] : [0, 1, 0])), tall = cross(flat, x);
  return { aim: x, roll: Math.atan2(-dot(z, tall), dot(z, flat)) };
}

/** Stands a body so that what is up on it goes along `up`. */
export function growing(up: V3, spin = 0): Pick<Body, 'aim' | 'roll'> {
  const y = unit(up), a = unit(cross(y, Math.abs(y[2]) > .9 ? [1, 0, 0] : [0, 0, 1])), b = cross(y, a), x = add(scale(a, Math.cos(spin)), scale(b, Math.sin(spin)));
  return turned(x, cross(x, y));
}

type Eyes = NonNullable<Body['eyes']>;
export interface Hunter extends Omit<Body, 'model' | 'eyes' | 'brow' | 'pop'> {
  /** Its own left and right. An eye with a `turn` rolls that far round in its head, instead of having what is painted on it moved. */
  readonly left: { readonly eyes: Eyes; readonly brow?: number; readonly glow?: number; readonly turn?: number }; readonly right?: Hunter['left'];
  readonly pop?: readonly [number, number];
  /** How far round its tall fin is turned. From straight ahead that is only a pole, and everybody knows it from the side. */
  readonly fin?: number;
}
/** The hammerhead, with an eye at each end that is moved as film-shaders.ts moves the rest of it. */
export function hunter({ left, right = left, pop = [0, 0], fin = 0, ...b }: Hunter): Body[] {
  const { half, x: hx, y: hy } = RIG.shark, swim = b.swim ?? [0, 0, 0, 0], jaw = b.jaw ?? 0, hang = b.sorry?.[0] ?? 0, m = placed(b.at, b.aim ?? [1, 0, 0], b.roll, b.size);
  const side = (u: number) => half * (swim[1] * (.05 + 1.25 * Math.max(0, .5 - u) ** 1.6) * .42 * Math.sin(swim[0] + u * 2.6) + swim[2] * (u - .1) ** 2 * .5), lift = (u: number) => half * swim[3] * (u - .1) ** 2 * .5;
  const size = b.size ?? 1, out = (v: V3): V3 => [0, 1, 2].map(k => (m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2])) as unknown as V3;
  const spin = (v: V3, a: number, i: 0 | 1, j: 1 | 2): V3 => { const o = [...v] as [number, number, number], c = Math.cos(a), s = Math.sin(a); o[i] = c * v[i] - s * v[j]; o[j] = s * v[i] + c * v[j]; return o; };
  const foot: V3 = [.55, 0, 0], round = (v: V3) => spin(v, fin, 0, 2);
  return [{ ...b, model: 'shark' }, { ...b, model: 'tall' as Model, like: 'shark', at: add(b.at, out(sub(foot, round(foot)))), ...(fin ? turned(unit(out(round([1, 0, 0]))), unit(out(round([0, 0, 1])))) : {}) }, ...([[-1, left], [1, right]] as const).map(([s, look]): Body => {
    const own: V3 = [EYE.shark[0], EYE.shark[1], EYE.shark[2] * s], c = add(own, [0, -hang, 0]), by = jaw * jaw * .34 * smooth(clamp(((c[0] - hx) / half + .3) / .42)), lifted = add([hx, hy, 0], spin(sub(c, [hx, hy, 0]), by, 0, 1)), u = lifted[0] / half;
    const nod = Math.atan((lift(u + .02) - lift(u - .02)) / (.04 * half)), yaw = Math.atan((side(u + .02) - side(u - .02)) / (.04 * half));
    const bend = (v: V3) => spin(spin(v, nod, 0, 1), yaw, 0, 2), at = add([lifted[0], lift(u), side(u)], bend([0, lifted[1], lifted[2]])), tilt = Math.atan(2 * hang / SPAN) * s, way = (v: V3) => bend(spin([v[0], v[1] * Math.cos(tilt) - v[2] * Math.sin(tilt), v[1] * Math.sin(tilt) + v[2] * Math.cos(tilt)], by, 0, 1));
    // The further an eye is popped, the more of it is bare, and the more it squints on its own.
    const bare = look.turn === undefined ? pop[1] : 3, roll = look.turn === undefined ? 0 : look.turn + s * Math.atan2(bare - 1, bare), eye = (v: V3) => way(spin(v, roll, 0, 2)), sat = (y: number): V3 => add(own, scale([.5, .12, 0], pop[0] * y));
    return { model: (s < 0 ? 'eyeL' : 'eyeR') as Model, at: add(b.at, out(add(sub(at, way(own)), sub(way(sat(pop[1])), eye(sat(bare)))))), ...turned(unit(out(eye([1, 0, 0]))), unit(out(eye([0, 0, 1])))), size, eyes: look.eyes, brow: [look.brow ?? 0, look.glow ?? 0], pop: [pop[0], bare], dark: b.dark };
  })];
}

/* ------------------------------------------------------------------ the light */

export const REEF: Look = {
  top: hex('#c9f7dd'), mid: hex('#35b4bd'), low: hex('#125080'), ink: INK, shade: [.42, .48, .78], key: [1.06, 1.03, .95], rim: hex('#e2fff0'), fog: hex('#43b7bf'), ray: hex('#fbffdc'),
  sun: [.3, .52, -.8], lamp: [.4, .85, .5], back: [.3, .6, -.7], near: 14, far: 62, dots: 1, hatch: .3, ridge: 1, disc: 1, rays: .85, wet: 1, dark: 0, crisp: 1,
};
export const BLOOD: Look = {
  top: hex('#ff7a45'), mid: hex('#c01630'), low: hex('#1d0416'), ink: hex('#0a0310'), shade: [.2, .13, .3], key: [1, .8, .74], rim: hex('#ff6a4a'), fog: hex('#8f1029'), ray: hex('#ffd9a0'),
  sun: [.1, .95, -.28], back: [-.2, .8, -.6], near: 16, far: 60, dots: 1, hatch: .8, ridge: .7, disc: 1, rays: 1, wet: 0, dark: 0, lamp: [.3, .75, .6],
};
