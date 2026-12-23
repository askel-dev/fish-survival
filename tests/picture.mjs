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

    // Win and death must show distinct screens, and winning must respect prefers-reduced-motion.
    // Runs alone so no sibling tab steals focus and pauses the game.
    const page = await browser.page(home + 'one.html');
    const waitForEnd = async () => page.run(async () => {
      for (let i = 0; i < 160 && document.querySelector('#end').hidden; i++) await new Promise(r => setTimeout(r, 25));
      await new Promise(r => setTimeout(r, 950));
      const end = document.querySelector('#end'), jaw = document.querySelector('#jaw'), cel = document.querySelector('#celebrate');
      const outcome = document.querySelector('#outcome'), reached = document.querySelector('#reached canvas');
      const score = document.querySelector('#score'), restart = document.querySelector('#restart');
      const count = c => {
        if (!c || c.hidden) return { lit: 0, warm: 0, pink: 0 };
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let lit = 0, warm = 0, pink = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) {
          lit++;
          if (d[i] > 210 && d[i + 1] > 170 && d[i + 2] < 160) warm++;
          if (d[i] > 160 && d[i + 1] < 130 && d[i + 2] > 90 && d[i + 2] < 165) pink++;
        }
        return { lit, warm, pink };
      };
      const letters = outcome.querySelector('canvas:last-of-type');
      return {
        hidden: end.hidden,
        won: end.classList.contains('won'),
        jawHidden: jaw.hidden,
        jawDisplay: getComputedStyle(jaw).display,
        celHidden: cel.hidden,
        celDisplay: getComputedStyle(cel).display,
        jawPx: count(jaw),
        celPx: count(cel),
        hasCrown: !!outcome.querySelector('.crown'),
        outcomeText: outcome.textContent.trim(),
        letterPx: count(letters),
        cause: document.querySelector('#cause').textContent,
        reachedSize: reached ? [reached.width, reached.height] : null,
        score: score.textContent,
        hasButtons: !!restart && !restart.hidden && !!document.querySelector('#end .back'),
      };
    });

    // 1. Trigger a real win (59 cm player eats the hammerhead).
    await page.run(() => {
      const { game } = window.one, { player: p, shark } = game;
      while (p.length < 59) p.eat(p.length - 1);
      game.elapsed = 42;
      p.x = 2576; p.y = 2000; p.heading = 0; p.deep = 20;
      Object.assign(shark, { x: 2595, y: 2000, h: 0, deep: 20 });
    });
    const win = await waitForEnd();
    assert.equal(win.hidden, false, 'win screen did not open');
    assert.equal(win.won, true, 'win screen missing .won class');
    assert.equal(win.jawHidden, true, 'shark jaws still shown on win');
    assert.equal(win.jawDisplay, 'none', 'shark jaws CSS display was not none on win');
    assert.equal(win.celHidden, false, 'win celebration canvas hidden on win');
    assert.notEqual(win.celDisplay, 'none', 'win celebration canvas CSS display was none on win');
    assert.ok(win.celPx.lit > 50 && win.celPx.warm > 20 && win.celPx.pink === 0, 'win backdrop lacks gold or shows gums');
    assert.equal(win.hasCrown, true, 'win screen missing crown');
    assert.notEqual(win.outcomeText, 'Gulp!', 'win screen still says Gulp!');
    assert.ok(win.letterPx.warm > 100, 'win lettering is not gold');
    assert.equal(win.cause, 'Ate the hammerhead');
    assert.deepEqual(win.reachedSize, [76, 37], 'win screen missing big goal picture');
    assert.match(win.score, /^\d+:\d{2}$/, 'win screen missing completion time');
    assert.equal(win.hasButtons, true, 'win screen missing buttons');

    // 2. Restart and trigger a real death (hammerhead eats 22 cm player).
    await page.run(() => {
      document.querySelector('#restart').click();
      const { game } = window.one, { player: p, shark } = game;
      game.elapsed = 12;
      p.x = 2600; p.y = 2000; p.heading = 0; p.deep = 20;
      Object.assign(shark, { x: 2655, y: 2000, h: Math.PI, deep: 20 });
    });
    const death = await waitForEnd();
    assert.equal(death.hidden, false, 'death screen did not open');
    assert.equal(death.won, false, 'death screen kept .won class');
    assert.equal(death.jawHidden, false, 'shark jaws missing on death');
    assert.notEqual(death.jawDisplay, 'none', 'shark jaws CSS display was none on death');
    assert.equal(death.celHidden, true, 'win canvas still shown on death');
    assert.equal(death.celDisplay, 'none', 'win canvas CSS display was not none on death');
    assert.ok(death.jawPx.lit > 1000 && death.jawPx.pink > 100, 'shark jaws not drawn on death');
    assert.equal(death.hasCrown, false, 'death screen should not show crown');
    assert.equal(death.outcomeText, 'Gulp!', 'death screen changed from Gulp!');
    assert.equal(death.letterPx.warm, 0, 'death Gulp! lettering should stay foam');
    assert.equal(death.cause, 'Caught by a hammerhead');
    assert.deepEqual(death.reachedSize, [76, 37], 'death screen missing big goal picture');
    assert.match(death.score, /^\d+ cm$/, 'death screen missing cm length');
    assert.equal(death.hasButtons, true, 'death screen missing buttons');
    assert.notEqual(win.outcomeText, death.outcomeText, 'win and death share outcome');

    // 3. Win under prefers-reduced-motion: reduce has no CSS animation and static celebration canvas.
    await page.say('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.run(() => {
      document.querySelector('#restart').click();
      const { game } = window.one, { player: p, shark } = game;
      while (p.length < 59) p.eat(p.length - 1);
      game.elapsed = 30;
      p.x = 2576; p.y = 2000; p.heading = 0; p.deep = 20;
      Object.assign(shark, { x: 2595, y: 2000, h: 0, deep: 20 });
    });
    const reduced = await page.run(async () => {
      for (let i = 0; i < 160 && document.querySelector('#end').hidden; i++) await new Promise(r => setTimeout(r, 25));
      const end = document.querySelector('#end'), cel = document.querySelector('#celebrate');
      const before = cel.toDataURL();
      await new Promise(r => setTimeout(r, 250));
      const after = cel.toDataURL();
      return {
        won: end.classList.contains('won'),
        endAnim: getComputedStyle(end).animationName,
        secAnim: getComputedStyle(end.querySelector('section')).animationName,
        crownAnim: getComputedStyle(end.querySelector('.crown')).animationName,
        secOpacity: getComputedStyle(end.querySelector('section')).opacity,
        still: before === after,
      };
    });
    assert.equal(reduced.won, true);
    assert.equal(reduced.endAnim, 'none', 'win veil animated under reduced motion');
    assert.equal(reduced.secAnim, 'none', 'win dialog animated under reduced motion');
    assert.equal(reduced.crownAnim, 'none', 'win crown animated under reduced motion');
    assert.equal(reduced.secOpacity, '1', 'win dialog hidden under reduced motion');
    assert.equal(reduced.still, true, 'win celebration canvas moved under reduced motion');
    assert.deepEqual(page.errors.filter(e => !/vite/i.test(e.split('\n')[0])), []);
    await page.close();
  } finally {
    await browser?.close();
    await vite.close();
  }
  console.log('Passed the picture by day and night, the player in it, warnings at night, both pages with and without WebGL2, and win vs death screens.');
}
