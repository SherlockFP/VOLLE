# Map packs — adding a map as one file

A map pack is one file in `js/map-packs/` that exports a single frozen object.
`js/map-packs/index.js` imports every pack; `js/arena.js` merges them into all
its per-map tables (`registerMapPacks()` + `...packTable(field)` at the top of
each frozen table), `js/sports.js` adds them to the dodgeball pool, and the
server's lobby allowlist reads that pool (`require('./js/sports.js')`). So a
new pack shows up in the lobby map picker / carousel, random rotation, map
votes, the console (`sv_selectmap`) and online lobbies with no other edits.

Adding a map:

1. Copy a stub (e.g. `js/map-packs/rail_yard.js`) to `js/map-packs/<id>.js`.
2. Import it in `js/map-packs/index.js` and add it to `MAP_PACKS`.
3. `node --test tests/map-packs.test.mjs tests/map-parkour.test.mjs tests/arena-solid-props.test.mjs tests/arena-backdrop.test.mjs`
4. Look at it in the browser (see "Testing one map" below).

Pack files import only `./pack-kit.js` (no `three`, no DOM): the index is
loaded by the server through `js/sports.js`.

## Coordinates and units

- Units are metres. Floor is `y = 0`. Player eye height 1.7 (feet = eye - 1.7),
  player radius 0.7, bot radius 0.5, ball radius 0.47.
- Jump apex 1.6 m, double jump about 3.2 m. Tops up to 4.5 m get a standable
  platform automatically (`SOLID_TOP_STANDABLE_MAX`).
- The court is centred on the origin: `x` in `[-courtWidth/2, courtWidth/2]`,
  `z` in `[-courtLength/2, courtLength/2]`.
- **The midline (net) is `z = 0`.** Red team plays `z < 0`, blue `z > 0`.
  In team modes the midline is a wall for players (court rules); the ball crosses.
- Spawns: a row of up to 8 per team at `z = ∓spawnZ`, `x = 0, ±6, ±12, ±18, 24`,
  where `spawnZ = gameplay.playerSpawnZ` (clamped to `courtLength/2 - 3`) or
  `courtLength / 3`.
- Parkour (step/ledge/perch per quadrant) is generated automatically near
  `x = ±clamp(courtWidth*0.225, 9, 34)`, `z = ±min(spawnZ/2, spawnZ-7, 32)`;
  keep cover and moving parts 1.5 m away from it (tests enforce it).
- The centre lane `|x| < 2.5` must stay free of static cover.

## The pack object

```js
export default Object.freeze({
    id: 'rail_yard',                 // snake_case, unique, never renamed (saved settings / lobby sync)
    name: { en: 'Rustline Rail Yard', tr: 'Paslı Hat Demiryolu' },  // both required; MAPS[id].name follows the UI language
    map: { ... },                    // the MAPS entry (below). Do NOT set map.name.
    layout(config) { return { idea, columns, blocks } },             // static cover (below)
    dynamics: [ ... ],               // >= 1 dynamic element (below)
    drawCallBudget: 120,             // <= 120; arena + art + backdrop scene-graph draw calls (tested)
    // optional, each with a fallback:
    parkour, weather, backdrop, theme, lighting, sky, presentation, art
});
```

### `map` (required) — the `MAPS` entry

| field | notes |
|---|---|
| `courtWidth`, `courtLength` | 20..300 (`MAP_LIMITS` in `js/map-config.js`). Large courts (140-200) are fine. |
| `wallHeight` | 2..80 |
| `ceilingHeight` | 0..120; `0` = open air (also set `openAir: true`) |
| `floorRed`, `floorBlue`, `wallColor`, `skyTop`, `skyBottom`, `fogColor` | `0xRRGGBB` numbers. Team halves are re-tinted to the shared palette; these stay the map's identity colours. |
| `gameplay` | `{ mechanics: [...strings], fallDeathY: -12, playerSpawnZ? }` |
| `floorMaterial` | optional `{ roughness, metalness, emissiveIntensity }` |
| `size` | `'small' | 'medium' | 'large' | 'xxl'` (lobby label) |
| `weather` | signature weather for the carousel: `'clear' | 'rain' | 'snow' | 'storm' | 'indoor'` |
| flags | any existing `MAPS` flag works (`openAir`, `hasOcean`, `isRooftop`, ...). Avoid the `is<Theme>` flags that build a whole legacy theme. |

`spectator`, `sky` and the side stands are filled in by `ensureMapMetadata` if absent.

