// node grid.mjs <rules> <n> <from> : every way of playing against every other, one JSON line each.
import { FISH, HUNTERS, fishOf, hunterOf, rulesOf, turn, RULES } from './play3.mjs';
const [, , rules, n, from, fs, hs] = process.argv; rulesOf(rules);
const F = fs ? fs.split(',') : [...FISH, ...(RULES.gold < 99 ? ['smalls'] : [])], H = hs ? hs.split(',') : [...HUNTERS, ...(rules.includes('feint') ? ['feints'] : []), ...(rules.includes('hook') ? ['saves'] : [])];
for (const f of F) for (const h of H) { const all = []; for (let i = 0; i < +n; i++) all.push(turn(+from + i, fishOf(f), hunterOf(h))); console.log(JSON.stringify({ rules, f, h, all: all.map(({ curve, ...o }) => o) })); }
