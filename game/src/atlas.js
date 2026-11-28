// Procedural 16x16 pixel-art texture atlas, drawn on a canvas at boot.
// Technique follows the openworld-blocks approach (per-pixel painters over
// small colour palettes with deterministic jitter), but every painter here
// is written fresh for BLOOM. Tiles are 8 per row; the canvas is 128x48.

import { T } from './blocks.js';
import { mulberry32 } from './noise.js';

export const TILE_PX = 16;
export const ATLAS_COLS = 8;
export const TILE_COUNT = 19;

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const jit = (c, r, amt) => {
  const k = (r() - 0.5) * amt;
  return [c[0] + k, c[1] + k, c[2] + k];
};
const pick = (pal, r) => pal[(r() * pal.length) | 0];

const GRASS = ['#56a03a', '#4c9134', '#62ad45', '#458a2f', '#6cb84e'].map(hex);
const DIRT = ['#7a5232', '#86603b', '#6d4a2c', '#8f6943', '#5f3f25'].map(hex);
const STONE = ['#8a8d91', '#7c7f84', '#94979b', '#6f7277'].map(hex);
const SAND = ['#e3d39b', '#dccb8f', '#ead9a5', '#d4c286'].map(hex);
const LEAF = ['#3d7f2b', '#33702a', '#478e33', '#2b6223', '#529b3b'].map(hex);
const BARK = ['#5b3e22', '#6a4a2a', '#4e351d'].map(hex);
const WATER_D = hex('#2e74c9');
const WATER_L = hex('#5aa7e6');

const painters = {
  [T.GRASS_TOP]: (_x, _y, r) => jit(pick(GRASS, r), r, 14),
  [T.GRASS_SIDE]: (x, y, r) => {
    // Grass drips 3-5 px down the side, then dirt.
    const drip = 3 + ((x * 5 + 1) % 3);
    return y < drip ? jit(pick(GRASS, r), r, 12) : jit(pick(DIRT, r), r, 12);
  },
  [T.DIRT]: (x, y, r) => {
    if ((x * 7 + y * 11) % 23 === 0) return jit(hex('#4a2f1c'), r, 8);
    return jit(pick(DIRT, r), r, 14);
  },
  [T.STONE]: (x, y, r) => {
    const crack = (x * 3 + y * 7) % 13 === 0 && r() < 0.55;
    return crack ? hex('#5e6166') : jit(pick(STONE, r), r, 10);
  },
  [T.LOG_SIDE]: (x, _y, r) => {
    const groove = x % 4 === 0;
    return groove ? jit(hex('#3e2914'), r, 8) : jit(pick(BARK, r), r, 10);
  },
  [T.LOG_TOP]: (x, y, r) => {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d > 7.2) return jit(pick(BARK, r), r, 8);
    return Math.floor(d) % 2 === 0 ? jit(hex('#b88a55'), r, 8) : jit(hex('#9c7244'), r, 8);
  },
  [T.LEAVES]: (_x, _y, r) => {
    if (r() < 0.14) return null; // see-through holes
    return jit(pick(LEAF, r), r, 16);
  },
  [T.SAND]: (_x, _y, r) => jit(pick(SAND, r), r, 10),
  [T.WATER]: (x, y, r) => {
    const wave = Math.sin((x + y * 0.5) * 0.9) > 0.72;
    return wave ? jit(WATER_L, r, 8) : jit(WATER_D, r, 10);
  },
  [T.PLANKS]: (x, y, r) => {
    if (y % 4 === 3) return hex('#6e4d2b');
    const off = (Math.floor(y / 4) % 2 === 0) ? 0 : 8;
    if ((x + off) % 16 === 0) return hex('#7a5631');
    return jit(hex('#b0834f'), r, 12);
  },
  [T.BLOOM]: (x, y, r) => {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d < 3) return jit(hex('#c9ffe2'), r, 8);
    if (d < 5.5) return jit(hex('#5ee8a4'), r, 10);
    return jit(hex('#2f9e68'), r, 12);
  },
  [T.EMBER]: (x, y, r) => {
    if (r() < 0.12) return jit(hex('#ffd75e'), r, 10);
    if (r() < 0.3) return jit(hex('#ff5a2a'), r, 12);
    return jit(hex('#c22e12'), r, 12);
  },
  [T.TIDE]: (x, y, r) => {
    const streak = (x + y) % 5 === 0;
    return streak ? jit(hex('#9fe0ff'), r, 8) : jit(hex('#2f7fd6'), r, 12);
  },
  [T.SUN]: (x, y, r) => {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d < 3.5) return jit(hex('#fff3b0'), r, 8);
    return jit(hex('#f5a623'), r, 12);
  },
  [T.HOLLOW]: (x, y, r) => {
    if (r() < 0.14) return jit(hex('#c65df0'), r, 10);
    if ((x + y) % 7 === 0) return jit(hex('#5a1a7a'), r, 8);
    return jit(hex('#3a1160'), r, 12);
  },
  [T.CRYSTAL]: (x, y, r) => {
    if ((x * 5 + y * 3) % 11 === 0) return [255, 255, 255, 255];
    const band = Math.floor((x + y) / 4) % 2 === 0;
    return band ? jit(hex('#9fe8ff'), r, 8) : jit(hex('#5cc8e8'), r, 10);
  },
  [T.FLOWER_RED]: (x, y, r) => flowerTile(x, y, r, ['#d8333a', '#ef4b48', '#b8262c']),
  [T.FLOWER_YELLOW]: (x, y, r) => flowerTile(x, y, r, ['#f2c624', '#ffd84a', '#d9a915']),
  // Craft renders clouds as flat white blocks (its shader keys pure white
  // as cloud and forces their diffuse near 1). Same idea here: an almost
  // flat white tile, unlit in the mesher.
  [T.CLOUD]: (_x, _y, r) => jit(hex('#ffffff'), r, 5),
};

