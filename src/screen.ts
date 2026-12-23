import { Card } from './card';
import type { Painter } from './painter';

/** Said where the picture can't be drawn, and nothing else is on the page: a fish on its back. */
function giveUp(): void {
  const el = document.createElement('main'), fish = new Image();
  el.id = 'unfit';
  fish.src = import.meta.env.BASE_URL + 'fish.svg'; fish.alt = "The sea can't be drawn here.";
  el.append(fish, 'Try another browser');
  document.body.replaceChildren(el);
}

/** The picture on the page. The graphics card draws it, every screen pixel of it, so there has to be one the browser lets us use. */
export class Screen {
  private readonly card: Card;

  constructor(private readonly canvas: HTMLCanvasElement) {
    try {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
      if (!gl) throw new Error('This browser has no WebGL2');
      this.card = new Card(gl);
    } catch (e) { giveUp(); throw e; }
    // The card may drop everything it holds (a laptop waking, a busy phone) and give it back later.
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.card.build());
  }

  /** Its size in the screen's own pixels, `dpr` of them to one of the page's, and what to draw on to fill it, `scale` of them to an art pixel. */
  fit(w: number, h: number, dpr: number, scale: number): Painter {
    const { canvas, card } = this;
    canvas.width = w; canvas.height = h;
    canvas.style.width = `${w / dpr}px`; canvas.style.height = `${h / dpr}px`;
    card.fit(w, h, scale);
    return card;
  }
}
