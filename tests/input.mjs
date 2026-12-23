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
    key('keydown', 'KeyQ'); assert.deepEqual(frame().pressed, ['back']);
    key('keydown', 'Backspace'); assert.deepEqual(frame().pressed, ['back']);
    key('keydown', 'Escape', { repeat: true }); assert.deepEqual(frame().pressed, []);
    key('keydown', 'ShiftLeft'); input.clear();
    assert.ok(!frame().fast, 'a held key leaked into the next run');

    // Touch.
    send(canvas, 'pointerdown', { pointerId: 1, button: 0, pointerType: 'touch', clientX: 138, clientY: 100 });
    send(dash, 'pointerdown', { pointerId: 2 });
    f = frame();
    assert.deepEqual([f.x, f.y, f.fast, input.device], [1, 0, true, 'touch']);
    assert.ok(frame().fast, 'holding Dash did not sprint');
    send(dash, 'lostpointercapture', { pointerId: 2 });
    send(canvas, 'lostpointercapture', { pointerId: 1 });
    f = frame();
    assert.deepEqual([f.x, f.y, f.fast], [0, 0, false]);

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
    assert.deepEqual(frame().pressed, ['back']);
    assert.deepEqual(frame().pressed, [], 'holding B pressed it again');
    pads = [pad([0, 0], [0])]; frame(); input.clear();
    assert.ok(!frame().fast, 'a held dash button leaked into the next run');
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
  console.log('Passed keyboard, touch and controller input.');
}
