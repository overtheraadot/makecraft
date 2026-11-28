// Pixel-grid font glyphs, taken from Monocraft (IdreesInc/Monocraft,
// src/characters.json) — 5x7 0/1 pixel maps, the same grid the font
// is built from. Only the glyphs the HUD needs are vendored here:
// digits, A-Z, and : % / . - space. Original code: a tiny canvas
// renderer that draws these grids with a hard offset shadow,
// Minecraft-style. No font file, no CDN.

export const GLYPH_W = 5;
export const GLYPH_H = 7;
export const GLYPH_ADVANCE = 6; // 5 px glyph + 1 px gap

export const GLYPHS = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '11111'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10001', '11111'],
  '3': ['01110', '10001', '00001', '00110', '00001', '10001', '01110'],
  '4': ['00011', '00101', '01001', '10001', '11111', '00001', '00001'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '10001', '00001', '00010', '00100', '00100', '00100'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['00000', '00000', '00100', '00000', '00000', '00000', '00100'],
  '%': ['10001', '10010', '00010', '00100', '01000', '01001', '10001'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00000', '00100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  'A': ['01110', '10001', '11111', '10001', '10001', '10001', '10001'],
  'B': ['11110', '10001', '11110', '10001', '10001', '10001', '11110'],
  'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  'E': ['11111', '10000', '11100', '10000', '10000', '10000', '11111'],
  'F': ['11111', '10000', '11100', '10000', '10000', '10000', '10000'],
  'G': ['01111', '10000', '10011', '10001', '10001', '10001', '01110'],
  'H': ['10001', '10001', '11111', '10001', '10001', '10001', '10001'],
  'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  'J': ['00001', '00001', '00001', '00001', '00001', '10001', '01110'],
  'K': ['10001', '10010', '11100', '10010', '10001', '10001', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '11110', '10000', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10001', '10010', '01101'],
  'R': ['11110', '10001', '11110', '10001', '10001', '10001', '10001'],
  'S': ['01111', '10000', '01110', '00001', '00001', '10001', '01110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '01010', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10001', '10101', '11011', '10001'],
  'X': ['10001', '01010', '00100', '01010', '10001', '10001', '10001'],
  'Y': ['10001', '01010', '00100', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};

// Width of a string at a given pixel scale (no trailing gap).
export function textWidth(text, scale) {
  if (!text) return 0;
  return (text.length * GLYPH_ADVANCE - 1) * scale;
}

// Draw text on a 2D canvas context. (x, y) is the top-left of the first
// glyph. Pass a shadow color to draw the classic hard offset shadow
// (Minecraft draws text with a 1px dark copy underneath).
export function drawPixelText(ctx, text, x, y, scale, color, shadowColor) {
  let cx = x;
  for (const ch of text) {
    const glyph = GLYPHS[ch];
    if (glyph) {
      for (let r = 0; r < GLYPH_H; r++) {
        const row = glyph[r];
        for (let c = 0; c < GLYPH_W; c++) {
          if (row[c] === '1') {
            if (shadowColor) ctx.fillStyle = shadowColor;
            else ctx.fillStyle = color;
            ctx.fillRect(cx + c * scale + (shadowColor ? scale : 0), y + r * scale + (shadowColor ? scale : 0), scale, scale);
            if (shadowColor) {
              ctx.fillStyle = color;
              ctx.fillRect(cx + c * scale, y + r * scale, scale, scale);
            }
          }
        }
      }
    }
    cx += GLYPH_ADVANCE * scale;
  }
}

// Render text into a fresh canvas sized exactly to the string, at the
// given scale. Returns the canvas (draw it once per value change).
export function renderPixelText(text, scale, color, shadowColor) {
  const w = Math.max(1, textWidth(text, scale) + (shadowColor ? scale : 0));
  const h = GLYPH_H * scale + (shadowColor ? scale : 0);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawPixelText(ctx, text, 0, 0, scale, color, shadowColor);
  return canvas;
}

