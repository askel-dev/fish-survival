import { clamp, hash, lerp, noise, smooth, TAU } from './grid';
import type { Model } from './film-sculpt';
import { add, along, between, scale, sub, unit, type V3 } from './film-space';
import type { Bit, Body, Lens, Look, Picture, View } from './film-stage';
import type { Feel, Level } from './rumble';

/*
 * What happens in the opening film: a small fish has the reef to itself, a shadow falls over it, and the two of them end
 * up face to face. Everything follows from the second it is, so it can be looked at from anywhere. It is cut to its score
 * (tools/sounds/film.mjs), which has two beats a second, and what the players feel is in CUES.
 */

/**
 * How long the fish takes to find out what is behind it, on top of a second. All that comes after is written as though it
 * took none, and is this much later: `late` says when a second really is. The score waits as long (WAIT in its own file).
 */
export const WAIT = 2;
const NOTICED = 5, late = (at: number): number => (at < NOTICED ? at : at + WAIT);
/** Seconds until the jaws of the game shut on it, and how long it is in all: they take a moment to meet. */
export const LENGTH = late(24), OVER = late(24.5);
/** When the one and the other come into the picture, at the end. The names of their players come with them. */
const ONE = 21, OTHER = 21.5;
export const FACE = { shark: late(ONE), fish: late(OTHER), off: late(23) } as const;
/** When the one picture that says it all is there. It is all there is for whoever wants no motion. */
export const STILL = late(22.4);
export interface Felt {
  readonly at: number;
  readonly who: 'fish' | 'hunter' | 'both';
  readonly what: Feel;
  readonly k?: number;
  readonly side?: number;
  readonly heft?: number;
  readonly lamp?: 'heart';
}
/** Cues before `WAIT` takes effect in tools/sounds/film.mjs (eating fry, burp, and cog turn). */
const EARLY: readonly Felt[] = [
  { at: 2.5, who: 'fish', what: 'eat', k: .8, side: .1, heft: .3 },
  { at: 3, who: 'fish', what: 'eat', k: .9, side: .1, heft: .45 },
  { at: 3.5, who: 'fish', what: 'eat', k: 1, side: .1, heft: .6 },
  { at: 3.74, who: 'fish', what: 'meal', k: .5, side: .1, heft: .55 },
  { at: 5.85, who: 'fish', what: 'scrape', k: .35, side: .25, heft: .2 },
  { at: 6.1, who: 'fish', what: 'scrape', k: .35, side: .15, heft: .2 },
  { at: 6.32, who: 'fish', what: 'scrape', k: .35, side: .05, heft: .2 },
  { at: 6.55, who: 'fish', what: 'scrape', k: .35, side: 0, heft: .2 },
];
/** Cues from `seen` onward, written in pre-`WAIT` seconds to match tools/sounds/film.mjs. */
const AFTER: readonly Felt[] = [
  { at: 5, who: 'fish', what: 'eat', k: .65, heft: 1, lamp: 'heart' },
  { at: 5.16, who: 'fish', what: 'eat', k: .45, heft: 1 },
  { at: 5.5, who: 'fish', what: 'eat', k: .8, heft: 1, lamp: 'heart' },
  { at: 5.66, who: 'fish', what: 'eat', k: .55, heft: 1 },
  { at: 5.72, who: 'fish', what: 'join', k: .45, side: .3, heft: .8 },
  { at: 6, who: 'both', what: 'hunter', k: 1, heft: .9 },
  { at: 7, who: 'both', what: 'hunter', k: .85, heft: .95 },
  { at: 8, who: 'hunter', what: 'bump', k: .7, side: -.5, heft: .8 },
  { at: 8.5, who: 'hunter', what: 'bump', k: .78, side: .5, heft: .8 },
  { at: 9, who: 'hunter', what: 'bump', k: .85, side: -.5, heft: .85 },
  { at: 9.5, who: 'hunter', what: 'strike', k: .95, heft: .85 },
  { at: 11, who: 'both', what: 'lunge', k: 1, heft: .9 },
  { at: 12, who: 'both', what: 'lunge', k: .9, heft: .85 },
  { at: 13.02, who: 'fish', what: 'scrape', k: .35, side: .35, heft: 0 },
  { at: 13.26, who: 'fish', what: 'scrape', k: .35, side: .35, heft: 0 },
  { at: 13.4, who: 'fish', what: 'join', k: .45, side: .3, heft: .1 },
  { at: 13.6, who: 'fish', what: 'dash', k: 1, side: .5, heft: .3 },
  { at: 14, who: 'both', what: 'lunge', k: .7, side: -.4, heft: .7 },
  { at: 14.5, who: 'fish', what: 'dash', k: .65, side: .3, heft: .4 },
  { at: 15, who: 'both', what: 'eat', k: .75, side: -.25, heft: .85 },
  { at: 15.5, who: 'fish', what: 'dash', k: .7, side: .2, heft: .5 },
  { at: 15.765, who: 'hunter', what: 'eat', k: .9, heft: .75 },
  { at: 16, who: 'both', what: 'hunter', k: .9, heft: 1 },
  { at: 16.6, who: 'both', what: 'eat', k: .7, heft: 1 },
  { at: 17, who: 'both', what: 'eat', k: .75, heft: 1 },
  { at: 17.5, who: 'both', what: 'bump', k: .95, heft: .85 },
  { at: 18, who: 'hunter', what: 'bonk', k: 1, heft: .85 },
  { at: 19.5, who: 'fish', what: 'fish', k: .75, side: .1, heft: .2 },
  { at: 20, who: 'fish', what: 'ready', k: .95, side: .1, heft: .6 },
  { at: 21, who: 'hunter', what: 'bump', k: 1, side: -.5, heft: .95 },
  { at: 21.5, who: 'fish', what: 'bump', k: 1, side: .5, heft: .5 },
  { at: 22, who: 'both', what: 'eat', k: .65, side: -.25, heft: .8 },
  { at: 22.5, who: 'both', what: 'eat', k: .7, side: .25, heft: .8 },
  { at: 23, who: 'both', what: 'dash', k: .9, heft: .6 },
  { at: 23.5, who: 'both', what: 'lunge', k: 1, heft: .9 },
];
/** What is felt in the hands, synced to the score in tools/sounds/film.mjs. */
export const CUES: readonly Felt[] = [...EARLY, ...AFTER.map(c => ({ ...c, at: late(c.at) }))];

/** Continuous rumble under the score's risers, roar, slow-motion and final charge. */
export function humAt(at: number): readonly [Partial<Level>, number] | null {
  const t = at - WAIT;
  // Riser and accelerating snare/tom roll into the roar; stops dead at 10.9.
  if (t >= 10 && t < 10.9) {
    const k = part(t, 10, 10.9) ** 1.6;
    return [{ low: .12 + .55 * k, high: .06 + .34 * k, grain: .1 + .4 * k }, 0];
  }
  // The roar and gale blasting the fish; cuts to complete silence at 12.75.
  if (t >= 11 && t < 12.75) {
    const gale = .78 + .22 * Math.sin((t - 11) * 24);
    return [{ low: .85 * gale, high: .35 * gale, grain: .85 * gale }, 0];
  }
  // Time slows to a crawl, then swells into the snap at 17.5.
  if (t >= 16.05 && t < 17.48) {
    const k = part(t, 17.12, 17.48) ** 2;
    return [{ low: .14 + .36 * k, high: .35 * k, wash: .35 }, 0];
  }
  // Final charge crescendo until the jaws close.
  if (t >= 23 && t < 24) {
    const k = part(t, 23, 24);
    return [{ low: .35 + .6 * k, high: .25 + .55 * k, grain: .3 + .55 * k }, 0];
  }
  return null;
}

/* ------------------------------------------------------------------ time */

/** How far `t` is from `a` to `b`, 0 to 1. */
const part = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));
/** Fast, and then hardly at all. */
const slam = (k: number): number => 1 - (1 - clamp(k)) ** 5;
const rush = (k: number): number => clamp(k) ** 3;
/** Up at once at `at`, and gone after `long`. */
const hit = (t: number, at: number, long: number): number => (t < at ? 0 : (1 - part(t, at, at + long)) ** 2);
/** The last of them that has come. */
const latest = (t: number, all: readonly number[]): number => all.reduce((was, at) => (at <= t ? at : was), -9);
/** Drawn a few times a second, as an animator would: bodies step, the camera glides. */
const drawn = (t: number, fps = 15): number => Math.floor(t * fps + .001) / fps;
const shaken = (t: number, by: number, seed = 0): V3 => scale([noise(t * 19, seed) - .5, noise(t * 19, seed + 9) - .5, noise(t * 19, seed + 21) - .5], by * 2);

