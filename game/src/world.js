// The island: a 64x64 voxel volume. Simplex fBm gives real hills, a sea level
// gives beaches and water, and seeded hash placement gives oak-style trees,
// flowers, and stone spires crowned with sunstone. The rim starts hollow.

import {
  AIR, GRASS, DIRT, STONE, LOG, LEAVES, SAND, WATER, FLOWER_RED,
  FLOWER_YELLOW, HOLLOW, CRYSTAL, CLOUD,
} from './blocks.js';
import { Simplex2D, mulberry32, hash2 } from './noise.js';

export const SX = 64;
export const SZ = 64;
export const SY = 26;
export const CHUNK = 16;
export const SEA = 5;

const CENTER_X = SX / 2;
const CENTER_Z = SZ / 2;

export class World {
  constructor(seed = 1) {
    this.seed = seed;
    this.data = new Uint8Array(SX * SY * SZ);
    this.colState = new Uint8Array(SX * SZ); // 0 wild, 1 hollow, 2 bloom
    this.hollowCols = [];
    this.totalCols = 0;
    this.crystals = [];
    this.heights = new Int16Array(SX * SZ);
    // Per-chunk 256-entry height cache (arnis ChunkGroundCache): one
    // ground-Y per cell of each 16x16 chunk, filled after Pass B. Every
    // later pass reads heights through heightAt, which reads this cache.
    this.chunkHeights = new Int16Array(CHUNK * CHUNK * (SX / CHUNK) * (SZ / CHUNK));
    // Per-column surface tint (arnis patch-scale materials): one value
    // per column, driven by salted low-frequency noise in Pass C. The
    // mesher reads it for GRASS/STONE/SAND/DIRT top faces.
    this.topTint = new Float32Array(SX * SZ);
    this.generate(seed);
  }

  index(x, y, z) {
    return (y * SZ + z) * SX + x;
  }

  inside(x, y, z) {
    return x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.data[this.index(x, y, z)];
  }

  set(x, y, z, kind) {
    if (!this.inside(x, y, z)) return;
    this.data[this.index(x, y, z)] = kind;
  }

  solidAt(x, y, z) {
    const b = this.get(x, y, z);
    return b !== AIR && b !== WATER && b !== FLOWER_RED && b !== FLOWER_YELLOW;
  }

  colKey(x, z) {
    return z * SX + x;
  }

  topY(x, z) {
    for (let y = SY - 1; y >= 0; y--) {
      const b = this.get(x, y, z);
      if (b !== AIR && b !== WATER && b !== CLOUD) return y;
    }
    return -1;
  }

  heightAt(x, z) {
    if (x < 0 || x >= SX || z < 0 || z >= SZ) return 0;
    // Read through the per-chunk 256-entry height cache (arnis
    // ChunkGroundCache): one contiguous array per 16x16 chunk.
    const cx = x >> 4;
    const cz = z >> 4;
    return this.chunkHeights[((cz * (SX / CHUNK) + cx) << 8) + ((z & 15) << 4) + (x & 15)];
  }

  state(x, z) {
    if (x < 0 || x >= SX || z < 0 || z >= SZ) return -1;
    return this.colState[this.colKey(x, z)];
  }

  setState(x, z, value) {
    if (x < 0 || x >= SX || z < 0 || z >= SZ) return;
    this.colState[this.colKey(x, z)] = value;
  }

