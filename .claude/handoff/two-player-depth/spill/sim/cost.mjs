// node cost.mjs <n> <from> <shut>: how soon what a bite shook out is eaten again. `shut`: seconds its mouth stays shut after a bite.
import { fishOf, hunterOf, seedTo, Duel, dt } from './play3.mjs';
const [, , n, from, shut] = process.argv, o = { bites: 0, spilt: 0, s1: 0, s3: 0, all: 0, net: 0, count: 0, turns: 0 };
for (const f of ['digests7', 'greedy']) for (let s = +from; s < +from + +n; s++) {
  seedTo(s); const d = new Duel(31 + s), F = fishOf(f), H = hunterOf(f === 'greedy' ? 'rush' : 'waits4'); let at = -99, was = 0, open = [];
  while (!d.over) {
    d.tick(dt, F(d), H(d)); const t = 60 - d.left;
    for (const e of d.events) {
      if (e.kind === 'spilt') { o.bites++; o.spilt += e.out.length; at = t; if (+shut) d.lastBite = d.elapsed + +shut - .08; }
    }
    if (d.again > was) { was = d.again; if (t - at < 1) o.s1++; if (t - at < 3) o.s3++; }
  }
  o.all += d.again; o.count += d.eaten; o.turns++;
}
console.log(JSON.stringify({ shut, ...o }));
