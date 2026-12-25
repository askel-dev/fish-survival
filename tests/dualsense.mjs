import assert from 'node:assert/strict';

/*
 * Chrome on Windows stops hearing a wireless DualSense as soon as anything is sent to it. From then on it reports in a long
 * form, which only somebody who speaks to it directly can read, until it is switched off.
 */
export async function testDualSense(load) {
  const { Seats } = await load('seats'), { Input } = await load('input'), { readLong } = await load('dualsense');
  const kept = ['getGamepads', 'hid', 'userAgent'].map(name => [name, Object.getOwnPropertyDescriptor(navigator, name)]);
  const set = (name, value) => Object.defineProperty(navigator, name, { configurable: true, value });
  let there = [], allowed = [];
  const hid = Object.assign(new EventTarget(), { getDevices: async () => allowed.map(c => c.device), requestDevice: async () => {} });
  set('hid', hid);
  set('getGamepads', () => there.map(c => c.seen()));

  /** One controller, as the browser has it and as the page can speak to it. */
  const controller = (index, windows, long = false) => {
    const c = { long, held: [], x: 0, frozen: null, device: Object.assign(new EventTarget(), {
      opened: true, vendorId: 0x054c, productId: 0x0ce6, collections: [{ outputReports: [{ reportId: 0x31 }, { reportId: 0x32 }] }], sent: 0,
      sendReport: async () => { c.device.sent++; c.long = true; },
    }) };
    const read = () => ({ connected: true, mapping: 'standard', index, id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', axes: [c.x, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: c.held.includes(i), value: Number(c.held.includes(i)) })) });
    c.frozen = { ...read() };
    c.seen = () => (windows && c.long ? c.frozen : (c.frozen = read()));
    c.report = () => {
      const b = new Uint8Array(c.long ? 77 : 9), at = c.long ? 1 : 0, buttons = c.long ? 8 : 4;
      b.set([Math.round((c.x + 1) * 127.5), 128, 128, 128], at);
      b[buttons] = 8 | (c.held.includes(0) ? 32 : 0) | (c.held.includes(1) ? 64 : 0);
      b[buttons + 1] = c.held.includes(9) ? 32 : 0;
      c.device.dispatchEvent(Object.assign(new Event('inputreport'), { reportId: c.long ? 0x31 : 1, data: new DataView(b.buffer) }));
    };
    return c;
  };
  const settled = () => new Promise(done => setTimeout(done));
  const play = async (seats, frames = 1) => {
    const pressed = new Set();
    for (let i = 0; i < frames; i++) {
      for (const c of there) c.report();
      seats.poll();
      for (const { id, kind } of seats.all) if (kind === 'pad') { seats.own(id, [255, 80, 0]); if (seats.pressed(id, 'go')) pressed.add(id); }
      seats.shake(1 / 60); seats.drop();
      await settled();
    }
    return [...pressed];
  };
  const tap = async (seats, c) => { c.held = [0]; const by = await play(seats, 5); c.held = []; await play(seats, 5); return by; };
  const ids = seats => seats.all.filter(s => s.kind === 'pad').map(s => s.id);

  try {
    for (const windows of [true, false]) {
      set('userAgent', windows ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
      const on = windows ? 'on Windows' : 'on a Mac';

      // Two that have just been switched on. Their lights are set as soon as it is known which is which.
      const a = controller(0, windows), b = controller(1, windows);
      there = allowed = [a, b];
      let seats = new Seats(new EventTarget());
      await settled(); await play(seats, 3);
      await tap(seats, a); await tap(seats, b);
      assert.ok(a.device.sent && b.device.sent, `nothing was sent ${on}, so this shows nothing`);
      assert.deepEqual(ids(seats), ['pad0', 'pad1'], `a player changed places ${on}`);
      assert.deepEqual([await tap(seats, a), await tap(seats, b)], [['pad0'], ['pad1']], `a controller went silent ${on}`);
      a.x = -1; await play(seats); assert.ok(seats.steering('pad0').x < -.99 && !seats.steering('pad1').x, `the wrong fish swam ${on}`); a.x = 0;

      // The page is loaded again while they are on. Windows tells of neither, or of two that never do a thing.
      for (const told of [false, true]) {
        const c = controller(0, windows, true), d = controller(1, windows, true);
        if (windows && !told) c.seen = d.seen = () => null;
        there = allowed = [c, d];
        seats = new Seats(new EventTarget());
        await settled(); await play(seats, 3); await tap(seats, c); await tap(seats, d);
        const one = await tap(seats, c), two = await tap(seats, d);
        assert.equal(ids(seats).length, 2, `${ids(seats)} for two controllers ${on}`);
        assert.ok(one.length === 1 && two.length === 1 && one[0] !== two[0], `${one} and ${two} after a reload ${on}`);
        // One that goes away is gone.
        there = allowed = [d]; hid.dispatchEvent(Object.assign(new Event('disconnect'), { device: c.device })); seats.poll();
        assert.deepEqual(seats.lost, one); seats.drop();
      }

      // One the page may speak to, one it may not: the other goes on as the browser has it.
      const e = controller(0, windows, true), f = controller(1, windows);
      there = [e, f]; allowed = [e];
      seats = new Seats(new EventTarget());
      await settled(); await play(seats, 3); await tap(seats, e); await tap(seats, f);
      const [mine] = await tap(seats, e);
      assert.ok(mine && mine !== 'pad1', `the one that is connected went silent ${on}`);
      assert.deepEqual(await tap(seats, f), ['pad1'], `the one that isn't went silent ${on}`);
      assert.ok(seats.unlinked('pad1') && !seats.unlinked(mine), `asks the wrong player ${on}`);

      // Alone, too.
      const g = controller(0, windows); there = allowed = [g];
      const input = new Input(new EventTarget(), new EventTarget(), 'keys', new EventTarget());
      const solo = async (frames = 5) => { let any = false; for (let i = 0; i < frames; i++) { g.report(); input.poll(); any ||= input.pressed('confirm'); input.lamp.own([255, 80, 0]); input.shake(1 / 60); input.drop(); await settled(); } return any; };
      await settled(); g.held = [0]; await solo(); g.held = []; await solo();
      assert.ok(g.device.sent); g.held = [9]; assert.ok(await solo(), `Start did nothing ${on}`);
      g.held = []; g.x = 1; await solo(); assert.ok(input.steering(() => ({ x: 0, y: 0 })).x > .99, `the stick did nothing ${on}`);
    }

    // Every button, where the browser's standard layout has it.
    const b = new Uint8Array(77), at = (byte, value) => { b.fill(0); b.set([0, 255, 0, 128, 128]); b[8] = 8; b[byte] = value; const { buttons } = readLong(new DataView(b.buffer)); return buttons.flatMap((p, i) => (p.pressed ? [i] : [])); };
    assert.deepEqual([at(8, 0x28), at(8, 0x48), at(8, 0x18), at(8, 0x88)], [[0], [1], [2], [3]]);
    assert.deepEqual([1, 2, 4, 8, 16, 32, 64, 128].map(k => at(9, k)), [[4], [5], [6], [7], [8], [9], [10], [11]]);
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => at(8, k)), [[12], [12, 15], [15], [13, 15], [13], [13, 14], [14], [12, 14], []]);
    assert.deepEqual(at(10, 1), [16]);
    b.fill(0); b.set([0, 255, 0, 128, 128, 0, 51]); b[8] = 8;
    const { axes, buttons } = readLong(new DataView(b.buffer));
    assert.deepEqual(axes.slice(0, 2), [1, -1]); assert.equal(buttons[7].value, .2);
  } finally {
    for (const [name, was] of kept) if (was) Object.defineProperty(navigator, name, was); else delete navigator[name];
  }
  console.log('Passed a wireless DualSense that Chrome on Windows no longer hears.');
}
