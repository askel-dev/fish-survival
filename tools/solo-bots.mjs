// Run with node tools/solo-bots.mjs. Use the same sea and steering for each pair.
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache',
});
const load = name => vite.ssrLoadModule('/src/' + name + '.ts');
const { Game } = await load('game'), { Player, navigable } = await load('player');
const { Shark } = await load('shark'), { Shoals } = await load('shoal');
const { gardensOf } = await load('map'), { STARTS, coralAt } = await load('seen');
const { hash } = await load('grid');
const dt = 1 / 60, idle = { x: 0, y: 0, fast: false };
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const gardens = STARTS.map(({ at: [x, y] }) => gardensOf().slice().sort((a, b) => distance(a, { x, y }) - distance(b, { x, y }))[0]);
function seed(n) {
  let i = 0;
  Math.random = () => hash(n, i++);
}

// A hammerhead warns behind a stationary, exhausted fish facing a random way.
// Steer to the garden and coast once inside. No other fish in these trials.
function escape(reaction) {
  let caught = 0, exposed = 0, trials = 0;
  for (let i = 0; trials < 300 && i < 3000; i++) {
    const g = gardens[i % gardens.length], a = hash(i, 1) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    const at = r => [g.x - dx * r, g.y - dy * r];
    let edge = 0;
    while (coralAt(...at(edge + 1))) edge++;
    const start = edge + 10 + Math.floor(hash(i, 2) * 21), behind = start + 65 + hash(i, 3) * 45;
    let clear = true;
    for (let r = 0; r <= behind; r++) if (!navigable(...at(r)) || (r > edge && r <= start && coralAt(...at(r)))) { clear = false; break; }
    if (!clear) continue;
    const chase = cover => {
      const p = new Player({ at: at(start), heading: hash(i, 4) * Math.PI * 2 });
      p.stamina = 0;
      const shark = new Shark(), water = new Shoals();
      [shark.x, shark.y] = at(behind); shark.h = a; shark.deep = 20;
      for (let t = 0; t < 240; t++) {
        const input = t * dt < reaction || coralAt(p.x, p.y) ? idle : { x: g.x - p.x, y: g.y - p.y, fast: false };
        p.tick(dt, input);
        p.dive(dt);
        if (!cover) p.hidden = false;
        shark.tick(dt, water, p);
        if (!t) assert.ok(shark.hunt.active);
        if (shark.caught(p)) return 1;
      }
      return 0;
    };
    trials++;
    caught += chase(true);
    exposed += chase(false);
  }
  assert.equal(trials, 300);
  console.log({ reaction, trials, caught, exposed });
}

// Pursue nearby prey. Dash away from a warning and favour prey straight ahead.
function forage(game) {
  const { player: p, shark } = game;
  let prey, threat = shark.hunt.active ? shark.at : null, best = Infinity;
  for (const s of game.shoals.schools) for (const f of s.fish) {
    if (f.hunt?.active && (!threat || distance(f, p) < distance(threat, p))) threat = f;
    if (f.above.len >= p.length) continue;
    const d = distance(p, f);
    const score = d - .4 * ((f.x - p.x) * Math.cos(p.heading) + (f.y - p.y) * Math.sin(p.heading));
    if (score < best) { best = score; prey = f; }
  }
  if (threat) return { x: p.x - threat.x, y: p.y - threat.y, fast: true };
  return prey ? { x: prey.x - p.x, y: prey.y - p.y, fast: false } : { x: Math.cos(p.heading), y: Math.sin(p.heading), fast: false };
}

function openings() {
  const deaths = [];
  let meals = 0, warnings = 0;
  for (let i = 0; i < 48; i++) {
    seed(100 + i);
    const game = new Game((i + Math.floor(i / 24) * 12) % 24, i);
    game.resize(440, 248);
    let input = idle;
    for (let t = 0; t < 30 * 60 && !game.over; t++) {
      if (!(t % 6)) input = forage(game);
      game.tick(dt, input);
      warnings += game.heard.filter(e => e.what === 'warn').length;
    }
    meals += game.player.eaten;
    if (game.killedBy) deaths.push([i, game.elapsed, game.killedBy]);
  }
  console.log({ runs: 48, meals, warnings, early: deaths.filter(d => d[1] < 15), deaths: deaths.length });
}

// Stay in the same gardens for 10 game hours (20:00–06:00) with and without cover.
// The timer is running. Count passive growth as well as survival.
function camp() {
  for (const cover of [false, true]) {
    const results = [];
    for (let i = 0; i < gardens.length; i++) {
      seed(500 + i);
      const game = new Game(20, i), p = game.player;
      p.x = gardens[i].x; p.y = gardens[i].y;
      game.resize(440, 248);
      game.elapsed = 3;
      const tick = p.tick.bind(p);
      if (!cover) p.tick = (...args) => { tick(...args); p.hidden = false; };
      for (let t = 0; t < 450 * 60 && !game.over; t++) game.tick(dt, idle);
      results.push({ seconds: Math.round(game.elapsed - 3), cause: game.killedBy, meals: p.eaten, length: p.length });
    }
    console.log({ cover, results });
  }
}

try {
  escape(0);
  escape(.2);
  openings();
  camp();
} finally {
  await vite.close();
}
