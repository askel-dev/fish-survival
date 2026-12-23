import { near, far } from './mist';
import { fineNet, grain, slides, wideNet } from './sea';
import { gaps, spots } from './shade';
import type { Slid } from './slid';

/*
 * The noise the water, the mist and the leaves' shade are made of, as the card keeps it (card.ts): a pile of tiles 256
 * square, each pixel with the next ones across, down and aslant, so one look is enough to slide it by parts of a pixel.
 */
const N = 256, M = N - 1;
const layers: Uint8Array[] = [];
/** Where a tile begins in the pile. A tall one takes two. */
const layer = (from: Uint8Array): number => {
  const at = layers.indexOf(from);
  if (at >= 0) return at;
  for (let k = 0; k < from.length; k += N * N) layers.push(k ? from.subarray(k) : from);
  return layers.length - from.length / N / N;
};
/** A smaller square tile, over and over. */
const spread = (px: Uint8Array): Uint8Array => { const w = Math.sqrt(px.length); return Uint8Array.from({ length: N * N }, (_, i) => px[(i >> 8) % w * w + (i & M) % w]); };

let slots = 0;
/** Everything that slides: which tile it is, and where its turns (`Slid.slots`) begin among all of them. */
export const SLIDES = Object.fromEntries(Object.entries({ ...slides, near, far }).map(([name, slide]) => {
  const at = slots;
  slots += slide.every;
  return [name, { slide, at, layer: layer(slide.from) }];
})) as Record<keyof typeof slides | 'near' | 'far', { slide: Slid; at: number; layer: number }>;
export const SLOTS = slots;
/** The tiles that are read as they are. */
export const LAYER = { waves: layer(slides.swell.from), ripples: layer(slides.stirA.from), grain: layer(grain), wideNet: layer(wideNet), fineNet: layer(fineNet), spots: layer(spread(spots)), gaps: layer(spread(gaps)) } as const;

/** The pile, four bytes to a pixel, and how many tiles are in it. */
export function noisePile(): { px: Uint8Array; deep: number } {
  const px = new Uint8Array(layers.length * N * N * 4);
  layers.forEach((from, z) => {
    // Under the last row of a tall tile's first half comes the first of its second, and under that one's the first again.
    const tall = layers[z + 1]?.buffer === from.buffer ? layers[z + 1] : from.byteOffset ? layers[z - 1] : from;
    for (let y = 0, o = z * N * N * 4; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
      const next = y < M ? from : tall, down = (y + 1 & M) * N, right = x + 1 & M;
      px[o] = from[y * N + x]; px[o + 1] = from[y * N + right]; px[o + 2] = next[down + x]; px[o + 3] = next[down + right];
    }
  });
  return { px, deep: layers.length };
}
