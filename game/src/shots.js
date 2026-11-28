// Staged scenes for screenshots: ?shot=title|play|hollow|end builds a
// believable mid-run garden deterministically instead of timing a live
// playthrough. The game is frozen so the staged numbers hold still.

import { BLOOM, EMBER, TIDE, SUN, LOG, LEAVES, GRASS, PLANKS, DIRT, AIR, FLOWER_RED, FLOWER_YELLOW, CRYSTAL, STONE, isBloomBlock } from './blocks.js';
import { SX, SZ, SEA } from './world.js';
import { mulberry32 } from './noise.js';

const BLOCK_OF = { ember: EMBER, tide: TIDE, sun: SUN, block: BLOOM };

function makeBloom(world, garden, x, z, type) {
  if (x < 1 || z < 1 || x >= SX - 1 || z >= SZ - 1) return false;
  const top = world.topY(x, z);
  if (top < 0 || garden.hasBloom(x, z)) return false;
  const y = top + 1;
  if (y >= 24) return false;
  world.set(x, y, z, BLOCK_OF[type]);
  world.setState(x, z, 2);
  const halo = garden.addHalo({ x, y, z, type });
  garden.blooms.set(garden.key(x, z), { x, z, type, halo });
  garden.counts[type] += 1;
  return true;
}

function makeField(world, garden, x0, x1, z0, z1, density, mix, rng) {
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      if (rng() > density) continue;
      const type = mix[(rng() * mix.length) | 0];
      makeBloom(world, garden, x, z, type);
    }
  }
}

function hollowPatch(world, test) {
  for (let x = 1; x < SX - 1; x++) {
    for (let z = 1; z < SZ - 1; z++) {
      if (!test(x, z)) continue;
      if (world.state(x, z) !== 0) continue;
      if (world.topY(x, z) < 0) continue;
      world.hollowify(x, z, 3);
    }
  }
}

// A small plank house, built from the game's own block data (world.set) —
// the way a player would place blocks. The cloud browser can't click
// (pointer lock never activates there), so the house is placed through
// the world instead of by mouse. 4 wide, 3-high plank walls, flat plank
// roof, 1-block door gap on the south side. Returns the leveled ground Y.
function buildHouse(world, x0, z0) {
  // Level the 4x4 footprint to its highest column.
  let L = 0;
  for (let x = x0; x <= x0 + 3; x++)
    for (let z = z0; z <= z0 + 3; z++) L = Math.max(L, world.heightAt(x, z));
  for (let x = x0; x <= x0 + 3; x++) {
    for (let z = z0; z <= z0 + 3; z++) {
      const h = world.heightAt(x, z);
      for (let y = h + 1; y <= L; y++) world.set(x, y, z, y === L ? GRASS : DIRT);
      if (h < L) world.set(x, h, z, DIRT); // old top becomes subsoil
      // Clear everything above the leveled ground (trees, flowers, spires).
      for (let y = L + 1; y <= L + 9; y++) world.set(x, y, z, AIR);
    }
  }
  // Chop trees/flowers/spires in a wide margin so nothing overhangs
  // the roof or the sightline: a real builder clears the build site.
  // (The first version cleared only 2 blocks and a grove east of the
  // house still hung its canopy over the roof from the camera's side.)
  for (let x = x0 - 3; x <= x0 + 9; x++) {
    for (let z = z0 - 3; z <= z0 + 9; z++) {
      if (x >= x0 && x <= x0 + 3 && z >= z0 && z <= z0 + 3) continue;
      const g = world.heightAt(x, z);
      for (let y = g + 1; y <= g + 9; y++) {
        const b = world.get(x, y, z);
        if (b === LOG || b === LEAVES || b === FLOWER_RED || b === FLOWER_YELLOW || b === CRYSTAL || b === STONE) world.set(x, y, z, AIR);
      }
    }
  }
  // Walls: perimeter, 3 high.
  for (let y = L + 1; y <= L + 3; y++) {
    for (let x = x0; x <= x0 + 3; x++) {
      world.set(x, y, z0, PLANKS); // north wall
      world.set(x, y, z0 + 3, PLANKS); // south wall
    }
    for (let z = z0; z <= z0 + 3; z++) {
      world.set(x0, y, z, PLANKS); // west wall
      world.set(x0 + 3, y, z, PLANKS); // east wall
    }
  }
  // Door gap: 1 wide, 2 high, south wall, one off centre.
  world.set(x0 + 1, L + 1, z0 + 3, AIR);
  world.set(x0 + 1, L + 2, z0 + 3, AIR);
  // Flat roof.
  for (let x = x0; x <= x0 + 3; x++)
    for (let z = z0; z <= z0 + 3; z++) world.set(x, L + 4, z, PLANKS);
  return L;
}

