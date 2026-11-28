// BLOOM prototype — a Minecraft-looking voxel garden. Boots the renderer,
// daytime sky, island, first-person player, the garden of seeds that become
// blocks, and the run itself (title, play, win/lose, restart).

import { GOAL, HOLLOW_LIMIT, ROUND_SECONDS, SEEDS, AIR, GRASS, DIRT, STONE, HOLLOW, CRYSTAL, BLOOM, EMBER, TIDE, SUN, isBloomBlock } from './blocks.js';
import { World, SX, SZ, SEA } from './world.js';
import { WorldView } from './mesher.js';
import { createAtlas } from './atlas.js';
import { Player } from './player.js';
import { Garden } from './garden.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe5f5, 55, 170);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 400);

const sky = createSky();
scene.add(sky);

// Daylight: warm sun with a 1024 shadow map, cool sky fill.
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x8a7a5a, 0.75);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 1.15);
sun.position.set(38, 62, 22);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -48;
sun.shadow.camera.right = 48;
sun.shadow.camera.top = 48;
sun.shadow.camera.bottom = -48;
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 180;
sun.shadow.bias = -0.0006;
sun.shadow.camera.updateProjectionMatrix();
scene.add(sun);
scene.add(sun.target);
const fill = new THREE.DirectionalLight(0x9db8e8, 0.25);
fill.position.set(-30, 20, -25);
scene.add(fill);

// Ocean plane beyond the island, at the dropped water-line height.
// Softened toward the fog colour so the horizon doesn't read as a hard
// electric-blue line.
const ocean = new THREE.Mesh(
  new THREE.PlaneGeometry(600, 600),
  new THREE.MeshLambertMaterial({ color: 0x6ea8d8, transparent: true, opacity: 0.85 }),
);
ocean.rotation.x = -Math.PI / 2;
ocean.position.set(SX / 2, SEA + 0.88, SZ / 2);
scene.add(ocean);

const atlas = createAtlas();
const sound = new Sound();
const hud = new Hud();

const input = { forward: false, back: false, left: false, right: false, jump: false, sprint: false };

const game = {
  phase: 'title',
  shot: new URLSearchParams(window.location.search).get('shot') || '',
  frozen: false,
  timeLeft: ROUND_SECONDS,
  elapsed: 0,
  light: 68,
  hollow: 0,
  bloom: 0,
  grown: 0,
  crystalLight: 0,
  seedIndex: 3,
  inventory: { seeds: [8, 8, 6, 8], earth: 6 },
  cooldown: { break: 0, plant: 0, hollowPulse: 0 },
  spreadAcc: 0,
  hollowCols: 0,
  totalCols: 0,
  world: null,
  view: null,
  player: null,
  garden: null,
  highlight: null,
};

function createSky() {
  const geometry = new THREE.SphereGeometry(300, 32, 20);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x4f8fd0) },
      midColor: { value: new THREE.Color(0x9cc8ea) },
      horizonColor: { value: new THREE.Color(0xd8ecf7) },
      sunDir: { value: new THREE.Vector3(0.45, 0.62, 0.3).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 color = mix(horizonColor, midColor, smoothstep(0.0, 0.25, h));
        color = mix(color, topColor, smoothstep(0.18, 0.7, h));
        float glow = pow(max(dot(vDir, sunDir), 0.0), 6.0);
        color += vec3(1.0, 0.9, 0.6) * glow * 0.35;
        float disc = pow(max(dot(vDir, sunDir), 0.0), 600.0);
        color += vec3(1.0, 0.95, 0.75) * disc * 2.0;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function buildWorld(seed) {
  if (game.view) {
    scene.remove(game.view.group);
    game.view.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
  }
  game.world = new World(seed);
  game.view = new WorldView(game.world, scene, atlas.texture);
  game.totalCols = game.world.totalCols;
  if (!game.garden) {
    game.garden = new Garden(scene, game.world, (x, z) => game.view.markColumnDirty(x, z));
  } else {
    game.garden.reset(game.world);
    game.garden.onChange = (x, z) => game.view.markColumnDirty(x, z);
  }
  if (!game.player) {
    game.player = new Player(game.world);
  } else {
    game.player.setWorld(game.world);
  }
  if (!game.highlight) {
    const box = new THREE.BoxGeometry(1.005, 1.005, 1.005);
    const edges = new THREE.EdgesGeometry(box);
    const material = new THREE.LineBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.8 });
    game.highlight = new THREE.LineSegments(edges, material);
    game.highlight.visible = false;
    scene.add(game.highlight);
    box.dispose();
  }
}

