import { Announcer } from './announcer';
import { Backdrop, HERE } from './backdrop';
import { GRIPS, LIGHTS, SLACK, airGrip, chargeGrip } from './dualsense';
import { Balloon } from './balloon-art';
import { Bot } from './bot';
import { bubbles } from './bubbles';
import { Chart, viewOf, type Cue } from './chart';
import { drawHammerhead, hammerheadGlows, lies } from './cast';
import { Dazed, thud } from './dazed';
import { Match, TURN, type DuelEvent, type Ending, type Who } from './duel';
import { Highlights } from './highlights';
import { Film } from './film';
import { Gaze } from './gaze';
import { FINAL, hurryAt } from './countdown';
import { clamp, lerp } from './grid';
import { warmTerrain } from './ground';
import { ink } from './kit';
import { Shards, Tear, laneGlows, ripples, type Lane } from './lane';
import { Lens, glitter } from './lens';
import { envAt } from './light';
import { COLOURS, Lobby, goOn } from './lobby';
import { drawMouthful, drawStars } from './mouthful';
import type { Glow, Painter } from './painter';
import { P } from './palette';
import type { Steering } from './player';
import { pressPrompts } from './prompts';
import { Heart, Sparks, strokes, turning, type Feel } from './rumble';
import { RoundUi, SETS, hourAt, nextDay, type Holder, type Now } from './round';
import { Screen } from './screen';
import { Seats, type Seat, type SeatId } from './seats';
import { Sound, type Tune } from './sound';
import { HOME_SPOT, LEAST, MOST, SPOTS, arenaOf, dealer, type Arena, type Spot } from './spots';
import { KINDS, type Swimmer } from './swimmer';
import { Modes } from './modes';
import { Title } from './title';
import { turnStrength } from './touch';

/*
 * The game for two on one computer: the title, the joining screen, then a match of two turns in one still view of one spot of the sea (spots.ts).
 * The rules are in duel.ts, what the players are shown is in title.ts, lobby.ts and round.ts; this holds them together.
 */

/** The title, and who plays. Then where a match is: the film before it, the island from above, both finding their animal, a turn, the news of how it ended, and of who won. */
type Phase = 'title' | 'modes' | 'lobby' | 'film' | 'chart' | 'meet' | 'play' | 'over' | 'reel' | 'result';
interface Hands extends Holder { readonly seat: SeatId }
/** Seconds the news of a turn stays, by how it ended, and after how many a player may have it go. */
const NEWS = { caught: 2.3, dusk: 2.8, won: SETS + 2.3 } as const, READ = 1.5, CALM = .6;
/** Seconds the night takes, between one turn and the next. */
const NIGHT = 1.5;
/** Seconds before anybody can answer: the jaws are still opening on a first turn, and before a second the players swap. */
const SEEN = .9, SWAP = 2;
/** Seconds after a bite at which nothing shows between the jaws (jaw.ts), and those the animals take to sink out of sight at dusk, and to rise. */
const HIDDEN = .36, SINK = .7;
const NOON = envAt(13), STILL: Steering = { x: 0, y: 0, fast: false };

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>('#sea'), screen = new Screen(canvas), seats = new Seats(), sound = new Sound();
const announcer = new Announcer(line => sound.announce(line));
const lobby = new Lobby($('#lobby'), seats), ui = new RoundUi($('#round')), film = new Film();
const chart = new Chart($('#round'), canvas);
/** Whoever comes back from the game for one has seen the title. */
const seen = location.hash === '#join' || location.hash === '#modes';
const modes = new Modes($('#modes'), seats);
const title = new Title($('#title'), seats), backdrop = new Backdrop(!seen);
/** The orange fish: how round it is shows what is at stake, and how slow it is. */
const balloon = new Balloon(KINDS.orange.length);

let phase: Phase = location.hash === '#join' ? 'lobby' : seen ? 'modes' : 'title', since = 0, t = 0;
let view: Painter, u = 3, corner = { x: 0, y: 0 };
let match: Match | null = null;
/** Where it is played. */
let spot: Spot = HOME_SPOT, arena: Arena = arenaOf(spot, LEAST.w, LEAST.h);
const deal = dealer();
/** In a development build `?spot=light` has every match there. */
const only = import.meta.env.DEV ? SPOTS.find(s => s.id === new URLSearchParams(location.search).get('spot')) : undefined;
/** Who P1 and P2 are, and what they hold. */
let hands: [Hands, Hands];
let bot: Bot | null = null;
/** How many matches these two have begun. */
let begun = 0;
let highlights = new Highlights();
/** How the last turn ended and with how much of it left, until the next one begins. */
let ended: { how: Ending; left: number } | null = null;
/** Time left in the flash when the hunter gets its bubble back. */
const FLASH = .65;
let flash = 0;
/** After a bite that hit: seconds time still crawls, how far the picture still shakes, in art pixels, and how scared the music still is, 0 to 1. */
let crawl = 0, shake = 0, scare = 0;
/** How fast time goes meanwhile, and the seconds that scare lasts. */
const CRAWLS = .12, SCARES = 5;
/** How far the two animals have sunk out of sight, 0 to 1. */
let sunk = 0;
/** Seconds since both have found their animal, and since both were ready on the joining screen. */
let met = 0, off = 0;

const go = (to: Phase): void => { phase = to; since = 0; };
/** Before there is a match. The title and the joining screen are the same reef. */
const ashore = (): boolean => phase === 'title' || phase === 'modes' || phase === 'lobby';
const swimming = (): boolean => phase === 'meet' || phase === 'play';
/** One of the two pressed it, or anybody if neither has anything to press with. */
const either = (what: 'left' | 'right' | 'go' | 'back' | 'north', filter?: (s: Seat) => boolean): boolean => {
  const all = seats.all, theirs = all.filter(s => hands.some(h => h.seat === s.id));
  return (theirs.length ? theirs : all).some(s => (!filter || filter(s)) && seats.pressed(s.id, what));
};
/** How long nobody has pressed go. Somebody still hammering it as a turn ends is dashing, not asking for the next screen. */
let calm = 0;
const asked = (): boolean => either('go') && calm > CALM;

