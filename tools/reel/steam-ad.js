// Extended vertical ad (1080x1920):
// 0.00s - 5.90s: Paced fake mobile-game ad hook ("THAT'S MY WIFE!" -> SWALLOW -> FAIL! -> "NOOO!")
// 5.90s - 15.85s: 4-clip real-engine gameplay montage (9.95s)
// 15.85s - 19.65s: Animated 3D "flowers" key art end screen + SORRY I ATE YOU logo + WISHLIST ON STEAM CTA
import { shot, endCard } from './cast.js';
import { createGameplay } from './gameplay.js';
import { scene } from './pacing.mjs';
import { createEndUi } from './comic-ui.js';

const canvas = document.createElement('canvas');
canvas.width = 1080; canvas.height = 1920;
const g = canvas.getContext('2d');
g.scale(2, 2);
g.lineJoin = g.lineCap = 'round';

const logo = new Image();
logo.src = '/mockups/art/logo-wide.png';
await logo.decode();
const endUi = await createEndUi();

const gameplay = createGameplay();
export const HOOK_END = 5.9;
export const GAME_END = +(HOOK_END + gameplay.duration).toFixed(3);
export const END_LEN = 3.8;
export const duration = +(GAME_END + END_LEN).toFixed(3);
export const clipTimes = gameplay.clips.map(c => ({
  index: c.index,
  start: +(HOOK_END + c.start).toFixed(3),
  end: +(HOOK_END + c.end).toFixed(3),
}));

const ink = '#160f2b', paper = '#fffdf6', tau = 2 * Math.PI;
const { sin, cos, exp } = Math;
const clip = x => Math.min(1, Math.max(0, x));
const ease = x => clip(x) ** 2 * (3 - 2 * clip(x));
const pop = x => x < 0 ? 0 : 1 - exp(-11 * x) * cos(x * 19);

function group(x, y, s, r, paint, sy = s) {
  g.save(); g.translate(x, y); g.rotate(r); g.scale(s, sy); paint(); g.restore();
}
function fill(p, c, w = 0, line = ink) {
  if (c) { g.fillStyle = c; g.fill(p); }
  if (w) { g.lineWidth = w; g.strokeStyle = line; g.stroke(p); }
  return p;
}
const path = (d, ...a) => fill(new Path2D(d), ...a);
const stroke = (d, w, c = ink) => path(d, null, w, c);
function oval(x, y, rx, ry, c, w = 0, line = ink, r = 0) {
  const p = new Path2D(); p.ellipse(x, y, rx, ry, r, 0, tau); return fill(p, c, w, line);
}
function box(x, y, w, h, r, c, l = 0, k = ink) {
  const p = new Path2D(); p.roundRect(x, y, w, h, r); return fill(p, c, l, k);
}
function shades(gradient, colors) {
  colors.forEach((v, i) => gradient.addColorStop(i / (colors.length - 1), v));
  return gradient;
}
const grad = (a, b, ...c) => shades(g.createLinearGradient(0, a, 0, b), c);
function label(str, x, y, size, color = ink, width = 0, border = ink, max = 500) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = size + 'px "Arial Black", sans-serif';
  if (width) { g.lineWidth = width; g.strokeStyle = border; g.strokeText(str, x, y, max); }
  g.fillStyle = color; g.fillText(str, x, y, max);
}

/* ------------------------------------------------------------------ Hook UI (identical to animation.js) */

