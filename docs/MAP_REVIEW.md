# Map review and map-definition contract

Status: 2026-12-20. Owner direction: many good maps (CS/Source-style variety),
bigger maps, cheap enough for phones. No map is removed from rotation; weak maps
get improved or upscaled instead.

## Survey (2026-12-20)

Method: real app (`?debug=1`), solo bot match, every dodgeball map loaded with
cover on, iPhone 13 landscape (844x390), quality Medium, Chromium/SwiftShader.
"Frame calls" = `renderer.info.render.calls` averaged over 20 frames from the
red spawn, including shadow pass, bloom, bots, ball, VFX and HUD-in-3D. It is
noisy (+-40: view direction, how many bots are alive, hit/death debris), so
the deterministic column is "arena draws": drawable meshes the synchronous
arena build leaves in the scene (court, walls, props, layout, parkour; the
lazily loaded map-art/backdrop/GLB decor add ~5-12 more per map).
Totals over the 36 maps: arena draws **5411 -> 2272**; average frame calls
**283 -> ~224**. On Low (no shadows/bloom): subway 111, casino 169,
beach/harbor ~189.

What remains above the 120-call phone target is mostly not map geometry:
- bots: ~12 meshes each (+ shadow + outline), ~50 calls for 4 bots (js/bot.js);
- hit/death debris and speed-line VFX: one mesh per particle, up to ~70
  transient calls after a KO (js/game.js / js/ball.js; candidate for one
  InstancedMesh per effect);
- the shadow pass (~30 casters, mostly bots) on Medium/High.

Bots were checked headless on all 36 maps (4 medium bots, 30 s at 60 Hz, a
ball wandering the court): every bot kept moving (41-99 m travelled), was
still for 3 s in at most 4 of 10 windows (waiting on the ball, as designed),
never ended up inside a prop and never left the court. In the real-app
survey runs bots claimed the ball and scored while maps were switched under
them (blue reached 5-0); per-map throw counts were not recorded.

Rotation: no map was removed (owner: many maps, bigger maps). Weak maps are
marked "improve next".

