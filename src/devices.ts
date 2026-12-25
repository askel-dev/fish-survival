import { BOT_NAMES, type BotLevel } from './bot';
import { ink, type Color } from './kit';
import { P } from './palette';
import { picture, type Brand } from './prompts';

/* What a player holds, drawn whole: half a keyboard, with the keys that are theirs lit, or a controller of their make. */
const LINE = P.sea[8], LIT = ink('#ffbe70'), LIT_LOW = ink('#d9772f'), KEY = P.rock[4], KEY_LOW = P.rock[2], BOARD = P.rock[0], RIM = P.rock[1];

/** Its keys by row, each a place along the board and a width. `left` and `right` belong to the left and the right player. */
const KEYS: readonly (readonly [x: number, row: number, wide: number, whose?: 'left' | 'right'])[] = [
  ...Array.from({ length: 10 }, (_, i) => [3 + i * 4, 0, 3] as const),
  ...Array.from({ length: 10 }, (_, i) => [3 + i * 4, 1, 3, i === 1 ? 'left' : i === 7 ? 'right' : undefined] as const),
  ...Array.from({ length: 10 }, (_, i) => [3 + i * 4, 2, 3, i < 3 ? 'left' : i >= 6 && i <= 8 ? 'right' : undefined] as const),
  [3, 3, 3], [7, 3, 3], [11, 3, 19, 'left'], [31, 3, 3], [35, 3, 7, 'right'],
  [49, 2, 3], [45, 3, 3], [49, 3, 3], [53, 3, 3],
];

export function keyboard(whose: 'left' | 'right'): HTMLCanvasElement {
  return picture(59, 22, whose === 'left' ? 'Left half of the keyboard' : 'Right half of the keyboard', (x, y) => {
    const edge = Math.min(x, 58 - x, y, 21 - y);
    if (edge === 0) return Math.min(x, 58 - x) + Math.min(y, 21 - y) < 2 ? 0 : LINE;
    if (y === 20) return LINE;
    for (const [at, row, wide, mine] of KEYS) {
      const top = 2 + row * 4 + (row > 0 ? 1 : 0);
      if (x < at || x >= at + wide || y < top || y > top + 2) continue;
      return mine === whose ? (y === top + 2 ? LIT_LOW : LIT) : y === top + 2 ? KEY_LOW : KEY;
    }
    return y === 19 || edge === 1 ? RIM : BOARD;
  });
}

interface Shell { body: Color; light: Color; low: Color; left?: readonly [Color, Color]; right?: readonly [Color, Color]; faces: readonly [north: Color, east: Color, south: Color, west: Color] }
const SHELLS: Readonly<Record<Brand, Shell>> = {
  xbox: { body: P.rock[2], light: P.rock[3], low: P.rock[1], faces: [P.gold[3], P.red[3], ink('#7cc860'), ink('#6fa8f0')] },
  playstation: { body: P.birch[3], light: P.birch[4], low: P.birch[2], faces: [P.teal[3], P.red[3], ink('#5f8fe0'), P.pink[2]] },
  nintendo: { body: P.rock[1], light: P.rock[2], low: P.rock[0], left: [ink('#27a5dc'), ink('#1a78a8')], right: [ink('#f0594e'), ink('#b83a3c')], faces: [P.birch[4], P.birch[4], P.birch[4], P.birch[4]] },
};

