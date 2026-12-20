import { AVATAR_SKINS } from './avatar.js';
import { COSMETICS } from './cosmetic-catalog.js';

const CASE_BALLS = Object.freeze({
    magma: { id: 'magma', name: 'Magma Core', rarity: 'legendary' },
    ocean: { id: 'ocean', name: 'Ocean Depths', rarity: 'epic' },
    moon: { id: 'moon', name: 'Moon Rock', rarity: 'rare' },
    portal: { id: 'portal', name: 'Portal Rift', rarity: 'legendary' },
    blackhole: { id: 'blackhole', name: 'Black Hole', rarity: 'legendary' },

    // Collection cases (see COLLECTIONS below) reuse existing js/ball.js BALL_SKINS ids —
    // ball.js is off-limits this pass, so every collection ball skin is an existing one
    // whose fields/effects js/ball-skin-fx.js already knows how to paint. `collection`
    // marks which themed case introduced this entry to the case-reward catalog.
    neon_dash: { id: 'neon_dash', name: 'Neon Dash', rarity: 'rare', collection: 'neon_syndicate' },
    plasma: { id: 'plasma', name: 'Plasma Pulse', rarity: 'epic', collection: 'neon_syndicate' },
    frostbite: { id: 'frostbite', name: 'Frostbite', rarity: 'rare', collection: 'frostbite' },
    aurora: { id: 'aurora', name: 'Aurora Veil', rarity: 'epic', collection: 'frostbite' },
    fire: { id: 'fire', name: 'Fireball', rarity: 'rare', collection: 'inferno_forge' },
    ember_wisp: { id: 'ember_wisp', name: 'Ember Wisp', rarity: 'rare', collection: 'inferno_forge' },
    nebula: { id: 'nebula', name: 'Nebula Bloom', rarity: 'epic', collection: 'celestial' },
    copper: { id: 'copper', name: 'Copper Core', rarity: 'rare', collection: 'ronin' },
    sakura: { id: 'sakura', name: 'Sakura Spirit', rarity: 'epic', collection: 'ronin' },

    // Second collection wave: new js/ball.js BALL_SKINS entries (with a `pattern`
    // override for js/ball-skin-fx.js) instead of reused ones.
    jade_coil: { id: 'jade_coil', name: 'Jade Coil', rarity: 'rare', collection: 'jade_serpent' },
    serpent_eye: { id: 'serpent_eye', name: 'Serpent Eye', rarity: 'epic', collection: 'jade_serpent' },
    dune_runner: { id: 'dune_runner', name: 'Dune Runner', rarity: 'rare', collection: 'mirage_dunes' },
    scarab_sun: { id: 'scarab_sun', name: 'Scarab Sun', rarity: 'epic', collection: 'mirage_dunes' },
    lantern_lure: { id: 'lantern_lure', name: 'Lantern Lure', rarity: 'rare', collection: 'abyssal_lantern' },
    trench_bloom: { id: 'trench_bloom', name: 'Trench Bloom', rarity: 'epic', collection: 'abyssal_lantern' },
    storm_cell: { id: 'storm_cell', name: 'Storm Cell', rarity: 'rare', collection: 'stormcaller' },
    thunderhead: { id: 'thunderhead', name: 'Thunderhead', rarity: 'epic', collection: 'stormcaller' }
});

// Skin-theme collections (owner ask: "extra skin themes") — one coherent visual
// identity spanning knives + gloves + ball skins, each reachable through its own case.
// `case` names the CASES key that sells this collection's items; js/ui.js reads this
// registry to group/label the Shop's cases tab by collection with the accent colour
// and tagline (case-list rendering only — see js/ui.js renderShop 'cases' branch).
export const COLLECTIONS = Object.freeze({
    neon_syndicate: Object.freeze({
        id: 'neon_syndicate', name: 'Neon Syndicate',
        tagline: 'Cyberpunk chrome under magenta static.',
        accent: '#ff2fd0', case: 'neon_syndicate'
    }),
    frostbite: Object.freeze({
        id: 'frostbite', name: 'Frostbite',
        tagline: 'Steel and starlight under a killing frost.',
        accent: '#8fe9ff', case: 'frostbite'
    }),
    inferno_forge: Object.freeze({
        id: 'inferno_forge', name: 'Inferno Forge',
        tagline: 'Black iron tempered in molten light.',
        accent: '#ff7a33', case: 'inferno_forge'
    }),
    celestial: Object.freeze({
        id: 'celestial', name: 'Celestial',
        tagline: 'Galaxy silk stitched with fallen starlight.',
        accent: '#9b5cff', case: 'celestial'
    }),
    ronin: Object.freeze({
        id: 'ronin', name: 'Ronin',
        tagline: 'Lacquer red and gold beneath falling petals.',
        accent: '#d4af37', case: 'ronin'
    }),
    jade_serpent: Object.freeze({
        id: 'jade_serpent', name: 'Jade Serpent',
        tagline: 'Carved jade coils wrapped in old gold.',
        accent: '#3ddc84', case: 'jade_serpent'
    }),
    mirage_dunes: Object.freeze({
        id: 'mirage_dunes', name: 'Mirage Dunes',
        tagline: 'Sun-bleached brass and oasis turquoise.',
        accent: '#f2b45a', case: 'mirage_dunes'
    }),
    abyssal_lantern: Object.freeze({
        id: 'abyssal_lantern', name: 'Abyssal Lantern',
        tagline: 'Bioluminescence from the deepest trench.',
        accent: '#3ff5d6', case: 'abyssal_lantern'
    }),
    stormcaller: Object.freeze({
        id: 'stormcaller', name: 'Stormcaller',
        tagline: 'Slate armor charged by a breaking storm.',
        accent: '#ffe14a', case: 'stormcaller'
    })
});

