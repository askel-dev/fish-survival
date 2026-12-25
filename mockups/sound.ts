import { ink, type Color } from '../src/kit';
import { P } from '../src/palette';
import { picture } from '../src/prompts';
import { Sound, TAKES, type Heard } from '../src/sound';

/*
 * Where the sounds are chosen: a row for each, with every recording there is for it. Press one to hear it, star the best.
 * The arrow plays a short turn with the starred ones, and Copy puts the choice in words.
 */
const COLOURS: Readonly<Record<string, Color>> = {
  o: P.sea[8], a: ink('#ff935b'), y: P.gold[3], w: P.birch[4], g: P.rock[3], d: P.rock[1], t: P.sea[2], u: P.sea[4], p: P.pink[1], l: ink('#a6e05e'),
};
const drawn = (name: string, rows: readonly string[]) => picture(rows[0].length, rows.length, name, (x, y) => COLOURS[rows[y][x]] ?? 0);

const PICTURES: Readonly<Record<Heard, readonly [name: string, rows: readonly string[]]>> = {
  sea: ['Sea', ['...................', '....www......www...', '..wwtttw...wwtttw..', '.wtttttww.wtttttww.', 'wttttttttwtttttttww', 'ttttuuttttttuuttttt', 'tuuuuuuutuuuuuuuutt', 'uuuuuuuuuuuuuuuuuuu', '.uuuuuuuuuuuuuuuuu.']],
  eat: ['Bite', ['......oooooo.......', 'o...ooaaaaaaoo..y..', 'oooaaawwaaaaaao....', 'oaaaaawwaaaaaoo..y.', 'oaaaaaawwaaaoo.....', 'oaaaaawwaaaaaoo.y..', 'oooaaawwaaaaaao....', 'o...ooaaaaaaoo...y.', '......oooooo.......']],
  dash: ['Dash', ['..........ooooo....', 'www...o.ooaaaaaoo..', '......oooaaawwaaoo.', 'wwwww.oaaaaawwaaowo', '......oaaaaaawaaaao', 'wwwww.oaaaaawwaaaao', '......oooaaawwaaoo.', 'www...o.ooaaaaaoo..', '..........ooooo....']],
  tired: ['No bubbles left', ['...................', '......w..w..w......', '.......t...t.......', '....w...........w..', '......t.....t......', '....w...........w..', '.......t...t.......', '......w..w..w......', '...................']],
  warn: ['Jaws open', ['..ooooooooooooo....', 'ooggggggggggggoo...', 'oggggggggggggwggo..', 'oppppppppppppppgo..', 'owwowwowwowwoopgo..', '.wo.wo.wo.wo..opgo.', '..............opgo.', '..............opgo.', '..............opgo.', '.wo.wo.wo.wo..opgo.', 'owwowwowwowwoopgo..', 'oppppppppppppppgo..', 'oggggggggggggggo...', '.oooooooooooooo....']],
  lunge: ['Lunge', ['...........oo......', 'wwww......ogo......', '........oooggooo...', 'wwwwww.ogggggggggoo', '.......oggggggggwgo', 'wwwwww.ogggggggggoo', '........oooggooo...', 'wwww......ogo......', '...........oo......']],
  miss: ['Miss', ['.....w.............', '...w...............', '..w......ooo.......', '.w......ooaaoo..o..', '.w.....oawaaaaoooo.', '.w.....oaaaaaaaaao.', '..w.....ooaaoo.ooo.', '...w.....ooo....o..', '.....w.............']],
  jaw: ['Jaws shut', ['ooooooooooooooooo..', 'oggggggggggggggggo.', 'opppppppppppppppo..', 'owwowwowwowwowwoo..', 'oowoowoowoowoowoo..', 'owoowoowoowoowooo..', 'owwowwowwowwowwoo..', 'opppppppppppppppo..', 'oggggggggggggggggo.', 'ooooooooooooooooo..']],
  dusk: ['Nightfall', ['.......oooo........', '.....ooyyo.........', '....oyyyo..........', '....oyyo......w....', '....oyyyo..o.......', '.....oyyyooyo...w..', '......ooyyyo.......', 'tttttttoooottttttt.', '.uuuuuuuuuuuuuuuu..']],
  join: ['Join', ['.......ooooo.......', '......owwtttwo.....', '.....owwtttttwo....', '.....owttttttwo....', '.....owttttttwo....', '......owttttwo.....', '.......ooooo.......', '....oo.......o.....', '....oo.............']],
  ready: ['Ready', ['.............oo....', '............olloo..', '...........olllo...', '....oo....olllo....', '...ollo..olllo.....', '...olllooolllo.....', '....ollllllo.......', '.....olllo.........', '......ooo..........']],
  tick: ['Clock', ['......ooooo........', '....oowwwwwoo......', '...owwwwowwwwo.....', '...owwwwowwwwo.....', '...owwwwooowwo.....', '...owwwwwwwwwo.....', '....oowwwwwoo......', '......ooooo........']],
  drum: ['Drum', ['....ooooooooo......', '..oowwwwwwwwwoo....', '..oaoooooooooao....', '..oayaaayaaayao....', '..oaayayayayaao....', '..oaaayaaayaaao....', '...ooaaaaaaaoo.....', '.....ooooooo.......']],
  hit: ['A bite hits', ['.........y.........', '..y......y......y..', '...yy...yyy...yy...', '....yyyoyyyoyyy....', '.....yoaaaaaoy.....', '..yyyyaawwwaayyyy..', '.....yoaaaaaoy.....', '....yyyoyyyoyyy....', '...yy...yyy...yy...', '..y......y......y..']],
  lost: ['A fish lost', ['..ooo.......w......', 'ooaaao.....w.......', 'oaaawao..w.........', 'ooaaao.....w.......', '..ooo.......w......']],
};
const FEW = {
  small: ['..ooo....', 'ooaaao...', 'oaaawao..', 'ooaaao...', '..ooo....'],
  big: ['o....ooooooo...', 'ooooaaaaaaaaoo.', 'oaaaaaaaaaaawao', 'oaaaaaaaaaaaaao', 'ooooaaaaaaaaoo.', 'o....ooooooo...'],
  left: ['...ww', '..www', '.wwww', 'wwwww', '.wwww', '..www', '...ww'], right: ['ww...', 'www..', 'wwww.', 'wwwww', 'wwww.', 'www..', 'ww...'],
  sun: ['....y....', '.y.....y.', '...yyy...', '..yyyyy..', 'y.yyyyy.y', '..yyyyy..', '...yyy...', '.y.....y.', '....y....'],
  moon: ['...www...', '..ww.....', '.www.....', '.www.....', '.wwww..w.', '..wwwwww.', '...wwww..'],
  calm: ['.........', '..www....', 'ww...ww.w', '.......w.', '.........'],
  shark: ['.....oo......', '....oggo.....', '...ogggo.....', '..ogggggo....', '.ogggggggo...', 'ttttttttttttt'],
  star: ['.....o.....', '....oyo....', '....oyo....', 'ooooyyyoooo', 'oyyyyyyyyyo', '.ooyyyyyoo.', '..oyyyyyo..', '.oyyyoyyyo.', '.oyoo.ooyo.', '.oo.....oo.'],
  play: ['ww.......', 'wwww.....', 'wwwwww...', 'wwwwwwww.', 'wwwwwwwww', 'wwwwwwww.', 'wwwwww...', 'wwww.....', 'ww.......'],
} as const;

