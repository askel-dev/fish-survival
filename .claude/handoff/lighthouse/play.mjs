// Two bots play whole turns; prints averages. Run from the worktree: node .claude/handoff/lighthouse/play.mjs [turns] [spot] [w h]
import { createServer } from 'vite';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
const [turns = 24, spot = 'light', w = 600, h = 330] = process.argv.slice(2).map((v, i) => (i === 1 ? v : +v));
const vite = await createServer({ root: process.cwd(), configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: tmpdir() + '/light-play', logLevel: 'error' });
const load = n => vite.ssrLoadModule('/src/' + n + '.ts'), dt = 1 / 60;
const { Duel, TURN } = await load('duel'), { SPOTS, arenaOf } = await load('spots'), { Bot } = await load('bot'), { lightAt } = existsSync('src/sweep.ts') ? await load('sweep') : {};
const sum = { eaten: 0, ate: 0, inLight: 0, bites: 0, lunges: 0, fishLit: 0, blind: 0, looks: 0, stuck: 0, spells: 0 };
for (let seed = 31; seed < 31 + turns; seed++) {
  const d = new Duel(seed, arenaOf(SPOTS.find(s => s.id === spot), w, h)), bots = [new Bot(), new Bot()], lit = (x, y) => typeof d.beam === 'number' && lightAt(d.beam, x, y) > 0;
  let was;
  for (let i = 0; i <= TURN / dt && !d.over; i++) {
    const fish = bots[0].steer(dt, d, 'fish'), hunter = bots[1].steer(dt, d, 'hunter');
    if (hunter.cancel) d.cancelAim();
    d.tick(dt, fish, hunter);
    for (const e of d.events) { if (e.kind === 'eat') { sum.ate++; sum.inLight += lit(e.x, e.y); } if (e.kind === 'spilt') sum.bites++; if (e.kind === 'lunge') sum.lunges++; }
    sum.looks++; sum.fishLit += lit(d.fish.x, d.fish.y); sum.blind += !!d.blind;
    if (i % 90 === 0) { const now = [d.fish, d.hunter].map(s => [s.x, s.y]); if (was) now.forEach(([x, y], k) => { sum.spells++; sum.stuck += Math.hypot(x - was[k][0], y - was[k][1]) < 6; }); was = now; }
  }
  sum.eaten += d.eaten;
}
const each = k => (sum[k] / turns).toFixed(1), part = (k, of) => (100 * sum[k] / sum[of]).toFixed(1) + '%';
console.log(`${spot} ${w}x${h}, ${turns} turns: score ${each('eaten')}, caught ${each('ate')} (${each('inLight')} in the light), bites ${each('bites')}, lunges ${each('lunges')} | fish in the light ${part('fishLit', 'looks')}, hammerhead blind ${part('blind', 'looks')}, stuck ${part('stuck', 'spells')}`);
await vite.close();