export function controller(brand: Brand): HTMLCanvasElement {
  const W = 43, H = 28, mid = 21, s = SHELLS[brand], sony = brand === 'playstation';
  const near = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => {
    const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)));
    return Math.hypot(x - x0 - (x1 - x0) * t, y - y0 - (y1 - y0) * t);
  };
  const inside = (x: number, y: number) => {
    const u = mid - Math.abs(x - mid);
    return near(u, y, 10, 10.5, mid, 10.5) <= 8 || near(u, y, 9, 11, 5.6, 21) <= 5.2;
  };
  const stick = (x: number, y: number, cx: number, cy: number): Color => {
    const d = Math.hypot(x - cx, y - cy);
    return d > 3.3 ? 0 : d > 2.3 ? LINE : y < cy && x <= cx ? P.rock[4] : P.rock[3];
  };
  const [sticks, cross] = sony ? [[[15, 16], [27, 16]], [10, 9]] as const : [[[10, 9], [27, 16]], [15, 16]] as const;
  return picture(W, H, { xbox: 'Xbox controller', playstation: 'PlayStation controller', nintendo: 'Switch controller' }[brand], (x, y) => {
    if (!inside(x, y)) {
      // The shoulder buttons stand out behind it.
      const u = mid - Math.abs(x - mid);
      return y < 4 && u >= 7 && u <= 15 && inside(x, y + 2) ? (y > 0 && inside(x, y + 1) && u > 7 && u < 15 ? s.low : LINE) : 0;
    }
    if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) return LINE;
    for (const [cx, cy] of sticks) { const c = stick(x, y, cx, cy); if (c) return c; }
    const i = Math.abs(x - cross[0]), j = Math.abs(y - cross[1]);
    if (i + j <= 3 && Math.min(i, j) === 0 || (i <= 1 && j <= 1)) return Math.min(i, j) === 0 && i + j < 3 ? P.rock[4] : LINE;
    const faces = [[32, 5], [35, 8], [32, 11], [29, 8]] as const;
    for (let k = 0; k < 4; k++) if (x >= faces[k][0] && x < faces[k][0] + 2 && y >= faces[k][1] && y < faces[k][1] + 2) return s.faces[k];
    if (sony && Math.abs(x - mid) <= 5 && y >= 4 && y <= 9) return Math.abs(x - mid) === 5 ? ink('#4aa3ff') : y === 9 ? P.birch[1] : P.birch[2];
    if (!sony && Math.abs(x - mid) <= 1 && y >= 6 && y <= 8) return Math.abs(x - mid) + Math.abs(y - 7) < 2 ? PALE : s.body;
    const grip = x < 11 && y > 12 ? s.left : x > 31 && y > 12 ? s.right : undefined;
    if (!inside(x, y - 2)) return grip ? grip[0] : s.light;
    if (!inside(x, y + 2) || !inside(x + 2, y)) return grip ? grip[1] : s.low;
    return grip ? grip[0] : s.body;
  });
}
const PALE = P.birch[4];

/** Two waves on either side of a controller that shakes. It is as wide as the keyboards are, with room for one in the middle. */
export function waves(): HTMLCanvasElement {
  const on = (x: number, y: number) => { const out = Math.min(x, 58 - x); return (out === 4 && Math.abs(y - 13) <= 5) || (out === 1 && Math.abs(y - 13) <= 8); }, near = [-1, 0, 1];
  return picture(59, 28, '', (x, y) => (on(x, y) ? P.foam[2] : near.some(j => near.some(i => on(x + i, y + j))) ? LINE : 0));
}

/** The bots, each up to its middle, which is the last column: a toy with a propeller, a quick one with fins, and one with horns and teeth. */
const ROBOTS: Readonly<Record<BotLevel, readonly string[]>> = {
  1: [
    '....ffffff.....', '.....gggggggfff', '..............k', '..............k', '..........wwwww',
    '.......wwwwwwww', '......wwwbbbbbb', '.....wwbbbbbbbb', '....wwbbbbbbbbb', '....wbboooooooo',
    '...wbbooooooooo', '...wboooooooooo', '..fbboooeeooooo', '.ffbbooeooeoooo', '.ffbbooeooeoooo',
    '.gfbboooooooooo', '..gbboooooomooo', '...bbooooooommm', '...sbbooooooooo', '....sbboooooooo',
    '....ssbbbbbbbbb', '.....sssbbbbbbb', '.......ssssssss', '..........sssss', '.........kk....',
  ],
  2: [
    '.............ff', '.............ff', '..............k', '..............k', '....wwwwwwwwwww',
    '...wwwwwwwwwwww', '...wbbbbbbbbbbb', 'f..wbbbbbbbbbbb', 'ff.wboooooooooo', 'fffwboooooooooo',
    'gffbbooooeeoooo', '.gfbbooooeeoooo', '..gbbooooeeoooo', '..gbbooooeeoooo', '...bboooooooooo',
    '...bboooooomooo', '...bbooooooommm', '...bboooooooooo', '...sbbbbbbbbbbb', '...ssssssssssss',
    '....sssssssssss', '...........kkkk', '.........wbbbbb', '........wbbbbff', '........sssssss',
  ],
  3: [
    '..f............', '..ff...........', '..gff.........f', '...gff.......ff', '....gffwwwwwwff',
    '.....wwwwwwwwff', '...wwwbbbbbbbgg', '..wwbbbbbbbbbbb', '.wwbbbbbbbbbbbb', '.wbbooooooooooo',
    '.bboeeooooooooo', '.bbooeeeooooooo', '.bboooeeeeooooo', '.sbbooooeeooooo', '..sbboooooooooo',
    '..sbboooooooooo', '...sbbototttott', '....sbooootooot', '....sbboooooooo', '.....ssbbbbbbbb',
    '......sssssssss', '...........kkkk', '........bbbbbbb', '......bbbbbbbff', '......sssssssss',
  ],
};
/** Light, body and shade, what sticks out and its shade, and what glows on the face. */
const PAINTS: Readonly<Record<BotLevel, Readonly<Record<string, Color>>>> = {
  1: { w: P.foam[2], b: P.foam[0], s: P.teal[3], f: P.gold[4], g: P.gold[2], e: P.foam[2], m: P.foam[1] },
  2: { w: PALE, b: P.blue[5], s: P.blue[3], f: LIT, g: LIT_LOW, e: P.sea[0], m: P.foam[1] },
  3: { w: P.rock[4], b: P.rock[3], s: P.rock[1], f: P.red[3], g: P.red[1], e: P.gold[4], t: P.foam[2] },
};

