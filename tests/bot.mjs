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
  for (const kind of ['warn', 'lunge', 'bitten']) assert.ok(attack.has(kind), kind);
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

  // All 3 levels: bounded steering, deterministic output per seed, and one-shot cancel.
  const { BOT_LEVELS } = await load('bot');
  const { SPOTS, arenaOf } = await load('spots');
  const { laneOf } = await load('lane');
  const runOnce = (level, botSeed) => {
    const d = new Duel(7, arenaOf(SPOTS[0], 600, 330));
    const bf = new Bot(level, botSeed), bh = new Bot(level, botSeed + 99);
    let maxMag = 0, cancels = 0, prevCancel = false, repeatCancel = false;
    const trace = [];
    for (let i = 0; i < 600 && !d.over; i++) {
      const fi = bf.steer(dt, d, 'fish'), hi = bh.steer(dt, d, 'hunter');
      maxMag = Math.max(maxMag, Math.hypot(fi.x, fi.y), Math.hypot(hi.x, hi.y));
      if (hi.cancel) {
        cancels++;
        if (prevCancel) repeatCancel = true;
        d.cancelAim();
      }
      prevCancel = !!hi.cancel;
      d.tick(dt, fi, hi);
      if (i % 60 === 0) trace.push(`${d.fish.x.toFixed(2)},${d.hunter.x.toFixed(2)},${d.eaten}`);
    }
    return { maxMag, cancels, repeatCancel, trace };
  };
  for (const level of BOT_LEVELS) {
    const a = runOnce(level, 123), b = runOnce(level, 123);
    assert.ok(a.maxMag <= 1.00001, `level ${level} exceeded unit steering`);
    assert.equal(a.repeatCancel, false, `level ${level} emitted cancel on consecutive frames`);
    assert.deepEqual(a.trace, b.trace, `level ${level} was not deterministic`);
  }

  // One-shot cancel: emitting cancel clears it immediately on the next step.
  {
    const d = new Duel(31);
    const bh = new Bot(3, 5);
    Object.assign(d.hunter, { x: 1160, y: 1200, heading: 0 });
    Object.assign(d.fish, { x: 1250, y: 1200, heading: 0 });
    d.tick(dt, idle, bh.steer(dt, d, 'hunter'));
    assert.equal(d.hunter.stage, 'aim');
    // Move fish well past cancel range (d > 175) so the hunter cancels on its next look.
    Object.assign(d.fish, { x: 1410, y: 1200 });
    let firstCancel = -1;
    for (let i = 0; i < 60; i++) {
      const inp = bh.steer(dt, d, 'hunter');
      if (inp.cancel) {
        firstCancel = i;
        assert.ok(!bh.steer(dt, d, 'hunter').cancel, 'cancel stayed sticky on the very next frame');
        break;
      }
    }
    assert.ok(firstCancel >= 0, 'hunter never cancelled when fish swam far away');
  }

  // Gold-spit survival: trapped in a lethal warning lane with a gold mouthful, L2/L3 dash to spit it; L1 keeps it.
  {
    const makeGoldWarn = () => {
      const d = new Duel(31);
      Object.assign(d.hunter, { x: 1150, y: 1200, heading: 0 });
      Object.assign(d.fish, { x: 1225, y: 1200, heading: Math.PI / 2 });
      // Spawn the duel's own gold fish and place it in front of the snout to pick up as a mouthful.
      for (let i = 0; i < 600 && !d.gold; i++) d.tick(dt, idle, idle);
      assert.ok(d.gold);
      Object.assign(d.gold, { x: d.fish.snout.x, y: d.fish.snout.y + 4, deep: d.fish.deep });
      d.tick(dt, idle, idle);
      assert.ok(d.mouth, 'fish did not pick up gold mouthful');
      // Now start a hunter warning straight through the fish (advance slightly so lane.k > 0.15).
      Object.assign(d.hunter, { x: 1150, y: 1200, heading: 0 });
      Object.assign(d.fish, { x: 1225, y: 1200, heading: Math.PI / 2 });
      d.tick(dt, idle, { x: 1, y: 0, fast: true });
      d.hunter.wound = 1;
      for (let i = 0; i < 12; i++) d.tick(dt, idle, idle);
      assert.equal(d.hunter.stage, 'warn');
      d.lane = laneOf(d.hunter, d.fish.length, d.fish.girth);
      assert.ok(d.lane && d.lane.k > 0.15);
      return d;
    };
    const d1 = makeGoldWarn(), d2 = makeGoldWarn(), d3 = makeGoldWarn();
    assert.equal(new Bot(1, 7).steer(dt, d1, 'fish').fast, false, 'L1 should hold gold instead of spitting');
    assert.equal(new Bot(2, 7).steer(dt, d2, 'fish').fast, true, 'L2 should spit gold to survive a warning lane');
    assert.equal(new Bot(3, 7).steer(dt, d3, 'fish').fast, true, 'L3 should spit gold to survive a warning lane');
  }

  // L3 turn-2 winning bank: when loose fish already exceed the target, kite away from the hunter to settle.
  {
    const m = new Match(0, 31);
    const feedN = (d, n) => {
      for (let i = 0; i < n; i++) {
        const meal = d.shoals.schools.flatMap(s => s.fish).find(f => f !== d.gold && f.above.len < d.fish.length);
        const h = d.fish.heading;
        Object.assign(meal, { x: d.fish.snout.x + Math.cos(h) * 2, y: d.fish.snout.y + Math.sin(h) * 2, deep: d.fish.deep });
        d.tick(dt, idle, idle);
        for (let j = 0; j < 8; j++) d.tick(dt, idle, idle);
      }
    };
    // Finish turn 1 with score 2 so turn 2 has target = 2.
    Object.assign(m.duel.fish, { x: 1200, y: 1165, heading: 0 });
    Object.assign(m.duel.hunter, { x: 960, y: 1165, heading: 0 });
    feedN(m.duel, 2);
    m.duel.elapsed = TURN;
    m.tick(dt, [idle, idle]);
    m.next();
    assert.equal(m.duel.target, 2);
    const d = m.duel;
    Object.assign(d.fish, { x: 1200, y: 1165, heading: 0 });
    Object.assign(d.hunter, { x: 1080, y: 1165, heading: 0 });
    feedN(d, 3);
    assert.ok(d.eaten > d.target && d.loose > 0);
    // Place an edible fish right ahead (towards the hunter) and confirm L3 kites away to bank instead.
    const bait = d.shoals.schools.flatMap(s => s.fish).find(f => f !== d.gold && f.above.len < d.fish.length);
    Object.assign(bait, { x: d.fish.x - 16, y: d.fish.y, deep: d.fish.deep });
    const out = new Bot(3, 11).steer(dt, d, 'fish');
    assert.ok(out.x > 0.5, `expected L3 to kite away from hunter (+x) to bank winning lead, got x=${out.x.toFixed(2)}`);
  }

  // Single-lunge dodge cap: L3 fish must spend at most one dash bubble per lunge, not drain its whole tank.
  {
    const d = new Duel(31), bf = new Bot(3, 1);
    Object.assign(d.hunter, { x: 1150, y: 1200, heading: 0 });
    Object.assign(d.fish, { x: 1225, y: 1200, heading: Math.PI / 2 });
    d.tick(dt, idle, { x: 1, y: 0, fast: true });
    d.hunter.wound = 1;
    let dashes = 0;
    for (let i = 0; i < 65 && !d.over; i++) {
      d.tick(dt, bf.steer(dt, d, 'fish'), idle);
      if (d.events.some(e => e.kind === 'dash')) dashes++;
    }
    assert.equal(dashes, 1, `expected 1 dodge dash on a single lunge, got ${dashes}`);
  }

  // Hunter warn curl: proportional to angle on slight offsets, and tracks turning opposing fish in the right direction.
  {
    const d = new Duel(31), bh = new Bot(3, 1);
    Object.assign(d.hunter, { x: 1100, y: 1200, heading: 0 });
    Object.assign(d.fish, { x: 1220, y: 1208, heading: 0 });
    d.tick(dt, idle, { x: 1, y: 0, fast: true });
    d.hunter.wound = 1;
    d.tick(dt, idle, idle);
    for (let i = 0; i < 27; i++) d.tick(dt, idle, bh.steer(dt, d, 'hunter'));
    assert.ok(d.hunter.curl > 0.1 && d.hunter.curl < 0.45, `expected moderate curl for +8px offset, got ${d.hunter.curl.toFixed(2)}`);

    const d2 = new Duel(31), bh2 = new Bot(3, 1);
    Object.assign(d2.hunter, { x: 1100, y: 1200, heading: 0 });
    Object.assign(d2.fish, { x: 1200, y: 1200, heading: Math.PI, vx: -50, vy: 0 });
    d2.tick(dt, idle, { x: 1, y: 0, fast: true });
    d2.hunter.wound = 1;
    d2.tick(dt, idle, idle);
    bh2.steer(dt, d2, 'hunter');
    let out = idle;
    // Opposing fish turning clockwise (heading increases past PI) curves north (-y), so hunter must steer -y.
    for (let i = 0; i < 10; i++) {
      d2.fish.heading += 0.05;
      d2.fish.vx = Math.cos(d2.fish.heading) * 50;
      d2.fish.vy = Math.sin(d2.fish.heading) * 50;
      out = bh2.steer(dt, d2, 'hunter');
    }
    assert.ok(out.y < -0.05, `expected hunter to curl north (-y) toward turning opposing fish, got y=${out.y.toFixed(2)}`);
  }

  // Fast multi-seed skill ladder check across home + light.
  const avgEaten = (fLvl, hLvl) => {
    let total = 0, n = 0;
    for (const spot of [SPOTS[0], SPOTS[3]]) {
      const arena = arenaOf(spot, 600, 330);
      for (let s = 0; s < 4; s++) {
        const d = new Duel(31 + s * 17, arena);
        const bf = new Bot(fLvl, 101 + s * 29), bh = new Bot(hLvl, 201 + s * 43);
        for (let i = 0; i <= TURN / dt && !d.over; i++) {
          const fi = bf.steer(dt, d, 'fish'), hi = bh.steer(dt, d, 'hunter');
          if (hi.cancel) d.cancelAim();
          d.tick(dt, fi, hi);
        }
        total += d.eaten; n++;
      }
    }
    return total / n;
  };
  const f1 = avgEaten(1, 2), f3 = avgEaten(3, 2);
  const h1 = avgEaten(2, 1), h3 = avgEaten(2, 3);
  assert.ok(f3 > f1, `expected L3 fish (${f3.toFixed(1)}) > L1 fish (${f1.toFixed(1)}) vs L2 hunter`);
  assert.ok(h3 < h1, `expected L3 hunter (${h3.toFixed(1)}) < L1 hunter (${h1.toFixed(1)}) vs L2 fish`);
  console.log(`Passed bot pursuit, role swap, scoring, dodging, 3-tier profiles (${f1.toFixed(1)}->${f3.toFixed(1)} fish, ${h1.toFixed(1)}->${h3.toFixed(1)} vs hunter).`);
}