function pose(player, x, y, z, yaw, pitch) {
  player.pos.set(x, y, z);
  player.vel.set(0, 0, 0);
  player.yaw = yaw;
  player.pitch = pitch;
  player.onGround = true;
}

function plantStage(world, garden, x, z, seedIndex, progress) {
  const top = world.topY(x, z);
  if (top < 0) return;
  const y = top + 1;
  const seed = garden.plant(x, y, z, seedIndex);
  if (!seed) return;
  seed.progress = progress;
  seed.mesh.position.y = y + 0.3 + progress * 0.34;
  seed.mesh.scale.setScalar(0.7 + progress * 0.75);
}

// Score one eye-level standing spot: a clear neighbourhood (no tree at
// head height within 2 blocks), a long sightline over land, terrain that
// stays near eye level in the mid-ground, and blooms in view. Terrain
// uses heightAt (ignores trees/flowers); tree checks only look at the
// sightline band, since a canopy above the ray doesn't block the view.
function scoreEyeSpot(world, cx, cz, yaw, pitch) {
  const ground = world.heightAt(cx, cz);
  if (ground <= SEA + 1) return null; // stand on dry ground, not beach
  const topBlock = world.get(cx, ground, cz);
  if (topBlock !== GRASS) return null; // stand in a meadow, not a dirt patch
  const eyeY = ground + 1.02 + 1.62;
  for (let ox = -2; ox <= 2; ox++) {
    for (let oz = -2; oz <= 2; oz++) {
      for (let y = ground + 1; y <= ground + 4; y++) {
        const b = world.get(cx + ox, y, cz + oz);
        if (b === LOG || b === LEAVES) return null;
      }
    }
  }
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  let bloomsSeen = 0;
  let levelGround = 0;
  let green = 0; // grass-topped columns in the near field — the view
  let run = 0; // should read as green meadow, not a dirt patch
  for (let t = 1; t <= 26; t += 0.5) {
    const bx = Math.round(cx + dx * t);
    const bz = Math.round(cz + dz * t);
    const top = world.heightAt(bx, bz);
    if (top <= 0) break; // ray left the island — view ends at the shore
    if (top + 1 > eyeY + 1.0) break; // hill climbs into the sightline
    const rayY = eyeY + Math.tan(pitch) * t;
    if (t <= 12) {
      let blocked = false;
      for (let ox = -1; ox <= 1 && !blocked; ox++) {
        for (let oz = -1; oz <= 1 && !blocked; oz++) {
          for (let y = Math.floor(rayY) - 1; y <= Math.floor(rayY) + 2 && !blocked; y++) {
            const b = world.get(bx + ox, y, bz + oz);
            if (b === LOG || b === LEAVES) blocked = true;
          }
        }
      }
      if (blocked) break;
    }
    run = t;
    if (t >= 2 && t <= 14 && world.get(bx, top, bz) === GRASS) green++;
    if (t >= 4 && t <= 16 && Math.abs(top - ground) <= 2) levelGround++;
    if (t >= 6 && t <= 24 && isBloomBlock(world.get(bx, world.topY(bx, bz), bz))) bloomsSeen++;
  }
  // Framing: trees at the SIDES frame the view; trees on BOTH sides at once
  // enclose it (the old shot's problem — walls left and right). The centre
  // band must stay clear (handled by the run break above). Steps past the
  // shore are empty sea, not open meadow, and stop the count. landAhead
  // requires the ground ahead to stay near eye level instead of falling
  // away to the sea.
  const px = -Math.cos(yaw);
  const pz = Math.sin(yaw);
  let openSteps = 0;
  let landAhead = 0;
  let framed = 0;
  let enclosed = 0;
  const sideHasTree = (t, s0, s1) => {
    for (let s = s0; s <= s1; s++) {
      const lx = Math.round(cx + dx * t + px * s);
      const lz = Math.round(cz + dz * t + pz * s);
      for (let y = ground + 1; y <= ground + 6; y++) {
        const b = world.get(lx, y, lz);
        if (b === LOG || b === LEAVES) return true;
      }
    }
    return false;
  };
  for (let t = 2; t <= 12; t++) {
    const lx0 = Math.round(cx + dx * t);
    const lz0 = Math.round(cz + dz * t);
    const topAhead = world.heightAt(lx0, lz0);
    if (topAhead <= 0) break; // ray left the island — stop counting
    if (topAhead >= ground - 3 && topAhead <= ground + 1) landAhead++;
    const left = sideHasTree(t, -4, -2);
    const right = sideHasTree(t, 2, 4);
    if (!left && !right) openSteps++;
    if (left && right) enclosed++;
    else if (left || right) framed++;
  }
  return { run, levelGround, bloomsSeen, green, open: openSteps, land: landAhead, framed, enclosed, score: run * 2 + bloomsSeen * 8 + levelGround * 4 + openSteps * 4 + landAhead * 6 + framed * 6 - enclosed * 10 + green * 3 };
}