/* ------------------------------------------------------------------ colours */

const hex = (s: string): V3 => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255) as unknown as V3;
const INK = hex('#090d24'), PAPER: V3 = [1, .985, .94], RED = hex('#ff3b30'), GOLD = hex('#ffb52e');
/** The reef on a good morning. */
const REEF: Look = {
  top: hex('#c9f7dd'), mid: hex('#35b4bd'), low: hex('#125080'), ink: INK, shade: [.42, .48, .78], key: [1.06, 1.03, .95], rim: hex('#e2fff0'), fog: hex('#43b7bf'), ray: hex('#fbffdc'),
  sun: [.3, .52, -.8], lamp: [.4, .85, .5], back: [.3, .6, -.7], near: 14, far: 62, dots: 1, hatch: .3, ridge: 1, disc: 1, rays: .85, wet: 1, dark: 0,
};
/** The same water with the light gone out of it. */
const HUSH: Look = { ...REEF, top: hex('#3b8a9e'), mid: hex('#175078'), low: hex('#0a1d48'), shade: [.3, .36, .7], key: [.86, .95, 1], fog: hex('#1b5a80'), ray: hex('#a9e6e0'), rays: .3, wet: .5, hatch: .7, disc: 0 };
/** Where the hammerhead is, it is red. */
const BLOOD: Look = {
  top: hex('#ff7a45'), mid: hex('#c01630'), low: hex('#1d0416'), ink: hex('#0a0310'), shade: [.2, .13, .3], key: [1, .8, .74], rim: hex('#ff6a4a'), fog: hex('#8f1029'), ray: hex('#ffd9a0'),
  sun: [.1, .95, -.28], back: [-.2, .8, -.6], near: 16, far: 60, dots: 1, hatch: .8, ridge: .7, disc: 1, rays: 1, wet: 0, dark: 0, lamp: [.3, .75, .6],
};
/** Nothing but dark, and something in it. */
const ABYSS: Look = { ...BLOOD, top: hex('#5e0a24'), mid: hex('#1e0518'), low: hex('#050109'), shade: [.12, .08, .2], key: [.95, .62, .58], rim: hex('#ff3a34'), fog: hex('#12030f'), ray: hex('#ff5a3c'), sun: [.05, .9, .5], back: [0, .75, -.8], near: 9, far: 30, ridge: 0, disc: 0, rays: 0, hatch: 1 };
/** Flight. */
const STORM: Look = { ...REEF, top: hex('#8df0d8'), mid: hex('#1592a8'), low: hex('#0a2a5c'), shade: [.26, .3, .66], key: [1.05, 1, .92], rim: hex('#c8fff2'), fog: hex('#1c86a0'), near: 17, far: 70, hatch: .7, rays: .5, wet: .4, sun: [.3, .85, .3], lamp: [.3, .8, .55], back: [-.7, .5, -.4] };
/** What a small fish can be. */
const BLAZE: Look = { ...REEF, top: hex('#57b9f0'), mid: hex('#1c4fb4'), low: hex('#0d1558'), ink: hex('#0a0a2c'), shade: [.62, .4, .62], key: [1.08, 1.03, .92], rim: hex('#fff2a8'), fog: hex('#1c4fb4'), ray: hex('#fffbe0'), ridge: 0, disc: 0, rays: 0, hatch: .35, wet: 0, sun: [.5, .7, .6], lamp: [.5, .7, .6], back: [-.6, .5, -.6] };

/* ------------------------------------------------------------------ the set */

/** The bed, as the shaders raise it. */
export const hills = (x: number, z: number): number => .9 * Math.sin(x * .13 + 1) * Math.cos(z * .17) + .35 * Math.sin(x * .41 + z * .3) + .12 * Math.sin(z * .9 - x * .5);
const SAND = hex('#e9cf98'), WEED = [hex('#3f8a4e'), hex('#2f6d57'), hex('#7aa845')], CORALS = [hex('#f0607e'), hex('#ff8a5c'), hex('#b45fc0'), hex('#f7b24a')], MOSS = [hex('#4f8f76'), hex('#8c5a9a'), hex('#5b8f4c')];
const bed = (hue: V3 = SAND, x = 0, z = 0): Body => ({ model: 'sand', at: [x, 0, z], size: 170, hue });
/** Rocks, coral and kelp over a stretch of the bed, none where `clear` says so. */
function grown(seed: number, n: number, [x0, x1]: readonly [number, number], [z0, z1]: readonly [number, number], clear: (x: number, z: number) => boolean, tall = 1): Body[] {
  const out: Body[] = [];
  for (let i = 0; i < n; i++) {
    const h = (k: number) => hash(i * 7 + k, seed), x = lerp(x0, x1, h(0)), z = lerp(z0, z1, h(1)), kind = h(2);
    if (clear(x, z)) continue;
    const at: V3 = [x, hills(x, z), z], turn: V3 = [Math.cos(h(3) * TAU), 0, Math.sin(h(3) * TAU)];
    if (kind < .36) out.push({ model: h(4) < .5 ? 'rock0' : 'rock1', at: [x, at[1] - .3, z], aim: turn, size: lerp(.8, 2.6, h(5) ** 2) * tall, hue: MOSS[Math.floor(h(6) * 3)], seed: i });
    else if (kind < .68) out.push({ model: h(4) < .5 ? 'coral0' : 'coral1', at, aim: turn, size: lerp(.55, 1.25, h(5)) * tall, hue: CORALS[Math.floor(h(6) * 4)], seed: i });
    else for (let k = 0; k < 4; k++) out.push({ model: 'kelp', at: [x + (hash(i, k) - .5) * 1.3, at[1] - .2, z + (hash(k, i + 3) - .5) * 1.3], size: lerp(3, 7.5, h(5)) * lerp(.7, 1.1, hash(k, i)) * tall, hue: WEED[Math.floor(h(6) * 3)], seed: hash(i, k + 50) });
  }
  return out;
}
const HOME = [bed(), ...grown(3, 90, [-34, 42], [-44, 9], (x, z) => z > -4.5 && z < 6 || z > 5 && Math.abs(x - 2) < 7)];
const LAWN = [bed(), ...grown(12, 46, [-22, 22], [-22, 14], (x, z) => Math.hypot(x - 1, z) < 4.6 || z > 5, .8)];
/** A long gorge to be chased down: `x` runs on for ever, so it comes round again. */
const GORGE = 84, WALLS = grown(21, 120, [0, GORGE], [-26, 9], (_, z) => z > -5, 1.35), FRONT = grown(33, 60, [0, GORGE], [6.5, 9.5], () => false, .5).filter(b => b.model === 'coral0' || b.model === 'coral1');
const gorge = (x: number): Body[] => [bed(SAND, x), ...[...WALLS, ...FRONT].map(b => ({ ...b, at: [b.at[0] + Math.round((x - b.at[0]) / GORGE) * GORGE, b.at[1], b.at[2]] as V3 })).map(b => ({ ...b, at: [b.at[0], hills(b.at[0], b.at[2]) - .3, b.at[2]] as V3 }))];

