import { BIT, BIT_CORNER, BODY, BODY_CORNER, LENS, PAGE, SHAFTS, SQUARE } from './film-shaders';
import { RIG, type Model } from './film-sculpt';
import { STRIDE, type Mesh } from './film-mesh';
import { dot, facing, lens, placed, seenFrom, times, unit, type V3 } from './film-space';

/*
 * Draws the opening film: what is in each picture is told anew every frame, and nothing is remembered from the last.
 * It has a canvas and a graphics context of its own, which are given back when the film is over.
 */

/** Something of clay in the picture. */
export interface Body {
  readonly model: Model;
  /** Which of the two animals it swims and bites as, if its model isn't simply that one. */
  readonly like?: keyof typeof RIG;
  readonly at: V3; readonly aim?: V3; readonly roll?: number; readonly size?: number;
  /** How far through its tail's beat, how wide it swings, and how it curves to its right and up. */
  readonly swim?: readonly [beat: number, wide: number, turn: number, nod: number];
  /** From shut (0) to wide open (1). */
  readonly jaw?: number;
  /** Where it looks, ahead and up, how wide its pupil is and how far its lids are shut. */
  readonly eyes?: readonly [x: number, y: number, pupil: number, lid: number];
  /** How its lids slant, and what is in its eye: a glow for the hammerhead (less than 0 and it is dizzy), what it sees for the fish (less than 0 and it laughs with its eyes shut). */
  readonly brow?: readonly [slant: number, glow: number];
  /** For a laugh: how much its eyes stand out of its head, and how far they have come round to the front. */
  readonly pop?: readonly [out: number, round: number];
  /** For a hammerhead that is found out: how far the ends of its hammer hang, how much its lip wobbles, how far the corners of its mouth are drawn up, and how much of its teeth is hidden. */
  readonly sorry?: readonly [hang: number, wobble: number, corners: number, teeth: number];
  /** How far it is drawn out (over 1) or squashed (under 1). */
  readonly long?: number;
  readonly hue?: V3; readonly seed?: number; readonly flutter?: number; readonly dark?: number;
}
/** Bubble, speck, streak, burst, glint. */
export const BIT_KIND = { bubble: 0, speck: 1, streak: 2, burst: 3, glint: 4 } as const;
/** Something small that faces the camera. `pull` draws it out along its way, or turns it. */
export interface Bit { readonly at: V3; readonly size: number; readonly pull?: V3; readonly turn?: number; readonly hue: V3; readonly kind: keyof typeof BIT_KIND }
/** The colours of a picture and how it is inked. */
export interface Look {
  readonly top: V3; readonly mid: V3; readonly low: V3; readonly ink: V3; readonly shade: V3; readonly key: V3; readonly rim: V3; readonly fog: V3; readonly ray: V3;
  /** Towards the sun, towards what lights a rim from behind, and towards what lights the rest if that isn't the sun. */
  readonly sun: V3; readonly back: V3; readonly lamp?: V3;
  readonly near: number; readonly far: number;
  readonly dots: number; readonly hatch: number; readonly ridge: number; readonly disc: number; readonly rays: number; readonly wet: number; readonly dark: number;
  /** 1 keeps the sun's rays off the lines, so that they stay dark. */
  readonly crisp?: number;
}
export interface View {
  readonly from: V3; readonly to: V3; readonly roll?: number; readonly fov: number;
  readonly look: Look; readonly bodies: readonly Body[]; readonly bits?: readonly Bit[];
  /** Where a hammerhead's shadow lies on the bed, which way it goes and how big it is. */
  readonly shadow?: readonly [x: number, z: number, way: number, size: number];
  /** Drawn only on this side of a line across the picture: its direction, and how far it is from the middle. */
  readonly clip?: readonly [x: number, y: number, off: number];
  /** Flames that stand on the fish or the hammerhead. */
  readonly blaze?: { readonly on: 'fish' | 'shark'; readonly hue: V3; readonly tall: number };
}
/** What the camera and the ink do on top of it all. */
export interface Lens {
  readonly split?: number;
  readonly lines?: readonly [x: number, y: number, many: number, near: number];
  readonly dash?: readonly [many: number, slant: number, way: number];
  readonly flash?: readonly [V3, number];
  readonly stamp?: readonly [by: number, at: number, light: boolean, hot: boolean];
  readonly wipe?: readonly [far: number, side: number, ragged: number];
  readonly seam?: readonly [x: number, y: number, off: number, wide: number];
  readonly speed?: V3; readonly fade?: number;
}
export interface Picture { readonly views: readonly View[]; readonly lens: Lens }

