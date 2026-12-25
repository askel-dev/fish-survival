// Four real-engine vertical 2-player gameplay moments (144x256 art pixels scaled 7.5x to 1080x1920):
// 0. Revenge bite & balloon pop (2.35s) — P1 fish vs P2 hammerhead, pays off "NOOO!"
// 1. Eat, swell up & snatch the gold fish (2.30s) — P1 grows like a balloon while P2 closes in
// 2. Dodge -> glass wall bonk! (3.05s) — P1 baits P2 into smashing face-first into the glass
// 3. SWAP! Dusk mega-pop climax (2.25s) — P1 & P2 swap roles (P1 shark hunts P2 giant dusk balloon fish!)
import { Duel } from '../../src/duel';
import { Balloon } from '../../src/balloon-art';
import { drawHammerhead, CURVE } from '../../src/cast';
import { Dazed, thud } from '../../src/dazed';
import { Gaze } from '../../src/gaze';
import { envAt } from '../../src/light';
import { ripples, Tear } from '../../src/lane';
import { drawMouthful, drawStars } from '../../src/mouthful';
import { bubbles } from '../../src/bubbles';
import { Screen } from '../../src/screen';
import { PixelHud } from './pixel-hud.js';

const W = 144, H = 256, SCALE = 540 / W; // 3.75 logical (7.5 physical on 1080x1920)
const IDLE = { x: 0, y: 0, fast: false };
const INK = '#160f2b', PAPER = '#fffdf6';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = x => { const u = clamp(x); return u * u * (3 - 2 * u); };
const tau = Math.PI * 2;
const rand = i => (Math.sin(17.231 * i + 45) * 8421.73 % 1 + 1) % 1;

function makeWorld(seed = 31) {
  const sea = document.createElement('canvas');
  const view = new Screen(sea).fit(W, H, 1, 1);
  const d = new Duel(seed);
  const { fish: f, hunter: h, shoals } = d;
  const ball = new Balloon(f.length);
  const gaze = new Gaze();
  const wake = new Tear();
  const dazed = new Dazed();
  let shake = 0, tick = 0;

  function step(fishIn, hunterIn) {
    d.tick(1 / 60, fishIn, hunterIn);
    ball.tick(1 / 60, f, d.meals, d.gold, false);
    const gazeStage = h.stage === 'aim' ? 'aim' : h.stage === 'warn' || h.bursting ? 'set' : 'calm';
    gaze.tick(1 / 60, { x: h.x, y: h.y, h: h.heading }, f, gazeStage, h.jaws);
    wake.tick(1 / 60, h.bursting ? h : undefined);
    dazed.tick(1 / 60);
    shake = Math.max(0, shake - 16 / 60);
    for (const e of d.events) {
      if (e.kind === 'bitten') { shake = 5.5; }
      if (e.kind === 'bonk') { dazed.hit(h.wall); shake = 6.5; }
    }
    tick++;
    return d.events;
  }

  function feed(n) {
    for (let k = 0; k < n; k++) {
      const meal = shoals.schools.flatMap(s => s.fish).find(m => m !== d.gold && m.above.len < f.length);
      if (!meal) break;
      for (let i = 0; i < 12 && d.eaten <= k; i++) {
        Object.assign(meal, { x: f.x + Math.cos(f.heading) * 9, y: f.y + Math.sin(f.heading) * 9 });
        f.deep = meal.deep;
        f.fasted = 0;
        step(IDLE, IDLE);
      }
    }
    f.fasted = 0;
    tick = 0;
  }

  function render(g, cx, cy, t, hour) {
    const jx = Math.round(Math.sin(t * 71) * shake);
    const jy = Math.round(Math.cos(t * 83) * shake * .7);
    const x = Math.round(cx - W / 2) + jx;
    const y = Math.round(cy - H / 2) + jy;
    const env = envAt(hour);
    const shark = {
      x: h.x, y: h.y, h: h.heading, beat: h.phase,
      bend: h.bend * CURVE, deep: Math.min(9, h.deep),
      charge: h.stage === 'aim' ? .6 : h.stage === 'warn' || h.bursting ? 1 : .15,
    };
    const mouth = d.mouth;
    view.paint({
      x, y, t: t + 7, env, glows: [], reefFade: .18,
      under(v) {
        shoals.draw(v, 0, d.gold);
        bubbles(v, t, false);
        dazed.left(v, false);
        if (h.wall) dazed.draw(v, h, t, env.night, false);
        else { drawHammerhead(v, shark); gaze.draw(v, shark, false); }
        if (mouth) drawMouthful(v, f.snout, mouth.fish, mouth.left);
        ball.draw(v, f, 5, false);
      },
      surface(v) {
        bubbles(v, t, true);
        if (d.lane) ripples(v, d.lane, false);
        if (d.lane?.wall) thud(v, d.lane.wall);
        wake.draw(v);
        ball.surface(v, false);
        const { snout } = f;
        const shines = mouth
          ? { x: snout.x + Math.cos(f.heading) * f.length * .6, y: snout.y + Math.sin(f.heading) * f.length * .6 }
          : d.gold && shoals.has(d.gold) ? d.gold : null;
        if (shines) drawStars(v, shines.x, shines.y, t, false);
      },
      over(v) {
        dazed.face(v, h);
        dazed.stars(v, h, t, false);
        if (h.jaws > .02 && !h.wall) gaze.draw(v, shark, false, true);
      },
    });
    g.imageSmoothingEnabled = false;
    g.drawImage(sea, 0, 0, 540, 960);
    g.imageSmoothingEnabled = true;
    const at = b => [(b.x - x) * SCALE, (b.y - y) * SCALE];
    return { fish: at(f), shark: at(h) };
  }

  return { d, f, h, shoals, step, feed, render, get tick() { return tick; } };
}

