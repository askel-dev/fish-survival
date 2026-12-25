import { CELL, FIRST, LEVELS } from './glow';
import { STAR, TWINKLE } from './sea';
import { P } from './palette';
import { CLOUD } from './shade';
import { CLEAR, COMMON, FLAG, LEANT, MISTED, RANK, ROW, THING, TOP, VERTEX, f, vec3 } from './shaders';
import type { Color } from './kit';

/*
 * What stands and lies in the world, on the card: beds under the water, shadows, reflections, foam round the rocks, what
 * stands, and single pixels.
 */
export const colour = (c: Color): string => vec3([c & 255, c >> 8 & 255, c >> 16 & 255], 1 / 255);

/** Where the parts of a pixel in the water go: its colour over how deep it is, the least of all that is there (card.ts blends it so), then its rank and rest, then how it takes the light, whether the water's skin gives way to it (`CLEAR`), and in which turn it was drawn. */
export const WET_OUT = `
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;
void wet(vec4 c, int deep, int rank, ivec2 rest, int row, int turn, bool clear) {
  o0 = vec4(c.rgb, byte(max(deep, 1))); o1 = ranked(rank, rest, row); o2 = classed(whole(c.a), rest, clear && deep <= ${TOP} ? ${CLEAR} : 0, turn);
}
`;

const BED = `
flat VARY ivec4 pic; flat VARY ivec4 foot; flat VARY vec4 lies;
`;
export const bedVertex = COMMON + VERTEX + THING + BED.replaceAll('VARY', 'out') + `
void main() {
  int s = pose();
  vec4 A = record(s, 0), B = record(s, 1);
  ivec2 at = ivec2(a0.xy) - ivec2(B.xy) - view.xy;
  float rock = a2.x != 0. ? rocked() * a2.x : 0.;
  int pad = int(ceil(abs(rock)));
  pic = ivec4(A); foot = ivec4(at, int(B.y), int(a2.w)); lies = vec4(rock, a2.y, a2.z, 0.);
  gl_Position = boxed(at - ivec2(pad, 0), at + pic.zw + ivec2(pad, 0));
}`;
/** Twice: once only for how deep the shallowest thing at each pixel is, by which what is tucked away under a ledge is hidden. */
export const bedFragment = (deepOnly: boolean): string => COMMON + BED.replaceAll('VARY', 'in') + (deepOnly ? 'out vec4 o0;' : 'uniform sampler2D low;' + WET_OUT) + `
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int j = p.y - foot.y, off = lies.x != 0. ? int(floor(lies.x * pow(min(1., abs(float(foot.z - j)) / max(1., float(foot.z))), 1.5) * float(FINE) + .5)) : 0, lean = nearest(off), i = p.x - foot.x - lean, deep = int(lies.y);
  if (i < 0 || i >= pic.z) discard;
  uvec4 c = texelFetch(art, pic.xy + ivec2(i, j), 0);
  int z = int(groundAt(p + view.xy).a);
  if (c.a == 0u || z == 0) discard;
  ${deepOnly ? 'o0 = vec4(byte(max(deep, 1)));' : `if ((int(lies.z) & 1) != 0 && min(z, whole(texelFetch(low, p, 0).r)) < deep - 9) discard;
  int rest = off - lean * FINE;
  wet(vec4(c) / 255., deep, rest != 0 ? foot.w : 0, ivec2(rest, 0), 0, 0, false);`}
}`;

/* ------------------------------------------------------------------ shadows */

