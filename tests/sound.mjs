import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

export async function testSound(load) {
  const { SCORE, Sound, TAKES, TUNES, biteRate } = await load('sound');
  const names = ['AudioContext', 'localStorage', 'fetch'], real = names.map(n => Object.getOwnPropertyDescriptor(globalThis, n));
  const put = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const store = new Map();
  const everything = s => { s.wake(); s.music('first'); s.sea(.5, .5); s.eat(12, 30, 0); s.gulp(30, 0); s.spit(30, 0); s.dash(30, -1); s.tired(1); s.warn(-.5); s.lunge(0); s.miss(0); s.jaw(); s.dusk(); s.join(); s.ready(); s.tick(.5, false); s.drum(.5); s.bitten(4, 0); s.whizz(1.3, .2, 0); s.whizz(.4, .1, 0); s.burp(3, 0); s.bonk(true, 0); s.bonk(false, 0); s.dazzled(true, 0); s.silence(true); s.silence(false); s.muted = true; s.muted = false; };

  // Every recording is there, is credited, and is on the list. Those the game plays load quickly.
  const home = new URL('../public/sounds/', import.meta.url), credits = readFileSync(new URL('CREDITS.md', home), 'utf8');
  const listed = [...Object.values(TAKES).flat().flatMap(t => t.files), ...Object.values(TUNES), SCORE];
  for (const f of listed) {
    assert.ok(existsSync(new URL(f, home)), `${f} is missing from public/sounds`);
    assert.ok(credits.includes(f), `${f} has no credit`);
  }
  for (const f of readdirSync(home)) assert.ok(f === 'CREDITS.md' || listed.includes(f), `${f} is not used`);
  for (const [what, takes] of Object.entries(TAKES)) assert.ok(takes.length, `nothing to hear for ${what}`);
  const size = Object.values(TAKES).flatMap(t => t[0].files).reduce((n, f) => n + readFileSync(new URL(f, home)).length, 0);
  assert.ok(size < 1.1e6, `the game loads ${Math.round(size / 1024)} KB of sound`);

  try {
    // No audio, no storage and no files, as in Node, and storage that refuses.
    delete globalThis.AudioContext;
    put('localStorage', undefined);
    let fetched = 0;
    put('fetch', async () => { throw new Error('offline'); });
    everything(new Sound());
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
    const shy = new Sound();
    everything(shy);
    shy.muted = true;
    assert.ok(shy.muted, 'cannot be muted where storage is blocked');
    put('localStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); } });

    // Files that are missing, that are no sound, and a browser that throws half-way: silent, not broken.
    for (const reply of [async () => ({ ok: false }), async () => { throw new Error('offline'); }]) {
      put('fetch', reply);
      const c = new Fake('running'), s = new Sound(() => c);
      s.wake(); await s.loaded; everything(s);
      assert.equal(c.sources.length, 0);
    }
    put('fetch', async () => { fetched++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; });
    const odd = new Fake('running');
    odd.decodeAudioData = async () => { throw new Error('not audio'); };
    const s1 = new Sound(() => odd);
    s1.wake(); await s1.loaded; everything(s1);
    const broken = new Fake('running'), s2 = new Sound(() => broken);
    s2.wake(); await s2.loaded;
    broken.createBufferSource = () => { throw new Error('no more'); };
    everything(s2);

    // Waking. Nothing is made before the first press, and a blocked sound plays once it may, if that is soon.
    const made = [];
    put('AudioContext', class extends Fake { constructor() { super('suspended'); made.push(this); } });
    fetched = 0;
    const s = new Sound();
    for (let i = 0; i < 500; i++) s.sea(i / 500, 1 - i / 500);
    s.sea(0, 0); s.join();
    assert.equal(made.length, 0, 'made sound before anyone pressed anything');
    s.wake(); s.wake(); s.wake();
    const [c] = made;
    assert.equal(made.length, 1, 'waking more than once made more than one');
    await s.loaded;
    assert.equal(fetched, new Set(Object.values(TAKES).flatMap(t => t[0].files)).size, 'fetched something twice, or something nobody chose');
    assert.equal(c.shots().length, 0, 'started a sound while blocked');
    c.allow(); await wait(0);
    assert.equal(c.shots().length, 1, 'lost the sound of the very press that woke it');
    c.state = 'suspended'; c.allowed = false;
    s.join(); await wait(450);
    c.allow(); s.wake(); await wait(0);
    assert.equal(c.shots().length, 1, 'played a sound long after its moment');

    // Every sound fades in and out, skips the silence at the start of its file, and stops.
    const next = () => { c.pass(6); s.sea(0, 0); };
    next();
    const plays = { tick: () => s.tick(), drum: () => s.drum(1, false), up: () => s.dusk(true), eat: () => s.eat(12, 30, 0), big: () => s.eat(40, 30, 0), gulp: () => s.gulp(30, 0), spit: () => s.spit(30, 0), dash: () => s.dash(30, -1), tired: () => s.tired(1), warn: () => s.warn(-1), lunge: () => s.lunge(0), miss: () => s.miss(0), jaw: () => s.jaw(), dusk: () => s.dusk(), join: () => s.join(), ready: () => s.ready(), dazzled: () => s.dazzled(false, .5) };
    for (const [name, play] of Object.entries(plays)) {
      const from = c.sources.length;
      play();
      const own = c.sources.slice(from);
      assert.equal(own.length, name === 'big' ? 2 : 1, `${name} is not one recording`);
      for (const o of own) {
        assert.ok(o.stopped > o.started && o.stopped < c.currentTime + 5, `${name} never stops`);
        assert.ok(o.offset > .09 && o.offset < .1, `${name} starts with the silence in its file`);
        const { events } = o.envelope();
        assert.equal(events[0].value, 0, `${name} starts with a click`);
        assert.equal(events.at(-1).value, 0, `${name} ends with a click`);
        assert.ok(events.at(-1).at <= o.stopped, `${name} is cut off before it has faded`);
      }
      if (name === 'warn') assert.ok(own[0].stopped - c.currentTime <= .45, 'the growl runs on into the lunge');
      next();
    }

    // The hunter's refill is two rising notes, with the second just overlapping the first.
    s.recharged(.5);
    const [low, high] = c.sources.slice(-2);
    assert.ok(low.started < high.started && high.started < low.stopped);
    assert.ok(low.playbackRate.value < high.playbackRate.value);
    next();

    // Bites take turns.
    let before = null;
    if (TAKES.eat[0].files.length > 1) for (let i = 0; i < 40; i++) {
      s.eat(8, 30, 0);
      const { buffer } = c.sources.at(-1);
      assert.notEqual(buffer, before, 'the same bite twice running');
      before = buffer; next();
    }

    // Nothing builds up: once the sounds are over, only the sea is still joined to anything.
    const joined = c.joined();
    for (let i = 0; i < 300; i++) { s.eat(9 + i % 30, 22 + i % 30, i % 3 - 1); s.dash(30, 0); s.sea(i % 2, i % 3 / 2); c.pass(.02); }
    assert.ok(c.sources.filter(o => o.stopped < Infinity && o.stopped > c.currentTime + .03).length <= 12, 'too many sounds at once');
    next();
    assert.equal(c.joined(), joined, 'left finished sounds joined up');
    assert.equal(c.sources.filter(o => o.stopped === Infinity).length, 2, 'something but the sea goes on for ever');

    // The sea may be set on every frame.
    s.sea(.3, .3); c.pass(1); s.sea(.3, .3);
    const { settings } = c;
    for (let i = 0; i < 1000; i++) { c.pass(.016); s.sea(.3, .3); }
    assert.equal(c.settings, settings, 'the sea is set again when nothing changed');

    // A miss ends the rush, the jaws end everything.
    s.lunge(0); c.pass(.2);
    const rush = c.sources.at(-1);
    s.miss(0);
    assert.ok(rush.stopped <= c.currentTime + .07, 'the rush goes on after a miss');
    s.dash(30, 0); s.dusk(); c.pass(.1);
    const others = c.shots().filter(o => o.stopped > c.currentTime);
    s.jaw();
    assert.ok(others.length && others.every(o => o.stopped <= c.currentTime + .2), 'something is still heard under the jaws');
    assert.ok(c.sources.at(-1).started > c.currentTime + .25, 'the clack comes before the jaws meet');
    next();

    // Time is up: whatever was heard goes, and the night waits a moment, with everything under.
    s.dash(30, 0); c.pass(.05); s.dusk(true);
    assert.ok(c.sources.at(-2).stopped <= c.currentTime + .11 && c.sources.at(-1).started > c.currentTime + .15, 'the night does not wait as time runs out');
    // A clock goes tick, tock.
    next();
    const clock = [0, 1, 2, 3].map(() => { s.tick(); return c.sources.at(-1).buffer; });
    assert.ok(clock[0] === clock[2] && clock[1] === clock[3] && clock[0] !== clock[1], 'the clock does not take turns');
    next();

    // Another recording can be chosen, also for the sea.
    const [what] = Object.entries(TAKES).find(([k, t]) => k !== 'sea' && t.length > 1) ?? [];
    if (what) {
      const count = c.sources.length;
      s.choose(what, 1); await s.loaded; s.choose(what, 0);
      assert.equal(c.sources.length, count, 'choosing another bite starts the sea again');
    }
    if (TAKES.sea.length > 1) {
      s.choose('sea', 1); await s.loaded;
      assert.equal(c.sources.filter(o => o.stopped === Infinity).length, 2, 'two seas at once');
      s.choose('sea', 0); await s.loaded;
      assert.equal(c.sources.filter(o => o.stopped === Infinity).length, 2, 'the first sea does not come back');
    }
    next();

    // Music: one piece at a time, started once however often it is asked for, and it ends as the turn does.
    const quietly = c.joined(), tunes = () => c.sources.filter(o => o.stopped === Infinity).length - 2, begun = c.sources.length;
    for (let i = 0; i < 9; i++) s.music('first');
    await s.loaded;
    assert.equal(c.sources.length, begun + 1, 'the music started more than once');
    assert.ok(c.sources.at(-1).loop && c.sources.at(-1).offset === 0, 'the music does not go round from its start');
    const first = c.sources.at(-1);
    // It plays on until the next one is there, however long that takes.
    s.music('last');
    assert.equal(first.stopped, Infinity, 'the music stops before there is any other');
    await s.loaded;
    const last = c.sources.at(-1), [rise] = last.to;
    assert.ok(last !== first && tunes() === 1, 'two pieces of music at once');
    assert.ok(first.stopped > c.currentTime + .5 && first.stopped < c.currentTime + 1.5, 'the last piece does not fade away');
    const swell = rise.gain.events, full = swell.at(-1).value, sinks = [...[...[...first.to][0].to][0].to][0].gain.events;
    assert.ok(swell[0].value === 0 && swell.every((e, i) => !i || e.value >= swell[i - 1].value), 'the next piece does not swell up');
    assert.ok(sinks.length === swell.length && swell.every((e, i) => Math.abs(e.at - sinks[i].at) < 1e-9 && Math.abs((e.value / full) ** 2 + sinks[i].value ** 2 - 1) < 1e-6), 'it is not as loud all the way from one piece to the next');
    // Down into the deep and up again is the same piece going on.
    const had = c.sources.length;
    for (const deep of [true, true, false, false, true]) s.music('last', deep);
    assert.equal(c.sources.length, had, 'the music starts again when it comes up');
    const set = c.settings;
    for (let i = 0; i < 100; i++) s.music('last', true);
    assert.equal(c.settings, set, 'the music is set again when nothing changed');
    // In a game it follows what goes on, without starting again: danger brings it out, and each step of time quickens it.
    const heard = () => { const at = p => p.events.at(-1)?.value; return { loud: at(s.near.gain), clear: at(s.far.frequency) }; };
    const pace = () => last.playbackRate.events.at(-1)?.value;
    s.music('last', false, { danger: 0 }); const calm = heard();
    s.music('last', false, { danger: 1 }); const tense = heard();
    assert.ok(tense.loud > calm.loud * 1.1 && tense.clear > calm.clear * 2, 'the music does not mind danger');
    assert.ok(tense.loud < calm.loud * 1.5, 'the music is much louder in danger');
    s.music('last', false, { danger: 0, hurry: 1 }); const [one, pressed] = [pace(), heard()];
    s.music('last', false, { danger: 0, hurry: 2 });
    assert.ok(one > 1.03 && pace() > one * 1.03 && pace() < 1.2 && pressed.loud > calm.loud, 'the music does not mind the time');
    const kept = c.settings;
    for (let i = 0; i < 100; i++) s.music('last', false, { danger: .001 * (i % 2), hurry: 2 });
    assert.equal(c.settings, kept, 'the music is set again for next to nothing');
    s.music('last', false, { danger: NaN });
    s.music('last'); assert.ok(pace() === 1 && heard().loud === 1, 'the music stays as it was after a turn');
    assert.equal(c.sources.length, had, 'the music starts again when it changes its mood');
    // There and back in a hurry.
    for (let i = 0; i < 6; i++) s.music(i % 2 ? 'last' : 'first');
    assert.equal(tunes(), 1, 'changing its mind leaves two pieces playing');
    s.warn(0); s.miss(0); s.jaw();
    assert.equal(tunes(), 1, 'another sound stops the music for good');
    // Nothing takes the music away: it is always loud enough to be heard, whatever happens, and comes back all the way.
    const gates = [s.dip.gain, s.hush.gain, s.near.gain];
    for (const [name, happens] of Object.entries({ warn: () => s.warn(0), jaw: () => s.jaw(), dusk: () => s.dusk(), up: () => s.dusk(true), bitten: () => s.bitten(8, 0), bonk: () => s.bonk(true, 0), point: () => s.point(0), pause: () => { s.pause(true); s.pause(false); } })) {
      next();
      const was = gates.map(g => g.events.length);
      happens();
      gates.forEach((g, i) => {
        const set = g.events.slice(was[i]);
        assert.ok(set.every(e => e.value > (g === s.hush.gain ? .2 : .4)), `${name} silences the music`);
        if (set.length && g !== s.near.gain) assert.equal(set.at(-1).value, 1, `${name} leaves it soft`);
      });
    }
    // A bite: a blow, and a lower note for each fish lost. The music drags, and is back as fast as it was.
    next();
    const blow = c.sources.length, dips = s.dip.gain.events.length, turns = c.sources.findLast(o => o.loop && o.stopped === Infinity && o.playbackRate.events.length >= 0).playbackRate, spins = turns.events.length;
    s.bitten(4, 0);
    const notes = c.sources.slice(blow + 1);
    assert.equal(notes.length, 4, 'not a note for each fish lost');
    assert.ok(notes.every((o, i) => !i || (o.started > notes[i - 1].started && o.playbackRate.value < notes[i - 1].playbackRate.value)), 'the notes do not fall one after the other');
    const dip = s.dip.gain.events.slice(dips), spin = turns.events.slice(spins);
    assert.ok(dip.some(e => e.value < .7) && dip.at(-1).value === 1 && dip.at(-1).at < c.currentTime + 1.2, 'the music does not come back after a bite');
    assert.ok(spin[0].value < .5 && spin.at(-1).value === 1, 'the music does not drag and catch up');
    assert.equal(tunes(), 1, 'a bite stops the music for good');
    next();
    const none = c.sources.length;
    s.bitten(0, 0); assert.equal(c.sources.length, none + 1, 'something is lost by an empty fish');
    next(); s.bitten(50, 0);
    assert.ok(c.sources.filter(o => o.stopped < Infinity && o.stopped > c.currentTime + .03).length <= 12, 'a full fish makes too many sounds at once');
    next();
    s.music(null);
    assert.equal(tunes(), 0, 'the music goes on after a turn');
    next();
    assert.equal(c.joined(), quietly, 'left finished music joined up');

    // The voice shares one room across calls, but the individual clips disconnect.
    const beforeVoice = c.sources.length;
    s.announce('That’s a wall.');
    assert.equal(c.sources.length, beforeVoice + 1, 'missing announcer recording');
    const spoken = c.sources.at(-1);
    const room = c.nodes.find(n => n.normalize === false)?.buffer;
    assert.equal(room?.numberOfChannels, 2);
    const left = room.getChannelData(0), right = room.getChannelData(1);
    assert.ok(room.duration <= .25 && Math.hypot(...left) < .2 && Math.hypot(...right) < .2, 'the announcer echoes');
    assert.ok(left.some((v, i) => v !== right[i]), 'the room should sound wide');
    assert.equal(spoken.playbackRate.value, 1, 'the announcer is slowed down');
    assert.ok(!spoken.loop && spoken.started > c.currentTime, 'speech should follow the impact');
    s.announce('Missing line.');
    assert.equal(c.sources.at(-1), spoken, 'a missing line played another clip');
    next();
    const withRoom = c.joined();
    s.announce('Jackpot!');
    assert.notEqual(c.sources.at(-1), spoken);
    next();
    // He starts on the wrong spot and is cut off in it. The right one is called over nothing.
    s.call('Lagoon of Doom!', true);
    const fooled = c.sources.at(-1);
    c.pass(.1); s.falter();
    assert.ok(fooled.stopped <= c.currentTime + .04, 'he finishes the wrong name');
    s.call('Lights Out!');
    const called = c.sources.at(-1);
    assert.ok(called !== fooled && called.started > c.currentTime, 'he does not call the right one');
    c.pass(.2); s.call('Rock Bottom!');
    assert.ok(called.stopped <= c.currentTime + .04 && c.sources.at(-1) !== called, 'he calls two at once');
    next();
    assert.equal(c.nodes.filter(n => n.normalize === false).length, 1, 'built a second room');
    assert.equal(c.joined(), withRoom, 'left a callout connected');
    assert.equal(spoken.to.size, 0);

    // The score of the film is there once they have joined. It starts where the film is, once, and says where the ear is.
    assert.ok(s.film(0) === null && !s.scored, 'the film has a score before it is loaded');
    s.music('join'); await s.loaded;
    assert.ok(s.scored, 'the score is not there once they have joined');
    assert.ok(Math.abs([...c.sources.at(-1).to][0].gain.events.at(-1).value / full - 1) < .01, 'the menu music is not as loud as a turn');
    s.music(null); next();
    const silent = c.joined(), before_ = c.sources.length, near = (is, want) => is !== null && Math.abs(is - want) < .02;
    assert.ok(near(s.film(.2), .2), 'the score is not where the film is');
    const score = c.sources.at(-1);
    assert.ok(score.offset === .2 && !score.loop, 'the score does not start where the film is');
    for (let i = 1; i <= 10; i++) { c.pass(.02); assert.ok(near(s.film(.2 + i * .02), .2 + i * .02), 'the score loses its place'); }
    assert.equal(c.sources.length, before_ + 1, 'the score started more than once');
    assert.ok(near(s.film(1), 1) && score.stopped < c.currentTime + .1 && c.sources.length === before_ + 2, 'the score does not follow a jump');
    s.jaw();
    const ending = c.sources[before_ + 1].stopped - c.currentTime;
    assert.ok(ending > .5 && ending < 1.5, 'the score does not go as the next music comes');
    assert.equal(s.film(9), null, 'the score goes on after its end');
    s.film(.1); s.muted = true;
    assert.equal(s.film(.1), null, 'the score is heard while muted');
    s.muted = false; await wait(0); s.film(.1); s.film(null); next();
    // Speakers that are late, even by a lot, hear it where the film is, and it isn't started over and over for them.
    c.outputLatency = .7;
    const wireless = c.sources.length;
    for (let i = 0; i <= 25; i++) { assert.ok(near(s.film(.2 + i * .02), .2 + i * .02), 'the score is off on late speakers'); c.pass(.02); }
    assert.ok(c.sources.length === wireless + 1 && Math.abs(c.sources.at(-1).offset - .9) < .001, 'the score does not start ahead for late speakers');
    delete c.outputLatency; s.film(null); next();
    assert.equal(c.joined(), silent, 'left the score joined up');

    // A pause ends what was going on, and the music and the sea play on, deep down.
    s.music('last'); await s.loaded; next();
    s.lunge(0); c.pass(.1);
    const rushing = c.sources.at(-1), loops = () => c.sources.filter(o => o.loop && o.stopped === Infinity).length;
    s.pause(true); s.pause(true); await wait(140);
    assert.ok(c.state === 'running' && loops() === 3, 'a pause is silent');
    assert.ok(rushing.stopped <= c.currentTime + .31 && heard().clear < 1000 && heard().loud > .8, 'a pause does not sound like one');
    s.pause(false);
    assert.ok(heard().clear > 10000 && heard().loud === 1, 'the music stays down after a pause');
    s.music(null); next();

    // A page that nobody sees fades, then stops the clock. Nothing starts meanwhile.
    const from = c.sources.length;
    s.silence(true); s.eat(12, 30, 0); s.wake();
    assert.equal(c.state, 'running', 'cut off instead of fading');
    await wait(140);
    assert.equal(c.state, 'suspended', 'goes on while nobody sees the page');
    assert.equal(c.sources.length, from, 'a sound started while nobody sees the page');
    s.silence(false); await wait(0);
    assert.equal(c.state, 'running', 'stays quiet when the page is back');
    s.silence(true); s.silence(false); await wait(140);
    assert.equal(c.state, 'running', 'a page that is back is stopped later');

    // Muted in the middle of a sound: it fades out, and is gone rather than waiting when the sound comes back.
    s.warn(0); s.dusk(); c.pass(.1);
    const playing = c.shots().filter(o => o.stopped > c.currentTime);
    s.muted = true;
    assert.ok(playing.length && playing.every(o => o.stopped <= c.currentTime + .2), 'half a sound waits for the sound to come back');
    s.warn(0); s.muted = false; s.muted = true; s.muted = false; await wait(140);
    assert.equal(c.state, 'running', 'muting and unmuting quickly leaves it silent');
    assert.ok(c.sources.every(o => o.stopped === Infinity || o.stopped <= c.currentTime + .2), 'something muted was heard later');
    next();
    const since = c.sources.length;

    // Muting is kept, and does not get undone by a pause.
    s.muted = true;
    s.announce('Relax.'); s.eat(12, 30, 0); s.silence(true); s.silence(false); await wait(140);
    assert.equal(c.state, 'suspended', 'heard while muted');
    assert.equal(c.sources.length, since, 'a sound started while muted');
    assert.ok(new Sound().muted, 'forgot that it was muted');
    fetched = 0;
    const count = made.length, quiet = new Sound();
    quiet.wake(); quiet.join();
    assert.equal(made.length + fetched, count, 'made or fetched sound though muted from the start');
    quiet.muted = false;
    assert.equal(made.length, count + 1, 'unmuting does not bring the sound back');
    s.muted = false; await wait(0);
    assert.equal(c.state, 'running');
    assert.ok(!new Sound().muted, 'forgot that it was unmuted');

    // The rings climb in pitch, using one cached note. Muting also covers the reveal.
    next();
    const beforeLap = c.sources.length;
    for (let left = 10; left > 0; left--) { s.chase('hop', -.4, left); c.pass(.18); }
    const lapNotes = c.sources.slice(beforeLap);
    assert.equal(lapNotes.length, 10);
    for (const [i, note] of lapNotes.entries()) {
      assert.equal(note.buffer, lapNotes[0].buffer);
      if (i) assert.ok(note.playbackRate.value > lapNotes[i - 1].playbackRate.value);
    }
    for (const cue of ['off', 'lurk', 'bolt', 'land', 'sink', 'creak', 'bell', 'school', 'roll']) s.chase(cue, .6);
    const lap = c.sources.slice(beforeLap);
    assert.equal(new Set(lap.map(v => v.buffer)).size, 10);
    for (const sound of lap) {
      const samples = sound.buffer.getChannelData(0);
      assert.ok(samples.every(Number.isFinite) && samples.some(v => Math.abs(v) > .1));
      assert.ok(sound.stopped - sound.started < 1);
    }
    s.muted = true;
    const mutedCount = c.sources.length;
    s.chase('land', 0);
    assert.equal(c.sources.length, mutedCount);
    s.muted = false;

    assert.ok(Math.abs(biteRate(22) / biteRate(56) - 1.75) < .03, 'big and small mouths sound too much alike');
  } finally {
    names.forEach((n, i) => { if (real[i]) Object.defineProperty(globalThis, n, real[i]); else delete globalThis[n]; });
  }
  console.log('Sound: every recording is there and credited; silent without audio, waking, stopping, pausing and muting all hold.');
}

/* ------------------------------------------------------------------ just enough of Web Audio */

class Param {
  events = [];
  constructor(home) { this.home = home; this.value = 0; }
  note(value, at) {
    assert.ok(Number.isFinite(value) && Number.isFinite(at) && at >= 0, 'set to something that is not a number');
    this.home.settings++; this.events.push({ value, at });
    return this;
  }
  setValueAtTime(v, at) { return this.note(v, at); }
  linearRampToValueAtTime(v, at) { return this.note(v, at); }
  setTargetAtTime(v, at, over) { assert.ok(over > 0); return this.note(v, at); }
  cancelScheduledValues() { return this; }
}
class Node {
  to = new Set();
  constructor(home) {
    this.home = home; home.nodes.push(this);
    for (const p of ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[p] = new Param(home);
  }
  connect(to) { assert.ok(to instanceof Node); this.to.add(to); return to; }
  disconnect() { this.to.clear(); }
}
class Source extends Node {
  started = NaN; stopped = Infinity; offset = 0;
  start(at = this.home.currentTime, offset = 0) { assert.ok(Number.isNaN(this.started), 'started twice'); this.started = at; this.offset = offset; }
  stop(at = this.home.currentTime) { assert.ok(!Number.isNaN(this.started), 'stopped before it started'); this.stopped = at; }
  envelope() { return [...this.to][0].gain; }
}
class Fake {
  currentTime = 0; sampleRate = 8000; nodes = []; sources = []; settings = 0; waiting = [];
  constructor(state) { this.state = state; this.allowed = state === 'running'; this.destination = new Node(this); }
  createGain() { return new Node(this); }
  createBiquadFilter() { return new Node(this); }
  createConvolver() { return new Node(this); }
  createStereoPanner() { return new Node(this); }
  createDynamicsCompressor() { return new Node(this); }
  createWaveShaper() { return new Node(this); }
  createBufferSource() { const s = new Source(this); this.sources.push(s); return s; }
  createBuffer(ears, length, sampleRate) { const d = Array.from({ length: ears }, () => new Float32Array(length)); return { length, sampleRate, numberOfChannels: ears, duration: length / sampleRate, getChannelData: i => d[i] }; }
  /** A tenth of a second of silence, then a second of sound. */
  async decodeAudioData() { const b = this.createBuffer(1, 8800, 8000); b.getChannelData(0).fill(.5, 800); return b; }
  resume() {
    if (!this.allowed) return new Promise(done => this.waiting.push(done));
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  allow() { this.allowed = true; this.state = 'running'; for (const done of this.waiting.splice(0)) done(); }
  pass(seconds) { this.currentTime += seconds; }
  joined() { return this.nodes.filter(n => n.to.size).length; }
  shots() { return this.sources.filter(o => o.stopped < Infinity); }
}
