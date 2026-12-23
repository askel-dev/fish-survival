// Run with node tools/gold-bots.mjs. Checks spit-and-escape timing and compares foraging bots on the same seeds.
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache',
});
const load = name => vite.ssrLoadModule('/src/' + name + '.ts');

try {
  const { Game } = await load('game');
  const { DASH_COST, navigable } = await load('player');
  const { SHARK_LENGTH } = await load('shark');
  const { Hunt } = await load('hunt');
  const { STRIKES } = await load('strike');
  const { GULP, LADEN, isMouthful } = await load('mouthful');
  const { hash, TAU } = await load('grid');
  const { depthOf } = await load('ground');
  const { gardensOf } = await load('map');

  const dt = 1 / 60;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // =========================================================================
  // PART 1: Does a warning (WIND = 1.1s) leave enough time to spit and escape?
  // =========================================================================
  console.log('=== PART 1: SPIT-AND-ESCAPE TIMING CHECK (GULP =', GULP, 's, LADEN =', LADEN, ') ===');
  function testSpitEscape(strikeName, gap, mode, stamina = 100, reactionFrames = 21, trials = 150) {
    let survived = 0;
    const isShark = strikeName === 'hammerhead';
    const hunterLen = isShark ? SHARK_LENGTH : 36;
    const strike = STRIKES[strikeName];
    for (let i = 0; i < trials; i++) {
      const game = new Game(13, 0);
      game.resize(440, 248);
      game.elapsed = 10;
      const p = game.player;
      const h = hash(i, 10) * TAU;
      const heading = hash(i, 11) * TAU;
      p.x = 2200; p.y = 2050; p.heading = heading; p.deep = 20; p.stamina = stamina;
      p.vx = Math.cos(heading) * 78 * LADEN; p.vy = Math.sin(heading) * 78 * LADEN;
      const dummySchool = { sp: { speed: 6, rest: [.2, .5], genome: { manner: 'glide', plan: 'fish' } }, fish: [], x: p.x, y: p.y, hx: p.x, hy: p.y, gx: p.x, gy: p.y, h: 0, v: 0, face: 0, pace: 1, balk: 0, rest: 1, leg: 0, fright: 0, zone: 'dropoff' };
      const goldFish = { x: p.x, y: p.y, h: 0, v: 0, phase: 0, bend: 0, deep: 20, own: 20, seed: 1, above: { len: 19, wide: 12, radius: 16 }, len: 19, school: dummySchool, ox: 0, oy: 0, mood: 'swim', t: 0, held: 0, going: false, veer: 0, wait: 0, away: 0, dash: 0 };
      game.mouth = { fish: goldFish, left: GULP };
      p.laden = LADEN;
      game.shoals.schools.length = 0;
      let hunter;
      if (isShark) {
        Object.assign(game.shark, { x: p.x - Math.cos(h) * gap, y: p.y - Math.sin(h) * gap, h, near: gap + .01, deep: 20, roaming: false });
      } else {
        Object.assign(game.shark, { x: 100, y: 100, deep: 200 });
        hunter = { x: p.x - Math.cos(h) * gap, y: p.y - Math.sin(h) * gap, h, v: 0, phase: 0, bend: 0, deep: 20, own: 20, seed: 2, above: { len: hunterLen, wide: 14, radius: 24 }, len: hunterLen, school: dummySchool, hunt: new Hunt(strike, hunterLen), ox: 0, oy: 0, mood: 'swim', t: 0, held: 0, going: false, veer: 0, wait: 0, away: 0, dash: 0 };
        dummySchool.fish.push(hunter);
        game.shoals.schools.push(dummySchool);
      }

      const side = Math.sin(heading - h) > 0 ? 1 : -1;
      const escapeAngle = mode === 'away' ? h : h + side * Math.PI / 2;
      const first = { x: Math.cos(heading), y: Math.sin(heading), fast: false };
      let ok = true;
      for (let frame = 0; frame <= 120; frame++) {
        let inp;
        if (frame < reactionFrames) inp = first;
        else if (mode === 'greedy') inp = { x: Math.cos(escapeAngle), y: Math.sin(escapeAngle), fast: false };
        else if (mode === 'spit-dash' || mode === 'away') inp = { x: Math.cos(escapeAngle), y: Math.sin(escapeAngle), fast: true };
        else if (mode === 'spit-tap') inp = { x: Math.cos(escapeAngle), y: Math.sin(escapeAngle), fast: frame === reactionFrames };
        game.tick(dt, inp);
        if (game.killedBy) { ok = false; break; }
        const active = isShark ? game.shark.hunt.active : hunter.hunt.active;
        if (frame > 0 && !active) break;
      }
      if (ok) survived++;
    }
    return (100 * survived / trials).toFixed(1) + '%';
  }

  for (const [name, gaps] of [['hammerhead', [75, 95, 115, 135]], ['stiff', [65, 80]], ['bendy', [65, 80]]]) {
    for (const gap of gaps) {
      console.log(
        name.padEnd(11), `gap=${String(gap).padStart(3)}`,
        'spit+dash(100):', testSpitEscape(name, gap, 'spit-dash', 100),
        'spit+tap(100):', testSpitEscape(name, gap, 'spit-tap', 100),
        'spit(0 stam):', testSpitEscape(name, gap, 'spit-dash', 0),
        'keep-chewing:', testSpitEscape(name, gap, 'greedy', 100),
      );
    }
  }

  // =========================================================================
  // PART 2: Bot comparisons across strategies
  // =========================================================================
  function seedRng(n) {
    let i = 0;
    Math.random = () => hash(n, i++);
  }

  const gardens = gardensOf();

  function nearestGarden(x, y) {
    let best = null, bd = Infinity;
    for (const g of gardens) {
      const d = Math.hypot(g.x - x, g.y - y) - g.r;
      if (d < bd) { bd = d; best = g; }
    }
    return { g: best, d: bd };
  }

  function steerClear(px, py, tx, ty, fast) {
    const a = Math.atan2(ty - py, tx - px);
    if (navigable(px + Math.cos(a) * 24, py + Math.sin(a) * 24)) return { x: Math.cos(a), y: Math.sin(a), fast };
    for (const off of [.5, -.5, 1.0, -1.0, 1.6, -1.6, 2.2, -2.2]) {
      if (navigable(px + Math.cos(a + off) * 28, py + Math.sin(a + off) * 28)) {
        return { x: Math.cos(a + off), y: Math.sin(a + off), fast };
      }
    }
    return { x: Math.cos(a), y: Math.sin(a), fast };
  }

  function roamPoint(p, t, seedId) {
    const targetDepth = p.length < 28 ? 35 : p.length < 38 ? 60 : 95;
    const angle = (seedId * 1.3 + t * 0.045) % TAU;
    const radius = p.length < 28 ? 550 : p.length < 38 ? 720 : 900;
    const cx = 1280, cy = 960;
    let gx = cx + Math.cos(angle) * radius;
    let gy = cy + Math.sin(angle) * radius * 0.85;
    gx = Math.max(150, Math.min(2400, gx));
    gy = Math.max(150, Math.min(1850, gy));
    if (!navigable(gx, gy) || depthOf(gx, gy) < Math.min(20, targetDepth * 0.4)) {
      gx = 1500 + Math.cos(angle) * 600;
      gy = 1400 + Math.sin(angle) * 400;
    }
    return { x: gx, y: gy };
  }

  function runBot(kind, runIdx, maxSeconds = 420) {
    seedRng(1000 + runIdx * 97);
    const game = new Game(13, runIdx);
    game.resize(440, 248);
    const p = game.player;
    let spitCount = 0, gulpCount = 0, smallCount = 0, warnCount = 0;
    let timeTo59 = null;
    let lastFast = false;
    let input = { x: 1, y: 0, fast: false };

    for (let tick = 0; tick < maxSeconds * 60 && !game.over; tick++) {
      // Check active threats every tick so escape reflexes are clean; update foraging target every 4 ticks.
      const threats = [];
      if (game.shark.hunt.active) threats.push({ x: game.shark.at.x, y: game.shark.at.y, h: game.shark.at.h, striking: game.shark.hunt.striking, shark: true });
      for (const s of game.shoals.schools) for (const f of s.fish) {
        if (f.hunt?.active) threats.push({ x: f.x, y: f.y, h: f.h, striking: f.hunt.striking, shark: false });
      }
      if (threats.length > 0 || tick % 4 === 0) {
        const hunters = [];
        if (!game.shark.outgrown(p) && game.shark.at.deep < 130) {
          hunters.push({ x: game.shark.at.x, y: game.shark.at.y, len: SHARK_LENGTH, shark: true });
        }
        const edibles = [];
        for (const s of game.shoals.schools) {
          for (const f of s.fish) {
            if (f.above.len > p.length && f.hunt) hunters.push({ x: f.x, y: f.y, len: f.above.len, shark: false });
            else if (f.above.len < p.length) edibles.push(f);
          }
        }

        if (threats.length > 0) {
          threats.sort((a, b) => dist(p, a) - dist(p, b));
          const th = threats[0];
          const d = dist(p, th);
          const { g, d: gd } = nearestGarden(p.x, p.y);
          const toThreat = Math.atan2(p.y - th.y, p.x - th.x);
          const room = a => {
            for (let r = 8; r <= 120; r += 8) if (!navigable(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r)) return r;
            return 128;
          };
          let side = Math.sin(p.heading - toThreat) >= 0 ? 1 : -1;
          if (room(toThreat + side * Math.PI / 2) < 70 && room(toThreat - side * Math.PI / 2) > room(toThreat + side * Math.PI / 2)) side *= -1;
          const across = toThreat + side * Math.PI / 2;
          const escapeX = p.x + Math.cos(across) * 80, escapeY = p.y + Math.sin(across) * 80;

          if (kind === 'biggest') {
            const useFast = !game.chewing && p.stamina >= DASH_COST;
            input = steerClear(p.x, p.y, escapeX, escapeY, useFast);
          } else {
            // If chewing and warned, release fast for one tick if held, then press to spit+dash!
            const needSpit = game.chewing > 0.2;
            const wantFast = needSpit ? !lastFast : (!game.chewing && (d < 130 || th.striking));
            if (g && gd < 28 && !th.striking && !game.chewing) {
              input = steerClear(p.x, p.y, g.x, g.y, gd > 10 && p.stamina >= DASH_COST);
            } else {
              input = steerClear(p.x, p.y, escapeX, escapeY, wantFast);
            }
          }
        } else if (p.length > SHARK_LENGTH) {
          const s = game.shark.at;
          const d = dist(p, s);
          const needFast = !game.chewing && d < 180 && p.stamina >= DASH_COST && (d < 65 || p.stamina > 50);
          input = steerClear(p.x, p.y, s.x, s.y, needFast);
        } else if (game.chewing > 0) {
          if (kind === 'safe') {
            // Plays safe: spits out an accidental mouthful immediately so it never swims laden.
            input = { x: Math.cos(p.heading), y: Math.sin(p.heading), fast: !lastFast };
          } else {
            let nearHunter = null, hd = Infinity;
            for (const h of hunters) { const d = dist(p, h); if (d < hd) { hd = d; nearHunter = h; } }
            if (nearHunter && hd < 160) {
              input = steerClear(p.x, p.y, p.x * 2 - nearHunter.x, p.y * 2 - nearHunter.y, false);
            } else {
              const { g, d: gd } = nearestGarden(p.x, p.y);
              if (g && gd < 65) input = steerClear(p.x, p.y, g.x, g.y, false);
              else {
                const w = roamPoint(p, game.elapsed, runIdx);
                input = steerClear(p.x, p.y, w.x, w.y, false);
              }
            }
          }
        } else {
          const dangerAt = (x, y) => {
            let minD = Infinity;
            for (const h of hunters) {
              const d = Math.hypot(h.x - x, h.y - y) - (h.shark ? 40 : 0);
              if (d < minD) minD = d;
            }
            return minD;
          };

          let target = null;
          let wantFast = false;

          if (kind === 'risk') {
            let bestScore = -Infinity;
            for (const f of edibles) {
              const d = dist(p, f);
              if (d > 260) continue;
              const gold = isMouthful(f, p.length);
              const hd = dangerAt(f.x, f.y);
              if (gold) {
                if (hd < 115 || p.stamina < DASH_COST) continue;
                const score = 260 - d + (f.above.len / p.length) * 80 + Math.min(hd, 220) * 0.35;
                if (score > bestScore) { bestScore = score; target = f; }
              } else {
                if (hd < 75) continue;
                const score = 70 - d + (f.above.len / p.length) * 40;
                if (score > bestScore) { bestScore = score; target = f; }
              }
            }
            if (target && isMouthful(target, p.length) && dist(p, target) < 95 && p.stamina >= DASH_COST * 2.2 && dangerAt(target.x, target.y) > 150) {
              wantFast = !lastFast;
            }
          } else if (kind === 'safe') {
            let bestScore = -Infinity;
            for (const f of edibles) {
              if (isMouthful(f, p.length)) continue;
              const d = dist(p, f);
              if (d > 260) continue;
              const hd = dangerAt(f.x, f.y);
              if (hd < 90) continue;
              const score = 120 - d + (f.above.len / p.length) * 60;
              if (score > bestScore) { bestScore = score; target = f; }
            }
          } else if (kind === 'nearest') {
            let bestD = Infinity;
            for (const f of edibles) {
              const d = dist(p, f);
              if (d < bestD) { bestD = d; target = f; }
            }
          } else if (kind === 'biggest') {
            let bestScore = -Infinity;
            for (const f of edibles) {
              const d = dist(p, f);
              if (d > 300) continue;
              const score = f.above.len * 12 - d * 0.4;
              if (score > bestScore) { bestScore = score; target = f; }
            }
            if (target && dist(p, target) < 110 && p.stamina >= DASH_COST) wantFast = !lastFast;
          }

          if (target) {
            input = steerClear(p.x, p.y, target.x, target.y, wantFast);
          } else {
            let nearH = null, hd = Infinity;
            for (const h of hunters) { const d = dist(p, h); if (d < hd) { hd = d; nearH = h; } }
            if ((kind === 'risk' || kind === 'safe') && nearH && hd < 120) {
              input = steerClear(p.x, p.y, p.x * 2 - nearH.x, p.y * 2 - nearH.y, false);
            } else {
              const w = roamPoint(p, game.elapsed, runIdx);
              input = steerClear(p.x, p.y, w.x, w.y, false);
            }
          }
        }
      }

      game.tick(dt, input);
      lastFast = input.fast;
      for (const h of game.heard) {
        if (h.what === 'gulp') gulpCount++;
        else if (h.what === 'spit') spitCount++;
        else if (h.what === 'eat') smallCount++;
        else if (h.what === 'warn') warnCount++;
      }
      if (timeTo59 === null && p.length >= 59) timeTo59 = game.elapsed;
    }

    return {
      won: game.won,
      killedBy: game.killedBy,
      length: p.length,
      elapsed: game.elapsed,
      timeTo59,
      gulpCount,
      spitCount,
      smallCount,
      warnCount,
    };
  }

  console.log('\n=== PART 2: BOT BENCHMARK (24 runs x 420s max each) ===');
  const RUNS = 24;
  for (const kind of ['risk', 'safe', 'nearest', 'biggest']) {
    const res = [];
    for (let i = 0; i < RUNS; i++) res.push(runBot(kind, i, 420));
    const wins = res.filter(r => r.won).length;
    const deaths = res.filter(r => r.killedBy).length;
    const reached59 = res.filter(r => r.timeTo59 !== null);
    const avgLen = (res.reduce((a, r) => a + r.length, 0) / RUNS).toFixed(1);
    const medLen = res.map(r => r.length).sort((a, b) => a - b)[Math.floor(RUNS / 2)];
    const med59 = reached59.length ? reached59.map(r => r.timeTo59).sort((a, b) => a - b)[Math.floor(reached59.length / 2)].toFixed(0) + 's' : 'none';
    const avg59 = reached59.length ? (reached59.reduce((a, r) => a + r.timeTo59, 0) / reached59.length).toFixed(0) + 's' : 'none';
    const avgWin = wins ? (res.filter(r => r.won).reduce((a, r) => a + r.elapsed, 0) / wins).toFixed(0) + 's' : 'none';
    const avgGulp = (res.reduce((a, r) => a + r.gulpCount, 0) / RUNS).toFixed(1);
    const avgSpit = (res.reduce((a, r) => a + r.spitCount, 0) / RUNS).toFixed(1);
    const avgSmall = (res.reduce((a, r) => a + r.smallCount, 0) / RUNS).toFixed(1);
    console.log(
      kind.padEnd(8),
      `wins: ${String(wins).padStart(2)}/${RUNS}`,
      `deaths: ${String(deaths).padStart(2)}`,
      `avgLen: ${avgLen}`, `medLen: ${medLen}`,
      `t59: ${avg59.padStart(4)} (med ${med59.padStart(4)})`, `tWin: ${avgWin.padStart(4)}`,
      `gulps: ${avgGulp}`, `spits: ${avgSpit}`, `small: ${avgSmall}`,
    );
  }
} finally {
  await vite.close();
}
