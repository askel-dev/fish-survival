/*
 * Makes pictures of the key art in mockups/art-scenes.ts.
 *
 *   node tools/art.mjs <folder> [size, 1] [piece ...]
 *
 * `steam` stands for all that a Steam page needs (mockups/art-steam.ts), and `social` for Instagram and YouTube (mockups/art-social.ts). At size 2 the wide ones are 3840 across. The logo and the small icon come as SVG as well. It needs a Chrome or Edge (CHROME names another).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { openBrowser } from '../tests/browser.mjs';

const [to, size = '1', ...only] = process.argv.slice(2);
if (!to) throw new Error('Say which folder the pictures go in.');
const root = fileURLToPath(new URL('..', import.meta.url)), temp = mkdtempSync(join(tmpdir(), 'fish-art-'));

/** Runs in the page: each piece at `t` or its own best moment, drawn twice as fine as it ends up. */
async function draws(size, only) {
  const [{ staged }, { ART }, { STEAM }, { SOCIAL }] = await Promise.all(['art-pose', 'art-scenes', 'art-steam', 'art-social'].map(n => import(`/mockups/${n}.ts`))), all = { ...ART, ...STEAM, ...SOCIAL }, sets = { steam: STEAM, social: SOCIAL };
  const [{ STACK, WIDE, drawn }, { SMALL }] = await Promise.all(['art-logo', 'art-icon'].map(n => import(`/mockups/${n}.ts`))), svgs = { logo: () => drawn(STACK).svg, 'logo-wide': () => drawn(WIDE).svg, 'icon-small': () => SMALL };
  const own = document.createElement('canvas'), stage = await staged(own), out = {};
  for (const name of only.length ? only.flatMap(o => (sets[o] ? Object.keys(sets[o]) : o)) : Object.keys(ART)) {
    const art = all[name], canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true });
    canvas.width = Math.round(art.w * size); canvas.height = Math.round(art.h * size);
    g.imageSmoothingQuality = 'high'; g.scale(size, size);
    art.paint(g, (view, w, h) => {
      const fw = Math.round(w * size * 2), fh = Math.round(h * size * 2);
      // The film stops at a size that every machine can keep up with. Here there is time.
      stage.fit(fw, fh); stage.fit(fw, fh, fw / own.width);
      stage.draw({ views: [view], lens: {} }, art.still);
      return own;
    }, art.still);
    out[name] = canvas.toDataURL('image/png');
  }
  stage.close();
  return { pictures: out, svgs: Object.fromEntries(Object.keys(out).filter(name => svgs[name]).map(name => [name, svgs[name]()])) };
}

const blank = { name: 'blank', configureServer: s => { s.middlewares.use('/blank', (_, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Art</title>'); }); } };
const vite = await createServer({ root, configFile: false, plugins: [blank], logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: join(temp, 'vite') });
let browser;
try {
  await vite.listen();
  browser = await openBrowser();
  const page = await browser.page(`http://127.0.0.1:${vite.httpServer.address().port}/blank`), { pictures, svgs } = await page.run(draws, +size, only);
  mkdirSync(to, { recursive: true });
  for (const [name, url] of Object.entries(pictures)) { const file = resolve(to, `${name}.png`); writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); console.log(file); }
  for (const [name, svg] of Object.entries(svgs)) { const file = resolve(to, `${name}.svg`); writeFileSync(file, svg); console.log(file); }
  if (page.errors.length) throw new Error(page.errors.join('\n'));
} finally {
  await browser?.close();
  await vite.close();
  rmSync(temp, { recursive: true, force: true });
}
