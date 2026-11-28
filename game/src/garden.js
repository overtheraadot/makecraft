// The garden: seeds take root, swell visibly, then become a glowing bloom
// block and claim their column. Ember blooms periodically scorch nearby
// Hollow columns back into grass.

import { AIR, SEEDS } from './blocks.js';

const SEED_GEOMETRY = new THREE.OctahedronGeometry(0.22, 0);
const SEED_MATERIALS = SEEDS.map(
  (seed) => new THREE.MeshBasicMaterial({ color: new THREE.Color(seed.color) }),
);

function glowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.28)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

const GLOW_TEXTURE = glowTexture();
const GLOW_MATERIALS = {
  ember: new THREE.SpriteMaterial({ map: GLOW_TEXTURE, color: 0xff7a4d, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
  tide: new THREE.SpriteMaterial({ map: GLOW_TEXTURE, color: 0x5cc8ff, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }),
  sun: new THREE.SpriteMaterial({ map: GLOW_TEXTURE, color: 0xffd75e, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending }),
  block: new THREE.SpriteMaterial({ map: GLOW_TEXTURE, color: 0x8ff5c8, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }),
};

export class Garden {
  constructor(scene, world, onChange) {
    this.scene = scene;
    this.world = world;
    this.onChange = onChange;
    this.seeds = [];
    this.blooms = new Map();
    this.emberTimer = 2.2;
    this.counts = { ember: 0, tide: 0, sun: 0, block: 0 };
  }

  reset(world) {
    for (const seed of this.seeds) this.scene.remove(seed.mesh);
    this.seeds.length = 0;
    for (const bloom of this.blooms.values()) {
      if (bloom.halo) this.scene.remove(bloom.halo);
    }
    this.blooms.clear();
    this.counts = { ember: 0, tide: 0, sun: 0, block: 0 };
    this.emberTimer = 2.2;
    this.world = world;
  }

  key(x, z) {
    return z * 4096 + x;
  }

  hasBloom(x, z) {
    return this.blooms.has(this.key(x, z));
  }

  canPlant(x, y, z) {
    if (this.world.get(x, y, z) !== AIR) return 'That space is full';
    if (!this.world.solidAt(x, y - 1, z)) return 'Plant on solid ground';
    if (this.hasBloom(x, z)) return 'This plot is already blooming';
    return null;
  }

  plant(x, y, z, seedIndex) {
    const seed = SEEDS[seedIndex];
    if (!seed) return null;
    const mesh = new THREE.Mesh(SEED_GEOMETRY, SEED_MATERIALS[seedIndex]);
    mesh.position.set(x + 0.5, y + 0.28, z + 0.5);
    this.scene.add(mesh);
    const entry = {
      x, y, z,
      type: seed.id,
      seedIndex,
      progress: 0,
      spin: Math.random() * Math.PI * 2,
      mesh,
    };
    this.seeds.push(entry);
    return entry;
  }

  nearbyBlooms(x, z, radius) {
    let total = 0;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dz === 0) continue;
        if (this.blooms.has(this.key(x + dx, z + dz))) total++;
      }
    }
    return total;
  }

  hasTypeNear(x, z, type, radius) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const bloom = this.blooms.get(this.key(x + dx, z + dz));
        if (bloom && bloom.type === type) return true;
      }
    }
    return false;
  }

  update(dt, ctx) {
    const light = ctx.light;
    for (let i = this.seeds.length - 1; i >= 0; i--) {
      const seed = this.seeds[i];
      const base = SEEDS[seed.seedIndex];
      const neighbours = this.nearbyBlooms(seed.x, seed.z, 2);
      const tide = this.hasTypeNear(seed.x, seed.z, 'tide', 4) ? 1.35 : 1;
      const sun = seed.type === 'sun' ? 1.12 : 1;
      const speed = (0.5 + light / 100) * (1 + Math.min(neighbours, 8) * 0.09) * tide * sun;
      seed.progress += (dt * speed) / base.grow;
      seed.spin += dt * 2.2;
      const p = Math.min(1, seed.progress);
      seed.mesh.position.y = seed.y + 0.3 + p * 0.34;
      seed.mesh.scale.setScalar(0.7 + p * 0.75);
      seed.mesh.rotation.y = seed.spin;
      if (p >= 1) this.grow(i, ctx);
    }

    this.emberTimer -= dt;
    if (this.emberTimer <= 0) {
      this.emberTimer = 2.6;
      this.scorch(ctx);
    }
  }

  grow(index, ctx) {
    const seed = this.seeds[index];
    this.seeds.splice(index, 1);
    this.scene.remove(seed.mesh);
    const block = SEEDS[seed.seedIndex].block;
    this.world.set(seed.x, seed.y, seed.z, block);
    this.world.setState(seed.x, seed.z, 2);
    this.counts[seed.type] += 1;
    this.blooms.set(this.key(seed.x, seed.z), { x: seed.x, z: seed.z, type: seed.type, halo: this.addHalo(seed) });
    this.onChange(seed.x, seed.z);
    if (ctx.onGrow) ctx.onGrow(seed);
  }

  addHalo(seed) {
    const halo = new THREE.Sprite(GLOW_MATERIALS[seed.type]);
    const size = seed.type === 'sun' ? 3.1 : 2.1;
    halo.scale.set(size, size, 1);
    halo.position.set(seed.x + 0.5, seed.y + 0.6, seed.z + 0.5);
    halo.renderOrder = 2;
    this.scene.add(halo);
    return halo;
  }

  scorch(ctx) {
    let budget = 6;
    for (const bloom of this.blooms.values()) {
      if (bloom.type !== 'ember') continue;
      for (let attempt = 0; attempt < 14 && budget > 0; attempt++) {
        const dx = Math.round((Math.random() * 2 - 1) * 3.4);
        const dz = Math.round((Math.random() * 2 - 1) * 3.4);
        if (dx * dx + dz * dz > 12) continue;
        const x = bloom.x + dx;
        const z = bloom.z + dz;
        if (this.world.state(x, z) !== 1) continue;
        this.world.reclaim(x, z);
        this.onChange(x, z);
        budget--;
      }
    }
  }

  removeBloom(x, z) {
    const key = this.key(x, z);
    const bloom = this.blooms.get(key);
    if (!bloom) return null;
    if (bloom.halo) this.scene.remove(bloom.halo);
    this.blooms.delete(key);
    this.counts[bloom.type] -= 1;
    return bloom;
  }

  countByType(type) {
    let total = 0;
    for (const bloom of this.blooms.values()) if (bloom.type === type) total++;
    return total;
  }
}
