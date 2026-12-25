/*
 * Makes the sounds of a hammerhead that lunges into a wall from nothing, and saves them as mp3s: its head on the reef, its
 * face on the glass and how it comes off that, the spring it makes, and the birds that sing for it.
 *
 *   node tools/sounds/bonk.mjs [folder for the mp3s, public/sounds if left out]
 *
 * It needs ffmpeg.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const to = process.argv[2] ?? fileURLToPath(new URL('../../public/sounds', import.meta.url)), RATE = 44100, TAU = Math.PI * 2;
/** The same noise each time, so that making them again changes nothing. */
let seed = 23;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const dies = (t, s) => (t < 0 ? 0 : Math.exp(-t / s)), clamp = x => Math.min(1, Math.max(0, x));
/** Adds up a pitch that moves, so that it never jumps. */
const glide = () => { let turn = 0; return hz => Math.sin(TAU * (turn += hz / RATE)); };

/** Half a coconut on a stone, twice, the second only just, over a thump; then what has come loose falls down. */
const knock = (t, hz) => (t < 0 ? 0 : Math.sin(TAU * hz * t * (1 + .25 * dies(t, .012))) * dies(t, .075) + .7 * Math.sin(TAU * hz * 2.42 * t) * dies(t, .03) + .35 * Math.sin(TAU * hz * 4.1 * t) * dies(t, .012));
const reef = t => 1.3 * knock(t, 390) + .5 * knock(t - .105, 470) + 1.1 * Math.sin(TAU * (52 * t + 4 * (1 - dies(t, .04)))) * dies(t, .16) + .5 * noise() * dies(t, .006)
  + [[.2, 1900], [.29, 2300], [.35, 1650], [.46, 2050]].reduce((sum, [at, hz], i) => sum + (.16 - .025 * i) * knock(t - at, hz), 0);

/** A wet slap with no ring to it. Then a wet balloon dragged down a window, higher the further, that sticks and slips, and lets go. */
let soft = 0, body = 0;
const rubber = glide(), over = glide();
const PEELS = .56, LETS = .87;
const glass = t => {
  const n = noise();
  soft += .16 * (n - soft); body += .05 * (n - body);
  const slap = 3 * soft * dies(t, .06) + 5 * body * dies(t, .11) + 1.2 * Math.sin(TAU * (68 * t + 3 * (1 - dies(t, .03)))) * dies(t, .13) + .35 * n * dies(t, .01);
  const u = clamp((t - PEELS) / (LETS - PEELS)), slips = .55 + .45 * Math.sign(Math.sin(TAU * (26 * t + 9 * u * u))), hz = 520 + 900 * u ** 1.6 + 60 * Math.sin(TAU * 13 * t), a = rubber(hz), b = over(hz * 2.02);
  const squeak = t > PEELS && t < LETS ? .55 * Math.tanh(2.4 * a + 1.2 * b) * slips * Math.min(1, u * 8) * Math.min(1, (1 - u) * 14) : 0;
  const p = t - LETS, pop = p > 0 ? 1.1 * Math.sin(TAU * (260 * p + 520 * p * p * 6)) * dies(p, .03) : 0;
  return slap + squeak + pop;
};

/** A ruler let go of over the edge of a table: a twang whose colour sways, slower and slower. */
const low = glide();
let swing = 0;
const boing = t => {
  swing += (13 - 6 * clamp(t / .9)) / RATE;
  const sway = Math.sin(TAU * swing), hz = 118 * (1 + .3 * dies(t, .05) + .16 * sway * dies(t, .5)), s = low(hz), wide = 1.4 + 5 * (.5 + .5 * sway) * dies(t, .6);
  // Bent harder it has more overtones, which is what swings.
  return Math.sin(wide * s + .6 * s * s) * dies(t, .34) + .25 * Math.sin(3 * wide * s) * dies(t, .16);
};

/** A slide whistle that gives up, and little birds going round, each a wobbly chirp or two. */
const whistle = glide(), birds = [0, 1, 2, 3, 4, 5].map(i => ({ at: .3 + i * .2, hz: [2350, 2900, 2500, 3100, 2300, 2700][i], sing: glide() }));
const dizzy = t => {
  const u = clamp(t / .55);
  let sum = t < .6 ? .8 * whistle(1150 - 720 * u + 26 * Math.sin(TAU * 8 * t)) * Math.min(1, t / .03) * clamp((.6 - t) / .1) : 0;
  for (const { at, hz, sing } of birds) for (const more of [0, .075]) {
    const s = t - at - more, k = clamp(s / .06);
    if (s > 0 && s < .06) sum += .5 * sing(hz * (1 + .22 * Math.sin(Math.PI * k) - .1 * k + (more ? .06 : 0))) * Math.sin(Math.PI * k) * (1 - .35 * t);
  }
  return sum;
};

for (const [name, seconds, voice] of [['bonk-reef', .7, reef], ['bonk-glass', 1.05, glass], ['bonk-boing', .95, boing], ['bonk-dizzy', 1.5, dizzy]]) {
  const all = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => voice(i / RATE) * Math.min(1, i / 30));
  const peak = all.reduce((n, x) => Math.max(n, Math.abs(x)), 0), fade = seconds * .15;
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', `afade=t=out:st=${seconds - fade}:d=${fade}`,
    '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '96k', join(to, `${name}.mp3`)], { input: Buffer.from(all.map(x => x * .8 / peak).buffer) });
  if (r.status) throw new Error(String(r.error ?? r.stderr));
}
