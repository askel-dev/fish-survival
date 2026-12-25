// What knowing the other's way of playing is worth, without fooling itself: the best answer is picked on one half of the turns and scored on the other.
import { readFileSync } from 'node:fs'; import { solve } from './solve.mjs';
const by = {}; for (const l of readFileSync(0, 'utf8').split('\n').filter(l => l.startsWith('{'))) { const o = JSON.parse(l); (((by[o.rules] ??= {})[o.f] ??= {})[o.h] ??= []).push(...o.all.map(q => q.n)); }
const m = a => a.reduce((x, y) => x + y, 0) / a.length; let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
for (const [rules, g] of Object.entries(by)) {
  const F = Object.keys(g), H = Object.keys(g[F[0]]); if (F.length < 6 || F.some(f => Object.keys(g[f]).length < 5)) continue;
  const once = draw => {
    const halves = [0, 1].map(() => F.map(() => H.map(() => 0)));
    F.forEach((f, i) => H.forEach((h, j) => { const a = draw(g[f][h]), k = a.length >> 1; halves[0][i][j] = m(a.slice(0, k)); halves[1][i][j] = m(a.slice(k)); }));
    const out = { fish: 0, hunter: 0 };
    for (const [A, B] of [halves, [halves[1], halves[0]]]) {
      const row = F.map((_, i) => m(A[i])), fixF = row.indexOf(Math.max(...row)), col = H.map((_, j) => m(A.map(r => r[j]))), fixH = col.indexOf(Math.min(...col));
      out.fish += .5 * (m(H.map((_, j) => { const c = A.map(r => r[j]); return B[c.indexOf(Math.max(...c))][j]; })) - m(B[fixF]));
      out.hunter += .5 * (m(B.map(r => r[fixH])) - m(F.map((_, i) => B[i][A[i].indexOf(Math.min(...A[i]))])));
    }
    return out;
  };
  // Shuffled halves many times for the middle, and turns drawn anew for the spread.
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, mid = Array.from({ length: 200 }, () => once(shuffle)), boot = Array.from({ length: 200 }, () => once(a => a.map(() => a[Math.floor(rnd() * a.length)])));
  const sd = k => { const a = boot.map(o => o[k]), q = m(a); return 1.96 * Math.sqrt(m(a.map(x => (x - q) ** 2))) / Math.SQRT2; };
  // How often each way is in the settled mix when the turns are drawn anew.
  const mix = { x: F.map(() => 0), y: H.map(() => 0) }; for (let t = 0; t < 60; t++) { const A = F.map(f => H.map(h => { const a = g[f][h]; return m(a.map(() => a[Math.floor(rnd() * a.length)])); })), r = solve(A); r.x.forEach((v, i) => mix.x[i] += v / 60); r.y.forEach((v, i) => mix.y[i] += v / 60); }
  console.log(`${rules.padEnd(30)} n=${g[F[0]][H[0]].length} | reading: fish ${m(mid.map(o => o.fish)).toFixed(1)} ±${sd('fish').toFixed(1)}, hunter ${m(mid.map(o => o.hunter)).toFixed(1)} ±${sd('hunter').toFixed(1)} | mix: ${F.map((f, i) => [f, mix.x[i]]).filter(q => q[1] > .04).map(([f, v]) => `${f} ${(100 * v).toFixed(0)}`).join(' ')} / ${H.map((h, i) => [h, mix.y[i]]).filter(q => q[1] > .04).map(([f, v]) => `${f} ${(100 * v).toFixed(0)}`).join(' ')}`);
}