/* ------------------------------------------------------------------ the page */

/** Screen pixels to an art pixel so that `w` by `h` of the reef are in view: a whole number, unless that would leave more than `spare` of the page unused. */
function scaleFor(w: number, h: number, spare = .2): { scale: number; even: boolean } {
  const dpr = devicePixelRatio || 1, most = Math.min(innerWidth * dpr / w, innerHeight * dpr / h) + 1e-6, whole = Math.floor(most);
  return whole / most > 1 - spare ? { scale: whole, even: true } : { scale: most, even: false };
}
/** How far off a wide spot's own scale may be to come out even: any more, and it would be another size in every window. */
const NEARLY = .05;
/** How much of a spot a match is played in, for `arenaOf`: as much as shows, so that the edge of the page is the edge of the water. */
function room({ wide = 1 }: Spot): readonly [w: number, h: number] {
  const dpr = devicePixelRatio || 1, home = scaleFor(LEAST.w, LEAST.h).scale, far = home / wide, whole = Math.min(Math.round(far), Math.floor(scaleFor(LEAST.w * wide, LEAST.h * wide, 0).scale));
  const seen = (wide === 1 || Math.abs(whole / far - 1) > NEARLY ? far : whole) * wide;
  return [clamp(innerWidth * dpr / seen, LEAST.w, MOST.w), clamp(innerHeight * dpr / seen, LEAST.h, MOST.h)];
}
/** Another spot for the next match. */
function choose(): void {
  spot = only ?? deal();
  arena = arenaOf(spot, ...room(spot));
  ui.signs = spot.signs;
  canvas.ariaLabel = `${spot.name} from above, with an orange fish and a hammerhead`;
}
/** All the spots, as large as they would be in this window, and the part of the island they are in. */
const everywhere = (): Arena[] => SPOTS.map(s => arenaOf(s, ...room(s)));
const island = () => viewOf(everywhere(), innerWidth / innerHeight);
/** The title and the joining screen are as coarse as the game for one. A match shows the whole of its arena, whatever becomes of the window. */
function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr), joining = ashore();
  const { scale, even } = joining ? { scale: Math.max(1, Math.round(Math.sqrt(w * h / (440 * 248)))), even: true } : scaleFor(arena.x1 - arena.x0, arena.y1 - arena.y0, spot.wide ? NEARLY : undefined);
  // What doesn't come out even is drawn a little too fine, and made smaller by the browser.
  const fine = Math.ceil(scale), more = fine / scale;
  view = screen.fit(Math.round(w * more), Math.round(h * more), dpr * more, fine);
  canvas.style.imageRendering = even ? '' : 'auto';
  const at = joining ? HERE : { x: spot.at[0], y: spot.at[1] }, x = Math.round(at.x - view.w / 2), y = Math.round(at.y - view.h / 2);
  corner = { x, y };
  u = joining ? scale / dpr : Math.max(2, Math.round(scale) / dpr);
  document.documentElement.style.setProperty('--u', `${u}px`);
  ui.fit({ at: (ax, ay) => [(ax - x) * scale / dpr, (ay - y) * scale / dpr], scale: scale / dpr, u, w: innerWidth, h: innerHeight });
  if (phase === 'chart') {
    // The whole island, one of the canvas's pixels to an art pixel, and made to fit by the browser.
    const box = island(), s = Math.max(innerWidth / box.w, innerHeight / box.h);
    view = screen.fit(box.w, box.h, 1 / s, 1);
    corner = { x: box.x, y: box.y };
    chart.fit(SPOTS, everywhere(), { ...corner, s }, { x, y, s: scale / dpr }, u);
  }
  if (!joining) return;
  backdrop.fit(innerWidth / u, innerHeight / u);
  backdrop.button = title.fit(innerWidth / u, innerHeight / u, u);
}
addEventListener('resize', () => { resize(); film.fit(); });

/* ------------------------------------------------------------------ from one screen to the next */

function chooseMode(): void {
  sound.dash(40, 0);
  seats.still();
  if (phase === 'title') {
    sound.join();
    title.close(calmer.matches);
  } else lobby.close();
  go('modes');
  backdrop.go(true);
  modes.open('couch');
}

function menuBack(): void {
  if (phase === 'lobby' && !lobby.players.length) chooseMode();
  else if (phase === 'modes') {
    sound.dash(40, 0);
    modes.close();
    go('title');
    title.open();
    backdrop.go(false);
  }
}
modes.back.onclick = () => {
  if (phase === 'lobby' && lobby.players.length) lobby.undo();
  else menuBack();
};

function pick(): void {
  const choice = modes.read();
  if (choice === 'solo') {
    // The jaws have shut on this page for good. Asked for again, it would start loading all over.
    turnTo(() => { busy = true; location.assign('one.html'); });
  } else if (choice === 'couch') {
    sound.join();
    seats.still();
    modes.close();
    go('lobby');
    lobby.open();
    backdrop.go(true);
  }
}

