import assert from 'node:assert/strict';

export async function testCoral(load) {
  const { Game } = await load('game');
  const { STARTS, coralAt } = await load('seen');
  const { navigable } = await load('player');
  const { hash } = await load('grid');
  const dt = 1 / 60, idle = { x: 0, y: 0, fast: false };
  assert.deepEqual(STARTS.map(s => s.at), [[1266, 1198], [1715, 440], [836, 1108], [655, 318], [330, 960], [1668, 1262]]);
  let hour = 23.99;
  const random = Math.random;
  try {
    let n = 0;
    Math.random = () => hash(n++, 42);
    for (let life = 0; life <= STARTS.length; life++) {
      const game = new Game(hour, life), { player: p, shark } = game;
      game.resize(440, 248);
      assert.ok(Math.abs(game.hour - hour) < 1e-8);
      assert.deepEqual([p.x, p.y], STARTS[life % STARTS.length].at);
      assert.ok(navigable(p.x, p.y));
      assert.equal(game.shoals.seed === 31, life === 0);
      const distance = f => Math.hypot(p.x - f.x, p.y - f.y);
      const before = distance(shark.at);
      assert.ok(before > 260);
      let nearby = 0;
      for (let i = 0; i < 120; i++) {
        game.tick(dt, idle);
        for (const s of game.shoals.schools) for (const f of s.fish) if (distance(f) <= 260) {
          assert.ok(f.len <= 18 && f.above.len <= 18 && !f.hunt, 'large fish at start ' + life);
          nearby++;
        }
      }
      assert.ok(nearby > 0);
      assert.ok(distance(shark.at) > before, 'hammerhead swam towards start ' + life);
      hour = game.hour;
      if (!life) assert.ok(hour < 1, 'did not cross midnight');
    }
  } finally { Math.random = random; }

  // One pixel across the home garden rim, during a strike. Both warnings go away.
  assert.equal(coralAt(1273, 1198), false);
  assert.equal(coralAt(1274, 1198), true);
  for (const hour of [13, 0]) {
    const game = new Game(hour), { player: p, shark, shoals } = game;
    game.resize(440, 248);
    for (let i = 0; i < 90; i++) game.tick(dt, idle);
    const rival = shoals.schools.flatMap(s => s.fish).find(f => f.hunt);
    p.x = 1273;
    Object.assign(shark, { x: 1160, y: p.y, h: 0, deep: 20, roaming: true });
    Object.assign(rival, { x: 1200, y: p.y, h: 0, v: 0 });
    game.elapsed = 3;
    const heard = [];
    for (let i = 0; i < 52; i++) {
      game.tick(dt, idle);
      heard.push(...game.heard.map(e => e.what));
    }
    assert.deepEqual(heard.filter(cue => cue !== 'eat'), ['warn', 'warn', 'lunge', 'lunge']);
    assert.ok(shark.hunt.striking && rival.hunt.striking);
    p.x++;
    game.tick(dt, idle);
    assert.ok(p.hidden);
    assert.ok(!shark.hunt.active && !rival.hunt.active && !shark.roaming);
    const view = { foam() { assert.fail('warning over a lost hunt'); } };
    shark.warning(view);
    shoals.warnings(view);
    for (let i = 0; i < 150; i++) game.tick(dt, idle);
    assert.ok(!game.over && !shark.hunt.active && !rival.hunt.active);
    p.x--;
    shark.x = p.x - 75; shark.y = p.y;
    game.tick(dt, idle);
    assert.ok(!p.hidden && shark.hunt.active);
    assert.ok(game.heard.some(e => e.what === 'warn'));
  }
  console.log('Passed day and night coral, hunt sounds, six safe starts and restart after midnight.');
}
