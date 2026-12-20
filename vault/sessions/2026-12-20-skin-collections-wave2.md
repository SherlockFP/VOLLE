# 2026-12-20 — Skin collections wave 2

Owner ask: "daha fazla skin". 48 new items in 4 original themed collections.

| Collection | Case (coins) | Knives (R/E/L) | Gloves (R/R/E) | Balls (R/E) | Shop wearables |
|---|---|---|---|---|---|
| Jade Serpent | 250 | Jade Fang (gut) / Coilback Kukri / Serpent Emperor Talon | Mossgrip, Scaleguard, Emperor Coil | Jade Coil, Serpent Eye | Veil, Crest, Mantle, Wyrmwings |
| Mirage Dunes | 240 | Dune Drift Huntsman / Scarab Butterfly / Sunspire Tanto | Nomad, Oasis, Scarab Shell | Dune Runner, Scarab Sun | Sandwrap, Striders, Caravan Pack, Sunveil |
| Abyssal Lantern | 260 | Lure Flip / Angler Gut Hook / Leviathan Karambit | Kelpline, Reefshell, Glowfin | Lantern Lure, Trench Bloom | Lure (hat), Bubbles, Wake, Finwings |
| Stormcaller | 260 | Static Bayonet / Tempest Cleaver / Thunderhead Butterfly | Rainshell, Conductor, Thunderhead | Storm Cell, Thunderhead | Visor, Boots, Standard, Stormcloak |

## How it is wired
- Knives/collections/cases: `js/cosmetics.js` (+ mirrored `server/case-catalog.js` CASES; same 18/10/4 weights as wave 1).
- Gloves + wearables: `js/cosmetic-catalog.js` (+ `COSMETIC_DESCRIPTORS`). Wearables are shop-only sets (name prefix → `js/shop-clarity.js` SHOP_COLLECTIONS, now the `isNew` ones).
- Balls: `js/ball.js` BALL_SKINS + `js/battlepass.js` BALL_PRICES + server BALL_PRICES.
- New visuals: `js/ball-skin-fx.js` gained opt-in pattern kinds `scale/dune/ripple/bolt` (a ball's `pattern` field overrides the effect-derived kind); `js/weapon-models.js` etches the same patterns onto knife blades via `KNIVES[id].pattern`. Shop ball preview (`main.js _buildBallPreviewModel`) now uses the skin's surface texture.
- Test: `tests/skin-collections-wave2.test.mjs`.

## Not done / notes
- Battle pass tracks are derived by index; new items were not inserted (would shift existing tiers mid-season).
- Pre-existing: the local player's own wings/mask render into the first-person camera in match (seen with existing `wings_dragon` too).
