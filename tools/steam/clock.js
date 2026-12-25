/*
 * Runs in the page before any of the game's own code: time that only moves when it is told to, two controllers that a
 * script holds, and a list of all that is heard. The game itself is the real one and knows nothing of it.
 */
(() => {
  let now = 1000, seed = 7, asked = [], timers = [], ids = 0;
  performance.now = () => now;
  Date.now = () => 1.7e12 + now;
  Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.requestAnimationFrame = f => { asked.push(f); return asked.length; };
  window.setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++ids, at: now + ms, f: () => f(...a) }); return ids; };
  window.clearTimeout = id => { timers = timers.filter(t => t.id !== id); };
  // Several pages are recorded at once and only one has the browser's attention. The game would pause in the others.
  for (const what of ['blur', 'visibilitychange']) window.addEventListener(what, e => e.stopImmediatePropagation(), true);
  Object.defineProperty(document, 'hidden', { get: () => false });
  const button = () => ({ pressed: false, touched: false, value: 0 });
  const pads = [0, 1].map(index => ({ index, id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, button) }));
  let plugged = 2;
  navigator.getGamepads = () => pads.slice(0, plugged);
  // Moving pictures of the page keep to the same time.
  const began = new WeakMap();
  const settle = () => {
    for (const a of document.getAnimations()) {
      if (!began.has(a)) { began.set(a, now); a.pause(); }
      const at = now - began.get(a), end = a.effect.getComputedTiming().endTime;
      if (at >= end) a.finish(); else a.currentTime = at;
    }
  };
  const heard = [];
  window.stage = {
    heard, get now() { return now; },
    seed(n) { seed = n; }, plug(n) { plugged = n; },
    /** Notes whatever is asked of the sound, and when. */
    hear: sound => new Proxy(sound, {
      get(o, k) { const v = o[k]; if (typeof v !== 'function') return v; return (...a) => { if (k !== 'wake') heard.push([now, k, a]); return k === 'film' ? null : undefined; }; },
      set(o, k, v) { o[k] = v; return true; },
    }),
    /** What a player does: `x`, `y` the stick, and which buttons are down. */
    hold(n, { x = 0, y = 0, go = false, back = false } = {}) {
      const p = pads[n], far = Math.hypot(x, y) || 1, by = far > 1 ? 1 / far : 1;
      p.axes = [x * by, y * by, 0, 0];
      p.buttons[0] = { pressed: go, touched: go, value: +go }; p.buttons[1] = { pressed: back, touched: back, value: +back };
    },
    step(ms = 1000 / 60) {
      now += ms;
      const due = timers.filter(t => t.at <= now), all = asked;
      timers = timers.filter(t => t.at > now); asked = [];
      for (const t of due) t.f();
      for (const f of all) f(now);
      settle();
    },
  };
})();
