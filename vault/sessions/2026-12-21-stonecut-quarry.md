# 2026-12-21 — Minecraft map reworked into Stonecut Quarry

- Map id `minecraft` -> `stonecut_quarry` ("Stonecut Quarry" / "Taşkesen Ocağı").
  Legacy id kept: `MAP_ID_ALIASES` + `resolveMapId` in js/arena.js (Arena ctor,
  rebuild, game.selectMap, console `sv_selectmap`); server lobby payload maps it too.
- Dropped the special `buildMinecraft` path (grass/dirt layers, grid lines, block
  trees, house, pond, torches). The map now uses the standard build: red/blue team
  floor, `GAMEPLAY_LAYOUTS.stonecut_quarry` (QUARRY_BLOCKS: ashlar, timber cribs,
  ore carts, corner terraces + steps; mirrored on both axes), themed parkour.
- Art: js/map-art/rework-stonecut_quarry.js (carved benches, twin guyed derricks,
  block stacks, cart rails, floodlights, team bunting, sign, cover skins, paving decal).
  Backdrop theme `voxel` became `quarry` (benched hills, no grass, cypress).
- Draws (sync arena build): 143 -> 38 (+7 art, +2-3 backdrop).
- Not done: desktop 1280x720 browser shots (headless renderer OOM-killed under the
  shared memory limit while 7 agents ran browsers).
- Stored `mapMastery.minecraft` folds into `stonecut_quarry` (js/map-mastery.js).

## Playtest pass (same day)
- Fixed: the generic wall banners and light strips floated at 10-17 m (walls are
  invisible); `wallDecor: false` on the map skips them in `buildProps` (test in
  tests/map-art.test.mjs). Other maps still have them: same floating look on
  every open-air map, worth a shared fix later.
- Fixed: z-fighting on crib tops, cart rims and the yellow step/terrace noses.
- Backdrop `quarry` slabs are jittered, turned and resized so the hills stop
  reading as a voxel grid.
- Desktop 1280x720 now measured: ~83 calls/frame (arena ~77). Phone arena ~69.
- Legacy `minecraft` id checked in the browser: selectMap('minecraft') opens
  stonecut_quarry.
