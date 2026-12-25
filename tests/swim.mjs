import { testHighlights } from './highlights.mjs';
import { testAnnouncer } from './announcer.mjs';
import { testAntics } from './antics.mjs';
import { testAttacks } from './attacks.mjs';
import { testBalloon } from './balloon.mjs';
import { testBench } from './bench.mjs';
import { testCoral } from './coral.mjs';
import { testBonk } from './bonk.mjs';
import { testBot } from './bot.mjs';
import { testChunks } from './chunks.mjs';
import { testCountdown } from './countdown.mjs';
import { testDualSense } from './dualsense.mjs';
import { testDuel } from './duel.mjs';
import { testFilm } from './film.mjs';
import { testGaze } from './gaze.mjs';
import { testGoggle } from './goggle.mjs';
import { testGold } from './gold.mjs';
import { testGround } from './ground.mjs';
import { testInput } from './input.mjs';
import { testLips } from './lips.mjs';
import { testLobby } from './lobby.mjs';
import { testMouthful } from './mouthful.mjs';
import { testNet } from './net.mjs';
import { testNetSync } from './net-sync.mjs';
import { testPicture } from './picture.mjs';
import { testRumble } from './rumble.mjs';
import { testScreen } from './screen.mjs';
import { testSeats } from './seats.mjs';
import { testSound } from './sound.mjs';
import { testSpill } from './spill.mjs';
import { testSpots } from './spots.mjs';
import { testSurvival } from './survival.mjs';
import { testSweep } from './sweep.mjs';
import { testTitle } from './title.mjs';
import { testUi } from './ui.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache',
});
const load = name => vite.ssrLoadModule('/src/' + name + '.ts');

try {
  await testAnnouncer(load);
  await testHighlights(load);
  await testGround(load);
  await testChunks(load);
  await testInput(load);
  await testScreen(load);
  await testSurvival(load);
  await testMouthful(load);
  await testAttacks(load);
  await testCoral(load);
  await testUi(load);
  await testBench(load);
  await testSeats(load);
  await testRumble(load);
  await testDualSense(load);
  await testLobby(load);
  await testDuel(load);
  await testBot(load);
  await testSpots(load);
  await testSweep(load);
  await testBonk(load);
  await testGaze(load);
  await testGoggle(load);
  await testLips(load);
  await testCountdown(load);
  await testSpill(load);
  await testBalloon(load);
  await testGold(load);
  await testSound(load);
  await testPicture();
  await testFilm(load);
  await testAntics(load);
  await testTitle(load);
  await testNet(load);
  await testNetSync(load);
  const { Game } = await load('game');
  const { Player, navigable } = await load('player');
  const { species } = await load('species');
  const { aboveOf, drawAbove } = await load('fish-above');
  const { WORLD, PLACES } = await load('map');
  const { tileAt, inTile } = await load('ground');
  const { reefs } = await load('scene');

  for (const s of species) {
    const art = aboveOf(s, s.length);
    let painted = 0;
    drawAbove(art, .4, 1, .2, (_x, _y, color) => { if (color) painted++; });
    assert.ok(painted > 0, s.id);
  }

  const game = new Game();
  game.resize(440, 248);
  const p = game.player;
  assert.ok(navigable(p.x, p.y));
  assert.ok(!navigable(...PLACES.willow));
  assert.ok(navigable(1130, 1100), 'south dock still blocks swimming');
  assert.ok(navigable(420, 784), 'west dock still blocks swimming');
  for (const [x, y] of [[620, 778], [1040, 904], [1080, 560]]) {
    const kind = tileAt(x, y).kind[inTile(x, y)];
    assert.ok(kind === 1 || kind === 2, 'expected grass or forest on the former path');
  }
  assert.ok(reefs.length > 0);
  const rock = reefs[0];
  assert.ok(!navigable(rock.x0, rock.y0));

  const step = (x, y, fast = false) => ({ x, y, fast });
  const start = p.x;
  for (let i = 0; i < 120; i++) game.tick(1 / 60, step(1, 0));
  assert.ok(p.x > start + 75);
  assert.ok(game.camera.x > start - 220);
  assert.ok(game.shoals.schools.some(s => s.fish.length));
  for (let i = 0; i < 300; i++) {
    game.tick(1 / 60, step(0, -1, true));
    assert.ok(navigable(p.x, p.y));
  }
  assert.ok(p.y > 850, 'crossed the island');
  const stopped = p.y;
  for (let i = 0; i < 120; i++) game.tick(1 / 60, step(0, 1));
  assert.ok(p.y > stopped + 50, 'could not leave the shore');

  const swimmer = new Player();
  swimmer.x = 2600; swimmer.y = 2000; swimmer.heading = 0;
  const cruise = [];
  for (let i = 0; i < 180; i++) {
    swimmer.tick(1 / 60, step(1, 0));
    if (i >= 60) cruise.push(swimmer.speed);
  }
  assert.ok(Math.max(...cruise) - Math.min(...cruise) > 5, 'no stroke and glide at cruising pace');
  for (let i = 0; i < 90; i++) swimmer.tick(1 / 60, step(1, 0, true));
  assert.ok(swimmer.speed > 110, 'could not accelerate into a sprint');
  const beforeTurn = swimmer.x;
  for (let i = 0; i < 6; i++) swimmer.tick(1 / 60, step(-1, 0, true));
  assert.ok(swimmer.x > beforeTurn && swimmer.vx > 0, 'lost its momentum immediately when turning');
  assert.ok(Math.abs(swimmer.heading) < Math.PI / 2, 'turned too abruptly');
  for (let i = 0; i < 90; i++) swimmer.tick(1 / 60, step(-1, 0, true));
  assert.ok(swimmer.vx < -100, 'could not accelerate out of the turn');
  const beforeCoast = swimmer.x;
  for (let i = 0; i < 15; i++) swimmer.tick(1 / 60, step(0, 0));
  assert.ok(swimmer.x < beforeCoast - 10 && swimmer.speed > 0, 'stopped without coasting');
  for (let i = 0; i < 120; i++) swimmer.tick(1 / 60, step(0, 0));
  assert.equal(swimmer.speed, 0, 'kept drifting after coming to rest');

  const edge = new Player();
  edge.x = WORLD.x1 - 50;
  edge.y = WORLD.y1 - 50;
  for (let i = 0; i < 120; i++) edge.tick(1 / 60, step(1, 1, true));
  assert.ok(navigable(edge.x, edge.y));
  assert.ok(edge.x <= WORLD.x1 - 16 && edge.y <= WORLD.y1 - 16);
  assert.equal(edge.speed, 0, 'kept momentum against the boundary');

  console.log('Passed swimming, collisions, camera, schools and ' + species.length + ' species.');
} finally {
  await vite.close();
}
