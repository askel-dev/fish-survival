// Hand-inked cel-shaded comic UI elements for the Act 3 "flowers" end screen.
// Crafted to match the exact art direction of "Sorry I Ate You":
//   - Deep indigo ink (#090d24) from mockups/art-logo.ts & mockups/title-button.ts
//   - Hand-cut slightly-askew 3D extruded slabs with flat cel top-left highlights & comic halftones
//   - Bespoke extruded comic display letters sharing the exact geometry of src/logo.ts ("SORRY I ATE YOU")
//   - Hand-inked cel-shaded comic controllers tying directly back to P1 (#c8f060) & P2 (#f3a3e0)
import { COLOURS } from '../../src/lobby';

const INK = '#090d24';
const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ Hand-cut comic display alphabet (exact src/logo.ts family) */

// Outlines 100 units tall (y: 0..100, curved bowls overshoot -3..103), chunky ~32u strokes.
// Existing S O R Y I A T E P L U are verbatim from src/logo.ts; new letters (2 - C W H N M !) match weight & hand-cut quirkiness.
const GLYPHS = {
  S: ['M75 7 L70 37 C60 30 51 28 44 28 C37 28 35 30 35 33 C35 38 43 39 54 42 C71 47 81 54 81 70 C81 91 65 102 40 102 C25 102 11 99 1 93 L6 63 C18 71 30 74 38 74 C45 74 47 72 47 69 C47 64 40 62 29 59 C11 54 1 46 1 31 C1 11 17 -2 43 -2 C56 -2 67 2 75 7 Z'],
  O: ['M49 -3 C82 -3 98 18 98 50 C98 83 81 103 49 103 C16 103 0 83 0 50 C0 18 17 -3 49 -3 Z', 'M49 28 C59 28 65 37 65 50 C65 64 59 73 49 73 C39 73 33 64 33 50 C33 37 39 28 49 28 Z'],
  R: ['M4 1 L47 0 C73 0 85 13 85 33 C85 47 78 57 67 62 L90 99 L54 101 L38 69 L36 69 L36 100 L2 99 Z', 'M34 24 L44 24 C52 24 55 28 55 34 C55 41 51 45 44 45 L34 45 Z'],
  Y: ['M0 2 L35 0 L47 31 L59 0 L94 2 L63 61 L62 100 L30 100 L31 61 Z'],
  I: ['M2 1 L37 0 L35 100 L4 99 Z'],
  A: ['M27 0 L64 1 L94 99 L60 101 L56 84 L36 84 L32 101 L0 98 Z', 'M46 28 L54 62 L38 62 Z'],
  T: ['M0 2 L80 0 L78 32 L56 31 L54 101 L23 99 L25 32 L2 33 Z'],
  E: ['M4 1 L68 0 L66 28 L36 28 L36 37 L59 36 L58 62 L35 62 L35 73 L70 71 L67 101 L2 99 Z'],
  P: ['M4 1 L47 0 C74 0 87 13 87 35 C87 57 73 69 47 69 L36 69 L36 100 L2 99 Z', 'M34 24 L45 24 C53 24 56 28 56 34 C56 41 52 45 45 45 L34 45 Z'],
  L: ['M4 1 L38 0 L37 69 L72 68 L69 101 L2 99 Z'],
  U: ['M2 2 L36 0 L36 58 C36 68 40 72 47 72 C54 72 58 68 58 58 L58 0 L92 2 L91 60 C90 88 74 103 46 103 C19 103 4 88 3 60 Z'],
  // Matching hand-cut glyphs in the exact same weight & playful personality:
  C: ['M83 10 L76 38 C68 31 60 28 52 28 C40 28 34 37 34 50 C34 64 41 72 53 72 C61 72 69 69 77 62 L84 91 C74 99 61 103 48 103 C16 103 0 83 0 50 C0 18 17 -3 49 -3 C63 -3 74 1 83 10 Z'],
  W: ['M0 2 L32 0 L39 54 L51 10 L74 10 L86 54 L93 0 L125 2 L106 101 L74 100 L62 58 L50 100 L18 101 Z'],
  H: ['M3 1 L37 0 L36 35 L54 35 L53 0 L87 1 L85 100 L53 99 L54 64 L36 64 L37 99 L2 100 Z'],
  N: ['M3 1 L37 0 L57 49 L56 0 L89 1 L87 100 L54 101 L34 51 L35 100 L2 99 Z'],
  M: ['M2 1 L37 0 L55 43 L73 0 L108 1 L110 100 L77 99 L76 52 L61 85 L49 85 L34 52 L33 99 L0 100 Z'],
  2: ['M8 10 C18 1 32 -3 47 -3 C71 -3 85 10 85 29 C85 45 76 56 59 68 L84 68 L82 100 L2 100 L3 74 C29 55 48 42 48 33 C48 28 45 25 39 25 C32 25 26 29 19 37 L8 10 Z'],
  '-': ['M2 37 L46 35 L44 65 L0 63 Z'],
  '!': ['M4 2 L38 0 L33 65 L9 65 Z', 'M21 73 C31 73 37 79 37 88 C37 97 31 103 21 103 C11 103 5 97 5 88 C5 79 11 73 21 73 Z'],
};

