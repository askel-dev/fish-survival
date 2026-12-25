/*
 * Tries out announcer voices from ElevenLabs. Everything lands in mockups/voice, which git ignores: nothing here changes the
 * game. The lines come from the tables in src/voice/README.md.
 *
 *   node tools/sounds/announcer.mjs                  three new voices to choose from: voice-1.mp3, voice-2.mp3 ...
 *   node tools/sounds/announcer.mjs 2                voice 2 says every line it has not said yet, into mockups/voice/2
 *   node tools/sounds/announcer.mjs 2 jackpot relax  voice 2 says these again
 *
 * The key is read from ELEVENLABS_API_KEY, or else from the Mac's keychain, where this puts it (it asks for the key):
 *
 *   security add-generic-password -U -a elevenlabs -s elevenlabs -w
 *
 * What the free plan makes may not be sold. Make the lines that ship while on a paid one.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const to = fileURLToPath(new URL('../../mockups/voice/', import.meta.url)), book = `${to}voices.json`;
const VOICE = 'Native English (US). Male, 45-55. Studio quality. Persona: arcade arena announcer. Emotion: grand, smug, amused. '
  + 'A very deep, booming bass with a rich, slightly gravelly chest tone. Slow and theatrical, with crisp consonants, long vowels and '
  + 'punchy endings. He treats the silliest thing as a world championship. Effortlessly cool, never angry, never shouting.';
const EPIC = '[deep, booming, triumphant]', DRY = '[deep, dry, deadpan]';
/** Both of his moods. It has to be 100 to 1000 letters long. */
const AUDITION = `${EPIC} Feeding frenzy! ... ${DRY} That’s... a wall. ... ${EPIC} Jackpot! ... ${DRY} Just missed it. ... `
  + `${DRY} Lunch... is cancelled. ... ${EPIC} Party platter! ... ${DRY} Was that necessary?`;

const key = process.env.ELEVENLABS_API_KEY
  || spawnSync('security', ['find-generic-password', '-s', 'elevenlabs', '-w'], { encoding: 'utf8' }).stdout?.trim();
if (!key) { console.error('No ElevenLabs key yet. The top of this file says where to put it.'); process.exit(1); }

const ask = async (path, body) => {
  const r = await fetch(`https://api.elevenlabs.io/v1/${path}`, { method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`ElevenLabs said ${r.status}: ${await r.text()}`);
  return r;
};

mkdirSync(to, { recursive: true });
const voices = existsSync(book) ? JSON.parse(readFileSync(book, 'utf8')) : [];
const note = () => writeFileSync(book, JSON.stringify(voices, null, 2));
const [n, ...again] = process.argv.slice(2);

if (!n) {
  const { previews } = await (await ask('text-to-voice/design?output_format=mp3_44100_128', { voice_description: VOICE, model_id: 'eleven_ttv_v4', text: AUDITION })).json();
  for (const p of previews) {
    voices.push({ preview: p.generated_voice_id });
    writeFileSync(`${to}voice-${voices.length}.mp3`, Buffer.from(p.audio_base_64, 'base64'));
    console.log(`mockups/voice/voice-${voices.length}.mp3`);
  }
  note();
} else {
  const voice = voices[n - 1];
  if (!voice) throw new Error(`There is no voice ${n}; there are ${voices.length}.`);
  const sheet = readFileSync(new URL('../../src/voice/README.md', import.meta.url), 'utf8');
  const lines = [...sheet.matchAll(/^\| (.+?) \| ([a-z-]+)\.mp3 \|$/gm)].map(([, line, file]) => ({ line, file }));
  const odd = again.filter(a => !lines.some(l => l.file === a));
  if (odd.length) throw new Error(`Not in src/voice/README.md: ${odd.join(', ')}`);
  mkdirSync(`${to}${n}`, { recursive: true });
  const wanted = lines.filter(({ file }) => again.length ? again.includes(file) : !existsSync(`${to}${n}/${file}.mp3`));
  if (!voice.id) {
    voice.id = (await (await ask('text-to-voice', { voice_name: `Fish announcer ${n}`, voice_description: VOICE, generated_voice_id: voice.preview })).json()).voice_id;
    note();
  }
  for (const { line, file } of wanted) {
    const r = await ask(`text-to-speech/${voice.id}?output_format=mp3_44100_128`, { text: `${line.endsWith('!') ? EPIC : DRY} ${line}`, model_id: 'eleven_v4' });
    writeFileSync(`${to}${n}/${file}.mp3`, Buffer.from(await r.arrayBuffer()));
    console.log(`mockups/voice/${n}/${file}.mp3`);
  }
}
