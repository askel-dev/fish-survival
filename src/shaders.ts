import { RISES } from './glow';
import { MIST, WISPS } from './mist';
import { LAYER, SLIDES, SLOTS } from './noise';
import { GUST, LATE } from './wind';

/*
 * What every shader of the card (card.ts) starts from: the frame's numbers, the noise, the tables, and where things are.
 *
 * All of the art is drawn at its own size, a pixel to an art pixel, row 0 at the top. A pixel holds, besides its colour,
 * how it takes the light (`class`, a colour's alpha: kit.ts), what was drawn last there (`rank`), and how far right and
 * down of the whole pixel its true place is, in the screen's own pixels (`rest`). The last pass (shaders-light.ts) moves
 * each pixel by its rest, so the art stays square and only where it stands is finer.
 */

/** Ranks go up with what is over what: beds from 1, then what swims, the water's own foam and glints, what is laid on the water, the land and what stands on it, and last what is drawn over everything. */
export const RANK = { swim: 16384, skin: 24576, laid: 24577, land: 32768, over: 60000 } as const;
/** In a pixel's flags: it stands and keeps the light it was given; it lies on the water, over any shadow on the bed; it lies over everything, the shadows of what stands too. */
export const FLAG = { raised: 32, laid: 64, over: 128 } as const;
/** In the flags of a pixel in the water: a player's animal. As long as it is no deeper than `TOP`, nothing on the water's skin lies over it: no glint, no foam. */
export const CLEAR = 32, TOP = 40;
/** Glows and lamps to a frame at most. */
export const GLOWS = 160, LAMPS = 4;

/** The frame's numbers: four to a name, floats or whole ones. `card.ts` writes them in this order. */
export const FRAME = {
  /** The view's corner in the world, and its size. */
  view: 'ivec4',
  /** Screen pixels to an art pixel, the whole ones the picture is moved by, and how high the page is. */
  page: 'ivec4',
  /** The part of an art pixel the corner is at, in screen pixels; the seconds. */
  slide: 'vec4',
  /** Where a shadow's tip falls for each row of height, and how much sun comes down through a tree. */
  sun: 'vec4',
  /** Glows, lamps, whether there is mist, and whether the pond is near. */
  many: 'ivec4',
  /** `Env`: night, dark, lamp, mist; then bend, grey, fade of the reef. */
  hour: 'vec4', eyes: 'vec4',
  /** What black and white become (light.ts, `Inks`). */
  lo: 'vec4', hi: 'vec4', inkShade: 'vec4', inkSea: 'vec4', inkSpot: 'vec4',
  /** How far the clouds have slid, how much they take, and that again as the ground feels it. */
  cloud: 'vec4',
  /** The lighthouse: where, and which way; then the first point of the light round things, and how bright the beam is. */
  beam: 'vec4', lights: 'vec4',
  /** Its light in a match (sweep.ts), if there is one: where the glass is, then which way it points, as long as it is strong. */
  sweep: 'vec4',
  /** The waves' crests, the glints, the net of light, and noon. */
  water: 'vec4', glint: 'vec4', lip: 'vec4',
  /** The moon's glade: how bright, how wide, and where; then how tall, and how bright the moon. */
  glade: 'vec4', moon: 'vec4',
  /** Clocks: whole beats, kept small, and the rest of one. */
  beats: 'ivec4', beats2: 'ivec4', parts: 'vec4', parts2: 'vec4',
  /** Turns of the slow swings, all under a whole one: the wind's, the trees', what grows in the sea, the rocks' foam, and the water over a fish. */
  wind: 'vec4', trees: 'vec4', rocking: 'vec4', foam: 'vec4', bent: 'vec4',
  /** How far the leaves' spots of sun have slid. */
  dapple: 'vec4',
  /** The mist's colours, and how thick it must be to show. */
  pale: 'vec4', top: 'vec4',
  /** What the glows cover of the view. */
  stirred: 'ivec4',
} as const;
export type Field = keyof typeof FRAME;
export const SLOTS_AT = Object.keys(FRAME).length, LAMPS_AT = SLOTS_AT + SLOTS, GLOWS_AT = LAMPS_AT + LAMPS * 3, FRAME_SIZE = GLOWS_AT + GLOWS;

export const f = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));
export const vec3 = (c: readonly number[], by = 1): string => `vec3(${c.map(v => f(v * by)).join(',')})`;
const name = (s: string): string => s.replace(/[A-Z]/g, c => '_' + c).toUpperCase();

/** Rows of the texture of tables, 256 wide. The deep's patches have a number for each of four amounts missing of its bands (`patchOf`) to a row. */
export const PATCHES = 28, ROW = { stir: 0, glass: 1, shore: 2, surf: 3, gusts: 4, mist: 5, patches: 7, sprites: 7 + PATCHES } as const;
/** Four-number records to a sprite. */
export const RECORD = 6;

