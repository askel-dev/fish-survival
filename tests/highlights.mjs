import assert from 'node:assert/strict';

/** Stamp a frame number on each copy to detect a saved shot being overwritten on a later lap. */
export async function testHighlights(load) {
  const { Highlights, SHOT } = await load('highlights'), { Commentary } = await load('announcer');
  const before = globalThis.document;
  let allocated = 0, shown, skip;
  const make = tag => {
    const node = {
      style: {}, querySelector() { return null; }, replaceChildren() {}, remove() {},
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
    const at = { x: 50, y: 50 }, far = { x: 950, y: 50 }, view = { x: 0, y: 0, w: 1000, h: 500 };
    let reel, said;
    const mark = (kind, near = false, out = 0) => reel.mark({ kind, ...at, glass: true, n: 5, out: Array(out).fill(at) }, at, near ? at : far, view);
    const swim = (n, over = false) => { for (let i = 0; i < n; i++) { sea.stamp++; if (reel.due(1 / 60, over)) reel.capture(sea, 480, []); } };
    const say = kind => said.push([kind, shown]);
    /** Plays it, and gives what he said and which frame was on then. */
    const watch = () => {
      said = [];
      assert.ok(reel.open([]), 'nothing to show');
      let t = 0;
      while (!reel.tick(t, false, say)) t += 1 / 60;
      assert.ok(Math.abs(t - SHOT) < .05 && SHOT < 3, 'the replay drags on');
      reel.close();
      assert.equal(said.length, 1);
      return said[0];
    };

    // A match in which nothing happened goes straight to the score.
    reel = new Highlights();
    assert.equal(reel.open([]), false);
    reel.turn(false); swim(120); mark('eat'); swim(60); mark('dusk'); swim(60, true);
    assert.equal(reel.open([]), false);

    // One moment a match, whichever turn it was in, and a wall only when there was nothing better.
    const best = (...marks) => { reel = new Highlights(); marks.forEach((m, i) => { if (i < 2) reel.turn(i > 0); swim(120); mark(...m); swim(120); }); return watch()[0]; };
    assert.equal(best(['bonk'], ['bonk']), 'bonk');
    assert.equal(best(['miss', true], ['bonk']), 'miss');
    assert.equal(best(['miss'], ['bonk']), 'bonk');
    assert.equal(best(['bonk'], ['miss', true], ['spilt', false, 5]), 'spill');
    assert.equal(best(['spilt', false, 9], ['won', true]), 'beaten');
    assert.equal(best(['bonk'], ['won']), 'bonk');

    // He speaks once it has hit, not before. What comes after the end of a match is still in it.
    reel = new Highlights();
    reel.turn(false); swim(600);
    const hit = sea.stamp;
    mark('won', true); swim(200, true);
    const [, frame] = watch();
    assert.ok(frame > hit && frame < hit + 12, `he spoke ${frame - hit} frames after it`);
    assert.ok(shown > hit + 30 && shown < hit + 50, `it ended ${shown - hit} frames after it`);

    // A new match starts afresh, keeps no more pictures than the last, and can be skipped.
    for (let n = 0; n < 4; n++) {
      reel.turn(false); swim(120);
      const from = sea.stamp;
      mark('bonk'); swim(300); reel.turn(true); swim(300);
      const [, on] = watch();
      assert.ok(on > from && on < from + 12, 'showed a moment of another match');
    }
    reel.open([]);
    assert.equal(reel.tick(.1, false, say), false);
    skip.onclick();
    assert.equal(reel.tick(.2, false, say), true);
    allocated = 0;
    reel = new Highlights();
    for (let n = 0; n < 6; n++) { reel.turn(n % 2 > 0); swim(200); mark('spilt', false, n); swim(200); }
    assert.ok(allocated < 100, `kept ${allocated} pictures`);

    // The announcer has something to say about each, and doesn't repeat himself.
    const mic = new Commentary();
    for (const kind of ['beaten', 'spill', 'miss', 'gulp', 'tiny', 'bonk']) for (let i = 0, last; i < 12; i++) { const line = mic.again(kind); assert.ok(line && line !== last); last = line; }
  } finally {
    if (before === undefined) delete globalThis.document;
    else globalThis.document = before;
  }
}
