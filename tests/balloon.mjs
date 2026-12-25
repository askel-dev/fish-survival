import assert from 'node:assert/strict';

/** The fish swells with what is in it, and a bite sends it whizzing off like a balloon. */
export async function testBalloon(load) {
  const { Duel, ARENA, TURN } = await load('duel');
  const { flightOf, girthOf, lastsFor, roundOf, SLIM } = await load('balloon');
  const { KINDS, Swimmer } = await load('swimmer');
  const { bites } = await load('hunt');
  const { laneOf } = await load('lane');
  const dt = 1 / 60, idle = { x: 0, y: 0, fast: false }, { length } = KINDS.orange;
  const all = d => d.shoals.schools.flatMap(s => s.fish);

  // Rounder with every fish, less for each than for the last, and far past ten: about twice as big as it was.
  assert.equal(roundOf(0), SLIM);
  for (let n = 1; n <= 30; n++) assert.ok(roundOf(n) > roundOf(n - 1) + .3 && (n < 2 || roundOf(n) - roundOf(n - 1) < roundOf(n - 1) - roundOf(n - 2)), `${n} in it look like ${n - 1}`);
  assert.ok(roundOf(10) * 2 > length * 1.3 && roundOf(20) * 2 > length * 1.75);
  // It is as slow as it was with ten, and no slower with more. It slims within half a second of settling.
  const f = new Swimmer(KINDS.orange, ARENA, 1200, 1110, 0);
  f.fill(5); assert.equal(f.full, .5); f.fill(5); assert.equal(f.full, 1);
  const { girth } = f; f.fill(8); assert.ok(f.full === 1 && f.belly === 18 && f.girth > girth);
  let secs = 0; while (f.belly > 0) { f.tick(dt, idle); secs += dt; }
  assert.ok(secs > 2.7 && secs < 3.05, `slim again after ${secs.toFixed(2)} s`);

  // Jaws bite what is drawn. They never shut in the ball without a bite, nor well clear of it with one, and the outline of a lunge is as wide as that.
  const h = new Swimmer(KINDS.hammerhead, ARENA, 1100, 1110, 0), nose = h.length * .41;
  for (const n of [0, 1, 3, 6, 10, 15, 20]) for (let way = 0; way < 6.2; way += .4) for (const facing of [0, 1, 2.5]) {
    const at = d => bites(-Math.cos(way) * (d + nose), -Math.sin(way) * (d + nose), way, h.length, 0, 0, facing, length, girthOf(n));
    assert.ok(at(roundOf(n)), `the jaws were in a ball of ${n} and missed it`);
    assert.ok(!at(roundOf(n) + 14), `a ball of ${n} was bitten from afar`);
  }
  h.cancelAim(); h.begin('aim', 0);
  assert.ok(Math.abs(laneOf(h, length, girthOf(12)).wide - laneOf(h, length).wide - girthOf(12)) < 1e-9);

  // The more was in it the longer it whizzes and the further it gets about.
  assert.ok(Math.abs(lastsFor(1) - .4) < .01 && lastsFor(2) < .55 && lastsFor(15) >= 1.29 && lastsFor(40) <= 1.31);
  const longOf = ({ spots }) => spots.slice(1).reduce((sum, s, i) => sum + Math.hypot(s.x - spots[i].x, s.y - spots[i].y), 0);
  const turnsOf = ({ spots }) => spots.slice(1).reduce((sum, s, i) => sum + Math.abs(Math.atan2(Math.sin(s.way - spots[i].way), Math.cos(s.way - spots[i].way))), 0);
  let few = 0, many = 0, wild = 0, tame = 0, tried = 0, near = Infinity, bounced = 0, worst = '';
  for (let y = ARENA.y0 + 12; y <= ARENA.y1 - 12; y += 17) for (let x = ARENA.x0 + 12; x <= ARENA.x1 - 12; x += 17) {
    f.x = x; f.y = y;
    if (!f.fits(x, y)) continue;
    const a = tried * 2.4, from = { x: x - Math.cos(a) * 26, y: y - Math.sin(a) * 26 };
    for (const n of [1, 5, 15]) {
      const flight = flightOf(n, x, y, from, tried, (x, y) => f.fits(x, y)), end = flight.spots.at(-1), far = Math.hypot(end.x - from.x, end.y - from.y);
      // Never out of water it can be in, so it can't end anywhere else, nor jump.
      flight.spots.forEach((s, i, all) => { assert.ok(f.fits(s.x, s.y), `whizzed onto land at ${s.x}, ${s.y}`); assert.ok(!i || Math.hypot(s.x - all[i - 1].x, s.y - all[i - 1].y) < 6); });
      if (far < near) { near = far; worst = `${n} from ${x}, ${y}`; }
      if (n === 1) { few += longOf(flight); tame += turnsOf(flight); }
      if (n === 15) { many += longOf(flight); wild += turnsOf(flight); if (flight.spots.some(s => s.hit)) bounced++; }
    }
    tried++;
  }
  assert.ok(tried > 200 && many > few * 3 && wild > tame * 3, `${few / tried} ${many / tried}, ${tame / tried} ${wild / tried}`);
  assert.ok(near > 65, `it ended ${near.toFixed(0)} from the hunter: ${worst}`);
  assert.ok(bounced > tried * .2, 'nothing to bounce off');

  /** A turn in which a fish with `n` in it is bitten at (x, y). */
  const bitten = (n, x = 1200, y = 1110) => {
    const d = new Duel(), meals = all(d).filter(q => q !== d.gold && q.above.len < length).slice(0, n);
    Object.assign(d.fish, { x, y, vx: 0, vy: 0 });
    for (const q of meals) { q.school.fish.splice(q.school.fish.indexOf(q), 1); d.pile.push(q); d.count++; d.fish.fill(); }
    Object.assign(d.hunter, { x: x - 30, y, heading: 0, vx: 250, vy: 0 }); d.hunter.begin('burst', .3);
    d.tick(dt, idle, idle);
    assert.ok(d.events.some(e => e.kind === 'bitten'));
    return d;
  };
  const steer = i => ({ x: Math.cos(i), y: Math.sin(i * 1.7), fast: i % 9 < 4 });
  for (const n of [1, 5, 15]) {
    const [a, b] = [bitten(n), bitten(n)];
    assert.ok(a.fish.whizzing && !a.loose && !a.eaten && !a.fish.belly);
    let i = 0;
    for (; a.fish.whizzing; i++) {
      // Whatever it is told, it goes its way. A hunter that lunges through it gets nothing, and it eats nothing.
      for (const d of [a, b]) { Object.assign(d.hunter, { x: d.fish.x - 24, y: d.fish.y, heading: 0 }); d.hunter.begin('burst', .3); }
      a.tick(dt, steer(i), idle); b.tick(dt, idle, idle);
      for (const d of [a, b]) assert.ok(!d.fish.whizzing || !d.events.some(e => ['bitten', 'eat', 'mouthful', 'dash', 'tired'].includes(e.kind)), 'something got hold of it');
      assert.deepEqual([a.fish.x, a.fish.y, a.fish.heading], [b.fish.x, b.fish.y, b.fish.heading], 'the same bite went another way');
    }
    assert.ok(Math.abs(i * dt - lastsFor(n)) < dt * 1.5, `${n}: whizzed for ${(i * dt).toFixed(2)} s`);
    // Its player has it back at once.
    a.hunter.begin('swim', 0); Object.assign(a.hunter, { x: 960, y: 1280 });
    a.tick(dt, { x: 0, y: -1, fast: false }, idle); a.tick(dt, { x: 0, y: -1, fast: true }, idle);
    assert.ok(a.fish.bursting && a.fish.fits(a.fish.x, a.fish.y));
  }
  // Nothing in it, nothing to let out.
  assert.ok(!bitten(0).fish.whizzing);
  // Left to itself the hunter is far from where it ends, wherever that is.
  for (const [x, y] of [[1200, 1110], [1480, 1015], [950, 1290], [1450, 1050], [1470, 1300]]) for (const n of [1, 3, 9, 20]) {
    assert.ok(f.fits(x, y), `no water at ${x}, ${y}`);
    const d = bitten(n, x, y);
    while (d.fish.whizzing) d.tick(dt, idle, { x: 1, y: 0, fast: false });
    const far = Math.hypot(d.fish.x - d.hunter.x, d.fish.y - d.hunter.y);
    assert.ok(far > 60 && d.fish.fits(d.fish.x, d.fish.y), `${n} at ${x}, ${y}: ended ${far.toFixed(0)} from the hunter`);
  }
  // Dusk in the middle of it: it whizzes on to its end, and that is that.
  const d = bitten(15);
  d.elapsed = TURN; d.tick(dt, idle, idle);
  assert.ok(d.over === 'dusk' && d.fish.whizzing);
  for (let i = 0; i < 120; i++) d.drift(dt, idle, idle);
  assert.ok(!d.fish.whizzing && d.fish.fits(d.fish.x, d.fish.y));
  // What is drawn is as wide as the rules say, wobbling or not, and with a load in it, it isn't slower to draw than a frame can bear.
  const { Balloon } = await load('balloon-art'), { SKIN } = await load('cast');
  let spots = [], fish = 0;
  const v = { env: { dark: 1 }, sees: () => true, under: (x, y, c, deep) => { spots.push([x, y, c]); assert.ok(c > 0 && deep === 5); }, foam: (x, y) => { assert.ok(Number.isFinite(x + y)); }, fish: () => fish++, fishShade() {}, halo() {} };
  // Empty it is the fish we know, with nothing on it but its eyes, and those are on its head.
  const slim = (f, why) => {
    const c = Math.cos(f.heading), s = Math.sin(f.heading);
    assert.ok(fish === 1 && spots.length > 50 && spots.length < 130, `${why}: ${fish} fish and ${spots.length} pixels`);
    assert.ok(spots.every(([x, y]) => { const a = (x - f.x) * c + (y - f.y) * s; return a > 2 && a < 14; }), `${why}: something on it that isn’t its eyes`);
  };
  for (const calm of [false, true]) for (const n of [0, 1, 4, 10, 20]) {
    const d = bitten(0), b = new Balloon(length), meals = all(d).filter(q => q !== d.gold && q.above.len < length).slice(0, n);
    d.fish.belly = n; d.fish.vx = d.fish.vy = 0;
    for (let i = 0; i < 120; i++) b.tick(dt, d.fish, meals, meals[0], calm);
    spots = []; fish = 0; b.draw(v, d.fish, 5, calm); b.surface(v, calm);
    if (!n) { slim(d.fish, 'an empty fish is not the one we know'); continue; }
    // Its face may sit on the snout that sticks out of a small one. The ball is all behind that.
    const { x: mx, y: my, heading } = d.fish, wide = Math.sqrt(spots.filter(([x, y]) => (x - mx) * Math.cos(heading) + (y - my) * Math.sin(heading) < roundOf(n) + 1).length / Math.PI);
    assert.ok(Math.abs(wide - roundOf(n)) < 3, `${n} in it is drawn ${wide.toFixed(1)} wide, not ${roundOf(n).toFixed(1)}`);
    // What it has eaten is in it: seen through its skin, and never on the rim of it. The same ball with nothing to see in it tells which pixels those are; gold lights up the skin itself.
    const full = new Map(spots.map(([x, y, c]) => [`${x},${y}`, c])), plain = new Balloon(length);
    for (let i = 0; i < 120; i++) plain.tick(dt, d.fish, [], null, calm);
    spots = []; plain.draw(v, d.fish, 5, calm);
    const plainly = c => c & 0xffffff, own = new Set([...SKIN, ...spots.map(s => s[2])].map(plainly)), eaten = [...full].filter(([, c]) => !own.has(plainly(c))).map(([at]) => at.split(',').map(Number));
    assert.ok(eaten.length > 8, `${n} in it, and ${eaten.length} pixels of that to see`);
    for (const [x, y] of eaten) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) assert.ok(full.has(`${x + i},${y + j}`), `what it has eaten sticks out of it at ${x}, ${y}`);
    // Bitten, chased through its whole flight, and slim again at the end of it.
    d.fish.letGo(flightOf(n, d.fish.x, d.fish.y, d.hunter, 3, (x, y) => d.fish.fits(x, y))); d.fish.emptied();
    for (let i = 0; i < 180; i++) { if (d.fish.whizzing) d.fish.tick(dt, idle); b.tick(dt, d.fish, [], null, calm); b.draw(v, d.fish, 5, calm); b.surface(v, calm); }
    spots = []; fish = 0; b.draw(v, d.fish, 5, calm); slim(d.fish, `still round after ${n}`);
  }
  // For whoever wants less motion it goes off without loops, and still gets away.
  for (let seed = 0; seed < 20; seed++) {
    const { spots } = flightOf(15, 1200, 1110, { x: 1170, y: 1110 }, seed, () => true, true), end = spots.at(-1);
    let turned = 0;
    for (let i = 1; i < spots.length; i++) turned += Math.abs(spots[i].way - spots[i - 1].way);
    assert.ok(turned < Math.PI && Math.hypot(end.x - 1170, end.y - 1110) > 200, `tame, it still turned ${turned.toFixed(1)}`);
  }
  console.log('Passed the balloon: swelling, whizzing off, and ending in open water.');
}
