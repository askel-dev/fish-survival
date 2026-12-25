import assert from 'node:assert/strict';

/** The orange fish’s eyes: what they follow, what they give away, and that they are on its head in both games. */
export async function testGoggle(load) {
  const { Goggle, eyeSize } = await load('goggle'), { orangeFish } = await load('cast'), { Player } = await load('player'), { Game } = await load('game'), { KINDS } = await load('swimmer');
  const at = { x: 0, y: 0, heading: 0 }, dt = 1 / 60;
  const after = (secs, sight, ...how) => { const g = new Goggle(); for (let i = 0; i < secs / dt; i++) g.tick(dt, at, sight, ...how); return g; };
  const { ink } = await load('kit'), line = ink('#5a1524');
  const looks = (g, x, y) => { const d = Math.hypot(x, y); return Math.hypot(g.x - x / d, g.y - y / d) < .02; };

  // They follow food, and big pupils go with that. Somebody near is no matter; somebody after it is all that matters, and the pupils shrink.
  const food = { x: 30, y: -30 }, threat = { x: -60, y: 20 };
  const idle = after(1), hungry = after(1, { food }), wary = after(1, { food, threat, fear: .1 }), scared = after(1, { food, threat, fear: 1 }), uneasy = after(1, { food, threat, fear: .5 });
  assert.ok(idle.x > .3 && looks(hungry, 30, -30) && looks(wary, 30, -30) && looks(scared, -60, 20) && looks(uneasy, -60, 20), 'they look the wrong way');
  assert.ok(hungry.pupil > idle.pupil && idle.pupil > uneasy.pupil && uneasy.pupil > scared.pupil + .1 && scared.pupil < .25, 'the pupils don’t tell how it feels');
  assert.ok(scared.wide > .99 && scared.lid < .01 && idle.wide < .01 && idle.lid > .1, 'they don’t open wide');

  // Calm it blinks, scared it doesn’t.
  const calm = new Goggle(), tense = new Goggle();
  let blinks = 0, shut = 0;
  for (let i = 0; i < 12 / dt; i++) { calm.tick(dt, at); tense.tick(dt, at, { threat, fear: 1 }); blinks += calm.lid === 1; if (i > 30) shut = Math.max(shut, tense.lid); }
  assert.ok(blinks > 8 && blinks < 40 && shut < .01, `${blinks} frames shut in 12 s, and ${shut} scared`);

  // A meal delights it for a moment, unless it is scared. Let go of like a balloon they go round, but not for whoever wants less motion.
  const g = new Goggle(); g.glad(); g.tick(dt, at, { food });
  assert.ok(g.joy > .2); for (let i = 0; i < 30; i++) g.tick(dt, at, { food }); assert.equal(g.joy, 0);
  g.glad(); g.tick(dt, at, { threat, fear: 1 }); assert.equal(g.joy, 0, 'it grins at the jaws behind it');
  assert.ok(after(.5, {}, true).dizzy > 4 && after(.5, {}, true, true).dizzy === 0);

  // Drawn, there are two alike, one to either side of its head, however long it is, wherever it heads and however it bends. They don’t stick out past its nose.
  for (const long of [KINDS.orange.length, 34, 48, 60]) for (const heading of [0, 1.1, 2.6, -1.9]) for (const bend of [-.8, 0, .8]) {
    const art = orangeFish(long), dots = [], view = { env: { dark: 0 }, sees: () => true, under: (x, y, c, deep, mine) => dots.push([x, y, c, deep, mine]) };
    assert.equal(art.len, long, 'its look has changed how long it is');
    after(.5, { food }).draw(view, { x: 100, y: 100, heading, phase: 2, bend, effort: .5 }, art, 7);
    assert.ok(dots.length > 50 && dots.every(([x, y, c, deep, mine]) => Number.isFinite(x + y) && c >>> 24 && deep === 7 && mine));
    const [left, right] = [dots.slice(0, dots.length / 2), dots.slice(dots.length / 2)].map(half => {
      const x = half.reduce((s, d) => s + d[0] - 100, 0) / half.length, y = half.reduce((s, d) => s + d[1] - 100, 0) / half.length;
      return [x * Math.cos(heading) + y * Math.sin(heading), y * Math.cos(heading) - x * Math.sin(heading)];
    });
    const r = eyeSize(long);
    assert.ok([left, right].every(([a]) => a > long * .2 && a + r < long * .5 + 1.5) && right[1] - left[1] > r * 1.6 && right[1] - left[1] < r * 4.2, `eyes of ${r.toFixed(1)} off its head at ${long}: ${left} and ${right}`);
  }
  // They are round at every size it grows through, scared or not: no corners.
  for (const g of [calm, scared]) for (let long = 22; long <= 60; long += .25) {
    const dots = new Set(); g.eye((x, y, c) => { if (c !== line) dots.add(`${x},${y}`); }, 0, 0, eyeSize(long), 1, 0);
    const far = Math.max(...[...dots].map(d => +d.split(',')[0]));
    assert.ok(!dots.has(`${far},${far}`), `square eyes at ${long.toFixed(1)}`);
  }
  // It grows, and they grow slower.
  assert.ok(eyeSize(60) > eyeSize(22) * 1.5 && eyeSize(60) / 60 < eyeSize(22) / 22);

  // In the game for one they are its player’s, and see the hammerhead only while it has something to fear from it.
  const p = new Player(), under = []; p.draw({ env: { dark: 0 }, sees: () => true, under: (...a) => under.push(a), fish: () => under.push('fish'), fishShade() {}, halo() {} });
  assert.ok(under[0] === 'fish' && under.length > 50, 'they lie under it');
  p.eat(5); assert.ok(p.eyes.joy > 0);
  const game = new Game(); game.resize(440, 248);
  const by = d => { Object.assign(game.shark, { x: game.player.x + d, y: game.player.y }); game.player.hidden = false; for (let i = 0; i < 20; i++) game.look(dt); return game.player.eyes; };
  assert.ok(by(60).pupil < .7 && by(60).x > .9); assert.ok(by(900).pupil > .75);
  while (p.length < 60) p.eat(p.length - 1);
  while (game.player.length < 60) game.player.eat(game.player.length - 1);
  assert.ok(by(60).pupil > .75, 'it is afraid of what it has outgrown');
  console.log('Passed the orange fish’s eyes: what they follow, how they show hunger, fear and joy, and where they sit.');
}
