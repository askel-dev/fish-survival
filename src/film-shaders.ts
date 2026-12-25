import { EYE, PART, RIG, SPAN } from './film-sculpt';

/*
 * How the opening film is inked. Four steps: the clay is lit and laid down flat (`BODY`, `BIT`), light is drawn out of the
 * sun past whatever is in its way (`SHAFTS`), a page is inked from that with dots, hatching and outlines (`PAGE`), and
 * the page is filmed (`LENS`).
 */
const f = (n: number) => (Number.isInteger(n) ? `${n}.` : String(n));

const HEAD = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
const float TAU = 6.2831853;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3. - 2. * k); return mix(mix(hash(i), hash(i + vec2(1, 0)), k.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), k.x), k.y); }
float cloud(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .15; }
mat2 spun(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
`;
/** How high the bed is. film-shots.ts stands things on it by the same sum. */
const HILLS = /* glsl */ `
float hills(vec2 p) { return .9 * sin(p.x * .13 + 1.) * cos(p.y * .17) + .35 * sin(p.x * .41 + p.y * .3) + .12 * sin(p.y * .9 - p.x * .5); }
`;

/* ------------------------------------------------------------------ the clay */

export const BODY_CORNER = HEAD + HILLS + /* glsl */ `
layout(location = 0) in vec3 at;
layout(location = 1) in vec3 way;
layout(location = 2) in vec4 info;
uniform mat4 model, seen;
/** Swim: how far through its tail's beat, how wide it swings, how it curves to the side and up. half_: half its length, 0 for what doesn't swim. */
uniform vec4 swim, gape, wave;
uniform vec2 pop;
uniform float half_;
/** How far the ends of a hammer hang, how much its lip wobbles, how far the corners of its mouth are drawn up, and how much of its teeth is hidden. */
uniform vec4 sorry;
out vec3 rest, clay, world, face;
out vec4 tag;

float side_(float u) { float w = .05 + 1.25 * pow(max(0., .5 - u), 1.6); return half_ * (swim.y * w * .42 * sin(swim.x + u * 2.6) + swim.z * (u - .1) * (u - .1) * .5); }
float lift_(float u) { return half_ * swim.w * (u - .1) * (u - .1) * .5; }

void main() {
  vec3 p = at, n = way;
  int part = int(info.x + .5);
  rest = at; clay = way; tag = info;
  if (part == ${PART.sand}) {
    world = (model * vec4(at, 1)).xyz;
    vec2 e = vec2(.2, 0);
    world.y += hills(world.xz);
    face = normalize(vec3(hills(world.xz - e) - hills(world.xz + e), .4, hills(world.xz - e.yx) - hills(world.xz + e.yx)));
    gl_Position = seen * vec4(world, 1);
    return;
  }
  if (part == ${PART.kelp}) {
    float y = at.y, bent = y * y * (sin(wave.x * .9 + y * 3.4 + wave.w) * .16 + .18 * sin(wave.w * 7.)), wide = .1 * sin(min(1., y * 1.1 + .12) * 3.05);
    float a = wave.w * 9. + sin(y * 6. + wave.w * 3.) * .9;
    p = vec3(bent * wave.z + cos(a) * at.z * wide * 3., y * wave.z, sin(wave.x * .7 + y * 2.6 + wave.w * 2.) * .1 * y * wave.z + sin(a) * at.z * wide * 3.);
    n = vec3(-sin(a), .2, cos(a));
  }
  if (part == ${PART.sharkEye} || part == ${PART.fishEye}) {
    vec3 c = part == ${PART.sharkEye} ? vec3(${EYE.shark.map(f).join()}) : vec3(${EYE.fish.map(f).join()});
    c.z *= sign(at.z);
    p = c + (at - c) * (1. + pop.x) + vec3(part == ${PART.sharkEye} ? .5 : .1, .12, 0) * pop.x * pop.y;
  }
  if (sorry != vec4(0) && at.x > 0.) {
    float end = at.z / ${f(SPAN)}, head = smoothstep(2.4, 3.5, at.x) * sorry.x, lip = smoothstep(1.4, 2.3, at.x) * smoothstep(.1, -.35, at.y) * smoothstep(1.55, 1.05, abs(at.z)) * (1. - info.y);
    if (part == ${PART.tooth} || part == ${PART.toothToo}) p.y += (info.y > .5 ? -.3 : .3) * sorry.w * info.w;
    p.y += lip * (sorry.y * sin(at.z * 7.5) + sorry.z * min(1., at.z * at.z)) - head * end * end;
    n = normalize(vec3(n.xy, n.z + n.y * head * 2. * end / ${f(SPAN)}));
  }
  if (half_ > 0.) {
    float upper = (1. - info.y) * smoothstep(-.3, .12, (p.x - gape.z) / half_), by = gape.x * info.y + gape.y * upper;
    mat2 r = spun(by);
    p.xy = gape.zw + r * (p.xy - gape.zw);
    n.xy = r * n.xy;
    if (part == ${PART.fin} || part == ${PART.fryTail}) {
      float v = info.w, a = wave.x * 5.5 + info.z * 5. - v * 3.4 + (at.z > .05 ? 1.3 : 0.), far = smoothstep(.25, .6, abs(at.z));
      p.z += sin(a) * wave.y * v * v * .24 * (1. - far); p.y += cos(a * .8) * wave.y * v * .22 * mix(.25, 1., far);
      n.x += cos(a) * v * wave.y * .5 * sign(n.z);
    }
    float u = p.x / half_, slope = (side_(u + .02) - side_(u - .02)) / (.04 * half_), climb = (lift_(u + .02) - lift_(u - .02)) / (.04 * half_);
    mat2 yaw = spun(atan(slope)), nod = spun(atan(climb));
    vec3 q = vec3(p.x, 0, 0), o = vec3(0, p.yz);
    o.xy = nod * o.xy; n.xy = nod * n.xy;
    o.xz = yaw * o.xz; n.xz = yaw * n.xz;
    p = q + o + vec3(0, lift_(u), side_(u));
  }
  world = (model * vec4(p, 1)).xyz;
  face = normalize(mat3(model) * n);
  gl_Position = seen * vec4(world, 1);
}`;

const LIT = /* glsl */ `
uniform vec3 from, key, back;
/** A hammerhead between the sun and the bed: where its shadow lies, which way it goes and how big it is. */
uniform vec4 shadow;
uniform float dark, wet, time;
float capsule(vec2 p, vec2 a, vec2 b, float r, float q) { vec2 k = p - a, m = b - a; float h = clamp(dot(k, m) / dot(m, m), 0., 1.); return length(k - m * h) - mix(r, q, h); }
/** Seen from above. Less than 0 in it. */
float hammerhead(vec2 p) {
  p.y = abs(p.y);
  float d = capsule(p, vec2(3.4, 0), vec2(-5., 0), .95, .16);
  d = min(d, capsule(p, vec2(4.2, 0), vec2(3.95, 2.2), .55, .34));
  d = min(d, capsule(p, vec2(1.3, .6), vec2(-.4, 3.2), .55, .06));
  d = min(d, capsule(p, vec2(-2., .3), vec2(-2.7, 1.), .25, .04));
  return min(d, capsule(p, vec2(-4.8, 0), vec2(-6.8, .1), .2, .05));
}
float shaded(vec3 w) {
  if (shadow.w <= 0.) return 1.;
  vec2 p = spun(-shadow.z) * (w.xz - key.xz / max(key.y, .2) * w.y - shadow.xy) / shadow.w;
  p.y += .35 * sin(p.x * .6 - time * 3.) * smoothstep(1., -5., p.x);
  return smoothstep(-.12, .12, hammerhead(p) + .12 * (noise(w.xz * 3.) - .5));
}
/** The net of light that waves throw on what lies under them. */
float net(vec2 p) {
  float d = 1.;
  for (int k = 0; k < 2; k++) { p = spun(1.1) * p * 1.3 + 3.; vec2 i = floor(p), o = fract(p); float near = 1., next = 1.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 c = vec2(x, y), h = vec2(hash(i + c), hash(i + c + 40.)); float r = length(c + .5 + .4 * sin(time * 1.1 + h * TAU) - o); if (r < near) { next = near; near = r; } else next = min(next, r); } d = min(d, next - near); }
  return 1. - smoothstep(.02, .16, d);
}
`;
const OUT = /* glsl */ `
/** Paint and how lit it is (over .8 it shines by itself), then which way it faces the camera, what it is, and the light round its rim. */
layout(location = 0) out vec4 paint;
layout(location = 1) out vec4 form;
`;

export const BODY = HEAD + LIT + OUT + /* glsl */ `
in vec3 rest, clay, world, face;
in vec4 tag;
uniform mat4 turned;
uniform vec4 eyes;
uniform vec2 brow, pop;
uniform vec3 hue;
uniform float half_, seed;

