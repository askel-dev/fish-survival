import { MAT } from './fish-above-plans';
import { BLUES, FORE, LIGHT, TONES } from './fish-above';
import { FIRST, LEVELS } from './glow';
import { SHARK, BACK, EDGE, EYE, GOLD_BACK, GOLD_EDGE, GOLD_EYE, RIM } from './shark-above';
import { COMMON, FINELY, VERTEX, f } from './shaders';
import { WET_OUT, SHADE_OUT, colour } from './shaders-scene';
import type { Color } from './kit';
import { P } from './palette';

/*
 * What swims, on the card. A fish is first laid out straight up and down the page on a sheet of its own, what it is made
 * of and its tone at each pixel (`body`), so that each pixel can see its neighbours when the fish is drawn from there
 * (`skin`). fish-above.ts and shark-above.ts can draw the two in plain code as well, for a picture of one at another size.
 */

/** Numbers to a fish in `Card.fish`: eight times four. */
export const FISH = 32;
const FISHES = `
layout(location = 0) in vec4 f0; layout(location = 1) in vec4 f1; layout(location = 2) in vec4 f2; layout(location = 3) in vec4 f3;
layout(location = 4) in vec4 f4; layout(location = 5) in vec4 f5; layout(location = 6) in vec4 f6; layout(location = 7) in vec4 f7;
`;
/** Where it is and which way it faces; its box about its middle; where that lies on the sheet, whether it is mirrored, and where its plan begins; its wave: how far through, how high, how early, how many; its turn, its length, half its width, and how many frames on it is; its plan's width and height, what its skin is like, and its seed; how the water bends it and washes it, which blue, and how deep; how much it shines, its rank and turn, and whether its parts shine. */
const OWN = Array.from({ length: 8 }, (_, k) => `flat VARY vec4 g${k};`).join(' ') + '\n';
const HAND = Array.from({ length: 8 }, (_, k) => `g${k} = f${k};`).join(' ');
const SHEETS = `
uniform usampler2D sheets;
uvec4 sheet(int at) { return texelFetch(sheets, ivec2(at & 2047, at >> 11), 0); }
`;

export const bodyPlanVertex = COMMON + FISHES + OWN.replaceAll('VARY', 'out') + `
uniform vec2 cellSize;
void main() {
  ${HAND}
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4((f2.xy + c * (f1.zw - f1.xy + 1.)) / cellSize * 2. - 1., 0., 1.);
}`;
export const bodyPlanFragment = COMMON + OWN.replaceAll('VARY', 'in') + SHEETS + `
out vec4 o0;
/** How far off its straight line the spine is, \`x\` along it. */
float bow(float x) { float m = (x - g4.y / 2.) / (g4.y / 2.); return g3.y * pow(clamp(x / g4.y, 0., 1.4), g3.z) * sin(g3.x - g3.w * x) + g4.x * m * m; }
float noiseAt(float x, float y) {
  vec2 i = floor(vec2(x, y)), u = vec2(x, y) - i; u = u * u * (3. - 2. * u);
  ivec2 k = ivec2(i);
  float a = hash(k.x, k.y), b = hash(k.x + 1, k.y), c = hash(k.x, k.y + 1), d = hash(k.x + 1, k.y + 1);
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y;
}
void main() {
  vec2 d = floor(gl_FragCoord.xy) - g2.xy + g1.xy;
  float cs = g0.z, sn = g0.w, way = g2.z, len = g4.y, half_ = g4.z, x = len / 2. - (d.x * cs + d.y * sn), v = (-d.x * sn + d.y * cs) * way;
  if (x < -1. || x >= len) discard;
  float at = float(int((x + ${f(FORE)}) * 2.)) / 2. - ${f(FORE)}, slope = bow(at + .5) - bow(at - .5), w = (v - bow(at)) / sqrt(1. + slope * slope) + half_;
  if (w < 0.) discard;
  int ty = int(w * 4.), tw = int(g5.x);
  if (ty >= int(g5.y)) discard;
  uvec4 s = sheet(int(g2.w) + ${MAT.count * TONES + MAT.count} + int(g4.w) * tw * int(g5.y) + ty * tw + int((x + 1.) * 4.));
  int m = int(s.r);
  if (m == 0) discard;
  float l = float(int(s.g) - 128) * (-sn * ${f(LIGHT[0])} + cs * ${f(LIGHT[1])}) * way * .01 + float(int(s.b) - 128) * (cs * ${f(LIGHT[0])} + sn * ${f(LIGHT[1])}) * .01, grain = g5.z;
  if (grain != 0.) {
    float y = w - half_;
    bool bare = grain < 0.; grain = abs(grain);
    if (m == ${MAT.fin}) {
      float stalk = len * .68, rays = 5. + len * .12, q = x > stalk ? y / max(3., x - stalk + 3.) * rays : (x + abs(y) * .35) * .34;
      l += (fract(q) < .36 ? -.3 : .1) * grain;
    } else if (m == ${MAT.base} || m == ${MAT.mark}) {
      if (bare) l += (noiseAt(x * .34 + g5.w, y * .5 + 40.) - .5) * .62 * grain;
      else {
        float row = floor(y / 2.1 + 40.), q = x / 3.1 + float(int(row) & 1) * .5, u = fract(q);
        l += (u > .66 ? -.24 : u > .33 ? .06 : 0.) * grain * (x > len * .22 && m == ${MAT.base} ? 1. : 0.) + (hash(int(floor(q)), int(row)) - .5) * .16 * grain;
      }
      if (x > len * .16 && x < len * .5 && l > .16 && l < .62) l += .2;
    }
  }
  if (m == ${MAT.mark}) l = l * .55 - .06;
  o0 = vec4(byte(m * ${TONES} + (l > .74 ? 0 : l > .4 ? 1 : l > .1 ? 2 : l > -.2 ? 3 : l > -.52 ? 4 : 5)));
}`;
/** The thin things of a fish, under its body or over it: a pixel of its sheet each, and what is there. */
export const threadVertex = COMMON + `
layout(location = 0) in ivec4 dot;
uniform vec2 cellSize;
flat out int what;
void main() { what = dot.z; gl_Position = vec4((vec2(dot.xy) + vec2(gl_VertexID & 1, gl_VertexID >> 1)) / cellSize * 2. - 1., 0., 1.); }`;
export const threadFragment = COMMON + `flat in int what; out vec4 o0; void main() { o0 = vec4(byte(what)); }`;

