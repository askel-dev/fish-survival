import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { browserPath, openBrowser } from './browser.mjs';

/*
 * What only a real graphics card can tell: that the picture is there, by day and by night, and what is in it; and what a
 * page shows that can't have one.
 */

/** Runs in the page. Draws an hour of the reef, and again without the player and with warnings laid over it. */
async function draws(hour, w, h) {
  const load = name => import('/src/' + name + '.ts');
  const [{ Game }, { Screen }, { ink, lit }] = await Promise.all(['game', 'screen', 'kit'].map(load));
  const canvas = document.createElement('canvas'), view = new Screen(canvas).fit(w, h, 1, 1), gl = canvas.getContext('webgl2');
  const game = new Game(hour), still = { x: 0, y: 0, fast: false };
  game.resize(view.w - 1, view.h - 1);
  for (let i = 0; i < 480; i++) game.tick(1 / 60, still);
  const picture = () => { game.draw(view); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return new Uint32Array(px.buffer); };
  // Rows come from the bottom up. A camera may stop part of the way through a pixel, so a spot is looked for one to either side.
  const at = (px, x, y) => { const i = Math.floor(x - game.camera.x), j = Math.floor(y - game.camera.y); return [0, 1, -1].flatMap(b => [0, 1, -1].map(a => px[(h - 1 - j - b) * w + i + a])); };
  const whole = picture(), { player } = game, own = player.draw;
  player.draw = () => {};
  const without = picture();
  player.draw = own;
  // Only the fish itself is warm: its shadow is there either way.
  const warm = c => (c & 255) - (c >> 16 & 255);
  let near = 0;
  whole.forEach((c, k) => { if (warm(c) > warm(without[k]) + 90 && Math.hypot(k % w - (player.x - game.camera.x), h - 1 - Math.floor(k / w) - (player.y - game.camera.y)) < 40) near++; });
  const shining = lit(ink('#ff624d')), dull = ink('#ff624d'), spots = [];
  for (let k = 0; k < 24; k++) spots.push([Math.floor(game.camera.x) + 40 + k * 5, Math.floor(player.y) + 6 + k % 5 * 3, k & 1 ? shining : dull]);
  game.shoals.warnings = () => {};
  game.shark.warning = v => { for (const s of spots) v.foam(...s); };
  const warned = picture(), seen = [[], []];
  for (const [x, y, c] of spots) seen[+(c === shining)].push(at(warned, x, y).some(q => q === (dull | 0xff000000) >>> 0));
return { colours: new Set(whole).size, solid: whole.every(c => c >>> 24 === 255), near, dull: seen[0].filter(Boolean).length, shining: seen[1].filter(Boolean).length, error: gl.getError() };
}

const NO_CARD = `const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...how) { return kind === 'webgl2' ? null : get.call(this, kind, ...how); };`;
const NO_SHADERS = `WebGL2RenderingContext.prototype.getProgramParameter = () => false;`;

export async function testPicture() {
  if (!browserPath) { console.log('SKIPPED the picture: found no Chrome or Edge to draw it. Name one in CHROME.'); return; }
  const blank = { name: 'blank', configureServer: s => { s.middlewares.use('/blank', (_, to) => { to.setHeader('Content-Type', 'text/html'); to.end('<!doctype html><title>Blank</title>'); }); } };
  const vite = await createServer({ configFile: false, plugins: [blank], logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache-page' });
  let browser;
  try {
    await vite.listen();
    const home = `http://127.0.0.1:${vite.httpServer.address().port}/`;
    browser = await openBrowser();
    await Promise.all([
      ...[[13, 440, 248], [22, 200, 320]].map(async ([hour, w, h]) => {
        const page = await browser.page(home + 'blank');
        const { colours, solid, near, dull, shining, error } = await page.run(draws, hour, w, h);
        assert.deepEqual(page.errors, []);
        assert.equal(error, 0);
        assert.ok(solid && colours > 100, `an empty picture at ${hour}`);
        assert.ok(near > 40, `no player at ${hour}`);
        if (hour === 22) assert.ok(shining >= 10 && dull <= 2, `at night ${shining} of 12 warnings shine, and ${dull} of 12 that shouldn't`);
      }),
      ...['index.html', 'one.html'].flatMap(name => [['', false], [NO_CARD, true], [NO_SHADERS, true]].map(async ([first, unfit]) => {
        const page = await browser.page(home + name, first);
        const { shown, alone, words } = await page.run(async () => {
          await new Promise(r => setTimeout(r, 1500));
          const el = document.querySelector('#unfit'), fish = el?.querySelector('img');
          return { shown: !!fish && fish.naturalWidth > 0 && fish.getBoundingClientRect().width > 40, alone: document.body.children.length === 1, words: el?.textContent ?? '' };
        });
        assert.equal(shown, unfit, `${name}: ${unfit ? 'says nothing where it cannot be drawn' : 'gave up'}: ${page.errors}`);
        if (unfit) assert.ok(alone && words, name + ': the game shows through');
        // Vite's own script misses the live reloading, which a test has no use for.
        else assert.deepEqual(page.errors.filter(e => !/vite/i.test(e.split('\n')[0])), []);
      })),
    ]);
  } finally {
    await browser?.close();
    await vite.close();
  }
  console.log('Passed the picture by day and night, the player in it, warnings at night, and both pages with and without WebGL2.');
}
