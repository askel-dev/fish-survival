// Run with node tests/escapes.mjs. Same headings, reaction time and initial speed for each choice.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache',
});
const load = name => vite.ssrLoadModule('/src/' + name + '.ts');

try {
  const { Shark } = await load('shark'), { Player, navigable } = await load('player');
  const { hash, TAU } = await load('grid'), { depthOf } = await load('ground'), { coralAt } = await load('seen');
  const sea = { loom() {} }, dt = 1 / 60, n = 200;
  const steer = (a, fast) => ({ x: Math.cos(a), y: Math.sin(a), fast });

  // One attack, starting just inside the chosen trigger distance. Cruise for .35 s before reacting.
  function escape(i, length, gap, move, x = 2200, y = 2050, h = hash(i, 10) * TAU) {
    const p = new Player(), shark = new Shark(), heading = hash(i, 11) * TAU, first = steer(heading, false);
    while (p.length < length) p.eat(p.length - 1);
    Object.assign(p, { x, y, heading, vx: first.x * 65, vy: first.y * 65 });
    Object.assign(shark, { x: x - Math.cos(h) * gap, y: y - Math.sin(h) * gap, h, near: gap + .01, deep: 20 });
    let side = Math.sin(heading - h) > 0 ? 1 : -1;
    if (move === 'bank') {
      const room = sign => {
        for (let d = 4; d <= 120; d += 4) if (!navigable(x - sign * Math.sin(h) * d, y + sign * Math.cos(h) * d)) return d;
        return 124;
      };
      if (room(side) < 70 && room(side) <= room(-side)) side *= -1;
    }
    const next = steer(move === 'away' ? h : h + side * Math.PI / 2, move !== 'across');
    for (let frame = 0; frame <= 110; frame++) {
      shark.tick(dt, sea, p);
      if (!frame) assert.ok(shark.hunt.active, 'no warning');
      if (shark.caught(p)) return 0;
      if (!shark.hunt.active) return 1;
      p.tick(dt, frame < 21 ? first : next);
    }
    assert.fail('rush did not end');
  }

  for (const length of [22, 48, 56]) {
    let sprint = 0, right = 0;
    const gaps = [75, 85, 90, 95, 105, 115, 125, 130, 135, 140, 145, 155];
    for (const gap of gaps) {
      let away = 0, across = 0;
      for (let i = 0; i < n; i++) {
        away += escape(i, length, gap, 'away');
        across += escape(i, length, gap, 'across');
      }
      console.log(length + ' cm, ' + gap + ' px, of ' + n, { across, away });
      const survived = gap < 140 ? across : away;
      assert.ok(survived >= .9 * n);
      sprint += away;
      right += survived;
    }
    console.log({ length, right, sprint, total: n * gaps.length });
    assert.ok(sprint <= .8 * n * gaps.length);
  }

  // Sixty actual shallows along the home coast, attacked from clear water 80 px out.
  let count = 0, sprintDeaths = 0, sideDeaths = 0;
  for (let y = 0; y < 512 && count < 60; y += 3) for (let x = 768; x < 1280 && count < 60; x += 3) {
    if (depthOf(x, y) >= 15 || !navigable(x, y) || coralAt(x, y)) continue;
    for (let k = 0; k < 16; k++) {
      const h = k * Math.PI / 8, dx = -Math.cos(h) * 80, dy = -Math.sin(h) * 80;
      if (depthOf(x + dx, y + dy) < 20) continue;
      if (Array.from({ length: 41 }, (_, j) => depthOf(x + j * dx / 40, y + j * dy / 40)).some(d => d < 9)) continue;
      sprintDeaths += 1 - escape(count, 22, 80, 'away', x, y, h);
      sideDeaths += 1 - escape(count, 22, 80, 'bank', x, y, h);
      count++;
      break;
    }
  }
  console.log({ count, sprintDeaths, sideDeaths });
  assert.equal(count, 60);
  assert.ok(sideDeaths < sprintDeaths);
} finally { await vite.close(); }
