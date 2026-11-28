// First-person movement over the voxel island: swept AABB per axis, gravity,
// jumping, and a DDA raycast for break/plant targeting.

import { isSolid } from './blocks.js';

const HALF = 0.3;
const BODY = 1.8;
const EYE = 1.62;

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.16;
    this.onGround = false;
    this.bob = 0;
    this.spawn = world.surfaceSpawn();
    this.respawn();
  }

  respawn() {
    this.pos.set(this.spawn.x, this.spawn.y, this.spawn.z);
    this.vel.set(0, 0, 0);
    this.onGround = true;
  }

  setWorld(world) {
    this.world = world;
    this.spawn = world.surfaceSpawn();
    this.respawn();
  }

  collideAt(x, y, z) {
    const x0 = Math.floor(x - HALF);
    const x1 = Math.floor(x + HALF);
    const y0 = Math.floor(y + 0.001);
    const y1 = Math.floor(y + BODY);
    const z0 = Math.floor(z - HALF);
    const z1 = Math.floor(z + HALF);
    for (let by = y0; by <= y1; by++) {
      for (let bz = z0; bz <= z1; bz++) {
        for (let bx = x0; bx <= x1; bx++) {
          if (isSolid(this.world.get(bx, by, bz))) return true;
        }
      }
    }
    return false;
  }

  update(dt, input) {
    const speed = input.sprint ? 7.4 : 4.9;
    const forward = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wx = strafe * cos - forward * sin;
    let wz = -strafe * sin - forward * cos;
    const len = Math.hypot(wx, wz);
    if (len > 0) {
      wx = (wx / len) * speed;
      wz = (wz / len) * speed;
    }

    const accel = this.onGround ? 14 : 5;
    this.vel.x += (wx - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (wz - this.vel.z) * Math.min(1, accel * dt);
    this.vel.y -= 24 * dt;
    if (this.vel.y < -34) this.vel.y = -34;

    if (input.jump && this.onGround) {
      this.vel.y = 8.4;
      this.onGround = false;
    }

    const beforeX = this.pos.x;
    this.pos.x += this.vel.x * dt;
    if (this.collideAt(this.pos.x, this.pos.y, this.pos.z)) {
      this.pos.x = beforeX;
      this.vel.x *= 0.2;
    }

    const beforeZ = this.pos.z;
    this.pos.z += this.vel.z * dt;
    if (this.collideAt(this.pos.x, this.pos.y, this.pos.z)) {
      this.pos.z = beforeZ;
      this.vel.z *= 0.2;
    }

    this.onGround = false;
    const beforeY = this.pos.y;
    this.pos.y += this.vel.y * dt;
    if (this.collideAt(this.pos.x, this.pos.y, this.pos.z)) {
      this.pos.y = beforeY;
      if (this.vel.y < 0) this.onGround = true;
      this.vel.y = 0;
    }

    if (this.pos.y < -14) {
      this.respawn();
      return true;
    }

    const moving = len > 0 && this.onGround;
    this.bob += moving ? dt * (input.sprint ? 11 : 7.5) : 0;
    return false;
  }

  eye(out = new THREE.Vector3()) {
    const bobY = this.onGround ? Math.sin(this.bob) * 0.035 : 0;
    return out.set(this.pos.x, this.pos.y + EYE + bobY, this.pos.z);
  }

  forwardVector(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).normalize();
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0022;
    this.pitch -= dy * 0.0021;
    const limit = Math.PI / 2 - 0.02;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  raycast(maxDist = 7) {
    const origin = this.eye();
    const dir = this.forwardVector();
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = dir.x > 0 ? 1 : -1;
    const stepY = dir.y > 0 ? 1 : -1;
    const stepZ = dir.z > 0 ? 1 : -1;
    const tDeltaX = Math.abs(1 / (dir.x || 1e-9));
    const tDeltaY = Math.abs(1 / (dir.y || 1e-9));
    const tDeltaZ = Math.abs(1 / (dir.z || 1e-9));
    let tMaxX = dir.x > 0 ? (x + 1 - origin.x) / dir.x : dir.x < 0 ? (origin.x - x) / -dir.x : Infinity;
    let tMaxY = dir.y > 0 ? (y + 1 - origin.y) / dir.y : dir.y < 0 ? (origin.y - y) / -dir.y : Infinity;
    let tMaxZ = dir.z > 0 ? (z + 1 - origin.z) / dir.z : dir.z < 0 ? (origin.z - z) / -dir.z : Infinity;
    let normal = [0, 0, 0];
    let dist = 0;

    while (dist <= maxDist) {
      if (isSolid(this.world.get(x, y, z))) {
        return {
          x, y, z,
          nx: normal[0], ny: normal[1], nz: normal[2],
          dist,
          block: this.world.get(x, y, z),
        };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        dist = tMaxX;
        tMaxX += tDeltaX;
        normal = [-stepX, 0, 0];
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        dist = tMaxY;
        tMaxY += tDeltaY;
        normal = [0, -stepY, 0];
      } else {
        z += stepZ;
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        normal = [0, 0, -stepZ];
      }
    }
    return null;
  }
}
