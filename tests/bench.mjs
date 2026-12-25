import assert from 'node:assert/strict';

export async function testBench(load) {
  const { BenchMeter, formatFps, lapSteering, seeded } = await load('fps');

  // Seeded PRNG is deterministic and stays in [0, 1).
  const a = seeded(7), b = seeded(7);
  for (let i = 0; i < 20; i++) {
    const x = a(), y = b();
    assert.equal(x, y);
    assert.ok(x >= 0 && x < 1);
  }

  // Steering traces a unit circle without dashing.
  for (const step of [0, 25, 100, 240]) {
    const s = lapSteering(step);
    assert.ok(Math.abs(Math.hypot(s.x, s.y) - 1) < 1e-9);
    assert.equal(s.fast, false);
  }

  // Formatting: whole numbers from 100 up, one decimal below.
  assert.equal(formatFps(0), '0');
  assert.equal(formatFps(NaN), '0');
  assert.equal(formatFps(24.34), '24.3');
  assert.equal(formatFps(59.96), '60.0');
  assert.equal(formatFps(100), '100');
  assert.equal(formatFps(1482.6), '1483');

  // Slow device (~10 FPS, 100 ms/frame): stays at batch=1, finishes warmup without hanging, and reports ~10 FPS.
  const slow = new BenchMeter();
  assert.equal(slow.progress, null);
  let ticks = 0;
  while (slow.phase !== 'done' && ticks < 200) {
    assert.equal(slow.batch, 1);
    slow.record(slow.batch, 100);
    ticks++;
  }
  assert.equal(slow.phase, 'done');
  assert.ok(Math.abs(slow.fps - 10) < 0.01, `expected 10 fps, got ${slow.fps}`);
  assert.ok(ticks < 60, `slow device took too many slices: ${ticks}`);

  // Fast device (~2000 FPS, 0.5 ms/frame) with 1 ms coarse clock: scales batch up and measures accurately.
  const fast = new BenchMeter();
  let clock = 0;
  let lastTick = 0;
  ticks = 0;
  while (fast.phase !== 'done' && ticks < 500) {
    const n = fast.batch;
    const before = Math.floor(clock);
    clock += n * 0.5;
    const after = Math.floor(clock);
    const dt = after - before;
    fast.record(n, dt);
    if (fast.phase === 'measure') {
      assert.ok(fast.progress !== null && fast.progress >= 0 && fast.progress <= 1);
    }
    lastTick = n;
    ticks++;
  }
  assert.equal(fast.phase, 'done');
  assert.ok(lastTick >= 32, `batch did not scale up on fast GPU: ${lastTick}`);
  assert.ok(Math.abs(fast.fps - 2000) < 100, `expected ~2000 fps, got ${fast.fps}`);

  // Ultra-fast device (6000 FPS): hits MAX_FRAMES cap cleanly and reports ~6000 FPS.
  const ultra = new BenchMeter();
  while (ultra.phase !== 'done') ultra.record(ultra.batch, ultra.batch / 6);
  assert.equal(ultra.phase, 'done');
  assert.equal(ultra.progress, 1);
  assert.ok(Math.abs(ultra.fps - 6000) < 1);

  // Reset returns to indeterminate warmup.
  ultra.reset();
  assert.equal(ultra.phase, 'warm');
  assert.equal(ultra.batch, 1);
  assert.equal(ultra.progress, null);
  assert.equal(ultra.fps, 0);

  console.log('Passed device benchmark pacing and FPS averaging.');
}