/** Specks that hang in the water, so that a camera that moves is seen to. */
function specks(t: number, at: V3, n: number, wide: number, hue: V3, size = .03, seed = 0): Bit[] {
  return Array.from({ length: n }, (_, i) => {
    const near = (k: number, drift: number) => { const p = hash(i, seed + k) * wide * 2 + drift - at[k]; return at[k] + ((p % (2 * wide)) + 2 * wide) % (2 * wide) - wide; };
    return { at: [near(0, t * .1), near(1, -t * .12), near(2, 0)], size: size * lerp(.5, 1.4, hash(i, seed + 5)), hue, kind: 'speck' };
  });
}
function rising(t: number, at: V3, n: number, wide: number, seed = 0, size = .1): Bit[] {
  return Array.from({ length: n }, (_, i) => {
    const fast = lerp(.7, 1.6, hash(i, seed)), y = (hash(i, seed + 1) * 8 + t * fast) % 8;
    return { at: [at[0] + (hash(i, seed + 2) - .5) * wide + Math.sin(t * 2 + i) * .1, at[1] + y - 2, at[2] + (hash(i, seed + 3) - .5) * wide], size: size * lerp(.35, 1.3, hash(i, seed + 4)), hue: hex('#c9fbf0'), kind: 'bubble' };
  });
}
/** Thrown out from a spot at `at0`, fast at first. */
function spray(t: number, at0: number, at: V3, n: number, far: number, { hue = hex('#dffdf4'), kind = 'bubble' as Bit['kind'], size = .12, way = [0, 0, 0] as V3, seed = 0, lasts = .9 } = {}): Bit[] {
  const age = t - at0;
  if (age < 0 || age > lasts) return [];
  const k = 1 - Math.exp(-age * 5), fade = 1 - (age / lasts) ** 2;
  return Array.from({ length: n }, (_, i) => {
    const a = hash(i, seed) * TAU, b = Math.acos(hash(i, seed + 1) * 2 - 1), r = far * lerp(.35, 1, hash(i, seed + 2)), d: V3 = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)], go = add(scale(d, r), scale(way, far));
    return { at: add(at, scale(go, k)), size: size * lerp(.4, 1.4, hash(i, seed + 3)) * fade, hue, kind, ...(kind === 'streak' ? { pull: scale(unit(go), size * 7 * fade) } : {}) };
  });
}
/** What a fast body leaves behind it. */
const wake = (path: (t: number) => V3, t: number, n: number, long: number, wide: number, hue: V3, size: number): Bit[] => Array.from({ length: n }, (_, i) => {
  const back = drawn(t, 24) - (i + hash(i, Math.floor(t * 24))) / n * long, p = path(back), q = path(back - .03), off: V3 = [0, (hash(i, 1) - .5) * wide, (hash(i, 2) - .5) * wide];
  return { at: add(p, off), size: size * (1 - i / n), pull: scale(unit(sub(p, q)), size * 12), hue, kind: 'streak' as const };
});

/* ------------------------------------------------------------------ the shots */

type Shot = (t: number) => Picture;
const one = (view: View, lens: Lens = {}): Picture => ({ views: [view], lens });
const from = (t: number, by: number, v: Omit<View, 'look'> & { look: Look }, seed = 0): View => (by > .001 ? { ...v, from: add(v.from, shaken(t, by, seed)), to: add(v.to, shaken(t, by, seed + 50)) } : v);
const FRY = [hex('#7d6be0'), hex('#3fa9e8'), hex('#c98bea'), hex('#59c7c0')];
function school(t: number, at: V3, n: number, wide: number, way: V3, seed: number, size = .22): Body[] {
  const beat = drawn(t);
  return Array.from({ length: n }, (_, i) => ({
    model: 'fry' as Model, at: [at[0] + (hash(i, seed) - .5) * wide * 1.8, at[1] + (hash(i, seed + 1) - .5) * wide * .7 + Math.sin(t * 1.6 + i) * .12, at[2] + (hash(i, seed + 2) - .5) * wide] as V3,
    aim: add(way, [0, Math.sin(t * 1.3 + i * 2) * .12, Math.cos(t + i) * .15]), size: size * lerp(.75, 1.2, hash(i, seed + 3)), swim: [beat * 16 + i, 1, 0, 0] as const, hue: FRY[i % 4], flutter: .4,
  }));
}

/** Where it swims in the morning. */
const morning = (t: number): V3 => [-3.4 + t * 1.75, 3.1 + Math.sin(t * 2.1) * .22, 0];
/** The reef, and a small fish that has it to itself. */
const alone: Shot = t => {
  const at = morning(t), k = smooth(t / 2.4), beat = drawn(t);
  return one({
    from: [lerp(-2.4, .3, k), lerp(4.6, 3.5, k), lerp(15.5, 10.5, k)], to: [lerp(1.2, .7, k), lerp(4.6, 3.5, k), 0], fov: 40, look: REEF,
    bodies: [...HOME, ...school(t, [6 + t * .5, 5.6, -7], 16, 4.5, [1, .1, .2], 4), ...school(t, [-7 + t * .6, 3.4, -11], 14, 4, [1, 0, -.2], 9),
      { model: 'fish', at, aim: [1, Math.cos(t * 2.1) * .2, 0], swim: [beat * 11, .7, 0, 0], jaw: .1, eyes: [.1, .1, .8, 0] },
      { model: 'kelp', at: [-5.6, -1, 8.6], size: 9, hue: WEED[1], seed: .3, dark: .8 }, { model: 'kelp', at: [-6.2, -1, 8.2], size: 7, hue: WEED[1], seed: .72, dark: .8 }, { model: 'coral0', at: [6, .3, 7.2], size: 1.5, hue: CORALS[2], seed: 5, dark: .7 }],
    bits: [...specks(t, [0, 4, 4], 90, 9, hex('#f4ffe0'), .028), ...rising(t, [3, 1, -3], 12, 4)],
  }, { fade: 1 - part(t, .1, .7) });
};

/** Bites on these beats, each of its own fry. */
const BITES = [2.5, 3, 3.5];
/** And up it comes again. */
const BURP = 3.74;
/** It eats. Snap, snap, snap, and excuse me. */
const hungry: Shot = t => {
  const surge = BITES.reduce((s, b) => s + .5 * Math.exp(-(((t - b) / .1) ** 2)), 0), x = t * 2.6, at: V3 = [x + surge * .5, 3.2 + Math.sin(t * 3) * .1, 0], beat = drawn(t), mouth: V3 = [at[0] + 1.02, at[1] - .12, 0];
  const gape = BITES.reduce((s, b) => Math.max(s, t < b ? smooth((t - b + .24) / .14) : 0), 0), just = latest(t, BITES), full = BITES.filter(b => b <= t).length;
  return one(from(t, .1 * hit(t, just, .25), {
    from: [x + .9 - .5 * part(t, 2, 4), 3.25, 4.6 - .7 * smooth(part(t, 2, 4))], to: [x + .75, 3.12, 0], roll: -.05, fov: 38, look: REEF,
    bodies: [...HOME.map(b => (b.model === 'sand' ? b : { ...b, at: add(b.at, [4, 0, -5]) })),
      { model: 'fish', at, aim: [1, .04, .1], roll: Math.sin(t * 7) * .06, size: 1 + .03 * full, long: 1 - .06 * full + .14 * hit(t, just, .2) - .16 * smooth(part(t, 3.62, 3.72)) + .3 * hit(t, BURP, .22), swim: [beat * 17, .8, 0, 0], jaw: Math.max(gape, t >= BURP ? .75 * hit(t, BURP, .3) : 0), eyes: [.25, -.02, .82, full === 3 ? .5 * smooth(part(t, 3.56, 3.66)) : 0], brow: [full === 3 ? -.25 : .08, 0], flutter: .9 },
      // They see it coming, and are too slow.
      ...BITES.flatMap((b, i) => (t >= b ? [] : [{ model: 'fry' as Model, at: add(mouth, [(b - t) * 2.6 + .1, Math.sin(t * 9 + i * 2) * .1 * (b - t) + .02, (i - 1) * .6 * (b - t)]), aim: [1, .15 * Math.sin(t * 20 + i), .2 * Math.cos(t * 17)] as V3, size: .2, swim: [beat * 34 + i, 1.5, 0, 0] as const, hue: FRY[i] }])),
      ...school(t, [x + 4.5, 4.6, -5], 9, 2.6, [1, .2, -.2], 30, .2)],
    bits: [...specks(t, [x, 3, 1], 60, 5, hex('#f4ffe0'), .02), ...(t < BURP ? [] : [0, 1, 2, 3].map((i): Bit => ({ at: add(mouth, [.16 + i * .1 + (t - BURP) * (1.5 + i * .5), .06 + (t - BURP) * (.9 - i * .3), .25 + i * .05]), size: [.3, .13, .09, .06][i] * (.45 + .55 * slam((t - BURP) * 7)), hue: hex('#c9fbf0'), kind: 'bubble' }))), ...BITES.flatMap((b, i) => [...spray(t, b, mouth, 10, .9, { size: .06, seed: i, lasts: .5 }), ...(t >= b && t < b + .13 ? [{ at: add(mouth, [.12, .02, .3]), size: .42 + (t - b) * 1.4, turn: i * 2, hue: [GOLD, hex('#ff8f6b'), hex('#ffe066')][i], kind: 'burst' as const }] : [])])],
  }, .3 * i3(t)), { split: .004 * hit(t, just, .2) });
};
const i3 = (t: number): number => Math.floor(t * 2);