export const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D; precision highp usampler2DArray;
layout(std140) uniform Frame { ${Object.entries(FRAME).map(([n, t]) => `${t} ${n};`).join(' ')} vec4 slots[${SLOTS}]; vec4 lamps[${LAMPS * 3}]; vec4 glows[${GLOWS}]; };
uniform usampler2DArray noise;
uniform sampler2D tables;
uniform usampler2D art, ground, shore;
#define NIGHT hour.x
#define DARK hour.y
#define TIME slide.z
#define FINE page.x
${Object.entries(SLIDES).map(([n, s]) => `const ivec4 ${name(n)} = ivec4(${s.layer}, ${s.at}, ${s.slide.every - 1}, ${s.slide.from.length / 256 - 1});`).join('\n')}
${Object.entries(LAYER).map(([n, z]) => `const int ${name(n)}_TILE = ${z};`).join('\n')}
float hash(int x, int y) {
  uint h = uint(x) * 374761393u + uint(y) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float(h ^ (h >> 16)) / 4294967296.;
}
float smoothly(float t) { t = clamp(t, 0., 1.); return t * t * (3. - 2. * t); }
vec4 table(int row, int k) { return texelFetch(tables, ivec2(k, row), 0); }
float rises(int deep) { return exp(-float(deep) / ${f(-255 / Math.log(RISES[255]))}); }
/** A tile of noise, and with it the next pixel across, down and aslant. */
vec4 tile(int layer, int x, int y) { return vec4(texelFetch(noise, ivec3(x & 255, y & 255, layer), 0)); }
/** A sliding tile (slid.ts) at a pixel of it, 0 to 255. */
float slid(ivec4 s, int x, int y) {
  y &= s.w;
  vec4 at = slots[s.y + (((y & ~15) | (y * 13 & 15)) & s.z)];
  int ix = int(at.x), iy = y + (ix >> 8) & s.w, uv = int(at.y);
  float u = float(uv & 511), v = float(uv >> 9), a = 256. - u, b = 256. - v;
  return roundEven(clamp(at.w + dot(tile(s.x + (iy >> 8), x + ix, iy), vec4(a * b, u * b, a * v, u * v)) * at.z, 0., 255.));
}
uvec4 groundAt(ivec2 w) { return texelFetch(ground, w & textureSize(ground, 0) - 1, 0); }
/** How far from the shore + 128, what grows there, how much of the deep's bands is missing, and how much of a wave the brook leaves. */
uvec4 shoreAt(ivec2 w) { return texelFetch(shore, w & textureSize(shore, 0) - 1, 0); }
int five(int v) { return v << 27 >> 27; }
/** So many screen pixels in whole art pixels, a half going up. */
int nearest(int v) { return (2 * v + FINE * 8193) / (2 * FINE) - 4096; }
float byte(int v) { return float(v & 255) / 255.; }
int whole(float v) { return int(v * 255. + .5); }
ivec4 whole(vec4 v) { return ivec4(v * 255. + .5); }
/** A rank, how far right and down of its pixel something is, its flags and, for a fish, which of its rows it is: as two pixels' worth of bytes. */
vec4 ranked(int rank, ivec2 rest, int row) { return vec4(byte(rank >> 8), byte(rank), byte((rest.x & 31) | row << 5), 1.); }
vec4 classed(int kind, ivec2 rest, int flags, int tone) { return vec4(byte(kind), byte((rest.y & 31) | flags), byte(tone), 1.); }
`;

export const FINELY = `
/** The screen pixel of the view a place in it falls on. */
ivec2 fine(vec2 at) { return ivec2(floor(at * float(FINE) - slide.xy + .5)) + page.yz; }
`;
export const VERTEX = FINELY + `
/** A place in the view, in art pixels, and a corner of the box being drawn. */
vec4 place(vec2 at) { return vec4(at / vec2(view.zw) * 2. - 1., 0., 1.); }
vec2 corner() { return vec2(gl_VertexID & 1, gl_VertexID >> 1); }
const vec4 NOWHERE = vec4(2., 2., 2., 1.);
vec4 boxed(ivec2 lo, ivec2 hi) {
  return any(greaterThanEqual(lo, view.zw)) || any(lessThanEqual(hi, ivec2(0))) ? NOWHERE : place(mix(vec2(lo), vec2(hi), corner()));
}
`;

/** Something set down in the world: `Row` (card-art.ts) says what each number is. */
export const THING = `
layout(location = 0) in vec4 a0;
layout(location = 1) in vec4 a1;
layout(location = 2) in vec4 a2;
vec4 record(int s, int k) { int at = s * ${RECORD} + k; return table(${ROW.sprites} + (at >> 8), at & 255); }
int pose() { return int(a1.x) + (int(floor(TIME * a1.z + a1.w)) & int(a1.y) - 1); }
/** Its place in the world, and in the view. */
vec2 spot() { return a0.xy + a0.zw; }
vec2 seen() { return a0.xy - vec2(view.xy) + a0.zw; }
/** Seconds since a front of the wind (wind.ts) passed a spot, by the clock along its row, and how hard it was; very long if the turn was let go by or is still to come. */
vec2 passed(float u) {
  float n = floor(u / ${f(GUST.every)}), since;
  vec2 gust = table(${ROW.gusts}, int(n) & ${GUST.many - 1}).xy;
  since = u - n * ${f(GUST.every)} - gust.y;
  return vec2(since < 0. || gust.x == 0. ? 99. : since, gust.x);
}
/** How a gust goes, \`s\` seconds after it hits: up at once, a second push, then away. */
float swellOf(float s) { return s < .28 ? s / .28 : s < .8 ? 1. : s < 1.5 ? 1. - (s - .8) * .8 : .44 * (1. - (s - 1.5) / ${f(GUST.last - 1.5)}); }
float rowOf(vec2 at) { return 3.2 - sin(at.y * .0095 + .6) * .5 - sin(at.y * .027) * .14 - at.x / ${f(GUST.pace)}; }
/** How hard the wind leans on a spot, -1 to 1 and a little over in a gust: what is small and bends at once (grass, reeds, bushes) asks this. */
float windAt(vec2 at) {
  float row = rowOf(at), calm = .55 + .45 * sin(wind.x + at.x * .0012);
  vec2 g = passed(trees.w + row);
  float w = (.12 + .34 * sin(wind.y + row * 1.5 + sin(at.y * .02) * 1.2) + .12 * sin(wind.z + at.x * .06 + at.y * .045)) * calm;
  if (g.x < ${f(GUST.last)}) { float k = swellOf(g.x) * smoothly(g.x / .4) * g.y; return w * (1. - k) + k * (.92 + .22 * sin(wind.w + at.x * .21 + at.y * .13)); }
  if (g.x < ${f(GUST.last + 1)}) { float s = sin((g.x - ${f(GUST.last)}) * 3.14159265); w -= s * s * .4 * g.y; }
  return w;
}
/**
 * The same for a tree, \`ago\` seconds back. It is heavy: it swings slower than the grass, takes most of a second to give to a
 * gust, comes back past upright once and settles, all before the soonest the next can come.
 */
