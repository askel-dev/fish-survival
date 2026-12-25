/* Opens the game for whoever records it, with the clock and the controllers of clock.js. */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { openBrowser } from '../../tests/browser.mjs';

export const root = fileURLToPath(new URL('../..', import.meta.url)), FPS = 60, WIDE = 1920, HIGH = 1080;
const here = name => readFileSync(new URL(name, import.meta.url), 'utf8');

/** `open(path)` gives a page of the game at 1920 by 1080, with the players of bots.js in it. */
export async function playing(use) {
  const temp = mkdtempSync(join(tmpdir(), 'fish-steam-'));
  // Only what is served here hands its sound over; the files stay as they are.
  const ears = { name: 'ears', enforce: 'pre', transform: (code, id) => {
    if (/\/src\/(two|main)\.ts$/.test(id)) return code.replace('sound = new Sound()', 'sound = (window as any).stage.hear(new Sound())');
    // In a game the music lies low under the players' own talk. A trailer has nobody talking.
    if (/\/src\/sound\.ts$/.test(id)) return code.replace('const MUSIC = .05', 'const MUSIC = .11');
  } };
  const blank = { name: 'blank', configureServer: s => { s.middlewares.use('/blank', (_, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Blank</title>'); }); } };
  const vite = await createServer({ root, configFile: false, plugins: [ears, blank], logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: join(temp, 'vite') });
  let browser;
  try {
    await vite.listen();
    browser = await openBrowser();
    const at = `http://127.0.0.1:${vite.httpServer.address().port}`;
    const open = async (path, real = false) => {
      const page = await browser.page(at + path, real ? '' : here('./clock.js') + here('./bots.js') + here('./clips.js'));
      await page.say('Emulation.setDeviceMetricsOverride', { width: WIDE, height: HIGH, deviceScaleFactor: 1, mobile: false });
      /** The picture now. `on` is what of it: its middle and how many times nearer. */
      page.shot = async (format = 'png', on) => {
        const near = on?.near ?? 1, w = WIDE / near, h = HIGH / near, x = Math.min(WIDE - w, Math.max(0, (on?.x ?? WIDE / 2) - w / 2)), y = Math.min(HIGH - h, Math.max(0, (on?.y ?? HIGH / 2) - h / 2));
        const { data } = await page.say('Page.captureScreenshot', { format, ...(format === 'jpeg' && { quality: 96 }), clip: { x, y, width: w, height: h, scale: near } });
        return Buffer.from(data, 'base64');
      };
      return page;
    };
    return await use(open);
  } finally {
    await browser?.close();
    await vite.close();
    rmSync(temp, { recursive: true, force: true });
  }
}

/** Takes pictures one by one and makes an even film of them. */
export function reel(file) {
  const child = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', file], { stdio: ['pipe', 'ignore', 'inherit'] });
  const closed = once(child, 'close');
  return { add: async picture => { if (!child.stdin.write(picture)) await once(child.stdin, 'drain'); }, done: async () => { child.stdin.end(); const [code] = await closed; if (code) throw new Error('ffmpeg could not make ' + file); } };
}
