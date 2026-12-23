/*
 * Plays sounds of Nibblet (the long-shot project) on its own engine and saves them as mp3s for this game.
 *
 *   node tools/sounds/nibblet.mjs <the long-shot folder> <folder for the mp3s>, then open the page it names.
 *
 * It needs ffmpeg. Only what may be handed out goes in RECIPES: Nibblet's synth voices, and its CC0 recordings. Its sea,
 * shore, wind, frogs and cicadas are from 99Sounds, whose licence forbids that, and this project is public.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [from, to] = process.argv.slice(2).map(p => resolve(p));
if (!from || !to) throw new Error('Say where long-shot is, and where the mp3s go.');
mkdirSync(to, { recursive: true });

/** Runs in the page: what to play, in Nibblet's own words, as [sound, at, options]. `semi` is on Nibblet's scale. */
const page = /* js */ `
import { createSound } from '/src/world/sound.ts';
import { SHEET } from '/src/world/sounds.ts';
import { step } from '/src/world/meter-sounds.ts';

const DAY = 0, NIGHT = -4, RATE = 44100, LEAD = 4;
const at = (id, when, o = {}) => ({ id, when, ...o });
const run = (id, when, gap, steps, o = {}) => steps.map((d, i) => at(id, when + i * gap, { semi: step(d), ...o }));
const chord = (when, steps, o = {}) => run('meterChord', when, 0, steps, o);
const sparkles = (when, over, n, gain) => Array.from({ length: n }, (_, i) => at('meterSparkle', when + over * ((i * .618) % 1), { semi: step(10 + (i * 7) % 5), gain: gain * (.7 + .3 * ((i * .37) % 1)) }));

/** name: [seconds, takes, cues of a take, key, ears] */
const RECIPES = {
  // The caught fish dropping into its card, with its two bubbles.
  'eat-bloop': [.3, 4, k => [at('cardPlop', 0, { semi: step(3 + k % 3), gain: .8 }), at('revealBubble', .1, { semi: step(9 + k % 3), gain: .6 }), at('revealBubble', .17, { semi: step(11 + k % 3), gain: .4 })]],
  // A bubble popped in flight, and its glass note.
  'eat-bubble': [.3, 4, k => [at('bubblePop', 0, { rate: 1 + .06 * k, gain: .9 }), at('meterSparkle', .045, { semi: step(7 + k), gain: .5 }), at('meterSparkle', .085, { semi: step(9 + k), gain: .35 })]],
  // Dr. Gloop talking.
  'eat-glub': [.24, 4, k => [at('gloopVoice', 0, { rate: 1.12 + .08 * (k - 1.5) }), at('gloopVoice', .085, { rate: 1.42 + .08 * (k - 1.5), gain: .55 })]],

  // The squid's jet.
  'dash-jet': [.5, 3, k => [at('flightThump', 0, { rate: 3, gain: .3, stretch: .42 }), at('flightSplash', .01, { rate: 1.35, gain: .8, stretch: .5 }), ...[.95, 1.22, 1.5].map((rate, i) => at('leapPlip', .07 + .085 * i, { rate: rate * (1 + .05 * k), gain: 1 - .2 * i }))]],
  // The rod thrown.
  'dash-cast': [.5, 3, () => [at('castWhoosh', 0, { gain: .8, stretch: .7 }), at('cast', 0, { gain: .7 }), at('flightPunch', .02, { rate: 1.2, gain: .6 })]],
  // A hooked fish leaping out.
  'dash-leap': [.5, 3, () => [at('breach', 0, { rate: 1.18, gain: .5 }), at('flightSplash', 0, { rate: 1.25, gain: .35, stretch: .45 }), at('castWhoosh', .06, { gain: .3, stretch: .5 }), at('leapPlip', .2, { gain: .5 })]],

  // The meter's uh-oh.
  'tired-uhoh': [.3, 1, () => [at('meterWarn', 0, { semi: step(-3), gain: .9 }), at('meterWarn', .1, { semi: step(-4), gain: .8 })]],
  // Dr. Gloop startled.
  'tired-croak': [.22, 1, () => [0, .05, .1].map((w, k) => at('gloopCroak', w, { rate: .74 - k * .03, gain: .75 - k * .15 }))],

  // A heavy fish about to dive: the air swells and it groans. The jaws are open for .45 s.
  'warn-groan': [.45, 1, () => [at('fightGroan', 0, { rate: 2.6, stretch: .16, gain: .8 }), at('fightGroan', 0, { rate: 3.9, stretch: .16, gain: .4 }), at('flightRiser', 0, { rate: .8, gain: 1.8 }), at('revealPulse', 0, { rate: 3, gain: .5 })]],
  // The heartbeat before a rare fish.
  'warn-heart': [.45, 1, () => [...[0, .17, .3].map((w, i) => at('revealPulse', w, { rate: 3 + .4 * i, gain: .5 + .1 * i })), at('revealRiser', 0, { rate: .8, gain: 2 })]],

  // The reef shark's fin slicing through.
  'lunge-fin': [.75, 1, () => [at('flightSplash', 0, { rate: .78, gain: .45, stretch: .7 }), at('castWhoosh', .04, { rate: .72, gain: .38, stretch: 1.1 }), at('leapPlip', .16, { rate: .85, gain: .28 }), at('meterThunk', 0, { rate: 1.6, gain: .12 })]],
  // A heavy fish's surge.
  'lunge-surge': [.75, 1, () => [at('meterThunk', 0, { rate: 1.6, gain: .2 }), at('fightWhip', 0, { rate: .8, gain: .9 }), at('castWhoosh', 0, { rate: .8, gain: .8, stretch: 1.1 }), at('cardFly', 0, { rate: .8, gain: 1.6 })]],

  // The hook spat out: a splash and two notes falling.
  'miss-aww': [.75, 1, () => [at('spit', 0, { gain: 1 }), at('flightSplash', 0, { rate: 1.2, gain: .3, stretch: .5 }), at('meterClose', .1, { semi: step(2), gain: .7 }), at('meterClose', .32, { semi: step(0), gain: .7 })]],
  // A leaping fish back in, and its drops.
  'miss-splash': [.7, 1, () => [at('breach', 0, { rate: .92, gain: .75 }), at('flightSplash', 0, { gain: .45, stretch: .6 }), at('flightThud', 0, { rate: 1.35, gain: .3 }), at('leapPlip', .16, { gain: .5 }), at('leapPlip', .27, { rate: 1.3, gain: .3 })]],

  // The candlejaw's jaw, on the thump and stamp of a rare name.
  'jaw-clack': [.6, 1, () => [at('clack', 0, { gain: 1.5 }), at('clack', .05, { rate: .8, gain: 1 }), at('flightThump', 0, { rate: 1.2, gain: .25 }), at('revealStamp', 0, { rate: 1.1, gain: .45 })]],
  // The line breaking, and its falling notes.
  'jaw-snap': [1, 1, () => [at('fightCrack', 0, { gain: 1 }), at('flightThud', 0, { rate: 2, gain: .2 }), at('castWhoosh', .02, { gain: .7, stretch: .6 }), at('meterClose', .3, { semi: step(3), gain: .8 }), at('meterClose', .53, { semi: step(1), gain: .8 })]],

  // The fish got through the day. A legendary catch coming out of the water, in Nibblet's key for the night.
  'dusk-fanfare': [3.4, 1, () => {
    const steps = [0, 2, 3, 5, 7, 8, 10], held = steps.length * .055 + .04;
    return [at('revealHit', 0, { semi: step(-5), gain: .8 }), ...run('meterNote', 0, .055, steps, { gain: .65 }), ...chord(held, [5, 7, 8, 10], { gain: .45, stretch: 1.6 }), at('perfect', held, { gain: .5 }),
      at('flightChime', held + .02, { semi: step(10), gain: .8 }), at('flightChime', held + .32, { semi: step(15), gain: .45 }), ...sparkles(held + .05, 1, 12, .5)];
  }, NIGHT, 2],
  // The line reaching a new part of the sea.
  'dusk-zone': [3, 1, () => [at('flightChime', 0, { semi: step(6), gain: .9 }), at('meterNote', .13, { semi: step(11), gain: .35 }), ...chord(.02, [1, 3], { gain: .35 }), at('flightThump', 0, { rate: .9, gain: .85 }),
    ...[2, 3, 5, 7].map((d, i) => at('flightChime', .1 + i * .075, { semi: step(6 + d), gain: .5 + .06 * i, stretch: i === 3 ? 1.4 : .7 })), ...chord(.42, [6, 8, 9, 11], { gain: .38, stretch: 1.6 }), at('perfect', .42, { gain: .5 }), ...sparkles(.45, .7, 8, .55)], NIGHT, 2],

  // The catch card popping up.
  'join-pop': [.25, 1, () => [at('cardPop', 0, { semi: step(2), gain: .9 }), at('caught', .02, { gain: .6 })]],
  // The cast meter popping up.
  'join-meter': [.25, 1, () => [at('meterUp', 0, { semi: step(-2) }), at('meterKnock', .03, { gain: .7 })]],
  // Dr. Gloop hopping.
  'join-hop': [.2, 1, () => [at('gloopHop', 0)]],

  // The perfect cast.
  'ready-perfect': [1.5, 1, () => [at('meterNote', 0, { semi: step(3), gain: 1 }), at('meterThunk', 0, { rate: .76, gain: 1 }), at('meterKnock', .045, { gain: .8 }), ...run('meterNote', .08, .06, [5, 7, 8], { gain: .7 }), ...chord(.28, [5, 7, 8], { gain: .45 }), at('perfect', .28, { gain: .5 }), ...sparkles(.3, .55, 8, .55)], DAY, 2],
  // One of the meter's locks, right in the heart of it.
  'ready-lock': [1, 1, () => [at('meterNote', 0, { semi: step(0), gain: .8 }), at('meterNote', .05, { semi: step(5), gain: .55 }), at('meterShimmer', .03, { semi: step(7), gain: .7 }), at('meterThunk', 0, { gain: .7 }), at('meterKnock', .045, { gain: .8 })]],
  // The stake at its highest.
  'ready-stake': [.8, 1, () => [at('stakeUp', 0, { semi: step(3) }), at('stakeMax', .07, { semi: step(5) })]],
};

const Real = window.AudioContext;
async function render(seconds, cues, key, ears) {
  const ids = new Set(cues.map(q => q.id));
  const sounds = Object.fromEntries([...ids].map(id => {
    if (!SHEET.sounds[id]) throw new Error('Nibblet has no ' + id);
    return [id, SHEET.sounds[id]];
  }));
  const files = [...ids].flatMap(id => sounds[id].files);
  if (files.some(f => f.startsWith('ambience/'))) throw new Error('not ours to hand out: ' + files);
  // Nibblet's engine, given a context that renders instead of playing. Its faders need a while to open, hence LEAD.
  let c;
  window.AudioContext = class extends OfflineAudioContext {
    constructor() { super(ears, Math.ceil((LEAD + seconds) * RATE), RATE); c = this; }
    get state() { return 'running'; }
  };
  try {
    const sound = createSound({ master: SHEET.master, buses: { sfx: { db: 0 } }, sounds });
    await sound.start();
    for (const id of ids) if (sound.status(id) !== 'ready') throw new Error(id + ' is ' + sound.status(id));
    for (const { id, when, semi, rate = 1, ...o } of cues) sound.play(id, { ...o, delay: LEAD + when, rate: rate * (semi === undefined ? 1 : 2 ** ((semi + key) / 12)) });
    const out = await c.startRendering();
    return Array.from({ length: ears }, (_, e) => out.getChannelData(e).slice(LEAD * RATE));
  } finally { window.AudioContext = Real; }
}

const say = text => { document.body.append(text, document.createElement('br')); };
try {
  let n = 0;
  for (const [name, recipe] of Object.entries(RECIPES)) {

    const [seconds, takes, cues, key = DAY, ears = 1] = recipe;
    for (let k = 0; k < takes; k++) {
      const parts = await render(seconds, cues(k), key, ears), all = new Float32Array(parts[0].length * ears);
      let peak = 0;
      parts.forEach((d, e) => d.forEach((x, i) => { all[i * ears + e] = x; peak = Math.max(peak, Math.abs(x)); }));
      if (!(peak > .001)) throw new Error(name + ' is silent');
      // As loud as an mp3 holds without clipping; the game evens them out.
      for (let i = 0; i < all.length; i++) all[i] *= .8 / peak;
      const file = 'nibblet-' + name + (takes > 1 ? '-' + (k + 1) : '');
      const r = await fetch('/save?name=' + file + '&ears=' + ears + '&seconds=' + seconds, { method: 'POST', body: all });
      if (!r.ok) throw new Error(file + ': ' + await r.text());
      say(file + ' ' + peak.toFixed(3)); n++;
    }
  }
  say('Done: ' + n + ' files.');
} catch (e) { say('Failed: ' + (e.stack ?? e)); }
`;

