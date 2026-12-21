# 2026-12-21 — Ice Palace (`ice`) rework

Weak-map pass ("Zayıf haritaları düzelt"), one agent per map in parallel worktrees.

## Done
- Layout `GAMEPLAY_LAYOUTS.ice` (idea `frozen-arches`), mirrored on both axes:
  ice pillars (r 1.5, 8 m) by the net, a frozen arch over each wing lane
  (legs + lintel slab 5.2-7.4 m, walk and throw beneath), back-corner ice
  terraces (2.4 m) with a 1.2 m step, waist ice blocks by the net and in front
  of each spawn row. Visuals: new instanced styles `ice-*` in
  `_buildLandmarkProp` (`putIcePropParts`), families `hex` / `hexcone`.
  `_buildLandmarkProp` now passes `entry.bottom` to `_addSolidBox`.
- Slippery only on 6 marked ice patches (hazard zones `kind: 'ice'`, config
  `icePatches`), no longer the whole court. `player.js` uses the slippery
  factor on `config.slippery` OR inside an ice patch. Bots ignore slipperiness
  (unchanged, as before).
- Fog/contrast: fogColor 0xb4cde2, MAP_LIGHTING.ice fog 120-460, sun from the
  east on z = 0 (same light for both teams), presentation profile with low
  bloom. Removed floating ceiling icicles, random floor shards, random wall
  spikes and (for `ice` only) the exterior crystal cones.
- Art `js/map-art/rework-ice.js`: Palace of spires (west), Glacier Seat
  (east), ice gates lit in team colour behind each back line, crystal
  clusters, court decal painting the ice patches. One landmark mesh (baked
  sun shading, MeshBasic) + decal.
- Draw calls (scene graph, low): arena 41 -> 41, + art 2, + backdrop 2 (43 -> 45).
  In-browser phone low, frozen court: ~318-334 -> ~328-334.
- Tests: map-layouts (ice in honesty test), map-mechanics (ice patches test),
  arena-config updated.

## Pending / known
- STATUS.md not edited here (parallel agents); merge this log into STATUS.
- Bots are not slowed/slid by ice patches.
- The 12 generic bobbing ambient spheres (every map) cost 12 draw calls; worth instancing.

## Playtest pass (adversarial review)
- Checked: 144 homing-ball shots around every ice prop (no stuck ball, no ball out of bounds), player drops on pillars/arches/lintel (slides off, no perch), walking and jumping under the lintel, ice patch slide (5.2 m vs 2.5 m on firm floor), 6-bot 100 s match (every bot moving, longest stop 2 s, no one out of bounds), phone + desktop + low-tier screenshots.
- Fixed: removed the random frost smears on the side lines of the court decal. They were not mirrored and looked like extra ice patches. Now only the slippery patches are white.
- Open: bots still ignore ice patches (same as the old whole-map slippery).
