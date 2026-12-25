import assert from 'node:assert/strict';

export async function testBot(load) {
  const { Bot } = await load('bot');
  const { Duel, Match, TURN } = await load('duel');
  const dt = 1 / 60, idle = { x: 0, y: 0, fast: false };

  // A single human resting their controls. The bot plays both roles with the usual stick and button.
  const match = new Match(0);
  const play = side => {
    const bot = new Bot(), d = match.duel, events = new Set();
    assert.equal(match[side], 1);
    for (let i = 0; i <= TURN / dt && !d.over; i++) {
      const input = bot.steer(dt, d, side);
      assert.ok(Math.hypot(input.x, input.y) <= 1.00001);
      if (input.cancel) d.cancelAim();
      match.tick(dt, [idle, input]);
      for (const e of d.events) events.add(e.kind);
    }
    assert.ok(d.over);
    return events;
  };
  const attack = play('hunter');
  for (const kind of ['warn', 'lunge', 'bitten', 'air']) assert.ok(attack.has(kind), kind);
  match.next();
  const swim = play('fish');
  assert.ok(swim.has('eat') && swim.has('settled'));
  assert.equal(match.winner, 1);
  match.next();
  assert.equal(match.fish, 1, 'bot should keep its seat on a rematch');

  // Pausing while aiming releases the button. Resuming must allow another press.
  const duel = new Duel(), hunter = new Bot();
  Object.assign(duel.hunter, { x: 1160, y: 1200, heading: 0 });
  Object.assign(duel.fish, { x: 1250, y: 1200, heading: Math.PI / 2 });
  duel.tick(dt, idle, hunter.steer(dt, duel, 'hunter'));
  assert.equal(duel.hunter.stage, 'aim');
  duel.cancelAim(); hunter.release();
  for (let i = 0; i < 60 && duel.hunter.stage !== 'warn'; i++) duel.tick(dt, idle, hunter.steer(dt, duel, 'hunter'));
  assert.equal(duel.hunter.stage, 'warn');
  assert.ok(duel.sighted);

  // A fish already headed across the lane can dash out as the jaws open.
  const dodge = new Bot().steer(dt, duel, 'fish');
  assert.ok(dodge.fast && dodge.y > .9);
  console.log('Passed bot pursuit, role swap, scoring and dodging.');
}