const size = Math.max(1, Math.floor(Math.min(innerWidth / 490, innerHeight / 270)));
document.documentElement.style.setProperty('--u', `${size}px`);

const sound = new Sound(), KEY = 'fish-survival-stars', kinds = Object.keys(TAKES) as Heard[];
const stars: Partial<Record<Heard, string>> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } })();
const starred = (what: Heard) => Math.max(0, TAKES[what].findIndex(t => t.name === stars[what]));

const slider = (name: string, value: number, from: readonly string[], to: readonly string[]) => {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'range', min: '0', max: '1', step: '.01', value: String(value), ariaLabel: name });
  const [a, b] = [drawn('', from), drawn('', to)];
  a.ariaHidden = b.ariaHidden = 'true';
  label.append(a, input, b);
  document.querySelector('#mix')!.append(label);
  return () => Number(input.value);
};
const big = slider('Size', .3, FEW.small, FEW.big), side = slider('Side', .5, FEW.left, FEW.right);
const night = slider('Night', 0, FEW.sun, FEW.moon), danger = slider('Danger', 0, FEW.calm, FEW.shark);

/** As the game would play it, for the sizes and the side set below. */
function hear(what: Heard, pan = side() * 2 - 1): void {
  const length = 22 + big() * 34;
  if (what === 'eat') sound.eat(6 + big() * 30, length, pan);
  else if (what === 'dash') sound.dash(length, pan);
  else if (what === 'sea') return;
  else if (what === 'hit' || what === 'lost') sound.bitten(what === 'hit' ? 0 : 5, pan);
  else if (what === 'jaw' || what === 'dusk' || what === 'join' || what === 'ready' || what === 'tick' || what === 'drum') sound[what]();
  else sound[what](pan);
}