/** The other player when nobody else has joined. */
export function robot(level: BotLevel = 2): HTMLCanvasElement {
  const rows = ROBOTS[level], paint = PAINTS[level], near = [-1, 0, 1];
  const at = (x: number, y: number) => rows[y - 2]?.[14 - Math.abs(x - 15)] ?? '.';
  return picture(31, 28, `${BOT_NAMES[level]} bot`, (x, y) => {
    const c = at(x, y);
    if (c !== '.') return c === 'o' ? LINE : c === 'k' ? KEY : paint[c];
    return near.some(j => near.some(i => at(x + i, y + j) !== '.')) ? LINE : 0;
  });
}

/** How strong a bot is: bars that light up from the bottom, each longer than the one below it. */
export function strength(level: BotLevel): HTMLCanvasElement {
  const [face, low] = level === 1 ? [P.foam[1], P.teal[3]] : level === 2 ? [P.gold[4], P.gold[2]] : [P.red[3], P.red[1]];
  return picture(14, 23, '', (x, y) => {
    const row = Math.floor(y / 8), j = y % 8, end = 13 - row * 3;
    if (j > 6 || x > end || ((!x || x === end) && (!j || j === 6))) return 0;
    if (!x || x === end || !j || j === 6) return LINE;
    return 3 - row > level ? P.rock[1] : j === 5 ? low : face;
  });
}

/** A thumb's push on a stick, one way. */
export function push(way: 'left' | 'right' | 'down' | 'up'): HTMLCanvasElement {
  return picture(17, 17, `Stick ${way}`, (a, b) => {
    const [x, y] = way === 'down' ? [16 - b, a] : way === 'up' ? [b, a] : [a, b];
    const i = way === 'right' ? x : 16 - x, d = Math.hypot(i - 6, y - 8), c = Math.hypot(i - 8, y - 8);
    if (i >= 13) { const j = Math.abs(y - 8), k = 16 - i; return j < k ? PALE : j <= k + 1 ? LINE : 0; }
    if (c <= 3.6) return c > 2.6 ? P.rock[4] : P.rock[3];
    return d <= 6.4 ? (d > 5.4 ? LINE : P.rock[1]) : 0;
  });
}

/** Ready. */
export function tick(): HTMLCanvasElement {
  const T = ['.........##', '........###', '.......###.', '##....###..', '###..###...', '.######....', '..####.....', '...##......'];
  const on = (x: number, y: number) => T[y]?.[x] === '#';
  return picture(15, 13, 'Ready', (x, y) => {
    if (on(x - 2, y - 2)) return ink('#a6e05e');
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (on(x - 2 + i, y - 2 + j)) return LINE;
    return 0;
  });
}