/** When the fish stops, from when until when it glances back, and then again, and when it turns round and has. */
const STOPS = 4.6, GLANCES = [[5.05, 5.35], [5.6, 6]] as const, TURNS = 5.75, ROUND = 6.7;
/**
 * Something comes between it and the sun, from behind. Its shadow stays. The little ones are gone at once, and the fish has
 * a think about it: it looks back without moving anything but its eye, and ahead, and back, and only then turns, slowly.
 */
const shade: Shot = t => {
  const k = part(t, 4, 5), at: V3 = [lerp(-.5, .9, 1 - (1 - part(t, 4, 4.75)) ** 2), 2.3 + .05 * Math.sin(t * 2.4), 0], beat = drawn(t), over = part(t, 4.08, 4.7), x = lerp(-17, -4.65, 1 - (1 - over) ** 1.8) + .12 * part(t, 4.7, 7);
  const still = smooth(part(t, STOPS, STOPS + .15)), round = smooth(part(beat, TURNS, ROUND)), a = Math.PI * round, pan = smooth(part(t, 4, 4.9)), close = smooth(part(t, 4.65, 5.3)) * .85 + .15 * part(t, 5.3, 7), up = smooth(part(beat, ROUND - .2, ROUND + .1));
  const back = Math.max(...GLANCES.map(([a, b]) => smooth(part(t, a, a + .07)) * (1 - smooth(part(t, b, b + .1))))), look = mixed(REEF, HUSH, smooth((k - .35) / .5));
  return one({
    from: [lerp(-1.2, lerp(-2.7, -.8, close), pan), lerp(lerp(10.2, 9.7, pan), 5.7, close), lerp(6.5, 4.4, close)], to: [lerp(.7, lerp(-1.9, -.2, close), pan), lerp(1.2, 1.8, close), .1], roll: .12 - k * .1, fov: 42, look: { ...look, lamp: [.12, 1, .1], rays: 0, disc: 0 }, shadow: [x, -.6 + over * .5, .06, 1.35],
    bodies: [...LAWN.filter(b => b.model !== 'kelp' || b.at[2] < -2), { model: 'fish', at, aim: [Math.cos(a), .35 * up, .1 + Math.sin(a)], long: 1 - .1 * hit(t, STOPS, .3), swim: [Math.min(beat, STOPS) * 12 + Math.max(0, beat - STOPS) * 4, lerp(.8, .14, still) + .2 * Math.sin(a), .9 * Math.sin(a), .3 * up], jaw: .05 + .3 * up,
      eyes: [.1 - .62 * back, .4 * up, lerp(.8, .55, still), .9 * Math.max(hit(t, 4.86, .12), hit(t, 5.44, .12))], pop: [.22 * still + .15 * up, 0], brow: [-.2 * still, 0], flutter: lerp(1, .35, still) }, ...school(t, [at[0] + 3 + rush(over) * 16, 2, -1.5 - rush(over) * 3], 12, 2.4, [1, 0, -.2], 40, .19)],
    bits: specks(t, [0, 4, 2], 60, 6, hex('#f4ffe0'), .03),
  });
};
/** Halfway from one light to another. */
function mixed(a: Look, b: Look, k: number): Look {
  return Object.fromEntries(Object.entries(a).map(([n, v]) => { const w = b[n as keyof Look]; return [n, typeof v === 'number' ? lerp(v, w as number, k) : between(v as V3, w as V3, k)]; })) as unknown as Look;
}

/** And it sees what. From here on the hammerhead is on the left and the fish on the right, whatever the camera does. */
const seen: Shot = t => {
  const k = part(t, 5, 6), eye: V3 = [-.53, 3.15, .4], fear = smooth(part(t, 5.1, 5.35)), beat = drawn(t);
  return one(from(t, .012 + .02 * hit(t, 5.5, .3), {
    from: add(eye, [-.42, .06, 1.35 - .5 * k]), to: add(eye, [-.05, 0, 0]), roll: .12 * k - .06, fov: 34, look: { ...HUSH, lamp: [-.2, .7, .6] },
    bodies: [{ model: 'fish', at: [0, 3, 0], aim: [-1, 0, 0], swim: [beat * 2, .1, 0, 0], jaw: .3, eyes: [.02, .12, lerp(.95, .5, fear) + .05 * Math.sin(t * 50) * fear, 0], pop: [.3 * slam(part(t, 5.1, 5.4)) + .06 * Math.sin(t * 38) * hit(t, 5.15, .5), 0], brow: [-.12, smooth(part(t, 5.12, 5.95)) * .98 + .02] }],
    bits: specks(t, [-.5, 3, 1], 30, 1.4, hex('#a9e6e0'), .008),
  }), { fade: part(t, 5.88, 5.97), split: .006 * hit(t, 5.5, .25) });
};

/** It is enormous. It comes on until it hangs over the fish, and stays in front of it. */
const above: Shot = t => {
  const k = part(t, 6, 8), beat = drawn(t), near = 1 - (1 - k) ** 1.7, x = lerp(-12.5, -3.4, near), low = smooth(part(t, 6.7, 8));
  return one(from(t, .16 * hit(t, 6, .8), {
    from: [2.6, 1.1, 6.6], to: [.6 + k * .8, 5.4 + k * .35, -2.4], roll: -.1 + .1 * k, fov: 62, look: { ...BLOOD, sun: [.02, .78, -.62] },
    bodies: [bed(hex('#7a2436')), ...LAWN.slice(1).map(b => ({ ...b, dark: .92 })),
      { model: 'shark', at: [x, 9.7 - low * .9, -4.6], aim: [1, -.04 - .12 * low, .22], roll: -.16, size: 1.62, swim: [beat * 3.4, lerp(1, .6, near), .25, -.15 * low], jaw: .12, dark: .96, eyes: [0, 0, 1, 0], brow: [0, 1] },
      { model: 'fish', at: [4.7 + .35 * low, 2.05 - .12 * low, 1.5], aim: [-1, .62, .18], size: .62, swim: [beat * 6, .3, 0, .3], jaw: .5, eyes: [.05, .2, .32, 0], pop: [.45, .1] }],
    bits: [...specks(t, [1, 5, 0], 70, 8, hex('#ffc79a'), .035), ...rising(t, [4, 2.2, 1.6], 7, 1.2, 3, .06)],
  }), { stamp: t < 6.085 ? [1, .4, false, true] : undefined, split: .01 * hit(t, 6, .5) });
};

