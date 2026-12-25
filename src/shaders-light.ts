import { BEAM, CELL, FIRST, HANGS, LEVELS, PURE, SELF } from './glow';
import { CLOUD_BY, LAMP, LAMP_WET } from './light';
import { CLOUD } from './shade';
import { COMMON, FLAG, RANK, f, vec3 } from './shaders';
import { SHINES } from './shaders-scene';
import { SWEEP } from './sweep';

/*
 * The hour's light and the lamps over the picture, and the picture on the page, a screen pixel at a time. Every art pixel
 * stays one flat square, but it stands where it truly is, and shade and lamplight fall smoothly over it.
 *
 * Most of the picture stands still, with nothing beside it that doesn't, and is lit the same all over a pixel: that is
 * done once to an art pixel (`lightFragment`), and the page only copies it. All that is known of each is packed into four
 * numbers, for the page to look round in where the picture moves (`pageFragment`).
 */
/**
 * What is known of the shadow on a pixel: it lies here; it is a tree's, and lets the sun through in spots; it lies on the
 * sea's bed, so never on the land beside it. The top three bits are how soft: how many eighths of it are missing.
 */
const ON = 1 << 10, LEAFY = 1 << 11, BED = 1 << 12, SOFT = 13;

/**
 * The light that goes round in a match (sweep.ts), a warm, pale gold. Blue water would turn it green, so `warms` is how much of
 * a colour's own it takes, and `blue` how much more of water's. `on` is how much of what it falls on it lights up, `night` more
 * of that after dark, `haze` what of it hangs in the air, and `deep` more of that the darker it is under it: there it has
 * nothing to light up. Past `fades` it ends; no water that is played in is as far off.
 */
const GOLD = { rgb: [1, .9, .64], warms: .2, blue: .55, on: .3, night: .3, haze: .06, deep: 1.7, fades: [490, 680] } as const;
/** How far the rays of the glint on its glass go as it points at whoever is watching, and how near south that is, as a cosine. */
const GLINT = { rays: 10, south: .95 } as const;