const KERN = {
  SO: -1, OR: -1, RR: 0, RY: -9, 'I ': 0, AT: -17, TE: -2, YO: -11, OU: 1, 'S ': -4, TO: -9, LA: -7, AY: -17,
  WI: -3, IS: -2, SH: -1, HL: -1, LI: -4, ST: -3, EA: -4, AM: -4, '2-': -4, '-P': -3, PL: -2, YE: -5, ER: -2,
  CO: -4, 'O-': -3, '-O': -3, OP: -2, ON: -2, 'T ': -3, 'N ': -2,
};
const HOP = [2, -2.5, 1.8, -1.8, 2.5];
const LEAN = [-0.04, 0.025, -0.02, 0.03, -0.025];
const GAP = 7;
const SPACE = 28;

function parseRing(d) {
  const out = [], tokens = d.match(/[MLCZ]|-?[\d.]+/g);
  let at = [0, 0];
  for (let i = 0; i < tokens.length;) {
    const cmd = tokens[i++];
    const take = () => [+tokens[i++], +tokens[i++]];
    if (cmd === 'M' || cmd === 'L') out.push(at = take());
    else if (cmd === 'C') {
      const a = at, b = take(), c = take(), p = take();
      for (let k = 1; k <= 24; k++) {
        const t = k / 24, u = 1 - t;
        out.push([
          u ** 3 * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t ** 3 * p[0],
          u ** 3 * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t ** 3 * p[1],
        ]);
      }
      at = p;
    }
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) < 0.01) out.pop();
  return out;
}

const RINGS_CACHE = new Map();
function getGlyphRings(ch) {
  let rings = RINGS_CACHE.get(ch);
  if (!rings) {
    rings = GLYPHS[ch].map(parseRing);
    RINGS_CACHE.set(ch, rings);
  }
  return rings;
}
function glyphWidth(ch) {
  if (ch === ' ') return SPACE;
  const r = getGlyphRings(ch)[0];
  let max = 0;
  for (const p of r) if (p[0] > max) max = p[0];
  return max;
}
const area = r => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0);
const orient = (r, way) => area(r) * way < 0 ? [...r].reverse() : r;
const moved = (r, [dx, dy]) => r.map(([x, y]) => [x + dx, y + dy]);
const n2 = v => String(Math.round(v * 100) / 100);
const ringPath = r => `M${r.map(p => `${n2(p[0])} ${n2(p[1])}`).join('L')}Z`;
const swept = (r, deep) => r.map((p, i) => {
  const q = r[(i + 1) % r.length];
  return ringPath(orient([p, q, [q[0] + deep[0], q[1] + deep[1]], [p[0] + deep[0], p[1] + deep[1]]], 1));
}).join('');

export const TYPE_STYLES = {
  paper: { face: '#fff4d8', light: '#ffffff', side: '#5159a8' },
  seaPaper: { face: '#fff4d8', light: '#ffffff', side: '#15547a' },
  steamPaper: { face: '#fff4d8', light: '#ffffff', side: '#3d5ea8' },
  gold: { face: '#ffe052', light: '#fff9c4', side: '#c95c16' },
  steamGold: { face: '#ffe366', light: '#fff9c4', side: '#113a66' },
  fish: { face: '#ff9a24', light: '#ffe873', side: '#d42f1c' },
  cyan: { face: '#7be3ff', light: '#e2fbff', side: '#155084' },
};

