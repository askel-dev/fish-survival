import assert from 'node:assert/strict';

export async function testSurvival(load) {
  const { Player, DASH_COST, START_LENGTH, SHALLOW, navigable } = await load('player');
  const { Game } = await load('game');
  const { Hunt, bites } = await load('hunt');
  const { Shoals } = await load('shoal');
  const { Shark } = await load('shark');
  const { depthOf } = await load('ground');
  const dt = 1 / 60;
  const idle = { x: 0, y: 0, fast: false };
  const dash = { x: 1, y: 0, fast: true };
  const p = new Player();
  p.x = 2600; p.y = 2000; p.heading = 0;
  // A tap gives a full burst even when released on the very next frame.
  p.tick(dt, dash);
  for (let i = 0; i < 10; i++) p.tick(dt, idle);
  assert.ok(p.dashing && p.speed > 175);
  assert.equal(p.stamina, 100 - DASH_COST);
  for (let i = 0; i < 6; i++) p.tick(dt, idle);
  assert.ok(!p.dashing);
  for (let i = 0; i < 3; i++) {
    p.tick(dt, dash);
    for (let j = 0; j < 17; j++) p.tick(dt, idle);
  }
  assert.equal(p.stamina, 0);
  p.tick(dt, dash);
  assert.ok(!p.dashing);
  for (let i = 0; i < 240; i++) p.tick(dt, idle);
  assert.equal(p.stamina, 100);
  for (let i = 0; i < 200; i++) p.tick(dt, dash);
  assert.equal(p.stamina, 0, 'holding sprint should drain stamina');

  assert.ok(bites(0, 0, 0, 22, 14, 0, 0, 12));
  assert.ok(!bites(0, 0, Math.PI, 22, 14, 0, 0, 12), 'tail ate a fish');
  const shoals = new Shoals();
  const prey = { x: p.x + 12, y: p.y, h: 0, deep: 90, above: { len: 14 } };
  const rival = { ...prey, above: { len: START_LENGTH + 1 } };
  shoals.schools.push({ fish: [rival, prey] });
  assert.equal(shoals.bite(p), undefined, 'ate a fish far below it');
  assert.equal(shoals.ahead(p), prey);
  for (let i = 0; i < 30; i++) p.dive(dt, shoals.ahead(p));
  assert.ok(Math.abs(p.deep - prey.deep) < 5, 'did not go down to its prey');
  rival.deep = p.deep;
  assert.equal(shoals.bite(p), prey);
  assert.equal(shoals.bite(p), undefined, 'ate a larger fish or ate twice');
  p.eat(prey.above.len);
  assert.equal(p.eaten, 1);
  assert.equal(p.length, START_LENGTH + 1);
  assert.equal(shoals.bite(p), undefined, 'ate an equal-sized fish');
  p.eat(18);
  assert.equal(shoals.bite(p), rival, 'outgrown rival should become prey');
  assert.equal(shoals.schools.length, 0);
  assert.equal(shoals.ahead(p), undefined);
  for (let i = 0; i < 180; i++) p.dive(dt);
  assert.ok(p.deep < 6, 'did not come back up');
  const above = { x: p.x - 9, y: p.y, h: 0, deep: 60, above: { len: 30 }, hunt: { striking: true } };
  shoals.schools.push({ fish: [above] });
  assert.equal(shoals.killer(p), undefined, 'bitten by a hunter far below');
  above.deep = p.deep;
  assert.equal(shoals.killer(p), above);

  const hunt = new Hunt();
  const pursue = (distance, larger = true) => hunt.tick(dt, p.x - distance, p.y, p, 90, larger);
  pursue(65);
  assert.ok(hunt.active && !hunt.striking, 'no warning before a bite');
  for (let i = 0; i < 55; i++) pursue(65);
  assert.ok(hunt.striking);
  pursue(170);
  assert.ok(!hunt.active, 'failed to escape');
  pursue(65);
  assert.ok(!hunt.active, 'immediate repeat attack');
  for (let i = 0; i < 130; i++) pursue(65);
  assert.ok(hunt.active);
  pursue(65, false);
  assert.ok(!hunt.active, 'outgrown fish kept hunting');

  // Water just deep enough for the player hides it from nobody, but land still does.
  const thin = (x, y, dx, dy, least) => {
    let n = 0;
    for (let u = 0; u <= 1; u += .02) if (depthOf(x + dx * u, y + dy * u) < least) n++;
    return n;
  };
  const shallows = [];
  let banks = 0;
  // One stretch of the home island's coast: every new tile of terrain takes a while to make.
  for (let y = 0; y < 512; y += 6) for (let x = 768; x < 1280; x += 6) {
    const shallow = depthOf(x, y) < 15;
    if ((!shallow && (x % 24 || y % 24)) || !navigable(x, y)) continue;
    for (let k = 0; k < 16; k++) {
      const far = 80, dx = Math.cos(k * Math.PI / 8) * far, dy = Math.sin(k * Math.PI / 8) * far;
      if (depthOf(x + dx, y + dy) < 20) continue;
      if (shallow && !thin(x, y, dx, dy, SHALLOW)) { shallows.push([x, y, dx, dy]); break; }
      // A bank wide enough not to fall between two looks.
      if (thin(x, y, dx, dy, 1) * far * .02 < 12) continue;
      const lookout = new Hunt();
      lookout.tick(dt, x + dx, y + dy, { x, y }, 90, true);
      assert.ok(!lookout.active, 'saw through a bank');
      banks++;
    }
  }
  assert.ok(shallows.length > 20 && banks > 10, 'found too few shallows or banks');
  for (const [x, y, dx, dy] of shallows) for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const wader = new Player(), shark = new Shark(), water = new Shoals();
    wader.x = x; wader.y = y; wader.heading = heading; wader.dive(dt);
    shark.x = x + dx; shark.y = y + dy; shark.deep = 30; shark.h = Math.atan2(-dy, -dx);
    let caught = false;
    for (let i = 0; i < 240 && !caught; i++) {
      shark.tick(dt, water, wader);
      caught = shark.caught(wader);
      assert.ok(depthOf(shark.x, shark.y) >= SHALLOW, 'hammerhead on the beach');
    }
    assert.ok(caught, 'safe from the hammerhead in the shallows at ' + x + ', ' + y);
  }

  // Let the actual hammerhead close on a stationary swimmer in open water.
  const game = new Game();
  game.resize(440, 248);
  for (let i = 0; i < 240; i++) game.tick(dt, idle);
  assert.equal(game.elapsed, 0);
  assert.equal(game.player.eaten, 0);
  assert.equal(game.killedBy, '');
  game.player.x = 2600; game.player.y = 2000;
  game.shark.x = 2690; game.shark.y = 2000; game.shark.h = Math.PI;
  game.elapsed = 3;
  for (let i = 0; i < 40; i++) game.tick(dt, idle);
  assert.ok(game.shark.x < 2690 && !game.killedBy);
  for (let i = 0; i < 90; i++) game.tick(dt, idle);
  assert.equal(game.killedBy, 'hammerhead');
  const stopped = game.elapsed;
  game.tick(dt, dash);
  assert.equal(game.elapsed, stopped);
  assert.equal(game.player.stamina, 100);

  // Use a real school from the starting area, with the hammerhead out of range.
  const reef = new Game();
  reef.resize(440, 248);
  for (let i = 0; i < 80; i++) reef.tick(dt, idle);
  const hunter = reef.shoals.schools.flatMap(s => s.fish).find(f => f.hunt);
  assert.ok(hunter);
  const { player } = reef;
  assert.equal(player.length, START_LENGTH);
  assert.equal(player.eaten, 0);
  reef.shark.x = 2800;
  reef.elapsed = 3;
  hunter.x = player.x - 56;
  hunter.y = player.y;
  hunter.h = 0;
  hunter.v = 0;
  for (let i = 0; i < 30; i++) reef.tick(dt, idle);
  assert.ok(hunter.hunt.active && !hunter.hunt.striking);
  for (let i = 0; i < 90; i++) reef.tick(dt, idle);
  assert.ok(reef.killedBy && reef.killedBy !== 'hammerhead');
  console.log('Passed survival, bites, growth, stamina, pursuit and death.');
}
