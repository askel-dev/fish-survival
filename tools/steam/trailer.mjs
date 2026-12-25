/*
 * Records the trailer for the Steam page: the real game, played by the two of bots.js, a picture at a time.
 *
 *   node tools/steam/trailer.mjs <trailer.mp4> [folder]
 *
 * With a folder the recorded clips stay there, and those that are there already are not recorded again: delete the ones that changed.
 *
 * Three bites, and each stamps a word of the name on the screen. It needs ffmpeg and a Chrome or Edge (CHROME names another).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FPS, HIGH, WIDE, playing, reel, root } from './play.mjs';

const [to, keep] = process.argv.slice(2);
if (!to) throw new Error('Say where the trailer goes.');

/** `clip` is from clips.js, `film` seconds of the opening film, `card` the end. `from` and `till` count pictures; `stamp` is a word and the picture it lands on. */
const CUTS = [
  { clip: 'bite', from: 0, till: 162, stamp: ['SORRY', 98] },
  { clip: 'lobby', from: 0, till: 146 },
  { film: 10, till: 28 }, { film: 11.5, till: 26 }, { film: 13, till: 54 },
  { clip: 'eat', from: 0, till: 116 },
  { clip: 'bonk', from: 6, till: 200 },
  { clip: 'gold', from: 44, till: 206 },
  { clip: 'again', from: 0, till: 162, stamp: ['I ATE', 100] },
  { clip: 'swap', from: 176, till: 326 },
  { clip: 'solo-day', from: 0, till: 84 }, { clip: 'solo-night', from: 0, till: 150 }, { clip: 'solo-win', from: 0, till: 130 },
  { clip: 'dusk', from: 0, till: 318, stamp: ['YOU', 0] },
  { card: true, till: 220 },
];
const temp = keep ? resolve(keep) : mkdtempSync(join(tmpdir(), 'fish-trailer-'));
mkdirSync(temp, { recursive: true });
let start = 0;
for (const c of CUTS) { c.at = start; c.long = (c.till - (c.from ?? 0)) / FPS; c.file = join(temp, `${c.clip ?? (c.card ? 'card' : `film-${c.film}`)}-${c.from ?? 0}-${c.till}.mp4`); start += c.long; }
const LONG = start;

/** Runs in the page: gets the clip's stamp ready. The letters are the logo's. */
async function dress(word) {
  const { drawn } = await import('/mockups/art-logo.ts'), { svg, w, h } = drawn({ rows: [{ text: word, x: 0, y: 0, tall: 1, hot: word === 'YOU' }], deep: [12, 11], fat: 11, line: 3.4 }), img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  Object.assign(img.style, { position: 'fixed', zIndex: 99, display: 'none', transformOrigin: '50% 50%', imageRendering: 'auto' });
  await img.decode();
  document.body.append(img);
  window.stamp = { img, w, h };
}
/** Runs in the page: one more picture. Gives what it is of. */
function step(i, at, wide) {
  const on = window.play(i), e = window.two?.match?.duel.events ?? [];
  if (document.querySelector('.news.paused, #paused:not([hidden])') || window.two?.paused) throw new Error(`Paused at picture ${i}`);
  if (e.some(o => o.kind === 'bitten')) window.bitten ??= i;
  const s = window.stamp;
  if (s) {
    const lands = at || (window.bitten ? window.bitten + 26 : Infinity), t = (i - lands) / 60;
    if (t >= 0) {
      if (!window.down) { window.down = true; stage.heard.push([stage.now, 'drum', [1, true]], [stage.now, 'join', []]); }
      // Where on the page it has to be to come out in the same place however near the picture is.
      const n = on.near, W = 1920 / n, H = 1080 / n, x = Math.min(1920 - W, Math.max(0, on.x - W / 2)), y = Math.min(1080 - H, Math.max(0, on.y - H / 2)), across = wide / n;
      const big = 1 + 1.3 * Math.max(0, 1 - t / .1) ** 2 - .07 * Math.sin(Math.min(1, Math.max(0, (t - .1) / .16)) * Math.PI), tall = across * s.h / s.w;
      Object.assign(s.img.style, { display: 'block', width: `${across}px`, left: `${x + W / 2 - across / 2}px`, top: `${y + H * .64 - tall / 2}px`, transform: `rotate(-4deg) scale(${big})` });
    }
  }
  return on;
}
/** Runs in a page of its own: pictures of the opening film, or of the end. */
async function stand(what) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d'), own = document.createElement('canvas');
  canvas.width = 1920; canvas.height = 1080; g.imageSmoothingQuality = 'high';
  if (what === 'film') {
    const [{ Stage }, { MODELS }, { pictureAt }] = await Promise.all(['film-stage', 'film-sculpt', 'film-shots'].map(n => import(`/src/${n}.ts`))), st = new Stage(own);
    for (const [name, make] of Object.entries(MODELS)) st.add(name, make());
    while (!st.ready) await new Promise(r => setTimeout(r, 10));
    const h = 1080, w = 2376; st.fit(w, h); st.fit(w, h, w / own.width);
    window.at = t => { st.draw(pictureAt(t), t); g.drawImage(own, (w - 1920) / 2, 0, 1920, 1080, 0, 0, 1920, 1080); return canvas.toDataURL('image/jpeg', .96).split(',')[1]; };
  } else {
    const { staged } = await import('/mockups/art-pose.ts'), { guilty, sign, stack } = await import('/mockups/art-scenes.ts'), st = await staged(own);
    st.fit(3840, 2160); st.fit(3840, 2160, 3840 / own.width);
    window.at = t => {
      st.draw({ views: [guilty(t)], lens: {} }, t); g.drawImage(own, 0, 0, 1920, 1080);
      const u = t - .35, big = 1 + .9 * Math.max(0, 1 - u / .12) ** 2 - .06 * Math.sin(Math.min(1, Math.max(0, (u - .12) / .18)) * Math.PI);
      if (u >= 0) sign(g, { logo: stack, x: 400, y: 772, wide: 670 * big });
      return canvas.toDataURL('image/jpeg', .96).split(',')[1];
    };
  }
}
/** Runs in a page of its own: the game's own sound plays all that was heard, faster than it lasts. Gives the samples of both sides in turn. */
async function sounds(heard, long) {
  const RATE = 48000, BLOCK = 128 / RATE, { Sound } = await import('/src/sound.ts'), c = new OfflineAudioContext(2, Math.ceil(long * RATE), RATE), sound = new Sound(() => c);
  sound.wake(); sound.music('last', false, { danger: 1 });
  await sound.loaded; await sound.loaded;
  const by = new Map();
  for (const [t, what, args] of heard) { const k = Math.max(1, Math.round(t / BLOCK)); if (k * BLOCK < long - .01) by.set(k, [...(by.get(k) ?? []), [what, args]]); }
  for (const [k, all] of by) c.suspend(k * BLOCK).then(() => { for (const [what, args] of all) sound[what](...args); c.resume(); });
  const out = await c.startRendering(), l = out.getChannelData(0), r = out.getChannelData(1), pcm = new Int16Array(l.length * 2);
  for (let i = 0; i < l.length; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, l[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, r[i])) * 32767; }
  const bytes = new Uint8Array(pcm.buffer); let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

