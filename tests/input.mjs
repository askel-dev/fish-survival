import assert from 'node:assert/strict';

export async function testInput(load) {
  const { Input } = await load('input');
  const page = new EventTarget(), canvas = new EventTarget(), dash = new EventTarget();
  canvas.setPointerCapture = dash.setPointerCapture = () => {};
  const input = new Input(canvas, dash, 'keys', page);
  const send = (to, type, extra) => {
    const e = Object.assign(new Event(type, { cancelable: true }), extra);
    to.dispatchEvent(e);
    return e;
  };
  const key = (type, code, extra) => send(page, type, { code, ...extra });
  let pads = [];
  const real = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  const pad = (axes = [0, 0], down = [], mapping = 'standard') => ({
    connected: true, mapping, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
  });
  // One animation frame, as main.ts runs it while swimming.
  const frame = () => {
    input.poll();
    const s = input.steering((x, y) => ({ x: x - 100, y: y - 100 }));
    const pressed = ['pause', 'restart', 'confirm', 'back'].filter(p => input.pressed(p)), { lost } = input;
    input.drop();
    return { ...s, pressed, lost };
  };

  try {
    // Keyboard.
    key('keydown', 'KeyD'); key('keydown', 'ArrowUp');
    let f = frame();
    assert.deepEqual([f.x, f.y, f.fast], [1, -1, false]);
    key('keyup', 'KeyD'); key('keyup', 'ArrowUp');
    key('keydown', 'Space'); key('keyup', 'Space');
    assert.ok(frame().fast, 'lost a dash tapped between two frames');
    assert.ok(!frame().fast, 'one tap dashed twice');
    const space = key('keydown', 'Space');
    assert.deepEqual(frame().pressed, [], 'dash pressed a menu button');
    assert.ok(space.defaultPrevented && key('keyup', 'Space').defaultPrevented, 'dash can click a focused button');
    key('keydown', 'KeyR'); assert.deepEqual(frame().pressed, ['restart']);
    key('keydown', 'Escape'); assert.deepEqual(frame().pressed, ['pause']);
    key('keydown', 'KeyQ');
    assert.deepEqual(frame().pressed, ['back']);
    key('keydown', 'KeyQ'); input.poll(); assert.ok(!input.pressed('cancel'), 'keyboard Q emitted pad cancel'); input.drop();
    key('keydown', 'Backspace'); assert.deepEqual(frame().pressed, ['back']);
    key('keydown', 'ArrowLeft'); input.poll(); assert.ok(input.pressed('left')); input.drop();
    key('keydown', 'KeyD'); input.poll(); assert.ok(input.pressed('right')); input.drop();
    key('keydown', 'Escape', { repeat: true }); assert.deepEqual(frame().pressed, []);
    key('keydown', 'ShiftLeft'); input.clear();
    assert.ok(!frame().fast, 'a held key leaked into the next run');

    // Touch.
    send(canvas, 'pointerdown', { pointerId: 1, button: 0, pointerType: 'touch', clientX: 138, clientY: 100 });
    f = frame();
    assert.deepEqual([f.x, f.y, input.device], [0, 0, 'touch'], 'swam to the finger before it was pushed');
    const { REACH } = await load('stick'), thumb = (x, y) => send(canvas, 'pointermove', { pointerId: 1, clientX: 138 + x, clientY: 100 + y });
    thumb(REACH * .1, 0); assert.equal(frame().x, 0, 'a resting thumb steered');
    thumb(REACH * .56, 0); assert.ok(Math.abs(frame().x - .5) < 1e-9, 'no slow swimming on a half-pushed stick');
    thumb(REACH * 3, 0); assert.ok(Math.abs(frame().x - 1) < 1e-9);
    thumb(REACH * 2, 0); assert.ok(frame().x === 0, 'the stick stayed behind');
    thumb(REACH, 0); assert.ok(Math.abs(frame().x + 1) < 1e-9, 'turning back did not answer at once');
    send(dash, 'pointerdown', { pointerId: 2 });
    f = frame();
    assert.ok(f.fast && f.x < -.99, 'could not steer and dash at once');
    assert.ok(frame().fast, 'holding Dash did not sprint');
    send(dash, 'lostpointercapture', { pointerId: 2 });
    send(canvas, 'lostpointercapture', { pointerId: 1 });
    f = frame();
    assert.deepEqual([f.x, f.y, f.fast], [0, 0, false]);
    send(canvas, 'pointerdown', { pointerId: 3, button: 0, pointerType: 'touch', clientX: 50, clientY: 50 });
    send(canvas, 'pointermove', { pointerId: 3, clientX: 90, clientY: 50 });
    input.clear(); assert.equal(frame().x, 0, 'a held stick leaked into the next run');
    send(canvas, 'lostpointercapture', { pointerId: 3 });

    // Mouse: it points at where to swim.
    send(canvas, 'pointerdown', { pointerId: 4, button: 0, pointerType: 'mouse', clientX: 138, clientY: 100 });
    f = frame();
    assert.deepEqual([f.x, f.y, input.device], [1, 0, 'keys']);
    send(canvas, 'lostpointercapture', { pointerId: 4 });
    input.device = 'touch';

    // Controller.
    pads = [null, pad([.1, -.1])];
    f = frame();
    assert.deepEqual([f.x, f.y, input.device], [0, 0, 'touch'], 'a resting stick steered');
    pads = [pad([.6, 0])];
    f = frame();
    assert.ok(Math.abs(f.x - .5) < 1e-9 && input.device === 'pad', 'no slow swimming on a half-tilted stick');
    pads = [pad([0, 0], [13])];
    assert.equal(frame().y, 1);
    for (const button of [0, 5, 7]) {
      pads = [pad([0, 0], [button])]; assert.ok(frame().fast);
      pads = [pad()]; assert.ok(!frame().fast);
    }
    pads = [pad([0, 0], [9])];
    assert.deepEqual(frame().pressed, ['pause', 'confirm']);
    assert.deepEqual(frame().pressed, [], 'holding Start pressed it again');
    pads = [pad([0, 0], [1])];
    input.poll();
    assert.ok(input.pressed('back') && input.pressed('cancel'), 'Circle/B did not emit both back and cancel');
    input.drop();
    assert.deepEqual(frame().pressed, [], 'holding B pressed it again');
    pads = [pad([0, 0], [0])];
    input.poll();
    assert.ok(input.pressed('go'), 'Cross/A did not emit go');
    input.drop();
    input.clear();
    assert.ok(!frame().fast, 'a held dash button leaked into the next run');
    // Stick menu navigation uses hysteresis so wavering near the threshold only fires once.
    pads = [pad()]; frame();
    let rightPresses = 0;
    for (const x of [.7, .55, .7, .55, .7]) { pads = [pad([x, 0])]; input.poll(); if (input.pressed('right')) rightPresses++; input.drop(); }
    assert.equal(rightPresses, 1, 'stick wavering fired multiple menu presses');
    pads = [pad()]; frame();
    pads = [pad([0, 0], [0])]; assert.ok(frame().fast);
    pads = [pad([1, 0])]; frame();
    pads = [null];
    f = frame();
    assert.ok(f.lost && f.x === 0, 'kept swimming without its controller');
    assert.ok(!frame().lost);
    pads = [pad([-1, -1], [], '')];
    assert.equal(frame().x, 0, 'a joystick of unknown layout steered');
  } finally {
    if (real) Object.defineProperty(navigator, 'getGamepads', real); else delete navigator.getGamepads;
  }
  console.log('Passed keyboard, touch, mouse and controller input.');
}