export const skinVertex = COMMON + VERTEX + FISHES + OWN.replaceAll('VARY', 'out') + `
void main() { ${HAND} vec2 at = floor(f0.xy + .5); gl_Position = boxed(ivec2(at + f1.xy) - 2, ivec2(at + f1.zw) + 3); }`;
export const skinFragment = COMMON + FINELY + OWN.replaceAll('VARY', 'in') + SHEETS + WET_OUT + `
uniform sampler2D cells;
int cell(ivec2 at) { return whole(texelFetch(cells, at, 0).r); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (groundAt(p + view.xy).a == 0u) discard;
  // The surface bends it, each row to one side and then each column up or down: worked out from where the pixel ends up.
  float col = float(p.x), down = g6.x * (.42 * sin(col * .43 + bent.z) + .3 * sin(col * .19 + bent.w));
  int dy = p.y - int(floor(g0.y + down + .5));
  float wy = g0.y + float(dy), side = g6.x * (.7 * sin(wy * .62 + bent.x) + .5 * sin(wy * .27 + bent.y));
  int dx = p.x - int(floor(g0.x + side + .5));
  // Below 0, g7.w is the colour of the line round a player's fish. The empty border round its box is room for that.
  float more = g7.w < 0. ? 1. : 0.;
  if (float(dx) < g1.x - more || float(dx) > g1.z + more || float(dy) < g1.y - more || float(dy) > g1.w + more) discard;
  ivec2 at = ivec2(g2.xy) + ivec2(dx, dy) - ivec2(g1.xy);
  int c = cell(at), m = c >> 3, t = c & 7;
  bool line = c == 0;
  if (line && (g7.w >= 0. || (cell(at + ivec2(0, 1)) | cell(at - ivec2(0, 1)) | cell(at + ivec2(1, 0)) | cell(at - ivec2(1, 0))) == 0)) discard;
  if (!line && m <= ${MAT.edged}) {
    bool edged = g4.y >= 15.;
    if (cell(at + ivec2(0, 1)) == 0 || (t > 3 && cell(at + ivec2(1, 0)) == 0)) t = edged && m != ${MAT.fin} ? 6 : max(t, edged ? 5 : 4);
    else if (t > 0 && m != ${MAT.mark} && cell(at - ivec2(0, 1)) == 0) t = min(t - 1, 2);
  }
  int from = int(g2.w), ink = int(-g7.w);
  ivec4 own = line ? ivec4(ink & 255, ink >> 8 & 255, ink >> 16, 255) : ivec4(sheet(from + m * ${TONES} + t));
  if (g7.w > 0. && own.a >= 254) { int by = int(sheet(from + ${MAT.count * TONES} + m).r); if (by > 0) own.a = by; }
  // After dark the line shines less than what is in it.
  if (g7.x > 0.) own.a = line ? ${FIRST} + (int(g7.x) - ${FIRST}) * 3 / 8 : int(g7.x);
  // Its darks go into the water first: nothing down there is black.
  if (g6.y > 0. && own.a == 255) {
    const ivec3 SEA[3] = ivec3[3](${BLUES.map(c => `ivec3(${[0, 8, 16].map(q => c >> q & 255).join(',')})`).join(',')});
    int k = int(g6.y + float(255 - max(own.r, max(own.g, own.b))) * .3);
    own.rgb = (own.rgb * (256 - k) + SEA[int(g6.z)] * k) >> 8;
  }
  wet(vec4(own) / 255., int(g6.w), int(g7.y), fine(vec2(g0.x + float(dx) + side, wy + down)) - p * FINE, dy & 7, int(g7.z), g7.w < 0.);
}`;

