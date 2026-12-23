import { BEAM, CELL, HANGS, PURE, SELF, FIRST, LEVELS, beamOn } from './glow';
import { CLOUD_BY, LAMP, LAMP_WET, Lit, inksOf } from './light';
import { clouds, type View } from './view';

/*
 * The hour's light and the lamps over a frame, without a graphics card: for the pictures made without a page, and for a
 * page with no WebGL2. Everything in it keeps to whole art pixels. screen.ts does the same on the card, where each pixel
 * is moved to its true place too. Change the light in one and change it in the other.
 */
const LEAFY = 1 << 11, BED = 1 << 12, SOFT = 13;
const curve = new Float32Array(256), LAMP_CURVE = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** .9), NEAR = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** .8);

/** Finishes the picture in `v.out`. */
export function finish(v: View): void {
  const { out, z, shade, tone, lamps, cast, sun, cloud, w, h, cx, cy } = v, ink = inksOf(v.env), { lo, hi } = ink, puffs = clouds();
  for (let k = 0; k < 256; k++) curve[k] = (k / 255) ** ink.bend;
  const { shine, beam } = v, night = v.env.dark, around = shine.px, any = new Uint32Array(around.buffer), wide = shine.w, light = new Float32Array(3), hang = new Float32Array(3);
  const [beamR, beamG, beamB] = BEAM.rgb.map(q => q * BEAM.k), hung = BEAM.haze, cell = CELL, first = FIRST, past = FIRST + LEVELS, steps = LEVELS, self = SELF, pure = PURE, moonlit = night > 0;
  let breath = 0;
  const by = CLOUD_BY * cloud.much / 255, far = CLOUD_BY / 255, fog = Math.floor(cx + cloud.x), row = Math.floor(cy + cloud.y);

  /** What falls on (x, y) of the light of what shines: into `light`, from the things round it and the lighthouse; `hang`, what of it hangs in the air there; and `breath`, how brightly things shine there. */
  const shone = (x: number, y: number, raised: boolean): void => {
    const gx = (x + cx - shine.x0) / cell, gy = (y + cy - shine.y0) / cell, a = gx | 0, b = gy | 0, at = b * wide + a, o = at * 4, on = beam.by > 0 ? beamOn(beam, x - beam.x, y - beam.y) : 0;
    const haze = on * 255;
    breath = around[o + 3] / 255;
    light[0] = beamR * on; light[1] = beamG * on; light[2] = beamB * on; hang[0] = hung[0] * haze; hang[1] = hung[1] * haze; hang[2] = hung[2] * haze;
    // Over most of the sea there is none.
    if (((any[at] | any[at + 1] | any[at + wide] | any[at + wide + 1]) & 0xffffff) === 0) return;
    const u = gx - a, d = gy - b, k = (raised ? .35 : 1) / 255, k0 = (1 - u) * (1 - d) * k, k1 = u * (1 - d) * k, k2 = (1 - u) * d * k, k3 = u * d * k, r = o + wide * 4;
    for (let q = 0; q < 3; q++) { const v = around[o + q] * k0 + around[o + 4 + q] * k1 + around[r + q] * k2 + around[r + 4 + q] * k3; light[q] += v; hang[q] += v * HANGS * 255; }
  };

  /** Pixel `i` of the picture as it is lit, with `dark` of the shadows on it, seen at pixel (x, y). */
  const lit = (i: number, dark: number, x: number, y: number, c = out[i], k = shade[i], much = tone[i]): number => {
    const own = c >>> 24, shines = own >= first && own < past, a = shines ? 255 : own, wet = z[i] > 0;
    if ((k & (Lit.Raised | Lit.Free)) || (dark & BED && !wet)) dark = 0;
    if (a !== 254 && a !== 255 && !(a === 253 && dark)) return (c | 0xff000000) >>> 0;
    let near = lamps[i];
    if (!(k & Lit.Raised) && wet) near = Math.max(0, near - LAMP_WET * 255) | 0;
    const u = near / 255, lamp = NEAR[near] * ink.lamp, t = much / 255, sunny = dark & LEAFY ? sun[((y + cy) & 127) * 128 + ((x + cx) & 127)] / 255 : 0;
    const veil = k & (Lit.Raised | Lit.Free) ? 0 : t, soft = (dark >> SOFT) / 8, cover = (dark && !soft) || k ? 0 : puffs[((y + row) & 1023) * 1024 + ((x + fog) & 1023)] * by * (1 - veil);
    const grey = moonlit || ink.grey ? (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11 : 0, pale = grey * ink.grey;
    if (moonlit) shone(x, y, (k & Lit.Raised) !== 0);
    const alight = shines && moonlit ? (own - first + 1) / steps * breath : 0;
    let px = 255;
    for (let q = 2; q >= 0; q--) {
      const s = (c >> q * 8) & 255;
      if (a === 254) { const plain = lo[q] + (hi[q] - lo[q]) * curve[s]; px = px << 8 | plain + (s - plain) * ink.lamp; continue; }
      let top = hi[q];
      if (dark) { const d = wet ? ink.sea[q] : ink.deep[q], open = wet ? hi[q] : ink.spot[q]; top = d + (open - d) * sunny; top += (hi[q] - top) * veil; if (soft) top += (hi[q] + (ink.deep[q] - hi[q]) * cover - top) * soft; }
      else if (k & Lit.Leafy) top = ink.figure[q] + (ink.spot[q] - ink.figure[q]) * t;
      else if (k & Lit.Figure) top += (ink.figure[q] - top) * t;
      else if (k & Lit.Raised) top += (ink.deep[q] - top) * much * far;
      else top += (ink.deep[q] - top) * cover;
      let plain = lo[q] + (top - lo[q]) * curve[ink.grey ? s * (1 - ink.grey) + pale | 0 : s];
      if (moonlit) { plain += s * light[q] + hang[q]; if (alight) plain += (Math.max(0, Math.min(255, (grey + (s - grey) * pure) * self)) - plain) * alight; }
      if (!near) { px = px << 8 | Math.min(255, plain); continue; }
      // A lamp never takes light away, but it may warm a blue.
      const foot = LAMP.edgeLo[q] + (LAMP.coreLo[q] - LAMP.edgeLo[q]) * u, glow = foot + (LAMP.edgeHi[q] + (LAMP.coreHi[q] - LAMP.edgeHi[q]) * u - foot) * LAMP_CURVE[s];
      px = px << 8 | Math.min(255, q === 2 ? plain + (Math.max(glow, plain * .72) - plain) * lamp : Math.max(plain, plain + (glow - plain) * lamp));
    }
    return px >>> 0;
  };

  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    out[i] = lit(i, cast[i], x, y);
  }
}
