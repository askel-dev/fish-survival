import { FIRST, LEVELS } from './glow';
import { POND } from './map';
import { P } from './palette';
import {
  AGES, COVE_X, COVE_Y, DULL, FAINT, LIP_SHADE, MOON, MOONLIT, MOON_R, MOON_SPARK, MOON_X, MOON_Y, NEAR, OUT, PONDS, POND_RIM, SLOPE, SPARK, SPARK_AT, STEPS, Surf, TONES, Tone,
} from './sea';
import { CLEAR, COMMON, MISTED, RANK, ROW, TOP, f } from './shaders';
import { SHINES } from './shaders-scene';
import type { Color } from './kit';

/*
 * The sea on the card, a pixel at a time, from what sea.ts has: the bed seen through the water, surf and old foam, what is
 * laid on the water, then the lamps, whatever stirs it, and the mist (mist.ts) over the lot.
 */
const rgba = (c: Color): string => `ivec4(${[0, 8, 16, 24].map(q => c >>> q & 255).join(',')})`;
/** What the water makes of what is seen through it (`SeaTables`): the sea's lines, then the pond's. */
export const WATER_SIZE = STEPS * TONES * 2 + PONDS.length * 6;

/** How much of the water goes over a player's animal: at least, more of it over what is dark, more where the waves catch the light, and how much less of it all after dark; then how high a wave does that, and how low it leaves shade. */
const VEIL = { least: .14, dark: .3, light: .1, night: .4, lit: 278, shade: 196 } as const;

const UNDER = `
uniform sampler2D under0, under1, under2;
/** What lies under the water at a pixel of the view: its colour, how it takes the light, how deep it is, and whether it swims or rocks there, so the water leaves it straight. */
struct Bed { ivec3 c; int kind; int deep; bool moves; };
Bed bedAt(ivec2 p) {
  ivec4 g = ivec4(groundAt(p + view.xy)), a = whole(texelFetch(under0, p, 0));
  int kind = whole(texelFetch(under2, p, 0).r);
  if (kind == 0) return Bed(g.rgb, 255, g.a, false);
  return Bed(a.rgb, kind, min(g.a, a.a), texelFetch(under1, p, 0).rg != vec2(0.));
}
float waveAt(ivec2 w) { return slid(SWELL, w.x, w.y) + slid(CROSSING, w.x * 201 >> 8, w.y * 211 >> 8); }
/** How far the brook has a pixel to itself: under 12, it runs there. */
bool runs(ivec2 w, uint calm) { return calm < 12u; }
`;

/**
 * What foam there is at each pixel, before the rest of the sea, which asks for it at the pixels round about too: what the
 * surf does there, and old foam, 1 or 2 where it is thicker.
 */