float treeAt(vec2 at, float ago) {
  float row = rowOf(at) - ago, calm = .55 + .45 * sin(wind.x - ago * .13 + at.x * .0012);
  vec2 g = passed(trees.w + row);
  float w = (.1 + .3 * sin(trees.x + row * 1.05 + sin(at.y * .02) * 1.2) + .08 * sin(trees.y - ago * 1.9 + at.x * .06 + at.y * .045)) * calm;
  if (g.x >= 4.) return w;
  float k = smoothly(g.x / .9) * (1. - smoothly((g.x - 1.2) / 1.9)) * g.y, s = g.x > 2.7 ? sin((g.x - 2.7) / 1.3 * 3.14159265) : 0.;
  return w * (1. - k) + k * (.92 + .08 * sin(trees.z - ago * 2.7 + at.x * .21 + at.y * .13)) - s * s * .26 * g.y;
}
/** How far the wind leans it at its top: as its trunk has it, and as its top does. */
vec2 leanOf(float ay) {
  if (a2.x == 0.) return vec2(0.);
  vec2 at = spot();
  if (ay < 40.) return vec2(windAt(at) * a2.x);
  return vec2(treeAt(at, 0.), treeAt(at, ${f(LATE)})) * a2.x;
}
float rocked() { vec2 at = spot(); return sin(rocking.x + at.x * .05 + at.y * .03); }
`;

/** How far a row of what sways is leant, \`high\` over its foot, by \`lean\` at its trunk and its top. */
export const LEANT = `
float leant(vec2 lean, float high, float ay) { if (lean == vec2(0.)) return 0.; float u = high / ay; return (lean.x + (lean.y - lean.x) * u) * pow(max(0., u), 1.6); }
`;

/** The mist (mist.ts) over a pixel whose water is \`deep\`, 0 on land: how thick, from 0, or -1 for none; and whether it is the lit upper side of a bank there. */
export const MISTED = `
const int WISPS[16] = int[16](${WISPS.join(',')});
ivec2 mistAt(ivec2 w, int deep) {
  ivec2 q = w >> 1;
  float a = slid(NEAR, q.x, q.y);
  int n = int(a) * 5 + int(slid(FAR, q.x * 3 >> 1, q.y)) * 3, less = 0;
  if (float(n) <= pale.w) return ivec2(-1, 0);
  uvec4 s = shoreAt(w);
  if (deep > 0) less = max(0, 44 - (int(s.r) - 128));
  else less = s.g == 1u ? 34 : s.g == 3u ? 52 : s.g == 2u ? 84 : 46;
  float much = float(n - less * ${MIST.eighths}) - pale.w;
  if (much <= 0.) return ivec2(-1, 0);
  int over = min(int(much), ${MIST.most});
  return ivec2(over, over > ${MIST.heaped} && slid(NEAR, q.x, q.y - 2) < a - 9. ? 1 : 0);
}
/** What so much mist does: how much of it lies over what is there, how much of the shade it hides, and how far up it comes. */
vec3 mistOf(int thick) { return table(${ROW.mist} + (thick >> 8), thick & 255).xyz; }
`;
