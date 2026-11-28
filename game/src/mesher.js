// Turns the voxel volume into chunk meshes. One textured mesh per chunk for
// opaque blocks, one unlit mesh for glowing blooms, one transparent mesh for
// water, and cross quads for flowers. Faces are culled against neighbours
// and each vertex gets ambient occlusion from the three blocks around its
// corner in the face plane (the openworld-blocks technique, rewritten here
// for this block set).

import {
  AIR, WATER, LEAVES, GRASS, STONE, SAND, DIRT, BLOCKS, isOpaque, isGlow, isWater, isCloud,
} from './blocks.js';
import { CHUNK, SX, SY, SZ } from './world.js';
import { tileUV } from './atlas.js';

// Per-face directional shade, hematite's values (top 1.0, N/S 0.8,
// E/W 0.6, down 0.5): baked light with no dynamic lights, the Minecraft
// look. Our Z faces are N/S, X faces are E/W.
const FACES = [
  { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.6, slot: 2 },
  { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.6, slot: 2 },
  { n: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0, slot: 0 },
  { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5, slot: 1 },
  { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.8, slot: 2 },
  { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.8, slot: 2 },
];
const UVC = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO_LEVELS = [0.42, 0.62, 0.8, 1.0];
const WATER_DROP = 0.12;

function faceVisible(self, other) {
  if (other === AIR) return true;
  if (other === WATER) return self !== WATER;
  if (self === WATER) return false;
  if (isOpaque(other)) return false;
  if (other === LEAVES) return self !== LEAVES;
  if (isGlow(other)) return isGlow(self) ? other !== self : true;
  return true; // neighbour is a flower cross — never hides a face
}

class Builder {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.i = [];
    this.quads = 0;
  }
  finish() {
    return {
      positions: new Float32Array(this.p),
      normals: new Float32Array(this.n),
      uvs: new Float32Array(this.uv),
      colors: new Float32Array(this.c),
      indices: new Uint32Array(this.i),
    };
  }
}

export class WorldView {
  constructor(world, scene, atlasTexture) {
    this.world = world;
    this.scene = scene;
    this.cols = Math.ceil(SX / CHUNK);
    this.rows = Math.ceil(SZ / CHUNK);
    this.chunks = [];
    this.dirty = new Set();
    this.solidMat = new THREE.MeshLambertMaterial({
      map: atlasTexture, vertexColors: true, alphaTest: 0.5,
    });
    this.glowMat = new THREE.MeshBasicMaterial({
      map: atlasTexture, vertexColors: true, alphaTest: 0.5,
    });
    this.waterMat = new THREE.MeshLambertMaterial({
      map: atlasTexture, vertexColors: true, transparent: true,
      opacity: 0.72, depthWrite: false, side: THREE.DoubleSide,
    });
    // Clouds: unlit flat white, no shadow casting — Craft keys pure white
    // as cloud and forces its diffuse near 1, so clouds read bright
    // against the sky instead of grey.
    this.cloudMat = new THREE.MeshBasicMaterial({
      map: atlasTexture, vertexColors: true, alphaTest: 0.5,
    });
    this.group = new THREE.Group();
    scene.add(this.group);
    this.buildAll();
  }

  buildAll() {
    for (const chunk of this.chunks) this.disposeChunk(chunk);
    this.chunks = [];
    for (let cz = 0; cz < this.rows; cz++) {
      for (let cx = 0; cx < this.cols; cx++) {
        const chunk = { cx, cz, solid: null, glow: null, water: null, cloud: null };
        this.chunks.push(chunk);
        this.buildChunk(chunk);
      }
    }
    this.dirty.clear();
  }

  disposeChunk(chunk) {
    for (const key of ['solid', 'glow', 'water', 'cloud']) {
      if (chunk[key]) {
        this.group.remove(chunk[key]);
        chunk[key].geometry.dispose();
        chunk[key] = null;
      }
    }
  }

  markDirty(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    if (cx < 0 || cz < 0 || cx >= this.cols || cz >= this.rows) return;
    this.dirty.add(cz * this.cols + cx);
    if (x % CHUNK === 0 && cx > 0) this.dirty.add(cz * this.cols + cx - 1);
    if (x % CHUNK === CHUNK - 1 && cx < this.cols - 1) this.dirty.add(cz * this.cols + cx + 1);
    if (z % CHUNK === 0 && cz > 0) this.dirty.add((cz - 1) * this.cols + cx);
    if (z % CHUNK === CHUNK - 1 && cz < this.rows - 1) this.dirty.add((cz + 1) * this.cols + cx);
  }

