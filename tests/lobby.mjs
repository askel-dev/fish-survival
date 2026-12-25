import assert from 'node:assert/strict';

export async function testLobby(load) {
  const { COLOURS, Joining } = await load('lobby');
  const { LIGHTS } = await load('dualsense');
  const { orangeFish } = await load('cast');
  const { Seats } = await load('seats');
  const seat = id => ({ id, kind: id.startsWith('pad') ? 'pad' : id, brand: 'xbox' });
  const all = ['left', 'right', 'pad0', 'pad1'].map(seat);
  let j;
  /** Who is where, as `left:-1*` for a ready hunter on the left half. */
  const now = () => j.players.map(p => `${p.n}${p.seat}:${p.side}${p.ready ? '*' : ''}`).join(' ');
  /** One frame with these pressed, written `seat what`. */
  const frame = (presses = [], seats = all) => j.read({ all: seats, pressed: (id, what) => presses.includes(`${id} ${what}`) }).map(d => `${d.n} ${d.what}`);
  const after = (...presses) => { j = new Joining(); for (const p of presses) frame([p].flat()); return now(); };

  // Each of them is the orange fish once, so neither player's colour may look like it, nor like the other's. On a controller too.
  const hue = ([r, g, b]) => (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180 / Math.PI + 360) % 360, apart = (a, b) => Math.abs((a - b + 540) % 360 - 180);
  const fish = hue([0, 8, 16].map(shift => [...orangeFish(22).tones].reduce((sum, c) => sum + (c >>> 24 ? c >>> shift & 255 : 0), 0)));
  assert.ok(fish > 10 && fish < 45, `the orange fish is ${fish.toFixed(0)} degrees`);
  for (const [what, mine] of Object.entries({ screen: n => [1, 3, 5].map(i => parseInt(COLOURS[n].slice(i, i + 2), 16)), controller: n => LIGHTS[n] })) {
    for (const n of [1, 2]) assert.ok(apart(hue(mine(n)), fish) > 30, `player ${n} is ${apart(hue(mine(n)), fish).toFixed(0)} degrees from the orange fish on the ${what}`);
    assert.ok(apart(hue(mine(1)), hue(mine(2))) > 90, `the players look alike on the ${what}`);
  }

  // Coming in.
  assert.equal(after(), '');
  assert.equal(after('left left', 'left right', 'left up', 'left back'), '', 'joined without pressing go');
  assert.equal(after('left go'), '1left:0');
  assert.equal(after('pad0 go', 'left go'), '1pad0:0 2left:0', 'numbered by the seat and not by who came first');
  assert.equal(after(['left go', 'right go']), '1left:0 2right:0', 'two at once');
  assert.equal(after('left go', 'right go', 'pad0 go'), '1left:0 2right:0', 'a third one got in');
  assert.equal(after('left go', 'right go', 'left back', 'pad0 go'), '2right:0 1pad0:0', 'P2 was renumbered, or P1 not given out again');
  assert.equal(after(['left go', 'left right']), '1left:0', 'swam before joining');

  // Picking a side.
  assert.equal(after('left go', 'left left'), '1left:-1');
  assert.equal(after('left go', 'left right'), '1left:1');
  assert.equal(after('left go', 'left left', 'left left'), '1left:-1', 'swam off the edge');
  assert.equal(after('left go', 'left left', 'left right'), '1left:0');
  assert.equal(after('left go', 'left up'), '1left:0');
  after('left go'); assert.deepEqual(frame(['left go']), ['1 no'], 'ready with nobody picked'); assert.equal(now(), '1left:0');

  // A taken side: a swap, unless whoever is there has settled.
  assert.equal(after('left go', 'right go', 'left left', 'right left'), '1left:1 2right:-1');
  assert.equal(after('left go', 'right go', 'left right', 'right right'), '1left:-1 2right:1');
  assert.equal(after('left go', 'right go', 'left left', 'right right', 'right left', 'right left'), '1left:1 2right:-1', 'no swap across the middle');
  after('left go', 'right go', 'left left', 'left go');
  assert.deepEqual(frame(['right left']), ['2 no']); assert.equal(now(), '1left:-1* 2right:0', 'took a settled side');

  // Ready, and backing out a step at a time.
  after('left go', 'left left');
  assert.deepEqual(frame(['left go']), ['1 ready']); assert.equal(now(), '1left:-1*');
  assert.deepEqual(frame(['left right']), []); assert.equal(now(), '1left:-1*', 'swam while ready');
  assert.deepEqual(frame(['left back']), ['1 back']); assert.equal(now(), '1left:-1');
  assert.deepEqual(frame(['left back']), ['1 back']); assert.equal(now(), '1left:0');
  assert.deepEqual(frame(['left back']), ['1 leave']); assert.equal(now(), '');
  assert.equal(after('left go', 'left left', 'left go', 'left go'), '1left:-1', 'go did not take ready back');
  assert.equal(after('left go', ['left left', 'left go']), '1left:-1*');

  assert.equal(after('left go', 'left down', 'left go'), '1left:0', 'down started another game');
  assert.equal(after('left go', 'left right', 'left down'), '1left:1', 'down lost the chosen side');

  // Up after choosing an animal summons a ready bot on the vacant side without readying P1 (unless P1 was already ready).
  assert.equal(after('left go', 'left right', 'left up'), '1left:1 2bot:-1*');
  assert.equal(j.start, null, 'started before P1 readied against the bot');
  assert.equal(j.botLevel, 2, 'default bot level is Nimble (2)');
  // Up and down go round the bots, a stronger or a weaker one at a time.
  for (const [way, levels] of [['up', [3, 1, 2]], ['down', [1, 3, 2]]]) for (const level of levels) {
    assert.deepEqual(frame([`left ${way}`]), ['2 tune']); assert.equal(j.botLevel, level, `${way} went to ${j.botLevel}`);
  }
  assert.equal(now(), '1left:1 2bot:-1*', 'choosing a bot moved somebody');
  // Back dismisses the bot first while keeping P1 on their side.
  assert.deepEqual(frame(['left back']), ['2 leave']); assert.equal(now(), '1left:1');
  // Diagonal stick tilts with left/right must not also summon or tune a bot on the same frame.
  assert.deepEqual(frame(['left left', 'left up']), ['1 swim']); assert.equal(now(), '1left:0');
  assert.deepEqual(frame(['left right', 'left up']), ['1 swim']); assert.equal(now(), '1left:1');
  // Swimming back to center also dismisses the bot, without tuning on a diagonal tilt.
  assert.deepEqual(frame(['left up']), ['2 join']); assert.equal(now(), '1left:1 2bot:-1*');
  assert.deepEqual(frame(['left left', 'left up']), ['1 swim']); assert.equal(now(), '1left:0');
  assert.equal(j.botLevel, 2, 'diagonal swim back tuned the bot');
  // A second human pressing go replaces the bot seamlessly.
  frame(['left right']); frame(['left up']); assert.equal(now(), '1left:1 2bot:-1*');
  assert.deepEqual(frame(['right go']), ['2 join']); assert.equal(now(), '1left:1 2right:0');
  // Summon again, tune to 3, then press go to start; again() preserves botLevel.
  after('left go', 'left right', 'left up', 'left up');
  assert.equal(j.botLevel, 3);
  assert.deepEqual(frame(['left go']), ['1 ready']);
  assert.deepEqual(j.start, { fish: 'left', hunter: 'bot' });
  assert.deepEqual(frame(['right go']), []); assert.ok(j.start, 'bot vanished for lack of a controller');
  j.again(); frame(); assert.equal(now(), '1left:1', 'bot kept a place in the lobby');
  assert.equal(j.botLevel, 3, 'bot level was not preserved after a match');
  frame(['right go', 'right left']); frame(['left up']); assert.equal(now(), '1left:1 2right:0');
  // Calling a bot while already ready starts immediately.
  assert.equal(after('right go', 'right left', 'right go', 'right up'), '1right:-1* 2bot:1*');
  assert.deepEqual(j.start, { fish: 'bot', hunter: 'right' });
  after('left go', 'pad1 go', 'left back', 'pad1 right', 'pad1 up');
  assert.equal(now(), '2pad1:1 1bot:-1*');
  frame([], all.filter(s => s.id !== 'pad1')); assert.equal(now(), '', 'bot left behind without a player');

  // Off they go: only with both there, both ready.
  after('left go', 'left left', 'left go'); assert.equal(j.start, null, 'started alone');
  after('left go', 'pad1 go', 'left right', 'pad1 left', 'left go'); assert.equal(j.start, null, 'started before both were ready');
  frame(['pad1 go']); assert.deepEqual(j.start, { fish: 'left', hunter: 'pad1' });
  assert.deepEqual(frame(['left back', 'pad1 go']), []); assert.ok(j.start, 'a press after the start called it off');

  // Back from a match: the same two, on the same sides, who get ready anew.
  j.again();
  assert.equal(j.start, null); assert.equal(now(), '1left:1 2pad1:-1');
  assert.deepEqual(frame(['left go', 'pad1 go']), [], 'the press that ended the match also got them ready');
  frame(['left left']); frame(['left left']); assert.equal(now(), '1left:-1 2pad1:1', 'could not swap after a match');
  frame(['left go', 'pad1 go']); assert.deepEqual(j.start, { fish: 'pad1', hunter: 'left' });
  j.again(); frame(); frame(['left back']); frame(['left back']); assert.equal(now(), '2pad1:1', 'could not leave after a match');

  // Controllers come and go.
  const without = all.filter(s => s.id !== 'pad1');
  after('left go', 'pad1 go', 'pad1 left');
  assert.deepEqual(frame([], without), ['2 leave']); assert.equal(now(), '1left:0');
  assert.deepEqual(frame([], without), []);
  frame(); assert.equal(now(), '1left:0', 'joined by being plugged in');
  frame(['pad1 go']); assert.equal(now(), '1left:0 2pad1:0');
  after('left go', 'pad1 go', 'left right', 'pad1 left', ['left go', 'pad1 go']);
  frame([], without); assert.equal(j.start, null, 'started with a controller that is gone'); assert.equal(now(), '1left:1*');
  after('left go', 'pad1 go', 'left right', 'pad1 left', ['left go', 'pad1 go']);
  j.again(); assert.deepEqual(frame([], without), ['2 leave'], 'one pulled out during the match is still in');

  // Whatever they press, no two share a side or a number, and nobody is ready in the middle.
  let seed = 7;
  const pick = list => list[(seed = Math.imul(seed, 1103515245) + 12345 >>> 0) % 65536 % list.length];
  let starts = 0;
  j = new Joining();
  for (let i = 0; i < 20000; i++) {
    frame([1, 2].map(() => `${pick(all).id} ${pick(['left', 'right', 'up', 'down', 'go', 'go', 'back'])}`), pick([all, all, all, all, all, all, without]));
    const [a, b] = j.players;
    assert.ok(j.players.length <= 2 && j.players.every(p => (p.side || !p.ready)) && (!b || (a.n !== b.n && a.seat !== b.seat && (!a.side || a.side !== b.side))), now());
    assert.ok(j.botLevel >= 1 && j.botLevel <= 3, `bad bot level ${j.botLevel}`);
    if (j.start) { starts++; j.again(); }
  }
  assert.ok(starts > 50, `only ${starts} starts`);

  // With the real controls: two on one keyboard, and a controller taking over from one of them.
  const page = new EventTarget(), seats = new Seats(page);
  let pads = [];
  const real = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  const pad = (down = [], x = 0) => ({ index: 0, id: 'Xbox', connected: true, mapping: 'standard', axes: [x, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })) });
  const tap = (...codes) => {
    for (const code of codes) page.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code }));
    seats.poll(); j.read(seats); seats.drop();
    for (const code of codes) page.dispatchEvent(Object.assign(new Event('keyup', { cancelable: true }), { code }));
  };
  try {
    j = new Joining();
    tap('Space', 'ShiftRight'); tap('KeyD', 'KeyJ'); tap('Space');
    assert.equal(now(), '1left:1* 2right:-1');
    tap('KeyU'); tap('KeyU'); assert.equal(now(), '1left:1*');
    pads = [pad()]; tap();
    pads = [pad([0])]; tap(); tap(); assert.equal(now(), '1left:1* 2pad0:0', 'holding the button pressed it again');
    pads = [pad([], -1)]; tap(); tap(); pads = [pad([0])]; tap();
    assert.deepEqual(j.start, { fish: 'left', hunter: 'pad0' });
    j = new Joining(); pads = [pad()]; tap(); pads = [pad([9])]; tap();
    assert.equal(now(), '1pad0:0', 'Start did not join');

    // Whoever took up other controls during a match has those here too, and the old ones can join anew.
    after('pad0 go', 'right go', 'pad0 left', 'right right');
    j.reseat(1, 'left'); frame(); assert.equal(now(), '1left:-1 2right:1');
    frame(['left go']); assert.equal(now(), '1left:-1* 2right:1');
  } finally {
    if (real) Object.defineProperty(navigator, 'getGamepads', real); else delete navigator.getGamepads;
  }
  console.log('Passed joining, sides, getting ready and lost controllers.');
}
