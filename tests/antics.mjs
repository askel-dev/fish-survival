import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
import { browserPath, openBrowser } from './browser.mjs';

/** Pages as big as the title has them, in art pixels: a window like most, a low one, a large one, a square one and a phone. */
const PAGES = [[1440, 900, 3], [960, 540, 2], [1920, 1080, 4], [800, 800, 2], [420, 860, 2]].map(([w, h, u]) => [w / u, h / u]);
/** A page's button, about where title.ts puts it. */
const buttonOn = (w, h) => ({ x: Math.round(w / 2), y: Math.round(h * (w > h ? .815 : .8)), w: Math.min(134, w * .62) / 2, h: 13 });
/** Notes down every pixel it is given. */
const paper = (w, h, to) => new Proxy({ w, h, paint: s => { for (const stage of ['under', 'surface', 'over']) { to(stage); s[stage](paper(w, h, to)); } } }, { get: (o, k) => k in o ? o[k] : (...a) => to(k, a) });
/** Just enough of a canvas to cut out letters with: a pixel is filled if its middle is inside an odd number of rings. */
function pen() {
  let rings = [];
  const canvas = { width: 0, height: 0, getContext: () => ({
    canvas, beginPath() { rings = []; }, moveTo(x, y) { rings.push([[x, y]]); }, lineTo(x, y) { rings.at(-1).push([x, y]); }, closePath() {}, fill() {},
    getImageData(_x, _y, w, h) {
      const data = new Uint8Array(w * h * 4), edges = rings.flatMap(r => r.map((p, i) => [p, r[(i + 1) % r.length]]));
      for (let y = 0; y < h; y++) {
        const m = y + .5, cuts = edges.filter(([a, b]) => a[1] > m !== b[1] > m).map(([a, b]) => a[0] + (b[0] - a[0]) * (m - a[1]) / (b[1] - a[1])).sort((a, b) => a - b);
        for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.ceil(cuts[i] - .5); x + .5 < cuts[i + 1]; x++) data[(y * w + x) * 4 + 3] = 255;
      }
      return { data };
    },
  }) };
  return canvas;
}
const STAND = (side, u, w, h) => ({ side, x: w * u * (side === 'fish' ? .75 : .25), y: h * u * .5, wide: 220, high: 120, up: 0, off: 0 });

/** What the two on the title get up to, without a page: how they move, what they do and how often, and that they can be left at any time. */
export async function testAntics(load) {
  const had = globalThis.document;
  globalThis.document = { createElement: pen };
  try { await plays(load); } finally { if (had) globalThis.document = had; else delete globalThis.document; }
  await showsNothing();
}

