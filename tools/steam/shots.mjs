/*
 * Takes the screenshots for the Steam page: whole pictures of the real game at 1920 by 1080, with nothing added.
 *
 *   node tools/steam/shots.mjs <folder> [clip:picture ...]
 *
 * Each is a moment of a clip in clips.js. Naming some takes those instead, to look for a better one. CHROME names another browser.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { playing } from './play.mjs';

const [to, ...asked] = process.argv.slice(2);
if (!to) throw new Error('Say which folder the screenshots go to.');
/** In the order the page shows them. */
const SHOTS = ['dusk:232', 'bite:50', 'bonk:140', 'solo-night:12', 'bite:92', 'gold:60', 'solo-win:40', 'eat:150'];
const PATHS = { 'solo-day': '/one.html', 'solo-night': '/one.html?hour=21.4', 'solo-win': '/one.html' };

const wanted = (asked.length ? asked : SHOTS).map((s, i) => { const [clip, at] = s.split(':'); return { clip, at: +at, file: asked.length ? `${clip}-${at}.png` : `${i + 1}-${clip}.png` }; });
const clips = [...new Set(wanted.map(w => w.clip))];
mkdirSync(resolve(to), { recursive: true });
await playing(async open => {
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let clip; (clip = clips.shift());) {
      const page = await open(PATHS[clip] ?? '/index.html#join'), mine = wanted.filter(w => w.clip === clip).sort((a, b) => a.at - b.at);
      await page.run(async n => { window.play = await clips[n].setup(); }, clip);
      await page.shot('jpeg');
      let i = 0;
      for (const w of mine) {
        // Some at a time, so that the page gets to draw in between.
        for (; i <= w.at; i++) await page.run(n => { window.play(n); }, i);
        writeFileSync(join(resolve(to), w.file), await page.shot('png'));
      }
      await page.close();
    }
  }));
});
console.log(wanted.map(w => w.file).join('\n'));
