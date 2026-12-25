// How much the count depends on the pairing, beyond how good each way is by itself, with the noise of the sample taken off. 95% by drawing the turns anew.
import { readFileSync } from 'node:fs';
const by = {}; for (const l of readFileSync(0, 'utf8').split('\n').filter(l => l.startsWith('{'))) { const o = JSON.parse(l); (((by[o.rules] ??= {})[o.f] ??= {})[o.h] ??= []).push(...o.all.map(q => q.n)); }
const m = a => a.reduce((x, y) => x + y, 0) / a.length; let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
for (const [rules, g] of Object.entries(by)) {
  const F = Object.keys(g), H = Object.keys(g[F[0]]); if (F.length < 6 || F.some(f => Object.keys(g[f]).length < 5)) continue;
  const n = g[F[0]][H[0]].length, noise = m(F.flatMap(f => H.map(h => { const a = g[f][h], q = m(a); return m(a.map(x => (x - q) ** 2)) / (a.length - 1); })));
  const of = (draw, extra) => { const A = F.map(f => H.map(h => m(draw(g[f][h])))), all = m(A.flat()), R = A.map(r => m(r)), C = H.map((_, j) => m(A.map(r => r[j]))), d = (F.length - 1) * (H.length - 1), ss = A.flatMap((r, i) => r.map((v, j) => (v - R[i] - C[j] + all) ** 2)).reduce((a, b) => a + b, 0) / d; return ss - noise * extra; };
  const v = of(a => a, 1), boot = Array.from({ length: 400 }, () => of(a => a.map(() => a[Math.floor(rnd() * a.length)]), 2)).sort((a, b) => a - b), r = x => Math.sqrt(Math.max(0, x)).toFixed(1);
  console.log(`${rules.padEnd(30)} n=${n} | pairing moves the count by ${r(v)} (${r(boot[10])} to ${r(boot[389])})`);
}
