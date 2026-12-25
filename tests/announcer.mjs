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
  for (let i = 0; i < 12; i++) all.add(taunts.again('beaten'));
  // He has a voice for all of them, under the name sound.ts looks for, and the sheet he is recorded from has them too.
  const sheet = readFileSync(new URL('../src/voice/README.md', import.meta.url), 'utf8');
  for (const line of all) {
    const file = `${line.toLowerCase().replaceAll('’', '').replace(/[^a-z]+/g, '-').replace(/-$/, '')}.mp3`;
    assert.ok(existsSync(new URL(`../src/voice/${file}`, import.meta.url)), `nobody has recorded ${line}`);
    assert.ok(sheet.includes(`| ${line} | ${file} |`), `${line} is not on the sheet`);
  }
  // Every line can be set in the big letters, and in two rows it fits a narrow phone and is gone before its tag is.
  const { GLYPHS, HIGH, across, clearOf, safePlace, playerBox, letterPixels, rowsOf } = await load('quip');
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
  // So can whatever a bite shakes out, and that and a line never touch, wherever the bite was and however small the page.
  for (const c of '0123456789\u2212') assert.ok(GLYPHS[c], `no letter ${c}`);
  for (const high of [180, 250, 507]) for (let y = .2; y <= .84; y += .01) for (const off of [-60, -20, 0, 20, 60]) {
    const toll = { left: 200, top: y * high - 9, width: 34, height: 19 }, line = { left: 150, top: Math.max(.2 * high, Math.min(.84 * high, y * high + off)) - 19, width: 145, height: 38 };
    const top = clearOf(line, toll, 16, .2 * high, .84 * high), mid = top + line.height / 2;
    assert.ok(top + line.height <= toll.top - 16 + 1e-6 || top >= toll.top + toll.height + 16 - 1e-6, `they overlap at ${y.toFixed(2)} of ${high}`);
    assert.ok(mid >= .2 * high - 1e-6 && mid <= .84 * high + 1e-6, `off the page at ${y.toFixed(2)} of ${high}`);
  }
  assert.equal(clearOf({ left: 0, top: 50, width: 40, height: 19 }, { left: 200, top: 50, width: 34, height: 19 }, 16, 0, 250), 50, 'moved with nothing in the way');
  // The fish swims into a line that was clear when spoken. Keep both players and the spill count visible.
  const camera = { x: 100, y: 200, w: 400, h: 200 };
  assert.deepEqual(playerBox({ x: 300, y: 300 }, 17, camera), { left: .45, top: .4, width: .1, height: .2 });
  for (const [w, h] of [[400, 200], [200, 400], [320, 180]]) {
    let line = { left: 20, top: 50, width: 145, height: 38 };
    const toll = { left: 5, top: 4, width: 34, height: 19 };
    for (let x = -50; x <= w; x += 2) {
      const blocks = [toll, { left: x, top: 40, width: 50, height: 50 }, { left: w - x, top: h - 80, width: 80, height: 80 }];
      const next = safePlace(line, blocks, w, h, 16);
      if (!next) continue;
      assert.ok(next.left >= 0 && next.top >= 0 && next.left + next.width <= w && next.top + next.height <= h);
      for (const b of blocks) assert.ok(next.left >= b.left + b.width + 16 || next.left + next.width <= b.left - 16 ||
        next.top >= b.top + b.height + 16 || next.top + next.height <= b.top - 16);
      assert.deepEqual(safePlace(next, blocks, w, h, 16), next);
      line = next;
    }
  }
  const tag = { left: 20, top: 30, width: 80, height: 20 };
  assert.equal(safePlace(tag, [{ left: 0, top: 0, width: 120, height: 100 }], 120, 100, 16), undefined);
  assert.equal(safePlace(tag, [tag], 200, 60, 16).left, 116);
  assert.equal(mic.meal(4, 30), 'tiny');
  mic.tick(4);
  for (let i = 0; i < 4; i++) assert.equal(mic.meal(12, 30), undefined);
  assert.equal(mic.meal(12, 30), 'spree');
  const quiet = new Commentary(() => .99);
  quiet.tick(90);
  assert.equal(quiet.pick('bonk'), undefined);
}