/** A shadow at a pixel: how far off it is each way, right, left, down and up apart, whether the sun comes through it, and that it is a hard one. The card keeps the least of each (card.ts), so where two fall on one pixel both are shade. */
export const SHADE_OUT = `
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
vec4 apart(ivec2 rest) { return vec4(max(rest.x, 0), max(-rest.x, 0), max(rest.y, 0), max(-rest.y, 0)); }
`;
const SHADE = `
flat VARY ivec4 pic; flat VARY vec4 foot; flat VARY vec4 lean; flat VARY vec4 house; flat VARY vec4 roof;
`;
export const shadeVertex = COMMON + VERTEX + THING + SHADE.replaceAll('VARY', 'out') + `
void main() {
  int s = pose();
  vec4 A = record(s, 0), B = record(s, 1);
  vec2 at = seen();
  int y = int(a0.y) - view.y;
  pic = ivec4(A); house = record(s, 4); roof = record(s, 5);
  foot = vec4(at.x, float(y), float(fine(at).y - y * FINE), (int(a2.z) & 4) != 0 && sun.z > 0. ? B.y * .22 : 1e9);
  lean = vec4(leanOf(B.y), B.xy);
  float high = B.y, low = B.y - A.w + 1., pad = max(abs(lean.x), abs(lean.y)) + 2.;
  vec2 lo, hi;
  if (house.w > 0.) { lo = vec2(at.x + house.x + min(0., house.w * sun.x) - 2., float(y) - house.z); hi = vec2(at.x + house.y + 1. + max(0., house.w * sun.x) + 2., float(y) + floor(house.w * sun.y) + 1.); }
  else { lo = vec2(at.x - B.x + min(high * sun.x, low * sun.x) - pad, float(y) + floor(low * sun.y + .5)); hi = vec2(at.x - B.x + A.z + max(high * sun.x, low * sun.x) + pad, float(y) + floor(high * sun.y + .5) + 1.); }
  gl_Position = boxed(ivec2(floor(lo)), ivec2(ceil(hi)));
}`;
export const shadeFragment = COMMON + SHADE.replaceAll('VARY', 'in') + SHADE_OUT + LEANT + `
bool solid(int i, int j) { return i >= 0 && i < pic.z && texelFetch(art, pic.xy + ivec2(i, j), 0).a != 0u; }
int column(float x) { return int(floor((foot.x + x) * float(FINE) - slide.x + .5)) + page.y; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int y = p.y - int(foot.y), rest = 0;
  bool leafy = false;
  if (house.w > 0.) {
    // The widest each row gets, over slices of the building from its foot to its ridge.
    float l = 1e9, r = -1e9;
    for (float k = 0.; k <= house.w; k += 2.) {
      float inn = max(0., k - roof.x) * roof.y, back = min(house.z / 2. - 1., inn), at = float(y) - k * sun.y;
      if (at < back - house.z || at > .5 - back) continue;
      l = min(l, house.x + inn + k * sun.x); r = max(r, house.y - inn + k * sun.x);
    }
    if (r < l) discard;
    int a = column(l), b = column(r + 1.), first = nearest(a), last = max(first, nearest(b) - 1);
    if (b <= a || p.x < first || p.x > last) discard;
    rest = p.x == first ? a - first * FINE : p.x == last ? b - (last + 1) * FINE : 0;
  } else {
    // Several rows of the picture fall on one of the shadow: their runs are put together, from the highest down.
    float least = 1e9, most = -1e9, before = -1e9, after = 1e9;
    int from = int(ceil((float(y) - .5) / sun.y)) - 1, ay = int(lean.w), left = 0, right = 0, first = -9999;
    bool any = false, starts = true, ends = true;
    for (int high = from + 7; high >= from; high--) {
      int j = ay - high;
      if (j < 0 || j >= pic.w || int(floor(float(high) * sun.y + .5)) != y) continue;
      if (first == -9999) first = high;
      float off = float(high) * sun.x - lean.z + leant(lean.xy, float(high), lean.w);
      int a = column(off), s = nearest(a), i = p.x - s;
      float d = foot.x + off - float(s);
      bool b = solid(i - 1, j), c = solid(i + 1, j);
      if (solid(i, j)) {
        any = true;
        if (b) starts = false;
        if (c) ends = false;
        if (d < least) { least = d; left = a - s * FINE; }
        if (d > most) { most = d; right = a - s * FINE; }
      } else { if (b) before = max(before, d); if (c) after = min(after, d); }
    }
    if (!any) discard;
    starts = starts && least > before + .01; ends = ends && after > most + .01;
    rest = starts ? left : ends ? right : 0;
    // A tree's crown lets the sun through in spots; its trunk doesn't, nor its rim, which would only look ragged.
    leafy = !starts && !ends && float(first) >= foot.w;
  }
  o0 = apart(ivec2(rest, int(foot.z))) / 255.; o1 = vec4(leafy ? byte(1) : 0., 1., 1., 1.);
}`;

/* ------------------------------------------------------------------ on the water's skin */

