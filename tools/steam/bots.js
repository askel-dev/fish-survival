/* Two who play the game for two through their controllers, and what a director needs of it. Runs in the page. */
(() => {
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), turn = a => Math.atan2(Math.sin(a), Math.cos(a));
  const duel = () => window.two?.match?.duel;
  /** How far a spot is off the line of a lunge, and how far along it. */
  const onLine = (h, p, way = h.heading) => { const dx = p.x - h.x, dy = p.y - h.y; return { along: dx * Math.cos(way) + dy * Math.sin(way), across: dy * Math.cos(way) - dx * Math.sin(way) }; };
  const open = (s, x, y) => s.fits(x, y);
  /** The way to steer for `to`, round whatever is in between. */
  function towards(s, to, keep = 26) {
    const a = Math.atan2(to.y - s.y, to.x - s.x);
    for (const off of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) if (open(s, s.x + Math.cos(a + off) * keep, s.y + Math.sin(a + off) * keep)) return { x: Math.cos(a + off), y: Math.sin(a + off) };
    return { x: Math.cos(a), y: Math.sin(a) };
  }
  const memory = { dash: 0, side: 1, held: 0, target: null };
  /** `brave`: how near it lets the hammerhead come. `slips`: whether it gets out of the way of a lunge. */
  function fish({ brave = 95, slips = true, gold = true, still = false } = {}) {
    const d = duel(), { fish: f, hunter: h, shoals } = d, warned = h.stage === 'warn' || h.bursting, o = onLine(h, f);
    if (still) return {};
    if (slips && warned && o.along > -10 && Math.abs(o.across) < 46) {
      const s = Math.abs(o.across) < 3 ? memory.side : Math.sign(o.across), pick = open(f, f.x - Math.sin(h.heading) * s * 34, f.y + Math.cos(h.heading) * s * 34) ? s : -s;
      return { x: -Math.sin(h.heading) * pick, y: Math.cos(h.heading) * pick, go: h.stage === 'warn' ? h.opened > .2 : true };
    }
    const all = shoals.schools.flatMap(s => s.fish).filter(m => m.above.len < f.length * .95 && m !== d.gold && f.fits(m.x, m.y) && far(m, h) > brave * .8);
    if (gold && d.gold && shoals.has(d.gold) && f.fits(d.gold.x, d.gold.y) && far(d.gold, h) > brave) all.push(Object.assign(Object.create(d.gold), { bait: 90 }));
    if (d.mouth) all.length = 0;
    // Danger pushes, food pulls.
    const away = far(f, h) < brave ? { x: (f.x - h.x), y: (f.y - h.y) } : null;
    if (away) { const k = Math.hypot(away.x, away.y) || 1; return towards(f, { x: f.x + away.x / k * 60 + -away.y / k * 25, y: f.y + away.y / k * 60 + away.x / k * 25 }); }
    const best = all.map(m => ({ m, at: far(m, f) + 14 * Math.abs(turn(Math.atan2(m.y - f.y, m.x - f.x) - f.heading)) - (m.bait ?? 0) })).sort((a, b) => a.at - b.at)[0]?.m;
    return best ? towards(f, { x: best.x, y: best.y }) : towards(f, { x: 1200, y: 1165 });
  }
  /** `reach`: from how far off it lunges. `keen`: how well lined up it has to be. `wild`: it lunges at walls. */
  function hunter({ reach = 105, keen = .16, lead = .55, waits = false } = {}) {
    const d = duel(), { fish: f, hunter: h } = d, to = { x: f.x + f.vx * lead, y: f.y + f.vy * lead }, a = Math.atan2(to.y - h.y, to.x - h.x), off = Math.abs(turn(a - h.heading)), way = { x: Math.cos(a), y: Math.sin(a) };
    if (h.stage === 'aim') { memory.held++; return { ...way, go: !(d.sighted && off < keen && memory.held > 14 && !waits) && memory.held < 150 }; }
    memory.held = 0;
    if (h.stage === 'warn' || h.bursting) return way;
    if (h.ready && !waits && far(f, h) < reach && off < .7 && !f.whizzing) return { ...way, go: true };
    return h.ready ? towards(h, to, 34) : towards(h, far(f, h) < 80 ? { x: h.x - way.x * 40, y: h.y - way.y * 40 } : to, 34);
  }
  /** Feeds the fish `n` that swim right in front of its mouth. */
  function feed(n) {
    const d = duel(), { fish: f, shoals } = d;
    for (let k = 0, tries = 0; k < n && tries < 600; tries++) {
      const was = d.eaten, meal = shoals.schools.flatMap(s => s.fish).filter(m => m !== d.gold && m.above.len < f.length * .8).sort((a, b) => far(b, f) - far(a, f))[0];
      if (!meal) return;
      Object.assign(meal, { x: f.snout.x + Math.cos(f.heading) * f.length * .5, y: f.snout.y + Math.sin(f.heading) * f.length * .5, deep: f.deep });
      stage.hold(d === duel() && two.match.fish, {}); stage.step();
      if (d.eaten > was) k++;
    }
  }
  /** On to a turn, past the joining screen, the film and the meeting. `first`: who is the fish first. */
  async function toTurn({ first = 1 } = {}) {
    const tap = (n, how) => { stage.hold(n, how); stage.step(); stage.step(); stage.hold(n); stage.step(); stage.step(); };
    for (let i = 0; i < 20; i++) stage.step();
    tap(0, { go: true }); tap(1, { go: true });
    tap(first, { x: 1 }); tap(1 - first, { x: -1 });
    tap(0, { go: true }); tap(1, { go: true });
    for (let i = 0; i < 1500 && two.phase !== 'meet'; i++) { stage.hold(0, { back: two.phase === 'film' && i % 8 < 4 }); stage.step(); if (i % 10 === 0) await null; }
    stage.hold(0);
    for (let i = 0; i < 600 && two.phase === 'meet'; i++) { const k = i % 40 < 20 ? 1 : -1; stage.hold(0, { x: k * .6 }); stage.hold(1, { x: k * .6 }); stage.step(); if (i % 10 === 0) await null; }
    return two.phase;
  }
  /** One step with both playing. */
  function round(how = {}) {
    const m = two.match;
    stage.hold(m.fish, how.fish === null ? {} : typeof how.fish === 'function' ? how.fish(duel()) : fish(how.fish));
    stage.hold(m.hunter, how.hunter === null ? {} : typeof how.hunter === 'function' ? how.hunter(duel()) : hunter(how.hunter));
    stage.step();
    return duel().events;
  }
  Object.assign(window, { bots: { fish, hunter, feed, toTurn, round, far, towards, onLine, duel, memory } });
})();