// Build crisp SVG data-URL image of hand-cut extruded comic text (exact mockups/art-logo.ts 5-layer treatment!)
export async function makeComicWord(text, {
  style = TYPE_STYLES.paper,
  accentIndices = null,
  accentStyle = TYPE_STYLES.gold,
  deep = [10, 10],
  fat = 10,
  line = 3.6,
  straight = false,
  pixelScale = 1,
} = {}) {
  let along = 0;
  const letters = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const w = glyphWidth(ch);
    const k = i % 5;
    const lean = straight ? 0 : LEAN[k];
    const hop = straight ? 0 : HOP[k];
    const cs = Math.cos(lean), sn = Math.sin(lean);
    const from = along;
    along += w + GAP + (KERN[ch + (text[i + 1] ?? '')] ?? 0);
    if (ch === ' ') continue;
    const put = ([px, py]) => {
      const a = px - w / 2, b = py - 50;
      return [from + w / 2 + a * cs - b * sn, 50 + hop + a * sn + b * cs];
    };
    const rings = getGlyphRings(ch).map(r => r.map(put));
    const st = accentIndices && accentIndices.includes(i) ? accentStyle : style;
    letters.push({ rings, st });
  }

  const all = letters.flatMap(l => l.rings.flatMap(r => [...r, ...moved(r, deep)]));
  const pad = fat + 3;
  const x0 = Math.min(...all.map(p => p[0])) - pad;
  const y0 = Math.min(...all.map(p => p[1])) - pad;
  const w = Math.max(...all.map(p => p[0])) + pad - x0;
  const h = Math.max(...all.map(p => p[1])) + pad - y0;

  const shapes = letters.map((l, i) => {
    const rings = l.rings.map((r, k) => orient(r, k ? -1 : 1));
    const face = rings.map(ringPath).join('');
    const block = face + rings.map(r => ringPath(moved(r, deep))).join('') + rings.map(r => swept(r, deep)).join('');
    return { id: `g${i}`, face, block, st: l.st };
  });

  const lit = line * 0.72;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(x0)} ${n2(y0)} ${n2(w)} ${n2(h)}" width="${Math.ceil(w * pixelScale)}" height="${Math.ceil(h * pixelScale)}">`
    + `<defs>${shapes.map(s => `<clipPath id="${s.id}"><use href="#${s.id}f"/></clipPath><path id="${s.id}f" d="${s.face}"/><path id="${s.id}b" d="${s.block}"/>`).join('')}</defs>`
    // Outer unified heavy ink silhouette
    + `<g fill="${INK}" stroke="${INK}" stroke-width="${n2(fat * 2)}" stroke-linejoin="round">${shapes.map(s => `<use href="#${s.id}b"/>`).join('')}</g>`
    // Per-letter 3D side + inked face + upper-left cel highlight
    + shapes.map(({ id, st }) =>
      `<use href="#${id}b" fill="${INK}" stroke="${INK}" stroke-width="${n2(line * 2)}" stroke-linejoin="round"/>`
      + `<use href="#${id}b" fill="${st.side}"/>`
      + `<use href="#${id}f" fill="${st.face}" stroke="${INK}" stroke-width="${n2(line * 2)}" stroke-linejoin="round"/>`
      + `<g clip-path="url(#${id})"><use href="#${id}f" fill="${st.light}"/><use href="#${id}f" fill="${st.face}" transform="translate(${n2(lit)} ${n2(lit * 1.25)})"/></g>`
    ).join('')
    + `</svg>`;

  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await img.decode();
  return { img, w, h, aspect: w / h };
}

/* ------------------------------------------------------------------ Hand-cut askew slab & halftone helpers (exact mockups/title-button.ts feel) */

// Hand-cut slightly-askew organic rounded slab centered at (0, 0)
function askewSlab(w, h, r, skew = 1) {
  const x = -w / 2, y = -h / 2;
  const s = skew;
  return new Path2D(
    `M${x + r} ${y + 1.8 * s}`
    + `L${x + w - r} ${y}`
    + `Q${x + w} ${y} ${x + w - 0.8 * s} ${y + r}`
    + `L${x + w - 2.6 * s} ${y + h - r}`
    + `Q${x + w - 2.6 * s} ${y + h} ${x + w - r - 2.6 * s} ${y + h - 0.8 * s}`
    + `L${x + r + 1.8 * s} ${y + h}`
    + `Q${x + 1.8 * s} ${y + h} ${x + 1.2 * s} ${y + h - r}`
    + `L${x} ${y + r}`
    + `Q${x} ${y + 1.8 * s} ${x + r} ${y + 1.8 * s}Z`
  );
}

// Comic halftone dots along the lower band of a clipped slab (matching flowers.png halftone shading!)
function drawHalftoneBand(g, x0, y0, w, h, color, spacing = 7, maxR = 2.35) {
  g.save();
  g.fillStyle = color;
  for (let row = 0, py = y0; py <= y0 + h + spacing; row++, py += spacing * 0.86) {
    const u = Math.max(0, Math.min(1, (py - y0) / h));
    const r = maxR * (0.28 + 0.72 * u);
    if (r < 0.45) continue;
    const ox = (row % 2) * (spacing * 0.5);
    for (let px = x0 - spacing + ox; px <= x0 + w + spacing; px += spacing) {
      g.beginPath();
      g.arc(px, py, r, 0, TAU);
      g.fill();
    }
  }
  g.restore();
}