/** What is laid on the water before the light and the mist (shaders-sea.ts puts it there): its colour, with how much of the water it hides; its rank and rest, if it has one; and how it takes the light. */
const LAID_OUT = `
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;
`;
const MIRROR = `
flat VARY ivec4 pic; flat VARY ivec4 foot; flat VARY vec4 lean;
`;
export const mirrorVertex = COMMON + VERTEX + THING + MIRROR.replaceAll('VARY', 'out') + `
void main() {
  int s = pose();
  vec4 A = record(s, 0), B = record(s, 1);
  ivec2 at = ivec2(a0.xy) - view.xy, rest = fine(seen()) - at * FINE;
  pic = ivec4(A); lean = vec4(leanOf(B.y), B.y, float(int(a2.w)));
  foot = ivec4(at.x - int(B.x), at.y + 1, rest);
  int pad = int(ceil(max(abs(lean.x), abs(lean.y)))) + 3;
  gl_Position = boxed(foot.xy - ivec2(pad, 0), foot.xy + ivec2(pic.z + pad, int(B.y)));
}`;
export const mirrorFragment = COMMON + MIRROR.replaceAll('VARY', 'in') + LAID_OUT + LEANT + `
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), w = p + view.xy;
  int k = p.y - foot.y, j = int(lean.z) - k;
  float wave = slid(SWELL, foot.x + view.x, w.y);
  int off = foot.z + int(floor((clamp((wave - 125.) / 26., -1., 1.) + leant(lean.xy, float(k), lean.z)) * float(FINE) + .5)), to = nearest(off), i = p.x - foot.x - to;
  if (i < 0 || i >= pic.z || j >= pic.w) discard;
  uvec4 c = texelFetch(art, pic.xy + ivec2(i, j), 0);
  if (c.a == 0u || groundAt(w).a == 0u || slid(TORN, w.x, w.y * 2) > 176.) discard;
  ivec2 rest = ivec2(off - to * FINE, foot.w);
  // Half the water's colour, half the thing's: a clean step, the same all over.
  o0 = vec4(vec3(c.rgb >> 1u) / 255., byte(128));
  o1 = rest == ivec2(0) ? vec4(0.) : ranked(${RANK.laid + 1000} + int(lean.w), rest, 0);
  o2 = classed(255, rest, 0, 0);
}`;

const ROCK = `
flat VARY ivec4 pic; flat VARY ivec4 map; flat VARY vec4 at;
`;
/** How far round a rock its foam goes. */
export const ROUND = 8;
export const rockVertex = COMMON + VERTEX + THING + ROCK.replaceAll('VARY', 'out') + `
void main() {
  int s = pose();
  vec4 A = record(s, 0), B = record(s, 1), M = record(s, 3);
  ivec2 lo = ivec2(a0.xy) - ivec2(B.xy) - view.xy;
  pic = ivec4(lo, A.zw); map = ivec4(M.zw, B.xy); at = vec4(a0.xy, a0.x + a0.z, a2.w);
  gl_Position = boxed(lo - ${ROUND}, lo + pic.zw + ${ROUND});
}`;
export const rockFragment = COMMON + ROCK.replaceAll('VARY', 'in') + LAID_OUT + `
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), w = p + view.xy, q = p - pic.xy;
  if (groundAt(w).a == 0u) discard;
  // Pale lines off it, the outer one fainter and more broken; they breathe in and out with the swell.
  int far = int(texelFetch(art, map.xy + q + ${ROUND}, 0).r) - 1;
  vec2 d = vec2(q - map.zw);
  bool outer = (far & 2) != 0;
  bool line = far >= 0 && sin(foam.y + at.x * .7 + d.x * .16 - d.y * .1) > 0. == ((far & 1) > 0)
    && sin(d.x * .42 + d.y * .3 + at.x + foam.z) * .55 + sin(d.x * .19 - d.y * .5 + at.y - foam.w + float(far * 2)) * .45 <= (outer ? .36 : .62) * 2. - 1.;
  o0 = vec4(outer ? ${colour(P.foam[0])} : ${colour(P.foam[1])}, 1.);
  bool there = line;
  if (q.x >= -3 && q.x < pic.z + 3 && pic.x + pic.z >= 0 && pic.x < view.z) {
    // Foam worrying at its foot, while any of it is in view: a ragged white collar along its lower edge, coming and going with the swell.
    int low = int(texelFetch(art, map.xy + ivec2(clamp(q.x, 0, pic.z - 1), pic.w + ${ROUND * 2}), 0).r) - 1;
    if (float(low) >= float(pic.w) * .45) {
      int beat = beats.z + int(floor(parts.z + table(${ROW.surf}, w.x & 255).z)), past = q.x < 0 ? -q.x : q.x >= pic.z ? q.x - pic.z + 1 : 0;
      float rough = tile(WAVES_TILE, q.x * 5 + int(at.x), beat + 30).x / 255., swell = .5 + .5 * sin(foam.x + at.z * .7);
      int deep = int(floor((1.2 + swell * 2.2) * (.35 + rough) + .5)) - past, j = q.y - low - 1 + (past > 0 ? 2 : 0);
      if (j >= -1 && j <= deep && !(j > 0 && tile(GRAIN_TILE, w.x + (beat >> 1) * 7, w.y).x > float(226 - j * 34))) {
        o0.rgb = j < 1 ? ${colour(P.foam[2])} : j < 3 ? ${colour(P.foam[1])} : ${colour(P.foam[0])};
        there = true;
      }
    }
  }
  if (!there) discard;
  o1 = line ? ranked(${RANK.laid + 2000} + int(at.w), ivec2(0), 0) : vec4(0.);
  o2 = classed(255, ivec2(0), line ? ${FLAG.laid} : 0, 0);
}`;

