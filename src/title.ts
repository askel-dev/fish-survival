import './title.css';
import { slab } from './name';
import type { Seats } from './seats';

/** What the browser, the sound or the way back wants for itself. Any other key is a press. */
const NOT = /^(KeyM|Tab|Escape|F\d+|(Shift|Control|Alt|Meta|OS)(Left|Right)|CapsLock)$/;

/**
 * The one big button the game opens with, under the name that floats on the sea (backdrop.ts). Any key, a controller, or a click on
 * the button presses it. Back from the joining screen comes here again.
 */
export class Title {
  private button: HTMLButtonElement | null = null;
  private hit = false; private out = false;

  constructor(private readonly root: HTMLElement, private readonly seats: Seats) {
    root.className = 'title';
    root.hidden = true;
    addEventListener('keydown', e => {
      const tag = (e.target as { tagName?: string } | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Escape') this.out = true; else if (!NOT.test(e.code)) this.hit = true;
    });
    // Once it has gone down there is nothing left of it.
    root.addEventListener('animationend', e => { if (e.animationName === 'title-goes') root.hidden = true; });
  }

  /** For a page of `w` by `h` art pixels, `u` of the page's pixels each. Gives the button's middle and half its size. */
  fit(w: number, h: number, u: number): { x: number; y: number; w: number; h: number } {
    const { el, w: wide, h: high } = slab('PRESS TO PLAY', 'Press to play', Math.round(Math.min(134, w * .62)));
    const x = Math.round((w - wide) / 2), y = Math.round(h * (w > h ? .815 : .8) - high / 2);
    el.style.left = `${x * u}px`; el.style.top = `${y * u}px`;
    el.onclick = () => { this.hit = true; };
    // It would keep the focus, and be pressed by the players' own keys.
    el.onmousedown = e => e.preventDefault();
    this.button = el;
    this.root.replaceChildren(el);
    return { x: x + wide / 2, y: y + high / 2, w: wide / 2 - 1, h: high / 2 };
  }

  private some(...what: Parameters<Seats['pressed']>[1][]): boolean { return this.seats.all.some(s => what.some(w => this.seats.pressed(s.id, w))); }
  /** Somebody has pressed it since the last frame, or wants back to it. */
  get pressed(): boolean { return this.hit || this.some('go', 'start', 'north'); }
  get left(): boolean { return this.out || this.some('back'); }
  /** At the end of each frame, as for the seats. */
  drop(): void { this.hit = this.out = false; }

  /** There is something to press now. */
  asks(on: boolean): void { this.root.classList.toggle('asks', on); }
  /** The fish has been at it: it goes down and springs up again, and nothing else comes of that. */
  bop(): void { const top = this.button?.querySelector<HTMLElement>('.top'); if (!top || this.root.hidden) return; top.classList.remove('bopped'); void top.offsetWidth; top.classList.add('bopped'); }
  open(): void { this.root.className = 'title'; this.root.hidden = false; }
  /** It is pressed, and sinks. `calm`: at once. */
  close(calm: boolean): void {
    if (calm || !this.root.classList.contains('asks')) this.root.hidden = true; else this.root.classList.add('goes');
    this.button?.blur();
  }
}
