/*
 * Plays the score of the opening film (src/film-shots.ts) and saves it.
 *
 *   node tools/sounds/film.mjs [public/sounds/music-film.mp3]
 *
 * It needs ffmpeg. The instruments are made here from nothing. What growls, bites and snaps are recordings the game has
 * already, all of them free of rights (public/sounds/CREDITS.md). Two beats a second, and every cut of the film is on one.
 *
 * The merry tune is the small fish's. It winds down when the shadow falls, comes back on a music box while time stands
 * still, and at the end the brass has it.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** How long the fish takes to turn round (WAIT in src/film-shots.ts): all that comes after is written as though it took none. */
const WAIT = 2;
/** What is put down is this much later than it says. */
let late = 0;
const R = 44100, LONG = 24.5 + WAIT, N = Math.ceil(LONG * R), TAU = Math.PI * 2;
const home = new URL('../../public/sounds/', import.meta.url), to = process.argv[2] ?? fileURLToPath(new URL('music-film.mp3', home));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, smooth = k => (k = clamp(k)) * k * (3 - 2 * k);
let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, noise = () => rand() * 2 - 1;
/** Hz of a note by its name, as in 'F#4'. */
const hz = name => { const [, n, s, o] = /^([A-G])([#b]?)(\d)$/.exec(name); return 440 * 2 ** (({ C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[n] + (s === '#' ? 1 : s === 'b' ? -1 : 0)) / 12 + +o - 4); };

/* ------------------------------------------------------------------ the desk */

/** A few instruments that go through the desk together: heard as they are, and sent into the hall. */
const bus = () => ({ l: new Float32Array(N), r: new Float32Array(N), hl: new Float32Array(N), hr: new Float32Array(N) });
/** `what` is one ear or two. */
function put(on, what, at, loud = 1, pan = 0, hall = .2) {
  const [a, b] = Array.isArray(what) ? what : [what, what], i0 = Math.round((at + late) * R), l = loud * Math.cos((pan + 1) * Math.PI / 4) * Math.SQRT2, r = loud * Math.sin((pan + 1) * Math.PI / 4) * Math.SQRT2;
  for (let i = Math.max(0, -i0); i < a.length && i + i0 < N; i++) { const j = i + i0; on.l[j] += a[i] * l; on.r[j] += b[i] * r; on.hl[j] += a[i] * l * hall; on.hr[j] += b[i] * r * hall; }
}
const make = (long, f) => { const out = new Float32Array(Math.ceil(long * R)); for (let i = 0; i < out.length; i++) out[i] = f(i / R, i); return out; };
/** Everything on a bus, played faster or slower: `where` is what is heard at a time. */
function warp(on, where) {
  for (const k of ['l', 'r', 'hl', 'hr']) { const was = on[k].slice(); for (let i = 0; i < N; i++) { const p = (where(i / R - late) + late) * R, j = Math.floor(p); on[k][i] = j >= 0 && j < N - 1 ? lerp(was[j], was[j + 1], p - j) : 0; } }
}
const ride = (on, how) => { for (let i = 0; i < N; i++) { const g = how(i / R - late); on.l[i] *= g; on.r[i] *= g; on.hl[i] *= g; on.hr[i] *= g; } };
/** A filter that can move: 'low', 'high' or 'band'. */
function sieve(x, kind, cut, q = .7) {
  let a = 0, b = 0, g = 0, k = 1 / q, d = 1;
  const out = new Float32Array(x.length), f = typeof cut === 'number' ? () => cut : cut;
  for (let i = 0; i < x.length; i++) {
    if (i % 16 === 0) { g = Math.tan(Math.PI * clamp(f(i / R), 20, R * .45) / R); d = 1 / (1 + g * (g + k)); }
    const h = (x[i] - (g + k) * a - b) * d, m = g * h + a, l = g * m + b;
    a = g * h + m; b = g * m + l;
    out[i] = kind === 'low' ? l : kind === 'high' ? h : m * k;
  }
  return out;
}
const both = (pair, f) => pair.map(f), driven = (x, by) => x.map(v => Math.tanh(v * by) / Math.tanh(by));
const mixed = (...all) => { const out = new Float32Array(Math.max(...all.map(a => a.length))); for (const a of all) for (let i = 0; i < a.length; i++) out[i] += a[i]; return out; };
const loudness = (x, g) => x.map((v, i) => v * g(i / R));
/** A recording the game has, `rate` times as fast, its loudest point at 1. */
function taken(file, rate = 1) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', fileURLToPath(new URL(file, home)), '-ac', '1', '-ar', String(R), '-f', 'f32le', '-'], { maxBuffer: 1e8 });
  if (r.status !== 0) throw new Error(String(r.error ?? r.stderr));
  const d = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~3)));
  let top = 0; for (const v of d) top = Math.max(top, Math.abs(v));
  let from = 0; while (Math.abs(d[from]) < top * .03) from++;
  return make((d.length - from) / R / rate, (_, i) => { const p = from + i * rate, j = Math.floor(p); return j < d.length - 1 ? lerp(d[j], d[j + 1], p - j) / top : 0; });
}
/** A big stone room. */
function hall(l, r, long = 2.3) {
  const size = [1753, 2017, 2273, 2521, 2767, 3011, 3299, 3517], lines = size.map(n => new Float32Array(n)), at = size.map(() => 0), dull = size.map(() => 0), g = size.map(n => 10 ** (-3 * n / R / long)), outL = new Float32Array(N), outR = new Float32Array(N), heard = new Float32Array(8);
  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let k = 0; k < 8; k++) { const v = lines[k][at[k]]; dull[k] += (v - dull[k]) * .42; heard[k] = dull[k] * g[k]; sum += heard[k]; }
    outL[i] = (heard[0] - heard[2] + heard[4] - heard[6]) * .6; outR[i] = (heard[1] - heard[3] + heard[5] - heard[7]) * .6;
    for (let k = 0; k < 8; k++) { lines[k][at[k]] = heard[k] - sum * .25 + (k & 1 ? r[i] : l[i]) * .5; at[k] = (at[k] + 1) % size[k]; }
  }
  return [outL, outR];
}