/** What it is made of, a piece to each beat. */
const eye: Shot = t => {
  const k = part(t, 8, 8.5);
  return one(from(t, .03 * hit(t, 8, .3), {
    from: [5.1 - k * .3, .42, 4.6 - k * .35], to: [3.72, .06, 2.3], roll: -.16 + k * .06, fov: 26, look: { ...ABYSS, near: 20, far: 60, sun: [.3, .7, .8], back: [-.4, .9, -.3] },
    bodies: [{ model: 'shark', at: [0, 0, 0], jaw: .08, eyes: [lerp(-.2, .14, slam((k - .3) * 2)), 0, lerp(1.7, .62, slam((k - .22) * 1.7)), lerp(1.06, .2, slam((k - .1) * 1.9))], brow: [.42, 1] }],
    bits: specks(t, [4.5, 0, 3.6], 26, 1.4, RED, .008),
  }), stamped(t, 8));
};
const stamped = (t: number, at: number, hot = true): Lens => ({ ...(t < at + .07 ? { stamp: [1, .3, false, hot] as const } : {}), split: .008 * hit(t, at, .25) });
const blade: Shot = t => {
  const k = part(t, 8.5, 9), x = lerp(-3.4, .5, k), beat = drawn(t);
  return one(from(t, .05 * hit(t, 8.5, .3), {
    from: [5.4, 1.35, 2.5], to: [.4, 2, -.2], roll: .22, fov: 46, look: { ...BLOOD, sun: [-.5, .5, -.75], rays: .9 },
    bodies: [{ model: 'shark', at: [x, 0, 0], aim: [1, 0, .16], roll: .12, swim: [beat * 6, .7, 0, 0], jaw: .1, dark: .72, brow: [.4, 1] }],
    bits: wake(s => [x + .1 - (t - s) * 11, 3.1, 0], t, 9, .22, .5, PAPER, .028),
  }), stamped(t, 8.5));
};
const tail: Shot = t => {
  const k = part(t, 9, 9.5);
  return one(from(t, .05 * hit(t, 9, .3), {
    from: [-9.4 + k * .8, .1, 3], to: [-2, .5, -.3], roll: -.2, fov: 50, look: { ...ABYSS, near: 12, far: 40, back: [.5, .8, .3], sun: [-.7, .6, .5] },
    bodies: [{ model: 'shark', at: [k * 1.6, 0, 0], swim: [lerp(2.4, 6.2, slam(k * .9)), 1.8, 0, 0], jaw: .1 }],
    bits: [...spray(t, 9.06, [-6.4, .6, 1], 26, 3, { size: .09, seed: 5, lasts: .6, way: [-.6, 0, .4], hue: hex('#ffb8a0') })],
  }), stamped(t, 9));
};
const teeth: Shot = t => {
  const k = part(t, 9.5, 10), beat = drawn(t);
  return one(from(t, .04 * hit(t, 9.5, .3) + .015, {
    from: [6.1 - k * .4, -.75, 2.5 - k * .2], to: [3.2, -.72, .1], roll: .12, fov: 36, look: { ...BLOOD, low: hex('#3a0820'), top: hex('#c01630'), sun: [.5, .6, .7], rays: 0, disc: 0, ridge: 0 },
    bodies: [{ model: 'shark', at: [0, 0, 0], swim: [beat, .1, 0, 0], jaw: lerp(.02, .62, slam((k - .12) * 1.1)), eyes: [.2, 0, .6, .3], brow: [.4, 1] }],
    bits: [...spray(t, 9.56, [3.4, -.8, .5], 16, 1.5, { size: .07, seed: 8, way: [.5, .3, .3], hue: hex('#ffd0c0') })],
  }), stamped(t, 9.5));
};

/** Out of the dark, straight at whoever is watching. */
const roar: Shot = t => {
  const come = part(t, 10, 11), x = lerp(-15.5, -7.7, 1 - (1 - come) ** 1.7) + 1.4 * smooth(part(t, 11, 12)), loud = t < 11 ? 0 : smooth((t - 11) * 14), beat = drawn(t), open = t < 11 ? .1 + .1 * part(t, 10.6, 11) : lerp(.2, 1, slam((t - 11) * 3));
  return one(from(t, .09 * loud + .3 * hit(t, 11, .35), {
    from: [0, -.35 - .25 * part(t, 11, 12), .25], to: [-6, .12, 0], roll: Math.sin(t * 1.3) * .04, fov: 48, look: { ...ABYSS, ...(t > 11 ? { mid: hex('#7a0c26'), top: hex('#e0283a'), near: 12, far: 44, shade: [.3, .16, .3] as V3 } : {}) },
    bodies: [{ model: 'shark', at: [x, 0, 0], aim: [1, .02, 0], roll: Math.sin(beat * 2) * .05, swim: [beat * 4.5, .75, 0, 0], jaw: open, eyes: [.1, 0, .5, .25], pop: [.35, .42], brow: [.42, 1], dark: lerp(.9, .05, smooth(part(t, 10.4, 11.05))) }],
    bits: [...specks(t * 3, [-5, 0, 0], 60, 6, RED, .025), ...(t > 11 ? [0, .12, .24, .36, .5].flatMap((b, i) => spray(t, 11 + b, [x + 3.6, -1, 0], 14, 5, { size: .15, seed: 20 + i, way: [1.3, .1, 0], lasts: .8, hue: hex('#ffd9cc') })) : [])],
  }), { lines: loud > .02 ? [.5, .46, .75 * loud, .4] : undefined, speed: hex('#ff8a6a'), split: .005 * loud + .02 * hit(t, 11, .4), stamp: t >= 11 && t < 11.075 ? [1, .22, false, true] : undefined, fade: 1 - part(t, 10, 10.18) });
};

/** When the roar is over, when the fish has thought about it, and when it is no longer there. */
const HUSHED = 12.75, GONE = 13.6;
/** A fish drawn in the air it left, nose at 1. */
const GHOST: readonly V3[] = [[1.25, 0, 0], [.95, .46, 0], [.3, .74, 0], [-.45, .5, 0], [-1, .13, 0], [-1.5, .5, 0], [-2.05, .92, 0], [-1.78, 0, 0], [-2.05, -.92, 0], [-1.5, -.5, 0], [-1, -.13, 0], [-.45, -.5, 0], [.3, -.74, 0], [.95, -.46, 0], [1.25, 0, 0]];
/** What a roar is like for whoever is roared at. */
const blasted: Shot = t => {
  const gale = t < HUSHED ? 1 : (1 - part(t, HUSHED, HUSHED + .12)) ** 2, beat = drawn(t, 24), k = part(t, 12, 14), blink = Math.max(hit(t, 13.02, .14), hit(t, 13.26, .14)), wind = part(t, GONE - .2, GONE), fled = t >= GONE;
  const at: V3 = [2.1 + .12 * gale * Math.sin(t * 61) - .3 * smooth(wind), 3 + .08 * gale * Math.sin(t * 47), .5], lean = part(t, HUSHED, 13.2);
  return one(from(t, .05 * gale + .1 * hit(t, GONE, .25), {
    from: [.75 - .2 * k, 3.05, 7.6 - k * .7], to: [.35, 2.95, 0], roll: .05 * gale, fov: 40, look: { ...HUSH, top: hex('#5fb9b8'), mid: hex('#1f6e94'), near: 16, far: 50, sun: [.3, .75, .6], back: [-.5, .7, -.5], hatch: .5 },
    bodies: [...LAWN, { model: 'shark', at: [-7.1 + .45 * smooth(lean), 3.7 - .1 * smooth(lean), -.4], aim: [1, -.05, .06], roll: .05, size: 1.1, swim: [t * 2, .2, 0, 0], jaw: lerp(.12, .95 + .05 * Math.sin(t * 40), gale), eyes: [.35, -.1, .5, .3], brow: [.45, 1] },
      ...(fled ? [] : [{ model: 'fish' as Model, at, aim: [-1, -.02 + .1 * gale, .42] as V3, roll: .12 * gale * Math.sin(t * 33), size: 1, long: 1 + .1 * gale * Math.sin(t * 44) - .3 * smooth(wind),
        swim: [beat * (gale > .5 ? 60 : 5), .5 * gale + .15, .5 * gale, .5 * gale] as const, jaw: gale > .3 ? .45 + .4 * Math.sin(t * 55) : t > 13.38 ? .3 : .04, eyes: [.1, 0, lerp(.2, .8, smooth(wind)) + .1 * gale, blink * 1.7] as const, pop: [lerp(.55, .4, lean), .75] as const, brow: [-.12, 0] as const, flutter: .7 + 1.9 * gale }])],
    bits: [...Array.from({ length: gale > .05 ? 60 : 0 }, (_, i): Bit => { const u = (hash(i, 1) + t * lerp(1.3, 2.4, hash(i, 2))) % 1, w = .3 + u * 2.4; return { at: [-2 + u * 8, 2.75 + (hash(i, 3) - .5) * w * 1.6, .2 + (hash(i, 4) - .5) * w * 1.4], size: (.035 + .1 * hash(i, 5) ** 2) * gale, hue: hex('#d9fff6'), kind: i % 4 ? 'bubble' : 'streak', ...(i % 4 ? {} : { pull: [.5, 0, 0] as V3 }) }; }),
      // Not a word. One bubble.
      ...(t > 13.38 && !fled ? [{ at: add(at, [-1.05, .02 + (t - 13.38) * 1.2, .5]), size: .1, hue: hex('#d9fff6'), kind: 'bubble' as const }] : []),
      ...(fled ? [...[...Array.from({ length: 58 }, (_, i) => along(GHOST, i / 58)), [.62, .2, 0] as V3].map((p, i): Bit => { const out = 1 + (t - GONE) * .2; return { at: add([1.9, 3, .5], [-p[0] * out, p[1] * out + (t - GONE) * .2, 0]), size: i === 58 ? .17 : lerp(.075, .105, hash(i, 3)), hue: hex('#d9fff6'), kind: 'bubble' }; }), ...wake(s => [4 + (s - GONE) * 34, 3, .4], t, 12, .12, .8, GOLD, .05)] : [])],
  }), { lines: gale > .3 ? [.12, .5, .16 * gale, .7] : undefined, speed: hex('#e8fff8'), split: .0025 * gale });
};

