import { readFileSync } from 'node:fs';
const by = {}; for (const l of readFileSync(0, 'utf8').split('\n').filter(l => l.startsWith('{'))) { const o = JSON.parse(l); (by[`${o.refill.padStart(2)} s  ${o.f.padEnd(9)} v ${o.h.padEnd(7)}`] ??= []).push(...o.out); }
const m = a => a.reduce((x, y) => x + y, 0) / a.length, ci = a => 1.96 * Math.sqrt(m(a.map(x => (x - m(a)) ** 2)) / a.length);
for (const k of Object.keys(by).sort()) { const a = by[k], g = q => a.map(o => o[q]); console.log(`${k} count ${m(g('n')).toFixed(1)} ±${ci(g('n')).toFixed(1)} | bites ${m(g('bites')).toFixed(1)} of ${m(g('lunges')).toFixed(1)} lunges | spilled ${m(g('spilled')).toFixed(1)}, eaten again ${(100 * m(g('again')) / Math.max(.01, m(g('spilled')))).toFixed(0)}% | n=${a.length}`); }
