import assert from 'node:assert/strict';

/** The orange fish’s mouth in the game for two: there for the big moments, and only those. */
export async function testLips(load) {
  const { Lips } = await load('lips'), { orangeFish } = await load('cast'), { Balloon } = await load('balloon-art'), { Swimmer, KINDS } = await load('swimmer'), { ARENA } = await load('duel');
  const at = { x: 0, y: 0 }, dt = 1 / 60, nose = 11, threat = { x: -60, y: 0 };
  const run = (l, secs, scene, ...how) => { for (let i = 0; i < secs / dt; i++) l.tick(dt, at, nose, scene, ...how); return l; };
  const after = (...how) => run(new Lips(), ...how);
  const drawn = l => { const dots = []; l.mouth((x, y, c) => dots.push([x, y, c]), 0, 0, 1, 0); return dots; };

  // Just swimming, with food far off or the hammerhead a way away, it has none.
  for (const scene of [{}, { food: { x: 80, y: 0 } }, { threat, fear: .2 }, { threat, fear: .25, lunge: true }]) { const l = after(1, scene); assert.ok(l.mood === 'none' && !l.shown && !drawn(l).length, `a mouth for ${JSON.stringify(scene)}`); }

  // Food opens it, wider the nearer that is. Fear goes before food, and a lunge before all.
  const food = { x: 12, y: 0 }, far = drawn(after(1, { food: { x: 39, y: 0 } })).length, near = drawn(after(1, { food })).length;
  assert.ok(far > 5 && near > far * 1.3, `${far} pixels far off, ${near} near`);
  assert.equal(after(1, { food, threat, fear: .6 }).mood, 'fear');
  assert.equal(after(1, { food, threat, fear: 1, lunge: true }).mood, 'scream');
  // Its mouth full, or whizzing about, it says nothing.
  assert.equal(after(1, { threat, fear: 1, lunge: true, full: true }).mood, 'none');
  assert.equal(after(1, { threat, fear: 1, lunge: true }, true).mood, 'none');

  // A meal purses its lips for a moment.
  const l = after(1, {}); l.ate(); run(l, .1, {}); assert.ok(l.mood === 'gulp' && l.shown); run(l, .5, {}); assert.ok(!l.shown);

  // It is cheeky about a lunge it got away from, even with the hammerhead right there, but not about one that was never near, and not into the next.
  const aloof = after(1, {}); aloof.missed(); assert.equal(run(aloof, .1, {}).mood, 'none');
  const close = after(.5, { threat, fear: 1, lunge: true }); close.missed();
  assert.equal(run(close, .3, { threat, fear: .6 }).mood, 'tongue');
  assert.ok(Math.max(...drawn(close).map(d => d[0])) > 7, 'its tongue is not out');
  assert.equal(run(close, .1, { threat, fear: 1, lunge: true }).mood, 'scream');
  close.missed(); run(close, 1.5, {}); assert.ok(close.mood === 'none' && !close.shown, 'its tongue stays out');
  close.missed(); assert.equal(run(close, .1, {}).mood, 'none', 'it is cheeky long after');

  // For whoever wants less motion it holds still.
  for (const scene of [{ threat, fear: .6 }, { threat, fear: 1, lunge: true }]) { const l = after(1, scene, false, true), was = drawn(l); run(l, .1, scene, false, true); assert.deepEqual(drawn(l), was); }

  // On the fish it is at the tip of its nose, whichever way that points, slim or round.
  for (const heading of [0, 1.1, 2.6, -1.9]) {
    const dots = [], v = { env: { dark: .5 }, sees: () => true, under: (x, y) => dots.push([x - 100, y - 100]) };
    after(1, { threat, fear: 1, lunge: true }).draw(v, { x: 100, y: 100, heading, phase: 2, bend: .5, effort: .5 }, orangeFish(22));
    const on = dots.map(([x, y]) => x * Math.cos(heading) + y * Math.sin(heading));
    assert.ok(dots.length > 40 && Math.min(...on) > 3 && Math.max(...on) > 13 && Math.max(...on) < 24, `from ${Math.min(...on)} to ${Math.max(...on)}`);
  }
  const reach = (n, scene) => {
    const s = new Swimmer(KINDS.orange, ARENA, 1200, 1110, 0), b = new Balloon(KINDS.orange.length); let most = 0;
    s.belly = n; for (let i = 0; i < 90; i++) b.tick(dt, s, [], null, true, scene);
    b.draw({ env: { dark: 0 }, sees: () => true, under: x => { most = Math.max(most, x - s.x); }, fish() {}, fishShade() {}, halo() {} }, s, 5, true);
    return most;
  };
  for (const n of [0, 1, 5, 20]) assert.ok(reach(n, { threat: { x: 1140, y: 1110 }, fear: 1, lunge: true }) > reach(n, {}) + 2, `with ${n} in it its scream can’t be seen`);
  console.log('Passed the orange fish’s mouth: hungry, scared, screaming and cheeky, and gone when it just swims.');
}