  markColumnDirty(x, z, radius = 1) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) this.markDirty(x + dx, z + dz);
    }
  }

  flushDirty(limit = 2) {
    let done = 0;
    for (const key of this.dirty) {
      this.dirty.delete(key);
      const chunk = this.chunks[key];
      if (chunk) {
        this.buildChunk(chunk);
        done++;
      }
      if (done >= limit) break;
    }
  }

  occ(x, y, z) {
    if (y < 0 || y >= SY) return 0;
    return isOpaque(this.world.get(x, y, z)) ? 1 : 0;
  }

  buildChunk(chunk) {
    this.disposeChunk(chunk);
    const solid = new Builder();
    const glow = new Builder();
    const water = new Builder();
    const cloud = new Builder();
    const world = this.world;
    const x0 = chunk.cx * CHUNK;
    const z0 = chunk.cz * CHUNK;
    const x1 = Math.min(x0 + CHUNK, SX);
    const z1 = Math.min(z0 + CHUNK, SZ);

    for (let y = 0; y < SY; y++) {
      for (let z = z0; z < z1; z++) {
        for (let x = x0; x < x1; x++) {
          const id = world.get(x, y, z);
          if (id === AIR) continue;
          const def = BLOCKS[id];
          if (!def) continue;
          if (def.cross) {
            this.emitCross(solid, x, y, z, def.tiles[2]);
            continue;
          }
          const isW = isWater(id);
          const b = isW ? water : isGlow(id) ? glow : isCloud(id) ? cloud : solid;
          const waterTop = isW && world.get(x, y + 1, z) !== WATER;
          const solidFace = !isW && !isGlow(id) && !isCloud(id);
          let colTop = -1; // lazily: column top for the sky-light proxy
          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const [nx, ny, nz] = face.n;
            const other = world.get(x + nx, y + ny, z + nz);
            if (!faceVisible(id, other)) continue;
            const [u0, v0, u1, v1] = tileUV(def.tiles[face.slot]);
            const base = b.quads * 4;
            const ao = [];
            for (let k = 0; k < 4; k++) {
              const c = face.v[k];
              let py = y + c[1];
              if (waterTop && c[1] === 1) py -= WATER_DROP;
              b.p.push(x + c[0], py, z + c[2]);
              b.n.push(face.n[0], face.n[1], face.n[2]);
              const uc = UVC[k];
              b.uv.push(uc[0] ? u1 : u0, uc[1] ? v1 : v0);
              let level = 3;
              if (solidFace) {
                const ox = x + nx;
                const oy = y + ny;
                const oz = z + nz;
                const sx = nx !== 0 ? 0 : c[0] * 2 - 1;
                const sy = ny !== 0 ? 0 : c[1] * 2 - 1;
                const sz = nz !== 0 ? 0 : c[2] * 2 - 1;
                let s1;
                let s2;
                if (nx !== 0) {
                  s1 = this.occ(ox, oy + sy, oz);
                  s2 = this.occ(ox, oy, oz + sz);
                } else if (ny !== 0) {
                  s1 = this.occ(ox + sx, oy, oz);
                  s2 = this.occ(ox, oy, oz + sz);
                } else {
                  s1 = this.occ(ox + sx, oy, oz);
                  s2 = this.occ(ox, oy + sy, oz);
                }
                const corner = this.occ(ox + sx, oy + sy, oz + sz);
                level = s1 && s2 ? 0 : 3 - (s1 + s2 + corner);
              }
              ao.push(level);
              // Baked light, hematite-style: face shade x per-vertex AO
              // x a sampled sky-light proxy — how far below the column
              // top this vertex sits (0 at the surface, darker deeper).
              // Gentle (3% per block, max 20%) so it layers under the
              // shadow map instead of fighting it.
              let l = face.shade * AO_LEVELS[level];
              if (solidFace) {
                if (colTop < 0) colTop = world.topY(x, z);
                const depth = Math.max(0, colTop - (y + c[1]));
                l *= 1 - Math.min(0.20, depth * 0.03);
              }
              // Per-column surface tint (arnis patch-scale materials,
              // stored in world.topTint): grass gets the smooth tint
              // field, stone gets the 6-step rock ramp, sand/dirt a mild
              // variation — top faces only.
              if (f === 2 && (id === GRASS || id === STONE || id === SAND || id === DIRT)) {
                const t = world.topTint[world.colKey(x, z)];
                if (id === GRASS) {
                  b.c.push(l * (0.93 + t * 0.07), l * (0.96 + t * 0.08), l * (0.89 + t * 0.07));
                } else if (id === STONE) {
                  b.c.push(l * t, l * t, l * t * 1.02);
                } else {
                  const s = 0.95 + t * 0.05;
                  b.c.push(l * s, l * s, l * s);
                }
              } else {
                b.c.push(l, l, l);
              }
            }
            if (ao[0] + ao[2] < ao[1] + ao[3]) b.i.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
            else b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
            b.quads++;
          }
        }
      }
    }

    if (solid.quads) chunk.solid = this.makeMesh(solid.finish(), this.solidMat, true);
    if (glow.quads) chunk.glow = this.makeMesh(glow.finish(), this.glowMat, false);
    if (cloud.quads) chunk.cloud = this.makeMesh(cloud.finish(), this.cloudMat, false);
    if (water.quads) {
      chunk.water = this.makeMesh(water.finish(), this.waterMat, false);
      chunk.water.renderOrder = 1;
    }
  }

  emitCross(b, x, y, z, tile) {
    const [u0, v0, u1, v1] = tileUV(tile);
    const a = 0.15;
    const c = 0.85;
    const quads = [
      { q: [[a, 0, a], [c, 0, c], [c, 1, c], [a, 1, a]], n: [0.707, 0, 0.707] },
      { q: [[c, 0, a], [a, 0, c], [a, 1, c], [c, 1, a]], n: [0.707, 0, -0.707] },
    ];
    for (const { q, n } of quads) {
      for (let side = 0; side < 2; side++) {
        const base = b.quads * 4;
        for (let k = 0; k < 4; k++) {
          const v = q[k];
          b.p.push(x + v[0], y + v[1], z + v[2]);
          b.n.push(n[0], n[1], n[2]);
          const uc = UVC[k];
          b.uv.push(uc[0] ? u1 : u0, uc[1] ? v1 : v0);
          b.c.push(0.9, 0.9, 0.9);
        }
        if (side === 0) b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else b.i.push(base, base + 2, base + 1, base, base + 3, base + 2);
        b.quads++;
      }
    }
  }

  makeMesh(buffers, material, shadows) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    this.group.add(mesh);
    return mesh;
  }
}
