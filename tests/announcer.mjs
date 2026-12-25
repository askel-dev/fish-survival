import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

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
    for (let i = 0; i < 12; i++) {
      deck.tick(20);
      const line = deck.pick(kind);
      assert.ok(line && line !== last);
      all.add(line);
      last = line;
    }
  }
  assert.equal(all.size, 59);
  // Between two matches he always says something, and never the same twice running.
  const taunts = new Commentary();
  for (const [kind, { lines }] of Object.entries(JABS)) {
    for (const line of lines) all.add(line);
    let last;
    for (let i = 0; i < 12; i++) { const line = taunts.jab(kind); assert.ok(lines.includes(line) && line !== last, `${kind}: ${line} twice`); last = line; }
  }
  // He has a voice for all of them, under the name sound.ts looks for, and the sheet he is recorded from has them too.
  const sheet = readFileSync(new URL('../src/voice/README.md', import.meta.url), 'utf8');
  for (const line of all) {
    const file = `${line.toLowerCase().replaceAll('’', '').replace(/[^a-z]+/g, '-').replace(/-$/, '')}.mp3`;
    assert.ok(existsSync(new URL(`../src/voice/${file}`, import.meta.url)), `nobody has recorded ${line}`);
    assert.ok(sheet.includes(`| ${line} | ${file} |`), `${line} is not on the sheet`);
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
