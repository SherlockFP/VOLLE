# 2026-12-21 — Crystal Cave rework

- Map `crystal` rebuilt around one idea, `split-geode`: two geode halves (full cover) straddle the net at x = +-14,
  tall crystal clusters at (+-8, +-16) frame a ~12 m centre lane, waist-high shards at (+-26, +-8) and (+-14, +-32),
  and a stepped crystal terrace (1.2 m step + 2.4 m ledge) in each back corner. Mirrored on both axes.
- Layout data: `GAMEPLAY_LAYOUTS.crystal` (keys `crystals` / `terraces`), built by `Arena.buildCrystalProps`
  (6 instanced part families, every tier, exact colliders, parts inside collider + under its top).
  The old random shards (`buildCrystalProps` + `_buildDecorations` crystal branch) are gone.
- Identity art: `js/map-art/rework-crystal.js` (centre geode decal, floating crystal heart at ball-drop height + 6 m (~18 m), crystal spires
  behind each back line) = 3 draws. Lighting preset `MAP_LIGHTING.crystal`; pastel parkour colours.
- Draws (arena + art + backdrop meshes): 54 -> 54 on Low and Medium. Tests: map-layouts covers crystal
  (symmetry, lane, spawns, honest parts, solid tops).
- Not done: STATUS.md not touched (parallel map reworks merge there); desktop screenshots depend on free memory.
- Playtest pass: the heart (was at 14 m, spanning 9.6-18.4 m) swallowed the opening ball drop at (0, 12, 0); raised it
  above the drop (tests/crystal-rework.test.mjs guards this) and mirrored the back-line spire scatter.
  Desktop 1280x720 screenshots taken via the touch code path (plain desktop headless Chromium is OOM-killed here, every map).
