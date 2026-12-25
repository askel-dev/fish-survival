import assert from 'node:assert/strict';

/** The one gold fish: when it comes, where it goes, what it counts for and how it is lost. */
export async function testGold(load) {
  const { Duel, ARENA, TURN } = await load('duel');
  const { WORTH } = await load('prize');
  const { GULP, LADEN } = await load('mouthful');
  const { KINDS } = await load('swimmer');
  const dt = 1 / 60, idle = { x: 0, y: 0, fast: false };
  const put = (s, x, y, heading = 0) => Object.assign(s, { x, y, heading, vx: 0, vy: 0 });
  const run = (d, secs, fish = idle, each = () => {}) => { const seen = []; for (let i = 1; i <= Math.round(secs / dt); i++) { each(i); d.tick(dt, fish, idle); for (const e of d.events) seen.push({ ...e, at: i * dt }); } return seen; };
  const inSea = d => !!d.gold && d.shoals.schools.some(s => s.fish.includes(d.gold));
  /** No other fish, now or later. */
  const alone = d => { const { shoals } = d; shoals.people = () => {}; shoals.unborn.length = 0; shoals.schools.splice(0, Infinity, ...shoals.schools.filter(s => s.fish.includes(d.gold))); return d; };
  /** A turn with the gold fish in the jaws. */
  const caught = (d = new Duel()) => {
    alone(d);
    for (let i = 0; i < 900 && !inSea(d); i++) d.tick(dt, idle, idle);
    put(d.fish, 1200, 1110); put(d.hunter, 950, 1280);
    for (let i = 0; i < 12 && !d.mouth; i++) { Object.assign(d.gold, { x: d.fish.x + 9, y: d.fish.y }); d.fish.deep = d.gold.deep; d.tick(dt, idle, idle); }
    assert.ok(d.mouth && d.mouth.fish === d.gold && !inSea(d), 'it was not caught');
    return d;
  };

  // In every sea it comes in from out of view, once, a while into the turn, and stays in water the hunter can reach.
  for (let seed = 1; seed <= 12; seed++) {
    const d = new Duel(seed);
    put(d.fish, 1200, 1110);
    assert.equal(d.gold, null);
    let came, off = 0, seen = 0;
    const arrivals = run(d, 40, idle, i => {
      // Nobody catches it: it is here to be looked at.
      if (d.gold && Math.hypot(d.gold.x - d.fish.x, d.gold.y - d.fish.y) < 45) put(d.fish, d.fish.x < 1200 ? 1230 : 1150, 1110);
      if (!d.gold) return;
      came ??= { x: d.gold.x, y: d.gold.y, at: i * dt };
      if (i * dt < came.at + 4) return;
      seen++;
      const { x, y } = d.gold;
      assert.ok(x > ARENA.x0 && x < ARENA.x1 && y > ARENA.y0 && y < ARENA.y1, `out of view in sea ${seed}`);
      if (!d.hunter.fits(x, y)) off++;
    }).filter(e => e.kind === 'gold');
    if (d.gold) assert.equal(arrivals.length, 1, `${arrivals.length} came in sea ${seed}`);
    assert.ok(came && came.at > 4 && came.at < 7, `came at ${came?.at} in sea ${seed}`);
    assert.ok(came.x < ARENA.x0 || came.x > ARENA.x1 || came.y < ARENA.y0 || came.y > ARENA.y1, 'it came out of nowhere');
    assert.ok(off < seen * .25, `the hunter could not get near it ${(off / seen * 100).toFixed(0)}% of the time in sea ${seed}`);
  }
  // A school scattering just as it swims in cannot turn the prize back offscreen.
  {
    const d = new Duel(1);
    run(d, 5.05);
    const { x, y } = d.gold;
    d.shoals.deplete(x + 40, y, 95, d.fish.length);
    assert.ok(run(d, 4).some(e => e.kind === 'gold'));
  }
  // Both turns of a match have the first come the same way.
  const first = seed => { const d = new Duel(seed); return run(d, 10).find(e => e.kind === 'gold'); };
  assert.deepEqual(first(31), first(31));

  // It shies from the hunter, and doesn't come back to where it was.
  { const d = new Duel(); run(d, 9); alone(d); put(d.fish, 1420, 1040);
    assert.ok(inSea(d));
    const was = { x: d.gold.x, y: d.gold.y };
    let moved = 0;
    for (let i = 0; i < 180; i++) { const x = was.x - 30, y = was.y; if (d.hunter.fits(x, y)) put(d.hunter, x, y); d.tick(dt, idle, idle); moved = Math.max(moved, Math.hypot(d.gold.x - was.x, d.gold.y - was.y)); }
    assert.ok(moved > 30, `it went only ${moved.toFixed(0)} from the hunter`); }

  // It takes its time to go down, slows the fish meanwhile, and only then counts, for several.
  let d = caught();
  assert.deepEqual([d.eaten, d.loose, d.fish.laden], [0, 0, LADEN]);
  const down = run(d, GULP + .1).filter(e => e.kind === 'gulp');
  assert.deepEqual(down.map(e => e.n), [WORTH]);
  assert.ok(Math.abs(down[0].at - GULP) < .05, `down after ${down[0].at}`);
  assert.deepEqual([d.eaten, d.loose, d.fish.belly, d.fish.laden, d.mouth], [WORTH, WORTH, WORTH, 1, null]);
  assert.ok(d.gold, 'it can still be shaken out');
  // Then it is safe like the rest, and in a while there is another.
  const later = run(d, 12, idle, () => put(d.fish, 1200, 1110)).filter(e => ['settled', 'gold'].includes(e.kind));
  assert.deepEqual(later.map(e => e.kind), ['settled', 'gold']);
  assert.equal(later[0].n, WORTH);

  // Nothing else goes into a full mouth, and what is in the belly doesn't settle meanwhile.
  d = caught();
  { const other = new Duel().shoals.schools.flatMap(s => s.fish).find(f => f.above.len < KINDS.orange.length);
    d.shoals.release(other, d.fish.x + 9, d.fish.y, 0); other.deep = d.fish.deep;
    assert.ok(!run(d, .3, idle, () => Object.assign(other, { x: d.fish.x + 9, y: d.fish.y, deep: d.fish.deep })).some(e => e.kind === 'eat')); }

  // A dash lets go of it, uncounted and out in front, and it isn't snapped up again at once.
  d = caught();
  d.tick(dt, { x: 0, y: 1, fast: true }, idle);
  assert.deepEqual(d.events.map(e => e.kind).filter(k => k !== 'eat').sort(), ['dash', 'spit']);
  assert.ok(inSea(d) && !d.mouth && d.fish.laden === 1 && !d.eaten);
  assert.ok(!run(d, .4).some(e => e.kind === 'mouthful'), 'it was caught again at once');

  const bite = d => { put(d.hunter, d.fish.x - 24, d.fish.y); d.hunter.begin('burst', .5); d.tick(dt, idle, idle); assert.ok(d.events.some(e => e.kind === 'bitten')); return d.events; };
  // So does a bite, and it is the same one that is out again.
  d = caught();
  const { gold } = d;
  assert.deepEqual(bite(d).map(e => e.kind).filter(k => k !== 'eat'), ['bitten', 'spit']);
  assert.ok(inSea(d) && d.gold === gold && !d.eaten && d.fish.laden === 1);
  // From the belly it takes all it counted for with it.
  d = caught(); run(d, GULP + .1);
  const spilt = bite(d).find(e => e.kind === 'spilt');
  assert.deepEqual([spilt.out.length, d.eaten, d.loose], [WORTH, 0, 0]);
  assert.ok(inSea(d) && d.gold.school.fish.length === 1);

  // Down past the mark is not a win until it is safe. Dusk doesn't wait for a swallow.
  d = caught(new Duel(31, undefined, WORTH - 1));
  assert.deepEqual(run(d, GULP + 2.7).map(e => e.kind).filter(k => ['gulp', 'settled', 'won'].includes(k)), ['gulp', 'settled', 'won']);
  d = caught(); d.elapsed = TURN; d.tick(dt, idle, idle);
  assert.deepEqual([d.over, d.eaten], ['dusk', 0]);
  console.log('Passed the gold fish: arriving, shying, swallowing, letting go and settling.');
}
