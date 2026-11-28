// Block kinds for the BLOOM prototype. Each block maps to 16x16 atlas tiles
// (top / bottom / side). Glow blocks render unlit so blooms read as light.

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const LOG = 4;
export const LEAVES = 5;
export const SAND = 6;
export const WATER = 7;
export const PLANKS = 8;
export const FLOWER_RED = 9;
export const FLOWER_YELLOW = 10;
export const BLOOM = 11;
export const EMBER = 12;
export const TIDE = 13;
export const SUN = 14;
export const HOLLOW = 15;
export const CRYSTAL = 16;
export const CLOUD = 17;

// Atlas tile indices (see atlas.js). Tiles are laid out 8 per row.
export const T = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  LOG_SIDE: 4,
  LOG_TOP: 5,
  LEAVES: 6,
  SAND: 7,
  WATER: 8,
  PLANKS: 9,
  BLOOM: 10,
  EMBER: 11,
  TIDE: 12,
  SUN: 13,
  HOLLOW: 14,
  CRYSTAL: 15,
  FLOWER_RED: 16,
  FLOWER_YELLOW: 17,
  CLOUD: 18,
};

export const BLOCKS = {
  [AIR]: { name: 'Air', solid: false },
  [GRASS]: { name: 'Grass', solid: true, tiles: [T.GRASS_TOP, T.DIRT, T.GRASS_SIDE] },
  [DIRT]: { name: 'Dirt', solid: true, tiles: [T.DIRT, T.DIRT, T.DIRT] },
  [STONE]: { name: 'Stone', solid: true, tiles: [T.STONE, T.STONE, T.STONE] },
  [LOG]: { name: 'Wood', solid: true, tiles: [T.LOG_TOP, T.LOG_TOP, T.LOG_SIDE] },
  [LEAVES]: { name: 'Leaves', solid: true, tiles: [T.LEAVES, T.LEAVES, T.LEAVES] },
  [SAND]: { name: 'Sand', solid: true, tiles: [T.SAND, T.SAND, T.SAND] },
  [WATER]: { name: 'Water', solid: false, water: true, tiles: [T.WATER, T.WATER, T.WATER] },
  [PLANKS]: { name: 'Planks', solid: true, tiles: [T.PLANKS, T.PLANKS, T.PLANKS] },
  [FLOWER_RED]: { name: 'Poppy', solid: false, cross: true, tiles: [T.FLOWER_RED, T.FLOWER_RED, T.FLOWER_RED] },
  [FLOWER_YELLOW]: { name: 'Dandelion', solid: false, cross: true, tiles: [T.FLOWER_YELLOW, T.FLOWER_YELLOW, T.FLOWER_YELLOW] },
  [BLOOM]: { name: 'Bloom', solid: true, glow: true, tiles: [T.BLOOM, T.BLOOM, T.BLOOM] },
  [EMBER]: { name: 'Ember bloom', solid: true, glow: true, tiles: [T.EMBER, T.EMBER, T.EMBER] },
  [TIDE]: { name: 'Tide bloom', solid: true, glow: true, tiles: [T.TIDE, T.TIDE, T.TIDE] },
  [SUN]: { name: 'Sun bloom', solid: true, glow: true, tiles: [T.SUN, T.SUN, T.SUN] },
  [HOLLOW]: { name: 'Hollow', solid: true, glow: true, tiles: [T.HOLLOW, T.HOLLOW, T.HOLLOW] },
  [CRYSTAL]: { name: 'Sunstone', solid: true, glow: true, tiles: [T.CRYSTAL, T.CRYSTAL, T.CRYSTAL] },
  [CLOUD]: { name: 'Cloud', solid: true, cloud: true, tiles: [T.CLOUD, T.CLOUD, T.CLOUD] },
};

export const SEEDS = [
  { id: 'ember', name: 'Ember', block: EMBER, grow: 8.0, color: '#ff7a4d' },
  { id: 'tide', name: 'Tide', block: TIDE, grow: 4.5, color: '#5cc8ff' },
  { id: 'sun', name: 'Sun', block: SUN, grow: 10.0, color: '#ffd75e' },
  { id: 'block', name: 'Block', block: BLOOM, grow: 6.0, color: '#8ff5c8' },
];

export const GOAL = 120;
export const HOLLOW_LIMIT = 60;
export const ROUND_SECONDS = 240;

export function isSolid(kind) {
  const def = BLOCKS[kind];
  return Boolean(def && def.solid);
}

export function isOpaque(kind) {
  const def = BLOCKS[kind];
  if (!def || !def.solid) return false;
  return kind !== LEAVES; // leaves have see-through holes, so they don't cull neighbours
}

export function isGlow(kind) {
  const def = BLOCKS[kind];
  return Boolean(def && def.glow);
}

export function isCloud(kind) {
  const def = BLOCKS[kind];
  return Boolean(def && def.cloud);
}

export function isWater(kind) {
  return kind === WATER;
}

export function isBloomBlock(kind) {
  return kind === BLOOM || kind === EMBER || kind === TIDE || kind === SUN;
}