const GLINT = `
flat VARY ivec4 mid; flat VARY ivec4 how;
`;
/** Stars lying in calm, deep water, or by day the glints that open for a moment: `grid` is the first cell of the world in view, how many there are across, and which; `corner0` where that cell lies in the view. */
export const glintVertex = COMMON + VERTEX + GLINT.replaceAll('VARY', 'out') + `
uniform ivec4 grid; uniform vec3 corner0; uniform sampler2D under0;
void main() {
  ivec2 n = ivec2(gl_InstanceID % grid.z, gl_InstanceID / grid.z), c = grid.xy + n;
  gl_Position = NOWHERE; mid = ivec4(0); how = ivec4(0);
  // Where it is from its cell's corner, or its true place would be lost in the numbers' last digits.
  vec2 at; ivec2 from = ivec2(0); int arm = 0;
  if (grid.w == 0) {
    float k = hash(c.x + 17, c.y + 83);
    if (k > .42 * corner0.z) return;
    from = n * 19; at = corner0.xy + vec2(hash(c.x, c.y + 5), hash(c.x + 9, c.y)) * 19.;
    int blink = int(floor(TIME * (1.1 + k * 3.) + k * 90.)) % 7;
    bool big = k < .03;
    if (blink == 0 && !big) return;
    how = ivec4(blink == 1 || k > .2 ? 0 : k > .05 && k < .07 ? 2 : 1, 0, ${RANK.laid} + gl_InstanceID, 0);
    arm = big && blink > 1 ? 1 : 0;
  } else {
    float own = hash(c.x + 3, c.y + 29), time = TIME * .42 + own * 40., turn = floor(time), u = (time - turn) * 5.2;
    int k = int(turn), part = int(floor(u * 4.));
    if (u >= 1. || hash(c.x * 7 + k, c.y * 5 + 3) > .5) return;
    at = floor((vec2(c) + vec2(hash(c.x + k, c.y), hash(c.x, c.y + k))) * 74.) - vec2(view.xy);
    arm = part == 1 || part == 2 ? 2 : 1; how.y = 1;
  }
  ivec2 near = ivec2(floor(at + .5)), q = from + near, rest = fine(at) - near * FINE & 31;
  int edge = 2 + grid.w;
  if (q.x < edge || q.y < edge || q.x >= view.z - edge || q.y >= view.w - edge) return;
  int deep = min(int(groundAt(q + view.xy).a), whole(texelFetch(under0, q, 0).a));
  if (grid.w == 0) { float wave = slid(SWELL, q.x + view.x, q.y + view.y); if (deep < 128 || wave > 172. || wave < 64.) return; }
  else if (deep == 0 || deep > 74) return;
  how.w = grid.w == 0 ? rest.y << 5 | rest.x : 0;
  mid = ivec4(q, arm, 0);
  gl_Position = place(vec2(q - arm) + corner() * float(arm * 2 + 1));
}`;
export const glintFragment = COMMON + GLINT.replaceAll('VARY', 'in') + LAID_OUT + `
const vec3 STARS[3] = vec3[3](${STAR.map(colour).join(',')});
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), d = abs(p - mid.xy);
  int far = d.x + d.y;
  if ((d.x != 0 && d.y != 0) || groundAt(p + view.xy).a == 0u) discard;
  ivec2 rest = ivec2(five(how.w), how.w << 22 >> 27);
  if (how.y == 0) { o0 = vec4(STARS[far > 0 ? 0 : how.x], 1.); o1 = ranked(how.z, rest, 0); o2 = classed(${STAR[0] >>> 24}, rest, ${FLAG.laid}, 1); return; }
  o0 = vec4(far == 0 ? ${colour(TWINKLE)} : far == 1 ? ${colour(P.foam[2])} : ${colour(P.foam[1])}, 1.); o1 = vec4(0.); o2 = classed(far == 0 ? ${TWINKLE >>> 24} : 255, ivec2(0), 0, 0);
}`;

