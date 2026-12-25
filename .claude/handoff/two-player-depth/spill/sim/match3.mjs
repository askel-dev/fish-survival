// node match.mjs <rules> <n> <from> <fish A>/<hunter A>/<dodge A>/<lead A> <the same for B> : whole matches, A the fish first in every other one.
import { fishOf, hunterOf, rulesOf, turn } from './play3.mjs';
const [, , rules, n, from, a, b] = process.argv; rulesOf(rules);
const who = s => { const [f, h, dodge, lead] = s.split('/'); return { f: () => fishOf(f, { dodge: +dodge, react: +dodge > .7 ? .27 : .3 }), h: () => hunterOf(h, { lead: +lead, tol: +lead > .6 ? .6 : .9 }) }; }, P = [who(a), who(b)];
const out = [];
for (let i = 0; i < +n; i++) {
  const first = i % 2, x = P[first], y = P[1 - first], s = +from + (i >> 1), one = turn(s, x.f(), y.h()), two = turn(s + 5000, y.f(), x.h(), one.n);
  const at = t => two.curve[Math.min(two.curve.length, t) - 1] ?? two.n, over45 = two.how === 'won' && two.left > 15;
  // Lead changes: against how far the first had come at the same time of the day.
  let lead = 0, was = 0; const ahead = []; for (let t = 4; t < two.curve.length; t++) { const k = Math.sign(two.curve[t] - (one.curve[t] ?? one.n)); if (k && was && k !== was) lead++; if (k) was = k; }
  out.push({ win: two.n > one.n ? 1 - first : two.n < one.n ? first : -1, second: two.n > one.n ? 1 : two.n < one.n ? 0 : -1, one: one.n, two: two.n, left: two.left, how: two.how, early: over45, close: Math.abs(two.n - one.n), at45: one.n - at(45), lead, pace45: two.how === 'won' && two.left > 15 ? null : (two.curve[44] ?? two.n) - (one.curve[44] ?? one.n), bites: one.bites + two.bites });
}
console.log(JSON.stringify({ rules, a, b, out }));
