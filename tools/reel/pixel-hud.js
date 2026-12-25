// Pure pixel-art HUD renderer for the vertical gameplay montage (270x480 art pixels -> exact 2x logical / 4x physical on 1080x1920).
// Built exclusively from the game's real visual primitives:
//   - Nibblet Line bitmap font (fonts/nibblet-line/glyphs.json)
//   - Exact pixel pill geometry & ocean palette (src/pill-on.svg, src/palette.ts)
//   - Real player colors (COLOURS from src/lobby.ts: P1 lime #c8f060, P2 pink #f3a3e0)
//   - Real pixel-art controllers & rumble waves (src/devices.ts)
//   - Live mini pixel-art portraits of the actual orange fish (cast.ts/fish-above.ts/goggle.ts)
//     and hammerhead shark (shark-large.ts) inside porthole medallions (modes.ts)
import fontData from '../../fonts/nibblet-line/glyphs.json';
import { orangeFish } from '../../src/cast';
import { controller, waves } from '../../src/devices';
import { drawAbove } from '../../src/fish-above';
import { Goggle } from '../../src/goggle';
import { ink } from '../../src/kit';
import { COLOURS } from '../../src/lobby';
import { P } from '../../src/palette';
import { drawLarge, drawLargeEyes } from '../../src/shark-large';

export const HUD_W = 270;
export const HUD_H = 480;

// Exact game colors (packed ABGR uint32 via ink())
const C_INK = P.sea[8];           // #142a4c — game's universal deep-water pixel outline
const C_DARK_INK = ink('#0b1230'); // #0b1230 — slab outline from src/name.ts
const C_PILL_BG = P.sea[5];       // #1e6a8c — pill.svg / pill-on.svg interior
const C_PILL_MID = ink('#1c5d82');
const C_PILL_LOW = P.sea[6];      // #1b5078 — pill bottom bevel
const C_PILL_DEEP = P.sea[7];     // #183b63 — deeper shade
const C_GLINT = P.foam[1];        // #d4f4ea — pill specular pixels
const C_FOAM = P.foam[2];         // #fbfff4 — bright foam white
const C_GOLD_HI = P.gold[4];      // #fde084
const C_GOLD = P.gold[3];         // #f4bf48
const C_GOLD_LOW = P.gold[2];     // #d8962e
const C_KEY = ink('#ffbe70');     // --key warm amber rim from pill-on.svg

// Slab red palette (exact match to src/name.ts RED)
const C_RED_HI = ink('#ff9a76');
const C_RED = ink('#ff4b3a');
const C_RED_SHADE = ink('#e23230');
const C_RED_SIDE = ink('#a51d36');
const C_RED_LOW = ink('#7c1431');

// Exact player colors from src/lobby.ts (COLOURS = { 1: '#c8f060', 2: '#f3a3e0' })
export const P1_HEX = COLOURS[1];
export const P2_HEX = COLOURS[2];
const C_P1 = ink(P1_HEX);
const C_P1_HI = ink('#ebffb8');
const C_P1_LOW = ink('#8bbd32');
const C_P2 = ink(P2_HEX);
const C_P2_HI = ink('#ffd8f6');
const C_P2_LOW = ink('#c46eb4');

// Pre-extract pixel arrays from the real game controller & rumble wave canvases
function readCanvasPixels(canvas) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h, data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { w, h, px: new Uint32Array(data.buffer) };
}

const PAD_P1 = readCanvasPixels(controller('playstation'));
const PAD_P2 = readCanvasPixels(controller('xbox'));
const RUMBLE_WAVES = readCanvasPixels(waves());

// Real orange fish geometry for mini portraits (slightly chubby & extra cute)
const PORTRAIT_FISH = orangeFish(23, 0.52);

// Porthole water ramp (matches src/modes.ts daylight & dusk vibes)
const PORT_DAY = ['#5fd8c4', '#2ea8b4', '#1d7698', '#154e78'].map(ink);
const PORT_DUSK = ['#f48b78', '#b85386', '#693f80', '#2c275e'].map(ink);

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = x => { const u = clamp(x); return u * u * (3 - 2 * u); };
const pop = x => x < 0 ? 0 : 1 - Math.exp(-11 * x) * Math.cos(x * 19);