/** How far down the gorge the fish is, and the hammerhead behind it. */
const flees = (t: number): V3 => [t * 21, 3.5 + Math.sin(t * 5.3) * .7, Math.sin(t * 3.7) * .8];
/**
 * How far the hammerhead's nose is behind the middle of the fish. It only ever gets closer, over all the shots of the
 * chase: each shows less water between the two than the one before.
 */
const gap = (t: number): number => (t < 15 ? lerp(5.6, 4.2, smooth(part(t, 14, 15))) : t < 15.5 ? lerp(4.2, 3.2, smooth(part(t, 15, 15.5))) : lerp(3.2, 2.3, smooth(part(t, 15.5, 16))));
/** Swim! */
const chase: Shot = t => {
  const at = flees(t), k = part(t, 14, 15), beat = drawn(t, 24), hunter = flees(t - .22), bob = Math.cos(t * 5.3) * .18;
  return one(from(t, .07 + .12 * hit(t, 14, .3), {
    from: [at[0] - 3.2 + k * 2.4, 3.2, 10.6 - k * 1.4], to: [at[0] - 2.9, 3.6, 0], roll: .05 - .1 * k, fov: 42, look: STORM,
    bodies: [...gorge(at[0]), { model: 'fish', at, aim: [1, bob, Math.cos(t * 3.7) * .14], roll: Math.sin(t * 6) * .2, long: 1.12, swim: [beat * 36, .8, 0, 0], jaw: .5, eyes: [-.2, .05, .3, 0], pop: [.35, 0], brow: [-.15, 0], flutter: 1.2 },
      { model: 'shark', at: [at[0] - gap(t) - 5, hunter[1] - .1, hunter[2] * .6], aim: [1, bob * .6, 0], roll: Math.sin(t * 4) * .14, size: 1, swim: [beat * 15, 1.15, 0, 0], jaw: .32 + .3 * Math.max(0, Math.sin(t * TAU * 2)), eyes: [.4, .05, .5, .2], brow: [.42, 1] }],
    bits: [...wake(s => add(flees(s), [-1.3, 0, 0]), t, 16, .16, .9, hex('#ffd27a'), .035), ...Array.from({ length: 26 }, (_, i): Bit => ({ at: [at[0] - 14 + ((hash(i, 2) * 26 - t * (6 + 8 * hash(i, 4))) % 26 + 26) % 26, 1 + hash(i, 3) * 5.4, (hash(i, 5) - .5) * 7], size: .05 + .12 * hash(i, 6), hue: hex('#d8fff4'), kind: 'bubble' }))],
  }), { dash: [.34, 0, 1], speed: hex('#e8fff6'), split: .003 });
};
/** It is right behind you. A long lens brings it closer than it is. */
const behind: Shot = t => {
  const at = flees(t), k = part(t, 15, 15.5), beat = drawn(t, 24);
  return one(from(t, .05, {
    from: [at[0] + 6.4 - k * .5, at[1] - .2, at[2] + 2.1], to: [at[0] - 1.6, at[1] + .72, at[2] - .2], roll: -.1 + .16 * k, fov: 33, look: { ...STORM, lamp: [.7, .8, .4] },
    bodies: [...gorge(at[0]), { model: 'fish', at: add(at, [.5, -.5, 1.05]), aim: [1, .02, .5], roll: .16 * Math.sin(t * 9), swim: [beat * 36, 1.1, 0, 0], jaw: .75 + .2 * Math.sin(t * 40), eyes: [.05, 0, .24, 0], pop: [.5, .7], brow: [-.1, 0], flutter: 1.2 },
      { model: 'shark', at: add(at, [.5 - gap(t) - 5, 1.45, -1.1]), aim: [1, 0, .02], roll: .12 * Math.sin(t * 5), swim: [beat * 15, 1, 0, 0], jaw: lerp(.3, .95, smooth(k)), eyes: [.5, 0, .5, .25], brow: [.42, 1] }],
    bits: Array.from({ length: 22 }, (_, i): Bit => ({ at: add(at, [3 - ((hash(i, 2) * 9 + t * 11) % 9), (hash(i, 3) - .5) * 4, (hash(i, 5) - .5) * 5]), size: .03 + .07 * hash(i, 6), hue: hex('#d8fff4'), kind: 'bubble' })),
  }), { lines: [.5, .5, .7, .42], speed: hex('#f2fffa'), split: .004 });
};
/** What the hammerhead sees: its own teeth, and dinner. */
const within: Shot = t => {
  const at = flees(t), beat = drawn(t, 24), nose = add(at, [.4 - gap(t), .25, .1]), body: V3 = [nose[0] - 3.4, nose[1] + .2, nose[2]];
  // It snaps once on nothing, and opens again.
  const gape = .86 - .24 * Math.max(0, 1 - Math.abs(t - 15.77) / .11);
  return one(from(t, .035, {
    from: add(body, [2.42, 0, 0]), to: add(at, [0, -.1, 0]), roll: .1 * Math.sin(t * 6), fov: 76, look: { ...STORM, lamp: [-.5, .7, .4], shade: [.4, .4, .7] },
    bodies: [...gorge(at[0]), { model: 'shark', at: body, aim: [1, .26, 0], jaw: gape, swim: [0, 0, 0, 0] },
      { model: 'fish', at: add(at, [.4, .05, .35 * Math.sin(t * 13)]), aim: [.55, .1, .85 + .15 * Math.sin(t * 13)], roll: .3 * Math.sin(t * 13), swim: [beat * 38, .7, .3 * Math.sin(t * 13), 0], jaw: .4, eyes: [-.15, .05, .26, 0], pop: [.5, .2], flutter: 1.3 }],
    bits: Array.from({ length: 16 }, (_, i): Bit => ({ at: add(at, [5 - ((hash(i, 2) * 8 + t * 12) % 8), (hash(i, 3) - .5) * 3, (hash(i, 5) - .5) * 3.4]), size: .02 + .05 * hash(i, 6), hue: hex('#d8fff4'), kind: 'bubble' })),
  }), { lines: [.5, .52, .25, .7], speed: hex('#f2fffa'), split: .006 });
};

