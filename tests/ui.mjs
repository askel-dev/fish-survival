import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export async function testUi(load) {
  const { Breath } = await load('breath');
  const { Player, DASH_COST } = await load('player');
  const { mouth } = await load('jaw');
  const { species } = await load('species');

  // Stamina shows before the first stroke and while it is short, and goes once it is full again.
  const breath = new Breath(), p = new Player();
  const wait = (seconds, waiting = false) => { for (let i = 0; i < seconds * 60; i++) breath.tick(1 / 60, p, waiting); };
  wait(5, true); assert.ok(breath.shown, 'no bubbles before the start');
  wait(3); assert.ok(!breath.shown, 'bubbles stayed with nothing to tell');
  p.stamina = 100 - DASH_COST; wait(5); assert.ok(breath.shown, 'no bubbles while stamina is short');
  p.stamina = 100; wait(.5); assert.ok(breath.shown); wait(2); assert.ok(!breath.shown);

  // At rest the jaw leaves room for the news between its teeth, on a phone either way up and on a wide screen.
  for (const [w, h] of [[440, 248], [234, 507], [507, 234], [190, 340], [340, 190], [620, 180], [330, 330]]) {
    const { lip, tooth } = mouth(w, h), room = 2 * (Math.min(lip(w / 2 - 74, 1), lip(w / 2 + 74, 1)) - tooth * .5);
    assert.ok(room >= 118, `${Math.round(room)} of the 118 pixels the end screen needs on ${w}x${h}`);
    for (const x of [0, w / 2, w]) {
      assert.ok(lip(x, 0) <= tooth * .5, 'did not shut');
      assert.ok(lip(x, 2) >= h / 2, 'showed before the bite');
    }
  }

  // Every letter on the page is in Nibblet Line, which has no accents, dashes or square brackets.
  const { glyphs } = JSON.parse(readFileSync('fonts/nibblet-line/glyphs.json', 'utf8'));
  const page = ['index.html', 'one.html'].map(f => readFileSync(f, 'utf8').replace(/^[^]*<body[^>]*>/, '').replace(/<script[^]*?<\/script>|<[^>]*>/g, ' ')).join('');
  const names = species.map(s => s.genome.variant ?? '').join(' ').replaceAll('-', ' ');
  const missing = new Set([...page + names + '0123456789:+'].filter(c => c.trim() && !glyphs[c]));
  assert.deepEqual([...missing], [], 'letters the font lacks');
  console.log('Passed stamina bubbles, the closing jaw and lettering.');
}