const LIT = `
uniform sampler2D sky, shine;
${SHINES}
/** The sun through leaves: two loose squares of spots, one sliding over the other, on whole levels. */
float sunAt(ivec2 w) {
  vec4 a = tile(SPOTS_TILE, w.x + int(dapple.x), w.y), b = tile(GAPS_TILE, w.x + int(dapple.z) % 1000, w.y + int(dapple.z) / 1000);
  float s = mix(a.x, a.y, dapple.y), u = floor(dapple.w) / 4096., v = fract(dapple.w), g = mix(mix(b.x, b.y, u), mix(b.z, b.w, u), v);
  return floor(s * g * sun.z * 255.) / 255.;
}
/** What a spot of colour \`on\` gives back of the light of what shines (glow.ts): the things \`about\` it, and the lighthouse. \`at\` is in art pixels of the view. */
vec3 shone(vec3 on, vec3 about, vec2 at) {
  vec3 light = (on + ${f(HANGS)}) * about;
  if (lights.z > 0.) {
    vec2 d = (at - beam.xy) * vec2(1., 1.2);
    float along = abs(dot(d, beam.zw)), u = (d.x * beam.w - d.y * beam.z) / (${f(BEAM.wide)} + along * ${f(BEAM.opens)}), side = max(0., 1. - u * u);
    light += (on * ${vec3(BEAM.rgb, BEAM.k)} + ${vec3(BEAM.haze)}) * side * side * max(0., 1. - along / ${f(BEAM.far)}) * lights.z;
  }
  return light;
}
/** How deep a spot of the view is in the light that goes round, as \`lightAt\` in sweep.ts has it, and how far out. */
vec2 sweptAt(vec2 at) {
  vec2 d = (at - sweep.xy) * vec2(1., ${f(SWEEP.squash)}), way = normalize(sweep.zw);
  float along = dot(d, way);
  return vec2(along < 0. ? along : 1. - abs(d.y * way.x - d.x * way.y) / (${f(SWEEP.wide)} + along * ${f(SWEEP.opens)}), along);
}
/** How bright the glint on its glass is, 0 to 1. */
float glinting() { return smoothstep(${f(GLINT.south)}, 1., sweep.w); }
/** What that light makes of a spot that is \`plain\` without it, and \`on\` in full daylight. Its edges are sharp, so that everybody sees who is in it. */
vec3 swept(vec3 plain, vec3 on, vec2 at) {
  if (sweep.zw == vec2(0.)) return plain;
  float strong = length(sweep.zw), rays = glinting() * ${f(GLINT.rays)};
  ivec2 q = abs(ivec2(floor(at - sweep.xy)));
  int longest = max(q.x, q.y), least = min(q.x, q.y);
  if (longest < 12 && ((least == 0 && float(longest) < rays) || (least == longest && float(longest) < rays * .45))) return mix(vec3(1., .99, .9), vec3(1., .86, .5), float(longest) / ${f(GLINT.rays)});
  vec2 s = sweptAt(at);
  if (s.x <= 0.) return plain;
  const vec3 LIGHT = vec3(.3, .59, .11), HUE = ${vec3(GOLD.rgb)};
  float by = strong * smoothstep(0., .05, s.x) * (.6 + .4 * s.x) * smoothstep(0., 12., s.y) * (1. - smoothstep(${f(GOLD.fades[0])}, ${f(GOLD.fades[1])}, s.y));
  float dark = 1. - dot(on, LIGHT), warms = by * (${f(GOLD.warms)} + ${f(GOLD.blue)} * clamp((max(on.g, on.b) - on.r) * 3., 0., 1.));
  vec3 warm = HUE * (dot(plain, LIGHT) * 1.2), lights = mix(on, vec3(1. - dark), .5);
  return mix(plain, warm, warms) + HUE * (lights * (${f(GOLD.on)} + ${f(GOLD.night)} * DARK) + ${f(GOLD.haze)} * (1. + ${f(GOLD.deep)} * dark * dark)) * by;
}
/**
 * A colour of the picture as the hour and the lamps make it. \`k\` is what is known of the pixel it comes from, \`fall\` the
 * shadow on it, \`q\` the pixel it is seen at and \`at\` just where in the view.
 */
vec3 lit(uvec4 k, int fall, ivec2 q, vec2 at) {
  int a = int(k.z >> 24), flags = int(k.w);
  vec3 c = vec3(uvec3(k.z, k.z >> 8, k.z >> 16) & 255u) / 255.;
  float own = 0., t = float(k.y >> 24) / 255.;
  if (shines(a)) { own = float(a - ${FIRST - 1}) / ${f(LEVELS)}; a = 255; }
  bool wet = (flags & 1) != 0, raised = (flags & 2) != 0, given = (flags & 6) != 0;
  // A shadow on the bed reaches neither the land nor what is drawn over everything, not even with an edge of it from the next pixel.
  if (given || ((fall & ${BED}) != 0 && (!wet || k.x >> 16 >= ${RANK.over}u))) fall = 0;
  if (a < 253 || (a == 253 && fall == 0)) return c;
  vec3 grey = vec3(dot(c, vec3(.3, .59, .11))), curve = pow(mix(c, grey, eyes.y), vec3(eyes.x)), plain = lo.rgb + (hi.rgb - lo.rgb) * curve, light = hi.rgb;
  if (a == 254) return mix(plain, c, hour.z);
  float veil = given ? 0. : t, soft = float(fall >> ${SOFT}) / 8.;
  vec3 open = given || cloud.z <= 0. || (fall != 0 && soft == 0.) ? hi.rgb : mix(hi.rgb, inkShade.rgb, texture(sky, (vec2(q) + cloud.xy + .5) / ${f(CLOUD)}).r * cloud.z * (1. - veil));
  if (fall != 0) {
    float sunny = (fall & ${LEAFY}) != 0 ? sunAt(q + view.xy) : 0.;
    light = mix(mix(mix(wet ? inkSea.rgb : inkShade.rgb, wet ? hi.rgb : inkSpot.rgb, sunny), hi.rgb, veil), open, soft);
  } else if (raised) light = mix(hi.rgb, inkShade.rgb, t * ${f(CLOUD_BY)});
  else light = open;
  plain = lo.rgb + (light - lo.rgb) * curve;
  if (DARK > 0.) {
    vec4 about = texture(shine, ((at + lights.xy) / ${f(CELL)} + .5) / vec2(textureSize(shine, 0)));
    plain += shone(c, about.rgb * (raised ? .35 : 1.), at);
    plain = mix(plain, clamp(mix(grey, c, ${f(PURE)}) * ${f(SELF)}, 0., 1.), own * about.a);
  }
  plain = swept(plain, c, at);
  float near = float(k.y >> 16 & 255u) / 255.;
  if (!raised && wet) near = max(0., near - ${f(LAMP_WET)});
  if (near > 0.) {
    vec3 foot = mix(${vec3(LAMP.edgeLo, 1 / 255)}, ${vec3(LAMP.coreLo, 1 / 255)}, near), glow = mix(foot, mix(${vec3(LAMP.edgeHi, 1 / 255)}, ${vec3(LAMP.coreHi, 1 / 255)}, near), pow(c, vec3(.9)));
    float by = pow(near, .8) * hour.z;
    // A lamp never takes light away, but it may warm a blue.
    plain = vec3(max(plain.rg, mix(plain.rg, glow.rg, by)), mix(plain.b, max(glow.b, plain.b * .72), by));
  }
  return min(plain, 1.);
}
`;