/* ------------------------------------------------------------------ the band */

/** Several saws a little apart, half of them to each ear: strings, brass, or a guitar, by what is done to them after. */
function saws(f, long, { n = 6, apart = .008, slide = () => 1, env = () => 1 } = {}) {
  const ears = [new Float32Array(Math.ceil(long * R)), new Float32Array(Math.ceil(long * R))];
  for (let k = 0; k < n; k++) {
    const out = ears[k & 1], up = 1 + apart * (n > 1 ? k / (n - 1) * 2 - 1 : 0), slow = .3 + rand();
    let p = rand();
    for (let i = 0; i < out.length; i++) {
      const t = i / R, d = f * up * slide(t) * (1 + .0015 * Math.sin(t * TAU * slow)) / R;
      p += d; if (p >= 1) p -= 1;
      // Rounded off where it jumps, or high notes would whistle.
      let v = p * 2 - 1; if (p < d) { const x = p / d; v -= x + x - x * x - 1; } else if (p > 1 - d) { const x = (p - 1) / d; v -= x * x + x + x + 1; }
      out[i] += v * env(t) / Math.sqrt(n) * .8;
    }
  }
  return ears;
}
const blown = (long, up = .03, down = .08) => t => Math.min(1, t / up) * clamp((long - t) / down);
/** A row of horns: the harder they are blown, the brighter. */
const brass = (note, long, { bright = 1, up = .025 } = {}) => { const f = hz(note), e = blown(long, up, .09); return both(saws(f, long, { n: 6, apart: .005, slide: t => 1 - .03 * Math.exp(-t * 45), env: e }), x => sieve(x, 'low', t => 250 + bright * (900 + 3600 * Math.exp(-t * 5) + f) * smooth(t / (up * 1.6)), .8)); };
const strings = (note, long, up = .18) => both(saws(hz(note), long, { n: 8, apart: .009, env: blown(long, up, .25) }), x => sieve(x, 'low', 3400, .6));
const short = note => both(saws(hz(note), .2, { n: 4, apart: .006, env: t => Math.min(1, t / .004) * Math.exp(-t * 16) }), x => sieve(x, 'low', t => 900 + 4200 * Math.exp(-t * 24), .9));
/** The low blare that says something enormous is here. */
function braam(note, long, loud = 1) {
  const f = hz(note), e = t => Math.min(1, t / .018) * Math.exp(-t * 1.5 / long * 1.4) * clamp((long - t) / .25);
  const raw = both(saws(f, long, { n: 8, apart: .013, slide: t => 1 + .05 * Math.exp(-t * 22), env: e }), x => driven(sieve(x, 'low', t => 180 + 2600 * loud * Math.exp(-t * 2.6 / long * 1.5) * smooth(t / .05), 1.2), 2.6));
  const fifth = saws(f * 1.5, long, { n: 4, apart: .01, env: t => e(t) * .45 }), top = saws(f * 2, long, { n: 4, apart: .012, env: t => e(t) * .5 }), sub = make(long, t => Math.sin(TAU * f / 2 * t) * e(t) * .7);
  return raw.map((x, i) => mixed(x, sieve(fifth[i], 'low', 1300), sieve(top[i], 'low', 2100), sub));
}
/** Guitars: a fifth and an octave through an amplifier turned all the way up. */
const guitar = (note, long, held = false) => { const f = hz(note), e = t => Math.min(1, t / .003) * (held ? Math.exp(-t * .7) : Math.exp(-t * 7)) * clamp((long - t) / .03); return [0, 1].map(ear => { const x = mixed(...[1, 1.5, 2].map(m => saws(f * m * (1 + (ear ? .0025 : -.0025)), long, { n: 2, apart: .003, env: e })[ear])); return sieve(sieve(driven(x, 7), 'low', 3300, .7), 'high', 90, .7).map(v => v * .5); }); };
/** Voices on an "ah". */
const choir = (note, long, up = .12) => both(saws(hz(note), long, { n: 10, apart: .012, slide: t => 1 + .004 * Math.sin(TAU * 5.2 * t), env: blown(long, up, .2) }), x => mixed(sieve(x, 'band', 780, 5).map(v => v * 1.6), sieve(x, 'band', 1180, 6).map(v => v * 1.1), sieve(x, 'band', 2900, 7).map(v => v * .5), sieve(x, 'low', 420).map(v => v * .5)));