### `layout(config)` (required) — static cover

Same contract as `GAMEPLAY_LAYOUTS` in `js/arena.js`. Pure and RNG-free (every
client builds identical colliders). Use `mirrorXZ(x, z, entry)` from
`pack-kit.js` so the layout is fair for both teams and both wings.

- `idea`: one-word-ish design label (distinct per map).
- `columns`: `{ x, z, radius, height, style, lowCover? }`. `style` must be one of
  `stone, vent, stack, ruin, ruin-broken, pylon, well, mast, stone-lantern`.
- `blocks`: `{ x, z, halfWidth, halfDepth, height, style, bottom? }` — one exact
  solid box each (ball bounces off every face, players stand on reachable tops).
  Cheap instanced styles: `container, container-stack, jersey, pallet, stall,
  crate-stack, cart, bunker, field-crate, berm, rockery, planter, censer`.
  Also `cargo, barrier, fallen, ac` (any unknown style renders as `ac`).
- `decks`: one-way gantry decks `{ x, z, halfWidth, halfDepth, y, legRadius }`.

The validator requires mirror symmetry across `z = 0`, everything inside the
court (1 m margin), the centre lane free, and 2.5 m around every spawn.

### Optional presentation fields and their fallbacks

| field | table it fills | fallback |
|---|---|---|
| `parkour` `{ style, body, cap, glow?, anchor?, flip? }` | `PARKOUR_THEMES` | `{ style: 'block', body: wallColor, cap: floorBlue }` |
| `weather` `{ rain?, snow?, storm? }` chances, sum <= 1 | `MAP_WEATHER_POOLS` | `{}` (always clear). Snow only on cold maps (tests). |
| `backdrop` theme id from `js/map-art/backdrop.js` | `MAP_BACKDROPS` | `'city_day'` |
| `theme` CSS vars `{ '--ui-primary', ... }` | `MAP_THEMES` | derived from the floor/wall colours |
| `lighting` `{ sun:[x,y,z], sunColor, hemiSky, hemiGround, hemiIntensity, ambient, ambientIntensity, fogNear, fogFar }` | `MAP_LIGHTING` | renderer default rig |
| `sky` `{ horizonColor?, sun, sunColor, cloudAmount, stars? }` | `MAP_SKY_STYLE` | `map.sky` / auto |
| `presentation` `{ exposure, sun, bloomRadius, bloomThreshold }` | `ARENA_PRESENTATION_PROFILES` | `default` profile |
| `art(ctx, kit)` | `IDENTITY_BUILDERS` / `MAP_ART_IDENTITY` | none |

`art(ctx, kit)` builds scenery OUTSIDE the court. It runs from the lazily
loaded map-art chunk, on every quality tier (`ctx.tier` is `'low' | 'medium' |
'high'`, `ctx.animate` false on low). `kit` is `js/map-art/kit.js`: `THREE`,
`instanced(geometry, material, transforms)`, `GeoBatch` (merge static parts
into one mesh), `canvasTexture(ctx, w, h, draw)`, `courtDecal(ctx, draw)`,
`animate(material, ctx, anim)` (GPU-side animation from `ctx.time`),
`facadeBox`, `paintSign`, `signAtlas`, `glowTexture`, `addBunting`,
`wallWithOpening`. Add everything with `ctx.add(obj)` (disposed on map switch);
register CanvasTextures in `ctx.textures`. Anything that reaches into the
court must collide or be passed to `ctx.decor(obj, reason)`.

## Draw-call budget

Target: **<= 120 draw calls in a match on phone / low quality.** The plain
arena shell (floor, walls, lines, stands, net, parkour) already costs about
85-110 scene-graph meshes, so a pack's own additions must stay small:
instanced layout styles (one call per part family), one mesh per dynamic
element, art via `instanced` / `GeoBatch`. `drawCallBudget` is checked in
`tests/map-packs.test.mjs` (arena + art + backdrop, low and medium tier). In
the browser, measure `renderer.info.render.calls` with `info.autoReset = false`
reset per frame (software GL FPS numbers are meaningless).

## Dynamics (js/map-dynamics.js)

`dynamics` is an array of plain objects. State is a pure function of the
**host match clock** `t` (seconds; `network.hostNow()` on clients, the local
clock on the host/solo), so all peers agree without extra packets. Each peer
applies pushes only to bodies it simulates (its own player; bots on the host);
the ball only where it is authoritative; hazard damage only on the host.
Elements are rebuilt with the map and dropped in `Arena.clearMap()`.