function drawBurst(g, cx, cy, age) {
  if (age < 0 || age >= .42) return;
  g.save();
  g.translate(cx, cy);
  g.rotate(age);
  g.globalAlpha = 1 - ease(age * 2.4);
  for (let i = 0; i < 21; i++) {
    g.save();
    g.rotate(i * tau / 21);
    const r = 74 + age * (370 + rand(i) * 320);
    const spike = new Path2D(`M-5 ${r} l5 58 l5 -58Z`);
    g.fillStyle = i % 2 ? '#ffeb66' : PAPER;
    g.fill(spike);
    g.lineWidth = 2; g.strokeStyle = INK; g.stroke(spike);
    g.restore();
  }
  g.restore();
  if (age < .055) { g.fillStyle = '#fffdedaa'; g.fillRect(0, 0, 540, 960); }
}

// Clip 0 (2.35s): The revenge bite & balloon pop right after "NOOO!" (P1 fish vs P2 shark)
function makeRevengeBite() {
  const w = makeWorld(31), { f, h } = w;
  Object.assign(f, { x: 1200, y: 1110, heading: 0 });
  w.feed(12);
  Object.assign(h, { x: 1168, y: 1210, heading: Math.atan2(-100, 32) });
  h.air = h.kind.bubbles;
  const origin = { x: f.x, y: f.y };
  let hit = Infinity;
  return {
    length: 2.35,
    draw(g, t, log, hud) {
      while (w.tick < Math.round(t * 60)) {
        const ev = w.step(IDLE, { ...IDLE, fast: w.tick < 15 });
        for (const e of ev) {
          if (e.kind === 'bitten') hit = w.tick / 60;
          log(w.tick / 60, e.kind);
        }
      }
      const age = t - hit;
      const lock = clamp((age - .04) * 3.9);
      const cx = origin.x - 13 + (f.x - origin.x) * lock;
      const cy = origin.y + 42 + (f.y - origin.y) * lock;
      const pos = w.render(g, cx, cy, t, 14);
      const tagAlpha = age < 0 ? 1 : 1 - ease(age * 3.5);
      hud.drawWorldTag(pos.fish[0], pos.fish[1] - 84 + 4 * Math.sin(11 * t), 1, tagAlpha);
      hud.drawWorldTag(pos.shark[0] - 20, pos.shark[1] - 114 + 4 * Math.cos(11 * t), 2, tagAlpha);
      if (age >= 0) drawBurst(g, 270, 366, age);
    },
  };
}

