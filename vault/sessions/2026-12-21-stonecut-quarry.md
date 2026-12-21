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