/** Lights every pixel of the picture that is one flat colour, and packs up what is known of each: its rank and the row of a fish it is, over its rest; the shadow on it, over how near a lamp is and its tone; its colour; and whether it is wet, stands, or takes no shade, or that it is lit already, and its colour then. */
export const lightFragment = COMMON + LIT + `
uniform sampler2D sea0, sea1, sea2, cast0, cast1;
out uvec4 o0;
int shadeAt(ivec2 p) {
  ivec2 c = whole(texelFetch(cast1, p, 0)).rg;
  if (c.r == 255) return 0;
  int from = c.r < 64 ? 0 : 64;
  ivec4 a = whole(texelFetch(cast0, p, 0)) - from;
  int x = a.x > 0 ? a.x : -a.y, y = a.z > 0 ? a.z : -a.w;
  return (x & 31) | (y & 31) << 5 | ${ON} | (c.r == 1 ? ${LEAFY} : from > 0 ? ${BED} | c.r - 64 << ${SOFT} : 0);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec4 c = whole(texelFetch(sea0, p, 0)), r = whole(texelFetch(sea1, p, 0)), s = whole(texelFetch(sea2, p, 0));
  bool wet = groundAt(p + view.xy).a > 0u, stirs = false;
  int fall = shadeAt(p), rank = r.r << 8 | r.g, near = 0;
  if (rank == 0 && !wet) rank = ${RANK.land};
  // Quiet the scenery without dimming the shoals, attack lane or anything drawn over the water.
  if (eyes.z > 0. && (rank < ${RANK.swim} || (rank >= ${RANK.land} && rank < ${RANK.over}))) {
    float grey = dot(vec3(c.rgb), vec3(.3, .59, .11));
    c.rgb = ivec3(mix(vec3(c.rgb), grey * vec3(.64, .81, .95), eyes.z));
  }
  // What lies on the water is over a shadow on the bed, not in it.
  bool raised = (s.g & ${FLAG.raised}) != 0, free = (s.g & ${FLAG.laid}) != 0 && whole(texelFetch(cast1, p, 0).g) == 0;
  for (int n = 0; n < many.y; n++) {
    ivec4 l = ivec4(lamps[n * 3 + 1]);
    ivec2 size = l.zw >> 12, from = l.zw & 4095, q = p - l.xy;
    if (all(greaterThanEqual(q, ivec2(0))) && all(lessThan(q, size))) near = max(near, min(255, int(texelFetch(art, from + q, 0).r) * int(lamps[n * 3 + 2].x) >> 8));
  }
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(p + ivec2(x, y), ivec2(0), view.zw - 1);
    if ((whole(texelFetch(sea1, q, 0).b) & 31) != 0 || (whole(texelFetch(sea2, q, 0).g) & 31) != 0 || (shadeAt(q) & 1023) != 0) stirs = true;
  }
  o0 = uvec4(rank << 16 | r.b >> 5 << 10 | (s.g & 31) << 5 | (r.b & 31), fall | near << 16 | s.b << 24, c.r | c.g << 8 | c.b << 16 | s.r << 24, (wet ? 1 : 0) | (raised ? 2 : 0) | (free ? 4 : 0));
  bool flat_ = !stirs;
  if (flat_ && DARK > 0. && s.r != 254 && s.r != 253) {
    // The light round things changes over a pixel: only where there is none of it is the pixel all one.
    vec2 size = vec2(textureSize(shine, 0)), at = (vec2(p) + lights.xy) / ${f(CELL)} + .5;
    vec3 about = texture(shine, at / size).rgb + texture(shine, (at + ${f(1 / CELL)}) / size).rgb + texture(shine, (at + vec2(${f(1 / CELL)}, 0.)) / size).rgb + texture(shine, (at + vec2(0., ${f(1 / CELL)})) / size).rgb;
    vec2 d = (vec2(p) + .5 - beam.xy) * vec2(1., 1.2);
    bool lies = lights.z > 0. && abs(d.x * beam.w - d.y * beam.z) - 1.5 < ${f(BEAM.wide)} + (abs(dot(d, beam.zw)) + 1.5) * ${f(BEAM.opens)};
    flat_ = !lies && about == vec3(0.) && !shines(s.r);
  }
  // By day too, the edge of the light that goes round runs through a pixel.
  if (flat_ && sweep.zw != vec2(0.) && (sweptAt(vec2(p) + .5).x > -.25 || (glinting() > 0. && distance(vec2(p), sweep.xy) < 12.))) flat_ = false;
  if ((fall & ${ON}) == 0) fall = 0;
  // Its light then goes where the rest was, whole, or the page would round it another way. The last ten bits of the first two stay empty: no pixel beside it takes it for one that has moved.
  if (flat_) { uvec3 c = floatBitsToUint(lit(o0, fall, p, vec2(p))); o0 = uvec4(c.gb & ~1023u, c.r, o0.w | 8u | (c.g & 1023u) << 4 | (c.b & 1023u) << 14); }
}`;