// Clip 1 (2.30s): P1 gobbles through a school & swells up toward the gold fish while P2 chases!
function makeEatGold() {
  const w = makeWorld(19), { d, f, h, shoals } = w;
  for (let i = 0; i < 60 * 14 && !(d.gold && shoals.has(d.gold)); i++) {
    Object.assign(f, { x: 1120, y: 1160, heading: 0, vx: 0, vy: 0 });
    Object.assign(h, { x: 960, y: 1270, heading: 0, vx: 0, vy: 0 });
    w.step(IDLE, IDLE);
  }
  Object.assign(f, { x: 1118, y: 1150, heading: -.18, vx: 65, vy: -12 });
  w.feed(1);
  const small = shoals.schools.flatMap(s => s.fish).filter(m => m !== d.gold && m.above.len < f.length * .82);
  const trail = [
    [1140, 1146], [1156, 1141], [1172, 1138], [1188, 1136],
    [1204, 1136], [1220, 1138], [1235, 1141], [1250, 1144],
  ];
  const targets = small.slice(0, trail.length);
  for (let i = 0; i < targets.length; i++) {
    const [tx, ty] = trail[i];
    Object.assign(targets[i], { x: tx, y: ty, deep: f.deep, h: Math.PI });
    targets[i].school.x = tx; targets[i].school.y = ty;
    targets[i].school.gx = tx - 20; targets[i].school.gy = ty;
  }
  if (d.gold) {
    Object.assign(d.gold, { x: 1274, y: 1142, deep: f.deep, h: Math.PI });
    Object.assign(d.gold.school, { x: 1274, y: 1142, gx: 1254, gy: 1142 });
  }
  Object.assign(h, { x: 1095, y: 1240, heading: -.52, vx: 42, vy: -24 });
  h.air = h.kind.bubbles;
  let camX = f.x + 18, camY = f.y + 10;
  return {
    length: 2.30,
    draw(g, t, log, hud) {
      while (w.tick < Math.round(t * 60)) {
        const s = w.tick / 60;
        for (let i = 0; i < targets.length; i++) {
          const m = targets[i];
          if (shoals.has(m)) {
            const [tx, ty] = trail[i];
            m.x += (tx - m.x) * .25;
            m.y += (ty - m.y) * .25;
            m.deep = f.deep;
          }
        }
        if (d.gold && shoals.has(d.gold)) {
          d.gold.x += (1274 - d.gold.x) * .18;
          d.gold.y += (1142 - d.gold.y) * .18;
          d.gold.deep = f.deep;
        }
        const nextSnack = targets.find(m => shoals.has(m)) ?? (d.gold && shoals.has(d.gold) ? d.gold : null);
        const fishSteer = nextSnack
          ? { x: nextSnack.x - f.x, y: nextSnack.y - f.y, fast: false }
          : { x: .92, y: -.4, fast: false };
        const dx = f.x - h.x, dy = f.y - h.y;
        const hunterSteer = { x: dx, y: dy, fast: s > 1.45 && s < 1.80 };
        const ev = w.step(fishSteer, hunterSteer);
        for (const e of ev) log(w.tick / 60, e.kind);
        camX += (f.x + 10 - camX) * .14;
        camY += (f.y + 8 - camY) * .14;
      }
      const pos = w.render(g, camX, camY, t, 14.5);
      hud.drawWorldTag(pos.fish[0], pos.fish[1] - 74 + 3 * Math.sin(10 * t), 1);
      if (pos.shark[0] > -20 && pos.shark[0] < 560) {
        hud.drawWorldTag(pos.shark[0] + 10, pos.shark[1] - 88 + 3 * Math.cos(10 * t), 2);
      }
    },
  };
}

// Clip 2 (3.05s): P1 baits P2 into smashing face-first into the glass wall & flipping dizzy!
function makeGlassBonk() {
  const w = makeWorld(31), { f, h } = w;
  Object.assign(f, { x: 1434, y: 1254, heading: 0, vx: 28, vy: 0 });
  w.feed(5);
  Object.assign(f, { x: 1436, y: 1254, heading: -.1, vx: 20, vy: 0 });
  Object.assign(h, { x: 1358, y: 1254, heading: 0, vx: 38, vy: 0 });
  h.air = h.kind.bubbles;
  let bonked = Infinity, dodged = false;
  let camX = 1434, camY = 1228;
  return {
    length: 3.05,
    draw(g, t, log, hud) {
      while (w.tick < Math.round(t * 60)) {
        const s = w.tick / 60;
        const hunterSteer = { x: 1, y: 0, fast: w.tick >= 4 && w.tick < 24 };
        let fishSteer;
        if (!dodged && (h.stage === 'warn' || h.bursting)) dodged = true;
        if (!dodged) {
          fishSteer = { x: .15, y: -.98, fast: false };
        } else if (s < .88) {
          fishSteer = { x: -.25, y: -1, fast: s < .68 };
        } else {
          fishSteer = { x: -.65, y: .45, fast: false };
        }
        const ev = w.step(fishSteer, hunterSteer);
        for (const e of ev) {
          if (e.kind === 'bonk') bonked = w.tick / 60;
          log(w.tick / 60, e.kind);
        }
        const tx = bonked < Infinity ? 1440 : 1434;
        // Follow the upward dodge early enough to keep P1 below the Steam badge.
        const ty = Math.min(bonked < Infinity ? h.y - 22 : 1228, f.y + 32);
        camX += (tx - camX) * .12;
        camY += (ty - camY) * .12;
      }
      const pos = w.render(g, camX, camY, t, 15.2);
      const age = t - bonked;
      if (age >= 0 && age < .07) {
        g.fillStyle = '#ffffff88';
        g.fillRect(0, 0, 540, 960);
      }
      hud.drawWorldTag(pos.fish[0], pos.fish[1] - 68 + 3 * Math.sin(10 * t), 1);
      // Keep P2 clearly above the shark (extra lift once dizzy stars orbit!)
      const p2Lift = age > .4 ? 132 : 92;
      hud.drawWorldTag(pos.shark[0] + (age > 0 ? 12 : 18), pos.shark[1] - p2Lift + 3 * Math.cos(10 * t), 2);
    },
  };
}

