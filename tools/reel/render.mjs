// From the project root, node tools/reel/render.mjs. Pass timestamps in seconds for proof frames.
import { createServer } from 'vite';
import { openBrowser } from '../../tests/browser.mjs';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mix } from './sound.mjs';

import { playback, scene } from './pacing.mjs';

// --paced renders the longer cut with the hammerhead's voice.
const paced = process.argv.includes('--paced');
const times = process.argv.slice(2).filter(x=>x!=='--paced').map(Number);
const temp = mkdtempSync(join(tmpdir(), 'swallow-'));
const server = await createServer({ configFile: false, logLevel: 'error', cacheDir: join(temp, 'vite'),
  optimizeDeps: { noDiscovery: true }, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false, ws: false },
  plugins: [{ name: 'reel', configureServer(s) {
    s.middlewares.use('/reel', (_, res) => { res.setHeader('Content-Type','text/html'); res.end('<!doctype html><title>Reel</title>'); });
  } }] });
let browser, encoder;
try {
  await server.listen();
  browser = await openBrowser();
  const page = await browser.page('http://127.0.0.1:' + server.httpServer.address().port + '/reel');
  const original = await page.run(async () => {
    const reel = await import('/tools/reel/animation.js');
    window.draw = reel.draw;
    return reel.duration;
  });
  const duration = paced ? playback(original) : original;
  const frame = async (time, proof) => {
    const { image, events } = await page.run((s, proof) => {
      const { canvas, events } = window.draw(s);
      return { image: canvas.toDataURL(proof ? 'image/png' : 'image/jpeg', 0.985).split(',')[1], events };
    }, paced ? scene(time) : time, proof);
    if (events.length) console.log(events);
    return Buffer.from(image, 'base64');
  };
  if (times.length) {
    for (const t of times) writeFileSync(join(temp, t+'.png'), await frame(t, true));
    console.log(temp);
  } else {
    const fps = 30;
    encoder = spawn('ffmpeg', ['-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate',String(fps),'-i','-',
      '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-c:v','libx264','-preset','fast','-crf','15','-tune','animation',join(temp,'picture.mp4')], {stdio:['pipe','ignore','inherit']});
    const done = once(encoder, 'close');
    for(let i=0;i<duration*fps;i++) {
      if(i%30===0) console.log(i/fps+'s');
      if(!encoder.stdin.write(await frame(i/fps,false))) await once(encoder.stdin,'drain');
    }
    encoder.stdin.end();
    if ((await done)[0]) throw Error('Encoding failed');
    mix(temp,duration,paced);
    copyFileSync(join(temp,'ad.mp4'),paced ? 'marketing/swallow-paced.mp4' : 'marketing/swallow.mp4');
  }
  if(page.errors.length) console.log(page.errors);
} finally {
  encoder?.kill();
  await browser?.close();
  await server.close();
}