const drum = (f, long, { drop = 2.4, slap = .5, dull = 1400 } = {}) => { let p = 0; const body = make(long, t => { p += f * (1 + drop * Math.exp(-t * 34)) / R; return Math.sin(TAU * p) * Math.exp(-t * 5.5 / long); }), hit = sieve(make(.09, t => noise() * Math.exp(-t * 60)), 'low', dull); return driven(mixed(body, hit.map(v => v * slap * 2.2)), 1.7); };
const taiko = (f = 62) => drum(f, .75, { slap: .6, dull: 900 }), kick = () => drum(48, .3, { drop: 3.6, slap: .35, dull: 3600 }), tom = f => drum(f, .4, { drop: .8, slap: .45, dull: 1900 });
const snare = (loud = 1) => mixed(sieve(make(.22, t => noise() * Math.exp(-t * 19)), 'high', 1300).map(v => v * .75 * loud), make(.14, t => Math.sin(TAU * (190 + 90 * Math.exp(-t * 60)) * t) * Math.exp(-t * 26) * .7));
const hat = (long = .05) => sieve(make(long, t => noise() * Math.exp(-t * 5 / long)), 'high', 7600);
const cymbal = (long = 1.8) => [0, 1].map(() => { const x = make(long, t => noise() * Math.min(1, t / .002) * Math.exp(-t * 4.2 / long)); return mixed(sieve(x, 'high', 4200).map(v => v * .7), sieve(x, 'band', 3100, 2).map(v => v * .35)); });
/** Swells for `long` and stops dead. */
const swell = (long, low = 300, high = 7000) => [0, 1].map(() => sieve(make(long, t => noise() * (t / long) ** 2.6), 'band', t => low * (high / low) ** (t / long), 1.1).map(v => v * 1.6));
const riser = (from, till, long) => both(saws(from, long, { n: 6, apart: .014, slide: t => (till / from) ** ((t / long) ** 1.6), env: t => (t / long) ** 1.7 }), x => sieve(x, 'low', t => 400 + 5200 * (t / long) ** 2, 1.4));
const whoosh = (long, low = 260, high = 2600, mid = .45) => [0, 1].map(() => sieve(make(long, t => noise() * Math.exp(-(((t / long - mid) / .2) ** 2))), 'band', t => low * (high / low) ** Math.exp(-(((t / long - mid) / .28) ** 2)), .9).map(v => v * 1.8));
/** Metal on metal. */
const shing = (f = 2400) => make(.9, t => [1, 1.47, 2.09, 2.56, 3.14].reduce((s, m, k) => s + Math.sin(TAU * f * m * t * (1 + .01 * t)) * Math.exp(-t * (4 + k * 2.2)) / (k + 1.6), 0) * Math.min(1, t / .02) * .5);

/* ------------------------------------------------------------------ the clowns */

