// Audio mixer for the extended gameplay + Steam wishlist cut.
// Hook (0-5.90s): exact paced stings + reaction voices ("HEY!", "THAT'S MY WIFE!", "HUH?!", "NOOO!").
// Gameplay (5.90-15.45s): boss-fight music + frame-accurate SFX triggered directly from Duel simulation events!
// End screen (15.45-19.25s): upbeat stage-select chord + logo pop + crisp Steam wishlist chime.
import { playback } from './pacing.mjs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';

function stings(duration, hookEnd, gameEnd, events) {
  const hz = 48000, out = new Float32Array(Math.ceil(duration * hz));
  const sine = n => Math.sin(2 * Math.PI * n);
  function note(at, len, hz0, hz1, volume, voice) {
    let phase = 0;
    const start = Math.round(at * hz);
    const count = Math.round(len * hz);
    for (let i = 0; i < count && start + i < out.length; i++) {
      if (start + i < 0) continue;
      const t = i / hz, u = t / len;
      const freq = hz0 + (hz1 - hz0) * u;
      phase += freq / hz;
      const env = Math.min(1, t * 120, (len - t) * 48);
      let v = sine(phase);
      if (voice === 'wrong') v = Math.tanh(5 * (v + .42 * sine(3 * phase) + .16 * sine(2 * phase))) * (.8 + .2 * sine(t * 33));
      if (voice === 'boop') v *= Math.exp(-u * 4);
      out[start + i] += env * v * volume;
    }
  }
  // Hook synth stings (paced)
  note(playback(1.46), .13, 680, 820, .14, 'boop');
  note(playback(2.33), .12, 950, 1270, .24, 'boop');
  note(playback(2.68), .17, 157, 120, .18, 'wrong');
  note(playback(2.88), .27, 132, 88, .19, 'wrong');
  note(playback(3.23), .73, 105, 34, .42);

  // Impact sub-thumps on every bite & bonk during gameplay
  for (const [at, kind] of events) {
    if (kind === 'bitten') note(at, .34, 165, 36, .52, 'boop');
    if (kind === 'bonk') note(at, .26, 210, 52, .45, 'boop');
  }

  // Upbeat arpeggio flourish on the Steam end screen (logo pop + Wishlist badge pop)
  for (const [i, n] of [392, 494, 587, 784].entries()) {
    note(gameEnd + .15 + .075 * i, .50, n, n, .18, 'boop');
  }
  // Crisp bright sparkle chord when "WISHLIST NOW ON STEAM" pops in
  for (const [i, n] of [587, 784, 988].entries()) {
    note(gameEnd + .64 + .055 * i, .42, n, n * 1.01, .14, 'boop');
  }
  return out;
}

