import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

/** Every spot has to be as good to play at as the home bay, in any window. */
export async function testSpots(load) {
  const { SPOTS, LEAST, MOST, arenaOf, dealer } = await load('spots');
  const { between, viewOf } = await load('chart');
  const { landmark } = await load('chart-icons');
  const icons = SPOTS.map(({ id }) => {
    const pixels = [];
    landmark(id, (x, y, c) => pixels.push([x, y, c]), 11);
    assert.ok(pixels.length > 40, id + ' is missing its landmark');
    return JSON.stringify(pixels);
  });
  assert.equal(new Set(icons).size, SPOTS.length);
  for (const { call } of SPOTS) {
    const file = call.toLowerCase().replaceAll('’', '').replace(/[^a-z]+/g, '-').replace(/-$/, '') + '.mp3';
    assert.ok(existsSync(new URL('../src/voice/' + file, import.meta.url)), `nobody has said “${call}”`);
  }
  const { LAP, LONG, chaseTo, placeAt, ringOf } = await load('lap');
  const { Duel, Match, ARENA, TURN } = await load('duel');
  const { KINDS, Swimmer } = await load('swimmer');
  const { Bot } = await load('bot');
  const { depthOf } = await load('ground');
  const { WORLD, coastAt } = await load('map');
  const dt = 1 / 60, idle = { x: 0, y: 0, fast: false };

  assert.ok(SPOTS.length > 5 && new Set(SPOTS.map(s => s.id)).size === SPOTS.length);
  const home = arenaOf(SPOTS[0], 600, 330);
  assert.deepEqual([home.x0, home.y0, home.x1, home.y1], [ARENA.x0, ARENA.y0, ARENA.x1, ARENA.y1], 'the home bay has moved');

  for (const spot of SPOTS) {
    for (const size of [LEAST, MOST]) {
      const arena = arenaOf(spot, size.w, size.h), w = arena.x1 - arena.x0, h = arena.y1 - arena.y0, d = new Duel(31, arena), { fish: f, hunter: s } = d, where = `${spot.id} ${w}`;
      assert.ok(arena.x0 >= WORLD.x0 && arena.y0 >= WORLD.y0 && arena.x1 <= WORLD.x1 && arena.y1 <= WORLD.y1, where + ' leaves the world');
      assert.ok(f.fits(f.x, f.y) && s.fits(s.x, s.y), where + ': one begins ashore');
      assert.ok(Math.hypot(f.x - s.x, f.y - s.y) > 330, where + ': they begin too near');
      // From where each begins it can get to all the water there is: nobody is shut in, and nobody is safe.
      for (const it of [f, s]) {
        const G = 8, nx = Math.floor(w / G), open = new Set(), seen = new Set(), key = (x, y) => Math.floor((y - arena.y0) / G) * nx + Math.floor((x - arena.x0) / G);
        for (let y = arena.y0 + 4; y < arena.y1; y += G) for (let x = arena.x0 + 4; x < arena.x1 - 4; x += G) if (it.fits(x, y)) open.add(key(x, y));
        const from = [...open].sort((a, b) => Math.abs(a - key(it.x, it.y)) - Math.abs(b - key(it.x, it.y)))[0], todo = [from];
        seen.add(from);
        while (todo.length) { const k = todo.pop(); for (const n of [k - nx, k + nx, k % nx ? k - 1 : -1, k % nx < nx - 1 ? k + 1 : -1]) if (open.has(n) && !seen.has(n)) { seen.add(n); todo.push(n); } }
        assert.ok(seen.size > open.size * .985, `${where}: ${it.kind === KINDS.orange ? 'the fish' : 'the hammerhead'} gets to ${seen.size} of ${open.size}`);
        assert.ok(open.size > nx * (h / G) * .55, where + ' is mostly land');
      }
    }
    // The signs are written in water that shows in the smallest window. The last seconds are about 90 wide.
    const a = arenaOf(spot, LEAST.w, LEAST.h), { sun, count, finale } = spot.signs;
    for (const [[x, y], wide, high] of [[sun, 33, 33], [count, 40, 29], [finale, 45, 65]]) {
      assert.ok(x - wide >= a.x0 && x + wide <= a.x1 && y - high >= a.y0 && y + high <= a.y1, `${spot.id}: a sign is cut off at ${x}/${y}`);
      for (const [p, q] of [[0, 0], [-wide, 0], [wide, 0], [0, -high], [0, high]]) assert.ok(depthOf(x + p, y + q) > 0, `${spot.id}: a sign lies ashore at ${x + p}/${y + q}`);
    }
    // There is enough to eat, and gold gets in. Two bots, since they need no luck.
    let eaten = 0, gold = 0;
    for (const seed of [31, 32]) {
      const d = new Duel(seed, arenaOf(spot, 600, 330)), bots = [new Bot(), new Bot()];
      for (let i = 0; i <= TURN / dt && !d.over; i++) {
        const fish = bots[0].steer(dt, d, 'fish'), hunter = bots[1].steer(dt, d, 'hunter');
        if (hunter.cancel) d.cancelAim();
        d.tick(dt, fish, hunter);
        for (const e of d.events) { if (e.kind === 'eat') eaten++; if (e.kind === 'gold') gold++; }
      }
    }
    assert.ok(eaten > 30 && gold > 0, `${spot.id}: ${eaten} eaten and ${gold} gold in two turns`);
  }

  // Both turns of a match are at one spot, and only another match can be at another.
  const [a, b] = [arenaOf(SPOTS[1], 600, 330), arenaOf(SPOTS[2], 600, 330)], m = new Match(0, 31, a), at = () => m.duel.arena, end = () => { m.duel.elapsed = TURN; m.tick(dt, [idle, idle]); };
  end(); m.next(b); assert.equal(at(), a, 'the spot changed between two turns');
  end(); m.next(b); assert.equal(at(), b);
  end(); m.next(); assert.equal(at(), b);

  // Each comes once before any comes again, and none twice running.
  for (let run = 0; run < 40; run++) {
    const deal = dealer(), dealt = Array.from({ length: SPOTS.length * 3 }, deal);
    for (let i = 0; i < 3; i++) assert.equal(new Set(dealt.slice(i * SPOTS.length, (i + 1) * SPOTS.length)).size, SPOTS.length);
    dealt.forEach((s, i) => assert.notEqual(s, dealt[i - 1]));
  }

  // The lap goes through a ring at every spot, over water all the way, and inside what a match there shows.
  assert.deepEqual(LAP.filter(p => p.id).map(p => p.id).sort(), SPOTS.map(s => s.id).sort(), 'a spot has no ring on the lap (lap.ts)');
  for (let d = 0; d < LONG; d += 6) { const { x, y } = placeAt(d); assert.ok(coastAt(x, y) < 0, `the lap goes ashore at ${Math.round(x)}/${Math.round(y)}`); }
  for (const spot of SPOTS) {
    const { x, y } = placeAt(ringOf(spot.id)), a = arenaOf(spot, LEAST.w, LEAST.h);
    assert.ok(x > a.x0 && x < a.x1 && y > a.y0 && y < a.y1, `${spot.id}: its ring is somewhere else`);
  }
  // Wherever it begins a chase ends in the ring of the one, only doubles back on a reverse, and is slowest where it stops.
  const teased = new Set();
  for (let run = 0; run < 140; run++) {
    const { id } = SPOTS[run % SPOTS.length], c = chaseTo(id, () => (Math.floor(run / SPOTS.length) + .5) / 20), ends = placeAt(c.from + c.gone(c.lasts)), ring = placeAt(ringOf(id));
    teased.add(!!c.tease);
    assert.ok(Math.hypot(ends.x - ring.x, ends.y - ring.y) < 1, `a chase to ${id} ends at ${ends.x}/${ends.y}`);
    assert.ok(c.gone(0) === 0 && c.far > LONG && c.lasts < 4.2);
    const reverse = c.finish === 'reverse';
    for (let t = 0; t < c.lasts; t += dt) {
      const sign = reverse && t + dt > c.tease.off ? -1 : 1;
      assert.ok(sign * (c.gone(t + dt) - c.gone(t)) >= -1e-6, 'the fish turns at the wrong time');
    }
    assert.equal(c.passes.at(-1).id, id);
    assert.equal(c.passes.at(-1).time, c.lasts);
    for (const [i, pass] of c.passes.entries()) {
      assert.ok(Math.abs(c.gone(pass.time) - pass.at) < .001, 'the note missed its ring');
      const hung = c.tease && i === c.passes.length - 1 ? c.tease.off - c.tease.at : 0, gap = pass.time - (c.passes[i - 1]?.time ?? 0) - hung;
      assert.ok(gap >= .15 && gap < .8, 'two notes run together or the chase stalls');
    }
    for (const [i, p] of c.passes.entries()) { const at = placeAt(c.from + p.at), to = placeAt(ringOf(p.id)); assert.ok(Math.hypot(at.x - to.x, at.y - to.y) < 1); assert.ok(!i || (reverse && i === c.passes.length - 1 ? p.at < c.passes[i - 1].at : p.at > c.passes[i - 1].at) && p.id !== c.passes[i - 1].id); }
    if (c.tease) { const { at, off } = c.tease; assert.ok(c.gone(off) - c.gone(at) < 40 && Math.abs(c.far - c.gone(off)) > 100, 'it does not hang there'); assert.equal(c.passes.at(-2).id, c.passes.find(p => p.at >= c.gone(off) - 1)?.id); }
  }
  assert.equal(teased.size, 2);

  // In a window of any shape all spots are on the page, and the way down goes from one view to the other with nothing past the island in sight.
  for (const [w, h] of [[1440, 900], [1920, 1080], [900, 900], [3440, 1440], [960, 540]]) {
    const all = SPOTS.map(s => arenaOf(s, MOST.w, MOST.h)), v = viewOf(all, w / h), s = Math.max(w / v.w, h / v.h), from = { x: v.x, y: v.y, s };
    for (const q of all) assert.ok(q.x0 >= v.x && q.y0 >= v.y && q.x1 <= v.x + v.w && q.y1 <= v.y + v.h, 'a spot is off the page');
    assert.ok(v.x >= WORLD.x0 && v.y >= WORLD.y0 && v.x + v.w <= WORLD.x1 && v.y + v.h <= WORLD.y1);
    for (const spot of SPOTS) {
      const near = Math.min(w / LEAST.w, h / LEAST.h) / (spot.wide ?? 1), to = { x: spot.at[0] - w / near / 2, y: spot.at[1] - h / near / 2, s: near };
      for (let k = 0; k <= 1; k += .125) {
        const f = between(from, to, k);
        assert.ok(f.s >= from.s - 1e-9 && f.s <= to.s + 1e-9);
        if (to.x >= v.x && to.y >= v.y && to.x + w / near <= v.x + v.w && to.y + h / near <= v.y + v.h) assert.ok(f.x >= v.x - 1e-6 && f.y >= v.y - 1e-6 && f.x + w / f.s <= v.x + v.w + 1 && f.y + h / f.s <= v.y + v.h + 1, 'past the edge of the island');
      }
      const [first, last] = [between(from, to, 0), between(from, to, 1)];
      for (const q of ['x', 'y', 's']) { assert.ok(Math.abs(first[q] - from[q]) < 1e-6); assert.ok(Math.abs(last[q] - to[q]) < 1e-6); }
    }
  }
  console.log(`Passed the ${SPOTS.length} spots, how they are dealt, the chase to them and the way down.`);
}
