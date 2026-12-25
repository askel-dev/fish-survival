import assert from 'node:assert/strict';

/** The light that goes round the lighthouse: where it is, what it does to the hammerhead, and what it brings the fish. */
export async function testSweep(load) {
  const { SWEEP, angleAt, lightAt } = await load('sweep');
  const { SPOTS, LEAST, MOST, arenaOf } = await load('spots');
  const { Duel, Match, TURN } = await load('duel');
  const { Bot } = await load('bot');
  const dt = 1 / 60, TAU = Math.PI * 2, idle = { x: 0, y: 0, fast: false }, light = arenaOf(SPOTS.find(s => s.id === 'light'), 600, 330);
  const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), head = h => [h.x + Math.cos(h.heading) * 24, h.y + Math.sin(h.heading) * 20];

  // One place has it. Everywhere else nothing points anywhere, and nobody is blind.
  assert.deepEqual(SPOTS.filter(s => s.sweep).map(s => s.id), ['light']);
  for (const spot of SPOTS) {
    const d = new Duel(31, arenaOf(spot, 600, 330));
    assert.equal(d.beam === null, spot.id !== 'light', spot.id);
    for (let i = 0; i < 300; i++) { d.tick(dt, idle, { x: 1, y: 0, fast: i % 90 < 45 }); if (spot.id !== 'light') assert.ok(d.beam === null && !d.blind && !d.events.some(e => e.kind === 'dazzled') && !d.shoals.schools.some(s => s.lured), `${spot.id} has the light`); }
  }
  assert.equal(new Duel().beam, null, 'the home bay has the light');

  // Whole rounds to a turn, from the south by the east, north and west, the same in both turns whatever anybody does.
  assert.ok(Number.isInteger(TURN / SWEEP.round) && off(angleAt(0), Math.PI / 2) < 1e-9 && off(angleAt(TURN), Math.PI / 2) < 1e-9);
  [Math.PI / 2, 0, -Math.PI / 2, Math.PI].forEach((way, i) => assert.ok(off(angleAt(i * SWEEP.round / 4), way) < 1e-9, `it is elsewhere after ${i} quarters`));
  {
    const m = new Match(0, 31, light), turns = [[], []];
    for (const [n, seen] of turns.entries()) {
      const south = m.duel.beam;
      for (let i = 0; i < 90; i++) m.duel.drift(dt, idle, idle);
      assert.ok(m.duel.beam === south && off(south, Math.PI / 2) < 1e-9 && !m.duel.blind, 'it goes round before the turn begins');
      for (let i = 0; !m.duel.over; i++) { m.tick(dt, n ? [idle, idle] : [{ x: 1, y: 0, fast: i % 40 < 20 }, { x: 0, y: 1, fast: false }]); seen.push(m.duel.beam); }
      if (!n) m.next();
    }
    turns[1].forEach((a, i) => assert.equal(a, turns[0][i], 'the light is elsewhere in the second turn'));
    assert.ok(turns[1].length > 60);
  }
  // It has edges, opens as it goes, and shines one way only.
  assert.ok(lightAt(0, SWEEP.x + 100, SWEEP.y) === 1 && lightAt(0, SWEEP.x - 100, SWEEP.y) < 0);
  for (const far of [0, 100, 300]) { const half = (10 + far * .15) / 1.2; assert.ok(lightAt(0, SWEEP.x + far, SWEEP.y + half - .1) > 0 && lightAt(0, SWEEP.x + far, SWEEP.y + half + .1) < 0, `it is no ${half} wide, ${far} out`); }

  // Nobody begins in it, in any window.
  for (const { w, h } of [LEAST, MOST]) {
    const d = new Duel(31, arenaOf(SPOTS.find(s => s.id === 'light'), w, h));
    for (const s of [d.fish, d.hunter]) assert.ok(lightAt(d.beam, ...head(s)) < 0 && lightAt(d.beam, s.x, s.y) < 0, 'one begins in the light');
  }

  /** A turn at the lighthouse, `at` seconds in, with a hammerhead out in the east, facing south, whose head is `ahead` radians in front of the light. */
  const facing = (at, ahead, fast = false) => {
    const d = new Duel(31, light), a = angleAt(at) - ahead, h = d.hunter;
    d.elapsed = at;
    d.shoals.schools.length = 0;
    Object.assign(h, { x: SWEEP.x + Math.cos(a) * 230, y: SWEEP.y + Math.sin(a) * 230 / 1.2 - 20, heading: Math.PI / 2, vx: 0, vy: 0 });
    Object.assign(d.fish, { x: 1530, y: 1230 });
    assert.ok(h.fits(h.x, h.y), 'no room for it there');
    const run = (secs, input) => { const seen = []; for (let i = 0; i < secs / dt - 1e-6; i++) { d.tick(dt, idle, { ...idle, ...input }); seen.push(...d.events.filter(e => ['dazzled', 'warn', 'lunge', 'miss', 'tired'].includes(e.kind))); } return seen; };
    if (fast) run(dt, { fast });
    return { d, h, run };
  };
  const kinds = seen => seen.map(e => e.kind);
  // Holding on as the light comes breaks its aim, once, and costs nothing. When the light has gone it aims again by itself.
  {
    const { d, h, run } = facing(6.5, .5, true);
    assert.equal(h.stage, 'aim');
    let seen = [];
    for (let i = 0; i < 240 && !d.blind; i++) seen.push(...run(dt, { fast: true }));
    assert.ok(d.blind && h.stage === 'swim' && !d.lane && h.bubbles === 1, 'the light left its aim alone, or took its bubble');
    assert.deepEqual(seen.map(e => [e.kind, e.broke]), [['dazzled', true]]);
    seen = [];
    while (d.blind) { seen.push(...run(dt, { fast: true })); assert.ok(!d.blind || h.stage === 'swim', 'it aims while blind'); }
    assert.deepEqual(seen, [], 'it was dazzled again and again');
    run(dt * 2, { fast: true });
    assert.equal(h.stage, 'aim', 'it doesn’t aim again');
    assert.deepEqual(kinds(run(.1, {})), ['warn'], 'it can’t lunge after the light');
  }
  // Every press in the light gets an answer, and nothing else comes of it. It still swims.
  {
    const { d, h, run } = facing(6.5, 0);
    assert.deepEqual(run(.1, {}).map(e => [e.kind, e.broke]), [['dazzled', false]]);
    const { y } = h;
    for (let i = 0; i < 2; i++) { assert.deepEqual(run(.1, { fast: true, y: 1 }).map(e => [e.kind, e.broke]), [['dazzled', false]]); assert.deepEqual(run(.1, { y: 1 }), []); }
    assert.ok(d.blind && h.stage === 'swim' && h.bubbles === 1 && h.y > y + 1);
  }
  // One that has been let go of runs its course.
  {
    const { d, run } = facing(6.5, .32, true);
    run(.05, { fast: true });
    const seen = run(1.6, {});
    assert.deepEqual(kinds(seen).filter(k => k !== 'dazzled'), ['warn', 'lunge', 'miss']);
    assert.ok(d.hunter.bubbles < 1);
  }
  {
    const { d, h, run } = facing(6.5, 0, false);
    d.elapsed = 0; run(.1, { fast: true }); run(dt, {});
    assert.equal(h.stage, 'warn');
    d.elapsed = 6.5;
    const seen = run(1.2, {});
    assert.ok(seen.some(e => e.kind === 'dazzled' && !e.broke), 'the light never came');
    assert.deepEqual(kinds(seen).filter(k => k !== 'dazzled'), ['lunge', 'miss'], 'the light stopped a lunge');
  }

  // Five eaten outside the light clear that water, and five in it don’t.
  for (const [ahead, bare] of [[0, false], [1.5, true]]) {
    const d = new Duel(31, light), a = angleAt(7) - ahead, x = SWEEP.x + Math.cos(a) * 150, y = SWEEP.y + Math.sin(a) * 150 / 1.2;
    d.sweep.tick(dt, 7);
    const prey = d.shoals.schools.flatMap(s => s.fish).find(f => f.above.len < d.fish.length), one = d.shoals.bite;
    d.shoals.bite = () => ({ ...prey, x, y });
    for (let i = 0; i < 5; i++) { d.lastBite = -1; d.eat(); }
    d.shoals.bite = one;
    assert.equal(d.eaten, 5);
    assert.equal(d.shoals.depleted(x, y), bare, bare ? 'nothing fishes a place out any more' : 'what the light brings runs out');
  }

  // A school the light comes to swims along with it, close together, over water that is fished out too, and is let go of in the end. The gold one keeps to its own way.
  {
    const d = new Duel(33, light), rode = new Set();
    let tight = 0, loose = 0, n = 0, left = 0;
    const was = new Map();
    for (let i = 0; i < TURN / dt - 2; i++) {
      d.tick(dt, idle, idle);
      for (const s of d.shoals.schools) {
        if (s.visitor) { assert.ok(!s.lured, 'the gold fish is drawn in'); continue; }
        if (s.lured > 0 && s.lured < 16 && s.fish.every(f => f.mood === 'swim')) {
          rode.add(s);
          for (const f of s.fish) { n++; tight += Math.hypot(f.x - s.x, f.y - s.y); loose += Math.hypot(f.ox, f.oy); }
        }
        if (was.get(s) > 0 && s.lured < 0) left++;
        if (was.get(s) < 0) assert.ok(s.lured <= 0, 'drawn in again at once');
        was.set(s, s.lured ?? 0);
      }
    }
    assert.ok(rode.size > 2 && left > 2, `${rode.size} schools swam with the light and ${left} were let go of`);
    assert.ok(tight / n < loose / n, 'they don’t close up');
  }

  // Nothing to get stuck on: whoever swims into the shore at a slant goes on along it. Before they felt which way it lies, two in three stopped dead.
  {
    const d = new Duel(31, light);
    for (const s of [d.hunter, d.fish]) {
      let tries = 0, stuck = 0;
      for (let k = 0; k < 72; k++) {
        const round = k / 72 * TAU, x = 1762 + Math.cos(round) * 130, y = 1177 + Math.sin(round) * 112;
        if (!s.fits(x, y)) continue;
        for (const slant of [-1, -.7, .7, 1]) {
          const way = Math.atan2(-Math.sin(round) * 112, -Math.cos(round) * 130);
          let sx = x, sy = y;
          while (s.fits(sx + Math.cos(way), sy + Math.sin(way))) { sx += Math.cos(way); sy += Math.sin(way); }
          s.x = sx; s.y = sy; s.heading = way + slant; s.vx = s.vy = 0;
          for (let i = 0; i < 60; i++) s.tick(dt, { x: Math.cos(way + slant), y: Math.sin(way + slant), fast: false });
          tries++; stuck += Math.hypot(s.x - sx, s.y - sy) < 14;
        }
      }
      assert.ok(tries > 150 && stuck < tries * .1, `the ${s === d.fish ? 'fish' : 'hammerhead'} sticks to the shore ${stuck} times in ${tries}`);
    }
  }

  // Bots, always the same ones: the sea takes its chances from a list of its own meanwhile.
  const chance = Math.random;
  let seed = 21;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  try {
    const TURNS = 32, sum = { blind: 0, looks: 0, caught: 0, lit: 0, bites: 0, still: 0, checks: 0 };
    for (let turn = 0; turn < TURNS; turn++) {
      const d = new Duel(31 + turn, light), bots = [new Bot(), new Bot()];
      let was;
      for (let i = 0; !d.over; i++) {
        const fish = bots[0].steer(dt, d, 'fish'), hunter = bots[1].steer(dt, d, 'hunter');
        if (hunter.cancel) d.cancelAim();
        d.tick(dt, fish, hunter);
        sum.looks++; sum.blind += d.blind;
        for (const e of d.events) { if (e.kind === 'eat') { sum.caught++; sum.lit += lightAt(d.beam, e.x, e.y) > 0; } if (e.kind === 'spilt') sum.bites++; }
        // Whoever has hardly moved since the last look may be stuck.
        if (i % 90) continue;
        const now = [d.fish, d.hunter].map(s => [s.x, s.y]);
        if (was) now.forEach(([x, y], k) => { sum.checks++; sum.still += Math.hypot(x - was[k][0], y - was[k][1]) < 6; });
        was = now;
      }
    }
    const { blind, looks, caught, lit, bites, still, checks } = sum;
    assert.ok(blind > 0 && blind < looks * .15, `blind ${(100 * blind / looks).toFixed(1)}% of the time`);
    assert.ok(lit > caught * .2, `only ${lit} of ${caught} caught in the light`);
    assert.ok(bites > TURNS, `${bites} bites in ${TURNS} turns`);
    assert.ok(still <= checks * .03, `stuck ${(100 * still / checks).toFixed(1)}% of the time`);
    console.log(`Passed the lighthouse’s light: its round, whom it blinds and what it brings. In ${TURNS} turns ${lit} of ${caught} were caught in it.`);
  } finally { Math.random = chance; }
}