const button = (name: string, press: () => void, ...inside: (Node | string)[]) => {
  const b = document.createElement('button');
  b.append(...inside); b.ariaLabel = name; b.onclick = () => { sound.wake(); press(); };
  return b;
};
for (const what of kinds) {
  const [name, rows] = PICTURES[what], row = document.createElement('section'), pic = drawn(name, rows);
  row.ariaLabel = pic.title = name;
  row.append(pic);
  const show = () => row.querySelectorAll('.star').forEach((s, i) => { s.ariaPressed = String(i === starred(what)); });
  TAKES[what].forEach((take, i) => {
    const group = document.createElement('span');
    group.className = 'take';
    const play = button(`${name}: ${take.name}`, async () => {
      sound.choose(what, i);
      await sound.loaded;
      hear(what);
      if (what === 'sea') row.querySelectorAll('.take > :first-child').forEach((b, k) => b.classList.toggle('on', k === i));
    }, take.name);
    const star = button(`Best ${name}: ${take.name}`, () => {
      stars[what] = take.name;
      try { localStorage.setItem(KEY, JSON.stringify(stars)); } catch { /* Kept until the page closes. */ }
      sound.choose(what, i); show();
    }, drawn('', FEW.star));
    star.className = 'star';
    const from = document.createElement('small');
    from.textContent = take.from;
    group.append(play, star, from);
    row.append(group);
  });
  show();
  document.querySelector('#sounds')!.append(row);
  sound.choose(what, starred(what));
}

/** A turn in fifteen seconds: what is heard, when, and on which side. */
const TURN: readonly (readonly [at: number, what: Heard, pan: number])[] = [
  [0, 'join', 0], [.7, 'join', 0], [1.5, 'ready', 0], [3, 'eat', -.4], [3.5, 'eat', -.3], [3.95, 'eat', -.2], [4.7, 'dash', -.1], [5.4, 'eat', .2], [5.9, 'eat', .3],
  [6.6, 'warn', -.8], [7.05, 'lunge', -.7], [7.25, 'dash', .3], [7.55, 'miss', -.2], [8.4, 'eat', .5], [8.8, 'eat', .5], [9.3, 'tired', .5], [10, 'warn', .1], [10.45, 'lunge', .2], [10.8, 'jaw', 0], [14, 'dusk', 0],
];
let turn: number[] = [], near = 0;
document.querySelector('#mix')!.append(
  button('Play a turn', async () => {
    turn.forEach(clearTimeout);
    for (const what of kinds) sound.choose(what, starred(what));
    await sound.loaded;
    turn = TURN.map(([at, what, pan]) => setTimeout(() => { hear(what, pan); near = what === 'warn' ? 1 : what === 'miss' || what === 'jaw' ? 0 : near; }, at * 1000));
  }, drawn('', FEW.play)),
);
const copy = button('Copy the choice', async () => {
  const text = kinds.map(what => `${what}: ${TAKES[what][starred(what)]?.name}`).join(', ');
  try { await navigator.clipboard.writeText(text); copy.classList.add('done'); setTimeout(() => copy.classList.remove('done'), 900); } catch { prompt('', text); }
}, 'Copy');
copy.id = 'copy';
document.querySelector('#mix')!.append(copy);
const credits = document.createElement('a');
Object.assign(credits, { href: '/sounds/CREDITS.md', textContent: 'Sources', target: '_blank' });
document.querySelector('#mix')!.append(credits);

document.addEventListener('visibilitychange', () => sound.silence(document.hidden));
requestAnimationFrame(function frame() {
  requestAnimationFrame(frame);
  sound.sea(night(), Math.max(danger(), near));
});