export function mixSteam(temp, duration, hookEnd, gameEnd, events) {
  const synth = join(temp, 'score.f32');
  writeFileSync(synth, stings(duration, hookEnd, gameEnd, events));
  const args = ['-v', 'error', '-i', join(temp, 'picture.mp4'), '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', synth];
  const filters = ['[1:a]aformat=channel_layouts=stereo[a1]'];

  function addRaw(path, at, gain, speed = 1, length = 2, start = 0, fadeOut = .04) {
    if (at >= duration - .02) return;
    const avail = Math.min(length, Math.max(.05, duration - at));
    const n = filters.length + 1, ms = Math.round(1000 * at);
    args.push('-i', path);
    const fo = Math.min(fadeOut, avail * .5);
    filters.push(
      `[${n}:a]aresample=48000,asetrate=${Math.round(48000 * speed)},aresample=48000,aformat=channel_layouts=stereo,` +
      `atrim=start=${start}:duration=${avail.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `afade=t=out:st=${Math.max(0, avail - fo).toFixed(3)}:d=${fo.toFixed(3)},volume=${gain},adelay=${ms}:all=1[a${n}]`
    );
  }
  const sound = (name, at, gain, speed = 1, length = 2, start = 0, fadeOut = .04) =>
    addRaw((name === 'music-stage-select' ? 'tools/reel/' : 'public/sounds/') + name + (name.startsWith('music-') ? '.ogg' : '.mp3'), at, gain, speed, length, start, fadeOut);

  // Hook sounds (exact same paced timing as swallow-paced.mp4)
  function hookSound(name, at, gain, speed = 1, length = 2, start = 0) {
    if (name.startsWith('music-') || name === 'sea-waves') length = playback(at + length) - playback(at);
    if (at < 2.2) gain *= .55;
    if (name === 'warn-beast') gain *= .28;
    sound(name, playback(at), gain, speed, length, start);
  }
  hookSound('music-stage-select', 0, .46, 1.06, 2.38);
  hookSound('join-bubble', 0, .55, 1.16);
  hookSound('join-drip', .38, .54, 1.4);
  hookSound('clock-tick', .71, .56);
  hookSound('clock-tock', 1.14, .55);
  hookSound('clock-tick', 1.58, .65);
  hookSound('join-cork', 2.31, .86, 1.2);
  hookSound('eat-gulp-2', 2.42, 1.28, .73);
  hookSound('balloon-burp', 2.6, .6, 1.02);
  hookSound('warn-beast', 3.24, .8, .82);

  // Hook reaction voices
  for (const [name, ms, rate] of [['hey', 0, 1.02], ['thats-my-wife', 845, .96], ['huh', 2410, 1.12], ['nooo', 4890, 1.06]]) {
    const n = filters.length + 1;
    args.push('-i', 'marketing/reactions/' + name + '.wav');
    filters.push(
      `[${n}:a]aresample=48000,asetrate=${Math.round(48000 * rate)},aresample=48000,highpass=f=180,lowpass=f=6400,` +
      `acompressor=threshold=0.16:ratio=4:attack=4:release=60:makeup=1.5,adelay=${ms}:all=1[a${n}]`
    );
  }

  // Gameplay music bed (energetic boss-fight loop across the full gameplay montage)
  sound('music-boss-fight', hookEnd, .42, 1.0, gameEnd - hookEnd + .06, 0, .12);

  // Event-locked gameplay SFX from the real Duel engine!
  let eatIdx = 0;
  let lastEat = -1;
  for (const [at, kind] of events) {
    if (kind === 'eat') {
      if (at - lastEat < .07) continue;
      lastEat = at;
      const pick = (eatIdx++ % 4) + 1;
      sound('eat-pop-' + pick, at, .72, .96 + (eatIdx % 3) * .06, .45);
    } else if (kind === 'mouthful') {
      sound('eat-gulp-1', at, .95, .92, .65);
      sound('ready-chime', at + .02, .55, 1.15, .6);
    } else if (kind === 'dash') {
      sound('nibblet-dash-jet-1', at, .65, 1.05, .55);
    } else if (kind === 'lunge') {
      sound('lunge-torpedo', at, .65, 1.04, .65);
    } else if (kind === 'bitten') {
      sound('bite-hit', at, 1.02, 1.0, .8);
      sound('balloon-pop', at + .03, .62, 1.0, .6);
      sound('balloon-long', at + .10, .60, .92, 1.15);
    } else if (kind === 'bonk') {
      sound('bonk-glass', at, .98, 1.0, .85);
      sound('bonk-boing', at + .42, .72, 1.0, .85);
      sound('bonk-dizzy', at + .58, .58, 1.0, 1.55);
    }
  }

  // Swap-roles chime at start of Clip 3 (13.60s)
  sound('nibblet-join-hop', 13.60, .68, 1.15, .5);

  // End screen audio (warm surf + upbeat stage-select reprise + logo bubble + co-op pop + Steam chime)
  const endLen = duration - gameEnd;
  sound('sea-waves', gameEnd, .15, 1.0, endLen, 0, .45);
  sound('music-stage-select', gameEnd + .06, .40, 1.06, endLen - .06, 2.38, .55);
  sound('join-bubble', gameEnd + .14, .75, 1.30, .6);
  sound('join-drip', gameEnd + .36, .58, 1.25, .45);
  sound('ready-chime', gameEnd + .64, .62, 1.08, .9);

  const tracks = filters.map((_, i) => '[a' + (i + 1) + ']').join('');
  const graph = tracks + 'amix=inputs=' + filters.length + ':normalize=0,volume=1.45,alimiter=limit=0.88:level=0:latency=1[out]';
  const ff = spawnSync('ffmpeg', [
    ...args, '-filter_complex', [...filters, graph].join(';'),
    '-map', '0:v', '-map', '[out]',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
    '-t', String(duration), join(temp, 'ad.mp4'),
  ], { stdio: 'inherit' });
  if (ff.status) throw Error('Sound mix failed: ' + temp);
}