// Premultiply/blend a packed ABGR pixel with alpha onto the uint32 buffer
function blendPixel(buf, idx, color, alpha) {
  if (alpha <= 0) return;
  if (alpha >= 254 && (color >>> 24) >= 254) {
    buf[idx] = color;
    return;
  }
  const sa = ((color >>> 24) * alpha) / 65025;
  if (sa <= 0.002) return;
  const dst = buf[idx];
  const da = (dst >>> 24) / 255;
  const oa = sa + da * (1 - sa);
  if (oa <= 0.002) return;
  const sr = color & 255, sg = (color >>> 8) & 255, sb = (color >>> 16) & 255;
  const dr = dst & 255, dg = (dst >>> 8) & 255, db = (dst >>> 16) & 255;
  const r = Math.round((sr * sa + dr * da * (1 - sa)) / oa);
  const g = Math.round((sg * sa + dg * da * (1 - sa)) / oa);
  const b = Math.round((sb * sa + db * da * (1 - sa)) / oa);
  buf[idx] = (Math.round(oa * 255) << 24) | (b << 16) | (g << 8) | r;
}

// Measure Nibblet Line string in art pixels
export function measurePixelText(text, scale = 1, letterGap = 1) {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    const g = fontData.glyphs[text[i]] ?? fontData.glyphs[' '];
    w += g.advance * scale;
    if (i < text.length - 1) w += letterGap * scale;
  }
  return w;
}