/* ------------------------------------------------------------------ its shadow, and the shark */

/** A soft oval on the bed: `a0` its pixel and its rest, `a1` which way it lies and how long and wide it is, `a2` how dark, in which turn, and its box. */
export const ovalVertex = COMMON + VERTEX + `
layout(location = 0) in vec4 a0; layout(location = 1) in vec4 a1; layout(location = 2) in vec4 a2;
flat out vec4 b0; flat out vec4 b1; flat out vec4 b2;
void main() { b0 = a0; b1 = a1; b2 = a2; gl_Position = boxed(ivec2(a0.xy - a2.zw), ivec2(a0.xy + a2.zw) + 1); }`;
export const ovalFragment = COMMON + SHADE_OUT + `
flat in vec4 b0; flat in vec4 b1; flat in vec4 b2;
uniform sampler2D under0, under2;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 d = vec2(p) - b0.xy, u = vec2(d.x * b1.x + d.y * b1.y, d.y * b1.x - d.x * b1.y) / b1.zw;
  float k = dot(u, u);
  if (k >= 1.) discard;
  int soft = max(0, int(floor((1. - b2.x * min(1., (1. - k) * 1.8 + .2)) * 8. + .5))), z = int(groundAt(p + view.xy).a);
  // It lies on the bed: not on land, nor far down, nor on whatever swims over it.
  if (soft > 7 || z == 0 || min(z, whole(texelFetch(under0, p, 0).a)) >= 150 || whole(texelFetch(under2, p, 0).b) >= int(b2.y)) discard;
  o0 = (apart(ivec2(b0.zw)) + 64.) / 255.; o1 = vec4(byte(64 + soft), 0., 1., 1.);
}`;