function speech(t) {
  const scale = 1 + .02 * sin(6 * t);
  group(378, 145, scale, -.055, () => {
    const shape = 'M-117 4 Q-133 -60 -18 -64 Q112 -72 120 -9 Q138 59 12 61 Q-18 61 -44 56 L-98 59 L-75 38 Q-117 35 -117 4Z';
    group(2, 5, 1, 0, () => path(shape, ink, 6));
    path(shape, paper, 5);
    label('THAT’S MY', 0, -21, 32, ink, 0, ink, 196);
    label('WIFE!', 0, 23, 48, '#ff334d', 3, ink, 181);
  });
}
function button(green, down, t) {
  const x = green ? 140 : 400;
  const hover = green ? ease((t - 1.9) * 5) : ease((t - .35) * 4) * (1 - ease((t - 1.55) * 5));
  const color = green ? ['#c2ff4b', '#4bec13', '#14ac18'] : ['#ff8974', '#ff4032', '#e7052b'];
  group(x, 701, 1 + hover * .035 * cos(t * 10) - down * .048, 0, () => {
    box(-118, -45, 236, 108, 27, ink, 6);
    box(-116, -44, 232, 100, 23, green ? '#05751c' : '#a2082e', 4);
    group(0, down * 11, 1, 0, () => {
      box(-116, -48, 232, 92, 24, grad(-46, 44, ...color), 5);
      box(-110, -42, 220, 78, 19, null, 3, '#ffffff77');
      stroke('M-97 -32 Q-93 -36 -85 -36 L-69 -36', 5, paper);
      label(green ? 'SWALLOW' : 'SPIT', 0, 4, 43, ink, 8, ink, 207);
      label(green ? 'SWALLOW' : 'SPIT', 0, 0, 43, paper, 5, ink, 207);
    });
  });
}
function glove(x, y, r, s) {
  group(x, y, s, r, () => {
    const shape = 'M-11 84 L-12 15 Q-10 -5 5 1 Q15 3 15 14 L16 53 C22 40 39 44 42 57 C49 48 65 54 67 66 Q88 60 90 81 L87 121 Q85 138 73 148 L73 162 L5 162 L4 150 Q-7 141 -13 128 L-41 95 Q-51 82 -40 74 Q-32 66 -21 76Z';
    group(4, 8, 1, 0, () => path(shape, '#12143066', 6, '#12143066'));
    path(shape, grad(60, 151, '#fff', '#fff', '#cbc2ef'), 6);
    stroke('M16 53 L17 75 M42 57 L42 75 M67 66 L66 81 M-11 84 Q3 85 10 101', 4);
    box(-2, 148, 83, 27, 10, '#fff', 6);
    stroke('M62 166 h10', 4, '#aaa4ce');
  });
}
function controls(t) {
  const click = 2.33, dt = t - click;
  const press = ease((dt + .09) * 12) * (1 - ease((dt - .11) * 10));
  group(0, ease((dt - .25) * 5) * 350, 1, 0, () => {
    button(true, press, t); button(false, 0, t);
  });
  const a = Math.floor(t * 12) / 12;
  const travel = ease((a - 1.55) * 2.1);
  const x = 408 - 270 * travel + 6 * sin(8 * a);
  const y = 731 + 225 * (1 - ease((a - .08) * 2.3)) - sin(a * 10) * 10 - 31 * sin(travel * Math.PI) - 42 * press + ease((dt - .14) * 4) * 330;
  if (dt > 0 && dt < .32) group(139, 695, 1, 0, () => {
    g.globalAlpha = 1 - dt / .32;
    oval(0, 0, 26 + dt * 202, 26 + dt * 202, null, 6, paper);
    for (let i = 0; i < 9; i++) group(0, 0, 1, i * tau / 9, () => stroke('M0 -46 v-27', 7, '#fff427'));
  });
  glove(x, y, -.4 + .12 * sin(7 * a), 1.12 - press * .18);
}
function fail(t) {
  const age = t - 2.67;
  if (age <= 0) return;
  group(270, 709, pop(age), -.13, () => {
    box(-143, -51, 286, 102, 12, '#b10025', 9, paper);
    box(-137, -45, 274, 90, 8, '#ff1535', 4, paper);
    label('FAIL!', 0, 4, 80, paper, 6, ink, 231);
  });
}

/* ------------------------------------------------------------------ Steam Wishlist End Screen */

function drawEndScreen(t) {
  endCard(g, t);
  // Gentle warm-ocean reef grounding along the bottom without muddying the sunlit sand
  const fade = g.createLinearGradient(0, 680, 0, 960);
  fade.addColorStop(0, 'rgba(9, 20, 42, 0)');
  fade.addColorStop(.65, 'rgba(9, 20, 42, 0.12)');
  fade.addColorStop(1, 'rgba(9, 20, 42, 0.28)');
  g.fillStyle = fade;
  g.fillRect(0, 680, 540, 280);

  // Logo pops in cleanly just below the hammerhead's flowers
  const logoAge = t - .14;
  if (logoAge > 0) {
    group(270, 642, pop(logoAge) * .94, 0, () => {
      g.drawImage(logo, -242, -70, 484, 141);
    });
  }
  endUi.drawCoopBadge(g, t);
  endUi.drawWishlistButton(g, t);

  // Brief bright entry flash on cut from gameplay climax
  if (t < .10) {
    g.fillStyle = `rgba(255, 253, 246, ${(1 - t / .10) * .72})`;
    g.fillRect(0, 0, 540, 960);
  }
}

export function draw(t) {
  // Act 1: Paced fake mobile-ad hook (0.00s - 5.90s -> animatic 0.00s - 4.00s)
  if (t < HOOK_END) {
    const s = scene(t);
    shot(g, s);
    if (s < 3.23) {
      if (s < 2.66) speech(s);
      if (s > .12 && s < 2.4) group(92, 336 + sin(s * 12) * 6, .8 * pop(s - .12), -.22, () => {
        const arrow = 'M39 -50 Q-20 -37 -13 14 L-34 3 L-10 55 L28 11 L5 17 Q-4 -15 39 -50Z';
        path(arrow, '#ff1730', 10, paper);
        path(arrow, null, 4);
      });
      if (s < 2.92) controls(s);
      fail(s);
    }
    return { canvas, events: [] };
  }

  // Act 2: Extended 4-clip real gameplay montage (5.90s - 15.85s)
  if (t < GAME_END) {
    const ev = gameplay.draw(g, t - HOOK_END);
    g.fillStyle = grad(0, 202, '#07173199', '#07173100');
    g.fillRect(0, 0, 540, 202);
    g.drawImage(logo, 90, 30, 360, 360 * logo.height / logo.width);
    endUi.drawSteamBadge(g, 270, 153);
    return { canvas, events: ev.map(([lt, kind, idx]) => [+(HOOK_END + lt).toFixed(3), kind, idx]) };
  }

  // Act 3: Animated 3D flowers end screen + Steam Wishlist CTA (15.85s - 19.65s)
  drawEndScreen(t - GAME_END);
  return { canvas, events: [] };
}