/** Which side of the gap between the jaws: less than 0 in it. */
float gap(vec2 p, vec4 rig) { p -= rig.xy; return max(max(p.y * cos(rig.z) - p.x * sin(rig.z), -(p.y * cos(rig.w) - p.x * sin(rig.w))), -p.x); }
float stroke(float d, float w) { return 1. - smoothstep(w * .6, w, abs(d)); }

void main() {
  int part = int(tag.x + .5), id = part;
  vec3 n = normalize(face), v = normalize(from - world), c = vec3(1);
  if (part == ${PART.blade} || part == ${PART.fin} || part == ${PART.kelp} || part == ${PART.fryTail}) { if (dot(n, v) < 0.) n = -n; }
  float shine = -1., rimmed = 1., soft = 0.;

  if (part == ${PART.hide} || part == ${PART.blade}) {
    vec3 top = vec3(.17, .25, .36), flank = vec3(.29, .4, .5), belly = vec3(.86, .9, .86);
    float line = mix(-.02, -.3, smoothstep(-1., 4., rest.x)) - .12 * smoothstep(-1., -5., rest.x), wob = (noise(rest.xz * vec2(1.6, 2.) + 3.) - .5) * .28 + (noise(rest.xy * 7.) - .5) * .09;
    if (part == ${PART.hide}) {
      float y = rest.y - line + wob;
      c = y < 0. ? belly : y < .26 ? flank : top;
      float under = smoothstep(-.1, -.5, clay.y);
      if (rest.x > 2.6 && under > .5) c = belly;
      // Five gills.
      for (int k = 0; k < 5; k++) { float x = .85 + .24 * float(k), a = rest.y + .02; if (a > -.42 && a < .34 - .02 * float(k)) c = mix(c, vec3(.05, .07, .13), stroke(rest.x - x - .16 * a * a + .06 * a, .034 * smoothstep(-.42, -.1, a) * smoothstep(.4, .1, a) + .008)); }
      // Old fights.
      if (rest.z > 0.) for (int k = 0; k < 3; k++) { vec2 q = rest.xy - vec2(-.55 - .3 * float(k), .42); q = spun(-.5) * q; if (abs(q.y) < .36 - .05 * float(k)) c = mix(c, vec3(.78, .62, .62), stroke(q.x + .03 * sin(q.y * 9.), .035)); }
      else { vec2 q = spun(.9) * (rest.xy - vec2(1.9, .5)); if (abs(q.y) < .34) c = mix(c, vec3(.78, .62, .62), stroke(q.x, .03)); }
      // Freckles that sense a heartbeat, and nostrils.
      vec2 g = rest.xz * 7., cell = floor(g); float dotty = length(fract(g) - .5 - .3 * (vec2(hash(cell), hash(cell + 9.)) - .5));
      if (rest.x > 3.55 && clay.y < .3 && dotty < .13) c *= .45;
      if (abs(abs(rest.z) - 1.75) < .34 && abs(rest.y - .06 + .03 * sin(rest.z * 9.)) < .022 && clay.x > .3) c = vec3(.04, .05, .1);
      // The mouth, darker and darker down to the throat.
      float in_ = gap(rest.xy, vec4(${[RIG.shark.x, RIG.shark.y, RIG.shark.roof, RIG.shark.floor].map(f).join()}));
      vec3 throat = rest - vec3(2.1, -.44, 0);
      if (in_ < .035 && rest.x > 1.2 && rest.x < 4.2 || length(throat / vec3(.86, .25, .55)) < 1.05) {
        float deep = clamp((rest.x - 1.9) / 1.7, 0., 1.), ridge = .5 + .5 * sin(rest.x * 26. + abs(rest.z) * 6.);
        id = 5; rimmed = .25;
        c = mix(vec3(.13, .01, .06), vec3(.72, .16, .24), smoothstep(.12, .8, deep)) * (.82 + .18 * ridge);
        if (deep > .84) c = vec3(.93, .42, .46);
      }
    } else {
      float tip = smoothstep(.78, .9, tag.w + .1 * (noise(rest.xy * 5.) - .5));
      c = mix(top, vec3(.09, .13, .22), tip);
      if (rest.y < -.4 && clay.y < 0. && abs(rest.z) > .5) c = mix(belly, flank, tip);
    }
  } else if (part == ${PART.tooth} || part == ${PART.toothToo}) {
    c = mix(vec3(.93, .8, .68), vec3(1, .985, .93), smoothstep(.05, .4, tag.w)); soft = .3; rimmed = .4;
  } else if (part == ${PART.sharkEye}) {
    float s = sign(rest.z);
    vec3 axis = normalize(mix(vec3(0, 0, s), vec3(1, .12, 0), pop.y)), ahead = normalize(cross(vec3(0, 1, 0), axis)) * s, tall = cross(axis, ahead) * s;
    float x = dot(clay, ahead), y = dot(clay, tall), glow = max(0., brow.y); vec2 q = vec2(x, y) - eyes.xy;
    float r = length(q), lid = 1.05 - eyes.w * 1.5 - brow.x * x;
    c = vec3(.95, .87, .62);
    if (r < .72) c = mix(vec3(1, .72, .2), vec3(1, .95, .6), smoothstep(.2, .7, r));
    if (r > .66 && r < .76) c = vec3(.1, .05, .1);
    if (abs(q.x) < .17 * eyes.z * (1. - q.y * q.y * 2.6) && abs(q.y) < .62) c = vec3(.02, .01, .05); else if (length(q - vec2(.24, .3)) < .13) c = vec3(1);
    if (brow.y < 0.) { float a = atan(y, x) / TAU, turn_ = fract(length(vec2(x, y)) * 2.9 - a - time * 1.7 * s); c = turn_ < .42 ? vec3(.12, .06, .16) : vec3(1, .97, .86); }
    shine = mix(.55, 1., glow);
    c = mix(c, c * vec3(1.1, .5, .36), glow * .4 * step(.0, r - .1));
    if (y > lid || y < -1.02 + eyes.w * .5) { c = y > lid + .07 || y < 0. ? vec3(.17, .25, .36) : vec3(.03, .04, .09); shine = -1.; id = 6; }
    if (dot(clay, axis) < mix(.28, -.1, pop.y)) { id = 1; c = vec3(.17, .25, .36); shine = -1.; }
  } else if (part == ${PART.body}) {
    vec3 orange = vec3(1, .5, .12), cream = vec3(1, .955, .83), pale = vec3(1, .86, .5);
    float bend = .14 * cos(rest.y * 3.) - .1, x = rest.x + bend;
    c = rest.y < -.2 + .06 * sin(rest.x * 7.) ? pale : orange;
    if (rest.y > .34) c = vec3(.96, .33, .1);
    // Three bands, inked along their sides.
    for (int k = 0; k < 3; k++) { float b = abs(x - (k == 0 ? .3 : k == 1 ? -.24 : -.72)) - (k == 0 ? .085 : k == 1 ? .1 : .06); if (b < 0.) c = cream; c = mix(c, vec3(.36, .07, .1), stroke(b, .014)); }
    // Scales, only where the light makes something of them.
    vec2 g = vec2(rest.x * 9., rest.y * 8.); g.x += .5 * mod(floor(g.y), 2.); vec2 o = fract(g) - vec2(.15, .5);
    if (rest.x < .28 && abs(rest.y) < .36 && abs(length(o) - .5) < .055 && o.x > 0.) c *= .84;
    // A cheek.
    if (length(vec2(rest.x - .5, rest.y + .13)) < .075) c = mix(c, vec3(1, .36, .26), .6);
    float in_ = gap(rest.xy, vec4(${[RIG.fish.x, RIG.fish.y, RIG.fish.roof, RIG.fish.floor].map(f).join()}));
    if (in_ < .012 && rest.x > .5) { id = 13; c = mix(vec3(.3, .03, .08), vec3(.86, .28, .3), smoothstep(.62, .9, rest.x)); rimmed = .2; }
  } else if (part == ${PART.fin}) {
    float ray = abs(fract(tag.z * 15.) - .5), far = tag.w;
    c = mix(vec3(1, .42, .1), vec3(.95, .2, .1), smoothstep(.1, .55, far));
    if (far > .78 + .06 * sin(tag.z * 90.)) c = vec3(1, .78, .36);
    if (ray < .07 + .04 * far && far > .08) c *= .72;
    soft = .3; rimmed = .45;
  } else if (part == ${PART.fishEye}) {
    vec3 axis = normalize(mix(vec3(.32, .1, sign(rest.z)), vec3(1, .1, sign(rest.z) * .42), pop.y)), ahead = normalize(cross(vec3(0, 1, 0), axis)) * sign(rest.z), tall = cross(axis, ahead) * sign(rest.z);
    vec2 q = vec2(dot(clay, ahead), dot(clay, tall)), o = q - eyes.xy;
    float r = length(o), lid = 1.05 - eyes.w * 1.35 - brow.x * q.x;
    c = vec3(1, .985, .92); shine = .85;
    if (r < .7) c = vec3(.98, .62, .1);
    if (r < .66 * eyes.z + .02) c = vec3(.09, .1, .26);
    if (r > .66 && r < .75) c = vec3(.09, .06, .16);
    if (length(o - vec2(.2, .26) * (.5 + .5 * eyes.z)) < .06 + .13 * eyes.z || length(o + vec2(.2, .22) * eyes.z) < .075 * eyes.z) c = vec3(1);
    // What it sees.
    if (brow.y > 0. && r < .66 * eyes.z) { vec2 p = spun(-.35) * (o * vec2(-1, 1.1)) * mix(16., 7.4, brow.y); if (hammerhead(p) < 0.) c = vec3(1, .16, .13); }
    if (q.y > lid || q.y < -1.2 + eyes.w * .55) { c = q.y > lid + .09 || q.y < 0. ? vec3(.94, .3, .08) : vec3(.12, .03, .08); shine = -1.; id = 16; }
    if (brow.y < 0.) { float arc = abs(q.y - .22 + q.x * q.x * 1.05) - .17 * (1. - .7 * q.x * q.x); c = arc < 0. && q.y > -.5 ? vec3(.12, .03, .08) : vec3(.94, .3, .08); shine = -1.; id = 16; }
    if (dot(clay, axis) < .1) { id = 10; shine = -1.; c = vec3(1, .5, .12); }
  } else if (part == ${PART.fry} || part == ${PART.fryTail}) {
    c = clay.y < -.35 ? mix(hue, vec3(1), .55) : hue;
    if (part == ${PART.fry}) { if (abs(rest.y - .02) < .05 && rest.x < .6) c = mix(hue, vec3(1), .8); if (length(rest.xy - vec2(.6, .09)) < .1) c = length(rest.xy - vec2(.61, .1)) < .055 ? vec3(.04, .04, .12) : vec3(1); }
    soft = .2;
  } else if (part == ${PART.rock}) {
    float band = noise(vec2(world.y * 2.6 + noise(world.xz) * 2., seed));
    c = mix(vec3(.27, .29, .42), vec3(.42, .42, .5), step(.5, band)) * mix(1., .8, step(.62, noise(world.xy * 3. + world.z)));
    if (n.y > .55) c = mix(hue, c, step(.62, noise(world.xz * 2.4)));
  } else if (part == ${PART.coral}) {
    c = tag.w > .8 ? mix(hue, vec3(1), .5) : hue; if (fract(tag.w * 6.) < .2) c *= .82; id = 21 + int(seed) % 3;
  } else if (part == ${PART.kelp}) {
    c = abs(tag.z - .5) < .08 ? hue * .7 : hue; soft = .4;
  } else {
    float ripple = sin((world.x * .5 + world.z) * 5.5 + 3. * noise(world.xz * .7));
    c = mix(hue, hue * vec3(.8, .82, .9), smoothstep(.35, .6, ripple)); if (hash(floor(world.xz * 6.)) > .975) c = hue * .62;
    rimmed = 0.;
  }

  float sun = shaded(world), light = clamp(dot(n, key) * .5 + .5, 0., 1.);
  light = mix(light, .62, soft) * mix(.36, 1., sun);
  if (wet > 0. && n.y > .1 && sun > .3 && shine < 0.) light += wet * .45 * net(world.xz * .55 + n.xz) * smoothstep(.1, .5, n.y);
  float rim = pow(1. - clamp(dot(n, v), 0., 1.), 2.2) * smoothstep(-.25, .5, dot(n, back)) * rimmed;
  bool own = shine > 0.;
  c = mix(c, c * vec3(.05, .06, .11), dark * (part == ${PART.tooth} || part == ${PART.toothToo} ? .25 : own ? 0. : 1.));
  paint = vec4(c, own ? .8 + .2 * shine : clamp(light, 0., 1.) * .75);
  form = vec4((mat3(turned) * n).xy * .5 + .5, float(id) / 255., rim);
}`;

/** Bubbles, specks, sparks and streaks: squares that face the camera. `pull` draws one out along its way. */
export const BIT_CORNER = HEAD + /* glsl */ `
layout(location = 0) in vec4 spot;
layout(location = 1) in vec4 pull;
layout(location = 2) in vec4 tone;
uniform mat4 seen;
uniform vec3 right, up, from;
out vec2 at;
flat out vec4 what;
flat out float turn;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vec3 a = right, b = up;
  float long_ = length(pull.xyz);
  if (long_ > 0.) { a = pull.xyz / long_; b = normalize(cross(a, from - spot.xyz)); }
  at = q; what = tone; turn = pull.w;
  gl_Position = seen * vec4(spot.xyz + (a * q.x * (1. + long_ / spot.w) + b * q.y) * spot.w, 1);
}`;
export const BIT = HEAD + OUT + /* glsl */ `
in vec2 at;
flat in vec4 what;
flat in float turn;
void main() {
  int kind = int(what.w + .5);
  float r = length(at), a = atan(at.y, at.x) + turn;
  vec3 c = what.rgb;
  if (kind == 0) { // a bubble
    if (r > 1.) discard;
    bool glint = length(at - vec2(-.36, .4)) < .2 || (r > .58 && r < .72 && at.x > .15 && at.y < -.1);
    if (r < .74 && !glint) discard;
    c = r > .9 ? vec3(.03, .07, .17) : glint ? vec3(1) : c;
  } else if (kind == 1) { if (r > 1.) discard; } // a speck
  else if (kind == 2) { if (abs(at.y) > (1. - at.x * .5 - .5) * (at.x * .5 + .5) * 3.2 || abs(at.y) > 1.) discard; } // a streak
  else if (kind == 3) { // a burst
    float k = 9., t = abs(fract(a / TAU * k) - .5) * 2., long_ = .62 + .38 * hash(vec2(floor(a / TAU * k), turn)), edge = mix(.42, long_, t);
    if (r > edge) discard;
    if (r > edge - .1) c = vec3(.04, .03, .1); else if (r < edge * .6) c = vec3(1, 1, .94);
  } else { float t = abs(at.x) + abs(at.y) + 3. * abs(at.x * at.y); if (t > 1.) discard; } // a glint
  paint = vec4(c, 1);
  form = vec4(.5, .5, 40. / 255., 0);
}`;

/* ------------------------------------------------------------------ the page */

export const SQUARE = /* glsl */ `#version 300 es
out vec2 uv;
void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(uv * 2. - 1., 0, 1); }`;

export const SHAFTS = HEAD + /* glsl */ `
in vec2 uv;
uniform sampler2D form;
uniform vec3 sun;
uniform float time, aspect;
out vec4 o;
void main() {
  vec2 d = (sun.xy - uv) / 30.; float light = 0., k = 1., at = hash(gl_FragCoord.xy);
  for (int i = 0; i < 30; i++) { vec2 p = uv + d * (float(i) + at); float open = step(texture(form, clamp(p, 0., 1.)).z, .002); vec2 q = (p - sun.xy) * vec2(aspect, 1); light += k * open * exp(-dot(q, q) * 1.6); k *= .965; }
  vec2 r = (uv - sun.xy) * vec2(aspect, 1); float a = atan(r.x, -r.y);
  float beam = noise(vec2(a * 9., time * .22)) * .6 + noise(vec2(a * 23. + 5., time * .3)) * .4;
  o = vec4(light / 17. * smoothstep(.28, .74, beam) * sun.z, light / 17. * sun.z, 0, 1);
}`;

export const PAGE = HEAD + /* glsl */ `
in vec2 uv;
uniform sampler2D paint, form, depth, shafts;
uniform vec2 size;
uniform mat3 turn;
uniform vec4 cone; // half the picture's width and height a step ahead, near, far
uniform vec3 top, mid, low, ink, shade, key, rim, fog, ray, sun;
uniform vec4 look; // dots, hatching, ridges, how bright the sun itself is
uniform vec2 mist; // where the water begins to take things, and where it has them
uniform vec4 clip, aura; // the side of a line that is drawn; colour of a blaze and how high it is
uniform vec2 blaze;
uniform float time, boil, crisp; // crisp keeps the sun's rays off the lines
out vec4 o;