// Four-point comic glint star matching flowers.png's golden sparkles around the angel fish!
export function drawComicSparkle(g, x, y, r, color = '#fff3a0', inkWidth = 2.4) {
  if (r <= 0.5) return;
  g.save();
  g.translate(x, y);
  const k = r * 0.28;
  const p = new Path2D(
    `M0 ${-r} Q${k} ${-k} ${r} 0 Q${k} ${k} 0 ${r} Q${-k} ${k} ${-r} 0 Q${-k} ${-k} 0 ${-r}Z`
  );
  if (inkWidth > 0) {
    g.lineWidth = inkWidth * 2;
    g.strokeStyle = INK;
    g.lineJoin = 'round';
    g.stroke(p);
  }
  g.fillStyle = color;
  g.fill(p);
  g.restore();
}

/* ------------------------------------------------------------------ Hand-inked cel-shaded comic game controllers */

// Playful chunky cel-shaded controller matching flowers.png's line weight & flat shading (zero pixel clash!)
export function drawComicPad(g, x, y, {
  brand = 'playstation',
  accent = COLOURS[1],
  scale = 1,
  rot = 0,
  vibe = 0,
} = {}) {
  const isPS = brand === 'playstation';
  const body = isPS ? '#fff5df' : '#536896';
  const light = isPS ? '#ffffff' : '#7b93c4';
  const shade = isPS ? '#d4cde3' : '#354369';
  const gripShade = isPS ? '#c4bdd8' : '#293556';

  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(scale, scale);
  g.lineJoin = g.lineCap = 'round';

  // Soft comic cast shadow
  g.save();
  g.translate(2.5, 5);
  const shape = new Path2D(
    'M-23 -14 C-16 -17 16 -17 23 -14 C31 -11 35 1 36 11 C37 19 31 23 24 20 C19 18 16 11 11 9 C4 7 -4 7 -11 9 C-16 11 -19 18 -24 20 C-31 23 -37 19 -36 11 C-35 1 -31 -11 -23 -14 Z'
  );
  g.fillStyle = 'rgba(9, 13, 36, 0.45)';
  g.fill(shape);
  g.restore();

  // Shoulder triggers peeking behind top
  const bumpers = new Path2D(
    'M-24 -13 Q-18 -20 -9 -17 L-9 -12 L-24 -11 Z M24 -13 Q18 -20 9 -17 L9 -12 L24 -11 Z'
  );
  g.fillStyle = shade;
  g.fill(bumpers);
  g.lineWidth = 4.6;
  g.strokeStyle = INK;
  g.stroke(bumpers);

  // Outer colored player aura/sticker trim (ties directly to P1 lime / P2 pink!)
  g.lineWidth = 10.5;
  g.strokeStyle = INK;
  g.stroke(shape);
  g.lineWidth = 6.2;
  g.strokeStyle = accent;
  g.stroke(shape);

  // Bold comic outline + flat body fill
  g.fillStyle = body;
  g.fill(shape);

  // Clipped flat cel shading (upper-left bright rim + lower-right shaded crescent)
  g.save();
  g.clip(shape);
  // Lower shadow wave
  g.fillStyle = shade;
  g.beginPath();
  g.moveTo(-42, 4);
  g.quadraticCurveTo(0, 14, 42, 2);
  g.lineTo(42, 30);
  g.lineTo(-42, 30);
  g.closePath();
  g.fill();
  // Grip underside deeper cel tone
  g.fillStyle = gripShade;
  g.beginPath();
  g.ellipse(-28, 17, 11, 8, -0.4, 0, TAU);
  g.ellipse(28, 17, 11, 8, 0.4, 0, TAU);
  g.fill();
  // Upper-left crisp cel highlight crescent
  g.fillStyle = light;
  g.beginPath();
  g.ellipse(-8, -14, 24, 5.5, -0.05, 0, TAU);
  g.fill();
  g.restore();

  // Re-stroke crisp comic ink outline
  g.lineWidth = 3.8;
  g.strokeStyle = INK;
  g.stroke(shape);

  // Center touchpad (PS) or glowing guide button (Xbox) in player's signature color!
  if (isPS) {
    const pad = new Path2D();
    pad.roundRect(-8.5, -13, 17, 9.5, 3);
    g.fillStyle = '#d7dff0';
    g.fill(pad);
    g.lineWidth = 2.2;
    g.strokeStyle = INK;
    g.stroke(pad);
    // Glowing P1 lime lightbar across top of DualSense touchpad!
    g.strokeStyle = accent;
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(-6.2, -10.5);
    g.lineTo(6.2, -10.5);
    g.stroke();
  } else {
    g.beginPath();
    g.arc(0, -8.5, 4.6, 0, TAU);
    g.fillStyle = accent;
    g.fill();
    g.lineWidth = 2.2;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(-1.2, -9.8, 1.3, 0, TAU);
    g.fill();
  }

  // D-pad & analog sticks
  const drawStick = (sx, sy) => {
    g.beginPath(); g.arc(sx, sy, 5.2, 0, TAU);
    g.fillStyle = '#252d4a'; g.fill();
    g.lineWidth = 2.2; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.arc(sx - 0.8, sy - 0.9, 2.8, 0, TAU);
    g.fillStyle = '#4f5d85'; g.fill();
  };
  const drawDpad = (dx, dy) => {
    const dp = new Path2D(
      `M${dx - 2.3} ${dy - 6.2} H${dx + 2.3} V${dy - 2.3} H${dx + 6.2} V${dy + 2.3} H${dx + 2.3} V${dy + 6.2} H${dx - 2.3} V${dy + 2.3} H${dx - 6.2} V${dy - 2.3} H${dx - 2.3} Z`
    );
    g.fillStyle = '#2e3859'; g.fill(dp);
    g.lineWidth = 2.1; g.strokeStyle = INK; g.stroke(dp);
  };
  if (isPS) {
    drawDpad(-18.5, -3.5);
    drawStick(-9.5, 3.8);
    drawStick(9.5, 3.8);
  } else {
    drawStick(-18.5, -4);
    drawDpad(-9.5, 3.8);
    drawStick(10, 3.8);
  }

  // 4 bright comic face buttons
  const btns = isPS
    ? [[19, -8.5, '#59e0c2'], [24, -3.5, '#ff7369'], [19, 1.5, '#6cb0ff'], [14, -3.5, '#f598d8']]
    : [[19, -8.5, '#ffd84a'], [24, -3.5, '#ff5959'], [19, 1.5, '#7de05e'], [14, -3.5, '#5cb4ff']];
  for (const [bx, by, bc] of btns) {
    g.beginPath(); g.arc(bx, by, 2.75, 0, TAU);
    g.fillStyle = bc; g.fill();
    g.lineWidth = 1.8; g.strokeStyle = INK; g.stroke();
  }

  // Playful comic motion/vibe ticks (echoing the hammerhead's eye-twitch strokes in flowers.png!)
  if (vibe > 0) {
    const s = isPS ? -1 : 1;
    for (let k = 0; k < 2; k++) {
      const r = 41 + k * 5.8 + vibe * 1.8;
      const a0 = s < 0 ? Math.PI * 0.84 : -Math.PI * 0.16;
      const a1 = s < 0 ? Math.PI * 1.16 : Math.PI * 0.16;
      // Subtle warm cream outer halo so ink ticks pop cleanly over textured sand
      g.strokeStyle = 'rgba(255, 246, 220, 0.72)';
      g.lineWidth = 5.4;
      g.beginPath(); g.arc(0, -1, r, a0, a1); g.stroke();
      g.strokeStyle = INK;
      g.lineWidth = 3.0;
      g.beginPath(); g.arc(0, -1, r, a0, a1); g.stroke();
    }
  }

  g.restore();
}

