import assert from 'node:assert/strict';

export async function testBonk(load) {
  const { Duel, Match, ARENA, TURN } = await load('duel');
  const { KINDS, Swimmer } = await load('swimmer');
  const { DAZED, HOLD } = await load('bonk'), { folded, starsLeft } = await load('dazed'), { Sound } = await load('sound');
  const { laneOf, placeIn } = await load('lane');
  const dt = 1 / 60, { hammerhead } = KINDS, idle = { x: 0, y: 0, fast: false }, { x0, x1, y0, y1 } = ARENA;
  const put = (s, x, y, heading = 0) => { assert.ok(s.fits(x, y), `no room at ${x}, ${y}`); Object.assign(s, { x, y, heading, vx: 0, vy: 0 }); };
  const along = (h, fast = false) => ({ x: Math.cos(h), y: Math.sin(h), fast });
  /** A turn with a hunter at (x, y) that lunges along `h`, and everything that comes of it in `secs`. The fish is out of the way. */
  const lunge = (x, y, h, secs = 1.2, fish = [1200, 1130]) => {
    const d = new Duel(), seen = [];
    d.shoals.schools.length = 0;
    put(d.fish, ...fish); put(d.hunter, x, y, h);
    d.tick(dt, idle, along(h, true));
    const lane = laneOf(d.hunter, d.fish.length);
    for (let i = 0; i < secs / dt; i++) { d.tick(dt, idle, d.hunter.wall ? idle : along(h)); seen.push(...d.events); }
    return { d, h: d.hunter, seen, lane, kinds: seen.map(e => e.kind) };
  };

  // Head on into the glass on each side, also at an angle, and into the shore.
  const walls = [[x1 - 90, 1110, 0, true], [x1 - 90, 1110, .6, true], [x0 + 100, 1110, Math.PI, true], [x0 + 80, y1 - 60, Math.PI, true], [1130, y1 - 80, Math.PI / 2, true], [1200, y0 + 90, -Math.PI / 2, true], [1050, 1110, -Math.PI / 2, false], [1000, 1110, -1.3, false], [1120, 1110, -2, false]];
  for (const [x, y, way, glass] of walls) {
    const at = `${x}, ${y} along ${way.toFixed(1)}`, { d, h, seen, lane, kinds } = lunge(x, y, way);
    assert.deepEqual(kinds, ['warn', 'lunge', 'bonk'], at);
    assert.equal(seen.at(-1).glass, glass, at);
    assert.ok(h.stage === 'dazed' && h.fits(h.x, h.y) && h.wall, at);
    // The outline said so: it ends where the nose did.
    const end = placeIn(lane, lane.long), { h: turned } = h.wall, stop = { x: h.wall.x, y: h.wall.y };
    assert.ok(lane.wall && Math.hypot(lane.wall.x - stop.x, lane.wall.y - stop.y) < 3 && Math.abs(turned - way) < .05, `the outline ends elsewhere: ${at}`);
    assert.ok(Math.hypot(end.x - stop.x, end.y - stop.y) < hammerhead.length * .3, `the outline goes on: ${at}`);
    // Off the wall, slowly, wherever there is room, and then it is itself again and swims off.
    for (let i = 0; i < DAZED / dt; i++) { d.tick(dt, idle, idle); assert.ok(h.fits(h.x, h.y), `drifted out of its water: ${at}`); }
    assert.ok(h.stage === 'swim' && !h.wall && h.dazed === -1, `never woke: ${at}`);
    const free = Array.from({ length: 8 }, (_, k) => {
      const s = new Swimmer(hammerhead, ARENA, h.x, h.y, h.heading);
      for (let i = 0; i < 120; i++) s.tick(dt, along(k * Math.PI / 4));
      return Math.hypot(s.x - h.x, s.y - h.y) > 40;
    }).filter(Boolean).length;
    assert.ok(free >= 2, `stuck: ${at}`);
  }

  // Both the preview and the lunge cross the coral, even when a fish waits on top.
  for (const [x, y, way] of [[1187, 1167, .08], [1404, 1037, 1.51], [1234, 1240, -.76], [950, 1110, Math.PI / 2]]) {
    const { kinds, lane } = lunge(x, y, way);
    assert.deepEqual(kinds, ['warn', 'lunge', 'miss']);
    assert.ok(!lane.wall && lane.long > 130);
  }
  assert.deepEqual(lunge(1250, 1190, 0, 1.2, [1380, 1190]).kinds, ['warn', 'lunge', 'bitten']);

  // One in open water ends as ever, one that only brushes the wall slides on along it, and nobody but a lunging hunter bonks.
  assert.deepEqual(lunge(1000, 1110, 0).kinds, ['warn', 'lunge', 'miss']);
  assert.equal(lunge(1000, 1110, 0).lane.wall, null);
  for (const [x, y, way] of [[1300, y0 + 40, -.4], [1130, y1 - 40, .5], [x1 - 40, 1100, Math.PI / 2 - .5]]) {
    const { h, kinds, lane } = lunge(x, y, way);
    assert.ok(!kinds.includes('bonk') && kinds.at(-1) === 'miss' && !lane.wall && h.stage !== 'dazed', `a glancing touch: ${kinds}`);
  }
  { const d = new Duel(), seen = []; put(d.hunter, x1 - 60, 1110); put(d.fish, x1 - 60, 1060);
    for (let i = 0; i < 240; i++) { d.tick(dt, { x: 1, y: 0, fast: i % 30 === 0 }, { x: 1, y: 0, fast: false }); seen.push(...d.events.map(e => e.kind)); }
    assert.ok(!seen.includes('bonk') && seen.includes('dash') && seen.includes('bump'), 'swimming or dashing into the glass was a bonk'); }

  // With a fish in the way it is a bite, however near the wall, and only that.
  for (const [x, y, way, fish] of [[x1 - 90, 1110, 0, [x1 - 14, 1110]], [1130, y1 - 80, Math.PI / 2, [1130, y1 - 14]]]) {
    const { h, kinds } = lunge(x, y, way, 1.2, fish);
    assert.ok(kinds.includes('bitten') && !kinds.includes('bonk') && !kinds.includes('miss') && !h.wall, `${kinds}`);
  }

  // Dazed, it does nothing it is told, and a fish in its very jaws is safe. Each press or push gets a twitch, and wakes it no sooner.
  const still = lunge(x1 - 90, 1110, 0, 1), mashed = lunge(x1 - 90, 1110, 0, 1);
  let twitches = 0;
  for (let i = 0; still.h.stage === 'dazed'; i++) {
    for (const d of [still.d, mashed.d]) if (i > 20) Object.assign(d.fish, { x: d.hunter.x - 4, y: d.hunter.y, vx: 0, vy: 0 });
    still.d.tick(dt, idle, idle);
    mashed.d.tick(dt, idle, { x: i % 50 < 25 ? 1 : -1, y: 0, fast: i % 8 < 3 });
    twitches += mashed.d.events.filter(e => e.kind === 'twitch').length;
    for (const d of [still.d, mashed.d]) if (d.hunter.stage === 'dazed') assert.deepEqual(d.events.map(e => e.kind).filter(k => ['bitten', 'warn', 'lunge', 'miss', 'bump', 'tired'].includes(k)), [], 'it did something in its sleep');
    if (still.h.stage === 'dazed') assert.equal(mashed.h.stage, 'dazed', 'mashing woke it');
    if (mashed.h.stage === 'dazed') assert.deepEqual([mashed.h.x, mashed.h.y, mashed.h.heading], [still.h.x, still.h.y, still.h.heading], 'it could be steered');
  }
  assert.ok(twitches >= 4 && twitches <= 12, `${twitches} twitches`);
  // Its player has it back at once. Its bubble has been coming back all the while.
  { const { d, h } = lunge(x1 - 90, 1110, 0, 1);
    let secs = 0;
    while (h.stage === 'dazed') { d.tick(dt, idle, idle); secs += dt; }
    const { heading } = h, air = h.bubbles, from = [h.x, h.y];
    assert.ok(Math.abs(air - DAZED / hammerhead.refill) < .03, `${air.toFixed(2)} of a bubble`);
    for (let i = 0; i < 30; i++) d.tick(dt, idle, along(heading + 1));
    assert.ok(h.heading > heading + .4 && Math.hypot(h.x - from[0], h.y - from[1]) > 8, 'slow to answer');
    h.air = 1; d.tick(dt, idle, { ...idle, fast: true });
    assert.equal(h.stage, 'aim', 'could not aim again'); }

  // The same lunge ends the same, to the last bit.
  const twice = [0, 1].map(() => { const { h } = lunge(1050, 1110, -Math.PI / 2, 2.5); return [h.x, h.y, h.heading, h.dazed, h.wall]; });
  assert.deepEqual(twice[0], twice[1]);
  // Looking ahead changes nothing.
  { const s = new Swimmer(hammerhead, ARENA, x1 - 90, 1110, 0); s.tick(dt, along(0, true)); s.foresee(); assert.ok(s.stage === 'aim' && s.wall === null); }

  // The turn ends meanwhile: it comes round by itself, and nothing of it is left in the next.
  { const m = new Match(), d = m.duel, h = d.hunter; d.shoals.schools.length = 0;
    put(d.fish, 1200, 1130); put(h, x1 - 90, 1110);
    for (let i = 0; i < 60; i++) m.tick(dt, [idle, along(0, i < 1)]);
    assert.equal(h.stage, 'dazed');
    d.elapsed = TURN; m.tick(dt, [idle, idle]);
    assert.equal(d.over, 'dusk');
    let snaps = 0;
    for (let i = 0; i < 180; i++) { d.drift(dt, idle, { x: 0, y: 1, fast: i % 20 < 10 && i < 60 }); if (i < 30) snaps += d.events.length; assert.ok(h.fits(h.x, h.y)); }
    assert.ok(!snaps && h.stage === 'swim' && !h.wall, 'still dazed long after the turn');
    m.next(); assert.ok(m.duel.hunter.stage === 'swim' && !m.duel.hunter.wall && m.duel.hunter.dazed === -1); }

  // It folds to well under half, is still for a while, shoots out past its own length and comes to rest at it. The stars go out one by one.
  for (const glass of [true, false]) {
    assert.ok(folded(.1, glass) < .45 && folded(.1, glass) === folded(HOLD - .01, glass), 'it does not hold still');
    const swings = Array.from({ length: 90 }, (_, i) => folded(HOLD + i * dt, glass));
    assert.ok(Math.max(...swings) > 1.1 && Math.abs(swings.at(-1) - 1) < .02);
    assert.ok(Math.max(...Array.from({ length: 90 }, (_, i) => folded(HOLD + i * dt, glass, true))) <= 1, 'it swings for whoever wants calm');
  }
  const stars = Array.from({ length: Math.round((DAZED - .8) / dt) }, (_, i) => starsLeft(.8 + i * dt));
  assert.ok(stars[0] === 5 && stars.at(-1) <= 1 && stars.every((n, i) => !i || stars[i - 1] - n <= 1 && n <= stars[i - 1]), 'the stars do not count down');

  // Without anything to play it with, it is only silent.
  new Sound(() => { throw new Error('no audio'); }).bonk(true, 0);
  console.log('Passed lunges over coral and collisions with the shore and glass.');
}