// Find the best eye-level standing spot in the southern meadow across
// several look directions. Strict pass first; a looser pass (shorter run)
// as fallback so the camera never ends up at the spawn point.
function pickEyeSpot(world, yaws, pitch) {
  let best = null;
  let bestScore = -Infinity;
  let bestYaw = yaws[0];
  let loose = null;
  let looseScore = -Infinity;
  let looseYaw = yaws[0];
  for (const yaw of yaws) {
    for (let cx = 12; cx <= 34; cx++) {
      for (let cz = 38; cz <= 52; cz++) {
        const r = scoreEyeSpot(world, cx, cz, yaw, pitch);
        if (!r) continue;
        if (r.run >= 10 && r.score > looseScore) {
          looseScore = r.score;
          loose = { x: cx + 0.5, y: world.heightAt(cx, cz) + 1.02, z: cz + 0.5 };
          looseYaw = yaw;
        }
        if (r.run < 14 || r.levelGround < 6 || r.open < 4 || r.land < 6 || r.enclosed > 2) continue;
        if (r.score > bestScore) {
          bestScore = r.score;
          best = { x: cx + 0.5, y: world.heightAt(cx, cz) + 1.02, z: cz + 0.5 };
          bestYaw = yaw;
        }
      }
    }
  }
  if (best) return { ...best, yaw: bestYaw };
  if (loose) return { ...loose, yaw: looseYaw };
  const s = world.surfaceSpawn();
  return { x: s.x, y: s.y, z: s.z, yaw: yaws[0] };
}

export { scoreEyeSpot, pickEyeSpot };

