import { artOf, type Art } from './card-art';
import { CELLS, type Fishes } from './card-fish';
import { programs, put, target, texture, type Batch, type GL, type Kind, type Texture } from './card-gl';
import { Ground } from './card-ground';
import { CELL } from './glow';
import { noisePile } from './noise';
import { CLOUD, clouds } from './shade';
import * as fish from './shaders-fish';
import * as light from './shaders-light';
import * as scene from './shaders-scene';
import { seaFragment, skimFragment, spreadFragment } from './shaders-sea';

/*
 * What the card is asked to do for a frame, one pass after another, and all that it keeps for it. What the game has drawn
 * comes from Card (card.ts), written down.
 */
const { pageVertex: ALL } = light;
const SHADERS = {
  behind: [fish.threadVertex, fish.threadFragment], plan: [fish.bodyPlanVertex, fish.bodyPlanFragment], fish: [fish.skinVertex, fish.skinFragment],
  oval: [fish.ovalVertex, fish.ovalFragment], shark: [fish.sharkVertex, fish.sharkFragment],
  low: [scene.bedVertex, scene.bedFragment(true)], bed: [scene.bedVertex, scene.bedFragment(false)], under: [scene.dotVertex, scene.dotFragment(true)], foam: [scene.dotVertex, scene.dotFragment(false)],
  shade: [scene.shadeVertex, scene.shadeFragment], mirror: [scene.mirrorVertex, scene.mirrorFragment], rock: [scene.rockVertex, scene.rockFragment], glint: [scene.glintVertex, scene.glintFragment],
  body: [scene.bodyVertex, scene.bodyFragment], still: [scene.haloVertex(true), scene.haloFragment], halo: [scene.haloVertex(false), scene.haloFragment], shine: [ALL, scene.shineFragment],
  skim: [ALL, skimFragment], sea: [ALL, seaFragment], spread: [ALL, spreadFragment], light: [ALL, light.lightFragment], page: [light.pageVertex, light.pageFragment],
} as const;
type Program = keyof typeof SHADERS;

/** What the game has drawn, in the order it is laid down. */
export interface Drawn {
  fishes: Fishes;
  /** The hammerhead; the shadows of what swims; the light things throw; pixels in the water; and pixels on it, `over` of which are the last, over everything. */
  sharks: Batch; ovals: Batch; halos: Batch; under: Batch; foam: Batch; over: number;
  /** What swims, as it came: so many of a kind in a row. */
  runs: readonly { program: 'fish' | 'shark' | 'under'; batch: Batch; from: number; n: number }[];
}
/** Stars or glints: the first cell of the world they are looked for in, how many cells across and down, and where the first lies in the view. */
export interface Glints { kind: number; x: number; y: number; across: number; down: number; at: readonly [number, number, number] }
/** What there is to do. */
interface Todo { cy: number; mirrors: boolean; glints: Glints | null; misty: boolean; dark: boolean }

/** A size of view: what is drawn to, and the ground. */
interface Fit { w: number; h: number; wide: number; high: number; textures: WebGLTexture[]; targets: Record<'cells' | 'low' | 'under' | 'skim' | 'cast' | 'laid' | 'water' | 'sea' | 'sum' | 'shine' | 'light', WebGLFramebuffer>; ground: Ground; points: readonly [number, number] }

export class Passes {
  private readonly made: Record<Program, WebGLProgram>;
  private readonly grid: WebGLUniformLocation; private readonly corner: WebGLUniformLocation;
  private readonly bare: WebGLVertexArrayObject;
  private readonly art: Art;
  private readonly frame: WebGLBuffer; private readonly water: WebGLBuffer;
  private to!: Fit;