let busy = false;
/** The jaws shut on the page, and part again on something else. One thing at a time. */
function turnTo(what: () => void): void {
  if (busy) return;
  busy = true;
  sound.pause(false);
  sound.jaw();
  ui.swallow(() => { busy = false; what(); });
}
/** Both sides are ready. */
function begin(): void {
  const start = lobby.start!, { players } = lobby, all = seats.all;
  const hold = (n: 1 | 2): Hands => {
    const { seat } = players.find(p => p.n === n)!;
    if (seat === 'bot') return { n, seat, kind: 'bot', brand: 'xbox' };
    const { kind, brand } = all.find(s => s.id === seat)!;
    return { n, seat, kind, brand };
  };
  chart.defenders.clear();
  hands = [hold(1), hold(2)];
  choose();
  match = new Match(hands[0].seat === start.fish ? 0 : 1, 31, arena);
  begun++;
  turnTo(() => { lobby.close(); if (film.ready) roll(); else find(); });
}
/** The jaws part on the island from above, and a frame finds the spot of the match. */
function find(): void {
  film.close();
  seats.still();
  go('chart');
  resize();
  sound.chart(true);
  chart.open(SPOTS.indexOf(spot));
  lens.rise(chart.dives, calmer.matches);
}
/** What of the chase is felt, and how hard. */
const HUNTED: Readonly<Record<Exclude<Cue['what'], 'cut' | 'roll'>, readonly [Feel, number]>> = { off: ['dash', .7], hop: ['clock', 1], lurk: ['heart', 1], bolt: ['dash', .8], land: ['ready', 1], sink: ['bump', .7], dive: ['dash', 1] };
/** It goes down there, and what is on the page then is where the first turn opens. */
function seek(dt: number): void {
  if (!busy) {
    if (!chart.diving && since > SEEN && asked()) chart.hurry();
    chart.tick(dt);
    if (!chart.diving) lens.roam(dt, calmer.matches);
  }
  for (const { what, k, pan, left } of chart.cues.splice(0)) {
    if (what === 'roll') { sound.chase('roll', 0, k); continue; }
    if (what === 'cut') { sound.cutLap(); continue; }
    if (what === 'land') {
      if (chart.finish === 'catch') sound.snap(pan);
      if (spot.id === 'wreck') sound.chase('creak', pan);
      if (spot.id === 'light') sound.chase('bell', pan);
      if (spot.id === 'lagoon') sound.chase('school', pan);
      sound.call(spot.call);
    }
    // He falls for it too, until the fish is off again.
    if (what === 'lurk' && chart.decoy) sound.call(chart.decoy.call, true);
    if (what === 'bolt') sound.falter();
    if (what === 'dive') lens.dive(!!spot.sweep, calmer.matches);
    else sound.chase(what, pan, left);
    const [felt, hard] = HUNTED[what];
    for (const h of hands) seats.feel(h.seat, felt, what === 'hop' ? lerp(.3, .8, k) : hard, pan * .8);
  }
  if (chart.over) { sound.chart(false); chart.close(); go('meet'); resize(); open(false); draw(); return; }
  // Who lives there shows only once it is settled where that is.
  if (chart.diving) { match!.duel.drift(dt, STILL, STILL); stir(dt); ui.tick(0, nowOf()); draw(); return; }
  document.documentElement.classList.remove('night');
  view.paint({ ...corner, t, env: envAt(hourAt(TURN)), glows: [], reefFade: .18, sweep: lens.shown(null), under() {}, surface() {}, over() {} });
}
/** The jaws part on the film, which is only for two who have just joined: a rematch goes straight to the island. */
function roll(): void {
  const bill = (who: Who) => ({ n: hands[who].n, colour: COLOURS[hands[who].n], bot: hands[who].kind === 'bot' });
  go('film');
  seats.still();
  seats.settle();
  film.open($('#round'), bill(match!.hunter), bill(match!.fish));
}
/** Anybody can have it go: at once by a way out or a double-tap, or by holding on to what they go with. */
function watch(dt: number): void {
  const holds = seats.all.find(s => seats.steering(s.id).fast);
  const taps = busy ? [] : seats.all.filter(s => seats.pressed(s.id, 'go')).map(s => ({ id: s.id, key: () => goOn(s) }));
  film.tick(dt, at => (busy ? null : sound.film(at)), holds && !busy ? { id: holds.id, key: () => goOn(holds) } : null, taps);
  if (!busy) {
    // Everyone watching feels the cinematic's haptics synced to the score, even when one side is a bot.
    for (const h of hands) {
      if (h.kind === 'bot') continue;
      for (const { what, k, side, heft, lamp } of film.cues) {
        seats.feel(h.seat, what, k, side, heft);
        if (lamp) seats.feel(h.seat, lamp, k);
      }
      if (film.hum) seats.hum(h.seat, ...film.hum);
    }
  }
  if (film.over || seats.paused || either('back')) { seats.still(); turnTo(find); }
}
/** A turn opens, and waits until both have found their animal. */
function open(swapped: boolean): void {
  highlights.turn(swapped);
  announcer.reset();
  go('meet');
  bot = hands.some(h => h.kind === 'bot') ? new Bot() : null;
  met = flash = 0;
  balloon.clear();
  dazed.clear();
  shards.clear();
  seats.settle();
  ui.tick(0, nowOf());
  introduce(swapped);
}
function introduce(swapped: boolean): void {
  const { mark, fish, hunter } = match!;
  feel('fish', 'fish');
  feel('hunter', 'hunter');
  ui.meet(hands[fish], hands[hunter], swapped, mark === null ? null : { n: mark, of: hands[hunter].n });
}
/** The news of a turn has been read: on to the other turn, or to who won. */
function on(): void {
  const m = match!;
  if (m.done) {
    ended!.left = remains();
    const keys = seats.all.filter(s => hands.some(h => h.seat === s.id)).map(goOn);
    if (highlights.open(keys)) { seats.still(); go('reel'); }
    else results();
    return;
  }
  // The other turn is there already, unless somebody was in a hurry.
  if (m.duel.over) m.next();
  ui.carry(m.mark!, hands[m.hunter].n);
  open(true);
}
function results(): void {
  const m = match!;
  go('result');
  if (typeof m.winner === 'number') chart.defenders.set(spot.id, ink(COLOURS[hands[m.winner].n]));
  ui.result(m.counts, m.wins, hands, m.run);
}
const again = (): void => turnTo(() => { ended = null; ui.clear(); choose(); match!.next(arena); begun++; find(); });
const back = (): void => turnTo(() => {
  if (paused) pause(false);
  highlights = new Highlights();
  match = null; bot = null; missing = null; ended = null;
  ui.clear();
  seats.clear();
  go('lobby');
  resize();
  lobby.open();
});
function mute(): void { sound.muted = !sound.muted; ui.speaker(sound.muted); }
/** Another strength, which whoever holds a controller feels at once: a bite, and the wall under the trigger until the match goes on. */
function stronger(): void {
  turnStrength();
  ui.felt();
  tries = true;
  for (const h of hands) seats.feel(h.seat, 'eat');
}
let tries = false;
ui.onpick = what => (what === 'sound' ? mute() : what === 'feel' ? stronger() : what === 'back' ? back() : pause(false));