/** Single pixels, as `Card.under` and `Card.foam` leave them: where, how far off and how deep, the colour, and the rank with the flags and the turn it is drawn in over it. Over how deep it is, whether it is of a player's animal or, on the water, lies over those too. */
export const dotVertex = COMMON + VERTEX + `
layout(location = 0) in ivec4 dot;
flat out ivec4 d;
void main() { d = dot; vec2 at = vec2(dot.x << 16 >> 16, dot.x >> 16); gl_Position = place(at + corner()); }`;
export const dotFragment = (wet: boolean): string => COMMON + 'flat in ivec4 d;' + (wet ? 'uniform sampler2D low;' + WET_OUT : LAID_OUT) + `
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int z = int(groundAt(p + view.xy).a), deep = d.y >> 10 & 255;
  bool mine = (d.y >> 18 & 1) != 0;
  if (z == 0) discard;
  ${wet ? '// What stands higher hides an animal, all of it (`sharkFragment`).\n  if (mine && min(z, whole(texelFetch(low, p, 0).r)) <= deep - 6) discard;' : ''}
  ivec2 rest = ivec2(five(d.y), d.y << 22 >> 27);
  vec4 c = vec4(byte(d.z), byte(d.z >> 8), byte(d.z >> 16), byte(d.z >> 24));
  int rank = d.w & 65535;
  ${wet ? 'wet(c, deep, rank, rest, 0, d.w >> 16, mine);' : 'o0 = vec4(c.rgb, 1.); o1 = ranked(rank, rest, 0); o2 = classed(whole(c.a), rest, d.w >> 16, mine ? 2 : 0);'}
}`;

/* ------------------------------------------------------------------ what stands */

