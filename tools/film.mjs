/*
 * Records the opening film with its score, a picture at a time, so that it is even however fast this machine is.
 *
 *   node tools/film.mjs <film.mp4> [height, 1440]
 *
 * It needs ffmpeg and a Chrome or Edge (CHROME names another). The names of the players aren't in it: they depend on who plays.
 */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { openBrowser } from '../tests/browser.mjs';

const [to, tall = '1440'] = process.argv.slice(2);
if (!to) throw new Error('Say where the film goes.');
/** Pictures a second, how wide it is for its height (film.ts), and how many pieces are made side by side: any moment can be drawn without those before it. */
const FPS = 60, WIDE = 2.2, PIECES = 3;
const h = Math.round(+tall / 2) * 2, w = Math.round(h * WIDE / 2) * 2, root = fileURLToPath(new URL('..', import.meta.url)), temp = mkdtempSync(join(tmpdir(), 'fish-film-'));
const done = async (child, what) => { const [code] = await once(child, 'close'); if (code) throw new Error(`${what} failed`); };

/** Runs in the page: draws pictures `from` to `till`, and sends each as it is. */
async function draws(piece, from, till, fps, w, h) {
  const [{ Stage }, { MODELS }, { pictureAt }] = await Promise.all(['film-stage', 'film-sculpt', 'film-shots'].map(n => import(`/src/${n}.ts`)));
  const canvas = document.createElement('canvas'), stage = new Stage(canvas), gl = canvas.getContext('webgl2'), px = new Uint8Array(w * h * 4);
  for (const [name, make] of Object.entries(MODELS)) stage.add(name, make());
  while (!stage.ready) await new Promise(r => setTimeout(r, 10));
  // In the game it stops at a size that every machine can keep up with. Here there is all the time in the world.
  stage.fit(w, h);
  stage.fit(w, h, w / canvas.width);
  if (canvas.width !== w || canvas.height !== h) throw new Error(`drawn at ${canvas.width} by ${canvas.height}`);
  for (let i = from; i < till; i++) {
    stage.draw(pictureAt(i / fps), i / fps);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const r = await fetch(`/picture?piece=${piece}`, { method: 'POST', body: px });
    if (!r.ok) throw new Error('a picture was lost');
  }
  const error = gl.getError();
  stage.close();
  if (error) throw new Error(`the card complains: ${error}`);
}

const pieces = Array.from({ length: PIECES }, (_, k) => {
  const file = join(temp, `${k}.mp4`);
  // Pictures come from the bottom up.
  const child = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(FPS), '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-tune', 'animation', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', file], { stdio: ['pipe', 'ignore', 'inherit'] });
  return { file, child, ended: done(child, 'ffmpeg') };
});
const take = {
  name: 'take', configureServer: s => {
    s.middlewares.use('/blank', (_, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Film</title>'); });
    s.middlewares.use('/picture', (req, res) => {
      const { stdin } = pieces[+new URL(req.url, 'http://localhost').searchParams.get('piece')].child, body = [];
      req.on('data', d => body.push(d)).on('end', async () => { if (!stdin.write(Buffer.concat(body))) await once(stdin, 'drain'); res.end(); });
    });
  },
};
const vite = await createServer({ root, configFile: false, plugins: [take], logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: join(temp, 'vite') });
let browser;
try {
  await vite.listen();
  browser = await openBrowser();
  const { OVER } = await vite.ssrLoadModule('/src/film-shots.ts'), { SCORE } = await vite.ssrLoadModule('/src/sound.ts'), n = Math.round(OVER * FPS), at = `http://127.0.0.1:${vite.httpServer.address().port}/blank`;
  await Promise.all(pieces.map(async ({ child, ended }, k) => {
    const page = await browser.page(at);
    await page.run(draws, k, Math.round(n * k / PIECES), Math.round(n * (k + 1) / PIECES), FPS, w, h);
    child.stdin.end();
    await ended;
  }));
  writeFileSync(join(temp, 'all.txt'), pieces.map(p => `file '${p.file}'\n`).join(''));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(temp, 'all.txt'), '-i', join(root, 'public/sounds', SCORE), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', resolve(to)], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg could not put it together');
  console.log(`${resolve(to)}: ${n} pictures of ${w} by ${h}`);
} finally {
  for (const { child } of pieces) child.kill();
  await browser?.close();
  await vite.close();
  rmSync(temp, { recursive: true, force: true });
}
