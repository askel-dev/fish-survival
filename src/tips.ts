import { pressPrompts, showPrompts, type Brand } from './prompts';

/** Seconds of swimming after which the player has got the idea. */
const LEARNT = 1.2;

/*
 * How to play, shown and not told: the keys lie round the fish they move, and go once they have been used. They go down
 * with the real ones (`pressPrompts`).
 */
export class Tips {
  private brand: Brand | null = null;
  private dashed = false;

  constructor(private readonly root: HTMLElement, private readonly mouse: HTMLElement, page: EventTarget = window) {
    pressPrompts(page);
    page.addEventListener('pointermove', e => {
      const { pointerType, clientX, clientY } = e as PointerEvent;
      mouse.classList.toggle('near', pointerType === 'mouse');
      mouse.style.transform = `translate(${clientX}px, ${clientY}px)`;
    });
  }

  /** The fish is at (x, y) on the page and has swum for `elapsed` seconds in this run. */
  update(x: number, y: number, brand: Brand, elapsed: number, dashing: boolean, over: boolean): void {
    if (brand !== this.brand) showPrompts(document, this.brand = brand);
    this.dashed ||= dashing;
    this.root.style.transform = `translate(${x}px, ${y}px)`;
    const swum = over || elapsed > LEARNT;
    this.root.classList.toggle('swum', swum);
    this.root.classList.toggle('dashed', over || this.dashed);
    this.mouse.classList.toggle('gone', swum);
  }
}
