import { BEAM, CELL, FIRST, LEVELS, HANGS, PURE, SELF } from './glow';
import { CLOUD_BY, LAMP, LAMP_WET, inksOf } from './light';
import { LAND, View, clouds } from './view';

/*
 * The picture on the page. A `View` leaves its frame as pictures the size of the art, each pixel with how far it is off
 * its true place; here the graphics card makes the screen's own pixels of them. Every art pixel stays one flat square,
 * but it stands where it truly is, and shade and lamplight fall smoothly over it. finish.ts gives the same light in plain
 * code, for pictures made without a page and where there is no WebGL2 (there everything keeps to whole art pixels, but
 * for the view itself). Change one and change the other.
 */
const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;
const vec = (c: readonly number[]): string => `vec3(${c.map(v => (v / 255).toFixed(6)).join(',')})`;
const three = (c: readonly number[]): string => `vec3(${c.map(v => v.toFixed(4)).join(',')})`;
/** In `shade`, beside the kinds of light: something here or next to it is off its whole pixel. */
const BUSY = 64;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp isampler2D; precision highp usampler2D;
uniform sampler2D picture, tone, lamps, sun, sky, shine;
uniform isampler2D push;
uniform usampler2D fallen, shade, deep;
uniform ivec2 size, slip, from, page;
uniform int fine;
uniform vec3 cloud, lo, hi, dark, sea, figure, spot;
uniform float bend, grey, lamp, night;
uniform vec4 beam;
uniform vec2 lights;
out vec4 color;
const int LAND = ${LAND};
const uint ON = 1024u, LEAFY = 2048u, BED = 4096u;
ivec2 off(int v) { return ivec2(v << 27 >> 27, v << 22 >> 27); }
bool within(ivec2 p) { return p.x >= 0 && p.y >= 0 && p.x < fine && p.y < fine; }
int rankAt(ivec2 p) { int r = texelFetch(push, p, 0).r >> 10; return r != 0 ? r : texelFetch(deep, p, 0).r > 0u ? 0 : LAND; }
/** The pixel this one lies towards, from a pixel that has moved by \`r\`. */
ivec2 beside(ivec2 q, ivec2 u, ivec2 r) { return clamp(q + ivec2(greaterThanEqual(u, r + fine)) - ivec2(lessThan(u, r)), ivec2(0), size - 1); }
/** What a spot of colour \`on\` gives back of the light of what shines (glow.ts): the things \`about\` it, and the lighthouse. \`at\` is in art pixels of the view. */
vec3 shone(vec3 on, vec3 about, vec2 at) {
  vec3 light = (on + ${HANGS.toFixed(3)}) * about;
  if (beam.w > 0.) {
    vec2 d = (at - beam.xy) * vec2(1., 1.2), way = vec2(cos(beam.z), sin(beam.z));
    float along = abs(dot(d, way)), u = (d.x * way.y - d.y * way.x) / (${BEAM.wide.toFixed(2)} + along * ${BEAM.opens.toFixed(3)}), side = max(0., 1. - u * u);
    light += (on * ${three(BEAM.rgb.map(v => v * BEAM.k))} + ${three(BEAM.haze)}) * side * side * max(0., 1. - along / ${BEAM.far.toFixed(1)}) * beam.w;
  }
  return light;
}
/** A colour of the picture as the hour and the lamps make it. \`fall\` is the shadow on it, \`k\` how it takes the light, \`t\` its tone. */
vec3 lit(vec4 c, int fall, uint k, ivec2 win, ivec2 q, float t, vec2 at) {
  int a = int(c.a * 255. + .5);
  float own = 0.;
  if (a >= ${FIRST} && a < ${FIRST + LEVELS}) { own = float(a - ${FIRST - 1}) / ${LEVELS.toFixed(1)}; a = 255; }
  bool wet = texelFetch(deep, win, 0).r > 0u, raised = (k & 8u) != 0u, given = (k & 24u) != 0u;
  if (given || ((fall & int(BED)) != 0 && !wet)) fall = 0;
  if (a < 253 || (a == 253 && fall == 0)) return c.rgb;
  vec3 light = vec3(dot(c.rgb, vec3(.3, .59, .11))), curve = pow(mix(c.rgb, light, grey), vec3(bend)), plain = lo + (hi - lo) * curve, top = hi;
  if (a == 254) return mix(plain, c.rgb, lamp);
  float veil = given ? 0. : t, soft = float(fall >> 13) / 8.;
  vec3 open = given || cloud.z <= 0. || (fall != 0 && soft == 0.) ? hi : mix(hi, dark, texture(sky, (vec2(q) + cloud.xy + .5) / 1024.).r * cloud.z * (1. - veil));
  if (fall != 0) {
    float sunny = (fall & int(LEAFY)) != 0 ? texelFetch(sun, (q + from) & 127, 0).r : 0.;
    top = mix(mix(mix(wet ? sea : dark, wet ? hi : spot, sunny), hi, veil), open, soft);
  } else if ((k & 2u) != 0u) top = mix(figure, spot, t);
  else if ((k & 1u) != 0u) top = mix(hi, figure, t);
  else if (raised) top = mix(hi, dark, t * ${CLOUD_BY.toFixed(3)});
  else top = open;
  plain = lo + (top - lo) * curve;
  if (night > 0.) {
    vec4 about = texture(shine, ((at + lights) / ${CELL.toFixed(1)} + .5) / vec2(textureSize(shine, 0)));
    plain += shone(c.rgb, about.rgb * (raised ? .35 : 1.), at);
    plain = mix(plain, clamp(mix(light, c.rgb, ${PURE.toFixed(3)}) * ${SELF.toFixed(3)}, 0., 1.), own * about.a);
  }
  float near = texelFetch(lamps, win, 0).r;
  if (!raised && wet) near = max(0., near - ${LAMP_WET.toFixed(6)});
  if (near > 0.) {
    vec3 foot = mix(${vec(LAMP.edgeLo)}, ${vec(LAMP.coreLo)}, near), glow = mix(foot, mix(${vec(LAMP.edgeHi)}, ${vec(LAMP.coreHi)}, near), pow(c.rgb, vec3(.9)));
    float by = pow(near, .8) * lamp;
    // A lamp never takes light away, but it may warm a blue.
    plain = vec3(max(plain.rg, mix(plain.rg, glow.rg, by)), mix(plain.b, max(glow.b, plain.b * .72), by));
  }
  return min(plain, 1.);
}
void main() {
  ivec2 p = ivec2(int(gl_FragCoord.x), page.y - 1 - int(gl_FragCoord.y)) + slip, q = p / fine, win = q;
  int fall = int(texelFetch(fallen, q, 0).r);
  // Most of the picture stands still, with nothing beside it that doesn't.
  if ((texelFetch(shade, q, 0).r & ${BUSY}u) != 0u) {
    int own = texelFetch(push, q, 0).r, shadow = fall, rank = rankAt(q);
    bool here = texelFetch(deep, q, 0).r > 0u;
    ivec2 u = p - q * fine, r = off(own), s = off(shadow);
    int best = within(u - r) ? rank : -1;
    if (!within(u - s)) fall = 0;
    for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
      ivec2 d = ivec2(a, b), n = q + d;
      if (d == ivec2(0) || n.x < 0 || n.y < 0 || n.x >= size.x || n.y >= size.y) continue;
      int v = texelFetch(push, n, 0).r, c = int(texelFetch(fallen, n, 0).r), k = v >> 10;
      if ((v & 1023) != 0 && k > best && (k > LAND || here) && within(u - d * fine - off(v))) { best = k; win = n; }
      if ((fall & int(ON)) == 0 && (c & int(ON)) != 0 && (c & 1023) != 0 && within(u - d * fine - off(c))) fall = c;
    }
    if (best < 0) { ivec2 n = beside(q, u, r); win = rankAt(n) < rank ? n : q; }
    if ((fall & int(ON)) == 0 && (shadow & int(ON)) != 0) fall = int(texelFetch(fallen, beside(q, u, s), 0).r);
  }
  if ((fall & int(ON)) == 0) fall = 0;

  uint k = texelFetch(shade, win, 0).r;
  vec2 at = vec2(p) / float(fine);
  color = vec4(lit(texelFetch(picture, win, 0), fall, k, win, q, texelFetch(tone, win, 0).r, at), 1.);
}`;

type Form = readonly [inner: number, format: number, type: number];
/** A canvas that shows a `View`, a screen pixel at a time. */
export class Screen {
  private gl: WebGL2RenderingContext | null;
  private flat: CanvasRenderingContext2D | null = null;
  private image: ImageData | null = null;
  private program: WebGLProgram | null = null;
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  private w = 0; private h = 0;
  private scale = 1; private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
    if (!this.gl) { this.flat = canvas.getContext('2d', { alpha: false }); return; }
    // The card may drop everything it holds (a laptop waking, a busy phone) and give it back later.
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.program = null; });
    canvas.addEventListener('webglcontextrestored', () => this.ready());
    try { this.ready(); } catch (e) {
      // A card that won't have the program: a canvas that has been the card's can't be drawn on by hand, so a new one takes its place.
      console.warn(e);
      this.canvas = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(this.canvas);
      this.gl = null;
      this.flat = this.canvas.getContext('2d', { alpha: false });
    }
  }

  private ready(): void {
    const gl = this.gl!, program = gl.createProgram()!;
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (gl.isContextLost()) return;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');
    gl.useProgram(program);
    this.program = program;
    this.at.clear();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    NAMES.forEach((name, k) => {
      gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      const smooth = name === 'sky' || name === 'shine' ? gl.LINEAR : gl.NEAREST, wrap = name === 'sky' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, smooth], [gl.TEXTURE_MAG_FILTER, smooth], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]] as const) gl.texParameteri(gl.TEXTURE_2D, p, v);
      gl.uniform1i(this.where(name), k);
    });
    this.fill('sky', 1024, 1024, [gl.R8, gl.RED, gl.UNSIGNED_BYTE], clouds());
    this.w = this.h = 0;
  }
  private where(name: string): WebGLUniformLocation | null {
    let at = this.at.get(name);
    if (at === undefined) this.at.set(name, (at = this.gl!.getUniformLocation(this.program!, name)));
    return at;
  }
  private fill(name: (typeof NAMES)[number], w: number, h: number, [inner, format, type]: Form, px: ArrayBufferView, anew = true): void {
    const gl = this.gl!;
    gl.activeTexture(gl.TEXTURE0 + NAMES.indexOf(name));
    if (anew) gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, px); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, type, px);
  }

  /** Its size in the screen's own pixels, `dpr` of them to one of the page's, and a view to fill it, `scale` of them to an art pixel. */
  fit(w: number, h: number, dpr: number, scale: number): View {
    // An art pixel more each way: the view's corner is seldom at a whole one.
    const { canvas: c } = this, v = new View(Math.ceil(w / scale) + 1, Math.ceil(h / scale) + 1, this.gl ? scale : 1), wide = this.gl ? w : v.w * scale, high = this.gl ? h : v.h * scale;
    c.width = this.gl ? w : v.w; c.height = this.gl ? h : v.h;
    c.style.width = `${wide / dpr}px`; c.style.height = `${high / dpr}px`;
    this.scale = scale; this.dpr = dpr;
    this.image = this.gl ? null : new ImageData(new Uint8ClampedArray(v.out.buffer as ArrayBuffer), v.w, v.h);
    return v;
  }
  /** Marks each art pixel that has one off its place in it or beside it: only there does the card look round. */
  private stirred({ w, h, push, cast, moved, shade }: View): void {
    for (let y = 0; y < h; y++) {
      if (!moved[y]) continue;
      const up = y > 0 ? -w : 0, down = y < h - 1 ? w : 0;
      for (let i = y * w, end = i + w, clear = i; i < end; i++) {
        if (!((push[i] | cast[i]) & 1023)) continue;
        for (let k = Math.max(clear, i - 1, y * w), to = Math.min(end, i + 2); k < to; k++) { shade[k + up] |= BUSY; shade[k] |= BUSY; shade[k + down] |= BUSY; }
        clear = i + 2;
      }
    }
  }
  /** Shows the frame a view has drawn with its corner at world (x, y). */
  show(v: View, x: number, y: number): void {
    const { canvas, gl, flat, scale, dpr } = this, { width: w, height: h } = canvas;
    if (!gl) {
      flat!.putImageData(this.image!, 0, 0);
      const by = (n: number) => -Math.round((n - Math.floor(n)) * scale) / dpr;
      canvas.style.transform = `translate(${by(x)}px, ${by(y)}px)`;
      return;
    }
    if (!this.program) return;
    const anew = v.w !== this.w || v.h !== this.h, byte: Form = [gl.R8, gl.RED, gl.UNSIGNED_BYTE], count: Form = [gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE], ink = inksOf(v.env);
    this.w = v.w; this.h = v.h;
    this.stirred(v);
    this.fill('picture', v.w, v.h, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], new Uint8Array(v.out.buffer), anew);
    this.fill('push', v.w, v.h, [gl.R32I, gl.RED_INTEGER, gl.INT], v.push, anew);
    this.fill('fallen', v.w, v.h, [gl.R16UI, gl.RED_INTEGER, gl.UNSIGNED_SHORT], v.cast, anew);
    this.fill('shade', v.w, v.h, count, v.shade, anew);
    this.fill('deep', v.w, v.h, count, v.z, anew);
    this.fill('tone', v.w, v.h, byte, v.tone, anew);
    this.fill('lamps', v.w, v.h, byte, v.lamps, anew);
    this.fill('sun', 128, 128, byte, v.sun, anew);
    const { shine, beam } = v;
    if (anew || v.env.dark > 0) this.fill('shine', shine.w, shine.h, [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], shine.px, anew);
    gl.viewport(0, 0, w, h);
    const { cloud } = v, turn = (n: number) => ((n % 1024) + 1024) % 1024;
    gl.uniform2i(this.where('size'), v.w, v.h); gl.uniform2i(this.where('slip'), v.slipX, v.slipY); gl.uniform2i(this.where('from'), v.cx, v.cy); gl.uniform2i(this.where('page'), w, h);
    gl.uniform1i(this.where('fine'), v.fine);
    gl.uniform3f(this.where('cloud'), turn(v.cx + cloud.x), turn(v.cy + cloud.y), cloud.much * CLOUD_BY);
    for (const [name, c] of [['lo', ink.lo], ['hi', ink.hi], ['dark', ink.deep], ['sea', ink.sea], ['figure', ink.figure], ['spot', ink.spot]] as const) gl.uniform3f(this.where(name), c[0] / 255, c[1] / 255, c[2] / 255);
    gl.uniform1f(this.where('bend'), ink.bend); gl.uniform1f(this.where('grey'), ink.grey); gl.uniform1f(this.where('night'), v.env.dark);
    gl.uniform2f(this.where('lights'), v.cx - shine.x0, v.cy - shine.y0); gl.uniform4f(this.where('beam'), beam.x, beam.y, Math.atan2(beam.sin, beam.cos), beam.by);
    gl.uniform1f(this.where('lamp'), ink.lamp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
const NAMES = ['picture', 'push', 'fallen', 'shade', 'deep', 'tone', 'lamps', 'sun', 'sky', 'shine'] as const;
