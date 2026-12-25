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

/** Runs in the page. Draws both players' animals in water that is stirred up, and again with foam laid over all of it, or thrown up over it. */
async function clears(hour) {
  const load = name => import('/src/' + name + '.ts');
  const [{ Screen }, { ink, lit }, { envAt }, { drawOrange, drawHammerhead, orangeFish }, { Gaze }] = await Promise.all(['screen', 'kit', 'light', 'cast', 'gaze'].map(load));
  const w = 220, h = 140, canvas = document.createElement('canvas'), view = new Screen(canvas).fit(w, h, 1, 1), gl = canvas.getContext('webgl2'), art = orangeFish(22), gaze = new Gaze(), foam = lit(ink('#ff00ff')), X = 1090, Y = 1120;
  const picture = (beasts, over, high, deep = 9, glows = [{ x: X + 70, y: Y + 70, r: 60, k: 1 }]) => {
    view.paint({
      x: X, y: Y, t: 3, env: envAt(hour), glows,
      under(v) { if (!beasts) return; const s = { x: X + 70, y: Y + 70, h: 0, beat: 1, bend: 0, deep, charge: .35 }; drawHammerhead(v, s); gaze.draw(v, s); drawOrange(v, { x: X + 160, y: Y + 70, heading: 0, deep: 5, phase: 0, bend: 0, effort: 0 }, art, deep > 40 ? deep : 5); },
      surface(v) { if (over) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v.foam(X + x, Y + y, foam, high); }, over() {},
    });
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return new Uint32Array(px.buffer);
  };
  // What foam leaves as it is, but for land and the like, where there is none anyway: that has to be them, nearly all of what they change.
  const sea = picture(false), foamy = picture(false, true), kept = (a, b) => [...a.keys()].filter(k => a[k] === b[k] && sea[k] !== foamy[k]), beasts = picture(true), shown = kept(beasts, picture(true, true)), calm = picture(true, false, false, 9, []);
  // The line round the one a player steers is pale on the side away from the light too, where any other's is dark, and by day as well.
  const alone = charge => { view.paint({ x: X, y: Y, t: 3, env: envAt(hour), glows: [], under(v) { drawHammerhead(v, { x: X + 70, y: Y + 70, h: 0, beat: 1, bend: 0, deep: 9, charge }); }, surface() {}, over() {} }); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return new Uint32Array(px.buffer); };
  const wild = alone(), steered = alone(0), light = c => (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11, line = [...wild.keys()].filter(k => wild[k] !== steered[k] && light(wild[k]) < 100);
  return {
    line: line.length, pale: line.filter(k => light(steered[k]) > light(wild[k]) + 40).length,
    shown: shown.length, changed: beasts.filter((c, k) => c !== sea[k]).length, stirred: shown.filter(k => calm[k] !== beasts[k]).length,
    high: kept(beasts, picture(true, true, true)).length, low: kept(picture(true, false, false, 90), picture(true, true, false, 90)).length, error: gl.getError(),
  };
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
    // Both choices appear on the first frame of aiming. Cancelling teaches just that player and device.
    const hints = await browser.page(home + 'blank');
    const keys = await hints.run(async () => {
      await import('/src/hud.css');
      const { RoundUi } = await import('/src/round.ts');
      document.documentElement.style.setProperty('--u', '2px');
      await document.fonts.load('20px "Nibblet Line"');
      const ui = new RoundUi(document.body), seen = [], faces = [];
      ui.fit({ at: (x, y) => [x * 2, y * 2], scale: 2, u: 2, w: 960, h: 540 });
      const fish = { x: 300, y: 120, heading: 0, length: 22, air: 4, most: 4 };
      const hunter = { x: 45, y: 225, heading: 0, length: 58, air: 1, most: 0 };
      const now = { fish, hunter, sighted: true, jaws: 0, left: 60, eaten: 0 };
      for (const [kind, brand] of [['left', 'xbox'], ['right', 'xbox'], ['pad', 'xbox'], ['pad', 'playstation'], ['pad', 'nintendo']]) {
        const aiming = { n: 1, kind, brand };
        ui.clear(); ui.tick(0, now); ui.meet({ n: 2, kind: 'right', brand }, aiming); ui.go();
        const cancel = document.querySelector('.cancel'), go = document.querySelector('.hunter .go');
        for (const heading of [0, -Math.PI / 2]) {
          hunter.heading = heading;
          ui.tick(1 / 60, { ...now, aiming });
          const a = cancel.getBoundingClientRect(), b = go.getBoundingClientRect();
          const face = [...go.querySelectorAll('.shoulder, canvas')].filter(e => e.getBoundingClientRect().width).map(e => e.ariaLabel).join();
          if (kind === 'pad') faces.push(face);
          if (kind === 'pad' && brand !== 'nintendo') {
            // Squeezed, it is the trigger, and fills up. It doesn't lie over the other key either.
            ui.tick(1 / 60, { ...now, aiming, pull: .5 });
            const pull = go.querySelector('.shoulder'), c = pull.getBoundingClientRect();
            if (!c.width || go.querySelector('.press canvas').getBoundingClientRect().width || !getComputedStyle(pull).backgroundSize.includes('50%')) throw Error('the trigger does not fill');
            if (!(a.right <= c.left || a.bottom <= c.top) || c.bottom > 540) throw Error('the trigger overlaps or clips');
          }
          if (!a.width || a.left < 0 || a.bottom > 540 || !(a.right <= b.left || a.bottom <= b.top)) throw Error('aim prompts overlap or clip: ' + JSON.stringify({ kind, brand, heading, a, b }));
        }
        seen.push(cancel.querySelector('kbd')?.dataset.key ?? cancel.textContent);
        ui.cancelled(); ui.tick(1 / 60, now); ui.tick(1 / 60, { ...now, aiming });
        if (!cancel.hidden) throw Error('showed a learned cancel key');
      }
      // The fish's dashes are strokes behind its tail, one for each it has left, with water between them, and never wider than its fins.
      for (const air of [4, 3, 1]) {
        ui.clear(); ui.tick(0, now); ui.meet({ n: 2, kind: 'right', brand: 'xbox' }, { n: 1, kind: 'left', brand: 'xbox' }); ui.go();
        const at = { ...now, fish: { ...fish, air } }, dots = new Map();
        for (let i = 0; i < 40; i++) ui.tick(1 / 60, at);
        ui.over({ under() {}, over: (x, y, c) => { if (Math.hypot(x - fish.x, y - fish.y) < 60) dots.set(Math.round(x) + ',' + Math.round(y), c); } });
        const inks = [...dots.values()], most = c => inks.filter(i => i === c).length, mine = [...new Set(inks)].filter(c => (c & 255) > 200).sort((a, b) => most(b) - most(a))[0];
        const row = Array.from({ length: 60 }, (_, i) => dots.get(`${fish.x - 60 + i},${fish.y}`) === mine), strokes = row.filter((on, i) => on && !row[i - 1]).length;
        const wide = Math.max(...[...dots.keys()].map(k => Math.abs(+k.split(',')[1] - fish.y)));
        if (strokes !== air || wide > 7) throw Error(`${strokes} strokes for ${air} dashes, ${wide} to either side`);
      }
      // Aiming with a button, that is what is shown: it is let go of, and a trigger is squeezed.
      if (new Set(faces.slice(0, 2)).size !== 1 || faces[0] !== 'A,Bite the orange fish' || faces[2] !== 'Cross,Bite the orange fish') throw Error('aims with ' + faces);
      // Only a human needs to move to start a turn, and only their controls should be shown.
      const human = { n: 1, kind: 'left', brand: 'xbox' }, bot = { n: 2, kind: 'bot' };
      for (const first of [true, false]) {
        ui.clear(); ui.tick(0, now); ui.meet(first ? human : bot, first ? bot : human);
        if (ui.allMet) throw Error('started before the human moved');
        ui.answered(first ? 'fish' : 'hunter');
        if (!ui.allMet) throw Error('waiting for the bot to move');
        ui.go(); ui.tick(1 / 60, { ...now, aiming: first ? bot : undefined });
        if (document.querySelector('.cancel:not([hidden]), .ring [data-key="ShiftRight"]')) throw Error('asked for bot controls');
      }
      ui.result([5, 8], [0, 1], [human, bot]);
      if (document.querySelector('.result [data-key="ShiftRight"], .result [data-key="KeyU"]')) throw Error('asked the bot for a rematch');
      ui.tick(9, now);
      ui.vote(1, 'again');
      if (ui.agreed !== 'again') throw Error('waiting for the bot to vote');
      ui.clear(); ui.tick(0, now);
      const cues = [], friend = { n: 2, kind: 'right', brand: 'xbox' }, heard = kind => cues.filter(c => c.kind === kind);
      const wins = () => [...document.querySelectorAll('.score .numeral')].map(n => n.ariaLabel).join(), leads = () => document.querySelector('.board > .crown').ariaLabel;
      ui.oncue = c => cues.push(c);
      // The board opens on the score as it was, and nobody is asked before the point is in. Somebody in a hurry gets all of it at once.
      ui.result([34, 27], [2, 1], [human, friend], { who: 0, n: 1, ended: 1 });
      if (wins() !== 'P1 wins: 1,P2 wins: 1' || leads() !== 'Nobody leads') throw Error('gave the result away: ' + wins() + leads());
      ui.vote(1, 'again');
      if (ui.voting || ui.agreed) throw Error('asked before the point was in');
      ui.hurry();
      if (!ui.voting || wins() !== 'P1 wins: 2,P2 wins: 1' || leads() !== 'P1 leads' || heard('point').length !== 1) throw Error('hurried past the result: ' + wins() + leads());
      // Towards the other is a ram, once for each push. Whoever leads hits harder, and both at once meet in the middle.
      const push = (n, x, y = 0) => { ui.push(n, 0, 0); ui.push(n, x, y); }, rest = () => { for (let i = 0; i < 60; i++) ui.tick(1 / 60, now); };
      push(1, 1); ui.push(1, 1, 0); rest(); push(2, -1); rest();
      const [one, two] = heard('shove');
      if (heard('shove').length !== 2 || one.who !== 0 || two.who !== 1 || one.hard <= two.hard) throw Error('shoves: ' + JSON.stringify(heard('shove')));
      push(1, 1); push(2, -1); rest();
      if (heard('shove').length !== 2 || heard('clash').length !== 1) throw Error('did not meet in the middle');
      push(2, 0, -1); rest();
      if (heard('hop').length !== 1) throw Error('did not hop');
      const press = key => document.querySelector('.votes [data-key="' + key + '"]').closest('button').click();
      if (ui.agreed) throw Error('kept the last vote');
      press('Space');
      if (ui.agreed) throw Error('one vote started a rematch');
      press('KeyU');
      if (ui.agreed || document.querySelectorAll('.votes [aria-pressed=true]').length !== 2) throw Error('split vote');
      press('KeyQ');
      if (ui.agreed !== 'back') throw Error('could not switch to lobby');
      press('KeyQ');
      if (ui.agreed) throw Error('could not withdraw a vote');
      press('Space'); press('ShiftRight');
      if (ui.agreed !== 'again') throw Error('did not agree on rematch');
      // Both see that they agree, and from then on it stands.
      ui.tick(1 / 60, now);
      if (ui.decided) throw Error('left before they saw it');
      ui.vote(1, 'back'); rest();
      if (ui.decided !== 'again') throw Error('changed their mind too late');
      // Level, nobody has the crown. Three on end burn, until the other wins.
      ui.clear(); ui.tick(0, now);
      if (ui.decided || ui.voting) throw Error('kept the last answer');
      ui.result([3, 5], [3, 3], [human, friend], { who: 1, n: 1, ended: 3 });
      if (leads() !== 'P1 leads' || document.querySelectorAll('.fire:not([hidden])').length !== 1) throw Error('no fire to put out');
      ui.hurry();
      if (leads() !== 'Nobody leads' || heard('doused').length !== 1) throw Error('the crown or the fire stayed');
      ui.clear(); ui.tick(0, now);
      ui.result([4, 4], [3, 3], [human, friend], { who: 1, n: 1, ended: 3 });
      ui.tick(9, now);
      if (wins() !== 'P1 wins: 3,P2 wins: 3' || document.querySelector('.fire:not([hidden])')) throw Error('a draw changed the score');
      ui.oncue = () => {};
      // Pause menu with a PlayStation controller: Circle is on Resume (not Leave), and stick/Cross navigates and selects.
      const picked = [], ps = { n: 1, kind: 'pad', brand: 'playstation' };
      ui.onpick = what => picked.push(what);
      ui.pause({ fish: ps, hunter: bot });
      const labels = sel => [...document.querySelectorAll(sel)].map(e => e.ariaLabel);
      if (!labels('.paused .on canvas').includes('Circle')) throw Error('resume missing Circle prompt: ' + labels('.paused .on canvas'));
      if (labels('.paused .back canvas').includes('Circle')) throw Error('leave still shows Circle prompt');
      if (!document.querySelector('.paused .on.selected .confirm canvas[aria-label="Cross"]')) throw Error('resume not selected with Cross confirm');
      ui.movePause(-1);
      if (!document.querySelector('.paused .on.selected')) throw Error('left wrapped off resume');
      ui.movePause(1);
      if (!document.querySelector('.paused .feel.selected .confirm canvas[aria-label="Cross"]')) throw Error('did not move to vibration');
      ui.choosePause();
      ui.movePause(1); ui.movePause(1);
      if (!document.querySelector('.paused .back.selected .confirm canvas[aria-label="Cross"]')) throw Error('did not clamp at leave');
      ui.choosePause();
      if (picked.join() !== 'feel,back') throw Error('wrong pause picks: ' + picked.join());
      ui.resume();
      ui.onpick = () => {};
      return seen;
    });
    assert.deepEqual(keys, ['KeyQ', 'KeyU', 'LT', 'L2', 'ZL']);
    await hints.close();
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
      ...[13, 22].map(async hour => {
        const page = await browser.page(home + 'blank'), { line, pale, shown, changed, stirred, high, low, error } = await page.run(clears, hour);
        assert.ok(line > 60 && pale > line * .95, `the line round the hammerhead: ${pale} of ${line} paler`);
        assert.deepEqual(page.errors, []);
        assert.equal(error, 0);
        // After dark they light up what is round them, so more than them changes.
        assert.ok(shown > 1000 && (hour === 22 || shown > changed * .85), `at ${hour} foam lies over the players’ animals: ${shown} pixels show of ${changed}`);
        assert.equal(stirred, 0, `at ${hour} stirred water shines over them`);
        assert.equal(high, 0, `at ${hour} what is thrown up goes under them`);
        assert.equal(low, 0, `at ${hour} foam gives way to what is deep down`);
      }),
      ...['index.html', 'one.html', 'bench.html'].flatMap(name => [['', false], [NO_CARD, true], [NO_SHADERS, true]].map(async ([first, unfit]) => {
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

    // 3b. Solo pause menu: Circle closes the pause menu instead of leaving, and stick + Cross navigates to leave.
    const soloPause = await page.run(async () => {
      document.querySelector('#restart').click();
      const { game } = window.one;
      game.elapsed = 10;
      let state = null;
      const mkPad = (axes = [0, 0], down = []) => ({
        connected: true, mapping: 'standard', index: 0, id: 'DualSense Wireless Controller',
        axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
      });
      navigator.getGamepads = () => (state ? [state] : []);
      const step = async (axes = [0, 0], down = []) => {
        state = mkPad(axes, down);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      };
      await step();
      await step([0, 0], [9]); // Start -> pause
      await step();
      const pausedEl = document.querySelector('#paused');
      const opened = !pausedEl.hidden;
      const resumeHasCircle = !!document.querySelector('#resume [data-prompt="east"] canvas[aria-label="Circle"]');
      const backHasCircle = !!document.querySelector('#paused .back [data-prompt="east"]');
      const selectedStart = document.querySelector('#paused .picks .selected')?.id;
      await step([0, 0], [1]); // Circle -> closes pause menu
      await step();
      const closedByCircle = pausedEl.hidden;
      // Pause again, move right twice to Leave, press Circle -> still closes instead of leaving.
      await step([0, 0], [9]); await step();
      await step([1, 0]); await step();
      const midSelected = document.querySelector('#paused .picks .selected')?.id;
      await step([1, 0]); await step();
      const endSelected = document.querySelector('#paused .picks .selected')?.className;
      await step([0, 0], [1]); await step();
      const closedFromBackByCircle = pausedEl.hidden;
      // Pause again, move to Leave, intercept click to verify Cross activates Leave.
      let leftByCross = false;
      document.querySelector('#paused .back').onclick = () => { leftByCross = true; };
      await step([0, 0], [9]); await step();
      await step([1, 0]); await step();
      await step([1, 0]); await step();
      await step([0, 0], [0]); await step();
      navigator.getGamepads = () => [];
      return { opened, resumeHasCircle, backHasCircle, selectedStart, closedByCircle, midSelected, endSelected, closedFromBackByCircle, leftByCross };
    });
    assert.deepEqual(soloPause, {
      opened: true, resumeHasCircle: true, backHasCircle: false, selectedStart: 'resume',
      closedByCircle: true, midSelected: 'feel', endSelected: 'back selected',
      closedFromBackByCircle: true, leftByCross: true,
    }, 'solo pause Circle / stick navigation failed: ' + JSON.stringify(soloPause));
    await page.close();

    // 3c. Couch VS pause menu: Circle closes pause menu instead of leaving; stick + Cross leaves.
    const twoPage = await browser.page(home + 'index.html#join');
    const couchPause = await twoPage.run(async () => {
      let state = null;
      const mkPad = (axes = [0, 0], down = []) => ({
        connected: true, mapping: 'standard', index: 0, id: 'DualSense Wireless Controller',
        axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
      });
      navigator.getGamepads = () => (state ? [state] : []);
      const step = async (axes = [0, 0], down = []) => {
        state = mkPad(axes, down);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      };
      // Join with PlayStation controller, pick fish (right), summon bot (up), tune tier with up/down/click, then Cross to start.
      await step();
      await step([0, 0], [0]); await step(); // join
      await step([1, 0]); await step(); // pick right side (fish)
      await step([0, -1]); await step(); // up -> summon bot (default level 2)
      const opp = () => document.querySelector('.opponent.bot');
      const botLabel = () => opp()?.querySelector('.holds canvas')?.ariaLabel;
      const lvl = () => opp()?.dataset.level;
      if (!opp() || lvl() !== '2' || botLabel() !== 'Nimble bot') throw Error('bot summon UI wrong: ' + JSON.stringify({ has: !!opp(), lvl: lvl(), label: botLabel() }));
      await step([0, -1]); await step(); // up -> level 3
      const lvl3 = { lvl: lvl(), label: botLabel() };
      await step([0, 1]); await step(); // down -> level 2
      await step([0, 1]); await step(); // down -> level 1
      const lvl1 = { lvl: lvl(), label: botLabel() };
      opp().querySelector('.holds button')?.click(); await step(); // click -> cycle 1 -> 2
      const cycled = { lvl: lvl(), label: botLabel() };
      await step([0, -1]); await step(); await step([0, -1]); await step(); // up twice -> past the strongest, round to level 1
      const round = { lvl: lvl(), label: botLabel() };
      await step([0, -1]); await step(); // up -> level 2
      if (lvl3.lvl !== '3' || lvl3.label !== 'Cunning bot' || lvl1.lvl !== '1' || lvl1.label !== 'Breezy bot' || cycled.lvl !== '2' || cycled.label !== 'Nimble bot' || round.lvl !== '1' || round.label !== 'Breezy bot') {
        throw Error('bot tier UI wrong: ' + JSON.stringify({ lvl3, lvl1, cycled, round }));
      }
      // Clicking the Back/Undo button while a bot is summoned must dismiss the bot and announce it.
      document.querySelector('#menu-back')?.click(); await step();
      if (opp() || document.querySelector('.lobby .unseen')?.textContent !== 'Bot left') {
        throw Error('menu-back failed to dismiss bot: ' + JSON.stringify({ hasBot: !!opp(), news: document.querySelector('.lobby .unseen')?.textContent }));
      }
      // Mid-roll detach must not leak the outgoing robot canvas when the reel re-attaches.
      await step([0, -1]); await step(); // re-summon (level 2)
      await step([0, -1]); await step(); // roll 2 -> 3
      await step([-1, 0]); await step(); // leave to center immediately (detaches reel mid-roll)
      await step([1, 0]); await step(); // return to right side (re-attaches reel)
      const canvases = document.querySelectorAll('.opponent .window canvas').length;
      if (canvases !== 1) throw Error(`leaked outgoing robot canvas after mid-roll detach (${canvases})`);
      await step([0, -1]); await step(); // re-summon bot (level 3)
      await step([0, 1]); await step(); // back to level 2
      await step([0, 0], [0]); await step(); // Cross -> ready and start vs bot
      // Wait for match. The film takes no button that was down as it opened, so press a little later, and again if need be.
      let films = 0;
      for (const end = performance.now() + 25e3; performance.now() < end && !['meet', 'play'].includes(window.two.phase);) {
        if (window.two.phase === 'film' && films++ % 12 === 6) await step([0, 0], [1]);
        await step();
      }
      await step(); // Neutral frame after match opens so settle() clears stale state.
      const inMatch = ['meet', 'play'].includes(window.two.phase);
      await step([0, 0], [9]); await step(); // Options -> pause
      const opened = window.two.paused;
      await step([0, 0], [1]); await step(); // Circle -> must close pause, NOT leave!
      const resumedByCircle = !window.two.paused && ['meet', 'play'].includes(window.two.phase);
      // Pause again, move right twice to Leave, press Circle -> still closes instead of leaving!
      await step([0, 0], [9]); await step();
      const reopened = window.two.paused;
      await step([1, 0]); await step();
      await step([1, 0]); await step();
      await step([0, 0], [1]); await step();
      const closedFromBackByCircle = !window.two.paused && ['meet', 'play'].includes(window.two.phase);
      // Pause again, move right twice to Leave, press Cross -> leaves back to lobby.
      await step([0, 0], [9]); await step();
      await step([1, 0]); await step();
      await step([1, 0]); await step();
      await step([0, 0], [0]); await step();
      for (let i = 0; i < 120 && window.two.phase !== 'lobby'; i++) await step();
      const leftByCross = window.two.phase === 'lobby';
      navigator.getGamepads = () => [];
      return { inMatch, opened, resumedByCircle, reopened, closedFromBackByCircle, leftByCross };
    });
    assert.deepEqual(couchPause, {
      inMatch: true, opened: true, resumedByCircle: true, reopened: true, closedFromBackByCircle: true, leftByCross: true,
    }, 'couch VS pause Circle / stick navigation failed: ' + JSON.stringify(couchPause));
    assert.deepEqual(twoPage.errors.filter(e => !/vite/i.test(e.split('\n')[0])), []);
    await twoPage.close();

    // 4. Benchmark page completes automatically, shows average FPS, and restarts on Again.
    const bench = await browser.page(home + 'bench.html');
    const ran = await bench.run(async () => {
      const progress = document.querySelector('#progress');
      const result = document.querySelector('#result');
      const fpsEl = document.querySelector('#fps');
      const again = document.querySelector('#again');
      const news = document.querySelector('#news');
      for (let i = 0; i < 400 && result.hidden; i++) await new Promise(r => setTimeout(r, 50));
      const shown = !result.hidden, progressHidden = progress.hidden;
      const text = fpsEl.textContent.trim(), focused = document.activeElement === again, status = news.textContent.trim();
      again.click();
      await new Promise(r => setTimeout(r, 50));
      return { shown, progressHidden, text, focused, status, restarted: result.hidden && !progress.hidden };
    });
    assert.equal(ran.shown, true, 'benchmark did not finish');
    assert.equal(ran.progressHidden, true, 'progress bar still shown after benchmark');
    assert.match(ran.text, /^\d+(\.\d)?$/, `unexpected FPS readout: ${ran.text}`);
    assert.ok(Number(ran.text) > 0, `FPS readout not positive: ${ran.text}`);
    assert.equal(ran.focused, true, 'Again button not focused after benchmark');
    assert.ok(ran.status.includes(ran.text), `status announcement missing FPS: ${ran.status}`);
    assert.equal(ran.restarted, true, 'Again did not restart benchmark');
    assert.deepEqual(bench.errors.filter(e => !/vite/i.test(e.split('\n')[0])), []);
    await bench.close();
  } finally {
    await browser?.close();
    await vite.close();
  }
  console.log('Passed the picture by day and night, the player in it, warnings at night, both pages with and without WebGL2, and win vs death screens.');
}
