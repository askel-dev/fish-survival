import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { browserPath, openBrowser } from './browser.mjs';

/** Runs in the page. Plays the film in small, thirty pictures a second, and gives back how bright each part of each was, and how red. */
async function plays(w, h) {
  const load = name => import('/src/' + name + '.ts');
  const [{ Stage }, { MODELS }, { OVER, pictureAt }] = await Promise.all(['film-stage', 'film-sculpt', 'film-shots'].map(load));
  const canvas = document.createElement('canvas'), stage = new Stage(canvas), gl = canvas.getContext('webgl2'), px = new Uint8Array(w * h * 4), cells = 12 * 6, light = [], red = [];
  for (const [name, make] of Object.entries(MODELS)) stage.add(name, make());
  while (!stage.ready) await new Promise(r => setTimeout(r, 10));
  stage.fit(w, h);
  const linear = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4));
  for (let t = 0; t < OVER; t += 1 / 30) {
    stage.draw(pictureAt(t), t);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const l = new Array(cells).fill(0), r = new Array(cells).fill(0), n = w * h / cells;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, k = Math.floor(y * 6 / h) * 12 + Math.floor(x * 12 / w), a = linear[px[i]], b = linear[px[i + 1]], c = linear[px[i + 2]];
      l[k] += (.2126 * a + .7152 * b + .0722 * c) / n;
      if (a / (a + b + c + 1e-6) >= .8) r[k] += Math.max(0, a - b - c) / n;
    }
    light.push(l.map(v => +v.toFixed(3))); red.push(r.map(v => +v.toFixed(3)));
  }
  const error = gl.getError();
  stage.close();
  return { light, red, error };
}
/** Runs in the page. How loud the score is at times, and how long it is. */
async function hears(times) {
  const { SCORE } = await import('/src/sound.ts'), c = new OfflineAudioContext(1, 1, 44100), b = await c.decodeAudioData(await (await fetch('/sounds/' + SCORE)).arrayBuffer()), d = b.getChannelData(0);
  return { long: b.duration, loud: times.map(([from, to]) => { let sum = 0; const i = Math.round(from * 44100), n = Math.round((to - from) * 44100); for (let k = 0; k < n; k++) sum += d[i + k] ** 2; return Math.sqrt(sum / n); }) };
}
/** The most flashes in any one second over a quarter of the picture, as the web's guidelines count them: there and back by a tenth of full. */
function flashes(frames, step, dark) {
  const turns = frames[0].map((_, k) => {
    const at = []; let low = frames[0][k], high = low, way = 0;
    frames.forEach((f, i) => {
      const v = f[k];
      if (way <= 0) low = Math.min(low, v); if (way >= 0) high = Math.max(high, v);
      if (way <= 0 && v - low >= step && low < dark) { at.push(i); way = 1; high = v; } else if (way >= 0 && high - v >= step && v < dark) { at.push(i); way = -1; low = v; }
    });
    return at;
  });
  let most = 0, when = 0;
  for (let i = 0; i < frames.length; i++) {
    const each = turns.map(at => Math.floor(at.filter(a => a >= i && a < i + 30).length / 2)).sort((a, b) => b - a), n = each[Math.floor(each.length / 4)];
    if (n > most) { most = n; when = i / 30; }
  }
  return { most, when };
}

