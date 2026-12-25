// Run with node tools/duel-bots.mjs. Benchmarks the 3-tier duel Bot across all 7 spots.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const dt = 1 / 60;
const SEEDS = 8;
const METRICS = [
  ['eaten', 6, 1],
  ['banked', 6, 1],
  ['lunges', 6, 1],
  ['bites', 5, 1],
  ['miss', 5, 1],
  ['bonk', 5, 1],
  ['cancel', 6, 1],
  ['spill', 5, 1],
  ['gold', 5, 1],
  ['spit', 5, 1],
  ['dash', 5, 1],
  ['daz', 5, 1],
];

const empty = () => ({
  eaten: 0, banked: 0, lunges: 0, bites: 0, miss: 0, bonk: 0,
  cancel: 0, spill: 0, gold: 0, spit: 0, dash: 0, daz: 0,
});

function add(acc, row) {
  for (const [k] of METRICS) acc[k] += row[k];
  return acc;
}

function avg(rows) {
  const sum = empty();
  for (const row of rows) add(sum, row);
  const n = rows.length || 1;
  for (const [k] of METRICS) sum[k] /= n;
  return sum;
}

if (!isMainThread) {
  const vite = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true }, cacheDir: 'node_modules/.test-cache',
  });
  try {
    const load = name => vite.ssrLoadModule('/src/' + name + '.ts');
    const { Bot } = await load('bot');
    const { Duel, TURN } = await load('duel');
    const { SPOTS, arenaOf } = await load('spots');

    const { fishLevel, hunterLevel, seeds } = workerData;
    const perSpot = {};
    const combined = [];

    for (const spot of SPOTS) {
      const runs = [];
      for (let i = 0; i < seeds; i++) {
        const duelSeed = 31 + i * 17;
        const fishSeed = 1001 + i * 37;
        const hunterSeed = 2001 + i * 53;
        const duel = new Duel(duelSeed, arenaOf(spot, 600, 330));
        const fishBot = new Bot(fishLevel, fishSeed);
        const hunterBot = new Bot(hunterLevel, hunterSeed);
        const stats = empty();

        for (let t = 0; t <= TURN / dt && !duel.over; t++) {
          const fi = fishBot.steer(dt, duel, 'fish');
          const hi = hunterBot.steer(dt, duel, 'hunter');
          if (hi.cancel) { duel.cancelAim(); stats.cancel++; }
          duel.tick(dt, fi, hi);
          for (const e of duel.events) {
            if (e.kind === 'settled') stats.banked += e.n;
            else if (e.kind === 'lunge') stats.lunges++;
            else if (e.kind === 'bitten') stats.bites++;
            else if (e.kind === 'miss') stats.miss++;
            else if (e.kind === 'bonk') stats.bonk++;
            else if (e.kind === 'spilt') stats.spill += e.out.length;
            else if (e.kind === 'gulp') stats.gold++;
            else if (e.kind === 'spit') stats.spit++;
            else if (e.kind === 'dash') stats.dash++;
            else if (e.kind === 'dazzled') stats.daz++;
          }
        }
        stats.eaten = duel.eaten;
        runs.push(stats);
      }
      perSpot[spot.id] = avg(runs);
      combined.push(...runs);
    }

    parentPort.postMessage({ key: `${fishLevel}-${hunterLevel}`, perSpot, avg: avg(combined), spots: SPOTS.map(s => s.id) });
  } finally {
    await vite.close();
  }
} else {
  const printTable = (title, rows, labelWidth = 14) => {
    console.log(`\n${title}`);
    const header = 'matchup'.padEnd(labelWidth) + METRICS.map(([k, w]) => k.padStart(w)).join(' ');
    console.log(header);
    console.log('-'.repeat(header.length));
    for (const { label, stats } of rows) {
      if (label === '---') {
        console.log('-'.repeat(header.length));
        continue;
      }
      const line = label.padEnd(labelWidth) + METRICS.map(([k, w, d]) => stats[k].toFixed(d).padStart(w)).join(' ');
      console.log(line);
    }
  };

  const t0 = Date.now();
  const matchups = [
    [1, 1], [2, 2], [3, 3],
    [1, 2], [3, 2],
    [2, 1], [2, 3],
  ];
  const self = fileURLToPath(import.meta.url);
  const results = await Promise.all(matchups.map(([fishLevel, hunterLevel]) => new Promise((resolve, reject) => {
    const worker = new Worker(self, { workerData: { fishLevel, hunterLevel, seeds: SEEDS } });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', code => { if (code !== 0) reject(new Error(`Worker exited with ${code}`)); });
  })));

  const spotIds = results[0].spots;
  const byMatchup = new Map(results.map(r => [r.key, r.perSpot]));
  const allRows = new Map(results.map(r => [r.key, r.avg]));

  // 1. Mirror matches across all 7 spots
  const mirrorRows = [];
  for (const lvl of [1, 2, 3]) {
    const key = `${lvl}-${lvl}`;
    for (const id of spotIds) {
      mirrorRows.push({ label: `L${lvl}vL${lvl} ${id}`, stats: byMatchup.get(key)[id] });
    }
    mirrorRows.push({ label: `L${lvl}vL${lvl} AVG`, stats: allRows.get(key) });
    if (lvl < 3) mirrorRows.push({ label: '---', stats: null });
  }
  printTable(`1. Mirror Matches (per spot & avg, ${SEEDS} seeds/spot)`, mirrorRows, 14);

  // 2. Fish ladder vs L2 hunter
  const fishLadderRows = [
    { label: 'AVG L1vL2', stats: allRows.get('1-2') },
    { label: 'AVG L2vL2', stats: allRows.get('2-2') },
    { label: 'AVG L3vL2', stats: allRows.get('3-2') },
    { label: '---', stats: null },
    ...['home', 'light'].flatMap((id, idx) => [
      ...(idx ? [{ label: '---', stats: null }] : []),
      { label: `${id} L1vL2`, stats: byMatchup.get('1-2')[id] },
      { label: `${id} L2vL2`, stats: byMatchup.get('2-2')[id] },
      { label: `${id} L3vL2`, stats: byMatchup.get('3-2')[id] },
    ]),
  ];
  printTable(`2. Fish Ladder vs L2 Hunter (avg across 7 spots + home & light, ${SEEDS} seeds/spot)`, fishLadderRows, 14);

  // 3. Hunter ladder vs L2 fish
  const hunterLadderRows = [
    { label: 'AVG L2vL1', stats: allRows.get('2-1') },
    { label: 'AVG L2vL2', stats: allRows.get('2-2') },
    { label: 'AVG L2vL3', stats: allRows.get('2-3') },
    { label: '---', stats: null },
    ...['home', 'light'].flatMap((id, idx) => [
      ...(idx ? [{ label: '---', stats: null }] : []),
      { label: `${id} L2vL1`, stats: byMatchup.get('2-1')[id] },
      { label: `${id} L2vL2`, stats: byMatchup.get('2-2')[id] },
      { label: `${id} L2vL3`, stats: byMatchup.get('2-3')[id] },
    ]),
  ];
  printTable(`3. Hunter Ladder vs L2 Fish (avg across 7 spots + home & light, ${SEEDS} seeds/spot)`, hunterLadderRows, 14);

  // Skill ladder PASS/CHECK summary
  const f1 = allRows.get('1-2').eaten, f2 = allRows.get('2-2').eaten, f3 = allRows.get('3-2').eaten;
  const h1 = allRows.get('2-1').eaten, h2 = allRows.get('2-2').eaten, h3 = allRows.get('2-3').eaten;
  const fishOk = f3 > f2 && f2 > f1;
  const hunterOk = h3 < h2 && h2 < h1;

  console.log('\nSkill Ladder Summary (avg eaten across 7 spots)');
  console.log('-'.repeat(62));
  console.log(`[${fishOk ? 'PASS' : 'CHECK'}] Fish ladder   (L3 > L2 > L1): ${f3.toFixed(2)} > ${f2.toFixed(2)} > ${f1.toFixed(2)}`);
  console.log(`[${hunterOk ? 'PASS' : 'CHECK'}] Hunter ladder (L3 < L2 < L1): ${h3.toFixed(2)} < ${h2.toFixed(2)} < ${h1.toFixed(2)}`);

  const secs = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`\nCompleted ${matchups.length * spotIds.length * SEEDS} duels (${SEEDS} seeds x ${spotIds.length} spots x ${matchups.length} matchups) in ${secs}s.`);
}
