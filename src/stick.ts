/** How far a full push is, in the page's pixels, since thumbs don't grow with the art. */
export const REACH = 42;
/** The part of a full push that does nothing, so a thumb at rest is at rest. */
const DEAD = .12;

/** A thumb stick with no place of its own: it comes up where the thumb lands, and trails after one that goes too far. */
export class Stick {
  held = false;
  /** Where its middle is and where the thumb is, on the page. */
  readonly base = { x: 0, y: 0 };
  readonly thumb = { x: 0, y: 0 };

  put(x: number, y: number): void {
    this.held = true;
    this.base.x = this.thumb.x = x;
    this.base.y = this.thumb.y = y;
  }

  move(x: number, y: number): void {
    const { base, thumb } = this;
    thumb.x = x; thumb.y = y;
    // It comes along with the thumb, so turning back answers at once.
    const far = Math.hypot(x - base.x, y - base.y);
    if (far > REACH) { const k = 1 - REACH / far; base.x += (x - base.x) * k; base.y += (y - base.y) * k; }
  }

  drop(): void { this.held = false; }

  /** Which way it is pushed and how hard: 1 is all the way. */
  get push(): { x: number; y: number } {
    const x = (this.thumb.x - this.base.x) / REACH, y = (this.thumb.y - this.base.y) / REACH, far = Math.hypot(x, y);
    if (!this.held || far <= DEAD) return { x: 0, y: 0 };
    // Starts from nothing, so a light push swims slowly.
    const k = (far - DEAD) / (1 - DEAD) / far;
    return { x: x * k, y: y * k };
  }
}
