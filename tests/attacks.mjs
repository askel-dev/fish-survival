import assert from 'node:assert/strict';

export async function testAttacks(load) {
  const { Hunt } = await load('hunt'), { STRIKES } = await load('strike'), { WORLD } = await load('map');
  const { depthOf } = await load('ground'), { SHALLOW } = await load('player');
  const width = 512, middle = 256;
  let bites = 0;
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
    tick();
    const still = draw(true), moving = draw(false);
    for (let i = 1; i < 1.1 * hz; i++) tick();
    assert.ok(hunt.active && !hunt.striking);
    assert.deepEqual(draw(true), still, 'reduced-motion ripples moved');
    const seen = draw(false);
    assert.notDeepEqual(seen, moving);
    assert.deepEqual(seen, draw(false), 'drawing changed the warning');

    // Flood in from outside the drawn rim. This uses actual foam pixels, independently of the hit test.
    const queue = [0];
    seen[0] = 2;
    for (let i = 0; i < queue.length; i++) {
      const j = queue[i];
      for (const k of [j - 1, j + 1, j - width, j + width]) if (seen[k] === 0) {
        seen[k] = 2;
        queue.push(k);
      }
    }
    assert.ok(queue.length > width * width / 2);
    const before = bites;
    for (let i = 0; i <= .7 * hz; i++) {
      tick();
      assert.ok(hunt.striking, 'wrong launch or rush duration');
      const x = at.x + Math.cos(at.h) * length * .41, y = at.y + Math.sin(at.h) * length * .41;
      for (let j = -18; j <= 18; j++) for (let k = -18; k <= 18; k++) {
        const sample = { x: x + k, y: y + j };
        if (hunt.caught(at.x, at.y, at.h, sample)) {
          assert.notEqual(seen[index(sample.x, sample.y)], 2, 'bite outside the drawn water');
          bites++;
        }
      }
    }
    assert.ok(bites > before);
    if (side) assert.ok((at.h - h) * side > 0, 'did not lead moving prey');
    tick();
    assert.ok(!hunt.active);
    for (let i = 0; i < 5 * hz; i++) hunt.tick(dt, origin.x, origin.y, p, 90, true);
    assert.ok(!hunt.active, 'rested less than five seconds');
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
  console.log('Passed solo warnings, timing, banks, reduced motion and ' + bites + ' bite positions.');
}
