import assert from 'node:assert/strict';

/** What a fish has eaten is safe once it has gone down, and a bite shakes out the rest. */
export async function testSpill(load) {
  const { Duel, Match, TURN } = await load('duel');
  const { KINDS } = await load('swimmer');
  const dt = 1 / 60, idle = { x: 0, y: 0, fast: false };
  const put = (s, x, y, heading = 0) => Object.assign(s, { x, y, heading, vx: 0, vy: 0 });
  const run = (d, secs) => { const seen = []; for (let i = 1; i <= Math.round(secs / dt); i++) { d.tick(dt, idle, idle); for (const e of d.events) seen.push({ ...e, at: i * dt }); } return seen; };
  const all = d => d.shoals.schools.flatMap(s => s.fish);
  /** The fish eats `n`, one after the other, brought to its nose. */
  const fed = (n, d = new Duel()) => {
    put(d.fish, 1200, 1110); put(d.hunter, 950, 1280);
    for (let k = 0; k < n; k++) {
      const meal = all(d).find(f => f.above.len < KINDS.orange.length);
      const before = d.eaten;
      // At its nose, and at the same depth.
      for (let i = 0; i < 12 && d.eaten === before; i++) { Object.assign(meal, { x: d.fish.x + 9, y: d.fish.y }); d.fish.deep = meal.deep; d.tick(dt, idle, idle); }
      assert.equal(d.eaten, before + 1);
    }
    // Nothing else comes near.
    for (const f of all(d)) if (Math.hypot(f.x - d.fish.x, f.y - d.fish.y) < 60) f.school.fish.splice(f.school.fish.indexOf(f), 1);
    return d;
  };
  const bite = d => { put(d.hunter, d.fish.x - 24, d.fish.y); d.hunter.begin('burst', .5); d.tick(dt, idle, idle); assert.ok(d.events.some(e => e.kind === 'bitten')); return d.events.find(e => e.kind === 'spilt')?.out.length ?? 0; };

  // Bitten with five in its belly it loses those, and they are in the sea again, each in a place where fish can be. The turn goes on.
  let d = fed(5);
  assert.deepEqual([d.eaten, d.loose, Math.round(d.fish.belly)], [5, 5, 5]);
  const sea = all(d).length, { left } = d, hit = bite(d);
  assert.deepEqual([hit, d.eaten, d.loose, d.fish.belly, d.over], [5, 0, 0, 0, '']);
  assert.equal(all(d).length, sea + 5, 'not all of them got away');
  assert.ok(all(d).every(f => d.shoals.schools.includes(f.school)));
  assert.ok(left - d.left < dt * 1.5, 'a bite took the sun');
  assert.ok(d.hunter.stage === 'spent', 'the hunter did not chew');
  assert.ok(!run(d, 1).some(e => e.kind === 'bitten'), 'bitten twice by one lunge');

  // Left alone it all goes down at once, and then a bite takes nothing.
  d = fed(5);
  const down = run(d, 3).filter(e => e.kind === 'settled' || e.kind === 'eat');
  assert.deepEqual(down.map(e => [e.kind, e.n]), [['settled', 5]]);
  assert.ok(Math.abs(down[0].at - 2.5) < .3, `it went down after ${down[0].at.toFixed(2)} s`);
  assert.deepEqual([d.fish.belly, d.loose], [0, 0]);
  assert.deepEqual([bite(d), d.eaten], [0, 5]);

  // One more meal in time, and none of it has.
  d = fed(3);
  run(d, 2);
  fed(1, d);
  assert.ok(!run(d, 2).some(e => e.kind === 'settled'));
  assert.equal(d.loose, 4);
  assert.equal(bite(d), 4);

  // A dash costs nothing but its bubble.
  d = fed(5);
  d.tick(dt, { x: 1, y: 0, fast: true }, idle);
  assert.deepEqual([d.events.map(e => e.kind), d.eaten, d.loose], [['dash'], 5, 5]);

  // Past the mark with it loose is not a win yet, and a bite takes it back. Gone down, it is.
  d = fed(3, new Duel(31, undefined, 2));
  assert.deepEqual([d.over, d.eaten], ['', 3]);
  bite(d);
  assert.deepEqual([d.over, d.eaten], ['', 0]);
  d = fed(3, new Duel(31, undefined, 2));
  assert.deepEqual(run(d, 3).filter(e => e.kind !== 'eat').map(e => e.kind), ['settled', 'won']);
  // Dusk keeps whatever is in it, loose or not, in either turn.
  d = fed(3, new Duel(31, undefined, 2));
  d.elapsed = TURN; d.tick(dt, idle, idle);
  assert.deepEqual([d.over, d.eaten], ['dusk', 3]);

  // Only the clock or a win ends a turn, however often it is bitten.
  d = fed(1);
  for (let i = 0; i < 5; i++) { bite(d); run(d, 1); }
  assert.equal(d.over, '');
  const m = new Match();
  m.duel.elapsed = TURN; m.tick(dt, [idle, idle]);
  assert.equal(m.duel.over, 'dusk');
  console.log('Passed bites that shake out what has not gone down.');
}