function resetRun(seed) {
  buildWorld(seed);
  game.timeLeft = ROUND_SECONDS;
  game.elapsed = 0;
  game.light = 68;
  game.hollow = 0;
  game.bloom = 0;
  game.grown = 0;
  game.crystalLight = 0;
  game.seedIndex = 3;
  game.inventory = { seeds: [8, 8, 6, 8], earth: 6 };
  game.spreadAcc = 0;
  game.cooldown = { break: 0, plant: 0, hollowPulse: 0 };
  game.hollowCols = 0;
  game.player.yaw = 0;
  game.player.pitch = -0.12;
}

function startGame() {
  sound.unlock();
  hud.showTitle(false);
  hud.hideEnd();
  hud.showPause(false);
  hud.showHud(true);
  resetRun((Math.random() * 1e9) | 0);
  game.phase = 'play';
  requestLock();
  hud.toast('Plant seeds. Reach 120 before dusk.', 'good');
}

function endGame(win, reason) {
  if (game.phase !== 'play') return;
  game.phase = win ? 'win' : 'lose';
  game.highlight.visible = false;
  if (document.pointerLockElement) document.exitPointerLock();
  hud.showHud(false);
  hud.showEnd(win, reason, {
    bloom: game.bloom,
    grown: game.grown,
    hollow: game.hollow,
    elapsed: game.elapsed,
  });
  if (win) sound.win();
  else sound.lose();
}

function requestLock() {
  if (game.shot) return;
  if (document.pointerLockElement !== canvas) {
    const promise = canvas.requestPointerLock();
    if (promise && promise.catch) promise.catch(() => {});
  }
}

/* ---------------- actions ---------------- */

function breakBlock() {
  if (game.phase !== 'play') return;
  const hit = game.player.raycast(7);
  if (!hit) return;
  const block = game.world.get(hit.x, hit.y, hit.z);
  if (block === HOLLOW) {
    hud.toast('The Hollow will not yield to bare hands', 'bad');
    sound.deny();
    game.cooldown.break = 0.35;
    return;
  }
  const world = game.world;

  if (block === CRYSTAL) {
    game.crystalLight = Math.min(36, game.crystalLight + 9);
    game.inventory.seeds = game.inventory.seeds.map((n) => Math.min(99, n + 1));
    hud.toast('Sunstone shard — LIGHT rises for good', 'good');
    sound.hiss();
    world.set(hit.x, hit.y, hit.z, AIR);
    game.world.crystals = game.world.crystals.filter(
      (c) => !(c.x === hit.x && c.y === hit.y && c.z === hit.z),
    );
  } else if (isBloomBlock(block)) {
    const bloom = game.garden.removeBloom(hit.x, hit.z);
    if (bloom) {
      const seedIndex = SEEDS.findIndex((s) => s.id === bloom.type);
      if (seedIndex >= 0) game.inventory.seeds[seedIndex] = Math.min(99, game.inventory.seeds[seedIndex] + 2);
      hud.toast('Bloom harvested for two seeds', 'good');
    }
    world.set(hit.x, hit.y, hit.z, AIR);
    world.setState(hit.x, hit.z, 0);
  } else {
    world.set(hit.x, hit.y, hit.z, AIR);
    game.inventory.earth = Math.min(99, game.inventory.earth + 1);
    if (Math.random() < 0.5) {
      const which = (Math.random() * SEEDS.length) | 0;
      game.inventory.seeds[which] = Math.min(99, game.inventory.seeds[which] + 1);
    }
  }

  game.view.markColumnDirty(hit.x, hit.z);
  game.bloom = game.garden.blooms.size;
  sound.breakBlock();
  game.cooldown.break = 0.26;
}

function plantSeed() {
  if (game.phase !== 'play') return;
  const hit = game.player.raycast(7);
  if (!hit) return;
  if (hit.ny !== 1) {
    hud.toast('Plant on the top of a block', 'bad');
    game.cooldown.plant = 0.3;
    return;
  }

  const world = game.world;

  if (game.seedIndex === 4) {
    placeEarth(hit);
    game.cooldown.plant = 0.22;
    return;
  }

  if (game.inventory.seeds[game.seedIndex] <= 0) {
    hud.toast('No seeds left — break ground or harvest a bloom', 'bad');
    sound.deny();
    game.cooldown.plant = 0.35;
    return;
  }

  const x = hit.x;
  const z = hit.z;

  if (world.state(x, z) === 1) {
    world.reclaim(x, z);
    game.view.markColumnDirty(x, z);
    sound.hiss();
    hud.toast('Purged a hollow plot', 'good');
  }

  const y = world.topY(x, z) + 1;
  const problem = game.garden.canPlant(x, y, z);
  if (problem) {
    hud.toast(problem, 'bad');
    game.cooldown.plant = 0.3;
    return;
  }

  game.inventory.seeds[game.seedIndex] -= 1;
  game.garden.plant(x, y, z, game.seedIndex);
  sound.plant();
  game.cooldown.plant = 0.2;
}

