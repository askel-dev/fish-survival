import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { browserPath, openBrowser } from './browser.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
const KEYS = { Space: 32, Enter: 13, Escape: 27, KeyA: 65, KeyM: 77, KeyQ: 81, ArrowRight: 39, Tab: 9 };

/** The title before the joining screen: what presses it, what doesn't, and the ways back to it. */
export async function testTitle(load) {
  // Letters stand where the logo has them, and only the U has been bitten.
  const { BROAD, TALL, lettersOf } = await load('logo');
  for (const rows of [BROAD, TALL]) {
    const eaten = lettersOf(rows), whole = lettersOf(rows.map(r => ({ ...r, whole: true })));
    assert.equal(eaten.length, 12);
    assert.deepEqual(eaten.map((l, i) => JSON.stringify(l) !== JSON.stringify(whole[i])), [...Array(11).fill(false), true], 'the bite is not in the U');
  }

  if (!browserPath) { console.log('SKIPPED the title: found no Chrome or Edge.'); return; }
  const vite = await createServer({ configFile: false, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache-title' });
  let browser;
  try {
    await vite.listen();
    const home = `http://127.0.0.1:${vite.httpServer.address().port}/`;
    browser = await openBrowser();
    const open = async (path, calm = false) => {
      const page = await browser.page('about:blank', 'window.__sunk = 0; addEventListener("animationend", e => { if (e.animationName === "title-goes") __sunk++; });');
      // A tab behind another one is given no frames, unless it is told that it is in front.
      await page.say('Emulation.setFocusEmulationEnabled', { enabled: true });
      if (calm) await page.say('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await page.say('Page.navigate', { url: home + path });
      // In the middle of going to another page there is nothing to ask.
      const now = () => page.run(() => {
        const shown = s => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().width > 0; };
        return { path: location.pathname + location.hash, phase: window.two?.phase, button: shown('.title button'), sunk: __sunk, away: document.querySelector('#title')?.hidden, modes: shown('#modes button'), lobby: shown('.lobby'), players: document.querySelectorAll('.lobby .token').length };
      }).catch(() => ({}));
      const until = async (what, why) => { for (let i = 0; i < 200; i++) { if (await what(await now())) return; await wait(100); } assert.fail(why + ': ' + JSON.stringify(await now())); };
      const press = async code => {
        for (const type of ['keyDown', 'keyUp']) { await page.say('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: KEYS[code] }); await wait(80); }
        await wait(250);
      };
      const done = async () => { assert.deepEqual(page.errors.filter(e => !/vite/i.test(e.split('\n')[0])), []); await page.close(); };
      return { page, now, until, press, done };
    };
    const titled = s => s.phase === 'title' && !s.lobby && s.button, joining = s => s.phase === 'lobby' && s.lobby && s.away;

    const choosing = s => s.phase === 'modes' && s.modes && !s.lobby && s.away;

    await Promise.all([
      ...[false, true].map(async calm => {
        const { page, now, until, press, done } = await open('index.html', calm);
        await until(titled, 'the button never comes');
        for (const code of ['KeyM', 'Tab', 'Escape']) { await press(code); assert.equal((await now()).phase, 'title', `${code} presses the button`); }
        // Clicking outside the button does not start the game; only clicking the button does.
        await page.run(() => document.querySelector('#sea').click());
        await wait(250);
        assert.equal((await now()).phase, 'title', 'a click on the sea opens mode selection');
        await page.run(() => document.querySelector('.title button').click());
        await until(choosing, 'a click on the button does not open mode selection');
        assert.equal((await now()).players, 0, 'the click has joined somebody');
        assert.equal((await now()).sunk, calm ? 0 : 1, calm ? 'the button moves for whoever wants it still' : 'the button does not go down');
        const pictures = () => page.run(() => [...document.querySelectorAll('#modes button > canvas')].map(c => c.toDataURL()));
        const before = await pictures();
        assert.equal(before.length, 3);
        await wait(450);
        assert.deepEqual((await pictures()).map((pic, i) => pic !== before[i]), [!calm, !calm, !calm], 'the chases should respect reduced motion');
        await press('Escape');
        await until(titled, 'Escape does not go back to the title');
        // A player's own key opens it too, and has to be pressed again to join.
        await press('Space');
        await until(choosing, 'a key does not open mode selection');
        await press('Space');
        await until(joining, 'Couch VS did not open the lobby');
        assert.equal((await now()).players, 0, 'the key has joined its player');
        await press('Space');
        assert.equal((await now()).players, 1, 'the next press does not join');
        await press('KeyQ');
        assert.deepEqual([(await now()).phase, (await now()).players], ['lobby', 0], 'leaving goes all the way back');
        await press('KeyQ');
        await until(choosing, 'Back did not return to mode selection');
        await press('KeyQ');
        await until(titled, 'Back did not return to the title');
        // Clicking the sea still does not open mode selection after returning to the title; only the button does.
        await page.run(() => document.querySelector('#sea').click());
        await wait(250);
        assert.equal((await now()).phase, 'title', 'a click on the sea opens mode selection');
        await page.run(() => document.querySelector('.title button').click());
        await until(choosing, 'a click on the button does not open mode selection');
        await page.run(() => document.querySelector('#modes button:nth-child(2)').click());
        await until(joining, 'Couch VS click did not open the lobby');
        await page.run(() => document.querySelector('.lobby li button').click());
        await until(s => s.players === 1, 'click did not join');
        await page.run(() => document.querySelector('#menu-back').click());
        await until(s => joining(s) && !s.players, 'click did not leave');
        await page.run(() => document.querySelector('#menu-back').click());
        await until(choosing, 'click did not return to mode selection');
        await done();
      }),
      // A stick switches the highlighted picture and takes the confirm prompt with it.
      (async () => {
        const { page, until, done } = await open('index.html#modes');
        await until(choosing, 'missing mode selection');
        await page.run(() => {
          window.pad = { index: 0, id: 'Xbox', connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
          navigator.getGamepads = () => [pad];
        });
        await wait(300);
        await page.run(() => { pad.axes[0] = 1; });
        await until(() => page.run(() => !!document.querySelector('#modes button:nth-child(2).selected[aria-current=true] .confirm canvas')), 'no controller highlight');
        await page.run(() => { pad.axes[0] = 0; pad.buttons[0] = { pressed: true, value: 1 }; });
        await until(joining, 'controller did not choose Couch VS');
        await done();
      })(),
      // Someone in a hurry doesn't have to see the name land.
      (async () => {
        const { until, press, done } = await open('index.html');
        await until(s => s.phase === 'title', 'the game does not open with the title');
        await press('Enter');
        await until(choosing, 'it can’t be pressed before the button is there');
        await done();
      })(),
      // Back from the game for one there is no title in the way, but loading the page again starts from the start.
      (async () => {
        const { page, until, press, done } = await open('index.html', true);
        await until(titled, 'no title');
        await press('Enter');
        await until(choosing, 'no modes');
        await press('KeyA');
        await press('Enter');
        await until(s => s.path === '/one.html', 'no game for one');
        await wait(500);
        await page.run(() => document.querySelector('.back').click());
        await until(s => s.path === '/index.html' && choosing(s), 'the way back does not lead to mode selection');
        await page.say('Page.reload');
        await until(titled, 'loading again does not start with the title');
        await done();
      })(),
    ]);
  } finally {
    await browser?.close();
    await vite.close();
  }
  console.log('Title, mode selection, joining and returning from Solo passed.');
}
