import assert from 'node:assert/strict';

export async function testGaze(load) {
  const { Gaze } = await load('gaze'), { SHARK } = await load('shark-above'), { Hunt } = await load('hunt'), { orangeFish } = await load('cast');
  const at = { x: 0, y: 0, h: 0 }, dt = 1 / 60;
  const after = (secs, ...how) => { const g = new Gaze(); for (let i = 0; i < secs / dt; i++) g.tick(dt, at, ...how); return g; };

  // It looks at what is near, whichever side that is on, and wanders with nothing near.
  for (const [x, y] of [[90, 0], [-60, 0], [0, 80], [50, -50]]) {
    const g = after(1, { x, y }, 'calm'), d = Math.hypot(x, y);
    assert.ok(Math.hypot(g.x - x / d, g.y - y / d) < .02, `it doesn’t look at ${x}, ${y}`);
  }
  const far = after(1, { x: -400, y: 0 }, 'calm'), none = after(1, null, 'calm');
  assert.ok(far.x > 0 && Math.abs(far.x - none.x) < 1e-9, 'it sees what is far off behind it');

  // Set on something its eyes are wide open and stay so. Otherwise they are half shut, and blink.
  const set = new Gaze(), calm = new Gaze();
  let blinks = 0, shut = 0;
  for (let i = 0; i < 10 / dt; i++) {
    set.tick(dt, at, { x: 90, y: 0 }, 'set', 1); calm.tick(dt, at, { x: 90, y: 0 }, 'calm');
    if (i > 60) { shut = Math.max(shut, set.lid); blinks += calm.lid === 1; }
  }
  assert.ok(shut < .01 && set.big > .99 && set.back === 1, 'it blinks as it takes aim');
  assert.ok(blinks > 8 && blinks < 30 && calm.lid > .1 && calm.big < .01, `it is calm, and shuts its eyes for ${blinks} frames in 10 seconds`);
  // They go round after a miss, and stop.
  const missed = after(.5, { x: 90, y: 0 }, 'missed');
  assert.ok(missed.dizzy > 3, 'a miss does nothing to it');
  missed.tick(dt, at, null, 'calm');
  assert.equal(missed.dizzy, 0, 'it stays dizzy');

  // The lighthouse's light shuts them at once, whatever it was up to, and they open again a moment after it has gone.
  for (const before of ['calm', 'set', 'missed']) {
    const g = after(1, { x: 90, y: 0 }, before);
    g.tick(dt, at, { x: 90, y: 0 }, 'dazzled');
    assert.equal(g.lid, 1, `it looks into the light, having been ${before}`);
    for (let i = 0; i < 60; i++) { g.tick(dt, at, { x: 90, y: 0 }, 'dazzled'); assert.equal(g.lid, 1, 'it peeps'); }
    assert.ok(g.big < 0, 'they are not squeezed');
    let shut = 0;
    while (g.lid === 1 && shut < 2) { g.tick(dt, at, { x: 90, y: 0 }, 'calm'); shut += dt; }
    assert.ok(shut > .2 && shut < .32, `they stayed shut for ${shut.toFixed(2)} seconds`);
    for (let i = 0; i < 40; i++) g.tick(dt, at, { x: 90, y: 0 }, 'calm');
    assert.ok(g.lid < .3 && Math.abs(g.big) < .05, 'they never opened');
  }
  // Squeezed shut they are pale on its dark head, with a dark fold across each, whichever way it swims and whatever the colour of its back.
  for (const h of [0, 1.1, 2.6, -1.9]) for (const gold of [false, true]) {
    const inks = [], tone = c => (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11;
    after(.5, null, 'dazzled').draw({ sees: () => true, under: (x, y, c) => inks.push(tone(c)), foam() {} }, { x: 100, y: 100, h, beat: 0, bend: 0, deep: 9, gold });
    const pale = inks.filter(t => t > 190).length / inks.length, dark = inks.filter(t => t < 40).length / inks.length;
    assert.ok(pale > .3 && dark > .3 && pale + dark > .99, `shut eyes don’t stand out: ${pale.toFixed(2)} pale, ${dark.toFixed(2)} dark`);
  }
  // The light glares in both for as long, and otherwise there is nothing of it. Held still, it doesn't flicker.
  {
    const shark = { x: 100, y: 100, h: 0, beat: 0, bend: 0, deep: 9 }, seen = (g, still) => { const dots = []; g.glare({ foam: (x, y) => dots.push(`${x},${y}`) }, shark, still); return dots; };
    const g = after(.5, null, 'calm');
    assert.equal(seen(g).length, 0, 'it is dazzled by nothing');
    const looks = [new Set(), new Set()];
    for (let i = 0; i < 60; i++) { g.tick(dt, at, null, 'dazzled'); [false, true].forEach((still, k) => looks[k].add(seen(g, still).join(' '))); }
    assert.ok(looks[0].size === 2 && looks[1].size === 1 && !looks[1].has(''), 'it doesn’t glare');
    const dots = seen(g).map(d => +d.split(',')[1]);
    assert.ok(dots.some(y => y < 88) && dots.some(y => y > 112), 'it glares in one eye');
    for (let i = 0; i < 30; i++) g.tick(dt, at, null, 'calm');
    assert.equal(seen(g).length, 0, 'it goes on glaring');
  }
  // It shakes its head to both sides, less and less, and holds it still again.
  {
    const g = after(.5, null, 'dazzled'), wags = [];
    assert.ok(g.wag === 0);
    g.shake();
    for (let i = 0; i < 40; i++) { g.tick(dt, at, null, 'dazzled'); wags.push(g.wag); }
    assert.ok(Math.max(...wags) > .08 && Math.min(...wags) < -.06 && Math.max(...wags.map(Math.abs)) < .2, 'it hardly shakes its head');
    assert.ok(wags.slice(-10).every(w => Math.abs(w) < 1e-9), 'it never stops shaking it');
  }

  // Drawn, there is one at either end of the hammer, however it turns and swims, as deep as it is, and over the jaws once those are open.
  for (const h of [0, 1.1, 2.6, -1.9]) for (const beat of [0, 2]) for (const over of [false, true]) {
    const dots = [], view = { sees: () => true, under: (x, y, c, deep, mine) => dots.push([x, y, c, deep, mine]), foam: (x, y, c) => dots.push([x, y, c]) };
    after(.5, { x: 90, y: 0 }, 'calm').draw(view, { x: 100, y: 100, h, beat, bend: .4, deep: 9 }, false, over);
    assert.ok(dots.length > 120 && dots.length < 300, `eyes of ${dots.length} pixels`);
    assert.ok(dots.every(d => over ? d.length === 3 : d[3] === 9 && d[4]), 'they are not as deep as it is, or water lies over them');
    // Along its body, and how far to either side of it.
    const [left, right] = [dots.slice(0, dots.length / 2), dots.slice(dots.length / 2)].map(half => {
      const x = half.reduce((s, d) => s + d[0] - 100, 0) / half.length, y = half.reduce((s, d) => s + d[1] - 100, 0) / half.length / SHARK.squash;
      return [x * Math.cos(h) + y * Math.sin(h), y * Math.cos(h) - x * Math.sin(h)];
    });
    assert.ok([left, right].every(([a]) => Math.abs(a - 24) < 2) && right[1] - left[1] > 24 && right[1] - left[1] < 30, `eyes off the hammer: ${left} and ${right}`);
  }

  // In the game for one a lunge that came to nothing shows for a moment, and having given up on a lunge doesn’t.
  const hunt = new Hunt();
  hunt.rest = 5.5; assert.ok(hunt.missed);
  for (const rest of [0, 2, 4]) { hunt.rest = rest; assert.ok(!hunt.missed, `it still shows with ${rest} seconds to go`); }

  // The line round the orange fish is darker than all of its skin, at every size it grows to.
  const light = c => (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11;
  for (const long of [22, 40, 59]) { const fish = orangeFish(long); assert.ok(light(fish.outline) < 60 && (fish.outline & 0xffffff) > 0, 'its line is not dark'); }
  console.log('Passed the hammerhead’s eyes: what they follow, how they show aim, a miss and a light in them, and where they sit.');
}