type GL = WebGL2RenderingContext;
interface Program { readonly p: WebGLProgram; readonly at: Map<string, WebGLUniformLocation | null> }
interface Made { readonly vao: WebGLVertexArrayObject; readonly n: number }
/** The most pixels it draws: more than this and a fine screen would only cost, since the lines are soft. */
const MOST = 1.8e6;
const NEAR = .06, FAR = 160;
const BLAZE = { fish: [10, 16], shark: [1, 7] } as const;
const SOURCES = { body: [BODY_CORNER, BODY], bit: [BIT_CORNER, BIT], shafts: [SQUARE, SHAFTS], page: [SQUARE, PAGE], lens: [SQUARE, LENS] } as const;
const TEXTURES = ['paint', 'form', 'depth', 'shafts', 'page'] as const;

export class Stage {
  private readonly gl: GL;
  private readonly made: { readonly name: string; readonly p: WebGLProgram; readonly shaders: readonly WebGLShader[] }[];
  private programs: Record<keyof typeof SOURCES, Program> | null = null;
  private readonly models = new Map<Model, Made>();
  private readonly tiles = new Map<string, WebGLTexture>();
  private clay: WebGLFramebuffer | null = null; private dim: WebGLFramebuffer | null = null; private sheet: WebGLFramebuffer | null = null;
  private readonly bits: WebGLBuffer; private readonly bitVao: WebGLVertexArrayObject; private readonly none: WebGLVertexArrayObject;
  private readonly soon: { readonly COMPLETION_STATUS_KHR: number } | null;
  private w = 0; private h = 0;
  private now!: Program;