export class PixelHud {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = HUD_W;
    this.canvas.height = HUD_H;
    this.ctx = this.canvas.getContext('2d');
    this.img = this.ctx.createImageData(HUD_W, HUD_H);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.fishEye = new Goggle();
    // Scratch buffer for character portrait rendering
    this.portSize = 36;
    this.portBuf = new Uint32Array(this.portSize * this.portSize);
  }

  clear() {
    this.buf.fill(0);
  }

  put(x, y, c, alpha = 255) {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= HUD_W || iy >= HUD_H || !c) return;
    const idx = iy * HUD_W + ix;
    if (alpha >= 255 && (c >>> 24) === 255) this.buf[idx] = c;
    else blendPixel(this.buf, idx, c, alpha);
  }

  // Exact chamfered 9-slice pixel pill matching src/pill.svg & src/pill-on.svg
  drawPill(x0, y0, w, h, {
    rim = C_FOAM,
    bg = C_PILL_BG,
    bgMid = 0,
    bgLow = C_PILL_LOW,
    outline = C_INK,
    glint = C_GLINT,
    corner = 6,
    shadow = true,
    alpha = 255,
  } = {}) {
    x0 = Math.round(x0); y0 = Math.round(y0);
    w = Math.round(w); h = Math.round(h);
    const mid = bgMid || (bg === C_PILL_BG ? C_PILL_MID : bg);
    const shadowColor = (115 << 24) | (0x28 << 16) | (0x14 << 8) | 0x0a;
    // Chamfer distance inward from rounded octagon corners (exact pill.svg geometry)
    const distIn = (lx, ly) => {
      const ex = Math.min(lx, w - 1 - lx);
      const ey = Math.min(ly, h - 1 - ly);
      const diag = ex + ey - corner;
      return Math.min(ex, ey, diag);
    };
    // Soft stepped drop shadow underneath
    if (shadow) {
      for (let ly = 0; ly < h; ly++) {
        for (let lx = 0; lx < w; lx++) {
          if (distIn(lx, ly) >= 0) this.put(x0 + lx, y0 + ly + 2, shadowColor, alpha);
        }
      }
    }
    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        const d = distIn(lx, ly);
        if (d < 0) continue;
        let c;
        if (d === 0) {
          c = outline;
        } else if (d === 1) {
          c = rim;
        } else if (d === 2 && ly > h - 5) {
          c = bgLow;
        } else if (ly >= h - 4) {
          c = bgLow;
        } else if (ly >= Math.floor(h * 0.62)) {
          c = mid;
        } else {
          c = bg;
        }
        // Signature 3-pixel diagonal foam glint from pill.svg (top-left inner corner)
        if (glint && ((lx === corner - 1 && ly === 3) || (lx === corner - 2 && ly === 4) || (lx === corner - 3 && ly === 5))) {
          c = glint;
        }
        this.put(x0 + lx, y0 + ly, c, alpha);
      }
    }
  }

  // Chunky 3D pixel slab matching src/name.ts slab() button (used for SWAP ROLES! banner)
  drawSlab(x0, y0, w, h, {
    light = C_RED_HI,
    face = C_RED,
    shade = C_RED_SHADE,
    side = C_RED_SIDE,
    low = C_RED_LOW,
    outline = C_DARK_INK,
    press = 3,
    corner = 5,
    alpha = 255,
  } = {}) {
    x0 = Math.round(x0); y0 = Math.round(y0);
    w = Math.round(w); h = Math.round(h);
    const totalH = h + press;
    const into = (lx, ly, hh) => {
      const ex = Math.min(lx, w - 1 - lx);
      const ey = Math.min(ly, hh - 1 - ly);
      return ex < corner && ey < corner
        ? Math.floor(corner - Math.hypot(corner - ex, corner - ey) + 0.35)
        : Math.min(ex, ey);
    };
    const sh = (120 << 24) | (0x24 << 16) | (0x10 << 8) | 0x08;
    for (let ly = 0; ly < totalH; ly++) {
      for (let lx = 0; lx < w; lx++) {
        if (into(lx, ly, totalH) >= 0) this.put(x0 + lx, y0 + ly + 2, sh, alpha);
      }
    }
    // Extruded bottom socket
    for (let ly = 0; ly < totalH; ly++) {
      for (let lx = 0; lx < w; lx++) {
        const k = into(lx, ly, totalH);
        if (k < 0) continue;
        const c = k < 2 ? outline : ly > totalH - 4 ? low : side;
        this.put(x0 + lx, y0 + ly, c, alpha);
      }
    }
    // Raised face
    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        const k = into(lx, ly, h);
        if (k < 0) continue;
        const c = k < 2 ? outline
          : k === 2 ? (ly < h / 2 ? light : shade)
          : ly > h - 5 ? shade : face;
        this.put(x0 + lx, y0 + ly, c, alpha);
      }
    }
  }

  // Draw crisp Nibblet Line bitmap text with game's exact --line pixel outline + extra bottom shadow
  drawText(text, x, y, {
    color = C_FOAM,
    hiColor = 0,
    lowColor = 0,
    outline = C_INK,
    scale = 1,
    align = 'center',
    alpha = 255,
    outlineWidth = 1,
  } = {}) {
    const totalW = measurePixelText(text, scale);
    let sx = Math.round(align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x);
    const sy = Math.round(y);
    const glyphs = [...text].map(ch => fontData.glyphs[ch] ?? fontData.glyphs[' ']);
    const ow = outlineWidth;

    // Pass 1: pixel outline + extra bottom weight (exact hud.css --line shadow)
    if (outline) {
      let cx = sx;
      for (const g of glyphs) {
        const rows = g.rows;
        for (let r = 0; r < rows.length; r++) {
          const row = rows[r];
          for (let c = 0; c < row.length; c++) {
            if (row[c] !== '#') continue;
            for (let sy2 = 0; sy2 < scale; sy2++) {
              for (let sx2 = 0; sx2 < scale; sx2++) {
                const px = cx + c * scale + sx2;
                const py = sy + r * scale + sy2;
                for (let oy = -ow; oy <= ow + 1; oy++) {
                  for (let ox = -ow; ox <= ow; ox++) {
                    if (Math.abs(ox) === ow && oy === ow + 1 && ow > 1) continue;
                    this.put(px + ox, py + oy, outline, alpha);
                  }
                }
              }
            }
          }
        }
        cx += (g.advance + 1) * scale;
      }
    }

    // Pass 2: crisp glyph pixels (with optional top-edge glint & bottom shade)
    let cx = sx;
    for (const g of glyphs) {
      const rows = g.rows;
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] !== '#') continue;
          const topEdge = r === 0 || rows[r - 1][c] !== '#';
          const botEdge = r === rows.length - 1 || rows[r + 1][c] !== '#';
          const col = (hiColor && topEdge) ? hiColor : (lowColor && botEdge) ? lowColor : color;
          for (let sy2 = 0; sy2 < scale; sy2++) {
            for (let sx2 = 0; sx2 < scale; sx2++) {
              const px = cx + c * scale + sx2;
              const py = sy + r * scale + sy2;
              // For 2x scale, restrict top glint strictly to very top pixel row of the stroke
              const finalCol = scale >= 2 && hiColor && topEdge && sy2 > 0 ? color
                : scale >= 2 && lowColor && botEdge && sy2 < scale - 1 ? color : col;
              this.put(px, py, finalCol, alpha);
            }
          }
        }
      }
      cx += (g.advance + 1) * scale;
    }
  }

  // Blit a pre-extracted game pixel sprite (controller or rumble waves) at integer coordinates
  blitSprite(sprite, x, y, alpha = 255) {
    const ox = Math.round(x), oy = Math.round(y);
    const { w, h, px } = sprite;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const c = px[j * w + i];
        if (c) this.put(ox + i, oy + j, c, alpha);
      }
    }
  }

  // Draw a crisp circular pixel-art character portrait medallion (exact src/modes.ts style!)
  // Uses the game's REAL orangeFish + Goggle or drawLarge + drawLargeEyes!
  drawPortrait(cx, cy, isFish, facing, rimColor, t, rumble, dusk = false, alpha = 255) {
    cx = Math.round(cx); cy = Math.round(cy);
    const R = 14; // 29x29 medallion — crisp, roomy, iconic!
    const S = this.portSize;
    const half = S >> 1;
    const pbuf = this.portBuf;
    pbuf.fill(0);

    const putP = (x, y, c) => {
      const ix = Math.round(half + x), iy = Math.round(half + y);
      if (c && ix >= 0 && iy >= 0 && ix < S && iy < S) pbuf[iy * S + ix] = c;
    };

    if (isFish) {
      const heading = facing > 0 ? -0.18 : Math.PI + 0.18;
      const beat = t * 5.2;
      const g = this.fishEye;
      g.x = facing * 0.85;
      g.y = Math.sin(t * 2.5) * 0.2;
      g.pupil = rumble > 0.25 ? 0.35 : 0.85;
      g.wide = clamp(rumble);
      g.lid = rumble > 0.2 ? 0 : 0.12;
      g.joy = 0;
      g.dizzy = 0;
      // Offset slightly so the plump balloon fish centers nicely with both big googly eyes clear
      const fx = facing > 0 ? -2 : 2;
      const fy = 1;
      drawAbove(PORTRAIT_FISH, heading, beat, 0, (x, y, c) => putP(x + fx, y + fy, c), 0, 0.35);
      g.on(PORTRAIT_FISH, heading, beat, 0, 0.35, (x, y, c) => putP(x + fx, y + fy, c));
    } else {
      // Real hammerhead shark (drawn with drawLarge + drawLargeEyes from src/shark-large.ts!)
      // Framed slightly smaller & centered so both iconic wide yellow stalk eyes & body read clearly!
      const heading = facing > 0 ? -0.06 : Math.PI + 0.06;
      const size = 0.41;
      const beat = t * 4.2;
      const sx = facing > 0 ? -2 : 2;
      const sy = 0;
      const body = { x: 0, y: 0, h: heading, size, by: 0, deep: 0 };
      drawLarge((x, y, c) => putP(x + sx, y + sy, c), body, beat, Math.sin(t * 2) * 0.14);
      drawLargeEyes((x, y, c) => putP(x + sx, y + sy, c), body, facing * 0.72, 0.05, 0, 0.75 + rumble * 0.5, 0);
    }

    // Lighter water ramp behind the dark hammerhead so its silhouette pops crisply inside the porthole
    const sea = dusk
      ? (isFish ? PORT_DUSK : ['#ffad8a', '#d86d94', '#854e94', '#483476'].map(ink))
      : (isFish ? PORT_DAY : ['#8bf0d4', '#4bc9c6', '#2aa0b8', '#1d6c94'].map(ink));
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy);
        if (d > R + 0.35) continue;
        if (d > R - 0.85) {
          this.put(cx + dx, cy + dy, C_INK, alpha);
          continue;
        }
        if (d > R - 1.9) {
          this.put(cx + dx, cy + dy, rimColor, alpha);
          continue;
        }
        if (d > R - 2.8) {
          this.put(cx + dx, cy + dy, C_INK, alpha);
          continue;
        }
        const ix = half + dx, iy = half + dy;
        const sp = (ix >= 0 && iy >= 0 && ix < S && iy < S) ? pbuf[iy * S + ix] : 0;
        if (sp) {
          this.put(cx + dx, cy + dy, sp, alpha);
        } else {
          // 1px dark outline around the portrait animal for crisp separation from the sea backdrop
          const near =
            (ix > 0 && pbuf[iy * S + ix - 1]) ||
            (ix + 1 < S && pbuf[iy * S + ix + 1]) ||
            (iy > 0 && pbuf[(iy - 1) * S + ix]) ||
            (iy + 1 < S && pbuf[(iy + 1) * S + ix]);
          if (near) {
            this.put(cx + dx, cy + dy, C_INK, alpha);
          } else {
            const wave = Math.round(Math.sin((dx + 14) * 0.28 + t * 2.4) * 1.2);
            const band = clamp(Math.floor((dy + R + wave) / 6.8), 0, 3);
            this.put(cx + dx, cy + dy, sea[band], alpha);
          }
        }
      }
    }
  }

  // Small crisp pixel chevron connecting controller -> portrait
  drawLinkArrow(cx, cy, dir, color, alpha = 255) {
    cx = Math.round(cx); cy = Math.round(cy);
    const rows = dir > 0
      ? ['#..', '##.', '###', '##.', '#..']
      : ['..#', '.##', '###', '.##', '..#'];
    const on = (x, y) => rows[y]?.[x] === '#';
    for (let y = -1; y <= 5; y++) {
      for (let x = -1; x <= 3; x++) {
        if (on(x, y)) this.put(cx + x - 1, cy + y - 2, color, alpha);
        else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) {
          this.put(cx + x - 1, cy + y - 2, C_INK, alpha);
        }
      }
    }
  }

  // Crisp pixel-art double swap arrow (⇄) for Clip 3
  drawSwapArrows(cx, cy, color, alpha = 255) {
    cx = Math.round(cx); cy = Math.round(cy);
    const rows = [
      '.......#...',
      '.......##..',
      '..########.',
      '..########.',
      '.......##..',
      '.......#...',
      '...#.......',
      '..##.......',
      '.########..',
      '.########..',
      '..##.......',
      '...#.......',
    ];
    const on = (x, y) => rows[y]?.[x] === '#';
    for (let y = -1; y <= rows.length; y++) {
      for (let x = -1; x <= 11; x++) {
        const px = cx + x - 5, py = cy + y - 6;
        if (on(x, y)) this.put(px, py, color, alpha);
        else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) {
          this.put(px, py, C_INK, alpha);
        }
      }
    }
  }

  // Crisp in-world floating pixel-art P1 / P2 player marker above the animals
  drawWorldTag(logicalX, logicalY, playerNum, alpha = 1) {
    if (alpha <= 0.02) return;
    const a = Math.round(clamp(alpha) * 255);
    const hx = Math.round(clamp(logicalX / 2, 22, HUD_W - 22));
    const hy = Math.round(clamp(logicalY / 2, 115, HUD_H - 18));
    const isP1 = playerNum === 1;
    const col = isP1 ? C_P1 : C_P2;
    const hi = isP1 ? C_P1_HI : C_P2_HI;
    const low = isP1 ? C_P1_LOW : C_P2_LOW;
    const label = isP1 ? 'P1' : 'P2';

    // Crisp pixel-art downward pointer arrow (9x5 px)
    const tri = [
      '#########',
      '.#######.',
      '..#####..',
      '...###...',
      '....#....',
    ];
    const on = (x, y) => tri[y]?.[x] === '#';
    const ax = hx - 4, ay = hy - 4;
    for (let y = -1; y <= 5; y++) {
      for (let x = -1; x <= 9; x++) {
        if (on(x, y)) this.put(ax + x, ay + y, y === 0 ? hi : y >= 3 ? low : col, a);
        else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1) || on(x, y - 2)) {
          this.put(ax + x, ay + y, C_INK, a);
        }
      }
    }

    // Crisp 2x Nibblet Line tag directly above pointer (exact game round.css .tag aesthetic!)
    this.drawText(label, hx, hy - 24, {
      color: col,
      hiColor: hi,
      lowColor: low,
      outline: C_INK,
      scale: 2,
      align: 'center',
      alpha: a,
      outlineWidth: 2,
    });
  }

  // Subtle recessed porthole socket shown inside the pill while portraits arc mid-swap
  drawPortraitSocket(cx, cy, rimColor) {
    cx = Math.round(cx); cy = Math.round(cy);
    const R = 13;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy);
        if (d > R) continue;
        if (d > R - 1.1) this.put(cx + dx, cy + dy, C_INK, 220);
        else if (d > R - 2.1 && ((dx + dy) & 2) === 0) this.put(cx + dx, cy + dy, rimColor, 175);
        else this.put(cx + dx, cy + dy, C_PILL_DEEP, 210);
      }
    }
  }

  // Tiny pixel bubble trail behind flying medallions during role swap
  drawTinyBubble(cx, cy, r = 2) {
    cx = Math.round(cx); cy = Math.round(cy);
    for (let dy = -r - 1; dy <= r + 1; dy++) {
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const d = Math.hypot(dx, dy);
        if (d > r + 0.9) continue;
        if (d > r) this.put(cx + dx, cy + dy, C_INK);
        else if (dx === -1 && dy === -1) this.put(cx + dx, cy + dy, C_FOAM);
        else this.put(cx + dx, cy + dy, C_GLINT);
      }
    }
  }

  // Draw the entire native pixel-art top co-op bar
  drawTopBar(t, clipIndex, localT, fishRumble, hunterRumble) {
    const swapped = clipIndex === 3;
    const p1IsFish = !swapped;
    const p1Rumble = p1IsFish ? fishRumble : hunterRumble;
    const p2Rumble = p1IsFish ? hunterRumble : fishRumble;

    // Snappy whole-pixel slide-in at the very start of gameplay
    const entry = pop(t * 1.7);
    const dropY = Math.round((1 - entry) * -58);

    const cardY = 15 + dropY;
    const cardW = 109;
    const cardH = 36;
    const p1X = 6;
    const p2X = HUD_W - 6 - cardW; // 155 -> 40px clean center lane (115..155)

    // Whole-pixel vibration when a player acts/gets hit (just like lobby.css lobby-quake!)
    const j1x = p1Rumble > 0.08 ? Math.round(Math.sin(t * 78) * 2 * p1Rumble) : 0;
    const j1y = p1Rumble > 0.08 ? Math.round(Math.cos(t * 91) * 1.4 * p1Rumble) : 0;
    const j2x = p2Rumble > 0.08 ? Math.round(Math.sin(t * 78 + 2.1) * 2 * p2Rumble) : 0;
    const j2y = p2Rumble > 0.08 ? Math.round(Math.cos(t * 91 + 1.7) * 1.4 * p2Rumble) : 0;

    // 1. P1 Pill (left) — authentic pixel-art pill-on.svg in lime #c8f060
    this.drawPill(p1X + j1x, cardY + j1y, cardW, cardH, { rim: C_P1, corner: 6 });
    // 2. P2 Pill (right) — authentic pixel-art pill-on.svg in pink #f3a3e0
    this.drawPill(p2X + j2x, cardY + j2y, cardW, cardH, { rim: C_P2, corner: 6 });

    // 3. Real pixel-art controllers inside each pill (exact src/devices.ts sprites!)
    const pad1X = p1X + j1x + 8;
    const pad1Y = cardY + j1y + 4;
    this.blitSprite(PAD_P1, pad1X, pad1Y);
    if (p1Rumble > 0.14) {
      this.blitSprite(RUMBLE_WAVES, pad1X - 8, pad1Y, Math.round(clamp(p1Rumble) * 255));
    }

    const pad2X = p2X + j2x + cardW - 8 - PAD_P2.w;
    const pad2Y = cardY + j2y + 4;
    this.blitSprite(PAD_P2, pad2X, pad2Y);
    if (p2Rumble > 0.14) {
      this.blitSprite(RUMBLE_WAVES, pad2X - 8, pad2Y, Math.round(clamp(p2Rumble) * 255));
    }

    // Small crisp arrows centered cleanly between each controller and its live animal portrait
    if (p1Rumble <= 0.14) this.drawLinkArrow(p1X + j1x + 61, cardY + j1y + 18, 1, C_P1);
    if (p2Rumble <= 0.14) this.drawLinkArrow(p2X + j2x + cardW - 61, cardY + j2y + 18, -1, C_P2);

    // 4. Center 2P / Swap emblem (x = 135)
    const centerY = cardY + 18;
    const swapping = swapped && localT < 1.15;
    const badgeW = 30, badgeH = 22;
    if (swapping) {
      const pulse = Math.round(Math.sin(localT * 18) * 1);
      this.drawPill(135 - badgeW / 2, centerY - badgeH / 2 + pulse, badgeW, badgeH, {
        rim: C_GOLD_HI,
        bg: C_RED,
        bgMid: C_RED_SHADE,
        bgLow: C_RED_SIDE,
        glint: C_RED_HI,
        corner: 5,
      });
      this.drawSwapArrows(135, centerY + pulse, C_FOAM);
    } else {
      this.drawPill(135 - badgeW / 2, centerY - badgeH / 2, badgeW, badgeH, {
        rim: C_KEY,
        bg: C_PILL_DEEP,
        bgMid: C_PILL_DEEP,
        bgLow: C_INK,
        glint: C_GLINT,
        corner: 5,
      });
      this.drawText('2P', 135, centerY - 5, {
        color: C_GOLD_HI,
        hiColor: C_FOAM,
        lowColor: C_GOLD_LOW,
        outline: C_INK,
        scale: 1,
      });
    }

    // 5. Real live animated pixel-art animal portraits (arc & physically swap seats at start of Clip 3!)
    const p1SlotX = p1X + j1x + 86, p1SlotY = cardY + j1y + 18;
    const p2SlotX = p2X + j2x + 23, p2SlotY = cardY + j2y + 18;
    const swapU = swapped ? ease(localT / 0.34) : 0;

    if (swapped && swapU < 1) {
      // Show recessed sockets inside both pills while portraits fly across!
      this.drawPortraitSocket(p1SlotX, p1SlotY, C_P1);
      this.drawPortraitSocket(p2SlotX, p2SlotY, C_P2);
      const arc = Math.sin(swapU * Math.PI);
      const fishX = p1SlotX + (p2SlotX - p1SlotX) * swapU;
      const fishY = p1SlotY - arc * 10;
      const sharkX = p2SlotX + (p1SlotX - p2SlotX) * swapU;
      const sharkY = p2SlotY + arc * 10;
      // Trailing pixel bubble puffs behind each flying portrait!
      for (const lag of [0.10, 0.20]) {
        const u0 = clamp(swapU - lag);
        if (u0 > 0.02) {
          const a0 = Math.sin(u0 * Math.PI);
          this.drawTinyBubble(p1SlotX + (p2SlotX - p1SlotX) * u0, p1SlotY - a0 * 10, lag < 0.15 ? 2 : 1);
          this.drawTinyBubble(p2SlotX + (p1SlotX - p2SlotX) * u0, p2SlotY + a0 * 10, lag < 0.15 ? 2 : 1);
        }
      }
      const fishRim = swapU < 0.5 ? C_P1 : C_P2;
      const sharkRim = swapU < 0.5 ? C_P2 : C_P1;
      this.drawPortrait(sharkX, sharkY, false, swapU < 0.5 ? -1 : 1, sharkRim, t, hunterRumble, true);
      this.drawPortrait(fishX, fishY, true, swapU < 0.5 ? 1 : -1, fishRim, t, fishRumble, true);
    } else {
      this.drawPortrait(p1SlotX, p1SlotY, p1IsFish, 1, C_P1, t, p1Rumble, swapped);
      this.drawPortrait(p2SlotX, p2SlotY, !p1IsFish, -1, C_P2, t, p2Rumble, swapped);
    }

    // 6. P1 & P2 Nibblet Line corner badges perched on the pill shoulder (exact src/lobby.css .who layout!)
    this.drawText('P1', p1X + j1x + 12, cardY + j1y - 6, {
      color: C_P1,
      hiColor: C_P1_HI,
      lowColor: C_P1_LOW,
      outline: C_DARK_INK,
      scale: 1,
      align: 'left',
    });
    this.drawText('P2', p2X + j2x + cardW - 12, cardY + j2y - 6, {
      color: C_P2,
      hiColor: C_P2_HI,
      lowColor: C_P2_LOW,
      outline: C_DARK_INK,
      scale: 1,
      align: 'right',
    });

    // 7. Opening crisp pixel-art "2-PLAYER CO-OP" ribbon (t = 0.08..2.25s, then tucks cleanly away)
    if (t < 2.25) {
      const show = clamp(pop((t - 0.08) * 1.4)) * (1 - ease((t - 1.85) / 0.36));
      if (show > 0.05) {
        const slide = Math.round((1 - show) * -14);
        const bw = 128, bh = 18;
        const bx = Math.round(135 - bw / 2);
        const by = 56 + dropY + slide;
        const a = Math.round(clamp(show * 1.3) * 255);
        this.drawPill(bx, by, bw, bh, {
          rim: C_KEY,
          bg: C_PILL_BG,
          bgLow: C_PILL_LOW,
          glint: C_GLINT,
          corner: 4,
          alpha: a,
        });
        this.drawText('2-PLAYER CO-OP', 135, by + 4, {
          color: C_GOLD_HI,
          hiColor: C_FOAM,
          lowColor: C_GOLD,
          outline: C_INK,
          scale: 1,
          alpha: a,
        });
      }
    }

    // 8. Punchy coral-red pixel slab "SWAP ROLES!" right when Clip 3 starts (exact src/name.ts slab() palette!)
    if (swapped && localT < 1.12) {
      const show = clamp(pop(localT * 1.5)) * (1 - ease((localT - 0.80) / 0.30));
      if (show > 0.05) {
        const slide = Math.round((1 - show) * -12);
        const bw = 116, bh = 19;
        const bx = Math.round(135 - bw / 2);
        const by = 57 + slide;
        const a = Math.round(clamp(show * 1.35) * 255);
        this.drawSlab(bx, by, bw, bh, { alpha: a, press: 3, corner: 4 });
        this.drawText('SWAP ROLES!', 135, by + 5, {
          color: C_FOAM,
          lowColor: C_GOLD_HI,
          outline: C_DARK_INK,
          scale: 1,
          alpha: a,
        });
      }
    }
  }

  // Blit the entire crisp 270x480 pixel HUD onto the 540x960 logical canvas (exact 2x logical / 4x physical integer pixels!)
  commit(g) {
    this.ctx.putImageData(this.img, 0, 0);
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(this.canvas, 0, 0, 540, 960);
    g.imageSmoothingEnabled = true;
    g.restore();
  }
}