| Map | Layout / gameplay | Visual / readability | Arena draws (sync build) before -> after | Frame calls, phone medium, before -> after | Verdict |
|---|---|---|---|---|---|
| beach | Open box + boardwalk-carts layout (new); crates, palms | Bright resort skyline, strong identity; orange ball reads on red/blue court | 112 -> 47 | 303 -> 272 | keep (improved) |
| beach_open | Volleyball court (separate sport) | Good beach dressing | 184 -> 67 | 340 -> 273 | keep (volleyball) |
| industrial | Container-yard layout (new): head-high boxes, 2-high stacks, barriers | Grey factory, haze washes the far end | 101 -> 61 | 287 -> 214 | keep (improved) |
| space | Orbital-mezzanine layout (2026-12-21 rework): net consoles, hull pylons, hab modules, cargo pods; lift pads (fixed 4.5 m/s push, land mid-deck from any entry speed) to y 5 mezzanines in the back wings (low gravity) | Observation deck: window frames, gas giant + ring behind blue, docking pier + freighter + moon behind red; deck decal with lane lines, team end bands/chevrons, hazard edges (js/map-art/rework-space.js) | 111 -> 58 -> 47 (+5 art, +1 backdrop) | arena+art per frame, phone Low: red spawn 79 -> 83, net 72 -> 77, wing 66 -> 75 | keep (reworked) |
| neon | Neon-alleys layout (new): AC units + stacks | Strong purple skyline + signage | 162 -> 65 | 232 -> 269 | keep (improved) |
| circuit_dome | Flagship: lane rails split the front court | Strong neon dome | 154 -> 58 | 252 -> 207 | keep |
| dojo | Dojo-garden layout (new): lanterns, censers, planters | Calm mountain/pines, pink trees | 99 -> 47 | 257 -> 201 | keep (improved) |
| colosseum | Arena-ruins layout (new): columns, stumps, fallen drums | Warm stone, readable | 125 -> 43 | 271 -> 237 | keep (improved) |
| volcano | Flagship: net vents + lava hazard zones | Best mood: red sky, volcano landmark | 157 -> 70 | 246 -> 187 | keep |
| ice | Frozen-arches layout (rework): ice pillars by the net, arches over the wing lanes (walk/throw under the lintel), back-corner terraces with a step, waist ice blocks; slippery only on 6 marked ice patches (was the whole court) | Blue-grey haze pushed out (fog 120-460), east sun on z = 0 (same light for both teams); Palace spires (west), Glacier Seat (east), team-lit gates; js/map-art/rework-ice.js | 41 -> 41 (+2 art: landmark batch, patch decal) | ~330 -> ~330 (phone low, frozen court) | keep (reworked) |
| cloud | Sky-shrines v2: net lanterns, cloud-rock mid-lane cover, two-step shrine terraces (1.1/2.2 m) on the wings, back planters | Reworked: warm dusk sky, coral/violet shrine stone, darker team court, Sky Gates + floating shrine islands + halo (js/map-art/rework-cloud.js); in-court cloud puffs removed | 95 -> 51 (scene graph) | phone in-match 438 -> 356 (medium), 412 -> 342 (low, team sails on every tier) | keep (reworked) |
| jungle | River-shrine layout (reworked 2026-12-20): root arches over the net wings, fallen logs by the ford and behind the spawns, shrine walls, stepped plinths (1.3 / 2.6 m), idols; court shrunk to 104x118 | Falls cliff + Great Tree with rope platforms (js/map-art/rework-jungle.js), sandstone ruins on red/blue floors, river + slow pools painted on the court, less haze, rain only (no storm) | 106 -> 43 | 304 -> 220 | keep (reworked) |
| cyber | Data-pylons layout (new) | Teal skyline, clean | 125 -> 54 | 300 -> 201 | keep (improved) |
| canyon | Wide (163 m) court, boulders | Desert mesas, warm | 91 -> 40 | 261 -> 168 | keep; widest map |
| pillar | Flagship: bank pillars | Neutral stone | 101 -> 39 | 299 -> 260 | keep |
| lava | Lava strip + hazards | Strong red mood | 89 -> 45 | 199 -> 254 | keep |
| crystal | Reworked 2026-12-21: `split-geode` layout (GAMEPLAY_LAYOUTS.crystal, built by buildCrystalProps) — geode halves straddle the net, tall clusters frame a 12 m centre lane, waist-high shards on the wings, stepped terraces (1.2 / 2.4 m) in the back corners; all mirrored, exact colliders | Pastel hex crystals (instanced), centre geode decal, floating crystal heart over the drop zone, crystal spires behind each back line (js/map-art/rework-crystal.js); lilac lighting preset | 135 -> 54; rework: 54 -> 54 incl. art (51 sync) | 233 -> 255; rework ~235-320 (noise) | keep (reworked) |
| mecha | Flagship: gantry decks (height) | Grey mech yard | 129 -> 52 | 259 -> 261 | keep |
| atlantis | Drowned-colonnade layout (reworked 2026-12-20): 4 full-cover columns frame the open centre lane, tall wing columns, coral-reef waist cover (standable), broken stumps before each spawn; mirrored on both axes | Domed temple landmark behind each end line, kelp beds, GPU-orbiting fish schools, rising bubbles, mosaic floor (js/map-art/rework-atlantis.js, 5-7 merged draws) | 295 -> 237 -> 55 (incl. art + backdrop, browser) | 431 -> 190; rework, phone (Low art tier) spawn 345 -> 176, mid 235 -> 80 | keep (reworked) |
| stonecut_quarry (was `minecraft`, id aliased) | Carved-terraces layout (2026-12-21 rework): ashlar blocks at the net, timber cribs (full cover), ore carts on the wings, a 3.5 m corner terrace with two steps per back corner | Original open-pit quarry: carved benches, twin guyed derricks (landmark), team bunting per end; standard red/blue court replaces the green grass floor | 310 -> 143 -> 38 (+7 art) | 363 -> 259 -> ~150 (arena-only ~167 -> ~76) | keep (reworked) |
| esport_arena | Stage-barriers layout (new) | Scoreboard was a black slab (fixed: self-lit); parkour no longer black | 97 -> 42 | 192 -> 244 | keep (improved) |
| dropworks | Vertical drop + void hazards | Industrial towers | 101 -> 44 | 214 -> 217 | keep (special mode) |
| grand_stadium | Big open stadium, stands | Stadium dressing | 109 -> 40 | 364 -> 288 | keep |
| mega_pinball | 960x1180 m mega arena | Dark, empty, hard to read at phone res | 89 -> 49 | 263 -> 219 | keep (special mode) |
| temple_sym | Small 62x39 court, statues | Warm temple | 89 -> 40 | 193 -> n/m | keep |
| aquarium | Reef cover + glass tunnel | Distinct; 230 sync draws (animated fish) | 344 -> 230 | 464 -> 341 | keep; instance fish next |
| museum | Colonnade cover | Gallery, clean | 386 -> 53 | 332 -> 245 | keep |
| casino | Slot-bank cover | Neon casino | 311 -> 65 | 427 -> 189 | keep |
| subway | Pillar cover + mezzanines | Metro, dark | 351 -> 49 | 468 -> 177 | keep |
| neon_rooftop | AC-unit cover | Night city | 94 -> 42 | 290 -> 239 | keep |
| sunken_temple | Broken colonnade | Jungle ruins | 93 -> 42 | 303 -> 216 | keep |
| orbital_station | Reactor pylons + cargo | Space station | 97 -> 44 | 179 -> 184 | keep |
| sunbaked_bazaar | Market stalls, carts, wells | Warm landmark map | 75 -> 43 | 199 -> 188 | keep |
| harbor_nightworks | Container stacks | Rainy night harbour | 73 -> 41 | 202 -> 200 | keep |
| alpine_research | Bunkers, masts, berms | Snowy base | 76 -> 44 | 230 -> 247 | keep |
| jade_garden | Lanterns, rockeries, planters | Pagoda garden | 80 -> 45 | 266 -> 218 | keep |

Screenshots of the improved maps (spawn + overview): see the session report.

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

### Static batching (automatic)
After the synchronous build, `Arena._batchStaticMeshes()` merges top-level
static meshes with equivalent materials into one mesh per material. Keep a
mesh out of it by referencing it from an arena field (as animated props do),
naming it, parenting it, or setting `mesh.userData.noBatch = true`.
Map-art and GLB decor load later and are never batched, so merge those
yourself (`GeoBatch`, `instanced`).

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