  generate(seed) {
    const rng = mulberry32(seed);
    const simplex = new Simplex2D(seed);
    this.data.fill(AIR);
    this.colState.fill(0);
    this.hollowCols.length = 0;
    this.crystals.length = 0;
    this.totalCols = 0;

    // Pass A — float heightfield, layered like openworld-blocks: a broad
    // continent swell (rolling), mid hills, fine detail. The broad layer
    // dominates so the land rolls instead of stepping into flat plateaus.
    const floatH = new Float32Array(SX * SZ);
    for (let x = 0; x < SX; x++) {
      for (let z = 0; z < SZ; z++) {
        const continent = simplex.fbm(x * 0.018 + 11, z * 0.018 + 5, 2);
        const hills = simplex.fbm(x * 0.05 + 31, z * 0.05 + 17, 3);
        const detail = simplex.fbm(x * 0.15 + 7, z * 0.15 + 3, 2);
        floatH[z * SX + x] = 8 + continent * 4.5 + hills * 3 + detail * 0.8;
      }
    }
    // One 3x3 blur pass rounds the hill profiles before they are rounded
    // to integers — no more sheer flat-topped steps.
    {
      const src = Float32Array.from(floatH);
      for (let x = 0; x < SX; x++) {
        for (let z = 0; z < SZ; z++) {
          let sum = 0;
          let n = 0;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              const nz = z + dz;
              if (nx < 0 || nz < 0 || nx >= SX || nz >= SZ) continue;
              sum += src[nz * SX + nx];
              n++;
            }
          }
          floatH[z * SX + x] = sum / n;
        }
      }
    }

    // Pass B — integer heights with a curving, smoothstep shoreline.
    // The falloff scales the height above sea level, so the coast stays
    // a beach and the inland hills keep their roll.
    for (let x = 0; x < SX; x++) {
      for (let z = 0; z < SZ; z++) {
        const dx = x - CENTER_X + 0.5;
        const dz = z - CENTER_Z + 0.5;
        const dist = Math.hypot(dx, dz);
        const coast = 27 + simplex.fbm(x * 0.05, z * 0.05, 3) * 5.5;
        if (dist > coast + 2) {
          this.heights[this.colKey(x, z)] = 0;
          continue; // open sea
        }
        const t = Math.max(0, Math.min(1, (coast - dist) / 6));
        const fall = t * t * (3 - 2 * t); // smoothstep — rounded shore, no shelf
        let height = Math.round(SEA + (floatH[z * SX + x] - SEA) * fall);
        height = Math.max(1, Math.min(SY - 8, height));
        this.heights[this.colKey(x, z)] = height;
        this.totalCols++;
      }
    }

    // Fill the per-chunk height cache from the finished integer heights.
    for (let cz = 0; cz < SZ / CHUNK; cz++) {
      for (let cx = 0; cx < SX / CHUNK; cx++) {
        const base = (cz * (SX / CHUNK) + cx) * 256;
        for (let lz = 0; lz < CHUNK; lz++) {
          for (let lx = 0; lx < CHUNK; lx++) {
            this.chunkHeights[base + lz * CHUNK + lx] =
              this.heights[this.colKey(cx * CHUNK + lx, cz * CHUNK + lz)];
          }
        }
      }
    }

    // Pass C — fill voxels. Surface materials follow arnis's patch-scale
    // salted noise: every material choice reads its OWN low-frequency
    // noise field (one salt constant per purpose), so dirt, rock, flower
    // and tint patches form regions tens of blocks across instead of
    // per-block speckle. Rock is a 6-step ramp by local relief (fresh
    // break light at the top, weathered dark at the bottom), stored per
    // column in topTint for the mesher.
    for (let x = 0; x < SX; x++) {
      for (let z = 0; z < SZ; z++) {
        const height = this.heightAt(x, z);
        if (height <= 0) continue;
        const dirtPatch = simplex.fbm(x * 0.045 + 101, z * 0.045 + 37, 2); // ~22-block patches
        const rockPatch = simplex.fbm(x * 0.05 + 203, z * 0.05 + 71, 2); // rocky ground patches
        const grassTint = simplex.fbm(x * 0.08 + 301, z * 0.08 + 149, 2);
        let slope = 0;
        let relief = 0;
        {
          let lo = height;
          let hi = height;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nh = this.heightAt(x + dx, z + dz);
              if (nh <= 0) continue;
              lo = Math.min(lo, nh);
              hi = Math.max(hi, nh);
              if (dx === 0 || dz === 0) slope = Math.max(slope, Math.abs(height - nh));
            }
          }
          relief = hi - lo; // local ruggedness, 0-6: drives the rock ramp
        }
        // Per-column tint, stored for the mesher. Stone gets the
        // quantized 6-step rock ramp by local relief (step 0 = fresh
        // light break, step 5 = weathered dark cliff; relief 1 maps to
        // step 0 since a stone column always has relief >= 1); grass
        // gets the smooth tint field; sand/dirt get a mild variation
        // from the dirt patch field.
        let topKind = GRASS;
        if (height <= SEA + 1) topKind = SAND;
        else if (slope >= 5) topKind = STONE; // cliff face
        else if (slope >= 3 && rockPatch > -0.15) topKind = STONE; // rocky outcrop
        else if (rockPatch > 0.55 && slope >= 1) topKind = STONE; // flat rocky patch (rare, needs some relief)
        else if (dirtPatch > 0.25) topKind = DIRT; // dirt patch
        let tint;
        if (topKind === STONE) tint = 1 - (Math.min(5, Math.max(0, relief - 1)) / 5) * 0.34;
        else if (topKind === GRASS) tint = 0.5 + 0.5 * grassTint;
        else tint = 0.5 + 0.5 * dirtPatch;
        this.topTint[this.colKey(x, z)] = tint;
        for (let y = 0; y <= height; y++) {
          let kind = STONE;
          if (y === height) kind = topKind;
          else if (y >= height - 2) kind = height <= SEA + 1 ? SAND : DIRT;
          this.set(x, y, z, kind);
        }
        // Sea fills low ground up to the waterline.
        for (let y = height + 1; y <= SEA; y++) this.set(x, y, z, WATER);
      }
    }

    // Trees: groves via forest noise (dense stands + clearings, like
    // openworld-blocks), trunks 3-6 and varied canopies in plantTree.
    for (let x = 3; x < SX - 3; x++) {
      for (let z = 3; z < SZ - 3; z++) {
        const h = this.heightAt(x, z);
        if (h <= SEA + 1) continue;
        if (this.get(x, h, z) !== GRASS) continue;
        const forest = simplex.fbm(x * 0.03 + 9, z * 0.03 + 4, 2);
        const density = 0.055 * (0.35 + Math.max(0, forest) * 2.0);
        if (hash2(x, z, seed + 51) > density) continue;
        // Keep trees apart.
        let crowded = false;
        for (let dz = -2; dz <= 2 && !crowded; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if ((dx || dz) && this.get(x + dx, h + 4, z + dz) === LOG) crowded = true;
          }
        }
        if (crowded) continue;
        this.plantTree(x, h + 1, z, rng);
      }
    }

    // Clouds, Craft-style: a high noise layer (Craft: simplex3 at y 64-72,
    // > 0.75). No 3D noise here, so the per-layer 2D fBm is offset by y to
    // fake the puffy third dimension. Flat white blocks at y 22-23, above
    // the tallest spire (~17) and below the volume top.
    for (let y = 22; y <= 23; y++) {
      for (let x = 2; x < SX - 2; x++) {
        for (let z = 2; z < SZ - 2; z++) {
          const cover = simplex.fbm(x * 0.045 + y * 0.31, z * 0.045 + 3, 3);
          if (cover > 0.58) this.set(x, y, z, CLOUD);
        }
      }
    }

    // Flowers cluster in meadow patches (their own salted patch field,
    // ~18-block patches — arnis: one salt per purpose, never shared).
    for (let i = 0; i < 160; i++) {
      const x = 2 + Math.floor(rng() * (SX - 4));
      const z = 2 + Math.floor(rng() * (SZ - 4));
      const h = this.heightAt(x, z);
      if (h <= SEA + 1) continue;
      if (this.get(x, h, z) !== GRASS || this.get(x, h + 1, z) !== AIR) continue;
      const flowerPatch = simplex.fbm(x * 0.055 + 307, z * 0.055 + 89, 2);
      if (flowerPatch < -0.05) continue; // only inside meadow patches
      this.set(x, h + 1, z, rng() > 0.5 ? FLOWER_RED : FLOWER_YELLOW);
    }

    // Stone spires with sunstone crowns — landmarks worth climbing for.
    for (let i = 0; i < 3; i++) {
      let x = 0;
      let z = 0;
      for (let tries = 0; tries < 50; tries++) {
        x = 8 + Math.floor(rng() * (SX - 16));
        z = 8 + Math.floor(rng() * (SZ - 16));
        const d = Math.hypot(x - CENTER_X, z - CENTER_Z);
        if (d > 8 && d < 20 && this.heightAt(x, z) > SEA + 1) break;
      }
      const base = this.topY(x, z);
      if (base < 0) continue;
      const lift = 4 + Math.floor(rng() * 3);
      for (let y = 1; y <= lift; y++) this.set(x, base + y, z, STONE);
      this.set(x, base + lift + 1, z, CRYSTAL);
      this.crystals.push({ x, y: base + lift + 1, z });
    }

    // Buried sunstone for anyone who digs.
    for (let i = 0; i < 6; i++) {
      const x = 8 + Math.floor(rng() * (SX - 16));
      const z = 8 + Math.floor(rng() * (SZ - 16));
      const top = this.topY(x, z);
      if (top < 5) continue;
      const y = Math.max(1, top - 3 - Math.floor(rng() * 2));
      this.set(x, y, z, CRYSTAL);
      this.crystals.push({ x, y, z });
    }

    // THE HOLLOW begins at the rim, where the island is already thin.
    const rim = [];
    for (let x = 0; x < SX; x++) {
      for (let z = 0; z < SZ; z++) {
        const dist = Math.hypot(x - CENTER_X + 0.5, z - CENTER_Z + 0.5);
        if (this.topY(x, z) > 0 && dist > 23.5) rim.push([x, z]);
      }
    }
    for (let i = 0; i < Math.min(16, rim.length); i++) {
      const pick = rim[Math.floor(rng() * rim.length)];
      this.hollowify(pick[0], pick[1], 3);
    }
  }

  plantTree(x, y, z, rng) {
    const trunk = 3 + Math.floor(rng() * 4); // 3-6, varied height
    const big = rng() < 0.3; // one in three is a broad oak
    for (let i = 0; i < trunk; i++) this.set(x, y + i, z, LOG);
    const top = y + trunk;
    const baseR = big ? 3 : 2;
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy <= -1 ? baseR : baseR - 1;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (dx === 0 && dz === 0 && dy < 1) continue;
          // Trim corners harder on small trees, softer on big ones —
          // canopies read round instead of square.
          const corner = Math.abs(dx) === r && Math.abs(dz) === r;
          if (corner && rng() < (big ? 0.45 : 0.7)) continue;
          const bx = x + dx;
          const by = top + dy;
          const bz = z + dz;
          if (this.get(bx, by, bz) === AIR) this.set(bx, by, bz, LEAVES);
        }
      }
    }
    if (this.get(x, top + 1, z) === AIR) this.set(x, top + 1, z, LEAVES);
    if (big) {
      if (this.get(x + 1, top + 1, z) === AIR && rng() < 0.5) this.set(x + 1, top + 1, z, LEAVES);
      if (this.get(x, top + 2, z) === AIR) this.set(x, top + 2, z, LEAVES);
    }
  }

  hollowify(x, z, depth = 3) {
    if (this.state(x, z) !== 0) return false;
    const top = this.topY(x, z);
    if (top < 0) return false;
    for (let k = 0; k < depth; k++) {
      const y = top - k;
      if (y < 0) break;
      if (this.get(x, y, z) !== AIR) this.set(x, y, z, HOLLOW);
    }
    this.setState(x, z, 1);
    this.hollowCols.push(this.colKey(x, z));
    return true;
  }

  reclaim(x, z) {
    if (this.state(x, z) !== 1) return false;
    const top = this.topY(x, z);
    if (top < 0) return false;
    let planted = false;
    for (let y = top; y >= Math.max(0, top - 2); y--) {
      if (this.get(x, y, z) === HOLLOW) {
        this.set(x, y, z, y === top ? GRASS : DIRT);
        planted = true;
      }
    }
    this.setState(x, z, 0);
    return planted;
  }

  neighbouringWild(x, z) {
    const options = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dz] of dirs) {
      const nx = x + dx;
      const nz = z + dz;
      if (this.state(nx, nz) === 0 && this.topY(nx, nz) > 0) options.push([nx, nz]);
    }
    return options;
  }

  hollowFraction() {
    if (this.totalCols === 0) return 0;
    let hollow = 0;
    for (let i = 0; i < this.colState.length; i++) {
      if (this.colState[i] === 1) hollow++;
    }
    return hollow / this.totalCols;
  }

  surfaceSpawn() {
    const x = Math.floor(CENTER_X);
    const z = Math.floor(CENTER_Z);
    const y = Math.max(this.topY(x, z), 0);
    return { x: x + 0.5, y: y + 1.02, z: z + 0.5 };
  }
}
