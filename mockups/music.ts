import { Sound } from '../src/sound';

/*
 * Where the music is chosen. Whatever is in mockups/music is listed, all brought to one loudness and looped. Press one to
 * hear it, the bar to jump in it, and Sounds to hear a turn of the game over it.
 */
const FROM: Readonly<Record<string, string>> = {
  'stage-1': 'Juhani Junkala, CC0', 'stage-2': 'Juhani Junkala, CC0', 'boss-fight': 'Juhani Junkala, CC0', 'stage-select': 'Juhani Junkala, CC0',
  'menu-title-6-sporty': 'Juhani Junkala, CC0', 'retro-sports-stage-3': 'Juhani Junkala, CC0', 'level-1': 'Juhani Junkala, CC0', 'title-screen': 'Juhani Junkala, CC0',
  'riverside-ride': 'Matthew Pablo, CC BY 3.0', 'underwater-arena': 'jdee, CC BY 3.0',
  'starfishario': 'iamoneabe, CC0', 'two-left-socks': 'congusbongus, CC0', 'underwater-theme': 'Cleyton Kauffman, CC0',
  'summer-resort': 'Wolfgang_, CC BY 3.0', 'blueberries': 'Viktor Kraus, CC BY 3.0', 'curious-critters': 'Matthew Pablo, CC BY 3.0',
  'childhood-friends': 'Juhani Junkala, CC0. In Nibblet', 'sand-castles': 'Juhani Junkala, CC0. In Nibblet', 'a-place-i-call-home': 'Juhani Junkala, CC0. In Nibblet',
};
const files = import.meta.glob<string>('./music/**/*.{ogg,mp3,wav,flac}', { query: '?url', import: 'default', eager: true });
/** How loud all of them are, as RMS: under the bites and the warning. */
const LEVEL = .05;

const sound = new Sound(), buffers = new Map<string, Promise<{ buffer: AudioBuffer; gain: number }>>();
let ctx: AudioContext | undefined, now: { path: string; source: AudioBufferSourceNode; fader: GainNode; from: number; long: number } | undefined, asked = '';

const load = (c: AudioContext, path: string) => {
  if (!buffers.has(path)) buffers.set(path, (async () => {
    const buffer = await c.decodeAudioData(await (await fetch(files[path])).arrayBuffer()), d = buffer.getChannelData(0);
    let sum = 0;
    for (const x of d) sum += x * x;
    return { buffer, gain: LEVEL / Math.max(1e-4, Math.sqrt(sum / d.length)) };
  })());
  return buffers.get(path)!;
};
const stop = () => { if (!now || !ctx) return; now.fader.gain.setTargetAtTime(0, ctx.currentTime, .05); now.source.stop(ctx.currentTime + .4); now = undefined; };
async function play(path: string, part = 0): Promise<void> {
  const c = ctx ??= new AudioContext();
  asked = path;
  void c.resume();
  const { buffer, gain } = await load(c, path);
  if (asked !== path) return;
  stop();
  const source = c.createBufferSource(), fader = c.createGain();
  source.buffer = buffer; source.loop = true; fader.gain.value = gain;
  source.connect(fader).connect(c.destination);
  source.start(0, part * buffer.duration);
  now = { path, source, fader, from: c.currentTime - part * buffer.duration, long: buffer.duration };
}

const keyOf = (path: string) => path.split('/').pop()!.replace(/\.\w+$/, '');
/** New ones first, then as in FROM. */
const place = (path: string) => Object.keys(FROM).indexOf(keyOf(path));
const rows = Object.keys(files).sort((a, b) => place(a) - place(b)).map(path => {
  const key = keyOf(path), name = key.replace(/[-_]+/g, ' ');
  const row = document.createElement('section'), button = document.createElement('button'), bar = document.createElement('div'), fill = document.createElement('i'), from = document.createElement('small');
  row.className = 'track'; row.ariaLabel = name; bar.className = 'bar';
  button.textContent = name; from.textContent = FROM[key] ?? '';
  button.onclick = () => { if (now?.path === path) { asked = ''; stop(); } else void play(path); };
  bar.onclick = e => { const b = bar.getBoundingClientRect(); void play(path, (e.clientX - b.left) / b.width); };
  bar.append(fill); row.append(button, bar, from);
  document.querySelector('#tracks')!.append(row);
  return { path, button, fill };
});

/** What a turn sounds like, over and over: when, and what. */
const TURN: readonly (readonly [at: number, what: () => void])[] = [
  [.5, () => sound.eat(8, 26, -.3)], [1.2, () => sound.eat(9, 26, -.1)], [1.7, () => sound.eat(12, 28, .1)], [2.6, () => sound.dash(28, .2)], [3.6, () => sound.eat(10, 30, .3)],
  [4.6, () => sound.warn(-.6)], [5.05, () => sound.lunge(-.5)], [5.2, () => sound.dash(30, .2)], [5.6, () => sound.miss(-.2)], [7, () => sound.eat(14, 32, .4)], [7.6, () => sound.tired(.4)],
];
let turn: ReturnType<typeof setTimeout>[] = [];
const over = document.createElement('button');
over.textContent = 'Sounds';
const again = () => { turn = [...TURN.map(([at, what]) => setTimeout(what, at * 1000)), setTimeout(again, 9000)]; };
over.onclick = () => { sound.wake(); const on = over.classList.toggle('on'); over.ariaPressed = String(on); turn.forEach(clearTimeout); if (on) again(); };
document.querySelector('nav')!.append(over);

requestAnimationFrame(function frame() {
  requestAnimationFrame(frame);
  for (const { path, button, fill } of rows) {
    const on = now?.path === path;
    button.classList.toggle('on', on);
    button.ariaPressed = String(on);
    fill.style.width = on ? `${((ctx!.currentTime - now!.from) % now!.long) / now!.long * 100}%` : '0';
  }
});
