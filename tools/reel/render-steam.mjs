// From the project root:
//   node tools/reel/render-steam.mjs                  -> renders marketing/swallow-steam.mp4 + swallow-steam-share.mp4
//   node tools/reel/render-steam.mjs 6.5 9.2 12 17    -> saves proof PNGs at those timestamps (sorted)
import { createServer } from 'vite';
import { openBrowser } from '../../tests/browser.mjs';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mixSteam } from './steam-sound.mjs';

const times = process.argv.slice(2).map(Number).filter(n => !Number.isNaN(n)).sort((a, b) => a - b);
const temp = mkdtempSync(join(tmpdir(), 'swallow-steam-'));
const server = await createServer({
  configFile: false, logLevel: 'error', cacheDir: join(temp, 'vite'),
  optimizeDeps: { noDiscovery: true },
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false, ws: false },
  plugins: [{
    name: 'reel',
    configureServer(s) {
      s.middlewares.use('/reel', (_, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end('<!doctype html><title>Reel</title>');
      });
    },
  }],
});

let browser, encoder;
try {
  await server.listen();
  browser = await openBrowser();
  const page = await browser.page('http://127.0.0.1:' + server.httpServer.address().port + '/reel');
  const meta = await page.run(async () => {
    const reel = await import('/tools/reel/steam-ad.js');
    window.draw = reel.draw;
    return {
      duration: reel.duration,
      hookEnd: reel.HOOK_END,
      gameEnd: reel.GAME_END,
      clipTimes: reel.clipTimes,
    };
  });
  console.log('Timeline:', JSON.stringify(meta));

  const allEvents = [];
  const frame = async (time, proof) => {
    const { image, events } = await page.run((s, isProof) => {
      const { canvas, events } = window.draw(s);
      return {
        image: canvas.toDataURL(isProof ? 'image/png' : 'image/jpeg', 0.985).split(',')[1],
        events,
      };
    }, time, proof);
    if (events.length) {
      allEvents.push(...events);
      if (times.length) console.log(time.toFixed(2) + 's events:', events);
    }
    return Buffer.from(image, 'base64');
  };

  if (times.length) {
    for (const t of times) writeFileSync(join(temp, t.toFixed(2) + '.png'), await frame(t, true));
    console.log('PROOF_DIR=' + temp);
  } else {
    const fps = 30;
    const totalFrames = Math.round(meta.duration * fps);
    encoder = spawn('ffmpeg', [
      '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
      '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-tune', 'animation',
      join(temp, 'picture.mp4'),
    ], { stdio: ['pipe', 'ignore', 'inherit'] });
    const done = once(encoder, 'close');
    for (let i = 0; i < totalFrames; i++) {
      if (i % 30 === 0) console.log((i / fps).toFixed(0) + 's / ' + meta.duration.toFixed(1) + 's');
      if (!encoder.stdin.write(await frame(i / fps, false))) await once(encoder.stdin, 'drain');
    }
    encoder.stdin.end();
    if ((await done)[0]) throw Error('Encoding failed');
    console.log('Recorded gameplay events:', allEvents.length);
    mixSteam(temp, meta.duration, meta.hookEnd, meta.gameEnd, allEvents);
    copyFileSync(join(temp, 'ad.mp4'), 'marketing/swallow-steam.mp4');
    // Also create a crisp smaller shareable H.264 file (720x1280, ~8-12 MB) matching swallow-paced-share.mp4
    const sh = spawnSync('ffmpeg', [
      '-y', '-v', 'error', '-i', 'marketing/swallow-steam.mp4',
      '-vf', 'scale=720:1280:flags=lanczos',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
      'marketing/swallow-steam-share.mp4',
    ], { stdio: 'inherit' });
    if (sh.status) throw Error('Share transcode failed');
    console.log('Wrote marketing/swallow-steam.mp4 and marketing/swallow-steam-share.mp4');
  }
  if (page.errors.length) console.log('PAGE ERRORS:', page.errors);
} finally {
  encoder?.kill();
  await browser?.close();
  await server.close();
}
