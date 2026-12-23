import { put, texture, type GL } from './card-gl';
import { TILE, paintGround, readyTile, tileAt, type Tile } from './ground';
import { BROOK_N, BROOK_X, BROOK_Y, calm, dimRow } from './sea';

/*
 * The ground and the sea's bed on the card: the terrain's tiles, each put on once, when it first comes near the view.
 * World pixel (x, y) is always at (x mod w, y mod h) of the textures, so as the view moves only what is new is sent.
 */
const picture = new Uint32Array(TILE * TILE), lie = new Uint32Array(TILE * TILE), dims = new Int16Array(TILE / 4);

export class Ground {
  private readonly across: number; private readonly down: number;
  /** Which tile lies at each place, by its corner. */
  private readonly held: Float64Array;
  constructor(private readonly gl: GL, w: number, h: number) {
    const room = (n: number): number => 2 ** Math.ceil(Math.log2(n + TILE * 3));
    this.across = room(w) / TILE; this.down = room(h) / TILE;
    this.held = new Float64Array(this.across * this.down).fill(NaN);
    this.textures = [texture(gl, 'ground', 'RGBA8UI', room(w), room(h)), texture(gl, 'shore', 'RGBA8UI', room(w), room(h))];
  }
  readonly textures: readonly WebGLTexture[];

  /** Sees to it that all the ground in a view is there, and one tile more beside it if there is one to be had. */
  show(cx: number, cy: number, w: number, h: number): void {
    const x0 = Math.floor(cx / TILE), y0 = Math.floor(cy / TILE), x1 = Math.floor((cx + w - 1) / TILE), y1 = Math.floor((cy + h - 1) / TILE);
    let spare = true;
    for (let ty = y0 - 1; ty <= y1 + 1; ty++) for (let tx = x0 - 1; tx <= x1 + 1; tx++) {
      const seen = tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1, at = (ty & this.down - 1) * this.across + (tx & this.across - 1), key = ty * 65536 + tx;
      if (this.held[at] === key || !(seen || spare)) continue;
      const tile = seen ? tileAt(tx * TILE, ty * TILE) : readyTile(tx * TILE, ty * TILE);
      if (!tile) continue;
      if (!seen) spare = false;
      this.held[at] = key;
      this.send(tile, tx * TILE, ty * TILE);
    }
  }

  private send(tile: Tile, x0: number, y0: number): void {
    const { col, depth, shore, kind } = tile;
    for (let y = 0, k = 0; y < TILE; y++) {
      if (!(y & 3)) dimRow(x0 >> 2, y0 + y, TILE / 4, dims);
      const by = y0 + y - BROOK_Y;
      for (let x = 0; x < TILE; x++, k++) {
        const bx = x0 + x - BROOK_X, left = bx >= 0 && by >= 0 && bx < BROOK_N && by < BROOK_N ? calm[by * BROOK_N + bx] : 255;
        picture[k] = (col[k] ||= paintGround(tile, k)) & 0xffffff | depth[k] << 24;
        lie[k] = shore[k] + 128 | kind[k] << 8 | dims[x >> 2] << 16 | left << 24;
      }
    }
    const { gl, across, down } = this, x = x0 & across * TILE - 1, y = y0 & down * TILE - 1;
    put(gl, 'ground', x, y, TILE, TILE, new Uint8Array(picture.buffer));
    put(gl, 'shore', x, y, TILE, TILE, new Uint8Array(lie.buffer));
  }
}
