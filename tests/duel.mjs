import assert from 'node:assert/strict';

export async function testDuel(load) {
  const { Duel, Match, ARENA, TURN } = await load('duel');
  const { KINDS, Swimmer } = await load('swimmer');
  const { laneOf, placeIn } = await load('lane');
  const { depthOf } = await load('ground');
  const dt = 1 / 60, { hammerhead, orange } = KINDS;
  const idle = { x: 0, y: 0, fast: false }, go = { x: 0, y: 0, fast: true };
  const to = (a, b, fast = false) => { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d, fast }; };
  const put = (s, x, y, heading = 0) => { assert.ok(s.fits(x, y), `no room at ${x}, ${y}`); Object.assign(s, { x, y, heading, vx: 0, vy: 0 }); };
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < dt * 1.5, `${what}: ${a.toFixed(3)}, not ${b}`);
  const kinds = d => d.events.map(e => e.kind);
  /** Ticks for some seconds, and gives when each thing happened. */
  const run = (d, secs, fish, hunter) => {
    const seen = [];
    for (let i = 1; i <= Math.round(secs / dt); i++) {
      d.tick(dt, typeof fish === 'function' ? fish(i) : fish, typeof hunter === 'function' ? hunter(i) : hunter);
      for (const e of d.events) seen.push({ ...e, at: i * dt });
    }
    return seen;
  };

  // The start, in views of every size: room for both, and the hunter, which could lunge at once, has some way to go first.
  let d;
  for (const [w, h] of [[545, 300], [600, 330], [700, 380], [545, 380], [700, 300]]) {
    d = new Duel(31, { x0: 1200 - w / 2, x1: 1200 + w / 2, y0: 1165 - h / 2, y1: 1165 + h / 2 });
    assert.ok(d.fish.fits(d.fish.x, d.fish.y) && d.hunter.fits(d.hunter.x, d.hunter.y), `no room to start in ${w} x ${h}`);
    assert.ok(d.hunter.ready && d.hunter.wound === 0, 'the hunter began half wound up, or could not lunge');
    const reach = hammerhead.length * .5 + orange.length * .5 + hammerhead.burst.speed * hammerhead.burst.lasts;
    assert.ok(Math.hypot(d.hunter.x - d.fish.x, d.hunter.y - d.fish.y) > reach * 1.5, `one lunge could end it as it begins in ${w} x ${h}`);
    const rush = run(d, 45, idle, i => {
      // Close in, then only turn to face it: its jaws can't reach what is under its belly.
      const far = Math.hypot(d.hunter.x - d.fish.x, d.hunter.y - d.fish.y), { x, y } = to(d.hunter, d.fish), k = far > 90 ? 1 : .02;
      return { x: x * k, y: y * k, fast: far < 100 && !d.sighted };
    });
    const caught = rush.find(e => e.kind === 'bitten');
    assert.ok(caught, 'a hunter who lines up on a resting fish should catch it');
    assert.ok(caught.at > 3, `caught ${caught.at.toFixed(1)} s after the start`);
  }

  // It is told once that a fish has air again, which nothing but time brings. A hunter needs none, however often it lunges.
  d = new Duel(); d.fish.air = .5;
  const airs = run(d, 8, idle, i => ({ ...idle, fast: i % 6 < 3 })).filter(e => e.kind === 'air' || e.kind === 'tired');
  assert.deepEqual(airs.map(e => `${e.who} ${e.kind}`), ['fish air'], 'the hunter ran out of something');
  near(airs[0].at, orange.refill / 2, 'air for the fish');

  // Straight at the edge it knocks once. Along it, it scrapes on.
  for (const [steer, scrapes] of [[{ x: 0, y: -1, fast: false }, false], [{ x: -.7, y: -.7, fast: false }, true]]) {
    d = new Duel(); d.shoals.schools.length = 0; put(d.fish, 1300, ARENA.y0 + 60, -Math.PI / 2);
    const hits = run(d, 2, steer, idle).filter(e => e.who === 'fish' && (e.kind === 'bump' || e.kind === 'scrape'));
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

  // Before the turn the hunter's button shows what it does: held, nothing; let go of, the jaws open and snap shut, once for each press, and that is all.
  d = new Duel();
  const calm = (n, hunter, fish = idle) => { const seen = []; for (let i = 0; i < n; i++) { d.drift(dt, fish, hunter); seen.push({ kinds: kinds(d), jaws: d.hunter.jaws, stage: d.hunter.stage }); } return seen; };
  const { x: hunterX, y: hunterY } = d.hunter;
  assert.ok(calm(60, go, go).every(s => !s.kinds.length && !s.jaws && s.stage === 'swim'), 'a button held down did something');
  for (let i = 0; i < 2; i++) {
    const snap = calm(60, idle);
    assert.deepEqual(snap.flatMap((s, i) => s.kinds.map(kind => [kind, i])), [['snap', 0]]);
    near(snap.filter(s => s.jaws === 1).length * dt, hammerhead.warns - .12, 'jaws wide open');
    assert.ok(snap.at(-1).jaws === 0 && snap.every(s => s.stage === 'swim'), 'the jaws did not shut again, or it lunged');
    calm(5, go);
  }
  assert.deepEqual([d.hunter.bubbles, d.hunter.x, d.hunter.y, d.left, d.lane, d.sighted], [1, hunterX, hunterY, TURN, null, false], 'a snap cost something');
  // It is ready for the first press of the turn.
  d.drift(dt, idle, idle);
  calm(60, idle);
  assert.deepEqual(run(d, .1, idle, i => (i < 3 ? go : idle)).filter(e => e.kind !== 'eat').map(e => [e.kind, Math.round(e.at / dt)]), [['warn', 3]]);
  // One held down as the turn ends is let go of without a snap.
  d = new Duel(); run(d, .2, idle, go); d.elapsed = TURN; d.tick(dt, idle, go);
  assert.equal(d.over, 'dusk');
  assert.ok(calm(30, idle).every(s => !s.kinds.length && !s.jaws), 'snapped after the turn');

  // Jaws resting on the fish do nothing until they have opened and it has lunged.
  d = new Duel();
  put(d.hunter, 1100, 1110); put(d.fish, 1124, 1110);
  assert.ok(!run(d, 2, idle, idle).some(e => e.kind === 'caught' || e.kind === 'bitten'), 'bitten without a lunge');
  const noon = d.left, bite = run(d, 1, idle, i => i === 1 ? go : idle);
  assert.deepEqual(bite.filter(e => e.kind !== 'eat' && e.kind !== 'spilt' && e.kind !== 'settled').map(e => e.kind), ['warn', 'lunge', 'bitten']);
  near(bite.find(e => e.kind === 'bitten').at - bite[0].at, hammerhead.warns, 'warning before a bite');
  // It costs no time and the turn goes on, with both where they are. What else it takes is in spill.mjs.
  assert.equal(d.over, '');
  near(noon - d.left, 1, 'sun a bite takes');
  assert.ok(Math.hypot(d.hunter.x - d.fish.x, d.hunter.y - d.fish.y) < 60, 'a bite put them back at their starts');
  // The hunter chews, slow, but not for as long as it is after a miss.
  assert.equal(d.hunter.stage, 'spent', 'the hunter did not chew');
  let chews = 1 - bite.find(e => e.kind === 'bitten').at;
  while (d.hunter.stage === 'spent') { d.tick(dt, idle, idle); chews += dt; }
  assert.ok(chews > 1 && chews < hammerhead.spent - .3, `chewed for ${chews.toFixed(2)} s`);

  // The lane shown before a lunge is where the lunge goes, whichever way that is, and from the moment the jaws begin to open.
  let bent = 0;
  for (const wound of [1, .4, 0]) for (const [x, y] of [[1170, 1180], [1200, 1290]]) for (let way = -3; way < 3.2; way += .3) {
    d = new Duel();
    put(d.fish, 1400, 1080); put(d.hunter, x, y, way);
    const ahead = { x: Math.cos(way), y: Math.sin(way), fast: false }, { hunter: h } = d;
    run(d, .4, idle, ahead);
    assert.equal(h.opened, 0);
    d.tick(dt, idle, { ...ahead, fast: true });
    h.wound = wound;
    const was = [h.x, h.y, h.stage, h.wound], lane = laneOf(h, d.fish.length);
    assert.ok(lane.preview && lane.long > 0);
    assert.deepEqual([h.x, h.y, h.stage, h.wound], was, 'looking ahead moved it');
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
    assert.ok(off < 3, `a lunge ${way.toFixed(1)}, ${wound} wound up, from ${x}, ${y} left its lane by ${off.toFixed(1)}`);
  }
  assert.ok(bent > 0, 'no lunge met a bank');

  // As the jaws open the stick curls the lunge, and the outline with it. Once it is off, the stick does nothing: it goes its whole way along the outline.
  const at = way => ({ x: Math.cos(way), y: Math.sin(way), fast: false });
  const lungeWith = (warn, off = warn) => {
    const d = new Duel(), { hunter: h } = d;
    put(d.fish, 1450, 1050); put(h, 1000, 1110);
    d.tick(dt, idle, { x: 1, y: 0, fast: true });
    h.wound = 1;
    let lane, i = 0, from = 0;
    while (!h.bursting) { d.tick(dt, idle, typeof warn === 'function' ? warn(i++ * dt) : warn); if (d.lane) lane = d.lane; }
    const { x, y, curl } = h;
    while (h.bursting) {
      d.tick(dt, idle, off);
      const nx = h.x + Math.cos(h.heading) * h.length * .41, ny = h.y + Math.sin(h.heading) * h.length * .41;
      let least = Infinity;
      for (let a = 0; a <= lane.long; a++) { const p = placeIn(lane, a); least = Math.min(least, Math.hypot(p.x - nx, p.y - ny)); }
      from = Math.max(from, least);
    }
    assert.ok(from < 3, `a curled lunge left its outline by ${from.toFixed(1)}`);
    return { far: Math.hypot(h.x - x, h.y - y), way: Math.atan2(h.y - y, h.x - x), faces: h.heading, curl };
  };
  const whole = lungeWith(at(0));
  assert.ok(Math.abs(whole.faces) < .02 && whole.curl === 0, 'a straight lunge bent');
  for (const push of [idle, at(Math.PI / 2), at(-Math.PI / 2), at(Math.PI)]) {
    const straight = lungeWith(at(0), push), curled = lungeWith(at(1), push);
    assert.ok(Math.abs(straight.far - whole.far) < 2 && Math.abs(straight.faces) < .02, 'the stick had a say in a lunge that was off');
    assert.ok(Math.abs(curled.far - whole.far) < 4 && Math.abs(curled.faces - Math.PI / 4) < .06, `a full curl turned it ${curled.faces.toFixed(2)}`);
  }
  // Pushed at a spot near its way it goes there, both ways alike, and a light push curls it less.
  const near10 = lungeWith(at(.17)), left10 = lungeWith(at(-.17)), light = lungeWith({ x: Math.cos(1) * .5, y: Math.sin(1) * .5, fast: false });
  assert.ok(Math.abs(near10.way - .17) < .06 && Math.abs(near10.way + left10.way) < .01, `aimed at .17, went ${near10.way.toFixed(2)}`);
  assert.ok(light.curl > .2 && light.curl < .5, 'stick tilt did not control the curl');
  // It can feint: one way first, then swing right over. That takes most of the warning, so a flick at the very end doesn't.
  assert.ok(lungeWith(t => at(t < .06 ? 1 : -1)).curl < -.98, 'no time to feint');
  assert.ok(lungeWith(t => at(t < hammerhead.warns - .15 ? 1 : -1)).curl > 0, 'it flipped over with no time to see it');

  // Hold to line up a lunge. Both players see the path, but the water stays still until release.
  const linedUp = (x = 1190, y = 1110, heading = 0, wound = 1) => {
    const d = new Duel();
    put(d.hunter, 1100, 1110);
    put(d.fish, x, y, heading);
    d.tick(dt, idle, go);
    d.hunter.wound = wound;
    return d;
  };
  // The same stick direction can nudge the lane or swing it round. Centre it to hold that line.
  const sweep = (y, fast) => {
    const { hunter } = linedUp();
    for (let i = 0; i < 18; i++) hunter.tick(dt, { x: 0, y, fast });
    const angle = hunter.heading;
    for (let i = 0; i < 7; i++) hunter.tick(dt, { ...idle, fast });
    assert.ok(Math.abs(hunter.heading - angle) < .09, 'aim drifted after centring the stick');
    return angle;
  };
  const lightly = sweep(.2, true), half = sweep(.5, true), full = sweep(1, true);
  assert.ok(lightly > 0 && lightly < full * .2 && half > lightly && half < full * .5, 'stick tilt did not control aim speed');
  assert.ok(full > .45, 'a full push could not swing the lane round');
  near(sweep(-.5, true), -half, 'aim in the other direction');
  // Let go of, it no longer turns where it lies.
  assert.ok(Math.abs(sweep(1, false)) < .01, 'it turned as its jaws opened');
  d = linedUp();
  assert.ok(!run(d, 2, idle, go).some(e => e.kind !== 'eat'));
  assert.ok(d.lane.preview && d.hunter.stage === 'aim' && d.hunter.jaws === 0);
  assert.ok(d.sighted, 'the fish is in the way of the lunge');
  assert.deepEqual([d.hunter.wound, d.fish.x, d.fish.y], [1, 1190, 1110]);
  const end = placeIn(d.lane, d.lane.long);
  run(d, .3, idle, { ...go, y: 1 });
  assert.ok(placeIn(d.lane, d.lane.long).y > end.y + 20, 'the preview did not follow the turn');
  assert.ok(!d.sighted, 'the fish is out of the way of it now');
  d.tick(dt, idle, idle);
  assert.ok(!d.lane.preview && kinds(d).includes('warn') && d.hunter.wound === 1, 'letting go let it unwind');
  d = linedUp();
  d.cancelAim();
  run(d, .6, idle, go);
  assert.ok(!d.lane && d.hunter.stage === 'swim', 'the held button aimed again after cancelling');
  d.tick(dt, idle, idle);
  assert.ok(!d.lane && d.hunter.stage === 'swim', 'letting go after cancelling lunged');
  d.tick(dt, idle, go);
  assert.ok(d.lane.preview && d.hunter.wound < .1, 'could not aim again after cancelling, or kept what it had wound up');
  d.tick(dt, idle, idle);
  d.cancelAim();
  assert.equal(d.hunter.stage, 'warn', 'a committed attack was cancelled');
  d = new Duel();
  d.hunter.begin('spent', .05);
  d.tick(dt, idle, go);
  d.cancelAim();
  run(d, .1, idle, idle);
  assert.equal(d.hunter.stage, 'swim', 'a cancelled press fired as the hunter recovered');

  // The outline is the whole rule: held, it grows from a stub to all of its reach, says so once, and stays. Let go of on the way, the lunge goes as far as it shows.
  d = linedUp(1450, 1050, 0, 0);
  const longs = [d.lane.long], told = [];
  for (let i = 1; i <= 1.5 / dt; i++) { d.tick(dt, idle, go); longs.push(d.lane.long); for (const e of d.events) if (e.kind !== 'eat') told.push([e.kind, i * dt]); }
  assert.ok(longs[0] < hammerhead.length / 2 && Math.max(...longs) > 130 && longs.every((l, i) => !i || l > longs[i - 1] - .5), `the outline went from ${longs[0].toFixed(0)} to ${Math.max(...longs).toFixed(0)}`);
  assert.deepEqual(told.map(([kind]) => kind), ['wound']); near(told[0][1], hammerhead.winds.secs, 'wound up');
  assert.ok(d.lane.full && Math.abs(longs.at(-1) - longs[Math.round(1.1 / dt)]) < 1, 'it went on growing');
  let last = 0;
  for (const held of [0, .25, .5, .75, 1.2]) {
    d = linedUp(1450, 1050, 0, 0); run(d, held, idle, go);
    const { lane, hunter: h } = d, tip = placeIn(lane, lane.long), seen = [];
    while (h.stage !== 'spent') { d.tick(dt, idle, idle); seen.push(...kinds(d)); }
    const nose = h.length * .5, off = Math.hypot(h.x + Math.cos(h.heading) * nose - tip.x, h.y + Math.sin(h.heading) * nose - tip.y);
    assert.ok(off < 8, `held for ${held} s it ended ${off.toFixed(0)} from the tip of its outline`);
    assert.ok(lane.long > last && seen.includes('miss') && h.wound === 0, `held for ${held} s`); last = lane.long;
  }
  // The guest of a match online is shown the same.
  { const guest = new Swimmer(hammerhead, ARENA, 1100, 1110, 0); d = linedUp(1450, 1050, 0, .6); guest.applyState(d.hunter.captureState()); assert.equal(laneOf(guest, orange.length).long, laneOf(d.hunter, orange.length).long); }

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
  d = new Duel();
  put(d.fish, 1450, 1050); put(d.hunter, 1000, 1110);
  const east = fast => ({ x: 1, y: 0, fast });
  d.tick(dt, idle, east(true)); d.hunter.wound = 1;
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
  // The hunter has none to wait for. Pressed while it is slow after a miss and held on to, it winds up as soon as it can.
  d = linedUp(1450, 1050);
  while (d.hunter.stage !== 'spent') d.tick(dt, idle, idle);
  run(d, .3, idle, idle);
  let slow = .3; while (d.hunter.stage === 'spent') { d.tick(dt, idle, go); slow += dt; }
  assert.ok(d.hunter.stage === 'aim' && d.hunter.wound < .05, 'a held button was forgotten'); near(slow, hammerhead.spent, 'slow after a miss');
  // Being slow after a miss is all that a lunge costs, so nobody gets about any faster by lunging, however far it is wound up.
  const pace = hold => {
    const s = new Swimmer(hammerhead, { x0: -1e5, y0: -1e5, x1: 1e5, y1: 1e5 }, 1100, 1110, 0); s.fits = s.swims = () => true;
    for (let i = 0; i < 40 / dt; i++) s.tick(dt, { x: 1, y: 0, fast: hold > 0 && s.wound < hold });
    return (s.x - 1100) / 40;
  };
  const cruising = pace(0);
  for (const hold of [.01, .25, .5, .75, 1]) assert.ok(pace(hold) < cruising * 1.02, `lunging along, ${hold} wound up, it does ${pace(hold).toFixed(0)}, and ${cruising.toFixed(0)} swimming`);

  // The hunter can swim right across the reef and turn back.
  d = new Duel();
  put(d.hunter, 1240, 1190); put(d.fish, 1300, 1190);
  let thin = 99;
  for (let i = 0; i < 300; i++) {
    d.tick(dt, to(d.fish, { x: 1420, y: 1190 }), to(d.hunter, { x: 1420, y: 1190 }));
    thin = Math.min(thin, depthOf(d.hunter.x, d.hunter.y));
  }
  assert.ok(thin < hammerhead.least && d.hunter.x > 1400, 'the hammerhead could not cross the reef');
  const acrossReef = d.hunter.x;
  run(d, 2, idle, { x: -1, y: 0, fast: false });
  assert.ok(d.hunter.x < acrossReef - 40, 'the hammerhead stuck to the reef');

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

  // What it ate fills it, and goes down only while the turn goes on. When is in spill.mjs.
  assert.equal(d.fish.belly, 1);
  d.shoals.schools.length = 0;
  for (let i = 0; i < 240; i++) d.drift(dt, idle, idle);
  assert.deepEqual([d.fish.belly, d.loose], [1, 1], 'it went down outside the turn');
  run(d, 3, idle, idle);
  assert.deepEqual([d.fish.belly, d.loose, d.eaten], [0, 0, 1], 'never empty again');
  // It goes on swelling past ten (balloon.mjs), but ten make it as slow as it gets.
  for (let i = 0; i < 25; i++) d.fish.fill();
  assert.deepEqual([d.fish.belly, d.fish.full], [25, 1]);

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

  // What is too big for the fish it gets nothing from, and the hunter eats nothing but the fish.
  /** Leaves one fish in the sea, of that length, at the nose of `who`. */
  const dish = new Duel().shoals.schools.flatMap(s => s.fish)[0], { school } = dish;
  const serve = (d, who, len) => {
    dish.above = { ...dish.above, len };
    d.shoals.schools.splice(0, Infinity, school);
    school.fish.splice(0, Infinity, dish);
    const s = d[who];
    Object.assign(dish, { x: s.x + Math.cos(s.heading) * s.length * .41, y: s.y + Math.sin(s.heading) * s.length * .41, deep: s.deep });
  };
  for (const [len, eaten] of [[21.9, true], [22, false], [40, false]]) {
    d = new Duel();
    put(d.fish, 1200, 1110); put(d.hunter, 950, 1280);
    serve(d, 'fish', len);
    d.tick(dt, idle, idle);
    assert.equal(d.eaten, +eaten, `the fish and a fish of ${len}`);
    {
      d = new Duel();
      put(d.hunter, 1100, 1110); put(d.fish, 1450, 1050);
      serve(d, 'hunter', len);
      d.tick(dt, idle, idle);
      assert.deepEqual([kinds(d), d.eaten, d.shoals.schools.some(s => s.fish.includes(dish))], [[], 0, true], `the hunter ate a fish of ${len}`);
    }
  }

  // The reef spans several spawning patches. Five nearby bites clear it, even across a patch boundary.
  {
    const match = new Match(), d = match.duel, sea = d.shoals;
    const small = () => sea.schools.flatMap(s => s.fish).filter(f => f.above.len < orange.length && f !== d.gold);
    const feed = (x, y) => {
      put(d.fish, x - 9, y);
      const meal = small()[0], before = d.eaten;
      for (let i = 0; i < 10 && d.eaten === before; i++) {
        Object.assign(meal, { x, y, deep: 6 });
        d.fish.deep = 6;
        d.tick(dt, idle, idle);
      }
      assert.equal(d.eaten, before + 1);
    };
    feed(1100, 1110);
    for (const x of [1320, 1370, 1325, 1365]) feed(x, 1190);
    assert.ok(!sea.depleted(1345, 1190), 'a distant bite counted toward this spot');
    const survivor = small().at(-1);
    Object.assign(survivor, { x: 1385, y: 1190, mood: 'swim' });
    feed(1345, 1190);
    assert.ok(sea.depleted(1345, 1190) && !sea.depleted(1100, 1110));
    assert.ok(sea.has(survivor) && survivor.mood === 'flee', 'the survivors should swim away');
    put(d.fish, 1100, 1110);
    run(d, 18, idle, idle);
    assert.ok(small().every(f => Math.hypot(f.x - 1345, f.y - 1190) > 55), 'the reef filled back up');
    assert.ok(small().some(f => d.fish.fits(f.x, f.y)), 'no food left elsewhere');
    d.elapsed = TURN; match.tick(dt, [idle, idle]); match.next();
    assert.ok(!match.duel.shoals.depleted(1345, 1190), 'the next player inherited an empty reef');
  }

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
  assert.deepEqual(m.wins, [0, 1], 'a draw preserves the series');
  m.next(); play(m, 6); m.next(); play(m, 3);
  m.tick(dt, [idle, idle]);
  assert.deepEqual(m.wins, [1, 1], 'count a completed match once');
  m.next(); play(m, 3); m.next(); play(m, 4);
  assert.deepEqual(m.wins, [2, 1], 'wins follow the player across role swaps');
  assert.deepEqual([new Match().wins, new Match().run], [[0, 0], null], 'the next two start from nothing');

  // Wins on end belong to a player, not an animal. A draw leaves them, and losing says how many that put an end to.
  const series = new Match(), bout = (zero, one) => { if (series.done) series.next(); const first = series.fish; play(series, first ? one : zero); series.next(); play(series, first ? zero : one); return series.run; };
  assert.deepEqual(bout(3, 3), null);
  assert.deepEqual(bout(5, 2), { who: 0, n: 1, ended: 0 });
  assert.deepEqual(bout(5, 2), { who: 0, n: 2, ended: 0 });
  assert.deepEqual(bout(4, 4), { who: 0, n: 2, ended: 0 });
  assert.deepEqual(bout(5, 2), { who: 0, n: 3, ended: 0 });
  assert.deepEqual(bout(1, 6), { who: 1, n: 1, ended: 3 });
  assert.deepEqual([bout(1, 6), series.wins], [{ who: 1, n: 2, ended: 0 }, [3, 2]]);

  // All the fish can eat has a dark line round it, keeps its colours however deep it is, and still shows after dark. What is too big for it has none of that, nor has any where nobody asks for it. One with a light of its own keeps that at night.
  {
    const { Duel: Sea } = await load('duel'), { aboveOf } = await load('fish-above'), { species } = await load('species'), sea = new Sea(), long = KINDS.orange.length, all = sea.shoals.schools.flatMap(s => s.fish), glows = aboveOf(species.find(s => s.genome.variant === 'moonfish'), 14);
    all[0].above = glows; all[1].deep = 90; all[1].above = { ...all[2].above, len: long - 1, lights: null };
    const drawn = (dark, picks) => { const seen = []; sea.shoals.draw({ env: { dark }, sees: () => true, fishShade() {}, halo() {}, foam() {}, under() {}, fish: f => seen.push(f) }, 0, null, picks); return new Map(all.map(f => [f, seen.find(s => s.x === f.x && s.y === f.y)])); };
    const day = drawn(0, long), night = drawn(1, long), plain = drawn(0), food = all.filter(f => f.above.len < long), big = all.filter(f => f.above.len >= long), dim = c => (c & 255) + (c >> 8 & 255) + (c >> 16 & 255) < 180;
    assert.ok(food.length > 40 && big.length > 3 && glows.lights, `${food.length} to eat, ${big.length} too big`);
    assert.ok(food.every(f => { const s = day.get(f); return dim(s.art.outline) && s.down <= 8 && s.deep <= 8 && s.shine > 0; }), 'what it can eat does not stand out');
    assert.ok(big.every(f => !day.get(f).art.outline && !night.get(f).art.outline && day.get(f).down === Math.round(f.deep)), 'what is too big for it looks like food');
    assert.ok([...plain.values()].every(s => !s.art.outline && s.shine === undefined), 'marked without being asked');
    assert.ok(food.every(f => !f.above.lights === !!night.get(f).art.outline && !f.above.lights === night.get(f).shine > 0), 'one that shines lost its light');
    assert.equal(day.get(all[1]).art, drawn(0, long).get(all[1]).art, 'made again each frame');
  }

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
    assert.deepEqual([w.duel.over, kinds(w.duel).includes('bitten'), w.winner], ['won', false, 1]);
  }
  console.log('Passed two-player turns, lunges, bites, bubbles, thin water, returning schools and matches.');
}