export const skimFragment = COMMON + UNDER + `
out vec4 o0;
/** How far a coast lets its waves run. */
float roomAt(ivec2 w, uint calm) {
  float dx = float(w.x - ${COVE_X}) * .8, dy = float(w.y - ${COVE_Y}), room = 1. - clamp((30000. - dx * dx - dy * dy) * .0001, 0., 1.) * .26;
  if (w.y < 690 && w.x > 420 && w.x < 1570) room -= .48 * min(1., min(float(690 - w.y) * .018, min(float(w.x - 420) * .02, float(1570 - w.x) * .02)));
  return calm < 22u ? 0. : calm < 64u ? room * float(calm) / 64. : room;
}
/**
 * What the breaking waves do \`d\` pixels up the sand from the water's edge (negative: out in the water). Each is a sheet of
 * foam cells with a solid lip, small cells behind it and wide ones further out, that runs up in tongues; its walls thin to
 * threads as it slides back, and the sand it leaves is dark until the next.
 */
int surfAt(ivec2 w, float d, uint calm) {
  float room = roomAt(w, calm);
  if (room <= 0.) return ${Surf.None};
  int hx = w.x >> 1, hy = w.y >> 1;
  vec2 part = vec2(hx & 3, hy & 3) / 4.;
  vec4 n = tile(WAVES_TILE, hx >> 2, hy >> 2);
  float along = floor(mix(mix(n.x, n.y, part.x), mix(n.z, n.w, part.x), part.y)), tongue = tile(WAVES_TILE, w.x * 3 >> 2, hy + 33).x, rag = tile(WAVES_TILE, w.x, w.y).x;
  // A wave's turn in ten thousandths, and each of those in as many as it has ages: whole numbers, so a column never runs ahead.
  int p = (int(along) * 46 + w.x * 13 + 640000) * ${AGES} + beats2.y, age = p % ${AGES * 10000} / 10000, k = age, wave = beats2.x + p / ${AGES * 10000} - 64;
  float edge = (tongue - 128.) * .082 + (rag - 128.) * .016, reach = (8. + along * .026) * room, from = ${f(-OUT)} * room;
  // The newest wave first; where it hasn't come yet, the one before it is still sliding back.
  vec2 life = table(${ROW.surf}, k).xy;
  float front = from + (reach - from) * life.x + edge;
  bool shaded = d > front && d < front + 2.3 && float(age) > ${f(AGES * .2)};
  if (d > front) { k = age + ${AGES}; wave--; life = table(${ROW.surf}, k).xy; front = from + (reach - from) * life.x + edge; }
  float behind = front - d;
  if (behind < 0.) return shaded ? ${Surf.Shade} : d < reach + edge ? ${Surf.Wet} : ${Surf.None};
  if (behind < (k < ${AGES / 2} ? 2.6 : 1.5) && (life.y > 14. || rag > 150. - life.y)) return float(k) < ${f(AGES * .7)} ? ${Surf.White} : ${Surf.Pale};
  float width = 25. * room + (tongue - 128.) * .07;
  if (behind >= width) return behind < width + 1.5 + floor(rag / 64.) && k < ${AGES} ? ${Surf.Drop} : ${Surf.None};
  // The foam lies on the water, so it goes up and back with it, whole.
  bool small = behind < width * .44 + (rag - 128.) * .02;
  float wall = tile(small ? FINE_NET_TILE : WIDE_NET_TILE, w.x + wave * 91, w.y + wave * 37 + int(life.x * 15.)).x;
  float most = life.y + (behind > width - 2. ? 22. : 0.) + float((int(tongue + along) >> 1) - 128 >> 2) - (small ? 4. : 0.);
  if (wall < most) return float(k) > ${f(AGES * .95)} ? ${Surf.Dim} : wall < most - 20. && float(k) < ${f(AGES * .7)} ? ${Surf.White} : ${Surf.Pale};
  return small ? ${Surf.Thin} : ${Surf.Clear};
}
/** A clump of old foam, drifting, with holes in it, coming and going as the waves pass under it: how much, or 0. */
float clump(ivec2 w, float wave, uvec4 s) {
  int off = int(s.r) - 128;
  if (wave <= 306. || off <= 40 || slid(PATCHY, w.x >> 3, w.y >> 2) <= 214.) return 0.;
  float k = slid(HOLES, w.x, w.y) + float(int(wave - 306.) >> 1);
  return k > 168. + NIGHT * 60. ? k : 0.;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), w = p + view.xy;
  uvec4 s = shoreAt(w);
  int off = int(s.r) - 128, k = off < 44 && off > -50 ? surfAt(w, float(-off), s.a) : ${Surf.None}, old = 0;
  if ((k == ${Surf.None} || k == ${Surf.Wet} || k == ${Surf.Shade}) && !runs(w, s.a)) {
    float much = clump(w, waveAt(w), s);
    if (much > 0.) {
      // Only over deep water. It lies on a crest, which shows what is a pixel further on.
      Bed b = bedAt(p), n = b;
      if (!b.moves && p.x + 1 < view.z) { n = bedAt(p + ivec2(1, 0)); if (n.deep == 0 || n.moves) n = b; }
      if (n.deep > 44) old = much > 226. ? 2 : 1;
    }
  }
  o0 = vec4(byte(k), byte(old), 0., 1.);
}`;

