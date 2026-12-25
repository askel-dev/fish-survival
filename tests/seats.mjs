import assert from 'node:assert/strict';

export async function testSeats(load) {
  const { Seats } = await load('seats');
  const page = new EventTarget(), seats = new Seats(page);
  const key = (type, code, extra) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { code, ...extra });
    page.dispatchEvent(e);
    return e;
  };
  const down = (code, extra) => key('keydown', code, extra), up = code => key('keyup', code);
  let pads = [];
  const real = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  const pad = (index, axes = [0, 0], held = [], { mapping = 'standard', id = '' } = {}) => ({
    connected: true, mapping, index, id, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i) })),
  });
  // One animation frame: what each seat steers and pressed.
  const frame = (...ids) => {
    seats.poll();
    const out = { paused: seats.paused, lost: [...seats.lost] };
    for (const id of ids) {
      out[id] = seats.steering(id);
      out[id].pressed = ['left', 'right', 'up', 'down', 'go', 'back', 'start'].filter(what => seats.pressed(id, what));
    }
    seats.drop();
    return out;
  };

  try {
    // Two on one keyboard, at once, and neither moves the other.
    for (const code of ['KeyA', 'KeyW', 'ArrowRight', 'ArrowDown', 'Enter']) down(code);
    let f = frame('left', 'right');
    assert.deepEqual(f.left, { x: -1, y: -1, fast: false, pressed: ['left', 'up'] });
    assert.deepEqual(f.right, { x: 1, y: 1, fast: true, pressed: ['right', 'down', 'go'] });
    f = frame('left', 'right');
    assert.deepEqual(f.left, { x: -1, y: -1, fast: false, pressed: [] }, 'a held key was pressed again');
    assert.ok(f.right.fast, 'holding the button let it go');
    for (const code of ['KeyA', 'KeyW', 'ArrowRight', 'ArrowDown', 'Enter']) up(code);
    f = frame('left', 'right');
    assert.deepEqual([f.left.x, f.left.y, f.right.x, f.right.y, f.right.fast], [0, 0, 0, 0, false]);

    // Both ways at once cancel out, and a tap between two frames still counts once.
    down('KeyA'); down('KeyD');
    assert.equal(frame('left').left.x, 0);
    up('KeyA'); up('KeyD');
    down('Space'); up('Space');
    assert.ok(frame('left').left.fast, 'lost a dash tapped between two frames');
    assert.ok(!frame('left').left.fast, 'one tap dashed twice');

    // The keys must not scroll the page or click a focused button, but must leave the browser's other shortcuts alone.
    assert.ok(down('Space').defaultPrevented && up('Space').defaultPrevented && down('Enter').defaultPrevented);
    up('Enter'); frame();
    assert.ok(!down('KeyT').defaultPrevented && !down('KeyR', { ctrlKey: true }).defaultPrevented);
    assert.ok(down('KeyD', { ctrlKey: true }).defaultPrevented);
    assert.equal(frame('left').left.x, 1, 'one player on Ctrl kept the other from swimming');
    up('KeyD'); down('KeyP', { ctrlKey: true }); assert.ok(!frame().paused, 'printing paused');
    down('KeyD', { metaKey: true }); assert.equal(frame('left').left.x, 0, 'a key stays held on a Mac');
    down('KeyW'); key('keyup', 'KeyW', { ctrlKey: true });
    frame(); assert.equal(frame('left').left.y, 0, 'a key let go with Ctrl down stayed held');

    down('Backspace'); down('KeyQ');
    f = frame('left', 'right');
    assert.deepEqual([f.left.pressed, f.right.pressed], [['back'], ['back']]);
    up('Backspace'); up('KeyQ');
    for (const code of ['KeyP', 'Escape']) { down(code); assert.ok(frame().paused); down(code, { repeat: true }); assert.ok(!frame().paused); }
    // On from a pause, or to the other turn: a held direction goes on, a held dash doesn't.
    down('KeyA'); down('Space'); down('KeyS'); up('KeyS'); seats.settle();
    f = frame('left');
    assert.deepEqual(f.left, { x: -1, y: 0, fast: false, pressed: [] });
    up('KeyA'); up('Space'); assert.equal(frame('left').left.x, 0);
    down('KeyA'); page.dispatchEvent(new Event('blur'));
    assert.equal(frame('left').left.x, 0, 'kept swimming after the window lost focus');

    // Two controllers, each its own player. Plugged into the second and fourth slot.
    pads = [null, pad(1, [0, 0], [], { id: 'DualSense Wireless Controller' }), null, pad(3)];
    frame();
    assert.deepEqual(seats.all.map(s => [s.id, s.kind, s.brand]), [
      ['left', 'left', 'xbox'], ['right', 'right', 'xbox'], ['pad1', 'pad', 'playstation'], ['pad3', 'pad', 'xbox'],
    ]);
    pads = [null, pad(1, [-1, 0]), null, pad(3, [0, 0], [13, 0])];
    f = frame('pad1', 'pad3', 'left', 'right');
    assert.deepEqual(f.pad1, { x: -1, y: 0, fast: false, pressed: ['left'] });
    assert.deepEqual(f.pad3, { x: 0, y: 1, fast: true, pressed: ['down', 'go'] });
    assert.deepEqual([f.left.x, f.right.y], [0, 0], 'a controller moved a keyboard player');
    assert.deepEqual(frame('pad1').pad1.pressed, []);

    // A stick wavering about the edge is one press in a menu, not many.
    pads = [pad(0)]; frame();
    let presses = 0;
    for (const x of [.7, .55, .7, .55, .7]) { pads = [pad(0, [x, 0])]; presses += frame('pad0').pad0.pressed.length; }
    assert.equal(presses, 1);
    pads = [pad(0, [.6, 0])];
    assert.ok(Math.abs(frame('pad0').pad0.x - .5) < 1e-9, 'no slow swimming on a half-tilted stick');

    // A DualSense the page may not speak to yet can be connected, one at a time; nothing else asks for it.
    const given = [], hid = Object.assign(new EventTarget(), { getDevices: async () => given, requestDevice: async () => {
      given.push(Object.assign(new EventTarget(), { opened: true, vendorId: 0x054c, productId: 0x0ce6, collections: [], sendReport: async () => {} }));
    } });
    Object.defineProperty(navigator, 'hid', { configurable: true, value: hid });
    try {
      const sony = { id: 'DualSense Wireless Controller' }, two = new Seats(new EventTarget()), settled = () => new Promise(done => setTimeout(done)), left = () => { two.poll(); two.shake(1 / 60); two.drop(); return ['pad0', 'pad1'].filter(id => two.unlinked(id)).join(); };
      pads = []; assert.ok(!left()); pads = [pad(0)]; assert.ok(!left(), 'asked about an Xbox controller');
      pads = [pad(0, [0, 0], [], sony), pad(1, [0, 0], [], sony)]; assert.equal(left(), 'pad0,pad1');
      // Whoever presses the one that is connected is no longer asked, but the other one still is.
      two.link(); await settled(); pads = [pad(0, [0, 0, 0, 0], [], sony), pad(1, [0, 0, 0, 0], [0], sony)];
      const long = new Uint8Array(77); long.set([0, 128, 128, 128, 128]); long[8] = 8 | 32;
      given[0].dispatchEvent(Object.assign(new Event('inputreport'), { reportId: 0x31, data: new DataView(long.buffer) }));
      for (let i = 0; i < 4; i++) left();
      assert.equal(left(), 'pad0', 'the wrong player was asked');
      two.link(); await settled(); assert.ok(!left(), 'asks on after both are connected');
    } finally { delete navigator.hid; }
    pads = [pad(0, [0, 0], [], { id: 'DualSense Wireless Controller' })]; seats.poll(); assert.ok(!seats.unlinked('pad0'), 'asks where the browser has no way to'); seats.drop();

    // Buttons: dash on three, back on one, Start pauses once.
    for (const button of [0, 5, 7]) {
      pads = [pad(0)]; frame();
      pads = [pad(0, [0, 0], [button])]; assert.ok(frame('pad0').pad0.fast);
    }
    // Resting a finger on an analog R2 trigger must not fire a hair-trigger press.
    { const resting = pad(0); resting.buttons[7] = { value: .05, pressed: true };
      pads = [pad(0)]; frame();
      pads = [resting]; assert.equal(frame('pad0').pad0.fast, false, 'a brushed analog trigger fired go'); }
    pads = [pad(0, [0, 0], [1])]; assert.deepEqual(frame('pad0').pad0.pressed, ['back']);
    pads = [pad(0, [0, 0], [3])]; seats.poll(); assert.ok(seats.pressed('pad0', 'north')); seats.drop(); assert.ok(!frame('pad0').pad0.fast);
    pads = [pad(0, [0, 0], [9])]; f = frame('pad0'); assert.ok(f.paused && f.pad0.pressed.join() === 'start' && !f.pad0.fast); assert.ok(!frame().paused, 'holding Start paused again');
    seats.clear(); assert.ok(!frame().paused, 'a held Start leaked into the next turn');

    // A light squeeze can be abandoned. Passing the second threshold commits once.
    const pulses = [], motor = { effects: ['trigger-rumble'], async playEffect(type, params) { pulses.push([type, params]); } };
    const squeeze = (value, aiming, buttons = [], ready = false) => {
      const p = pad(0, [0, 0], buttons);
      p.buttons[7] = { value, pressed: value > .5 };
      p.vibrationActuator = motor;
      pads = [p]; seats.poll();
      const attack = seats.hunt('pad0', aiming, ready);
      seats.shake(1 / 60);
      seats.drop();
      return [attack.fast, attack.cancel];
    };
    squeeze(0, false);
    assert.deepEqual(squeeze(.3, false), [true, false]);
    assert.deepEqual(squeeze(.15, true), [true, false]);
    assert.deepEqual(squeeze(0, true), [false, true]);
    assert.equal(pulses.length, 0, 'a light squeeze buzzed');
    squeeze(.4, false);
    for (const pressure of [.65, .6, .7]) assert.deepEqual(squeeze(pressure, true), [true, false]);
    assert.deepEqual(squeeze(.9, true), [false, false]);
    seats.feel('pad0', 'strike'); seats.shake(1 / 60);
    // It comes up against something once, however it wavers there, and going off is the strongest.
    { const felt = pulses.map(([, p]) => p.rightTrigger);
      assert.ok(pulses.every(([type]) => type === 'trigger-rumble') && felt.filter(k => k > .6).length === 2 && felt[0] > .9 && felt.at(-1) === .9, `felt ${felt}`); }
    seats.still();
    for (const pressure of [1, .7, .3, 0]) assert.deepEqual(squeeze(pressure, false), [false, false]);
    assert.deepEqual(squeeze(1, false), [true, false]);
    assert.deepEqual(squeeze(1, true), [false, false]);
    assert.deepEqual(squeeze(1, false), [false, false]);
    // The heart is only in the light.
    { const before = pulses.length; seats.feel('pad0', 'heart'); seats.shake(1 / 60); assert.equal(pulses.length, before, 'the heart beat in the hands'); }
    motor.effects = ['dual-rumble'];
    seats.feel('pad0', 'strike'); seats.shake(1 / 60);
    assert.equal(pulses.at(-1)[0], 'dual-rumble');
    seats.feel('left', 'strike'); seats.hum('right', { low: 1 }); seats.resist('left', { wall: [6, 8, 7] });
    squeeze(0, false);
    for (const button of [4, 6, 1]) {
      assert.deepEqual(squeeze(0, false, [0]), [true, false]);
      assert.deepEqual(squeeze(0, true, [0, button]), [true, true]);
      squeeze(0, false);
    }
    // The whole way, with a hammerhead at the other end: what it does, frame by frame.
    { const { KINDS, Swimmer } = await load('swimmer'), { ARENA } = await load('duel');
      const shark = () => new Swimmer(KINDS.hammerhead, ARENA, 1100, 1150, 0);
      let h, acts;
      const hold = (value, seconds, buttons = []) => {
        for (let i = 0; i < Math.round(seconds * 60); i++) {
          const [fast, cancel] = squeeze(value, h.stage === 'aim', buttons, h.stage === 'swim' && h.ready);
          if (cancel) h.cancelAim();
          const act = h.tick(1 / 60, { x: 0, y: 0, fast });
          if (act) acts.push(act);
        }
      };
      const fresh = () => { squeeze(0, false); h = shark(); acts = []; };
      const until = (value, ready) => { for (let i = 0; i < 600 && !ready(); i++) hold(value, 1 / 60); assert.ok(ready(), 'waited in vain'); };
      // Short of the edge it only shows where it would go, for as long as it is held, and letting go takes it back.
      fresh(); hold(.3, 1); hold(.8, 1); hold(.3, 1); assert.deepEqual([h.stage, acts], ['aim', []]);
      hold(0, .5); assert.deepEqual([h.stage, acts, h.ready], ['swim', [], true], 'letting go lunged');
      // Past it, it goes off at once, still held, and only once.
      hold(.5, .2); hold(.9, 1 / 60); assert.deepEqual(acts, ['warn']); hold(1, 10); assert.deepEqual(acts, ['warn', 'burst', 'done'], 'held down, it went off again');
      // Eased back, not let go: it aims again, and goes off again.
      acts = []; hold(.4, .1); assert.deepEqual([h.stage, acts], ['aim', []], 'easing back did not make it ready again');
      hold(.9, 1 / 60); assert.deepEqual(acts, ['warn']);
      // Eased back while it is busy, it waits without complaint, and aims as soon as there is a bubble.
      hold(.4, .1); until(.4, () => h.stage === 'aim'); assert.deepEqual(acts, ['warn', 'burst', 'done'], 'waiting for a bubble complained, or lunged by itself');
      hold(0, .1); assert.equal(h.stage, 'swim');
      // Pressed with no bubble it says so once, and then waits as well.
      fresh(); hold(1, .1); until(0, () => h.stage === 'swim'); acts = []; hold(.4, .5); assert.deepEqual(acts, ['tired']);
      until(.4, () => h.stage === 'aim'); assert.deepEqual(acts, ['tired']);
      // Straight to the stop is one lunge.
      fresh(); hold(1, .1); assert.deepEqual(acts, ['warn']);
      // Cancelled, it has to be let go.
      fresh(); hold(.4, .1); hold(.4, 1 / 60, [6]); assert.equal(h.stage, 'swim'); hold(.4, .5); hold(1, .5); hold(.4, .5); assert.deepEqual([h.stage, acts], ['swim', []], 'cancelled, it went on');
      hold(0, .1); hold(.4, .1); assert.equal(h.stage, 'aim');
      // How far along it is, for the picture of it. A button has none.
      hold(.85, 1 / 60); assert.equal(seats.pull('pad0'), 1);
      fresh(); hold(0, .1, [0]); assert.deepEqual([h.stage, seats.pull('pad0')], ['aim', undefined]); hold(0, 1 / 60); assert.deepEqual(acts, ['warn'], 'a button no longer lunges as it is let go');
      squeeze(0, false); seats.still(); }
    squeeze(.4, false); seats.settle();
    assert.deepEqual(squeeze(.4, false), [false, false], 'pressure held through a pause started aiming');
    squeeze(0, false);

    // Held through a restart, or while being plugged in, it does nothing until it is let go.
    pads = [pad(0, [0, 0], [0])]; frame(); seats.clear();
    assert.ok(!frame('pad0').pad0.fast, 'a held dash leaked into the next turn');
    pads = [pad(0)]; frame(); pads = [pad(0, [0, 0], [0])]; assert.ok(frame('pad0').pad0.fast);
    pads = [pad(0, [1, 0], [0])]; frame(); seats.settle();
    assert.deepEqual([frame('pad0').pad0].map(p => [p.x, p.fast]), [[1, false]], 'a stick held over went dead, or a held dash went on');
    pads = []; frame(); pads = [pad(0, [0, 0], [0])];
    assert.deepEqual(frame('pad0').pad0.pressed, [], 'joined by plugging in');

    // Pulled out: said once, and it stops.
    pads = [pad(0, [1, 0])]; frame(); pads = [null];
    f = frame('pad0');
    assert.deepEqual([f.lost, f.pad0.x], [['pad0'], 0]);
    assert.deepEqual(frame().lost, []);
    assert.equal(seats.all.length, 2);
    pads = [pad(0, [-1, -1], [], { mapping: '' })]; frame();
    assert.equal(seats.all.length, 2, 'a joystick of unknown layout got a seat');
  } finally {
    if (real) Object.defineProperty(navigator, 'getGamepads', real); else delete navigator.getGamepads;
  }
  console.log('Passed two players on separate controls.');
}
