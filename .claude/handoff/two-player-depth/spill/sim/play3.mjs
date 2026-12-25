// Ways of playing for each side, and a turn between two of them. Players see the other with a delay, as people do.
// game1.mjs has every rule behind a switch; game2.mjs is the rule as it is written in the worktree now, without switches.
const { Duel, KINDS, covers, laneOf, RULES = { gold: Infinity, worth: 1 }, TRY = { pause: 2.5 } } = await import(process.env.GAME ?? './game.mjs');
export { KINDS, TRY, RULES, Duel };
export const dt = 1 / 60, TURN = 60;
let r = 1; export const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
Math.random = rnd; export const seedTo = s => { r = 1 + s * 7919 % 2147483646; };
const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const unit = (x, y, k = 1) => { const d = Math.hypot(x, y) || 1; return { x: x / d * k, y: y / d * k }; };
const NO = { x: 0, y: 0 };

/** Away from `h`, but along the edge rather than into it. */
const flee = (f, h) => {
  let best = NO, most = -1e9;
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, x = f.x + Math.cos(a) * 45, y = f.y + Math.sin(a) * 45; if (!f.fits(x, y) || !f.fits(f.x + Math.cos(a) * 20, f.y + Math.sin(a) * 20)) continue; const s = Math.min(170, Math.hypot(x - h.x, y - h.y)) - .06 * Math.hypot(x - 1200, y - 1165); if (s > most) { most = s; best = { x: Math.cos(a), y: Math.sin(a) }; } }
  return best;
};
/** `react`: s from the ripples to the dash, `dodge`: how often it notices. */
export function fishOf(name, { react = .28, dodge = .85, jitter = .05 } = {}) {
  const [, style, k] = /^([a-z]+)(\d*)$/.exec(name), bank = +k || 4;
  let warned = 0, plan = false, at = 0, side = 0, target = null, again = 0, away = false, fear = 0;
  return d => {
    const { fish: f, hunter: h, lane } = d, near = D(f, h), risk = Math.max(d.risk ?? d.loose, f.belly), loaded = h.ready || h.stage === 'aim';
    // The answer to a lunge: sideways out of the lane, on the nearer side with room.
    if (h.stage === 'warn' || h.bursting) {
      if (!warned || (h.stage === 'warn' && h.opened < warned - .1)) { plan = rnd() < dodge; at = react + (rnd() - .5) * 2 * jitter; warned = 0; side = 0; if (style === 'cold') at = Math.max(at, .33); }
      warned += dt;
      if (plan && warned > at) {
        const c = Math.cos(h.heading), s = Math.sin(h.heading), off = (f.y - h.y) * c - (f.x - h.x) * s, along = (f.x - h.x) * c + (f.y - h.y) * s;
        if (along > -10 && along < 185 && Math.abs(off) < 34) {
          if (!side) { side = Math.sign(off) || 1; if (!f.fits(f.x - s * side * 30, f.y + c * side * 30)) side = -side; }
          const need = 20 - Math.abs(off), secs = Math.max(0, .45 - h.opened) + Math.max(0, along - 24) / 250;
          // The thrifty swim if that will do.
          const swims = (style === 'slips' || style === 'digests') && need / 60 < secs - .05;
          return { x: -s * side, y: c * side, fast: Math.abs(off) < 20 && !swims && warned < at + .12 };
        }
        if (Math.abs(off) < 40 && along > 0) return { x: -s * (Math.sign(off) || 1), y: c * (Math.sign(off) || 1), fast: false };
      }
    } else warned = 0;
    const aimed = h.stage === 'aim' && lane && covers(lane, f);
    fear = aimed ? fear + dt : 0;
    if ((style === 'slips' || style === 'jumpy') && fear > react) {
      const c = Math.cos(h.heading), s = Math.sin(h.heading), off = (f.y - h.y) * c - (f.x - h.x) * s, k = Math.sign(off) || 1;
      return { x: -s * k, y: c * k, fast: style === 'jumpy' && near < 110 && fear < react + .1 };
    }
    if (loaded && near < 130 && style === 'wary') { if (near < 95) return { ...flee(f, h), fast: false }; }
    if (style === 'digests') {
      // Full, with a loaded hunter about: out of its way until it has gone down.
      if (risk >= bank && loaded) away = true; if (risk <= (TRY.pause ? 0 : 1.5) || !loaded) away = false;
      if (away) {
        // Not a bite meanwhile: round whatever is in front of it.
        let ax = 0, ay = 0;
        if (near < 170) { const o = flee(f, h); ax = o.x; ay = o.y; }
        for (const s of d.shoals.schools) for (const q of s.fish) { const g = D(q, f); if (g < 34 && q.above.len < f.length) { ax += (f.x - q.x) / g * (34 - g) / 12; ay += (f.y - q.y) / g * (34 - g) / 12; } }
        return ax || ay ? { ...unit(ax, ay, Math.min(1, Math.hypot(ax, ay))), fast: false } : { ...NO, fast: false };
      }
    }
    if (style === 'baits' && loaded && h.stage !== 'aim') {
      // Empty, it hangs about in front of the jaws for them to miss; full, it keeps off.
      if (risk >= 4 && near < 120) return { ...flee(f, h), fast: false };
      if (risk < 2 && f.air >= 2 && near > 100 && near < 190) return { ...unit(h.x - f.x, h.y - f.y, .8), fast: false };
    }
    if ((again -= dt) <= 0 || !target || target.school.fish.indexOf(target) < 0) {
      let best = -1; target = null; again = .35;
      for (const s of d.shoals.schools) for (const q of s.fish) {
        if (q.above.len >= f.length || !f.fits(q.x, q.y) || style === 'thin' && h.fits(q.x, q.y)) continue;
        const gap = D(q, f), hot = D(q, h);
        if (loaded && (style === 'wary' && hot < 120 || style === 'digests' && hot < 70 || style === 'baits' && risk >= 4 && hot < 120)) continue;
        const v = (q.above.len >= RULES.gold ? RULES.worth * (style === 'smalls' ? .2 : .75) : 1) / (gap + 14);
        if (v > best) { best = v; target = q; }
      }
    }
    return target ? { ...unit(target.x - f.x, target.y - f.y), fast: false } : { ...NO, fast: false };
  };
}
/** `lag`: s behind it sees the fish. `lead`: how well it aims ahead. `tol`: how square it has to be, as a share of the lane. */
export function hunterOf(name, { lag = .15, lead = .8, tol = .7 } = {}) {
  const [, style, k] = /^([a-z]+)(\d*)$/.exec(name), fat = +k || 5;
  const seen = []; let held = 0, wait = 0, feinted = 0, warned = 0, full = false, tapped = 0, lost = 0, stay = 0, spot = null;
  return d => {
    const { fish, hunter: h } = d;
    seen.push({ x: fish.x, y: fish.y, vx: fish.vx, vy: fish.vy, belly: Math.max(fish.belly, d.risk ?? d.loose), air: fish.air });
    const f = seen[Math.max(0, seen.length - 1 - Math.round(lag / dt))];
    const secs = .45 + Math.max(0, D(f, h) - 24) / 250, x = f.x + f.vx * lag + f.vx * secs * lead * .8, y = f.y + f.vy * lag + f.vy * secs * lead * .8;
    const to = { x: x - h.x, y: y - h.y }, dist = Math.hypot(to.x, to.y), off = Math.abs(wrap(Math.atan2(to.y, to.x) - h.heading)), square = dist * Math.sin(Math.min(1.5, off)) < 13 * tol;
    const go = { ...unit(to.x, to.y), fast: false };
    if (h.stage === 'warn') {
      warned += dt;
      if (TRY.feint && style === 'feints' && !feinted && warned > .3 && h.kind.warns - h.opened > TRY.feint) { feinted = 1; warned = 0; d.cancelAim(); }
      return go;
    }
    warned = 0;
    if (h.bursting) {
      // A second bubble, for a fish that has got out of the way.
      const past = seen[Math.max(0, seen.length - 1 - Math.round(.2 / dt))];
      if (TRY.hook && style !== 'saves' && h.opened > .45 + .12 && !d.bitten && h.air >= 1 && !tapped && D(past, h) < 110) { tapped = 1; return { ...unit(past.x - h.x, past.y - h.y), fast: true }; }
      return go;
    }
    tapped = 0;
    const range = { rush: 95, close: 55, loads: 95, waits: 85, guards: 80, feints: 90, saves: 95, sits: 95, camps: 95, lurks: 95, hounds: 95 }[style];
    if (h.stage === 'aim') { held += dt; return { ...go, fast: !(square && dist < range + 15 && held > .1) && held < 2.5 }; }
    held = 0;
    if (h.stage === 'swim' && h.air >= 1 && !feinted) feinted = 0;
    if (feinted && h.stage === 'swim' && (feinted += dt) > 3) feinted = 0;
    const want = style !== 'hounds' && !RULES.nofeed && h.wants && (h.air < 1 || !h.ready || style === 'loads' && !full);
    full = h.air >= h.kind.bubbles ? true : h.air < 1 ? false : full;
    if (want) { let q, m = 1e9; for (const k of d.food) if (h.fits(k.x, k.y) && D(k, h) < m) { m = D(k, h); q = k; } if (q && !(h.ready && m > 160)) return { ...unit(q.x - h.x, q.y - h.y), fast: false }; }
    if (style === 'shadows') return go;
    // Stays where the fish it shook out were let go.
    if (style === 'sits') { if (d.spilled > lost) { lost = d.spilled; spot = { x: h.x, y: h.y }; stay = 6; } if ((stay -= dt) > 0 && D(fish, h) > 60) return { ...unit(spot.x - h.x, spot.y - h.y, Math.min(1, D(spot, h) / 20)), fast: false }; }
    if ((style === 'camps' && !h.ready || style === 'lurks' && D(fish, h) > 95) && d.free.size) {
      const left = [...d.free]; let x = 0, y = 0; for (const q of left) { x += q.x; y += q.y; } spot = { x: x / left.length, y: y / left.length };
      if (!h.fits(spot.x, spot.y)) { const q = left.filter(q => h.fits(q.x, q.y)).sort((p, q) => D(p, h) - D(q, h))[0]; if (q) spot = { x: q.x, y: q.y }; }
      return { ...unit(spot.x - h.x, spot.y - h.y, Math.min(1, D(spot, h) / 20)), fast: false };
    }
    if (!h.ready) return go;
    if (style === 'waits' && f.belly < fat && f.air >= 1 && d.left > 6 && (wait += dt) < 12) {
      // Keeps near, a little off, until the fish is fat.
      return dist > 105 ? go : { ...unit(-to.x, -to.y, .3), fast: false };
    }
    if (style === 'guards' && dist > range) {
      // To the thickest food within the fish's reach.
      let best = null, most = 0;
      for (const s of d.shoals.schools) { const n = s.fish.filter(q => q.above.len < 22).reduce((a, q) => a + (q.above.len >= RULES.gold ? RULES.worth : 1), 0); if (!n || !h.fits(s.x, s.y)) continue; const v = n / (60 + D(s, f)); if (v > most) { most = v; best = s; } }
      if (best && D(best, h) > 22) return { ...unit(best.x - h.x, best.y - h.y), fast: false };
      return { ...unit(to.x, to.y, .05), fast: false };
    }
    if (h.stage === 'swim' && dist < range && off < .8) { wait = 0; return { ...go, fast: true }; }
    return go;
  };
}
export const FISH = ['greedy', 'wary', 'digests3', 'digests7', 'digests12', 'baits'], HUNTERS = ['rush', 'close', 'waits4', 'waits9', 'guards'];