/* ------------------------------------------------------------------ Hand-inked cel-shaded Steam Medallion */

export function drawComicSteamMark(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.lineJoin = g.lineCap = 'round';

  // Bold ink outer ring + cel-shaded bright sky rim
  const outer = new Path2D();
  outer.arc(0, 0, r, 0, TAU);
  g.fillStyle = '#0f2747';
  g.fill(outer);
  g.lineWidth = 6.5;
  g.strokeStyle = INK;
  g.stroke(outer);

  // Vibrant cel cyan outer bevel ring
  const ring = new Path2D();
  ring.arc(0, 0, r - 1.2, 0, TAU);
  g.lineWidth = 3.2;
  g.strokeStyle = '#6dd2ff';
  g.stroke(ring);

  // Clip inner disc
  g.save();
  g.beginPath();
  g.arc(0, 0, r - 2.6, 0, TAU);
  g.clip();

  // Flat two-tone cel ocean backdrop + subtle halftone dots at bottom
  g.fillStyle = '#184473';
  g.fillRect(-r, -r, r * 2, r * 2);
  g.fillStyle = '#112f54';
  g.beginPath();
  g.ellipse(4, r * 0.45, r * 1.15, r * 0.8, -0.15, 0, TAU);
  g.fill();
  drawHalftoneBand(g, -r, 2, r * 2, r, 'rgba(9, 13, 36, 0.32)', 5.5, 1.5);
  // Crisp upper-left cel specular highlight arc
  g.fillStyle = 'rgba(130, 224, 255, 0.38)';
  g.beginPath();
  g.ellipse(-r * 0.35, -r * 0.52, r * 0.65, r * 0.34, -0.45, 0, TAU);
  g.fill();

  // Official Steam geometric crank-piston silhouette in warm cream (#fff4d8) with comic ink drop shadow
  const s = r / 26;
  const ux = 6.4 * s, uy = -5.4 * s, ur = 9.0 * s;
  const lx = -4.6 * s, ly = 8.4 * s, lr = 6.4 * s;
  const dx = ux - lx, dy = uy - ly, d = Math.hypot(dx, dy);
  const nx = -dy / d, ny = dx / d;

  const paintPiston = (fillColor, holeColor) => {
    // Tapered connecting rod
    g.fillStyle = fillColor;
    g.beginPath();
    g.moveTo(ux + nx * ur * 0.86, uy + ny * ur * 0.86);
    g.lineTo(lx + nx * lr * 0.86, ly + ny * lr * 0.86);
    g.lineTo(lx - nx * lr * 0.86, ly - ny * lr * 0.86);
    g.lineTo(ux - nx * ur * 0.86, uy - ny * ur * 0.86);
    g.closePath();
    g.fill();
    // Incoming lower-left piston arm
    g.strokeStyle = fillColor;
    g.lineWidth = 6.4 * s;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-30 * s, 1.8 * s);
    g.lineTo(lx, ly);
    g.stroke();
    // Upper-right crank wheel
    g.fillStyle = fillColor;
    g.beginPath(); g.arc(ux, uy, ur, 0, TAU); g.fill();
    if (holeColor) {
      g.fillStyle = holeColor;
      g.beginPath(); g.arc(ux, uy, 5.7 * s, 0, TAU); g.fill();
      g.fillStyle = fillColor;
      g.beginPath(); g.arc(ux, uy, 3.6 * s, 0, TAU); g.fill();
    }
    // Lower-left pivot wheel
    g.fillStyle = fillColor;
    g.beginPath(); g.arc(lx, ly, lr, 0, TAU); g.fill();
    if (holeColor) {
      g.fillStyle = holeColor;
      g.beginPath(); g.arc(lx, ly, 4.1 * s, 0, TAU); g.fill();
      g.fillStyle = fillColor;
      g.beginPath(); g.arc(lx, ly, 2.4 * s, 0, TAU); g.fill();
    }
  };

  // Grounded comic ink shadow behind piston
  g.save();
  g.translate(2 * s, 2.6 * s);
  paintPiston(INK, null);
  g.restore();

  // Warm cream piston (matches the logo's cream white!)
  paintPiston('#fff4d8', '#143861');
  g.restore();

  // Re-stroke crisp outer ink rim
  g.lineWidth = 3.8;
  g.strokeStyle = INK;
  g.stroke(outer);
  g.restore();
}

