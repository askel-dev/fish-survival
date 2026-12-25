import { SQUARE } from '../src/film-shaders';
import { Stage, type Picture } from '../src/film-stage';

/*
 * A stage for what swims in front of the page: only who is in the picture is drawn, and the line round them, and the rest of it
 * is clear. The film's own stage draws as ever, and this then takes away what is only water.
 */
const CUT = /* glsl */ `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D form;
uniform vec2 size;
uniform float boil;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3. - 2. * k); return mix(mix(hash(i), hash(i + vec2(1, 0)), k.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), k.x), k.y); }
bool there(vec2 p) { return texture(form, p).z > .002; }
void main() {
  if (there(uv)) { o = vec4(1); return; }
  // As far out as PAGE in film-shaders.ts inks its line.
  float S = size.y / 1080., thick = (1.7 + 1.5 * noise(gl_FragCoord.xy / (34. * S) + boil * 17.)) * S, line = 0., outer = 0.;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * .7853982; vec2 way = vec2(cos(a), sin(a)) * thick / size;
    for (int r = 1; r <= 2; r++) if (there(uv + way * float(r) * .62)) line += 1.;
    vec2 p = uv + way * 2.1; int id = int(texture(form, p).z * 255. + .5);
    if (id > 0 && id != 40) outer += 1.;
  }
  o = vec4(max(smoothstep(.8, 5., line), smoothstep(.6, 2.6, outer)));
}`;

export class Front {
  readonly stage: Stage;
  private readonly gl: WebGL2RenderingContext;
  private readonly cut: WebGLProgram;

  constructor(private readonly canvas: HTMLCanvasElement) {
    // Asked for first, so that the stage gets one that can be clear.
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })!;
    this.stage = new Stage(canvas);
    this.cut = gl.createProgram()!;
    for (const [kind, text] of [[gl.VERTEX_SHADER, SQUARE], [gl.FRAGMENT_SHADER, CUT]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(this.cut, s); }
    gl.linkProgram(this.cut);
    if (!gl.getProgramParameter(this.cut, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.cut) ?? 'cut');
  }

  draw(picture: Picture, t: number): void {
    const { gl, cut, canvas } = this;
    this.stage.draw(picture, t);
    gl.useProgram(cut); gl.bindVertexArray(null);
    // The stage keeps what everything is made of at 1.
    gl.uniform1i(gl.getUniformLocation(cut, 'form'), 1); gl.uniform2f(gl.getUniformLocation(cut, 'size'), canvas.width, canvas.height); gl.uniform1f(gl.getUniformLocation(cut, 'boil'), Math.floor(t * 8) * .37);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }
}
