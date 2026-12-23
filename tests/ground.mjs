import assert from 'node:assert/strict';

/** Ground made ahead, by a worker that answers when told to, is the ground made on the spot. */
export async function testGround(load) {
  const { TILE, beginTerrainFrame, depthOf, finished, paintGround, readyTile, tileAt, warmTerrain } = await load('ground');
  const orders = [], was = globalThis.Worker;
  let hand;
  globalThis.Worker = class { constructor() { hand = this; } postMessage(at) { orders.push(at); } };
  try {
    // The reef: tables, ledges, open sand and a beach.
    warmTerrain(1660, 400, 64, 64);
    assert.ok(orders.length > 100);
    const lone = [];
    for (let n = 0; n < 900; n++) { const x = 1480 + n * 37 % 420 + .5, y = 230 + n * 61 % 400; lone.push([x, y, depthOf(x, y)]); }
    assert.equal(readyTile(1664, 416), undefined);
    beginTerrainFrame();
    for (const at of orders.splice(0)) hand.onmessage({ data: finished(...at) });
    const made = readyTile(1664, 416);
    assert.ok(made && made === tileAt(1664, 416) && made.col.every(c => c));
    for (const [x, y, deep] of lone) assert.equal(tileAt(x, y).depth[(Math.floor(y) & TILE - 1) * TILE + (Math.floor(x) & TILE - 1)], deep, 'another depth at ' + x + ', ' + y);
  } finally {
    // Without its worker it goes on by itself, a tile at a time.
    hand.onerror();
    globalThis.Worker = was;
  }
  for (let n = 0; n < 200; n++) { beginTerrainFrame(); warmTerrain(2600, 900, 64, 64); }
  const alone = readyTile(2624, 928), sent = finished(2624, 928);
  assert.deepEqual(alone.col, new Uint32Array(sent, 0, TILE * TILE));
  assert.ok(alone.col.every((c, i) => c === paintGround(alone, i)));
  console.log('Passed ground made ahead, by a worker and without one.');
}