/* ------------------------------------------------------------------ Pre-rendered End Screen Comic Badges */

export async function createEndUi() {
  const [coopText, wishlistTop, steamBig] = await Promise.all([
    makeComicWord('2-PLAYER CO-OP', {
      style: TYPE_STYLES.seaPaper,
      accentIndices: [0],
      accentStyle: TYPE_STYLES.gold,
      deep: [9, 9],
      fat: 10,
      line: 3.4,
      pixelScale: 0.75,
    }),
    makeComicWord('WISHLIST ON', {
      style: TYPE_STYLES.steamGold,
      deep: [8, 8],
      fat: 10,
      line: 3.4,
      straight: true,
      pixelScale: 0.75,
    }),
    makeComicWord('STEAM', {
      style: TYPE_STYLES.steamPaper,
      deep: [12, 11],
      fat: 11,
      line: 3.6,
      pixelScale: 0.9,
    }),
  ]);

  const pop = x => x < 0 ? 0 : 1 - Math.exp(-11 * x) * Math.cos(x * 19);
  const { sin, max } = Math;

  // 1. Hand-cut Reef-Teal "2-PLAYER CO-OP" Comic Ribbon flanked by hand-inked cel-shaded P1 & P2 controllers!
  function drawCoopBadge(g, t) {
    const age = t - 0.34;
    if (age <= 0) return;
    const s = pop(age);
    const sway = sin(max(0, age - 0.2) * 3.4) * 0.012;

    g.save();
    g.translate(270, 754);
    g.rotate(-0.015 + sway);
    g.scale(s, s);
    g.lineJoin = g.lineCap = 'round';

    const w = 314, h = 48, r = 16, deep = 7;
    const slab = askewSlab(w, h, r, 0.85);

    // Warm sandy contact shadow beneath the ribbon
    g.save();
    g.translate(4, deep + 6);
    g.fillStyle = 'rgba(9, 13, 36, 0.32)';
    g.fill(slab);
    g.restore();

    // Extruded 3D underside (exact mockups/title-button.ts slab architecture!)
    g.save();
    g.translate(0, deep);
    g.lineWidth = 10;
    g.strokeStyle = INK;
    g.stroke(slab);
    g.fillStyle = '#0f5074';
    g.fill(slab);
    g.restore();

    // Raised Reef-Teal face
    g.lineWidth = 10;
    g.strokeStyle = INK;
    g.stroke(slab);
    g.fillStyle = '#20a0b6';
    g.fill(slab);

    // Clipped flat cel shading + halftone dots + upper-left sea-foam rim highlight
    g.save();
    g.clip(slab);
    g.fillStyle = '#85f5e7';
    g.fill(slab);
    g.save();
    g.translate(3, 4.5);
    g.fillStyle = '#20a0b6';
    g.fill(slab);
    g.restore();
    // Subtle lower turquoise cel shade + comic halftone dots
    g.fillStyle = '#187e99';
    g.fillRect(-w / 2 - 4, 5, w + 8, h / 2 + 4);
    drawHalftoneBand(g, -w / 2, 1, w, h / 2 + 4, 'rgba(9, 13, 36, 0.16)', 6.5, 1.85);
    g.restore();

    // Crisp inner ink rim
    g.lineWidth = 3.2;
    g.strokeStyle = INK;
    g.stroke(slab);

    // Hand-cut extruded comic text "2-PLAYER CO-OP" (same typeface as "SORRY I ATE YOU"!)
    const tw = 242;
    const th = tw / coopText.aspect;
    g.drawImage(coopText.img, -tw / 2, -th / 2 + 0.5, tw, th);

    // Two chunky hand-inked cel-shaded comic controllers hugging the left & right ribbon ends!
    const bob = sin(age * 5.2);
    const vibe = age > 0.2 ? 0.5 + 0.5 * sin(age * 14) : 0;
    drawComicPad(g, -w / 2 - 12, -2 + bob * 1.8, {
      brand: 'playstation',
      accent: COLOURS[1],
      scale: 0.83,
      rot: -0.20 + bob * 0.04,
      vibe,
    });
    drawComicPad(g, w / 2 + 12, -2 - bob * 1.8, {
      brand: 'xbox',
      accent: COLOURS[2],
      scale: 0.83,
      rot: 0.20 - bob * 0.04,
      vibe,
    });

    g.restore();
  }

  // 2. Hero 3D Cel-Shaded "WISHLIST ON STEAM" Slab Button (exact mockups/title-button.ts + title.css press bounce!)
  function drawWishlistButton(g, t) {
    const age = t - 0.62;
    if (age <= 0) return;

    // Tactile press-down-and-spring-back animation (inspired by src/title.css @keyframes title-asks!)
    const pressPulse = (at) => {
      const d = age - at;
      if (d < 0 || d > 0.42) return 0;
      if (d < 0.12) return (d / 0.12) ** 2;
      if (d < 0.22) return 1;
      return 1 - ((d - 0.22) / 0.20) ** 2;
    };
    const pressed = max(pressPulse(0.85), pressPulse(2.15));
    const pressPx = pressed * 6;

    const entry = pop(age);
    const gentle = 1 + 0.013 * sin(max(0, age - 0.35) * 5.2);
    const s = entry * gentle;

    g.save();
    g.translate(270, 859);
    g.rotate(0.008);
    g.scale(s, s);
    g.lineJoin = g.lineCap = 'round';

    const w = 362, h = 94, r = 24, deep = 12;
    const slab = askewSlab(w, h, r, 1.15);

    // Soft grounded shadow on the reef sand (tightens subtly during press!)
    g.save();
    g.translate(5 - pressed * 1.5, deep + 8 - pressed * 2);
    g.fillStyle = `rgba(9, 13, 36, ${0.36 + pressed * 0.08})`;
    g.fill(slab);
    g.restore();

    // Thick 3D extruded slab socket (stays anchored while the top face presses down into it!)
    g.save();
    g.translate(0, deep);
    g.lineWidth = 12;
    g.strokeStyle = INK;
    g.stroke(slab);
    g.fillStyle = '#0e2852';
    g.fill(slab);
    g.save();
    g.clip(slab);
    g.fillStyle = '#0a1b3b';
    g.fillRect(-w / 2 - 4, h / 2 - 12, w + 8, 16);
    g.restore();
    g.restore();

    // Top pressable face (sinks down by pressPx when inviting click!)
    g.save();
    g.translate(0, pressPx);

    g.lineWidth = 12;
    g.strokeStyle = INK;
    g.stroke(slab);
    g.fillStyle = '#1f5e9c';
    g.fill(slab);

    // Clipped flat cel shading + halftone dots + upper-left bright Steam cyan highlight + glossy cel sweep
    g.save();
    g.clip(slab);
    // Upper-left bright cel sky-cyan bevel (same clipped-offset technique as title-button.ts!)
    g.fillStyle = '#75d6ff';
    g.fill(slab);
    g.save();
    g.translate(4, 5.5);
    g.fillStyle = '#1f5e9c';
    g.fill(slab);
    g.restore();

    // Lower rich sapphire cel band + comic halftone shading
    g.fillStyle = '#154375';
    g.fillRect(-w / 2 - 4, 8, w + 8, h / 2 + 4);
    drawHalftoneBand(g, -w / 2, 2, w, h / 2 + 4, 'rgba(9, 13, 36, 0.24)', 7, 2.25);

    // Crisp comic specular glint strokes along top-left shoulder (echoing hammerhead's sweat droplet shine!)
    g.strokeStyle = 'rgba(225, 251, 255, 0.72)';
    g.lineWidth = 4.2;
    g.beginPath();
    g.moveTo(-w / 2 + 24, -h / 2 + 11.5);
    g.lineTo(-w / 2 + 52, -h / 2 + 11);
    g.moveTo(-w / 2 + 62, -h / 2 + 11);
    g.lineTo(-w / 2 + 70, -h / 2 + 10.8);
    g.stroke();

    // Crisp cel diagonal sheen sweep (repeats once after the first press!)
    for (const start of [0.42, 1.90]) {
      const sheenU = (age - start) / 0.55;
      if (sheenU > 0 && sheenU < 1.2) {
        const sx = -w * 0.72 + sheenU * w * 1.48;
        g.fillStyle = 'rgba(220, 248, 255, 0.24)';
        g.beginPath();
        g.moveTo(sx, -h); g.lineTo(sx + 44, -h); g.lineTo(sx + 10, h); g.lineTo(sx - 34, h);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(255, 255, 255, 0.22)';
        g.beginPath();
        g.moveTo(sx + 54, -h); g.lineTo(sx + 68, -h); g.lineTo(sx + 34, h); g.lineTo(sx + 20, h);
        g.closePath();
        g.fill();
      }
    }
    g.restore();

    // Crisp dark ink inner edge
    g.lineWidth = 3.5;
    g.strokeStyle = INK;
    g.stroke(slab);

    // Hand-inked cel-shaded Steam Medallion on the left (symmetrically balanced margin!)
    drawComicSteamMark(g, -w / 2 + 56, 0, 31);

    // Bespoke hand-cut extruded comic text: "WISHLIST ON" (sunny gold) + huge "STEAM" (warm cream)
    // Symmetrically centered in the right compartment with generous top & bottom padding
    const textCenterX = 41;
    const topW = 190, topH = topW / wishlistTop.aspect;
    g.drawImage(wishlistTop.img, textCenterX - topW / 2, -36.5, topW, topH);

    const bigW = 210, bigH = bigW / steamBig.aspect;
    g.drawImage(steamBig.img, textCenterX - bigW / 2, -10.5, bigW, bigH);

    g.restore(); // end pressable top face

    // Playful comic sparkle glints twinkling around the hero button (matches flowers.png's golden stars!)
    const twinkle = (phase, baseR) => baseR * (0.58 + 0.42 * sin(age * 6.5 + phase));
    if (age > 0.18) {
      const k = Math.min(1, (age - 0.18) / 0.25);
      drawComicSparkle(g, -w / 2 - 14, -h / 2 + 6, twinkle(0.2, 11) * k, '#fff3a0', 2.4);
      drawComicSparkle(g, w / 2 + 16, -h / 2 + 12, twinkle(2.3, 12.5) * k, '#fff3a0', 2.4);
      drawComicSparkle(g, w / 2 + 11, h / 2 + 5, twinkle(4.1, 9.5) * k, '#8be8ff', 2.2);
    }

    g.restore();
  }

  function drawSteamBadge(g, x, y) {
    g.save();
    g.translate(x, y);
    g.scale(.56, .56);
    drawComicSteamMark(g, -225, 0, 31);
    const topH = 220 / wishlistTop.aspect;
    const bigH = 202 / steamBig.aspect;
    g.drawImage(wishlistTop.img, -182, -topH / 2, 220, topH);
    g.drawImage(steamBig.img, 44, -bigH / 2, 202, bigH);
    g.restore();
  }

  return { drawCoopBadge, drawWishlistButton, drawSteamBadge };
}
