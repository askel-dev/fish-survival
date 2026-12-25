// The rule as it is written in the worktree (game2.mjs), against ways of playing that would spoil it. node checks.mjs <now|soon> <n> <from> <fish> <hunter>
import { fishOf, hunterOf, KINDS, Duel, seedTo, dt, RULES } from './play3.mjs';
const [, , eco, n, from, fs, hs] = process.argv, NO = { x: 0, y: 0, fast: false };
RULES.gold = Infinity; if (eco === 'soon') { RULES.nofeed = true; KINDS.hammerhead.refill = 6; }
const out = [];
for (let s = +from; s < +from + +n; s++) {
  seedTo(s); const d = new Duel(31 + s), F = fishOf(fs), H = hunterOf(hs), freed = new Set();
  if (eco === 'soon') { d.hunter.air = 1; d.hunter.rest(0); Object.defineProperty(d, 'food', { get: () => [] }); }
  const o = { eaten: 0, bites: 0, empty: 0, lunges: 0, spilt: 0, dashed: 0, again: 0, soonest: 99, settled: 0, late: 0, most: 0 }; let last = -99, t = 0, hit = false;
  while (!d.over) {
    const pile = [...d.pile]; d.tick(dt, F(d), H(d)); t += dt; o.most = Math.max(o.most, d.loose);
    const kinds = d.events.map(e => e.kind), now = new Set(d.pile);
    if (kinds.includes('lunge')) o.lunges++;
    if (kinds.includes('settled')) o.settled++;
    if (kinds.includes('spilt')) for (const q of pile) if (!now.has(q)) freed.add(q);
    for (const e of d.events) if (e.kind === 'spilt') { if (kinds.includes('bitten')) o.spilt += e.out.length; else o.dashed += e.out.length; }
    if (kinds.includes('bitten')) { o.bites++; if (!kinds.includes('spilt')) o.empty++; o.soonest = Math.min(o.soonest, t - last); last = t; }
    if (kinds.includes('eat')) { const q = d.pile.at(-1); if (freed.delete(q)) o.again++; }
  }
  o.eaten = d.eaten; out.push(o);
}
console.log(JSON.stringify({ eco, fs, hs, out }));