/* ------------------------------------------------------------------ waiting */

let paused = false;
/** Whose controller went away, until they pick up something else, and what they were last offered. */
let missing: Who | null = null, offered = '';
/** The page was left while there was nothing to pause. */
let away = false;

function pause(on: boolean): void {
  paused = on; tries = false;
  if (on) announcer.clear();
  sound.pause(on);
  if (!on) { ui.resume(); seats.settle(); return; }
  match!.duel.cancelAim();
  bot?.release();
  seats.still();
  const lost = missing === null ? undefined : hands[missing];
  ui.pause({ fish: hands[match!.fish], hunter: hands[match!.hunter] }, lost, lost && free());
}
/** What a player who has lost their controls could pick up instead. */
const free = (): Hands[] => seats.all.filter(s => s.id !== hands[missing === 0 ? 1 : 0].seat).map(({ id, kind, brand }) => ({ n: hands[missing!].n, seat: id, kind, brand }));
/** Whether the match waits: somebody paused it, or has nothing to steer with. */
function waits(): boolean {
  if (busy || !swimming()) return paused;
  if (missing === null) {
    const here = seats.all, gone = hands.findIndex(h => h.kind !== 'bot' && !here.some(s => s.id === h.seat));
    if (gone < 0) {
      if (away) { away = false; pause(true); }
      else if (seats.paused) pause(!paused);
      else if (paused) {
        if (either('back', s => s.kind === 'pad')) pause(false);
        else if (either('back', s => s.kind !== 'pad')) back();
        else if (either('north')) stronger();
        else if (either('left')) ui.movePause(-1);
        else if (either('right')) ui.movePause(1);
        else if (either('go')) ui.choosePause();
      }
      if (tries) for (const h of hands) seats.resist(h.seat, GRIPS.ready);
      return paused;
    }
    missing = gone as Who; offered = '';
  }
  const others = free(), taken = others.find(h => seats.pressed(h.seat, 'go') || seats.pressed(h.seat, 'start'));
  if (taken) {
    hands[missing] = taken;
    lobby.reseat(taken.n, taken.seat);
    missing = null;
    pause(false);
    // While they are finding their animals, they are shown the new keys.
    if (phase === 'meet') introduce(false);
    return false;
  }
  const now = others.map(h => h.seat).join();
  if (now !== offered) { offered = now; pause(true); }
  return true;
}
const leave = (): void => { if (swimming() && !busy) { if (!paused) pause(true); } else away = true; };
addEventListener('blur', leave);
addEventListener('focus', () => { away = false; });
// A browser may keep this page as it was left for the game for one, and show it again.
addEventListener('pageshow', e => {
  if (!e.persisted) return;
  busy = false;
  sound.wake();
  if (phase === 'modes') { seats.clear(); modes.open('solo'); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leave();
  sound.silence(document.hidden);
});

/* ------------------------------------------------------------------ a match */

/** Seconds of light left in a turn that is over. One that is won takes the sun down with it. */
const remains = (): number => { const { how, left } = ended!; return how !== 'won' ? left : calmer.matches ? 0 : left * (1 - clamp(since / SETS) ** 2); };
function nowOf(): Now {
  const { fish, hunter, sighted, left, eaten, loose } = match!.duel;
  const body = (s: Swimmer) => ({ x: s.x, y: s.y, heading: s.heading, length: s === fish ? balloon.long : s.length, half: s === fish ? balloon.half : undefined, lost: s.whizzing || !!s.wall, air: s.bubbles * s.kind.bubbles, most: s.kind.bubbles });
  const aiming = hunter.stage === 'aim' ? hands[match!.hunter] : undefined;
  return { fish: body(fish), hunter: body(hunter), aiming, pull: aiming && seats.pull(aiming.seat), sighted, jaws: hunter.wall ? 0 : hunter.jaws, left: !ended ? left : phase === 'meet' ? lerp(ended.left, TURN, clamp(since / NIGHT)) : remains(), eaten, loose };
}
/** The hour it looks like. Between two turns a night goes by. */
const hour = (): number => (!ended ? hourAt(match!.duel.left) : phase === 'meet' ? nextDay(hourAt(ended.left), clamp(since / NIGHT)) : hourAt(remains()));

function tell(e: DuelEvent): void {
  const { duel, fish } = match!;
  if (phase === 'play') highlights.mark(e, duel.fish, duel.hunter, { ...corner, w: view.w, h: view.h });
  if (e.kind === 'dusk' || e.kind === 'caught' || e.kind === 'won') {
    ended = { how: e.kind, left: duel.left };
    if (e.kind === 'caught') sound.jaw(); else sound.dusk(e.kind === 'dusk');
    if (e.kind === 'caught') bite(); else { feel('fish', e.kind); feel('hunter', 'dusk'); }
    ui.end(e.kind, hands[fish].n, duel.eaten);
    announcer.clear();
    go('over');
    return;
  }
  if (!duel.over && duel.left > FINAL + 1.65) {
    const kind = e.kind === 'eat' ? announcer.meal(e.size, duel.fish.length)
      : e.kind === 'spilt' && e.out.length >= 2 ? 'spill'
      : e.kind === 'miss' || e.kind === 'bonk' || e.kind === 'gulp' ? e.kind : undefined;
    if (kind && 'x' in e) announcer.react(kind, e, { ...corner, w: view.w, h: view.h });
  }
  if (e.kind === 'bitten') {
    // The sea goes on: the jaws clap to, and its belly bursts out of them.
    const lost = duel.events.find(o => o.kind === 'spilt')?.out.length ?? 0, hard = clamp(lost / 5);
    bite(lerp(.6, 1, hard));
    crawl = lerp(.06, .2, hard); shake = lerp(2, 7, hard); scare = lerp(.4, 1, hard);
    const side = clamp((e.x - spot.at[0]) / ((arena.x1 - arena.x0) / 2), -1, 1), puffs = 8 + 2 * Math.min(lost, 8);
    sound.eat(duel.hunter.length, duel.hunter.length, side);
    sound.bitten(lost, side);
    if (duel.fish.flight) { sound.whizz(duel.fish.flight.lasts, crawl * (1 - CRAWLS), side); feel('fish', 'whizz', lerp(.45, 1, clamp(lost / 10))); }
    for (let i = 0; i < puffs; i++) { const a = i / puffs * Math.PI * 2, r = i % 2 ? 9 + 9 * hard : 9; foam.push({ x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r, age: -.25 * (i % 2) * hard, turn: i * 2.4 }); }
    ui.bitten(e.x, e.y, lost);
    return;
  }
  if (e.kind === 'bonk') {
    dazed.hit(duel.hunter.wall!);
    crawl = .16; shake = 9;
    // It has the last laugh.
    balloon.glad(1.1); balloon.missed();
    feel('hunter', 'bonk'); feel('fish', 'haha');
    sound.bonk(e.glass, clamp((e.x - spot.at[0]) / ((arena.x1 - arena.x0) / 2), -1, 1));
    return;
  }
  if (e.kind === 'spilt') { ui.spilt(e.out, duel.eaten); return; }
  if (e.kind === 'settled') { ui.settled(e.x, e.y); balloon.burp(duel.fish, e.n, calmer.matches); sound.burp(e.n, clamp((e.x - spot.at[0]) / ((arena.x1 - arena.x0) / 2), -1, 1)); return; }
  if (e.kind === 'bump') { feel(e.who, 'bump', e.k, e.side); return; }
  if (e.kind === 'scrape') { feel(e.who, 'scrape', 1, e.side); return; }
  const pan = clamp((e.x - spot.at[0]) / ((arena.x1 - arena.x0) / 2), -1, 1);
  if (e.kind === 'air') {
    feel(e.who, 'air');
    if (e.who === 'hunter') { flash = FLASH; sound.recharged(pan); }
    return;
  }
  if (e.kind === 'gold') { ui.gold(e.x, e.y); return; }
  // It crunches as it is caught, and is felt and counted once it is down.
  if (e.kind === 'mouthful') { sound.eat(e.size, duel.fish.length, pan); feel('fish', 'eat', 1, ahead(duel.fish), 1); return; }
  if (e.kind === 'gulp') { balloon.fed(); sound.gulp(duel.fish.length, pan); feel('fish', 'meal', 1, ahead(duel.fish)); ui.eat(e.x, e.y, duel.eaten, e.n); return; }
  if (e.kind === 'dazzled') { gaze.shake(); shards.add(duel.hunter, duel.fish.length, e.broke ? aimed : null); feel('hunter', 'dazzled', e.broke ? 1 : .55); sound.dazzled(e.broke, pan); return; }
  if (e.kind === 'twitch') { feel('hunter', 'tired'); sound.tired(pan); return; }
  if (e.kind === 'spit') { sound.spit(duel.fish.length, pan); return; }
  if (e.kind === 'snap') { feel('hunter', 'strike'); sound.eat(duel.fish.length, duel.hunter.length, pan); return; }
  if (e.kind === 'dash') ui.used('fish', true);
  // The jaws do what their picture shows only if they were let go of with the fish in the way.
  if (e.kind === 'warn') ui.used('hunter', duel.sighted);
  // The fuller the fish, the heavier each one goes down, and the slower it swims.
  if (e.kind === 'eat') balloon.fed();
  if (e.kind === 'miss') balloon.missed();
  if (e.kind === 'eat') feel('fish', 'eat', clamp(e.size / 14, .5, 1), ahead(duel.fish), clamp(.6 * e.size / duel.fish.length + .5 * duel.fish.full));
  else if (e.kind === 'dash') feel(e.who, 'dash', 1, -ahead(duel[e.who]));
  else if (e.kind === 'tired') feel(e.who, 'tired');
  else feel('hunter', e.kind === 'warn' ? 'strike' : e.kind);
  if (e.kind === 'eat') { ui.eat(e.x, e.y, duel.eaten); sound.eat(e.size, duel.fish.length, pan); }
  else if (e.kind === 'dash') sound.dash(duel[e.who].length, pan);
  else if (e.kind === 'tired') { ui.tired(e.who); sound.tired(pan); }
  else sound[e.kind](pan);
}

const feel = (side: 'fish' | 'hunter', what: Feel, k = 1, way = 0, heft = .5): void => seats.feel(hands[match![side]].seat, what, k, way, heft);
/** On which side its mouth is: what it eats is felt there, and the kick of its tail on the other. */
const ahead = (s: Swimmer): number => .6 * Math.cos(s.heading);
/** One beat of the last seconds. Both hear it, and both feel it. */
ui.onbeat = ({ k, whole }) => {
  sound.tick(k, whole); sound.drum(k, whole);
  for (const side of ['fish', 'hunter'] as const) feel(side, 'clock', whole ? lerp(.6, 1, k) : .45);
};
/** The board between two matches: P1 is heard on the left and P2 on the right, and each feels what the other does to them. */
ui.oncue = cue => {
  const at = (who: Who) => (who ? .7 : -.7), them = (who: Who) => hands[who ? 0 : 1].seat;
  if (cue.kind === 'count') sound.counted(cue.k, at(cue.who));
  else if (cue.kind === 'point') { sound.point(at(cue.who)); seats.feel(hands[cue.who].seat, 'won'); seats.feel(them(cue.who), 'bump'); }
  else if (cue.kind === 'doused') sound.doused(at(cue.who));
  else if (cue.kind === 'crown') { if (cue.who === null) sound.knock(.6, 0); else { sound.ready(); seats.feel(hands[cue.who].seat, 'ready'); } }
  else if (cue.kind === 'shove') { sound.knock(cue.hard, at(cue.who ? 0 : 1)); seats.feel(them(cue.who), 'bump', lerp(.4, 1, cue.hard), cue.who ? .8 : -.8); seats.feel(hands[cue.who].seat, 'join'); }
  else if (cue.kind === 'clash') { sound.clash(); for (const h of hands) seats.feel(h.seat, 'bump'); }
  else if (cue.kind === 'hop') { sound.hop(at(cue.who)); seats.feel(hands[cue.who].seat, 'join', .6); }
  else if (cue.kind === 'vote') { if (cue.on) sound.join(); else sound.tired(at(cue.who)); seats.feel(hands[cue.who].seat, 'join'); }
  else if (cue.kind === 'nag') { sound.tick(.6, false); seats.feel(hands[cue.who].seat, 'clock', .6); }
  else if (cue.kind === 'say') announcer.tease(cue.what, ui.stage);
};
/** The more it shakes out, the harder: `k`, up to 1. */
const bite = (k = 1): void => { feel('hunter', 'bite', k); feel('fish', 'bitten', k); };
const heart = new Heart(), sparks = new Sparks();
/** What goes on in the water about each of them. The fish feels the hammerhead on the side it is; the hammerhead what is in front of its jaws. */
function sense(dt: number): void {
  const { duel, fish, hunter } = match!, { fish: f, hunter: h, drawn } = duel, prey = hands[fish].seat, jaws = hands[hunter].seat;
  const d = Math.hypot(f.x - h.x, f.y - h.y), way = clamp((h.x - f.x) / 90, -1, 1) * .8, near = clamp(1 - d / 85), pulled = h.bursting || drawn > .02;
  if (h.bursting) seats.hum(prey, { low: .9 * near, grain: near }, way);
  else if (pulled) seats.hum(prey, { low: .3 + .6 * drawn, grain: .3 + .7 * drawn }, way);
  // It goes on beating meanwhile, unfelt, so it is racing when the fish gets away.
  heart.tick(dt, h.wall ? 0 : Math.max(drawn, clamp(1 - d / 170)), k => { if (!pulled) feel('fish', 'heart', k, way); });
  seats.dread(prey, heart.fear, pulled);
  seats.hum(prey, ...turning(f));
  seats.hum(prey, ...strokes(f, heart.fear));
  const sighted = h.stage === 'aim' && duel.sighted;
  sparks.tick(dt, sighted ? clamp(1 - d / 150) : null, k => feel('hunter', 'spark', k, -way));
  seats.resist(prey, airGrip(f.bubbles * f.kind.bubbles, f.kind.bubbles));
  seats.resist(jaws, h.stage === 'aim' ? GRIPS.ready : h.stage === 'warn' ? chargeGrip(h.opened / h.kind.warns) : h.stage === 'burst' ? GRIPS.ride : h.stage === 'spent' || h.wall ? SLACK : h.ready ? GRIPS.ready : GRIPS.empty);
}
function swim(dt: number): void {
  const m = match!, mine: [Steering, Steering] = [seats.steering(hands[0].seat), seats.steering(hands[1].seat)];
  if (phase === 'play') {
    const aiming = m.duel.hunter.stage === 'aim', attack = seats.hunt(hands[m.hunter].seat, aiming, m.duel.hunter.stage === 'swim' && m.duel.hunter.ready);
    mine[m.hunter] = attack;
    // Cancel even a buffered press before processing the release.
    if (attack.cancel) {
      m.duel.cancelAim();
      if (aiming) ui.cancelled();
    }
    // A bite that hits all but stops the sea, so that both see what it did. It goes on ticking, so no press is lost.
    const slow = Math.min(crawl, dt);
    crawl -= slow;
    for (let rest = dt - slow * (1 - CRAWLS); rest > 1e-9 && phase === 'play'; rest -= 1 / 60) {
      const step = Math.min(rest, 1 / 60);
      if (bot) {
        const side = hands[m.hunter].kind === 'bot' ? 'hunter' : 'fish';
        const input = bot.steer(step, m.duel, side);
        if (input.cancel) m.duel.cancelAim();
        mine[m[side]] = input;
      }
      announcer.tick(step);
      m.tick(step, mine);
      m.duel.events.forEach(tell);
      stir(step);
    }
    if (phase === 'play') sense(dt);
    return;
  }
  // Both may move about a little, which is how they find out who they are.
  const free = phase === 'meet' && since > (ended ? SWAP : SEEN), how = { fish: free ? mine[m.fish] : STILL, hunter: free ? mine[m.hunter] : STILL };
  m.duel.drift(dt, how.fish, how.hunter);
  stir(dt);
  const leaving = phase === 'over' && ended!.how === 'dusk' && !m.done && m.duel.over;
  sunk = clamp(sunk + (leaving && since > 1 ? dt : -dt) / SINK);
  if (free) m.duel.events.forEach(tell);
  if (phase === 'meet') {
    // By steering only: what their button does they are shown until they have used it in the turn.
    for (const side of ['fish', 'hunter'] as const) if (how[side].x || how[side].y) ui.answered(side);
    if (!ui.allMet || (met += dt) < .4) return;
    ui.go();
    heart.rest();
    crawl = shake = scare = 0;
    go('play');
    ended = null;
  } else if (phase === 'over') {
    // They go back to their places while nobody sees it: behind the jaws, or down in the dark.
    if (!m.done && m.duel.over && (ended!.how === 'caught' ? since > HIDDEN : sunk === 1)) m.next();
    if (since > NEWS[ended!.how] || (since > READ && asked())) on();
  } else if (!busy) {
    for (const { n, seat, kind } of hands) if (kind !== 'bot') { const { x, y } = seats.steering(seat); ui.push(n, x, y); }
    // Read both before acting, in case they swap choices on the same frame.
    if (ui.voting) for (const { n, seat, kind } of hands) {
      if (kind === 'bot') continue;
      if (seats.pressed(seat, 'back')) ui.vote(n, 'back');
      else if (seats.pressed(seat, 'go')) ui.vote(n, 'again');
    } else if (asked()) ui.hurry();
    if (ui.decided === 'again') again();
    else if (ui.decided === 'back') back();
  }
}

/* ------------------------------------------------------------------ the picture */

const calmer = matchMedia('(prefers-reduced-motion: reduce)');
/** The white water a lunge leaves, and foam thrown up behind a dash. */
const tear = new Tear();
/** The outline the hammerhead last aimed along, and what is left of those that the light broke. */
let aimed: Lane | null = null;
const shards = new Shards();
/** What a lunge into a wall does to whoever made it, and to the wall. */
const dazed = new Dazed();
const gaze = new Gaze();
/** The light that goes round the lighthouse. */
const lens = new Lens();
let foam: { x: number; y: number; age: number; turn: number }[] = [];
function stir(dt: number): void {
  flash = Math.max(0, flash - dt);
  for (const f of foam) f.age += dt / .45;
  foam = foam.filter(f => f.age < 1);
  const { fish: s, hunter, meals, gold, mouth, sighted, shoals } = match!.duel, lunges = hunter.stage === 'aim' || hunter.stage === 'warn' || hunter.bursting;
  match!.duel.tame = calmer.matches;
  // Its eyes are on what it is about to eat, or has in its jaws, until the hammerhead comes near. In the outline it is terrified.
  const { x, y, heading } = s.snout, food = mouth ? { x: x + Math.cos(heading) * s.length, y: y + Math.sin(heading) * s.length } : shoals.ahead(s);
  balloon.tick(dt, s, meals, gold, calmer.matches, { food, threat: hunter, fear: hunter.wall ? 0 : sighted ? 1 : .5 * threat() + (lunges ? .3 : 0), lunge: hunter.stage === 'warn' || hunter.bursting, full: !!mouth });
  tear.tick(dt, hunter.bursting ? hunter : undefined);
  dazed.tick(dt);
  lens.tick(dt);
  shards.tick(dt);
  aimed = match!.duel.lane;
  // A bite is no miss: they go after what it lets go of.
  gaze.tick(dt, { x: hunter.x, y: hunter.y, h: hunter.heading }, s, match!.duel.blind ? 'dazzled' : lunges ? 'set' : hunter.stage === 'spent' && !s.whizzing ? 'missed' : 'calm', hunter.jaws);
  if (s.bursting) foam.push({ x: s.x - Math.cos(s.heading) * s.length * .38, y: s.y - Math.sin(s.heading) * s.length * .38, age: 0, turn: foam.length * 2.4 });
}
function draw(): void {
  const { duel } = match!, { fish: f, hunter: h, shoals, mouth } = duel, env = envAt(hour()), glows: Glow[] = [], sweep = lens.shown(duel.beam);
  document.documentElement.classList.toggle('night', env.night > .5);
  const charge = h.ready && !duel.blind && phase === 'play' ? .35 + (calmer.matches ? 0 : .65 * flash / FLASH) : 0;
  const shark = { x: h.x, y: h.y, h: h.heading + (calmer.matches ? 0 : gaze.wag), ...lies(h), deep: Math.round(lerp(Math.min(9, h.deep), 120, sunk)), charge };
  const { lane } = duel;
  if (env.night > .3) {
    shoals.glows(glows, t);
    hammerheadGlows(glows, shark);
    if (lane) laneGlows(glows, lane);
  }
  const jolt = calmer.matches ? 0 : shake;
  view.paint({
    x: corner.x + Math.round(Math.sin(t * 71) * jolt), y: corner.y + Math.round(Math.cos(t * 83) * jolt * .7), t, env, glows, reefFade: .18, sweep,
    under(v) {
      ui.under({ under: (x, y, c, deep) => v.under(x, y, c, deep), over() {} });
      shoals.draw(v, 0, duel.gold);
      bubbles(v, t, false);
      if (sunk < 1) {
        dazed.left(v, calmer.matches);
        if (h.wall && !sunk) dazed.draw(v, h, t, env.night, calmer.matches);
        else { drawHammerhead(v, shark); gaze.draw(v, shark, calmer.matches); }
        if (mouth && !sunk) drawMouthful(v, f.snout, mouth.fish, mouth.left);
        if (duel.over !== 'caught') balloon.draw(v, f, Math.round(lerp(5, 90, sunk)), calmer.matches);
      }
    },
    surface(v) {
      bubbles(v, t, true);
      if (sweep && !sunk) glitter(v, shoals.schools, sweep.a, p => p.above.len < f.length, t, calmer.matches);
      if (lane) ripples(v, lane, calmer.matches);
      if (lane?.wall) thud(v, lane.wall);
      shards.draw(v, calmer.matches);
      tear.draw(v);
      if (!sunk) balloon.surface(v, calmer.matches);
      // Wherever it is, until it is down: in the jaws too, so the hammerhead sees who has it.
      const { snout } = f, shines = mouth ? { x: snout.x + Math.cos(f.heading) * f.length * .6, y: snout.y + Math.sin(f.heading) * f.length * .6 } : duel.gold && shoals.has(duel.gold) ? duel.gold : null;
      if (shines && !sunk) drawStars(v, shines.x, shines.y, t, calmer.matches);
      for (const { x, y, age, turn } of foam) if (age >= 0) for (let i = 0; i < 3; i++) {
        const a = turn + i * 2.1, r = 8 * Math.sqrt(age);
        if (age < .6 + .2 * i) v.foam(x + Math.cos(a) * r, y + Math.sin(a) * r * .8 - age * 4, P.foam[age < .4 ? 1 : 2]);
      }
    },
    over(v) {
      if (!sunk) { gaze.glare(v, shark, calmer.matches); dazed.face(v, h); dazed.stars(v, h, t, calmer.matches); }
      ui.over({ under() {}, over: (x, y, c) => v.foam(x, y, c) });
      // Its jaws open over its head.
      if (h.jaws > .02 && !h.wall && !sunk) gaze.draw(v, shark, calmer.matches, true);
    },
  });
}

/* ------------------------------------------------------------------ the loop */

/** The first turns of matches take these in turn. */
const OPENERS: readonly Tune[] = ['first', 'second', 'third'];
const opener = (): Tune => OPENERS[(begun - 1) % OPENERS.length];
/** The turn that decides has music of its own, and so has the film, unless that is still on its way. */
const tune = (): Tune | null => (phase === 'film' ? (sound.scored ? null : 'join') : ashore() ? 'join' : phase === 'result' ? 'result' : match!.turn === 2 ? 'last' : opener());

let making = false;
function join(dt: number): void {
  document.documentElement.classList.remove('night');
  // With somebody in, back is theirs.
  if (!busy) {
    if (phase === 'title') { if (title.pressed) chooseMode(); }
    else if (title.left) menuBack();
    else if (phase === 'modes') pick();
  }
  if (phase === 'modes' && !calmer.matches) modes.tick(dt);
  lobby.tick(dt);
  modes.back.hidden = busy || phase === 'title' || !!lobby.start;
  modes.back.classList.toggle('undo', lobby.players.length > 0);
  if (!modes.back.hidden) modes.back.ariaLabel = phase === 'modes' ? 'Back to title' : lobby.players.length ? 'Undo last player’s choice' : 'Back to mode selection';
  if (phase === 'lobby' && !lobby.players.length) modes.controls();
  for (const { what } of lobby.events) {
    if (what === 'join') sound.join(); else if (what === 'ready') sound.ready();
  }
  // Their animals surge ahead first.
  if (!lobby.start) off = 0; else if (off < .45 && (off += dt) >= .45) begin();
  sound.sea(0, 0);
  backdrop.tick(dt, phase === 'modes' ? [] : lobby.stands, u, false, calmer.matches);
  for (const { what, pan } of backdrop.cues.splice(0)) {
    if (what === 'bonk') sound.bonk(true, pan); else if (what === 'dash') sound.dash(40, pan); else if (what === 'gulp') sound.gulp(90, pan); else if (what === 'bop') { title.bop(); sound.tick(); }
    else if (what === 'bite' || what === 'snap') sound.eat(what === 'bite' ? 90 : 60, 90, pan);
  }
  backdrop.draw(view, NOON);
  title.asks(backdrop.asks);
  // The whole island is made ready meanwhile, and the film before it. That begins before anything moves, and goes on once the name has landed.
  if (making && !backdrop.settled) return;
  making = true;
  film.prepare();
  const { x, y, w, h } = island();
  warmTerrain(x, y, w, h);
}
/** How near the hammerhead is to the fish, 0 to 1, for all that is heard. */
const threat = (): number => { const { fish: f, hunter: h } = match!.duel; return h.wall ? 0 : clamp(1 - Math.hypot(f.x - h.x, f.y - h.y) / 170); };
function frame(dt: number): void {
  t += dt;
  shake = Math.max(0, shake - dt * 16); scare = Math.max(0, scare - dt / SCARES);
  // Before and after a turn it plays on deep down, and comes up as the turn begins.
  sound.music(phase === 'reel' && highlights.credits ? null : tune(), phase === 'chart' || phase === 'meet' || phase === 'over', phase === 'play' ? { danger: Math.max(threat(), scare), hurry: hurryAt(match!.duel.left) } : undefined);
  if (ashore()) { join(dt); return; }
  if (phase === 'film') { sound.soon(opener()); watch(dt); return; }
  if (phase === 'chart') { since += dt; seek(dt); calm = either('go') ? 0 : calm + dt; return; }
  if (phase === 'reel') {
    since += dt;
    if (either('go') || either('back') || seats.paused || highlights.tick(since, sound, calmer.matches)) {
      highlights.close();
      calm = 0;
      results();
      draw();
    }
    return;
  }
  const playing = phase === 'play';
  if (!waits()) { since += dt; swim(dt); ui.tick(dt, nowOf()); }
  calm = either('go') ? 0 : calm + dt;
  sound.sea(envAt(hour()).night, phase === 'play' ? threat() : 0);
  draw();
  if (playing && !paused) highlights.capture(canvas, dt, phase === 'over');
}

resize();
if (seen) history.replaceState(null, '', location.pathname + location.search);
if (phase === 'lobby') lobby.open();
else if (phase === 'modes') modes.open('solo');
else title.open();
pressPrompts();
ui.speaker(sound.muted);
// The two on the title have an eye on whoever is there.
addEventListener('pointermove', e => { if (phase === 'title') backdrop.point(e.clientX / u, e.clientY / u); });
// A browser lets a page be heard only once somebody has pressed something, here or on the page they came from.
sound.wake();
for (const type of ['keydown', 'pointerup', 'touchend']) addEventListener(type, () => sound.wake());
addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) mute(); });
let last = performance.now();
requestAnimationFrame(function next(now) {
  requestAnimationFrame(next);
  const dt = clamp((now - last) / 1000, 0, .08);
  last = now;
  seats.poll();
  if (seats.all.some(s => s.kind === 'pad' && (['go', 'back', 'start'] as const).some(what => seats.pressed(s.id, what)))) sound.wake();
  frame(dt);
  for (const { n, seat } of ashore() ? lobby.players : hands) seats.own(seat, LIGHTS[n]);
  seats.shake(dt);
  seats.drop();
  title.drop();
});

// For looking into a match from the browser's console. It is left out of what is built.
if (import.meta.env.DEV) Object.defineProperty(window, 'two', { get: () => ({ phase, since, match, hands, paused, ended, backdrop }) });
