# BLOOM prototype — preview only, NOT for submission

A from-scratch rebuild of the BLOOM voxel garden in a Minecraft look, built
so the user can preview it on his phone before a recorded Freebuff session
rebuilds it properly in `~/workspace/mc-test/mc-a` tomorrow.

## How to run it

```bash
cd ~/workspace/mc-test/proto
python3 -m http.server 8931
# open http://localhost:8931/ in a browser (or serve the folder any other way)
```

No build step, no CDN — three.js r149 is vendored at
`game/vendor/three.min.js`. Static files only.

## Controls

- **WASD** walk, **Space** jump, **Shift** sprint, mouse look (click to lock)
- **Left click** break block, **Right click** plant selected seed
- **1–5** choose seed (Ember / Tide / Sun / Block / Earth), **M** mute, **R** restart on the end screen
- Staged screenshot scenes: `?shot=title|play|hollow|end|house`

## What works

- Minecraft look: procedural 16×16 pixel-art texture atlas drawn on canvas
  (grass/dirt/stone/log/leaves/sand/water/planks + glow bloom tiles),
  simplex-noise hills, beaches, ocean, oak-style trees, flowers, fog, sky
  gradient with sun, directional sunlight with 1024 shadow map.
- Face-culled chunk mesher (16×16 chunks) with per-vertex ambient occlusion
  and anisotropic quad flipping, after the openworld-blocks technique.
- Full BLOOM mechanics from mc-a: seeds grow into glowing blocks,
  BLOOM goal 120 in 4:00, LIGHT rises with Sun blooms / sunstone, THE HOLLOW
  spreads from the rim and loses at 60%, Ember blooms scorch it back,
  win/lose screens + restart, HUD (BLOOM / timer / grown / HOLLOW / LIGHT),
  hotbar, title screen, pause on pointer-lock loss.
- Verified loading with zero console errors in headless Chromium; 4 staged
  screenshots in `screenshots/`.

## Revision 2026-11-28 ~19:45 WIB — rounded, compact UI (user feedback)

User said the UI ends should be rounded/oval, not square, and everything
was too big. Applied in `styles.css` + `game/src/shots.js`:
- All HUD panels, hotbar slots, title/end/pause cards, rule cards, stat
  boxes now have rounded corners (14px panels, 12px slots/cards,
  20px screen cards); bars and the big button are pill-shaped (999px).
  Borders thinned (3px → 2px), hard offset shadows replaced by soft ones.
- Whole HUD shrunk: panels 230/270px → 180/210px wide, figures 30px →
  22px, timer 34px → 26px, hotbar slots 64px → 48px, chips 18px → 14px,
  tighter spacing. Same info shown (BLOOM/timer/grown/HOLLOW/LIGHT/
  hotbar/controls).
- Staged cameras pulled back + raised (title 24→30 high, z 56→62;
  play ground+6→+10, z 38.5→44; hollow +7→+11, z 46→51; end 22→28,
  z 54→60) so blocks read smaller and more island is visible. Voxel
  blocks stay cubes — rounded applies to UI only.
- Bug found while re-shooting: headless Chrome sized the canvas
  1024×489 for a 1024×576 window (inline style from `setSize` beat the
  CSS), leaving a body-background band at the bottom. Fixed with a
  `resize` listener in `main.js`; screenshots now taken with
  chrome-headless-shell (exact 1024×576 canvas). Screenshots re-verified
  with zero console errors; all 4 retaken at 1024×576.

## Revision 2026-11-28 ~20:20 WIB — world reads like Minecraft at eye level (user: study the minecraft topic repos; world was "big flat squares")

The topics page itself has no browser voxel game (servers/launchers/bots
only), so the work re-studied the 3 cloned repos, this time for the WORLD
look (openworld-blocks `terrain.ts` layering: continent swell + hills +
detail, grove-clustered trees). Applied in `world.js` + `mesher.js` +
`shots.js` + `main.js`:
- Terrain: layered float heightfield (broad continent swell ±4.5, mid
  hills ±3, detail ±0.8) + one 3×3 blur pass before rounding, so hills
  roll instead of stepping into flat-topped plateaus; shoreline uses a
  smoothstep falloff over a more ragged coast radius (amplitude 4→5.5),
  so the coast curves instead of shelving.
- Ground variation: dirt patches (patch noise), stone outcrops on steep
  slopes, flowers clustered in meadow patches (90→160), beaches kept.
- Trees: grove-clustered via forest noise, trunks 3–6, 1-in-3 broad oaks
  (canopy radius 3), corner-trimmed canopies so they read round.
- Mesher: subtle per-column tint on grass tops (deterministic hash) so
  the ground doesn't read as one flat colour.
- Ocean softened toward the fog colour (0x2e74c9→0x6ea8d8, opacity
  0.78→0.85) — the hard electric-blue horizon line is gone.