/** A plucked string. */
function pluck(note, long = .5, soft = .5) {
  // The string is a whole number of steps long, so it is played a little faster or slower to be in tune.
  const n = Math.max(2, Math.round(R / hz(note) - .5)), fit = (n + .5) * hz(note) / R, line = Float32Array.from({ length: n }, noise);
  for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) line[i] = lerp(line[i], line[i - 1], soft);
  let i = 0;
  const raw = make(long * fit + .01, () => { const v = line[i], j = (i + 1) % n; line[i] = (v + line[j]) * .4965; i = j; return v * 2.4; });
  return make(long, (t, k) => { const p = k * fit, j = Math.floor(p); return lerp(raw[j], raw[j + 1], p - j) * clamp((long - t) / .05); });
}
/** Wood, glass or a comb of steel, struck. */
const bar = (note, { ring = 9, over = [[1, 1], [3.9, .35], [9.2, .12]], long = .6 } = {}) => { const f = hz(note); return make(long, t => over.reduce((s, [m, a]) => s + Math.sin(TAU * f * m * t) * a * Math.exp(-t * ring * (1 + (m - 1) * .5)), 0) * Math.min(1, t / .0015)); };
const box = note => bar(note, { ring: 2.6, long: 1.6, over: [[1, .8], [2.76, .25], [5.4, .12], [8.9, .05]] });
const tuba = (note, long = .2) => { const f = hz(note); return sieve(make(long, t => (Math.sin(TAU * f * t) + .55 * Math.sin(TAU * f * 2 * t) + .3 * Math.sin(TAU * f * 3 * t)) * Math.min(1, t / .02) * clamp((long - t) / .05)), 'low', 900); };
/** A slide whistle, from one note to another. */
const slide = (from, till, long, bend = 1) => { let p = 0; return make(long, t => { p += from * (till / from) ** ((t / long) ** bend) * (1 + .012 * Math.sin(TAU * 7 * t)) / R; return (Math.sin(TAU * p) + .12 * Math.sin(TAU * p * 2) + .05 * noise()) * Math.min(1, t / .015) * clamp((long - t) / .03) * .7; }); };
const boing = (long = 1.3) => { let p = 0, q = 0; return make(long, t => { const f = 105 * (1 + .9 * Math.exp(-t * 3)) * (1 + .34 * Math.sin(TAU * (9 + 7 * t) * t) * Math.exp(-t * 1.4)); p += f / R; q += f * 2.72 / R; return Math.sin(TAU * p + 3.2 * Math.exp(-t * 2.2) * Math.sin(TAU * q)) * Math.exp(-t * 3); }); };
/** What hangs in a kitchen, hit with a head. */
const pan = () => make(1.9, t => [[312, 1, 2.4], [327, .7, 2.6], [688, .8, 3.4], [1123, .6, 4.6], [1610, .5, 6], [2380, .35, 9], [3410, .25, 13]].reduce((s, [f, a, d]) => s + Math.sin(TAU * f * t) * a * Math.exp(-t * d), 0) * .42 + noise() * Math.exp(-t * 120) * .6);
const tweet = (up = 1) => { let p = 0; return make(.11, t => { const k = t / .11; p += (2900 + 1700 * Math.sin(k * Math.PI) * up + 420 * Math.sin(TAU * 38 * t)) / R; return Math.sin(TAU * p) * Math.sin(k * Math.PI) ** .7; }); };
const bubble = (f = 420, long = .09) => { let p = 0; return make(long, t => { p += f * (1 + 1.7 * (t / long) ** 2) / R; return Math.sin(TAU * p) * Math.sin(Math.PI * Math.min(1, t / long)) ** .6; }); };
/** Something said without words: a buzz through the shape of a mouth. */
function said(long, pitch, mouth, env, rough = 0) {
  let p = 0, jitter = 0;
  const buzz = make(long, t => { if (rand() < .004) jitter = noise() * rough; p += pitch(t) * (1 + jitter) / R; const x = p % 1; return ((x < .35 ? Math.sin(Math.PI * x / .35) : 0) - .2 + noise() * .05) * env(t); });
  return mixed(...mouth.map(([f, q, a]) => sieve(buzz, 'band', f, q).map(v => v * a)));
}
const burp = () => driven(said(.42, t => 98 - 38 * t / .42 + 10 * Math.sin(t * 40), [[420, 4, 1.6], [760, 5, 1.2], [1900, 6, .3]], t => Math.min(1, t / .02) * clamp((.42 - t) / .12) * (.7 + .3 * Math.sin(TAU * 31 * t)), .35), 2.4);
const hee = (f = 760) => said(.1, t => f * (1.12 - 1.6 * t), [[f, 3, 1], [1500, 5, .8], [3100, 7, .7]], t => Math.sin(Math.PI * clamp(t / .1)) ** .8);

/* ------------------------------------------------------------------ the score */

const merry = bus(), dread = bus(), chase = bus(), still = bus(), hero = bus(), noises = bus(), beat = (at, k) => at + k * .5;

// 0: a small fish, and everything is fine.
const TUNE = [['A5', 0, .5], ['F#5', .75, .25], ['A5', 1, .5], ['B5', 1.5, .25], ['A5', 1.75, .25], ['F#5', 2, .5], ['D5', 2.5, .5], ['E5', 3, .25], ['F#5', 3.25, .25], ['G5', 3.5, .25], ['E5', 3.75, .25], ['A5', 4, .5], ['D6', 4.5, .4], ['E6', 5.5, .2], ['F#6', 6.5, .2], ['A6', 7.3, .2], ['D5', 8, .4], ['F#5', 8.5, .4], ['A5', 9, .4]];
for (const [n, b] of TUNE) { put(merry, bar(n), beat(0, b), .3, .25, .25); put(merry, pluck(n, .4), beat(0, b), .22, -.2, .2); }
for (let b = 0; b < 10; b += 2) { const g = b % 8 >= 4 ? ['G2', 'D3', 'B3', 'G4'] : ['D3', 'A2', 'A3', 'F#4']; put(merry, tuba(g[0]), beat(0, b), .22, -.1, .12); put(merry, tuba(g[1]), beat(0, b + 1), .18, -.1, .12); for (const k of [.5, 1.5]) for (const n of g.slice(2)) put(merry, pluck(n, .22, .3), beat(0, b + k), .3, .1, .15); }
for (let b = 0; b < 10; b += .5) put(merry, hat(b % 1 ? .06 : .03), beat(0, b), b % 1 ? .07 : .04, .4, .1);
// 4: a shadow falls, and the band runs down like a clockwork.
warp(merry, t => (t < 3.98 ? t : 3.98 + .42 * (1 - Math.exp(-(t - 3.98) / .42))));
ride(merry, t => 1 - smooth((t - 4.05) / .95));

[2.5, 3, 3.5].forEach((at, i) => { put(noises, taken(`eat-crunch-${i + 1}.mp3`, 1.1 + i * .06), at, .5, .1, .06); put(noises, bubble(480 + i * 90, .07), at + .09, .3, .1, .1); });
put(noises, burp(), 3.74, .62, .1, .25);

