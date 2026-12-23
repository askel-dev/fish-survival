// npm run bench
// How long this computer takes to make a frame. Keeps the numbers in benchmarks/, and sets them beside every other computer's.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { browserPath, openBrowser } from '../tests/browser.mjs';

const ROUNDS = 5, FRAMES = 160;
const VIEWS = [
  { name: '1080p, match for two', w: 1920, h: 1080, scale: 3 },
  { name: '1080p', w: 1920, h: 1080, scale: 4 },
  { name: '1440p', w: 2560, h: 1440, scale: 6 },
].flatMap(view => [{ ...view, hour: 13 }, { ...view, hour: 22 }]);
/** Where to swim east from for a while without seeing land that another of these has shown. One for each view. */
const ROUTES = [[270, 160], [1510, 160], [1870, 460], [1430, 760], [2670, 760], [350, 1060]].map(([x, y]) => ({ x, y }));
const REEF = { x: 1266, y: 1198 };

/** Runs in the page, a new one each round. Every frame is followed by reading a pixel back, for which the graphics card has to be done. */
async function measure(views, routes, reef, frames) {
  const load = name => import('/src/' + name + '.ts');
  const [{ Game }, { Screen }, { warmTerrain }] = await Promise.all(['game', 'screen', 'ground'].map(load));
  const now = () => performance.now(), px = new Uint8Array(4), S = 1 / 60;
  const seeded = a => () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const read = gl => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  if (!crossOriginIsolated) throw new Error('the clock is too coarse');
  let card = '';
  const rows = [];
  for (const [i, { w, h, scale, hour }] of views.entries()) {
    const canvas = document.createElement('canvas'), view = new Screen(canvas).fit(w, h, 1, scale), gl = canvas.getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    card = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    const start = at => {
      Math.random = seeded(7);
      const game = new Game(hour);
      Object.assign(game.player, at);
      game.resize(view.w - 1, view.h - 1);
      // Nobody dies in here.
      game.shoals.killer = () => undefined; game.shark.caught = () => false;
      return game;
    };
    const step = (game, steer) => { game.tick(S, steer); game.draw(view); };
    const warm = () => warmTerrain(view.cx, view.cy, view.w, view.h);
    const timed = (game, steer) => {
      const all = [], cpu = [];
      for (let n = 0; n < frames; n++) {
        const a = now(); step(game, steer());
        const b = now(); read(gl);
        const c = now(); warm();
        const d = now(); all.push(d - a); cpu.push(b - a + d - c);
      }
      return { all, cpu };
    };
    let swum = 0;
    const round = () => { const a = swum++ * S * 1.6; return { x: Math.cos(a), y: Math.sin(a), fast: false }; }, east = () => ({ x: 1, y: 0, fast: false });
    // Laps round the reef until all of it has been seen and the code has been compiled.
    const game = start(reef);
    for (let n = 0; n < 260; n++) { step(game, round()); warm(); if (n % 8 === 0) read(gl); }
    const known = timed(game, round);
    read(gl);
    const from = now();
    for (let n = 0; n < frames; n++) { step(game, round()); warm(); }
    read(gl);
    const flow = frames / (now() - from) * 1000, away = start(routes[i]);
    for (let n = 0; n < 30; n++) { step(away, east()); warm(); }
    read(gl);
    const fresh = timed(away, east);
    if (gl.getError()) throw new Error('WebGL error');
    if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) throw new Error('drawn at the wrong size');
    rows.push({ known, fresh, flow });
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return { card, rows };
}

