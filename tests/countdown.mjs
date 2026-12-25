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

  // The edges glow only once little is left, more and more, and swell without a jump: never off between two beats, and no more than twice a second.
  const { glowAt, WARNS } = await load('countdown'), { edgeAt, barAt, barWide, sunOn, BAR } = await load('dusk');
  assert.deepEqual([TURN, WARNS, 0].map(s => glowAt(s)), [0, 0, 0]);
  const glow = Array.from({ length: WARNS * 60 }, (_, i) => glowAt(WARNS - i / 60)), peak = (from, to) => Math.max(...glow.slice((WARNS - from) * 60, (WARNS - to) * 60));
  assert.ok(peak(20, 15) < peak(10, 5) && peak(10, 5) < peak(2, 0) && peak(2, 0) <= 1, 'the glow does not grow');
  assert.ok(glow.every((g, i) => !i || Math.abs(g - glow[i - 1]) < .16), 'the glow blinks');
  assert.ok(glow.slice(60).every(g => g > .12), 'the glow goes out');
  const swells = glow.filter((g, i) => i > (WARNS - 5) * 60 && g > glow[i - 1] && g >= (glow[i + 1] ?? 1)).length;
  assert.ok(swells <= 11, `${swells} swells in the last five seconds`);
  for (let left = 18; left > .5; left -= .25) assert.ok(glowAt(left - .25, true) >= glowAt(left, true), 'it swells for whoever wants less motion');
  // All four sides glow alike, and the middle is clear.
  for (const [w, h] of [[640, 360], [450, 350], [300, 600]]) {
    for (const [x, y] of [[w >> 1, 0], [w >> 1, h - 1], [0, h >> 1], [w - 1, h >> 1], [0, 0]]) assert.ok(edgeAt(x, y, w, h) > .7, `no glow at ${x}, ${y} of ${w}x${h}`);
    for (let y = h * .25 | 0; y < h * .75; y++) for (let x = w * .25 | 0; x < w * .75; x++) assert.equal(edgeAt(x, y, w, h), 0, 'the glow covers the middle');
  }
  // The sun goes one way along the bar and never off it, and what is behind it is spent.
  for (const wide of [200, 640, 1200].map(barWide)) {
    for (let left = TURN; left > 0; left--) assert.ok(sunOn(wide, left - 1) < sunOn(wide, left), 'the sun stands still');
    const mid = BAR >> 1, bright = left => Array.from({ length: wide }, (_, x) => barAt(x, mid, wide, left)).filter(c => (c & 255) > 200).length;
    assert.ok(bright(TURN) > bright(30) && bright(30) > bright(10) && bright(10) > bright(0), 'the bar does not run down');
    for (const left of [TURN, 30, 5]) for (let x = 0; x < wide; x++) assert.ok(!barAt(x, -1, wide, left, true) && !barAt(x, BAR, wide, left, true), 'the bar is cut off');
  }
  console.log('Passed the last seconds of a turn.');
}
