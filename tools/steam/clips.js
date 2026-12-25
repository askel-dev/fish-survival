/*
 * What the trailer and the screenshots show. Runs in the page. Each clip sets a moment up in the real game, and then both
 * players play it. `cam` is what the picture is of, in the sea's own measure, and how near: whole art pixels stay whole at
 * 1, 4/3, 5/3, 2 and 7/3.
 */
(() => {
  const { round, feed, toTurn, duel, far, towards } = bots, TAU = Math.PI * 2;
  const put = (s, x, y, heading, v = 0) => Object.assign(s, { x, y, heading, vx: Math.cos(heading) * v, vy: Math.sin(heading) * v });
  const ready = h => { h.air = h.kind.bubbles; };
  const run = (n, how) => { for (let i = 0; i < n; i++) round(how); };
  /** Follows what it is given, softly. `low` is the lowest its middle may get on the page: under that is the count, which is shown whole or not at all. */
  function follow(near, { ease = .1, low = 1080, x0 = 880, y0 = 985, by = 3 } = {}) {
    let x, y, n = near;
    return (tx, ty, to = near) => {
      tx = (tx - x0) * by; ty = Math.min(low, (ty - y0) * by);
      x = x === undefined ? tx : x + (tx - x) * ease; y = y === undefined ? ty : y + (ty - y) * ease; n = Math.abs(to - n) < .01 ? to : n + (to - n) * .16;
      return { x: Math.round(x), y: Math.round(y), near: n };
    };
  }
  const mid = (a, b, k = .5) => [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
  /** The time a turn has left. */
  const late = secs => { duel().elapsed = 60 - secs; };
  const wide = { x: 960, y: 540, near: 1 }, counted = { x: 960, y: 675, near: 4 / 3 };
  const quiet = () => { const s = document.createElement('style'); s.textContent = '.round .sound, .lobby .sound, #sound, .back { visibility: hidden !important; }'; document.head.append(s); };
  /** A turn well on its way: both know their buttons by now, so nobody has to be shown them. */
  async function going(first = 1, secs = 16) {
    quiet();
    await toTurn({ first });
    const d = duel();
    // The hammerhead shows its player the way until a lunge was let go of with the fish in reach.
    for (let i = 0; i < 60 * 40 && (i < 60 * secs || d.hunter.stage !== 'swim' || d.fish.whizzing || d.mouth || d.fish.belly > 0 || d.hunter.wall); i++) { if (d.left < 25) late(50); round({ fish: { gold: false, slips: i % 1200 < 600 } }); if (i % 30 === 0) await null; }
    d.count = 0; d.catches.clear();
    return d;
  }
  /** Gives it `n` to carry, and time for the count to get there. */
  function full(d, n, f, h) { put(d.fish, ...f); put(d.hunter, ...h); feed(n); for (let i = 0; i < 100; i++) { put(d.fish, ...f); put(d.hunter, ...h); d.fish.fasted = 0; round({ fish: null, hunter: null }); } put(d.fish, ...f); put(d.hunter, ...h); d.fish.fasted = 0; }
  const has = (e, what) => e.some(o => o.kind === what);

  /* ------------------------------------------------------------------ alone */

  const one = () => window.one.game;
  function grow(p, to) { for (let i = 0; i < 4000 && p.length < to; i++) p.eat(p.length * .9); }
  /** Plays alone. `flee`: it gets away from the hammerhead first of all. */
  function alone({ flee = false, chase = false } = {}) {
    const g = one(), p = g.player, s = g.shark.at, fits = (x, y) => p.fits?.(x, y) ?? true;
    if (chase) return { x: s.x - p.x, y: s.y - p.y };
    if (flee && far(p, s) < 150) return { x: p.x - s.x, y: p.y - s.y, go: far(p, s) < 70 };
    const best = g.shoals.schools.flatMap(o => o.fish).filter(m => m.above.len < p.length * .7).map(m => ({ m, at: far(m, p) + 12 * Math.abs(Math.atan2(Math.sin(Math.atan2(m.y - p.y, m.x - p.x) - p.heading), Math.cos(Math.atan2(m.y - p.y, m.x - p.x) - p.heading))) })).sort((a, b) => a.at - b.at)[0]?.m;
    return best ? { x: best.x - p.x, y: best.y - p.y } : { x: 1 };
  }
  const swim = how => { stage.hold(0, alone(how)); stage.step(); };
  /** Some way into a run, with its button tried out. */
  async function out(secs) { quiet(); for (let i = 0; i < 60 * secs; i++) { stage.hold(0, { ...alone({ flee: true }), go: i > 60 && i < 66 }); stage.step(); if (i % 30 === 0) await null; } }
  const soloCam = near => { const c = follow(near, { x0: 0, y0: 0, by: 4 }); return () => { const g = one(); return c(g.player.x - g.camera.x, g.player.y - g.camera.y); }; };

  const CLIPS = {
    /** Full to bursting, and caught. */
    bite: { path: '/index.html#join', n: 230, async setup() {
      const d = await going(); full(d, 12, [1205, 1118, .06, 60], [1085, 1105, .06, 60]); ready(d.hunter); late(38);
      const cam = follow(2, { low: 455 }); let hit = 0;
      return i => {
        const e = round({ fish: f => (f.fish.whizzing || hit ? {} : { x: 1, y: .12 }), hunter: hit ? { waits: true } : { reach: 165, keen: .3, lead: .3 } });
        if (has(e, 'bitten')) hit = i;
        return hit && i > hit + 14 ? cam(d.hunter.x + 40, d.hunter.y + 30) : cam(...mid(d.fish, d.hunter, .42));
      };
    } },
    /** Two sit down. */
    lobby: { path: '/index.html#join', n: 150, async setup() {
      quiet();
      for (let i = 0; i < 90; i++) { stage.step(); await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); }
      const at = { 8: [0, { go: true }], 24: [1, { go: true }], 46: [0, { x: -1 }], 62: [1, { x: 1 }], 88: [0, { go: true }], 104: [1, { go: true }] };
      return i => { for (const k of [0, 1]) if (at[i - 5]?.[0] === k) stage.hold(k); if (at[i]) stage.hold(...at[i]); stage.step(); return wide; };
    } },
    /** The fish eats its way through a school. */
    eat: { path: '/index.html#join', n: 220, async setup() {
      const d = await going(); put(d.hunter, 905, 1300, 0); d.hunter.air = 0; put(d.fish, 1290, 1090, Math.PI, 60); const cam = follow(2, { low: 455, ease: .08 });
      return () => { round({ hunter: { waits: true } }); return cam(d.fish.x, d.fish.y); };
    } },
    /** It lunges, the fish slips aside, and there is the glass. */
    bonk: { path: '/index.html#join', n: 260, async setup() {
      const d = await going(); full(d, 4, [1440, 1268, 0, 40], [1352, 1268, 0, 40]); ready(d.hunter); late(34);
      const cam = follow(7 / 3, { ease: .1 }); let gone = 0;
      return i => {
        // It turns aside first, since a dash goes where the nose points.
        const slip = ({ fish: f, hunter: h }) => { if (h.stage !== 'warn' && !h.bursting) return gone ? { x: -.5, y: i % 60 < 30 ? .4 : -.4 } : { x: .5 }; if (!gone && Math.abs(f.heading + Math.PI / 2) < .5) gone = i; return { x: 0, y: -1, go: gone > 0 && i < gone + 6 }; };
        round({ fish: slip, hunter: ({ hunter: h }) => ({ x: 1, go: i < 24 && h.stage !== 'warn' }) });
        return cam(1440, 1236);
      };
    } },
    /** The gold one, from under its nose. */
    gold: { path: '/index.html#join', n: 230, async setup() {
      const d = await going();
      for (let i = 0; i < 60 * 30 && !(d.gold && d.shoals.has(d.gold) && d.prize.inside); i++) { late(40); put(d.fish, 1160, 1120, 0); put(d.hunter, 905, 1300, 0); round({ fish: null, hunter: null }); }
      full(d, 3, [1160, 1120, 0, 40], [905, 1300, 0]); ready(d.hunter);
      const g = d.gold; Object.assign(g, { x: 1230, y: 1112 }); Object.assign(g.school, { x: 1230, y: 1112, gx: 1300, gy: 1112 }); put(d.hunter, 1070, 1080, .2, 40); d.hunter.air = .6;
      const cam = follow(2, { low: 455 });
      return () => { round({ fish: { brave: 34 }, hunter: { waits: true } }); return cam(...mid(d.fish, d.hunter, .15)); };
    } },
    /** Another one, by the reef. */
    again: { path: '/index.html#join', n: 200, async setup() {
      const d = await going(0); full(d, 9, [1290, 1085, 2.7, 60], [1405, 1040, 2.7, 60]); ready(d.hunter); late(24);
      const cam = follow(2, { low: 455 }); let hit = 0;
      return i => { const e = round({ fish: f => (f.fish.whizzing || hit ? {} : { x: -1, y: .45 }), hunter: hit ? { waits: true } : { reach: 165, keen: .3, lead: .3 } }); if (has(e, 'bitten')) hit = i; return hit && i > hit + 14 ? cam(d.hunter.x - 40, d.hunter.y + 30) : cam(...mid(d.fish, d.hunter, .42)); };
    } },
    /** The last seconds, with everything in its belly. */
    dusk: { path: '/index.html#join', n: 420, async setup() {
      const d = await going(0); late(20); full(d, 16, [1165, 1118, .06, 60], [985, 1110, .06, 40]); ready(d.hunter); late(5.25);
      let hit = 0;
      return i => {
        if (!hit) d.fish.fasted = 0;
        const e = round({ fish: () => (hit ? {} : { x: 1, y: .1 }), hunter: hit ? { waits: true } : d.left < 2.75 ? { reach: 175, keen: .35, lead: .3 } : () => ({ x: 1, y: .1 }) });
        if (has(e, 'bitten')) hit = i;
        return counted;
      };
    } },
    /** The night between two turns, and they swap. */
    swap: { path: '/index.html#join', n: 420, async setup() {
      const d = await going(0); late(12); full(d, 9, [1290, 1200, 2.6, 60], [1000, 1130, .4, 40]); d.hunter.air = 0; for (let i = 0; i < 200; i++) { late(5); round({ hunter: { waits: true } }); } late(.4);
      return () => { stage.hold(0); stage.hold(1); if (two.phase === 'play') round({ hunter: { waits: true } }); else { const k = Math.sin(stage.now / 160) * .8; if (two.phase === 'meet') { stage.hold(0, { x: k }); stage.hold(1, { x: -k }); } stage.step(); } return wide; };
    } },
    /** Who ate the most. */
    result: { path: '/index.html#join', n: 420, async setup() {
      let d = await going(0); late(14); full(d, 9, [1290, 1200, 2.6, 60], [1000, 1130, .4, 40]); d.hunter.air = 0; for (let i = 0; i < 200; i++) { late(5); round({ hunter: { waits: true } }); } late(.05);
      for (let i = 0; i < 1500 && !(two.match.turn === 2 && two.phase === 'play'); i++) { const k = Math.sin(i / 10) * .8; stage.hold(0, { x: k }); stage.hold(1, { x: -k }); stage.step(); if (i % 20 === 0) await null; }
      d = duel(); full(d, 12, [1290, 1200, 2.6, 60], [1000, 1130, .4, 40]); d.hunter.air = 0; d.fish.fasted = 2.2;
      return () => { stage.hold(0); stage.hold(1); stage.step(); return wide; };
    } },
    /** Alone, by day: it grows. */
    'solo-day': { path: '/one.html', n: 160, async setup() {
      await out(8); const cam = soloCam(1.5);
      return () => { swim({ flee: true }); return cam(); };
    } },
    /** Alone after dark, and not alone. */
    'solo-night': { path: '/one.html?hour=21.4', n: 200, async setup() {
      await out(8); const g = one(), p = g.player; Object.assign(p, { x: 1560, y: 1330, heading: -.3 }); Object.assign(g.shark, { x: 1450, y: 1375, h: -.35, deep: 20, roaming: true, near: 140, leg: 0 }); for (let i = 0; i < 20; i++) { stage.hold(0, { x: 1, y: -.2 }); stage.step(); } p.stamina = 100;
      const cam = soloCam(1.5);
      return () => { const s = g.shark.at, d = far(p, s); stage.hold(0, d < 62 ? { x: .3, y: -1, go: true } : { x: 1, y: -.15 }); stage.step(); return cam(); };
    } },
    /** Until it is the bigger one. */
    'solo-win': { path: '/one.html', n: 260, async setup() {
      await out(6); const g = one(), p = g.player;
      Object.assign(p, { x: 1215, y: 1290, heading: 0 }); grow(p, 60); for (let i = 0; i < 80; i++) { stage.hold(0, { x: .3 }); stage.step(); }
      Object.assign(g.shark, { x: p.x + 112, y: p.y - 14, h: .1, deep: p.deep, roaming: false, worn: 1 });
      return i => { stage.hold(0); if (!g.won) stage.hold(0, { ...alone({ chase: true }), go: i > 36 }); stage.step(); return wide; };
    } },
  };
  window.clips = CLIPS;
})();