const BODY = `
flat VARY ivec4 pic; flat VARY ivec4 foot; flat VARY vec4 lean; flat VARY ivec4 wade; flat VARY int tone;
`;
export const bodyVertex = COMMON + VERTEX + THING + BODY.replaceAll('VARY', 'out') + `
uniform sampler2D sky;
/** How much of the sun a cloud takes at a spot of the view, 0 to 255. */
float cloudAt(vec2 at) {
  if (cloud.w <= 0.) return 0.;
  vec2 u = at + cloud.xy, i = floor(u); u -= i;
  ivec2 k = ivec2(i);
  #define SKY(x, y) texelFetch(sky, k + ivec2(x, y) & ${CLOUD - 1}, 0).r
  return mix(mix(SKY(0, 0), SKY(1, 0), u.x), mix(SKY(0, 1), SKY(1, 1), u.x), u.y) * 255. * cloud.w;
}
void main() {
  int s = pose(), flags = int(a2.z);
  vec4 A = record(s, 0), B = record(s, 1);
  vec2 at = seen();
  if (a2.y != 0.) at.x += rocked() * a2.y;
  ivec2 q = ivec2(floor(at + .5)), rest = fine(at) - q * FINE;
  pic = ivec4(A); lean = vec4(leanOf(B.y), B.y, float(int(a2.w)));
  foot = ivec4(q - ivec2(B.xy), rest);
  bool mirror = (flags & 2) != 0, misty = many.z != 0 && record(s, 3).y == 0.;
  wade = misty ? ivec4(B.z, mirror ? 0 : int(B.w), mirror ? -9 : 0, 0) : ivec4(-99, 0, 0, 0);
  tone = int(floor(cloudAt(seen() + vec2(0., 1.)) + .5));
  int pad = int(ceil(max(abs(lean.x), abs(lean.y)))) + 1;
  gl_Position = boxed(foot.xy - ivec2(pad, 0), foot.xy + pic.zw + ivec2(pad, 0));
}`;
export const bodyFragment = COMMON + BODY.replaceAll('VARY', 'in') + LAID_OUT + LEANT + MISTED + `
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int j = p.y - foot.y, off = foot.z, over = 0, high = int(lean.z) + wade.y - j;
  if (lean.xy != vec2(0.)) off += int(floor(leant(lean.xy, lean.z - float(j), lean.z) * float(FINE) + .5));
  int to = nearest(off), i = p.x - foot.x - to;
  if (i < 0 || i >= pic.z) discard;
  uvec4 c = texelFetch(art, pic.xy + ivec2(i, j), 0);
  if (c.a == 0u) discard;
  if (high < wade.x && high >= wade.z) {
    // Its foot is in the mist: up to the shin in a thick bank, along a ragged edge.
    ivec2 w = p + view.xy;
    int up = int(mistOf(max(0, mistAt(w, int(groundAt(w).a)).x)).z);
    if (up > 20) { over = max(0, ((up + WISPS[w.x >> 1 & 15]) * wade.x >> 3) - high * 16); if (over >= 16) discard; }
  }
  ivec2 rest = ivec2(off - to * FINE, foot.w);
  o0 = vec4(vec3(c.rgb) / 255., 1. - float(over) / 16.);
  o1 = ranked(${RANK.land + 1} + int(lean.w), rest, 0);
  o2 = classed(int(c.a), rest, ${FLAG.raised}, tone);
}`;

/* ------------------------------------------------------------------ the light round what shines */

const HALO = `
flat VARY vec4 mid; flat VARY vec4 light;
`;
const RING = `
/** The box of a light in the grid of points it is worked out at (glow.ts, \`CELL\`). */
vec4 ringed(vec2 size) {
  if (light.a < .01) return NOWHERE;
  vec2 r = mid.z * vec2(1., .8);
  return vec4((mid.xy + r * (corner() * 2. - 1.) + .5) / size * 2. - 1., 0., 1.);
}
`;
/** From what is set down in the world, or as `Card.halo` left them. */
export const haloVertex = (still: boolean): string => COMMON + VERTEX + (still ? THING : 'layout(location = 0) in vec4 b0; layout(location = 1) in vec4 b1;') + HALO.replaceAll('VARY', 'out') + RING + `
uniform vec2 points;
void main() {
  ${still ? `int s = pose();
  vec4 A = record(s, 0), B = record(s, 1), H = record(s, 2);
  mid = vec4((seen() + vec2(0., A.w / 2. - B.y) + lights.xy) / ${f(CELL)}, H.w / ${f(CELL)}, 0.);
  light = vec4(H.rgb, record(s, 3).x * a2.y);` : 'mid = b0; light = b1;'}
  gl_Position = ringed(points);
}`;
export const haloFragment = COMMON + HALO.replaceAll('VARY', 'in') + `
out vec4 o0;
void main() {
  vec2 d = (floor(gl_FragCoord.xy) - mid.xy) / (mid.z * vec2(1., .8));
  float u = 1. - dot(d, d);
  if (u <= 0.) discard;
  o0 = vec4(light.rgb * u * u * light.a, 0.);
}`;
/** The light made ready: a crowd of them runs together, and is never more than about twice as bright as one. The fourth is how brightly things shine there. */
export const shineFragment = COMMON + `
uniform sampler2D sum;
out vec4 o0;
void main() {
  vec2 p = floor(gl_FragCoord.xy);
  vec3 v = texelFetch(sum, ivec2(p), 0).rgb;
  float breath = DARK * (.88 + .12 * sin(lights.w + p.y * ${f(CELL * .033)} + p.x * ${f(CELL * .021)}));
  o0 = floor(255. * vec4(breath * v / (1. + v), breath)) / 255.;
}`;
export const SHINES = `bool shines(int kind) { return kind >= ${FIRST} && kind < ${FIRST + LEVELS}; }`;