float S;
float away(vec2 p) { float d = texture(depth, p).r * 2. - 1.; return 2. * cone.z * cone.w / (cone.w + cone.z - d * (cone.w - cone.z)); }
/** From 0 in the middle of a printed dot to 1 between them. */
float dots(vec2 p, float cell, float a) { vec2 q = fract(spun(a) * p / cell) - .5; return clamp(length(q) * 1.42, 0., 1.); }
float over(float a, float b, float w) { return smoothstep(a - w, a + w, b); }

vec3 sea(vec2 at, float d) {
  vec3 way = turn * normalize(vec3((at * 2. - 1.) * cone.xy, -1));
  float g = clamp(way.y * .62 + .5, 0., 1.), n = 7., q = g * n + (d - .5) * .85 * look.x, b = clamp(floor(q + .5) / n, 0., 1.);
  vec3 c = b < .5 ? mix(low, mid, b * 2.) : mix(mid, top, b * 2. - 1.);
  float az = atan(way.z, way.x), tall = way.y / length(way.xz);
  for (int k = 0; k < 3; k++) { float fk = float(k), h = -.3 + .1 * (2. - fk) + (.34 - .06 * fk) * (cloud(vec2(az * (3.2 + fk * 1.7) + fk * 9., fk)) - .25) * look.z - (1. - look.z) * 9.; if (tall < h) c = mix(c, mix(low, ink, .22 + .24 * fk), .6 + .13 * fk); }
  float s = dot(way, sun);
  if (look.w > 0.) { float w = .012 * noise(vec2(az * 9., time)); c = mix(c, ray, .55 * look.w * step(.955 - w, s + (d - .5) * .03)); c = mix(c, vec3(1, 1, .96), look.w * step(.984 - w, s)); }
  return c;
}

