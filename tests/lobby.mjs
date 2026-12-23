import assert from 'node:assert/strict';

export async function testLobby(load) {
  const { Joining } = await load('lobby');
  const { Seats } = await load('seats');
  const seat = id => ({ id, kind: id.startsWith('pad') ? 'pad' : id, brand: 'xbox' });
  const all = ['left', 'right', 'pad0', 'pad1'].map(seat);
  let j;
  /** Who is where, as `left:-1*` for a ready hunter on the left half. */
  const now = () => j.players.map(p => `${p.n}${p.seat}:${p.alone ? 'alone' : p.side}${p.ready ? '*' : ''}`).join(' ');
  /** One frame with these pressed, written `seat what`. */
  const frame = (presses = [], seats = all) => j.read({ all: seats, pressed: (id, what) => presses.includes(`${id} ${what}`) }).map(d => `${d.n} ${d.what}`);
  const after = (...presses) => { j = new Joining(); for (const p of presses) frame([p].flat()); return now(); };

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

  // Alone: down there, and ready. Company calls it off, until then.
  assert.equal(after('left go', 'left down'), '1left:alone'); assert.equal(j.solo, null, 'went off before they were ready');
  assert.deepEqual(frame(['left go']), ['1 ready']); assert.equal(j.solo, 'left'); assert.equal(j.start, null);
  assert.deepEqual(frame(['left back', 'right go']), [], 'a press after going off alone called it off'); assert.equal(j.solo, 'left');
  j.again(); frame(); assert.equal(j.solo, null, 'off alone again right after coming back'); assert.equal(now(), '1left:alone');
  assert.equal(after('left go', 'left down', 'left up'), '1left:0');
  assert.equal(after('left go', 'left down', 'left left'), '1left:-1');
  assert.equal(after('left go', 'left right', 'left down', 'left right'), '1left:1');
  assert.equal(after('left go', 'left down', 'left back'), '1left:0');
  assert.equal(after('left go', 'left down', 'left back', 'left back'), '');
  assert.equal(after('left go', ['left left', 'left down']), '1left:-1', 'a stick pushed askew went down');
  assert.equal(after('left go', 'left down', 'right go'), '1left:0 2right:0', 'still alone with company');
  assert.equal(after('left go', 'right go', 'left down'), '1left:0 2right:0', 'alone with somebody there');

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
  let starts = 0, solos = 0;
  j = new Joining();
  for (let i = 0; i < 20000; i++) {
    frame([1, 2].map(() => `${pick(all).id} ${pick(['left', 'right', 'down', 'go', 'go', 'back'])}`), pick([all, all, all, all, all, all, without]));
    const [a, b] = j.players;
    assert.ok(j.players.length <= 2 && j.players.every(p => (p.side || p.alone || !p.ready) && !(p.alone && (p.side || b))) && (!b || (a.n !== b.n && a.seat !== b.seat && (!a.side || a.side !== b.side))), now());
    if (j.start) { starts++; j.again(); }
    if (j.solo) { solos++; j.again(); }
  }
  assert.ok(starts > 50 && solos > 50, `only ${starts} starts and ${solos} alone`);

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
    tap('Space', 'Enter'); tap('KeyD', 'ArrowLeft'); tap('Space');
    assert.equal(now(), '1left:1* 2right:-1');
    tap('Backspace'); tap('Backspace'); assert.equal(now(), '1left:1*');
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
  console.log('Passed joining, sides, playing alone, getting ready and lost controllers.');
}
