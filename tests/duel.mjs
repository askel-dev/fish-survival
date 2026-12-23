import assert from 'node:assert/strict';

export async function testDuel(load) {
  const { Duel, Match, ARENA, BITE, TURN } = await load('duel');
  const { KINDS, Swimmer } = await load('swimmer');
  const { laneOf, placeIn } = await load('lane');
  const { depthOf } = await load('ground');
  const dt = 1 / 60, { hammerhead, orange } = KINDS;
  const idle = { x: 0, y: 0, fast: false }, go = { x: 0, y: 0, fast: true };
  const to = (a, b, fast = false) => { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d, fast }; };
  const put = (s, x, y, heading = 0) => { assert.ok(s.fits(x, y), `no room at ${x}, ${y}`); Object.assign(s, { x, y, heading, vx: 0, vy: 0 }); };
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < dt * 1.5, `${what}: ${a.toFixed(3)}, not ${b}`);
  const kinds = d => d.events.map(e => e.kind);
  /** A turn well under way: the hunter has eaten, and may lunge. */
  const later = () => { const d = new Duel(); d.hunter.air = hammerhead.bubbles; d.hunter.rest(0); return d; };
  /** Ticks for some seconds, and gives when each thing happened. */
  const run = (d, secs, fish, hunter) => {
    const seen = [];
    for (let i = 1; i <= Math.round(secs / dt); i++) {
      d.tick(dt, typeof fish === 'function' ? fish(i) : fish, typeof hunter === 'function' ? hunter(i) : hunter);
      for (const e of d.events) seen.push({ ...e, at: i * dt });
    }
    return seen;
  };

  // The start, in views of every size: room for both, and nothing can happen before they have looked round.
  let d;
  for (const [w, h] of [[545, 300], [600, 330], [700, 380], [545, 380], [700, 300]]) {
    d = new Duel(31, { x0: 1200 - w / 2, x1: 1200 + w / 2, y0: 1165 - h / 2, y1: 1165 + h / 2 });
    assert.ok(d.fish.fits(d.fish.x, d.fish.y) && d.hunter.fits(d.hunter.x, d.hunter.y), `no room to start in ${w} x ${h}`);
    // One that never eats has to wait for its breath.
    const rush = run(d, 45, idle, i => {
      // Close in, then only turn to face it: its jaws can't reach what is under its belly.
      const far = Math.hypot(d.hunter.x - d.fish.x, d.hunter.y - d.fish.y), { x, y } = to(d.hunter, d.fish), k = far > 90 ? 1 : .02;
      return { x: x * k, y: y * k, fast: i % 30 === 0 && far < 100 };
    });
    const caught = rush.find(e => e.kind === 'bitten');
    assert.ok(caught, 'a hunter who lines up on a resting fish should catch it');
    assert.ok(caught.at > 10, `caught ${caught.at.toFixed(1)} s after the start`);
  }

  // It is told once that a hunter which has eaten may lunge at last, and once that a fish has air again.
  d = new Duel(); d.hunter.air = hammerhead.bubbles; d.fish.air = .5;
  const airs = run(d, 12, idle, idle).filter(e => e.kind === 'air');
  assert.deepEqual(airs.map(e => e.who), ['fish', 'hunter']);
  near(airs[0].at, orange.refill / 2, 'air for the fish'); near(airs[1].at, 10, 'the first lunge');

  // Straight at the edge it knocks once. Along it, it scrapes on.
  for (const [steer, scrapes] of [[{ x: 0, y: -1, fast: false }, false], [{ x: -.7, y: -.7, fast: false }, true]]) {
    d = new Duel(); d.shoals.schools.length = 0; put(d.fish, 1300, ARENA.y0 + 60, -Math.PI / 2);
    const hits = run(d, 1.6, steer, idle).filter(e => e.who === 'fish' && (e.kind === 'bump' || e.kind === 'scrape'));
    assert.ok(hits.filter(e => e.kind === 'bump').length === 1 && hits[0].kind === 'bump' && hits[0].k > .3, JSON.stringify(hits));
    assert.equal(hits.length > 3, scrapes, JSON.stringify(hits));
  }

  // Outside the turn both answer at once, stay about where they are, and nothing counts.
  d = new Duel();
  const still = { x: d.fish.x, y: d.fish.y }, hx = d.hunter.x, ate = d.shoals.schools.flatMap(s => s.fish)[0], swam = ate.phase;
  for (let i = 0; i < 360; i++) d.drift(dt, { x: 0, y: 1, fast: i % 20 === 0 }, { x: 1, y: 0, fast: i % 20 === 0 });
  assert.ok(d.fish.y > still.y + 8 && d.hunter.x > hx + 8, 'did not answer its player');
  assert.ok(Math.hypot(d.fish.x - still.x, d.fish.y - still.y) < 40 && d.hunter.x < hx + 40, 'swam off before the turn');
  assert.ok(d.left === TURN && d.fish.bubbles === 1 && !d.events.length && !d.eaten && d.hunter.stage === 'swim', 'something counted outside the turn');
  assert.ok(ate.phase > swam, 'the sea stood still');
  d.tick(dt, { x: 0, y: 1, fast: true }, idle);
  assert.ok(d.left < TURN);

  // Jaws resting on the fish do nothing until they have opened and it has lunged.
  d = later();
  put(d.hunter, 1100, 1110); put(d.fish, 1124, 1110);
  assert.ok(!run(d, 2, idle, idle).some(e => e.kind === 'caught' || e.kind === 'bitten'), 'bitten without a lunge');
  // Late in the day, so that it is the end.
  d.elapsed = TURN - BITE;
  const bite = run(d, 1, idle, i => i === 1 ? go : idle);
  assert.deepEqual(bite.filter(e => e.kind !== 'eat').map(e => e.kind), ['warn', 'lunge', 'caught']);
  near(bite.find(e => e.kind === 'caught').at - bite[0].at, hammerhead.warns, 'warning before a bite');
  assert.equal(d.over, 'caught');
  const { left } = d;
  d.tick(dt, go, go);
  assert.ok(d.left === left && !d.events.length, 'the turn went on after the bite');
  d.drift(dt, idle, idle);
  assert.ok(d.over === 'caught' && d.left === left && !d.events.length);

  // With sun to spare a bite takes that, and the turn waits behind the jaws. Then all is as it opened, but for the count and the sea.
  const bitten = (left, eaten = 0) => {
    const d = later();
    put(d.hunter, 1100, 1110); put(d.fish, 1124, 1110);
    d.count = eaten;
    d.hunter.begin('burst', .5);
    // The clock runs on by a step before the jaws are looked at.
    d.elapsed = TURN - left - dt;
    d.tick(dt, idle, idle);
    return d;
  };
  const opened = new Duel(), places = d => [d.fish.x, d.fish.y, d.fish.heading, d.fish.speed, d.fish.bubbles, d.hunter.x, d.hunter.y, d.hunter.heading, d.hunter.speed, d.hunter.stage, d.hunter.jaws];
  d = bitten(50, 9);
  assert.deepEqual([kinds(d).at(-1), d.bitten, d.over], ['bitten', true, '']);
  const [held, count, sea] = [d.left, d.eaten, d.shoals.schools.map(s => s.fish.length)];
  d.tick(dt, go, go);
  assert.ok(d.left === held && !d.events.length, 'the turn went on inside the jaws');
  d.resume();
  near(held - d.left, BITE, 'sun a bite takes');
  assert.ok(count >= 9 && d.eaten === count, `${d.eaten} left of ${count} eaten`);
  assert.deepEqual(d.shoals.schools.map(s => s.fish.length), sea, 'a bite changed the sea');
  assert.deepEqual(places(d), places(opened), 'not back where a turn opens');
  const { left: after } = d;
  d.resume();
  assert.equal(d.left, after, 'one bite took the sun twice');
  // A button held all the way through is not a press, and the first lunge has to wait.
  for (let i = 0; i < 30; i++) d.drift(dt, go, go);
  assert.equal(d.left, after);
  assert.ok(!run(d, .5, go, go).some(e => e.kind !== 'eat'), 'a button held through a bite was a press');
  assert.ok(d.hunter.bubbles < .02, 'the hunter kept its air through a bite');
  d.hunter.air = hammerhead.bubbles;
  const again = run(d, 7, idle, i => ({ ...idle, fast: i % 6 === 0 })).find(e => e.kind === 'warn');
  assert.ok(Math.abs(again.at + .5 - 6) < .12, `the first lunge after a bite came at ${(again.at + .5).toFixed(2)} s`);
  // One that would leave next to nothing is the end, and so is the third.
  assert.deepEqual([BITE, BITE + 2.99, BITE + 3.01].map(left => { const d = bitten(left); return [d.over, d.bitten]; }), [['caught', false], ['caught', false], ['', true]]);
  d = bitten(TURN - 1);
  for (let n = 2; n < 4; n++) {
    d.resume();
    assert.ok(!d.over && !d.bitten);
    put(d.hunter, 1100, 1110); put(d.fish, 1124, 1110);
    d.hunter.begin('burst', .5);
    d.tick(dt, idle, idle);
    assert.deepEqual([d.over, d.bitten], n < 3 ? ['', true] : ['caught', false], `bite ${n}`);
  }
  // At dusk it is the jaws that end it.
  assert.equal(bitten(0).over, 'caught');

  // The lane shown before a lunge is where the lunge goes, whichever way that is, and from the moment the jaws begin to open.
  let bent = 0;
  for (const [x, y] of [[1170, 1180], [1200, 1290]]) for (let way = -3; way < 3.2; way += .3) {
    d = later();
    put(d.fish, 1400, 1080); put(d.hunter, x, y, way);
    const ahead = { x: Math.cos(way), y: Math.sin(way), fast: false }, { hunter: h } = d;
    run(d, .4, idle, ahead);
    assert.equal(h.opened, 0);
    d.tick(dt, idle, { ...ahead, fast: true });
    const was = [h.x, h.y, h.stage, h.bubbles], lane = laneOf(h, d.fish.length);
    assert.ok(lane.preview && lane.long > 0);
    assert.deepEqual([h.x, h.y, h.stage, h.bubbles], was, 'looking ahead moved it');
    if (lane.reaches.length > 1) bent++;
    let off = 0;
    while (h.stage === 'aim' || h.stage === 'warn' || h.stage === 'burst') {
      const nose = { x: h.x + Math.cos(h.heading) * h.length * .41, y: h.y + Math.sin(h.heading) * h.length * .41 };
      let least = Infinity;
      for (let a = 0; a <= lane.long; a++) { const p = placeIn(lane, a); least = Math.min(least, Math.hypot(p.x - nose.x, p.y - nose.y)); }
      off = Math.max(off, least);
      d.tick(dt, idle, ahead);
      if (d.over) break;
    }
    assert.ok(off < 3, `a lunge ${way.toFixed(1)} from ${x}, ${y} left its lane by ${off.toFixed(1)}`);
  }
  assert.ok(bent > 0, 'no lunge met a bank');

  // Hold to line up a lunge. Both players see the path, but the water stays still until release.
  const linedUp = (x = 1190, y = 1110, heading = 0) => {
    const d = later();
    put(d.hunter, 1100, 1110);
    put(d.fish, x, y, heading);
    d.tick(dt, idle, go);
    return d;
  };
  d = linedUp();
  assert.ok(!run(d, 2, idle, go).some(e => e.kind !== 'eat'));
  assert.ok(d.lane.preview && d.hunter.stage === 'aim' && d.hunter.jaws === 0);
  assert.deepEqual([d.hunter.bubbles, d.fish.x, d.fish.y], [1, 1190, 1110]);
  const end = placeIn(d.lane, d.lane.long);
  run(d, .3, idle, { ...go, y: 1 });
  assert.ok(placeIn(d.lane, d.lane.long).y > end.y + 20, 'the preview did not follow the turn');
  d.tick(dt, idle, idle);
  assert.ok(!d.lane.preview && kinds(d).includes('warn') && d.hunter.bubbles === .5);
  d = linedUp();
  d.cancelAim();
  run(d, .6, idle, go);
  assert.ok(!d.lane && d.hunter.stage === 'swim', 'the held button aimed again after cancelling');
  d.tick(dt, idle, idle);
  assert.ok(!d.lane && d.hunter.stage === 'swim' && d.hunter.bubbles === 1, 'letting go after cancelling spent a bubble');
  d.tick(dt, idle, go);
  assert.ok(d.lane.preview, 'could not aim again after cancelling');
  d.tick(dt, idle, idle);
  d.cancelAim();
  assert.equal(d.hunter.stage, 'warn', 'a committed attack was cancelled');
  d = later();
  d.hunter.begin('spent', .05);
  d.tick(dt, idle, go);
  d.cancelAim();
  run(d, .1, idle, idle);
  assert.equal(d.hunter.stage, 'swim', 'a cancelled press fired as the hunter recovered');

  // The ripples carry a resting fish part of a body length, only before launch.
  d = linedUp();
  run(d, .25, idle, idle);
  const earlyPull = 1190 - d.fish.x;
  run(d, hammerhead.warns - .25, idle, idle);
  const pulled = d.fish.x;
  assert.ok(d.lane && 1190 - pulled > orange.length / 2 && 1190 - pulled < orange.length * 2 / 3);
  assert.ok(earlyPull > 0 && earlyPull < (1190 - pulled) / 3, 'the strongest tug should come late');
  assert.deepEqual([d.fish.y, d.fish.speed], [1110, 0]);
  run(d, .1, idle, idle);
  assert.ok(d.hunter.bursting && !d.lane && d.fish.x === pulled, 'still pulling during the lunge');
  for (const sign of [-1, 1]) {
    d = linedUp(1190, 1110 + sign * 14);
    run(d, hammerhead.warns, idle, idle);
    const off = (d.fish.y - 1110) * sign;
    assert.ok(14 > d.lane.wide && off < d.lane.wide && off > 11, 'expected a small tug across the edge');
    assert.equal(d.fish.speed, 0);
  }
  for (const [x, y] of [[1110, 1110], [1190, 1133], [1290, 1110]]) {
    d = linedUp(x, y);
    run(d, hammerhead.warns, idle, idle);
    assert.deepEqual([d.fish.x, d.fish.y], [x, y], 'pulled outside the ripples');
  }

  // Even a full fish can see the warning, wait a quarter second and dash across it at full speed.
  d = linedUp(1190, 1110, Math.PI / 2);
  d.fish.belly = 10;
  run(d, .25, idle, idle);
  const start = d.fish.x, across = { x: 0, y: 1, fast: true };
  run(d, hammerhead.warns - .25, across, idle);
  assert.ok(start < 1190 && d.fish.x === start && d.fish.y > 1110 + orange.length && d.fish.bursting);
  assert.ok(run(d, hammerhead.burst.lasts + .1, across, idle).some(e => e.kind === 'miss'));

  // A miss, and what it costs. Holding the button again during the lunge doesn't repeat it.
  d = later();
  put(d.fish, 1450, 1050); put(d.hunter, 1000, 1110);
  const east = fast => ({ x: 1, y: 0, fast });
  d.tick(dt, idle, east(true));
  const lunge = run(d, hammerhead.warns, idle, i => east(i > 1));
  assert.ok(d.hunter.jaws === 1, 'jaws not open as the lunge begins');
  lunge.push(...run(d, hammerhead.burst.lasts, idle, east(true)).map(e => ({ ...e, at: e.at + hammerhead.warns })));
  lunge.push(...run(d, .1, idle, east(true)).map(e => ({ ...e, at: e.at + hammerhead.warns + hammerhead.burst.lasts })));
  assert.deepEqual(lunge.map(e => e.kind), ['warn', 'lunge', 'miss']);
  near(lunge[2].at - lunge[1].at, hammerhead.burst.lasts, 'length of a lunge');
  assert.ok(run(d, hammerhead.spent - .15, idle, east(false)).length === 0);
  assert.ok(d.hunter.stage === 'spent' && d.hunter.speed < hammerhead.cruise * .75, `${d.hunter.speed.toFixed(0)} after a miss`);
  assert.equal(d.hunter.jaws, 0, 'jaws still open after a miss');
  run(d, 1.6, idle, east(false));
  assert.ok(d.hunter.stage === 'swim' && d.hunter.speed > hammerhead.cruise * .8, 'never got its speed back');

  // Bubbles: one each, none left, and one back after a while.
  d = new Duel();
  put(d.hunter, 950, 1280); put(d.fish, 1200, 1110);
  assert.equal(d.fish.bubbles, 1);
  const spend = orange.bubbles + 1, taps = run(d, spend * .3, i => ({ x: Math.floor(i / 18) % 2 ? 1 : -1, y: 0, fast: i % 18 === 1 }), idle).filter(e => e.who === 'fish');
  assert.deepEqual(taps.map(e => e.kind), [...Array(orange.bubbles).fill('dash'), 'tired']);
  assert.ok(d.fish.bubbles < 1 / orange.bubbles);
  run(d, orange.refill, idle, idle);
  assert.ok(run(d, .1, go, idle).some(e => e.kind === 'dash'), 'no bubble came back');
  run(d, orange.refill * orange.bubbles + 1, idle, idle);
  assert.equal(d.fish.bubbles, 1, 'bubbles did not fill up');

  // Thin water lets the fish in and keeps the hunter out, without holding on to it.
  d = new Duel();
  put(d.hunter, 1240, 1190); put(d.fish, 1300, 1190);
  let thin = 99;
  for (let i = 0; i < 300; i++) {
    d.tick(dt, to(d.fish, { x: 1420, y: 1190 }), to(d.hunter, { x: 1420, y: 1190 }));
    thin = Math.min(thin, depthOf(d.fish.x, d.fish.y));
    assert.ok(depthOf(d.hunter.x, d.hunter.y) >= hammerhead.least, 'the hammerhead swam into thin water');
  }
  assert.ok(thin < hammerhead.least, 'the fish could not get into thin water');
  const bank = d.hunter.x;
  run(d, 2, idle, { x: -1, y: 0, fast: false });
  assert.ok(d.hunter.x < bank - 40, 'the hammerhead stuck to the bank');

  // Pushed every way there is, neither leaves the view or its water.
  d = new Duel();
  for (let i = 0; i < 1200 && !d.over; i++) {
    const a = Math.floor(i / 70) * 2.4;
    d.tick(dt, { x: Math.cos(a), y: Math.sin(a), fast: i % 40 === 0 }, { x: Math.cos(a + 2), y: Math.sin(a + 2), fast: i % 90 === 0 });
    for (const s of [d.fish, d.hunter]) assert.ok(s.fits(s.x, s.y), 'somewhere it cannot be');
  }

  // Eating.
  d = new Duel();
  const prey = d.shoals.schools.flatMap(s => s.fish).find(f => f.above.len < orange.length && d.fish.fits(f.x - 9, f.y));
  assert.ok(prey, 'nothing to eat at the start');
  put(d.fish, prey.x - 9, prey.y);
  d.fish.deep = prey.deep;
  d.tick(dt, idle, idle);
  assert.deepEqual([kinds(d), d.eaten], [['eat'], 1]);

  // What it ate fills it, and is digested one at a time. Only while the turn goes on.
  assert.equal(d.fish.belly, 1);
  d.shoals.schools.length = 0;
  d.drift(dt, idle, idle);
  assert.equal(d.fish.belly, 1, 'digested outside the turn');
  d.fish.belly = 2;
  run(d, 1.5, idle, idle);
  assert.ok(Math.abs(d.fish.belly - 1) < .02, `${d.fish.belly.toFixed(2)} left of two after 1.5 s`);
  run(d, 1.6, idle, idle);
  assert.equal(d.fish.belly, 0, 'never empty again');
  // It gets no fuller than it can look.
  for (let i = 0; i < 25; i++) d.fish.fill();
  assert.deepEqual([d.fish.belly, d.fish.full], [10, 1]);

  // The fuller it is the slower it swims, down to half: at six the hammerhead keeps up. A dash is as fast as ever.
  const swims = (belly, fast = false) => {
    const s = new Swimmer(orange, ARENA, 1000, 1110, 0);
    let far = 0, top = 0;
    for (let i = 0; i < 120; i++) {
      s.belly = belly;
      s.tick(dt, { x: 1, y: 0, fast: fast && i === 60 });
      far += s.speed;
      top = Math.max(top, s.speed);
    }
    return fast ? top : far;
  };
  const free = swims(0);
  for (const [belly, share] of [[2, .9], [6, .7], [10, .5], [40, .5]]) assert.ok(Math.abs(swims(belly) / free - share) < .02, `${(swims(belly) / free).toFixed(2)} of its cruise with ${belly} in it`);
  assert.ok(orange.cruise * .7 < hammerhead.cruise && orange.cruise * .9 > hammerhead.cruise, 'the hammerhead cruises outside what a belly does to the fish');
  assert.ok(Math.abs(swims(20, true) - swims(0, true)) < 2, 'a full belly slowed its dash');
  assert.ok(swims(20, true) > 200);
  const ahead = new Swimmer(orange, ARENA, 1000, 1110, 0);
  ahead.belly = 4;
  ahead.tick(dt, { x: 1, y: 0, fast: true });
  const holds = ahead.belly;
  assert.ok(ahead.foresee().length > 5 && ahead.belly === holds, 'looking ahead digested its food');

  // The hunter's food is what is too big for the fish, which gets nothing from it; the small ones are never the hunter's.
  /** Leaves one fish in the sea, of that length, at the nose of `who`. */
  const dish = new Duel().shoals.schools.flatMap(s => s.fish)[0], { school } = dish;
  const serve = (d, who, len) => {
    dish.above = { ...dish.above, len };
    d.shoals.schools.splice(0, Infinity, school);
    school.fish.splice(0, Infinity, dish);
    const s = d[who];
    Object.assign(dish, { x: s.x + Math.cos(s.heading) * s.length * .41, y: s.y + Math.sin(s.heading) * s.length * .41, deep: s.deep });
  };
  for (const [len, eaten] of [[21.9, false], [22, true], [40, true]]) {
    d = new Duel();
    put(d.hunter, 1100, 1110); put(d.fish, 1450, 1050);
    serve(d, 'hunter', len);
    assert.equal(d.food.includes(dish), eaten);
    d.tick(dt, idle, idle);
    assert.equal(kinds(d).includes('meal'), eaten, `the hunter and a fish of ${len}`);
    assert.equal(d.shoals.schools.some(s => s.fish.includes(dish)), !eaten);
    assert.equal(Math.round(d.hunter.bubbles * hammerhead.bubbles), +eaten, 'a meal is one bubble');
    assert.equal(d.eaten, 0);
    d = new Duel();
    put(d.fish, 1200, 1110); put(d.hunter, 950, 1280);
    serve(d, 'fish', len);
    d.tick(dt, idle, idle);
    assert.equal(d.eaten, +!eaten, `the fish and a fish of ${len}`);
  }
  // Two bubbles and no more: with both there it leaves the rest be. Nor does it eat with its jaws open for a lunge.
  d = new Duel();
  put(d.hunter, 1100, 1110); put(d.fish, 1450, 1050);
  for (let i = 0; i < 4; i++) { serve(d, 'hunter', 30); d.tick(dt, idle, idle); assert.equal(kinds(d).includes('meal'), i < 2); }
  assert.deepEqual([d.hunter.bubbles, d.food.length], [1, 0]);
  d = later();
  put(d.hunter, 1100, 1110); put(d.fish, 1450, 1050);
  d.tick(dt, idle, go);
  d.tick(dt, idle, idle);
  assert.equal(d.hunter.stage, 'warn');
  while (d.hunter.stage === 'warn' || d.hunter.stage === 'burst') {
    serve(d, 'hunter', 30);
    d.tick(dt, idle, idle);
    assert.ok(d.hunter.stage === 'spent' || !kinds(d).includes('meal'), 'ate in the middle of a lunge');
  }

  // However well it eats, it can't lunge before the opening is over, and then it can at once. The same goes for any wait it is given.
  for (const wait of [10, 6]) {
    d = new Duel();
    if (wait !== 10) d.hunter.rest(wait);
    put(d.hunter, 1100, 1110); put(d.fish, 1450, 1050);
    const first = run(d, wait + .5, idle, i => { if (i < 3) serve(d, 'hunter', 30); return { ...idle, fast: i % 2 === 0 }; }).filter(e => e.who === 'hunter' || e.kind === 'warn' || e.kind === 'meal');
    assert.equal(first.filter(e => e.kind === 'meal').length, 2, 'could not fill up meanwhile');
    assert.ok(first.some(e => e.kind === 'tired'), 'a press in vain was not answered');
    near(first.find(e => e.kind === 'warn').at, wait, 'first lunge');
  }

  // A hunter that eats all it can doesn't eat the sea bare: another school comes for each, from out of sight.
  d = new Duel();
  const met = new Set(d.shoals.schools);
  let bare = 0, longest = 0, meals = 0;
  while (!d.over) {
    const h = d.hunter, inView = f => f.x > ARENA.x0 && f.x < ARENA.x1 && f.y > ARENA.y0 && f.y < ARENA.y1;
    h.air = 0;
    const food = d.food.filter(inView), next = food.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
    bare = food.length ? 0 : bare + dt;
    longest = Math.max(longest, bare);
    d.tick(dt, idle, next ? to(h, next) : idle);
    meals += kinds(d).filter(k => k === 'meal').length;
    for (const s of d.shoals.schools) if (!met.has(s)) { met.add(s); assert.ok(!inView(s), 'a school appeared in plain sight'); }
  }
  assert.ok(meals >= 5 && longest < 5, `${meals} meals, and nothing to eat for ${longest.toFixed(1)} s`);

  // Food comes back in a view that never moves, and swims in rather than appearing.
  d = new Duel();
  const known = new Set();
  d.shoals.schools.length = 0;
  put(d.hunter, 945, 1285);
  for (let i = 0; i < 1200; i++) {
    d.tick(dt, idle, idle);
    for (const s of d.shoals.schools) if (!known.has(s)) {
      known.add(s);
      assert.ok(s.x < ARENA.x0 || s.x > ARENA.x1 || s.y < ARENA.y0 || s.y > ARENA.y1, 'a school appeared in plain sight');
    }
  }
  const back = d.shoals.schools.flatMap(s => s.fish).filter(f => f.above.len < orange.length && d.fish.fits(f.x, f.y)).length;
  assert.ok(back >= 5, `only ${back} fish came back`);

  // Dusk.
  d = new Duel();
  const day = run(d, TURN + 1, idle, idle).filter(e => e.kind === 'dusk');
  assert.equal(day.length, 1);
  near(day[0].at, TURN, 'dusk');
  assert.deepEqual([d.over, d.left], ['dusk', 0]);

  // A match. Ends each turn at once, with a count of its own.
  const play = (m, eaten) => { m.duel.count = eaten; m.duel.elapsed = TURN; m.tick(dt, [idle, idle]); assert.equal(m.duel.over, eaten > (m.mark ?? Infinity) ? 'won' : 'dusk'); };
  const m = new Match();
  assert.deepEqual([m.turn, m.fish, m.hunter, m.mark, m.winner], [1, 0, 1, null, null]);
  m.next();
  assert.equal(m.turn, 1, 'swapped sides in the middle of a turn');
  const was = m.duel.fish.x;
  for (let i = 0; i < 60; i++) m.tick(dt, [{ x: 0, y: 1, fast: false }, idle]);
  assert.ok(m.duel.fish.speed > 30 && m.duel.hunter.speed === 0 && Math.abs(m.duel.fish.x - was) < 60, 'player 0 should steer the fish');
  m.duel.fish.belly = 6;
  play(m, 7);
  assert.ok(!m.done && m.winner === null);
  m.next();
  assert.deepEqual([m.turn, m.fish, m.hunter, m.mark, m.counts], [2, 1, 0, 7, [7, 0]]);
  assert.equal(m.duel.fish.belly, 0, 'the second fish began with the first one\'s belly');
  play(m, 9);
  assert.deepEqual([m.done, m.winner, m.counts], [true, 1, [7, 9]]);
  m.next();
  assert.deepEqual([m.turn, m.fish, m.counts, m.done], [1, 1, [0, 0], false], 'the other player should start the next match');
  play(m, 4); m.next(); play(m, 4);
  assert.equal(m.winner, 'draw');

  // The second turn is over the moment its fish has one more than the first, and not at as many. The first has nothing to beat.
  const against = (mark, eaten) => { const m = new Match(); m.duel.count = 99; m.tick(dt, [idle, idle]); assert.ok(!m.duel.over, 'won the first turn'); play(m, mark); m.next(); m.duel.count = eaten; m.tick(dt, [idle, idle]); return m; };
  for (const mark of [0, 7]) {
    let w = against(mark, mark);
    assert.deepEqual([w.duel.over, w.done, w.winner], ['', false, null], `a draw at ${mark} ended the match`);
    w.duel.count++;
    w.tick(dt, [idle, idle]);
    assert.deepEqual([kinds(w.duel), w.done, w.winner, w.counts], [['won'], true, 1, [mark, mark + 1]]);
    assert.ok(w.duel.left > TURN - 1, 'time went by');
    w.next();
    assert.deepEqual([w.turn, w.fish, w.mark, w.duel.over], [1, 1, null, '']);
    // Jaws that shut in the same moment come too late.
    w = against(mark, mark);
    const { fish: f, hunter: h } = w.duel;
    put(h, 1100, 1110); put(f, 1124, 1110);
    h.begin('burst', .5);
    w.duel.count++;
    w.tick(dt, [idle, idle]);
    assert.deepEqual([w.duel.over, w.duel.bitten, w.winner], ['won', false, 1]);
  }
  console.log('Passed two-player turns, lunges, bites, bubbles, thin water, returning schools and matches.');
}