// Is something behind it? An eye goes back, and ahead, and back. Then it turns round, a cog at a time.
for (const [n, at] of [['E6', 5.05], ['C6', 5.35], ['E6', 5.6]]) put(noises, bar(n, { ring: 30, long: .12 }), at, .3, .3, .15);
for (const at of [4.86, 5.44]) put(noises, bubble(560, .08), at, .26, .3, .15);
for (let k = 0; k < 13; k++) {
  // As far round as smooth() has it by then, so that the cogs are close together in the middle of the turn.
  const at = 5.75 + .95 * (.5 - Math.sin(Math.asin(1 - 2 * (k + .5) / 13) / 3));
  put(noises, sieve(make(.05, t => noise() * Math.exp(-t * 90)), 'band', 1500 + 60 * k, 5), at, .75, .3 - k * .03, .12); put(noises, bar('A3', { ring: 45, long: .08 }), at, .17, .3 - k * .03, .1);
}
late = WAIT;

// Something is up there. A heart that can be heard, and a swallow.
for (const [n, l] of [['D2', .5], ['A2', .3], ['Eb3', .26]]) put(dread, strings(n, 2.05, 1.5), 3.95, l, 0, .5);
put(dread, make(2, t => Math.sin(TAU * 36.7 * t) * smooth(t / 1.6) * clamp((2 - t) / .02)), 4, .4, 0, .1);
for (const at of [5, 5.5]) { put(dread, drum(52, .24, { drop: 1, slap: .1, dull: 300 }), at, .42, 0, .15); put(dread, drum(46, .26, { drop: 1, slap: .08, dull: 300 }), at + .16, .32, 0, .15); }
put(noises, taken('eat-gulp-2.mp3', .85), 5.72, .6, .3, .12);
put(dread, swell(.95, 120, 2500), 5.03, .22, 0, .1);

// 6: there it is.
put(dread, braam('D2', 1.05, 1.2), 6, .72, 0, .5); put(dread, braam('Bb1', 1.1, 1), 7, .7, 0, .5); put(dread, choir('D4', 2, .25), 6, .22, -.3, .6); put(dread, choir('Ab4', 1.1, .3), 7, .2, .3, .6);
for (const at of [6, 7]) { put(dread, taiko(48), at, 1, 0, .4); put(dread, cymbal(1.6), at, .22, 0, .3); }
for (const [at, f] of [[6.5, 66], [6.75, 74], [7.5, 66], [7.625, 70], [7.75, 78], [7.875, 86]]) put(dread, taiko(f), at, .55, f % 3 ? .3 : -.3, .3);
put(noises, taken('warn-alligator.mp3', .6), 6.75, .3, 0, .4);
// 8: an eye, a fin, a tail, teeth.
[['D2', 2100], ['Eb2', 2500], ['F2', 2900], ['Ab2', 3500]].forEach(([n, f], i) => {
  const at = 8 + i * .5;
  put(dread, braam(n, .46, 1.3 + i * .15), at, .66, 0, .35); put(dread, taiko(54 + i * 4), at, .95, 0, .35); put(dread, snare(), at, .3, 0, .3); put(noises, shing(f), at, .15 + .03 * i, i & 1 ? .5 : -.5, .5);
  for (const k of [.25, .375]) put(dread, taiko(80 + i * 8), at + k, .4 + .05 * i, k > .3 ? .4 : -.4, .25);
});
put(noises, whoosh(.45, 300, 3800), 8.32, .3, .4, .2); put(noises, whoosh(.5, 200, 1700), 8.85, .36, -.4, .2); put(noises, taken('jaw-bear.mp3', .8), 9.5, .5, 0, .3);
// 10: out of the dark, and it opens.
put(dread, riser(73.4, 293.7, .9), 10, .5, 0, .3); put(dread, riser(103.8, 622, .9), 10, .26, 0, .3); put(dread, swell(.9), 10, .5, 0, .2);
for (let k = 0; k < 14; k++) put(dread, k % 2 ? snare(.8) : tom(92 + k * 7), 10 + .9 * (k / 14) ** .82, .12 + .034 * k, k % 2 ? .25 : -.25, .25);
// 11: the roar. It is three animals.
const roar = driven(mixed(taken('warn-lion.mp3', .5).map(v => v * 1), taken('warn-beast.mp3', .55).map(v => v * .8), taken('warn-alligator.mp3', .45).map(v => v * .7)), 2.2);
put(noises, roar.map((v, i) => v * clamp((1.74 - i / R) / .04)), 11, .8, 0, .4); put(noises, taken('warn-lion.mp3', .72).map((v, i) => v * clamp((.9 - i / R) / .04)), 11.85, .8, 0, .3); put(noises, driven(taken('warn-beast.mp3', .5), 2).map((v, i) => v * clamp((.5 - i / R) / .03)), 12.25, .8, 0, .3);
const breath = said(1.75, t => 66 + 30 * Math.sin(t * 3) + 9 * Math.sin(t * 90), [[320, 3, 1.4], [690, 4, 1.4], [1250, 5, .9], [2600, 5, .5]], t => Math.min(1, t / .05) * clamp((1.75 - t) / .03), .5);
put(noises, driven(breath, 3).map((v, i) => v * (.7 + .6 * smooth(i / R - .7))), 11, .75, 0, .35); put(noises, [0, 1].map(() => sieve(make(1.75, t => noise() * Math.min(1, t / .08) * clamp((1.75 - t) / .03) * (.7 + .3 * Math.sin(TAU * 27 * t))), 'band', t => 700 + 900 * smooth(t), .7)), 11, .8, 0, .2);
put(dread, braam('D1', 1, 1.6), 12, .7, 0, .4); put(dread, braam('D1', 1.75, 1.6), 11, .85, 0, .4); put(dread, braam('D2', 1.75, 1.6), 11, .5, 0, .4); put(dread, taiko(44), 11, 1.1, 0, .4); put(dread, cymbal(2), 11, .34, 0, .3); put(dread, taiko(50), 12, .9, 0, .4);
// 12.75: and shut. Nothing at all.
for (const b of [dread, noises]) ride(b, t => (t < 10.9 ? 1 : t < 10.995 ? 1 - smooth((t - 10.9) / .02) : t < 12.75 ? 1 : 0));

