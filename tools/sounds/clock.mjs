/*
 * Makes the sounds of the last seconds of a turn from nothing, and saves them as mp3s: a tick and a tock, like a wooden
 * clock heard under water, and the drum that goes with them.
 *
 *   node tools/sounds/clock.mjs [folder for the mp3s, public/sounds if left out]
 *
 * It needs ffmpeg.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const to = process.argv[2] ?? fileURLToPath(new URL('../../public/sounds', import.meta.url)), RATE = 44100, TAU = Math.PI * 2;
/** The same noise each time, so that making them again changes nothing. */
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const dies = (t, s) => Math.exp(-t / s);

/** A knock on wood: a few tones that don't fit together, each gone sooner the higher it is, and the click of the touch. */
const knock = pitch => t => .9 * Math.sin(TAU * pitch * t) * dies(t, .022) + .5 * Math.sin(TAU * pitch * 1.83 * t) * dies(t, .012) + .3 * Math.sin(TAU * pitch * 2.71 * t) * dies(t, .007)
  + .35 * Math.sin(TAU * pitch * .5 * t) * dies(t, .035) + .5 * noise() * dies(t, .0025);
/** A skin that drops as it is struck. The middle of it is there for speakers too small for the bottom. */
const drum = t => {
  const turn = 52 * t + (150 - 52) * .035 * (1 - dies(t, .035)), body = Math.sin(TAU * turn) * dies(t, .16);
  return Math.tanh(1.9 * body) + .35 * Math.sin(TAU * 2 * turn) * dies(t, .07) + .25 * noise() * dies(t, .006);
};

for (const [name, seconds, voice] of [['clock-tick', .16, knock(1480)], ['clock-tock', .18, knock(1110)], ['clock-drum', .5, drum]]) {
  const all = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => voice(i / RATE) * Math.min(1, i / 30));
  const peak = all.reduce((n, x) => Math.max(n, Math.abs(x)), 0), fade = seconds * .2;
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', `afade=t=out:st=${seconds - fade}:d=${fade}`,
    '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '128k', join(to, `${name}.mp3`)], { input: Buffer.from(all.map(x => x * .8 / peak).buffer) });
  if (r.status) throw new Error(String(r.error ?? r.stderr));
}