/** The rules to try. Each starts from how the game is. */
const was = { rules: { ...RULES }, try: { ...TRY }, orange: { ...KINDS.orange }, hammerhead: { ...KINDS.hammerhead } };
const PARTS = {
  now: {}, soon: { rules: { air: 1, opening: 0, again: 0, nofeed: true }, hammerhead: { refill: 6 } },
  spill: { rules: { spill: true, sun: 0, reset: false } }, spillsun: { rules: { spill: true } },
  heavy: { try: { heavyDash: .5 } }, two: { orange: { bubbles: 2, refill: 5 } }, three: { orange: { bubbles: 3, refill: 5 } },
  hook: { try: { hook: .3 } }, feint: { try: { feint: .1, feintCost: 1 } }, feintfree: { try: { feint: .1, feintCost: 0 } }, feinthalf: { try: { feint: .1, feintCost: .5 } },
  gold: { rules: { gold: 18 } },
  held: { rules: { held: true } },
};
export function rulesOf(names) {
  Object.assign(RULES, was.rules); Object.assign(TRY, was.try); Object.assign(KINDS.orange, was.orange); Object.assign(KINDS.hammerhead, was.hammerhead);
  for (const n of names.split('+')) {
    { const r = /^refill([\d.]+)$/.exec(n); if (r) { KINDS.hammerhead.refill = +r[1]; continue; } }
    const m = /^(spit|dig|sun|full|chews|safe|worth|pause|calm)([\d.]+)$/.exec(n);
    if (m) { const v = +m[2]; if (m[1] === 'dig') TRY.digests = v; else if (m[1] === 'full') TRY.full = v; else if (m[1] === 'pause') { TRY.pause = v; TRY.digests = .03; } else RULES[m[1]] = v; continue; }
    const p = PARTS[n]; if (!p) throw Error(n);
    Object.assign(RULES, p.rules); Object.assign(TRY, p.try); Object.assign(KINDS.orange, p.orange); Object.assign(KINDS.hammerhead, p.hammerhead);
  }
}
export function turn(seed, F, H, mark = Infinity) {
  seedTo(seed); const d = new Duel(31 + seed, undefined, mark);
  const o = { n: 0, bites: 0, lunges: 0, meals: 0, dashes: 0, spilled: 0, at10: 0, curve: [], belly: 0, how: '', left: 0, warns: 0 };
  let t = 0, next = 1;
  while (!d.over && t < 90) {
    d.tick(dt, F(d), H(d)); t += dt; o.belly += d.fish.belly * dt;
    for (const { kind: k } of d.events) { if (k === 'lunge') o.lunges++; else if (k === 'warn') o.warns++; else if (k === 'meal') o.meals++; else if (k === 'dash') o.dashes++; else if (k === 'bitten' || k === 'caught') o.bites++; }
    if (d.left > 50) o.at10 = d.eaten;
    while (TURN - d.left >= next) { o.curve.push(d.eaten); next++; }
    if (d.bitten) { d.resume(); for (let i = 0; i < 30; i++) d.drift(dt, { ...NO, fast: false }, { ...NO, fast: false }); }
  }
  o.n = d.eaten; o.belly /= t; o.how = d.over; o.left = d.left; o.spilled = d.spilled; o.again = d.again; o.schools = d.shoals.schools.length;
  return o;
}