/** Interlocking chain links for an invite URL. */
export function linkIcon(): HTMLCanvasElement {
  const near = [-1, 0, 1];
  const ring = (x: number, y: number, x0: number, y0: number): boolean => {
    const dx = x - x0, dy = y - y0;
    const outer = dx >= 0 && dx <= 14 && dy >= 0 && dy <= 8 && !((dx === 0 || dx === 14) && (dy === 0 || dy === 8));
    const inner = dx >= 2 && dx <= 12 && dy >= 2 && dy <= 6 && !((dx === 2 || dx === 12) && (dy === 2 || dy === 6));
    return outer && !inner;
  };
  const left = (x: number, y: number) => ring(x, y, 2, 2);
  const right = (x: number, y: number) => ring(x, y, 12, 6);
  const topLeft = (x: number, y: number) => left(x, y) && y <= 3 && x >= 3 && x <= 7;
  const topRight = (x: number, y: number) => right(x, y) && y <= 7 && x >= 13 && x <= 17;
  // At bottom crossing (x 12..13, y 9..10) right goes over left; at top crossing (x 15..16, y 6..7) left goes over right.
  const overRight = (x: number, y: number) => right(x, y) && x <= 14 && y >= 8 && y <= 12;
  const overLeft = (x: number, y: number) => left(x, y) && x >= 14 && y >= 4 && y <= 8;
  const any = (x: number, y: number) => left(x, y) || right(x, y);
  const shade = (x: number, y: number, y0: number) => y >= y0 + 7 || (x % 14 > 11 && y >= y0 + 4);
  return picture(29, 17, 'Invite link', (x, y) => {
    const rOver = overRight(x, y), lOver = overLeft(x, y);
    if (rOver) return topRight(x, y) ? P.gold[4] : shade(x, y, 6) ? P.foam[0] : P.foam[2];
    if (lOver) return shade(x, y, 2) ? P.foam[0] : P.foam[2];
    const rGap = !rOver && near.some(j => near.some(i => overRight(x + i, y + j)));
    const lGap = !lOver && near.some(j => near.some(i => overLeft(x + i, y + j)));
    if ((rGap && left(x, y)) || (lGap && right(x, y))) return LINE;
    if (left(x, y)) return topLeft(x, y) ? P.gold[4] : y === 3 && x <= 11 ? P.gold[3] : shade(x, y, 2) ? P.foam[0] : P.foam[2];
    if (right(x, y)) return topRight(x, y) ? P.gold[4] : y === 7 && x <= 21 ? P.gold[3] : shade(x, y, 6) ? P.foam[0] : P.foam[2];
    return near.some(j => near.some(i => any(x + i, y + j))) ? LINE : 0;
  });
}

/** Radiating signal arcs with optional broken X cross. */
export function signalIcon(bars: 0 | 1 | 2 | 3, broken = false): HTMLCanvasElement {
  const near = [-1, 0, 1];
  const label = broken ? 'Connection lost' : bars === 0 ? 'No signal' : bars === 1 ? 'Weak signal' : bars === 2 ? 'Fair signal' : 'Strong signal';
  const part = (x: number, y: number): 0 | 1 | 2 | 3 => {
    const dx = x - 8, dy = y - 10, d = Math.hypot(dx, dy);
    if (d <= 1.2) return 1;
    if (dy <= -1 && Math.abs(dx) <= -dy * 1.15 + .5) {
      if (d >= 3.3 && d <= 4.7) return 2;
      if (d >= 6.4 && d <= 7.8) return 3;
    }
    return 0;
  };
  const cross = (x: number, y: number): boolean => {
    const dx = Math.abs(x - 8), dy = Math.abs(y - 6);
    return dx <= 3 && dy <= 3 && Math.abs(dx - dy) === 0;
  };
  const lit = broken || bars === 0 ? P.red[3] : bars === 1 ? P.gold[3] : P.foam[2];
  return picture(17, 13, label, (x, y) => {
    if (broken && cross(x, y)) return P.pink[2];
    if (broken && near.some(j => near.some(i => cross(x + i, y + j))) && part(x, y)) return LINE;
    const p = part(x, y);
    if (p) {
      if (broken) return p === 1 ? lit : P.rock[2];
      if (bars === 0) return p === 1 ? lit : P.rock[2];
      return p <= bars ? lit : P.rock[2];
    }
    return near.some(j => near.some(i => part(x + i, y + j) || (broken && cross(x + i, y + j)))) ? LINE : 0;
  });
}

/** Tiny corner badge indicating an online remote player. */
export function signalBadge(): HTMLCanvasElement {
  const ROWS = [
    '..ooooooo..',
    '.ottttttto.',
    'ottffffftto',
    'otftttttfto',
    'otttfffttto',
    'ottttttttto',
    '.otttfttto.',
    '.ottttttto.',
    '..ooooooo..',
  ];
  return picture(11, 9, 'Online', (x, y) => {
    const ch = ROWS[y]?.[x];
    return ch === 'o' ? LINE : ch === 't' ? P.teal[3] : ch === 'f' ? P.foam[2] : 0;
  });
}