const at = (list, p) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const three = list => [.5, .95, .99].map(p => +at(list, p).toFixed(2));
/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x00002216) Direct3D11 vs_5_0 ps_5_0, D3D11)" is an RTX 3080 to everybody else. */
const plain = card => (card.match(/^ANGLE \([^,]+, (.*)\)$/)?.[1] ?? card).replace(/^ANGLE Metal Renderer: /, '').replace(/( \(0x| Direct3D|, | OpenGL).*$/, '').trim();
/** How busy the processors were since the last call, in percent. */
const busy = () => { const sum = () => cpus().reduce(([on, all], { times }) => { const t = Object.values(times).reduce((a, b) => a + b); return [on + t - times.idle, all + t]; }, [0, 0]); let was = sum(); return () => { const is = sum(), much = 100 * (is[0] - was[0]) / Math.max(1, is[1] - was[1]); was = is; return Math.round(much); }; };

if (!browserPath) { console.log('Found no Chrome or Edge. Name one in CHROME.'); process.exit(1); }
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
const blank = { name: 'blank', configureServer: s => { s.middlewares.use('/blank', (_, to) => { to.writeHead(200, { ...headers, 'Content-Type': 'text/html' }); to.end('<!doctype html><title>Blank</title>'); }); } };
const vite = await createServer({ configFile: false, plugins: [blank], logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null, headers }, optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.bench-cache' });
let browser, card = '';
const rounds = [], load = busy();
try {
  await vite.listen();
  browser = await openBrowser();
  // From here, so that the browser starting up doesn't count.
  load();
  await new Promise(r => setTimeout(r, 1500));
  const idle = load();
  console.log(`This computer is ${idle}% busy with other things.${idle > 10 ? ' Close what you can: it makes the numbers worse.' : ''}`);
  for (let r = 0; r < ROUNDS; r++) {
    const page = await browser.page(`http://127.0.0.1:${vite.httpServer.address().port}/blank`), got = await page.run(measure, VIEWS, ROUTES, REEF, FRAMES);
    if (page.errors.length) throw new Error(page.errors.join('\n'));
    await page.close();
    ({ card } = got);
    rounds.push(got.rows);
    console.log(`Round ${r + 1} of ${ROUNDS}`);
  }
  if (/swiftshader|llvmpipe|software|basic render/i.test(card)) throw new Error('No graphics card was used, so these numbers mean nothing: ' + card);

  const rows = VIEWS.map(({ name, hour }, i) => {
    const mine = rounds.map(r => r[i]), all = (where, what) => mine.flatMap(m => m[where][what]), middles = mine.map(m => at(m.known.all, .5));
    return { name, hour, known: three(all('known', 'all')), fresh: three(all('fresh', 'all')), processor: three(all('known', 'cpu')), flow: Math.round(at(mine.map(m => m.flow), .5)), range: [Math.min(...middles), Math.max(...middles)].map(v => +v.toFixed(2)) };
  });
  const result = { card: plain(card), processor: cpus()[0].model.trim(), system: process.platform, date: new Date().toISOString().slice(0, 10), idle, rows };
  mkdirSync('benchmarks', { recursive: true });
  writeFileSync(`benchmarks/${result.card.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`, JSON.stringify(result, null, 1) + '\n');

  const others = readdirSync('benchmarks').filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync('benchmarks/' + f, 'utf8'))).sort((a, b) => a.rows[0].known[0] - b.rows[0].known[0]);
  const line = cells => `| ${cells.join(' | ')} |`, table = what => [line(['', ...others.map(o => o.card)]), line(['---', ...others.map(() => '---:')]), ...rows.map(({ name, hour }, i) => line([`${name}, ${hour === 13 ? 'day' : 'night'}`, ...others.map(o => what(o.rows[i]))]))].join('\n');
  const made = `### Milliseconds a frame: typical / slowest 1%\n\n${table(r => `${r.known[0].toFixed(2)} / ${r.known[2].toFixed(2)}`)}\n\n### The same, swimming into water not seen before\n\n${table(r => `${r.fresh[0].toFixed(2)} / ${r.fresh[2].toFixed(2)}`)}\n\n### Frames a second, flat out\n\n${table(r => r.flow)}\n\n${others.map(o => `- **${o.card}**: ${o.processor}, ${{ win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[o.system] ?? o.system}, ${o.date}. ${o.idle}% busy with other things.`).join('\n')}`;
  const file = 'benchmarks/README.md', text = readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  writeFileSync(file, text.replace(/(<!-- results -->\n)[\s\S]*(\n<!-- \/results -->)/, (_, a, b) => `${a}\n${made}\n${b}`));
  console.log(`\n${made}\n\nKept in ${file}`);
} finally {
  await browser?.close();
  await vite.close();
}
