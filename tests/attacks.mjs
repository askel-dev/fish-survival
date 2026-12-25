import assert from 'node:assert/strict';

export async function testAttacks(load) {
  const { Hunt } = await load('hunt'), { STRIKES, StrikeWater } = await load('strike'), { WORLD } = await load('map');
  const { depthOf } = await load('ground'), { SHALLOW } = await load('player');
  const width = 512, middle = 256;
  let bites = 0;
  // Nobody bites in more water than the hammerhead, nor behind its own back.
  const [hammer, stiff, eel] = [[STRIKES.hammerhead, 58], [STRIKES.stiff, 40], [STRIKES.bendy, 34]].map(([strike, length]) => {
    const { area, teeth } = new StrikeWater({ x: 2200, y: 2050, h: 0 }, strike, length, 22);
    assert.ok(teeth.length > 20, 'too few teeth round the warned water');
    let n = 0;
    area.pixels.forEach((on, i) => { if (on) { n++; assert.ok(area.x + i % area.w >= 2200, 'warned of water behind the hunter'); } });
    return n;
  });
  assert.ok(eel < hammer * .8 && stiff < hammer, 'an eel bites in too much water');
  for (const strike of Object.values(STRIKES)) for (const hz of [60, 120]) for (const side of [-1, 0, 1]) {
    const dt = 1 / hz, length = strike === STRIKES.hammerhead ? 58 : 36;
    const origin = { x: 2200, y: 2050 }, h = side * .73, c = Math.cos(h), s = Math.sin(h);
    const p = { x: origin.x + 82 * c, y: origin.y + 82 * s, length: length === 58 ? 56 : 22, vx: -s * side * 115, vy: c * side * 115 };
    const hunt = new Hunt(strike, length);
    let at = origin;
    const tick = () => { at = hunt.tick(dt, at.x, at.y, p, 90, true); };
    const index = (x, y) => (Math.round(y) - origin.y + middle) * width + Math.round(x) - origin.x + middle;
    function draw(calm) {
      const px = new Uint8Array(width * width);
      hunt.warn({ foam(x, y) { px[index(x, y)] = 1; } }, calm, p);
      return px;
    }
    function countJaws(pose, t) {
      let n = 0;
      hunt.jaws({ foam() { n++; } }, pose, false, t);
      return n;
    }
    tick();
    const still = draw(true), moving = draw(false);
    const { water } = hunt;
    for (let i = 1; i < 1.1 * hz; i++) tick();
    assert.ok(hunt.active && !hunt.striking);
    assert.deepEqual(draw(true), still, 'reduced-motion ripples moved');
    const seen = draw(false);
    assert.notDeepEqual(seen, moving);
    assert.deepEqual(seen, draw(false), 'drawing changed the warning');
    assert.ok(countJaws(at, 1) > 40, 'no hinged jaws during wind-up');
    const glows = [];
    hunt.glows(glows, p);
    assert.ok(glows.length > 5, 'no night bioluminescence during wind-up');

    // Every reduced-motion ripple pixel stays inside the warned water mask.
    let drawn = 0;
    for (let k = 0; k < still.length; k++) if (still[k]) {
      drawn++;
      const wx = (k % width) - middle + origin.x, wy = Math.floor(k / width) - middle + origin.y;
      assert.ok(water.contains(wx, wy), 'ripple drawn outside warned water');
    }
    assert.ok(drawn > 100, 'too few ripple pixels drawn');

    const before = bites;
    let launched = 0;
    for (let i = 0; i <= .7 * hz; i++) {
      tick();
      assert.ok(hunt.striking, 'wrong launch or rush duration');
      if (i === 0) {
        assert.ok(countJaws(at, 1.2) > 40, 'jaws closed during rush');
        const rushGlows = [];
        hunt.glows(rushGlows, p);
        assert.equal(rushGlows.length, 0, 'warning glow stayed on during rush');
        launched = draw(false).reduce((a, b) => a + b);
        assert.ok(launched > drawn / 2, 'the warning went out as the hunter launched');
      }
      if (i === Math.round(.6 * hz)) assert.ok(draw(false).reduce((a, b) => a + b) < launched / 2, 'water behind the jaws still looks deadly');
      const x = at.x + Math.cos(at.h) * length * .41, y = at.y + Math.sin(at.h) * length * .41;
      for (let j = -18; j <= 18; j++) for (let k = -18; k <= 18; k++) {
        const sample = { x: x + k, y: y + j };
        if (hunt.caught(at.x, at.y, at.h, sample)) {
          assert.ok(water.contains(sample.x, sample.y), 'bite outside the warned water');
          bites++;
        }
      }
    }
    assert.ok(bites > before);
    if (side) assert.ok((at.h - h) * side > 0, 'did not lead moving prey');
    tick();
    assert.ok(!hunt.active);
    assert.equal(countJaws(origin, 2), 0, 'jaws stayed open after rush');
    for (let i = 0; i < 5 * hz; i++) hunt.tick(dt, origin.x, origin.y, p, 90, true);
    assert.ok(!hunt.active, 'rested less than five seconds');
  }

  // Close-range suction pulls a resting fish toward the hunter, while dashing/sprinting cuts straight through it.
  for (const fast of [false, true]) {
    const hunt = new Hunt(STRIKES.hammerhead, 58);
    const p = { x: 2280, y: 2050, length: 22, vx: 0, vy: 0, dashing: fast, fast };
    let at = { x: 2200, y: 2050, h: 0 };
    for (let i = 0; i < 65; i++) at = hunt.tick(1 / 60, at.x, at.y, p, 120, true) ?? at;
    if (fast) assert.equal(p.x, 2280, 'dashing fish was pulled by ripples');
    else assert.ok(p.x < 2278, 'resting fish felt no pull inside ripples');
  }

  // At the outer bank the nose stops first. It cannot turn and continue the rush along the wall.
  for (const strike of Object.values(STRIKES)) {
    const hunt = new Hunt(strike, 36), y = 2050;
    const p = { x: WORLD.x1 - 50, y, length: 22, vx: 0, vy: 0 };
    let x = p.x - 70, frames = 0;
    for (let i = 0; i < 110; i++) {
      const at = hunt.tick(1 / 60, x, y, p, 90, true);
      if (!at) break;
      x = at.x;
      assert.ok(depthOf(x, y) >= SHALLOW && x + 36 * .41 <= WORLD.x1 - 24);
      if (hunt.striking) frames++;
    }
    assert.ok(frames > 0 && frames < 42 && !hunt.active, 'bank did not end the rush');
  }
  console.log('Passed solo warnings, hinged jaws, night glows, suction, timing, banks, reduced motion and ' + bites + ' bite positions.');
}
