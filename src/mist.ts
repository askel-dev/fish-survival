import { clamp, hash, lerp } from './grid';
import { TILE, inTile, tileAt } from './ground';
import { FIRST, LEVELS } from './glow';
import type { Env } from './light';
import { Slid } from './slid';

/*
 * Mist: low banks of it lying on the sea and the meadow at dawn, and all about on a foggy day. It is three clear steps
 * of pale over what is under it, each running into the next, with a lit upper edge, so a bank looks heaped; it drifts,
 * opens in holes, and thins as the sun comes. Whoever stands in it stands up out of it: `veil` tells View.stand how deep it is at a pixel, and the
 * feet of things are left in it.
 */
const N = 256, NM = N - 1;
/** Long, low heaps of cloud, tiling. */
const banks = new Uint8Array(N * N);
{
  const at = (x: number, y: number, px: number, py: number, seed: number) => hash(((x % px) + px) % px + seed * 53, ((y % py) + py) % py + seed * 29);
  const octave = (x: number, y: number, px: number, py: number, seed: number) => {
    const fx = x / N * px, fy = y / N * py, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return lerp(lerp(at(ix, iy, px, py, seed), at(ix + 1, iy, px, py, seed), su), lerp(at(ix, iy + 1, px, py, seed), at(ix + 1, iy + 1, px, py, seed), su), sv);
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // Its edges billow: the finer noise is folded, so it makes rounds and not grains.
    const n = octave(x, y, 4, 9, 1) * .56 + octave(x, y, 9, 21, 2) * .26 + Math.abs(octave(x, y, 18, 40, 3) - .5) * .36;
    banks[y * N + x] = clamp((n - .46) * 1.9 + .5) * 255;
  }
}

const near = new Slid(banks, 3.1, .5), far = new Slid(banks, -1.7, -.5, 0, 90);
/** How thick it is, 0 to `MOST`, counted in eighths, or all of it would be seen to thin at once: through nothing, thin, half and thick, with a short slope up to each. */
const E = 8, MOST = 63 * E, slope = (v: number, at: number, wide: number): number => { const u = clamp((v / E - at) / wide + .5); return u * u * (3 - 2 * u); };
/** By that: how much of it lies over what is there, of 256; how much of the shade there it hides, of 255; and how far up what stands in it it comes, in sixteenths of a pixel. */
const STEP = Int32Array.from({ length: MOST + 1 }, (_, v) => Math.round(60 * slope(v, 3, 6) + 64 * slope(v, 20, 9) + 62 * slope(v, 46, 14)));
const HID = Uint8Array.from({ length: MOST + 1 }, (_, v) => 170 * slope(v, 20, 9) + 85 * slope(v, 46, 14)), UP = Uint8Array.from({ length: MOST + 1 }, (_, v) => 64 * slope(v, 20, 9) + 32 * slope(v, 46, 14));

/** The mist in a view, a pixel at a time: how far up what stands there it comes, in sixteenths of a pixel. */
export class Mist {
  readonly veil: Uint8Array;
  on = false;
  private readonly line: Uint16Array;
  constructor(private readonly w: number, private readonly h: number) { this.veil = new Uint8Array(w * h); this.line = new Uint16Array((w >> 1) + 3); }

  /** Lays it over the ground and the water in `o` (depths `z`, distances from the shore `s`), and says in `hid` how much of the shade there it hides, of 255. */
  lay(o: Uint32Array, z: Uint8Array, s: Int8Array, hid: Uint8Array, camX: number, camY: number, t: number, env: Env): void {
    const { w, h, veil, line } = this;
    this.on = env.mist > .04;
    if (!this.on) return;
    const full = (268 - Math.min(.8, env.mist) * 204) * E, heaped = 20 * E, A = near.to(t), B = far.to(t);
    // Pale by day, rose at dawn by the hour's own light; by night a grey blue. What each thickness adds is worked out once,
    // red with blue and green apart, plain and then for the lit upper side of a bank.
    const night = env.night > .6, pale = night ? [150, 168, 206] : [234, 238, 238], top = night ? [184, 202, 240] : [252, 254, 250];
    const [rb, rbTop] = [pale, top].map(c => STEP.map(much => c[0] * much + c[2] * much * 65536 | 0)), [g, gTop] = [pale, top].map(c => STEP.map(much => c[1] * much * 256));
    for (let y = 0; y < h; y++) {
      const wy = y + camY, row = y * w, off = camX & 1;
      // It is made of two-pixel grains, so every other row is the one above again.
      if (y === 0 || !(wy & 1)) {
        const r1 = (wy >> 1 & NM) * N, up = ((wy >> 1) - 2 & NM) * N;
        for (let q = 0, wx = camX >> 1; q <= (w + 1) >> 1; q++, wx++) {
          const a = A[r1 + (wx & NM)], n = a * 5 + B[r1 + ((wx * 3 >> 1) & NM)] * 3;
          line[q] = n << 1 | (A[up + (wx & NM)] < a - 9 ? 1 : 0);
        }
      }
      let tile = tileAt(camX, wy), past = tile.x0 + TILE;
      for (let x = 0; x < w; x++) {
        const i = row + x, at = line[(x + off) >> 1], n = at >> 1;
        if (n <= full) { veil[i] = 0; continue; }
        // Thick on open water, thinner at the beach, in the meadow's grass again; the woods and whatever is raised keep clear.
        let less = 0;
        if (z[i] > 0) less = s[i] < 44 ? 44 - s[i] : 0;
        else {
          const wx = x + camX;
          if (wx >= past) { tile = tileAt(wx, wy); past = tile.x0 + TILE; }
          const k = inTile(wx, wy), on = tile.kind[k];
          less = on === 4 ? 200 : on === 1 ? 34 : on === 3 ? 52 : on === 2 ? 84 : 46;
        }
        const over = n - less * E - full;
        if (over <= 0) { veil[i] = 0; continue; }
        const v = over > MOST ? MOST : over | 0, lit = v > heaped && at & 1, c = o[i], k = 256 - STEP[v];
        veil[i] = UP[v]; hid[i] = HID[v];
        o[i] = ((Math.imul(c & 0xff00ff, k) + (lit ? rbTop : rb)[v] | 0) >>> 8 & 0xff00ff) | ((Math.imul(c & 0xff00, k) + (lit ? gTop : g)[v] | 0) >>> 8 & 0xff00) | (c >>> 24 < FIRST + LEVELS && c >>> 24 >= FIRST ? FIRST + ((c >>> 24) - FIRST) * k / 256 << 24 : 0xff000000);
      }
    }
  }
}