- `?shot=play` is now a true eye-level first-person view: `pickEyeSpot`
  scores every dry grass column in the southern meadow across 5 look
  directions (clear head-height neighbourhood, long sightline over land,
  terrain near eye level mid-ground, blooms in view) with a looser
  fallback, so the camera never lands at the spawn point. Two failed
  attempts on the way: first the camera stood inside a tree canopy
  (checks used topY, which counts tree tops, and a 3-block radius —
  too strict with wide canopies), then it stood on a hilltop looking
  out to sea (long runs over water scored as views). Fixed by using
  heightAt for terrain, head-height/sightline-band tree checks, and
  ending the sightline at the shore.
- All 4 screenshots retaken at 1024×576, zero console errors.

## Revision 2026-11-28 ~20:50 WIB — studied fogleman/Craft, fixed blue grid lines + framing (user: study the minecraft topic repos)

The user pointed at https://github.com/topics/minecraft. Its top repos are
servers/launchers/bots; the actual Minecraft clone on that page is
fogleman/Craft (C + modern OpenGL, cloned at `~/workspace/mc-test/study/craft/`).
Studied `src/cube.c` (chunk meshing), `src/main.c` (`occlusion()` +
`compute_chunk()`), `src/world.c` (terrain), `shaders/block_*.glsl`, and the
16×16 `texture.png` atlas. Portable techniques applied, all as original code
(no C ported verbatim, no Craft textures copied):

- **UV inset on all tile edges (the blue-lines fix).** Craft insets every
  tile UV by `1/2048` on both edges (`a = 1/2048, b = s - 1/2048`). Our
  `tileUV` inset U correctly but added the inset OUTWARD on V
  (`v1 = 1 - row/rows + e`, `v0 = 1 - (row+1)/rows - e`), so every top
  face sampled 0.6 texels into the tile row below. For the grass top
  (row 0) the row below starts with the WATER tile — hence thin blue
  lines along one edge of every grass block. Fixed to inset inward on
  both v edges (`atlas.js`); lines are gone from all 4 shots.
- **Voxel clouds (Craft: simplex3 layer at y 64–72, > 0.75).** New CLOUD
  block + tile 18; clouds at y 22–23 from a per-layer-offset 2D fBm
  (fakes Craft's 3rd noise dimension). Rendered unlit flat white with
  no shadow casting, like Craft keying pure white as cloud. `topY`
  skips clouds so blooms/spawns never land on them.
- **Chunk meshing already matched Craft's approach** (16×16 chunks,
  faces emitted only against non-opaque neighbours, per-vertex AO from
  the 3 blocks around each corner with quad-flip on the AO diagonal,
  16×16 atlas with per-face tiles) — verified, no change needed. Craft's
  extra AO "shade" term (first opaque block above a column) and its
  flood-fill light (15-step decay from light blocks) are not ported:
  the prototype's Lambert + shadow map covers the same ground.
- **Terrain already matched Craft's layering** (two simplex layers,
  `height = f * mh` where the second layer scales amplitude; sea level
  with sand below it; spherical-canopy trees; crossed-quad plants with
  random rotation — ours are fixed-orientation, close enough).
- **Eye-spot framing fix (`shots.js`).** The old shot had tree walls
  left and right; the first fix attempt picked a shore spot facing the
  sea (all sky/water). The picker now scores framing properly: trees on
  ONE side frame the view (+), trees on BOTH sides enclose it (−),
  "open" steps only count while the ray is still over land, and
  `landAhead` requires ground ahead to stay near eye level. Debug
  harness in `/tmp/dbg/eye.mjs` (Node, imports the real modules) showed
  the picker was falling back to spawn (max run 8.5 with a ±2 sightline
  band); reverting the band to ±1 restored real picks
  (picked (25.5, 10.02, 52.5) yaw −1.1, run 26, no enclosure). The play
  shot is now an open meadow at eye level: sunflower foreground,
  rolling grass, bloom wall + Hollow mid-ground, clouds, sea horizon.
  `scoreEyeSpot`/`pickEyeSpot` are now exported from `shots.js` for
  future debugging.
- Help-line nudged right (14px → 20px) — it ran tight to the edge.
- All 4 screenshots retaken at 1024×576, zero console errors.

## Revision 2026-11-28 ~21:00 WIB — top non-mod techniques from the topics/minecraft study (user: test using the studied repos)

Applied from `TOPICS-STUDY.md` / `TOPICS-CENSUS.md` (mods excluded per
user instruction). All original code, in the prototype's style.

1. **arnis patch-scale salted noise (`world.js` Pass C).** Every surface
   material now reads its OWN low-frequency noise field (one salt per
   purpose): dirt patches 0.045/salt 101, rock 0.05/203, grass tint
   0.08/301, flowers 0.055/307 — patches tens of blocks across instead
   of per-block speckle. Top-block counts (seed 48271): grass 945, dirt
   318, stone 78, sand 1248. Rock is a **6-step ramp by 3×3 relief**
   stored per column in `topTint` (verified in Node: all 6 steps occur,
   0.66–1.00); the mesher multiplies stone top faces by it. First
   version made a giant flat grey slab (rockPatch > 0.45 on flat ground,
   167 stone tops) — tightened to rockPatch > 0.55 AND slope >= 1, and
   the ramp remapped so relief 1..6 covers all 6 steps.