const PATHS = { 'solo-day': '/one.html', 'solo-night': '/one.html?hour=21.4', 'solo-win': '/one.html' }, ACROSS = { SORRY: 1180, 'I ATE': 1080, YOU: 980 };
const heard = [];
async function record(open, c) {
  const notes = `${c.file}.json`, part = c.file.replace('.mp4', '.part.mp4');
  let mine = [];
  if (existsSync(notes)) mine = JSON.parse(readFileSync(notes, 'utf8'));
  else {
    mine = await shoot(open, c, part);
    renameSync(part, c.file); writeFileSync(notes, JSON.stringify(mine));
  }
  for (const [t, ...what] of mine) heard.push([c.at + t, ...what]);
}
/** Records one, and gives what was heard in it. */
async function shoot(open, c, file) {
  const film = reel(file), mine = [];
  if (c.clip) {
    const page = await open(PATHS[c.clip] ?? '/index.html#join');
    if (c.stamp) await page.run(dress, c.stamp[0]);
    await page.run(async n => { window.play = await clips[n].setup(); }, c.clip);
    await page.shot('jpeg');
    let began = 0;
    for (let i = 0; i < c.till; i++) {
      if (i === c.from) began = await page.run(() => stage.now);
      const on = await page.run(step, i, c.stamp?.[1] ?? 0, ACROSS[c.stamp?.[0]] ?? 0);
      if (i >= c.from) await film.add(await page.shot('jpeg', on));
    }
    let sea = 0;
    for (const [t, what, args] of await page.run(() => stage.heard)) if (t > began && !['music', 'silence', 'film'].includes(what) && (what !== 'sea' || sea++ % 8 === 0)) mine.push([(t - began) / 1000, what, args]);
    await page.close();
  } else {
    const page = await open('/blank', true);
    await page.run(stand, c.film ? 'film' : 'card');
    for (let i = 0; i < c.till; i++) await film.add(Buffer.from(await page.run(t => window.at(t), (c.film ?? 0) + i / FPS), 'base64'));
    await page.close();
  }
  await film.done();
  return mine;
}

try {
  const pcm = await playing(async open => {
    // A few at a time: they share one graphics card.
    const todo = [...CUTS].sort((a, b) => b.till - a.till);
    await Promise.all(Array.from({ length: 4 }, async () => { for (let c; (c = todo.shift());) await record(open, c); }));
    const card = CUTS.at(-1);
    heard.push([card.at + .01, 'dusk', [false]], [card.at + .35, 'drum', [1, true]], [card.at + .35, 'join', []]);
    heard.sort((a, b) => a[0] - b[0]);
    const page = await open('/blank', true);
    return Buffer.from(await page.run(sounds, heard, LONG), 'base64');
  });
  writeFileSync(join(temp, 'game.pcm'), pcm);
  writeFileSync(join(temp, 'all.txt'), CUTS.map(c => `file '${c.file}'\n`).join(''));
  // Where the film is seen, its own score is heard and nothing else.
  const films = CUTS.filter(c => c.film), a = films[0].at, b = films.at(-1).at + films.at(-1).long;
  const score = films.map((c, i) => `[2:a]atrim=start=${c.film}:duration=${c.long},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${(c.long - .02).toFixed(3)}:d=0.02,adelay=${Math.round(c.at * 1000)}:all=1[f${i}]`).join(';');
  const mix = `${score};[1:a]volume='if(between(t,${a},${b}),0,if(gt(t,${b}),min(1,(t-${b})/0.25),1))':eval=frame[g];[g]${films.map((_, i) => `[f${i}]`).join('')}amix=inputs=${films.length + 1}:normalize=0,afade=t=out:st=${(LONG - .7).toFixed(3)}:d=0.7,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[a]`;
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(temp, 'all.txt'), '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', join(temp, 'game.pcm'), '-i', join(root, 'public/sounds/music-film.mp3'),
    '-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-maxrate', '40M', '-bufsize', '60M', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', '-t', String(LONG), resolve(to)], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg could not put it together');
  console.log(`${resolve(to)}: ${LONG.toFixed(1)} s of ${WIDE} by ${HIGH}`);
} finally { if (!keep) rmSync(temp, { recursive: true, force: true }); }
