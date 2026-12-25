/*
 * Makes the sounds of the balloon fish from nothing, and saves them as mp3s: the pop, the raspberry it whizzes off with, a
 * long one and a short one, and the burp when it has all gone down.
 *
 *   node tools/sounds/balloon.mjs [folder for the mp3s, public/sounds if left out]
 *
 * It needs ffmpeg.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const to = process.argv[2] ?? fileURLToPath(new URL('../../public/sounds', import.meta.url)), RATE = 44100, TAU = Math.PI * 2;
/** The same noise each time, so that making them again changes nothing. */
let seed = 29;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const dies = (t, s) => Math.exp(-t / s), mix = (a, b, u) => a + (b - a) * u;
/** A mouth: lets through what is near `hz()`, the more so the smaller `wide`. */
const mouth = (hz, wide) => { let y1 = 0, y2 = 0; return (x, t) => { const r = Math.exp(-Math.PI * wide / RATE), y = (1 - r) * x + 2 * r * Math.cos(TAU * hz(t) / RATE) * y1 - r * r * y2; y2 = y1; y1 = y; return y; }; };

/** Rubber giving way: a crack, a hollow thump under it, and a squeak that shoots up. */
const pop = () => {
  let turn = 0, squeak = 0;
  return t => {
    turn += (70 + 520 * dies(t, .018)) / RATE; squeak += (500 + 2600 * Math.min(1, t / .09)) / RATE;
    return 1.3 * noise() * dies(t, .007) + 1.5 * Math.sin(TAU * turn) * dies(t, .055) + .28 * Math.sin(TAU * squeak) * dies(t, .035) * Math.min(1, t / .01);
  };
};
/**
 * Lips that flap: a puff each time they part, never twice the same. They flap faster as the skin goes slack for a moment, slower
 * towards the end, where they only sputter. `loops` is how often its pitch swings as it goes round.
 */
const raspberry = (long, high, low, loops) => {
  let turn = 0, puff = 1, last = 0;
  const a = mouth(t => mix(760, 380, t / long) * (1 + .3 * Math.sin(t / long * loops * TAU)), 170), b = mouth(t => mix(1900, 1150, t / long) * (1 + .22 * Math.sin(t / long * loops * TAU + .5)), 260), c = mouth(() => 230, 120);
  return t => {
    const u = t / long, hz = mix(high, low, u ** .8) * (1 + .22 * Math.sin(u * loops * TAU)) * (u > .78 ? 1 - (u - .78) * 2.6 : 1);
    turn += hz / RATE;
    const at = turn % 1;
    if (at < last) puff = .65 + .35 * noise();
    last = at;
    // Parted for less than half of the time, and air hisses through while they are.
    const open = at < .42 ? Math.sin(at / .42 * Math.PI) ** .6 : 0, x = puff * (open - .25 + .75 * open * noise());
    return (a(x, t) * 9 + b(x, t) * 8 + c(x, t) * 2 + .1 * x) * Math.min(1, t / .012) * Math.min(1, (1 - u) * 5) ** .7;
  };
};
/** Up from the belly with the mouth opening, content, and a bubble after it. */
const burp = () => {
  let turn = 0, drop = 0;
  const a = mouth(t => mix(330, 700, Math.min(1, t / .16)), 90), b = mouth(t => mix(820, 1250, Math.min(1, t / .16)), 130);
  return t => {
    const hz = 74 + 34 * Math.sin(Math.min(1, t / .26) * Math.PI) + 9 * noise();
    turn += hz / RATE;
    const at = turn % 1, x = (at < .3 ? 1 - at / .3 : 0) - .15 + .1 * noise(), k = t < .3 ? Math.min(1, t / .02) * Math.min(1, (.3 - t) / .06) : 0, s = t - .33;
    if (s > 0) drop += (420 + 900 * Math.min(1, s / .07)) / RATE;
    return (a(x, t) * 7 + b(x, t) * 5) * k + (s > 0 ? .55 * Math.sin(TAU * drop) * dies(s, .03) * Math.min(1, s / .004) : 0);
  };
};

for (const [name, seconds, voice] of [['balloon-pop', .3, pop()], ['balloon-long', 1.1, raspberry(1.1, 118, 46, 3.5)], ['balloon-short', .5, raspberry(.5, 150, 78, 1.2)], ['balloon-burp', .45, burp()]]) {
  const all = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => voice(i / RATE) * Math.min(1, i / 30));
  // Pressed together, or a few hard flaps would leave the rest too soft to hear.
  const loudest = all.reduce((n, x) => Math.max(n, Math.abs(x)), 0);
  if (name !== 'balloon-pop') all.forEach((x, i) => { all[i] = Math.tanh(3.5 * x / loudest); });
  const peak = all.reduce((n, x) => Math.max(n, Math.abs(x)), 0), fade = Math.min(.04, seconds * .2);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', `afade=t=out:st=${seconds - fade}:d=${fade}`,
    '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '128k', join(to, `${name}.mp3`)], { input: Buffer.from(all.map(x => x * .8 / peak).buffer) });
  if (r.status) throw new Error(String(r.error ?? r.stderr));
}