export const KNIVES = Object.freeze({
    training: Object.freeze({ id: 'training', name: 'Arena Standard', rarity: 'common', model: 'classic', finish: 'satin', color: '#d7f3ff', accent: '#4e7d99', teams: ['red', 'blue'] }),
    tide: Object.freeze({ id: 'tide', name: 'Tidal Fang', rarity: 'rare', model: 'bayonet', finish: 'tide', color: '#36d8ca', accent: '#1673a3', teams: ['blue'] }),
    flare: Object.freeze({ id: 'flare', name: 'Solar Talon', rarity: 'rare', model: 'bayonet', finish: 'ember', color: '#ff6b5f', accent: '#ffad52', teams: ['red'] }),
    prism: Object.freeze({ id: 'prism', name: 'Prism Breaker', rarity: 'epic', model: 'butterfly', finish: 'prism', color: '#b77dff', accent: '#5a2f9d', teams: ['red', 'blue'] }),
    sherlock: Object.freeze({ id: 'sherlock', name: 'Clockwork Signature', rarity: 'legendary', model: 'karambit', finish: 'brass', color: '#ffd36b', accent: '#7b4c11', teams: ['red', 'blue'] }),
    doppler: Object.freeze({ id: 'doppler', name: 'Emerald Flux', rarity: 'legendary', model: 'butterfly', finish: 'aurora', color: '#28e092', accent: '#075f4d', teams: ['red', 'blue'] }),
    fade: Object.freeze({ id: 'fade', name: 'Sunset Arc', rarity: 'legendary', model: 'karambit', finish: 'sunset', color: '#ffbd56', accent: '#f05ca8', teams: ['red', 'blue'] }),
    crimson_web: Object.freeze({ id: 'crimson_web', name: 'Crimson Circuit', rarity: 'epic', model: 'karambit', finish: 'circuit', color: '#d92f4d', accent: '#4a0918', teams: ['red', 'blue'] }),
    obsidian: Object.freeze({ id: 'obsidian', name: 'Obsidian Rift', rarity: 'epic', model: 'karambit', finish: 'void', color: '#181124', accent: '#9b5cff', teams: ['red', 'blue'] }),
    aurora: Object.freeze({ id: 'aurora', name: 'Aurora Wings', rarity: 'legendary', model: 'butterfly', finish: 'aurora', color: '#58f2d5', accent: '#ef72ff', teams: ['red', 'blue'] }),
    pixel_edge: Object.freeze({ id: 'pixel_edge', name: 'Pixel Edge', rarity: 'rare', model: 'bayonet', finish: 'pixel', color: '#59e5df', accent: '#166a78', teams: ['red', 'blue'] }),
    icefang: Object.freeze({ id: 'icefang', name: 'Frost Fang', rarity: 'epic', model: 'karambit', finish: 'frost', color: '#dffbff', accent: '#398bd1', teams: ['blue'] }),
    dragonclaw: Object.freeze({ id: 'dragonclaw', name: 'Dragon Claw', rarity: 'legendary', model: 'karambit', finish: 'ember', color: '#ff7d32', accent: '#5c0909', teams: ['red'] }),
    reactor: Object.freeze({ id: 'reactor', name: 'Reactor Wings', rarity: 'legendary', model: 'butterfly', finish: 'reactor', color: '#b5ff42', accent: '#174d1d', teams: ['red', 'blue'] }),

    // ponytail: three new silhouettes (tanto / cleaver / dagger — js/weapon-models.js
    // KNIFE_MODELS). dark_eater is the knife of the Dark Eater set: same void palette as
    // the dark_eater ball skin and the dark_eater_* wearables in cosmetic-catalog.js.
    dark_eater: Object.freeze({ id: 'dark_eater', name: 'Dark Eater', rarity: 'legendary', model: 'tanto', finish: 'void', color: '#1a0b2e', accent: '#c48cff', teams: ['red', 'blue'] }),
    cleaver: Object.freeze({ id: 'cleaver', name: 'Scrap Cleaver', rarity: 'epic', model: 'cleaver', finish: 'ember', color: '#e2762f', accent: '#4a2109', teams: ['red', 'blue'] }),
    stiletto: Object.freeze({ id: 'stiletto', name: 'Silver Stiletto', rarity: 'rare', model: 'dagger', finish: 'frost', color: '#dff4ff', accent: '#6fa4c6', teams: ['red', 'blue'] }),
    courtline: Object.freeze({ id: 'courtline', name: 'Courtline Bayonet', rarity: 'rare', model: 'bayonet', finish: 'tide', color: '#d9fbff', accent: '#19b9e6', teams: ['red', 'blue'] }),
    pulsewing: Object.freeze({ id: 'pulsewing', name: 'Pulsewing Trainer', rarity: 'epic', model: 'butterfly', finish: 'prism', color: '#7cf8ff', accent: '#e166ff', teams: ['red', 'blue'] }),
    rift_hook: Object.freeze({ id: 'rift_hook', name: 'Rift Hook', rarity: 'legendary', model: 'karambit', finish: 'void', color: '#27203d', accent: '#b46cff', teams: ['red', 'blue'] }),

    // Blade Vault Case wave: kukri / gut / huntsman / talon / flip (js/weapon-models.js
    // KNIFE_MODELS) get their first skins here. Finishes reuse existing
    // finishMaterials() keywords (void/circuit/ember/aurora/satin/sunset/frost/brass/
    // reactor/prism/tide) so no weapon-models.js change is needed.
    night_kukri: Object.freeze({ id: 'night_kukri', name: 'Night Kukri', rarity: 'rare', model: 'kukri', finish: 'void', color: '#1a1f2e', accent: '#6c7a94', teams: ['red', 'blue'] }),
    gut_circuit: Object.freeze({ id: 'gut_circuit', name: 'Gut Hook | Circuit', rarity: 'epic', model: 'gut', finish: 'circuit', color: '#0f2b1c', accent: '#57ff9e', teams: ['red', 'blue'] }),
    huntsman_wildfire: Object.freeze({ id: 'huntsman_wildfire', name: 'Huntsman | Wildfire', rarity: 'legendary', model: 'huntsman', finish: 'ember', color: '#ff6a1f', accent: '#4a0c00', teams: ['red'] }),
    talon_aurora: Object.freeze({ id: 'talon_aurora', name: 'Talon | Aurora', rarity: 'legendary', model: 'talon', finish: 'aurora', color: '#57f2c9', accent: '#c26bff', teams: ['red', 'blue'] }),
    flip_carbon: Object.freeze({ id: 'flip_carbon', name: 'Flip | Carbon', rarity: 'rare', model: 'flip', finish: 'satin', color: '#2b2f36', accent: '#8f97a3', teams: ['blue'] }),
    kukri_sunset: Object.freeze({ id: 'kukri_sunset', name: 'Kukri | Sundown', rarity: 'epic', model: 'kukri', finish: 'sunset', color: '#ffb15c', accent: '#f0508f', teams: ['red', 'blue'] }),
    gut_frost: Object.freeze({ id: 'gut_frost', name: 'Gut Hook | Permafrost', rarity: 'rare', model: 'gut', finish: 'frost', color: '#dff6ff', accent: '#3f97cf', teams: ['blue'] }),
    huntsman_brass: Object.freeze({ id: 'huntsman_brass', name: 'Huntsman | Brass Guard', rarity: 'rare', model: 'huntsman', finish: 'brass', color: '#e7c065', accent: '#6b4a12', teams: ['red', 'blue'] }),
    talon_reactor: Object.freeze({ id: 'talon_reactor', name: 'Talon | Reactor Core', rarity: 'epic', model: 'talon', finish: 'reactor', color: '#b5ff42', accent: '#1c4d1f', teams: ['red', 'blue'] }),
    flip_prism: Object.freeze({ id: 'flip_prism', name: 'Flip | Prism Cut', rarity: 'epic', model: 'flip', finish: 'prism', color: '#c58bff', accent: '#5c2e9e', teams: ['red', 'blue'] }),
    kukri_void: Object.freeze({ id: 'kukri_void', name: 'Kukri | Void Edge', rarity: 'legendary', model: 'kukri', finish: 'void', color: '#160b2b', accent: '#a26bff', teams: ['red', 'blue'] }),
    huntsman_tide: Object.freeze({ id: 'huntsman_tide', name: 'Huntsman | Tideline', rarity: 'rare', model: 'huntsman', finish: 'tide', color: '#3fd0d9', accent: '#0f5c73', teams: ['blue'] }),

    // Collection wave (owner ask: "extra skin themes") — 3 knives per collection
    // (see COLLECTIONS above), 1 legendary chase each. Every finish is one
    // finishMaterials() already understands; no weapon-models.js change needed.
    ns_pulse: Object.freeze({ id: 'ns_pulse', name: 'Pulse Shiv', rarity: 'rare', model: 'dagger', finish: 'circuit', color: '#28e0ff', accent: '#12283a', teams: ['red', 'blue'], collection: 'neon_syndicate' }),
    ns_wraith: Object.freeze({ id: 'ns_wraith', name: 'Neon Wraith', rarity: 'epic', model: 'flip', finish: 'void', color: '#ff2fd0', accent: '#1a0b2e', teams: ['red', 'blue'], collection: 'neon_syndicate' }),
    ns_overdrive: Object.freeze({ id: 'ns_overdrive', name: 'Overdrive Karambit', rarity: 'legendary', model: 'karambit', finish: 'prism', color: '#ff2fd0', accent: '#28e0ff', teams: ['red', 'blue'], collection: 'neon_syndicate' }),

    fb_shard: Object.freeze({ id: 'fb_shard', name: 'Frost Shard', rarity: 'rare', model: 'dagger', finish: 'frost', color: '#dff6ff', accent: '#3f97cf', teams: ['red', 'blue'], collection: 'frostbite' }),
    fb_glacier: Object.freeze({ id: 'fb_glacier', name: 'Glacier Talon', rarity: 'epic', model: 'talon', finish: 'satin', color: '#c7e9ff', accent: '#274a63', teams: ['red', 'blue'], collection: 'frostbite' }),
    fb_permafrost: Object.freeze({ id: 'fb_permafrost', name: 'Permafrost Karambit', rarity: 'legendary', model: 'karambit', finish: 'frost', color: '#eafcff', accent: '#1f6fa8', teams: ['red', 'blue'], collection: 'frostbite' }),

    if_cinder: Object.freeze({ id: 'if_cinder', name: 'Cinder Cleaver', rarity: 'rare', model: 'cleaver', finish: 'ember', color: '#ff7a33', accent: '#2a0800', teams: ['red', 'blue'], collection: 'inferno_forge' }),
    if_slagfang: Object.freeze({ id: 'if_slagfang', name: 'Slagfang Huntsman', rarity: 'epic', model: 'huntsman', finish: 'sunset', color: '#ff9d24', accent: '#4a0c00', teams: ['red', 'blue'], collection: 'inferno_forge' }),
    if_wyrmforge: Object.freeze({ id: 'if_wyrmforge', name: 'Wyrmforge Karambit', rarity: 'legendary', model: 'karambit', finish: 'brass', color: '#ffb020', accent: '#3a0d00', teams: ['red', 'blue'], collection: 'inferno_forge' }),

    cel_comet: Object.freeze({ id: 'cel_comet', name: 'Comet Shard', rarity: 'rare', model: 'dagger', finish: 'void', color: '#6b2db4', accent: '#ffd86a', teams: ['red', 'blue'], collection: 'celestial' }),
    cel_starfall: Object.freeze({ id: 'cel_starfall', name: 'Starfall Wings', rarity: 'epic', model: 'butterfly', finish: 'prism', color: '#9b5cff', accent: '#ffe08a', teams: ['red', 'blue'], collection: 'celestial' }),
    cel_zenith: Object.freeze({ id: 'cel_zenith', name: 'Zenith Karambit', rarity: 'legendary', model: 'karambit', finish: 'brass', color: '#ffd86a', accent: '#6b2db4', teams: ['red', 'blue'], collection: 'celestial' }),

    ro_sakura: Object.freeze({ id: 'ro_sakura', name: 'Sakura Tanto', rarity: 'rare', model: 'tanto', finish: 'satin', color: '#ffb7d9', accent: '#151515', teams: ['red', 'blue'], collection: 'ronin' }),
    ro_crimson_blade: Object.freeze({ id: 'ro_crimson_blade', name: 'Crimson Blade', rarity: 'epic', model: 'dagger', finish: 'brass', color: '#b3122c', accent: '#d4af37', teams: ['red', 'blue'], collection: 'ronin' }),
    ro_shogun: Object.freeze({ id: 'ro_shogun', name: 'Shogun Karambit', rarity: 'legendary', model: 'karambit', finish: 'brass', color: '#d4af37', accent: '#8a0f24', teams: ['red', 'blue'], collection: 'ronin' }),

    // Second collection wave. `pattern` etches a procedural blade texture
    // (js/weapon-models.js bladePatternTexture, kinds from js/ball-skin-fx.js).
    js_fang: Object.freeze({ id: 'js_fang', name: 'Jade Fang', rarity: 'rare', model: 'gut', finish: 'satin', pattern: 'scale', color: '#2f9e6a', accent: '#e9dfc4', teams: ['red', 'blue'], collection: 'jade_serpent' }),
    js_coil: Object.freeze({ id: 'js_coil', name: 'Coilback Kukri', rarity: 'epic', model: 'kukri', finish: 'aurora', pattern: 'scale', color: '#3ddc84', accent: '#0f3b27', teams: ['red', 'blue'], collection: 'jade_serpent' }),
    js_emperor: Object.freeze({ id: 'js_emperor', name: 'Serpent Emperor Talon', rarity: 'legendary', model: 'talon', finish: 'brass', pattern: 'scale', color: '#ffd36b', accent: '#1f9e5e', teams: ['red', 'blue'], collection: 'jade_serpent' }),

    md_drift: Object.freeze({ id: 'md_drift', name: 'Dune Drift Huntsman', rarity: 'rare', model: 'huntsman', finish: 'satin', pattern: 'dune', color: '#d9b27a', accent: '#1fa3a0', teams: ['red', 'blue'], collection: 'mirage_dunes' }),
    md_scarab: Object.freeze({ id: 'md_scarab', name: 'Scarab Butterfly', rarity: 'epic', model: 'butterfly', finish: 'sunset', pattern: 'hex', color: '#1fa3a0', accent: '#f2b45a', teams: ['red', 'blue'], collection: 'mirage_dunes' }),
    md_sunspire: Object.freeze({ id: 'md_sunspire', name: 'Sunspire Tanto', rarity: 'legendary', model: 'tanto', finish: 'ember', pattern: 'dune', color: '#f2b45a', accent: '#b24a1e', teams: ['red', 'blue'], collection: 'mirage_dunes' }),

    al_lure: Object.freeze({ id: 'al_lure', name: 'Lure Flip', rarity: 'rare', model: 'flip', finish: 'tide', pattern: 'ripple', color: '#1a6f8f', accent: '#3ff5d6', teams: ['red', 'blue'], collection: 'abyssal_lantern' }),
    al_angler: Object.freeze({ id: 'al_angler', name: 'Angler Gut Hook', rarity: 'epic', model: 'gut', finish: 'aurora', pattern: 'ripple', color: '#3ff5d6', accent: '#ff5fa8', teams: ['red', 'blue'], collection: 'abyssal_lantern' }),
    al_leviathan: Object.freeze({ id: 'al_leviathan', name: 'Leviathan Karambit', rarity: 'legendary', model: 'karambit', finish: 'reactor', pattern: 'ripple', color: '#2ad8ff', accent: '#ff5fa8', teams: ['red', 'blue'], collection: 'abyssal_lantern' }),

    sc_static: Object.freeze({ id: 'sc_static', name: 'Static Bayonet', rarity: 'rare', model: 'bayonet', finish: 'satin', pattern: 'bolt', color: '#9aa7b8', accent: '#ffe14a', teams: ['red', 'blue'], collection: 'stormcaller' }),
    sc_tempest: Object.freeze({ id: 'sc_tempest', name: 'Tempest Cleaver', rarity: 'epic', model: 'cleaver', finish: 'reactor', pattern: 'bolt', color: '#8fa0ba', accent: '#ffe14a', teams: ['red', 'blue'], collection: 'stormcaller' }),
    sc_thunderhead: Object.freeze({ id: 'sc_thunderhead', name: 'Thunderhead Butterfly', rarity: 'legendary', model: 'butterfly', finish: 'aurora', pattern: 'bolt', color: '#ffe14a', accent: '#6a4dff', teams: ['red', 'blue'], collection: 'stormcaller' })
});

