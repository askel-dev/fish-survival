import { Backdrop, HERE } from './backdrop';
import { GRIPS, LIGHTS, SLACK, airGrip, chargeGrip } from './dualsense';
import { bubbles } from './bubbles';
import { CURVE, drawHammerhead, drawOrange, hammerheadGlows, orangeFish } from './cast';
import { ARENA, Match, TURN, type DuelEvent, type Ending, type Who } from './duel';
import { clamp, lerp } from './grid';
import { warmTerrain } from './ground';
import { Tear, covers, laneGlows, ripples } from './lane';
import { envAt } from './light';
import { Lobby } from './lobby';
import type { Glow, Painter } from './painter';
import { P } from './palette';
import type { Steering } from './player';
import { pressPrompts } from './prompts';
import { Heart, Sparks, strokes, turning, type Feel } from './rumble';
import { RoundUi, SETS, hammerheadRim, hourAt, nextDay, type Holder, type Now } from './round';
import { Screen } from './screen';
import { Seats, type SeatId } from './seats';
import type { Fish } from './shoal';
import { Sound, type Tune } from './sound';
import { KINDS, type Bounds, type Swimmer } from './swimmer';
import { turnStrength } from './touch';

/*
 * The game for two on one computer: the joining screen, then a match of two turns in one still view of the home reef.
 * The rules are in duel.ts, what the players are shown is in lobby.ts and round.ts; this holds them together.
 */

/** Where a match is: both finding their animal, a turn, the moment the jaws are shut on it, the news of how it ended, and of who won. */
type Phase = 'lobby' | 'meet' | 'play' | 'bitten' | 'over' | 'result';
interface Hands extends Holder { readonly seat: SeatId }
/** Seconds the news of a turn stays, by how it ended, and after how many a player may have it go. */
const NEWS = { caught: 2.3, dusk: 2.8, won: SETS + 2.3 } as const, READ = 1.5, CALM = .6;
/** Seconds the night takes, between one turn and the next. */
const NIGHT = 1.5;
/** Seconds before anybody can answer: the jaws are still opening on a first turn, and before a second the players swap. */
const SEEN = .9, SWAP = 2;
/** Seconds after a bite at which nothing shows between the jaws (jaw.ts), and those the animals take to sink out of sight at dusk, and to rise. */
const HIDDEN = .36, SINK = .7;
/** Seconds from behind the shut jaws until the turn goes on: they are about to part. */
const GASP = .5;
/** The least of the reef that is in view, and the most of it that is played in. */
const LEAST = { w: 545, h: 300 }, MOST = { w: 700, h: 380 };
const MIDDLE = { x: (ARENA.x0 + ARENA.x1) / 2, y: (ARENA.y0 + ARENA.y1) / 2 };
const NOON = envAt(13), STILL: Steering = { x: 0, y: 0, fast: false };

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>('#sea'), screen = new Screen(canvas), seats = new Seats(), sound = new Sound();
const lobby = new Lobby($('#lobby'), seats), ui = new RoundUi($('#round')), backdrop = new Backdrop();
/** The orange fish from empty to full: how fat it is shows how slow it is. */
const oranges = [0, .25, .5, .75, 1].map(full => orangeFish(KINDS.orange.length, full));

let phase: Phase = 'lobby', since = 0, t = 0;
let view: Painter, u = 3, corner = { x: 0, y: 0 };
let match: Match | null = null, arena: Bounds = ARENA;
/** Who P1 and P2 are, and what they hold. */
let hands: [Hands, Hands];
/** How many matches these two have begun. */
let begun = 0;
/** How the last turn ended and with how much of it left, until the next one begins. */
let ended: { how: Ending; left: number } | null = null;
/** Seconds the fish still looks a size fatter for the bite it has just had. */
let gulp = 0;
/** How far the two animals have sunk out of sight, 0 to 1. */
let sunk = 0;
/** Seconds since both have found their animal, and since both were ready on the joining screen. */
let met = 0, off = 0;