/** Runs in the page. Counts the pixels of a sign over the water that change as an animal and its shadow go by behind it, and those of its colour. */
async function slivers() {
  const load = name => import('/src/' + name + '.ts');
  const [{ Screen }, { ink }, { envAt }, { drawHammerhead }] = await Promise.all(['screen', 'kit', 'light', 'cast'].map(load));
  // Three of the page's pixels to one of the picture: only there does it show that a thing lies between two of those.
  const FINE = 3, w = 260 * FINE, h = 160 * FINE, X = 1090, Y = 1190, canvas = document.createElement('canvas'), view = new Screen(canvas).fit(w, h, 1, FINE), gl = canvas.getContext('webgl2'), color = ink('#ff9d2a');
  // As large as the name, and like that in pieces that are each off the whole pixels by something else.
  const picture = at => {
    view.paint({
      x: X, y: Y, t: 3, env: envAt(12), glows: [], surface() {},
      under(v) { if (at === null) return; v.fishShade(X + at, Y + 80.4, 0, 64, 26, 40); v.fishShade(X + at + 9.7, Y + 60.2, .4, 40, 20, 12); drawHammerhead(v, { x: X + at, y: Y + 80.4, h: 0, beat: 1, bend: 0, deep: 5 }); },
      over(v) { for (let k = 0; k < 10; k++) for (let y = 0; y < 90; y++) for (let x = 0; x < 20; x++) v.foam(X + 30 + k * 20 + x, Y + 35 + y + k * .13 - .5, color); },
    });
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return new Uint32Array(px.buffer);
  };
  const still = picture(null), inside = [...still.keys()].filter(i => { const x = i % w / FINE, y = (h - 1 - Math.floor(i / w)) / FINE; return x > 32 && x < 228 && y > 38 && y < 122; });
  let changed = 0, behind = 0;
  for (let at = 10; at < 250; at += 7.3) { const now = picture(at); changed += inside.filter(i => now[i] !== still[i]).length; behind += now.filter((c, i) => c !== still[i]).length; }
  return { changed, behind, colours: new Set(inside.map(i => still[i])).size, error: gl.getError() };
}
/** Nothing of what swims behind the name shows on its letters. Only a real card can tell. `plugins` is for trying it on another shader. */
export async function showsNothing(plugins = []) {
  if (!browserPath) { console.log('SKIPPED what swims behind the name: found no Chrome or Edge.'); return; }
  const blank = { name: 'blank', configureServer: s => { s.middlewares.use('/blank', (_, to) => { to.setHeader('Content-Type', 'text/html'); to.end('<!doctype html><title>Blank</title>'); }); } };
  const vite = await createServer({ configFile: false, plugins: [blank, ...plugins], logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache-antics' });
  let browser;
  try {
    await vite.listen();
    browser = await openBrowser();
    const page = await browser.page(`http://127.0.0.1:${vite.httpServer.address().port}/blank`), seen = await page.run(slivers);
    assert.ok(seen.behind > 1000, 'nothing swims behind the sign');
    assert.deepEqual([seen.changed, seen.colours, seen.error], [0, 1, 0], 'what swims behind the letters shows on them');
  } finally { await browser?.close(); await vite.close(); }
}
async function plays(load) {
  const { Backdrop, rolled } = await load('backdrop'), { MAKES } = await load('swims'), { Dazed } = await load('dazed'), { DAZED } = await load('bonk');
  const show = ([w, h], titled = true) => { const b = new Backdrop(titled); b.fit(w, h); b.button = buttonOn(w, h); return b; };
  const tick = (b, dt, { stands = [], calm = false } = {}) => { b.tick(dt, stands, 3, false, calm); return b.cues.splice(0).map(c => c.what); };

  for (const page of PAGES) {
    const [w, h] = page, name = page.map(Math.round).join('x'), b = show(page), { antics: a } = b, dt = 1 / 60, bonks = [], acts = [], out = { fish: 0, shark: 0 }, since = { fish: [0, 0, 0], shark: [0, 0, 0] };
    let asks = Infinity, settled = Infinity, was = null, last = null, frames = 0;
    for (let t = 0; t < 170; t += dt) {
      const before = [a.at('fish'), a.at('shark')], held = !!a.wall, heard = tick(b, dt);
      if (heard.includes('bonk')) bonks.push(t);
      if (b.asks) asks = Math.min(asks, t);
      if (b.settled) settled = Math.min(settled, t);
      if (a.act !== was) { for (const who of ['fish', 'shark']) since[who][2] = t; if (a.act) { assert.ok(a.act !== last, `${a.act} twice running on ${name}`); acts.push(last = a.act); } was = a.act; }
      for (const [i, who] of ['fish', 'shark'].entries()) {
        const p = a.at(who), far = Math.hypot(p.x - before[i].x, p.y - before[i].y), turned = Math.abs(((p.h - before[i].h + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI);
        // They come into the picture from beyond its edge, where nobody sees them put there.
        const unseen = before[i].x > w + 20;
        assert.ok(unseen || far <= MAKES[who].top * dt * 1.02, `the ${who} jumps ${far.toFixed(1)} px at ${t.toFixed(2)} s on ${name}, in ${a.act}`);
        assert.ok(unseen || turned < 20 * dt, `the ${who} is turned round by ${turned.toFixed(2)} at ${t.toFixed(2)} s on ${name}, in ${a.act}`);
        if (t < settled) continue;
        if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) out[who]++;
        if (Math.hypot(p.x - since[who][0], p.y - since[who][1]) > 6 || held) since[who] = [p.x, p.y, t]; else assert.ok(t - since[who][2] < (a.act ? 5 : 2.2), `the ${who} is parked at ${t.toFixed(1)} s on ${name}, in ${a.act}`);
      }
      if (t >= settled) frames++;
    }
    assert.ok(asks <= 2, `the button comes after ${asks.toFixed(2)} s on ${name}`);
    assert.ok(bonks[0] > 1.3 && bonks[0] < 1.75, `the first bonk is at ${bonks[0]} s on ${name}`);
    assert.ok(settled > 5 && settled < 8.5, `the opening takes ${settled.toFixed(1)} s on ${name}`);
    assert.ok(bonks[1] - settled < 30, `the next bonk is ${(bonks[1] - settled).toFixed(1)} s later on ${name}`);
    assert.ok(Math.max(...bonks.slice(1).map((t, i) => t - bonks[i])) < 75, `too long without a bonk on ${name}: ${bonks.map(Math.round)}`);
    assert.deepEqual([...new Set(acts)].sort(), ['bonks', 'nibbles', 'opens', 'peeks', 'rounds', 'shows', 'snaps'], `acts on ${name}`);
    for (const who of ['fish', 'shark']) {
      assert.ok(out[who] / frames < .03, `the ${who} is out of the picture ${(out[who] / frames * 100).toFixed(0)}% of the time on ${name}`);
    }
    if (process.env.LOG) console.log(name, { asks, settled, bonks: bonks.map(t => +t.toFixed(1)), out, acts: acts.join(' ') });
  }

  // As fast as the frames come, it is the same show.
  { const runs = [30, 60, 120].map(fps => { const b = show(PAGES[0]), seen = []; for (let i = 1; i <= 40 * fps; i++) { tick(b, 1 / fps); if (i % (fps / 2) === 0) seen.push(...['fish', 'shark'].flatMap(who => { const { x, y, h } = b.antics.at(who); return [x, y, h]; })); } return seen; });
    for (const run of runs.slice(1)) assert.ok(run.every((n, i) => Math.abs(n - runs[0][i]) < 2.5), 'the show depends on the frame rate'); }

  // Whoever would rather have it still: all is there at once, and nobody charges, shakes or gets hurt.
  { const b = show(PAGES[0]), { antics: a } = b, heard = [], from = {};
    heard.push(...tick(b, 1 / 60, { calm: true }));
    assert.ok(b.asks && b.settled && a.bitten, 'calm has to wait');
    for (const who of ['fish', 'shark']) from[who] = a.at(who);
    for (let i = 0; i < 60 * 60; i++) { heard.push(...tick(b, 1 / 60, { calm: true })); b.point(100 + i % 60 * 9, 150); for (const who of ['fish', 'shark']) { const p = a.at(who); assert.ok(p.speed < 30 && Math.hypot(p.x - from[who].x, p.y - from[who].y) < 16, `the ${who} does not only drift`); } }
    assert.deepEqual(heard, []); }

  // A hand that comes slowly is watched, one that rushes at the fish gives it a fright, and one that keeps still is soon forgotten.
  for (const rushes of [false, true]) {
    const b = show(PAGES[0]), { antics: a } = b; let frights = 0, keen = 0;
    while (!b.settled) tick(b, 1 / 60);
    for (let i = 0; i < 60; i++) {
      const { x, y } = a.at('fish'), far = rushes ? 120 - i * 10 : 90;
      if (far > -40) b.point(x + far, y + (rushes ? 0 : Math.sin(i / 20) * 20));
      frights += tick(b, 1 / 60).filter(w => w === 'fright').length; keen = Math.max(keen, a.jaws);
    }
    assert.equal(frights > 0, rushes, rushes ? 'the fish does not mind a hand that rushes at it' : 'the fish is afraid of a hand that keeps away');
    assert.ok(keen > .08, 'the hammerhead has no eye for a hand');
  }

  // Somebody plays, whatever is going on, also with its face on the glass; and comes back.
  for (const page of [PAGES[0], PAGES[4]]) for (const at of [.1, .9, 1.4, 1.65, 1.9, 2.15, 2.6, 3.8, 5.5, 9, 14.6]) {
    const [w, h] = page, b = show(page), { antics: a } = b, dt = 1 / 60, stands = [STAND('hunter', 3, w, h), STAND('fish', 3, w, h)], when = `left at ${at} s on ${page.map(Math.round)}`;
    for (let t = 0; t < at; t += dt) tick(b, dt);
    b.go(true);
    const run = secs => { for (let t = 0; t < secs; t += dt) {
      const before = ['fish', 'shark'].map(who => a.at(who)); assert.ok(!tick(b, dt, { stands }).includes('bonk'), when);
      ['fish', 'shark'].forEach((who, i) => { const p = a.at(who); assert.ok(before[i].x > w + 20 || Math.hypot(p.x - before[i].x, p.y - before[i].y) <= MAKES[who].top * dt * 1.02, `the ${who} jumps, ${when}`); });
    } };
    run(2.6);
    assert.ok(!a.wall && a.dazed === -1 && !a.leaps && !a.jaws, `still at it: ${when}`);
    for (const [who, x] of [['hunter', .25], ['fish', .75]]) { const p = a.at(who === 'fish' ? 'fish' : 'shark'); assert.ok(Math.hypot(p.x - w * x, p.y - h / 2) < 16, `the ${who} is not in its place: ${when}`); }
    // The U stays eaten, and there is no second opening.
    b.go(false);
    assert.ok(a.bitten && b.settled && b.asks, `it opens again: ${when}`);
    run(1.2);
  }

  // Another window in the middle of anything.
  for (let at = .3; at < 34; at += 2.3) {
    const b = show(PAGES[0]);
    for (let t = 0; t < at; t += 1 / 60) tick(b, 1 / 60);
    b.fit(...PAGES[4]); b.button = buttonOn(...PAGES[4]);
    for (let i = 0; i < 600; i++) tick(b, 1 / 60);
    const [w, h] = PAGES[4];
    assert.ok(b.settled && b.antics.bitten, `the opening never ends in a window made smaller at ${at.toFixed(1)} s`);
    for (const who of ['fish', 'shark']) { const p = b.antics.at(who); assert.ok(p.x > -60 && p.x < w + 60 && p.y > -60 && p.y < h + 60, `the ${who} is lost in a window made smaller at ${at.toFixed(1)} s`); }
  }

  // A letter that rolls over keeps all its pixels, each on a spot of its own, and gets no holes.
  for (let lean = -.16; lean <= .16; lean += .02) {
    const on = new Set();
    for (let y = 0; y < 50; y++) for (let x = 0; x < 50; x++) on.add(rolled(x, y, { x: 25, y: 25 }, lean).join());
    assert.equal(on.size, 2500, 'pixels of a letter on top of each other');
    for (let y = 8; y < 42; y++) for (let x = 14; x < 36; x++) assert.ok(on.has([x, y].join()), 'a hole in a letter');
  }
  // All that is drawn over the water has ranks of its own to spare, also in the busiest frame.
  { const b = show(PAGES[0]), [w, h] = PAGES[0]; let most = 0;
    for (let i = 0; i < 60 * 8; i++) { tick(b, 1 / 60); if (i % 4) continue; let stage = '', n = 0, off = ''; b.draw(paper(w, h, (k, a) => { if (!a) { stage = k; return; } if (stage !== 'over' || k !== 'foam') return; const o = [a[0], a[1]].map(v => ((v - Math.round(v)) * 32).toFixed(0)).join(); if (o !== off) n++; off = o; }), { night: 0, dark: 0 }); most = Math.max(most, n); }
    assert.ok(most < 4500, `${most} ranks over the water, of 5536`); }

  // The face on the glass at the size it has in a match: pixel for pixel what it was before it could be any other.
  { const prints = {};
    for (const glass of [true, false]) for (const calm of [false, true]) {
      const wall = { x: 1150.4, y: 1120.2, nx: 1, ny: 0, h: Math.PI, glass, turn: 1 }, d = new Dazed(), print = createHash('sha256'), v = paper(480, 300, (k, a) => print.update(k + a.join() + ';'));
      d.hit(wall);
      for (let i = 0; i * .05 < DAZED; i++) { const age = i * .05, s = { x: wall.x + 46 - 3.3 * age, y: wall.y + .37, heading: Math.PI + age * .6, wall, dazed: age, jerk: i > 20 && i < 26 ? .8 : 0 }; d.tick(.05); d.left(v, calm); d.draw(v, s, age + 3, 0, calm); d.face(v, s); d.stars(v, s, age + 3, calm); }
      prints[`${glass ? 'glass' : 'reef'}${calm ? ', calm' : ''}`] = print.digest('hex').slice(0, 16);
    }
    if (process.env.LOG) console.log(prints);
    assert.deepEqual(prints, PRINTS, 'the bonk of a match looks different'); }
  console.log('Passed the antics on the title at ' + PAGES.length + ' sizes.');
}
/** Made with src/dazed.ts from before it had a size. */
const PRINTS = { glass: '03ac95093ac95f75', 'glass, calm': 'e2da854f0435f281', reef: '946da496cb62c808', 'reef, calm': '4d4c7072ec8331dc' };
