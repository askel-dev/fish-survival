import assert from 'node:assert/strict';

export async function testChunks(load) {
  const { CHUNK, Chunks } = await load('chunks');
  const { TILE, depthOf, tileAt, kept, warmTerrain } = await load('ground');
  const { Ground } = await load('card-ground');
  const { Scenery } = await load('visibility');
  const { sprite } = await load('kit');
  const { WORLD } = await load('map');

  const box = (x0, y0, w, h) => ({ x0, y0, x1: x0 + w, y1: y0 + h });
  const grid = new Chunks();
  grid.add('right', box(CHUNK, 0, 4, 4));
  grid.add('wide', box(-1, -1, 2 * CHUNK, 2 * CHUNK));
  grid.add('left', box(CHUNK - 2, 0, 2, 4));
  grid.add('below', box(0, CHUNK, 4, 4));
  assert.deepEqual(grid.visible(box(0, 0, CHUNK, CHUNK)), ['wide', 'left']);
  assert.deepEqual(grid.visible(box(CHUNK - 1, 0, 2, 4)), ['right', 'wide', 'left']);
  assert.deepEqual(grid.visible(box(CHUNK, 0, 1, 1)), ['right', 'wide']);
  assert.deepEqual(grid.visible(box(-1, -1, 1, 1)), ['wide']);
  assert.deepEqual(grid.visible(box(5, 6, 1, 1)), ['wide']);
  assert.deepEqual(grid.visible(box(0, 0, 0, 1)), []);

  // A collision lookup must not paint terrain. The card is sent the tiles in view, painted, each once, and no more of the rest than are ready.
  const x = WORLD.x1 - CHUNK, y = WORLD.y1 - CHUNK, sent = [];
  depthOf(x, y);
  const tile = tileAt(x, y), before = kept().tiles;
  assert.ok(tile.col.every(c => c === 0));
  const gl = new Proxy({}, { get: (_, name) => (name === 'texSubImage2D' ? (_w, _l, i, j) => sent.push(i + ',' + j) : /^[A-Z]/.test(name) ? 1 : () => ({})) });
  const ground = new Ground(gl, 64, 64), look = (cx, cy) => { sent.length = 0; ground.show(cx, cy, 2, 2); return new Set(sent).size; };
  assert.equal(look(x + TILE - 2, y + TILE - 2), 1);
  assert.equal(kept().tiles, before, 'loaded the next tile at an exclusive edge');
  assert.ok(tile.col.every(Boolean), 'sent a tile with holes in it');
  assert.equal(look(x + TILE - 1, y + TILE - 1), 3);
  assert.equal(kept().tiles, before + 3);
  assert.equal(look(x + TILE - 1, y + TILE - 1), 0, 'sent what the card has already');

  const size = kept().tiles;
  warmTerrain(x, y, TILE, TILE);
  assert.equal(kept().tiles, size + 1);
  assert.ok(tileAt(x - TILE, y - TILE).col.every(c => c === 0), 'painted a neighbouring tile');

  // Of what is reflected and what is lit, a view asks for all that reaches into it, however far off it stands.
  const tower = { x: 120, y: 120, s: sprite(5, 40, 2, 39), mirror: true }, dry = { ...tower, mirror: false }, lamp = { x: 200, y: 100, r: 40 };
  const scene = new Scenery([tower, dry], [], [lamp]);
  assert.deepEqual(scene.mirrors.visible(box(119, 129, 2, 2)), [tower]);
  assert.deepEqual(scene.mirrors.visible(box(119, 110, 2, 8)), []);
  assert.deepEqual(scene.lamps.visible(box(238, 100, 2, 2)), [lamp]);
  assert.deepEqual(scene.lamps.visible(box(244, 100, 2, 2)), []);
  console.log('Passed chunk boundaries, the ground the card is sent, reflections and lamps.');
}
