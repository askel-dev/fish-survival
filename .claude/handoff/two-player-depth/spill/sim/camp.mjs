// node camp.mjs <refill> <n> <from> <fish> <hunter>: one side against ways of sitting on what was spilled.
import { fishOf, hunterOf, rulesOf, turn, KINDS } from './play3.mjs';
const [, , refill, n, from, f, h] = process.argv; rulesOf('now'); KINDS.hammerhead.refill = +refill;
const out = []; for (let i = 0; i < +n; i++) { const o = turn(+from + i, fishOf(f), hunterOf(h)); out.push({ n: o.n, bites: o.bites, lunges: o.lunges, spilled: o.spilled, again: o.again }); }
console.log(JSON.stringify({ refill, f, h, out }));