export const CASES = Object.freeze({
    kickoff: Object.freeze({
        id: 'kickoff', name: 'Kickoff Case', price: 120,
        art: 'assets/generated/cases/kickoff-case.webp',
        drops: Object.freeze([
            { id: 'tide', weight: 19 }, { id: 'flare', weight: 19 },
            { id: 'courtline', weight: 10 }, { id: 'stiletto', weight: 10 }, { id: 'prism', weight: 16 }, { id: 'sherlock', weight: 3 },
            { id: 'gloves_kinetic', type: 'cosmetic', weight: 8 },
            { id: 'neon', type: 'avatar', rarity: 'rare', weight: 12 },
            { id: 'frost', type: 'avatar', rarity: 'rare', weight: 7 },
            { id: 'astro', type: 'avatar', rarity: 'epic', weight: 4 },
            { id: 'arcade', type: 'avatar', rarity: 'legendary', weight: 2 }
        ])
    }),
    chroma: Object.freeze({
        id: 'chroma', name: 'Chroma Case', price: 180,
        art: 'assets/generated/cases/chroma-case.webp',
        drops: Object.freeze([
            { id: 'tide', weight: 22 }, { id: 'flare', weight: 22 }, { id: 'prism', weight: 11 },
            { id: 'crimson_web', weight: 6 }, { id: 'doppler', weight: 2 },
            { id: 'gloves_prism', type: 'cosmetic', weight: 6 },
            { id: 'samurai', type: 'avatar', rarity: 'rare', weight: 10 },
            { id: 'moss', type: 'avatar', rarity: 'rare', weight: 8 },
            { id: 'striker', type: 'avatar', rarity: 'epic', weight: 4 },
            { id: 'void', type: 'avatar', rarity: 'epic', weight: 2 },
            { id: 'circuit', type: 'avatar', rarity: 'rare', weight: 7 }
        ])
    }),
    arsenal: Object.freeze({
        id: 'arsenal', name: 'Arsenal Case', price: 240,
        art: 'assets/generated/cases/arsenal-case.webp',
        drops: Object.freeze([
            { id: 'prism', weight: 27 }, { id: 'crimson_web', weight: 20 }, { id: 'pulsewing', weight: 10 }, { id: 'cleaver', weight: 14 }, { id: 'fade', weight: 10 },
            { id: 'doppler', weight: 5 }, { id: 'sherlock', weight: 3 },
            { id: 'astro', type: 'avatar', rarity: 'rare', weight: 10 },
            { id: 'void', type: 'avatar', rarity: 'epic', weight: 9 },
            { id: 'royal', type: 'avatar', rarity: 'legendary', weight: 6 }
        ])
    }),
    elemental: Object.freeze({
        id: 'elemental', name: 'Elemental Case', price: 190,
        art: 'assets/generated/cases/elemental-case.webp',
        drops: Object.freeze([
            { id: 'magma', type: 'ball', rarity: 'legendary', weight: 4 },
            { id: 'ocean', type: 'ball', rarity: 'epic', weight: 12 },
            { id: 'moon', type: 'ball', rarity: 'rare', weight: 18 },
            { id: 'icefang', weight: 14 }, { id: 'dragonclaw', weight: 4 },
            { id: 'cape_ember', type: 'cosmetic', weight: 18 },
            { id: 'cape_frost', type: 'cosmetic', weight: 18 },
            { id: 'aura_void', type: 'cosmetic', weight: 4 },
            { id: 'impact_fire', type: 'cosmetic', weight: 8 },
            { id: 'huntsman_tide', weight: 8 }
        ])
    }),
    companions: Object.freeze({
        id: 'companions', name: 'Companion Case', price: 210,
        art: 'assets/generated/cases/companions-case.webp',
        drops: Object.freeze([
            { id: 'pet_slime', type: 'cosmetic', weight: 24 },
            { id: 'pet_snowman', type: 'cosmetic', weight: 20 },
            { id: 'pet_bee', type: 'cosmetic', weight: 16 },
            { id: 'pet_drone', type: 'cosmetic', weight: 14 },
            { id: 'pet_axolotl', type: 'cosmetic', weight: 8 },
            { id: 'pet_dragon', type: 'cosmetic', weight: 4 },
            { id: 'bee_runner', type: 'avatar', rarity: 'epic', weight: 8 },
            { id: 'axolotl_scout', type: 'avatar', rarity: 'legendary', weight: 4 },
            { id: 'pixel_edge', weight: 2 },
            { id: 'flip_carbon', weight: 2 }
        ])
    }),
    mythic: Object.freeze({
        id: 'mythic', name: 'Mythic Arena Case', price: 280,
        art: 'assets/generated/cases/mythic-case.webp',
        drops: Object.freeze([
            { id: 'aurora', weight: 5 }, { id: 'reactor', weight: 5 }, { id: 'dark_eater', weight: 5 }, { id: 'rift_hook', weight: 5 },
            { id: 'portal', type: 'ball', rarity: 'legendary', weight: 10 },
            { id: 'blackhole', type: 'ball', rarity: 'legendary', weight: 6 },
            { id: 'galaxy_idol', type: 'avatar', rarity: 'legendary', weight: 10 },
            { id: 'infernal_smile', type: 'avatar', rarity: 'legendary', weight: 10 },
            { id: 'cape_royal', type: 'cosmetic', weight: 9 },
            { id: 'cape_glitch', type: 'cosmetic', weight: 10 },
            { id: 'shoes_magma', type: 'cosmetic', weight: 12 },
            { id: 'impact_glitch', type: 'cosmetic', weight: 12 },
            { id: 'gloves_crown', type: 'cosmetic', weight: 6 }
        ])
    }),
    // Glovebox Case: coin-only, gloves-exclusive chase box. Legendary weighted low
    // (2 vs rare's 12) so S-tier gauntlets stay a real grind, matching the owner's
    // "people should open many cases to chase items" ask. Reuses chroma art —
    // no new binary assets per the engineering rules for this pass.
    gloves: Object.freeze({
        id: 'gloves', name: 'Glovebox Case', price: 260,
        art: 'assets/generated/cases/chroma-case.webp',
        drops: Object.freeze([
            { id: 'gloves_windrunner', type: 'cosmetic', weight: 12 }, { id: 'gloves_clay_court', type: 'cosmetic', weight: 12 },
            { id: 'gloves_riptide', type: 'cosmetic', weight: 12 }, { id: 'gloves_sandstorm', type: 'cosmetic', weight: 12 },
            { id: 'gloves_thornback', type: 'cosmetic', weight: 12 }, { id: 'gloves_ashfall', type: 'cosmetic', weight: 12 },
            { id: 'gloves_lowlight', type: 'cosmetic', weight: 12 }, { id: 'gloves_terra', type: 'cosmetic', weight: 12 },
            { id: 'gloves_neon_pulse', type: 'cosmetic', weight: 6 }, { id: 'gloves_ironclad', type: 'cosmetic', weight: 6 },
            { id: 'gloves_wildfire', type: 'cosmetic', weight: 6 }, { id: 'gloves_deep_current', type: 'cosmetic', weight: 6 },
            { id: 'gloves_grid_runner', type: 'cosmetic', weight: 6 }, { id: 'gloves_venom_weave', type: 'cosmetic', weight: 6 },
            { id: 'gloves_frostbyte', type: 'cosmetic', weight: 6 }, { id: 'gloves_crimson_circuit', type: 'cosmetic', weight: 6 },
            { id: 'gloves_supernova', type: 'cosmetic', weight: 2 }, { id: 'gloves_voidforge', type: 'cosmetic', weight: 2 },
            { id: 'gloves_phoenix_ember', type: 'cosmetic', weight: 2 }, { id: 'gloves_aurora_veil', type: 'cosmetic', weight: 2 },
            { id: 'gloves_titanium_crest', type: 'cosmetic', weight: 2 }, { id: 'gloves_dragon_lord', type: 'cosmetic', weight: 2 },
            { id: 'gloves_starforged', type: 'cosmetic', weight: 2 }, { id: 'gloves_eclipse_king', type: 'cosmetic', weight: 2 }
        ])
    }),
    // Blade Vault Case: first skins for the kukri/gut/huntsman/talon/flip models.
    blades: Object.freeze({
        id: 'blades', name: 'Blade Vault Case', price: 240,
        art: 'assets/generated/cases/arsenal-case.webp',
        drops: Object.freeze([
            { id: 'night_kukri', weight: 20 }, { id: 'gut_frost', weight: 20 }, { id: 'huntsman_brass', weight: 20 },
            { id: 'gut_circuit', weight: 12 }, { id: 'kukri_sunset', weight: 12 }, { id: 'talon_reactor', weight: 12 }, { id: 'flip_prism', weight: 12 },
            { id: 'huntsman_wildfire', weight: 5 }, { id: 'talon_aurora', weight: 5 }, { id: 'kukri_void', weight: 5 }
        ])
    }),

    // Collection cases (owner ask: "extra skin themes") — one case per COLLECTIONS
    // entry above, mixing that collection's 3 knives, 3 gloves and 2 (reused) ball
    // skins. Weighted like the Glovebox/Blade Vault cases: rares carry the bulk of
    // the weight, the single legendary knife is the deliberately rare chase pull.
    neon_syndicate: Object.freeze({
        id: 'neon_syndicate', name: 'Neon Syndicate Case', price: 250,
        art: 'assets/generated/cases/chroma-case.webp',
        drops: Object.freeze([
            { id: 'ns_pulse', weight: 18 }, { id: 'ns_wraith', weight: 10 }, { id: 'ns_overdrive', weight: 4 },
            { id: 'gloves_ns_circuit', type: 'cosmetic', weight: 18 }, { id: 'gloves_ns_pulsegrip', type: 'cosmetic', weight: 18 }, { id: 'gloves_ns_overclock', type: 'cosmetic', weight: 10 },
            { id: 'neon_dash', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'plasma', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    }),
    frostbite: Object.freeze({
        id: 'frostbite', name: 'Frostbite Case', price: 230,
        art: 'assets/generated/cases/elemental-case.webp',
        drops: Object.freeze([
            { id: 'fb_shard', weight: 18 }, { id: 'fb_glacier', weight: 10 }, { id: 'fb_permafrost', weight: 4 },
            { id: 'gloves_fb_permafrost', type: 'cosmetic', weight: 18 }, { id: 'gloves_fb_glacierweave', type: 'cosmetic', weight: 18 }, { id: 'gloves_fb_avalanche', type: 'cosmetic', weight: 10 },
            { id: 'frostbite', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'aurora', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    }),
    inferno_forge: Object.freeze({
        id: 'inferno_forge', name: 'Inferno Forge Case', price: 260,
        art: 'assets/generated/cases/arsenal-case.webp',
        drops: Object.freeze([
            { id: 'if_cinder', weight: 16 }, { id: 'if_slagfang', weight: 9 }, { id: 'if_wyrmforge', weight: 3 },
            { id: 'gloves_if_cinderwrap', type: 'cosmetic', weight: 16 }, { id: 'gloves_if_slagforge', type: 'cosmetic', weight: 16 }, { id: 'gloves_if_wyrmforge', type: 'cosmetic', weight: 9 },
            { id: 'fire', type: 'ball', rarity: 'rare', weight: 16 }, { id: 'ember_wisp', type: 'ball', rarity: 'rare', weight: 16 }
        ])
    }),
    celestial: Object.freeze({
        id: 'celestial', name: 'Celestial Case', price: 270,
        art: 'assets/generated/cases/mythic-case.webp',
        drops: Object.freeze([
            { id: 'cel_comet', weight: 18 }, { id: 'cel_starfall', weight: 10 }, { id: 'cel_zenith', weight: 4 },
            { id: 'gloves_cel_stardust', type: 'cosmetic', weight: 18 }, { id: 'gloves_cel_orbit', type: 'cosmetic', weight: 18 }, { id: 'gloves_cel_supernova', type: 'cosmetic', weight: 10 },
            { id: 'moon', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'nebula', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    }),
    ronin: Object.freeze({
        id: 'ronin', name: 'Ronin Case', price: 250,
        art: 'assets/generated/cases/kickoff-case.webp',
        drops: Object.freeze([
            { id: 'ro_sakura', weight: 18 }, { id: 'ro_crimson_blade', weight: 10 }, { id: 'ro_shogun', weight: 4 },
            { id: 'gloves_ro_lacquer', type: 'cosmetic', weight: 18 }, { id: 'gloves_ro_petal', type: 'cosmetic', weight: 18 }, { id: 'gloves_ro_shogun', type: 'cosmetic', weight: 10 },
            { id: 'copper', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'sakura', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    }),

    // Second collection wave — same 3 knife / 3 glove / 2 ball shape and weights.
    jade_serpent: Object.freeze({
        id: 'jade_serpent', name: 'Jade Serpent Case', price: 250,
        art: 'assets/generated/cases/elemental-case.webp',
        drops: Object.freeze([
            { id: 'js_fang', weight: 18 }, { id: 'js_coil', weight: 10 }, { id: 'js_emperor', weight: 4 },
            { id: 'gloves_js_mossgrip', type: 'cosmetic', weight: 18 }, { id: 'gloves_js_scaleguard', type: 'cosmetic', weight: 18 }, { id: 'gloves_js_emperor', type: 'cosmetic', weight: 10 },
            { id: 'jade_coil', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'serpent_eye', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    }),
    mirage_dunes: Object.freeze({
        id: 'mirage_dunes', name: 'Mirage Dunes Case', price: 240,
        art: 'assets/generated/cases/kickoff-case.webp',
        drops: Object.freeze([
            { id: 'md_drift', weight: 18 }, { id: 'md_scarab', weight: 10 }, { id: 'md_sunspire', weight: 4 },
            { id: 'gloves_md_nomad', type: 'cosmetic', weight: 18 }, { id: 'gloves_md_oasis', type: 'cosmetic', weight: 18 }, { id: 'gloves_md_scarab', type: 'cosmetic', weight: 10 },
            { id: 'dune_runner', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'scarab_sun', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    }),
    abyssal_lantern: Object.freeze({
        id: 'abyssal_lantern', name: 'Abyssal Lantern Case', price: 260,
        art: 'assets/generated/cases/chroma-case.webp',
        drops: Object.freeze([
            { id: 'al_lure', weight: 18 }, { id: 'al_angler', weight: 10 }, { id: 'al_leviathan', weight: 4 },
            { id: 'gloves_al_kelp', type: 'cosmetic', weight: 18 }, { id: 'gloves_al_reef', type: 'cosmetic', weight: 18 }, { id: 'gloves_al_glowfin', type: 'cosmetic', weight: 10 },
            { id: 'lantern_lure', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'trench_bloom', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    }),
    stormcaller: Object.freeze({
        id: 'stormcaller', name: 'Stormcaller Case', price: 260,
        art: 'assets/generated/cases/arsenal-case.webp',
        drops: Object.freeze([
            { id: 'sc_static', weight: 18 }, { id: 'sc_tempest', weight: 10 }, { id: 'sc_thunderhead', weight: 4 },
            { id: 'gloves_sc_rainshell', type: 'cosmetic', weight: 18 }, { id: 'gloves_sc_conductor', type: 'cosmetic', weight: 18 }, { id: 'gloves_sc_thunderhead', type: 'cosmetic', weight: 10 },
            { id: 'storm_cell', type: 'ball', rarity: 'rare', weight: 18 }, { id: 'thunderhead', type: 'ball', rarity: 'epic', weight: 10 }
        ])
    })
});

function resolveCaseDrop(drop) {
    if (drop.type === 'avatar') {
        const skin = AVATAR_SKINS[drop.id];
        return skin ? { ...skin, type: 'avatar', rarity: drop.rarity } : null;
    }
    if (drop.type === 'ball') {
        const ball = CASE_BALLS[drop.id];
        return ball ? { ...ball, id: drop.id, type: 'ball', rarity: drop.rarity || ball.rarity } : null;
    }
    if (drop.type === 'cosmetic') {
        const cosmetic = COSMETICS[drop.id];
        return cosmetic ? { ...cosmetic, type: 'cosmetic' } : null;
    }
    const knife = KNIVES[drop.id];
    return knife ? { ...knife, type: 'knife' } : null;
}

export function resolveCaseReward(caseId, reward) {
    const drop = CASES[caseId]?.drops.find(item => item.id === reward?.id && (item.type || 'knife') === reward?.type);
    return drop ? resolveCaseDrop(drop) : null;
}

export function secureCosmeticRandom() {
    if (globalThis.crypto?.getRandomValues) {
        const values = new Uint32Array(1);
        globalThis.crypto.getRandomValues(values);
        return values[0] / 0x100000000;
    }
    return Math.random();
}

export function rollCase(caseId, random = secureCosmeticRandom, options = {}) {
    const box = CASES[caseId];
    if (!box) return null;
    const rarityRank = { common: 0, uncommon: 0.5, rare: 1, epic: 2, legendary: 3, exotic: 4 };
    const minimumRank = rarityRank[options.minimumRarity] ?? -1;
    const drops = box.drops.filter(drop => (rarityRank[resolveCaseDrop(drop)?.rarity] ?? 0) >= minimumRank);
    if (!drops.length) return null;
    const total = drops.reduce((sum, drop) => sum + drop.weight, 0);
    let roll = Math.min(0.999999, Math.max(0, Number(random()) || 0)) * total;
    for (const drop of drops) {
        roll -= drop.weight;
        if (roll < 0) return resolveCaseDrop(drop);
    }
    return null;
}

export function getCaseDropRates(caseId, options = {}) {
    const box = CASES[caseId];
    if (!box) return [];
    const rarityRank = { common: 0, uncommon: 0.5, rare: 1, epic: 2, legendary: 3, exotic: 4 };
    const minimumRank = rarityRank[options.minimumRarity] ?? -1;
    const drops = box.drops.filter(drop => (rarityRank[resolveCaseDrop(drop)?.rarity] ?? 0) >= minimumRank);
    const total = drops.reduce((sum, drop) => sum + drop.weight, 0);
    return drops.map(drop => ({
        id: drop.id,
        name: resolveCaseDrop(drop)?.name || drop.id,
        rarity: resolveCaseDrop(drop)?.rarity || 'common',
        type: resolveCaseDrop(drop)?.type || 'knife',
        preview: ['avatar', 'cosmetic'].includes(resolveCaseDrop(drop)?.type) ? resolveCaseDrop(drop) : null,
        chance: total > 0 ? drop.weight / total : 0
    }));
}

export function canEquipKnife(knifeId, team) {
    const knife = KNIVES[knifeId];
    return !!knife && knife.teams.includes(team);
}

// Case reveal pacing. Keyed off rarity families, never per item: grinding commons
// must never cost the player time, while a legendary earns the long beat.
// `slowMo` mirrors Juice.slowMo's scale contract (<1 = slower) and is what
// stretches the reel, so the drama comes from one number instead of a table.
// CS:GO's real case reel runs ~6-7s total regardless of what was rolled (only
// the post-stop flourish differs by rarity) — REVEAL_BASE_SPIN_MS was 1200 (a
// 1.2s-3.4s spin the user correctly called "too fast/flat"). Tiers now cluster
// tightly in the 6.3s-7.0s band instead of spanning 1.2s-3.4s: the ordering
// invariant (legendary > rare > common) is preserved for tests/tuning, but the
// spread is small enough that every open reads as "the CS:GO wait", not a
// rarity-gated timer.
const REVEAL_BASE_SPIN_MS = 6300;

const REVEAL_TIERS = Object.freeze({
    fast: Object.freeze({ tier: 'fast', slowMo: 1, holdMs: 900, flash: 0, sfx: null }),
    medium: Object.freeze({ tier: 'medium', slowMo: 0.955, holdMs: 1800, flash: 0, sfx: null }),
    long: Object.freeze({ tier: 'long', slowMo: 0.9, holdMs: 3200, flash: 0.45, sfx: 'tf2_domination' })
});

const REVEAL_FAMILIES = Object.freeze({
    common: 'fast', uncommon: 'fast',
    rare: 'medium', epic: 'medium',
    legendary: 'long', exotic: 'long'
});

// Rarity-level reveal flourishes, layered on top of the tier timing above.
// Rare/epic used to be visually identical (both "medium" tier, no flash, no
// sfx) — this is what actually tells them apart: distinct glow colour, an
// epic-only screen pulse + sting, a legendary-only pre-stop hitch + confetti.
// Keyed by resolved rarity (not tier family) so rare and epic can diverge
// while sharing the same spin/hold pacing. `sfx` here overrides the tier's
// sfx when present; reduced motion never touches it (audio payoff survives).
const RARITY_FX = Object.freeze({
    common: Object.freeze({ flashAmt: 0, glow: null, pulse: false, confetti: false, preStop: false, sfx: null }),
    uncommon: Object.freeze({ flashAmt: 0, glow: null, pulse: false, confetti: false, preStop: false, sfx: null }),
    rare: Object.freeze({ flashAmt: 0.22, glow: 'blue', pulse: false, confetti: false, preStop: false, sfx: null }),
    epic: Object.freeze({ flashAmt: 0.34, glow: 'purple', pulse: true, confetti: false, preStop: false, sfx: 'tf2_crit' }),
    legendary: Object.freeze({ flashAmt: 0.55, glow: 'gold', pulse: true, confetti: true, preStop: true, sfx: 'tf2_domination' }),
    exotic: Object.freeze({ flashAmt: 0.55, glow: 'gold', pulse: true, confetti: true, preStop: true, sfx: 'tf2_domination' })
});

export function revealPresentationForRarity(rarity, options = {}) {
    const key = typeof rarity === 'string' ? rarity.trim().toLowerCase() : '';
    const base = REVEAL_TIERS[REVEAL_FAMILIES[key]] || REVEAL_TIERS.fast;
    const rarityFx = RARITY_FX[key] || RARITY_FX.common;
    const reducedMotion = options?.reducedMotion === true;
    // Reduced motion collapses the motion profile, never the audio payoff:
    // the sting is a reward cue, not an animation.
    const shape = reducedMotion ? REVEAL_TIERS.fast : base;
    const fxShape = reducedMotion ? RARITY_FX.common : rarityFx;
    const spinMs = Math.round(REVEAL_BASE_SPIN_MS / shape.slowMo);
    return {
        rarity: key || 'common',
        tier: base.tier,
        slowMo: shape.slowMo,
        spinMs,
        holdMs: shape.holdMs,
        durationMs: spinMs + shape.holdMs,
        flash: reducedMotion ? 0 : fxShape.flashAmt,
        sfx: rarityFx.sfx ?? base.sfx,
        glow: fxShape.glow,
        pulse: fxShape.pulse,
        confetti: fxShape.confetti,
        preStop: fxShape.preStop,
        reducedMotion
    };
}

// Duplicate-case conversion line, pure + testable without touching the DOM.
// Rounds/clamps so a bad refund number never renders "Duplicate -> +NaN coins".
export function formatDuplicateConversion(refund) {
    const amount = Math.max(0, Math.round(Number(refund) || 0));
    return `Duplicate \u2192 +${amount} coins`;
}

// ===== CS:GO-style reel pacing: tick schedule + near-miss arrangement =====
// Both pure (no DOM), so they're directly unit-testable and reusable if the
// reel ever needs a second driver (e.g. a replay/preview).

// Single bezier drives both the CSS spin animation (css/polish.css
// .case-reel-track.spin @keyframes case-reel-spin) and this tick math — they
// MUST stay the same curve or the clicks drift out of sync with the tiles.
const REEL_SPIN_BEZIER = Object.freeze({ x1: 0.08, y1: 0.6, x2: 0.1, y2: 1 });
// The last 8% of the animation is the tiny overshoot/back-correction wobble
// (see the keyframes), not real tile travel, so ticks only span the first 92%.
const REEL_TRAVEL_FRACTION = 0.92;
// Below this gap two "crossings" would sound like one smeared click — the
// bezier's fast-launch phase packs many tiles into the first handful of ms.
const REEL_TICK_MIN_GAP_MS = 20;

function cubicBezierComponent(t, c1, c2) {
    const mt = 1 - t;
    return 3 * mt * mt * t * c1 + 3 * mt * t * t * c2 + t * t * t;
}

// Bisection is enough here — this schedules audio cues, not pixels, and it
// runs once per reel open (well under 1ms for ~30 tiles x 12 iterations).
function solveBezierTForY(targetY, y1, y2, iterations = 16) {
    let lo = 0, hi = 1;
    for (let i = 0; i < iterations; i++) {
        const mid = (lo + hi) / 2;
        if (cubicBezierComponent(mid, y1, y2) < targetY) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
}

// Computes the elapsed-time offsets (ms, from spin start) at which each tile
// boundary crosses the center marker, by inverting the same cubic-bezier the
// CSS spin animation runs. `crossingCount` is the number of crossings before
// AND including the landing tile (== targetIndex, since tile 0 is the start
// and tile targetIndex is the winner) — tiles are evenly spaced in DISTANCE,
// so crossing i happens when the bezier's output (distance) reaches
// i/crossingCount, solved via bisection on the curve's y (distance)
// component, then mapped back to real elapsed time via its x (time)
// component at that same parametric t. i === crossingCount lands at
// distanceFrac 1.0, i.e. exactly at the travel-fraction boundary — matching
// the CSS keyframes, where the tile is already visually in place by 92% and
// the last 8% is only the overshoot/back-correction wobble.
export function computeCaseReelTickSchedule(spinMs, crossingCount, options = {}) {
    const duration = Number(spinMs);
    const tiles = Math.floor(Number(crossingCount));
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(tiles) || tiles < 1) return [];
    const bezier = options.bezier || REEL_SPIN_BEZIER;
    const travelFraction = Number.isFinite(options.travelFraction) ? options.travelFraction : REEL_TRAVEL_FRACTION;
    const minGapMs = Number.isFinite(options.minGapMs) ? options.minGapMs : REEL_TICK_MIN_GAP_MS;
    const travelMs = duration * travelFraction;
    const schedule = [];
    let lastTime = -Infinity;
    for (let i = 1; i <= tiles; i++) {
        const distanceFrac = i / tiles;
        const t = solveBezierTForY(distanceFrac, bezier.y1, bezier.y2);
        const timeMs = Math.round(cubicBezierComponent(t, bezier.x1, bezier.x2) * travelMs);
        if (timeMs - lastTime < minGapMs) continue; // dedupe the fast-launch blur into one click
        schedule.push({ index: i, timeMs });
        lastTime = timeMs;
    }
    return schedule;
}

// Rarities that count as a "near miss" when sitting beside the winner.
const HIGH_RARITY_NEAR_MISS = Object.freeze(['epic', 'legendary', 'exotic']);

// CS:GO-style tension: reposition (never replace) filler tiles so a
// high-rarity item often sits right next to the winner. `items[targetIndex]`
// is the already-decided winner and is never touched or counted as a donor —
// this only swaps WHERE already-rolled filler tiles land, so drop-rate odds
// (which picked those fillers before this ever runs) are untouched.
export function arrangeNearMissFillers(items, targetIndex, options = {}) {
    const arranged = Array.isArray(items) ? items.slice() : [];
    const target = Number(targetIndex);
    if (!arranged.length || !Number.isInteger(target) || target < 0 || target >= arranged.length) return arranged;

    const windowSize = Number.isFinite(options.windowSize) ? Math.max(1, Math.floor(options.windowSize)) : 2;
    const minAdjacent = Number.isFinite(options.minAdjacent) ? Math.max(0, Math.floor(options.minAdjacent)) : 1;
    const highRarities = options.highRarities || HIGH_RARITY_NEAR_MISS;
    const isHigh = item => highRarities.includes(item?.rarity);

    const windowIndices = [];
    for (let d = 1; d <= windowSize; d++) {
        if (target - d >= 0) windowIndices.push(target - d);
        if (target + d < arranged.length) windowIndices.push(target + d);
    }

    const have = windowIndices.filter(i => isHigh(arranged[i])).length;
    if (have >= minAdjacent) return arranged;

    const donors = [];
    for (let i = 0; i < arranged.length; i++) {
        if (i === target || windowIndices.includes(i)) continue;
        if (isHigh(arranged[i])) donors.push(i);
    }
    const slots = windowIndices.filter(i => !isHigh(arranged[i]));

    const needed = minAdjacent - have;
    for (let k = 0; k < needed && k < donors.length && k < slots.length; k++) {
        const from = donors[k];
        const to = slots[k];
        [arranged[from], arranged[to]] = [arranged[to], arranged[from]];
    }
    return arranged;
}