  /** Throws where there is no WebGL2. */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser has no WebGL2');
    this.gl = gl;
    // All are set going at once and asked for only later, so that nobody waits for them.
    this.soon = gl.getExtension('KHR_parallel_shader_compile');
    this.made = Object.entries(SOURCES).map(([name, texts]) => {
      const p = gl.createProgram()!, shaders = texts.map((text, k) => { const s = gl.createShader(k ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s; });
      gl.linkProgram(p);
      return { name, p, shaders };
    });
    this.none = gl.createVertexArray()!; this.bitVao = gl.createVertexArray()!; this.bits = gl.createBuffer()!;
    gl.bindVertexArray(this.bitVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.bits);
    for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 48, k * 16); gl.vertexAttribDivisor(k, 1); }
    gl.bindVertexArray(null);
  }

  /** Hands over something the worker has sculpted. */
  add(name: Model, { corners, faces }: Mesh): void {
    const { gl } = this, vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    [[3, 0], [3, 3], [4, 6]].forEach(([size, at], k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, size, gl.FLOAT, false, STRIDE * 4, at * 4); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.models.set(name, { vao, n: faces.length });
  }
  has(name: Model): boolean { return this.models.has(name); }

  /** Whether the card has finished with the shaders. Throws if it can't have them. */
  get ready(): boolean {
    if (this.programs) return true;
    const { gl, soon, made } = this;
    if (gl.isContextLost()) throw new Error('The graphics card is gone.');
    if (soon && !made.every(m => gl.getProgramParameter(m.p, soon.COMPLETION_STATUS_KHR))) return false;
    this.programs = Object.fromEntries(made.map(({ name, p, shaders }) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${shaders.map(s => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p)}`);
      for (const s of shaders) gl.deleteShader(s);
      gl.useProgram(p);
      TEXTURES.forEach((t, k) => { const at = gl.getUniformLocation(p, t); if (at) gl.uniform1i(at, k); });
      return [name, { p, at: new Map() }];
    })) as unknown as Record<keyof typeof SOURCES, Program>;
    return true;
  }

  /** The size of the picture in the screen's own pixels. */
  fit(width: number, height: number, fine = 1): void {
    const { gl, canvas } = this, by = Math.min(1, Math.sqrt(MOST / (width * height))) * fine, w = Math.max(2, Math.round(width * by)), h = Math.max(2, Math.round(height * by));
    if (w === this.w && h === this.h) return;
    this.w = canvas.width = w; this.h = canvas.height = h;
    for (const t of this.tiles.values()) gl.deleteTexture(t);
    for (const f of [this.clay, this.dim, this.sheet]) gl.deleteFramebuffer(f);
    const tile = (name: typeof TEXTURES[number], tw: number, th: number, smooth: boolean) => {
      const t = gl.createTexture()!, deep = name === 'depth', filter = smooth ? gl.LINEAR : gl.NEAREST;
      gl.activeTexture(gl.TEXTURE0 + TEXTURES.indexOf(name)); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, deep ? gl.DEPTH_COMPONENT24 : gl.RGBA8, tw, th);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      this.tiles.set(name, t);
      return t;
    };
    const onto = (to: readonly WebGLTexture[], deep?: WebGLTexture) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      to.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0));
      if (deep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, deep, 0);
      gl.drawBuffers(to.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
      return f;
    };
    this.clay = onto([tile('paint', w, h, false), tile('form', w, h, false)], tile('depth', w, h, false));
    this.dim = onto([tile('shafts', w >> 2 || 1, h >> 2 || 1, true)]);
    this.sheet = onto([tile('page', w, h, true)]);
  }

  /** Draws a picture, `t` seconds into the film. */
  draw({ views, lens: l }: Picture, t: number): void {
    if (!this.ready || !this.w) return;
    const { gl, w, h } = this, boil = Math.floor(t * 8) * .37;
    for (const v of views) this.view(v, t, boil);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST);
    this.use('lens');
    const look = views[0].look;
    this.set('size', w, h); this.set('time', t); this.set('boil', boil);
    this.set('lines', ...(l.lines ?? [0, 0, 0, 0])); this.set('dash', ...(l.dash ?? [0, 0, 0])); this.set('flash', ...(l.flash?.[0] ?? [0, 0, 0]), l.flash?.[1] ?? 0);
    this.set('stamp', l.stamp?.[0] ?? 0, l.stamp?.[1] ?? .5, +!!l.stamp?.[2], +!!l.stamp?.[3]); this.set('wipe', ...(l.wipe ?? [0, 0, 0]), 0); this.set('seam', ...(l.seam ?? [1, 0, 0, 0]));
    this.set('speed', ...(l.speed ?? [1, 1, 1])); this.set('ink', ...look.ink); this.set('hot', .93, .1, .14); this.set('split', l.split ?? 0); this.set('fade', l.fade ?? 0);
    this.square();
  }

  private view(v: View, t: number, boil: number): void {
    const { gl, w, h } = this, { look } = v, aspect = w / h, ways = facing(v.from, v.to, v.roll), turned = seenFrom(v.from, ways), seen = times(lens(v.fov, aspect, NEAR, FAR), turned), sun = unit(look.sun);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.clay); gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [.5, .5, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    this.use('body');
    this.set('seen', seen); this.set('turned', turned); this.set('from', ...v.from); this.set('key', ...unit(look.lamp ?? look.sun)); this.set('back', ...unit(look.back));
    this.set('shadow', ...(v.shadow ?? [0, 0, 0, 0])); this.set('wet', look.wet); this.set('time', t);
    for (const b of v.bodies) {
      const m = this.models.get(b.model);
      if (!m) continue;
      const as = b.like ?? b.model, rig = as === 'shark' ? RIG.shark : as === 'fish' ? RIG.fish : null, jaw = b.jaw ?? 0;
      this.set('model', placed(b.at, b.aim ?? [1, 0, 0], b.roll, b.size, b.long));
      this.set('half_', rig?.half ?? (b.model === 'fry' ? 1 : 0)); this.set('swim', ...(b.swim ?? [0, 0, 0, 0])); this.set('sorry', ...(b.sorry ?? [0, 0, 0, 0]));
      // They are sculpted a little open. Shut, the lower jaw comes up against the upper; wide open, the snout lifts too.
      this.set('gape', rig ? (rig.roof - rig.floor) * .96 - jaw * (rig === RIG.shark ? 1.02 : .8) : 0, jaw * jaw * (rig === RIG.shark ? .34 : .2), rig?.x ?? 0, rig?.y ?? 0);
      this.set('wave', t, b.flutter ?? 1, b.size ?? 1, b.seed ?? 0);
      this.set('eyes', ...(b.eyes ?? [0, 0, .6, 0])); this.set('brow', ...(b.brow ?? [0, 0])); this.set('pop', ...(b.pop ?? [0, 0])); this.set('hue', ...(b.hue ?? [.5, .5, .5])); this.set('seed', b.seed ?? 0); this.set('dark', b.dark ?? look.dark);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0);
    }
    if (v.bits?.length) {
      const all = new Float32Array(v.bits.length * 12);
      v.bits.forEach((b, i) => all.set([...b.at, b.size, ...(b.pull ?? [0, 0, 0]), b.turn ?? 0, ...b.hue, BIT_KIND[b.kind]], i * 12));
      this.use('bit');
      this.set('seen', seen); this.set('right', ...ways[0]); this.set('up', ...ways[1]); this.set('from', ...v.from);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bits); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STREAM_DRAW);
      gl.bindVertexArray(this.bitVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, v.bits.length);
    }
    gl.disable(gl.DEPTH_TEST);

    // Where the sun is on the picture. Behind the camera it throws no shafts.
    const tall = Math.tan(v.fov * Math.PI / 360), wide = tall * aspect, ahead = -dot(sun, ways[2]), at = ahead > .02 ? [dot(sun, ways[0]) / ahead / wide * .5 + .5, dot(sun, ways[1]) / ahead / tall * .5 + .5] : [.5, 2];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dim); gl.viewport(0, 0, w >> 2 || 1, h >> 2 || 1);
    this.use('shafts');
    this.set('sun', at[0], at[1], look.rays * Math.min(1, Math.max(0, ahead * 5))); this.set('time', t); this.set('aspect', aspect);
    this.square();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sheet); gl.viewport(0, 0, w, h);
    this.use('page');
    this.set('size', w, h); this.set('cone', wide, tall, NEAR, FAR); this.set('time', t); this.set('boil', boil);
    gl.uniformMatrix3fv(this.where('turn'), false, [...ways[0], ...ways[1], ...ways[2]]);
    for (const k of ['top', 'mid', 'low', 'ink', 'shade', 'key', 'rim', 'fog', 'ray'] as const) this.set(k, ...look[k]);
    this.set('sun', ...sun); this.set('look', look.dots, look.hatch, look.ridge, look.disc); this.set('mist', look.near, look.far); this.set('crisp', look.crisp ?? 0);
    this.set('clip', ...(v.clip ?? [0, 0, 0]), v.clip ? 1 : 0); this.set('aura', ...(v.blaze?.hue ?? [0, 0, 0]), v.blaze?.tall ?? 0); this.set('blaze', ...BLAZE[v.blaze?.on ?? 'fish']);
    this.square();
  }

  private use(name: keyof typeof SOURCES): void { this.now = this.programs![name]; this.gl.useProgram(this.now.p); }
  private where(name: string): WebGLUniformLocation | null {
    const { at, p } = this.now;
    if (!at.has(name)) at.set(name, this.gl.getUniformLocation(p, name));
    return at.get(name)!;
  }
  private set(name: string, ...v: readonly number[] | readonly [Float32Array]): void {
    const { gl } = this, at = this.where(name), [a, b, c, d] = v as readonly number[];
    if (!at) return;
    if (typeof v[0] !== 'number') gl.uniformMatrix4fv(at, false, v[0]);
    else if (v.length === 1) gl.uniform1f(at, a); else if (v.length === 2) gl.uniform2f(at, a, b); else if (v.length === 3) gl.uniform3f(at, a, b, c); else gl.uniform4f(at, a, b, c, d);
  }
  private square(): void { this.gl.bindVertexArray(this.none); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  /** Gives the graphics card back. */
  close(): void { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.width = this.canvas.height = 1; }
}