// Blink. Blink. And off.
const tiny = bus();
put(tiny, bar('E6', { ring: 30, long: .12 }), 13.02, .34, .35, .12); put(tiny, bar('E6', { ring: 30, long: .12 }), 13.26, .34, .35, .12); put(tiny, bubble(560, .1), 13.4, .5, .3, .15);
put(tiny, slide(420, 2900, .22, .7), 13.6, .3, .5, .2); put(tiny, taken('nibblet-dash-jet-1.mp3', 1.15), 13.6, .55, .5, .15); put(tiny, swell(.36, 500, 6000), 13.64, .3, 0, .1);

// 14: after it. The bass runs, and so do the sticks.
const LOW = ['D2', 'D2', 'D3', 'D2', 'F2', 'D2', 'Ab2', 'G2', 'D2', 'D2', 'D3', 'D2', 'Bb2', 'A2', 'Ab2', 'G2'];
for (let k = 0; k < 32; k++) {
  const at = 14 + k * .125; if (at >= 17.5) break;
  put(chase, guitar(LOW[k % 16], .13), at, k % 4 ? .26 : .36, 0, .06); put(chase, make(.12, t => Math.sin(TAU * hz(LOW[k % 16]) * t) * Math.exp(-t * 9) * Math.min(1, t / .004)), at, .5, 0, 0);
  put(chase, hat(k % 2 ? .03 : .06), at, k % 2 ? .1 : .16, .3, .05);
  const run = 74 + (k % 16 < 8 ? k % 8 : 8 - k % 8) + (k >= 8 && k < 16 ? 5 : 0), f = 440 * 2 ** ((run - 69) / 12);
  put(chase, make(.16, t => (Math.sin(TAU * f * t) + .4 * Math.sin(TAU * f * 3.9 * t) * Math.exp(-t * 40)) * Math.exp(-t * 22) * Math.min(1, t / .001)), at, .34, .35 * Math.sin(k), .15);
}
for (const at of [14, 14.375, 14.75, 15, 15.375, 15.625]) put(chase, kick(), at, .95, 0, .06);
for (const at of [14.5, 15.5]) { put(chase, snare(1.1), at, .7, 0, .2); put(chase, taiko(70), at, .5, 0, .2); }
for (const [k, f] of [[0, 150], [1, 130], [2, 110], [3, 92]]) put(chase, tom(f), 15.75 + k * .0625, .5, .5 - k * .3, .15);
for (const [n, at, l] of [['D4', 14, .2], ['F4', 14, .2], ['D4', 14.75, .1], ['F4', 14.75, .1], ['Ab4', 15, .22], ['D4', 15, .22], ['G4', 15.5, .2], ['Bb4', 15.5, .2]]) put(chase, brass(n, l, { bright: 1.5 }), at, .34, -.2, .3);
for (let k = 0; k < 16; k++) put(chase, short(['D5', 'A4', 'F5', 'D5', 'Ab5', 'F5', 'G5', 'E5'][k % 8]), 14 + k * .125, .2, -.35, .25);
put(chase, cymbal(1.4), 14, .3, 0, .2); put(noises, taken('lunge-torpedo.mp3', 1.1).map((v, i) => v * clamp(i / R / .1) * clamp((2 - i / R) / .2)), 14, .3, -.4, .15);
put(noises, whoosh(.4, 400, 3200), 14.3, .34, .4, .15); put(noises, whoosh(.4, 400, 3200), 14.85, .3, -.4, .15); put(noises, taken('nibblet-jaw-clack.mp3', 1.1), 15.765, .8, 0, .25);
// 16: and time stands still.
warp(chase, t => (t < 16 ? t : 16 + .1 * (1 - Math.exp(-(t - 16) / .1))));
ride(chase, t => 1 - smooth((t - 16.02) / .28));
put(still, drum(38, 1.6, { drop: 3, slap: .5, dull: 700 }), 16, 1, 0, .6); put(noises, taken('warn-lion.mp3', .24).map((v, i) => v * smooth(i / R / .4) * clamp((1.3 - i / R) / .2)), 16.05, .42, 0, .5);
for (const n of ['D3', 'A3', 'E4', 'F#4']) put(still, strings(n, 1.45, .5), 16.05, .13, 0, .7);
[['A5', 0], ['F#5', .2], ['A5', .4], ['B5', .62], ['A5', .86], ['F#5', 1.08]].forEach(([n, at]) => put(still, box(n), 16.2 + at, .32, .2, .6));
put(still, drum(50, .3, { drop: 1, slap: .1, dull: 260 }), 16.6, .7, 0, .3); put(still, drum(45, .3, { drop: 1, slap: .1, dull: 260 }), 17, .7, 0, .3); put(still, swell(.38, 300, 8000), 17.12, .6, 0, .1);
ride(still, t => (t < 17.49 ? 1 : 0));

