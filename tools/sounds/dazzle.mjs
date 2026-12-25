/*
 * Makes the sound of the lighthouse's light in the hammerhead's eyes from nothing, and saves it as an mp3: a shimmer of glass.
 *
 *   node tools/sounds/dazzle.mjs [folder for the mp3, public/sounds if left out]
 *
 * It needs ffmpeg.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const to = process.argv[2] ?? fileURLToPath(new URL('../../public/sounds', import.meta.url)), RATE = 44100, TAU = Math.PI * 2, LASTS = .62;

/** Slivers of glass, struck one just after the other, higher and higher. Each has a second tone a hair off, and the two beat, which is what shimmers. */
const SLIVERS = [[0, 1870, .9], [.035, 2490, .8], [.07, 3140, .7], [.105, 3960, .5], [.15, 4700, .32]];
const glass = t => SLIVERS.reduce((sum, [at, hz, loud], i) => {
  const s = t - at;
  if (s < 0) return sum;
  const dies = Math.exp(-s / (.17 - .018 * i)) * Math.min(1, s / .002);
  return sum + loud * dies * (Math.sin(TAU * hz * s) + .7 * Math.sin(TAU * (hz + 17 + 4 * i) * s) + .22 * Math.sin(TAU * hz * 2.76 * s) * Math.exp(-s / .03));
}, 0);

const all = Float32Array.from({ length: Math.round(LASTS * RATE) }, (_, i) => glass(i / RATE)), peak = all.reduce((n, x) => Math.max(n, Math.abs(x)), 0), fade = LASTS * .3;
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', `afade=t=out:st=${LASTS - fade}:d=${fade}`,
  '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '96k', join(to, 'dazzle-glass.mp3')], { input: Buffer.from(all.map(x => x * .8 / peak).buffer) });
if (r.status) throw new Error(String(r.error ?? r.stderr));