export function stageShot(name, api) {
  const { game, hud } = api;
  const world = game.world;
  const garden = game.garden;
  game.frozen = true;
  const rng = mulberry32(20261128);

  if (name === 'title') {
    game.phase = 'title';
    hud.showHud(false);
    hud.showTitle(true);
    hud.hideEnd();
    makeField(world, garden, 14, 46, 14, 44, 0.14, ['block', 'tide', 'sun', 'ember'], rng);
    game.light = 78;
    pose(game.player, 32, 30, 62, 0.05, -0.40);
  }

  if (name === 'play') {
    game.phase = 'play';
    hud.showHud(true);
    hud.showTitle(false);
    hud.hideEnd();
    makeField(world, garden, 16, 42, 14, 40, 0.07, ['block', 'block', 'tide', 'sun', 'ember'], rng);
    for (let z = 14; z <= 44; z++) {
      if (z % 9 === 0) continue;
      makeBloom(world, garden, 43, z, z % 6 === 0 ? 'ember' : 'block');
    }
    hollowPatch(world, (x, z) => x >= 46 && z >= 10 && z <= 52);
    plantStage(world, garden, 27, 30, 0, 0.55);
    plantStage(world, garden, 28, 30, 2, 0.3);
    plantStage(world, garden, 31, 28, 1, 0.7);
    plantStage(world, garden, 32, 31, 3, 0.45);
    plantStage(world, garden, 26, 26, 2, 0.85);
    game.grown = garden.blooms.size + 6;
    game.bloom = garden.blooms.size;
    game.timeLeft = 167;
    game.elapsed = 73;
    game.light = 72;
    // Eye-level first-person view: stand on the ground at the south edge
    // of the bloom field and look north-east across it toward the bloom
    // wall and the Hollow — the way the game is really seen, not an
    // overview. The overview made the blocks read as huge flat squares.
    const spot = pickEyeSpot(world, [-0.85, -0.5, -0.3, -1.1, -0.65], -0.12);
    pose(game.player, spot.x, spot.y, spot.z, spot.yaw, -0.12);
    game.player.bob = 0.4;
  }

  if (name === 'house') {
    game.phase = 'play';
    hud.showHud(true);
    hud.showTitle(false);
    hud.hideEnd();
    // Bloom field north of the house so blooms read behind it.
    makeField(world, garden, 24, 42, 28, 40, 0.07, ['block', 'block', 'tide', 'sun', 'ember'], rng);
    hollowPatch(world, (x, z) => x >= 46 && z >= 10 && z <= 52);
    const L = buildHouse(world, 18, 43);
    game.grown = garden.blooms.size + 6;
    game.bloom = garden.blooms.size;
    game.timeLeft = 167;
    game.elapsed = 73;
    game.light = 72;
    // Eye-level 3/4 view from the south-east so two walls and the roof
    // edge read: house centre (19.5, 44.5), camera on clear ground at
    // (26.5, 51.5) — ground 10 there, eye ~12.6, yaw pi/4 looks
    // north-west at the house, pitch level. Straight-on from the south
    // was too close: the house filled the frame as a flat wall and the
    // roof was cut off; the first 3/4 attempt still had a grove canopy
    // hanging over the roof, now cleared.
    const camGround = world.heightAt(26, 51);
    pose(game.player, 26.5, camGround + 1.02, 51.5, Math.PI / 4, 0);
    game.player.bob = 0.4;
    void L;
  }

  if (name === 'hollow') {
    game.phase = 'play';
    hud.showHud(true);
    hud.showTitle(false);
    hud.hideEnd();
    makeField(world, garden, 18, 38, 16, 46, 0.07, ['block', 'tide', 'sun', 'ember'], rng);
    for (let z = 16; z <= 46; z++) {
      makeBloom(world, garden, 40, z, z % 5 === 0 ? 'ember' : 'block');
      if (z % 4 === 0) makeBloom(world, garden, 41, z, 'sun');
    }
    hollowPatch(world, (x, z) => x >= 43 && z >= 12 && z <= 52);
    game.grown = garden.blooms.size + 9;
    game.bloom = garden.blooms.size;
    game.timeLeft = 92;
    game.elapsed = 148;
    game.light = 43;
    const ground = world.topY(28, 46);
    pose(game.player, 28, ground + 11, 51, -0.7, -0.42);
    game.player.bob = 0.6;
  }

  if (name === 'end') {
    game.phase = 'lose';
    hud.showHud(false);
    hud.showTitle(false);
    makeField(world, garden, 18, 34, 22, 40, 0.26, ['block', 'ember'], rng);
    hollowPatch(world, (x, z) => {
      const d = Math.hypot(x - SX / 2, z - SZ / 2);
      return d > 15 || x > 38 || z < 20;
    });
    game.bloom = garden.blooms.size;
    game.grown = 118;
    game.timeLeft = 0;
    game.elapsed = 212;
    game.hollow = 60.4;
    game.light = 18;
    pose(game.player, 32, 28, 60, 0.06, -0.40);
    hud.showEnd(false, 'THE HOLLOW reached sixty percent of the island. Its roots are in everything now.', {
      bloom: game.bloom,
      grown: 118,
      hollow: 60.4,
      elapsed: 212,
    });
  }

  game.view.buildAll();
}