const go = (to: Phase): void => { phase = to; since = 0; };
const swimming = (): boolean => phase === 'meet' || phase === 'play' || phase === 'bitten';
/** One of the two pressed it, or anybody if neither has anything to press with. */
const either = (what: 'go' | 'back' | 'north'): boolean => {
  const all = seats.all, theirs = all.filter(s => hands.some(h => h.seat === s.id));
  return (theirs.length ? theirs : all).some(s => seats.pressed(s.id, what));
};
/** How long nobody has pressed go. Somebody still hammering it as a turn ends is dashing, not asking for the next screen. */
let calm = 0;
const asked = (): boolean => either('go') && calm > CALM;

/* ------------------------------------------------------------------ the page */

/** Screen pixels to an art pixel so that `w` by `h` of the reef are in view: a whole number, unless that would leave much of the page unused. */
function scaleFor(w: number, h: number): { scale: number; even: boolean } {
  const dpr = devicePixelRatio || 1, most = Math.min(innerWidth * dpr / w, innerHeight * dpr / h) + 1e-6, whole = Math.floor(most);
  return whole / most > .8 ? { scale: whole, even: true } : { scale: most, even: false };
}
/** What of the reef a match is played in: as much as shows, so that the edge of the page is the edge of the water. */
function choose(): Bounds {
  const dpr = devicePixelRatio || 1, { scale } = scaleFor(LEAST.w, LEAST.h);
  const wide = clamp(innerWidth * dpr / scale, LEAST.w, MOST.w) / 2, high = clamp(innerHeight * dpr / scale, LEAST.h, MOST.h) / 2;
  return { x0: MIDDLE.x - wide, y0: MIDDLE.y - high, x1: MIDDLE.x + wide, y1: MIDDLE.y + high };
}
/** The joining screen is as coarse as the game for one. A match shows the whole of its arena, whatever becomes of the window. */
function resize(): void {
  const dpr = devicePixelRatio || 1, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr), joining = phase === 'lobby';
  const { scale, even } = joining ? { scale: Math.max(1, Math.round(Math.sqrt(w * h / (440 * 248)))), even: true } : scaleFor(arena.x1 - arena.x0, arena.y1 - arena.y0);
  // What doesn't come out even is drawn a little too fine, and made smaller by the browser.
  const fine = Math.ceil(scale), more = fine / scale;
  view = screen.fit(Math.round(w * more), Math.round(h * more), dpr * more, fine);
  canvas.style.imageRendering = even ? '' : 'auto';
  const at = joining ? HERE : MIDDLE, x = Math.round(at.x - view.w / 2), y = Math.round(at.y - view.h / 2);
  corner = { x, y };
  u = joining ? scale / dpr : Math.max(2, Math.round(scale) / dpr);
  document.documentElement.style.setProperty('--u', `${u}px`);
  ui.fit({ at: (ax, ay) => [(ax - x) * scale / dpr, (ay - y) * scale / dpr], scale: scale / dpr, u, w: innerWidth, h: innerHeight });
}
addEventListener('resize', resize);

/* ------------------------------------------------------------------ from one screen to the next */