// 17.5: snap. Through the gap, and what comes behind it is wider than the gap.
put(noises, taken('jaw-trap.mp3', 1), 17.5, 1, 0, .3); put(noises, taken('nibblet-jaw-clack.mp3', .9), 17.5, .9, 0, .3); put(noises, slide(700, 2300, .2, .6), 17.54, .26, .4, .15); put(noises, whoosh(.45, 300, 3000, .8), 17.55, .5, -.2, .1);
for (let k = 0; k < 4; k++) put(noises, tom(100 + k * 22), 17.5 + k * .125, .5 + .08 * k, -.3 + k * .2, .15);
put(noises, pan(), 18, .75, 0, .4); put(noises, taiko(42), 18, 1.1, 0, .3); put(noises, taken('jaw-drawer.mp3', .8), 18, .8, 0, .2); put(noises, boing(), 18.03, .55, 0, .2);
for (let k = 0; k < 12; k++) put(noises, tweet(k % 3 ? 1 : .5), 18.32 + k * .095 + (k % 3) * .012, .16, .75 * Math.sin(k * 1.15), .3);
put(noises, slide(980, 300, .75, 1.2), 18.62, .17, -.2, .25);
for (const [n, at, l] of [['F3', 18.5, .24], ['E3', 18.8, .24], ['Eb3', 19.1, .36]]) put(noises, both(saws(hz(n), l, { n: 2, apart: .003, slide: t => 1 + .012 * Math.sin(TAU * 6 * t), env: blown(l, .03, .06) }), x => sieve(x, 'band', t => 420 + 900 * Math.sin(Math.PI * clamp(t / l)), 1.6)), at, .5, -.15, .2);
// 19.5: hee hee. Right.
[0, .085, .17, .255].forEach((k, i) => put(noises, hee(820 - i * 40), 19.5 + k, .55, .1, .15));
put(noises, swell(.28, 200, 5000), 19.72, .55, 0, .1);

