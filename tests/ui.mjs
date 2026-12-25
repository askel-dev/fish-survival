import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export async function testUi(load) {
  const { Breath } = await load('breath');
  const { Player, DASH_COST, START_LENGTH } = await load('player');
  const { mouth } = await load('jaw');
  const { species } = await load('species');
  const { goalPixels, GOAL_SIZE, markPixels, MARK_SIZE, bestRun, record } = await load('goal');
  const { celebrationPixels, clearBox } = await load('win');
  const { P } = await load('palette');
  const { SHARK_LENGTH } = await load('shark');

  // Stamina shows before the first stroke and while it is short, and goes once it is full again.
  const breath = new Breath(), p = new Player();
  const wait = (seconds, waiting = false) => { for (let i = 0; i < seconds * 60; i++) breath.tick(1 / 60, p, waiting); };
  wait(5, true); assert.ok(breath.shown, 'no bubbles before the start');
  wait(3); assert.ok(!breath.shown, 'bubbles stayed with nothing to tell');
  p.stamina = 100 - DASH_COST; wait(5); assert.ok(breath.shown, 'no bubbles while stamina is short');
  p.stamina = 100; wait(.5); assert.ok(breath.shown); wait(2); assert.ok(!breath.shown);

  // At rest the jaw leaves room for the news between its teeth, on a phone either way up and on a wide screen.
  for (const [w, h] of [[440, 248], [234, 507], [507, 234], [190, 340], [340, 190], [620, 180], [330, 330]]) {
    const { lip, tooth } = mouth(w, h), room = 2 * (Math.min(lip(w / 2 - 74, 1), lip(w / 2 + 74, 1)) - tooth * .5);
    assert.ok(room >= 118, `${Math.round(room)} of the 118 pixels the end screen needs on ${w}x${h}`);
    for (const x of [0, w / 2, w]) {
      assert.ok(lip(x, 0) <= tooth * .5, 'did not shut');
      assert.ok(lip(x, 2) >= h / 2, 'showed before the bite');
    }
  }

  // Every letter on the page is in Nibblet Line, which has no accents, dashes or square brackets.
  const { glyphs } = JSON.parse(readFileSync('fonts/nibblet-line/glyphs.json', 'utf8'));
  const page = ['index.html', 'one.html', 'bench.html'].map(f => readFileSync(f, 'utf8').replace(/^[^]*<body[^>]*>/, '').replace(/<script[^]*?<\/script>|<[^>]*>/g, ' ')).join('');
  const names = species.map(s => s.genome.variant ?? '').join(' ').replaceAll('-', ' ');
  const missing = new Set([...page + names + '0123456789:+'].filter(c => c.trim() && !glyphs[c]));
  assert.deepEqual([...missing], [], 'letters the font lacks');

  // Goal picture: foam outline up to 58 cm, gold outline from 59 cm, gold fill on win, dashed best line, unclipped fins.
  const [gw, gh] = GOAL_SIZE;
  const pxStart = goalPixels(START_LENGTH, 0);
  const pxBest = goalPixels(START_LENGTH, 40);
  const px58 = goalPixels(SHARK_LENGTH, 40);
  const px59 = goalPixels(SHARK_LENGTH + 1, 40);
  const pxWon = goalPixels(60, 40, true);
  assert.ok(pxStart.includes(P.foam[1]) && !pxStart.includes(P.gold[4]), 'outline should be foam at start');
  assert.ok(px58.includes(P.foam[1]) && !px58.includes(P.gold[4]), 'outline should still be foam at 58 cm');
  assert.ok(px59.includes(P.gold[4]), 'outline should turn gold at 59 cm');
  assert.ok(pxWon.includes(P.gold[4]) && pxWon.includes(P.gold[2]), 'won picture should be filled with gold');
  for (let x = 0; x < gw; x++) {
    assert.notEqual(pxStart[x], P.sea[8], 'shark fin clipped at top edge');
    assert.notEqual(pxStart[(gh - 1) * gw + x], P.sea[8], 'shark fin clipped at bottom edge');
  }
  const col = 14 + 40;
  let dashes = 0, dashesAtStart = 0;
  for (let y = 2; y < gh - 2; y++) {
    if (pxBest[y * gw + col] === P.foam[2]) dashes++;
    if (pxStart[y * gw + col] === P.foam[2]) dashesAtStart++;
  }
  assert.ok(dashes > 8 && dashesAtStart === 0, 'best-length dashed line missing');

  // The small one in the corner fills as the fish grows, marks the best run until that is passed, and is all gold from 59 cm.
  const count = (length, best, c) => { const at = markPixels(length, best); let n = 0; for (let y = 0; y < MARK_SIZE[1]; y++) for (let x = 0; x < MARK_SIZE[0]; x++) if (at(x, y) === c) n++; return n; };
  assert.ok(count(START_LENGTH, 0, P.sea[4]) > count(40, 0, P.sea[4]) && count(40, 0, P.sea[4]) > count(56, 0, P.sea[4]), 'the mark should fill');
  assert.ok(count(30, 47, P.foam[2]) > 0 && !count(30, 0, P.foam[2]) && !count(48, 47, P.foam[2]), 'the best run is marked only while it is ahead');
  assert.ok(!count(SHARK_LENGTH, 0, P.gold[4]) && count(SHARK_LENGTH + 1, 0, P.gold[4]) > 100 && !count(SHARK_LENGTH + 1, 0, P.sea[4]), 'gold from 59 cm');

  // Best run saved in localStorage: longest length until first win, then fastest win; resilient when storage is blocked.
  const savedDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const store = new Map();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: k => store.has(k) ? store.get(k) : null,
        setItem: (k, v) => { store.set(k, String(v)); },
      },
    });
    assert.deepEqual(bestRun(), { length: 0, time: 0 });
    assert.equal(record(34, 45, false), true);
    assert.deepEqual(bestRun(), { length: 34, time: 0 });
    assert.ok(store.get('fish-survival.best')?.includes('34'));
    assert.equal(record(30, 50, false), false);
    assert.deepEqual(bestRun(), { length: 34, time: 0 });
    assert.equal(record(48, 90, false), true);
    assert.deepEqual(bestRun(), { length: 48, time: 0 });
    assert.equal(record(59, 210, true), true);
    assert.deepEqual(bestRun(), { length: 59, time: 210 });
    assert.equal(record(60, 120, false), false);
    assert.deepEqual(bestRun(), { length: 60, time: 210 });
    assert.equal(record(60, 250, true), false);
    assert.deepEqual(bestRun(), { length: 60, time: 210 });
    assert.equal(record(59, 175, true), true);
    assert.deepEqual(bestRun(), { length: 60, time: 175 });
    store.set('fish-survival.best', '{broken');
    assert.deepEqual(bestRun(), { length: 0, time: 0 });

    // Blocked storage: getter throws SecurityError, and quota error on setItem.
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('SecurityError: storage blocked'); },
    });
    assert.deepEqual(bestRun(), { length: 0, time: 0 });
    assert.equal(record(41, 70, false), true);
    assert.deepEqual(bestRun(), { length: 41, time: 0 });
    assert.equal(record(59, 160, true), true);
    assert.deepEqual(bestRun(), { length: 59, time: 160 });

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => { throw new Error('QuotaExceededError'); },
      },
    });
    assert.equal(record(60, 140, true), true);
    assert.deepEqual(bestRun(), { length: 60, time: 140 });
  } finally {
    if (savedDescriptor) Object.defineProperty(globalThis, 'localStorage', savedDescriptor);
    else delete globalThis.localStorage;
  }

  // Win backdrop: sunlit gold and bubbles around a clear central box, no shark gums, static under reduced motion.
  for (const [w, h] of [[440, 248], [234, 507], [507, 234], [190, 340], [340, 190], [620, 180], [330, 330]]) {
    const a = celebrationPixels(w, h, .4, false), b = celebrationPixels(w, h, 1.2, false);
    const r0 = celebrationPixels(w, h, 0, true), r1 = celebrationPixels(w, h, 1.2, true);
    assert.ok(a.includes(P.gold[4]) || a.includes(P.gold[5]), `no gold celebration pixels on ${w}x${h}`);
    assert.ok(a.includes(P.foam[2]), `no bubbles on ${w}x${h}`);
    for (const gum of P.pink) assert.ok(!a.includes(gum) && !r0.includes(gum), `shark gum colour on win screen ${w}x${h}`);
    assert.ok(a.some((c, i) => c !== b[i]), `win backdrop did not animate on ${w}x${h}`);
    assert.deepEqual(r0, r1, `win backdrop moved under reduced motion on ${w}x${h}`);
    const { hw, hh } = clearBox(w, h), cx = w / 2, cy = h / 2;
    for (let y = Math.ceil(cy - hh + 1); y <= Math.floor(cy + hh - 1); y++) {
      for (let x = Math.ceil(cx - hw + 1); x <= Math.floor(cx + hw - 1); x++) {
        assert.equal(a[y * w + x], 0, `celebration pixel inside clear box at (${x},${y}) on ${w}x${h}`);
        assert.equal(r0[y * w + x], 0, `reduced celebration pixel inside clear box at (${x},${y}) on ${w}x${h}`);
      }
    }
  }

  console.log('Passed stamina bubbles, the closing jaw, lettering, goal picture, win celebration and best-run storage.');
}
