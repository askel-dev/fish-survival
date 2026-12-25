import assert from 'node:assert/strict';

/** Stamp a frame number on each copy to detect a saved shot being overwritten on a later lap. */
export async function testHighlights(load) {
  const { Highlights } = await load('highlights');
  const before = globalThis.document;
  let allocated = 0, shown, skip;
  const make = tag => {
    const node = {
      style: {}, classList: { toggle() {} }, replaceChildren() {}, remove() {},
      getContext: () => ({ drawImage(source) {
        node.stamp = source.stamp;
        if (source !== sea) shown = source.stamp;
      } }),
    };
    if (tag === 'button') skip = node;
    if (tag === 'canvas') allocated++;
    return node;
  };
  const sea = { width: 960, height: 540, stamp: 0 };
  globalThis.document = { createElement: make, body: { append() {} } };
  try {
    const reel = new Highlights(), at = { x: 50, y: 50 };
    const mark = kind => reel.mark({ kind, ...at, glass: true }, at, at, { x: 0, y: 0, w: 100, h: 100 });
    function swim(n) {
      for (let i = 0; i < n; i++) { sea.stamp++; reel.capture(sea, 1 / 60, false); }
    }
    const calls = [], sound = { drum() {}, announce: s => calls.push(s) };
    assert.equal(reel.open([]), false);
    reel.turn(false);
    swim(120); mark('bonk'); swim(600); mark('eat'); swim(120);
    reel.turn(true);
    swim(120); mark('gulp'); swim(600);
    assert.ok(reel.open([]));
    reel.tick(1.44, sound, false);
    assert.ok(Math.abs(shown - 120) <= 3);
    reel.tick(1.8, sound, false);
    reel.tick(2.45 + 1.44, sound, true);
    assert.ok(Math.abs(shown - 960) <= 3);
    assert.deepEqual(calls, ['That’s a wall.', 'Jackpot!']);
    assert.equal(reel.tick(5, sound, false), false);
    assert.ok(reel.credits);
    assert.equal(reel.tick(8.6, sound, false), true);
    reel.close();
    for (let n = 0; n < 4; n++) {
      for (const second of [false, true]) {
        reel.turn(second);
        swim(120); mark('eat'); swim(300);
      }
      reel.open([]);
      reel.tick(1.44, sound, false);
      assert.ok(Math.abs(shown - 120) <= 3, 'lost the session highlight');
      skip.onclick();
      assert.equal(reel.tick(1.5, sound, false), true);
      reel.close();
    }
    assert.ok(allocated < 150, 'kept allocating frames on rematches');
  } finally {
    if (before === undefined) delete globalThis.document;
    else globalThis.document = before;
  }
}
