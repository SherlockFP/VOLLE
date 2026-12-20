# Map review and map-definition contract

Status: 2026-12-20. Owner direction: many good maps (CS/Source-style variety),
bigger maps, cheap enough for phones. No map is removed from rotation; weak maps
get improved or upscaled instead.

## How to add a map (contract)

A dodgeball map is four pieces. Only the first is required.

1. **Registry entry**: `MAPS` in `js/arena.js`, plus the id in
   `DODGEBALL_MAPS` in `js/sports.js` (that list drives the map picker and the
   arena tests, which build every listed map).
   - Required: `name`, `courtWidth`/`courtLength` **or** `playArea`, `wallHeight`,
     `ceilingHeight` (0 = open air), `floorRed`, `floorBlue`, `wallColor`,
     `skyTop`, `skyBottom`, `fogColor`, `weather`.
   - Common: `openAir`, `openSides`, `size`, `sky: { horizonColor, sun, sunColor, cloudAmount }`,
     `spectator: { bounds, stands }`, `gameplay: { mechanics, fallDeathY, playerSpawnZ, symmetric }`,
     `callouts` (named zones shown on in-world signs), `ambientParticles`,
     `floorMaterial`. `ensureMapMetadata()` fills defaults for anything missing.
   - `hiddenFromRotation: true` hides a map from random rotation, the vote, the
     console `map` command and the picker (practice-only maps use it).
2. **Gameplay layout** (`GAMEPLAY_LAYOUTS[mapId]` in `js/arena.js`): pure,
   RNG-free cover. Use `mirrorXZ(x, z, entry)` for every entry so both teams and
   both wings are identical. Entry kinds: `blocks` (solid boxes,
   `{ halfWidth, halfDepth, height, style }`), `columns` (solid cylinders,
   `{ radius, height, style }`), `decks` (one-way platforms), `rails`.
   Tops up to `SOLID_TOP_STANDABLE_MAX` (4.5 m) become standable.
   Cover and parkour are always built in matches (`MAP_PROPS_CHANCE = 1` in
   `js/game.js`; it was 30 % before 2026-12-20). The `props` flag still syncs
   host -> client, so an open-court variant remains possible. Any randomness
   must be purely decorative scenery, seeded from the map id.
3. **Parkour theme** (`PARKOUR_THEMES[mapId]`): style + colours; the climbable
   step/ledge/perch chain is generated per quadrant. Set `anchor: { x, z }` if
   it lands on your cover.
4. **Scenery** (`js/map-art/`): a builder `(ctx) => void` registered in
   `IDENTITY_BUILDERS` (`js/map-art/index.js`). Use `kit.js`: `GeoBatch`
   (merge many parts of one material into one mesh), `instanced(...)` (repeated
   props), `canvasTexture` (drawn once), the shared `uArtTime` uniform for
   animation (no per-frame JS). Backdrop (skyline/terrain outside the court) is
   `MAP_BACKDROPS` + `js/map-art/backdrop.js`, capped at
   `BACKDROP_DRAW_CALL_BUDGET` (8) calls.

### Collision rules
- Every solid prop goes through `arena._addSolidBox` / `arena._addSolidColumn`
  (exact extents; ball sweeps them, players stand on tops, bots walk around).
  Never call `addCollidable` for map props. Soft/decorative in-court meshes must
  be marked with `arena._passThrough(obj)`; `tests/arena-solid-props.test.mjs`
  fails otherwise.
- Colliders must be placed deterministically (`mapRandom(mapId)`), never with
  `Math.random`, so lobby clients agree.
- Colliders are static after the build: the broadphase grid
  (`buildColliderGrid`, `arena.getNearbyCollidables(position, reach)`) is built
  lazily from `arena.collidables` and is rebuilt only when that list is replaced
  or grows. Do not move a collider's `pos`/extents at runtime.

### Size knob
Set `playArea: { halfWidth, halfDepth }` (metres from the centre spot; depth
is the team axis z) instead of `courtWidth`/`courtLength`. It is clamped to
20..300 m full extent (`MAP_LIMITS` in `js/map-config.js`). Everything derives
from it: `arena.bounds` (player, bot and ball clamps), walls/floor, spectator
bounds, bot walk limits, spawn depth (`gameplay.playerSpawnZ` is clamped to
`courtLength/2 - 3`; omit it to spawn at a third of the length) and the fog floor
(fog far is at least 1.1 x the court diagonal so the far end stays readable).
`tests/arena-solid-props.test.mjs` builds a 220 x 280 m court and runs a bot on it.

Caveats on big courts:
- Layout entries are absolute coordinates: scale them with the court yourself.
- The sun shadow frustum is fixed at +/-40 m around the centre
  (`js/renderer.js`), so props far from the centre get no shadow.
- The ball's speed does not scale; a deep court means longer flights.

### Draw-call budget (phone)
Target <= ~120 draw calls in a match on Low/Medium for the whole frame
(court + props + scenery + players + HUD-in-3D). Rules of thumb:
- One mesh per material per prop family: merge with `GeoBatch` /
  `mergeGeometries`, or `instanced()` for repeats (seats, lamps, crates, trees).
- `matrixAutoUpdate = false` + `updateMatrix()` once for static meshes.
- Only key objects cast shadows (cover blocks, landmark); scenery does not.
- Measure: `?debug=1`, `r = __volle.renderer.renderer; r.info.autoReset = false;
  r.info.reset()`, wait N frames, `r.info.render.calls / N`.
