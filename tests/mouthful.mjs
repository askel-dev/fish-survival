import assert from 'node:assert/strict';

export async function testMouthful(load) {
  const { Game } = await load('game');
  const { DASH_COST, START_LENGTH } = await load('player');
  const { SHARK_LENGTH } = await load('shark');
  const { BIG, GULP, LADEN, golden, isMouthful, isThin } = await load('mouthful');
  const { species } = await load('species');
  const { aboveOf } = await load('fish-above');
  const { Hunt } = await load('hunt');
  const { STRIKES } = await load('strike');
  const dt = 1 / 60;
  const idle = { x: 0, y: 0, fast: false };
  const swimRight = { x: 1, y: 0, fast: false };
  const dashRight = { x: 1, y: 0, fast: true };

  // 1. The 70% limit: 70–99% of eater's length is a mouthful; below 70% or >= 100% is not.
  assert.equal(BIG, .7);
  const fishOf = len => ({ above: { len } });
  assert.equal(isMouthful(fishOf(15), 22), false, '68% should not be a mouthful');
  assert.equal(isMouthful(fishOf(15.39), 22), false, '69.9% should not be a mouthful');
  assert.equal(isMouthful(fishOf(15.4), 22), true, 'exact 70% should be a mouthful');
  assert.equal(isMouthful(fishOf(16), 22), true, '73% should be a mouthful');
  assert.equal(isMouthful(fishOf(21), 22), true, '95% should be a mouthful');
  assert.equal(isMouthful(fishOf(22), 22), false, '100% cannot be swallowed');
  assert.equal(isMouthful(fishOf(25), 22), false, 'larger fish cannot be swallowed');
  // Follows player growth: a 24 cm hunter is not gold at 22 cm, turns gold once outgrown at 25 cm, and stops being gold at 35 cm.
  assert.equal(isMouthful(fishOf(24), 22), false);
  assert.equal(isMouthful(fishOf(24), 25), true);
  assert.equal(isMouthful(fishOf(24), 34), true);
  assert.equal(isMouthful(fishOf(24), 35), false);
  // Two-player (eater = 0) never recolours any fish.
  assert.equal(isMouthful(fishOf(16), 0), false);

  // Helper to build a game with a controlled fish right in front of the player's jaws in open water.
  const makeSchool = sp => ({
    sp, zone: 'dropoff', hx: 2200, hy: 2050, x: 2200, y: 2050, gx: 2200, gy: 2050,
    h: 0, v: 0, face: 0, pace: 1, balk: 0, rest: 10, leg: 0, fright: 0, fish: [],
  });
  const makeFish = (school, len, x, y, deep = 20) => {
    const above = aboveOf(school.sp, len);
    return {
      x, y, h: 0, v: 0, phase: 0, bend: 0, deep, own: deep, seed: 1,
      above, len, school, ox: 0, oy: 0, mood: 'swim', t: 0,
      held: 0, going: false, veer: 0, wait: 0, away: 0, dash: 0,
    };
  };
  const baseSp = species.find(s => s.id === 'dropoff-2');
  const eelSp = species.find(s => s.id === 'shelf-4');

  // 2. Thin gold fish (eels) are identified as thin and keep bright gold tones across their ramp.
  const eelArt = aboveOf(eelSp, 20), boxArt = aboveOf(species.find(s => s.id === 'dropoff-6'), 18);
  assert.equal(isThin(eelArt), true);
  assert.equal(isThin(boxArt), false);
  const goldEel = golden(eelArt);
  // Base tone 6 (bottom edge) on thin gold fish should still be rich burnished gold, not dark mud.
  const edge = goldEel.tones[1 * 8 + 6];
  assert.ok((edge & 255) > 195 && (edge >> 8 & 255) > 110, 'thin gold eel edge was too dark');

  // 3. Swallowing time (1.5 s at 60% speed), no sprint, no biting anything else, growth & gulp sound only after swallowing.
  const g1 = new Game(13, 0);
  g1.resize(440, 248);
  g1.elapsed = 5;
  g1.shark.x = 100; g1.shark.y = 100; g1.shark.deep = 200;
  g1.shoals.schools.length = 0;
  const p1 = g1.player;
  p1.x = 2200; p1.y = 2050; p1.heading = 0; p1.deep = 20;
  const s1 = makeSchool(baseSp);
  const goldMeal = makeFish(s1, 19, p1.x + 10, p1.y, 20);
  const smallSnack = makeFish(s1, 10, p1.x + 10, p1.y, 20);
  s1.fish.push(goldMeal);
  g1.shoals.schools.push(s1);

  g1.tick(dt, idle);
  assert.ok(g1.chewing > GULP - .05 && g1.chewing <= GULP, 'did not start swallowing gold fish');
  assert.equal(p1.eaten, 0, 'counted gold fish before swallowing finished');
  assert.equal(p1.length, START_LENGTH, 'grew before swallowing finished');
  assert.ok(!g1.heard.some(h => h.what === 'gulp'), 'gulped too early');

  // Put a small fish right in front while chewing: must not bite it, and speed must stay capped at ~60%.
  s1.fish.push(smallSnack);
  let maxSpeed = 0;
  for (let i = 0; i < 60; i++) {
    smallSnack.x = p1.x + 10; smallSnack.y = p1.y; smallSnack.deep = p1.deep;
    g1.tick(dt, swimRight);
    maxSpeed = Math.max(maxSpeed, p1.speed);
    if (i < 55) {
      assert.equal(p1.eaten, 0, 'grew before 1.5 s elapsed');
      assert.equal(p1.laden, LADEN);
      assert.ok(s1.fish.includes(smallSnack), 'bit another fish with a full mouth');
    }
  }
  assert.ok(maxSpeed < 78 * LADEN + 5, `laden speed was too fast: ${maxSpeed.toFixed(1)}`);
  // Remove the snack so only the gold swallow completes cleanly.
  s1.fish.length = 0;
  let gulped = false;
  for (let i = 0; i < 40 && g1.chewing > 0; i++) {
    g1.tick(dt, swimRight);
    if (g1.heard.some(h => h.what === 'gulp')) gulped = true;
  }
  assert.equal(g1.chewing, 0, 'swallow did not finish in 1.5 s');
  assert.equal(p1.laden, 1, 'remained laden after swallowing');
  assert.equal(p1.eaten, 1, 'did not count gold fish after swallowing');
  assert.ok(p1.length > START_LENGTH, 'did not grow after swallowing gold fish');
  assert.ok(gulped, 'no gulp sound when mouthful went down');

  // 3b. A gold fish in view stays gold however much the eater grows, and is still a slow, rich mouthful. Out of view it may lose it.
  const gGold = new Game(13, 0);
  gGold.resize(440, 248);
  gGold.elapsed = 5;
  gGold.shark.x = 100; gGold.shark.y = 100; gGold.shark.deep = 200;
  gGold.shoals.schools.length = 0;
  const pG = gGold.player;
  pG.x = 2200; pG.y = 2050; pG.heading = 0; pG.deep = 20;
  gGold.resize(440, 248);
  gGold.shoals.people = () => {};
  const sG = makeSchool(baseSp), kept = makeFish(sG, 16, pG.x + 60, pG.y, 20), plain = makeFish(sG, 10, pG.x + 60, pG.y + 40, 20);
  sG.fish.push(kept, plain);
  gGold.shoals.schools.push(sG);
  const hues = () => {
    const drawn = [];
    gGold.shoals.draw({ env: { dark: 0 }, sees: () => true, fishShade() {}, under() {}, halo() {}, fish(f) { drawn.push(f.art); } }, pG.length);
    return drawn.map((art, i) => art === golden(sG.fish[i].above));
  };
  gGold.tick(dt, idle);
  assert.deepEqual(hues(), [true, false]);
  while (pG.length < 30) pG.eat(pG.length - 1);
  assert.equal(isMouthful(kept, pG.length), false);
  for (let i = 0; i < 5; i++) gGold.tick(dt, idle);
  assert.deepEqual(hues(), [true, false], 'a gold fish in view stopped being gold when the eater grew');
  Object.assign(kept, { x: pG.x + 14, y: pG.y, deep: pG.deep });
  gGold.tick(dt, idle);
  assert.ok(gGold.chewing > 0, 'a fish that was still gold went down like a small one');
  // Let go of, it is still gold.
  gGold.tick(dt, dashRight);
  assert.ok(sG.fish.includes(kept) && hues()[sG.fish.indexOf(kept)], 'a gold fish lost its gold in the jaws');
  Object.assign(kept, { x: pG.x + 400, y: pG.y });
  gGold.tick(dt, idle);
  assert.equal(hues()[sG.fish.indexOf(kept)], false, 'an outgrown fish stayed gold out of view');
  const plainGrower = new Game(13, 0), giltGrower = new Game(13, 0);
  for (let i = 0; i < 8; i++) { plainGrower.player.eat(14); giltGrower.player.eat(14, true); }
  assert.ok(giltGrower.player.length > plainGrower.player.length, 'a fish that was still gold fed like a small one');

  // Small fish is eaten at once, gives much less growth than gold.
  const smallGrower = new Game(13, 0), goldGrower = new Game(13, 0);
  smallGrower.player.eat(12);
  goldGrower.player.eat(19);
  assert.ok(goldGrower.player.length > smallGrower.player.length, 'gold fish did not grow faster than small fish');

  // 4. Spitting and then dashing on the exact same press: releases fish, emits spit sound, and dashes immediately.
  const g2 = new Game(13, 0);
  g2.resize(440, 248);
  g2.elapsed = 5;
  g2.shark.x = 100; g2.shark.y = 100; g2.shark.deep = 200;
  g2.shoals.schools.length = 0;
  const p2 = g2.player;
  p2.x = 2200; p2.y = 2050; p2.heading = 0; p2.deep = 20; p2.stamina = 100;
  const s2 = makeSchool(baseSp);
  const meal2 = makeFish(s2, 19, p2.x + 10, p2.y, 20);
  s2.fish.push(meal2);
  g2.shoals.schools.push(s2);

  g2.tick(dt, idle);
  assert.ok(g2.chewing > 0);
  // Swim laden for a few frames.
  for (let i = 0; i < 10; i++) g2.tick(dt, swimRight);
  assert.equal(p2.laden, LADEN);
  assert.equal(p2.dashing, false);

  // Single press of Dash must BOTH spit out the fish AND start the dash burst!
  g2.tick(dt, dashRight);
  assert.equal(g2.chewing, 0, 'dash did not spit out the mouthful');
  assert.equal(p2.laden, 1, 'still laden after spitting');
  assert.equal(p2.dashing, true, 'same dash press did not trigger dash');
  assert.equal(p2.stamina, 100 - DASH_COST, 'dash cost was not taken');
  assert.equal(p2.eaten, 0, 'spat-out fish counted as eaten');
  assert.equal(p2.length, START_LENGTH, 'grew from a spat-out fish');
  assert.ok(g2.heard.some(h => h.what === 'spit'), 'no spit sound on spit');
  assert.ok(s2.fish.includes(meal2) && meal2.mood === 'flee', 'spat-out fish did not return fleeing to the shoal');
  // Continue a few frames to verify real escape speed and no immediate re-bite.
  for (let i = 0; i < 8; i++) g2.tick(dt, dashRight);
  assert.ok(p2.speed > 170, `did not reach dash escape speed after spitting: ${p2.speed.toFixed(1)}`);
  assert.equal(g2.chewing, 0, 're-bit the spat-out fish right away');

  // Holding dash while biting a gold fish must NOT spit it out on the next frame, and stops sprinting.
  const gHold = new Game(13, 0);
  gHold.resize(440, 248);
  gHold.elapsed = 5;
  gHold.shark.x = 100; gHold.shark.y = 100; gHold.shark.deep = 200;
  gHold.shoals.schools.length = 0;
  const pH = gHold.player;
  pH.x = 2200; pH.y = 2050; pH.heading = 0; pH.deep = 20;
  const sH = makeSchool(baseSp);
  sH.fish.push(makeFish(sH, 19, pH.x + 10, pH.y, 20));
  gHold.shoals.schools.push(sH);
  gHold.tick(dt, dashRight);
  assert.ok(gHold.chewing > 0);
  gHold.tick(dt, dashRight);
  assert.ok(gHold.chewing > 0, 'holding dash from before the bite spat it out');
  assert.equal(pH.dashing, false, 'kept dashing with a full mouth');
  assert.equal(pH.laden, LADEN);

  // 5. Being caught with a full mouth ends the run without awarding growth.
  const g3 = new Game(13, 0);
  g3.resize(440, 248);
  g3.elapsed = 5;
  g3.shark.x = 100; g3.shark.y = 100; g3.shark.deep = 200;
  g3.shoals.schools.length = 0;
  const p3 = g3.player;
  p3.x = 2200; p3.y = 2050; p3.heading = 0; p3.deep = 20;
  const s3 = makeSchool(baseSp);
  const meal3 = makeFish(s3, 19, p3.x + 10, p3.y, 20);
  const hunter3 = makeFish(s3, 36, p3.x - 56, p3.y, 20);
  hunter3.hunt = new Hunt(STRIKES.bendy, 36);
  s3.fish.push(meal3, hunter3);
  g3.shoals.schools.push(s3);

  g3.tick(dt, idle);
  assert.ok(g3.chewing > 0);
  for (let i = 0; i < 85 && !g3.killedBy; i++) g3.tick(dt, idle);
  assert.ok(g3.killedBy, 'hunter did not catch player with a full mouth');
  assert.ok(g3.chewing > 0, 'mouth emptied before dying');
  assert.equal(p3.eaten, 0, 'awarded meal after dying with a full mouth');
  assert.equal(p3.length, START_LENGTH, 'grew after dying with a full mouth');

  // 6. Hammerhead turns gold once outgrown (59+ cm), stays dark at <= 58 cm (and in two-player), and biting it wins at once.
  const g4 = new Game(13, 0);
  g4.resize(440, 248);
  g4.elapsed = 10;
  const saw = [];
  const spy = {
    env: { dark: 0 },
    sees: () => true,
    fishShade() {},
    under() {},
    hammerhead(s) { saw.push(s); },
    halo() {},
  };
  g4.shark.under(spy);
  assert.equal(saw.at(-1).gold, false, 'two-player default hammerhead turned gold');
  while (g4.player.length < SHARK_LENGTH) g4.player.eat(g4.player.length - 1);
  g4.shark.under(spy, g4.player.length);
  assert.equal(saw.at(-1).gold, false, 'hammerhead turned gold at 58 cm');
  g4.player.eat(g4.player.length - 1);
  assert.equal(g4.player.length, SHARK_LENGTH + 1);
  g4.shark.under(spy, g4.player.length);
  assert.equal(saw.at(-1).gold, true, 'hammerhead did not turn gold at 59 cm');

  // Biting the golden hammerhead wins immediately with no swallowing.
  g4.player.x = 2576; g4.player.y = 2000; g4.player.heading = 0; g4.player.deep = 20;
  Object.assign(g4.shark, { x: 2608, y: 2000, h: 0, deep: 20 });
  for (let i = 0; i < 15 && !g4.over; i++) g4.tick(dt, dashRight);
  assert.equal(g4.won, true, 'biting golden hammerhead did not win');
  assert.equal(g4.chewing, 0, 'hammerhead triggered swallowing instead of winning at once');

  console.log('Passed mouthful 70% limit, 1.5 s swallowing, spit-and-dash, caught full-mouth, thin gold eels, and golden hammerhead.');
}
