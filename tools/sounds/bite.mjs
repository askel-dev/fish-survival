/*
 * Makes the sounds of a bite that hits from nothing, and saves them as mp3s: the blow itself, and the note of one small
 * fish lost, which the game plays lower for each one more.
 *
 *   node tools/sounds/bite.mjs [folder for the mp3s, public/sounds if left out]
 *
 * It needs ffmpeg.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const to = process.argv[2] ?? fileURLToPath(new URL('../../public/sounds', import.meta.url)), RATE = 44100, TAU = Math.PI * 2;
/** The same noise each time, so that making them again changes nothing. */
let seed = 11;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const dies = (t, s) => Math.exp(-t / s);

/** Low brass, two of each a little apart: bright as it is struck, then only its lower notes. */
const horn = (hz, t) => {
  let sum = 0;
  for (const off of [.996, 1.004]) for (let k = 1; k <= 9; k++) sum += Math.sin(TAU * hz * off * k * t) / k * dies(t, .5 / k ** .8);
  return sum;
};
let soft = 0;
/** A drum that drops far, a wet slap, and a chord with an edge to it on top: a prize for one of them and a fright for the other. */
const hit = t => {
  const turn = 40 * t + (190 - 40) * .05 * (1 - dies(t, .05));
  soft += .22 * (noise() - soft);
  return 1.5 * Math.tanh(2.2 * Math.sin(TAU * turn) * dies(t, .24)) + 2.2 * soft * dies(t, .07) + .3 * noise() * dies(t, .008)
    + .2 * Math.min(1, t / .006) * (horn(73.4, t) + .8 * horn(110, t) + .7 * horn(146.8, t) + .4 * horn(174.6, t));
};
/** Glass, sinking as it rings. */
const lost = t => {
  const turn = 1175 * t - 260 * t * t;
  return Math.sin(TAU * turn) * dies(t, .075) + .4 * Math.sin(TAU * 2.76 * turn) * dies(t, .03) + .3 * Math.sin(TAU * .5 * turn) * dies(t, .06) + .2 * noise() * dies(t, .002);
};

for (const [name, seconds, voice] of [['bite-hit', 1, hit], ['bite-lost', .3, lost]]) {
  const all = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => voice(i / RATE) * Math.min(1, i / 30));
  const peak = all.reduce((n, x) => Math.max(n, Math.abs(x)), 0), fade = seconds * .25;
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', `afade=t=out:st=${seconds - fade}:d=${fade}`,
    '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '128k', join(to, `${name}.mp3`)], { input: Buffer.from(all.map(x => x * .8 / peak).buffer) });
  if (r.status) throw new Error(String(r.error ?? r.stderr));
}
