# MAKECRAFT

A Minecraft-style voxel garden game. Plant seeds on soil and they swell
into glowing blocks — reach **120 BLOOM** before the timer runs out,
while **THE HOLLOW** spreads from the rim and **LIGHT** feeds growth.

## Play

```bash
python3 -m http.server 8000
# open http://localhost:8000/ in a browser
```

No build step, no CDN — three.js r149 is vendored at
`game/vendor/three.min.js`. Static files only.

## Controls

- **WASD** walk, **Space** jump, **Shift** sprint, mouse look (click to lock)
- **Left click** break block, **Right click** plant selected seed
- **1–5** choose seed (Ember / Tide / Sun / Block / Earth), **M** mute,
  **R** restart on the end screen

## How it looks like Minecraft

- Procedural 16×16 pixel-art texture atlas drawn on canvas
- Simplex-noise terrain with rolling hills, beaches, ocean, trees, flowers
- Face-culled chunk mesher (16×16 chunks) with per-vertex ambient occlusion
- Directional sunlight with shadows, fog, sky gradient, voxel clouds
- Pixel-grid font for the HUD figures

## What it learned from

Study of the repos on https://github.com/topics/minecraft — notably
[fogleman/Craft](https://github.com/fogleman/Craft) (chunk meshing, UV
inset, voxel clouds), [louis-e/arnis](https://github.com/louis-e/arnis)
(patch-scale noise, per-chunk height cache),
[jairemanuels/openworld-blocks](https://github.com/jairemanuels/openworld-blocks)
(terrain layering, AO mesher),
[IdreesInc/Monocraft](https://github.com/IdreesInc/Monocraft) (pixel font)
and [CaffeineMC/sodium](https://github.com/CaffeineMC/sodium) (meshing).
Original code throughout — nothing copied verbatim, no mod code used.

## Note

This is a preview build. The make.fun `make-minecraft-01` bounty entry is
built separately in a recorded Freebuff session.