export async function testFilm(load) {
  const { FilmSkip } = await load('film'), { MODELS } = await load('film-sculpt'), { STRIDE } = await load('film-mesh'), { CUES, FACE, LENGTH, OVER, STILL, WAIT, humAt, pictureAt } = await load('film-shots'), { add, dot, facing, scale, sub, unit } = await load('film-space'), { FEELS } = await load('rumble');

  // Holding skips after a pause, and double-tapping the same button skips at once; two different buttons or two slow taps do not.
  const left = { id: 'left' }, right = { id: 'right' }, skip = new FilmSkip();
  skip.tick(.02, left, [left]);
  assert.ok(skip.held < 1, 'a single tap skipped');
  skip.tick(.15, null, []);
  assert.equal(skip.tick(.02, right, [right]), right);
  assert.ok(skip.held < 1, 'tapping two different buttons counted as a double-tap');
  skip.tick(.15, null, []);
  assert.equal(skip.tick(.02, left, [left]), left);
  assert.equal(skip.held, 1, 'double-tapping the same button did not skip at once');
  skip.reset();
  skip.tick(.02, left, [left]);
  skip.tick(.6, null, []);
  skip.tick(.02, left, [left]);
  assert.ok(skip.held < 1, 'two slow taps skipped');
  skip.reset();
  for (let i = 0; i < 40; i++) skip.tick(1 / 60, left, i ? [] : [left]);
  assert.equal(skip.held, 1, 'holding did not skip');
  skip.reset();
  skip.tick(.02, left, [left]);
  skip.tick(.1, left, [right]);
  assert.ok(skip.held < 1);
  assert.equal(skip.tick(.1, left, [right]), right);
  assert.equal(skip.held, 1, 'double-tapping while another player held did not skip');

  // Everything it needs is sculpted whole: no hole in the numbers, and no face without its corners.
  for (const [name, make] of Object.entries(MODELS)) {
    const { corners, faces } = make(), n = corners.length / STRIDE;
    assert.ok(n > 50 && Number.isInteger(n) && faces.length % 3 === 0, `${name} is not whole`);
    assert.ok(corners.every(Number.isFinite), `${name} has a corner nowhere`);
    assert.ok(faces.every(i => i < n), `${name} has a face without corners`);
  }

  // There is a picture for every moment, before, during and a little after, made of what there is.
  const sound = (v, t, path) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${path} is not a number at ${t.toFixed(2)}`);
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) sound(v[k], t, `${path}.${k}`);
  };
  for (let t = 0; t <= OVER + .5; t += 1 / 40) {
    const p = pictureAt(t);
    assert.ok(p.views.length, `nothing to see at ${t}`);
    sound(p, t, 'picture');
    for (const v of p.views) for (const b of v.bodies) assert.ok(b.model in MODELS, `no ${b.model}`);
  }
  assert.ok(LENGTH < OVER && FACE.shark < FACE.fish && FACE.fish < FACE.off && FACE.off <= LENGTH && STILL > FACE.fish && STILL < FACE.off, 'the names come when nobody is there');
  // Whoever watches always knows where the two are. The hammerhead is on the left and looks right, the fish is on the right and
  // looks back at it until it flees, and in the chase there is only ever less water between them. Left out is what is seen from
  // straight ahead or behind, and the one time that the camera goes round them.
  const seen = ({ from, to, roll = 0 }, p) => { const [right, , back] = facing(from, to, roll), d = sub(p, from), far = -dot(d, back); return far > .1 ? dot(d, right) / far : null; };
  const ends = (v, model) => { const b = v.bodies.find(b => b.model === model); if (!b) return null; const way = scale(unit(b.aim ?? [1, 0, 0]), (model === 'shark' ? 5 : 1) * (b.size ?? 1)); return { x: b.at[0] + way[0], nose: seen(v, add(b.at, way)), tail: seen(v, sub(b.at, way)) }; };
  let water = Infinity;
  for (let t = 4.95; t < 23.5; t += 1 / 40) for (const v of pictureAt(t + WAIT).views) {
    const shark = ends(v, 'shark'), fish = ends(v, 'fish'), when = `at ${(t + WAIT).toFixed(2)}`;
    if (t >= 14 && t < 16) { const now = fish.x - shark.x; assert.ok(now < water + .5, `the hammerhead falls back ${when}`); water = Math.min(water, now); }
    if (t >= 15 && t < 19.5) continue;
    if (shark?.nose != null && shark.tail != null) assert.ok(shark.nose > shark.tail - .05, `the hammerhead looks left ${when}`);
    if (fish?.nose != null && fish.tail != null) assert.ok((fish.nose - fish.tail) * (t >= 14 && t < 15 ? 1 : -1) > 0, `the fish looks the wrong way ${when}`);
    if (shark?.nose != null && fish?.nose != null) assert.ok(shark.nose < fish.nose, `the hammerhead has gone past the fish ${when}`);
  }
  CUES.forEach((c, i) => {
    assert.ok(c.at > 0 && c.at < LENGTH && (!i || c.at >= CUES[i - 1].at), 'what is felt is out of order');
    assert.ok(c.what in FEELS, `unknown film feel ${c.what}`);
  });
  // Audio-synced highlights: the three fry bites, the bonk, and sustained roar cutting dead at the silence beat.
  assert.deepEqual(CUES.filter(c => c.at >= 2.5 && c.at <= 3.5).map(c => [c.at, c.what]), [[2.5, 'eat'], [3, 'eat'], [3.5, 'eat']]);
  assert.ok(CUES.some(c => c.at === 18 + WAIT && c.what === 'bonk'), 'missing bonk cue');
  assert.equal(humAt(2.5), null, 'quiet reef should not hum');
  assert.ok((humAt(11.5 + WAIT)?.[0].low ?? 0) > .5, 'roar should rumble continuously');
  assert.equal(humAt(12.8 + WAIT), null, 'roar hum did not cut dead at silence');
  assert.ok((humAt(23.5 + WAIT)?.[0].low ?? 0) > .5, 'final charge should hum');

  if (!browserPath) { console.log('SKIPPED seeing the film: found no Chrome or Edge.'); return; }
  const blank = { name: 'blank', configureServer: s => { s.middlewares.use('/blank', (_, to) => { to.setHeader('Content-Type', 'text/html'); to.end('<!doctype html><title>Blank</title>'); }); } };
  const vite = await createServer({ configFile: false, plugins: [blank], logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache-film' });
  let browser;
  try {
    await vite.listen();
    const home = `http://127.0.0.1:${vite.httpServer.address().port}/`;
    browser = await openBrowser();
    await Promise.all([
      (async () => {
        const page = await browser.page(home + 'blank'), { light, red, error } = await page.run(plays, 132, 60);
        assert.deepEqual(page.errors, []);
        assert.equal(error, 0);
        const all = f => f.reduce((a, b) => a + b) / f.length, at = t => all(light[Math.round(t * 30)]);
        for (const t of [1, 3, 4.7, 5.5, ...[4.95, 6.8, 11.5, 13.2, 14.8, 16.8, 18.6, 20.6, 22.4, 23.3].map(t => t + WAIT)]) assert.ok(at(t) > .015, `it is dark at ${t}`);
        assert.ok(at(OVER - .05) < .01, 'it is still there when the jaws have shut');
        // Nobody should be made ill by it.
        for (const [what, frames, step, dark] of [['light', light, .1, .8], ['red', red, .1, Infinity]]) {
          const { most, when } = flashes(frames, step, dark);
          if (process.env.FLASHES) console.log(what, most, when);
          assert.ok(most <= 3, `${most} flashes of ${what} in the second from ${when.toFixed(2)}`);
        }
      })(),
      (async () => {
        // The score is as long as the film, and lies where the cuts are: loud as the jaws open, and dead quiet once they have shut.
        const page = await browser.page(home + 'blank'), { long, loud: [merry, roar, hush, faces] } = await page.run(hears, [[.5, 2], ...[[11.02, 12.7], [12.88, 13], [21, 21.3]].map(p => p.map(t => t + WAIT))]);
        assert.ok(long > LENGTH + .3 && long < OVER + .3, `the score is ${long} seconds long`);
        assert.ok(roar > merry * 2.5 && faces > merry * 2.5 && hush < merry * .25, 'the score does not go with the film');
      })(),
      (async () => {
        // In the game: past the title, two join, both are ready, it plays, and holding a key is enough to be rid of it.
        const page = await browser.page(home + 'index.html'), wait = ms => new Promise(r => setTimeout(r, ms));
        // A tab behind another one is given no frames, unless it is told that it is in front.
        await page.say('Emulation.setFocusEmulationEnabled', { enabled: true });
        const until = async (what, why) => { for (let i = 0; i < 200; i++) { if (await page.run(what)) return; await wait(100); } assert.fail(why); };
        const press = (code, type) => page.say('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: { Space: 32, ShiftRight: 16, KeyA: 65, KeyL: 76 }[code] });
        // Sculpting goes on meanwhile. On a slow machine it takes a while.
        await wait(4000);
        for (const code of ['Space', 'Space', 'Space', 'ShiftRight', 'KeyA', 'KeyL', 'Space', 'ShiftRight']) { await press(code, 'keyDown'); await wait(80); await press(code, 'keyUp'); await wait(350); }
        await until(() => !!document.querySelector('.film canvas'), 'the film does not come');
        await wait(900);
        await press('ShiftRight', 'keyDown'); await wait(120);
        assert.ok(await page.run(() => !!document.querySelector('.film .skip.on kbd[data-key=ShiftRight]')), 'the key that is held is not shown');
        await until(() => !document.querySelector('.film'), 'it can’t be skipped');
        await press('ShiftRight', 'keyUp');
        await until(() => !!document.querySelector('.round .token'), 'there is no match after it');
        // Vite's own script misses the live reloading, which a test has no use for.
        assert.deepEqual(page.errors.filter(e => !/vite/i.test(e.split('\n')[0])), []);
      })(),
      (async () => {
        // In the game: past the title, two join, both are ready, it plays, and double-tapping a player's button skips it at once.
        const page = await browser.page(home + 'index.html'), wait = ms => new Promise(r => setTimeout(r, ms));
        // A tab behind another one is given no frames, unless it is told that it is in front.
        await page.say('Emulation.setFocusEmulationEnabled', { enabled: true });
        const until = async (what, why) => { for (let i = 0; i < 200; i++) { if (await page.run(what)) return; await wait(100); } assert.fail(why); };
        const press = (code, type) => page.say('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: { Space: 32, ShiftRight: 16, KeyA: 65, KeyL: 76 }[code] });
        const tap = async code => { await press(code, 'keyDown'); await wait(60); await press(code, 'keyUp'); };
        await wait(4000);
        for (const code of ['Space', 'Space', 'Space', 'ShiftRight', 'KeyA', 'KeyL', 'Space', 'ShiftRight']) { await press(code, 'keyDown'); await wait(80); await press(code, 'keyUp'); await wait(350); }
        await until(() => !!document.querySelector('.film canvas'), 'the film does not come');
        await wait(900);
        await tap('Space');
        await wait(120);
        await tap('Space');
        await until(() => !document.querySelector('.film'), 'double-tapping did not skip the film');
        await until(() => !!document.querySelector('.round .token'), 'there is no match after double-tap skip');
        assert.deepEqual(page.errors.filter(e => !/vite/i.test(e.split('\n')[0])), []);
      })(),
    ]);
  } finally {
    await browser?.close();
    await vite.close();
  }
  console.log('Film: the cast is whole, there is a picture for every moment, the score lies on it, nothing flashes too often, and it can be skipped.');
}