void main() {
  if (clip.w > 0. && dot(uv - .5, clip.xy) + clip.z + .012 * (noise(vec2(uv.y * 26., boil * 3.)) - .5) < 0.) discard;
  S = size.y / 1080.;
  vec2 px = gl_FragCoord.xy, one = 1. / size;
  vec4 a = texture(paint, uv), b = texture(form, uv);
  int id = int(b.z * 255. + .5);
  float d = dots(px, 8.5 * S, .5), z = away(uv);
  vec3 c = sea(uv, d);
  float gone = 0., inked = 0.;
  vec3 haze = mix(fog, c, .35);
  if (id > 0) {
    bool own = a.a > .79;
    float light = min(1., a.a / .75), w = .16;
    vec3 lit = a.rgb * key, dim = a.rgb * shade;
    float t1 = mix(over(.44, light, .012), over(d * .8 + .1, smoothstep(.27, .6, light), w), look.x), t2 = mix(over(.8, light, .012), over(d * .8 + .1, smoothstep(.68, .98, light), w), look.x);
    c = mix(dim, lit, t1);
    c = mix(c, min(vec3(1), lit * 1.18 + .07), t2);
    // Hatching: strokes that thicken as the light goes.
    float h = abs(fract((px.x + px.y * .82) / (11. * S) + .35 * noise(px / (60. * S))) - .5) * 2.;
    c = mix(c, mix(ink, dim, .15), look.y * (1. - over(h, smoothstep(.46, .02, light), -.14)) * .9);
    c = mix(c, rim, over(.34, b.w, .05));
    if (own) c = a.rgb;
    gone = smoothstep(mist.x, mist.y, z + (d - .5) * (mist.y - mist.x) * .16);
    gone = own && id == 3 ? 0. : floor(gone * 6. + .5) / 6.;
    c = mix(c, haze, gone);
  }
  // A line round everything, as if drawn anew eight times a second.
  float thick = (1.7 + 1.5 * noise(px / (34. * S) + boil * 17.)) * S, line = 0., outer = 0.;
  if (id != 40) {
    vec3 n = vec3(b.xy * 2. - 1., 0); n.z = sqrt(max(0., 1. - dot(n.xy, n.xy)));
    for (int k = 0; k < 8; k++) {
      vec2 way = vec2(cos(float(k) * TAU / 8.), sin(float(k) * TAU / 8.));
      for (int r = 1; r <= 2; r++) {
        vec2 p = uv + way * one * thick * float(r) * .62; vec4 e = texture(form, p); int i = int(e.z * 255. + .5);
        if (i == 40) continue;
        float y = away(p); vec3 m = vec3(e.xy * 2. - 1., 0); m.z = sqrt(max(0., 1. - dot(m.xy, m.xy)));
        if (i != id) line += 1.; else if (id > 0) { if (abs(y - z) > .05 * z + .06) line += 1.; else if (id != 23 && dot(m, n) < .35) line += .6; }
      }
      vec4 e = texture(form, uv + way * one * thick * 2.1); int i = int(e.z * 255. + .5);
      if (i != 40 && (i == 0) != (id == 0) && min(z, away(uv + way * one * thick * 2.1)) < mist.x) outer += 1.;
    }
    float far = 0.; if (id == 0) { for (int k = 0; k < 4; k++) far = max(far, 1. - smoothstep(mist.x, mist.y, away(uv + vec2(k & 1, k >> 1) * one * thick * 2. - one * thick))); } else far = 1. - gone;
    float e = max(smoothstep(.8, 5., line), smoothstep(.6, 2.6, outer));
    c = mix(c, mix(haze, ink, clamp(far * 1.1, 0., 1.)), inked = e * clamp(far * 1.5, 0., 1.));
  }
  // It burns: flames stand on whatever is numbered from blaze.x to blaze.y.
  if (aura.w > 0. && (id < int(blaze.x) || id > int(blaze.y))) {
    float heat = 0.; vec2 q = vec2(uv.x * size.x / size.y, uv.y);
    float tear = noise(vec2(q.x * 13., q.y * 5. - time * 4.2)), lick = tear * .6 + noise(vec2(q.x * 31., q.y * 12. - time * 7.)) * .4, sway = (noise(vec2(q.x * 6., q.y * 7. - time * 3.)) - .5) * .09;
    float part_ = fract(gl_FragCoord.y / (size.y * .3 * aura.w / 16.) + q.x * 9.);
    for (int k = 0; k < 16; k++) { float t = (float(k) + part_) / 16.; for (int s = -1; s <= 1; s++) { vec2 p = uv + vec2(float(s) * .016 * (1. - t * .4) + sway * t, -.3 * t) * aura.w * vec2(size.y / size.x, 1); int i = int(texture(form, p).z * 255. + .5); if (i >= int(blaze.x) && i <= int(blaze.y)) heat = max(heat, 1. - t * .94); } }
    float h = heat - lick * .96;
    c = h > .42 ? vec3(1, 1, .84) : h > .24 ? vec3(1, .86, .3) : h > .07 ? aura.rgb : h > .035 ? mix(ink, aura.rgb, .3) : c;
  }
  vec2 s = texture(shafts, uv).xy;
  float glow = s.x * (.75 + .5 * (1. - d)) * (id == 0 ? 1. : .22);
  if (crisp > 0.) glow *= 1. - inked * crisp;
  c = mix(c, ray, clamp(glow * 1.15, 0., .85));
  o = vec4(c, 1);
}`;

/* ------------------------------------------------------------------ the camera */

export const LENS = HEAD + /* glsl */ `
in vec2 uv;
uniform sampler2D page;
uniform vec2 size;
uniform vec4 lines; // where rays of speed run together, how many there are, and how near they come
uniform vec3 dash; // streaks across: how many, their slant, which way
uniform vec4 flash, stamp; // colour laid over it; how much is stamped in two inks, and where it splits
uniform vec4 wipe; // ink that runs over it: how far, from which side, how ragged
uniform vec4 seam; // where two pictures meet, as clip has it
uniform vec3 speed, ink, hot;
uniform float split, time, boil, fade;
out vec4 o;
void main() {
  float S = size.y / 1080., aspect = size.x / size.y;
  vec2 mid = uv - .5, p = uv;
  vec2 off = (mid * 1.4 + vec2(.35, .1)) * split;
  vec3 c = vec3(texture(page, p + off).r, texture(page, p).g, texture(page, p - off).b);
  if (stamp.x > 0.) {
    float l = dot(texture(page, p).rgb, vec3(.35, .5, .15)), t = step(stamp.y, l + .1 * (noise(gl_FragCoord.xy / (3. * S)) - .5));
    c = mix(c, stamp.z > .5 ? mix(vec3(1, .985, .95), ink, t) : mix(ink, stamp.w > .5 ? hot : vec3(1, .985, .95), t), stamp.x);
  }
  if (lines.z > 0.) {
    vec2 q = (uv - lines.xy) * vec2(aspect, 1); float r = length(q), a = atan(q.y, q.x) / TAU, k = 0.;
    for (int i = 0; i < 2; i++) { float n = i == 0 ? 90. : 210., cell = floor(a * n), h = hash(vec2(cell, boil * 7. + float(i) * 31.)), in_ = lines.w + .5 * hash(vec2(cell, boil * 3. + 9.)), wide = clamp((r - in_) * 1.3, 0., 1.) * .5; k = max(k, step(1. - lines.z * .55, h) * step(abs(fract(a * n) - .5), wide)); }
    c = mix(c, speed, k * .92);
  }
  if (dash.x > 0.) {
    vec2 q = spun(-dash.y) * (gl_FragCoord.xy / size.y - .5); float k = 0.;
    for (int i = 0; i < 2; i++) { float n = i == 0 ? 46. : 120., row = floor(q.y * n), h = hash(vec2(row, 3. + float(i))), x = q.x * (.5 + h) + time * dash.z * (3. + 5. * h) + h * 40., cell = floor(x), long_ = hash(vec2(cell, row)); float u = fract(x); k = max(k, step(1. - dash.x * .3, long_) * step(abs(fract(q.y * n) - .5), .46 * smoothstep(0., .5, u) * smoothstep(1., .92, u))); }
    c = mix(c, speed, k * .85);
  }
  if (seam.w > 0.) {
    float s = dot(mid, seam.xy) + seam.z + .012 * (noise(vec2(uv.y * 26., boil * 3.)) - .5), bolt = .016 * seam.w * (.7 + .8 * noise(vec2(uv.y * 40., boil * 5.)));
    if (abs(s) < bolt * 1.75) c = ink;
    if (abs(s) < bolt) c = vec3(1, 1, .95);
  }
  c = mix(c, flash.rgb, flash.a);
  if (wipe.x > 0.) {
    float side = dot(mid * vec2(aspect, 1), vec2(cos(wipe.y), sin(wipe.y))) / (aspect * .62) * .5 + .5, rag = wipe.z * (cloud(gl_FragCoord.xy / (90. * S) + boil) - .5) + wipe.z * .5 * (noise(gl_FragCoord.xy / (17. * S)) - .5);
    c = mix(c, ink, smoothstep(-.004, .004, wipe.x * (1. + wipe.z * 1.6) - wipe.z * .8 - side - rag));
  }
  float v = 1. - smoothstep(.35, .95, length(mid * vec2(1.05, 1.2))) * .42;
  c *= v;
  c += (hash(gl_FragCoord.xy + fract(boil) * 91.) - .5) * .035;
  o = vec4(mix(c, vec3(0), fade), 1);
}`;