/** The jaws come together, and time nearly stops. */
const SNAP = 17.5;
const slip: Shot = t => {
  // Real time for a moment, a crawl through the middle of it, and then all at once.
  const go = t < 16.2 ? (t - 16) * 1.5 : t < 17.38 ? .3 + (t - 16.2) * .17 : .5 + rush((t - 17.38) / .12) * .5, k = part(t, 16.1, 17.4), way = lerp(-.5, 1.12, smooth(k)), beat = go * 6, spin = lerp(-.4, 2.5, go);
  const at: V3 = [lerp(3.2, 3.95, go), lerp(-.72, -.78, go), lerp(-.1, .75, go * go)], round = lerp(5.4, 4.5, k), mid: V3 = [3, -.62, .1];
  return one(from(t, .02 + .3 * hit(t, 16, .25), {
    from: add(mid, [Math.cos(way) * round, lerp(-.5, .55, k), Math.sin(way) * round]), to: mid, roll: lerp(.16, -.14, k), fov: 44, look: { ...STORM, top: hex('#a8f5e4'), mid: hex('#138a9e'), low: hex('#0b1d52'), rays: 0, ridge: 0, near: 20, far: 60, lamp: [.7, .6, .5], hatch: .8 },
    bodies: [{ model: 'shark', at: [0, 0, 0], swim: [beat, .6, .12, 0], roll: .08, jaw: lerp(.98, .3, go), eyes: [.4, -.1, .45, .2], brow: [.45, 1] },
      { model: 'fish', at, aim: [Math.cos(1 - go * 1.2), .28, Math.sin(1 - go * 1.2)], roll: spin, size: .62, swim: [beat * 2, 1.2, lerp(1.4, -.6, go), 0], jaw: lerp(.55, .1, k), eyes: [lerp(-.1, .3, k), -.05, lerp(.24, .6, smooth(k)), 0], pop: [.5 * (1 - smooth(k * 1.2)), .5], flutter: .9 }],
    bits: [...Array.from({ length: 34 }, (_, i): Bit => { const a = hash(i, 1) * TAU, r = lerp(.7, 2.5, hash(i, 2)) * lerp(.7, 1.15, go); return { at: add(mid, [Math.cos(a) * r + .6, (hash(i, 3) - .5) * 2.6 + go * .3, Math.sin(a) * r]), size: lerp(.03, .11, hash(i, 4) ** 2), hue: hex('#dcfff6'), kind: 'bubble' }; }),
      ...Array.from({ length: 7 }, (_, i): Bit => ({ at: add(at, [-.6 - i * .16, .1 * Math.sin(i * 2), -.35 - i * .12]), size: .05 * (1 - i / 9), pull: scale(unit([.6, .1, .5]), .3), hue: GOLD, kind: 'streak' }))],
  }), { split: .003 + .015 * hit(t, 16, .3), lines: t < 16.2 ? [.5, .5, .8, .35] : undefined, speed: PAPER, stamp: t > 17.44 ? [1, .4, true, false] : undefined });
};
/** There is a gap as wide as a fish, and a hammerhead is as wide as it is. */
const BONK = 18;
const bonk: Shot = t => {
  const since = t - BONK, stuck = since >= 0, beat = drawn(t, 24), k = part(t, SNAP, 19.5), ring_ = stuck ? Math.exp(-since * 5) * Math.cos(since * 30) : 0, come = part(t, SNAP + .06, BONK), wobble = stuck ? Math.exp(-since * 1.6) : 0, daze = slam(since * 5);
  const x = stuck ? -2.75 : lerp(-13.5, -2.75, come), out = part(t, SNAP, SNAP + .42), at: V3 = [lerp(-5, 8.6, out), 2.7 + out * 1, lerp(0, 1.7, out ** 2)];
  const head = (a: number, up: number, r: number): V3 => [x + 3.9 + Math.cos(a) * r * .55, 4.85 + up, Math.sin(a) * r];
  return one(from(t, .5 * hit(t, BONK, .5) + .04, {
    from: [7.6 - k * 1.5, 4 + .1 * k, 1 - k * 1.1], to: [-.7, 3.15 + .25 * k, .05], roll: -.06 + .1 * k + ring_ * .03, fov: 44, look: { ...STORM, rays: .4, lamp: [.7, .75, .35], back: [-.7, .6, .2], near: 15, far: 52, wet: .3 },
    bodies: [bed(), ...LAWN.slice(1).filter(b => b.at[0] < -7 || Math.abs(b.at[2]) > 7), ...[-1, 1].flatMap((s): Body[] => { const jolt = ring_ * .1; return [{ model: s < 0 ? 'rock0' : 'rock1', at: [-.9, .1 + Math.abs(jolt), s * (2.6 + jolt)], aim: [s, 0, .4], size: 2.3, hue: MOSS[0], seed: 3 + s }, { model: s < 0 ? 'rock1' : 'rock0', at: [-1.4, .2, s * 5.7], aim: [.3, 0, s], size: 2.3, hue: MOSS[1], seed: 6 + s }, { model: 'coral0', at: [1.2, .2, s * 2.9], aim: [1, 0, s], size: .9, hue: CORALS[s < 0 ? 0 : 3], seed: 4 }]; }),
      { model: 'shark', at: [x, 3.82 + wobble * .1 * Math.sin(since * 22), .05], aim: [1, 0, .04 * wobble * Math.sin(since * 17)], roll: stuck ? .1 * Math.sin(since * 7) * wobble + .06 : 0, long: stuck ? 1 - .34 * Math.exp(-since * 7) * Math.cos(since * 24) : 1.1,
        swim: stuck ? [since * 5, .35 + wobble, 0, .25 * daze] : [beat * 17, 1.1, 0, 0], jaw: stuck ? lerp(.9, .34, daze) + .06 * Math.sin(since * 6) : lerp(.25, .85, smooth(part(t, SNAP + .1, SNAP + .32))), eyes: stuck ? [0, 0, 1, 0] : [.5, 0, .5, .25], brow: stuck ? [0, -1] : [.45, 1], pop: stuck ? [lerp(0, 1.5, daze) + ring_ * .5, daze] : [0, 0] },
      ...(out < 1 ? [{ model: 'fish' as Model, at, aim: [1, 0, .3 * out] as V3, roll: 1.5 * (1 - out), long: 1.25, swim: [beat * 38, 1, 0, 0] as const, jaw: .4, eyes: [.1, 0, .3, 0] as const, pop: [.4, .7] as const, flutter: 1.2 }] : []),
      // Little fish go round and round its head.
      ...(stuck ? Array.from({ length: 5 }, (_, i): Body => { const a = since * 4.4 + i * TAU / 5, up = .55 + .12 * Math.sin(a * 2); return { model: 'fry', at: head(a, up, 2.3 * daze), aim: [-Math.sin(a) * .55, 0, Math.cos(a)], size: .24 * daze, swim: [t * 30 + i, 1.2, 0, 0], hue: FRY[i % 4], flutter: .5 }; }) : [])],
    bits: [...specks(t, [2, 3, 1], 40, 6, hex('#f4ffe0'), .02), ...wake(s => [lerp(-5, 8.6, part(s, SNAP, SNAP + .42)), 2.8, 0], Math.min(t, SNAP + .5), t < SNAP + .5 ? 14 : 0, .16, .5, GOLD, .05),
      ...(stuck ? [...Array.from({ length: 5 }, (_, i): Bit => { const a = since * 4.4 + (i + .5) * TAU / 5; return { at: head(a, .62, 2.3 * daze), size: .2 * daze * (1 + .3 * Math.sin(t * 12 + i)), turn: t * 2, hue: hex('#ffe066'), kind: 'glint' }; }), ...spray(t, BONK, [1.2, 3.4, 0], 34, 3.6, { hue: hex('#cdbb95'), kind: 'speck', size: .1, seed: 11, way: [.6, .3, 0], lasts: .8 }), ...spray(t, BONK, [1.4, 3.6, 0], 26, 3, { size: .1, seed: 14, way: [.7, .2, 0] }), ...(since < .12 ? [{ at: [2.4, 3.6, 0] as V3, size: 2 + since * 9, turn: 2, hue: hex('#ffe27a'), kind: 'burst' as const }] : [])] : [])],
  }), { split: .025 * hit(t, BONK, .35), stamp: t < SNAP + .06 ? [1, .4, true, false] : undefined, lines: t < BONK ? [.5, .5, .5, .45] : undefined, speed: PAPER });
};
/** No more running. It has turned round to the hammerhead, so it looks to the left, as it does from here to the end. */
const stands: Shot = t => {
  const k = part(t, 19.5, 21), lit_ = part(t, 20, 20.2), beat = drawn(t), set = smooth(part(t, 19.8, 20)), lamp: V3 = [.5, .7, -.6], look = lit_ > 0 ? { ...BLAZE, lamp } : { ...STORM, lamp, rays: 0, ridge: 0, disc: 0 };
  return one(from(t, .16 * hit(t, 20, .4) + .012 * lit_, {
    from: [2.6 - k * .35, 2.9, k * .2 - 1.7], to: [.36, 3.12, -.12], roll: k * .12 - .09, fov: 40, look,
    bodies: [{ model: 'fish', at: [0, 3 + (1 - set) * .1 * Math.abs(Math.sin(t * 26)), 0], aim: [1, .03, -.05], long: 1 - (1 - set) * .08 * Math.abs(Math.sin(t * 26)) + .12 * hit(t, 20, .3), swim: [beat * 5, .35, 0, 0], jaw: (1 - set) * (.62 + .3 * Math.sin(t * 52)) + .12 * hit(t, 20, .5), eyes: [.3, 0, lerp(.8, .55, set), lerp(.52, .3, set)], brow: [lerp(-.35, .62, set), t < 19.82 ? -1 : 0], flutter: .8 + lit_ * .6 }],
    bits: [...specks(t * (1 + lit_ * 4), [1, 3, -.5], 34, 1.8, lit_ ? hex('#fff6c0') : hex('#d8fff4'), .012), ...(lit_ ? Array.from({ length: 22 }, (_, i): Bit => { const u = (hash(i, 1) + t * lerp(.7, 1.5, hash(i, 2))) % 1; return { at: [(hash(i, 3) - .5) * 3, 2 + u * 2.6, (.5 - hash(i, 4)) * 2], size: .035 * (1 - u), pull: [0, .09, 0], hue: hex('#fff3a0'), kind: 'streak' }; }) : [])],
    ...(lit_ ? { blaze: { on: 'fish' as const, hue: hex('#ff7a1e'), tall: 1.15 * slam(lit_) } } : {}),
  }), { lines: lit_ ? [.58, .5, .4, .55] : undefined, speed: hex('#ffd56a'), flash: [PAPER, .8 * hit(t, 20, .16)], split: .01 * hit(t, 20, .3) });
};

