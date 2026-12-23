import assert from 'node:assert/strict';

export async function testChunks(load) {
  const { CHUNK, Chunks } = await load('chunks');
  const { TILE, depthOf, tileAt, kept, warmTerrain } = await load('ground');
  const { View } = await load('view');
  const { envAt } = await load('light');
  const { scenery } = await load('scene');
  const { Scenery } = await load('visibility');
  const { sprite } = await load('kit');
  const { aglow } = await load('glow');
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

  // A collision lookup must not paint terrain. Exactly the visible pixels change as the camera moves.
  const x = WORLD.x1 - CHUNK, y = WORLD.y1 - CHUNK;
  depthOf(x, y);
  const tile = tileAt(x, y);
  assert.ok(tile.col.every(c => c === 0));
  const env = envAt(13), tiny = new View(2, 2), before = kept().tiles;
  tiny.begin(x + TILE - 2, y + TILE - 2, env);
  assert.equal(kept().tiles, before, 'loaded the next tile at an exclusive edge');
  assert.equal(tile.col.filter(Boolean).length, 4);
  tiny.begin(x + TILE - 1, y + TILE - 1, env);
  assert.equal(kept().tiles, before + 3);
  assert.equal(tileAt(x + TILE, y + TILE).col.filter(Boolean).length, 1);
  assert.equal(tile.col.filter(Boolean).length, 4);

  const size = kept().tiles;
  warmTerrain(x, y, TILE, TILE);
  assert.equal(kept().tiles, size + 1);
  assert.ok(tileAt(x - TILE, y - TILE).col.every(c => c === 0), 'painted a neighbouring tile');

  const tower = { x: 120, y: 120, s: sprite(5, 40, 2, 39), mirror: true };
  const coral = sprite(3, 3);
  coral.px.fill(0xffffffff);
  const scene = new Scenery([tower], [{ x: 121, y: 131, s: aglow(coral) }], []);
  const edge = box(128, 128, 16, 16);
  assert.deepEqual(scene.bodies.visible(edge), []);
  assert.deepEqual(scene.mirrors.visible(box(119, 129, 2, 2)), [tower]);
  let shadows = 0, halos = 0;
  const spy = {
    env: envAt(22), halo() { halos++; }, castShadow() { shadows++; },
    underSprite() { assert.fail('an offscreen coral was drawn'); },
  };
  scene.castShadows(spy, edge, 0, envAt(5.6));
  assert.equal(shadows, 0);
  scene.castShadows(spy, edge, 0, envAt(19.6));
  assert.equal(shadows, 1);
  scene.drawBed(spy, edge, 0);
  assert.equal(halos, 1);

  // Compare clipped seabeds with drawing every bed, including large sprites anchored outside the camera.
  const all = scenery.beds.visible(WORLD);
  for (const [cx, cy] of [[500, 512], [950, 320], [767, 1100], [768, 1100], [769, 1100]]) {
    const v = new View(186, 129), ref = new View(v.w, v.h);
    v.begin(cx, cy, env);
    ref.begin(cx, cy, env);
    const view = box(cx, cy, v.w, v.h);
    assert.ok(scenery.beds.visible(view).length < all.length);
    scenery.drawBed(v, view, 1);
    for (const b of all) {
      const s = typeof b.s === 'function' ? b.s(1) : b.s;
      ref.underSprite(s, b.x, b.y, b.deep ?? 40, b.sway ?? 0, 1, b.tuck);
    }
    assert.deepEqual(v.c, ref.c);
    assert.deepEqual(v.z, ref.z);
  }
  console.log('Passed chunk boundaries, visible terrain, layering, shadows, reflections and glow.');
}
