import { P } from './palette';
import type { Put } from './shark-large';

/** Little island landmarks for the chart, drawn on dark water. */
const colours: Record<string, number> = {
  w: P.foam[2], b: P.sea[2], d: P.sea[4], r: P.red[3], p: P.coral[3],
  g: P.pine[5], l: P.leaf[5], t: P.pine[3], y: P.gold[4], o: P.wood[4],
  s: P.rock[4], v: P.rock[2], a: P.sand[3],
};
const pictures: Record<string, string[]> = {
  home: [
    '.....w.....',
    '....wyw....',
    '...wyyyw...',
    '..wyyoyyw..',
    '.wyyoooyyw.',
    'yyyo...oyyy',
    '..wwwwwww..',
    '..ww..www..',
    '..ww..www..',
    '.bbbbbbbbb.',
  ],
  wreck: [
    '.....o.....',
    '.....orrp..',
    '....worr...',
    '...wwow....',
    '..wwwoww...',
    '.wwwwowww..',
    '.....o.....',
    'yaaaaaaaaay',
    '.oooooooyo.',
    '..ooooooo..',
    '.bbbd.bbbd.',
  ],
  pine: [
    '.....l.....',
    '....llg....',
    '...llggg...',
    '....ggt....',
    '..lllgggg..',
    '.llggggttt.',
    '...gggtt...',
    '..lggggtt..',
    '.ggggttttt.',
    '....oo.....',
    '...yyyyy...',
  ],
  light: [
    '.....y.....',
    '....prr....',
    '...prrrr...',
    'yy.wyyyw.yy',
    '...wwwww...',
    '..rrrrrrr..',
    '....wws....',
    '...prrrr...',
    '...wwwws...',
    '..prrrrrr..',
    '..www..ws..',
  ],
  key: [
    '.....p.....',
    '..p..p..p..',
    '..p..r..r..',
    '..pp.r.rr..',
    'p..prrrr..p',
    'p....r....r',
    'ppp..r..prr',
    '..prrrprr..',
    '....prr....',
    '....rrr....',
    '..yyyyyaa..',
  ],
  lagoon: [
    '.....wwww..',
    '...wwwbbbw.',
    '..wwbbbb...',
    '..wbbbd..w.',
    '.wbbbd.....',
    '.wbbbd.....',
    'wwbbbd..www',
    'bbbbbbbwwbb',
    'ddbbbbbbbdd',
    '..dddddd...',
  ],
  north: [
    '....www....',
    '...wwssv...',
    '...wsssv...',
    '..wsssvvv..',
    '..sssvvvv..',
    '.wwsvvvwws.',
    'wwssvvwwssv',
    'sssvvsssvvv',
    'ssvvvssvvvv',
    '.bbb..bbbd.',
  ],
};

export function landmark(id: string, put: Put, size: number): void {
  const rows = pictures[id];
  if (!rows) return;
  for (let y = -size; y < size; y++) {
    const row = rows[Math.floor((y + size) * rows.length / (2 * size))];
    for (let x = -size; x < size; x++) {
      const c = colours[row[Math.floor((x + size) * row.length / (2 * size))]];
      if (c) put(x, y, c);
    }
  }
}

/** One pennant for the defending player. */
export function pennant(put: Put, colour: number, t: number): void {
  for (let x = 0; x < 17; x++) {
    const y = Math.round(Math.sin(x * .33 - t * 9) * (17 - x) / 11);
    for (let j = -5; j <= 5; j++) {
      if (x < Math.abs(j) * 2) continue;
      put(x, y + j, Math.abs(j) === 5 || x === 16 || x === Math.abs(j) * 2 ? P.ink[0] : colour);
    }
  }
  for (let y = -6; y <= 9; y++) put(17, y, P.gold[4]);
}

/** A little piece of the destination spills outside its ring. */
export function reveal(id: string, put: Put, t: number): void {
  const phase = Math.min(1, t / .84);
  if (id === 'light') {
    const angle = -.8 + phase * 2.2, reach = 88 * Math.min(1, phase * 9, (1 - phase) * 5);
    const flash = Math.round(10 * Math.sin(Math.PI * phase) ** 16);
    for (let j = -flash; j <= flash; j++) {
      put(j, -5, P.gold[5]); put(0, j - 5, P.foam[2]);
    }
    for (let i = 8; i < reach; i++) {
      const w = Math.floor(i * .12);
      for (let j = -w; j <= w; j++) {
        if (i > reach * .8 ? (i + j * 3) % 4 : i > reach * .46 && (j + i) % 2) continue;
        put(Math.cos(angle) * i, Math.sin(angle) * i * .6 + j - 5, Math.abs(j) === w ? P.gold[3] : P.gold[5]);
      }
    }
    return;
  }
  for (let i = 0; i < (id === 'lagoon' ? 16 : 9); i++) {
    const u = (phase - (i % 4) * .06) / .81;
    if (u < 0 || u > 1) continue;
    const side = i % 2 ? 1 : -1, arc = Math.sin(Math.PI * u);
    const x = side * (16 + (26 + i * 2) * u), y = (i % 5 - 2) * 7 - arc * (20 + i % 3 * 12);
    if (id === 'lagoon') {
      const c = [P.gold[3], P.coral[2], P.sea[1]][i % 3];
      for (let j = -4; j <= 4; j++) {
        const h = Math.abs(j) < 3 ? 2 : j < 0 ? -j - 2 : 4 - j;
        for (let k = -h; k <= h; k++) put(x + side * j, y + k + j * (2 * u - 1), k === h ? P.ink[0] : k === -h ? P.foam[2] : c);
      }
      put(x + side * 2, y + 4 * u - 2, P.ink[0]);
    } else if (id === 'pine' || id === 'wreck') {
      const c = id === 'pine' ? P.leaf : P.wood;
      for (let j = -3; j <= 3; j++) for (let k = 0; k < 3; k++) put(x + j, y + j * Math.sin(i + u * 9) + k, c[5 - k]);
    } else if (id === 'home') {
      const flap = Math.sin(17 * u + i);
      for (let j = -5; j <= 5; j++) put(x + j, y - 16 * u + Math.abs(j) * flap, P.foam[2]);
    } else if (id === 'north') {
      // Breakers hitting the rocks in staggered rows.
      for (let j = -6; j <= 6; j++) {
        const crest = y + Math.round(j * j / 9);
        put(x + j, crest + 2, P.sea[2]); put(x + j, crest + 1, P.sea[0]);
        put(x + j, crest, P.foam[2]);
      }
    } else {
      const a = i * 2.4, r = 22 + 37 * u;
      for (let j = -4 * arc; j <= 4 * arc; j++) {
        const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
        put(cx + j, cy, P.coral[2]);
        put(cx, cy + j, P.foam[2]);
      }
    }
  }
}
