import { orangeFish } from './cast';
import { drawAbove } from './fish-above';
import { Goggle } from './goggle';
import { ink, type Color } from './kit';
import { P } from './palette';
import { START_LENGTH } from './player';
import { picture } from './prompts';
import { SHARK_LENGTH } from './shark';
import { SHARK, hammerhead } from './shark-above';

/*
 * What it is all for, in one picture: the fish as long as it is now, in the outline of the hammerhead it has to outgrow.
 * A line of foam stands where the best run got to. Everything is as long as it is in the sea, a pixel to a centimetre.
 */
const ORANGE = ink('#f4702c');
const TAIL = 14, W = TAIL + SHARK_LENGTH + 4, H = 37, MID = H >> 1;
const inShark = (x: number, y: number): boolean => hammerhead(x - TAIL - SHARK_LENGTH / 2, (y - MID) / SHARK.squash, -1) !== 0;

/** `best`: how long the longest so far was, or 0. `eaten`: the outline is filled with gold. */
export function goalPixels(length: number, best: number, eaten = false): Uint32Array {
  const out = new Uint32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inShark(x, y)) {
      if (inShark(x - 1, y) || inShark(x + 1, y) || inShark(x, y - 1) || inShark(x, y + 1)) out[y * W + x] = eaten || length > SHARK_LENGTH ? P.gold[4] : P.foam[1];
    } else out[y * W + x] = eaten ? P.gold[2] : P.sea[8];
  }
  if (!eaten && best > START_LENGTH) for (let y = 2; y < H - 2; y++) if (y % 4 < 2) out[y * W + TAIL + Math.min(best, SHARK_LENGTH)] = P.foam[2];
  const art = orangeFish(length), middle = TAIL + Math.round(length / 2);
  const put = (dx: number, dy: number, c: Color) => { const x = middle + dx, y = MID + dy; if (x >= 0 && x < W && y >= 0 && y < H) out[y * W + x] = (c | 0xff000000) >>> 0; };
  drawAbove(art, 0, 1, 0, put, 0, .4);
  new Goggle().on(art, 0, 1, 0, .4, put);
  return out;
}

export function goalPicture(length: number, best: number, eaten = false): HTMLCanvasElement {
  const px = goalPixels(length, best, eaten);
  const name = `${eaten ? 'Ate the hammerhead, ' : ''}${length} of ${SHARK_LENGTH} cm${!eaten && best > START_LENGTH ? `, best ${best}` : ''}`;
  return picture(W, H, name, (x, y) => px[y * W + x]);
}

export const GOAL_SIZE = [W, H] as const;

/**
 * The same goal while swimming, small enough to forget: a hammerhead that fills from the tail as the fish grows. Drawn by
 * hand, for the real one loses its head at this size.
 */
const MARK = [
  '......................##..',
  '..........##..........###.',
  '...........###........###.',
  '#...........####......###.',
  '##.......############.###.',
  '.##..####################.',
  '..########################',
  '.##..####################.',
  '##.......############.###.',
  '#...........####......###.',
  '...........###........###.',
  '..........##..........###.',
  '......................##..',
];
const inMark = (x: number, y: number): boolean => MARK[y - 1]?.[x - 1] === '#';
export const MARK_SIZE = [MARK[0].length + 2, MARK.length + 2] as const;
export function markPixels(length: number, best: number): (x: number, y: number) => Color {
  const long = MARK[0].length, at = (cm: number) => 1 + Math.round(long * Math.min(1, cm / SHARK_LENGTH));
  const full = length > SHARK_LENGTH, to = at(length), mark = best > START_LENGTH && best > length ? at(best) - 1 : -1;
  return (x, y) => {
    if (inMark(x, y)) return full ? P.gold[4] : x < to ? ORANGE : x === mark ? P.foam[2] : P.sea[4];
    return inMark(x - 1, y) || inMark(x + 1, y) || inMark(x, y - 1) || inMark(x, y + 1) ? full ? P.gold[0] : P.sea[8] : 0;
  };
}
export function goalMark(length: number, best: number): HTMLCanvasElement {
  return picture(...MARK_SIZE, `${length} of ${SHARK_LENGTH} cm${best > START_LENGTH ? `, best ${best}` : ''}`, markPixels(length, best));
}

/** The best run: how long the fish got, and once it has eaten the hammerhead, the seconds that took. */
export interface Best { length: number; time: number }
const KEY = 'fish-survival.best';
/** Kept here when the browser won't store anything, so it lasts as long as the page is open. */
let kept: Best | undefined;

const positive = (n: unknown): number => typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;

export function bestRun(): Best {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<Best> | null;
      if (parsed && typeof parsed === 'object') {
        const saved: Best = { length: positive(parsed.length), time: positive(parsed.time) };
        if (!kept) return saved;
        return {
          length: Math.max(saved.length, kept.length),
          time: saved.time && kept.time ? Math.min(saved.time, kept.time) : saved.time || kept.time,
        };
      }
    }
    return kept ? { ...kept } : { length: 0, time: 0 };
  } catch {
    return kept ? { ...kept } : { length: 0, time: 0 };
  }
}

/** Whether this run is the best so far. */
export function record(length: number, time: number, won: boolean): boolean {
  const was = bestRun();
  const better = won ? !was.time || time < was.time : !was.time && length > was.length;
  const next: Best = {
    length: Math.max(length, was.length),
    time: won && (!was.time || time < was.time) ? time : was.time,
  };
  if (next.length === was.length && next.time === was.time) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    kept = undefined;
  } catch {
    kept = next;
  }
  return better;
}
