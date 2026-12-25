import type { Steering } from './player';

/*
 * How the browser benchmark warms up, paces its slices, and turns them into an average FPS.
 * Runs the same reef loop as tools/bench.mjs, broken into short batches between animation frames
 * so every device — from an old phone to a fast desktop GPU — stays responsive and measures flat out.
 */

export const REEF = { x: 1266, y: 1198 } as const;
export const BENCH_STEP = 1 / 60;

/** Target wall time per animation-frame slice (ms), so the page keeps updating visually. */
const SLICE_MS = 30;
/** Most frames run in one slice before yielding to the browser. */
const MAX_BATCH = 96;
/** Warmup finishes once enough time and frames have passed to compile shaders, boost clocks, and fill the reef cache. */
const WARM_MS = 800;
const WARM_FRAMES = 60;
const WARM_MAX_MS = 1200;
const WARM_MIN_FRAMES = 4;
/** Measurement runs long enough to smooth out coarse clocks without drifting into another time of day. */
const MEASURE_MS = 3500;
const MAX_FRAMES = 9000;

export type BenchPhase = 'warm' | 'measure' | 'done';

/** Deterministic PRNG matching tools/bench.mjs, so every device swims the exact same sea. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth laps around the reef, one fixed step at a time. */
export function lapSteering(step: number): Steering {
  const a = step * BENCH_STEP * 1.6;
  return { x: Math.cos(a), y: Math.sin(a), fast: false };
}

/** Readable average FPS: whole numbers from 100 up, one decimal below. */
export function formatFps(fps: number): string {
  if (!Number.isFinite(fps) || fps <= 0) return '0';
  return fps >= 100 ? String(Math.round(fps)) : fps.toFixed(1);
}

/** Tracks warmup, adaptive batch sizing, progress, and final average FPS across rAF slices. */
export class BenchMeter {
  phase: BenchPhase = 'warm';
  batch = 1;
  warmFrames = 0;
  warmMs = 0;
  frames = 0;
  ms = 0;

  reset(): void {
    this.phase = 'warm';
    this.batch = 1;
    this.warmFrames = 0;
    this.warmMs = 0;
    this.frames = 0;
    this.ms = 0;
  }

  /** Null while warming up (indeterminate bar), 0..1 while measuring, 1 when done. */
  get progress(): number | null {
    if (this.phase === 'warm') return null;
    if (this.phase === 'done') return 1;
    return Math.min(1, Math.max(this.ms / MEASURE_MS, this.frames / MAX_FRAMES));
  }

  /** Average frames per second across all measured slices. */
  get fps(): number {
    return this.ms > 0 ? (this.frames / this.ms) * 1000 : 0;
  }

  /** Records one completed slice of `count` frames that took `elapsedMs`. Returns the current phase. */
  record(count: number, elapsedMs: number): BenchPhase {
    if (this.phase === 'done' || count <= 0) return this.phase;
    const dt = Math.max(0, elapsedMs);
    this.tuneBatch(count, dt);

    if (this.phase === 'warm') {
      this.warmFrames += count;
      this.warmMs += dt;
      const ready = (this.warmMs >= WARM_MS && this.warmFrames >= WARM_FRAMES)
        || (this.warmMs >= WARM_MAX_MS && this.warmFrames >= WARM_MIN_FRAMES);
      if (ready) this.phase = 'measure';
      return this.phase;
    }

    this.frames += count;
    this.ms += dt;
    if (this.ms >= MEASURE_MS || this.frames >= MAX_FRAMES) this.phase = 'done';
    return this.phase;
  }

  /** Adjusts the next slice size towards `SLICE_MS`, handling 1 ms coarse browser clocks safely. */
  private tuneBatch(count: number, dt: number): void {
    if (dt < 1) {
      this.batch = Math.min(MAX_BATCH, count * 2);
      return;
    }
    const perFrame = dt / count;
    const target = Math.round(SLICE_MS / perFrame);
    this.batch = Math.max(1, Math.min(MAX_BATCH, target));
  }
}
