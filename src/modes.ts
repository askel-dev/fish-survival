import './modes.css';
import { orangeFish } from './cast';
import { aboveOf, drawAbove } from './fish-above';
import { Goggle } from './goggle';
import { ink } from './kit';
import { goOn } from './lobby';
import { picture, prompt } from './prompts';
import type { Seats } from './seats';
import { drawLarge, drawLargeEyes, type Put } from './shark-large';
import { species } from './species';

type Mode = 'solo' | 'couch';
const menuKeys = ['go', 'start', 'left', 'right', 'up', 'down', 'north', 'back'] as const;

/** The runner darts away, then the pursuer cuts inside the turn to catch up. */
function scene(mode: Mode) {
  const solo = mode === 'solo', w = 111, pixels = new Uint32Array(w * w);
  const fish = orangeFish(solo ? 41 : 31), eyes = new Goggle();
  const prey = aboveOf(species.find(s => s.id === 'reef-0')!, 13);
  const sea = (solo ? ['#85f0ce','#39c7bc','#2095ae','#176197'] : ['#ffc47f','#f48178','#b65183','#683e80']).map(c => ink(c));
  const edge = ink('#142a4c'), foam = ink('#fff9dc'), shade = ink('#87b7c9');
  const gold = ink('#ffdc56'), amber = ink('#f58a32');
  const inside: number[] = [], rim: number[] = [];
  const canvas = picture(w, w, solo ? 'Chase smaller fish and grow' : 'Escape the hammerhead', (x, y) => {
    const r = Math.hypot(x - 55, y - 55), i = y * w + x;
    if (r > 55) return 0;
    if (r > 53 || r > 48 && r < 50) return edge;
    if (r >= 50) { rim.push(i); return y < 72 ? foam : shade; }
    inside.push(i);
    const wave = Math.round(Math.sin(x * .13 + y * .04) * 3);
    return sea[Math.min(3, Math.floor((y + wave) / 26))];
  });
  const ctx = canvas.getContext('2d')!, frame = ctx.getImageData(0, 0, w, w);
  const out = new Uint32Array(frame.data.buffer), water = out.slice();
  const at = ({ x, y }: { x: number; y: number }): Put => (dx, dy, c) => {
    if (c && x + dx >= 0 && x + dx < w) pixels[(y + dy) * w + x + dx] = c;
  };
  const turn = solo ? 1 : -1;
  function swim(angle: number, radius: number, inward = 0) {
    return {
      x: 55 + Math.round(radius * Math.cos(angle)),
      y: 54 + Math.round(radius * .91 * Math.sin(angle)),
      heading: Math.atan2(turn * .91 * Math.cos(angle), -turn * Math.sin(angle)) + turn * inward,
    };
  }

  function draw(t: number, dt: number, selected: boolean) {
    pixels.fill(0);
    const rush = t * (solo ? 2.7 : 2.2);
    const a = (solo ? -.7 : .6) + turn * (t * (solo ? 1.24 : 1.08) + .28 * Math.sin(rush));
    const b = a - turn * (1.95 + .38 * Math.sin(rush + .65));
    const runner = swim(a, 31 + 3 * Math.sin(3 * a));
    const hunter = swim(b, 21 + 3 * Math.sin(2 * b), .34);
    const orange = solo ? hunter : runner, put = at(orange);
    const beat = t * (solo ? 12 : 15) + Math.sin(rush), bend = turn * .65;
    eyes.tick(t === 0 ? .2 : dt, orange, solo ? { food: runner } : { threat: hunter, fear: .85 });
    drawAbove(fish, orange.heading, beat, bend, put);
    eyes.on(fish, orange.heading, beat, bend, 1, put);
    if (solo) {
      for (const [i, offset] of [-1, 0, 1].entries()) {
        const small = swim(a + (offset ? -.24 : .32) + .06 * Math.sin(5 * t + i), 30 + offset * 9 + Math.sin(t * 4 + i));
        drawAbove(prey, small.heading, t * 19 + i * 2, .4, at(small));
      }
    } else {
      const shark = { ...hunter, h: hunter.heading, size: .83, by: 0, deep: 0 };
      const dx = runner.x - hunter.x, dy = runner.y - hunter.y, d = Math.hypot(dx, dy);
      drawLarge(at(hunter), shark, 9 * t + Math.sin(rush), -.65);
      drawLargeEyes(at(hunter), shark, dx / d, dy / d, 0, 1, 0);
    }
    for (const i of inside) {
      const outline = pixels[i - 1] || pixels[i + 1] || pixels[i - w] || pixels[i + w];
      out[i] = pixels[i] || (outline ? edge : water[i]);
    }
    for (const i of rim) out[i] = selected ? (i < 72 * w ? gold : amber) : water[i];
    ctx.putImageData(frame, 0, 0);
  }
  return { canvas, draw };
}