let busy = false;
/** The jaws shut on the page, and part again on something else. One thing at a time. */
function turnTo(what: () => void): void {
  if (busy) return;
  busy = true;
  sound.silence(false);
  sound.jaw();
  ui.swallow(() => { busy = false; what(); });
}
/** Both are ready, or the one who plays alone. That game has its own page. */
function begin(): void {
  if (lobby.solo) { turnTo(() => { lobby.close(); location.assign('one.html'); }); return; }
  const start = lobby.start!, { players } = lobby, all = seats.all;
  const hold = (n: 1 | 2): Hands => { const { seat } = players.find(p => p.n === n)!, { kind, brand } = all.find(s => s.id === seat)!; return { n, seat, kind, brand }; };
  hands = [hold(1), hold(2)];
  arena = choose();
  match = new Match(hands[0].seat === start.fish ? 0 : 1, 31, arena);
  begun++;
  turnTo(() => { lobby.close(); go('meet'); resize(); open(false); });
}
/** A turn opens, and waits until both have found their animal. */
function open(swapped: boolean): void {
  go('meet');
  met = 0;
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
    const [a, b] = m.counts;
    ended!.left = remains();
    go('result');
    // Who beat the count has felt it already.
    if (ended!.how !== 'won' && m.winner !== 'draw') seats.feel(hands[m.winner!].seat, 'won');
    ui.result({ 1: a, 2: b }, hands);
    return;
  }
  // The other turn is there already, unless somebody was in a hurry.
  if (m.duel.over) m.next();
  ui.carry(m.mark!, hands[m.hunter].n);
  open(true);
}
const again = (): void => turnTo(() => { ended = null; ui.clear(); match!.next(); begun++; open(false); });
const back = (): void => turnTo(() => {
  if (paused) pause(false);
  match = null; missing = null; ended = null;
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
ui.onpick = what => (what === 'sound' ? mute() : what === 'feel' ? stronger() : what === 'again' ? again() : what === 'back' ? back() : pause(false));

/* ------------------------------------------------------------------ waiting */

let paused = false;
/** Whose controller went away, until they pick up something else, and what they were last offered. */
let missing: Who | null = null, offered = '';
/** The page was left while there was nothing to pause. */
let away = false;

function pause(on: boolean): void {
  paused = on; tries = false;
  sound.silence(on);
  if (!on) { ui.resume(); seats.settle(); return; }
  match!.duel.cancelAim();
  seats.still();
  const lost = missing === null ? undefined : hands[missing];
  ui.pause({ fish: hands[match!.fish], hunter: hands[match!.hunter] }, lost, lost && free());
}
/** What a player who has lost their controls could pick up instead. */
const free = (): Hands[] => seats.all.filter(s => s.id !== hands[missing === 0 ? 1 : 0].seat).map(({ id, kind, brand }) => ({ n: hands[missing!].n, seat: id, kind, brand }));
/** Whether the match waits: somebody paused it, or has nothing to steer with. */
function waits(): boolean {
  // Asked for while the jaws are shut, it comes as soon as they part.
  if (busy && phase === 'bitten' && seats.paused) away = true;
  if (busy || !swimming()) return paused;
  if (missing === null) {
    const here = seats.all, gone = hands.findIndex(h => !here.some(s => s.id === h.seat));
    if (gone < 0) {
      if (away) { away = false; pause(true); } else if (seats.paused) pause(!paused); else if (paused && either('back')) back(); else if (paused && either('north')) stronger();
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
addEventListener('pageshow', e => { if (e.persisted && phase === 'lobby') { seats.clear(); lobby.open(); } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leave();
  sound.silence(document.hidden || paused);
});

/* ------------------------------------------------------------------ a match */

/** Seconds of light left in a turn that is over. One that is won takes the sun down with it. */
const remains = (): number => { const { how, left } = ended!; return how !== 'won' ? left : calmer.matches ? 0 : left * (1 - clamp(since / SETS) ** 2); };
function nowOf(): Now {
  const { fish, hunter, left, eaten, food } = match!.duel;
  const body = (s: Swimmer) => ({ x: s.x, y: s.y, heading: s.heading, length: s.length, air: s.bubbles * s.kind.bubbles, most: s.kind.bubbles, ripe: s.ripe }), mouth = ({ x, y, h, above: { len } }: Fish) => ({ x: x + Math.cos(h) * (len * .5 + 4), y: y + Math.sin(h) * (len * .5 + 4) * .86 });
  const aiming = hunter.stage === 'aim' ? hands[match!.hunter] : undefined;
  return { fish: body(fish), hunter: body(hunter), aiming, jaws: hunter.jaws, left: !ended ? left : phase === 'meet' ? lerp(ended.left, TURN, clamp(since / NIGHT)) : remains(), eaten, food: food.map(mouth) };
}
/** The hour it looks like. Between two turns a night goes by. */
const hour = (): number => (!ended ? hourAt(match!.duel.left) : phase === 'meet' ? nextDay(hourAt(ended.left), clamp(since / NIGHT)) : hourAt(remains()));

function tell(e: DuelEvent): void {
  const { duel, fish } = match!;
  if (e.kind === 'dusk' || e.kind === 'caught' || e.kind === 'won') {
    ended = { how: e.kind, left: duel.left };
    if (e.kind === 'caught') sound.jaw(); else sound.dusk();
    if (e.kind === 'caught') bite(); else { feel('fish', e.kind); feel('hunter', 'dusk'); }
    ui.end(e.kind, hands[fish].n, duel.eaten);
    go('over');
    return;
  }
  if (e.kind === 'bitten') {
    go('bitten');
    bite();
    turnTo(() => {
      duel.resume();
      // Nothing from before the bite is still there, a dash held down included.
      tear.clear(); foam = []; gulp = 0;
      seats.settle();
      ui.bitten(duel.left);
      since = 0;
    });
    return;
  }
  if (e.kind === 'bump') { feel(e.who, 'bump', e.k, e.side); return; }
  if (e.kind === 'scrape') { feel(e.who, 'scrape', 1, e.side); return; }
  if (e.kind === 'air') { feel(e.who, 'air'); return; }
  const pan = clamp((e.x - MIDDLE.x) / ((arena.x1 - arena.x0) / 2), -1, 1);
  // The fuller the fish, the heavier each one goes down, and the slower it swims.
  if (e.kind === 'eat') feel('fish', 'eat', clamp(e.size / 14, .5, 1), ahead(duel.fish), clamp(.6 * e.size / duel.fish.length + .5 * duel.fish.full));
  else if (e.kind === 'meal') feel('hunter', 'meal', 1, ahead(duel.hunter), clamp(.3 + (e.size - duel.fish.length) / 40));
  else if (e.kind === 'dash') feel(e.who, 'dash', 1, -ahead(duel[e.who]));
  else if (e.kind === 'tired') feel(e.who, 'tired');
  else feel('hunter', e.kind === 'warn' ? 'strike' : e.kind);
  if (e.kind === 'eat') { gulp = .14; ui.eat(e.x, e.y, duel.eaten); sound.eat(e.size, duel.fish.length, pan); }
  else if (e.kind === 'meal') { ui.meal(e.x, e.y); sound.eat(e.size, duel.hunter.length, pan); }
  else if (e.kind === 'dash') sound.dash(duel[e.who].length, pan);
  else if (e.kind === 'tired') { ui.tired(e.who); sound.tired(pan); }
  else sound[e.kind](pan);
}

const feel = (side: 'fish' | 'hunter', what: Feel, k = 1, way = 0, heft = .5): void => seats.feel(hands[match![side]].seat, what, k, way, heft);
/** On which side its mouth is: what it eats is felt there, and the kick of its tail on the other. */
const ahead = (s: Swimmer): number => .6 * Math.cos(s.heading);
const bite = (): void => { feel('hunter', 'bite'); feel('fish', 'bitten'); };
/** Seconds the wall under the hammerhead's trigger stands on after the fish has left the outline: one that came and went at its edge would only rattle. */
const STANDS = .1;
let stands = 0;
const heart = new Heart(), sparks = new Sparks();
/** What goes on in the water about each of them. The fish feels the hammerhead on the side it is; the hammerhead what is in front of its jaws. */
function sense(dt: number): void {
  const { duel, fish, hunter } = match!, { fish: f, hunter: h, lane, drawn } = duel, prey = hands[fish].seat, jaws = hands[hunter].seat;
  const d = Math.hypot(f.x - h.x, f.y - h.y), way = clamp((h.x - f.x) / 90, -1, 1) * .8, near = clamp(1 - d / 85), pulled = h.bursting || drawn > .02;
  if (h.bursting) seats.hum(prey, { low: .9 * near, grain: near }, way);
  else if (pulled) seats.hum(prey, { low: .3 + .6 * drawn, grain: .3 + .7 * drawn }, way);
  // It goes on beating meanwhile, unfelt, so it is racing when the fish gets away.
  heart.tick(dt, Math.max(drawn, clamp(1 - d / 170)), k => { if (!pulled) feel('fish', 'heart', k, way); });
  seats.dread(prey, heart.fear, pulled);
  seats.hum(prey, ...turning(f));
  seats.hum(prey, ...strokes(f, heart.fear));
  const sighted = h.stage === 'aim' && !!lane && covers(lane, f);
  stands = h.stage !== 'aim' ? 0 : sighted ? STANDS : Math.max(0, stands - dt);
  sparks.tick(dt, sighted ? clamp(1 - d / 150) : null, k => feel('hunter', 'spark', k, -way));
  // A bubble that isn't ripe is none.
  const air = (s: Swimmer) => airGrip(s.ripe < 1 ? 0 : s.bubbles * s.kind.bubbles, s.kind.bubbles);
  seats.resist(prey, air(f));
  seats.resist(jaws, h.stage === 'aim' ? (stands ? GRIPS.ready : GRIPS.mush) : h.stage === 'warn' ? chargeGrip(h.opened / h.kind.warns) : h.stage === 'burst' ? GRIPS.ride : h.stage === 'spent' ? SLACK : air(h));
}
function swim(dt: number): void {
  const m = match!, mine: [Steering, Steering] = [seats.steering(hands[0].seat), seats.steering(hands[1].seat)];
  if (phase === 'play') {
    const aiming = m.duel.hunter.stage === 'aim', attack = seats.hunt(hands[m.hunter].seat, aiming);
    mine[m.hunter] = attack;
    // Cancel even a buffered press before processing the release.
    if (attack.cancel) {
      m.duel.cancelAim();
      if (aiming) ui.cancelled();
    }
    for (let rest = dt; rest > 1e-9 && phase === 'play'; rest -= 1 / 60) {
      m.tick(Math.min(rest, 1 / 60), mine);
      m.duel.events.forEach(tell);
      stir(Math.min(rest, 1 / 60));
    }
    if (phase === 'play') sense(dt);
    return;
  }
  // Both may move about a little, which is how they find out who they are.
  const free = phase === 'bitten' ? !m.duel.bitten : phase === 'meet' && since > (ended ? SWAP : SEEN), how = { fish: free ? mine[m.fish] : STILL, hunter: free ? mine[m.hunter] : STILL };
  m.duel.drift(dt, how.fish, how.hunter);
  stir(dt);
  const leaving = phase === 'over' && ended!.how === 'dusk' && !m.done && m.duel.over;
  sunk = clamp(sunk + (leaving && since > 1 ? dt : -dt) / SINK);
  if (phase === 'meet') {
    for (const side of ['fish', 'hunter'] as const) if (how[side].x || how[side].y || how[side].fast) ui.answered(side);
    if (!ui.allMet || (met += dt) < .4) return;
    ui.go();
    heart.rest();
    go('play');
    ended = null;
  } else if (phase === 'bitten') {
    if (free && since > GASP) { heart.rest(); go('play'); }
  } else if (phase === 'over') {
    // They go back to their places while nobody sees it: behind the jaws, or down in the dark.
    if (!m.done && m.duel.over && (ended!.how === 'caught' ? since > HIDDEN : sunk === 1)) m.next();
    if (since > NEWS[ended!.how] || (since > READ && asked())) on();
  } else if (since > .7 + Math.min(1.8, Math.max(...m.counts) * .16)) {
    // Not before the rows of fish have run out.
    if (asked()) again(); else if (either('back')) back();
  }
}

/* ------------------------------------------------------------------ the picture */

const calmer = matchMedia('(prefers-reduced-motion: reduce)');
/** The white water a lunge leaves, and foam thrown up behind a dash. */
const tear = new Tear();
let foam: { x: number; y: number; age: number; turn: number }[] = [];
function stir(dt: number): void {
  gulp = Math.max(0, gulp - dt);
  for (const f of foam) f.age += dt / .45;
  foam = foam.filter(f => f.age < 1);
  const { fish: s, hunter } = match!.duel;
  tear.tick(dt, hunter.bursting ? hunter : undefined);
  if (s.bursting) foam.push({ x: s.x - Math.cos(s.heading) * s.length * .38, y: s.y - Math.sin(s.heading) * s.length * .38, age: 0, turn: foam.length * 2.4 });
}
function draw(): void {
  const { duel } = match!, { fish: f, hunter: h, shoals } = duel, env = envAt(hour()), glows: Glow[] = [];
  document.documentElement.classList.toggle('night', env.night > .5);
  const shark = { x: h.x, y: h.y, h: h.heading, beat: h.phase, bend: h.bend * CURVE, deep: Math.round(lerp(Math.min(9, h.deep), 120, sunk)) };
  const fat = Math.round(f.full * (oranges.length - 1)) + +(gulp > 0 && !calmer.matches), orange = oranges[Math.min(fat, oranges.length - 1)];
  const { lane } = duel;
  if (env.night > .3) {
    shoals.glows(glows, t);
    hammerheadGlows(glows, shark);
    if (lane) laneGlows(glows, lane);
  }
  view.paint({
    x: corner.x, y: corner.y, t, env, glows,
    under(v) {
      ui.under({ under: (x, y, c, deep) => v.under(x, y, c, deep), over() {} });
      shoals.draw(v);
      bubbles(v, t, false);
      if (sunk < 1) {
        drawHammerhead(v, shark);
        hammerheadRim(v, shark, env.night * (1 - sunk));
        if (duel.over !== 'caught' && !duel.bitten) drawOrange(v, f, orange, Math.round(lerp(5, 90, sunk)));
      }
    },
    surface(v) {
      bubbles(v, t, true);
      if (lane) ripples(v, lane, calmer.matches);
      tear.draw(v);
      for (const { x, y, age, turn } of foam) for (let i = 0; i < 3; i++) {
        const a = turn + i * 2.1, r = 8 * Math.sqrt(age);
        if (age < .6 + .2 * i) v.foam(x + Math.cos(a) * r, y + Math.sin(a) * r * .8 - age * 4, P.foam[age < .4 ? 1 : 2]);
      }
    },
    over(v) { ui.over({ under() {}, over: (x, y, c) => v.foam(x, y, c) }); },
  });
}

/* ------------------------------------------------------------------ the loop */

/** The first turns of matches take these in turn. */
const OPENERS: readonly Tune[] = ['first', 'second', 'third'];
/** The turn that decides has music of its own. */
const tune = (): Tune => (phase === 'lobby' ? 'join' : phase === 'result' ? 'result' : match!.turn === 2 ? 'last' : OPENERS[(begun - 1) % OPENERS.length]);

function join(dt: number): void {
  document.documentElement.classList.remove('night');
  lobby.tick(dt);
  for (const { n, what } of lobby.events) {
    if (what === 'join') sound.join(); else if (what === 'ready') sound.ready();
    const me = lobby.players.find(p => p.n === n);
    // Over by an animal, a player feels which it is.
    if (me && what !== 'back' && what !== 'leave') seats.feel(me.seat, what === 'no' ? 'tired' : what !== 'swim' ? what : me.side < 0 ? 'hunter' : me.side ? 'fish' : 'join');
  }
  // A trigger that can push back has its wall here already, so whoever has just connected one finds it.
  for (const s of seats.all) seats.resist(s.id, GRIPS.ready);
  // Their animals surge ahead first.
  if (!lobby.start && !lobby.solo) off = 0; else if (off < .45 && (off += dt) >= .45) begin();
  sound.sea(0, 0);
  backdrop.tick(dt, lobby.stands, innerWidth / u, innerHeight / u, false);
  backdrop.draw(view, lobby.stands, u, NOON);
  // The reef of the match is made ready meanwhile.
  warmTerrain(MIDDLE.x - MOST.w / 2, MIDDLE.y - MOST.h / 2, MOST.w, MOST.h);
}
function frame(dt: number): void {
  t += dt;
  // Before and after a turn it plays on deep down, and comes up as the turn begins.
  sound.music(tune(), phase === 'meet' || phase === 'over');
  if (phase === 'lobby') { join(dt); return; }
  if (!waits()) { since += dt; swim(dt); ui.tick(dt, nowOf()); }
  calm = either('go') ? 0 : calm + dt;
  const { fish: f, hunter: h } = match!.duel;
  sound.sea(envAt(hour()).night, phase === 'play' ? clamp(1 - Math.hypot(f.x - h.x, f.y - h.y) / 170) : 0);
  draw();
}

resize();
lobby.open();
pressPrompts();
ui.speaker(sound.muted);
// A browser lets a page be heard only once somebody has pressed something.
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
  for (const { n, seat } of phase === 'lobby' ? lobby.players : hands) seats.own(seat, LIGHTS[n]);
  seats.shake(dt);
  seats.drop();
});

// For looking into a match from the browser's console. It is left out of what is built.
if (import.meta.env.DEV) Object.defineProperty(window, 'two', { get: () => ({ phase, since, match, hands, paused, ended }) });
