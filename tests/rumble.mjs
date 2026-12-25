import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';

export async function testRumble(load) {
  const { Rumble, Heart, FEELS, RATE } = await load('rumble');
  const { Knock } = await load('knock'), { pulses, Phone } = await load('phone'), { turning, strokes, Sparks } = await load('rumble');
  const { DualSenses, DualSense, Finger, Lamp, LIGHTS, lightReport, GRIPS, SLACK, airGrip, chargeGrip, gripBytes, waveReport, gripReport, readHold, BLOCK } = await load('dualsense');
  const { strength, setStrength, turnStrength } = await load('touch');
  setStrength(1);

  // On plain motors. One effect at a time, so all of it has to be in the last one sent.
  let sent = [], stopped = 0;
  const pad = (effects = ['dual-rumble']) => ({ vibrationActuator: { effects, async playEffect(type, p) { sent.push([type, p]); }, async reset() { stopped++; } } });
  const run = (r, seconds, p, each) => { for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(); r.tick(1 / 60, p); } };
  const plain = pad();
  // Short clicks can fall entirely between two frames. Each should still
  // reach the controller once, without shifting the rest of the rhythm.
  for (const fps of [25, 30, 60, 120]) for (const what of ['clock', 'tired', 'strike', 'whizz']) {
    const r = new Rumble();
    sent = [];
    r.play(what);
    for (let i = 0; i < fps * 2; i++) r.tick(1 / fps, plain);
    assert.deepEqual(sent.map(([, p]) => p.duration), FEELS[what].map(b => Math.round(b.lasts * 1000)), `${what} at ${fps} fps`);
  }
  for (const what of Object.keys(FEELS)) {
    const r = new Rumble();
    sent = [];
    r.play(what); run(r, 2, plain);
    assert.ok(sent.length, `${what} is not felt`);
    for (const [, p] of sent) assert.ok(p.duration > 0 && p.duration <= 150 && [p.strongMagnitude, p.weakMagnitude].every(m => m >= 0 && m <= 1), what);
    const n = sent.length;
    run(r, 1, plain);
    assert.equal(sent.length, n, `${what} never ended`);
  }
  let r = new Rumble();
  sent = [];
  run(r, .5, plain, () => r.hum({ low: .5 }));
  assert.ok(sent.length >= 3 && sent.length < 12, `a steady hum was sent ${sent.length} times`);
  r.play('eat'); r.hum({ low: .5 }); r.tick(1 / 60, plain);
  assert.ok(sent.at(-1)[1].strongMagnitude > .5 && sent.at(-1)[1].weakMagnitude > .4, 'a bite cut the hum off');
  run(r, .1, plain, () => r.hum({ low: .5 }));
  stopped = 0; run(r, .1, plain);
  assert.equal(stopped, 1, 'a hum that was over went on');

  // Motors in the triggers, and a driver that only says it has them.
  r = new Rumble(); sent = [];
  r.play('edge'); r.tick(1 / 60, pad(['dual-rumble', 'trigger-rumble']));
  assert.deepEqual([sent[0][0], sent[0][1].rightTrigger], ['trigger-rumble', 1]);
  const liar = pad(['trigger-rumble']), good = liar.vibrationActuator.playEffect;
  liar.vibrationActuator.playEffect = async (type, p) => { if (type === 'trigger-rumble') throw new Error('no'); return good(type, p); };
  r = new Rumble(); sent = []; r.play('edge'); r.tick(1 / 60, liar);
  await new Promise(done => setTimeout(done));
  assert.equal(sent[0]?.[0], 'dual-rumble', 'nothing was felt without motors in the triggers');
  r.play('edge'); r.tick(1 / 60, pad(['trigger-rumble']));
  assert.equal(sent.at(-1)[0], 'trigger-rumble', 'a different controller inherited a broken trigger');
  for (const pause of [true, false]) {
    let reject;
    const slow = pad(['trigger-rumble']), motor = slow.vibrationActuator, play = motor.playEffect;
    motor.playEffect = (...args) => reject ? play(...args) : new Promise((_, fail) => { reject = fail; });
    const r = new Rumble();
    sent = []; stopped = 0;
    r.play('edge'); r.tick(1 / 60, slow);
    if (pause) { r.stop(); assert.equal(stopped, 1, 'blur waited for another frame'); }
    else { r.play('bite'); r.tick(1 / 60, slow); }
    reject(new Error('late'));
    await new Promise(done => setTimeout(done));
    assert.deepEqual(sent.map(([type]) => type), pause ? [] : ['trigger-rumble'], 'an old click played over a stop or a new bite');
  }
  for (const none of [undefined, null, {}, { vibrationActuator: null }]) { r.play('eat'); r.tick(1 / 60, none); }

  // No two that one player can feel in a turn are alike on plain motors, which take a moment to follow.
  const motors = what => {
    const r = new Rumble(), out = [[], []], at = [0, 0];
    let now = [0, 0], until = 0, t = 0;
    const p = { vibrationActuator: { effects: ['dual-rumble'], async playEffect(_, e) { now = [e.strongMagnitude, e.weakMagnitude]; until = t + e.duration / 1000; }, async reset() { now = [0, 0]; } } };
    r.play(what);
    for (let i = 0; i < 72; i++) { t = i / 60; r.tick(1 / 60, p); at.forEach((v, m) => out[m].push(at[m] += ((t < until ? now[m] : 0) - v) * (1 - Math.exp(-1 / 60 / .03)))); }
    return out;
  };
  /** 0 with nothing in common, 1 for the same, wherever one of them begins. */
  const alike = (a, b) => Math.max(...Array.from({ length: 13 }, (_, n) => {
    let both = 0, each = 0;
    a.forEach((row, m) => row.forEach((v, i) => { both += v * (b[m][i + n - 6] ?? 0); each += v * v + b[m][i] ** 2; }));
    return 2 * both / each;
  }));
  for (const mine of [['heart', 'eat', 'meal', 'dash', 'tired', 'air', 'bump', 'scrape', 'grow', 'bitten', 'whizz', 'clock', 'haha'], ['clock', 'tired', 'air', 'bump', 'scrape', 'spark', 'edge', 'strike', 'lunge', 'miss', 'bite', 'bonk', 'dazzled']]) {
    const felt = mine.map(motors);
    // A grain and a spark are what the light ticks are made of: many in a row tell those.
    felt.forEach((a, i) => felt.slice(0, i).forEach((b, j) => { const k = alike(a, b); if (![mine[i], mine[j]].some(n => ['scrape', 'spark'].includes(n))) assert.ok(k < .7, `${mine[j]} and ${mine[i]} feel ${k.toFixed(2)} alike`); }));
  }
  // The strongest is stronger than the middling, not cut off to the same.
  const peak = low => { const r = new Rumble(), out = new Int8Array(RATE); r.hum({ low }); r.tick(1 / 60, null, { plays: true, play: from => from.render(out) }); return Math.max(...out); };
  assert.ok(peak(1) > peak(.5) * 1.5, 'strong and middling feel the same');

  // As a waveform: heard on the side it is on, and over when it is over.
  const play = (what, side, heft) => {
    const r = new Rumble(), out = new Int8Array(RATE * 2 * 2);
    r.play(what, 1, side, heft); r.tick(1 / 60, null, { plays: true, play: from => from.render(out) });
    const loud = hand => out.reduce((sum, v, i) => sum + (i % 2 === hand ? v * v : 0), 0);
    let turns = 0; for (let i = 2; i < out.length; i += 2) if (out[i] * out[i - 2] < 0) turns++;
    return { turns, left: loud(0), right: loud(1), end: out.slice(-200), silent: r.silent };
  };
  for (const what of Object.keys(FEELS)) {
    const { left, right, end, silent } = play(what, 0);
    assert.ok(left + right > 0 && silent && end.every(v => !v), what);
  }
  const from = play('heart', -1);
  assert.ok(from.left > 0 && !from.right, 'the hammerhead was felt on the wrong side');
  r = new Rumble(); r.hum({ low: 1 }); r.tick(1 / 60, null, { plays: true, play() {} });
  const long = new Int8Array(RATE * 2); r.render(long);
  assert.ok(long.slice(0, 400).some(v => v > 40) && long.slice(-400).every(v => !v), 'a page that hangs keeps a hum going');

  // Turned down it is weaker, and off there is nothing, not even of what was going on.
  const full = play('bite', 0).left;
  setStrength(.5); assert.ok(play('bite', 0).left < full * .7);
  r = new Rumble(); sent = []; r.play('bite'); r.tick(1 / 60, plain);
  const half = sent[0][1].strongMagnitude;
  setStrength(0); stopped = 0; r.tick(1 / 60, plain); assert.equal(stopped, 1, 'it went on after it was turned off');
  sent = []; r.play('bite'); run(r, .5, plain, () => r.hum({ low: 1 })); assert.ok(half > .3 && half < 1 && !sent.length);
  assert.ok(!play('bite', 0).left);
  assert.deepEqual([turnStrength(), turnStrength(), turnStrength()], [1, .5, 0]);
  setStrength(1); assert.equal(strength(), 1);

  // A heart that quickens, and rests when nothing is near.
  const beats = danger => { const h = new Heart(); let n = 0; for (let i = 0; i < 600; i++) h.tick(1 / 60, danger, () => n++); return n; };
  assert.ok(!beats(0) && beats(.3) > 5 && beats(1) > beats(.3) * 1.5);

  // It is up at once and comes down slowly, never quicker than before, until it rests. Another life starts calm.
  { const h = new Heart(), at = []; let t = 0;
    const live = (seconds, danger) => { for (let i = 0; i < seconds * 60; i++) h.tick(1 / 60, danger, () => at.push(t)), t += 1 / 60; };
    live(1 / 60, 1); assert.equal(h.fear, 1, 'it took a while to be afraid');
    live(2, 1); at.length = 0; live(8, 0);
    const gaps = at.slice(1).map((v, i) => v - at[i]);
    assert.ok(at.length > 4 && at.at(-1) - at[0] > 2 && at.at(-1) - at[0] < 4.5, `after an escape it beat ${at.length} times`);
    assert.ok(gaps.every((g, i) => !i || g >= gaps[i - 1] - .02) && !h.fear, 'it did not calm down');
    live(1, 1); h.rest(); at.length = 0; live(2, 0); assert.ok(!at.length, 'fear outlived the fish'); }

  // Weight: a heavy meal is deeper than a light one, and what moves goes from hand to hand.
  assert.ok(play('eat', 0, 0).turns > play('eat', 0, 1).turns * 1.4, 'a big fish went down like a small one');
  { const r = new Rumble(), out = new Int8Array(Math.round(RATE * .9) * 2); r.play('hunter'); r.tick(1 / 60, null, { plays: true, play: from => from.render(out) });
    const loud = (hand, from, to) => out.slice(from * out.length, to * out.length).reduce((sum, v, i) => sum + (i % 2 === hand ? v * v : 0), 0);
    assert.ok(loud(0, 0, .25) > loud(1, 0, .25) * 2 && loud(1, .75, 1) > loud(0, .75, 1) * 2, 'the hammerhead did not roll by'); }

  // Water: only in a hard turn, on the outside of it, and never on plain motors.
  const [down] = turning({ heading: 0, bend: .3, speed: 90 }), [hard, outside] = turning({ heading: Math.PI / 2, bend: 1, speed: 90 });
  assert.ok(!down.wash && hard.wash > .3 && outside > .5);
  const swims = d => strokes({ phase: 1.5, effort: 1 }, d)[0].wash;
  assert.ok(swims(0) > .1 && !swims(1), 'its own swimming drowns its heart');
  r = new Rumble(); sent = []; run(r, .5, plain, () => { r.hum(hard); r.hum(...strokes({ phase: 1.5, effort: 1 }, 0)); }); assert.ok(!sent.length, 'the water droned on plain motors');
  const crackle = near => { const s = new Sparks(); let n = 0; for (let i = 0; i < 60; i++) s.tick(1 / 60, near, () => n++); return n; };
  assert.ok(!crackle(null) && crackle(0) >= 3 && crackle(1) > crackle(0) * 2);
  { const s = new Sparks(); let n = 0;
    for (let i = 0; i < 60; i++) s.tick(1 / 60, i % 2 ? null : 0, () => n++);
    assert.equal(n, crackle(0), 'flickering at the far edge felt like point-blank aim'); }

  // One knock into the reef, and then a grain for each bit of the way along it, however long that takes.
  const slide = speed => { const k = new Knock(); let knocks = 0, grains = 0; for (let i = 0; i < 60; i++) { k.tick(1 / 60, i ? 6 : 80, 0, speed); if (k.k) { knocks++; assert.ok(k.side > .5); } if (k.scrapes) grains++; } return [knocks, grains]; };
  assert.deepEqual(slide(0), [1, 0]); assert.equal(slide(60)[0], 1);
  assert.ok(slide(60)[1] >= 8 && slide(30)[1] < slide(60)[1]);
  { const k = new Knock(); k.tick(1 / 60, 10, 0, 50); assert.ok(!k.k, 'brushing past it was a knock'); }

  // A phone: on and off in turn, one thing at a time, and what comes by itself waits.
  for (const what of Object.keys(FEELS)) { const p = pulses(what); assert.ok(p.length % 2 && p.every(ms => Number.isInteger(ms) && ms >= 10), what); }
  assert.ok(pulses('eat', 1, 1)[0] > pulses('eat', 1, 0)[0]);
  setStrength(0); assert.deepEqual(pulses('bite'), []); setStrength(1);
  assert.ok(!new Phone().can); new Phone().play('bite');
  const buzzed = [];
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: p => buzzed.push(p) });
  try {
    const phone = new Phone();
    phone.play('bitten'); phone.play('heart'); phone.play('scrape'); assert.equal(buzzed.length, 1, 'the heart cut a bite off');
    phone.play('eat'); assert.equal(buzzed.length, 2); phone.stop(); assert.equal(buzzed.at(-1), 0); phone.stop(); assert.equal(buzzed.length, 3);
    phone.play('heart'); assert.equal(buzzed.length, 4);
  } finally { delete navigator.vibrate; }

  // The packets.
  const signed = (id, data) => assert.equal(new DataView(data.buffer).getUint32(data.length - 4, true), crc32(Buffer.from([0xa2, id, ...data.slice(0, -4)])), 'wrong checksum');
  const samples = Int8Array.from({ length: BLOCK * 2 }, (_, i) => i - 32), wave = waveReport(23, samples);
  assert.equal(wave.length, 141);
  assert.deepEqual([wave[0], wave[1], wave[6], wave[7], wave[8]], [0x70, 0x91, 23, 0x92, 64]);
  assert.deepEqual([...new Int8Array(wave.buffer, 9, 64)], [...samples]);
  signed(0x32, wave);
  const every = { slack: SLACK, ...GRIPS, ...Object.fromEntries([0, 1, 2, 3, 4].map(n => [`air ${n}`, airGrip(n, 4)])), ...Object.fromEntries([0, .3, .6, 1].map(k => [`charge ${k}`, chargeGrip(k)])) };
  for (const [name, grip] of Object.entries(every)) for (const k of [1, .5, 0]) {
    const bytes = gripBytes(grip, k), wireless = gripReport(true, bytes, 3), cable = gripReport(false, bytes);
    assert.equal(bytes.length, 11);
    assert.ok(bytes.every(b => Number.isInteger(b) && b >= 0 && b < 256), name);
    assert.deepEqual([wireless.id, wireless.data.length, cable.id, cable.data.length], [0x31, 77, 2, 47]);
    assert.deepEqual([...wireless.data.slice(12, 23)], bytes);
    assert.deepEqual([...cable.data.slice(10, 21)], bytes);
    signed(0x31, wireless.data);
    if (!k) assert.deepEqual(bytes, gripBytes(SLACK), `${name} is felt when all is off`);
  }
  // Read back as the controller does: three bits of strength for each tenth of the way that is told to push.
  const strong = ([, a, b, ...f]) => { const zones = a | b << 8, force = f.slice(0, 4).reduce((n, v, i) => n + v * 256 ** i, 0); return Array.from({ length: 10 }, (_, i) => (zones >> i & 1 ? Math.floor(force / 8 ** i) % 8 + 1 : 0)); };
  assert.deepEqual(strong(gripBytes(GRIPS.empty)), [...GRIPS.empty.push]);
  // The wall gives way before the lunge fires at .85, or it would be taken away before it snaps. With no bubble there is
  // none, but it doesn't push out a finger that waits to aim again.
  assert.ok(GRIPS.ready.wall[0] >= 4 && GRIPS.ready.wall[1] <= 7 && GRIPS.ready.wall[2] === 8, 'the wall is weak, or in the way');
  assert.ok(GRIPS.empty.push.slice(0, 5).every(k => k <= airGrip(2, 2).push[0]) && GRIPS.empty.push.slice(6).every(k => k === 8), 'an empty trigger pushes itself off, or gives way');
  assert.deepEqual(strong(gripBytes({ push: [0, 8, 1, 0, 5, 0, 0, 3, 0, 8] })), [0, 8, 1, 0, 5, 0, 0, 3, 0, 8]);
  // Each bubble spent makes it stiffer, for either animal, and part of a bubble is none.
  for (const most of [4, 1]) {
    const stiff = Array.from({ length: most + 1 }, (_, n) => strong(gripBytes(airGrip(n, most)))[0]);
    assert.ok(stiff.every((k, n) => !n || k < stiff[n - 1]) && stiff[0] === 8 && stiff[most] === 1, `${most} bubbles: ${stiff}`);
  }
  assert.equal(airGrip(1.9, 2), airGrip(1, 2));
  assert.notDeepEqual(gripBytes(GRIPS.ready, .5), gripBytes(GRIPS.ready));

  // A bite kicks, thrashes for a while and is over, whatever is said meanwhile. A pause ends it.
  const felt = [], ear = { resist: g => felt.push(g) }, finger = new Finger();
  const hold = (seconds, grip) => { felt.length = 0; for (let i = 0; i < Math.round(seconds * 60); i++) { finger.resist(grip); finger.tick(1 / 60, ear); } };
  hold(.1, GRIPS.ride); assert.ok(felt.every(g => g === GRIPS.ride));
  finger.feel('miss'); finger.feel('bite'); hold(1, GRIPS.ride);
  const shakes = felt.filter(g => g.shake).map(g => g.shake[0]);
  assert.ok(felt[0].push[0] === 8 && shakes.length > 12 && shakes.every((k, i) => !i || k <= shakes[i - 1]), 'the fish did not struggle');
  assert.ok(felt.findIndex(g => g === GRIPS.ride) / 60 < .75 && felt.at(-1) === GRIPS.ride);
  finger.feel('bite'); finger.stop(); hold(.1, SLACK); assert.ok(felt.every(g => g === SLACK), 'a bite went on through a pause');
  finger.resist(GRIPS.ready); finger.tick(1 / 60); finger.tick(1 / 60, ear); assert.equal(felt.at(-1), SLACK, 'a trigger nobody speaks for stayed stiff');
  finger.feel('air'); finger.resist(airGrip(1, 1)); finger.tick(1 / 60, ear);
  assert.ok(felt.at(-1).shake);
  hold(.1, GRIPS.ready); assert.ok(felt.every(g => g === GRIPS.ready), 'recharge hid the wall while aiming');

  // The light: only what is meant is set, or a trigger would let go and the grips fall silent.
  for (const wireless of [true, false]) for (const light of [null, [1, 2, 3]]) {
    const { id, data } = lightReport(wireless, light, 5), at = wireless ? 2 : 0, body = data.slice(at, at + 47);
    assert.deepEqual([id, data.length], wireless ? [0x31, 77] : [2, 47]);
    if (wireless) { signed(0x31, data); assert.equal(data[0], 0x50); }
    const want = new Uint8Array(47);
    if (light) { want[1] = 4; want.set(light, 44); } else { want[38] = 2; want[41] = 2; }
    assert.deepEqual([...body], [...want]);
  }
  const shone = (seconds, { fear = 0, solid = false, steady = false, lamp = new Lamp(), feel = () => {} } = {}) => {
    const out = [], d = { steady, shine: c => out.push([...c]) };
    for (let i = 0; i < Math.round(seconds * 60); i++) { feel(i / 60, lamp); lamp.own(LIGHTS[2]); lamp.dread(fear, solid); lamp.tick(1 / 60, d); }
    return out;
  };
  const red = ([r, g, b]) => r > 200 && g < 10 && b < 10, dark = c => c.every(v => !v), mine = c => String(c) === String(LIGHTS[2]);
  assert.ok(shone(.5).every(mine));
  // Racing, it is a flash for each beat, and no more than three in a second.
  { const h = new Heart(), out = shone(4, { fear: 1, feel: (_, l) => h.tick(1 / 60, 1, k => l.feel('heart', k)) }), flashes = out.filter((c, i) => red(c) && !(i && red(out[i - 1]))).length;
    assert.ok(flashes >= 9 && flashes <= 12, `${flashes} flashes in 4 s`); }
  assert.ok(shone(.5, { fear: 1, solid: true }).every(red), 'the pull is not red throughout');
  assert.equal(new Set(shone(1, { fear: .5, steady: true, feel: (_, l) => l.feel('heart') }).map(String)).size, 1, 'it flickered where it should not');
  { const lamp = new Lamp(), caught = shone(2, { lamp, feel: (t, l) => { if (!t) l.feel('bitten'); } });
    assert.ok(caught[0].every(v => v === 255) && caught.slice(8, 85).every(dark) && mine(caught.at(-1)), 'it did not go out and come back');
    lamp.feel('bitten'); lamp.stop(); assert.ok(shone(.1, { lamp }).every(mine), 'it stayed dark through a pause'); }
  // Taken over once, told only of what is new and not too often, and given back.
  { const got = [], d = new DualSense(Object.assign(new EventTarget(), { collections: [{ outputReports: [{ reportId: 0x32 }] }], sendReport: async (id, data) => { got.push([id, [...data.slice(2, 49)]]); } }));
    d.leave(); assert.ok(!got.length, 'a light nobody touched was changed');
    d.shine([9, 0, 0]); d.shine([9, 0, 0]); d.shine([8, 0, 0]);
    assert.deepEqual(got.map(([, b]) => [b[41], b[44]]), [[2, 0], [0, 9]]);
    await new Promise(done => setTimeout(done, 60));
    d.shine([8, 0, 0]); assert.equal(got.at(-1)[1][44], 8); assert.ok(got.every(([, b]) => !b[0]), 'the light touched a trigger');
    d.leave(); assert.deepEqual(got.at(-1)[1].slice(44), [0, 0, 64]); }

  // Two of them, which the browser doesn't say apart. Whoever presses something shows which is which.
  const device = () => {
    const d = Object.assign(new EventTarget(), { opened: false, vendorId: 0x054c, productId: 0x0ce6, collections: [{ outputReports: [{ reportId: 0x31 }, { reportId: 0x32 }] }], got: [] });
    d.open = async () => { d.opened = true; };
    d.sendReport = async (id, data) => { d.got.push([id, data]); };
    d.reads = (x, cross, pull = 0) => { const b = new Uint8Array(77); b.set([0, 128 + x * 127, 128, 128, 128, 0, pull * 255]); b[8] = 8 | (cross ? 32 : 0); d.dispatchEvent(Object.assign(new Event('inputreport'), { reportId: 0x31, data: new DataView(b.buffer) })); };
    return d;
  };
  const devices = [device(), device()], hid = Object.assign(new EventTarget(), { getDevices: async () => devices, requestDevice: async () => devices });
  Object.defineProperty(navigator, 'hid', { configurable: true, value: hid });
  try {
    const all = new DualSenses();
    await new Promise(done => setTimeout(done));
    assert.equal(all.count, 2);
    const g = (index, x, cross) => ({ index, id: 'DualSense Wireless Controller', axes: [x, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: cross && i === 0 })) });
    const both = (a, b, frames = 5) => { for (let i = 0; i < frames; i++) { devices[1].reads(...a); devices[0].reads(...b); all.match([g(0, ...a), g(1, ...b)]); } };
    both([0, false], [0, false]);
    assert.ok(!all.of(g(0)) && !all.of(g(1)), 'guessed which is which');
    both([0, true], [0, true]);
    assert.ok(!all.of(g(0)), 'guessed while both did the same');
    both([0, true], [0, false]);
    assert.equal(all.of(g(0))?.device, devices[1], 'took one for the other');
    // Then the other is the one that is left, before its player has done a thing.
    both([0, false], [0, false], 1);
    assert.equal(all.of(g(1))?.device, devices[0], 'the last one was not known by itself');
    // A quick stick is told of a little later by one than by the other, which is no reason to part them.
    for (let i = 0; i < 60; i++) { devices[1].reads(Math.sin((i - 1) * .3), false); devices[0].reads(0, false); all.match([g(0, Math.sin(i * .3), false), g(1, 0, false)]); }
    assert.equal(all.of(g(0))?.device, devices[1], 'parted by a quick stick');

    // It is told of a trigger once, and a wave goes on by itself until it has been quiet for a while.
    const one = all.of(g(0)), { got } = devices[1];
    one.resist(GRIPS.ready); one.resist({ ...GRIPS.ready });
    assert.equal(got.filter(([id]) => id === 0x31).length, 1);
    // Another strength is felt at once.
    setStrength(.5); one.resist(GRIPS.ready); setStrength(1);
    assert.deepEqual([...got.at(-1)[1].slice(12, 23)], gripBytes(GRIPS.ready, .5));
    r = new Rumble(); r.play('lunge'); r.tick(1 / 60, null, one);
    await new Promise(done => setTimeout(done, 300));
    const waves = got.filter(([id]) => id === 0x32).length;
    assert.ok(waves > 22 && waves < 36, `${waves} packets in .3 s, for about 28`);
    all.rest();
    assert.deepEqual([...got.filter(([id]) => id === 0x31).at(-1)[1].slice(12, 23)], gripBytes(SLACK), 'a trigger was left stiff');
    // One that refuses is left to the browser's own rumble.
    devices[1].sendReport = async () => { throw new Error('gone'); };
    await new Promise(done => setTimeout(done, 200));
    assert.ok(!one.plays);

    // A trigger is told again if that didn't get through.
    { const d = device(), told = new DualSense(d); let lost = true;
      d.sendReport = async (id, data) => { if (lost) throw new Error('lost'); d.got.push([id, data]); };
      told.resist(GRIPS.ready); await new Promise(done => setTimeout(done)); lost = false;
      told.resist(GRIPS.ready); told.resist(GRIPS.ready); assert.equal(d.got.length, 1, 'a trigger stayed as it was'); }

    // A held trigger alone can show that a pairing was wrong.
    {
      const d = device(), p = g(0, 0, false);
      hid.getDevices = async () => [d];
      const single = new DualSenses();
      await new Promise(done => setTimeout(done));
      d.reads(0, false); single.match([p]); assert.equal(single.of(p)?.device, d);
      p.buttons[7].value = 1;
      for (let i = 0; i < 60; i++) single.match([p]);
      assert.equal(single.of(p), undefined, 'the other player kept the trigger');
    }

    // Changing controllers in solo play must stop the previous stream and
    // release its trigger even when both controllers stay connected.
    {
      const { Input } = await load('input'), a = device(), b = device();
      hid.getDevices = async () => [a, b];
      const input = new Input(new EventTarget(), new EventTarget(), 'keys', new EventTarget());
      await new Promise(done => setTimeout(done));
      let pads;
      const real = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
      const frame = which => {
        pads = [a, b].map((d, i) => {
          const x = Number(which === i);
          d.reads(x, false);
          return { ...g(i, x, false), connected: true, mapping: 'standard' };
        });
        input.poll(); input.finger.resist(GRIPS.ready); input.rumble.hum({ low: 1 }); input.shake(1 / 60); input.drop();
      };
      try {
        for (let i = 0; i < 5; i++) frame(0);
        assert.ok(a.got.some(([id]) => id === 0x32));
        frame(1);
        const lastGrip = a.got.findLast(([id, data]) => id === 0x31 && data[2] & 4);
        assert.deepEqual([...lastGrip[1].slice(12, 23)], gripBytes(SLACK));
        const n = a.got.length, m = b.got.length;
        await new Promise(done => setTimeout(done, 60));
        assert.ok(b.got.length > m && a.got.length === n, 'both controllers kept playing');
      } finally {
        input.fine.match([]);
        if (real) Object.defineProperty(navigator, 'getGamepads', real); else delete navigator.getGamepads;
      }
    }

    // The second one's player is first, while only the first is open or allowed: they are parted once somebody plays.
    for (const late of [true, false]) {
      const a = device(), b = device(); let opened;
      b.open = () => new Promise(done => { opened = done; });
      hid.getDevices = async () => (late ? [a, b] : [a]);
      const some = new DualSenses(), frames = n => { for (let i = 0; i < n; i++) { a.reads(0, false); b.reads(1, false); some.match([g(0, 1, false)]); } };
      await new Promise(done => setTimeout(done));
      a.reads(0, false); some.match([g(0, 0, false)]);
      assert.equal(some.of(g(0))?.device, late ? undefined : a, 'taken for the first while the second was still opening');
      if (!late) some.of(g(0)).resist(GRIPS.ready);
      frames(30); assert.ok(!some.of(g(0)), 'one player felt what the other did');
      if (!late) { assert.deepEqual([...a.got.at(-1)[1].slice(12, 23)], gripBytes(SLACK), 'the wrong trigger was left stiff'); hid.getDevices = async () => [a, b]; hid.dispatchEvent(new Event('connect')); await new Promise(done => setTimeout(done)); }
      opened(); await new Promise(done => setTimeout(done));
      frames(5); assert.equal(some.of(g(0))?.device, b, 'the right one was not found');
    }
  } finally { delete navigator.hid; }
  assert.equal(readHold(9, new DataView(new ArrayBuffer(10))), null);
  // The triggers are told of in another place by each kind of report.
  for (const [id, length, at] of [[1, 9, 7], [1, 63, 4], [0x31, 77, 5]]) { const b = new Uint8Array(length); b[at + 1] = 255; assert.deepEqual(readHold(id, new DataView(b.buffer)).pulls, [0, 1], `report ${id} of ${length}`); }
  console.log('Passed what a controller lets its player feel.');
}