/** The hammerhead on one side, the fish on the other. */
const SLANT: readonly [number, number] = [Math.cos(.24), -Math.sin(.24)];
const versus: Shot = t => {
  const beat = drawn(t), a = slam((t - ONE) * 3.2), b = slam((t - OTHER) * 3.2), k = part(t, 21, 23), off = lerp(-.66, .02, b), here = t >= OTHER, parts = rush(part(t, 22.9, 23)) * .02;
  const hunter: View = from(t, .05 * hit(t, ONE, .35) + .02 * hit(t, OTHER, .3) + .006, {
    from: [8.5 - k * .4, -1, 3.9], to: [3.4, -.1 + lerp(3, 0, a), lerp(.2, -2.05, b) + lerp(5, 0, a)], roll: .08 - .03 * k, fov: 40, look: { ...BLOOD, top: hex('#ff4a35'), mid: hex('#b10f2c'), low: hex('#2a0518'), lamp: [.7, .6, .5], back: [-.7, .7, -.2], rays: 0, disc: 0, ridge: 0, near: 30, far: 80 },
    bodies: [{ model: 'shark', at: [0, 0, 0], roll: .04, swim: [beat * 3, .5, -.2, 0], jaw: .3 + .1 * Math.sin(t * 3) + .35 * hit(t, ONE, .5), eyes: [.25, 0, .45, .28], pop: [.25, .25], brow: [.45, 1] }],
    bits: [...specks(t * 5, [5, -.5, 2], 26, 3, hex('#ff9a70'), .022), ...rising(t * 1.6, [3.5, -1.5, 1.4], 8, 2, 7, .06)],
    ...(here ? { clip: [-SLANT[0], -SLANT[1], -off - .0 + parts * -1] as const } : {}),
  }, 3);
  const prey: View = from(t, .035 * hit(t, OTHER, .35) + .004, {
    from: [2.75 - k * .16, 2.86, -1.75], to: [.42 + lerp(1.5, 0, b), 3.05, .42 + .12], roll: -.1 + .03 * k, fov: 40, look: { ...BLAZE, lamp: [.5, .7, -.6] },
    bodies: [{ model: 'fish', at: [0, 3, 0], aim: [1, .05, -.06], swim: [beat * 6, .4, .2, 0], jaw: .05 + .3 * hit(t, OTHER, .5), eyes: [.3, 0, .58, .3], brow: [.62, 0], flutter: 1.3 }],
    bits: specks(t * 5, [1.2, 3, -.6], 24, 1.6, hex('#fff6c0'), .012),
    blaze: { on: 'fish', hue: hex('#ff7a1e'), tall: 1.05 },
    clip: [SLANT[0], SLANT[1], off - parts],
  }, 7);
  return { views: here ? [hunter, prey] : [hunter], lens: { lines: [.5, .5, .34, .62], speed: PAPER, flash: [PAPER, .7 * Math.max(hit(t, ONE, .16), .8 * hit(t, OTHER, .16))], split: .012 * Math.max(hit(t, ONE, .3), hit(t, OTHER, .3)), ...(here ? { seam: [SLANT[0], SLANT[1], off, 1 + .5 * Math.sin(t * 13) * .4 + hit(t, OTHER, .4) * 2.2] as const } : {}) } };
};

/** Both at once, black against a sun as big as the sea. */
const charge: Shot = t => {
  const k = part(t, 23, 23.5), beat = drawn(t, 24), apart = lerp(8.4, 3.2, k ** 1.5);
  return one(from(t, .05 + .1 * k, {
    from: [.3, 2.7, 12 - k * 2.4], to: [0, 3.5, 0], roll: -.1 + .1 * k, fov: 46, look: { ...BLOOD, top: hex('#ff6a3a'), mid: hex('#e03a3a'), low: hex('#3a0a3a'), ray: hex('#ffe9a8'), rim: hex('#ffd98a'), sun: [0, .06, -1], back: [0, .6, -.8], disc: 1, rays: .8, ridge: .5, near: 30, far: 90 },
    bodies: [bed(hex('#5a1838')), { model: 'shark', at: [-apart - 3.7, 3.8, 0], aim: [1, -.02, .06], swim: [beat * 16, 1, 0, 0], jaw: lerp(.35, .95, k), eyes: [.2, 0, .5, .3], brow: [.45, 1], long: 1.06, dark: .97 },
      { model: 'fish', at: [apart * .55 + 1, 3.25, .3], aim: [-1, .02, .1], size: 1.1, long: 1.12, swim: [beat * 38, .45, 0, 0], jaw: .3, eyes: [.2, 0, .55, .3], brow: [.6, 0], flutter: 1.1, dark: .93 }],
    bits: [...Array.from({ length: 12 }, (_, i): Bit => ({ at: [apart * .55 + 3.4 + i * .4, 3.25 + (hash(i, 1) - .5) * 1.1, .3 + (hash(i, 2) - .5)], size: .05 * (1 - i / 14), pull: [.7, 0, 0], hue: GOLD, kind: 'streak' })), ...Array.from({ length: 12 }, (_, i): Bit => ({ at: [-apart - 4 - i * .5, 3.8 + (hash(i, 3) - .5) * 2.6, (hash(i, 4) - .5) * 2], size: .04, pull: [1, 0, 0], hue: PAPER, kind: 'streak' }))],
    blaze: { on: 'fish', hue: hex('#ff7a1e'), tall: .9 },
  }), { speed: PAPER, split: .002 + .005 * k });
};
/** And the last thing there is to see is the inside of its mouth. It is as near as it was a moment ago. */
const swallowed: Shot = t => {
  const k = part(t, 23.5, 24.15), beat = drawn(t, 24), x = lerp(-8.4, -1.55, k ** 1.5);
  return one(from(t, .05 + .08 * k, {
    from: [0, -.5, .1], to: [-5, -.32, 0], roll: lerp(-.14, .06, k), fov: 58, look: { ...BLOOD, rays: 0, disc: 0, ridge: 0, lamp: [.7, .5, .3], shade: [.34, .18, .34] as V3 },
    bodies: [{ model: 'shark', at: [x, -.02, 0], swim: [beat * 16, .5, 0, 0], jaw: lerp(.45, 1.12, smooth(k * 1.5)), eyes: [.1, 0, .4, .25], pop: [.3, .4], brow: [.45, 1] }],
    bits: Array.from({ length: 30 }, (_, i): Bit => ({ at: [-((hash(i, 2) * 12 + t * 14) % 12), (hash(i, 3) - .5) * 6, (hash(i, 5) - .5) * 9], size: .03 + .09 * hash(i, 6), hue: hex('#ffd9cc'), kind: 'bubble' })),
  }), { lines: [.5, .5, .85 * (1 - part(t, 23.95, 24.1)), .4], speed: hex('#fff0e0'), split: .003 + .005 * k, fade: part(t, 24, 24.18) });
};

/** Each from when it is on, in turn. */
const REEL: readonly (readonly [from: number, shot: Shot])[] = [[0, alone], [2, hungry], [4, shade], [5, seen], [6, above], [8, eye], [8.5, blade], [9, tail], [9.5, teeth], [10, roar], [12, blasted], [14, chase], [15, behind], [15.5, within], [16, slip], [SNAP, bonk], [19.5, stands], [21, versus], [23, charge], [23.5, swallowed]];
/** When it cuts. The score has something to say to each. */
export const CUTS: readonly number[] = REEL.map(([at]) => late(at));
export function pictureAt(t: number): Picture { const i = Math.max(0, CUTS.indexOf(latest(t, CUTS))), [at, shot] = REEL[i]; return shot(t - CUTS[i] + at); }
