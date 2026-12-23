import type { Box } from './field';

export const CHUNK = 128;

export function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

interface Entry<T> {
  bounds: Box;
  value: T;
  order: number;
  lastQuery: number;
}

/** Static world bounds, exclusive on the right and bottom. Only occupied cells exist. */
export class Chunks<T> {
  private readonly rows = new Map<number, Map<number, Entry<T>[]>>();
  private count = 0;
  private query = 0;

  add(value: T, bounds: Box): void {
    const { x0, y0, x1, y1 } = bounds;
    if (x1 <= x0 || y1 <= y0) return;
    const entry = { bounds, value, order: this.count++, lastQuery: 0 };
    for (let y = Math.floor(y0 / CHUNK); y < y1 / CHUNK; y++) {
      let row = this.rows.get(y);
      if (!row) this.rows.set(y, row = new Map());
      for (let x = Math.floor(x0 / CHUNK); x < x1 / CHUNK; x++) {
        let cell = row.get(x);
        if (!cell) row.set(x, cell = []);
        cell.push(entry);
      }
    }
  }

  visible(view: Box): T[] {
    const { x0, y0, x1, y1 } = view;
    const found: Entry<T>[] = [], id = ++this.query;
    if (x1 <= x0 || y1 <= y0) return [];
    for (let y = Math.floor(y0 / CHUNK); y < y1 / CHUNK; y++) {
      const row = this.rows.get(y);
      if (!row) continue;
      for (let x = Math.floor(x0 / CHUNK); x < x1 / CHUNK; x++) {
        const cell = row.get(x);
        if (!cell) continue;
        for (const entry of cell) {
          if (entry.lastQuery === id) continue;
          entry.lastQuery = id;
          if (overlaps(view, entry.bounds)) found.push(entry);
        }
      }
    }
    // A sprite can span multiple cells. Its layer must never depend on the camera's first cell.
    return found.sort((a, b) => a.order - b.order).map(e => e.value);
  }
}
