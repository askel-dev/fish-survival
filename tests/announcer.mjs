import assert from 'node:assert/strict';

export async function testAnnouncer(load) {
  const { Commentary, JABS } = await load('announcer');
  const mic = new Commentary(() => 0);
  assert.equal(mic.pick('miss'), undefined);
  mic.tick(3);
  assert.equal(mic.pick('miss'), 'Just missed it.');
  mic.reset();
  mic.tick(12.99);
  assert.equal(mic.pick('gulp'), undefined);
  mic.tick(.02);
  assert.ok(mic.pick('gulp'));
  const all = new Set();
  for (const kind of ['bonk', 'tiny', 'spill', 'gulp', 'spree', 'miss']) {
    const deck = new Commentary(() => 0);
    let last;
    for (let i = 0; i < 9; i++) {
      deck.tick(20);
      const line = deck.pick(kind);
      assert.ok(line && line !== last);
      if (i < 8) all.add(line);
      last = line;
    }
  }
  assert.equal(all.size, 48);
  // Between two matches he only says what he has a voice for, always something, and never the same twice running.
  const taunts = new Commentary();
  for (const [kind, { lines }] of Object.entries(JABS)) {
    for (const line of lines) assert.ok(all.has(line), `nobody has recorded ${line}`);
    let last;
    for (let i = 0; i < 12; i++) { const line = taunts.jab(kind); assert.ok(lines.includes(line) && line !== last, `${kind}: ${line} twice`); last = line; }
  }
  // Every line can be set in the big letters, and in two rows it fits a narrow phone and is gone before its tag is.
  const { GLYPHS, HIGH, across, letterPixels, rowsOf } = await load('quip');
  for (const [c, rows] of Object.entries(GLYPHS)) assert.ok(rows.length === HIGH && rows.every(r => r.length === rows[0].length), `ragged letter ${c}`);
  for (const line of all) {
    for (const c of line.toUpperCase().replaceAll(' ', '')) {
      assert.ok(GLYPHS[c], `no letter ${c}`);
      assert.ok(letterPixels(c, 'miss').px.some(p => p), `empty letter ${c}`);
    }
    const rows = rowsOf(line, 145);
    assert.equal(rows.join(' '), line.toUpperCase());
    assert.ok(rows.length <= 2 && rows.every(r => across(r) <= 165), `${line} is too wide`);
    assert.ok(rows.every((r, j) => 1.24 + (j + r.length) * .022 + .12 <= 1.65), `${line} is cut off`);
  }
  assert.equal(mic.meal(4, 30), 'tiny');
  mic.tick(4);
  for (let i = 0; i < 4; i++) assert.equal(mic.meal(12, 30), undefined);
  assert.equal(mic.meal(12, 30), 'spree');
  const quiet = new Commentary(() => .99);
  quiet.tick(90);
  assert.equal(quiet.pick('bonk'), undefined);
}
