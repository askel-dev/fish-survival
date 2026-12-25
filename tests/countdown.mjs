import assert from 'node:assert/strict';

export async function testCountdown(load) {
  const { Countdown, hurryAt } = await load('countdown'), { TURN } = await load('duel');
  for (const fps of [30, 60, 144]) {
    const c = new Countdown(), beats = [];
    for (let left = TURN; left > -.5; left -= 1 / fps) { const b = c.tick(Math.max(0, left)); if (b) beats.push({ ...b, left }); }
    const whole = beats.filter(b => b.whole), light = beats.filter(b => !b.whole);
    assert.deepEqual(whole.map(b => b.n), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1], `the seconds at ${fps} frames a second`);
    assert.deepEqual(light.map(b => b.n), [5, 4, 3, 2, 1], 'each half of the last seconds is not a beat');
    for (const b of beats) assert.ok(Math.abs(b.left - (b.whole ? b.n : b.n - .5)) < 1.5 / fps, 'a beat is off the clock');
    assert.ok(beats.every((b, i) => !i || b.k > beats[i - 1].k), 'it does not get more urgent');
  }
  // It never begins with a beat, stands still in a pause, and time that comes back is no beat.
  const c = new Countdown();
  assert.equal(c.tick(4.2), null); assert.equal(c.tick(4.2), null);
  assert.equal(c.tick(TURN), null); assert.equal(c.tick(TURN), null);
  c.reset(); assert.equal(c.tick(3), null);
  assert.deepEqual([TURN, 20.1, 20, 10.1, 10, 0].map(hurryAt), [0, 0, 1, 1, 2, 2]);
  console.log('Passed the last seconds of a turn.');
}