Place team-fair pairs with `pairZ(el)` (element + its mirror across the
midline; rotating barriers spin the other way). An element on `z = 0` with no
z-direction is its own mirror. The validator checks symmetry at sampled times,
bounds over the whole cycle, and spawn clearance.

| type | fields (defaults) | behaviour |
|---|---|---|
| `jumpPad` | `x, z, impulse (14), color` | radius 2.83 (player.js pad reach). Sets vertical velocity on a grounded player. Host bots walk to a pad whose launch clears a standable top within 7 m (2.6-4.2 m ramparts, catwalks) and hop up onto it (`botPadPlan`). |
| `speedPad` | `x, z, halfWidth, halfDepth, dir {x,z}, boost (14), duration (0.8), color` | Grounded bodies on it get a planar shove along `dir` that lasts `duration` after leaving. Scrolling chevrons. Host bots step on one when it pushes toward their goal (power-up, safe zone, ball) at <= 4 m detour. |
| `movingCover` | `path [{x,z},...], period, offset (0), halfWidth, halfDepth, height (2.6), bottom (0), color` | Solid box that ping-pongs along `path` (eased ends). Collides with players, bots and ball; pushes walkers and the ball out; carries riders. Top standable if <= 4.5 m. |
| `movingPlatform` | same, `height (1.2)` | Same, top always standable (ride it). |
| `rotatingBarrier` | `x, z, length (half-length, 6), radius (0.6), height (1.6), period, offset, spin (1 or -1), color` | Bar through its pivot, one turn per `period`. Collider = touching solid circles. Pushes bodies, reflects the ball with the arm's sweep speed. Keep `height <= 1.5` to be jumpable. |
| `periodicHazard` | `x, z, halfWidth, halfDepth, period, start, duration, warn (>= 1.5), damage (<= 40), knockback (14), knockDir?, height (2.5), look, color` | Telegraph: blinking amber floor plate for `warn` s, then the volume rises (red) for `duration`. Knockback + damage once per activation (host). Hazards never eliminate: damage is capped at `hp - 1`, so in one-hit modes (Classic) they only knock back. Bots step out during warn/active and never pick a pad in or pushing through one. Sound: a positional two-note alarm when the telegraph starts and a thump + hiss when it fires, derived from the same clock on every peer (no packet); only the 2 nearest within 60 m play (`nearestCues`, `audio.playHazardCue`). |
| `windZone` | `x, z, halfWidth, halfDepth, push {x,z} (m/s), ball (true)` | Constant drift for bodies inside; accelerates the ball. |
| `ballBumper` | `x, z, radius (1.2), height (2.4), boost (1.3, max 1.6), color` | Solid column; a ball leaving it after a bounce is sped up (cooldown 0.3 s), with a flash. |

Pure helpers for tests and tools: `cycleTime`, `pathPosition`, `barrierAngle`,
`barrierPoints`, `hazardPhase`, `hazardCycle`, `padLaunch`,
`speedPadVelocity`, `elementFootprints`, `sampleTimes`, `jumpPadLanding`,
`speedPadEntry`, `segmentTouchesRect`, `nearestCues`.

Known limits: paths are planar (no vertical lifts); bots do not ride
moving platforms or use legacy (non-pack) jump pads; knockback on remote
human players is applied by their own client (same rule, same clock).

## Validation

`validateMapPack(pack, { takenIds })` in `js/map-packs/validate.js` (pure,
not shipped to the client) returns a list of problems. `tests/map-packs.test.mjs`
runs it over every pack, builds every pack's arena on two quality tiers,
checks the draw-call budget, clean disposal, table merging, the dodgeball pool,
the server allowlist and the TR/EN name, and keeps moving parts clear of the
parkour at every sampled time. The general map tests (parkour, solid props,
backdrop/weather, layouts) iterate the dodgeball pool and cover packs too.

## Testing one map in the browser

Start the server (`npm run build && PORT=8200 node server.js`) and open
`http://localhost:8200/?debug=1`. Log in as guest, open Play -> Solo vs Bots
(the lobby), then in the devtools console:

```js
__volle.store.set('lobbyCustomMap', true);   // stop the lobby from rolling a random map
__volle.game.selectMap('rail_yard');         // any pack id
// then press START GAME
```

In a running match: `__volle.game.arena.dynamics.items` lists the live
elements, `__volle.game.arena.collidables` the colliders they move.