const { createServer } = await import(pathToFileURL(join(from, 'node_modules/vite/dist/node/index.js')).href);
const server = await createServer({
  root: from, configFile: false, cacheDir: join(tmpdir(), 'nibblet-sounds'), server: { port: 5199, watch: null, hmr: false },
  plugins: [{
    name: 'nibblet-sounds',
    resolveId: id => id === '/nibblet-sounds.js' ? id : null,
    load: id => id === '/nibblet-sounds.js' ? page : null,
    configureServer(s) {
      s.middlewares.use((req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === '/render') { res.setHeader('content-type', 'text/html'); return void res.end('<!doctype html><title>Nibblet sounds</title><body><script type="module" src="/nibblet-sounds.js"></script>'); }
        if (url.pathname !== '/save' || req.method !== 'POST') return next();
        const name = url.searchParams.get('name') ?? '', ears = Number(url.searchParams.get('ears')), seconds = Number(url.searchParams.get('seconds')), body = [];
        if (!/^nibblet-[a-z0-9-]+$/.test(name)) { res.statusCode = 400; return void res.end('bad name'); }
        req.on('data', d => body.push(d)).on('end', () => {
          const fade = Math.min(.08, seconds * .2);
          const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '44100', '-ac', String(ears), '-i', '-', '-af', `afade=t=out:st=${seconds - fade}:d=${fade}`,
            '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '128k', join(to, `${name}.mp3`)], { input: Buffer.concat(body), maxBuffer: 1e8 });
          res.statusCode = r.status === 0 ? 200 : 500;
          res.end(String(r.error ?? r.stderr));
        });
      });
    },
  }],
});
await server.listen();
console.log('Open http://localhost:5199/render');