/** The page. Where the picture stands still it is only copied; elsewhere whatever truly lies here, of what is drawn at this pixel and round it, is looked for: the highest in rank that reaches so far. */
export const pageFragment = COMMON + LIT + `
uniform usampler2D packed_;
out vec4 color;
ivec2 off(int v) { return ivec2(v << 27 >> 27, v << 22 >> 27); }
bool within(ivec2 p) { return p.x >= 0 && p.y >= 0 && p.x < FINE && p.y < FINE; }
/** Whether what is drawn at \`n\` goes over what is at \`m\`. A fish and a reflection are drawn in rows, each over the one before, and each pixel over the one before it. */
bool tops(int k, ivec2 n, int j, ivec2 m) {
  int a = k >> 16 & 65535, b = j >> 16 & 65535;
  if (a != b || a < ${RANK.swim} || a >= ${RANK.land}) return a > b;
  int d = a < ${RANK.skin} ? ((k >> 10 & 7) - (j >> 10 & 7)) << 29 >> 29 : n.y - m.y;
  return d != 0 ? d > 0 : n.x > m.x;
}
/** The pixel this one lies towards, from a pixel that has moved by \`r\`. */
ivec2 beside(ivec2 q, ivec2 u, ivec2 r) { return clamp(q + ivec2(greaterThanEqual(u, r + FINE)) - ivec2(lessThan(u, r)), ivec2(0), view.zw - 1); }
void main() {
  ivec2 p = ivec2(int(gl_FragCoord.x), page.w - 1 - int(gl_FragCoord.y)) + page.yz, q = p / FINE;
  uvec4 own = texelFetch(packed_, q, 0), top_ = own;
  if ((own.w & 8u) != 0u) { color = vec4(uintBitsToFloat(uvec3(own.z, own.x | own.w >> 4 & 1023u, own.y | own.w >> 14 & 1023u)), 1.); return; }
  int me = int(own.x), shadow = int(own.y & 65535u), fall = shadow, best = me;
  ivec2 u = p - q * FINE, r = off(me), s = off(shadow), win = q;
  bool found = within(u - r), here = (own.w & 1u) != 0u;
  if (!within(u - s)) fall = 0;
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 d = ivec2(a, b), n = q + d;
    if (d == ivec2(0) || n.x < 0 || n.y < 0 || n.x >= view.z || n.y >= view.w) continue;
    uvec4 k = texelFetch(packed_, n, 0);
    int v = int(k.x), c = int(k.y & 65535u);
    if ((v & 1023) != 0 && ((v >> 16 & 65535) > ${RANK.land} || here) && within(u - d * FINE - off(v)) && (!found || tops(v, n, best, win))) { found = true; best = v; win = n; top_ = k; }
    if ((fall & ${ON}) == 0 && (c & ${ON}) != 0 && (c & 1023) != 0 && within(u - d * FINE - off(c))) fall = c;
  }
  if (!found) {
    // It has moved off, and nothing has come: what is on the side it left, if that lies under it.
    ivec2 n = beside(q, u, r);
    uvec4 k = texelFetch(packed_, n, 0);
    if (tops(me, q, int(k.x), n)) top_ = k;
  }
  if ((fall & ${ON}) == 0 && (shadow & ${ON}) != 0) fall = int(texelFetch(packed_, beside(q, u, s), 0).y & 65535u);
  if ((fall & ${ON}) == 0) fall = 0;
  color = vec4(lit(top_, fall, q, vec2(p) / float(FINE)), 1.);
}`;
export const pageVertex = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;