function placeEarth(hit) {
  if (game.inventory.earth <= 0) {
    hud.toast('No earth — break blocks to gather it', 'bad');
    sound.deny();
    game.cooldown.plant = 0.35;
    return;
  }
  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (game.world.get(x, y, z) !== AIR) return;
  const p = game.player.pos;
  const overlaps =
    p.x + 0.3 > x && p.x - 0.3 < x + 1 &&
    p.z + 0.3 > z && p.z - 0.3 < z + 1 &&
    p.y + 1.8 > y && p.y < y + 1;
  if (overlaps) {
    hud.toast('You are standing there', 'bad');
    return;
  }
  game.world.set(x, y, z, DIRT);
  game.view.markColumnDirty(x, z);
  game.inventory.earth -= 1;
  sound.breakBlock();
  game.cooldown.plant = 0.22;
}

/* ---------------- simulation ---------------- */

function killSeedsAt(x, z) {
  for (let i = game.garden.seeds.length - 1; i >= 0; i--) {
    const seed = game.garden.seeds[i];
    if (seed.x === x && seed.z === z) {
      scene.remove(seed.mesh);
      game.garden.seeds.splice(i, 1);
    }
  }
}

function spreadHollow(dt) {
  const world = game.world;
  const lightBrake = 1.24 - game.light / 165;
  const rate = (0.72 + game.elapsed * 0.0175) * lightBrake;
  game.spreadAcc += dt * rate;
  while (game.spreadAcc >= 1) {
    game.spreadAcc -= 1;
    if (world.hollowCols.length === 0) break;
    let placed = false;
    for (let attempt = 0; attempt < 8 && !placed; attempt++) {
      const key = world.hollowCols[(Math.random() * world.hollowCols.length) | 0];
      const hx = key % SX;
      const hz = (key / SX) | 0;
      if (world.state(hx, hz) !== 1) continue;
      const options = world.neighbouringWild(hx, hz);
      if (options.length === 0) continue;
      const [nx, nz] = options[(Math.random() * options.length) | 0];
      killSeedsAt(nx, nz);
      world.hollowify(nx, nz, 3);
      game.view.markColumnDirty(nx, nz);
      placed = true;
    }
  }
}

function updateLight(dt) {
  const sunBlooms = game.garden.countByType('sun');
  const target = Math.max(6, Math.min(100, 24 + sunBlooms * 7 + game.crystalLight - game.hollow * 0.22));
  game.light += (target - game.light) * Math.min(1, dt * 1.1);
}

function updatePlay(dt) {
  if (game.frozen) return;
  game.elapsed += dt;
  game.timeLeft -= dt;

  game.cooldown.break = Math.max(0, game.cooldown.break - dt);
  game.cooldown.plant = Math.max(0, game.cooldown.plant - dt);

  if (mouse.left && game.cooldown.break <= 0) breakBlock();
  if (mouse.right && game.cooldown.plant <= 0) plantSeed();

  const fell = game.player.update(dt, game.phase === 'play' ? input : {});
  if (fell) hud.toast('The dark spat you back onto the island', 'bad');

  updateLight(dt);
  spreadHollow(dt);

  game.garden.update(dt, {
    light: game.light,
    onGrow: (seed) => {
      game.grown += 1;
      const which = (Math.random() * SEEDS.length) | 0;
      game.inventory.seeds[which] = Math.min(99, game.inventory.seeds[which] + 1);
      if (game.grown === 1) hud.toast('Your first bloom opens', 'good');
      sound.grow();
    },
  });

  const bloomNow = game.garden.blooms.size;
  if (bloomNow > game.bloom && bloomNow === Math.floor(GOAL * 0.5)) hud.toast('Halfway. The Hollow feels it.', 'good');
  game.bloom = bloomNow;
  game.hollow = game.world.hollowFraction() * 100;
  game.hollowCols = game.world.hollowCols.length;

  if (game.bloom >= GOAL) {
    endGame(true, 'One hundred and twenty blooms hold the dark at bay. The island is a garden again.');
    return;
  }
  if (game.hollow >= HOLLOW_LIMIT) {
    endGame(false, 'THE HOLLOW reached sixty percent of the island. Its roots are in everything now.');
    return;
  }
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    endGame(false, `Dusk arrived with only ${game.bloom} blooms open. The light went out one seed at a time.`);
  }
}