const tint = (c: Color): string => `vec4(${colour(c)}, 1.)`;
export const sharkVertex = COMMON + VERTEX + `
layout(location = 0) in vec4 a0; layout(location = 1) in vec4 a1; layout(location = 2) in vec4 a2; layout(location = 3) in vec4 a3;
flat out vec4 b0; flat out vec4 b1; flat out vec4 b2; flat out vec4 b3;
void main() { b0 = a0; b1 = a1; b2 = a2; b3 = a3; gl_Position = boxed(ivec2(a0.xy) - ${SHARK.reach + 1}, ivec2(a0.xy) + ${SHARK.reach + 2}); }`;
/** `b0` its pixel and its rest, `b1` the way it faces, its beat and its turn, `b2` how deep, its rank, its turn, and gold/shine flag, `b3` its charge and how much of its line shines. */
export const sharkFragment = COMMON + WET_OUT + `
flat in vec4 b0; flat in vec4 b1; flat in vec4 b2; flat in vec4 b3;
uniform sampler2D low;
const float HALF = ${f(SHARK.long)};
const vec4 BACK[4] = vec4[4](${BACK.map(tint).join(',')}), EDGE = ${tint(EDGE)}, EYE = ${tint(EYE)};
const vec4 GBACK[4] = vec4[4](${GOLD_BACK.map(tint).join(',')}), GEDGE = ${tint(GOLD_EDGE)}, GEYE = ${tint(GOLD_EYE)};
float girth(float u) { return u > .34 ? 7.4 - (u - .34) * 5.4 : 7.4 - 5.6 * smoothly((.34 - u) / 1.2); }
vec4 hammerhead(float a, float c, float sun, bool gold) {
  vec4 b0_ = gold ? GBACK[0] : BACK[0], b1_ = gold ? GBACK[1] : BACK[1], b2_ = gold ? GBACK[2] : BACK[2], b3_ = gold ? GBACK[3] : BACK[3];
  vec4 edge = gold ? GEDGE : EDGE, eye = gold ? GEYE : EYE;
  float u = a / HALF, side = abs(c), lit = c * sun, back = side * .2, front = HALF - side * .3 + sin(side * .95) * .7;
  if (side < 13.4 && a < front && a > HALF - 7.6 - back * .5) {
    if (side > 10.6 && side < 12.4 && a > front - 3.4 && a < front - 1.2) return eye;
    return a > front - 1.5 ? b3_ : lit > 1. ? b2_ : b1_;
  }
  float g = girth(u);
  if (u > -.98 && u < .84 && side <= g) {
    bool fin = (u < .26 && u > -.06) || (u < -.5 && u > -.62);
    if (fin && lit > -.6 && lit <= .8) return edge;
    if (fin && lit <= -.6 && lit > -2.2) return b0_;
    float k = lit / max(2., g);
    if (u > .42 && u < .6 && side > g - 2.6 && side < g - .6 && (int(floor(a)) & 1) == 0) return b0_;
    return k > .45 ? b2_ : k < -.5 ? b0_ : b1_;
  }
  for (int n = 0; n < 2; n++) {
    vec3 s = n == 0 ? vec3(.3 * HALF, 14., 6.4) : vec3(-.44 * HALF, 5.5, 3.4);
    float far = side - girth(s.x / HALF) * .8;
    if (far <= 0. || far >= s.y) continue;
    float w = far / s.y, off = a - (s.x - far * .66), wide = s.z * (1. - w * .82) / 2.;
    if (abs(off) < wide) return w > .82 ? edge : off > wide - 1.3 ? b3_ : lit > 0. ? b2_ : b1_;
  }
  float last = (-.98 * HALF - a) / 12.;
  if (last >= 0. && last < 1. && side < 1.7 + sin(last * 3.1) * 1.3 - last) return lit > .4 ? b3_ : b1_;
  return vec4(0.);
}
/** What of it there is \`d\` from its middle, and how far along it and across that is. */
vec4 bodyAt(vec2 d, out vec2 at) {
  float py = d.y / ${f(SHARK.squash)}, cs = b1.x, sn = b1.y, a = d.x * cs + py * sn, u = a / HALF, w = clamp((.55 - u) / 1.9, 0., 1.);
  at = vec2(a, -d.x * sn + py * cs - sin(b1.z + u * 2.5) * w * w * 9. + b1.w * (u - .3) * (u - .3) * 7.);
  return a > HALF + 1. || a < -HALF - 12. ? vec4(0.) : hammerhead(at.x, at.y, sn * .55 - cs * .83 > 0. ? 1. : -1., b2.w > 0.);
}
/** The pixel itself, those beside it, and more round about. */
const vec2 ROUND[13] = vec2[13](vec2(0.), vec2(1., 0.), vec2(-1., 0.), vec2(0., 1.), vec2(0., -1.), vec2(1.), vec2(-1.), vec2(1., -1.), vec2(-1., 1.), vec2(2., 0.), vec2(-2., 0.), vec2(0., 2.), vec2(0., -2.));
const vec4 SHINES = vec4(1., 1., 1., ${FIRST - 1 + LEVELS}. / 255.);
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int z = int(groundAt(p + view.xy).a);
  // What stands higher hides it.
  if (z == 0 || float(min(z, whole(texelFetch(low, p, 0).r))) <= b2.x - 6.) discard;
  vec2 d = vec2(p) - b0.xy;
  vec4 o = vec4(0.);
  vec2 at;
  bool gold = b2.w > 0., line = false;
  float charge = b3.x, to = 0.;
  for (int k = 0; k < 13 && (k < 5 || line); k++) {
    vec2 there;
    vec4 c = bodyAt(d + ROUND[k], there);
    if (c.a == 0.) continue;
    if (k == 0) { o = c; at = there; break; }
    // Which way it lies from here, over a few pixels, or the line along a slanting edge would come out dotted.
    line = true; to -= dot(ROUND[k], vec2(${f(LIGHT[0])}, ${f(LIGHT[1])}));
  }
  if (line) {
    // Dark all round, but pale where the light hits it. A fresh charge lights up that side, and for a moment all of it. After dark a player's shines.
    if (hash(int(d.x), int(d.y)) < b3.y) o = mix(${tint(RIM.night)}, ${tint(RIM.charged)}, charge) * SHINES;
    else if (to > 0.) o = gold ? GEDGE : charge > 0. ? mix(${tint(RIM.night)}, ${tint(RIM.charged)}, charge) * SHINES : ${tint(RIM.lit)};
    else o = charge > .6 ? ${tint(RIM.charged)} * SHINES : gold ? ${tint(RIM.gold)} : ${tint(RIM.dark)};
  }
  else if (o.a == 0.) discard;
  // Its charge is in its side fins: more of them the more there is.
  else if (charge > 0. && abs(at.x) < 12. && abs(at.y) > 18. - 11. * charge) o = mix(${tint(RIM.fins)}, ${tint(RIM.charged)}, charge) * SHINES;
  else if (b2.w > 1.) o.a = b2.w / 255.;
  // A little of the sea's own colour, or its darks turn brown at dusk.
  else if (!gold) o.rgb = mix(o.rgb, ${colour(P.sea[4])}, .1);
  wet(o, int(b2.x), int(b2.y), ivec2(b0.zw), 0, int(b2.z), true);
}`;