2. **arnis per-chunk 256-entry height cache (`world.js`).**
   `chunkHeights` (4×4 chunks × 256) is built after Pass B; `heightAt`
   reads it, so terrain/tree/shore/shot passes all hit one contiguous
   array per chunk. Verified in Node: 0 mismatches vs the heights array.
   Honest note: lookups were already O(1) array reads — the win is
   locality plus one canonical path, not a speed fix.
3. **Monocraft pixel-grid font (`game/src/pixelfont.js`, `hud.js`).**
   Glyphs vendored from `study/monocraft/src/characters.json` (42
   glyphs: digits, A-Z, `: % / . -` space; 5×7 maps). The four big HUD
   figures (BLOOM, timer, HOLLOW, LIGHT) render as pixel canvases with
   the hard offset shadow, suffix at a smaller scale (91/120, 2:47,
   20%, 72/100). **Kept — reads cleanly and looks authentically
   Minecraft.** Small inline numbers (grown count, hotbar counts) stay
   in DOM text: pixel glyphs at a readable scale don't fit those slots.
4. **hematite/HopsonCraft baked lighting (`mesher.js`).** Face shades
   set to hematite's constants (top 1.0, N/S 0.8, E/W 0.6, down 0.5),
   plus a gentle per-vertex sky-light proxy — how far below the column
   top the vertex sits (3% per block, max 20%). Shadow map untouched.
   **Kept — cliff faces show a gradient, nothing muddy.**
- Eye-spot picker (`shots.js`): the standing spot must now be GRASS
  (was grass-or-dirt) and a "green ahead" score term prefers views over
  meadow, so the play shot isn't a dirt patch.
- All 4 screenshots retaken at 1024×576, zero console errors in all 4
  (the log's ERROR lines are Chrome-internal D-Bus/SwiftShader noise).

## Revision 2026-11-28 ~21:15 WIB — house scene (`?shot=house`)

The user asked to play the game, build a house, and send a screenshot —
but the cloud browser cannot place or break blocks (pointer lock never
activates there, so mouse clicks are not processed by the game). The
house is therefore built through the game's own world data, the way a
player would place blocks, and rendered by the real game — NOT faked in
the screenshot.

- `buildHouse(world, 18, 43)` in `game/src/shots.js`: levels the 4×4
  footprint to its highest column (L=11, dirt/grass fill), clears
  trees/flowers/spires above the leveled ground and in a wide margin
  (a real builder clears the build site), then places 3-high PLANKS
  perimeter walls, a flat PLANKS roof at L+4, and a 1-wide 2-high door
  gap on the south wall.
- New staged scene `?shot=house`: bloom field north of the house,
  Hollow patch on the east rim (HUD reads 20%), same staged numbers
  as play (27 blooms, 33 grown, 2:47, LIGHT 72).
- Camera framing took 3 tries: straight-on from the south was too
  close (house filled the frame as a flat wall, roof cut off); the
  first 3/4 view from the south-east still had a grove canopy hanging
  over the roof — the margin clear was widened and the camera pulled
  back to (26.5, 51.5), yaw pi/4, pitch level. The final shot shows
  two plank walls, the roof edge, and the door gap, eye-level.
- Screenshot `screenshots/house.jpg` (1024×576, zero console errors).
  `2-play.jpg` is untouched.

## Still rough

- Shadows are correct but the 1024 map over a 96-unit ortho box is coarse;
  on a real GPU a 2048 map would look better (kept at 1024 because
  SwiftShader renders shadowed scenes at ~1 fps — real GPUs are fine).
- No day/night cycle (fixed daylight), no caves.
- Sounds are tiny WebAudio bleeps, not the mc-a sound set.

## Files

- `index.html`, `styles.css` — shell + blocky daylight UI
- `game/src/noise.js` — seeded RNG + 2D simplex noise / fBm
- `game/src/atlas.js` — procedural texture atlas
- `game/src/blocks.js` — block defs + seeds + constants
- `game/src/world.js` — 64×64 terrain gen (hills, trees, spires, Hollow rim)
- `game/src/mesher.js` — chunk mesher with AO
- `game/src/player.js` — movement + DDA raycast
- `game/src/garden.js` — seed growth, bloom halos, Ember scorch
- `game/src/hud.js`, `game/src/audio.js`, `game/src/shots.js`, `game/src/main.js`
- `game/src/pixelfont.js` — Monocraft 5×7 pixel glyphs + canvas renderer for the HUD figures
- `game/vendor/three.min.js` — copied from mc-a (MIT, Three.js r149)
- `screenshots/1-start.jpg`, `2-play.jpg`, `3-hollow.jpg`, `4-end.jpg`, `house.jpg`