function updateHighlight() {
  if (game.phase !== 'play') {
    game.highlight.visible = false;
    return;
  }
  const hit = game.player.raycast(7);
  if (!hit) {
    game.highlight.visible = false;
    return;
  }
  game.highlight.visible = true;
  game.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
}

/* ---------------- input ---------------- */

const mouse = { left: false, right: false };

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (code === 'KeyW') input.forward = true;
  if (code === 'KeyS') input.back = true;
  if (code === 'KeyA') input.left = true;
  if (code === 'KeyD') input.right = true;
  if (code === 'Space') {
    input.jump = true;
    if (game.phase === 'play') event.preventDefault();
  }
  if (code === 'ShiftLeft' || code === 'ShiftRight') input.sprint = true;

  if (code.startsWith('Digit')) {
    const n = Number(code.slice(5));
    if (n >= 1 && n <= 5) {
      game.seedIndex = n - 1;
      sound.unlock();
      sound.click();
    }
  }

  if (code === 'KeyM') {
    const muted = sound.toggleMute();
    hud.toast(muted ? 'Sound off' : 'Sound on');
  }

  if (code === 'KeyR' && (game.phase === 'win' || game.phase === 'lose')) {
    startGame();
  }

  if (code === 'Enter' && game.phase === 'title') {
    startGame();
  }
});

window.addEventListener('keyup', (event) => {
  const code = event.code;
  if (code === 'KeyW') input.forward = false;
  if (code === 'KeyS') input.back = false;
  if (code === 'KeyA') input.left = false;
  if (code === 'KeyD') input.right = false;
  if (code === 'Space') input.jump = false;
  if (code === 'ShiftLeft' || code === 'ShiftRight') input.sprint = false;
});

window.addEventListener('blur', () => {
  input.forward = input.back = input.left = input.right = input.jump = input.sprint = false;
  mouse.left = mouse.right = false;
});

canvas.addEventListener('mousedown', (event) => {
  if (game.phase !== 'play') return;
  if (document.pointerLockElement !== canvas) return;
  if (event.button === 0) {
    mouse.left = true;
    breakBlock();
  }
  if (event.button === 2) {
    mouse.right = true;
    plantSeed();
  }
});

window.addEventListener('mouseup', (event) => {
  if (event.button === 0) mouse.left = false;
  if (event.button === 2) mouse.right = false;
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('mousemove', (event) => {
  if (game.phase !== 'play' || document.pointerLockElement !== canvas) return;
  game.player.look(event.movementX, event.movementY);
});

document.addEventListener('pointerlockchange', () => {
  if (game.phase === 'play' && document.pointerLockElement !== canvas && !game.shot) {
    game.phase = 'paused';
    hud.showPause(true);
    mouse.left = mouse.right = false;
  }
});

document.getElementById('start-button').addEventListener('click', () => startGame());
document.getElementById('restart-button').addEventListener('click', () => startGame());
document.getElementById('resume-button').addEventListener('click', () => {
  hud.showPause(false);
  game.phase = 'play';
  requestLock();
});
document.getElementById('pause').addEventListener('click', (event) => {
  if (event.target.id === 'pause') {
    hud.showPause(false);
    game.phase = 'play';
    requestLock();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ---------------- boot ---------------- */

resetRun(48271);
hud.showHud(false);
hud.showTitle(true);

const clock = new THREE.Clock();
let frames = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (game.phase === 'play') updatePlay(dt);
  else if (game.phase === 'title') game.player.pitch = -0.16;

  game.view.flushDirty(2);
  updateHighlight();

  const eye = game.player.eye();
  camera.position.copy(eye);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = game.player.yaw;
  camera.rotation.x = game.player.pitch;

  if (game.phase !== 'title') {
    game.bloom = game.garden.blooms.size;
    game.hollow = game.world.hollowFraction() * 100;
  }
  hud.update(game, game.seedIndex, game.inventory);

  sky.position.copy(camera.position);
  renderer.render(scene, camera);

  frames += 1;
  if (game.shot && frames > 6) window.__shotReady = true;
}

window.__bloom = {
  game, scene, camera, renderer, hud, sound,
  api: { startGame, breakBlock, plantSeed, endGame, resetRun },
};

const shot = game.shot;
if (shot) {
  const { stageShot } = await import('./shots.js');
  stageShot(shot, window.__bloom);
}

animate();