function flowerTile(x, y, r, pal) {
  const cx = 8;
  const cy = 5;
  const d = Math.hypot(x - cx + 0.5, y - cy + 0.5);
  if (d < 1.2) return hex('#3b2a12');
  if (d < 3.2) return jit(hex(pal[(r() * pal.length) | 0]), r, 10);
  if (x >= 7 && x <= 8 && y > cy + 2) return jit(hex('#3f8a2d'), r, 10);
  if (y === 11 && (x === 9 || x === 10)) return hex('#4c9c36');
  if (y === 12 && (x === 5 || x === 6)) return hex('#4c9c36');
  return null;
}

export function createAtlas() {
  const rows = Math.ceil(TILE_COUNT / ATLAS_COLS);
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE_PX;
  canvas.height = rows * TILE_PX;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(canvas.width, canvas.height);
  for (let t = 0; t < TILE_COUNT; t++) {
    const paint = painters[t];
    if (!paint) continue;
    const r = mulberry32(0xb10c + t * 7919);
    const ox = (t % ATLAS_COLS) * TILE_PX;
    const oy = Math.floor(t / ATLAS_COLS) * TILE_PX;
    for (let y = 0; y < TILE_PX; y++) {
      for (let x = 0; x < TILE_PX; x++) {
        const c = paint(x, y, r);
        const i = ((oy + y) * canvas.width + ox + x) * 4;
        if (!c) {
          img.data[i + 3] = 0;
          continue;
        }
        img.data[i] = Math.max(0, Math.min(255, c[0]));
        img.data[i + 1] = Math.max(0, Math.min(255, c[1]));
        img.data[i + 2] = Math.max(0, Math.min(255, c[2]));
        img.data[i + 3] = c.length === 4 ? c[3] : 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.encoding = THREE.sRGBEncoding;
  return { canvas, texture };
}

// UV rect for a tile. CanvasTexture flipY is on, so v is measured from the top row.
// Inset on ALL four edges (Craft does the same: a = 1/2048, b = s - 1/2048):
// the old code added the inset OUTWARD on v (v1 = 1 - row/rows + e,
// v0 = 1 - (row+1)/rows - e), so every top face sampled 0.6 texels into the
// tile row below — for the grass top (row 0) that row starts with the WATER
// tile, which drew thin blue lines along one edge of every grass block.
export function tileUV(tile) {
  const col = tile % ATLAS_COLS;
  const row = Math.floor(tile / ATLAS_COLS);
  const rows = Math.ceil(TILE_COUNT / ATLAS_COLS);
  const e = 0.6 / (ATLAS_COLS * TILE_PX); // half-pixel inset, stops edge bleeding
  const u0 = col / ATLAS_COLS + e;
  const u1 = (col + 1) / ATLAS_COLS - e;
  const v1 = 1 - row / rows - e;
  const v0 = 1 - (row + 1) / rows + e;
  return [u0, v0, u1, v1];
}