export const seaFragment = COMMON + MISTED + UNDER + `
layout(std140) uniform Water { vec4 lines[${STEPS * TONES * 2}]; vec4 pondLines[${PONDS.length * 6}]; };
uniform sampler2D skim, laid0, laid1, laid2;
out uvec4 o0;
${SHINES}
const ivec4 FOAM[4] = ivec4[4](ivec4(0), ${rgba(P.foam[2])}, ${rgba(P.foam[1])}, ${rgba(P.foam[0])});
int deepAt(ivec2 w) { return int(groundAt(w).a); }
ivec4 through(ivec3 c, int step_, int tone, int kind) { int k = (step_ * ${TONES} + tone) * 2; return ivec4(ivec3(clamp(vec3(c) * lines[k].rgb + lines[k + 1].rgb, 0., 255.)), kind); }
/** Something that shines by itself under the water: its own colour comes up through what the water makes of it. */
ivec4 risen(ivec4 v, Bed b) {
  float up = rises(b.deep);
  int k = int(225. * up * DARK);
  return ivec4((v.rgb * (256 - k) + b.c * k) >> 8, ${FIRST} + int(float(b.kind - ${FIRST}) * up));
}
bool living(int kind) { return DARK > 0. && kind < ${FIRST + LEVELS}; }

/** The surf at a pixel of the view, and old foam (\`skimFragment\`). */
ivec2 skimAt(ivec2 p) { return whole(texelFetch(skim, p, 0)).rg; }
bool foams(int s) { return s >= ${Surf.White} && s <= ${Surf.Dim}; }
ivec4 lipAt(int s) { return s == ${Surf.White} ? ivec4(lip) : FOAM[s]; }

/** A pixel of the pond: still water, so no surf and no foam, only slow bands from the bank in, and a thin broken line along its edge. */
ivec4 pondAt(ivec2 p, ivec2 w, Bed b, int inside) {
  float a = slid(POND_A, w.x, w.y), c = slid(POND_B, w.x, w.y * 2);
  bool edge = (p.x > 0 && deepAt(w - ivec2(1, 0)) == 0) || (p.x < view.z - 1 && deepAt(w + ivec2(1, 0)) == 0) || (p.y > 0 && deepAt(w - ivec2(0, 1)) == 0) || (p.y < view.w - 1 && deepAt(w + ivec2(0, 1)) == 0);
  if (edge && slid(POND_RIM, w.x * 2, w.y * 3) > 104.) return ${rgba(POND_RIM)};
  if (moon.y > .1) {
    vec4 n = tile(RIPPLES_TILE, beats2.w, w.y * 3);
    float dy = float(w.y) - ${f(MOON_Y)}, cut = mix(n.x, n.y, parts2.w), dx = float(w.x) - ${f(MOON_X)} - clamp((cut - 128.) / 24., -1., 2.); dy *= 1.25;
    float d = dx * dx + dy * dy;
    if (d < ${f(MOON_R * MOON_R)} && b.deep > 9) { if (cut < 196.) return d > 46. || (dx < -1. && dy < 2. && d > 9. && dx > -5. && dy > -4.) ? ${rgba(MOON[1])} : ${rgba(MOON[2])}; }
    else if (d < 260. && a + c > 344. && (w.y & 1) != 0) return ${rgba(MOON[0])};
  }
  float in2 = float(inside) + (a - 128.) * .024;
  vec4 l = pondLines[(in2 < 2.5 ? 0 : in2 < 7. ? 1 : in2 < 13. ? 2 : in2 < 20. ? 3 : 4) * 6 + (a + c > 338. ? 2 : a + c < 176. ? 0 : 1) + (b.deep < 10 && inside > 1 ? 3 : 0)];
  return ivec4(ivec3(clamp(vec3(b.c) * l.w + l.rgb, 0., 255.)), 255);
}

/**
 * One of the players' animals near the top. The water goes over it too, but thinly: the water's own colour with none of the
 * bed's, most of it over what is dark, and the light and shade of the same waves, which run on across its back from the sea
 * round it. No glint and no foam: they would break up its shape.
 */
ivec4 clearAt(Bed b, ivec2 w) {
  ivec4 v = through(b.c, min(b.deep >> 4, ${STEPS - 1}), ${Tone.Still}, b.kind);
  v.rgb += (ivec3(b.c) - v.rgb) * max(0, ${TOP} - b.deep) / ${TOP};
  float wave = waveAt(w);
  // A back is broad and near the top, so it takes the light of a wave well before its crest.
  int tone = wave > ${f(VEIL.lit)} ? ${Tone.Crest} : wave < ${f(VEIL.shade)} ? ${Tone.Trough} : ${Tone.Still};
  float dark = 1. - float(max(v.r, max(v.g, v.b))) / 255., much = ${f(VEIL.least)} + ${f(VEIL.dark)} * dark + (tone == ${Tone.Crest} ? ${f(VEIL.light)} : 0.);
  // After dark it shines by itself, and that is all there is to see it by.
  v.rgb = ivec3(mix(vec3(v.rgb), vec3(through(${rgba(P.sea[2])}.rgb, min(int(groundAt(w).a) >> 4, ${STEPS - 1}), tone, 255).rgb), much * (1. - DARK * ${f(VEIL.night)})) + .5);
  if (tone == ${Tone.Trough}) v.rgb = v.rgb * 14 >> 4;
  return living(b.kind) ? risen(v, b) : v;
}
/** The picture at a pixel, and whether it is the water's own, a glint or foam, that hides what swims there. */
bool skin = false;
ivec4 seaAt(ivec2 p, ivec2 w, Bed b, uvec4 s) {
  ivec2 foam_ = skimAt(p);
  int shore_ = int(s.r) - 128;
  if (many.w != 0 && w.y > ${POND.y - POND.ry - 14} && w.y < ${POND.y + POND.ry + 14} && w.x > ${POND.x - POND.rx - 18} && w.x < ${POND.x + POND.rx + 18}) {
    if (b.deep == 0) return ivec4(b.c, 255);
    ivec4 v = pondAt(p, w, b, shore_);
    return living(b.kind) ? risen(v, b) : v;
  }
  if (b.deep == 0) {
    int k = shore_ > -19 && shore_ <= 0 ? foam_.r : ${Surf.None};
    if (foams(k)) return lipAt(k);
    if (k == ${Surf.Clear}) return through(b.c, 0, ${Tone.Still}, 255);
    if (k == ${Surf.Thin}) return through(b.c, 3, ${Tone.Still}, 255);
    // Sand with the lip's shade on it, and sand still wet.
    if (k == ${Surf.Shade}) { const ivec3 lies = ${rgba(LIP_SHADE)}.rgb; return ivec4((b.c >> 2) + (lies >> 1) + (lies >> 2), 255); }
    if (k == ${Surf.Wet}) return ivec4((b.c >> 2) * 3, 255);
    return ivec4(b.c, 255);
  }
  if (shore_ < 44 && shore_ > -50) {
    // Inside a sheet of foam: its walls, and calm clear water in the holes, greener close behind the lip.
    int k = foam_.r;
    if (foams(k)) { skin = true; return lipAt(k); }
    if (k == ${Surf.Thin}) return through(b.c, 3, ${Tone.Still}, 255);
    if (k == ${Surf.Drop}) return through(b.c, 3, ${Tone.Trough}, 255);
    if (k == ${Surf.Clear}) return through(b.c, b.deep > 13 ? 2 : 0, ${Tone.Still}, 255);
  }
  float wave = waveAt(w);
  // The surface bends what is under it a pixel to one side or the other.
  int bend = wave > 300. ? 1 : wave < 208. ? -1 : 0;
  if (bend != 0 && !b.moves && p.x + bend >= 0 && p.x + bend < view.z) {
    ivec2 to = ivec2(bend, 0);
    Bed n = bedAt(p + to);
    if (n.deep != 0 && !n.moves && !(bend < 0 && foams(skimAt(p + to).r))) b = n;
  }
  int d = b.deep, dim = int(s.b), over = int(wave) - 255;
  int ragged = int(slid(SHOALS, w.x >> 1, w.y >> 1)) - 128;
  // Deep water: the bands of light, in steps, wider in the image than the waves and a third as fast. The patches fray their edges, or one now and then runs dead straight.
  int lit = 0;
  if (d > 84) {
    int k = int(slid(BEAMS_A, w.x + (over >> 5) >> 1, w.y >> 1)) + (int(slid(BEAMS_B, w.x >> 1, w.y >> 1)) >> 2) + (ragged >> 2) - dim;
    lit = k > 232 ? 62 : k > 190 ? 40 : k > 150 ? 20 : 0;
    if (d < 150) lit = lit * (d - 84) >> 7;
    // Off home the floor falls away gently, and where they come up to full strength would be a line round every water.
    else if (d < 170 && dim != 0) lit = lit * (66 + (d - 150) * 3) >> 7;
  }
  // The shallows and the depths lie in big ragged patches, a step or two apart.
  int patch_ = shore_ <= 12 || d <= 10 ? 0 : d < 60 ? ragged * 144 >> 9 : int(table(${ROW.patches} + (dim >> 2), ragged + 128)[dim & 3]);
  int k = clamp((d - lit - patch_ + (over >> 4)) >> 4, 0, ${STEPS - 1}), tone = wave > water.x ? ${Tone.Crest} : wave < 168. ? ${Tone.Trough} : ${Tone.Still};
  if (d < 104) {
    // The net of light is broad and bright on pale sand close in, and gone soon after the shelf.
    float least = water.z + float((d >> 1) - (d < 44 && b.c.g > 160 ? 22 : 0));
    if (slid(NET_A, w.x, w.y) > least && slid(NET_B, w.x, w.y) + 46. > least) tone = ${Tone.Net};
  }
  if (shore_ < ${NEAR} && shore_ > 3) {
    // The swell coming in: broken lines that keep to the coast and waver.
    vec4 at = table(${ROW.shore}, shore_);
    float u = at.y + parts2.x + slid(WAVER, w.x >> 2, w.y >> 2) * .0046, whole_ = floor(u);
    if (u - whole_ < at.z && slid(BROKEN, (w.x >> 1) + (int(whole_) + beats2.x) * 61, w.y >> 1) > at.w) { tone = ${Tone.Film}; if (shore_ < 30 && k > 0) k--; }
  }
  if (p.y > 1 && p.x > 0 && d < 70 && shore_ > 30 && (skimAt(p - ivec2(1, 2)).g > 0 || skimAt(p - 1).g > 0)) { tone = ${Tone.Under}; if (k < 3) k++; }
  ivec4 v = through(b.c, k, tone, b.kind);
  if (living(b.kind)) v = risen(v, b);
  if (wave > water.y && (w.y & 1) != 0) {
    // The glints go by a beat, each row by its own.
    int twinkle = (beats.x + int(floor(parts.x + table(${ROW.surf}, w.y & 255).z))) * 3;
    if (tile(GRAIN_TILE, w.x + twinkle >> 2, w.y * 7).x > 200. - water.w * 24.) { v = ivec4(glint); skin = true; }
  }
  if (glade.x > 8.) {
    float off = (float(p.x) - glade.z + float(p.y) * ${f(SLOPE)}) / glade.y, down = (float(p.y) - glade.w) / moon.x, near = 1. - down * down - off * off;
    if (near > 0.) {
      float m = slid(GLITTER_A, w.x, w.y * 3 >> 1) + slid(GLITTER_B, w.x * 215 >> 8, w.y * 325 >> 8) + float(int(wave) >> 1) + near * glade.x;
      if (m > ${f(SPARK_AT)} && (w.y & 1) != 0 && d > 60) v = ${rgba(MOON_SPARK)};
      else if (m > 562.) v.rgb += (ivec3(${MOONLIT.join(',')}) - v.rgb) * (m > 624. ? 112 : 54) >> 8;
    }
  }
  if (runs(w, s.a)) {
    // Running water: short bright strokes, down the way it goes.
    int strand = (w.x - w.y) * 3 & 255;
    float run = tile(RIPPLES_TILE, w.x + w.y - beats.y - int(floor(parts.y + table(${ROW.surf}, strand).z)), strand).x;
    if (run > 176.) v = run > 208. ? FOAM[2] : FOAM[3];
  } else if (foam_.g > 0) { v = foam_.g > 1 ? FOAM[2] : FOAM[3]; skin = true; }
  return v;
}

/** A light over a pixel of the sea, which shows through it. The water is first taken to what the hour will make of it, and is finished here: the night's light over it would take the lamp's colour away. */
ivec4 lay(ivec4 v, vec4 wash) {
  vec3 c = vec3(v.rgb);
  if (v.a == 255 || v.a < ${FIRST + LEVELS}) c = (lo.rgb + (hi.rgb - lo.rgb) * pow(c / 255., vec3(eyes.x))) * 255.;
  return ivec4(ivec3(c + (wash.rgb - c) * wash.a / 256. + .5), 253);
}
/** A lamp in the water: a few short bars of its light under the glass, wavering, and a crest here and there round about catching a little. Not while the sea is still brighter than the lamp: its light would only be a brown stain. */
ivec4 lampOn(ivec4 v, ivec2 p, ivec2 w, vec4 l, float by) {
  float tall = floor(l.z * 1.1 + .5), wide = floor(l.z * .6 + .5);
  vec2 d = vec2(p) - l.xy;
  if (by <= .6 || d.y < -wide * .6 || d.y > tall || abs(d.x) > wide) return v;
  float down = clamp(d.y / tall, 0., 1.), sway = sin(float(w.y) * .55 + rocking.y) * (.8 + down * 1.8) + sin(float(w.y) * .21 - rocking.z) * (.8 + down * 1.4), core = (2.2 + down * 2.6) * 2.2;
  float side = abs(d.x - sway), sx = d.x / wide, sy = d.y / (wide * .6), round_ = 1. - sx * sx - sy * sy;
  bool inside = d.y > -4. && side < core;
  if (round_ <= 0. && !inside) return v;
  float rip = slid(GLASS_A, w.x, w.y) + float(int(slid(GLASS_B, w.x, w.y * 2)) >> 1), k = round_ > 0. ? round_ * 84. - 46. : -90.;
  if (inside) k = max(k, (1. - side / core) * 214. * (1. - down * .66) * (d.y < 0. ? 1. + d.y / 4. : 1.) - 22.);
  k = (k + (rip - 190.) * .8) * by;
  return k > ${f(DULL)} ? lay(v, table(${ROW.glass}, int(min(k, 255.)))) : v;
}
/** Sea that shines where something stirs it. The glows run together into one light, and the waves break that up. */
ivec4 stirredOn(ivec4 v, ivec2 p, ivec2 w) {
  float a = 0.;
  for (int k = 0; k < many.x; k++) {
    vec4 g = glows[k];
    vec2 d = (vec2(p) - g.xy) / (g.z * vec2(1., .72));
    float u = dot(d, d);
    if (u >= 1.) continue;
    // Together they are hardly brighter than either: a wake is dozens of them, and would pile up into one solid stripe.
    float b = g.w * (1. - u) * (1. - u * .4), most = max(a, b);
    a = floor(most > 178. ? most : min(178., most + min(a, b) * .06));
  }
  if (a == 0.) return v;
  int beat = beats.w + int(floor(parts.w + table(${ROW.surf}, w.y & 255).z));
  float n = a + (slid(STIR_A, w.x, w.y) - 128.) * .95 + (slid(STIR_B, w.x * 2, w.y * 2) - 128.) * .36;
  if (n <= 48. && a > 12. && tile(GRAIN_TILE, w.x + beat * 7, w.y + (beat >> 1) * 29).x > 252.) return ${rgba(SPARK)};
  return n > ${f(FAINT)} ? lay(v, table(${ROW.stir}, int(min(n, 255.)))) : v;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), w = p + view.xy;
  uvec4 s = shoreAt(w);
  Bed b = bedAt(p);
  bool wet_ = b.deep > 0;
  int mark = whole(texelFetch(under2, p, 0).g);
  bool clear = (mark & ${CLEAR}) != 0;
  ivec4 v = clear ? clearAt(b, w) : seaAt(p, w, b, s);
  int flags = 0, tone = 0, down = mark & 31;
  vec4 o1 = texelFetch(under1, p, 0);
  if (skin) { o1 = ranked(${RANK.skin}, ivec2(0), 0); down = 0; }
  vec4 k = texelFetch(laid2, p, 0);
  // A star goes out where the moon glitters. What is thrown up (2) lies over the animals too.
  if (k.a > 0. && !(whole(k.b) == 1 && v.a == 253) && (!clear || whole(k.b) == 2)) {
    ivec4 on = whole(texelFetch(laid0, p, 0));
    vec4 r = texelFetch(laid1, p, 0);
    v = ivec4(on.rgb + (on.a == 255 ? ivec3(0) : on.a == 128 ? v.rgb >> 1 : v.rgb * (255 - on.a) / 255), whole(k.r));
    flags = whole(k.g) & 224;
    if (r.a > 0.) { o1 = r; down = whole(k.g) & 31; }
  }
  if (wet_) {
    for (int n = 0; n < many.y; n++) v = lampOn(v, p, w, lamps[n * 3], lamps[n * 3].w);
    if (many.x > 0 && !clear && all(greaterThanEqual(p, stirred.xy)) && all(lessThanEqual(p, stirred.zw))) v = stirredOn(v, p, w);
  }
  if (many.z != 0) {
    // Low mist over the ground and the water. What stands up afterwards stands up out of it.
    ivec2 m = mistAt(w, b.deep);
    if (m.x >= 0) {
      vec3 much = mistOf(m.x);
      int thick = int(much.x);
      v = ivec4((v.rgb * (256 - thick) + ivec3(m.y != 0 ? top.rgb : pale.rgb) * thick) >> 8, shines(v.a) ? ${FIRST} + (v.a - ${FIRST}) * (256 - thick) / 256 : 255);
      tone = int(much.y);
    }
  }
  ivec4 r = whole(o1);
  o0 = uvec4(v.r | v.g << 8 | v.b << 16 | v.a << 24, r.r | r.g << 8 | r.b << 16 | (down | flags) << 24, tone, 0);
}`;
/**
 * Lays the sea out on the three textures that what stands is drawn over. The sea is worked out onto one and only then
 * spread: a shader that draws to several is made twice by Chrome on Windows, and this one takes most of a second to make.
 */
export const spreadFragment = COMMON + `
uniform usampler2D water_;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;
void main() {
  uvec3 v = texelFetch(water_, ivec2(gl_FragCoord.xy), 0).rgb;
  o0 = vec4(vec3(uvec3(v.r, v.r >> 8, v.r >> 16) & 255u) / 255., 1.); o1 = vec4(vec3(uvec3(v.g, v.g >> 8, v.g >> 16) & 255u) / 255., 1.);
  o2 = vec4(vec3(v.r >> 24, v.g >> 24, v.b) / 255., 1.);
}`;