// 20: it burns.
put(noises, whoosh(.9, 160, 1800, .12), 20, .8, 0, .3); put(hero, cymbal(2.2), 20, .4, 0, .3); put(hero, taiko(46), 20, 1.1, 0, .35);
const chord = (at, long, low, notes, sung, loud = 1) => {
  put(hero, guitar(low, long, true), at, .4 * loud, 0, .12); put(hero, make(long, t => Math.sin(TAU * hz(low) / (hz(low) > 80 ? 2 : 1) * t) * clamp((long - t) / .04) * Math.min(1, t / .006)), at, .42 * loud, 0, 0);
  for (const n of notes) { put(hero, strings(n, long, .04), at, .17 * loud, 0, .35); put(hero, brass(n, long, { bright: 1.1 }), at, .15 * loud, .2, .3); }
  for (const n of sung) put(hero, choir(n, long, .05), at, .3 * loud, -.15, .6);
};
chord(20, .5, 'Bb1', ['Bb3', 'D4', 'F4'], ['F4', 'Bb4']); chord(20.5, .48, 'C2', ['C4', 'E4', 'G4'], ['G4', 'C5']);
// 21: the one. 21.5: and the other.
chord(21, .48, 'D2', ['D3', 'A3', 'D4'], ['D4', 'Ab4'], 1.05); put(hero, braam('D1', .5, 1.6), 21, .7, 0, .3);
chord(21.5, .5, 'D2', ['A3', 'D4', 'F#4'], ['F#4', 'A4', 'D5'], 1.15);
chord(22, .5, 'Bb1', ['Bb3', 'D4', 'F4'], ['F4', 'Bb4', 'D5']); chord(22.5, .4, 'C2', ['C4', 'E4', 'G4'], ['G4', 'C5', 'E5'], 1.05);
chord(23, 1.3, 'D2', ['A3', 'D4', 'E4', 'A4'], ['A4', 'D5', 'E5'], 1.1);
// The merry tune, all grown up.
for (const [n, at, l] of [['D5', 20, .23], ['F5', 20.25, .23], ['G5', 20.5, .24], ['E5', 20.75, .2], ['A5', 21.5, .12], ['F#5', 21.625, .1], ['A5', 21.75, .12], ['D6', 21.875, .22], ['Bb5', 22.125, .11], ['A5', 22.25, .11], ['F5', 22.375, .11], ['G5', 22.5, .12], ['A5', 22.625, .11], ['C6', 22.75, .14], ['D6', 23, 1.2]]) {
  put(hero, brass(n, l, { bright: 2, up: .012 }), at, .42, .1, .35); put(hero, brass(n.replace(/\d/, o => o - 1), l, { bright: 1.6, up: .012 }), at, .34, -.25, .35);
}
for (const [n, k] of [['D3', 0], ['D3', 1], ['Ab3', 2], ['G3', 3]]) put(hero, brass(n, .11, { bright: 1.8, up: .01 }), 21 + k * .125, .5, -.4, .3);
for (const at of [20, 20.5, 21, 21.5, 22, 22.25, 22.5, 22.75]) put(hero, kick(), at, .95, 0, .05);
for (const at of [20.25, 20.75, 22.25, 22.75]) put(hero, snare(1.2), at, .6, 0, .25);
for (let k = 0; k < 24; k++) { const at = 20 + k * .125; if (at >= 22.95) break; if (at < 21 || at >= 21.95) put(hero, taiko(k % 4 === 0 ? 58 : 84 + (k % 3) * 8), at, k % 4 === 0 ? .8 : .42, k % 2 ? .4 : -.4, .25); put(hero, hat(.05), at, .12, .3, .05); }
for (const [at, f] of [[21, 40], [21.5, 52]]) { put(hero, taiko(f), at, 1.25, 0, .4); put(hero, cymbal(1.5), at, .4, 0, .3); put(noises, taken('jaw-trap.mp3', .8), at, .5, 0, .3); }
put(noises, taken('warn-beast.mp3', .7).map((v, i) => v * clamp((.46 - i / R) / .08)), 21, .6, -.4, .3); put(noises, whoosh(.4, 400, 3600, .3), 20.85, .4, -.6, .2); put(noises, whoosh(.4, 500, 4600, .3), 21.36, .4, .6, .2); put(noises, shing(3000), 21.5, .14, .4, .5);
// 23: at each other, with all there is, until the jaws of the game shut on it.
put(hero, cymbal(2.4), 23, .4, 0, .3); put(hero, riser(146.8, 1174.7, 1.3), 23, .42, 0, .2); put(hero, riser(220, 1760, 1.3), 23, .2, 0, .2); put(noises, swell(1.3, 200, 9000), 23, .7, 0, .1);
for (let k = 0; k < 26; k++) { const at = 23 + 1.3 * (1 - (1 - k / 26) ** 1.5); put(hero, taiko(56 + k * 2.2), at, .5 + .016 * k, k % 2 ? .3 : -.3, .2); if (k % 2) put(hero, snare(1), at, .16 + .014 * k, .1, .2); }
put(noises, driven(taken('warn-lion.mp3', .55), 2), 23.5, .7, -.1, .3); put(noises, slide(900, 1500, .4, 1), 23.5, .1, .5, .2);

/* ------------------------------------------------------------------ and out */

const L = new Float32Array(N), Rr = new Float32Array(N), hl = new Float32Array(N), hr = new Float32Array(N), LEVEL = new Map([[merry, .42], [dread, .5], [chase, .5], [still, .36], [hero, .46], [noises, .55], [tiny, .5]]);
for (const [b, g] of LEVEL) for (let i = 0; i < N; i++) { L[i] += b.l[i] * g; Rr[i] += b.r[i] * g; hl[i] += b.hl[i] * g; hr[i] += b.hr[i] * g; }
const [wl, wr] = hall(hl, hr);
// The hall shuts up too, when all of it stops dead.
let env = 0, peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / R - late, open = t < 12.75 ? (t > 10.93 && t < 11 ? .12 : 1) : t < 12.98 ? 1 - smooth((t - 12.75) / .1) : 1;
  L[i] += wl[i] * open * .75; Rr[i] += wr[i] * open * .75;
  // What is loud is held a little, so that the bites and the big drums can share a scale.
  const x = Math.max(Math.abs(L[i]), Math.abs(Rr[i])); env += (x - env) * (x > env ? .004 : .00012);
  const g = env > .62 ? (.62 / env) ** .5 : 1, end = clamp((LONG - .1 - i / R) / .06);
  L[i] = Math.tanh(L[i] * g * 1.15) * end; Rr[i] = Math.tanh(Rr[i] * g * 1.15) * end; peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rr[i]));
}
const wave = new Float32Array(N * 2);
for (let i = 0; i < N; i++) { wave[i * 2] = L[i] / peak * .89; wave[i * 2 + 1] = Rr[i] / peak * .89; }
if (wave.some(v => !Number.isFinite(v))) throw new Error('Something blew up.');
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(R), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '160k', to], { input: Buffer.from(wave.buffer), maxBuffer: 1e8 });
if (r.status !== 0) throw new Error(String(r.error ?? r.stderr));
console.log(`${to}: ${LONG} s`);
