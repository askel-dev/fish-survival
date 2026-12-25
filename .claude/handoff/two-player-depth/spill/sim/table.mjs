import { readFileSync } from 'node:fs';
const by = {}; for (const l of readFileSync(0, 'utf8').split('\n').filter(l => l.startsWith('{'))) { const o = JSON.parse(l); ((by[o.rules] ??= {})[o.f] ??= {})[o.h] ??= []; by[o.rules][o.f][o.h].push(...o.all); }
const m = a => a.reduce((x, y) => x + y, 0) / a.length, ci = a => 1.96 * Math.sqrt(m(a.map(x => (x - m(a)) ** 2)) / a.length);
/** The mix each side would settle on, by playing the best answer to what has been played over and over. */
export function solve(A) {
  const R = A.length, C = A[0].length, x = Array(R).fill(0), y = Array(C).fill(0), u = Array(R).fill(0), v = Array(C).fill(0); let i = 0, j = 0;
  const T = 60000; for (let t = 0; t < T; t++) { x[i]++; y[j]++; for (let r = 0; r < R; r++) u[r] += A[r][j]; for (let c = 0; c < C; c++) v[c] += A[i][c]; i = u.indexOf(Math.max(...u)); j = v.indexOf(Math.min(...v)); }
  return { x: x.map(k => k / T), y: y.map(k => k / T), v: Math.max(...u) / T };
}
for (const [rules, g] of Object.entries(by)) { if (new Set(Object.values(g).map(q => Object.keys(q).length)).size > 1 || Object.keys(g).length < 6) continue;
  const F = Object.keys(g), H = Object.keys(g[F[0]]), A = F.map(f => H.map(h => m(g[f][h].map(o => o.n)))), all = F.flatMap(f => H.flatMap(h => g[f][h]));
  console.log(`\n## ${rules}   (${g[F[0]][H[0]].length} turns a cell)`);
  console.log(' '.repeat(9) + H.map(h => h.padStart(12)).join('') + '     worst');
  F.forEach((f, i) => console.log(f.padEnd(9) + H.map((h, j) => { const best = A[i][j] === Math.max(...A.map(r => r[j])) ? '*' : ' ', low = A[i][j] === Math.min(...A[i]) ? '_' : ' '; return `${A[i][j].toFixed(1)}±${ci(g[f][h].map(o => o.n)).toFixed(1)}${best}${low}`.padStart(12); }).join('') + `   ${Math.min(...A[i]).toFixed(1)}`));
  const s = solve(A), avg = k => m(all.map(o => o[k])), pct = a => a.map(k => (100 * k).toFixed(0));
  const fixedF = Math.max(...A.map(r => m(r))), adaptF = m(H.map((_, j) => Math.max(...A.map(r => r[j])))), fixedH = Math.min(...H.map((_, j) => m(A.map(r => r[j])))), adaptH = m(A.map(r => Math.min(...r)));
  console.log(`mix fish ${F.map((f, i) => f + ' ' + pct(s.x)[i]).filter(q => !/ [0-2]$/.test(q)).join(', ')} | hunter ${H.map((h, i) => h + ' ' + pct(s.y)[i]).filter(q => !/ [0-2]$/.test(q)).join(', ')} | value ${s.v.toFixed(1)}`);
  console.log(`reading the other is worth: fish +${(adaptF - fixedF).toFixed(1)}, hunter ${(fixedH - adaptH).toFixed(1)} fewer | style spread: fish ${(fixedF - Math.min(...A.map(r => m(r)))).toFixed(1)}, hunter ${(Math.max(...H.map((_, j) => m(A.map(r => r[j])))) - fixedH).toFixed(1)}`);
  console.log(`a turn: bites ${avg('bites').toFixed(2)}±${ci(all.map(o => o.bites)).toFixed(2)}, lunges ${avg('lunges').toFixed(1)}, dashes ${avg('dashes').toFixed(1)}, meals ${avg('meals').toFixed(1)}, spilled ${avg('spilled').toFixed(1)}, belly ${avg('belly').toFixed(1)}, in first 10 s ${(100 * avg('at10') / avg('n')).toFixed(0)}%, schools ${avg('schools').toFixed(0)}`);
}