// Clip 3 (2.25s): SWAP ROLES! Sunset dusk climax — now P1 is the hammerhead hunting P2's huge 16-fish balloon!
function makeDuskPop() {
  const w = makeWorld(47), { f, h } = w;
  Object.assign(f, { x: 1215, y: 1140, heading: 2.55, vx: -20, vy: 12 });
  w.feed(16);
  Object.assign(f, { x: 1210, y: 1142, heading: 2.55, vx: -12, vy: 8 });
  Object.assign(h, { x: 1278, y: 1084, heading: Math.atan2(f.y - 1084, f.x - 1278), vx: -20, vy: 18 });
  h.air = h.kind.bubbles;
  let hit = Infinity;
  let camX = 1236, camY = 1120;
  return {
    length: 2.25,
    draw(g, t, log, hud) {
      while (w.tick < Math.round(t * 60)) {
        f.fasted = 0;
        const tx = f.x + f.vx * .22, ty = f.y + f.vy * .22;
        const fishSteer = hit < Infinity ? IDLE : { x: -.45, y: .32, fast: false };
        const hunterSteer = hit < Infinity ? IDLE : { x: tx - h.x, y: ty - h.y, fast: w.tick < 12 };
        const ev = w.step(fishSteer, hunterSteer);
        for (const e of ev) {
          if (e.kind === 'bitten') hit = w.tick / 60;
          log(w.tick / 60, e.kind);
        }
        const age = w.tick / 60 - hit;
        const cx = age > .05 ? f.x : (f.x + h.x) * .5;
        const cy = age > .05 ? f.y : (f.y + h.y) * .5;
        camX += (cx - camX) * (age > .05 ? .2 : .14);
        camY += (cy - camY) * (age > .05 ? .2 : .14);
      }
      const pos = w.render(g, camX, camY, t, 19.8);
      const age = t - hit;
      const tagAlpha = age < 0 ? 1 : 1 - ease(age * 3.5);
      // Swapped! P2 is now the giant balloon fish, P1 is the hammerhead!
      hud.drawWorldTag(pos.fish[0], pos.fish[1] - 88 + 3 * Math.sin(10 * t), 2, tagAlpha);
      hud.drawWorldTag(pos.shark[0], pos.shark[1] - 92 + 3 * Math.cos(10 * t), 1, tagAlpha);
      if (age >= 0) drawBurst(g, pos.fish[0], pos.fish[1], age);
    },
  };
}

export function createGameplay() {
  const hud = new PixelHud();
  const clips = [makeRevengeBite(), makeEatGold(), makeGlassBonk(), makeDuskPop()];
  let offset = 0;
  const schedule = clips.map((clip, index) => {
    const start = offset;
    offset += clip.length;
    return { index, start, end: offset, clip };
  });
  const total = offset;
  return {
    duration: total,
    clips: schedule.map(({ index, start, end }) => ({ index, start, end })),
    draw(g, t) {
      const clamped = Math.min(total - 1e-4, Math.max(0, t));
      const slot = schedule.find(s => clamped >= s.start && clamped < s.end) ?? schedule.at(-1);
      const local = clamped - slot.start;
      const events = [];
      hud.clear();
      slot.clip.draw(g, local, (localT, kind) => {
        events.push([+(slot.start + localT).toFixed(3), kind, slot.index]);
      }, hud);
      // Quick snappy 2-frame white flash on cuts between gameplay clips
      if (slot.index > 0 && local < .06) {
        g.fillStyle = `rgba(255,253,246,${(1 - local / .06) * .45})`;
        g.fillRect(0, 0, 540, 960);
      }
      hud.commit(g);
      return events;
    },
  };
}
