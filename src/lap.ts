import { clamp, lerp } from './grid';
import type { Pt } from './field';
import { SPOTS } from './spots';

/*
 * The way the two go round the island before a match (chart.ts): one lap over water, through a ring at every spot. The
 * hammerhead has the fish go round it like the ball of a roulette, slower and slower, and where it dives is where they play.
 */

/** The lap, clockwise. Each with an `id` is the ring of that spot (spots.ts); the others only lead it past the land. */
export const LAP: readonly { readonly id?: string; readonly at: Pt }[] = [
  { id: 'home', at: [1190, 1170] }, { id: 'wreck', at: [790, 1200] }, { id: 'pine', at: [425, 1020] }, { at: [385, 760] }, { at: [470, 460] }, { at: [690, 290] },
  { id: 'north', at: [1000, 275] }, { at: [1330, 285] }, { id: 'key', at: [1630, 500] }, { id: 'lagoon', at: [1670, 795] }, { id: 'light', at: [1600, 1090] },
];

/** The curve through all of it, a point every so many pixels at most, and how far along the lap each is. */
const FINE = 24;
const line: { x: number; y: number; d: number }[] = [], rings = new Map<string, number>();
for (let i = 0, n = LAP.length; i < n; i++) {
  const [a, b, c, e] = [i + n - 1, i, i + 1, i + 2].map(k => LAP[k % n].at), { id } = LAP[i];
  for (let s = 0; s < FINE; s++) {
    const t = s / FINE, on = (k: 0 | 1) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - e[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + e[k]) * t ** 3), x = on(0), y = on(1), was = line.at(-1);
    line.push({ x, y, d: was ? was.d + Math.hypot(x - was.x, y - was.y) : 0 });
    if (!s && id) rings.set(id, line.at(-1)!.d);
  }
}
/** Pixels once round. */
export const LONG = line.at(-1)!.d + Math.hypot(line[0].x - line.at(-1)!.x, line[0].y - line.at(-1)!.y);
/** How far along the lap a spot's ring is. */
export const ringOf = (id: string): number => rings.get(id) ?? 0;
const round = (d: number): number => ((d % LONG) + LONG) % LONG;
/** Where one is that has come `d` pixels along, however many laps that is. */
export function placeAt(d: number): { x: number; y: number } {
  const to = round(d);
  let lo = 0, hi = line.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (line[mid].d <= to) lo = mid; else hi = mid - 1; }
  const a = line[lo], b = line[(lo + 1) % line.length], k = (to - a.d) / ((lo + 1 < line.length ? b.d : LONG) - a.d);
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
}
export function headingAt(d: number): number { const a = placeAt(d - 8), b = placeAt(d + 8); return Math.atan2(b.y - a.y, b.x - a.x); }

/** One chase. All in pixels along the lap, from where it starts. */
export type Finish = 'escape' | 'feint' | 'reverse' | 'overshoot' | 'catch';
export interface Chase {
  readonly finish: Finish;
  readonly from: number;
  /** How far it goes in all. */
  readonly far: number;
  /** It all but stops in the ring before the one, and gets away from there: when it stops, and when it is off again. */
  readonly tease: { readonly at: number; readonly off: number } | null;
  /** Seconds until it is there. */
  readonly lasts: number;
  /** How far it has come after `t` seconds. */
  gone(t: number): number;
  /** The rings it goes through, the last of which is the one. */
  readonly passes: readonly { readonly id: string; readonly at: number; readonly time: number }[];
}
/** Seconds after it stops that the jaws are there, and the announcer calls the wrong spot (chart.ts). It is off again when he is half through. */
export const FALLS = .065;
/** Let the rings set the rhythm. A longer stretch of open sea gets a little more time, especially on the west coast.
 * Match speed on either side of each ring so the fish swims through it without jolting or pausing. */
export function chaseTo(id: string, random: () => number = Math.random): Chase {
  const all = [...rings.keys()], n = all.length, goal = all.indexOf(id);
  const roll = random();
  const finish = roll < .14 ? 'catch' : roll < .36 ? 'reverse' : roll < .6 ? 'overshoot' : roll < .8 ? 'feint' : 'escape';
  const count = n + (finish === 'reverse' ? 2 : 1) + Math.floor(random() * 3);
  const ring = (i: number) => all[((goal + i) % n + n) % n];
  const end = finish === 'reverse' ? 1 : finish === 'feint' ? -1 : 0, first = end - count + 1;
  const from = round(ringOf(ring(first)) - 175);
  let far = 0, lasts = 0;
  const passes = [];
  for (let i = first; i <= end; i++) {
    const gap = i === first ? 175 : round(ringOf(ring(i)) - ringOf(ring(i - 1)));
    const u = (i - first) / (count - 1);
    far += gap;
    lasts += i === first ? .2 : .15 + .19 * u ** 3 + (i === end ? .1 : 0) + Math.max(0, gap - 400) / 6000;
    passes.push({ id: ring(i), at: far, time: lasts });
  }
  const points = [{ at: 0, time: 0 }, ...passes];
  const tease = end ? { at: lasts, off: lasts + FALLS + SPOTS.find(s => s.id === ring(end))!.half } : null;
  if (tease) {
    points.push({ at: far, time: tease.off });
    const hop = end === 1 ? -round(ringOf(ring(1)) - ringOf(id)) : round(ringOf(id) - ringOf(ring(-1)));
    far += hop;
    lasts = tease.off + .32 + Math.abs(hop) / 6500;
    passes.push({ id, at: far, time: lasts });
    points.push(passes[passes.length - 1]);
  }

  const speeds = points.slice(1).map((p, i) => (p.at - points[i].at) / (p.time - points[i].time));
  const tangents = points.map((_, i) => {
    const a = speeds[i - 1], b = speeds[i];
    return a && b ? 2 * a * b / (a + b) : 0;
  });
  function gone(t: number): number {
    if (t <= 0) return 0;
    if (t >= lasts) return far;
    const i = points.findIndex(p => p.time > t), a = points[i - 1], b = points[i];
    const dt = b.time - a.time, u = clamp((t - a.time) / dt);
    return lerp(a.at, b.at, u * u * (3 - 2 * u)) + dt * u * (1 - u) * ((1 - u) * tangents[i - 1] - u * tangents[i]);
  }
  return { finish, from, far, tease, lasts, passes, gone };
}
