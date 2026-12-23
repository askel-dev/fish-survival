/*
 * The few things the card's painter (card.ts) asks of WebGL: textures, programs, and lists of numbers to draw from.
 */
export type GL = WebGL2RenderingContext;

/** Every texture there is. Each has a unit of its own and stays bound to it, and a shader finds it by its name. */
const TEXTURES = [
  'noise', 'tables', 'art', 'ground', 'shore', 'sheets', 'cells', 'low', 'under0', 'under1', 'under2', 'skim', 'cast0', 'cast1', 'laid0', 'laid1', 'laid2', 'sea0', 'sea1', 'sea2', 'sky', 'water_', 'sum', 'shine', 'packed_',
] as const;
export type Texture = (typeof TEXTURES)[number];
export type Kind = 'RGBA8' | 'RG8' | 'R8' | 'RGBA8UI' | 'RGBA32UI' | 'RGBA32F' | 'RGBA16F';

/** Makes a texture on its unit, `deep` layers of it if more than one. */
export function texture(gl: GL, name: Texture, kind: Kind, w: number, h: number, { smooth = false, tiles = false, deep = 0 } = {}): WebGLTexture {
  const t = gl.createTexture()!, target = deep ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, filter = smooth ? gl.LINEAR : gl.NEAREST, wrap = tiles ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.activeTexture(gl.TEXTURE0 + TEXTURES.indexOf(name)); gl.bindTexture(target, t);
  if (deep) gl.texStorage3D(target, 1, gl[kind], w, h, deep); else gl.texStorage2D(target, 1, gl[kind], w, h);
  for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]] as const) gl.texParameteri(target, p, v);
  return t;
}
/** Puts whole-number pixels, four bytes each, into part of a texture. */
export function put(gl: GL, name: Texture, x: number, y: number, w: number, h: number, px: Uint8Array): void {
  gl.activeTexture(gl.TEXTURE0 + TEXTURES.indexOf(name));
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, px);
}

/** Somewhere to draw: some textures at once. */
export function target(gl: GL, ...to: WebGLTexture[]): WebGLFramebuffer {
  const f = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  to.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(to.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('The card cannot draw to its own textures.');
  return f;
}

/** Makes programs. All are set going before any is asked for, so the card can work on them side by side. */
export function programs<K extends string>(gl: GL, sources: Record<K, readonly [vertex: string, fragment: string]>): Record<K, WebGLProgram> {
  const made = (Object.entries(sources) as [K, readonly [string, string]][]).map(([name, texts]) => {
    const p = gl.createProgram()!, shaders = texts.map((text, k) => {
      const s = gl.createShader(k ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return { name, p, shaders };
  });
  for (const { name, p, shaders } of made) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${shaders.map(s => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p)}`);
    shaders.forEach(s => gl.deleteShader(s));
    gl.useProgram(p);
    TEXTURES.forEach((t, k) => { const at = gl.getUniformLocation(p, t); if (at) gl.uniform1i(at, k); });
    ['Frame', 'Water'].forEach((block, k) => { const at = gl.getUniformBlockIndex(p, block); if (at !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, at, k); });
  }
  return Object.fromEntries(made.map(m => [m.name, m.p])) as Record<K, WebGLProgram>;
}

/** A list of like things to draw, `size` numbers each, four to an attribute: all floats, or all whole. */
export class Batch {
  floats: Float32Array; ints: Int32Array;
  /** How many there are. */
  n = 0;
  private gl!: GL;
  private vao!: WebGLVertexArrayObject; private buffer!: WebGLBuffer;
  private room = 0; private from = -1;
  constructor(readonly size: number, private readonly whole = false, most = 64) { this.floats = new Float32Array(size * most); this.ints = new Int32Array(this.floats.buffer); }
  /** Where the next one's numbers go. */
  next(): number {
    const at = this.n++ * this.size;
    if (at + this.size > this.floats.length) {
      const { floats } = this;
      this.floats = new Float32Array(floats.length * 2); this.floats.set(floats);
      this.ints = new Int32Array(this.floats.buffer);
    }
    return at;
  }
  /** On a card that has nothing of it yet. */
  make(gl: GL): void { this.gl = gl; this.vao = gl.createVertexArray()!; this.buffer = gl.createBuffer()!; this.room = 0; this.from = -1; }
  /** Hands the card what is in it. */
  send(): void {
    if (!this.n) return;
    const { gl, floats, size, n } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    if (this.room !== floats.length) { this.room = floats.length; gl.bufferData(gl.ARRAY_BUFFER, floats.byteLength, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, floats, 0, n * size);
  }
  /** Draws `count` of them, a square each, starting at one. */
  draw(from = 0, count = this.n): void {
    if (count <= 0) return;
    const { gl, size } = this;
    gl.bindVertexArray(this.vao);
    if (this.from !== from) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      for (let k = 0; k < size / 4; k++) {
        const at = (from * size + k * 4) * 4;
        if (this.whole) gl.vertexAttribIPointer(k, 4, gl.INT, size * 4, at); else gl.vertexAttribPointer(k, 4, gl.FLOAT, false, size * 4, at);
        if (this.from < 0) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); }
      }
      this.from = from;
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
}