export class Modes {
  private readonly scenes = { solo: scene('solo'), couch: scene('couch') };
  private time = 0;
  private selected: Mode = 'couch';
  private choice: Mode | null = null;
  private readonly buttons = new Map<Mode, HTMLButtonElement>();
  private readonly hint = document.createElement('span');
  private device = '';
  readonly back = document.createElement('button');

  constructor(private root: HTMLElement, private seats: Seats) {
    root.onmousedown = e => e.preventDefault();
    for (const mode of ['solo', 'couch'] as const) {
      const button = document.createElement('button'), label = document.createElement('span');
      label.textContent = mode === 'solo' ? 'Solo' : 'Couch VS';
      button.append(this.scenes[mode].canvas, label);
      button.onfocus = () => this.select(mode);
      button.onpointermove = () => button.focus({ preventScroll: true });
      button.onclick = () => { this.choice = mode; };
      this.buttons.set(mode, button);
      root.append(button);
    }
    this.hint.className = 'confirm';
    this.back.id = 'menu-back';
    this.back.hidden = true;
    root.after(this.back);
    addEventListener('keydown', e => {
      if (this.root.hidden || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') { e.preventDefault(); this.buttons.get('solo')!.focus(); }
      else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') { e.preventDefault(); this.buttons.get('couch')!.focus(); }
      else if (e.code === 'Enter' && document.activeElement !== this.back) { e.preventDefault(); this.choice = this.selected; }
    });
  }

  private select(mode: Mode): void {
    this.selected = mode;
    const active = this.buttons.get(mode)!;
    for (const button of this.buttons.values()) {
      button.classList.toggle('selected', button === active);
      button.ariaCurrent = String(button === active);
    }
    this.paint(0);
    active.append(this.hint);
  }

  private paint(dt: number): void {
    this.scenes.solo.draw(this.time, dt, this.selected === 'solo');
    this.scenes.couch.draw(this.time, dt, this.selected === 'couch');
  }

  tick(dt: number): void {
    this.time += dt;
    this.paint(dt);
  }

  open(mode: Mode): void {
    this.time = 0;
    this.select(mode);
    this.choice = null;
    this.root.hidden = false;
    this.buttons.get(mode)!.focus({ preventScroll: true });
    this.controls();
  }

  close(): void { this.root.hidden = true; }

  controls(): void {
    const all = this.seats.all;
    const seat = all.find(s => menuKeys.some(key => this.seats.pressed(s.id, key)))
      ?? all.find(s => s.id === this.device) ?? all.find(s => s.kind === 'pad') ?? all[0];
    if (this.device === seat.id) return;
    this.device = seat.id;
    this.hint.replaceChildren(goOn(seat));
    const key = document.createElement('kbd');
    key.dataset.key = 'Escape'; key.textContent = 'Esc';
    this.back.replaceChildren(prompt('back'), seat.kind === 'pad' ? prompt('east', seat.brand) : key);
  }

  read(): Mode | null {
    this.controls();
    for (const s of this.seats.all) {
      const pressed = (what: Parameters<Seats['pressed']>[1]) => this.seats.pressed(s.id, what);
      if (pressed('left') || pressed('up')) this.buttons.get('solo')!.focus();
      if (pressed('right') || pressed('down')) this.buttons.get('couch')!.focus();
      if (pressed('go') || pressed('start')) {
        if (s.kind !== 'pad' && document.activeElement === this.back) this.back.click();
        else this.choice = this.selected;
      }
    }
    return this.choice;
  }
}