  /** Puts everything on the card that stays there. `frame` and `water` are how many numbers a frame has, and the water. */
  constructor(private readonly gl: GL, private readonly drawn: Drawn, frame: number, water: number) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float') && !gl.isContextLost()) throw new Error('The card cannot add light up.');
    const made = (this.made = programs(gl, SHADERS));
    this.grid = gl.getUniformLocation(made.glint, 'grid')!; this.corner = gl.getUniformLocation(made.glint, 'corner0')!;
    for (const p of [made.plan, made.behind]) { gl.useProgram(p); gl.uniform2f(gl.getUniformLocation(p, 'cellSize'), ...CELLS); }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.disable(gl.DITHER);
    const art = (this.art = artOf()), pile = noisePile();
    texture(gl, 'noise', 'RGBA8UI', 256, 256, { deep: pile.deep });
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, 256, 256, pile.deep, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, pile.px);
    texture(gl, 'tables', 'RGBA32F', 256, art.rows);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, art.rows, gl.RGBA, gl.FLOAT, art.tables);
    texture(gl, 'art', 'RGBA8UI', 1024, art.high); put(gl, 'art', 0, 0, 1024, art.high, art.px);
    texture(gl, 'sky', 'R8', CLOUD, CLOUD, { smooth: true, tiles: true });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CLOUD, CLOUD, gl.RED, gl.UNSIGNED_BYTE, clouds());
    this.bare = gl.createVertexArray()!;
    drawn.fishes.make(gl);
    for (const b of [drawn.sharks, drawn.ovals, drawn.halos, drawn.under, drawn.foam]) b.make(gl);
    for (const { batch } of [art.beds, art.shadows, art.mirrors, art.rocks, art.bodies, art.halos]) { batch.make(gl); batch.send(); }
    [this.frame, this.water] = [frame, water].map((n, k) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferData(gl.UNIFORM_BUFFER, n * 4, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, k, b);
      return b;
    });
  }

  /** Makes room for a view of `w` by `h` art pixels on a page of `wide` by `high` of the screen's. */
  fit(w: number, h: number, wide: number, high: number): void {
    const { gl } = this, points = [Math.ceil(w / CELL) + 3, Math.ceil(h / CELL) + 3] as const, textures: WebGLTexture[] = [];
    if (this.to) { for (const t of [...this.to.textures, ...this.to.ground.textures]) gl.deleteTexture(t); for (const f of Object.values(this.to.targets)) gl.deleteFramebuffer(f); }
    const make = (name: Texture, kind: Kind = 'RGBA8', a = w, b = h, smooth = false): WebGLTexture => { const t = texture(gl, name, kind, a, b, { smooth }); textures.push(t); return t; };
    this.to = {
      w, h, wide, high, textures, points, ground: new Ground(gl, w, h),
      targets: {
        cells: target(gl, make('cells', 'R8', ...CELLS)), low: target(gl, make('low', 'R8')), under: target(gl, make('under0'), make('under1'), make('under2')), skim: target(gl, make('skim', 'RG8')), cast: target(gl, make('cast0'), make('cast1')),
        laid: target(gl, make('laid0'), make('laid1'), make('laid2')), water: target(gl, make('water_', 'RGBA32UI')), sea: target(gl, make('sea0'), make('sea1'), make('sea2')),
        sum: target(gl, make('sum', 'RGBA16F', ...points)), shine: target(gl, make('shine', 'RGBA8', ...points, true)), light: target(gl, make('packed_', 'RGBA32UI')),
      },
    };
    for (const p of [this.made.still, this.made.halo]) { gl.useProgram(p); gl.uniform2f(gl.getUniformLocation(p, 'points'), ...points); }
  }
  get ground(): Ground { return this.to.ground; }

  /** Tells the card what the water makes of what is under it: only when the hour has moved on. */
  tellWater(lines: Float32Array): void { const { gl } = this; gl.bindBuffer(gl.UNIFORM_BUFFER, this.water); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, lines); }

  /** Draws the frame, all the way to the page. `numbers` are what the shaders go by (`FRAME`). */
  draw(numbers: Float32Array, { cy, mirrors, glints, misty, dark }: Todo): void {
    const { gl, made, drawn, art, bare, to: { w, h, wide, high, targets, points } } = this, { fishes, sharks, ovals, halos, under, foam, over, runs } = drawn;
    const on = (f: WebGLFramebuffer | null, a = w, b = h): void => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, a, b); };
    const clear = (...values: (readonly [number, number, number, number])[]): void => values.forEach((v, k) => gl.clearBufferfv(gl.COLOR, k, v));
    const all = (p: Program): void => { gl.useProgram(made[p]); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const some = (p: Program, b: Batch, from = 0, n = b.n - from): void => { if (n > 0) { gl.useProgram(made[p]); b.draw(from, n); } };
    const NONE = [0, 0, 0, 0] as const, FULL = [1, 1, 1, 1] as const;

    gl.bindBuffer(gl.UNIFORM_BUFFER, this.frame); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, numbers);
    for (const b of [fishes.bodies, fishes.behind, fishes.before, sharks, ovals, halos, under, foam]) b.send();

    // Fish, each laid out on the sheet.
    gl.disable(gl.BLEND);
    if (fishes.bodies.n) { on(targets.cells, ...CELLS); clear(NONE); some('behind', fishes.behind); some('plan', fishes.bodies); some('behind', fishes.before); }

    // What lies and swims under the water. What is drawn last is seen, and how deep it is there is the least of all.
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    on(targets.low); clear(FULL);
    gl.useProgram(made.low); art.beds.draw(cy, cy + h);
    gl.blendEquationSeparate(gl.FUNC_ADD, gl.MIN); gl.blendFunc(gl.ONE, gl.ZERO);
    on(targets.under); clear([0, 0, 0, 1], NONE, NONE);
    gl.useProgram(made.bed); art.beds.draw(cy, cy + h);
    for (const { program, batch, from, n } of runs) some(program, batch, from, n);

    // Shadows. Where two fall on one pixel, both are shade.
    gl.blendEquation(gl.MIN);
    on(targets.cast); clear(FULL, FULL);
    gl.useProgram(made.shade); art.shadows.draw(cy, cy + h);
    some('oval', ovals);

    // What is laid on the water.
    gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    on(targets.laid); clear(NONE, NONE, NONE);
    if (glints) {
      gl.useProgram(made.glint); gl.uniform4i(this.grid, glints.x, glints.y, glints.across, glints.kind); gl.uniform3f(this.corner, ...glints.at);
      gl.bindVertexArray(bare); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, glints.across * glints.down);
    }
    if (mirrors) { gl.useProgram(made.mirror); art.mirrors.draw(cy, cy + h); }
    gl.useProgram(made.rock); art.rocks.draw(cy, cy + h);
    some('foam', foam, 0, foam.n - over);

    // The sea, its foam first, and what stands, in it and on the land.
    gl.disable(gl.BLEND);
    on(targets.skim); all('skim');
    on(targets.water); all('sea');
    on(targets.sea); all('spread');
    if (misty) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
    gl.useProgram(made.body); art.bodies.draw(cy, cy + h);
    some('foam', foam, foam.n - over, over);

    // The light round what shines.
    if (dark) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      on(targets.sum, ...points); clear(NONE);
      gl.useProgram(made.still); art.halos.draw(cy, cy + h);
      some('halo', halos);
      gl.disable(gl.BLEND);
      on(targets.shine, ...points); all('shine');
    }
    gl.disable(gl.BLEND);
    on(targets.light); all('light');
    on(null, wide, high); all('page');
  }
}
