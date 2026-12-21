// arena.js — 10+ maps with themed visuals, transparent walls, portals, bright skyboxes.
// ponytail: her map tek config objesi, build() mevcut pattern'i takip eder.
import * as THREE from 'three';
import { WeatherSystem } from './weather.js';
import { computeGoalZones } from './goal-mode.js';
import { getTexture, clearTextureCache } from './procedural-textures.js';
import { withTeamPalette, teamCourtMaterial } from './team-colors.js';
import { loadArenaDecor, disposeArenaDecor, preloadTrophyTemplate } from './arena-decor.js';
import { loadSkyboxTexture, resolveFogColor } from './skybox-loader.js';
import { MAP_PACKS, packTable, packDisplayName, createMapDynamics } from './map-packs/index.js';

export const ARENA_PRESENTATION_PROFILES = Object.freeze({
    ...packTable('presentation'),
    default: Object.freeze({ exposure: 1.10, sun: 1.80, bloomRadius: 0.22, bloomThreshold: 0.78 }),
    // Keep the open court vivid without bleaching the ball, players, or net into
    // the bright horizon. Strength remains quality-owned (including low=off).
    beach_open: Object.freeze({ exposure: 0.98, sun: 1.70, bloomRadius: 0.16, bloomThreshold: 0.84 }),
    industrial: Object.freeze({ exposure: 1.16, sun: 2.10, bloomRadius: 0.18, bloomThreshold: 0.76 }),
    // Ice Palace: snow and ice must not bloom into a white sheet over the ball.
    ice: Object.freeze({ exposure: 0.94, sun: 1.6, bloomRadius: 0.12, bloomThreshold: 0.92 }),
    neon: Object.freeze({ exposure: 1.06, sun: 1.65, bloomRadius: 0.18, bloomThreshold: 0.72 }),
    grand_stadium: Object.freeze({ exposure: 1.12, sun: 1.90, bloomRadius: 0.18, bloomThreshold: 0.82 }),
    // Map-art pass: night rooftop keeps a dim moon key so neon carries the scene.
    neon_rooftop: Object.freeze({ exposure: 1.08, sun: 0.95, bloomRadius: 0.2, bloomThreshold: 0.7 }),
    sunken_temple: Object.freeze({ exposure: 1.04, sun: 1.85, bloomRadius: 0.16, bloomThreshold: 0.84 }),
    orbital_station: Object.freeze({ exposure: 1.08, sun: 2.2, bloomRadius: 0.2, bloomThreshold: 0.76 }),
    // Landmark maps: golden hour, rainy sodium night, cold overcast, soft spring.
    sunbaked_bazaar: Object.freeze({ exposure: 1.0, sun: 2.3, bloomRadius: 0.18, bloomThreshold: 0.8 }),
    harbor_nightworks: Object.freeze({ exposure: 1.2, sun: 0.85, bloomRadius: 0.18, bloomThreshold: 0.86 }),
    alpine_research: Object.freeze({ exposure: 0.96, sun: 1.55, bloomRadius: 0.16, bloomThreshold: 0.88 }),
    jade_garden: Object.freeze({ exposure: 1.02, sun: 1.7, bloomRadius: 0.18, bloomThreshold: 0.82 })
});

export function arenaPresentationProfile(mapId) {
    return ARENA_PRESENTATION_PROFILES[mapId] || ARENA_PRESENTATION_PROFILES.default;
}

// Daha büyük court'lar + aydınlık temalar. dark space/neon → aydınlık palet.
export const MAPS = {
    beach: {
        name: '🏖️ Beach Arena',
        courtWidth: 106, courtLength: 120, wallHeight: 22, ceilingHeight: 31,
        floorRed: 0xe8a050, floorBlue: 0x7fd0e8, wallColor: 0xeaf2ff,
        skyTop: 0x3aa5ff, skyBottom: 0xcfeeff, fogColor: 0xcfeeff,
        hasOcean: true, hasGlass: true, size: 'medium', weather: 'clear', openSides: true,
    },
    beach_open: {
        name: 'Beach Volleyball',
        courtWidth: 58, courtLength: 75, wallHeight: 9, ceilingHeight: 0,
        // Deliberately separated from the default orange ball and team models:
        // coral/teal court halves hold at mid-field against a quieter sky.
        floorRed: 0xc94f5c, floorBlue: 0x168fbc, wallColor: 0xf4c56f,
        skyTop: 0x0d71c7, skyBottom: 0x8ecedc, fogColor: 0x79b7c6,
        floorMaterial: { roughness: 0.82, metalness: 0, emissiveIntensity: 0.07 },
        hasOcean: true, hasGlass: false, openAir: true, isBeachOpen: true, size: 'small', weather: 'clear', noSides: true,
        spectator: {
            bounds: { minX: -46, maxX: 46, minY: 0, maxY: 18, minZ: -50, maxZ: 50 },
            stands: [
                { side: 'west', tiers: 3, length: 34, depth: 2.2, rise: 0.75, setback: 5 },
                { side: 'east', tiers: 3, length: 34, depth: 2.2, rise: 0.75, setback: 5 }
            ]
        },
        gameplay: {
            mechanics: ['volleyball-net', 'sand-traction', 'open-air'],
            netHeight: 2.43,
            sandTraction: 0.9,
            ballGravityScale: 0.88,
            playerSpawnZ: 20,
            fallDeathY: -8
        },
        // Compact, static lobby-canvas cues. They do not affect arena geometry,
        // collision, or the selectable-map contract.
        lobbyPreview: Object.freeze([
            Object.freeze({ kind: 'shore', edge: 'north' }),
            Object.freeze({ kind: 'shore', edge: 'south' }),
            Object.freeze({ kind: 'net' }),
            Object.freeze({ kind: 'palm', x: 0.10, y: 0.17 }),
            Object.freeze({ kind: 'palm', x: 0.90, y: 0.83 }),
            Object.freeze({ kind: 'service-rings' })
        ]),
        sky: { horizonColor: 0x60b9d1, sun: true, sunColor: 0xffcf78, cloudAmount: 0.24 },
    },
    industrial: {
        name: '🏭 Factory',
        courtWidth: 111, courtLength: 123, wallHeight: 21, ceilingHeight: 28,
        floorRed: 0xe65350, floorBlue: 0x4379ed, wallColor: 0xb8cde2,
        skyTop: 0x5f94dc, skyBottom: 0xf0f6ff, fogColor: 0xe6eefb,
        floorMaterial: { roughness: 0.50, metalness: 0.18, emissiveIntensity: 0.09 },
        hasOcean: false, hasGlass: true, size: 'medium', weather: 'clear',
        // Factory's large-scale signature stays in the lobby preview only; it
        // deliberately adds no cover or collidable play-space geometry.
        lobbyPreview: Object.freeze([
            Object.freeze({ kind: 'truss', edge: 'north' }),
            Object.freeze({ kind: 'conveyor', y: 0.28 }),
            Object.freeze({ kind: 'crate', x: 0.14, y: 0.73 }),
            Object.freeze({ kind: 'crate', x: 0.82, y: 0.17 }),
            Object.freeze({ kind: 'safety-lamps' })
        ])
    },
    space: {
        name: '🚀 Space Station',
        courtWidth: 115, courtLength: 125, wallHeight: 24, ceilingHeight: 34,
        floorRed: 0xd04080, floorBlue: 0x4080d0, wallColor: 0x8090b0,
        // Violet sky light + high exposure washed the red half to salmon.
        teamCourt: { lightness: 0.3, albedo: 0.3 },
        // Deep-space black-blue: the team halves, the white hull cover and the
        // lit landmarks (gas giant behind blue, docking arm behind red) pop.
        skyTop: 0x04060e, skyBottom: 0x141b38, fogColor: 0x0e1326,
        hasOcean: false, hasGlass: true, isSpace: true, size: 'large',
        lowGravity: true, hasPortals: true, weather: 'clear', openSides: true,
        // Low gravity + lift pads under the back-wing mezzanines (y 5).
        gameplay: { mechanics: ['low-gravity', 'jump-pads', 'mezzanine-decks'], fallDeathY: -12, symmetric: true, jumpPadImpulse: 12.5 },
    },
    neon: {
        name: '🌆 Neon City',
        courtWidth: 106, courtLength: 120, wallHeight: 22, ceilingHeight: 31,
        floorRed: 0xff3d81, floorBlue: 0x2de2e6, wallColor: 0x4a3a7a,
        skyTop: 0x4a2a8a, skyBottom: 0x8a5acc, fogColor: 0x5a3a9a,
        hasOcean: false, hasGlass: true, isNeon: true, size: 'medium',
        hasPortals: true, weather: 'rain', openSides: true,
        decor: ['scoreboard', 'lights'],
    },
    circuit_dome: {
        name: 'Circuit Dome',
        courtWidth: 82, courtLength: 96, wallHeight: 20, ceilingHeight: 30,
        floorRed: 0x153f57, floorBlue: 0x174f71, wallColor: 0x35d9cc,
        skyTop: 0x061a2d, skyBottom: 0x123a50, fogColor: 0x0c2c42,
        hasOcean: false, hasGlass: true, isNeon: true, isCyber: true, size: 'medium',
        weather: 'indoor', openSides: false,
        gameplay: { mechanics: ['symmetric-lanes', 'clear-sightlines', 'pulse-rail'], fallDeathY: -12 },
        sky: { horizonColor: 0x123a50, sun: false, sunColor: 0xffffff, cloudAmount: 0 }
    },
    dojo: {
        courtWidth: 90, courtLength: 62, wallHeight: 17, ceilingHeight: 24,
        floorRed: 0x8B4513, floorBlue: 0x6e3b10, wallColor: 0x654321, fogColor: 0x87CEEB,
        isDojo: true,
        name: 'Dojo', emoji: '🥋',
        floor: 0x8B4513, wall: 0x654321, ceiling: 0x3d2b1f,
        skyTop: 0x87CEEB, skyBottom: 0xE0F0FF,
        fog: 0x87CEEB, fogNear: 30, fogFar: 120,
        ambient: 0xffeedd, hemisphere: 0xffeebb,
        size: { x: 90, z: 62 },
        props: [
            { type: 'box', pos: [0, 1, 0], size: [4, 2, 4], color: 0x654321 },
            { type: 'cylinder', pos: [-20, 3, 15], size: [0.3, 6], color: 0xff4400 },
            { type: 'cylinder', pos: [20, 3, -15], size: [0.3, 6], color: 0xff4400 }
        ],
        weather: 'none',
        decor: ['gym'],
    },
    colosseum: {
        courtWidth: 100, courtLength: 70, wallHeight: 19, ceilingHeight: 27,
        floorRed: 0xD2B48C, floorBlue: 0xb99a70, wallColor: 0xC4A882, fogColor: 0xC4A882,
        isColosseum: true,
        name: 'Colosseum', emoji: '🏛️',
        floor: 0xD2B48C, wall: 0xC4A882, ceiling: 0x8B7355,
        skyTop: 0x4169E1, skyBottom: 0x87CEEB,
        fog: 0xC4A882, fogNear: 40, fogFar: 150,
        ambient: 0xffeedd, hemisphere: 0xffddaa,
        size: { x: 100, z: 70 },
        props: [
            { type: 'cylinder', pos: [-30, 5, 0], size: [2, 10], color: 0xC4A882 },
            { type: 'cylinder', pos: [30, 5, 0], size: [2, 10], color: 0xC4A882 },
            { type: 'cylinder', pos: [0, 5, -25], size: [2, 10], color: 0xC4A882 }
        ],
        weather: 'none',
        decor: ['bleachers', 'lights'],
    },
    volcano: {
        courtWidth: 88, courtLength: 60, wallHeight: 20, ceilingHeight: 28,
        floorRed: 0x2d1b00, floorBlue: 0x1f1200, wallColor: 0x1a0f00, fogColor: 0x330000,
        // Lava-red lighting turned the blue half purple; lean on emissive.
        teamCourt: { lightness: 0.3, albedo: 0.25, emissive: 0.9 },
        isVolcano: true,
        name: 'Volcano', emoji: '🌋',
        floor: 0x2d1b00, wall: 0x1a0f00, ceiling: 0x0a0500,
        skyTop: 0x1a0000, skyBottom: 0x330000,
        fog: 0x330000, fogNear: 20, fogFar: 100,
        ambient: 0xff4400, hemisphere: 0xff2200,
        size: { x: 88, z: 60 },
        props: [
            { type: 'cone', pos: [0, 0, 0], size: [8, 15], color: 0x440000 },
            { type: 'sphere', pos: [-25, 2, 20], size: [2], color: 0xff4400 },
            { type: 'sphere', pos: [25, 2, -20], size: [2], color: 0xff4400 }
        ],
        weather: 'storm',
        gameplay: { mechanics: ['net-vents', 'lava-hazards'], fallDeathY: -12, symmetric: true },
    },
    ice: {
        name: '❄️ Ice Palace',
        courtWidth: 108, courtLength: 120, wallHeight: 22, ceilingHeight: 31,
        floorRed: 0xa8d8f0, floorBlue: 0xd8f0ff, wallColor: 0x7fb8e0,
        // Deeper blue-grey haze (was near-white): the far court, ball and
        // players keep their contrast instead of washing out.
        skyTop: 0x4f8fd8, skyBottom: 0xcfe2f2, fogColor: 0xb4cde2,
        hasOcean: false, hasGlass: true, isIce: true, size: 'medium',
        // Slippery only on the marked ice patches (_buildHazardZones), not the whole court.
        icePatches: true, weather: 'snow', openSides: true,
        gameplay: { mechanics: ['frozen-arches', 'ice-terraces', 'ice-patches', 'symmetric-spawns'], fallDeathY: -12, symmetric: true },
        sky: { horizonColor: 0xcfe2f2, sun: true, sunColor: 0xfff6ea, cloudAmount: 0.3 }
    },
    cloud: {
        name: '☁️ Cloud Realm',
        courtWidth: 120, courtLength: 132, wallHeight: 21, ceilingHeight: 29,
        floorRed: 0xffd8e8, floorBlue: 0xd8e8ff, wallColor: 0xffffff,
        skyTop: 0xaaddff, skyBottom: 0xffeef8, fogColor: 0xffeef8,
        hasOcean: false, hasGlass: true, isCloud: true, size: 'large',
        lowGravity: true, weather: 'clear', openSides: true,
    },
    // River shrine: the river crosses the midline (shallow ford, deep slow
    // pools on the wings) from the Falls (west) to the Great Tree (east).
    // Cover: GAMEPLAY_LAYOUTS.jungle; scenery: js/map-art/rework-jungle.js.
    jungle: {
        name: '🌴 Jungle',
        courtWidth: 104, courtLength: 118, wallHeight: 24, ceilingHeight: 33,
        floorRed: 0xb5563f, floorBlue: 0x2f6f9a, wallColor: 0xc4b998,
        skyTop: 0x4f97d0, skyBottom: 0xd8ead2, fogColor: 0xb8d0b4,
        floorMaterial: { roughness: 0.9, metalness: 0, emissiveIntensity: 0.05 },
        hasOcean: false, hasGlass: false, isJungle: true, size: 'medium', weather: 'rain',
        waterZones: true,
        gameplay: {
            mechanics: ['root-arches', 'river-ford', 'shrine-plinths', 'symmetric-spawns'],
            fallDeathY: -12, symmetric: true
        },
        sky: { horizonColor: 0xcfe2c4, sun: true, sunColor: 0xfff2c8, cloudAmount: 0.45 }
    },
    cyber: {
        name: '🤖 Cyber Grid',
        courtWidth: 101, courtLength: 114, wallHeight: 22, ceilingHeight: 31,
        floorRed: 0xff2266, floorBlue: 0x22ddff, wallColor: 0x334455,
        skyTop: 0x00ddff, skyBottom: 0x66ffee, fogColor: 0x44ccdd,
        hasOcean: false, hasGlass: true, isCyber: true, size: 'medium',
        hasPortals: true, weather: 'storm', openSides: true
    },
    canyon: {
        name: '🏜️ Canyon',
        courtWidth: 163, courtLength: 77, wallHeight: 31, ceilingHeight: 39,
        floorRed: 0xd4a06a, floorBlue: 0xb8885a, wallColor: 0xc89868,
        skyTop: 0x3a88cc, skyBottom: 0xeec888, fogColor: 0xeec888,
        hasOcean: false, hasGlass: false, isCanyon: true, size: 'xl', weather: 'clear',
    },
    pillar: {
        name: '🏛️ Pillar Hall',
        courtWidth: 123, courtLength: 132, wallHeight: 22, ceilingHeight: 31,
        floorRed: 0x887a6a, floorBlue: 0x6a7a8a, wallColor: 0x9a8a7a,
        skyTop: 0x6a80a0, skyBottom: 0xd0c8b8, fogColor: 0xc8c0b0,
        hasOcean: false, hasGlass: true, isPillar: true, size: 'large', weather: 'clear',
        gameplay: { mechanics: ['bank-pillars', 'open-center-lane'], fallDeathY: -12, symmetric: true }
    },
    lava: {
        name: '🌋 Lava Pit',
        courtWidth: 110, courtLength: 125, wallHeight: 22, ceilingHeight: 0,
        floorRed: 0xff3300, floorBlue: 0xff5500, wallColor: 0x4a2020,
        teamCourt: { albedo: 0.25, emissive: 0.9 },
        skyTop: 0xff4422, skyBottom: 0x662200, fogColor: 0x442200,
        hasOcean: false, hasGlass: false, isLava: true, size: 'medium',
        openAir: true, openSides: true, weather: 'clear'
    },
    crystal: {
        name: '💎 Crystal Cave',
        courtWidth: 106, courtLength: 120, wallHeight: 21, ceilingHeight: 26,
        floorRed: 0x88aacc, floorBlue: 0x6688bb, wallColor: 0x7799bb,
        skyTop: 0x4488aa, skyBottom: 0x88ccee, fogColor: 0x88ccee,
        hasOcean: false, hasGlass: false, isCrystal: true, size: 'medium',
        hasPortals: true, weather: 'clear'
    },
    mecha: {
        name: '🤖 Mecha Hangar',
        courtWidth: 144, courtLength: 145, wallHeight: 29, ceilingHeight: 38,
        floorRed: 0x556677, floorBlue: 0x445566, wallColor: 0x667788,
        skyTop: 0x334455, skyBottom: 0x8899aa, fogColor: 0x778899,
        hasOcean: false, hasGlass: true, isMecha: true, size: 'xxl',
        hasPortals: true, weather: 'clear',
        gameplay: { mechanics: ['gantry-decks', 'high-throw-line'], fallDeathY: -12, symmetric: true }
    },
    atlantis: {
        name: '🌊 Atlantis',
        courtWidth: 115, courtLength: 128, wallHeight: 24, ceilingHeight: 33,
        floorRed: 0x14758f, floorBlue: 0x125f91, wallColor: 0x59c7d4,
        skyTop: 0x003c5a, skyBottom: 0x1490a8, fogColor: 0x0b6680,
        hasOcean: false, hasGlass: true, isAtlantis: true, size: 'large',
        weather: 'clear', openSides: true,
    },
    minecraft: {
        name: '⛏️ Minecraft',
        courtWidth: 101, courtLength: 114, wallHeight: 17, ceilingHeight: 33,
        floorRed: 0x7cb342, floorBlue: 0x5a8a2a, wallColor: 0x8a6a3a,
        skyTop: 0x88ddff, skyBottom: 0xcceeff, fogColor: 0xcceeff,
        hasOcean: false, hasGlass: false, size: 'medium', weather: 'clear',
        isMinecraft: true, openSides: true
    },
    esport_arena: {
        name: '🏟️ Esport Arena',
        courtWidth: 67, courtLength: 44, wallHeight: 17, ceilingHeight: 24,
        floorRed: 0xcc3333, floorBlue: 0x3355cc, wallColor: 0xcccccc,
        skyTop: 0x88bbff, skyBottom: 0xddddee, fogColor: 0xccccdd,
        hasOcean: false, hasGlass: true, isEsport: true, size: 'medium', weather: 'indoor', openSides: true,
        decor: ['bleachers', 'scoreboard', 'lights']
    },
    dropworks: {
        name: 'Dropworks Parkour',
        courtWidth: 72, courtLength: 92, wallHeight: 34, ceilingHeight: 52,
        floorRed: 0xb84435, floorBlue: 0x3d6f91, wallColor: 0x667078,
        skyTop: 0x4a6078, skyBottom: 0xd7b98b, fogColor: 0x9aa4aa,
        hasOcean: false, hasGlass: false, isVerticalDrop: true, size: 'large',
        weather: 'clear', openSides: true,
        spectator: {
            bounds: { minX: -58, maxX: 58, minY: -18, maxY: 62, minZ: -66, maxZ: 66 },
            stands: [
                { side: 'west', tiers: 5, length: 54, depth: 2.4, rise: 1.1, setback: 6 },
                { side: 'east', tiers: 5, length: 54, depth: 2.4, rise: 1.1, setback: 6 }
            ]
        },
        gameplay: {
            mechanics: ['fall-death', 'vertical-drop', 'parkour-route', 'jump-pads'],
            fallDeathY: -14,
            respawnOnFall: true,
            jumpPadImpulse: 18,
            verticalRouteHeight: 30,
            playerSpawnZ: 29
        },
        sky: { horizonColor: 0xd8bd91, sun: true, sunColor: 0xffd79a, cloudAmount: 0.25 }
    },
    grand_stadium: {
        name: 'Grand Stadium',
        courtWidth: 96, courtLength: 118, wallHeight: 24, ceilingHeight: 42,
        floorRed: 0xc83f45, floorBlue: 0x3569c8, wallColor: 0xd7dce2,
        skyTop: 0x398bea, skyBottom: 0xd9f1ff, fogColor: 0xc8e4f2,
        hasOcean: false, hasGlass: false, isStadium: true, size: 'large',
        weather: 'clear', openSides: true,
        spectator: {
            bounds: { minX: -78, maxX: 78, minY: 0, maxY: 36, minZ: -88, maxZ: 88 },
            stands: [
                { side: 'north', tiers: 6, length: 104, depth: 2.8, rise: 1.05, setback: 5 },
                { side: 'south', tiers: 6, length: 104, depth: 2.8, rise: 1.05, setback: 5 },
                { side: 'west', tiers: 6, length: 92, depth: 2.8, rise: 1.05, setback: 5 },
                { side: 'east', tiers: 6, length: 92, depth: 2.8, rise: 1.05, setback: 5 }
            ]
        },
        gameplay: {
            mechanics: ['stadium-bounds', 'symmetric-spawns', 'spectator-sightlines'],
            fallDeathY: -10,
            playerSpawnZ: 39,
            symmetric: true
        },
        sky: { horizonColor: 0xf0d8b8, sun: true, sunColor: 0xfff0c0, cloudAmount: 0.35 },
        decor: ['seats', 'scoreboard', 'lights'],
    },
    mega_pinball: {
        name: 'Mega Pinball Complex',
        courtWidth: 960, courtLength: 1180, wallHeight: 80, ceilingHeight: 120,
        floorRed: 0x173a45, floorBlue: 0x16485a, wallColor: 0x70ddff,
        skyTop: 0x071526, skyBottom: 0x16485a, fogColor: 0x0b2432,
        hasOcean: false, hasGlass: true, isPinball: true, size: 'mega',
        weather: 'clear', openSides: false,
        gameplay: { mechanics: ['pinball-bounce', 'breakable-glass-chain', 'mega-arena'], fallDeathY: -20 },
        sky: { horizonColor: 0x16485a, sun: false, cloudAmount: 0 }
    },
    cosmetic_studio: {
        name: '✨ Cosmetic Studio',
        courtWidth: 84, courtLength: 104, wallHeight: 24, ceilingHeight: 34,
        floorRed: 0xc6e8ed, floorBlue: 0xb7deeb, wallColor: 0x539eb2,
        skyTop: 0x15436b, skyBottom: 0x78b7c8, fogColor: 0x669fb4,
        hasOcean: false, hasGlass: true, isCosmeticStudio: true, size: 'medium',
        weather: 'indoor', openSides: false,
        practiceOnly: true, hiddenFromRotation: true, noCombat: true, noBots: true,
        spectator: {
            bounds: { minX: -42, maxX: 42, minY: 0, maxY: 34, minZ: -52, maxZ: 52 },
            stands: []
        },
        gameplay: {
            mechanics: ['cosmetic-preview', 'instant-skin-swap', 'comparison-pads', 'no-combat'],
            combatEnabled: false,
            botsEnabled: false,
            ballEnabled: false,
            playerSpawnZ: 35,
            fallDeathY: -8
        },
        practice: {
            displayStage: [0, 1.15, -20],
            comparisonPads: [[-20, 0.06, 17], [0, 0.06, 17], [20, 0.06, 17]]
        },
        sky: { horizonColor: 0x9dccd6, sun: false, sunColor: 0xfff4cf, cloudAmount: 0.02 }
    },
    temple_sym: {
        name: '🏛️ Temple',
        courtWidth: 62, courtLength: 39, wallHeight: 17, ceilingHeight: 24,
        floorRed: 0xc9a878, floorBlue: 0xa89060, wallColor: 0xe8d8b0,
        skyTop: 0x6aa5ff, skyBottom: 0xffe8c8, fogColor: 0xffd8a8,
        hasOcean: false, hasGlass: false, isTemple: true, size: 'medium', weather: 'clear'
    },
    aquarium: {
        name: '🐠 Aquarium',
        courtWidth: 118, courtLength: 132, wallHeight: 24, ceilingHeight: 34,
        floorRed: 0xd06a5c, floorBlue: 0x3f8fbf, wallColor: 0x8fe6ef,
        skyTop: 0x02324a, skyBottom: 0x0a6f8c, fogColor: 0x0d5f7a,
        hasOcean: false, hasGlass: true, isAquarium: true, size: 'large',
        weather: 'indoor', openSides: false,
        spectator: {
            bounds: { minX: -74, maxX: 74, minY: 0, maxY: 44, minZ: -82, maxZ: 82 },
            stands: [
                { side: 'north', tiers: 3, length: 62, depth: 2.2, rise: 0.8, setback: 6 },
                { side: 'south', tiers: 3, length: 62, depth: 2.2, rise: 0.8, setback: 6 }
            ]
        },
        gameplay: {
            mechanics: ['glass-tunnel', 'reef-cover', 'symmetric-lanes'],
            fallDeathY: -12, playerSpawnZ: 42, symmetric: true
        },
        sky: { horizonColor: 0x0a6f8c, sun: false, sunColor: 0x8fe6ef, cloudAmount: 0 }
    },
    museum: {
        name: '🗿 Grand Museum',
        courtWidth: 132, courtLength: 142, wallHeight: 26, ceilingHeight: 36,
        floorRed: 0xb9564e, floorBlue: 0x4a63b4, wallColor: 0xf0e6d2,
        skyTop: 0x101a33, skyBottom: 0x2a3a5e, fogColor: 0x1d2942,
        hasOcean: false, hasGlass: false, isMuseum: true, size: 'xxl',
        weather: 'indoor', openSides: false,
        spectator: {
            bounds: { minX: -82, maxX: 82, minY: 0, maxY: 46, minZ: -88, maxZ: 88 },
            stands: [
                { side: 'west', tiers: 3, length: 68, depth: 2.4, rise: 0.85, setback: 8 },
                { side: 'east', tiers: 3, length: 68, depth: 2.4, rise: 0.85, setback: 8 }
            ]
        },
        gameplay: {
            mechanics: ['colonnade-cover', 'exhibit-sightlines', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 46, symmetric: true
        },
        sky: { horizonColor: 0x2a3a5e, sun: false, sunColor: 0xbcd6ff, cloudAmount: 0.05 }
    },
    casino: {
        name: '🎰 Neon Casino',
        courtWidth: 116, courtLength: 128, wallHeight: 22, ceilingHeight: 30,
        floorRed: 0xb52b45, floorBlue: 0x3350c8, wallColor: 0x2a1140,
        skyTop: 0x160726, skyBottom: 0x3a0f4d, fogColor: 0x240a35,
        hasOcean: false, hasGlass: false, isCasino: true, size: 'large',
        weather: 'indoor', openSides: false,
        spectator: {
            bounds: { minX: -72, maxX: 72, minY: 0, maxY: 40, minZ: -78, maxZ: 78 },
            stands: [
                { side: 'north', tiers: 3, length: 58, depth: 2.2, rise: 0.8, setback: 6 },
                { side: 'south', tiers: 3, length: 58, depth: 2.2, rise: 0.8, setback: 6 }
            ]
        },
        gameplay: {
            mechanics: ['slot-bank-cover', 'roulette-lanes', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 40, symmetric: true
        },
        sky: { horizonColor: 0x3a0f4d, sun: false, sunColor: 0xffd36a, cloudAmount: 0 }
    },
    subway: {
        name: '🚇 Metro Interchange',
        courtWidth: 136, courtLength: 150, wallHeight: 20, ceilingHeight: 28,
        floorRed: 0xb04a3c, floorBlue: 0x3d6f91, wallColor: 0x2d3a42,
        skyTop: 0x0b1116, skyBottom: 0x1e2a31, fogColor: 0x162026,
        hasOcean: false, hasGlass: false, isSubway: true, size: 'xxl',
        weather: 'indoor', openSides: false,
        spectator: {
            bounds: { minX: -86, maxX: 86, minY: 0, maxY: 38, minZ: -92, maxZ: 92 },
            stands: [
                { side: 'north', tiers: 3, length: 64, depth: 2.2, rise: 0.8, setback: 7 },
                { side: 'south', tiers: 3, length: 64, depth: 2.2, rise: 0.8, setback: 7 }
            ]
        },
        gameplay: {
            mechanics: ['pillar-cover', 'mezzanine-platforms', 'symmetric-spawns'],
            fallDeathY: -14, playerSpawnZ: 48, symmetric: true
        },
        sky: { horizonColor: 0x1e2a31, sun: false, sunColor: 0xffb347, cloudAmount: 0 }
    },
    // --- Map-art pass: three procedural maps. Cover + colliders live in
    // GAMEPLAY_LAYOUTS below; scenery outside the court is js/map-art/.
    neon_rooftop: {
        name: '🌃 Neon Rooftop',
        courtWidth: 96, courtLength: 112, wallHeight: 18, ceilingHeight: 0,
        floorRed: 0x9c2c52, floorBlue: 0x1f64a6, wallColor: 0xff4fa3,
        skyTop: 0x04050e, skyBottom: 0x24143a, fogColor: 0x1b1030,
        floorMaterial: { roughness: 0.38, metalness: 0.2, emissiveIntensity: 0.08 },
        hasOcean: false, hasGlass: false, isRooftop: true, openAir: true, size: 'medium', weather: 'clear',
        spectator: {
            bounds: { minX: -74, maxX: 74, minY: 0, maxY: 40, minZ: -74, maxZ: 74 },
            stands: [
                { side: 'west', tiers: 3, length: 48, depth: 2.2, rise: 0.8, setback: 6 },
                { side: 'east', tiers: 3, length: 48, depth: 2.2, rise: 0.8, setback: 6 }
            ]
        },
        gameplay: {
            mechanics: ['ac-unit-cover', 'open-center-lane', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 40, symmetric: true
        },
        sky: { horizonColor: 0x5a2a6e, sun: true, sunColor: 0xd6ddff, cloudAmount: 0.08, stars: 1 }
    },
    sunken_temple: {
        name: '🏺 Sunken Temple',
        courtWidth: 100, courtLength: 116, wallHeight: 20, ceilingHeight: 0,
        floorRed: 0xb5563f, floorBlue: 0x2f8584, wallColor: 0xc9b48a,
        skyTop: 0x4f9fd6, skyBottom: 0xd6ead0, fogColor: 0xa9c7a2,
        floorMaterial: { roughness: 0.9, metalness: 0, emissiveIntensity: 0.06 },
        hasOcean: false, hasGlass: false, isSunkenTemple: true, openAir: true, size: 'medium', weather: 'clear',
        spectator: {
            bounds: { minX: -76, maxX: 76, minY: 0, maxY: 40, minZ: -80, maxZ: 80 },
            stands: [
                { side: 'west', tiers: 3, length: 50, depth: 2.4, rise: 0.8, setback: 7 },
                { side: 'east', tiers: 3, length: 50, depth: 2.4, rise: 0.8, setback: 7 }
            ]
        },
        gameplay: {
            mechanics: ['broken-colonnade', 'fallen-drum-cover', 'open-center-lane', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 42, symmetric: true
        },
        sky: { horizonColor: 0xcfe6c0, sun: true, sunColor: 0xfff0b0, cloudAmount: 0.4 }
    },
    orbital_station: {
        name: '🛰️ Orbital Station',
        courtWidth: 104, courtLength: 120, wallHeight: 22, ceilingHeight: 30,
        floorRed: 0xc2415e, floorBlue: 0x3a6fd8, wallColor: 0x9fd4ff,
        skyTop: 0x010207, skyBottom: 0x081126, fogColor: 0x0a1226,
        floorMaterial: { roughness: 0.32, metalness: 0.45, emissiveIntensity: 0.1 },
        hasOcean: false, hasGlass: true, isOrbital: true, size: 'medium', weather: 'indoor',
        spectator: {
            bounds: { minX: -78, maxX: 78, minY: 0, maxY: 44, minZ: -82, maxZ: 82 },
            stands: [
                { side: 'west', tiers: 3, length: 52, depth: 2.2, rise: 0.8, setback: 6 },
                { side: 'east', tiers: 3, length: 52, depth: 2.2, rise: 0.8, setback: 6 }
            ]
        },
        gameplay: {
            // Low gravity is deliberately NOT set: the station look is visual only.
            mechanics: ['reactor-pylons', 'cargo-cover', 'open-center-lane', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 42, symmetric: true
        },
        sky: { horizonColor: 0x15224a, sun: true, sunColor: 0xfff4dc, cloudAmount: 0, stars: 1 }
    },
    // --- Landmark maps: one readable place each, named callout zones (shown
    // in-world on painted signs), 2-3 set-pieces to navigate by. Cover +
    // colliders: GAMEPLAY_LAYOUTS; scenery: js/map-art/landmark-*.js.
    sunbaked_bazaar: {
        name: '🏜️ Sunbaked Bazaar',
        courtWidth: 96, courtLength: 112, wallHeight: 18, ceilingHeight: 0,
        floorRed: 0xb4583a, floorBlue: 0x2c6e8f, wallColor: 0xe9c89a,
        skyTop: 0x3f73b8, skyBottom: 0xffc68a, fogColor: 0xe9b88a,
        floorMaterial: { roughness: 0.9, metalness: 0, emissiveIntensity: 0.05 },
        hasOcean: false, hasGlass: false, isBazaar: true, openAir: true, size: 'medium', weather: 'clear',
        ambientParticles: 'motes',
        callouts: Object.freeze(['Red Gate', 'Blue Gate', 'Minaret', 'Great Dome', 'Spice Row', 'Tea House', 'Well', 'Carts']),
        spectator: {
            bounds: { minX: -74, maxX: 74, minY: 0, maxY: 40, minZ: -78, maxZ: 78 },
            stands: [
                { side: 'west', tiers: 3, length: 46, depth: 2.2, rise: 0.8, setback: 7 },
                { side: 'east', tiers: 3, length: 46, depth: 2.2, rise: 0.8, setback: 7 }
            ]
        },
        gameplay: {
            mechanics: ['market-stall-cover', 'crate-hops', 'open-center-lane', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 40, symmetric: true
        },
        sky: { horizonColor: 0xffa865, sun: true, sunColor: 0xffd49a, cloudAmount: 0.2 }
    },
    harbor_nightworks: {
        name: '⚓ Harbor Nightworks',
        courtWidth: 104, courtLength: 120, wallHeight: 20, ceilingHeight: 0,
        floorRed: 0xa8423a, floorBlue: 0x2a6a9a, wallColor: 0xff9a2e,
        skyTop: 0x04070d, skyBottom: 0x1c2330, fogColor: 0x1a1f28,
        floorMaterial: { roughness: 0.22, metalness: 0.35, emissiveIntensity: 0.1 },
        hasOcean: false, hasGlass: false, isHarbor: true, openAir: true, size: 'medium', weather: 'rain',
        ambientParticles: 'mist',
        callouts: Object.freeze(['Crane', 'Shed 9', 'Berth 4', 'Stacks', 'Quay', 'Ship', 'Gate B', 'Pallets']),
        spectator: {
            bounds: { minX: -78, maxX: 78, minY: 0, maxY: 44, minZ: -82, maxZ: 82 },
            stands: [
                { side: 'west', tiers: 3, length: 50, depth: 2.2, rise: 0.8, setback: 7 },
                { side: 'east', tiers: 3, length: 50, depth: 2.2, rise: 0.8, setback: 7 }
            ]
        },
        gameplay: {
            mechanics: ['container-cover', 'barrier-hops', 'open-center-lane', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 44, symmetric: true
        },
        sky: { horizonColor: 0x4a3526, sun: true, sunColor: 0xaebbd6, cloudAmount: 0.4 }
    },
    alpine_research: {
        name: '🏔️ Alpine Research Base',
        courtWidth: 100, courtLength: 116, wallHeight: 20, ceilingHeight: 0,
        floorRed: 0xc04a3a, floorBlue: 0x2f74b0, wallColor: 0xff6a2a,
        skyTop: 0x7fa6d6, skyBottom: 0xe6edf5, fogColor: 0xd5dee8,
        floorMaterial: { roughness: 0.7, metalness: 0.05, emissiveIntensity: 0.05 },
        hasOcean: false, hasGlass: false, isAlpine: true, openAir: true, size: 'medium', weather: 'snow',
        ambientParticles: 'snow',
        callouts: Object.freeze(['Dish', 'Radome', 'Lab 2', 'Hangar', 'Ridge', 'Pines', 'Masts', 'Bunkers']),
        spectator: {
            bounds: { minX: -76, maxX: 76, minY: 0, maxY: 42, minZ: -80, maxZ: 80 },
            stands: [
                { side: 'west', tiers: 3, length: 48, depth: 2.2, rise: 0.8, setback: 7 },
                { side: 'east', tiers: 3, length: 48, depth: 2.2, rise: 0.8, setback: 7 }
            ]
        },
        gameplay: {
            mechanics: ['bunker-cover', 'antenna-masts', 'open-center-lane', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 42, symmetric: true
        },
        sky: { horizonColor: 0xf0f4f8, sun: true, sunColor: 0xffffff, cloudAmount: 0.55 }
    },
    jade_garden: {
        name: '🏯 Jade Garden Temple',
        courtWidth: 100, courtLength: 116, wallHeight: 20, ceilingHeight: 0,
        floorRed: 0xb8443a, floorBlue: 0x2f7f72, wallColor: 0xd8443a,
        skyTop: 0x8fb8d8, skyBottom: 0xf3e4da, fogColor: 0xe4ddd6,
        floorMaterial: { roughness: 0.85, metalness: 0, emissiveIntensity: 0.05 },
        hasOcean: false, hasGlass: false, isJadeGarden: true, openAir: true, size: 'medium', weather: 'clear',
        ambientParticles: 'petal',
        callouts: Object.freeze(['Pagoda', 'Moon Gate', 'Koi Pond', 'Red Bridge', 'Bell Tower', 'Bamboo', 'Lanterns', 'Rockery']),
        spectator: {
            bounds: { minX: -76, maxX: 76, minY: 0, maxY: 42, minZ: -80, maxZ: 80 },
            stands: [
                { side: 'west', tiers: 3, length: 48, depth: 2.2, rise: 0.8, setback: 7 },
                { side: 'east', tiers: 3, length: 48, depth: 2.2, rise: 0.8, setback: 7 }
            ]
        },
        gameplay: {
            mechanics: ['stone-lantern-cover', 'rockery-hops', 'open-center-lane', 'symmetric-spawns'],
            fallDeathY: -12, playerSpawnZ: 42, symmetric: true
        },
        sky: { horizonColor: 0xf6d8c8, sun: true, sunColor: 0xfff0d8, cloudAmount: 0.35 }
    }
};

// Play-area size knob. A map entry sets either courtWidth/courtLength (full
// extents, metres) or `playArea: { halfWidth, halfDepth }` (half extents from
// the centre spot; depth runs along z, the team axis). playArea wins and is
// clamped to 20..300 m (MAP_LIMITS in js/map-config.js). Everything else derives from the
// court size: arena.bounds (players, bots, ball), spawn depth, walls, floor,
// spectator bounds, parkour anchors and the fog floor (applyMapLighting).
export function applyPlayArea(config) {
    const area = config.playArea;
    if (area && typeof area === 'object') {
        const width = Number(area.halfWidth) * 2;
        const length = Number(area.halfDepth) * 2;
        if (Number.isFinite(width)) config.courtWidth = Math.min(300, Math.max(20, width));
        if (Number.isFinite(length)) config.courtLength = Math.min(300, Math.max(20, length));
    }
    return config;
}

function ensureMapMetadata(config) {
    applyPlayArea(config);
    const halfW = config.courtWidth / 2;
    const halfL = config.courtLength / 2;
    const maxY = config.ceilingHeight > 0 ? config.ceilingHeight : Math.max(config.wallHeight, 24);
    config.spectator ||= {
        bounds: {
            minX: -halfW - 12, maxX: halfW + 12,
            minY: 0, maxY: maxY + 10,
            minZ: -halfL - 12, maxZ: halfL + 12
        },
        stands: []
    };
    if (!config.spectator.stands?.length) {
        config.spectator.stands = [
            { side: 'north', tiers: 3, depth: 1.4, rise: 0.65, setback: 3, length: Math.max(10, config.courtWidth * 0.28) },
            { side: 'south', tiers: 3, depth: 1.4, rise: 0.65, setback: 3, length: Math.max(10, config.courtWidth * 0.28) }
        ];
    }
    // Joined spectators sit on the sidelines (west/east = left/right of the court).
    // Maps without sideline stands get a symmetric generated pair; the numbers must
    // match generatedSidelineStands() in js/spectator-seats.js (pinned by
    // tests/spectator-seats.test.mjs) because seat anchors are derived from them.
    if (!config.practiceOnly && !config.isCosmeticStudio
        && !config.spectator.stands.some(stand => stand?.side === 'west' || stand?.side === 'east')) {
        const length = Math.max(12, Math.min(60, Math.max(8, Number(config.courtLength) || 60) * 0.6));
        config.spectator.stands = [
            ...config.spectator.stands,
            ...['west', 'east'].map(side => ({ side, tiers: 3, depth: 1.8, rise: 0.7, setback: 4, length, generated: true }))
        ];
    }
    config.gameplay ||= { mechanics: [], fallDeathY: -12 };
    config.gameplay.mechanics ||= [];
    if (!Number.isFinite(config.gameplay.fallDeathY)) config.gameplay.fallDeathY = -12;
    config.sky ||= {
        horizonColor: config.skyBottom,
        sun: false,
        sunColor: 0xfff2c0,
        cloudAmount: 0
    };
    return config;
}

Object.values(MAPS).forEach(ensureMapMetadata);

const LOBBY_PREVIEW_KINDS = new Set([
    'shore', 'net', 'palm', 'service-rings',
    'truss', 'conveyor', 'crate', 'safety-lamps'
]);

// Pure config reader for the 2D lobby preview. The frozen command objects are
// safe to reuse and keep carousel identity separate from the live arena build.
export function getLobbyPreviewCommands(config) {
    if (!Array.isArray(config?.lobbyPreview)) return [];
    return config.lobbyPreview
        .filter(command => command && LOBBY_PREVIEW_KINDS.has(command.kind))
        .slice(0, 6);
}

// --- Gameplay layouts ---------------------------------------------------------
// The in-court geometry that changes how four flagship maps play, each built
// around one idea. Layouts are pure and RNG-free, so every client in a lobby
// builds identical colliders, and every entry is mirrored on both axes
// (x -> -x, z -> -z) so neither team nor either wing gets the better side.
// Solids use the existing {pos, radius} collider contract that ball.js,
// player.js and bot.js all read; decks use the existing one-way `platforms`
// contract (players land from above; the ball and bots pass beneath).
// ball.js / player.js / bot.js treat a {pos, radius} collider as a vertical
// cylinder spanning pos.y +/- (radius + ownRadius + PROP_COLLIDER_SLACK).
export const PROP_COLLIDER_SLACK = 2;

function mirrorXZ(x, z, entry) {
    const out = [];
    for (const sx of x === 0 ? [1] : [-1, 1]) {
        for (const sz of z === 0 ? [1] : [-1, 1]) {
            out.push(Object.freeze({ ...entry, x: sx * x, z: sz * z }));
        }
    }
    return out;
}

const GAMEPLAY_LAYOUTS = {
    // Pillars: the centre lane stays open; a net quartet, wing pair and back-flank
    // pair per half give brief cover and bank-shot angles, never a wall.
    pillar: config => {
        const height = config.wallHeight * 0.7;
        return {
            idea: 'bank-pillars',
            columns: [
                ...mirrorXZ(12, 12, { radius: 1.6, height, style: 'stone' }),
                ...mirrorXZ(30, 28, { radius: 1.3, height, style: 'stone' }),
                ...mirrorXZ(46, 46, { radius: 1.3, height, style: 'stone' })
            ]
        };
    },
    // Lanes: low pulse rails split each front court into a centre and two wing
    // lanes. Walkers are stopped; a ball clears them above the glowing field, so
    // cross-lane shots must be lobbed. Back court and the net gap stay open.
    circuit_dome: () => ({
        idea: 'front-court-lanes',
        rails: mirrorXZ(14, 16, { halfLength: 10, radius: 0.6, height: 1.5 })
    }),
    // Centre feature: two basalt vents straddle the net and kick cross-court
    // shots into sharp angles; the ball drop zone between them stays clear.
    volcano: () => ({
        idea: 'net-vents',
        columns: mirrorXZ(10, 0, { radius: 3, height: 5, style: 'vent' })
    }),
    // Crystal Cave: the two halves of a split geode straddle the net either
    // side of the drop zone (full cover), tall clusters frame the centre lane,
    // waist-high shards dot the wings and a stepped crystal terrace (1.2 m
    // step, 2.4 m ledge) rises in each back corner. `crystals` / `terraces`
    // are built by buildCrystalProps (instanced, every tier), not the generic pass.
    crystal: () => ({
        idea: 'split-geode',
        crystals: [
            ...mirrorXZ(14, 0, { radius: 2.4, height: 7, style: 'geode' }),
            ...mirrorXZ(8, 16, { radius: 1.4, height: 5.5, style: 'cluster' }),
            ...mirrorXZ(26, 8, { radius: 1.3, height: 1.8, style: 'shard', lowCover: true }),
            ...mirrorXZ(14, 32, { radius: 1.2, height: 2.6, style: 'shard', lowCover: true })
        ],
        terraces: [
            ...mirrorXZ(31, 31, { halfWidth: 1.5, halfDepth: 1.5, height: 1.2, style: 'step' }),
            ...mirrorXZ(37.5, 31, { halfWidth: 5, halfDepth: 2.5, height: 2.4, style: 'terrace' })
        ]
    }),
    // Tiers: a gantry deck in each back corner, reached with a double jump,
    // gives a high throwing line; the ball and bots pass underneath.
    mecha: () => ({
        idea: 'gantry-decks',
        decks: mirrorXZ(30, 60, { halfWidth: 8, halfDepth: 5, y: 2.6, legRadius: 0.45 })
    }),
    // Space station deck: waist-high consoles flank the net, hull pylons give
    // full cover at the inner wings, white hab modules and a cargo container
    // hold the outer wings, cargo pods dot the centre and back lanes. Lift pads
    // (buildSpaceMap) throw players onto a mezzanine in each back wing; low
    // gravity turns it into a high throwing line. Centre lane stays open.
    space: () => ({
        idea: 'orbital-mezzanine',
        columns: mirrorXZ(15, 15, { radius: 1.3, height: 9, style: 'pylon' }),
        blocks: [
            ...mirrorXZ(9, 7, { halfWidth: 3.2, halfDepth: 0.8, height: 1.5, style: 'barrier' }),
            ...mirrorXZ(40, 10, { halfWidth: 2.2, halfDepth: 3.2, height: 2.7, style: 'bunker' }),
            ...mirrorXZ(50, 24, { halfWidth: 1.3, halfDepth: 3.1, height: 2.6, style: 'container' }),
            ...mirrorXZ(6, 27, { halfWidth: 1.6, halfDepth: 1.1, height: 1.3, style: 'field-crate' }),
            ...mirrorXZ(33, 31, { halfWidth: 1.4, halfDepth: 1.4, height: 1.3, style: 'field-crate' })
        ],
        decks: mirrorXZ(44, 44, { halfWidth: 6, halfDepth: 4.5, y: 5, legRadius: 0.45 })
    }),
    // Rooftop: waist-high AC units flank the net and the back wings, exhaust
    // stacks give full cover mid-court; the centre lane stays a clean duel line.
    // `blocks` are floor-standing boxes with one solid box collider each
    // (exact extents, standable top; see blockCollider).
    neon_rooftop: () => ({
        idea: 'ac-unit-cover',
        blocks: [
            ...mirrorXZ(24, 9, { halfWidth: 3.4, halfDepth: 1.7, height: 2.4, style: 'ac' }),
            ...mirrorXZ(34, 30, { halfWidth: 1.8, halfDepth: 3.6, height: 2.6, style: 'ac' })
        ],
        columns: mirrorXZ(12, 22, { radius: 1.2, height: 4.2, style: 'stack' })
    }),
    // Ruins: an intact column pair near the net, broken stumps on the wings and
    // fallen drums in front of each back line — tall, waist and knee cover.
    sunken_temple: () => ({
        idea: 'broken-colonnade',
        columns: [
            ...mirrorXZ(15, 12, { radius: 1.5, height: 8, style: 'ruin' }),
            ...mirrorXZ(32, 24, { radius: 1.3, height: 3.4, style: 'ruin-broken', lowCover: true })
        ],
        blocks: mirrorXZ(20, 34, { halfWidth: 4, halfDepth: 1.1, height: 2.2, style: 'fallen' })
    }),
    // Station deck: reactor pylons (full cover) frame the centre, low energy
    // barriers flank the net and cargo containers guard the back wings.
    orbital_station: () => ({
        idea: 'reactor-pylons',
        columns: mirrorXZ(16, 16, { radius: 1.4, height: 9, style: 'pylon' }),
        blocks: [
            ...mirrorXZ(30, 7, { halfWidth: 3, halfDepth: 0.9, height: 2, style: 'barrier' }),
            ...mirrorXZ(32, 30, { halfWidth: 1.7, halfDepth: 3.4, height: 2.8, style: 'cargo' })
        ]
    }),
    // --- Landmark maps. Every block is a solid box with a standable top when
    // reachable; visuals are instanced part families (_buildLandmarkProp).
    // Bazaar: spice stalls flank the net (waist cover), crate hops on the
    // wings, hand carts guard the back lane, stone wells anchor the far wings.
    sunbaked_bazaar: () => ({
        idea: 'market-stalls',
        blocks: [
            ...mirrorXZ(20, 9, { halfWidth: 3.4, halfDepth: 1.5, height: 2.2, style: 'stall' }),
            ...mirrorXZ(34, 24, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(9, 28, { halfWidth: 1.2, halfDepth: 2.4, height: 1.8, style: 'cart' })
        ],
        columns: mirrorXZ(40, 12, { radius: 1.6, height: 2.2, style: 'well', lowCover: true })
    }),
    // Harbor: single containers are head-high cover you can mantle with a
    // double jump; two-high stacks are full walls on the back wings; jersey
    // barriers and pallets are quick hops.
    harbor_nightworks: () => ({
        idea: 'container-stacks',
        blocks: [
            ...mirrorXZ(22, 14, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(38, 32, { halfWidth: 3.05, halfDepth: 1.25, height: 5.2, style: 'container-stack' }),
            ...mirrorXZ(10, 22, { halfWidth: 2.2, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(34, 6, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' })
        ]
    }),
    // Research base: concrete bunkers near the net, antenna masts (full cover)
    // on the net wings, snow berms and field crates further back.
    alpine_research: () => ({
        idea: 'bunker-berms',
        blocks: [
            ...mirrorXZ(18, 12, { halfWidth: 3.2, halfDepth: 2, height: 2.7, style: 'bunker' }),
            ...mirrorXZ(8, 30, { halfWidth: 1.3, halfDepth: 1.3, height: 1.3, style: 'field-crate' }),
            ...mirrorXZ(34, 22, { halfWidth: 1, halfDepth: 3.6, height: 1.2, style: 'berm' })
        ],
        columns: mirrorXZ(30, 6, { radius: 0.8, height: 7, style: 'mast' })
    }),
    // Garden: stone lanterns ring the centre, scholar-rock rockeries on the
    // wings, low hedge planters and bronze censers shape the back court.
    jade_garden: () => ({
        idea: 'lantern-garden',
        columns: mirrorXZ(14, 12, { radius: 1, height: 2.6, style: 'stone-lantern', lowCover: true }),
        blocks: [
            ...mirrorXZ(30, 22, { halfWidth: 2.2, halfDepth: 1.6, height: 1.7, style: 'rockery' }),
            ...mirrorXZ(22, 34, { halfWidth: 3, halfDepth: 0.8, height: 1.3, style: 'planter' }),
            ...mirrorXZ(38, 6, { halfWidth: 1.3, halfDepth: 1.3, height: 1.6, style: 'censer' })
        ]
    }),
    // Ice Palace: tall ice pillars flank the centre lane, a frozen arch gates
    // each wing lane (walk and throw beneath; the lintel is a real slab),
    // raised ice terraces with a step hold the back corners and waist-high ice
    // blocks sit by the net and in front of each spawn row.
    ice: () => ({
        idea: 'frozen-arches',
        columns: [
            ...mirrorXZ(11, 12, { radius: 1.5, height: 8, style: 'ice-pillar' }),
            ...mirrorXZ(32.5, 27, { radius: 1, height: 7.4, style: 'ice-arch' }),
            ...mirrorXZ(45.5, 27, { radius: 1, height: 7.4, style: 'ice-arch' })
        ],
        blocks: [
            ...mirrorXZ(39, 27, { halfWidth: 7.5, halfDepth: 0.9, height: 7.4, bottom: 5.2, style: 'ice-lintel' }),
            ...mirrorXZ(40, 50, { halfWidth: 6, halfDepth: 4, height: 2.4, style: 'ice-terrace' }),
            ...mirrorXZ(40, 44.5, { halfWidth: 3.5, halfDepth: 1.5, height: 1.2, style: 'ice-step' }),
            ...mirrorXZ(20, 8, { halfWidth: 3, halfDepth: 1, height: 1.4, style: 'ice-block' }),
            ...mirrorXZ(10, 31, { halfWidth: 2.6, halfDepth: 1, height: 1.4, style: 'ice-block' })
        ]
    }),
    // --- 2026-12 pass: the classic "box" maps get real cover, reusing the
    // part families above (no new art, instanced/batched draw calls).
    // Factory: a container yard — head-high single boxes near the net, a
    // two-high stack on each back wing, jersey barriers screening the lanes.
    industrial: () => ({
        idea: 'container-yard',
        blocks: [
            ...mirrorXZ(12, 10, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(40, 30, { halfWidth: 3.05, halfDepth: 1.25, height: 5.2, style: 'container-stack' }),
            ...mirrorXZ(8, 26, { halfWidth: 2.2, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(36, 8, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' })
        ]
    }),
    // Beach: boardwalk carts flank the net, crate stacks dot the wings and
    // stone wells (low cover) guard the back corners.
    beach: () => ({
        idea: 'boardwalk-carts',
        blocks: [
            ...mirrorXZ(14, 10, { halfWidth: 1.2, halfDepth: 2.4, height: 1.8, style: 'cart' }),
            ...mirrorXZ(40, 14, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(10, 30, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' })
        ],
        columns: mirrorXZ(40, 34, { radius: 1.6, height: 2.2, style: 'well', lowCover: true })
    }),
    // Neon City: rooftop condensers make alleys either side of the centre
    // lane; exhaust stacks are full cover on the wings.
    neon: () => ({
        idea: 'neon-alleys',
        blocks: [
            ...mirrorXZ(14, 12, { halfWidth: 3.4, halfDepth: 1.7, height: 2.4, style: 'ac' }),
            ...mirrorXZ(38, 32, { halfWidth: 1.8, halfDepth: 3.6, height: 2.6, style: 'ac' })
        ],
        columns: mirrorXZ(32, 6, { radius: 1.2, height: 4.2, style: 'stack' })
    }),
    // Cyber Grid: data pylons (full cover) frame the centre, energy barriers
    // on the net wings, cargo blocks on the back wings.
    cyber: () => ({
        idea: 'data-pylons',
        columns: mirrorXZ(12, 12, { radius: 1.4, height: 9, style: 'pylon' }),
        blocks: [
            ...mirrorXZ(32, 7, { halfWidth: 3, halfDepth: 0.9, height: 2, style: 'barrier' }),
            ...mirrorXZ(36, 30, { halfWidth: 1.7, halfDepth: 3.4, height: 2.8, style: 'cargo' })
        ]
    }),
    // Cloud Realm: sky shrines — stone lanterns ring the centre, cloud-rock
    // rockeries on the wings, low planters in front of each back line.
    cloud: () => ({
        idea: 'sky-shrines',
        columns: mirrorXZ(14, 12, { radius: 1, height: 2.6, style: 'stone-lantern', lowCover: true }),
        blocks: [
            ...mirrorXZ(42, 30, { halfWidth: 2.2, halfDepth: 1.6, height: 1.7, style: 'rockery' }),
            ...mirrorXZ(12, 34, { halfWidth: 3, halfDepth: 0.8, height: 1.3, style: 'planter' })
        ]
    }),
    // Dojo: a small garden court — lanterns by the net, censers on the
    // wings and hedge planters screening the back corners.
    dojo: () => ({
        idea: 'dojo-garden',
        columns: mirrorXZ(8, 7, { radius: 1, height: 2.6, style: 'stone-lantern', lowCover: true }),
        blocks: [
            ...mirrorXZ(33, 3, { halfWidth: 1.3, halfDepth: 1.3, height: 1.6, style: 'censer' }),
            ...mirrorXZ(34, 15, { halfWidth: 3, halfDepth: 0.8, height: 1.3, style: 'planter' })
        ]
    }),
    // Colosseum: a standing column pair by the net (full cover), broken
    // stumps on the wings and fallen drums in front of the back line.
    colosseum: () => ({
        idea: 'arena-ruins',
        columns: [
            ...mirrorXZ(10, 6, { radius: 1.5, height: 8, style: 'ruin' }),
            ...mirrorXZ(40, 6, { radius: 1.3, height: 3.4, style: 'ruin-broken', lowCover: true })
        ],
        blocks: mirrorXZ(34, 20, { halfWidth: 4, halfDepth: 1.1, height: 2.2, style: 'fallen' })
    }),
    // Jungle: a root arch over each net wing (walk under, throw through),
    // fallen logs flank the ford, a broken shrine wall guards the inner
    // mid lane, a stepped plinth (step 1.3 m -> deck 2.6 m) is the height
    // option on each back wing and a shrine idol is full cover behind it.
    jungle: () => ({
        idea: 'river-shrine',
        blocks: [
            ...mirrorXZ(10, 9, { halfWidth: 1.1, halfDepth: 1.1, height: 5, style: 'root-pillar' }),
            ...mirrorXZ(18, 9, { halfWidth: 1.1, halfDepth: 1.1, height: 5, style: 'root-pillar' }),
            ...mirrorXZ(14, 9, { halfWidth: 5.1, halfDepth: 0.9, bottom: 3.6, height: 5, style: 'root-lintel' }),
            ...mirrorXZ(30, 12, { halfWidth: 4.5, halfDepth: 0.8, height: 1.4, style: 'jungle-log' }),
            ...mirrorXZ(22, 47, { halfWidth: 4.5, halfDepth: 0.8, height: 1.4, style: 'jungle-log' }),
            ...mirrorXZ(7, 27, { halfWidth: 2.6, halfDepth: 0.7, height: 2.2, style: 'ruin-wall' }),
            ...mirrorXZ(44, 30, { halfWidth: 3.2, halfDepth: 3.2, height: 2.6, style: 'ruin-plinth' }),
            ...mirrorXZ(39.8, 30, { halfWidth: 1, halfDepth: 1.6, height: 1.3, style: 'ruin-step' })
        ],
        columns: mirrorXZ(42, 48, { radius: 2, height: 6.4, style: 'idol' })
    }),
    // Esport Arena: a compact stage — waist barriers either side of the net
    // and cargo cases on the wings; the centre lane stays a clean duel line.
    esport_arena: () => ({
        idea: 'stage-barriers',
        blocks: [
            ...mirrorXZ(8, 4, { halfWidth: 3, halfDepth: 0.9, height: 2, style: 'barrier' }),
            ...mirrorXZ(28, 5, { halfWidth: 1.7, halfDepth: 2.6, height: 2.8, style: 'cargo' })
        ]
    })
};

// Layout styles rendered as instanced part families (see _buildLandmarkProp).
const LANDMARK_PROP_STYLES = new Set([
    'ice-pillar', 'ice-arch', 'ice-lintel', 'ice-terrace', 'ice-step', 'ice-block',
    'stall', 'crate-stack', 'cart', 'well',
    'container', 'container-stack', 'jersey', 'pallet',
    'bunker', 'field-crate', 'berm', 'mast',
    'stone-lantern', 'rockery', 'planter', 'censer'
]);
// Jungle river-shrine cover (js/arena.js _buildLandmarkProp, 'jungle' cases).
['root-pillar', 'root-lintel', 'jungle-log', 'ruin-wall', 'ruin-plinth', 'ruin-step', 'idol'].forEach(style => LANDMARK_PROP_STYLES.add(style));

// Ice Palace cover dressing (see GAMEPLAY_LAYOUTS.ice). `put` is the
// _buildLandmarkProp placer (u = long axis, v = short axis, +v faces the
// net); every part stays inside its collider and at or under its top.
// Deep glacier blue bodies with frost-white caps and cyan seams: they read
// against the pale snow and never match a team colour.
const ICE_DEEP = 0x4f98c8;
const ICE_MID = 0x78bce4;
const ICE_FROST = 0xeaf6ff;
const ICE_CRYSTAL = 0xbfeeff;
const ICE_SEAM = 0x9fd2ee;
const ICE_GLOW = 0x7ff6ff;
function putIcePropParts(style, put, L, S, entry) {
    const h = entry.height;
    if (style === 'ice-pillar') {
        put('hex', 0, 0.3, 0, 2 * L, 0.6, 2 * L, ICE_FROST);
        put('hex', 0, 3.55, 0, 1.56 * L, 5.9, 1.56 * L, ICE_DEEP);
        put('glow', 0, 3.55, 0, 0.14, 5.4, 1.6 * L, ICE_GLOW);
        put('glow', 0, 3.55, 0, 1.38 * L, 5.4, 0.14, ICE_GLOW);
        put('hex', 0, h - 1.25, 0, 2 * L, 0.5, 2 * L, ICE_FROST);
        put('hexcone', 0, h - 0.5, 0, 1.4 * L, 1, 1.4 * L, ICE_CRYSTAL);
    } else if (style === 'ice-arch') {
        // Leg of a frozen arch; its top is hidden inside the lintel slab.
        put('hex', 0, 0.25, 0, 2 * L, 0.5, 2 * L, ICE_FROST);
        put('hex', 0, (0.5 + h) / 2, 0, 1.6 * L, h - 0.5, 1.6 * L, ICE_MID);
        put('glow', 0, 2.6, 0, 0.12, 4, 1.64 * L, ICE_GLOW);
    } else if (style === 'ice-lintel') {
        const b = entry.bottom || 0;
        put('box', 0, b + 0.6, 0, 2 * L, 1.2, 2 * S, ICE_DEEP);
        put('glow', 0, b + 0.08, 0, 2 * L - 0.4, 0.1, 2 * S + 0.04, ICE_GLOW);
        put('glow', 0, b + 0.6, 0, 0.9, 0.9, 2 * S + 0.04, ICE_GLOW);
        put('box', 0, b + 1.27, 0, 2 * L, 0.14, 2 * S, ICE_FROST);
        const spike = h - b - 1.34;
        for (let k = -3; k <= 3; k++) {
            const big = k === 0;
            put('hexcone', k * 2, b + 1.34 + spike * (big ? 0.5 : 0.35), 0,
                big ? 1.7 : 1, spike * (big ? 1 : 0.7), big ? 1.7 : 1, ICE_CRYSTAL);
        }
    } else {
        // Terrace, step and waist block: glacier body, frost top, cyan lip
        // on the net-facing edge, ice-brick seams on the faces.
        put('box', 0, (h - 0.14) / 2, 0, 2 * L - 0.08, h - 0.14, 2 * S - 0.08, style === 'ice-block' ? ICE_MID : ICE_DEEP);
        put('box', 0, h - 0.07, 0, 2 * L, 0.14, 2 * S, ICE_FROST);
        put('glow', 0, h - 0.24, S - 0.05, 2 * L - 0.2, 0.1, 0.08, ICE_GLOW);
        for (const u of [-L / 3, L / 3]) put('box', u, (h - 0.14) / 2, 0, 0.08, h - 0.2, 2 * S - 0.04, ICE_SEAM);
        if (h > 2) put('box', 0, h / 2, 0, 2 * L - 0.04, 0.08, 2 * S - 0.04, ICE_SEAM);
    }
}

// Ball radius the honest-top low-cover colliders are tuned for (js/ball.js).
export const LOW_COVER_BALL_RADIUS = 0.47;

// A {pos, radius} collider blocks the ball within radius + ball + SLACK of its
// centre height — far above a waist-high prop if the centre sits on the floor.
// Sinking the centre puts the top of that reach at the prop's visual top while
// grounded players (eye 1.7) and bots still collide for props >= ~1.7 tall.
export function lowCoverCenterY(radius, height) {
    return height - (radius + LOW_COVER_BALL_RADIUS + PROP_COLLIDER_SLACK);
}

// Solid props carry their exact extents on top of the legacy {pos, radius}
// contract: boxes add minX..maxZ / minY..maxY, cylinders add bottom/top.
// player.js stops a body only while its feet are below `top` and lands it on
// the top face (see `platforms` entries flagged `solid`); ball.js sweeps the
// ball against the exact shape so side AND top faces bounce, at any speed.
// Tops no higher than this get a standable platform (double jump ~3.2 m).
export const SOLID_TOP_STANDABLE_MAX = 4.5;

// Pure: the solid box collider for a layout block (shared by builder + tests).
// `bottom` (default 0) lifts the box off the floor: floating slabs, canopies,
// arch segments. ball.js bounces off every face; player.js bumps its head on a
// raised underside (resolveHeadBump) instead of being shoved sideways.
export function blockCollider(block) {
    const { x, z, halfWidth: hw, halfDepth: hd, height: h } = block;
    const bottom = Number.isFinite(block.bottom) ? block.bottom : 0;
    return {
        minX: x - hw, maxX: x + hw, minY: bottom, maxY: h, minZ: z - hd, maxZ: z + hd,
        bottom, top: h
    };
}

// --- Collider broadphase -------------------------------------------------------
// Uniform XZ grid over arena.collidables. Each collider is filed in every cell
// its footprint (box extents, or pos +/- radius) touches, grown by
// COLLIDER_GRID_PAD, so a query point within PAD metres of a collider always
// lands in one of its cells. Callers whose reach exceeds PAD get the full list.
// Collidables are static once built (nothing moves pos after load), so the grid
// is rebuilt only when the list is replaced or grows (Arena.getNearbyCollidables).
export const COLLIDER_GRID_CELL = 8;
export const COLLIDER_GRID_PAD = 4;
const EMPTY_COLLIDERS = Object.freeze([]);

export function buildColliderGrid(colliders, cellSize = COLLIDER_GRID_CELL, pad = COLLIDER_GRID_PAD) {
    const cells = new Map();
    const overflow = [];
    for (const c of colliders) {
        const r = Number(c.radius) || 0;
        const minX = Number.isFinite(c.minX) ? c.minX : c.pos?.x - r;
        const maxX = Number.isFinite(c.maxX) ? c.maxX : c.pos?.x + r;
        const minZ = Number.isFinite(c.minZ) ? c.minZ : c.pos?.z - r;
        const maxZ = Number.isFinite(c.maxZ) ? c.maxZ : c.pos?.z + r;
        if (![minX, maxX, minZ, maxZ].every(Number.isFinite)) { overflow.push(c); continue; }
        const x0 = Math.floor((minX - pad) / cellSize), x1 = Math.floor((maxX + pad) / cellSize);
        const z0 = Math.floor((minZ - pad) / cellSize), z1 = Math.floor((maxZ + pad) / cellSize);
        for (let x = x0; x <= x1; x++) {
            for (let z = z0; z <= z1; z++) {
                const key = x * 65536 + z;
                const list = cells.get(key);
                if (list) list.push(c); else cells.set(key, [c]);
            }
        }
    }
    // Colliders without a usable footprint are checked everywhere.
    if (overflow.length) for (const list of cells.values()) list.push(...overflow);
    const fallback = overflow.length ? overflow : EMPTY_COLLIDERS;
    return {
        list: colliders, count: colliders.length, cellSize, pad,
        query(x, z) {
            return cells.get(Math.floor(x / cellSize) * 65536 + Math.floor(z / cellSize)) || fallback;
        }
    };
}

// --- Static batching ----------------------------------------------------------
// The legacy per-map builders add one Mesh (and one material) per prop part, so
// a map costs one draw call per part. After the synchronous build, top-level
// static meshes whose materials are equivalent are merged into one mesh per
// material (world transforms baked in). A mesh is left alone when anything may
// touch it later: it is referenced from an arena field (animated props,
// portals, ocean...), is a breakable collider, has a name, children, onBeforeRender,
// a customised shader (onBeforeCompile) or userData.noBatch. Lazily loaded
// layers (map-art, GLB decor) and weather are added later and never batched.
// `userData.batchedBoxes` keeps each source's world AABB for the solid-prop test.
const BATCH_SKIP_MATERIAL_KEYS = new Set(['uuid', 'name', 'id', 'version', 'userData', 'uniforms', 'defines', 'type']);

function batchValueKey(value) {
    if (value === null || value === undefined) return 'n';
    const t = typeof value;
    if (t === 'number' || t === 'boolean' || t === 'string') return `${t[0]}${value}`;
    if (t === 'function') return null;
    if (value.isColor) return `c${value.getHex()}`;
    if (value.isTexture) return `x${value.uuid}`;
    if (typeof value.toArray === 'function') return `v${value.toArray().join(',')}`;
    // Plain option bags (ShaderMaterial.extensions, defaultAttributeValues).
    if (Object.getPrototypeOf(value) === Object.prototype) {
        try { return `j${JSON.stringify(value)}`; } catch { return undefined; }
    }
    return undefined; // unknown object: not batchable
}

// Equivalence key for a material, or null if it must not be shared.
export function batchMaterialKey(material) {
    if (!material || Array.isArray(material) || Object.hasOwn(material, 'onBeforeCompile')
        || Object.hasOwn(material, 'customProgramCacheKey') || material.userData?.noBatch) return null;
    const parts = [material.type];
    for (const key of Object.keys(material)) {
        if (BATCH_SKIP_MATERIAL_KEYS.has(key) || key.startsWith('_')) continue;
        const value = batchValueKey(material[key]);
        if (value === null) continue;
        if (value === undefined) {
            // Plain clipping/plane arrays etc. Only an empty array is harmless.
            if (Array.isArray(material[key]) && material[key].length === 0) continue;
            return null;
        }
        parts.push(`${key}=${value}`);
    }
    if (material.isShaderMaterial) {
        parts.push(material.vertexShader, material.fragmentShader, JSON.stringify(material.defines || {}));
        for (const [name, uniform] of Object.entries(material.uniforms || {})) {
            const value = batchValueKey(uniform?.value);
            if (value === null || value === undefined) return null;
            parts.push(`u${name}=${value}`);
        }
    }
    return parts.join('|');
}

function batchGeometryKey(geometry) {
    // Draw groups only matter for multi-material meshes (never batched), so
    // BoxGeometry's six face groups are simply dropped in the merge.
    if (!geometry?.isBufferGeometry || geometry.morphAttributes?.position) return null;
    const attrs = Object.keys(geometry.attributes).sort();
    if (!attrs.includes('position')) return null;
    const desc = attrs.map(name => {
        const a = geometry.attributes[name];
        return a.isInterleavedBufferAttribute ? null : `${name}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`;
    });
    return desc.includes(null) ? null : `${desc.join(',')}|${geometry.index ? 'i' : 'n'}`;
}

// Merge same-layout geometries already in world space (no addon import: the
// arena module must load without the three/addons import map in tests).
function mergeWorldGeometries(geometries) {
    const merged = new THREE.BufferGeometry();
    const first = geometries[0];
    for (const name of Object.keys(first.attributes)) {
        const src = first.attributes[name];
        const total = geometries.reduce((n, g) => n + g.attributes[name].array.length, 0);
        const array = new src.array.constructor(total);
        let offset = 0;
        for (const g of geometries) { array.set(g.attributes[name].array, offset); offset += g.attributes[name].array.length; }
        merged.setAttribute(name, new THREE.BufferAttribute(array, src.itemSize, src.normalized));
    }
    if (first.index) {
        const count = geometries.reduce((n, g) => n + g.index.count, 0);
        const vertices = merged.attributes.position.count;
        const index = new (vertices > 65535 ? Uint32Array : Uint16Array)(count);
        let offset = 0;
        let base = 0;
        for (const g of geometries) {
            const src = g.index.array;
            for (let i = 0; i < src.length; i++) index[offset + i] = src[i] + base;
            offset += src.length;
            base += g.attributes.position.count;
        }
        merged.setIndex(new THREE.BufferAttribute(index, 1));
    }
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
}

// Deterministic per-map RNG (mulberry32 over an FNV-1a hash of the map id).
// Every prop that registers a collider must be placed with it — never with the
// unseeded global RNG — so all clients in a lobby build identical collision.
export function mapRandom(seedText) {
    let state = 2166136261;
    const text = String(seedText);
    for (let i = 0; i < text.length; i++) {
        state ^= text.charCodeAt(i);
        state = Math.imul(state, 16777619);
    }
    return () => {
        state = (state + 0x6D2B79F5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Point on the ray from the court centre at `angle` that sits `margin` metres
// outside the court rectangle — background scenery placed on a "ring" around
// the court must never land inside the (rectangular) play space.
export function outsideCourtPoint(courtWidth, courtLength, angle, margin = 0) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const edge = Math.min(
        Math.abs(c) > 1e-9 ? (courtWidth / 2) / Math.abs(c) : Infinity,
        Math.abs(s) > 1e-9 ? (courtLength / 2) / Math.abs(s) : Infinity
    );
    return { x: c * (edge + margin), z: s * (edge + margin) };
}

// --- Parkour ------------------------------------------------------------------
// Every dodgeball map gets climbable height: in each quadrant a three-piece
// chain (step -> ledge -> perch) rises away from the centre lane toward the
// side wall, so a player can meet the ball from above. The chain is mirrored
// on both axes (identical for both teams and both wings), every piece stays
// on its own half (never bridging the centre line), and each rise is one
// comfortable single jump (jump apex = jumpForce^2 / (2 * gravity) = 1.6 m).
// Pieces are solid boxes (blockCollider): the ball bounces off every face and
// players stand on every top. Visuals: js/arena.js buildParkour (instanced).
export const PARKOUR_STEP_RISE = 1.2;
export const PARKOUR_CENTER_GAP = 3;     // min distance from the midline (z = 0)
export const PARKOUR_LANE_HALF_WIDTH = 6; // centre lane kept free (|x| < 6)
const PARKOUR_CHAIN = Object.freeze([
    Object.freeze({ kind: 'step', dx: 0, halfWidth: 1.2, halfDepth: 1.2, height: PARKOUR_STEP_RISE }),
    Object.freeze({ kind: 'ledge', dx: 2.4, halfWidth: 1.2, halfDepth: 1.5, height: PARKOUR_STEP_RISE * 2 }),
    Object.freeze({ kind: 'perch', dx: 5, halfWidth: 1.4, halfDepth: 1.8, height: PARKOUR_STEP_RISE * 3 })
]);

// style: 'wood' | 'stone' | 'container' | 'pad' | 'ice' | 'block'. `glow`
// renders the cap unlit (sci-fi / lava rims). `anchor` overrides the default
// quadrant anchor { x, z } (the step's centre) where a map's own props or
// hazards sit on the default spot; `flip` runs the chain toward the centre.
export const PARKOUR_THEMES = Object.freeze({
    ...packTable('parkour'),
    beach: { style: 'wood', body: 0xb98652, cap: 0xf0d7a0 },
    beach_open: { style: 'wood', body: 0xc28e5c, cap: 0xf4c56f, anchor: { x: 11, z: 9 } },
    industrial: { style: 'container', body: 0x5c6b7a, cap: 0xf2b134 },
    space: { style: 'pad', body: 0xc2ccdc, cap: 0x66e0ff, glow: true, anchor: { x: 21, z: 21 } },
    neon: { style: 'pad', body: 0x2a1f3d, cap: 0xff3d81, glow: true, anchor: { x: 19, z: 20 } },
    circuit_dome: { style: 'pad', body: 0x0e2a3f, cap: 0xb7ff43, glow: true },
    dojo: { style: 'wood', body: 0x7a4a24, cap: 0xd9b77a },
    colosseum: { style: 'stone', body: 0xd8c7a0, cap: 0xf0e0c0 },
    volcano: { style: 'stone', body: 0x3a2a26, cap: 0xff6a1a, glow: true, anchor: { x: 20, z: 7 } },
    ice: { style: 'ice', body: 0x9fd4f0, cap: 0xe8f7ff },
    cloud: { style: 'pad', body: 0xe8f0ff, cap: 0xffe38a, glow: true },
    jungle: { style: 'stone', body: 0xc4b998, cap: 0x7fb04f },
    cyber: { style: 'pad', body: 0x14202e, cap: 0x22ddff, glow: true, anchor: { x: 17, z: 19 } },
    canyon: { style: 'stone', body: 0xa8703f, cap: 0xd0a070 },
    pillar: { style: 'stone', body: 0x9a8a7a, cap: 0xbaa88a },
    lava: { style: 'stone', body: 0x4a3a36, cap: 0xff8833, glow: true },
    crystal: { style: 'pad', body: 0xbdb6ee, cap: 0xc9f2ff, glow: true, anchor: { x: 19, z: 20 } },
    mecha: { style: 'container', body: 0x556677, cap: 0x88aacc, anchor: { x: 28, z: 24 } },
    atlantis: { style: 'stone', body: 0x2f7f86, cap: 0x6ee0dc },
    minecraft: { style: 'block', body: 0x8a6a3a, cap: 0x7cb342 },
    esport_arena: { style: 'pad', body: 0x3d5274, cap: 0x4fc3ff, glow: true },
    dropworks: { style: 'container', body: 0x4f5961, cap: 0xffb347 },
    grand_stadium: { style: 'stone', body: 0xe6e9ee, cap: 0x2e7d32 },
    mega_pinball: { style: 'pad', body: 0x1a2a44, cap: 0x70ddff, glow: true },
    temple_sym: { style: 'stone', body: 0xbaa88a, cap: 0xd4c4a0, anchor: { x: 16.5, z: 6 } },
    aquarium: { style: 'stone', body: 0x2f7f86, cap: 0x8cffc1 },
    museum: { style: 'stone', body: 0xf0e6d2, cap: 0xd9cbb0 },
    casino: { style: 'pad', body: 0x3a1a52, cap: 0xffd36a, glow: true },
    subway: { style: 'container', body: 0x39474f, cap: 0xffb347 },
    neon_rooftop: { style: 'container', body: 0x2a2438, cap: 0xff4fa3, glow: true },
    sunken_temple: { style: 'stone', body: 0x8f8a6a, cap: 0x5f8f4a },
    orbital_station: { style: 'pad', body: 0x4a5a80, cap: 0x9fd4ff, glow: true },
    sunbaked_bazaar: { style: 'wood', body: 0xb07a45, cap: 0xe0873a },
    harbor_nightworks: { style: 'container', body: 0x2c5d7a, cap: 0xff9a2e },
    alpine_research: { style: 'container', body: 0x6c7a88, cap: 0xe8f4ff },
    jade_garden: { style: 'wood', body: 0x7a3a2a, cap: 0x3fa88a, anchor: { x: 18, z: 26 } }
});

function playerSpawnDepth(config) {
    const configured = Number(config?.gameplay?.playerSpawnZ);
    return Number.isFinite(configured)
        ? Math.min(Math.abs(configured), config.courtLength / 2 - 3)
        : config.courtLength / 3;
}

// Pure + RNG-free: every client builds the same parkour. Returns null for maps
// without a theme (practice studio, custom maps).
export function getParkourLayout(mapId, config = MAPS[mapId]) {
    const theme = Object.hasOwn(PARKOUR_THEMES, mapId) ? PARKOUR_THEMES[mapId] : null;
    if (!theme || !config) return null;
    const halfW = config.courtWidth / 2;
    const spawnZ = playerSpawnDepth(config);
    const ax = theme.anchor?.x ?? Math.min(Math.max(halfW * 0.45, 9), 34);
    const az = theme.anchor?.z ?? Math.min(Math.max(spawnZ * 0.5, 6), spawnZ - 7, 32);
    const dir = theme.flip ? -1 : 1;
    const pieces = [];
    for (const link of PARKOUR_CHAIN) {
        pieces.push(...mirrorXZ(ax + dir * link.dx, az, {
            kind: link.kind, halfWidth: link.halfWidth, halfDepth: link.halfDepth, height: link.height
        }));
    }
    return Object.freeze({ theme, pieces: Object.freeze(pieces) });
}

export function getGameplayLayout(mapId, config = MAPS[mapId]) {
    if (!config || !Object.hasOwn(GAMEPLAY_LAYOUTS, mapId)) return null;
    return GAMEPLAY_LAYOUTS[mapId](config);
}

export function getArenaBounds(config, margin = 0) {
    const safeMargin = Number.isFinite(margin) ? Math.max(0, margin) : 0;
    const halfW = Math.max(0, Number(config?.courtWidth) || 0) / 2;
    const halfL = Math.max(0, Number(config?.courtLength) || 0) / 2;
    const maxY = Number(config?.ceilingHeight) > 0
        ? Number(config.ceilingHeight)
        : Math.max(Number(config?.wallHeight) || 0, 24);
    return {
        minX: -halfW - safeMargin,
        maxX: halfW + safeMargin,
        minY: 0,
        maxY,
        minZ: -halfL - safeMargin,
        maxZ: halfL + safeMargin
    };
}

export function getSpectatorBounds(config) {
    const explicit = config?.spectator?.bounds;
    return explicit ? { ...explicit } : getArenaBounds(config, 12);
}

export function isOutsideArenaBounds(position, bounds) {
    if (!position || !bounds) return true;
    return position.x < bounds.minX || position.x > bounds.maxX
        || position.z < bounds.minZ || position.z > bounds.maxZ
        || (Number.isFinite(bounds.minY) && position.y < bounds.minY)
        || (Number.isFinite(bounds.maxY) && position.y > bounds.maxY);
}

export function isFallDeathPosition(position, config) {
    const fallDeathY = Number(config?.gameplay?.fallDeathY);
    return Number.isFinite(position?.y) && Number.isFinite(fallDeathY) && position.y < fallDeathY;
}

const colorNumber = value => Number.parseInt(String(value).replace('#', ''), 16);

export function registerCustomMap(id, custom) {
    if (!/^custom-[a-z0-9_-]{1,40}$/i.test(id) || !custom?.dimensions || !custom?.colors) return false;
    MAPS[id] = ensureMapMetadata({
        name: custom.name,
        courtWidth: custom.dimensions.width,
        courtLength: custom.dimensions.length,
        wallHeight: custom.dimensions.wallHeight,
        ceilingHeight: custom.flags?.openAir ? 0 : custom.dimensions.ceilingHeight,
        floorRed: colorNumber(custom.colors.floorRed),
        floorBlue: colorNumber(custom.colors.floorBlue),
        wallColor: colorNumber(custom.colors.wall),
        skyTop: colorNumber(custom.colors.sky),
        skyBottom: colorNumber(custom.colors.sky),
        fogColor: colorNumber(custom.colors.fog),
        weather: custom.weather,
        openSides: custom.flags?.openSides,
        openAir: custom.flags?.openAir,
        isIce: custom.flags?.slippery,
        slippery: custom.flags?.slippery,
        lowGravity: custom.flags?.lowGravity,
        hasPortals: custom.flags?.portals,
        customProps: custom.props,
        size: 'custom'
    });
    return true;
}

// ponytail: per-map UI theme — CSS custom property overrides keyed by mapId.
// Applied via _applyTheme() so the HUD matches the active arena's palette.
export const MAP_THEMES = {
    beach:        { '--ui-primary': '#e8a050', '--ui-secondary': '#7fd0e8', '--ui-bg': '#1a2a3e', '--ui-accent': '#ffb066' },
    beach_open:   { '--ui-primary': '#e8a050', '--ui-secondary': '#d0a860', '--ui-bg': '#2e2418', '--ui-accent': '#ffcc66' },
    industrial:   { '--ui-primary': '#d85c5c', '--ui-secondary': '#5c7fe0', '--ui-bg': '#1a1f2e', '--ui-accent': '#ff8844' },
    space:        { '--ui-primary': '#d04080', '--ui-secondary': '#4080d0', '--ui-bg': '#0a0a1e', '--ui-accent': '#ff66aa' },
    neon:         { '--ui-primary': '#ff3d81', '--ui-secondary': '#2de2e6', '--ui-bg': '#1a0e2e', '--ui-accent': '#ff44cc' },
    circuit_dome: { '--ui-primary': '#b7ff43', '--ui-secondary': '#35d9cc', '--ui-bg': '#061a2d', '--ui-accent': '#e9ff9a' },
    cosmetic_studio: { '--ui-primary': '#38c7cf', '--ui-secondary': '#8adff2', '--ui-bg': '#102f42', '--ui-accent': '#f4c95d' },
    dojo:         { '--ui-primary': '#cc9933', '--ui-secondary': '#996633', '--ui-bg': '#1a1410', '--ui-accent': '#ffaa44' },
    garden:       { '--ui-primary': '#44aa66', '--ui-secondary': '#88cc44', '--ui-bg': '#0e1a14', '--ui-accent': '#66ff99' },
    sunset:       { '--ui-primary': '#ff7744', '--ui-secondary': '#ffaa44', '--ui-bg': '#2e1810', '--ui-accent': '#ffaa66' },
    frost:        { '--ui-primary': '#44aaff', '--ui-secondary': '#88ddff', '--ui-bg': '#0a1a2e', '--ui-accent': '#aaddff' },
    lava:         { '--ui-primary': '#ff5533', '--ui-secondary': '#ffaa44', '--ui-bg': '#2e0a0a', '--ui-accent': '#ff8833' },
    tournament:   { '--ui-primary': '#ffcc44', '--ui-secondary': '#ff8844', '--ui-bg': '#1a1a0a', '--ui-accent': '#ffaa44' },
    rooftop:      { '--ui-primary': '#5577aa', '--ui-secondary': '#8899bb', '--ui-bg': '#101418', '--ui-accent': '#aabbdd' },
    temple:       { '--ui-primary': '#c9a878', '--ui-secondary': '#a89060', '--ui-bg': '#1e1a14', '--ui-accent': '#ffd8a8' },
    aquarium:     { '--ui-primary': '#4fd6e8', '--ui-secondary': '#7de3b0', '--ui-bg': '#04283a', '--ui-accent': '#ffd27a' },
    museum:       { '--ui-primary': '#e5d5ac', '--ui-secondary': '#8fa8e0', '--ui-bg': '#131c33', '--ui-accent': '#ffd489' },
    casino:       { '--ui-primary': '#ffd36a', '--ui-secondary': '#ff4d7d', '--ui-bg': '#1a0a28', '--ui-accent': '#ff6adf' },
    subway:       { '--ui-primary': '#ffb347', '--ui-secondary': '#6fc3d8', '--ui-bg': '#101a20', '--ui-accent': '#ffd88a' },
    neon_rooftop: { '--ui-primary': '#ff4fa3', '--ui-secondary': '#35e0ff', '--ui-bg': '#120a22', '--ui-accent': '#ffd23d' },
    sunken_temple: { '--ui-primary': '#d9a441', '--ui-secondary': '#3fb3a6', '--ui-bg': '#10201a', '--ui-accent': '#f4e3b0' },
    orbital_station: { '--ui-primary': '#9fd4ff', '--ui-secondary': '#ff7a93', '--ui-bg': '#070d1e', '--ui-accent': '#ffe2a8' },
    sunbaked_bazaar: { '--ui-primary': '#e0873a', '--ui-secondary': '#2c8fb5', '--ui-bg': '#2a1a10', '--ui-accent': '#ffd27a' },
    harbor_nightworks: { '--ui-primary': '#ff9a2e', '--ui-secondary': '#3ab0d8', '--ui-bg': '#0a1018', '--ui-accent': '#ffcf6a' },
    alpine_research: { '--ui-primary': '#ff6a2a', '--ui-secondary': '#5ab4e0', '--ui-bg': '#0e1822', '--ui-accent': '#e8f4ff' },
    jade_garden: { '--ui-primary': '#d8443a', '--ui-secondary': '#3fa88a', '--ui-bg': '#10201a', '--ui-accent': '#f6c8d8' },
    classic:      { '--ui-primary': '#457bca', '--ui-secondary': '#6fa8dc', '--ui-bg': '#0f0f23', '--ui-accent': '#ff8800' }
};

// Map packs (js/map-packs/, contract in docs/MAP_PACKS.md): the mutable
// per-map tables are filled here; the frozen ones spread packTable(field) as
// their first entries. The display name follows the UI language.
function registerMapPacks() {
    for (const pack of MAP_PACKS) {
        if (Object.hasOwn(MAPS, pack.id)) continue;
        const config = ensureMapMetadata(JSON.parse(JSON.stringify(pack.map)));
        Object.defineProperty(config, 'name', {
            enumerable: true, configurable: true,
            get: () => packDisplayName(pack)
        });
        MAPS[pack.id] = config;
        GAMEPLAY_LAYOUTS[pack.id] = pack.layout;
        MAP_THEMES[pack.id] = packTable('theme')[pack.id];
    }
}
registerMapPacks();

// Per-map lighting presets (map-art pass). `sun` is the direction TOWARD the
// sun/moon: it places the shadow-casting DirectionalLight and the sky-dome
// disc, so shadows and the visible sun agree. Hemisphere/ambient retint the
// renderer's fill lights; fogNear/fogFar reshape its linear fog (fog colour
// stays owned by config.fogColor). Maps without a preset get the renderer's
// original rig back on every switch (captured once in _applyLighting).
// Sun intensity stays owned by ARENA_PRESENTATION_PROFILES.
export const MAP_LIGHTING = Object.freeze({
    ...packTable('lighting'),
    beach_open: Object.freeze({ sun: [-0.55, 0.6, -0.58], sunColor: 0xffe2b8, hemiSky: 0x9fd8ff, hemiGround: 0xf2c78f, hemiIntensity: 0.5, ambient: 0x9fb4d8, ambientIntensity: 0.5, fogNear: 70, fogFar: 240 }),
    // Ice Palace: cold sun straight from the east (z = 0) so both teams see the
    // same light; bright sky fill keeps ice shadows readable; fog pushed far out.
    ice: Object.freeze({ sun: [0.78, 0.62, 0], sunColor: 0xfff2e0, hemiSky: 0xdcecff, hemiGround: 0x9ab4cc, hemiIntensity: 0.72, ambient: 0xa8bed6, ambientIntensity: 0.55, fogNear: 120, fogFar: 460 }),
    industrial: Object.freeze({ sun: [0.35, 0.85, 0.4], sunColor: 0xf2f6ff, hemiSky: 0xdfe8f5, hemiGround: 0x8a8f98, hemiIntensity: 0.55, ambient: 0x9aa8bc, ambientIntensity: 0.55, fogNear: 55, fogFar: 210 }),
    neon: Object.freeze({ sun: [-0.3, 0.7, 0.5], sunColor: 0xd2b4ff, hemiSky: 0x8a6ad8, hemiGround: 0x2a1840, hemiIntensity: 0.5, ambient: 0x6a5a9a, ambientIntensity: 0.55, fogNear: 45, fogFar: 180 }),
    grand_stadium: Object.freeze({ sun: [0.4, 0.82, -0.42], sunColor: 0xfff3dc, hemiSky: 0xbfe6ff, hemiGround: 0x88b070, hemiIntensity: 0.5, ambient: 0x9ab0cc, ambientIntensity: 0.55, fogNear: 90, fogFar: 300 }),
    pillar: Object.freeze({ sun: [-0.5, 0.7, 0.35], sunColor: 0xffe0b0, hemiSky: 0xf0dcc0, hemiGround: 0x806a50, hemiIntensity: 0.5, ambient: 0xb0a090, ambientIntensity: 0.5, fogNear: 60, fogFar: 230 }),
    // Space: cool white starlight from the gas giant side, blue-grey fill,
    // fog pushed far out so the landmarks behind each end stay crisp.
    space: Object.freeze({ sun: [0.3, 0.8, 0.45], sunColor: 0xf4f6ff, hemiSky: 0xb8c6ff, hemiGround: 0x4a5270, hemiIntensity: 0.65, ambient: 0x9aa6d0, ambientIntensity: 0.65, fogNear: 110, fogFar: 420 }),
    circuit_dome: Object.freeze({ sun: [0.2, 0.9, 0.3], sunColor: 0xbff6ff, hemiSky: 0x35d9cc, hemiGround: 0x0c2c42, hemiIntensity: 0.55, ambient: 0x2a6a80, ambientIntensity: 0.6, fogNear: 45, fogFar: 170 }),
    volcano: Object.freeze({ sun: [0.6, 0.45, -0.4], sunColor: 0xff9a60, hemiSky: 0xff6a3a, hemiGround: 0x2a0800, hemiIntensity: 0.55, ambient: 0x803020, ambientIntensity: 0.5, fogNear: 32, fogFar: 150 }),
    crystal: Object.freeze({ sun: [-0.4, 0.78, 0.48], sunColor: 0xf4eeff, hemiSky: 0xd8ccff, hemiGround: 0x4a3f78, hemiIntensity: 0.55, ambient: 0xa89cd0, ambientIntensity: 0.55, fogNear: 75, fogFar: 280 }),
    mecha: Object.freeze({ sun: [0.3, 0.8, -0.5], sunColor: 0xe8f0ff, hemiSky: 0xb8c8dc, hemiGround: 0x404a58, hemiIntensity: 0.5, ambient: 0x7a8aa0, ambientIntensity: 0.6, fogNear: 70, fogFar: 270 }),
    neon_rooftop: Object.freeze({ sun: [-0.42, 0.52, -0.74], sunColor: 0xb8c4ff, hemiSky: 0x7a5ad0, hemiGround: 0x1a0f2a, hemiIntensity: 0.6, ambient: 0x5a4a8a, ambientIntensity: 0.62, fogNear: 80, fogFar: 360 }),
    // Sun high and from the side so both teams see lit stone, never backlit.
    jungle: Object.freeze({ sun: [0.62, 0.78, 0.12], sunColor: 0xfff2d0, hemiSky: 0xd4ecff, hemiGround: 0x8f8a68, hemiIntensity: 0.62, ambient: 0xb8c0a8, ambientIntensity: 0.6, fogNear: 110, fogFar: 380 }),
    sunken_temple: Object.freeze({ sun: [0.45, 0.72, -0.52], sunColor: 0xfff0c0, hemiSky: 0xcfe8ff, hemiGround: 0x5a7a40, hemiIntensity: 0.55, ambient: 0x9ab090, ambientIntensity: 0.5, fogNear: 90, fogFar: 330 }),
    orbital_station: Object.freeze({ sun: [-0.62, 0.58, -0.52], sunColor: 0xfff8ec, hemiSky: 0x6f9ad8, hemiGround: 0x10182a, hemiIntensity: 0.4, ambient: 0x4a5a80, ambientIntensity: 0.55, fogNear: 140, fogFar: 460 }),
    sunbaked_bazaar: Object.freeze({ sun: [0.62, 0.3, -0.72], sunColor: 0xffc27a, hemiSky: 0xffdcb0, hemiGround: 0xa0643a, hemiIntensity: 0.55, ambient: 0xc89a70, ambientIntensity: 0.42, fogNear: 110, fogFar: 420 }),
    harbor_nightworks: Object.freeze({ sun: [-0.35, 0.55, 0.76], sunColor: 0x9fb4d8, hemiSky: 0x4a5e7e, hemiGround: 0x3a2818, hemiIntensity: 0.8, ambient: 0x6c6a7a, ambientIntensity: 0.78, fogNear: 70, fogFar: 330 }),
    alpine_research: Object.freeze({ sun: [0.3, 0.62, 0.72], sunColor: 0xeaf2ff, hemiSky: 0xdfeaff, hemiGround: 0xa8b4c4, hemiIntensity: 0.62, ambient: 0xa8b8d0, ambientIntensity: 0.48, fogNear: 80, fogFar: 360 }),
    jade_garden: Object.freeze({ sun: [-0.5, 0.58, 0.64], sunColor: 0xfff0dc, hemiSky: 0xd8e8f0, hemiGround: 0x6a8a58, hemiIntensity: 0.55, ambient: 0xb0b8b0, ambientIntensity: 0.5, fogNear: 90, fogFar: 340 })
});

export function mapLightingPreset(mapId) {
    return Object.hasOwn(MAP_LIGHTING, mapId) ? MAP_LIGHTING[mapId] : null;
}

// --- Sky, weather and backdrop (presentation only) ----------------------------
// Sky tuning for the maps whose `sky` block is the auto-filled default (see
// ensureMapMetadata): sun/moon disc, cloud cover, optional stars. Merged over
// config.sky in buildSkybox. Nothing here touches gameplay.
export const MAP_SKY_STYLE = Object.freeze({
    ...packTable('sky'),
    beach: Object.freeze({ sun: true, sunColor: 0xfff0c8, cloudAmount: 0.34 }),
    industrial: Object.freeze({ sun: true, sunColor: 0xfff4e0, cloudAmount: 0.45 }),
    space: Object.freeze({ sun: true, sunColor: 0xfff8e8, cloudAmount: 0, stars: 1 }),
    neon: Object.freeze({ sun: true, sunColor: 0xe0d4ff, cloudAmount: 0.3, stars: 0.6 }),
    dojo: Object.freeze({ sun: true, sunColor: 0xfff2d6, cloudAmount: 0.4 }),
    colosseum: Object.freeze({ sun: true, sunColor: 0xffeccc, cloudAmount: 0.28 }),
    // Ember glow along the horizon so the basalt ranges silhouette against it.
    volcano: Object.freeze({ horizonColor: 0x8a2a0c, sun: true, sunColor: 0xff8a50, cloudAmount: 0.62 }),
    ice: Object.freeze({ sun: true, sunColor: 0xffffff, cloudAmount: 0.42 }),
    cloud: Object.freeze({ sun: true, sunColor: 0xfff4e8, cloudAmount: 0.55 }),
    jungle: Object.freeze({ horizonColor: 0xcfe2c4, sun: true, sunColor: 0xfff2c8, cloudAmount: 0.45 }),
    cyber: Object.freeze({ sun: true, sunColor: 0xe8ffff, cloudAmount: 0.22 }),
    canyon: Object.freeze({ sun: true, sunColor: 0xffe2a8, cloudAmount: 0.16 }),
    pillar: Object.freeze({ sun: true, sunColor: 0xffe8c4, cloudAmount: 0.32 }),
    lava: Object.freeze({ sun: true, sunColor: 0xff7a3a, cloudAmount: 0.55 }),
    crystal: Object.freeze({ sun: true, sunColor: 0xe8f6ff, cloudAmount: 0.3 }),
    mecha: Object.freeze({ sun: true, sunColor: 0xf0f4ff, cloudAmount: 0.5 }),
    atlantis: Object.freeze({ sun: false, cloudAmount: 0 }),
    minecraft: Object.freeze({ sun: true, sunColor: 0xfffbe0, cloudAmount: 0.45 }),
    esport_arena: Object.freeze({ sun: true, sunColor: 0xfff4dc, cloudAmount: 0.3 }),
    temple_sym: Object.freeze({ sun: true, sunColor: 0xffe4b8, cloudAmount: 0.3 })
});

// A sky reads as night when neither its horizon nor its zenith carries light
// (mirrors the `night` term in the sky shader).
export function skyIsNight(horizonColor, topColor) {
    const lum = color => {
        const c = color?.isColor ? color : new THREE.Color(color);
        return c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    };
    return Math.max(lum(horizonColor), lum(topColor)) < 0.16;
}

// Weather pools: the chance of each non-clear weather per map (the remainder
// is clear, so most matches stay dry). Rolled once per build from
// mapRandom(`${mapId}:weather:${arena.weatherSeed}`), so every client that
// shares weatherSeed sees the same weather. An empty pool never rains (indoor,
// space, underwater); maps missing here (custom maps) keep config.weather.
// config.weather stays the map's signature weather for the lobby carousel.
export const MAP_WEATHER_POOLS = Object.freeze({
    ...packTable('weather'),
    beach: Object.freeze({ rain: 0.25 }),
    beach_open: Object.freeze({ rain: 0.25 }),
    industrial: Object.freeze({ rain: 0.3 }),
    space: Object.freeze({}),
    neon: Object.freeze({ rain: 0.35 }),
    circuit_dome: Object.freeze({}),
    dojo: Object.freeze({ rain: 0.2, snow: 0.1 }),
    colosseum: Object.freeze({ rain: 0.2 }),
    volcano: Object.freeze({ storm: 0.3 }),
    ice: Object.freeze({ snow: 0.4 }),
    cloud: Object.freeze({}),
    jungle: Object.freeze({ rain: 0.3 }),
    cyber: Object.freeze({ rain: 0.1, storm: 0.2 }),
    canyon: Object.freeze({ rain: 0.12 }),
    pillar: Object.freeze({ rain: 0.25 }),
    lava: Object.freeze({}),
    crystal: Object.freeze({ snow: 0.25 }),
    mecha: Object.freeze({ rain: 0.25 }),
    atlantis: Object.freeze({}),
    minecraft: Object.freeze({ rain: 0.2, snow: 0.1 }),
    esport_arena: Object.freeze({}),
    dropworks: Object.freeze({ rain: 0.3 }),
    grand_stadium: Object.freeze({ rain: 0.3 }),
    mega_pinball: Object.freeze({}),
    cosmetic_studio: Object.freeze({}),
    temple_sym: Object.freeze({ rain: 0.25 }),
    aquarium: Object.freeze({}),
    museum: Object.freeze({}),
    casino: Object.freeze({}),
    subway: Object.freeze({}),
    neon_rooftop: Object.freeze({ rain: 0.35 }),
    sunken_temple: Object.freeze({ rain: 0.3 }),
    orbital_station: Object.freeze({}),
    sunbaked_bazaar: Object.freeze({}),
    harbor_nightworks: Object.freeze({ rain: 0.5 }),
    alpine_research: Object.freeze({ snow: 0.45 }),
    jade_garden: Object.freeze({ rain: 0.3 })
});

export const WEATHER_KINDS = Object.freeze(['clear', 'rain', 'snow', 'storm']);

// How each weather dresses the scene: sky deck (overcast), sun dimming, fog
// desaturate/dim/lift, backdrop dimming.
export const WEATHER_LOOK = Object.freeze({
    clear: Object.freeze({ overcast: 0, sunScale: 1, fogDesat: 0, fogDim: 0, fogLift: 0, backdropDim: 0 }),
    rain: Object.freeze({ overcast: 0.62, sunScale: 0.62, fogDesat: 0.5, fogDim: 0.16, fogLift: 0, backdropDim: 0.22 }),
    storm: Object.freeze({ overcast: 0.85, sunScale: 0.5, fogDesat: 0.6, fogDim: 0.28, fogLift: 0, backdropDim: 0.32 }),
    snow: Object.freeze({ overcast: 0.55, sunScale: 0.8, fogDesat: 0.4, fogDim: 0, fogLift: 0.18, backdropDim: 0.08 })
});

export function mapWeatherPool(mapId, config = MAPS[mapId]) {
    if (Object.hasOwn(MAP_WEATHER_POOLS, mapId)) return MAP_WEATHER_POOLS[mapId];
    const fixed = config?.weather;
    return WEATHER_KINDS.includes(fixed) && fixed !== 'clear' ? { [fixed]: 1 } : {};
}

// Pure + deterministic: same (mapId, seed) -> same weather on every client.
export function rollMapWeather(mapId, seed = 0, config = MAPS[mapId]) {
    const pool = mapWeatherPool(mapId, config);
    const roll = mapRandom(`${mapId}:weather:${seed ?? 0}`)();
    let acc = 0;
    for (const kind of WEATHER_KINDS) {
        if (kind === 'clear' || !(pool[kind] > 0)) continue;
        acc += pool[kind];
        if (roll < acc) return kind;
    }
    return 'clear';
}

// Backdrop ring outside the court + stands (js/map-art/backdrop.js, loaded
// lazily with the map-art chunk). Enclosed rooms (aquarium, museum, casino,
// subway) show no outside; the space station and rooftop maps already carry
// their own horizon art.
export const MAP_BACKDROPS = Object.freeze({
    ...packTable('backdrop'),
    beach: 'resort', beach_open: 'resort', industrial: 'factory', space: 'space',
    neon: 'city_night', circuit_dome: 'cyber_city', dojo: 'dojo', colosseum: 'roman',
    volcano: 'volcanic', ice: 'alpine', cloud: 'sky_islands', jungle: 'jungle',
    cyber: 'cyber_city', canyon: 'canyon', pillar: 'roman', lava: 'volcanic',
    crystal: 'crystal', mecha: 'mech_base', atlantis: 'seabed', minecraft: 'voxel',
    esport_arena: 'city_day', dropworks: 'city_high', grand_stadium: 'city_day',
    mega_pinball: 'cyber_city', temple_sym: 'highlands',
    sunken_temple: 'far_jungle', sunbaked_bazaar: 'far_desert', harbor_nightworks: 'far_harbor',
    alpine_research: 'far_snow', jade_garden: 'far_garden'
});

// Maps that get the lazily-loaded js/map-art/ layer (identity scenery for the
// new maps on every tier; polish for the rest on medium/high only). Mirrors
// IDENTITY_BUILDERS / POLISH_BUILDERS in js/map-art/index.js.
export const MAP_ART_IDENTITY = Object.freeze([
    'neon_rooftop', 'sunken_temple', 'orbital_station', 'jungle',
    'space',
    'sunbaked_bazaar', 'harbor_nightworks', 'alpine_research', 'jade_garden',
    'ice',
    'crystal',
    ...Object.keys(packTable('art'))
]);
export const MAP_ART_POLISH = Object.freeze([
    'beach_open', 'industrial', 'neon', 'grand_stadium', 'pillar', 'circuit_dome', 'volcano', 'mecha'
]);

// Soft round sprite for the ambient particle Points (shared by every map,
// created once, never disposed — it is 32x32).
let ambientSprite = null;
function ambientParticleSprite() {
    if (ambientSprite || typeof document === 'undefined') return ambientSprite;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const g = canvas.getContext('2d');
    if (!g) return null;
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    ambientSprite = new THREE.CanvasTexture(canvas);
    return ambientSprite;
}

export class Arena {
    // ponytail: statik MAPS — game.js pickRandomMap() için.
    static MAPS = MAPS;

    constructor(renderer, mapId = 'beach', options = {}) {
        this.renderer = renderer;
        this.scene = renderer.scene;
        this.mapId = MAPS[mapId] ? mapId : 'beach';
        // Derived copy: team halves, banners, rings and lights use the shared
        // red/blue palette (js/team-colors.js); MAPS keeps the authored theme.
        this.config = withTeamPalette(MAPS[this.mapId], this.mapId);
        this.portalsEnabled = options.portalsEnabled !== false;
        // ponytail: goal geometry only builds when Goal Rush is the active mode.
        this.goalRushEnabled = !!options.goalRush;
        this.goalZones = null;
        this.goalZoneMeshes = null;

        this.courtWidth = this.config.courtWidth;
        this.courtLength = this.config.courtLength;
        this.wallHeight = this.config.wallHeight;
        this.ceilingHeight = this.config.ceilingHeight;
        // ponytail: spawn lower so ball doesn't get stuck on ceiling (neon map)
        this.spawnPoint = new THREE.Vector3(0, this._ballSpawnHeight(), 0);
        this.bounds = getArenaBounds(this.config);
        this.spectatorBounds = getSpectatorBounds(this.config);
        this._applyPresentation(this.mapId);
        this.objects = [];
        this.collidables = [];  // ball collision objects: {mesh, radius, pos}
        // In-court gameplay props (parkour + cover layout). Matches roll this per
        // map load (always on, see MAP_PROPS_CHANCE in game.js); menus/tests keep them on.
        this.propsEnabled = true;
        this.hazardZones = [];
        this.portals = [];
        this.portalTimer = 0;
        this.portalSwapInterval = 30;
        this.portalSwapTimer = this.portalSwapInterval;
        // Map-art layer (js/map-art/): one shared time uniform drives every
        // animated art material; art CanvasTextures are disposed in clearMap().
        this._artTime = { value: 0 };
        this._artTextures = [];
        // Shared seed for the per-build weather roll (rollMapWeather). Every
        // client that agrees on it sees the same rain/snow; setWeatherSeed()
        // re-rolls in place without rebuilding the map.
        this.weatherSeed = Number.isFinite(options.weatherSeed) ? options.weatherSeed : 0;
        this.weatherType = 'clear';
        this.build();
        // ponytail: apply initial map theme
        this._applyTheme(this.mapId);
        preloadTrophyTemplate();
    }

    _ballSpawnHeight() {
        const configured = Number(this.config?.gameplay?.ballSpawnHeight);
        if (Number.isFinite(configured)) return configured;
        return this.ceilingHeight > 2 ? Math.min(this.ceilingHeight - 1, 12) : 12;
    }

    // Track every object we add so we can tear down cleanly on map switch,
    // without nuking lights/camera the way clearing the whole scene would.
    add(obj) {
        this.scene.add(obj);
        this.objects.push(obj);
        return obj;
    }

    // Counterpart of add() for short-lived effects (black holes, split balls,
    // console spawns). Callers existed but the method did not, so every expiry
    // threw each frame. Disposal stays with the caller.
    remove(obj) {
        if (!obj) return obj;
        this.scene.remove(obj);
        const index = this.objects.indexOf(obj);
        if (index !== -1) this.objects.splice(index, 1);
        return obj;
    }

    // Legacy primitive: a {pos, radius} cylinder that only blocks within
    // radius + PROP_COLLIDER_SLACK of pos.y (see ball.js / player.js). Map
    // props must NOT call this directly — tall props leak the ball above that
    // band. Use _addSolidBox / _addSolidColumn (exact extents, standable tops).
    addCollidable(mesh, pos, radius) {
        this.collidables.push({ mesh, pos: pos.clone(), radius });
    }

    // Broadphase: the collidables that can touch a body at `position` whose
    // reach (radius + this frame's travel) is `reach`. Same objects, same order
    // as this.collidables, just fewer. See buildColliderGrid.
    getNearbyCollidables(position, reach = 0) {
        const list = this.collidables;
        if (!list?.length || !(reach <= COLLIDER_GRID_PAD)
            || !Number.isFinite(position?.x) || !Number.isFinite(position?.z)) return list;
        let grid = this._colliderGrid;
        if (!grid || grid.list !== list || grid.count !== list.length) {
            grid = this._colliderGrid = buildColliderGrid(list);
        }
        return grid.query(position.x, position.z);
    }

    // Seeded random for prop placement (Math.random fallback for bare hosts).
    _random() {
        return this._rand ? this._rand() : Math.random();
    }

    _buildHazardZones() {
        const width = this.courtWidth || this.config.size?.x || 100;
        const length = this.courtLength || this.config.size?.z || 100;
        const zones = [];
        if (this.config.isLava || this.config.isVolcano) {
            const radius = Math.min(5, width * 0.08);
            [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]].forEach(([x, z]) => {
                zones.push({ kind: 'lava', x: width * x, z: length * z, radius, damage: 18 });
            });
        }
        if (this.config.waterZones) {
            const radius = Math.min(6, width * 0.1);
            [[-0.32, 0], [0.32, 0]].forEach(([x, z]) => {
                zones.push({ kind: 'water', x: width * x, z: length * z, radius, slow: 0.55 });
            });
        }
        if (this.config.icePatches) {
            // Marked ice patches (Ice Palace): low friction only inside them
            // (player.js). Mirrored: one centre-lane patch and two wing
            // patches per half; spawns, cover and parkour stay on firm ground.
            [[0, 20, 4.5], [38, 10, 5], [-38, 10, 5]].forEach(([x, z, radius]) => {
                for (const sz of [-1, 1]) zones.push({ kind: 'ice', x, z: sz * z, radius });
            });
        }
        if (this.config.isVerticalDrop) {
            [[-0.25, 0], [0.25, 0]].forEach(([x, z]) => {
                zones.push({ kind: 'void', x: width * x, z: length * z, radius: 6.5 });
            });
        }
        this.hazardZones = zones;
    }

    getHazardAt(pos) {
        return this.hazardZones.find(zone => {
            const dx = pos.x - zone.x;
            const dz = pos.z - zone.z;
            return dx * dx + dz * dz <= zone.radius * zone.radius;
        }) || null;
    }

    build() {
        this.platforms = [];
        // Seeded per map: every collider-bearing prop is placed identically on
        // every client (see mapRandom).
        this._rand = mapRandom(this.mapId);
        this._buildHazardZones();
        if (this.config.isMinecraft) {
            this.buildMinecraft();
            if (this.propsEnabled) this.buildParkour();
            this._registerDeckBallColliders();
        this._batchStaticMeshes();
            this.buildNet();
            this.buildSkybox();
            this.buildPortals();
            this.buildSpectatorStands();
            if (this.goalRushEnabled) this.buildGoalZones();
            if (!this.bounds.maxY) this.bounds.maxY = this.ceilingHeight || 30;
            this._applyWeather();
            this.addAmbientParticles('dust');
            this._loadArenaDecor();
            this._loadMapArt(); // backdrop ring (voxel hills)
            return;
        }
        this.buildFloor();
        this.buildBoundaryGuides();
        this.buildWalls();
        if (!this.config.isCosmeticStudio) this.buildNet();
        if (!this.config.openAir) this.buildCeiling();
        this.buildSkybox();
        this.buildProps();
        this.buildCustomProps();
        this.buildLights();
        if (this.config.hasOcean) this.buildOcean();
        if (this.config.isCloud) this.buildStars();
        if (this.config.isSpace) this.buildSpaceMap();
        if (this.config.isNeon) this.buildNeon();
        if (this.config.isDojo) this.buildDojoProps();
        if (this.config.isColosseum) this.buildColosseumProps();
        if (this.config.isVolcano) this.buildVolcanoProps();
        if (this.config.isIce) this.buildIceProps();
        if (this.config.isCyber) this.buildCyberProps();
        if (this.config.isCloud) this.buildCloudProps();
        if (this.config.isBeachOpen) {
            this.buildBeachOpenProps();
            this.buildBeachPresentationProps();
        }
        if (this.mapId === 'industrial') this.buildIndustrialProps();
        if (this.config.isCanyon) this.buildCanyonProps();
        if (this.config.isLava) this.buildLavaProps();
        if (this.config.isCrystal) this.buildCrystalProps();
        if (this.config.isMecha) this.buildMechaProps();
        if (this.config.isAtlantis) this.buildAtlantisProps();
        if (this.config.isTemple) this.buildTempleProps();
        if (this.config.isAquarium) this.buildAquariumProps();
        if (this.config.isMuseum) this.buildMuseumProps();
        if (this.config.isCasino) this.buildCasinoProps();
        if (this.config.isSubway) this.buildSubwayProps();
        if (this.config.isVerticalDrop) this.buildVerticalDropProps();
        if (this.config.isStadium) this.buildStadiumProps();
        if (this.config.isPinball) this.buildPinballComplex();
        if (this.config.isCosmeticStudio) this.buildCosmeticStudio();
        if (this.propsEnabled) {
            this.buildGameplayLayout();
            this.buildParkour();
        }
        // Map-pack dynamics are the map's mechanics: built whether or not the
        // per-match cover roll (propsEnabled) is on.
        this.dynamics = createMapDynamics(this, MAP_PACKS.find(pack => pack.id === this.mapId)?.dynamics, THREE);
        if (!this.config.isCosmeticStudio) this.buildSpectatorStands();
        this.buildHazardVisuals();
        // Generic open-world env for open-sided maps without specific theming
        if (this.config.openSides && !this.config.isCloud && !this.config.isSpace &&
            !this.config.isNeon && !this.config.isVolcano && !this.config.isIce &&
            !this.config.isBeachOpen && !this.config.isMinecraft && !this.config.isJungle &&
            !this.config.isAtlantis && !this.config.isVerticalDrop && !this.config.isStadium) {
            this.buildOpenEnv();
        }
        this.buildPortals();
        if (this.goalRushEnabled) this.buildGoalZones();
        this._buildDecorations();
        this._registerDeckBallColliders();
        this._batchStaticMeshes();
        // Default bounds.y for weather system
        if (!this.bounds.maxY) this.bounds.maxY = this.ceilingHeight || 30;
        // Weather — rolled per build from the map's weather pool + weatherSeed
        this._applyWeather();
        // Ambient particles based on map theme
        this.addAmbientParticles(this._ambientParticleType());
        this._loadArenaDecor();
        this._loadMapArt();
    }

    // Arena fields that point at scene objects (animated props, portals...):
    // those objects stay unbatched. Scans fields, arrays/Maps/Sets and plain
    // objects up to three levels deep.
    _referencedObjects() {
        const refs = new Set();
        const skip = new Set(['objects', 'scene', 'renderer', 'config', 'collidables', 'platforms', '_colliderGrid']);
        const visit = (value, depth) => {
            if (!value || typeof value !== 'object' || depth > 3) return;
            if (value.isObject3D) { refs.add(value); return; }
            if (Array.isArray(value) || value instanceof Set) { for (const v of value) visit(v, depth + 1); return; }
            if (value instanceof Map) { for (const v of value.values()) visit(v, depth + 1); return; }
            const proto = Object.getPrototypeOf(value);
            if (proto !== Object.prototype && proto !== null) return;
            for (const v of Object.values(value)) visit(v, depth + 1);
        };
        for (const [key, value] of Object.entries(this)) if (!skip.has(key)) visit(value, 0);
        // Collider meshes are only touched again when breakable (pinball glass).
        for (const c of this.collidables) if (c.mesh && c.breakable) refs.add(c.mesh);
        return refs;
    }

    // See "Static batching" above. Returns the number of meshes merged away.
    _batchStaticMeshes() {
        const refs = this._referencedObjects();
        const groups = new Map();
        for (const mesh of this.objects) {
            if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.children.length || mesh.name
                || refs.has(mesh) || mesh.userData.noBatch || Object.hasOwn(mesh, 'onBeforeRender')) continue;
            const materialKey = batchMaterialKey(mesh.material);
            const geometryKey = materialKey && batchGeometryKey(mesh.geometry);
            if (!geometryKey) continue;
            mesh.updateMatrixWorld(true);
            if (mesh.matrixWorld.determinant() <= 0) continue;
            const key = [materialKey, geometryKey, mesh.visible, mesh.castShadow, mesh.receiveShadow, mesh.renderOrder,
                mesh.frustumCulled, mesh.layers.mask, !!mesh.userData.passThrough, !!mesh.userData.nonColliding,
                !!mesh.userData.presentationOnly].join('#');
            const list = groups.get(key);
            if (list) list.push(mesh); else groups.set(key, [mesh]);
        }
        const solidMeshes = new Set(this.collidables.filter(c => Number.isFinite(c.top) && c.mesh).map(c => c.mesh));
        let merged = 0;
        for (const meshes of groups.values()) {
            if (meshes.length < 2) continue;
            const boxes = [];
            const geometries = meshes.map(mesh => {
                const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
                g.computeBoundingBox();
                const box = g.boundingBox.clone();
                if (solidMeshes.has(mesh)) box.registered = true; // had its own exact collider
                boxes.push(box);
                return g;
            });
            const first = meshes[0];
            const batch = new THREE.Mesh(mergeWorldGeometries(geometries), first.material);
            for (const g of geometries) g.dispose();
            batch.castShadow = first.castShadow;
            batch.receiveShadow = first.receiveShadow;
            batch.renderOrder = first.renderOrder;
            batch.frustumCulled = first.frustumCulled;
            batch.visible = first.visible;
            batch.layers.mask = first.layers.mask;
            for (const flag of ['passThrough', 'nonColliding', 'presentationOnly']) {
                if (first.userData[flag]) batch.userData[flag] = true;
            }
            batch.userData.batchedBoxes = boxes;
            batch.matrixAutoUpdate = false;
            for (const mesh of meshes) {
                this.remove(mesh);
                mesh.geometry.dispose();
                if (mesh.material !== first.material) mesh.material.dispose?.();
            }
            this.add(batch);
            merged += meshes.length - 1;
        }
        this._batchMergedCount = merged;
        return merged;
    }

    // Ambient particle flavour: map theme first, then the rolled weather.
    _ambientParticleType() {
        const c = this.config;
        return c.ambientParticles || ((c.isVolcano || c.isLava) ? 'ember'
            : (c.isIce || c.isCrystal || c.isAquarium || c.isOrbital) ? 'crystal'
            : (c.isJungle || c.isBeachOpen || c.isSunkenTemple) ? 'leaf'
            : (this.weatherType === 'snow') ? 'snow'
            : (this.weatherType === 'rain' || this.weatherType === 'storm') ? 'rain'
            : (c.isSpace || c.isNeon || c.isCosmeticStudio || c.isCasino || c.isRooftop) ? 'spark'
            : 'dust');
    }

    // Rolls this build's weather (rollMapWeather: the map's pool + weatherSeed,
    // identical on every client sharing the seed) and dresses the scene for
    // it: GPU rain/snow, the sky's cloud deck, fog tint, sun dimming and the
    // backdrop haze. Safe to call again (setWeatherSeed) on a built map.
    _applyWeather() {
        if (this.weather) { this.weather.dispose(); this.weather = null; }
        const type = rollMapWeather(this.mapId, this.weatherSeed ?? 0, this.config);
        this.weatherType = type;
        if (type !== 'clear') {
            this.weather = new WeatherSystem(this.scene, this.bounds, { quality: this._mapArtTier() });
            this.weather.setWeather(type);
        }
        const look = WEATHER_LOOK[type] || WEATHER_LOOK.clear;
        const sky = this.skybox?.material?.uniforms;
        if (sky?.overcast) {
            sky.overcast.value = look.overcast;
            sky.flash.value = 0;
        }
        // Wet weather greys and dims the fog; snow lifts bright skies a touch.
        const fog = new THREE.Color(this.config.fogColor);
        const lum = fog.r * 0.2126 + fog.g * 0.7152 + fog.b * 0.0722;
        fog.lerp(new THREE.Color(lum, lum, lum * 1.06), look.fogDesat).multiplyScalar(1 - look.fogDim);
        if (look.fogLift) fog.lerp(new THREE.Color(0xeef3fa), look.fogLift * Math.min(1, lum * 2));
        if (this.scene.fog && !this._skyboxTexture) this.scene.fog.color.copy(fog);
        if (!this._skyboxTexture) this.renderer?.renderer?.setClearColor?.(fog);
        if (this.renderer?.sun) this.renderer.sun.intensity = arenaPresentationProfile(this.mapId).sun * look.sunScale;
        this._backdropHaze?.applyWeather?.(look);
    }

    // Re-roll the weather for a new shared seed (e.g. synced from the host)
    // without rebuilding the map. Returns the weather type now showing.
    setWeatherSeed(seed = 0) {
        this.weatherSeed = seed ?? 0;
        if (!this.config) return this.weatherType;
        const before = this._ambientParticleType();
        this._applyWeather();
        const after = this._ambientParticleType();
        const old = this._sceneParticles?.points;
        if (after !== before && old) {
            this.scene.remove(old);
            this.objects = this.objects.filter(obj => obj !== old);
            old.geometry.dispose();
            old.material.dispose();
            this._sceneParticles = null;
            this.addAmbientParticles(after);
        }
        return this.weatherType;
    }

    // Quality tier for the map-art layer: Low (or the hub performance mode)
    // gets no polish props/animation; new maps keep a static identity set.
    _mapArtTier() {
        if (this.renderer?.shouldLightDecor && !this.renderer.shouldLightDecor()) return 'low';
        return this.renderer?._quality === 'high' ? 'high' : 'medium';
    }

    // Lazily imports js/map-art/ (own chunk) and dresses the map. Same token
    // guard as _loadArenaDecor: a load that resolves after a map switch is
    // dropped. Everything it adds goes through this.add(), so clearMap()
    // disposes it with the rest of the map.
    _loadMapArt() {
        const token = this._artToken = (this._artToken || 0) + 1;
        const tier = this._mapArtTier();
        const wanted = MAP_ART_IDENTITY.includes(this.mapId)
            || (tier !== 'low' && MAP_ART_POLISH.includes(this.mapId));
        // The backdrop ring (mountains, resort, skyline...) ships in the same
        // chunk and is built on every tier (Low gets its thinnest version).
        const backdrop = Object.hasOwn(MAP_BACKDROPS, this.mapId);
        if (!wanted && !backdrop) return;
        Arena._mapArtModule ||= import('./map-art/index.js');
        Arena._mapArtModule.then(mod => {
            if (token !== this._artToken) return;
            if (wanted) mod.buildMapArt(this, tier);
            if (backdrop) mod.buildBackdrop?.(this, tier);
        }).catch(error => {
            Arena._mapArtModule = null;
            console.warn('[arena] map art unavailable:', error?.message || error);
        });
    }

    // Optional GLB decor (bleachers/scoreboard/floodlights/etc — js/arena-decor.js) —
    // async and best-effort so arena setup is never blocked or broken by it. `_decorToken`
    // drops a load that resolves after the map was switched away from mid-flight.
    _loadArenaDecor() {
        disposeArenaDecor(this.decorGroup);
        this.decorGroup = null;
        if (!this.config.decor) return;
        const token = this._decorToken = (this._decorToken || 0) + 1;
        const arenaSize = {
            courtWidth: this.courtWidth,
            courtLength: this.courtLength,
            wallHeight: this.wallHeight,
            ceilingHeight: this.ceilingHeight,
            allowDecorLight: this.renderer.shouldLightDecor ? this.renderer.shouldLightDecor() : true
        };
        loadArenaDecor(this.scene, this.config, arenaSize).then(group => {
            if (token !== this._decorToken) { disposeArenaDecor(group); return; }
            this.decorGroup = group;
        });
    }

    buildCosmeticStudio() {
        const stageMat = new THREE.MeshPhysicalMaterial({
            color: 0xf5fbff, roughness: 0.18, metalness: 0.28,
            clearcoat: 0.9, clearcoatRoughness: 0.12
        });
        const cyanGlow = new THREE.MeshBasicMaterial({ color: 0x4fe5ea, transparent: true, opacity: 0.78 });
        const goldGlow = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.8 });
        const stage = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 8.2, 1, 48), stageMat);
        stage.position.set(0, 0.5, -20);
        stage.receiveShadow = true;
        stage.userData.cosmeticDisplayStage = true;
        this.add(stage);

        for (const [radius, y, material] of [[8.45, 0.12, cyanGlow], [6.8, 1.03, goldGlow]]) {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.12, 8, 64), material);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(0, y, -20);
            this.add(ring);
        }

        const backdropMat = new THREE.MeshPhysicalMaterial({
            color: 0xbfeef4, emissive: 0x174f62, emissiveIntensity: 0.18,
            transparent: true, opacity: 0.82, roughness: 0.24, metalness: 0.12,
            clearcoat: 0.7, side: THREE.DoubleSide
        });
        [-12, 0, 12].forEach((x, index) => {
            const panel = new THREE.Mesh(new THREE.BoxGeometry(10.5, 13, 0.45), backdropMat.clone());
            panel.position.set(x, 7.2, -35.5 + Math.abs(index - 1) * 1.1);
            panel.rotation.y = (index - 1) * -0.12;
            panel.castShadow = true;
            this.add(panel);
        });

        const practice = this.config.practice;
        const previewAnchor = new THREE.Group();
        previewAnchor.name = 'cosmetic-preview-anchor';
        previewAnchor.position.fromArray(practice.displayStage);
        previewAnchor.userData.cosmeticPreviewAnchor = true;
        this.add(previewAnchor);

        const comparisonAnchors = practice.comparisonPads.map((position, index) => {
            const pad = new THREE.Mesh(
                new THREE.CylinderGeometry(4.2, 4.4, 0.22, 40),
                new THREE.MeshPhysicalMaterial({
                    color: index === 1 ? 0xf7d779 : 0xa8e9ef,
                    emissive: index === 1 ? 0x6a4a08 : 0x0b5963,
                    emissiveIntensity: 0.28, roughness: 0.25, metalness: 0.32, clearcoat: 0.75
                })
            );
            pad.position.fromArray(position);
            pad.userData.cosmeticPracticePad = index;
            this.add(pad);

            const ring = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.09, 8, 48), index === 1 ? goldGlow : cyanGlow);
            ring.rotation.x = Math.PI / 2;
            ring.position.set(position[0], position[1] + 0.15, position[2]);
            this.add(ring);

            const anchor = new THREE.Group();
            anchor.name = `cosmetic-comparison-anchor-${index}`;
            anchor.position.set(position[0], position[1] + 0.12, position[2]);
            anchor.userData.cosmeticComparisonOffset = index - 1;
            this.add(anchor);
            return anchor;
        });

        const galleryMat = new THREE.MeshPhysicalMaterial({
            color: 0x163c54, emissive: 0x0d5364, emissiveIntensity: 0.2,
            roughness: 0.34, metalness: 0.42, clearcoat: 0.55
        });
        for (const side of [-1, 1]) {
            for (const z of [-27, -9, 9, 29]) {
                const frame = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8, 10), galleryMat);
                frame.position.set(side * 37.5, 5.2, z);
                frame.castShadow = true;
                this.add(frame);
            }
        }

        const keyLight = new THREE.SpotLight(0xffffff, 2.2, 80, Math.PI / 6, 0.35, 1.2);
        keyLight.position.set(0, 24, -7);
        keyLight.target.position.copy(previewAnchor.position);
        this.add(keyLight);
        this.add(keyLight.target);

        this.cosmeticStudio = { previewAnchor, comparisonAnchors, stage };
    }

    buildPinballComplex() {
        this.pinballTargets = [];
        const material = new THREE.MeshPhysicalMaterial({
            color: 0x70ddff, emissive: 0x123f52, emissiveIntensity: 0.55,
            transparent: true, opacity: 0.68, roughness: 0.12, metalness: 0.15
        });
        for (let i = 0; i < 12; i++) {
            const side = i % 2 ? 1 : -1;
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(22, 18, 1.2), material.clone());
            mesh.position.set(side * (120 + (i % 3) * 90), 12 + (i % 4) * 13, -420 + i * 76);
            mesh.rotation.y = side * (0.3 + (i % 3) * 0.12);
            mesh.userData.pinballTarget = i + 1;
            this.add(mesh);
            const target = { mesh, pos: mesh.position.clone(), radius: 13, breakable: true, broken: false };
            this.collidables.push(target);
            this.pinballTargets.push(target);
        }
    }

    buildCustomProps() {
        for (const prop of this.config.customProps || []) {
            const size = prop.size;
            let geometry;
            let halfHeight;
            if (prop.type === 'sphere') {
                geometry = new THREE.SphereGeometry(size.radius, 16, 12);
                halfHeight = size.radius;
            } else if (prop.type === 'cylinder') {
                geometry = new THREE.CylinderGeometry(size.radius, size.radius, size.height, 16);
                halfHeight = size.height / 2;
            } else if (prop.type === 'cone') {
                geometry = new THREE.ConeGeometry(size.radius, size.height, 16);
                halfHeight = size.height / 2;
            } else {
                geometry = new THREE.BoxGeometry(size.width, size.height, size.depth);
                halfHeight = size.height / 2;
            }
            const mesh = new THREE.Mesh(geometry, this.renderer.createToonMaterial(colorNumber(prop.color)));
            const { x, y, z } = prop.position;
            mesh.position.set(x, y, z);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.add(mesh);
            // Exact extents: editor props block the ball over their whole mesh
            // and their tops are standable when reachable.
            const bottom = Math.max(0, y - halfHeight);
            const top = y + halfHeight;
            if (top <= 0) continue;
            if (prop.type === 'box' || !(size.radius > 0)) {
                this._addSolidBox(mesh, x, z, size.width / 2, size.depth / 2, top, true, bottom);
            } else {
                this._addSolidColumn(mesh, x, z, size.radius, top, prop.type === 'cylinder', bottom);
            }
        }
    }
    buildHazardVisuals() {
        for (const zone of this.hazardZones) {
            if (zone.kind === 'ice') continue; // painted by the map art (js/map-art/rework-ice.js)
            const color = zone.kind === 'lava' ? 0xff3b12 : zone.kind === 'void' ? 0x111827 : zone.kind === 'water' ? 0x1f7bb8 : 0x2e8b57;
            const geo = new THREE.CircleGeometry(zone.radius, 24);
            geo.rotateX(-Math.PI / 2);
            const mat = new THREE.MeshBasicMaterial({
                color, transparent: true, opacity: zone.kind === 'lava' ? 0.72 : zone.kind === 'void' ? 0.94 : zone.kind === 'water' ? 0.55 : 0.38,
                side: THREE.DoubleSide
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(zone.x, 0.025, zone.z);
            this.add(mesh);
            zone.mesh = mesh;
        }
    }

    buildBoundaryGuides() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const railHeight = 0.45;
        const railMat = new THREE.MeshStandardMaterial({
            color: this.config.wallColor,
            emissive: this.config.wallColor,
            emissiveIntensity: 0.12,
            roughness: 0.6
        });
        const sideGeo = new THREE.BoxGeometry(0.35, railHeight, this.courtLength);
        const endGeo = new THREE.BoxGeometry(this.courtWidth, railHeight, 0.35);
        [-halfW, halfW].forEach(x => {
            const rail = new THREE.Mesh(sideGeo, railMat);
            rail.position.set(x, railHeight / 2, 0);
            this.add(rail);
        });
        [-halfL, halfL].forEach(z => {
            const rail = new THREE.Mesh(endGeo, railMat);
            rail.position.set(0, railHeight / 2, z);
            this.add(rail);
        });
    }

    // Portal mekaniği — 2 döner halka + iç parçacıklar + ışık sütunu.
    // Top bir portala girince diğerinden çıkar.
    // Sadece sci-fi/fantezi haritalarda (hasPortals: true).
    buildPortals() {
        if (!this.config.hasPortals || !this.portalsEnabled || this.portals?.length) return;
        this.portals = [];
        const colors = [0x44ddff, 0xff8844];
        const glowColors = [0x2288ff, 0xff5500];
        const halfW = this.courtWidth / 2 - 4;
        const halfL = this.courtLength / 2 - 4;
        for (let i = 0; i < 2; i++) {
            const px = (i === 0 ? -1 : 1) * halfW * 0.6;
            const pz = (i === 0 ? -1 : 1) * halfL * 0.32;
            const py = 3;

            // Outer ring — torus, rotates
            const ringGeo = new THREE.TorusGeometry(1.6, 0.12, 8, 32);
            const ringMat = new THREE.MeshBasicMaterial({
                color: colors[i], transparent: true, opacity: 0.8
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.set(px, py, pz);
            ring.rotation.x = Math.PI / 2; // flat ring
            this.add(this._passThrough(ring)); // portals are pass-through by design

            // Inner glow — bright cylinder core
            const coreGeo = new THREE.CylinderGeometry(1.2, 1.2, 3, 16);
            const coreMat = new THREE.MeshBasicMaterial({
                color: colors[i], transparent: true, opacity: 0.15,
                side: THREE.DoubleSide
            });
            const core = new THREE.Mesh(coreGeo, coreMat);
            core.position.set(px, py, pz);
            this.add(core);

            // Bright center light
            const lightGeo = new THREE.SphereGeometry(0.3, 8, 8);
            const lightMat = new THREE.MeshBasicMaterial({
                color: glowColors[i], transparent: true, opacity: 0.9
            });
            const light = new THREE.Mesh(lightGeo, lightMat);
            light.position.set(px, py, pz);
            this.add(this._passThrough(light));

            // Portal particle sparkles — small points around the ring
            const particleCount = 16;
            const pPos = [];
            for (let j = 0; j < particleCount; j++) {
                const angle = (j / particleCount) * Math.PI * 2;
                const rr = 1.4 + Math.random() * 0.4;
                pPos.push(px + Math.cos(angle) * rr, py + (Math.random() - 0.5) * 0.8, pz + Math.sin(angle) * rr);
            }
            const pGeo = new THREE.BufferGeometry();
            pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
            const pMat = new THREE.PointsMaterial({
                color: glowColors[i], size: 0.12, transparent: true, opacity: 0.8
            });
            const particles = new THREE.Points(pGeo, pMat);
            this.add(particles);

            this.portals.push({
                mesh: ring, core, light, particles, pGeo, pMat,
                color: colors[i], glowColor: glowColors[i],
                pos: new THREE.Vector3(px, py, pz),
                cooldown: 0
            });
        }
        this.portalTimer = 0;
    }

    setPortalsEnabled(enabled) {
        this.portalsEnabled = !!enabled;
        if (this.portals?.length) {
            this.portals.forEach(portal => {
                portal.mesh.visible = this.portalsEnabled;
                portal.core.visible = this.portalsEnabled;
                portal.light.visible = this.portalsEnabled;
                portal.particles.visible = this.portalsEnabled;
            });
        } else if (this.portalsEnabled) {
            this.buildPortals();
        }
    }


    // Goal Rush — procedural goal frame + glow + floor ring at each end of the court.
    // Trigger volume (this.goalZones) is derived from this.bounds so it works on
    // every map without per-map hardcoding; see js/goal-mode.js for the pure math.
    buildGoalZones() {
        if (this.goalZones) return;
        const zones = computeGoalZones(this.bounds);
        if (!zones) return;
        this.goalZones = zones;
        this.goalZoneMeshes = {
            red: this._buildGoalFrame(zones.red, 0xff4444),
            blue: this._buildGoalFrame(zones.blue, 0x4488ff)
        };
    }

    _buildGoalFrame(zone, color) {
        const meshes = [];
        const halfWidth = (zone.maxX - zone.minX) / 2;
        const height = Math.max(zone.maxY - zone.minY, 0.5);
        const mouthZ = zone.center.z;
        const centerX = (zone.minX + zone.maxX) / 2;

        const postMat = new THREE.MeshStandardMaterial({
            color, emissive: color, emissiveIntensity: 0.4, roughness: 0.4, metalness: 0.3
        });
        const postGeo = new THREE.CylinderGeometry(0.18, 0.2, height, 10);
        [zone.minX, zone.maxX].forEach(x => {
            const post = new THREE.Mesh(postGeo, postMat);
            post.position.set(x, zone.minY + height / 2, mouthZ);
            post.castShadow = true;
            this.add(post);
            meshes.push(post);
        });

        const bar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.16, halfWidth * 2, 10),
            postMat
        );
        bar.rotation.z = Math.PI / 2;
        bar.position.set(centerX, zone.minY + height, mouthZ);
        this.add(bar);
        meshes.push(bar);

        // Glow plane fills the mouth so the scoring target reads clearly at speed.
        const glow = new THREE.Mesh(
            new THREE.PlaneGeometry(halfWidth * 2 * 0.92, height * 0.92),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
        );
        glow.position.set(centerX, zone.minY + height / 2, mouthZ);
        this.add(glow);
        meshes.push(glow);

        // Floor ring marks the trigger footprint from above.
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(Math.max(halfWidth * 0.75, 0.1), halfWidth * 0.92, 24),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(centerX, zone.minY + 0.03, mouthZ);
        this.add(ring);
        meshes.push(ring);

        return meshes;
    }

    setGoalRushEnabled(enabled) {
        this.goalRushEnabled = !!enabled;
        if (this.goalRushEnabled) {
            this.buildGoalZones();
            Object.values(this.goalZoneMeshes || {}).flat().forEach(m => { m.visible = true; });
        } else if (this.goalZoneMeshes) {
            Object.values(this.goalZoneMeshes).flat().forEach(m => { m.visible = false; });
        }
    }

    getGoalZones() {
        return this.goalZones;
    }
    buildDojoProps() {
        // Ahşap fenerler köşelerde
        const lanternGeo = new THREE.BoxGeometry(0.6, 1.2, 0.6);
        const lanternMat = this.renderer.createToonMaterial(0xff8844);
        const halfW = this.courtWidth/2 - 2;
        const halfL = this.courtLength/2 - 2;
        [[-halfW,-halfL],[halfW,-halfL],[-halfW,halfL],[halfW,halfL]].forEach(([x,z]) => {
            const l = new THREE.Mesh(lanternGeo, lanternMat);
            l.position.set(x, 1.5, z);
            this.add(l);
            // Glow
            const glow = new THREE.Mesh(
                new THREE.SphereGeometry(0.8, 8, 8),
                new THREE.MeshBasicMaterial({ color: 0xffaa44, transparent: true, opacity: 0.3 })
            );
            glow.position.set(x, 1.5, z);
            this.add(glow);
        });
    }

    buildColosseumProps() {
        // Antik sütunlar etrafta + collision
        const colGeo = new THREE.CylinderGeometry(0.8, 0.9, 10, 12);
        const colMat = this.renderer.createToonMaterial(0xf0e0c0);
        const halfW = this.courtWidth/2 + 2;
        for (let i = 0; i < 12; i++) {
            const side = i % 2 === 0 ? -1 : 1;
            const z = (i / 11 - 0.5) * this.courtLength;
            [-1, 1].forEach(s => {
                const c = new THREE.Mesh(colGeo, colMat);
                c.position.set(s * halfW, 5, z);
                c.castShadow = true;
                this.add(c);
                this._addSolidColumn(c, s * halfW, z, 0.9, 10, false);
            });
        }
    }

    buildVolcanoProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        // Lav parçacıkları zeminde
        for (let i = 0; i < 30; i++) {
            const geo = new THREE.SphereGeometry(0.15 + Math.random() * 0.2, 6, 6);
            const mat = new THREE.MeshBasicMaterial({
                color: Math.random() > 0.5 ? 0xff4400 : 0xffaa00,
                transparent: true, opacity: 0.85
            });
            const p = new THREE.Mesh(geo, mat);
            p.position.set(
                (Math.random() - 0.5) * this.courtWidth,
                Math.random() * 2,
                (Math.random() - 0.5) * this.courtLength
            );
            this.add(this._passThrough(p));
        }
        // Volkanik kaya köşelerde
        const rockGeo = new THREE.DodecahedronGeometry(2, 0);
        const rockMat = this.renderer.createToonMaterial(0x3a1a1a);
        const hW = this.courtWidth/2 - 1;
        const hL = this.courtLength/2 - 1;
        [[-hW,-hL,0.8],[hW,-hL,1.2],[-hW,hL,1],[hW,hL,0.9]].forEach(([x,z,s]) => {
            const r = new THREE.Mesh(rockGeo, rockMat);
            r.position.set(x, 1.5, z);
            r.scale.setScalar(s);
            this.add(r);
            this._addSolidColumn(r, x, z, 1.7 * s, 1.5 + 1.8 * s, false);
        });
        // Exterior lava glow — particles outside court edges
        for (let i = 0; i < 20; i++) {
            const s = 0.3 + Math.random() * 0.6;
            const geo = new THREE.SphereGeometry(s, 6, 6);
            const mat = new THREE.MeshBasicMaterial({
                color: Math.random() > 0.4 ? 0xff4400 : 0xff8800,
                transparent: true, opacity: 0.5 + Math.random() * 0.3
            });
            const p = new THREE.Mesh(geo, mat);
            const out = outsideCourtPoint(this.courtWidth, this.courtLength, Math.random() * Math.PI * 2, 4 + Math.random() * 20);
            p.position.set(out.x, 1 + Math.random() * 8, out.z);
            this.add(p);
        }
        // Lava fountain columns outside court
        const lavaMat = new THREE.MeshBasicMaterial({
            color: 0xff4400, transparent: true, opacity: 0.15
        });
        for (let i = 0; i < 6; i++) {
            const col = new THREE.Mesh(
                new THREE.CylinderGeometry(0.5 + Math.random() * 0.5, 1.5, 6 + Math.random() * 10, 6),
                lavaMat
            );
            const angle = (i / 6) * Math.PI * 2 + Math.random() * 0.3;
            const out = outsideCourtPoint(this.courtWidth, this.courtLength, angle, 6 + Math.random() * 12);
            col.position.set(out.x, (6 + Math.random() * 10) / 2, out.z);
            this.add(col);
        }
    }

    buildIceProps() {
        // Floating ceiling icicles (no ceiling is drawn) and random floor
        // shards were removed: they cluttered the court and hid the ball.
        // Ice Palace cover: GAMEPLAY_LAYOUTS.ice; scenery: js/map-art/rework-ice.js.
        if (this.mapId === 'ice') return; // its crystal clusters are map art
        // Exterior ice crystal formations (pointed, transparent blue)
        const crystalMat = new THREE.MeshBasicMaterial({
            color: 0xaaddff, transparent: true, opacity: 0.35
        });
        const crystalMatBright = new THREE.MeshBasicMaterial({
            color: 0x88ddff, transparent: true, opacity: 0.5
        });
        for (let i = 0; i < 16; i++) {
            const h = 3 + Math.random() * 8;
            const rad = 0.4 + Math.random() * 0.8;
            const geo = new THREE.ConeGeometry(rad, h, 5 + Math.floor(Math.random() * 3));
            const mat = i % 2 === 0 ? crystalMat : crystalMatBright;
            const crystal = new THREE.Mesh(geo, mat);
            const out = outsideCourtPoint(this.courtWidth, this.courtLength, Math.random() * Math.PI * 2, 4 + rad + Math.random() * 18);
            crystal.position.set(out.x, h / 2, out.z);
            // Slight lean
            crystal.rotation.z = (Math.random() - 0.5) * 0.15;
            crystal.rotation.x = (Math.random() - 0.5) * 0.15;
            this.add(crystal);
        }
    }

    buildCyberProps() {
        // Hologram gridler etrafta
        for (let i = 0; i < 8; i++) {
            const geo = new THREE.PlaneGeometry(4, 4);
            const mat = new THREE.MeshBasicMaterial({
                color: 0x22ddff, transparent: true, opacity: 0.25,
                wireframe: true, side: THREE.DoubleSide
            });
            const holo = new THREE.Mesh(geo, mat);
            const side = i % 2 === 0 ? -1 : 1;
            holo.position.set(side * (this.courtWidth/2 + 3), 4 + (i % 3) * 3, (i / 7 - 0.5) * this.courtLength);
            holo.rotation.y = Math.PI / 2;
            this.add(holo);
        }
    }

    buildCloudProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;

        // 1. Cloud floor — overlapping sphere clusters at y=0 for puffy cloud tops
        const floorCloudMat = new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0.85
        });
        const floorCloudMatLight = new THREE.MeshBasicMaterial({
            color: 0xddeeff, transparent: true, opacity: 0.6
        });
        for (let i = 0; i < 70; i++) {
            const r = 2 + Math.random() * 3;
            const geo = new THREE.SphereGeometry(r, 7, 7);
            const mat = i % 3 === 0 ? floorCloudMatLight : floorCloudMat;
            const c = new THREE.Mesh(geo, mat);
            c.position.set(
                (Math.random() - 0.5) * (this.courtWidth + 10),
                Math.random() * 0.4,
                (Math.random() - 0.5) * (this.courtLength + 10)
            );
            c.scale.y = 0.35 + Math.random() * 0.25;  // flatten for cloud top look
            this.add(this._passThrough(c)); // the cloud "floor": soft, walked through
        }

        // 2. Subtle white/blue glow underneath the floor
        const glowMat = new THREE.MeshBasicMaterial({
            color: 0xaaccff, transparent: true, opacity: 0.12,
            side: THREE.DoubleSide
        });
        const glow = new THREE.Mesh(
            new THREE.PlaneGeometry(this.courtWidth + 30, this.courtLength + 30),
            glowMat
        );
        glow.rotation.x = -Math.PI / 2;
        glow.position.y = -0.5;
        this.add(glow);

        // 3. Large cloud formations outside court bounds
        const bigCloudMat = new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0.45
        });
        const positions = [
            [-halfW - 14, -halfL - 10], [halfW + 14, -halfL - 10],
            [-halfW - 14, halfL + 10], [halfW + 14, halfL + 10]
        ];
        positions.forEach(([cx, cz]) => {
            for (let j = 0; j < 6; j++) {
                const r = 3 + Math.random() * 6;
                const geo = new THREE.SphereGeometry(r, 7, 7);
                const c = new THREE.Mesh(geo, bigCloudMat);
                c.position.set(
                    cx + (Math.random() - 0.5) * 14,
                    6 + Math.random() * 12,
                    cz + (Math.random() - 0.5) * 14
                );
                this.add(c);
            }
        });

        // 4. Distant floating clouds at various heights
        for (let i = 0; i < 24; i++) {
            const r = 1.5 + Math.random() * 4;
            const geo = new THREE.SphereGeometry(r, 6, 6);
            const mat = new THREE.MeshBasicMaterial({
                color: 0xffffff, transparent: true, opacity: 0.2 + Math.random() * 0.2
            });
            const c = new THREE.Mesh(geo, mat);
            const angle = Math.random() * Math.PI * 2;
            const dist = 25 + Math.random() * 70;
            c.position.set(
                Math.cos(angle) * dist,
                10 + Math.random() * 40,
                Math.sin(angle) * dist
            );
            c.scale.set(1, 0.6 + Math.random() * 0.3, 1);
            this.add(c);
        }
    }

    buildSpaceMap() {
        // Starfield: one Points draw in a shell beyond the station windows
        // and behind the landmarks (fixed pixel size, no fog; sky dome is r 1000).
        const starPos = [];
        for (let i = 0; i < 1800; i++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const r = 820 + Math.random() * 140;
            starPos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
        }
        const starGeo = new THREE.BufferGeometry();
        starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
        this._spaceStars = new THREE.Points(starGeo, new THREE.PointsMaterial({
            color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false
        }));
        this.add(this._spaceStars);

        // buildProps' edge orbs take the sky colour: on this black sky they
        // read as stray dodgeballs (and cost 12 draws).
        for (const orb of this._ambientParticles || []) orb.mesh.visible = false;
        this._ambientParticles = [];

        // Landmarks, hull, windows and deck markings: js/map-art/rework-space.js.

        // Lift pads in front of each back-wing mezzanine (layout decks at |x|
        // 44, |z| 39.5-48.5). A pure vertical launch stranded walkers short of
        // the deck and threw runners past it (air control caps near 1 m/s), so
        // each pad sets a fixed push: 4.5 m/s over the ~1.75 s flight lands
        // on the deck from anywhere on the pad. Never under the slab: pads
        // trigger on x/z only (player.js), so they would relaunch deck users.
        if (!this.propsEnabled) return;
        const padMat = new THREE.MeshBasicMaterial({ color: 0x3ff2c8 });
        this.jumpPads = [];
        for (const [x, z] of [[-44, -36], [44, -36], [-44, 36], [44, 36]]) {
            this._placeMesh(new THREE.CylinderGeometry(2.6, 2.83, 0.16, 24), padMat, x, 0.08, z);
            this.jumpPads.push({ position: new THREE.Vector3(x, 0, z), impulse: this.config.gameplay.jumpPadImpulse, push: { x: 0, z: Math.sign(z) * 4.5 } });
        }
    }

    buildOpenEnv() {
        // Themed backdrop rings (js/map-art/backdrop.js) replace the generic
        // random tree line + hills.
        if (Object.hasOwn(MAP_BACKDROPS, this.mapId)) return;
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;

        // Distant tree silhouettes (cone + cylinder) at far Z positions
        const trunkMat = new THREE.MeshBasicMaterial({ color: 0x2a1a0a });
        const leafMat = new THREE.MeshBasicMaterial({
            color: 0x3a6a2a, transparent: true, opacity: 0.65
        });
        for (let side = -1; side <= 1; side += 2) {
            for (let i = 0; i < 5; i++) {
                const z = side * (halfL + 14 + Math.random() * 22);
                const x = (Math.random() - 0.5) * this.courtWidth * 1.6;
                const h = 5 + Math.random() * 8;
                const trunk = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.15, 0.35, h, 5),
                    trunkMat
                );
                trunk.position.set(x, h / 2, z);
                this.add(trunk);
                const leafH = 3 + Math.random() * 4;
                const leaf = new THREE.Mesh(
                    new THREE.ConeGeometry(leafH * 0.55, leafH, 6),
                    leafMat
                );
                leaf.position.set(x, h + leafH / 2, z);
                this.add(leaf);
            }
        }

        // Low rolling hills outside court
        const hillMat = new THREE.MeshBasicMaterial({
            color: 0x4a7a3a, transparent: true, opacity: 0.35
        });
        for (let i = 0; i < 6; i++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = Math.max(halfW, halfL) + 8 + Math.random() * 20;
            const hill = new THREE.Mesh(
                new THREE.SphereGeometry(4 + Math.random() * 6, 8, 8),
                hillMat
            );
            hill.position.set(
                Math.cos(angle) * dist,
                -1 + Math.random() * 2,
                Math.sin(angle) * dist
            );
            hill.scale.y = 0.25 + Math.random() * 0.2;
            this.add(hill);
        }
    }

    buildBeachOpenProps() {
        const ropeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
        const poleMat = this.renderer.createToonMaterial(0xddccaa);
        const halfW = this.courtWidth/2;
        const halfL = this.courtLength/2;
        [[-halfW,-halfL],[halfW,-halfL],[-halfW,halfL],[halfW,halfL]].forEach(([x,z]) => {
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4, 6), poleMat);
            pole.position.set(x, 2, z);
            this.add(pole);
            this._addSolidColumn(pole, x, z, 0.15, 4, false);
            const ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 6), poleMat);
            ball.position.set(x, 4, z);
            this.add(ball);
        });
        const sideRopeGeo = new THREE.CylinderGeometry(0.025, 0.025, this.courtLength, 5);
        const endRopeGeo = new THREE.CylinderGeometry(0.025, 0.025, this.courtWidth, 5);
        for (const y of [1.1, 2.7]) {
            [-halfW, halfW].forEach(x => {
                const rope = new THREE.Mesh(sideRopeGeo, ropeMat);
                rope.rotation.x = Math.PI / 2;
                rope.position.set(x, y, 0);
                this.add(rope);
            });
            [-halfL, halfL].forEach(z => {
                const rope = new THREE.Mesh(endRopeGeo, ropeMat);
                rope.rotation.z = Math.PI / 2;
                rope.position.set(0, y, z);
                this.add(rope);
            });
        }

        const lineMat = new THREE.MeshBasicMaterial({ color: 0xfff7dd, transparent: true, opacity: 0.9 });
        const innerW = Math.min(36, this.courtWidth - 8);
        const innerL = Math.min(54, this.courtLength - 8);
        [
            [innerW, 0.11, 0, -innerL / 2],
            [innerW, 0.11, 0, innerL / 2],
            [0.11, innerL, -innerW / 2, 0],
            [0.11, innerL, innerW / 2, 0]
        ].forEach(([w, l, x, z]) => {
            const line = new THREE.Mesh(new THREE.PlaneGeometry(w, l), lineMat);
            line.rotation.x = -Math.PI / 2;
            line.position.set(x, 0.035, z);
            this.add(line);
        });

        const serviceMat = new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0.32, side: THREE.DoubleSide
        });
        [-innerL * 0.34, innerL * 0.34].forEach(z => {
            const marker = new THREE.Mesh(new THREE.RingGeometry(1.8, 2, 24), serviceMat);
            marker.rotation.x = -Math.PI / 2;
            marker.position.set(0, 0.04, z);
            this.add(marker);
        });

        for (let i = 0; i < 6; i++) {
            const a = (i/6)*Math.PI*2 + 0.3;
            const out = outsideCourtPoint(this.courtWidth, this.courtLength, a, 5 + this._random() * 8);
            this.buildPalmTree(out.x, out.z);
        }
        const umbrellaColors = [0xff5555, 0xffcc33, 0x33bbff, 0xff77bb];
        [[-halfW-6,-halfL-4],[halfW+6,-halfL-4],[-halfW-6,halfL+4],[halfW+6,halfL+4]].forEach(([x,z],i) => {
            this.buildBeachUmbrella(x, z, umbrellaColors[i % umbrellaColors.length]);
        });
        for (let i = 0; i < 4; i++) {
            const bx = (Math.random()-0.5) * this.courtWidth * 0.7;
            const bz = (Math.random()>0.5?-1:1) * (halfL + 3 + Math.random()*4);
            const bmat = new THREE.MeshBasicMaterial({ color: umbrellaColors[i % umbrellaColors.length] });
            const bball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 12), bmat);
            bball.position.set(bx, 0.5, bz);
            this.add(bball);
        }

        const chairMat = this.renderer.createToonMaterial(0xf4f0df);
        [-1, 1].forEach(side => {
            const x = side * (halfW - 3);
            const stand = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.2, 1.5), chairMat);
            stand.position.set(x, 1.6, 2.2);
            this.add(stand);
            const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 1.8), chairMat);
            seat.position.set(x, 3.3, 2.2);
            this.add(seat);
            // Umpire chair: solid, but not a perch (it stands on one half only).
            this._addSolidBox(stand, x, 2.2, 1.1, 0.9, 3.45, false);
        });
    }

    // Fixed horizon cues make the compact volleyball court read as a sunny venue
    // without adding cover, collision, animation, or another visual system.
    buildBeachPresentationProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const group = new THREE.Group();
        group.name = 'beach-presentation-landmarks';
        group.userData.presentationOnly = true;
        group.userData.nonColliding = true;

        const shoreGeo = new THREE.PlaneGeometry(this.courtWidth + 22, 7);
        const shoreMat = new THREE.MeshBasicMaterial({ color: 0xd99449, transparent: true, opacity: 0.82 });
        const surfGeo = new THREE.PlaneGeometry(this.courtWidth + 18, 0.55);
        const surfMat = new THREE.MeshBasicMaterial({ color: 0x26bdd8, transparent: true, opacity: 0.68 });
        for (const side of [-1, 1]) {
            const shore = new THREE.Mesh(shoreGeo, shoreMat);
            shore.rotation.x = -Math.PI / 2;
            shore.position.set(0, 0.008, side * (halfL + 3.8));
            group.add(shore);

            const surf = new THREE.Mesh(surfGeo, surfMat);
            surf.rotation.x = -Math.PI / 2;
            surf.position.set(0, 0.014, side * (halfL + 0.75));
            group.add(surf);
        }

        const cabanaPostGeo = new THREE.BoxGeometry(0.24, 4.8, 0.24);
        const cabanaRoofGeo = new THREE.ConeGeometry(2.7, 1.15, 4);
        const cabanaPostMat = this.renderer.createToonMaterial(0xf7f0dc);
        const cabanaRoofMats = [
            new THREE.MeshBasicMaterial({ color: 0xe84f61 }),
            new THREE.MeshBasicMaterial({ color: 0x249fd0 })
        ];
        [[-halfW - 4.4, -halfL - 5.2], [halfW + 4.4, halfL + 5.2]].forEach(([x, z], index) => {
            for (const dx of [-1.75, 1.75]) {
                const post = new THREE.Mesh(cabanaPostGeo, cabanaPostMat);
                post.position.set(x + dx, 2.4, z);
                group.add(post);
            }
            const roof = new THREE.Mesh(cabanaRoofGeo, cabanaRoofMats[index]);
            roof.position.set(x, 5.15, z);
            roof.rotation.y = Math.PI / 4;
            group.add(roof);
        });

        this.add(group);
    }

    // Factory gets a deterministic silhouette at the walls, not gameplay cover.
    // All geometry stays presentation-only so the ball collision contract is unchanged.
    buildIndustrialProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const group = new THREE.Group();
        group.name = 'factory-presentation-landmarks';
        group.userData.presentationOnly = true;
        group.userData.nonColliding = true;

        const beamGeo = new THREE.BoxGeometry(2.1, 0.55, 2.1);
        const railGeo = new THREE.BoxGeometry(0.18, 0.18, 15);
        const catwalkGeo = new THREE.BoxGeometry(2.5, 0.28, this.courtLength * 0.58);
        const pipeGeo = new THREE.CylinderGeometry(0.38, 0.38, 17, 10);
        const lampGeo = new THREE.BoxGeometry(1.2, 0.42, 0.22);
        const steelMat = this.renderer.createToonMaterial(0x405166);
        const darkSteelMat = this.renderer.createToonMaterial(0x25313f);
        const safetyMat = new THREE.MeshBasicMaterial({ color: 0xffa72d });
        const redMat = new THREE.MeshBasicMaterial({ color: 0xff5b57 });
        const blueMat = new THREE.MeshBasicMaterial({ color: 0x5da6ff });

        // A high end-frame gives each spawn side a readable industrial landmark.
        for (const side of [-1, 1]) {
            const z = side * (halfL - 1.4);
            for (const x of [-halfW * 0.52, halfW * 0.52]) {
                const tower = new THREE.Mesh(beamGeo, steelMat);
                tower.scale.set(1, 7.5, 1);
                tower.position.set(x, 7.9, z);
                group.add(tower);
            }
            const crossbar = new THREE.Mesh(beamGeo, darkSteelMat);
            crossbar.scale.set(halfW * 0.52, 1, 1);
            crossbar.position.set(0, 15, z);
            group.add(crossbar);
            const safety = new THREE.Mesh(lampGeo, safetyMat);
            safety.scale.x = halfW * 0.74;
            safety.position.set(0, 13.5, z - side * 0.25);
            group.add(safety);
        }

        // Side catwalks and pipe banks frame the lane while staying flush to the walls.
        for (const side of [-1, 1]) {
            const x = side * (halfW - 1.25);
            const catwalk = new THREE.Mesh(catwalkGeo, steelMat);
            catwalk.position.set(x, 8.7, 0);
            group.add(catwalk);
            for (const z of [-this.courtLength * 0.21, this.courtLength * 0.21]) {
                const rail = new THREE.Mesh(railGeo, safetyMat);
                rail.position.set(x - side * 1.2, 10.2, z);
                group.add(rail);
            }
            for (const z of [-this.courtLength * 0.30, this.courtLength * 0.30]) {
                const pipe = new THREE.Mesh(pipeGeo, darkSteelMat);
                pipe.position.set(x - side * 2.6, 8.5, z);
                group.add(pipe);
            }
        }

        // Team-color safety lamps communicate orientation, without matching ball/UI threat colours.
        [[-halfW * 0.28, -halfL + 1.7, redMat], [halfW * 0.28, halfL - 1.7, blueMat]].forEach(([x, z, mat]) => {
            const lamp = new THREE.Mesh(lampGeo, mat);
            lamp.scale.set(3.1, 1, 1);
            lamp.position.set(x, 17.2, z);
            group.add(lamp);
        });

        this.add(group);
    }

    // A glowing sun disc + halo for open-air beach/sky maps — disabled (visual artifact)
    buildSun(x, y, z) {
        // ponytail: sun creates white circle artifact near crosshair, removed
    }

    // Classic parasol: pole + colored canopy cone. Decorative (edge of court).
    buildBeachUmbrella(x, z, color) {
        const poleMat = this.renderer.createToonMaterial(0xeeeeee);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5, 6), poleMat);
        pole.position.set(x, 2.5, z);
        this.add(pole);
        const canopy = new THREE.Mesh(
            new THREE.ConeGeometry(3, 1.6, 12),
            new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
        );
        canopy.position.set(x, 5, z);
        this.add(canopy);
    }

    buildSpectatorStands() {
        const stands = this.config.spectator?.stands?.slice(0, 8) || [];
        if (!stands.length) return;
        const seatMat = this.renderer.createToonMaterial(this.config.isBeachOpen ? 0xc9a46a : 0x606a73);
        const railMat = new THREE.MeshBasicMaterial({ color: this.config.wallColor });
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;

        for (const stand of stands) {
            const tiers = Math.min(8, Math.max(1, Math.floor(stand.tiers || 1)));
            const depth = Math.max(1, stand.depth || 2);
            const rise = Math.max(0.35, stand.rise || 0.8);
            const setback = Math.max(2, stand.setback || 4);
            const northSouth = stand.side === 'north' || stand.side === 'south';
            const length = Math.max(8, stand.length || (northSouth ? this.courtWidth : this.courtLength) * 0.8);

            for (let tier = 0; tier < tiers; tier++) {
                const height = rise * (tier + 1);
                const geo = northSouth
                    ? new THREE.BoxGeometry(length, height, depth)
                    : new THREE.BoxGeometry(depth, height, length);
                const mesh = new THREE.Mesh(geo, seatMat);
                const offset = setback + depth * (tier + 0.5);
                const x = stand.side === 'west' ? -halfW - offset
                    : stand.side === 'east' ? halfW + offset : 0;
                const z = stand.side === 'north' ? -halfL - offset
                    : stand.side === 'south' ? halfL + offset : 0;
                mesh.position.set(x, height / 2, z);
                mesh.receiveShadow = true;
                this.add(mesh);
            }

            const railHeight = rise * tiers + 1;
            const rail = new THREE.Mesh(
                northSouth
                    ? new THREE.BoxGeometry(length, 0.18, 0.18)
                    : new THREE.BoxGeometry(0.18, 0.18, length),
                railMat
            );
            const edgeOffset = setback + depth * tiers;
            rail.position.set(
                stand.side === 'west' ? -halfW - edgeOffset : stand.side === 'east' ? halfW + edgeOffset : 0,
                railHeight,
                stand.side === 'north' ? -halfL - edgeOffset : stand.side === 'south' ? halfL + edgeOffset : 0
            );
            this.add(rail);
        }
    }

    buildVerticalDropProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const steelMat = this.renderer.createToonMaterial(0x4f5961);
        const accentMats = [
            new THREE.MeshBasicMaterial({ color: this.config.floorRed }),
            new THREE.MeshBasicMaterial({ color: this.config.floorBlue })
        ];
        const voidMat = new THREE.MeshBasicMaterial({ color: 0x111820, transparent: true, opacity: 0.9 });
        const voidRing = new THREE.Mesh(
            new THREE.RingGeometry(Math.max(halfW, halfL) + 3, Math.max(halfW, halfL) + 32, 48),
            voidMat
        );
        voidRing.rotation.x = -Math.PI / 2;
        voidRing.position.y = -0.5;
        this.add(voidRing);

        const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
        corners.forEach(([sx, sz], index) => {
            const x = sx * (halfW + 6);
            const z = sz * (halfL + 6);
            const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 32, 3), steelMat);
            tower.position.set(x, 16, z);
            this.add(tower);
            for (let level = 0; level < 3; level++) {
                const ledge = new THREE.Mesh(new THREE.BoxGeometry(9, 0.6, 5), accentMats[index % 2]);
                ledge.position.set(sx * (halfW - 5), 7 + level * 9, sz * (halfL - 8));
                this.add(ledge);
                this.platforms.push({
                    x: ledge.position.x,
                    z: ledge.position.z,
                    y: ledge.position.y + 0.3,
                    halfWidth: 4.5,
                    halfDepth: 2.5
                });
            }
        });

        this.jumpPads = [];
        [[-halfW * 0.32, -halfL * 0.18], [halfW * 0.32, halfL * 0.18]].forEach(([x, z], index) => {
            const pad = new THREE.Mesh(
                new THREE.CylinderGeometry(2.3, 2.7, 0.3, 16),
                accentMats[index]
            );
            pad.position.set(x, 0.15, z);
            this.add(pad);
            this.jumpPads.push({ position: pad.position.clone(), impulse: this.config.gameplay.jumpPadImpulse });
        });

        for (let level = 0; level < 3; level++) {
            const y = 8 + level * 9;
            [-1, 1].forEach(side => {
                const beam = new THREE.Mesh(new THREE.BoxGeometry(this.courtWidth * 0.65, 0.4, 1), steelMat);
                beam.position.set(0, y, side * (halfL - 10));
                this.add(beam);
                this.platforms.push({
                    x: beam.position.x,
                    z: beam.position.z,
                    y: beam.position.y + 0.2,
                    halfWidth: this.courtWidth * 0.325,
                    halfDepth: 0.5
                });
            });
        }
    }

    buildStadiumProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const frameMat = this.renderer.createToonMaterial(0xd8dde3);
        const screenMat = new THREE.MeshBasicMaterial({ color: 0x182536 });
        [-1, 1].forEach(side => {
            const board = new THREE.Mesh(new THREE.BoxGeometry(18, 7, 0.8), screenMat);
            board.position.set(0, 13, side * (halfL + 8));
            this.add(board);
            const frame = new THREE.Mesh(new THREE.BoxGeometry(20, 0.5, 1), frameMat);
            frame.position.set(0, 17, side * (halfL + 8));
            this.add(frame);
        });
        for (let i = 0; i < 8; i++) {
            const angle = i / 8 * Math.PI * 2;
            const x = Math.cos(angle) * (halfW + 16);
            const z = Math.sin(angle) * (halfL + 16);
            const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 22, 8), frameMat);
            mast.position.set(x, 11, z);
            this.add(mast);
            // Corner masts stand inside the court footprint: solid, full height.
            this._addSolidCylinder(mast, x, 0, z, 0.5, 22, false);
            const lamp = new THREE.Mesh(new THREE.BoxGeometry(4, 1.2, 1), new THREE.MeshBasicMaterial({ color: 0xfff4cc }));
            lamp.position.set(x, 22, z);
            lamp.lookAt(0, 3, 0);
            this.add(lamp);
        }
    }

    buildCanyonProps() {
        // Towering canyon walls with layered rock strata + collision
        const rockMat = this.renderer.createToonMaterial(0xb08050);
        const darkRock = this.renderer.createToonMaterial(0x8a6030);
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        // Giant rock formations on sides: seeded, and each one mirrored through
        // the centre (x, z) -> (-x, -z) so both teams face the same walls.
        for (let i = 0; i < 3; i++) {
            const h = 10 + this._random() * 14;
            const rad = 3 + this._random() * 4;
            const base = 5 + this._random() * 5;
            const geo = new THREE.CylinderGeometry(rad, base, h, 7);
            const side = this._random() > 0.5 ? -1 : 1;
            const rx = side * (halfW - 2 - this._random() * 8);
            const rz = (this._random() - 0.5) * (halfL - 4);
            for (const flip of [1, -1]) {
                const rock = new THREE.Mesh(geo, flip > 0 ? rockMat : darkRock);
                rock.position.set(rx * flip, h / 2, rz * flip);
                rock.castShadow = true;
                this.add(rock);
                this._addSolidColumn(rock, rx * flip, rz * flip, (rad + base) / 2, h, false);
            }
        }
        // Cacti along both end lines, grounded and solid.
        const cactusMat = this.renderer.createToonMaterial(0x3a8a3a);
        for (let i = 0; i < 4; i++) {
            const h = 2 + this._random() * 3;
            const geo = new THREE.CylinderGeometry(0.2, 0.3, h, 6);
            const x = (this._random() - 0.5) * this.courtWidth * 0.8;
            for (const flip of [1, -1]) {
                const c = new THREE.Mesh(geo, cactusMat);
                c.position.set(x * flip, h / 2, flip * (halfL - 2));
                this.add(c);
                this._addSolidColumn(c, x * flip, flip * (halfL - 2), 0.3, h, false);
            }
        }
    }

    // One ground collider stops walkers; taller props stack more so a ball
    // cannot pass through the upper part of the mesh (see PROP_COLLIDER_SLACK).
    // `solid` also stamps the exact extents (see SOLID_TOP_STANDABLE_MAX).
    _addColumnColliders(mesh, x, z, radius, height, solid = false) {
        const first = this.collidables.length;
        const reach = radius + PROP_COLLIDER_SLACK;
        for (let y = 0; ; y += reach * 2) {
            const cy = Math.min(y, Math.max(0, height - reach));
            this.addCollidable(mesh, new THREE.Vector3(x, cy, z), radius);
            if (cy + reach >= height) break;
        }
        if (solid) this._markSolidColumn(first, x, z, radius, height);
    }

    // Exact extents for the cylinder colliders pushed since `first`, plus a
    // standable round top when a player can reach it.
    _markSolidColumn(first, x, z, radius, height, standable = true) {
        for (let i = first; i < this.collidables.length; i++) {
            this.collidables[i].bottom = 0;
            this.collidables[i].top = height;
        }
        if (standable && height <= SOLID_TOP_STANDABLE_MAX) {
            this.platforms.push({ x, z, y: height, radius, halfWidth: radius, halfDepth: radius, solid: true });
        }
    }

    // A single solid cylinder (corner props): legacy centre + exact extents.
    _addSolidCylinder(mesh, x, centerY, z, radius, height, standable = true) {
        const first = this.collidables.length;
        this.addCollidable(mesh, new THREE.Vector3(x, centerY, z), radius);
        this._markSolidColumn(first, x, z, radius, height, standable);
    }

    // Axis-aligned solid box standing on the floor (layout blocks, crates).
    // `pos`/`radius` stay for rocket splash checks in game.js.
    // `bottom` > 0 makes a floating box (slab, canopy, arch segment).
    // `standable` true = standable when reachable (top <= SOLID_TOP_STANDABLE_MAX);
    // 'always' = standable at any height (parkour tops reached from lower pieces).
    // `parkour` ('step' | 'ledge' | 'perch') tags a parkour top's platform record
    // so bots know which pieces they may climb (js/bot.js _tryMountParkour).
    _addSolidBox(mesh, x, z, halfWidth, halfDepth, height, standable = true, bottom = 0, parkour = null) {
        const box = blockCollider({ x, z, halfWidth, halfDepth, height, bottom });
        this.collidables.push({ mesh, pos: new THREE.Vector3(x, (bottom + height) / 2, z), radius: Math.min(halfWidth, halfDepth), ...box });
        if (standable === 'always' || (standable && height <= SOLID_TOP_STANDABLE_MAX)) {
            const platform = { x, z, y: height, halfWidth, halfDepth, solid: true };
            if (parkour) platform.parkour = parkour;
            this.platforms.push(platform);
        }
    }

    // The one registration path for round solid props: a capped cylinder that
    // ball.js sweeps exactly (sides + top, never tunnels), player.js stops
    // below its top (and lands on it when standable), and bot.js walks around.
    // pos.y sits at body height so legacy {pos, radius} readers (rocket splash)
    // still see the prop where players meet it.
    _addSolidColumn(mesh, x, z, radius, top, standable = true, bottom = 0) {
        const y = Math.min(Math.max(1.7, bottom), top);
        this.collidables.push({ mesh, pos: new THREE.Vector3(x, y, z), radius, bottom, top });
        if (standable && top <= SOLID_TOP_STANDABLE_MAX) {
            this.platforms.push({ x, z, y: top, radius, halfWidth: radius, halfDepth: radius, solid: true });
        }
    }

    // Decorative geometry that is soft (foliage, clouds, water, holograms,
    // animated wildlife) or flush with the boundary: explicitly pass-through.
    // tests/arena-solid-props.test.mjs fails on any other opaque in-court mesh
    // without a collider.
    _passThrough(object) {
        object.userData.passThrough = true;
        return object;
    }

    // One-way decks (mecha gantries, subway mezzanines, dropworks ledges) keep
    // their player contract (jump up through, land on top) but are real
    // surfaces for the ball: each gets a thin ball-only slab collider.
    _registerDeckBallColliders() {
        for (const deck of this.platforms) {
            if (deck.solid || !(deck.halfWidth > 0) || !(deck.halfDepth > 0)) continue;
            const thickness = Number.isFinite(deck.thickness) ? deck.thickness : 0.35;
            const box = blockCollider({
                x: deck.x, z: deck.z, halfWidth: deck.halfWidth, halfDepth: deck.halfDepth,
                height: deck.y, bottom: Math.max(0, deck.y - thickness)
            });
            this.collidables.push({
                mesh: null, pos: new THREE.Vector3(deck.x, deck.y, deck.z),
                radius: Math.min(deck.halfWidth, deck.halfDepth), ballOnly: true, ...box
            });
        }
    }

    // Themed, instanced parkour (see getParkourLayout): body, cap and a
    // team-tinted lip on the net-facing edge = 3 draw calls (+1 for posts).
    buildParkour() {
        const layout = getParkourLayout(this.mapId, this.config);
        if (!layout) return;
        const { theme, pieces } = layout;
        const count = pieces.length;
        const unit = new THREE.BoxGeometry(1, 1, 1);
        // Built-in materials (the toon ShaderMaterial has no instancing chunk).
        const texture = theme.style === 'wood' ? this._layoutCanvasTexture('plank')
            : theme.style === 'container' ? this._layoutCanvasTexture('rib')
                : theme.style === 'stone' ? this._layoutCanvasTexture('panel') : null;
        const bodyMat = new THREE.MeshLambertMaterial({ color: theme.body, map: texture });
        const capMat = theme.glow
            ? new THREE.MeshBasicMaterial({ color: theme.cap })
            : new THREE.MeshLambertMaterial({ color: theme.cap });
        const lipMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const withPosts = theme.style === 'wood' || theme.style === 'container';
        const body = new THREE.InstancedMesh(unit, bodyMat, count);
        const cap = new THREE.InstancedMesh(unit, capMat, count);
        const lip = new THREE.InstancedMesh(unit, lipMat, count);
        const posts = withPosts
            ? new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial({ color: theme.cap }), count * 4)
            : null;
        const dummy = new THREE.Object3D();
        const red = new THREE.Color(this.config.floorRed ?? 0xff5555);
        const blue = new THREE.Color(this.config.floorBlue ?? 0x5588ff);
        const capT = theme.style === 'block' ? 0.45 : 0.22;
        const place = (mesh, index, x, y, z, sx, sy, sz) => {
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(sx, sy, sz);
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
        };
        pieces.forEach((piece, i) => {
            const { x, z, halfWidth: hw, halfDepth: hd, height: h } = piece;
            place(body, i, x, (h - capT) / 2, z, hw * 2, h - capT, hd * 2);
            place(cap, i, x, h - capT / 2, z, hw * 2 + 0.04, capT, hd * 2 + 0.04);
            // Net-facing lip, inset so it stays inside the collider footprint.
            const toward = -Math.sign(z);
            place(lip, i, x, h - capT - 0.09, z + toward * (hd - 0.05), hw * 2 - 0.1, 0.14, 0.1);
            lip.setColorAt(i, z < 0 ? red : blue);
            if (posts) {
                let k = i * 4;
                for (const px of [-1, 1]) {
                    for (const pz of [-1, 1]) {
                        place(posts, k++, x + px * (hw - 0.16), (h - capT) / 2, z + pz * (hd - 0.16), 0.3, h - capT, 0.3);
                    }
                }
            }
            this._addSolidBox(body, x, z, hw, hd, h, 'always', 0, piece.kind);
        });
        for (const mesh of [body, cap, lip, posts]) {
            if (!mesh) continue;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.castShadow = mesh !== lip;
            mesh.receiveShadow = true;
            mesh.userData.parkour = true;
            this.add(mesh);
        }
    }

    // Build-time only: shared geometries/materials per layout, nothing per frame.
    buildGameplayLayout() {
        const layout = getGameplayLayout(this.mapId, this.config);
        if (!layout) return;
        const columns = layout.columns || [];
        const stone = columns.some(col => col.style === 'stone') && {
            body: this.renderer.createToonMaterial(0x9a8a7a),
            cap: this.renderer.createToonMaterial(0xbaa88a)
        };
        const vent = columns.some(col => col.style === 'vent') && {
            body: this.renderer.createToonMaterial(0x3a1a1a),
            crown: new THREE.MeshBasicMaterial({ color: 0xff4400 }),
            core: new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0.85 })
        };
        // Map-art pass styles (rooftop stacks, temple ruins, station pylons)
        // share one lazily created material set per build.
        const mats = {};
        const mat = (key, make) => (mats[key] ||= make());
        const toon = color => mat(`toon-${color}`, () => this.renderer.createToonMaterial(color));
        const glow = (color, opacity = 1) => mat(`glow-${color}-${opacity}`, () => new THREE.MeshBasicMaterial(
            opacity < 1 ? { color, transparent: true, opacity, depthWrite: false } : { color }));
        const parts = this._newLayoutParts();
        let landmarkIndex = 0;
        for (const col of columns) {
            if (LANDMARK_PROP_STYLES.has(col.style)) {
                this._buildLandmarkProp(col, parts, landmarkIndex++);
                continue;
            }
            if (col.style === 'stack' || col.style === 'ruin' || col.style === 'ruin-broken' || col.style === 'pylon') {
                this._buildArtColumn(col, toon, glow);
                continue;
            }
            const isVent = col.style === 'vent';
            const body = this._placeMesh(
                new THREE.CylinderGeometry(col.radius * 0.85, col.radius * (isVent ? 1.05 : 1), col.height, isVent ? 9 : 12),
                isVent ? vent.body : stone.body, col.x, col.height / 2, col.z
            );
            body.castShadow = true;
            body.receiveShadow = true;
            if (isVent) {
                const crown = this._placeMesh(
                    new THREE.TorusGeometry(col.radius * 0.85, 0.2, 6, 18), vent.crown, col.x, col.height, col.z
                );
                crown.rotation.x = Math.PI / 2;
                const core = this._placeMesh(
                    new THREE.CircleGeometry(col.radius * 0.8, 18), vent.core, col.x, col.height + 0.02, col.z
                );
                core.rotation.x = -Math.PI / 2;
            } else {
                this._placeMesh(
                    new THREE.CylinderGeometry(col.radius * 1.3, col.radius * 0.85, 0.5, 12),
                    stone.cap, col.x, col.height + 0.25, col.z
                );
            }
            this._addColumnColliders(body, col.x, col.z, col.radius, col.height, true);
        }

        const rails = layout.rails || [];
        if (rails.length) {
            const railMat = this.renderer.createToonMaterial(this.config.wallColor);
            const glowMat = new THREE.MeshBasicMaterial({ color: 0xb7ff43 });
            // The field's top is exactly where a ball starts to clear the rail.
            const fieldMat = new THREE.MeshBasicMaterial({
                color: this.config.wallColor, transparent: true, opacity: 0.16,
                side: THREE.DoubleSide, depthWrite: false
            });
            for (const rail of rails) {
                const length = rail.halfLength * 2;
                const thickness = rail.radius * 1.6;
                const fieldTop = rail.radius + PROP_COLLIDER_SLACK;
                const body = this._placeMesh(
                    new THREE.BoxGeometry(thickness, rail.height, length + thickness), railMat,
                    rail.x, rail.height / 2, rail.z
                );
                body.castShadow = true;
                this._placeMesh(
                    new THREE.BoxGeometry(thickness + 0.1, 0.12, length + thickness + 0.1), glowMat,
                    rail.x, rail.height + 0.06, rail.z
                );
                this._placeMesh(
                    new THREE.PlaneGeometry(length + thickness, fieldTop - rail.height), fieldMat,
                    rail.x, (rail.height + fieldTop) / 2, rail.z, Math.PI / 2
                );
                // Touching circles: no gap a player or the ball can slip through.
                const count = Math.ceil(length / (rail.radius * 2)) + 1;
                for (let i = 0; i < count; i++) {
                    const z = rail.z - rail.halfLength + (length * i) / (count - 1);
                    this._addColumnColliders(body, rail.x, z, rail.radius, rail.height);
                }
            }
        }

        const decks = layout.decks || [];
        if (decks.length) {
            const slabThickness = 0.35;
            const deckMat = this.renderer.createToonMaterial(0x556677);
            const legMat = this.renderer.createToonMaterial(0x445566);
            const edgeMat = new THREE.MeshBasicMaterial({ color: 0x88aacc });
            for (const deck of decks) {
                const slab = this._placeMesh(
                    new THREE.BoxGeometry(deck.halfWidth * 2, slabThickness, deck.halfDepth * 2), deckMat,
                    deck.x, deck.y - slabThickness / 2, deck.z
                );
                slab.castShadow = true;
                slab.receiveShadow = true;
                this.platforms.push({ x: deck.x, z: deck.z, y: deck.y, halfWidth: deck.halfWidth, halfDepth: deck.halfDepth });
                // Lit lip on the net-facing edge so the ledge reads from mid-court.
                this._placeMesh(
                    new THREE.BoxGeometry(deck.halfWidth * 2, 0.16, 0.3), edgeMat,
                    deck.x, deck.y + 0.08, deck.z - Math.sign(deck.z) * deck.halfDepth
                );
                const legHeight = deck.y - slabThickness;
                const legGeo = new THREE.CylinderGeometry(deck.legRadius * 0.8, deck.legRadius, legHeight, 8);
                for (const lx of [-1, 1]) {
                    for (const lz of [-1, 1]) {
                        const x = deck.x + lx * (deck.halfWidth - 0.6);
                        const z = deck.z + lz * (deck.halfDepth - 0.6);
                        const leg = this._placeMesh(legGeo, legMat, x, legHeight / 2, z);
                        // Exact extents: tall legs (space mezzanine) stack bands.
                        const first = this.collidables.length;
                        this._addColumnColliders(leg, x, z, deck.legRadius, legHeight);
                        this._markSolidColumn(first, x, z, deck.legRadius, legHeight, false);
                    }
                }
            }
        }

        for (const block of layout.blocks || []) {
            if (LANDMARK_PROP_STYLES.has(block.style)) this._buildLandmarkProp(block, parts, landmarkIndex++);
            else this._buildLayoutBlock(block, toon, glow);
        }
        this._flushLayoutParts(parts);
    }

    // Honest-top collider for waist-high cover: blocks the ball exactly up to
    // the prop's visual top (see lowCoverCenterY) and still stops walkers.
    _addLowCoverColliders(mesh, x, z, radius, height) {
        if (height >= radius + LOW_COVER_BALL_RADIUS + PROP_COLLIDER_SLACK) {
            this._addColumnColliders(mesh, x, z, radius, height);
            return;
        }
        this.addCollidable(mesh, new THREE.Vector3(x, lowCoverCenterY(radius, height), z), radius);
    }

    _buildArtColumn(col, toon, glow) {
        const { x, z, radius: r, height: h } = col;
        let body;
        if (col.style === 'stack') {
            // Rooftop exhaust stack: steel flue with a dark rain cap.
            body = this._placeMesh(new THREE.CylinderGeometry(r * 0.9, r, h, 14), toon(0x6b7280), x, h / 2, z);
            this._placeMesh(new THREE.CylinderGeometry(r * 1.18, r * 1.18, 0.45, 14), toon(0x262a33), x, h + 0.1, z);
        } else if (col.style === 'pylon') {
            // Reactor pylon: hull column, glowing coil band, lit crown.
            body = this._placeMesh(new THREE.CylinderGeometry(r * 0.78, r, h, 16), toon(0xd6dde8), x, h / 2, z);
            const coil = this._placeMesh(new THREE.TorusGeometry(r * 0.84, 0.14, 6, 24), glow(0x6fe8ff), x, h * 0.62, z);
            coil.rotation.x = Math.PI / 2;
            const crown = this._placeMesh(new THREE.CircleGeometry(r * 0.72, 20), glow(0x9ff4ff), x, h + 0.02, z);
            crown.rotation.x = -Math.PI / 2;
        } else {
            // Temple ruin: sandstone drum column; intact ones keep a capital,
            // broken ones end in a jagged chunk at their collider top.
            body = this._placeMesh(new THREE.CylinderGeometry(r * 0.88, r, h, 12), toon(0xc2ae84), x, h / 2, z);
            if (col.style === 'ruin') {
                this._placeMesh(new THREE.BoxGeometry(r * 2.5, 0.7, r * 2.5), toon(0xd8c69a), x, h + 0.35, z);
            } else {
                // Sunk so its jagged crown ends at the collider top (no part
                // of the column rises above what the ball collides with).
                const chunk = this._placeMesh(new THREE.DodecahedronGeometry(r * 0.7, 0), toon(0xb09a70), x, h - r * 0.7, z);
                chunk.rotation.z = 0.5;
            }
        }
        body.castShadow = true;
        body.receiveShadow = true;
        const first = this.collidables.length;
        if (col.lowCover) this._addLowCoverColliders(body, x, z, r, h);
        else this._addColumnColliders(body, x, z, r, h);
        this._markSolidColumn(first, x, z, r, h);
    }

    // Box cover: AC units (rooftop), fallen drums (temple), energy barriers and
    // cargo containers (station). Collider: one solid box (blockCollider).
    _buildLayoutBlock(block, toon, glow) {
        const { x, z, halfWidth: hw, halfDepth: hd, height: h } = block;
        const alongX = hw >= hd;
        let body;
        if (block.style === 'fallen') {
            const radius = h / 2;
            body = this._placeMesh(new THREE.CylinderGeometry(radius, radius * 1.04, (alongX ? hw : hd) * 2, 14), toon(0xbca57c), x, radius, z);
            if (alongX) body.rotation.z = Math.PI / 2;
            else body.rotation.x = Math.PI / 2;
        } else if (block.style === 'barrier') {
            body = this._placeMesh(new THREE.BoxGeometry(hw * 2, h * 0.55, hd * 2), toon(0x3a4150), x, h * 0.275, z);
            this._placeMesh(new THREE.BoxGeometry(alongX ? hw * 2 : hd * 0.5, h * 0.45, alongX ? hd * 0.5 : hd * 2),
                glow(0x6ff2ff, 0.55), x, h * 0.775, z);
        } else if (block.style === 'cargo') {
            body = this._placeMesh(new THREE.BoxGeometry(hw * 2, h, hd * 2), toon(0xd9772b), x, h / 2, z);
            this._placeMesh(new THREE.BoxGeometry(hw * 2 + 0.12, 0.18, hd * 2 + 0.12), toon(0x3a3f48), x, h + 0.02, z);
        } else {
            // 'ac' — rooftop condenser: metal cabinet + dark fan grille on top.
            body = this._placeMesh(new THREE.BoxGeometry(hw * 2, h, hd * 2), toon(0x9aa3ae), x, h / 2, z);
            const fan = Math.min(hw, hd) * 0.68;
            this._placeMesh(new THREE.CylinderGeometry(fan, fan, 0.14, 16), toon(0x2b3038), x, h + 0.07, z);
        }
        body.castShadow = true;
        body.receiveShadow = true;
        this._addSolidBox(body, x, z, hw, hd, h);
    }

    // --- Landmark-map cover -------------------------------------------------
    // Every prop is dressed from shared unit-size part families (box, cylinder,
    // cone, ...) that become ONE InstancedMesh each, so a whole layout costs a
    // handful of draw calls. Parts stay inside the collider footprint and at or
    // below its top, so what you see is exactly what blocks you and the ball.
    _newLayoutParts() {
        return new Map();
    }

    _layoutPartFamily(key) {
        const unitBox = () => new THREE.BoxGeometry(1, 1, 1);
        const lambert = (options = {}) => new THREE.MeshLambertMaterial({ color: 0xffffff, ...options });
        switch (key) {
            case 'cyl': return { geometry: new THREE.CylinderGeometry(0.5, 0.5, 1, 16), material: lambert() };
            case 'cone': return { geometry: new THREE.ConeGeometry(0.5, 1, 12), material: lambert() };
            case 'cone4': return { geometry: new THREE.ConeGeometry(0.5, 1, 4), material: lambert() };
            // Faceted ice (Ice Palace): hexagonal prisms and spikes.
            case 'hex': return { geometry: new THREE.CylinderGeometry(0.5, 0.5, 1, 6), material: lambert({ flatShading: true }) };
            case 'hexcone': return { geometry: new THREE.ConeGeometry(0.5, 1, 6), material: lambert({ flatShading: true }) };
            case 'sphere': return { geometry: new THREE.SphereGeometry(0.5, 14, 10), material: lambert() };
            case 'rock': return { geometry: new THREE.DodecahedronGeometry(0.5, 0), material: lambert({ flatShading: true }) };
            case 'glow': return { geometry: unitBox(), material: new THREE.MeshBasicMaterial({ color: 0xffffff }) };
            case 'crate': return { geometry: unitBox(), material: lambert({ map: this._layoutCanvasTexture('plank') }) };
            case 'panel': return { geometry: unitBox(), material: lambert({ map: this._layoutCanvasTexture('panel') }) };
            case 'rib': return {
                geometry: unitBox(),
                material: new THREE.MeshStandardMaterial({ color: 0xffffff, map: this._layoutCanvasTexture('rib'), roughness: 0.55, metalness: 0.35 })
            };
            case 'hazard': return { geometry: unitBox(), material: lambert({ map: this._layoutCanvasTexture('hazard') }) };
            default: return { geometry: unitBox(), material: lambert() };
        }
    }

    // Small arena-owned CanvasTextures for the part families (disposed by
    // clearMap via userData.arenaOwned). Null without a DOM (headless tests).
    _layoutCanvasTexture(kind) {
        if (typeof document === 'undefined') return null;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const g = canvas.getContext('2d');
        if (!g) return null;
        if (kind === 'rib') {
            // Corrugated container steel: light/dark ribs + rust grime at the base.
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, 128, 128);
            for (let x = 0; x < 128; x += 16) {
                g.fillStyle = 'rgba(0,0,0,0.22)';
                g.fillRect(x, 0, 5, 128);
                g.fillStyle = 'rgba(255,255,255,0.35)';
                g.fillRect(x + 8, 0, 3, 128);
            }
            const grime = g.createLinearGradient(0, 70, 0, 128);
            grime.addColorStop(0, 'rgba(70,40,20,0)');
            grime.addColorStop(1, 'rgba(70,40,20,0.45)');
            g.fillStyle = grime;
            g.fillRect(0, 0, 128, 128);
        } else if (kind === 'plank') {
            // Crate boards: horizontal planks, grain, nail heads, darker frame.
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, 128, 128);
            for (let y = 0; y < 128; y += 32) {
                g.fillStyle = 'rgba(90,60,30,0.28)';
                g.fillRect(0, y, 128, 3);
                for (let k = 0; k < 6; k++) {
                    g.fillStyle = 'rgba(120,80,40,0.12)';
                    g.fillRect(0, y + 6 + k * 4, 128, 1);
                }
                g.fillStyle = 'rgba(40,30,20,0.6)';
                g.fillRect(10, y + 14, 3, 3);
                g.fillRect(115, y + 14, 3, 3);
            }
            g.strokeStyle = 'rgba(70,45,25,0.55)';
            g.lineWidth = 10;
            g.strokeRect(0, 0, 128, 128);
        } else if (kind === 'panel') {
            // Board-formed concrete: form-tie holes, pour lines, streaks.
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, 128, 128);
            for (let y = 0; y < 128; y += 21) {
                g.fillStyle = 'rgba(0,0,0,0.08)';
                g.fillRect(0, y, 128, 2);
            }
            g.fillStyle = 'rgba(0,0,0,0.25)';
            for (const x of [20, 64, 108]) for (const y of [32, 96]) g.fillRect(x, y, 4, 4);
            const streak = g.createLinearGradient(0, 0, 0, 128);
            streak.addColorStop(0, 'rgba(60,60,60,0)');
            streak.addColorStop(1, 'rgba(60,60,60,0.25)');
            g.fillStyle = streak;
            for (const x of [30, 78, 100]) g.fillRect(x, 0, 6, 128);
        } else {
            // Diagonal hazard chevrons.
            g.fillStyle = '#f2c230';
            g.fillRect(0, 0, 128, 128);
            g.fillStyle = '#1c1c1c';
            for (let x = -128; x < 256; x += 32) {
                g.beginPath();
                g.moveTo(x, 128); g.lineTo(x + 16, 128); g.lineTo(x + 144, 0); g.lineTo(x + 128, 0);
                g.fill();
            }
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.userData.arenaOwned = true;
        return texture;
    }

    _flushLayoutParts(parts) {
        if (!parts.size) return;
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        for (const [key, list] of parts) {
            const { geometry, material } = this._layoutPartFamily(key);
            const mesh = new THREE.InstancedMesh(geometry, material, list.length);
            list.forEach((part, i) => {
                dummy.position.set(part.x, part.y, part.z);
                dummy.rotation.set(part.rx || 0, part.ry || 0, part.rz || 0);
                dummy.scale.set(part.sx, part.sy, part.sz);
                dummy.updateMatrix();
                mesh.setMatrixAt(i, dummy.matrix);
                mesh.setColorAt(i, color.set(part.color ?? 0xffffff));
            });
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.castShadow = key !== 'glow';
            mesh.receiveShadow = true;
            mesh.name = `layout-parts-${key}`;
            this.add(mesh);
        }
    }

    // One landmark prop: registers its solid collider(s), then adds its parts
    // in a local frame (u = long axis, v = short axis, +v faces the net).
    _buildLandmarkProp(entry, parts, index) {
        const { x, z, style } = entry;
        const isColumn = Number.isFinite(entry.radius);
        const alongX = isColumn || entry.halfWidth >= entry.halfDepth;
        const L = isColumn ? entry.radius : Math.max(entry.halfWidth, entry.halfDepth);
        const S = isColumn ? entry.radius : Math.min(entry.halfWidth, entry.halfDepth);
        const face = z === 0 ? 1 : -Math.sign(z);
        const put = (key, u, y, v, su, sy, sv, color, rot = {}) => {
            let list = parts.get(key);
            if (!list) parts.set(key, list = []);
            const fv = v * (alongX ? face : Math.sign(x) === 0 ? 1 : -Math.sign(x));
            // Cylinders lying along the short axis (wheels) rotate onto it.
            const lying = rot.axis === 'v' ? (alongX ? { rx: Math.PI / 2 } : { rz: Math.PI / 2 })
                : rot.axis === 'u' ? (alongX ? { rz: Math.PI / 2 } : { rx: Math.PI / 2 }) : {};
            list.push(alongX
                ? { x: x + u, y, z: z + fv, sx: su, sy, sz: sv, color, ry: rot.ry || 0, ...lying }
                : { x: x + fv, y, z: z + u * face, sx: sv, sy, sz: su, color, ry: rot.ry || 0, ...lying });
        };
        const pick = (colors, k = 0) => colors[(index + k) % colors.length];
        if (isColumn) {
            const first = this.collidables.length;
            if (entry.lowCover) this._addLowCoverColliders(null, x, z, entry.radius, entry.height);
            else this._addColumnColliders(null, x, z, entry.radius, entry.height);
            this._markSolidColumn(first, x, z, entry.radius, entry.height);
        } else {
            this._addSolidBox(null, x, z, entry.halfWidth, entry.halfDepth, entry.height, true, entry.bottom || 0);
        }
        switch (style) {
            // Root arch leg: stacked shrine stone wrapped in roots.
            case 'root-pillar': {
                put('box', 0, 0.3, 0, 2 * L, 0.6, 2 * S, 0xa39a7c);
                put('box', 0, 2.4, 0, 2 * L - 0.3, 3.6, 2 * S - 0.3, 0xc4b998);
                put('box', 0, 4.525, 0, 2 * L, 0.65, 2 * S, 0xdcd2b0);
                for (const su of [-1, 1]) put('cyl', su * (L - 0.25), 2.4, S - 0.25, 0.34, 4.6, 0.34, 0x5a4026);
                put('cyl', -(L - 0.3), 2.0, -(S - 0.3), 0.3, 3.8, 0.3, 0x5a4026);
                put('box', 0, 1.6, S - 0.13, 0.7, 0.5, 0.05, 0x5ff2d0);
                break;
            }
            // Root arch lintel (a raised slab: walk under it, the ball bounces off).
            case 'root-lintel': {
                put('box', 0, 4.2, 0, 2 * L - 0.2, 1.0, 2 * S - 0.2, 0xc4b998);
                put('box', 0, 4.76, 0, 2 * L - 4.6, 0.12, 2 * S - 0.3, 0x6fae45);
                for (const sv of [-1, 1]) put('box', 0, 4.2, sv * (S - 0.08), 1.4, 0.45, 0.04, 0x5ff2d0);
                // Roots draped over the beam and hanging vines (above head height).
                put('cyl', -1.2, 4.2, 0, 0.36, 2 * S - 0.1, 0.36, 0x5a4026, { axis: 'v' });
                put('cyl', 1.6, 4.2, 0, 0.3, 2 * S - 0.1, 0.3, 0x5a4026, { axis: 'v' });
                [-3.2, -2.1, 0.6, 2.7, 3.4].forEach((u, k) => put('box', u, 3.3, (k % 2 ? 1 : -1) * 0.45, 0.08, 0.8 - (k % 3) * 0.15, 0.08, 0x3f7a2c));
                break;
            }
            // Fallen giant log: waist cover you can hop onto.
            case 'jungle-log': {
                const d = 2 * S - 0.24;
                put('cyl', 0, d / 2, 0, d, 2 * L - 0.2, d, 0x6b4a2e, { axis: 'u' });
                for (const su of [-1, 1]) put('cyl', su * (L - 0.08), d / 2, 0, d - 0.2, 0.06, d - 0.2, 0xc9a26a, { axis: 'u' });
                put('box', -1.4, d - 0.06, 0, 2.6, 0.12, d * 0.5, 0x6fae45);
                put('box', 2.3, d - 0.07, 0, 1.4, 0.1, d * 0.4, 0x6fae45);
                for (const u of [-0.6, 0.8, 1.6]) put('cyl', u, d * 0.55, S - 0.2, 0.42, 0.07, 0.42, 0xe39a3a);
                break;
            }
            // Broken shrine wall: head-high cover with a jagged top.
            case 'ruin-wall': {
                put('box', 0, 0.6, 0, 2 * L, 1.2, 2 * S, 0xa39a7c);
                put('box', -(L - 0.85), 1.7, 0, 1.7, 1.0, 2 * S - 0.1, 0xc4b998);
                put('box', 0.05, 1.55, 0, 1.6, 0.7, 2 * S - 0.1, 0xdcd2b0);
                put('box', L - 0.85, 1.62, 0, 1.6, 0.85, 2 * S - 0.1, 0xc4b998);
                put('box', 0.05, 0.7, S - 0.01, 0.9, 0.42, 0.08, 0x5ff2d0);
                [-2.0, -0.4, 1.3].forEach((u, k) => put('box', u, 1.2 - k * 0.1, S - 0.005, 0.1, 1.5 - k * 0.2, 0.05, 0x3f7a2c));
                break;
            }
            // Stepped shrine platform: the height option on each back wing.
            case 'ruin-plinth': {
                put('box', 0, 1.1, 0, 2 * L, 2.2, 2 * S, 0xa39a7c);
                put('box', 0, 2.4, 0, 2 * L - 0.3, 0.4, 2 * S - 0.3, 0xdcd2b0);
                put('box', 0, 1.6, 0, 2 * L + 0.04, 0.24, 2 * S + 0.04, 0x8a8166);
                for (const u of [-1.6, 0, 1.6]) for (const sv of [-1, 1]) put('box', u, 0.9, sv * (S - 0.01), 0.55, 0.55, 0.08, 0x5ff2d0);
                for (const su of [-1, 1]) for (const sv of [-1, 1]) put('cyl', su * (L - 0.2), 1.0, sv * (S - 0.2), 0.5, 2.0, 0.5, 0x6fae45);
                break;
            }
            // Step block up to the plinth.
            case 'ruin-step': {
                put('box', 0, 0.65, 0, 2 * L, 1.3, 2 * S, 0xc4b998);
                put('box', 0, 1.3, 0, 2 * L - 0.2, 0.06, 2 * S - 0.2, 0xdcd2b0);
                break;
            }
            // Shrine idol (round collider): full cover on the back wings, its
            // glowing eyes face the net.
            case 'idol': {
                put('box', 0, 0.4, 0, 2.7, 0.8, 2.7, 0xa39a7c);
                put('box', 0, 2.8, 0, 2.3, 4.0, 2.3, 0xc4b998);
                put('box', 0, 3.95, 1.1, 2.4, 0.35, 0.3, 0xdcd2b0);
                for (const su of [-0.5, 0.5]) put('box', su, 3.5, 1.16, 0.46, 0.3, 0.06, 0x5ff2d0);
                put('box', 0, 3.0, 1.2, 0.4, 0.8, 0.3, 0xdcd2b0);
                put('box', 0, 2.3, 1.16, 1.2, 0.25, 0.1, 0x3a372e);
                put('box', 0, 5.1, 0, 2.7, 0.6, 2.7, 0xdcd2b0);
                put('box', 0, 5.44, 0, 2.5, 0.08, 2.5, 0x6fae45);
                put('box', 0, 5.75, 0, 2.2, 0.5, 2.2, 0xc4b998);
                put('box', 0, 6.2, 0, 1.4, 0.4, 1.4, 0xdcd2b0);
                for (const su of [-1, 1]) for (const sv of [-1, 1]) put('cyl', su * 1.2, 2.5, sv * 1.2, 0.24, 5.0, 0.24, 0x5a4026);
                break;
            }
            case 'stall': {
                put('box', 0, 0.55, 0, 2 * L - 0.1, 1.1, 2 * S - 0.3, 0x8a5a34);
                put('box', 0, 1.14, 0, 2 * L, 0.08, 2 * S, 0x6e4426);
                put('box', 0, 0.6, S - 0.12, 2 * L - 0.4, 0.9, 0.06, pick([0xc8372d, 0xe0a02a, 0x2a7f8f, 0x7a2f6a]));
                put('box', 0, 0.38, S - 0.1, 2 * L - 0.3, 0.08, 0.07, 0xf2e2b8);
                for (const su of [-1, 1]) for (const sv of [-1, 1]) put('box', su * (L - 0.1), 1.1, sv * (S - 0.1), 0.14, 2.2, 0.14, 0x5c3a22);
                for (const sv of [-1, 1]) put('box', 0, 2.14, sv * (S - 0.1), 2 * L, 0.1, 0.1, 0x5c3a22);
                const spices = [0xe8b820, 0xc0391e, 0x8a5a2a, 0x7a2240, 0x6a8a2a];
                [-2.4, -0.8, 0.8, 2.4].forEach((u, k) => {
                    put('cyl', u, 1.36, 0.05, 1.25, 0.36, 1.25, 0xb88a4a);
                    put('cone', u, 1.87, 0.05, 1.1, 0.66, 1.1, spices[(index + k) % spices.length]);
                });
                break;
            }
            case 'crate-stack': {
                put('crate', 0, 0.675, 0, 2 * L - 0.1, 1.35, 2 * S - 0.1, pick([0xc09060, 0xa87c50]));
                put('box', 0, 1.36, 0, 2 * L, 0.08, 2 * S, 0x6b4a2a);
                for (const su of [-1, 1]) for (const sv of [-1, 1]) put('box', su * (L - 0.06), 0.68, sv * (S - 0.06), 0.12, 1.36, 0.12, 0x6b4a2a);
                put('box', 0, 0.68, S - 0.04, 2 * L - 0.3, 0.1, 0.06, 0x6b4a2a, { ry: 0 });
                break;
            }
            case 'cart': {
                put('box', 0, 1.0, 0, 2 * L - 0.4, 0.2, 2 * S - 0.3, 0x7a4f2c);
                for (const sv of [-1, 1]) put('box', 0, 1.26, sv * (S - 0.22), 2 * L - 0.4, 0.34, 0.08, 0x8f6036);
                for (const sv of [-1, 1]) put('cyl', -0.3, 0.7, sv * (S - 0.08), 1.4, 0.12, 1.4, 0x4a3020, { axis: 'v' });
                for (const sv of [-1, 1]) put('box', L - 0.35, 0.95, sv * 0.45, 0.7, 0.08, 0.08, 0x5c3a22);
                put('box', L - 0.55, 0.45, 0, 0.1, 0.9, 0.1, 0x5c3a22);
                [-1.1, 0, 1.0].forEach((u, k) => put('sphere', u, 1.45, 0, 1.0, 0.7, 1.5, k === 1 ? 0xcdb88a : 0xd8c49a));
                put('cyl', 1.6, 1.45, 0.35, 0.55, 0.7, 0.55, 0xb5653a);
                break;
            }
            case 'well': {
                put('cyl', 0, 0.5, 0, 2 * L, 1.0, 2 * L, 0xcdb48e);
                put('cyl', 0, 1.03, 0, 2 * L + 0.05, 0.12, 2 * L + 0.05, 0xb89c72);
                put('cyl', 0, 0.97, 0, 2 * L - 0.5, 0.02, 2 * L - 0.5, 0x2c5a6a);
                for (const su of [-1, 1]) put('box', su * (L - 0.3), 1.05, 0, 0.16, 2.1, 0.16, 0x6b4a2a);
                put('box', 0, 2.1, 0, 2 * L - 0.4, 0.14, 0.14, 0x6b4a2a);
                put('box', 0, 1.85, 0, 0.03, 0.4, 0.03, 0xc8b48a);
                put('cyl', 0, 1.5, 0, 0.45, 0.45, 0.45, 0x6b4a2a);
                break;
            }
            case 'container':
            case 'container-stack': {
                const tiers = style === 'container' ? 1 : 2;
                const steel = [0xb33a2a, 0x2b5d8a, 0x3f7a4a, 0xd9772b, 0x8a8f96, 0x6a3a6a];
                for (let t = 0; t < tiers; t++) {
                    const y0 = t * 2.6;
                    put('rib', 0, y0 + 1.3, 0, 2 * L - 0.02, 2.58, 2 * S - 0.02, pick(steel, t * 3));
                    put('box', L - 0.03, y0 + 1.3, 0, 0.05, 2.46, 2 * S - 0.12, 0x2f343b);
                    for (const sv of [-0.7, -0.25, 0.25, 0.7]) put('box', L - 0.005, y0 + 1.3, sv * S, 0.04, 2.3, 0.05, 0x9aa0a8);
                    for (const su of [-1, 1]) for (const sv of [-1, 1]) for (const cy of [0.09, 2.51]) {
                        put('box', su * (L - 0.09), y0 + cy, sv * (S - 0.09), 0.18, 0.18, 0.18, 0x24272c);
                    }
                }
                break;
            }
            case 'jersey': {
                put('box', 0, 0.175, 0, 2 * L, 0.35, 2 * S, 0xa9a49a);
                put('box', 0, 0.725, 0, 2 * L, 0.75, 2 * S * 0.55, 0xb5b0a6);
                put('hazard', 0, 0.95, 0, 2 * L + 0.01, 0.16, 2 * S * 0.56, 0xffffff);
                break;
            }
            case 'pallet': {
                put('box', 0, 0.075, 0, 2 * L, 0.15, 2 * S, 0x7a5a3a);
                put('box', 0, 0.72, 0, 2 * L - 0.2, 1.14, 2 * S - 0.2, pick([0xd8dde2, 0xc9d2d8]));
                put('box', 0, 0.72, 0, 2 * L - 0.18, 1.16, 0.12, 0x2a5a9a);
                put('box', 0, 0.72, 0, 0.12, 1.16, 2 * S - 0.18, 0x2a5a9a);
                break;
            }
            case 'bunker': {
                put('panel', 0, 1.225, 0, 2 * L, 2.45, 2 * S, 0x9aa0a6);
                put('box', 0, 2.525, 0, 2 * L, 0.15, 2 * S, 0x7d838a);
                put('box', 0, 2.65, 0, 2 * L - 0.12, 0.1, 2 * S - 0.12, 0xf4f8fc);
                put('box', 0, 1.8, S - 0.01, 2 * L - 1.4, 0.2, 0.04, 0x15181d);
                put('hazard', 0, 0.3, 0, 2 * L + 0.01, 0.24, 2 * S + 0.01, 0xffffff);
                put('box', 0, 0.95, -(S - 0.01), 1.0, 1.7, 0.05, 0xff6a2a);
                break;
            }
            case 'field-crate': {
                put('box', 0, 0.6, 0, 2 * L - 0.1, 1.2, 2 * S - 0.1, pick([0xf2c230, 0x5a6470]));
                put('box', 0, 0.6, 0, 2 * L - 0.08, 0.16, 2 * S - 0.08, 0xf4f8fc);
                put('box', 0, 1.25, 0, 2 * L, 0.1, 2 * S, 0x2a2f36);
                for (const su of [-0.6, 0.6]) put('box', su, 1.0, S - 0.03, 0.25, 0.18, 0.08, 0xd8dde2);
                break;
            }
            case 'berm': {
                put('sphere', 0, 0, 0, 2 * L, 2.0, 2 * S, 0xf2f6fa);
                for (let k = 0; k < 5; k++) put('sphere', -L + 0.9 + k * ((2 * L - 1.8) / 4), 1.03, 0, 1.3, 0.34, 0.7, 0x9a8a62);
                break;
            }
            case 'mast': {
                put('box', 0, 0.3, 0, 1.6, 0.6, 1.6, 0x9aa0a6);
                for (let k = 0; k < 6; k++) put('cyl', 0, 0.6 + k * 1.05 + 0.525, 0, 0.5, 1.05, 0.5, k % 2 ? 0xf0f0f0 : 0xe0402a);
                for (const y of [5.4, 6.3]) put('box', 0, y, 0, 1.5, 0.08, 0.08, 0xd8dde2);
                put('sphere', 0.45, 4.4, 0, 0.2, 0.7, 0.7, 0xe8ecf0);
                put('glow', 0, 6.86, 0, 0.26, 0.26, 0.26, 0xff3020);
                break;
            }
            case 'stone-lantern': {
                put('cyl', 0, 0.15, 0, 2 * L - 0.2, 0.3, 2 * L - 0.2, 0xa8a498);
                put('cyl', 0, 0.425, 0, 1.3, 0.25, 1.3, 0x9c988c);
                put('cyl', 0, 1.0, 0, 0.5, 0.9, 0.5, 0xa8a498);
                put('box', 0, 1.54, 0, 1.3, 0.18, 1.3, 0x9c988c);
                put('box', 0, 1.88, 0, 0.9, 0.5, 0.9, 0xa8a498);
                put('glow', 0, 1.9, 0, 0.92, 0.26, 0.5, 0xffc070);
                put('glow', 0, 1.9, 0, 0.5, 0.26, 0.92, 0xffc070);
                put('cone4', 0, 2.34, 0, 2 * L, 0.46, 2 * L, 0x8f8b80, { ry: Math.PI / 4 });
                put('sphere', 0, 2.52, 0, 0.18, 0.18, 0.18, 0x8f8b80);
                break;
            }
            case 'rockery': {
                put('box', 0, 0.175, 0, 2 * L, 0.35, 2 * S, 0x8c8a80);
                put('box', 0, 0.37, 0, 2 * L - 0.3, 0.05, 2 * S - 0.3, 0xd8d2c0);
                put('rock', -0.9, 0.9, 0, 1.3, 1.6, 1.1, 0x7f8a86, { ry: index * 0.7 });
                put('rock', 0.6, 0.76, 0.2, 1.1, 0.9, 1.0, 0x8e8a80, { ry: index * 1.3 });
                put('rock', 1.45, 0.62, -0.3, 0.7, 0.6, 0.7, 0x747c78);
                put('sphere', -0.2, 0.45, -0.6, 0.6, 0.3, 0.5, 0x4f7a3a);
                break;
            }
            case 'planter': {
                put('box', 0, 0.3, 0, 2 * L, 0.6, 2 * S, 0xe8e2d6);
                put('box', 0, 0.63, 0, 2 * L, 0.06, 2 * S, 0x5a5e60);
                put('box', 0, 0.97, 0, 2 * L - 0.2, 0.62, 2 * S - 0.2, 0x3e6a34);
                for (let k = 0; k < 4; k++) put('sphere', -L + 0.8 + k * ((2 * L - 1.6) / 3), 1.18, 0.1, 0.24, 0.22, 0.24, pick([0xf29ab8, 0xffffff], k));
                break;
            }
            case 'censer': {
                for (const su of [-1, 1]) for (const sv of [-1, 1]) put('cyl', su * 0.8, 0.25, sv * 0.8, 0.22, 0.5, 0.22, 0x5a4a30);
                put('box', 0, 0.95, 0, 2 * L - 0.3, 0.9, 2 * S - 0.3, 0x7a6440);
                put('box', 0, 1.15, 0, 2 * L - 0.28, 0.18, 2 * S - 0.28, 0x4f8a78);
                put('box', 0, 1.44, 0, 2 * L - 0.1, 0.08, 2 * S - 0.1, 0x6a5634);
                for (const su of [-1, 1]) put('box', su * 0.9, 1.45, 0, 0.12, 0.3, 0.6, 0x6a5634);
                put('glow', 0, 1.41, 0, 1.8, 0.02, 1.8, 0xff8a3a);
                break;
            }
            case 'ice-pillar':
            case 'ice-arch':
            case 'ice-lintel':
            case 'ice-terrace':
            case 'ice-step':
            case 'ice-block':
                putIcePropParts(style, put, L, S, entry);
                break;
            default:
                break;
        }
    }

    buildTempleProps() {
        // 4 symmetric pillars at quadrant centers + collision
        const colMat = this.renderer.createToonMaterial(0xbaa88a);
        const capMat = this.renderer.createToonMaterial(0xd4c4a0);
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const positions = [
            [-halfW * 0.4, -halfL * 0.4],
            [halfW * 0.4, -halfL * 0.4],
            [-halfW * 0.4, halfL * 0.4],
            [halfW * 0.4, halfL * 0.4]
        ];
        positions.forEach(([x, z]) => {
            const h = this.wallHeight * 0.7;
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, h, 10), colMat);
            col.position.set(x, h / 2, z);
            col.castShadow = true;
            this.add(col);
            this._addSolidColumn(col, x, z, 0.9, h + 0.5, false);
            const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.7, 0.5, 10), capMat);
            cap.position.set(x, h + 0.25, z);
            this.add(cap);
        });
    }

    buildLavaProps() {
        // Glowing lava floor + embers. Kept very faint: at 0.15-0.45 this full-court
        // orange wash turned the blue team half purple.
        const glowMat = new THREE.MeshBasicMaterial({
            color: 0xff4400, transparent: true, opacity: 0.035
        });
        const glow = new THREE.Mesh(
            new THREE.PlaneGeometry(this.courtWidth, this.courtLength),
            glowMat
        );
        glow.rotation.x = -Math.PI / 2;
        glow.position.y = 0.05;
        this.add(glow);
        this._lavaGlow = glow;
        // Ember particles
        const emberMat = new THREE.PointsMaterial({
            color: 0xff6600, size: 0.3, transparent: true, opacity: 0.7
        });
        const pos = [];
        for (let i = 0; i < 100; i++) {
            pos.push(
                (Math.random() - 0.5) * this.courtWidth,
                Math.random() * 6 + 1,
                (Math.random() - 0.5) * this.courtLength
            );
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        this._embers = new THREE.Points(geo, emberMat);
        this.add(this._embers);
        // Stone bridges across the lava + collision
        const bridgeMat = this.renderer.createToonMaterial(0x666666);
        for (let s = -1; s <= 1; s += 2) {
            const bridge = new THREE.Mesh(
                new THREE.BoxGeometry(2, 0.3, this.courtLength * 0.6),
                bridgeMat
            );
            // Raised so players walk underneath (head 1.9 m) and double-jump
            // onto it; the whole span is a floating slab the ball bounces off.
            bridge.position.set(s * 12, 2.15, 0);
            this.add(bridge);
            this._addSolidBox(bridge, s * 12, 0, 1, this.courtLength * 0.3, 2.3, true, 2);
        }
    }

    // Crystal Cave cover (GAMEPLAY_LAYOUTS.crystal): crystal clusters and
    // stepped terraces as a few instanced part families. Every part stays
    // inside its collider footprint and at or under its top, so what you see
    // is exactly what blocks players, bots and the ball.
    buildCrystalProps() {
        const layout = getGameplayLayout(this.mapId, this.config);
        if (!layout) return;
        const parts = new Map();
        const put = (key, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) => {
            let list = parts.get(key);
            if (!list) parts.set(key, list = []);
            list.push({ x, y, z, sx, sy, sz, color, rx, ry, rz });
        };
        const lit = [0xc9b3ff, 0xa8f0d8, 0xa9dcff, 0xffc4dc];
        const glow = [0xeadcff, 0xc8fff0, 0xd4f2ff, 0xffe2f0];
        // Hex crystal: prism body + pointed tip along the same (tilted) axis.
        const crystal = (x, y0, z, width, height, color, lightUp, rx = 0, rz = 0, ry = 0) => {
            const body = height * 0.78;
            const tip = height - body;
            const axis = (d) => [-d * Math.sin(rz), d * Math.cos(rz) * Math.cos(rx), d * Math.cos(rz) * Math.sin(rx)];
            const [bx, by, bz] = axis(body / 2);
            const [tx, ty, tz] = axis(body + tip / 2);
            put(lightUp ? 'glowPrism' : 'prism', x + bx, y0 + by, z + bz, width, body, width, color, rx, ry, rz);
            put(lightUp ? 'glowTip' : 'tip', x + tx, y0 + ty, z + tz, width, tip, width, color, rx, ry, rz);
        };
        layout.crystals.forEach((c, index) => {
            const { x, z, radius: r, height: h } = c;
            const first = this.collidables.length;
            if (c.lowCover) this._addLowCoverColliders(null, x, z, r, h);
            else this._addColumnColliders(null, x, z, r, h);
            this._markSolidColumn(first, x, z, r, h);
            // Facing is mirrored with the layout so both teams see the same prop.
            const spin = Math.atan2(z, x);
            const geode = c.style === 'geode';
            if (geode) {
                // Geode half: lilac rock shell with a glowing crystal crown.
                put('rock', x, 1.6, z, 1.9 * r, 3.2, 1.9 * r, 0x7a6cb4, 0, spin);
                crystal(x, 0.4, z, 1.1 * r, h - 0.4, 0xb89cff, false, 0, 0, spin);
            } else {
                put('rock', x, 0.2 * r, z, 1.9 * r, 0.6 * r, 1.9 * r, 0x9488c8, 0, spin);
                crystal(x, 0, z, 1.4 * r, h, lit[index % 4], false, 0, 0, spin);
            }
            const count = geode ? 6 : 3;
            for (let k = 0; k < count; k++) {
                const a = spin + (k / count) * Math.PI * 2 + 0.5;
                const tilt = geode ? 0.14 : 0.1;
                const sh = h * (geode ? 0.52 + 0.08 * (k % 3) : 0.5 + 0.08 * k);
                const w = (geode ? 0.5 : 0.62) * r;
                const d = (geode ? 0.5 : 0.48) * r;
                crystal(x + Math.cos(a) * d, geode ? 1 : 0, z + Math.sin(a) * d, w, sh,
                    k % 2 ? lit[(index + k) % 4] : glow[(index + k) % 4], k % 2 === 0,
                    tilt * Math.sin(a), -tilt * Math.cos(a));
            }
        });
        for (const t of layout.terraces) {
            const { x, z, halfWidth: hw, halfDepth: hd, height: h } = t;
            this._addSolidBox(null, x, z, hw, hd, h);
            const face = -Math.sign(z);
            put('box', x, (h - 0.12) / 2, z, 2 * hw - 0.08, h - 0.12, 2 * hd - 0.08, 0x9d93c8);
            put('box', x, h - 0.06, z, 2 * hw, 0.12, 2 * hd, 0xe4ddff);
            // Glowing crystal lip + veins on the net-facing side read from mid-court.
            put('glowPrism', x, h - 0.2, z + face * (hd - 0.08), 0.16, 2 * hw - 0.1, 0.16, 0xc8fff0, 0, 0, Math.PI / 2);
            for (let u = -hw + 0.8; u <= hw - 0.8; u += 1.6) {
                put('glowPrism', x + u, h * 0.42, z + face * (hd - 0.1), 0.2, h * 0.7, 0.2, glow[Math.abs(Math.round(u)) % 4]);
            }
        }
        const families = {
            prism: () => [new THREE.CylinderGeometry(0.5, 0.5, 1, 6), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a2046, flatShading: true })],
            tip: () => [new THREE.ConeGeometry(0.5, 1, 6), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a2046, flatShading: true })],
            glowPrism: () => [new THREE.CylinderGeometry(0.5, 0.5, 1, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })],
            glowTip: () => [new THREE.ConeGeometry(0.5, 1, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })],
            rock: () => [new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x1e1838, flatShading: true })],
            box: () => [new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a2046 })]
        };
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        for (const [key, list] of parts) {
            const [geometry, material] = families[key]();
            const mesh = new THREE.InstancedMesh(geometry, material, list.length);
            list.forEach((part, i) => {
                dummy.position.set(part.x, part.y, part.z);
                dummy.rotation.set(part.rx, part.ry, part.rz);
                dummy.scale.set(part.sx, part.sy, part.sz);
                dummy.updateMatrix();
                mesh.setMatrixAt(i, dummy.matrix);
                mesh.setColorAt(i, color.set(part.color));
            });
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.castShadow = key === 'prism' || key === 'rock' || key === 'box';
            mesh.receiveShadow = true;
            mesh.name = `crystal-parts-${key}`;
            this.add(mesh);
        }
    }

    buildMechaProps() {
        // Giant mecha statues and industrial elements + collision
        const metalMat = this.renderer.createToonMaterial(0x556677);
        const accentMat = this.renderer.createToonMaterial(0x88aacc);
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        [-1, 1].forEach(sx => {
            [-1, 1].forEach(sz => {
                // Mecha leg
                const leg = new THREE.Mesh(
                    new THREE.BoxGeometry(2, 8, 2),
                    metalMat
                );
                leg.position.set(sx * (halfW - 10), 4, sz * (halfL - 10));
                this.add(leg);
                this._addSolidBox(leg, sx * (halfW - 10), sz * (halfL - 10), 1, 1, 8);
                // Mecha foot: a standable step at the statue's base
                const foot = new THREE.Mesh(
                    new THREE.BoxGeometry(3, 1.5, 4),
                    accentMat
                );
                foot.position.set(sx * (halfW - 10), 0.75, sz * (halfL - 10));
                this.add(foot);
                this._addSolidBox(foot, sx * (halfW - 10), sz * (halfL - 10), 1.5, 2, 1.5);
            });
        });
        // Conveyor belts
        const beltMat = this.renderer.createToonMaterial(0x334455);
        for (let i = 0; i < 4; i++) {
            const belt = new THREE.Mesh(
                new THREE.BoxGeometry(6, 0.2, 3),
                beltMat
            );
            belt.position.set(
                (Math.random() - 0.5) * this.courtWidth * 0.6,
                0.1,
                (Math.random() - 0.5) * this.courtLength * 0.6
            );
            this.add(belt);
        }
        // Overhead crane
        const craneMat = this.renderer.createToonMaterial(0x445566);
        const beam = new THREE.Mesh(
            new THREE.BoxGeometry(4, 0.5, this.courtLength - 10),
            craneMat
        );
        beam.position.set(0, this.ceilingHeight - 3, 0);
        this.add(beam);
    }

    // Neon city vibe — glowing grid billboards around the court.
    buildNeon() {
        const colors = [0xff3d81, 0x2de2e6, 0xf5d300, 0xa855f7];
        const halfW = this.courtWidth / 2 + 6;
        const halfL = this.courtLength / 2 + 6;
        const c = this.config;
        // Translucent colored buildings (existing)
        for (let i = 0; i < 26; i++) {
            const h = 8 + Math.random() * 28;
            const geo = new THREE.BoxGeometry(3 + Math.random() * 4, h, 3 + Math.random() * 4);
            const mat = new THREE.MeshBasicMaterial({
                color: colors[i % colors.length], transparent: true, opacity: 0.35
            });
            const b = new THREE.Mesh(geo, mat);
            const edge = Math.random() > 0.5;
            const x = edge ? (Math.random() > 0.5 ? -1 : 1) * (halfW + Math.random() * 30)
                           : (Math.random() - 0.5) * this.courtWidth * 2;
            const z = edge ? (Math.random() - 0.5) * this.courtLength * 2
                           : (Math.random() > 0.5 ? -1 : 1) * (halfL + Math.random() * 30);
            b.position.set(x, h / 2, z);
            this.add(b);
        }
        // Dark building silhouettes with neon edge glow — city skyline feel
        const darkBuildings = [
            { x: -halfW - 12, z: -halfL - 8, w: 5, h: 45, d: 5 },
            { x: -halfW - 18, z: -halfL + 2, w: 4, h: 38, d: 4 },
            { x: -halfW - 8, z: halfL + 10, w: 6, h: 52, d: 5 },
            { x: -halfW - 22, z: halfL + 4, w: 3, h: 30, d: 4 },
            { x: halfW + 14, z: -halfL - 6, w: 5, h: 48, d: 5 },
            { x: halfW + 10, z: -halfL - 14, w: 4, h: 35, d: 4 },
            { x: halfW + 20, z: halfL + 8, w: 6, h: 55, d: 5 },
            { x: halfW + 8, z: halfL + 16, w: 4, h: 40, d: 4 },
            { x: -halfW - 6, z: 0, w: 4, h: 42, d: 4 },
            { x: halfW + 6, z: 0, w: 4, h: 36, d: 4 },
        ];
        darkBuildings.forEach(b => {
            const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
            const mat = new THREE.MeshBasicMaterial({ color: 0x1a1a2e });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(b.x, b.h / 2, b.z);
            this.add(mesh);
            // Thin glowing edge lines on each building
            const edgeColor = colors[Math.floor(Math.random() * colors.length)];
            const edgeMat = new THREE.MeshBasicMaterial({
                color: edgeColor, transparent: true, opacity: 0.5, wireframe: true
            });
            const edge = new THREE.Mesh(geo.clone(), edgeMat);
            edge.position.copy(mesh.position);
            this.add(edge);
        });
        // Star field above too
        this.buildStars();
    }

    _buildFloorTexture(color) {
        const canvas = document.createElement('canvas');
        canvas.width = 256; canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 256; i += 32) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
        }
        const imgData = ctx.getImageData(0, 0, 256, 256);
        for (let i = 0; i < imgData.data.length; i += 4) {
            const noise = (Math.random() - 0.5) * 12;
            imgData.data[i] += noise;
            imgData.data[i+1] += noise;
            imgData.data[i+2] += noise;
        }
        ctx.putImageData(imgData, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(8, 8);
        tex.userData.arenaOwned = true;
        return tex;
    }

    buildFloor() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const c = this.config;
        const floorMaterial = c.floorMaterial || {};
        const floorRoughness = Number.isFinite(floorMaterial.roughness) ? floorMaterial.roughness : 0.7;
        const floorMetalness = Number.isFinite(floorMaterial.metalness) ? floorMaterial.metalness : 0.1;
        const authoredEmissive = Number.isFinite(floorMaterial.emissiveIntensity) ? floorMaterial.emissiveIntensity : 0.05;
        // Shared team palette (js/team-colors.js): scale the albedo down and add
        // the team colour back as emissive so tinted map lighting keeps red red
        // and blue blue. Custom maps keep their authored look.
        const teamCourt = c.teamPalette ? teamCourtMaterial(c) : null;
        const floorEmissive = teamCourt ? Math.max(authoredEmissive, teamCourt.emissive) : authoredEmissive;
        const floorAlbedo = teamCourt ? teamCourt.albedo : 1;

        // Red half
        const rGeo = new THREE.PlaneGeometry(this.courtWidth, halfL);
        const rTex = this._buildFloorTexture(c.floorRed);
        const rMat = new THREE.MeshStandardMaterial({
            map: rTex, roughness: floorRoughness, metalness: floorMetalness,
            color: new THREE.Color(floorAlbedo, floorAlbedo, floorAlbedo),
            emissive: new THREE.Color(c.floorRed), emissiveIntensity: floorEmissive
        });
        const rFloor = new THREE.Mesh(rGeo, rMat);
        rFloor.rotation.x = -Math.PI / 2;
        rFloor.position.set(0, 0, -halfL / 2);
        rFloor.receiveShadow = true;
        this.add(rFloor);

        // Blue half
        const bGeo = new THREE.PlaneGeometry(this.courtWidth, halfL);
        const bTex = this._buildFloorTexture(c.floorBlue);
        const bMat = new THREE.MeshStandardMaterial({
            map: bTex, roughness: floorRoughness, metalness: floorMetalness,
            color: new THREE.Color(floorAlbedo, floorAlbedo, floorAlbedo),
            emissive: new THREE.Color(c.floorBlue), emissiveIntensity: floorEmissive
        });
        const bFloor = new THREE.Mesh(bGeo, bMat);
        bFloor.rotation.x = -Math.PI / 2;
        bFloor.position.set(0, 0, halfL / 2);
        bFloor.receiveShadow = true;
        this.add(bFloor);

        // Lines
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

        // Center
        const cl = new THREE.Mesh(new THREE.PlaneGeometry(this.courtWidth, 0.2), lineMat);
        cl.rotation.x = -Math.PI / 2;
        cl.position.y = 0.01;
        this.add(cl);

        // Center circle
        const circGeo = new THREE.RingGeometry(3, 3.2, 32);
        const circ = new THREE.Mesh(circGeo, lineMat);
        circ.rotation.x = -Math.PI / 2;
        circ.position.y = 0.01;
        this.add(circ);

        // Borders
        [-halfW, halfW].forEach(x => {
            const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, this.courtLength), lineMat);
            l.rotation.x = -Math.PI / 2;
            l.position.set(x, 0.01, 0);
            this.add(l);
        });
        [-halfL, halfL].forEach(z => {
            const l = new THREE.Mesh(new THREE.PlaneGeometry(this.courtWidth, 0.12), lineMat);
            l.rotation.x = -Math.PI / 2;
            l.position.set(0, 0.01, z);
            this.add(l);
        });

        // ponytail: court glow strips — team-colored neon lines at zone boundaries
        const glowRed = new THREE.Mesh(
            new THREE.PlaneGeometry(this.courtWidth, 4),
            new THREE.MeshBasicMaterial({ color: c.floorRed, transparent: true, opacity: 0.12, side: THREE.DoubleSide })
        );
        glowRed.rotation.x = -Math.PI / 2;
        glowRed.position.set(0, 0.015, -halfL / 2);
        this.add(glowRed);
        const glowBlue = new THREE.Mesh(
            new THREE.PlaneGeometry(this.courtWidth, 4),
            new THREE.MeshBasicMaterial({ color: c.floorBlue, transparent: true, opacity: 0.12, side: THREE.DoubleSide })
        );
        glowBlue.rotation.x = -Math.PI / 2;
        glowBlue.position.set(0, 0.015, halfL / 2);
        this.add(glowBlue);
        // Center line glow — bright white
        const centerGlow = new THREE.Mesh(
            new THREE.PlaneGeometry(this.courtWidth, 1.5),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.15, side: THREE.DoubleSide })
        );
        centerGlow.rotation.x = -Math.PI / 2;
        centerGlow.position.set(0, 0.015, 0);
        this.add(centerGlow);
    }

    _createTexturedToonMaterial(archetype, color) {
        const tex = getTexture(archetype, {
            color, surface: 'wall', quality: this.renderer?._quality || 'medium',
            repeatX: 2, repeatY: 2
        });
        return this.renderer.createToonMaterial(color, tex);
    }
    _createTexturedLambertMaterial(archetype, color) {
        const tex = getTexture(archetype, {
            color, surface: 'prop', quality: this.renderer?._quality || 'medium',
            repeatX: 1, repeatY: 1
        });
        return new THREE.MeshLambertMaterial({ color, map: tex });
    }


    buildWalls() {
        return; // ponytail: no visual walls, keep bounds for collision

        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const c = this.config;

        // Open sides (beach_open, minecraft) — corner posts only, no full walls
        if (c.openSides || c.noSides) {
            const postMat = this._createTexturedToonMaterial('plank', c.wallColor);
            const postGeo = new THREE.BoxGeometry(0.8, 1.5, 0.8);
            // 4 corner posts
            [[-halfW, -halfL], [-halfW, halfL], [halfW, -halfL], [halfW, halfL]].forEach(([x, z]) => {
                const p = new THREE.Mesh(postGeo, postMat);
                p.position.set(x, 0.75, z);
                this.add(p);
            });
            return;
        }

        if (c.hasGlass) {
            // Transparent glass walls on sides
            const glassMat = new THREE.MeshPhysicalMaterial({
                color: 0xaaccee,
                transparent: true,
                opacity: 0.15,
                roughness: 0.1,
                side: THREE.DoubleSide
            });

            // Side walls — glass
            const sideGeo = new THREE.PlaneGeometry(this.courtLength + 1, this.wallHeight);
            [-halfW, halfW].forEach(x => {
                const wall = new THREE.Mesh(sideGeo, glassMat);
                wall.position.set(x, this.wallHeight / 2, 0);
                wall.rotation.y = Math.PI / 2;
                this.add(wall);
            });

            // Glass frame pillars
            const pillarGeo = new THREE.BoxGeometry(0.3, this.wallHeight, 0.3);
            const pillarMat = this._createTexturedToonMaterial('panel', c.wallColor);
            for (let z = -halfL; z <= halfL; z += 8) {
                [-halfW, halfW].forEach(x => {
                    const p = new THREE.Mesh(pillarGeo, pillarMat);
                    p.position.set(x, this.wallHeight / 2, z);
                    this.add(p);
                });
            }
        } else {
            // Solid walls
            const wallMat = this._createTexturedToonMaterial('panel', c.wallColor);
            const sideGeo = new THREE.BoxGeometry(0.6, this.wallHeight, this.courtLength + 1);
            [-halfW - 0.3, halfW + 0.3].forEach(x => {
                const w = new THREE.Mesh(sideGeo, wallMat);
                w.position.set(x, this.wallHeight / 2, 0);
                w.castShadow = true;
                this.add(w);
            });
        }

        // Back walls always solid
        const backMat = this._createTexturedToonMaterial('stone', c.wallColor);
        const backGeo = new THREE.BoxGeometry(this.courtWidth + 1, this.wallHeight, 0.6);
        [-halfL - 0.3, halfL + 0.3].forEach(z => {
            const w = new THREE.Mesh(backGeo, backMat);
            w.position.set(0, this.wallHeight / 2, z);
            w.castShadow = true;
            this.add(w);
        });

        // Team banners
        const banGeo = new THREE.PlaneGeometry(10, 4);
        const rBan = new THREE.Mesh(banGeo, new THREE.MeshBasicMaterial({
            color: 0xee4444, side: THREE.DoubleSide, transparent: true, opacity: 0.8
        }));
        rBan.position.set(0, this.wallHeight - 4, -halfL + 0.05);
        this.add(rBan);

        const bBan = new THREE.Mesh(banGeo, new THREE.MeshBasicMaterial({
            color: 0x4466ee, side: THREE.DoubleSide, transparent: true, opacity: 0.8
        }));
        bBan.position.set(0, this.wallHeight - 4, halfL - 0.05);
        bBan.rotation.y = Math.PI;
        this.add(bBan);
    }

    buildNet() {
        const halfW = this.courtWidth / 2;
        const netH = Number(this.config.gameplay?.netHeight) || 4.5;
        const netBottom = this.config.isBeachOpen ? 0.35 : 1;

        // Posts
        const postHeight = netH + 1;
        const postGeo = new THREE.CylinderGeometry(0.12, 0.15, postHeight, 8);
        const postMat = this.renderer.createToonMaterial(this.config.isBeachOpen ? 0x173d5e : 0xdddddd);
        [-halfW + 1, halfW - 1].forEach(x => {
            const p = new THREE.Mesh(postGeo, postMat);
            p.position.set(x, postHeight / 2, 0);
            p.castShadow = true;
            this.add(p);
            const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), postMat);
            cap.position.set(x, postHeight, 0);
            this.add(cap);
        });

        // Top bar
        const bar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.05, this.courtWidth - 2, 8),
            postMat
        );
        bar.rotation.z = Math.PI / 2;
        bar.position.set(0, netH, 0);
        this.add(bar);

        // Net
        const netMat = new THREE.MeshBasicMaterial({
            color: this.config.isBeachOpen ? 0x184968 : 0xffffff,
            transparent: true, opacity: this.config.isBeachOpen ? 0.34 : 0.2,
            side: THREE.DoubleSide, wireframe: true
        });
        const net = new THREE.Mesh(
            new THREE.PlaneGeometry(this.courtWidth - 2, netH - netBottom),
            netMat
        );
        net.position.set(0, (netH + netBottom) / 2, 0);
        this.add(net);
    }

    buildCeiling() {
        return; // ponytail: no visual ceiling, keep ceilingHeight for bounds

        // Beams
        const beamMat = this._createTexturedToonMaterial('panel', this.config.wallColor);
        const beamGeo = new THREE.BoxGeometry(this.courtWidth + 2, 0.35, 0.35);
        for (let z = -this.courtLength / 2; z <= this.courtLength / 2; z += 7) {
            const b = new THREE.Mesh(beamGeo, beamMat);
            b.position.set(0, this.ceilingHeight, z);
            this.add(b);
        }

        // Spawn marker
        const mGeo = new THREE.RingGeometry(1.0, 1.5, 24);
        const mMat = new THREE.MeshBasicMaterial({
            color: 0xffaa33, side: THREE.DoubleSide, transparent: true, opacity: 0.5
        });
        const marker = new THREE.Mesh(mGeo, mMat);
        marker.rotation.x = -Math.PI / 2;
        marker.position.set(0, this.ceilingHeight - 0.1, 0);
        this.add(marker);

        // Spawn glow — removed (visual artifact)
        this.spawnGlow = null;

        // Lights
        const lgGeo = new THREE.BoxGeometry(2.5, 0.15, 0.5);
        const lgMat = new THREE.MeshBasicMaterial({ color: 0xfffedd });
        for (let x = -this.courtWidth / 2 + 10; x <= this.courtWidth / 2 - 10; x += 12) {
            for (let z = -this.courtLength / 2 + 6; z <= this.courtLength / 2 - 6; z += 10) {
                const l = new THREE.Mesh(lgGeo, lgMat);
                l.position.set(x, this.ceilingHeight - 0.5, z);
                this.add(l);
            }
        }
    }

    buildOcean() {
        // Ocean plane around arena
        const oceanGeo = new THREE.PlaneGeometry(500, 500);
        const oceanMat = new THREE.MeshBasicMaterial({
            color: 0x2288aa,
            transparent: true,
            opacity: 0.7,
            side: THREE.DoubleSide
        });
        this.ocean = new THREE.Mesh(oceanGeo, oceanMat);
        this.ocean.rotation.x = -Math.PI / 2;
        this.ocean.position.y = -0.5;
        this.add(this.ocean);

        // Waves (animated in update)
        const wave1Geo = new THREE.TorusGeometry(80, 0.3, 4, 60);
        const waveMat = new THREE.MeshBasicMaterial({
            color: 0x44bbdd, transparent: true, opacity: 0.3
        });
        this.wave1 = new THREE.Mesh(wave1Geo, waveMat);
        this.wave1.rotation.x = -Math.PI / 2;
        this.wave1.position.y = -0.3;
        this.add(this.wave1);

        // Palm trees (simple)
        this.buildPalmTree(-35, -25);
        this.buildPalmTree(35, -25);
        this.buildPalmTree(-35, 25);
        this.buildPalmTree(35, 25);
    }

    buildPalmTree(x, z) {
        // Trunk
        const trunkGeo = new THREE.CylinderGeometry(0.3, 0.5, 8, 6);
        const trunkMat = this.renderer.createToonMaterial(0x8B6914);
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.set(x, 4, z);
        trunk.rotation.z = (Math.random() - 0.5) * 0.15;
        this.add(trunk);
        this._addSolidColumn(trunk, x, z, 0.45, 8, false);

        // Leaves
        for (let i = 0; i < 5; i++) {
            const leafGeo = new THREE.PlaneGeometry(4, 1.2);
            const leafMat = this.renderer.createToonMaterial(0x33aa33);
            leafMat.side = THREE.DoubleSide;
            const leaf = new THREE.Mesh(leafGeo, leafMat);
            const angle = (i / 5) * Math.PI * 2;
            leaf.position.set(
                x + Math.cos(angle) * 1.5,
                8.5,
                z + Math.sin(angle) * 1.5
            );
            leaf.rotation.x = -0.4;
            leaf.rotation.y = angle;
            this.add(leaf);
        }
    }

    buildStars() {
        // Star particles for space map
        const starGeo = new THREE.BufferGeometry();
        const positions = [];
        for (let i = 0; i < 500; i++) {
            positions.push(
                (Math.random() - 0.5) * 300,
                Math.random() * 150,
                (Math.random() - 0.5) * 300
            );
        }
        starGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        const starMat = new THREE.PointsMaterial({
            color: 0xffffff, size: 0.5, transparent: true, opacity: 0.8
        });
        this.stars = new THREE.Points(starGeo, starMat);
        this.add(this.stars);
    }

    buildProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const c = this.config;
        const id = this.mapId;
        const red = c.floorRed;
        const blue = c.floorBlue;

        // --- 1. Team banners/flags on the wall perimeter ---
        // Red side = -Z end, Blue side = +Z end (matches buildFloor halves).
        const banH = Math.min(6, this.wallHeight * 0.5);
        const banW = 3;
        const banGeo = new THREE.PlaneGeometry(banW, banH);
        const banMatRed = new THREE.MeshBasicMaterial({ color: red, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
        const banMatBlue = new THREE.MeshBasicMaterial({ color: blue, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
        const banY = this.wallHeight - banH / 2 - 1;
        // Back walls: red back at -halfL, blue back at +halfL
        [[0, -halfL, banMatRed, 0], [0, halfL, banMatBlue, Math.PI]].forEach(([x, z, mat, rot]) => {
            const b = new THREE.Mesh(banGeo, mat);
            b.position.set(x, banY, z);
            b.rotation.y = rot;
            this.add(b);
        });
        // Side walls: 2 flags each, colored by which half they sit on (red half / blue half)
        [-halfW, halfW].forEach(x => {
            [[-halfL / 2, banMatRed], [halfL / 2, banMatBlue]].forEach(([z, mat]) => {
                const f = new THREE.Mesh(banGeo, mat);
                f.position.set(x, banY, z);
                f.rotation.y = Math.PI / 2;
                this.add(f);
            });
        });

        // --- 2. Floor markings: team zone rings + subtle center accent ---
        const zoneMatRed = new THREE.MeshBasicMaterial({ color: red, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
        const zoneMatBlue = new THREE.MeshBasicMaterial({ color: blue, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
        const zoneGeo = new THREE.RingGeometry(4, 4.4, 32);
        [[0, -halfL / 2, zoneMatRed], [0, halfL / 2, zoneMatBlue]].forEach(([x, z, mat]) => {
            const r = new THREE.Mesh(zoneGeo, mat);
            r.rotation.x = -Math.PI / 2;
            r.position.set(x, 0.02, z);
            this.add(r);
        });
        const centerAccent = new THREE.Mesh(
            new THREE.PlaneGeometry(this.courtWidth, 0.5),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 })
        );
        centerAccent.rotation.x = -Math.PI / 2;
        centerAccent.position.y = 0.015;
        this.add(centerAccent);

        // --- 3. Varied corner props by map type (corners only, never center court) ---
        const corners = [
            [-halfW + 2, -halfL + 2], [halfW - 2, -halfL + 2],
            [-halfW + 2, halfL - 2], [halfW - 2, halfL - 2]
        ];
        if (['industrial', 'cyber', 'mecha', 'pillar', 'neon_rooftop', 'orbital_station', 'sunbaked_bazaar', 'harbor_nightworks', 'alpine_research'].includes(id)) {
            // Crates (boxes) for industrial/sci-fi maps
            const g = new THREE.BoxGeometry(1.6, 1.6, 1.6);
            const m = this.renderer.createToonMaterial(id === 'cyber' ? 0x445566 : 0x8a6a4a);
            // Axis-aligned so the solid box collider (and its standable top)
            // matches the mesh exactly on every client.
            corners.forEach(([x, z]) => {
                const crate = new THREE.Mesh(g, m);
                crate.position.set(x, 0.8, z);
                crate.castShadow = true;
                this.add(crate);
                this._addSolidBox(crate, x, z, 0.8, 0.8, 1.6);
            });
        } else if (['ice', 'space', 'crystal'].includes(id)) {
            // Crystal shards (octahedra) for cold/sparkly maps
            const g = new THREE.OctahedronGeometry(1.1, 0);
            const m = this.renderer.createToonMaterial(id === 'ice' ? 0x9fd8ff : (id === 'space' ? 0xb080d0 : 0x88aacc));
            corners.forEach(([x, z]) => {
                const cr = new THREE.Mesh(g, m);
                cr.position.set(x, 1.2, z);
                cr.rotation.y = Math.random() * Math.PI;
                cr.castShadow = true;
                this.add(cr);
                this._addSolidCylinder(cr, x, 1.2, z, 1.0, 2.3, false);
            });
        } else if (['volcano', 'lava', 'dojo'].includes(id)) {
            // Torches: wooden post + glowing flame
            const postG = new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8);
            const postM = this.renderer.createToonMaterial(0x5a3a1a);
            const flameGeo = new THREE.SphereGeometry(0.35, 8, 8);
            const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.85 });
            corners.forEach(([x, z]) => {
                const post = new THREE.Mesh(postG, postM);
                post.position.set(x, 1.1, z);
                this.add(post);
                this._addSolidCylinder(post, x, 1.1, z, 0.5, 2.75, false);
                const flame = new THREE.Mesh(flameGeo, flameMat);
                flame.position.set(x, 2.4, z);
                this.add(flame);
            });
        } else if (['jungle', 'beach', 'beach_open', 'sunken_temple', 'jade_garden'].includes(id)) {
            // Plants: pot + foliage cone
            const potG = new THREE.CylinderGeometry(0.5, 0.4, 0.6, 8);
            const potM = this.renderer.createToonMaterial(id === 'jungle' ? 0x6a4a2a : 0xd8b888);
            const foliG = new THREE.ConeGeometry(0.7, 1.4, 8);
            const foliM = this.renderer.createToonMaterial(id === 'jungle' ? 0x4a8a3a : 0x3a9a5a);
            corners.forEach(([x, z]) => {
                const pot = new THREE.Mesh(potG, potM);
                pot.position.set(x, 0.3, z);
                pot.castShadow = true;
                this.add(pot);
                this._addSolidCylinder(pot, x, 0.3, z, 0.5, 2.0, false);
                const foli = new THREE.Mesh(foliG, foliM);
                foli.position.set(x, 1.3, z);
                foli.castShadow = true;
                this.add(foli);
            });
        } else if (['aquarium', 'museum', 'casino', 'subway'].includes(id)) {
            // Themed corner plinth — matches the interior-hall maps' own architecture.
            const g = new THREE.BoxGeometry(1.8, 1.1, 1.8);
            const m = this.renderer.createToonMaterial(c.wallColor);
            const capGeo = new THREE.BoxGeometry(2.1, 0.22, 2.1);
            corners.forEach(([x, z]) => {
                const plinth = new THREE.Mesh(g, m);
                plinth.position.set(x, 0.55, z);
                plinth.castShadow = true;
                this.add(plinth);
                this._addSolidBox(plinth, x, z, 1.05, 1.05, 1.31);
                const cap = new THREE.Mesh(capGeo, m);
                cap.position.set(x, 1.2, z);
                this.add(cap);
            });
        } else {
            // Default: barrel (original behavior) for colosseum/cloud/neon/canyon
            const barrelGeo = new THREE.CylinderGeometry(0.5, 0.55, 1.2, 8);
            const barrelMat = this.renderer.createToonMaterial(0x8B4513);
            corners.forEach(([x, z]) => {
                const b = new THREE.Mesh(barrelGeo, barrelMat);
                b.position.set(x, 0.6, z);
                b.castShadow = true;
                this.add(b);
                this._addSolidCylinder(b, x, 0.6, z, 0.55, 1.2);
            });
        }

        // --- 4. Wall light strips (glowing, team-colored) ---
        // Warm on red side, cool on blue side. 2-3 strips per wall.
        const stripMatWarm = new THREE.MeshBasicMaterial({ color: 0xff7744 });
        const stripMatCool = new THREE.MeshBasicMaterial({ color: 0x44aaff });
        const stripTopY = this.wallHeight - 0.5;
        const backStripGeo = new THREE.BoxGeometry(this.courtWidth / 4, 0.18, 0.18);
        [-halfL, halfL].forEach((z, zi) => {
            const mat = zi === 0 ? stripMatWarm : stripMatCool;
            [-this.courtWidth / 4, 0, this.courtWidth / 4].forEach(x => {
                const s = new THREE.Mesh(backStripGeo, mat);
                s.position.set(x, stripTopY, z);
                this.add(s);
            });
        });
        const sideStripGeo = new THREE.BoxGeometry(0.18, 0.18, this.courtLength / 4);
        [-halfW, halfW].forEach(x => {
            [[-halfL / 2, stripMatWarm], [halfL / 2, stripMatCool]].forEach(([z, mat]) => {
                const s = new THREE.Mesh(sideStripGeo, mat);
                s.position.set(x, stripTopY, z);
                this.add(s);
            });
        });

        // --- 5. Floating ambient particles (theme-colored, gentle bobbing) ---
        // Placed around court edges, never center. Updated in update().
        const particleColor = c.skyTop || c.fogColor;
        const pGeo = new THREE.SphereGeometry(0.18, 6, 6);
        const pMat = new THREE.MeshBasicMaterial({ color: particleColor, transparent: true, opacity: 0.7 });
        this._ambientParticles = [];
        for (let i = 0; i < 12; i++) {
            const p = new THREE.Mesh(pGeo, pMat);
            const edge = i % 4;
            let x, z;
            if (edge === 0) { x = -halfW + 2 + Math.random() * 4; z = (Math.random() - 0.5) * this.courtLength * 0.85; }
            else if (edge === 1) { x = halfW - 2 - Math.random() * 4; z = (Math.random() - 0.5) * this.courtLength * 0.85; }
            else if (edge === 2) { z = -halfL + 2 + Math.random() * 4; x = (Math.random() - 0.5) * this.courtWidth * 0.85; }
            else { z = halfL - 2 - Math.random() * 4; x = (Math.random() - 0.5) * this.courtWidth * 0.85; }
            const baseY = 3 + Math.random() * (this.wallHeight - 5);
            p.position.set(x, baseY, z);
            this.add(p);
            this._ambientParticles.push({ mesh: p, baseY, phase: Math.random() * Math.PI * 2, amp: 0.3 + Math.random() * 0.4 });
        }
    }

    buildSkybox() {
        const c = this.config;
        // Per-map sky tuning (MAP_SKY_STYLE) layers over the map's sky metadata;
        // it only lists maps whose sky block is the auto-filled default.
        const skyConfig = { ...(c.sky || {}), ...(Object.hasOwn(MAP_SKY_STYLE, this.mapId) ? MAP_SKY_STYLE[this.mapId] : {}) };
        // Match world fog + clear color to this map's palette.
        if (this.scene.fog) this.scene.fog.color.set(c.fogColor);
        this.renderer.renderer.setClearColor(c.fogColor);
        const horizon = new THREE.Color(skyConfig.horizonColor ?? c.skyBottom);
        const top = new THREE.Color(c.skyTop);
        // Explicit `stars` wins; otherwise dark skies get a modest starfield.
        const stars = Number.isFinite(skyConfig.stars) ? skyConfig.stars : (skyIsNight(horizon, top) ? 0.55 : 0);
        // Cloud detail follows the art tier (Low: 3 octaves, no cirrus layer).
        const tier = this._mapArtTier();
        // Keep the camera safely inside the dome; a small dome exposes its circular edge at steep pitch angles.
        const skyGeo = new THREE.SphereGeometry(1000, 32, 32);
        const skyMat = new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthTest: false,
            depthWrite: false,
            fog: false,
            defines: {
                CLOUD_OCTAVES: tier === 'low' ? 3 : tier === 'high' ? 5 : 4,
                ...(tier === 'low' ? {} : { CLOUD_DETAIL: 1 })
            },
            uniforms: {
                topColor: { value: top },
                bottomColor: { value: new THREE.Color(c.skyBottom) },
                horizonColor: { value: horizon },
                sunColor: { value: new THREE.Color(skyConfig.sunColor ?? 0xfff2c0) },
                sunAmount: { value: skyConfig.sun ? 1 : 0 },
                cloudAmount: { value: Math.min(1, Math.max(0, skyConfig.cloudAmount || 0)) },
                // Lighting presets move the disc to match the shadow-casting
                // light; the fallback is the original fixed direction.
                sunDir: { value: new THREE.Vector3(...(mapLightingPreset(this.mapId)?.sun || [-0.55, 0.38, -0.74])).normalize() },
                starAmount: { value: Math.min(1, Math.max(0, stars)) },
                // Shared with the map-art layer: Arena.update() advances it once
                // per frame, which drifts the clouds and twinkles the stars.
                time: this._artTime || { value: 0 },
                // Weather deck (set by _applyWeather): 0 clear .. 1 storm.
                overcast: { value: 0 },
                // Lightning flash from a storm WeatherSystem (0..1).
                flash: { value: 0 }
            },
            vertexShader: `
                varying vec3 vWP;
                void main() {
                    vWP = (modelMatrix * vec4(position,1.0)).xyz;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 topColor;
                uniform vec3 bottomColor;
                uniform vec3 horizonColor;
                uniform vec3 sunColor;
                uniform float sunAmount;
                uniform float cloudAmount;
                uniform vec3 sunDir;
                uniform float starAmount;
                uniform float time;
                uniform float overcast;
                uniform float flash;
                varying vec3 vWP;
                const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
                float hash12(vec2 p) {
                    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
                    p3 += dot(p3, p3.yzx + 33.33);
                    return fract((p3.x + p3.y) * p3.z);
                }
                float vnoise(vec2 p) {
                    vec2 i = floor(p);
                    vec2 f = fract(p);
                    vec2 u = f * f * (3.0 - 2.0 * f);
                    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
                               mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
                }
                float fbm(vec2 p) {
                    float s = 0.0;
                    float a = 0.5;
                    for (int i = 0; i < CLOUD_OCTAVES; i++) {
                        s += a * vnoise(p);
                        p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(17.1, 9.2);
                        a *= 0.5;
                    }
                    return s;
                }
                void main() {
                    vec3 n = normalize(vWP);
                    float h = clamp(n.y, 0.0, 1.0);
                    vec3 color = mix(bottomColor, horizonColor, smoothstep(0.0, 0.16, h));
                    color = mix(color, topColor, smoothstep(0.12, 0.82, h));
                    float skyLum = dot(horizonColor, LUMA);
                    float night = 1.0 - smoothstep(0.06, 0.26, max(skyLum, dot(topColor, LUMA)));
                    // Rain/snow deck: desaturate toward a cool grey and dim.
                    color = mix(color, vec3(dot(color, LUMA)) * vec3(0.9, 0.94, 1.0), overcast * 0.75) * (1.0 - overcast * 0.3);
                    float sunDot = max(dot(n, sunDir), 0.0);
                    float clearSky = 1.0 - overcast * 0.85;
                    // Horizon haze: a soft bright band, warmed on the sun side.
                    float haze = exp(-h * 10.0) * (1.0 - night * 0.55);
                    vec3 hazeCol = mix(horizonColor * 1.08 + 0.02, sunColor, 0.3 * pow(sunDot, 4.0) * sunAmount);
                    color = mix(color, hazeCol, haze * 0.32);
                    // Scattering glow around the sun (a faint cool halo for a moon).
                    color += sunColor * (pow(sunDot, 48.0) * 0.3 + pow(sunDot, 5.0) * 0.07) * sunAmount * clearSky * (1.0 - night * 0.75);
                    // Clouds: an fbm layer projected on a flat deck, drifting slowly.
                    float cover = clamp(max(cloudAmount, overcast * 1.25), 0.0, 1.0);
                    float clouds = 0.0;
                    float thick = 0.0;
                    if (cover > 0.001 && n.y > 0.0) {
                        vec2 uv = n.xz / (n.y + 0.09) * 1.5 + vec2(time * 0.0075, time * 0.003);
                        float d = fbm(uv);
                        #ifdef CLOUD_DETAIL
                        // Fine billows eat into the cloud edges (isotropic, so no streaks).
                        d -= (vnoise(uv * 7.0 - vec2(time * 0.02, 0.0)) - 0.5) * 0.09;
                        #endif
                        float threshold = mix(0.74, 0.3, cover);
                        clouds = smoothstep(threshold, threshold + 0.2, d);
                        thick = smoothstep(threshold + 0.05, threshold + 0.42, d);
                        clouds *= smoothstep(0.015, 0.2, n.y);
                    }
                    // Clouds catch the sky's own light: near-white by day, a dim horizon-tinted
                    // haze at night (pure white read as giant glowing blobs on dark maps).
                    vec3 cloudTint = mix(horizonColor * 1.8 + 0.035, vec3(1.0), smoothstep(0.05, 0.32, skyLum));
                    vec3 cloudCol = mix(cloudTint, cloudTint * mix(vec3(0.72, 0.76, 0.84), vec3(0.8), night), thick * 0.8);
                    cloudCol += sunColor * pow(sunDot, 6.0) * (1.0 - thick) * 0.22 * sunAmount * clearSky * (1.0 - night);
                    cloudCol = mix(cloudCol, cloudCol * vec3(0.66, 0.69, 0.74), overcast);
                    float cloudAlpha = clouds * mix(0.88, 0.55, night);
                    if (starAmount > 0.0) {
                        vec3 sp = n * 260.0;
                        vec3 cell = floor(sp);
                        float rnd = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
                        float star = step(0.9965, rnd) * (1.0 - smoothstep(0.08, 0.42, length(fract(sp) - 0.5)));
                        float twinkle = 0.7 + 0.3 * sin(time * (1.5 + fract(rnd * 31.0) * 3.0) + rnd * 60.0);
                        color += vec3(0.85, 0.9, 1.0) * star * (0.45 + 0.55 * fract(rnd * 97.0)) * twinkle
                            * smoothstep(0.02, 0.22, h) * starAmount * (1.0 - cloudAlpha) * (1.0 - overcast);
                    }
                    // Sun: soft-edged disc. Moon (night skies): smaller, crisp, faintly mottled.
                    float dist = distance(n, sunDir);
                    float sunDisc = 1.0 - smoothstep(0.035, 0.075, dist);
                    float moonDisc = 1.0 - smoothstep(0.024, 0.03, dist);
                    float mottle = 0.82 + 0.18 * vnoise((n.xy - sunDir.xy) * 160.0);
                    float disc = mix(sunDisc * 0.7, moonDisc * 0.85 * mottle, night);
                    color += sunColor * disc * sunAmount * (1.0 - cloudAlpha * 0.85) * clearSky;
                    color = mix(color, cloudCol, cloudAlpha);
                    // Lightning lights the cloud deck from inside.
                    color += vec3(0.75, 0.8, 1.0) * flash * (0.25 + 0.75 * clouds) * (0.4 + 0.6 * h);
                    gl_FragColor = vec4(color, 1.0);
                }
            `
        });
        const sky = this.add(new THREE.Mesh(skyGeo, skyMat));
        sky.renderOrder = -1000;
        sky.frustumCulled = false;
        this.skybox = sky;

        // Optional 360° equirect panorama (js/skybox-loader.js) — async load, layered on
        // top of the procedural dome above so there is never a blank/black frame while it
        // decodes. Same quality gate as js/arena-decor.js's stadium light: skipped outright
        // on low quality / hub-performance mode, so the (much cheaper) dome is what
        // low-end devices always see.
        this._skyboxTexture = null;
        const allowSkybox = this.renderer.shouldLightDecor ? this.renderer.shouldLightDecor() : true;
        if (c.skybox && allowSkybox) this._loadSkybox(c.skybox);
    }

    // Swaps the procedural dome for the decoded panorama once it resolves (a 404/decode
    // failure is a silent no-op — loadSkyboxTexture never rejects). Mirrors
    // _loadArenaDecor's token guard: a load that resolves after clearMap()/rebuild() moved
    // on to a different map is disposed immediately instead of landing on the wrong scene.
    // scene.background alone is enough to render the panorama (equirect mapping renders
    // natively, frustum-free); scene.environment is deliberately left untouched — several
    // team-colored materials in this file (floor rMat/bMat, wall rail/posts) are
    // MeshStandardMaterial and would pick up automatic env-map reflections from it,
    // risking the "team red/blue stays theme-independent" rule this project enforces.
    _loadSkybox(url) {
        const token = this._skyboxToken = (this._skyboxToken || 0) + 1;
        loadSkyboxTexture(url).then(texture => {
            if (!texture) return;
            if (token !== this._skyboxToken) { texture.dispose(); return; }
            this._skyboxTexture = texture;
            this.scene.background = texture;
            if (this.skybox) this.skybox.visible = false;
            if (this.scene.fog) {
                this.scene.fog.color.set(resolveFogColor(this.config.fogColor, texture.userData.horizonColor));
            }
        });
    }

    buildAtlantisProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        this._atlantisFish = [];
        this._atlantisKelp = [];

        const glowMat = new THREE.MeshBasicMaterial({ color: 0x7df5ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide });
        for (let i = 0; i < 5; i++) {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(10 + i * 9, 0.08, 6, 96), glowMat.clone());
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(0, 0.04 + i * 0.01, 0);
            ring.scale.z = 0.55;
            this.add(ring);
        }

        const colMat = this.renderer.createToonMaterial(0x6ee0dc);
        [[-halfW + 8, -halfL + 8], [halfW - 8, -halfL + 8], [-halfW + 8, halfL - 8], [halfW - 8, halfL - 8]].forEach(([x, z]) => {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 9, 10), colMat);
            col.position.set(x, 4.5, z);
            this.add(col);
            this._addSolidColumn(col, x, z, 1.4, 9.55, false);

            const cap = new THREE.Mesh(new THREE.BoxGeometry(4, 0.7, 4), colMat);
            cap.position.set(x, 9.2, z);
            this.add(cap);
        });

        const coralColors = [0xff6f9f, 0xffc857, 0x8cffc1, 0xa887ff];
        for (let i = 0; i < 22; i++) {
            const edge = i % 4;
            const x = edge < 2 ? -halfW + 5 + Math.random() * (halfW * 2 - 10) : (edge === 2 ? -halfW + 6 : halfW - 6);
            const z = edge < 2 ? (edge === 0 ? -halfL + 6 : halfL - 6) : -halfL + 5 + Math.random() * (halfL * 2 - 10);
            const group = new THREE.Group();
            group.position.set(x, 0, z);
            for (let j = 0; j < 4; j++) {
                const stem = new THREE.Mesh(
                    new THREE.ConeGeometry(0.25 + Math.random() * 0.2, 1.2 + Math.random() * 1.7, 6),
                    this.renderer.createToonMaterial(coralColors[(i + j) % coralColors.length])
                );
                stem.position.set((Math.random() - 0.5) * 1.2, stem.geometry.parameters.height / 2, (Math.random() - 0.5) * 1.2);
                stem.rotation.z = (Math.random() - 0.5) * 0.6;
                group.add(stem);
            }
            this.add(this._passThrough(group)); // soft coral fans along the edge
        }

        const kelpMat = new THREE.MeshBasicMaterial({ color: 0x2bd68f, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
        for (let i = 0; i < 28; i++) {
            const edge = i % 4;
            const x = edge < 2 ? -halfW + 4 + Math.random() * (halfW * 2 - 8) : (edge === 2 ? -halfW + 4 : halfW - 4);
            const z = edge < 2 ? (edge === 0 ? -halfL + 4 : halfL - 4) : -halfL + 4 + Math.random() * (halfL * 2 - 8);
            const kelp = new THREE.Group();
            kelp.position.set(x, 0, z);
            for (let j = 0; j < 3; j++) {
                const h = 3 + Math.random() * 4;
                const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.55, h), kelpMat);
                blade.position.set((j - 1) * 0.22, h / 2, 0);
                blade.rotation.y = j * 2.1;
                kelp.add(blade);
            }
            kelp.userData.phase = Math.random() * Math.PI * 2;
            this.add(this._passThrough(kelp));
            this._atlantisKelp.push(kelp);
        }

        const fishColors = [0xffcc55, 0xff7aa2, 0x8cf5ff, 0xd9ff7a];
        for (let i = 0; i < 12; i++) {
            const fish = new THREE.Group();
            const body = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshBasicMaterial({ color: fishColors[i % fishColors.length] }));
            body.scale.set(1.7, 0.7, 0.8);
            const tail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 3), new THREE.MeshBasicMaterial({ color: fishColors[i % fishColors.length] }));
            tail.rotation.z = Math.PI / 2;
            tail.position.x = -0.8;
            fish.add(body, tail);
            fish.userData = { phase: Math.random() * Math.PI * 2, radius: 28 + Math.random() * 18, speed: 0.18 + Math.random() * 0.12, y: 5 + Math.random() * 10, tail, passThrough: true };
            this.add(fish);
            this._atlantisFish.push(fish);
        }

        const bubbleCount = 160;
        const pos = new Float32Array(bubbleCount * 3);
        for (let i = 0; i < bubbleCount; i++) {
            pos[i * 3] = (Math.random() - 0.5) * this.courtWidth;
            pos[i * 3 + 1] = Math.random() * this.ceilingHeight;
            pos[i * 3 + 2] = (Math.random() - 0.5) * this.courtLength;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const mat = new THREE.PointsMaterial({ color: 0xbffbff, size: 0.18, transparent: true, opacity: 0.55 });
        this._atlantisBubbles = new THREE.Points(geo, mat);
        this.add(this._atlantisBubbles);
    }


    // -----------------------------------------------------------------------
    // Aquarium / Grand Museum / Neon Casino / Metro Interchange.
    // buildWalls() and buildCeiling() are no-ops in this file, so each builder
    // below owns the whole enclosure for its map — that shell is what gives these
    // arenas their silhouette. Geometry + materials are created once at map load
    // and shared across every repeat instance (same pattern as
    // buildColosseumProps); nothing here allocates per frame. Animated props
    // register into this._mapAnimators and are mutated in place by update().
    // Cover sits on mirrored coordinate pairs so both halves play identically.
    // -----------------------------------------------------------------------

    _placeMesh(geometry, material, x, y, z, rotationY = 0) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        if (rotationY) mesh.rotation.y = rotationY;
        this.add(mesh);
        return mesh;
    }

    // Animated props move, so they never carry a static collider: they are
    // pass-through by contract (wildlife, spinning relics/wheels/signs).
    _animateProp(object, kind, params) {
        object.userData.passThrough = true;
        this._mapAnimators ||= [];
        this._mapAnimators.push({ object, kind, ...params });
    }

    // Court inside a glass barrel-vault tunnel; everything past the glass is open
    // ocean — seabed, kelp forest, coral banks, fish schools, mantas, jellyfish.
    buildAquariumProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const tunnelR = halfW + 8;
        const squash = (this.ceilingHeight + 3) / tunnelR;
        const seabedY = -8;

        // --- open water + seabed, read through the glass ---
        const water = this._placeMesh(
            new THREE.SphereGeometry(300, 24, 16),
            new THREE.MeshBasicMaterial({ color: 0x0a5c7c, side: THREE.BackSide }),
            0, 20, 0
        );
        water.scale.y = 0.8;
        const seabed = this._placeMesh(
            new THREE.CircleGeometry(285, 40),
            new THREE.MeshBasicMaterial({ color: 0x5d8e93 }),
            0, seabedY, 0
        );
        seabed.rotation.x = -Math.PI / 2;

        // --- the tunnel: glass tube + steel ribs + capped mouths ---
        const glassMat = new THREE.MeshPhysicalMaterial({
            color: 0xbfefff, transparent: true, opacity: 0.13,
            roughness: 0.05, metalness: 0, side: THREE.DoubleSide
        });
        const vault = this._placeMesh(
            new THREE.CylinderGeometry(tunnelR, tunnelR, this.courtLength + 36, 44, 1, true),
            glassMat, 0, 0, 0
        );
        vault.rotation.x = Math.PI / 2;
        vault.scale.z = squash;

        const ribMat = this.renderer.createToonMaterial(0x2b7a8c);
        const ribGeo = new THREE.TorusGeometry(tunnelR, 0.5, 6, 40);
        for (let i = -5; i <= 5; i++) {
            this._placeMesh(ribGeo, ribMat, 0, 0, i * 15).scale.y = squash;
        }
        const mouthMat = this.renderer.createToonMaterial(0x0b4a63);
        const mouthGeo = new THREE.CircleGeometry(tunnelR, 40);
        const archGeo = new THREE.TorusGeometry(tunnelR + 1.2, 1.4, 8, 40);
        for (const side of [-1, 1]) {
            const z = side * (halfL + 17);
            const cap = this._placeMesh(mouthGeo, mouthMat, 0, 0, z, side > 0 ? Math.PI : 0);
            cap.scale.y = squash;
            this._placeMesh(archGeo, ribMat, 0, 0, z).scale.y = squash;
        }

        // --- sun shafts punching down through the water ---
        const shaftMat = new THREE.MeshBasicMaterial({
            color: 0x9fe8ff, transparent: true, opacity: 0.07, side: THREE.DoubleSide
        });
        const shaftGeo = new THREE.ConeGeometry(8, 60, 10, 1, true);
        for (const [x, z] of [[-46, -50], [46, -50], [-46, 50], [46, 50], [0, 0], [-84, 0], [84, 0]]) {
            this._placeMesh(shaftGeo, shaftMat, x, 34, z);
        }

        // --- kelp forest on the seabed (sways) ---
        const kelpMat = new THREE.MeshBasicMaterial({
            color: 0x2bd68f, transparent: true, opacity: 0.7, side: THREE.DoubleSide
        });
        const bladeGeo = new THREE.PlaneGeometry(1.2, 17);
        for (let i = 0; i < 26; i++) {
            const angle = (i / 26) * Math.PI * 2;
            const dist = tunnelR + 18 + (i % 4) * 11;
            const kelp = new THREE.Group();
            kelp.position.set(Math.cos(angle) * dist, seabedY, Math.sin(angle) * dist);
            for (let j = 0; j < 3; j++) {
                const blade = new THREE.Mesh(bladeGeo, kelpMat);
                blade.position.set((j - 1) * 0.6, 8.5 + j * 1.4, 0);
                blade.rotation.y = j * 1.1;
                kelp.add(blade);
            }
            this.add(kelp);
            this._animateProp(kelp, 'sway', { speed: 1.1 + (i % 3) * 0.2, amp: 0.15, phase: i * 0.7 });
        }

        // --- outer reef rocks ---
        const outerRockMat = this.renderer.createToonMaterial(0x3c6f74);
        const outerRockGeo = new THREE.DodecahedronGeometry(6, 0);
        for (let i = 0; i < 14; i++) {
            const angle = (i / 14) * Math.PI * 2 + 0.22;
            const dist = tunnelR + 26 + (i % 3) * 14;
            const rock = this._placeMesh(
                outerRockGeo, outerRockMat,
                Math.cos(angle) * dist, seabedY + 2, Math.sin(angle) * dist
            );
            rock.rotation.set(i * 0.4, i * 0.9, i * 0.3);
            rock.scale.setScalar(0.7 + (i % 4) * 0.35);
        }

        // --- fish schools: one Points cloud each, orbited by spinning the object ---
        const schoolMats = [
            new THREE.PointsMaterial({ color: 0xffd27a, size: 1.1, transparent: true, opacity: 0.9 }),
            new THREE.PointsMaterial({ color: 0x9ff5ff, size: 0.9, transparent: true, opacity: 0.85 })
        ];
        for (let s = 0; s < 4; s++) {
            const count = 90;
            const positions = new Float32Array(count * 3);
            const radius = tunnelR + 30 + s * 26;
            for (let i = 0; i < count; i++) {
                positions[i * 3] = radius + (Math.random() - 0.5) * 24;
                positions[i * 3 + 1] = 6 + s * 10 + (Math.random() - 0.5) * 12;
                positions[i * 3 + 2] = (Math.random() - 0.5) * 34;
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            const school = new THREE.Points(geo, schoolMats[s % 2]);
            this.add(school);
            this._animateProp(school, 'spin', { speed: 0.05 + s * 0.02, phase: s * 1.6 });
        }

        // --- big silhouettes: mantas + one whale shark gliding past the glass ---
        const mantaMat = new THREE.MeshBasicMaterial({ color: 0x123f52 });
        const mantaWingGeo = new THREE.ConeGeometry(5.5, 12, 4);
        const mantaBodyGeo = new THREE.SphereGeometry(2.2, 10, 8);
        const mantaTailGeo = new THREE.CylinderGeometry(0.25, 0.05, 9, 5);
        for (let i = 0; i < 3; i++) {
            const manta = new THREE.Group();
            const body = new THREE.Mesh(mantaBodyGeo, mantaMat);
            body.scale.set(1.6, 0.35, 2.2);
            manta.add(body);
            for (const side of [-1, 1]) {
                const wing = new THREE.Mesh(mantaWingGeo, mantaMat);
                wing.scale.set(1, 0.16, 1);
                wing.rotation.z = side * Math.PI / 2;
                wing.position.x = side * 5;
                manta.add(wing);
            }
            const tail = new THREE.Mesh(mantaTailGeo, mantaMat);
            tail.rotation.x = Math.PI / 2;
            tail.position.z = -6;
            manta.add(tail);
            this.add(manta);
            this._animateProp(manta, 'orbit', {
                radius: tunnelR + 34 + i * 20, squash: 0.85, speed: 0.11 + i * 0.03,
                phase: i * 2.1, baseY: 16 + i * 9, amp: 2.4
            });
        }

        const whaleMat = new THREE.MeshBasicMaterial({ color: 0x0d3145 });
        const whale = new THREE.Group();
        const whaleBody = new THREE.Mesh(new THREE.SphereGeometry(9, 14, 10), whaleMat);
        whaleBody.scale.set(3.2, 0.85, 1);
        whale.add(whaleBody);
        const whaleTail = new THREE.Mesh(new THREE.ConeGeometry(6, 12, 4), whaleMat);
        whaleTail.scale.set(1, 0.2, 1);
        whaleTail.rotation.z = Math.PI / 2;
        whaleTail.position.x = -32;
        whale.add(whaleTail);
        this.add(whale);
        this._animateProp(whale, 'orbit', {
            radius: tunnelR + 96, squash: 0.9, speed: 0.045, phase: 1.2, baseY: 40, amp: 3.5
        });

        // --- jellyfish drifting outside the glass ---
        const jellyBellMat = new THREE.MeshBasicMaterial({
            color: 0xff9fd6, transparent: true, opacity: 0.55
        });
        const jellyTentacleMat = new THREE.MeshBasicMaterial({
            color: 0xffd8f0, transparent: true, opacity: 0.4
        });
        const bellGeo = new THREE.SphereGeometry(1.6, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        const tentacleGeo = new THREE.CylinderGeometry(0.06, 0.02, 4.2, 4);
        for (let i = 0; i < 14; i++) {
            const angle = (i / 14) * Math.PI * 2 + 0.4;
            const dist = tunnelR + 14 + (i % 5) * 9;
            const jelly = new THREE.Group();
            const bell = new THREE.Mesh(bellGeo, jellyBellMat);
            bell.scale.y = 1.3;
            jelly.add(bell);
            for (let t = 0; t < 5; t++) {
                const tentacle = new THREE.Mesh(tentacleGeo, jellyTentacleMat);
                const ta = (t / 5) * Math.PI * 2;
                tentacle.position.set(Math.cos(ta) * 0.9, -2.1, Math.sin(ta) * 0.9);
                jelly.add(tentacle);
            }
            const baseY = 10 + (i % 4) * 7;
            jelly.position.set(Math.cos(angle) * dist, baseY, Math.sin(angle) * dist);
            this.add(jelly);
            this._animateProp(jelly, 'bob', { baseY, amp: 2.2, speed: 0.6 + (i % 3) * 0.15, phase: i * 0.9 });
        }

        // --- in-court cover: mirrored reef banks (collidable) with coral crowns ---
        const reefRockMat = this.renderer.createToonMaterial(0x2f7f86);
        const reefRockGeo = new THREE.DodecahedronGeometry(2.8, 0);
        const coralMats = [0xff6f9f, 0xffc857, 0x8cffc1, 0xa887ff]
            .map(color => this.renderer.createToonMaterial(color));
        const coralGeo = new THREE.ConeGeometry(0.55, 3, 6);
        const reefSpots = [[-20, -30], [20, -30], [-20, 30], [20, 30], [-40, 0], [40, 0]];
        reefSpots.forEach(([x, z], i) => {
            const rock = this._placeMesh(reefRockGeo, reefRockMat, x, 1.5, z);
            rock.rotation.set(0.3, i * 1.1, 0.2);
            rock.castShadow = true;
            this._addSolidColumn(rock, x, z, 2.6, 4.3, false);
            for (let j = 0; j < 5; j++) {
                const ca = (j / 5) * Math.PI * 2 + i;
                const coral = this._placeMesh(
                    coralGeo, coralMats[(i + j) % coralMats.length],
                    x + Math.cos(ca) * 2.2, 1.6, z + Math.sin(ca) * 2.2
                );
                coral.rotation.z = Math.cos(ca) * 0.35;
                coral.rotation.x = -Math.sin(ca) * 0.35;
            }
        });

        // --- exhibit plaques along the walkway (mirrored, purely visual) ---
        const plaqueMat = new THREE.MeshBasicMaterial({ color: 0x7df5ff, transparent: true, opacity: 0.75 });
        const plaqueGeo = new THREE.BoxGeometry(3.4, 1.6, 0.2);
        for (const side of [-1, 1]) {
            for (const z of [-46, -16, 16, 46]) {
                // Flush with the boundary: out of reach, never walked through.
                this._placeMesh(plaqueGeo, plaqueMat, side * (halfW + 0.1), 2.4, z, side * -Math.PI / 2);
            }
        }
    }

    // Night gallery: marble colonnades, coffered ceiling with a moonlit oculus,
    // mirrored dinosaur halls at both ends, statues and lit cases as cover.
    buildMuseumProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const marble = this.renderer.createToonMaterial(0xf0e6d2);
        const stone = this.renderer.createToonMaterial(0xd9cbb0);
        const bone = this.renderer.createToonMaterial(0xe8dfc6);
        const gold = new THREE.MeshBasicMaterial({ color: 0xffd489 });
        const moonGlass = new THREE.MeshBasicMaterial({
            color: 0xbcd6ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide
        });

        // --- hall shell ---
        const sideWallGeo = new THREE.BoxGeometry(1.8, 34, this.courtLength + 28);
        const endWallGeo = new THREE.BoxGeometry(this.courtWidth + 28, 34, 1.8);
        for (const side of [-1, 1]) {
            this._placeMesh(sideWallGeo, marble, side * (halfW + 13), 17, 0);
            this._placeMesh(endWallGeo, marble, 0, 17, side * (halfL + 13));
        }

        // Arched moonlit windows down both long walls.
        const windowGeo = new THREE.BoxGeometry(0.5, 13, 6);
        const windowArchGeo = new THREE.TorusGeometry(3, 0.55, 6, 14, Math.PI);
        const mullionGeo = new THREE.BoxGeometry(0.6, 13, 0.4);
        for (const side of [-1, 1]) {
            for (const z of [-54, -27, 0, 27, 54]) {
                this._placeMesh(windowGeo, moonGlass, side * (halfW + 12), 13, z);
                this._placeMesh(windowArchGeo, stone, side * (halfW + 12), 19.5, z, Math.PI / 2);
                this._placeMesh(mullionGeo, stone, side * (halfW + 11.8), 13, z);
            }
        }

        // --- colonnades: the map's main cover lanes ---
        const shaftGeo = new THREE.CylinderGeometry(1.5, 1.7, 21, 12);
        const baseGeo = new THREE.BoxGeometry(4.2, 1.2, 4.2);
        const capGeo = new THREE.BoxGeometry(4.6, 1.4, 4.6);
        const architraveGeo = new THREE.BoxGeometry(6, 2.4, this.courtLength + 6);
        for (const side of [-1, 1]) {
            const x = side * (halfW - 9);
            for (let i = 0; i < 8; i++) {
                const z = -56 + i * 16;
                const shaft = this._placeMesh(shaftGeo, marble, x, 11.7, z);
                shaft.castShadow = true;
                const base = this._placeMesh(baseGeo, stone, x, 0.6, z);
                this._placeMesh(capGeo, stone, x, 22.9, z);
                // Plinth + full-height shaft (ball blocked up to the capital).
                this._addSolidBox(base, x, z, 2.1, 2.1, 1.2, false);
                this._addSolidColumn(shaft, x, z, 1.7, 23.6, false);
            }
            this._placeMesh(architraveGeo, stone, x, 24.8, 0);
        }

        // --- coffered ceiling + moonlit oculus ---
        const latBeamGeo = new THREE.BoxGeometry(this.courtWidth + 22, 1.1, 1.5);
        const longBeamGeo = new THREE.BoxGeometry(1.5, 1.1, this.courtLength + 22);
        for (let i = -4; i <= 4; i++) this._placeMesh(latBeamGeo, stone, 0, this.ceilingHeight - 0.8, i * 16);
        for (let i = -2; i <= 2; i++) this._placeMesh(longBeamGeo, stone, i * 26, this.ceilingHeight - 0.8, 0);

        const oculus = this._placeMesh(
            new THREE.TorusGeometry(15, 1.1, 8, 40), gold, 0, this.ceilingHeight - 0.2, 0
        );
        oculus.rotation.x = Math.PI / 2;
        const moon = this._placeMesh(new THREE.CircleGeometry(14, 32), moonGlass, 0, this.ceilingHeight + 0.4, 0);
        moon.rotation.x = Math.PI / 2;
        this._placeMesh(
            new THREE.ConeGeometry(15, 34, 16, 1, true),
            new THREE.MeshBasicMaterial({ color: 0xdbe8ff, transparent: true, opacity: 0.07, side: THREE.DoubleSide }),
            0, this.ceilingHeight - 17, 0
        );

        // --- chandeliers ---
        const chainGeo = new THREE.CylinderGeometry(0.1, 0.1, 6, 5);
        const chandelierGeo = new THREE.TorusGeometry(2.8, 0.22, 6, 20);
        const bulbGeo = new THREE.SphereGeometry(0.42, 8, 8);
        for (const [x, z] of [[-24, -36], [24, -36], [-24, 36], [24, 36]]) {
            const y = this.ceilingHeight - 8;
            this._placeMesh(chainGeo, stone, x, y + 4.5, z);
            const ring = this._placeMesh(chandelierGeo, gold, x, y, z);
            ring.rotation.x = Math.PI / 2;
            for (let i = 0; i < 8; i++) {
                const a = (i / 8) * Math.PI * 2;
                this._placeMesh(bulbGeo, gold, x + Math.cos(a) * 2.8, y + 0.5, z + Math.sin(a) * 2.8);
            }
        }

        // --- statues on plinths (mirrored cover along the colonnade) ---
        const plinthGeo = new THREE.BoxGeometry(3.4, 3, 3.4);
        const bodyGeo = new THREE.CylinderGeometry(0.85, 1.15, 3.4, 10);
        const headGeo = new THREE.SphereGeometry(0.62, 10, 8);
        const armGeo = new THREE.BoxGeometry(0.42, 2.4, 0.42);
        for (const [x, z] of [[-44, -40], [44, -40], [-44, 0], [44, 0], [-44, 40], [44, 40]]) {
            const plinth = this._placeMesh(plinthGeo, stone, x, 1.5, z);
            this._addSolidBox(plinth, x, z, 1.7, 1.7, 3, false);
            const body = this._placeMesh(bodyGeo, marble, x, 4.7, z);
            body.castShadow = true;
            this._placeMesh(headGeo, marble, x, 6.8, z);
            for (const side of [-1, 1]) {
                const arm = this._placeMesh(armGeo, marble, x + side * 1.1, 4.9, z);
                arm.rotation.z = side * 0.35;
            }
            // Statue (arms included) above its plinth.
            this._addSolidColumn(body, x, z, 1.5, 7.45, false, 3);
        }

        // --- lit display cases: mid-court cover with a slowly spinning relic ---
        const caseGlass = new THREE.MeshPhysicalMaterial({
            color: 0xd8f0ff, transparent: true, opacity: 0.18,
            roughness: 0.06, metalness: 0, side: THREE.DoubleSide
        });
        const caseGeo = new THREE.BoxGeometry(4.4, 5, 4.4);
        const casePlinthGeo = new THREE.BoxGeometry(5, 1.6, 5);
        const relicGeo = new THREE.OctahedronGeometry(1.1, 0);
        for (const [x, z] of [[-16, -24], [16, -24], [-16, 24], [16, 24]]) {
            const casePlinth = this._placeMesh(casePlinthGeo, stone, x, 0.8, z);
            this._placeMesh(caseGeo, caseGlass, x, 4.1, z);
            const relic = this._placeMesh(relicGeo, gold, x, 4.1, z);
            this._animateProp(relic, 'spin', { speed: 0.7, phase: x * 0.1 + z * 0.05 });
            // Plinth + the glass case above it (solid: the ball bounces off it).
            this._addSolidBox(casePlinth, x, z, 2.5, 2.5, 1.6, false);
            this._addSolidBox(casePlinth, x, z, 2.2, 2.2, 6.6, false, 1.6);
        }

        // --- mirrored dinosaur halls at both ends ---
        for (const side of [-1, 1]) this._buildMuseumSkeleton(side * (halfL - 15), side, bone, stone, gold);

        // --- team banners on the long walls ---
        const bannerGeo = new THREE.PlaneGeometry(7, 15);
        for (const wallSide of [-1, 1]) {
            for (const [z, color] of [[-34, this.config.floorRed], [34, this.config.floorBlue]]) {
                this._placeMesh(
                    bannerGeo,
                    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
                    wallSide * (halfW + 11.5), 15, z, wallSide * -Math.PI / 2
                );
            }
        }
    }

    // One mounted skeleton exhibit: the spine runs along X so it reads broadside
    // from the court. `dir` mirrors the pose for the opposite end of the hall.
    _buildMuseumSkeleton(z, dir, bone, stone, gold) {
        // Exhibit dais: a standable low stage.
        const dais = this._placeMesh(new THREE.BoxGeometry(34, 1.2, 12), stone, 0, 0.6, z);
        this._addSolidBox(dais, 0, z, 17, 6, 1.2);
        // Velvet-rope barrier: grounded posts (solid) and ropes at waist
        // height between them (a thin line the ball and players cross).
        const ropePostGeo = new THREE.CylinderGeometry(0.16, 0.2, 1.3, 6);
        const ropeGeo = new THREE.CylinderGeometry(0.07, 0.07, 8, 5);
        for (const px of [-16, -8, 0, 8, 16]) {
            const post = this._placeMesh(ropePostGeo, gold, px, 0.65, z - dir * 7.5);
            this._addSolidColumn(post, px, z - dir * 7.5, 0.2, 1.3, false);
            if (px < 16) {
                const rope = this._placeMesh(ropeGeo, gold, px + 4, 1.05, z - dir * 7.5);
                rope.rotation.z = Math.PI / 2;
                this._passThrough(rope);
            }
        }

        const vertebraGeo = new THREE.BoxGeometry(1.5, 1.1, 1.1);
        const ribGeo = new THREE.TorusGeometry(3.4, 0.24, 6, 16, Math.PI);
        const legGeo = new THREE.CylinderGeometry(0.45, 0.35, 9, 8);
        const footGeo = new THREE.BoxGeometry(2.2, 0.6, 3);
        const skullGeo = new THREE.BoxGeometry(4.4, 2.2, 2.2);
        const jawGeo = new THREE.BoxGeometry(3.6, 0.8, 1.8);
        const eyeGeo = new THREE.SphereGeometry(0.32, 8, 6);
        for (let i = -9; i <= 9; i++) {
            const x = i * 1.7 * dir;
            const arch = 12.5 - Math.abs(i) * 0.16;
            this._placeMesh(vertebraGeo, bone, x, arch, z);
            if (i >= -4 && i <= 4) {
                const rib = this._placeMesh(ribGeo, bone, x, arch - 0.4, z, Math.PI / 2);
                rib.rotation.z = Math.PI;
                rib.scale.y = 1.25;
            }
        }
        // Tail, tapering away from the skull.
        for (let i = 1; i <= 7; i++) {
            const tail = this._placeMesh(vertebraGeo, bone, -dir * (15.3 + i * 1.6), 11 - i * 0.75, z);
            tail.scale.setScalar(1 - i * 0.09);
        }
        // Neck + skull, turned toward the court.
        for (let i = 1; i <= 6; i++) {
            this._placeMesh(vertebraGeo, bone, dir * (15.3 + i * 1.5), 12.6 + i * 0.7, z - dir * i * 0.5);
        }
        const skull = this._placeMesh(skullGeo, bone, dir * 26, 17.4, z - dir * 3.4);
        skull.rotation.z = dir * 0.2;
        this._placeMesh(jawGeo, bone, dir * 25.6, 16.2, z - dir * 3.4);
        for (const eyeSide of [-1, 1]) {
            this._placeMesh(eyeGeo, gold, dir * 26.6, 17.9, z - dir * 3.4 + eyeSide * 0.9);
        }
        for (const legX of [-8, 8]) {
            for (const legZ of [-3.2, 3.2]) {
                const leg = this._placeMesh(legGeo, bone, legX * dir, 5.9, z + legZ);
                leg.rotation.z = legX > 0 ? 0.1 : -0.1;
                const foot = this._placeMesh(footGeo, bone, legX * dir, 1.5, z + legZ);
                this._addSolidBox(foot, legX * dir, z + legZ, 1.1, 1.5, 1.8, false);
                this._addSolidColumn(leg, legX * dir, z + legZ, 0.9, 10.4, false);
            }
        }
    }

    // Casino floor: marquee arches, slot-machine banks lining both flanks, spinning
    // roulette tables mid-court, chip stacks as cover, mirrored ceiling neon.
    buildCasinoProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const panel = this.renderer.createToonMaterial(0x2a1140);
        const cabinet = this.renderer.createToonMaterial(0x3a1a52);
        const felt = this.renderer.createToonMaterial(0x1f7a4d);
        const ivory = this.renderer.createToonMaterial(0xf3ecdf);
        const goldMat = new THREE.MeshBasicMaterial({ color: 0xffd36a });
        const pinkMat = new THREE.MeshBasicMaterial({ color: 0xff4d7d });
        const cyanMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });

        // --- room shell with gold trim ---
        const sideWallGeo = new THREE.BoxGeometry(1.6, 30, this.courtLength + 24);
        const endWallGeo = new THREE.BoxGeometry(this.courtWidth + 24, 30, 1.6);
        const sideTrimGeo = new THREE.BoxGeometry(0.5, 0.35, this.courtLength + 24);
        const endTrimGeo = new THREE.BoxGeometry(this.courtWidth + 24, 0.35, 0.5);
        for (const side of [-1, 1]) {
            this._placeMesh(sideWallGeo, panel, side * (halfW + 11), 15, 0);
            this._placeMesh(endWallGeo, panel, 0, 15, side * (halfL + 11));
            for (const y of [6, 13, 20]) {
                this._placeMesh(sideTrimGeo, goldMat, side * (halfW + 10.2), y, 0);
                this._placeMesh(endTrimGeo, goldMat, 0, y, side * (halfL + 10.2));
            }
        }

        // --- marquee arches over both approach lanes ---
        const arcGeo = new THREE.TorusGeometry(30, 1.2, 8, 28, Math.PI);
        const bulbGeo = new THREE.SphereGeometry(0.55, 8, 8);
        const marqueeGeo = new THREE.BoxGeometry(22, 4, 0.6);
        const marqueeFaceGeo = new THREE.PlaneGeometry(20, 2.8);
        for (const side of [-1, 1]) {
            const z = side * (halfL - 6);
            const arch = this._placeMesh(arcGeo, goldMat, 0, 0, z);
            for (let i = 0; i <= 14; i++) {
                const a = (i / 14) * Math.PI;
                this._placeMesh(bulbGeo, i % 2 ? pinkMat : goldMat, Math.cos(a) * 30, Math.sin(a) * 30, z);
            }
            // The arch tube (radius 1.2) is solid: chord-by-chord boxes grown
            // by the tube radius, grounded at both feet.
            const segments = 24;
            for (let i = 0; i < segments; i++) {
                const a0 = (i / segments) * Math.PI;
                const a1 = ((i + 1) / segments) * Math.PI;
                const x0 = Math.cos(a0) * 30, y0 = Math.sin(a0) * 30;
                const x1 = Math.cos(a1) * 30, y1 = Math.sin(a1) * 30;
                const bottom = Math.max(0, Math.min(y0, y1) - 1.2);
                this._addSolidBox(arch, (x0 + x1) / 2, z, Math.abs(x1 - x0) / 2 + 1.2, 1.2,
                    Math.max(y0, y1) + 1.2, false, bottom < 0.5 ? 0 : bottom);
            }
            this._placeMesh(marqueeGeo, cabinet, 0, 24, z);
            this._placeMesh(marqueeFaceGeo, side < 0 ? pinkMat : cyanMat, 0, 24, z - side * 0.4, side > 0 ? Math.PI : 0);
        }

        // --- slot-machine banks: the flank cover ---
        const cabGeo = new THREE.BoxGeometry(3, 3.6, 2.2);
        const screenGeo = new THREE.PlaneGeometry(2.2, 1.7);
        const topperGeo = new THREE.BoxGeometry(3, 0.7, 2.2);
        for (const side of [-1, 1]) {
            const x = side * (halfW - 9);
            for (let i = 0; i < 9; i++) {
                const z = -48 + i * 12;
                const cab = this._placeMesh(cabGeo, cabinet, x, 1.8, z);
                cab.castShadow = true;
                this._placeMesh(screenGeo, i % 2 ? pinkMat : cyanMat, x - side * 1.15, 2.4, z, side * -Math.PI / 2);
                this._placeMesh(topperGeo, goldMat, x, 3.9, z);
                this._addSolidBox(cab, x, z, 1.5, 1.1, 4.25);
            }
        }

        // --- roulette tables (the wheel spins) ---
        const tableGeo = new THREE.CylinderGeometry(4.2, 4.6, 1.6, 24);
        const rimGeo = new THREE.TorusGeometry(4.2, 0.28, 8, 28);
        const wheelGeo = new THREE.CylinderGeometry(2.4, 2.4, 0.5, 20);
        const spokeGeo = new THREE.BoxGeometry(4.6, 0.14, 0.24);
        for (const x of [-26, 26]) {
            const table = this._placeMesh(tableGeo, felt, x, 0.8, 0);
            const rim = this._placeMesh(rimGeo, goldMat, x, 1.6, 0);
            rim.rotation.x = Math.PI / 2;
            const wheel = this._placeMesh(wheelGeo, cabinet, x, 1.9, 0);
            for (let i = 0; i < 6; i++) {
                const spoke = new THREE.Mesh(spokeGeo, goldMat);
                spoke.rotation.y = (i / 6) * Math.PI;
                spoke.position.y = 0.3;
                wheel.add(spoke);
            }
            this._animateProp(wheel, 'spin', { speed: 0.9, phase: x * 0.05 });
            // Table (standable felt ring) + the wheel hub on top of it.
            this._addSolidColumn(table, x, 0, 4.4, 1.6);
            this._addSolidColumn(table, x, 0, 2.4, 2.15, true, 1.6);
        }

        // --- card tables + chip stacks: mid-court cover, mirrored ---
        const cardTableGeo = new THREE.CylinderGeometry(3.4, 3.6, 1.4, 20);
        const cardRimGeo = new THREE.TorusGeometry(3.4, 0.22, 8, 22);
        const chipGeo = new THREE.CylinderGeometry(1.5, 1.5, 0.55, 18);
        const chipMats = [pinkMat, cyanMat, goldMat];
        for (const [x, z] of [[-34, -30], [34, -30], [-34, 30], [34, 30]]) {
            const table = this._placeMesh(cardTableGeo, felt, x, 0.7, z);
            this._placeMesh(cardRimGeo, goldMat, x, 1.4, z).rotation.x = Math.PI / 2;
            this._addSolidColumn(table, x, z, 3.5, 1.6);
        }
        for (const [x, z] of [[-14, -22], [14, -22], [-14, 22], [14, 22]]) {
            let base = null;
            for (let i = 0; i < 3; i++) {
                const chip = this._placeMesh(chipGeo, chipMats[i], x, 0.3 + i * 0.6, z);
                base ||= chip;
            }
            this._addSolidColumn(base, x, z, 1.5, 1.75);
        }

        // --- giant dice in the outfield corners ---
        const diceGeo = new THREE.BoxGeometry(3.6, 3.6, 3.6);
        const pipGeo = new THREE.SphereGeometry(0.3, 8, 8);
        for (const [x, z] of [[-42, -46], [42, -46], [-42, 46], [42, 46]]) {
            const die = this._placeMesh(diceGeo, ivory, x, 1.8, z, 0.35);
            for (const [px, pz] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]) {
                this._placeMesh(pipGeo, cabinet, x + px * 1.05, 3.65, z + pz * 1.05);
            }
            this._addSolidColumn(die, x, z, 2.2, 3.6);
        }

        // --- ceiling: neon strip grid, spinning sign rings, crystal chandeliers ---
        const stripGeo = new THREE.CylinderGeometry(0.16, 0.16, this.courtWidth, 6);
        for (let i = -3; i <= 3; i++) {
            const strip = this._placeMesh(stripGeo, i % 2 ? pinkMat : cyanMat, 0, this.ceilingHeight - 1, i * 17);
            strip.rotation.z = Math.PI / 2;
        }
        const signGeo = new THREE.TorusGeometry(3.2, 0.22, 8, 24);
        for (const [x, z, mat] of [
            [-30, -14, cyanMat], [30, -14, pinkMat], [-30, 14, pinkMat],
            [30, 14, cyanMat], [0, -40, goldMat], [0, 40, goldMat]
        ]) {
            const sign = this._placeMesh(signGeo, mat, x, this.ceilingHeight - 5, z);
            this._animateProp(sign, 'spin', { speed: 0.5, phase: x * 0.1 });
        }
        const crystalGeo = new THREE.OctahedronGeometry(0.55, 0);
        const chandelierChainGeo = new THREE.CylinderGeometry(0.12, 0.12, 5, 5);
        const chandelierConeGeo = new THREE.ConeGeometry(3.2, 3, 12);
        for (const z of [-30, 0, 30]) {
            const y = this.ceilingHeight - 6;
            this._placeMesh(chandelierChainGeo, goldMat, 0, y + 3.5, z);
            this._placeMesh(chandelierConeGeo, goldMat, 0, y + 0.8, z);
            for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2;
                this._placeMesh(crystalGeo, cyanMat, Math.cos(a) * 3, y - 1, z + Math.sin(a) * 3);
            }
        }

        // --- roulette-wheel floor inlay at centre court ---
        const inlay = this._placeMesh(new THREE.RingGeometry(11.4, 12.4, 40), goldMat, 0, 0.02, 0);
        inlay.rotation.x = -Math.PI / 2;
        const spokeInlayGeo = new THREE.PlaneGeometry(0.35, 11);
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const spoke = this._placeMesh(spokeInlayGeo, i % 2 ? pinkMat : cyanMat, Math.cos(a) * 6, 0.02, Math.sin(a) * 6);
            spoke.rotation.x = -Math.PI / 2;
            spoke.rotation.z = -a;
        }
    }

    // Metro interchange: vaulted concourse, tiled pillar rows for cover, mezzanine
    // slabs for verticality, two trains parked beyond the platform edges.
    buildSubwayProps() {
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const vaultR = halfW + 6;
        const squash = (this.ceilingHeight + 2) / vaultR;
        const concrete = this.renderer.createToonMaterial(0x39474f);
        const vaultMat = this.renderer.createToonMaterial(0x2f3c44);
        vaultMat.side = THREE.DoubleSide;
        const steel = this.renderer.createToonMaterial(0x59666f);
        const tile = this.renderer.createToonMaterial(0xdfe4e2);
        const dark = this.renderer.createToonMaterial(0x1b2429);
        const amber = new THREE.MeshBasicMaterial({ color: 0xffb347 });
        const warmGlass = new THREE.MeshBasicMaterial({ color: 0xffe9c0 });

        // --- vaulted concourse + girders ---
        const vault = this._placeMesh(
            new THREE.CylinderGeometry(vaultR, vaultR, this.courtLength + 30, 36, 1, true),
            vaultMat, 0, 0, 0
        );
        vault.rotation.x = Math.PI / 2;
        vault.scale.z = squash;
        const girderGeo = new THREE.TorusGeometry(vaultR - 0.4, 0.55, 6, 32);
        for (let i = -5; i <= 5; i++) {
            this._placeMesh(girderGeo, steel, 0, 0, i * 15).scale.y = squash;
        }

        // --- tiled side walls + end walls with station signage ---
        const tileWallGeo = new THREE.BoxGeometry(1, 8, this.courtLength + 20);
        const tileBandGeo = new THREE.BoxGeometry(1.1, 0.5, this.courtLength + 20);
        const endWallGeo = new THREE.BoxGeometry(this.courtWidth + 20, 22, 1.2);
        const signGeo = new THREE.BoxGeometry(18, 3.2, 0.4);
        const signFaceGeo = new THREE.PlaneGeometry(16.5, 2.2);
        for (const side of [-1, 1]) {
            this._placeMesh(tileWallGeo, tile, side * (halfW + 2), 4, 0);
            this._placeMesh(tileBandGeo, amber, side * (halfW + 1.9), 8.4, 0);
            this._placeMesh(endWallGeo, tile, 0, 11, side * (halfL + 9));
            this._placeMesh(signGeo, dark, 0, 14, side * (halfL + 8.2));
            this._placeMesh(signFaceGeo, amber, 0, 14, side * (halfL + 8.2) - side * 0.3, side > 0 ? Math.PI : 0);
        }

        // --- platform edge warning strips ---
        const edgeGeo = new THREE.BoxGeometry(1.4, 0.14, this.courtLength);
        for (const side of [-1, 1]) {
            this._placeMesh(edgeGeo, amber, side * (halfW - 1.2), 0.08, 0);
        }

        // --- track trenches + parked trains ---
        const trenchGeo = new THREE.BoxGeometry(15, 1, this.courtLength + 40);
        const railGeo = new THREE.BoxGeometry(0.4, 0.5, this.courtLength + 40);
        const sleeperGeo = new THREE.BoxGeometry(11, 0.35, 1.4);
        const carGeo = new THREE.BoxGeometry(7.6, 6.2, 62);
        const windowGeo = new THREE.PlaneGeometry(52, 1.9);
        const doorGeo = new THREE.PlaneGeometry(3.4, 4.4);
        const roofRibGeo = new THREE.BoxGeometry(7.2, 0.35, 1.2);
        const headlightGeo = new THREE.SphereGeometry(0.55, 8, 8);
        const carMats = [
            this.renderer.createToonMaterial(this.config.floorRed),
            this.renderer.createToonMaterial(this.config.floorBlue)
        ];
        [-1, 1].forEach((side, index) => {
            const x = side * (halfW + 15);
            const carZ = index === 0 ? -8 : 8;
            const inner = -side;
            this._placeMesh(trenchGeo, dark, x, -3.6, 0);
            for (const railOffset of [-2.6, 2.6]) {
                this._placeMesh(railGeo, steel, x + railOffset, -2.9, 0);
            }
            for (let i = -9; i <= 9; i++) {
                this._placeMesh(sleeperGeo, dark, x, -3.1, i * 9);
            }
            const car = this._placeMesh(carGeo, carMats[index], x, 0.4, carZ);
            car.castShadow = true;
            this._placeMesh(windowGeo, warmGlass, x + inner * 3.85, 2.2, carZ, inner * Math.PI / 2);
            for (let d = -2; d <= 2; d++) {
                this._placeMesh(doorGeo, dark, x + inner * 3.86, -0.5, carZ + d * 12, inner * Math.PI / 2);
            }
            for (let r = -4; r <= 4; r++) {
                this._placeMesh(roofRibGeo, steel, x, 3.6, carZ + r * 6.5);
            }
            for (const lampZ of [-31.5, 31.5]) {
                this._placeMesh(headlightGeo, warmGlass, x + inner * 2.2, 1.6, carZ + lampZ);
            }
        });

        // --- tiled pillar rows: the concourse cover ---
        const pillarGeo = new THREE.BoxGeometry(1.8, this.ceilingHeight, 1.8);
        const claddingGeo = new THREE.BoxGeometry(2.6, 6.5, 2.6);
        const bandGeo = new THREE.BoxGeometry(2.75, 0.5, 2.75);
        for (const x of [-26, 26]) {
            for (let i = 0; i < 7; i++) {
                const z = -54 + i * 18;
                const pillar = this._placeMesh(pillarGeo, steel, x, this.ceilingHeight / 2, z);
                pillar.castShadow = true;
                const cladding = this._placeMesh(claddingGeo, tile, x, 3.25, z);
                this._placeMesh(bandGeo, amber, x, 6.7, z);
                // Tiled cladding + the steel column up to the ceiling.
                this._addSolidBox(cladding, x, z, 1.375, 1.375, 6.95, false);
                this._addSolidBox(pillar, x, z, 0.9, 0.9, this.ceilingHeight, false, 6.95);
            }
        }

        // --- mezzanine slabs (standable) + stairs up ---
        const slabGeo = new THREE.BoxGeometry(17, 0.7, 13);
        const slabLegGeo = new THREE.BoxGeometry(1, 3.2, 1);
        const railingGeo = new THREE.BoxGeometry(17, 0.25, 0.25);
        // Solid stair blocks, each rise one easy hop (0.7 m), climbing toward
        // the slab's net-facing edge; the top step is flush with the slab (3.55 m).
        const stepTops = [0.75, 1.45, 2.15, 2.85, 3.55];
        const stepGeos = stepTops.map(top => new THREE.BoxGeometry(6, top, 2.4));
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                const x = sx * (halfW - 14);
                const z = sz * 38;
                const slab = this._placeMesh(slabGeo, concrete, x, 3.2, z);
                slab.receiveShadow = true;
                // One-way deck for players; _registerDeckBallColliders adds the ball slab.
                this.platforms.push({ x, z, y: 3.55, halfWidth: 8.5, halfDepth: 6.5, thickness: 0.7 });
                for (const lx of [-7, 7]) {
                    for (const lz of [-5, 5]) {
                        const leg = this._placeMesh(slabLegGeo, steel, x + lx, 1.6, z + lz);
                        this._addSolidBox(leg, x + lx, z + lz, 0.5, 0.5, 2.85, false);
                    }
                }
                this._placeMesh(railingGeo, amber, x, 4.6, z + sz * 6.4);
                stepTops.forEach((top, s) => {
                    const stepX = x - sx * 5.5;
                    const stepZ = z - sz * (6.5 + 1.2 + (stepTops.length - 1 - s) * 2.4);
                    const step = this._placeMesh(stepGeos[s], concrete, stepX, top / 2, stepZ);
                    this._addSolidBox(step, stepX, stepZ, 3, 1.2, top);
                });
            }
        }

        // --- hanging destination boards + concourse lamps ---
        const boardGeo = new THREE.BoxGeometry(11, 2.6, 0.35);
        const boardFaceGeo = new THREE.PlaneGeometry(10, 1.9);
        const boardStemGeo = new THREE.CylinderGeometry(0.09, 0.09, 3, 5);
        const lampGeo = new THREE.BoxGeometry(3.4, 0.4, 1);
        for (const z of [-52, -20, 20, 52]) {
            this._placeMesh(boardGeo, dark, 0, this.ceilingHeight - 6, z);
            this._placeMesh(boardFaceGeo, amber, 0, this.ceilingHeight - 6, z + 0.2);
            this._placeMesh(boardStemGeo, steel, 0, this.ceilingHeight - 3.8, z);
        }
        for (let i = -4; i <= 4; i++) {
            for (const x of [-42, 0, 42]) {
                this._placeMesh(lampGeo, warmGlass, x, this.ceilingHeight - 3.5, i * 16);
            }
        }

        // --- benches, bins, vending machines, turnstiles ---
        const benchSeatGeo = new THREE.BoxGeometry(1.6, 0.35, 5.5);
        const benchLegGeo = new THREE.BoxGeometry(0.4, 0.9, 1.4);
        const binGeo = new THREE.CylinderGeometry(0.7, 0.6, 1.5, 10);
        const machineGeo = new THREE.BoxGeometry(2.6, 4, 1.4);
        const machineFaceGeo = new THREE.PlaneGeometry(2, 2.6);
        const turnstileGeo = new THREE.BoxGeometry(1.4, 1.2, 2.6);
        const turnstileArmGeo = new THREE.BoxGeometry(0.16, 0.16, 2.2);
        for (const sx of [-1, 1]) {
            for (const z of [-14, 14]) {
                const x = sx * (halfW - 6);
                const bench = this._placeMesh(benchSeatGeo, steel, x, 1.1, z);
                for (const lz of [-2.2, 2.2]) this._placeMesh(benchLegGeo, dark, x, 0.45, z + lz);
                this._addSolidBox(bench, x, z, 0.8, 2.75, 1.275);
                // Bins sit on the back side of each bench (mirror-symmetric).
                const binZ = z + Math.sign(z) * 4.5;
                const bin = this._placeMesh(binGeo, dark, x, 0.75, binZ);
                this._addSolidColumn(bin, x, binZ, 0.7, 1.5);
            }
            for (const sz of [-1, 1]) {
                const x = sx * 46;
                const z = sz * (halfL - 8);
                const machine = this._placeMesh(machineGeo, dark, x, 2, z);
                this._placeMesh(machineFaceGeo, warmGlass, x, 2.2, z - sz * 0.75);
                this._addSolidBox(machine, x, z, 1.3, 0.8, 4);
            }
        }
        for (const sz of [-1, 1]) {
            for (const x of [-18, -6, 6, 18]) {
                const z = sz * (halfL - 3);
                const turnstile = this._placeMesh(turnstileGeo, steel, x, 0.6, z);
                this._placeMesh(turnstileArmGeo, amber, x + 0.9, 1, z);
                this._addSolidBox(turnstile, x, z, 0.7, 1.3, 1.2);
            }
        }
    }

    buildLights() {
        const spot = new THREE.SpotLight(0xffffff, 0.5, 60, Math.PI / 4);
        const lightY = this.ceilingHeight > 0 ? this.ceilingHeight - 1 : Math.max(18, this.wallHeight + 8);
        spot.position.set(0, lightY, 0);
        spot.target.position.set(0, 0, 0);
        this.add(spot);
        this.add(spot.target);

        const halfL = this.courtLength / 2;
        [-halfL / 2, halfL / 2].forEach(z => {
            const s = new THREE.SpotLight(0xfff8ee, 0.25, 45, Math.PI / 5);
            s.position.set(0, lightY, z);
            s.target.position.set(0, 0, z);
            this.add(s);
            this.add(s.target);
        });

        // ponytail: team zone glow lights — soft colored light at each team's zone
        const c = this.config;
        const redLight = new THREE.PointLight(c.floorRed || 0xff4444, 0.25, 35);
        redLight.position.set(0, 2, -halfL / 3);
        this.add(redLight);
        const blueLight = new THREE.PointLight(c.floorBlue || 0x4488ff, 0.25, 35);
        blueLight.position.set(0, 2, halfL / 3);
        this.add(blueLight);

        // ponytail: corner accent lights
        const halfW = this.courtWidth / 2;
        [[-halfW, 3, -halfL], [halfW, 3, -halfL], [-halfW, 3, halfL], [halfW, 3, halfL]].forEach(([x, y, z]) => {
            const light = new THREE.PointLight(c.wallColor || 0xffffff, 0.12, 25);
            light.position.set(x, y, z);
            this.add(light);
        });
    }

    update(time, dt = 1 / 60) {
        dt = Math.min(Math.max(dt, 0), 0.05);
        // Map-art layer: one scalar write animates every art material (GPU side).
        if (this._artTime) this._artTime.value = time % 3600;
        if (this.spawnGlow) {
            this.spawnGlow.material.opacity = 0.25 + Math.sin(time * 3) * 0.15;
            this.spawnGlow.scale.setScalar(1 + Math.sin(time * 2) * 0.15);
        }
        if (this.ocean) {
            this.ocean.position.y = -0.5 + Math.sin(time * 0.5) * 0.15;
        }
        if (this.wave1) {
            this.wave1.rotation.z = time * 0.1;
            this.wave1.position.y = -0.3 + Math.sin(time * 0.7) * 0.1;
        }
        if (this.stars) {
            this.stars.rotation.y = time * 0.005;
        }
        if (this._spaceStars) {
            this._spaceStars.rotation.y = time * 0.003;
        }
        // Lava glow pulse
        if (this._lavaGlow) {
            this._lavaGlow.material.opacity = 0.035 + Math.sin(time * 2) * 0.015;
            this._lavaGlow.scale.setScalar(1 + Math.sin(time * 1.5) * 0.02);
        }
        if (this._embers) {
            this._embers.rotation.y = time * 0.02;
            const pos = this._embers.geometry.attributes.position.array;
            for (let i = 1; i < pos.length; i += 3) {
                pos[i] += Math.sin(time + i) * 0.005;
                if (pos[i] > 8) pos[i] = 1;
            }
            this._embers.geometry.attributes.position.needsUpdate = true;
        }
        // Portal animasyonu — dönsün, parlasın, 30sn'de yer değiştir
        if (this.portals) {
            this.portals.forEach((p, i) => {
                // Outer ring rotates
                p.mesh.rotation.z += 0.02;
                p.core.material.opacity = 0.1 + Math.sin(time * 3 + i) * 0.1;
                // Inner light pulses
                p.light.scale.setScalar(1 + Math.sin(time * 4 + i * 2) * 0.2);
                // Particle sparkles rotate
                p.particles.rotation.y += 0.01 - i * 0.005;
                // Opacity pulse for particles
                p.pMat.opacity = 0.5 + Math.sin(time * 2 + i) * 0.3;
                if (p.cooldown > 0) p.cooldown -= dt;
            });
            this.portalSwapTimer -= dt;
            if (this.portalSwapTimer <= 0) {
                this.portalSwapTimer = this.portalSwapInterval;
                this.portals.forEach(p => {
                    const nx = (Math.random() - 0.5) * this.courtWidth * 0.7;
                    const nz = (Math.random() - 0.5) * this.courtLength * 0.7;
                    [p.mesh, p.core, p.light, p.particles].forEach(obj => {
                        obj.position.x = nx;
                        obj.position.z = nz;
                    });
                    p.pos.set(nx, 3, nz);
                });
            }
        }

        // Ambient particles — gentle bobbing
        if (this._ambientParticles) {
            this._ambientParticles.forEach(p => {
                p.mesh.position.y = p.baseY + Math.sin(time * 1.5 + p.phase) * p.amp;
            });
        }

        if (this._atlantisKelp) {
            this._atlantisKelp.forEach(kelp => {
                const sway = Math.sin(time * 1.4 + kelp.userData.phase) * 0.18;
                kelp.children.forEach((blade, i) => { blade.rotation.z = sway * (1 + i * 0.25); });
            });
        }
        if (this._atlantisFish) {
            this._atlantisFish.forEach((fish, i) => {
                const d = fish.userData;
                const a = time * d.speed + d.phase;
                fish.position.set(Math.cos(a) * d.radius, d.y + Math.sin(time * 1.2 + i) * 0.7, Math.sin(a) * d.radius * 0.75);
                fish.rotation.y = -a + Math.PI / 2;
                if (d.tail) d.tail.rotation.y = Math.sin(time * 8 + i) * 0.45;
            });
        }
        if (this._atlantisBubbles) {
            const pos = this._atlantisBubbles.geometry.attributes.position.array;
            for (let i = 1; i < pos.length; i += 3) {
                pos[i] += 0.035 + Math.sin(time + i) * 0.004;
                if (pos[i] > this.ceilingHeight) pos[i] = 0.2;
            }
            this._atlantisBubbles.geometry.attributes.position.needsUpdate = true;
        }

        // V5 map props (aquarium/museum/casino/subway) — one flat list, mutated in
        // place, zero allocation per frame. Registered by _animateProp() at build time.
        if (this._mapAnimators) {
            for (const a of this._mapAnimators) {
                if (a.kind === 'orbit') {
                    const angle = time * a.speed + a.phase;
                    a.object.position.set(
                        Math.cos(angle) * a.radius,
                        a.baseY + Math.sin(time * 0.55 + a.phase) * a.amp,
                        Math.sin(angle) * a.radius * a.squash
                    );
                    a.object.rotation.y = -angle + Math.PI / 2;
                } else if (a.kind === 'bob') {
                    a.object.position.y = a.baseY + Math.sin(time * a.speed + a.phase) * a.amp;
                } else if (a.kind === 'spin') {
                    a.object.rotation.y = time * a.speed + a.phase;
                } else if (a.kind === 'sway') {
                    a.object.rotation.z = Math.sin(time * a.speed + a.phase) * a.amp;
                }
            }
        }

        // Weather update (GPU particles: one uniform write; storms flash the sky)
        if (this.weather) {
            this.weather.update(dt, time);
            const sky = this.skybox?.material?.uniforms;
            if (sky?.flash) sky.flash.value = this.weather.flashIntensity || 0;
        }
        // Scene ambient particles
        this.updateAmbientParticles(0.016);
    }

    buildMinecraft() {
        // Minecraft-style terrain with BIG blocky look, optimized (no 20k individual meshes)
        const S = 2.0; // block size — bigger = more Minecraft feel + fewer draw calls
        const halfW = this.courtWidth / 2;
        const halfL = this.courtLength / 2;
        const grassMat = new THREE.MeshBasicMaterial({ color: 0x7cb342 });
        const dirtMat = new THREE.MeshBasicMaterial({ color: 0x8a6a3a });
        const stoneMat = new THREE.MeshBasicMaterial({ color: 0x888888 });
        const woodMat = new THREE.MeshBasicMaterial({ color: 0x6a4a2a });
        const leafMat = new THREE.MeshBasicMaterial({ color: 0x4a8a2a });
        const plankMat = new THREE.MeshBasicMaterial({ color: 0xc8a86a });
        const waterMat = new THREE.MeshBasicMaterial({ color: 0x3388cc, transparent: true, opacity: 0.6 });

        // Helper: single block mesh
        const block = (x, y, z, mat, sz = S) => {
            const geo = new THREE.BoxGeometry(sz * 0.95, sz * 0.95, sz * 0.95);
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(x, y, z);
            this.add(mesh);
            return mesh;
        };

        // Floor: 3 large flat boxes instead of thousands of tiny blocks
        const layer = (y, mat) => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(this.courtWidth - 0.5, 1, this.courtLength - 0.5), mat);
            m.position.set(0, y - 0.5, 0);
            this.add(m);
        };
        layer(0, grassMat);
        layer(-1, dirtMat);
        layer(-2, stoneMat);

        // Block grid lines on grass layer to make it look blocky
        const gridMat = new THREE.LineBasicMaterial({ color: 0x5a8a2a, transparent: true, opacity: 0.3 });
        for (let x = -halfW; x <= halfW; x += S) {
            const pts = [new THREE.Vector3(x, 0.01, -halfL), new THREE.Vector3(x, 0.01, halfL)];
            this.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat));
        }
        for (let z = -halfL; z <= halfL; z += S) {
            const pts = [new THREE.Vector3(-halfW, 0.01, z), new THREE.Vector3(halfW, 0.01, z)];
            this.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat));
        }

        // Block trees — bigger (4×4 blocks) with S=2
        const trees = [
            { x: -halfW + 6, z: -halfL + 6 },
            { x: halfW - 6, z: -halfL + 6 },
            { x: -halfW + 6, z: halfL - 6 },
            { x: halfW - 6, z: halfL - 6 },
            { x: -halfW + 4, z: 0 },
            { x: halfW - 4, z: 0 },
        ];
        // Trunks stand on the grass (block centres at 1, 3, 5); the canopy is a
        // solid floating box the ball bounces off. Seeded, so every client
        // grows the same leaves.
        const half = S * 0.475;
        trees.forEach(t => {
            let trunk = null;
            for (let y = 1; y <= 5; y += S) trunk = block(t.x, y, t.z, woodMat, S);      // trunk
            this._addSolidBox(trunk, t.x, t.z, half, half, 5 + half, false);
            let crown = null;
            for (let dx = -S; dx <= S; dx += S) {
                for (let dz = -S; dz <= S; dz += S) {
                    crown = block(t.x + dx, 7, t.z + dz, leafMat, S);
                    if (this._random() < 0.7) block(t.x + dx, 9, t.z + dz, leafMat, S);
                }
            }
            block(t.x, 11, t.z, leafMat, S);
            this._addSolidBox(crown, t.x, t.z, S + half, S + half, 11 + half, false, 7 - half);
        });

        // Small houses: one per half, mirrored through the centre so neither
        // team owns the only cover. Solid block from the grass to the roof.
        const wall = (x, y, z) => block(x, y, z, plankMat, S);
        for (const flip of [1, -1]) {
            const hx = flip > 0 ? halfW - 16 : -(halfW - 16) - S * 3; // clear of the corner tree
            const hz = flip > 0 ? halfL - 8 : -(halfL - 8) - S * 2;
            // Floor
            for (let x = hx; x < hx + S * 3; x += S) for (let z = hz; z < hz + S * 2; z += S) block(x, S / 2, z, woodMat, S);
            // Walls
            for (let x = hx; x <= hx + S * 3; x += S) { wall(x, S * 1.5, hz); wall(x, S * 1.5, hz + S * 2); }
            for (let z = hz; z < hz + S * 2; z += S) { wall(hx, S * 1.5, z); wall(hx + S * 3, S * 1.5, z); }
            // Roof
            let roof = null;
            for (let x = hx - S/2; x < hx + S * 3.5; x += S) {
                for (let z = hz - S/2; z < hz + S * 2.5; z += S) {
                    roof = new THREE.Mesh(new THREE.BoxGeometry(S * 0.9, 0.4, S * 0.9), stoneMat);
                    roof.position.set(x + S/2, S * 2 + 0.2, z + S/2);
                    this.add(roof);
                }
            }
            this._addSolidBox(roof, hx + S * 1.5, hz + S, S * 1.5 + half + 0.05, S + half + 0.05, S * 2 + 0.4);
        }

        // Pond
        const pondGeo = new THREE.CircleGeometry(3, 16);
        const pond = new THREE.Mesh(pondGeo, waterMat);
        pond.rotation.x = -Math.PI / 2;
        pond.position.set(6, 0.05, -5);
        this.add(pond);
    }

    // Portal çarpışma kontrolü — top portala girince diğerine çıkar.
    // ball.js update()'inden çağrılır. Returns true if teleported + flash.
    checkPortalTeleport(ballPos, ballRadius) {
        if (!this.portals) return false;
        for (let i = 0; i < this.portals.length; i++) {
            const p = this.portals[i];
            if (p.cooldown > 0) continue;
            const pp = p.pos || p.mesh?.position;
            if (!pp) continue;
            const dx = ballPos.x - pp.x;
            const dz = ballPos.z - pp.z;
            const dy = Math.abs(ballPos.y - pp.y);
            if (Math.hypot(dx, dz) < 1.2 + ballRadius && dy < 2) {
                const other = this.portals[1 - i];
                const op = other.pos || other.mesh?.position;
                if (!op) return false;
                ballPos.x = op.x;
                ballPos.y = op.y + 1;
                ballPos.z = op.z;
                p.cooldown = 1.5;
                other.cooldown = 1.5;
                // Visual flash on both portals (if core/light exist)
                [p, other].forEach(portal => {
                    if (portal.core) portal.core.material.opacity = 0.8;
                    if (portal.light) portal.light.scale.setScalar(3);
                });
                return true;
            }
        }
        return false;
    }

    addAmbientParticles(type = 'dust') {
        const configs = {
            dust:   { color: 0xffeedd, count: 50, size: 0.06, opacity: 0.5, speed: 0.3 },
            spark:  { color: 0xffaa44, count: 40, size: 0.08, opacity: 0.7, speed: 0.5 },
            rain:   { color: 0x88bbff, count: 80, size: 0.04, opacity: 0.4, speed: 2.0 },
            snow:   { color: 0xffffff, count: 60, size: 0.06, opacity: 0.6, speed: 0.8 },
            ember:  { color: 0xff4400, count: 40, size: 0.07, opacity: 0.7, speed: 0.4 },
            crystal:{ color: 0x88ddff, count: 35, size: 0.09, opacity: 0.5, speed: 0.2 },
            leaf:   { color: 0x44aa44, count: 30, size: 0.08, opacity: 0.5, speed: 0.3 },
            petal:  { color: 0xffb8d2, count: 70, size: 0.1, opacity: 0.8, speed: 0.45 },
            motes:  { color: 0xffd9a0, count: 60, size: 0.07, opacity: 0.55, speed: 0.12 },
            mist:   { color: 0x9aa8bc, count: 40, size: 0.05, opacity: 0.22, speed: 0.1 },
        };
        const cfg = configs[type] || configs.dust;
        // One Points draw call instead of `count` sphere meshes (was 30-80 draw
        // calls per map). Same spawn volume, fall speed and sway as before.
        const count = cfg.count;
        const positions = new Float32Array(count * 3);
        const speeds = new Float32Array(count);
        const phases = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 60;
            positions[i * 3 + 1] = Math.random() * 15 + 2;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 40;
            speeds[i] = cfg.speed * (0.5 + Math.random());
            phases[i] = Math.random() * Math.PI * 2;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const sprite = ambientParticleSprite();
        const mat = new THREE.PointsMaterial({
            color: cfg.color, size: cfg.size * 2.4, sizeAttenuation: true,
            transparent: true, opacity: cfg.opacity, depthWrite: false,
            ...(sprite ? { map: sprite } : {})
        });
        // Distance-attenuated sprites balloon when one drifts past the lens (a 0.1 m
        // raindrop 30 cm away covers ~100 px). Fade them out inside ~2.5 m of the
        // camera and cap their on-screen size so weather never smears the view.
        mat.onBeforeCompile = shader => {
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>
varying float vNearFade;`)
                .replace('#include <project_vertex>', `#include <project_vertex>
vNearFade = smoothstep(0.8, 2.6, -mvPosition.z);`)
                .replace(/(gl_PointSize \*= \( scale \/ - mvPosition\.z \);)/, `$1
gl_PointSize = min(gl_PointSize, 28.0);`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>
varying float vNearFade;`)
                .replace('#include <premultiplied_alpha_fragment>', `gl_FragColor.a *= vNearFade;
#include <premultiplied_alpha_fragment>`);
        };
        const points = new THREE.Points(geo, mat);
        points.frustumCulled = false;
        this.add(points);
        this._sceneParticles = { points, positions, speeds, phases, count };
    }

    updateAmbientParticles(dt) {
        const particles = this._sceneParticles;
        if (!particles?.points) return;
        const t = performance.now() / 1000;
        const pos = particles.positions;
        for (let i = 0; i < particles.count; i++) {
            const k = i * 3;
            pos[k + 1] -= particles.speeds[i] * dt;
            pos[k] += Math.sin(t + particles.phases[i]) * dt * 0.5;
            if (pos[k + 1] < 0) pos[k + 1] = 15 + Math.random() * 5;
        }
        particles.points.geometry.attributes.position.needsUpdate = true;
    }

    getSpawnPoint() { return this.spawnPoint.clone(); }

    // ponytail: optional index param spreads spawns along X at 6m intervals.
    // Without index, returns the team center spawn (backward-compatible).
    getPlayerSpawn(team, index = 0) {
        const configuredZ = Number(this.config.gameplay?.playerSpawnZ);
        const spawnZ = Number.isFinite(configuredZ)
            ? Math.min(Math.abs(configuredZ), this.courtLength / 2 - 3)
            : this.courtLength / 3;
        const z = team === 'red' ? -spawnZ : spawnZ;
        const spacing = 6;
        // Simpler: center the row. index 0 → x=0, 1 → +3, 2 → -3, 3 → +6, 4 → -6...
        const side = index % 2 === 0 ? 1 : -1;
        const offset = Math.floor((index + 1) / 2) * spacing;
        const spawnX = index === 0 ? 0 : side * offset;
        return new THREE.Vector3(spawnX, 1.7, z);
    }

    // Remove only the objects THIS arena added — leaves lights/camera intact.
    clearMap() {
        this.objects.forEach(obj => {
            this.scene.remove(obj);
            obj.traverse?.(child => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) {
                    const mats = Array.isArray(child.material) ? child.material : [child.material];
                    mats.forEach(m => {
                        // Per-map floor CanvasTextures are owned by this arena.
                        if (m.map?.userData?.arenaOwned) m.map.dispose();
                        m.dispose?.();
                    });
                }
                // Frees the instanceMatrix/instanceColor GPU buffers.
                if (child.isInstancedMesh) child.dispose();
            });
        });
        this.objects = [];
        this.collidables = [];
        // Map-art layer: drop an in-flight load and free its CanvasTextures.
        this._artToken = (this._artToken || 0) + 1;
        for (const texture of this._artTextures || []) texture.dispose();
        this._artTextures = [];
        this.spawnGlow = null;
        this.ocean = null;
        this.wave1 = null;
        this.stars = null;
        this._spaceStars = null;
        this.pinballTargets = null;
        this.portals = null;
        this._lavaGlow = null;
        this._embers = null;
        this._sceneParticles = null;
        this._mapAnimators = null;
        this.dynamics?.dispose();
        this.dynamics = null;
        this.jumpPads = null;
        this.cosmeticStudio = null;
        if (this.weather) { this.weather.dispose(); this.weather = null; }
        this._backdropHaze = null;
        disposeArenaDecor(this.decorGroup);
        this.decorGroup = null;
        this._decorToken = (this._decorToken || 0) + 1;
        // Equirect skybox panorama (js/skybox-loader.js) lives on scene.background, not a
        // mesh, so it isn't covered by the this.objects sweep above — dispose + detach it
        // explicitly so map switches never leak a GPU texture, and bump the token so an
        // in-flight load that resolves after this clearMap() is discarded instead of
        // landing on the next map's scene.
        this._skyboxToken = (this._skyboxToken || 0) + 1;
        if (this._skyboxTexture) {
            this._skyboxTexture.dispose();
            this._skyboxTexture = null;
        }
        this.scene.background = null;
        this.scene.environment = null;
    }

    // Tear down and rebuild as a different map.
    // `props` (optional boolean) sets propsEnabled for this build; omitted keeps it.
    rebuild(mapId, { props } = {}) {
        if (!MAPS[mapId]) return;
        if (typeof props === 'boolean') this.propsEnabled = props;
        this.clearMap();
        this.mapId = mapId;
        this.config = withTeamPalette(MAPS[mapId], mapId);
        this.courtWidth = this.config.courtWidth;
        this.courtLength = this.config.courtLength;
        this.wallHeight = this.config.wallHeight;
        this.ceilingHeight = this.config.ceilingHeight;
        // ponytail: spawn lower so ball doesn't get stuck on ceiling (neon map)
        this.spawnPoint = new THREE.Vector3(0, this._ballSpawnHeight(), 0);
        this.bounds = getArenaBounds(this.config);
        this.spectatorBounds = getSpectatorBounds(this.config);
        this._applyPresentation(mapId);
        this.build();
        // ponytail: apply per-map UI theme overrides
        this._applyTheme(mapId);
    }

    // Toggle in-court props on the current map; rebuilds only when it changes.
    setPropsEnabled(enabled) {
        const next = enabled === true;
        if (next === this.propsEnabled) return false;
        this.rebuild(this.mapId, { props: next });
        return true;
    }

    _applyPresentation(mapId) {
        const profile = arenaPresentationProfile(mapId);
        if (this.renderer?.renderer) {
            this.renderer.renderer.toneMappingExposure = profile.exposure;
        }
        if (this.renderer?.sun) this.renderer.sun.intensity = profile.sun;
        this.renderer?.setBloomProfile?.({
            strength: null,
            radius: profile.bloomRadius,
            threshold: profile.bloomThreshold
        });
        this._applyLighting(mapId);
    }

    // MAP_LIGHTING preset -> the renderer's existing sun / hemisphere / ambient
    // lights and linear fog range. Mutates in place (no new lights); the first
    // call snapshots the renderer's original rig so preset-less maps restore it.
    _applyLighting(mapId) {
        const scene = this.scene;
        if (!scene) return;
        const sun = this.renderer?.sun;
        const hemi = scene.children?.find(child => child.isHemisphereLight);
        const ambient = scene.children?.find(child => child.isAmbientLight);
        if (!this._lightDefaults) {
            this._lightDefaults = {
                sun: sun ? [sun.position.x, sun.position.y, sun.position.z] : null,
                sunColor: sun?.color?.getHex?.(),
                hemiSky: hemi?.color?.getHex?.(),
                hemiGround: hemi?.groundColor?.getHex?.(),
                hemiIntensity: hemi?.intensity,
                ambient: ambient?.color?.getHex?.(),
                ambientIntensity: ambient?.intensity,
                fogNear: scene.fog?.near,
                fogFar: scene.fog?.far
            };
        }
        const base = this._lightDefaults;
        const preset = mapLightingPreset(mapId);
        if (sun) {
            if (preset) sun.position.set(...preset.sun).normalize().multiplyScalar(45);
            else if (base.sun) sun.position.set(...base.sun);
            const color = preset?.sunColor ?? base.sunColor;
            if (Number.isFinite(color)) sun.color.setHex(color);
        }
        if (hemi) {
            const sky = preset?.hemiSky ?? base.hemiSky;
            const ground = preset?.hemiGround ?? base.hemiGround;
            if (Number.isFinite(sky)) hemi.color.setHex(sky);
            if (Number.isFinite(ground)) hemi.groundColor.setHex(ground);
            hemi.intensity = preset?.hemiIntensity ?? base.hemiIntensity ?? hemi.intensity;
        }
        if (ambient) {
            const color = preset?.ambient ?? base.ambient;
            if (Number.isFinite(color)) ambient.color.setHex(color);
            ambient.intensity = preset?.ambientIntensity ?? base.ambientIntensity ?? ambient.intensity;
        }
        if (scene.fog && Number.isFinite(base.fogNear)) {
            // Fog never swallows the far end of the court: enemies and the ball
            // stay readable however large playArea makes it.
            const diagonal = Math.hypot(this.config?.courtWidth || 0, this.config?.courtLength || 0);
            const far = Math.max(preset?.fogFar ?? base.fogFar, diagonal * 1.1);
            scene.fog.far = far;
            scene.fog.near = Math.min(preset?.fogNear ?? base.fogNear, far * 0.6);
        }
    }

    // Apply per-map CSS theme variables so HUD matches the active arena palette.
    _applyTheme(mapId) {
        const config = MAPS[mapId];
        const hex = value => `#${value.toString(16).padStart(6, '0')}`;
        const theme = MAP_THEMES[mapId] || (config ? {
            '--ui-primary': hex(config.floorRed),
            '--ui-secondary': hex(config.floorBlue),
            '--ui-bg': hex(config.fogColor || config.skyBottom),
            '--ui-accent': hex(config.floorRed)
        } : MAP_THEMES.classic);
        const root = document.documentElement;
        for (const [key, val] of Object.entries(theme)) {
            root.style.setProperty(key, val);
        }
    }

    // ponytail: themed decorative meshes — extra visual flair per map.
    _buildDecorations() {
        const halfW = this.courtWidth * 0.4;
        const halfL = this.courtLength * 0.4;
        const c = this.config;

        if (c.isDojo) {
            // 4 wooden pillar cylinders at court corners
            const mat = new THREE.MeshLambertMaterial({ color: 0x8B4513 });
            const geo = new THREE.CylinderGeometry(0.3, 0.3, 4, 8);
            [[-halfW, -halfL], [halfW, -halfL], [-halfW, halfL], [halfW, halfL]].forEach(([x, z]) => {
                const m = new THREE.Mesh(geo, mat);
                m.position.set(x, 2, z);
                this.add(m);
                this._addSolidColumn(m, x, z, 0.3, 4, false);
            });
        }
        if (c.isVolcano) {
            // 6 lava pool circles scattered around floor
            const mat = new THREE.MeshBasicMaterial({ color: 0xff4400, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
            const geo = new THREE.CircleGeometry(1.2, 8);
            geo.rotateX(-Math.PI / 2);
            for (let i = 0; i < 6; i++) {
                const m = new THREE.Mesh(geo, mat);
                m.position.set((Math.random() - 0.5) * this.courtWidth * 0.7, 0.02, (Math.random() - 0.5) * this.courtLength * 0.7);
                m.scale.set(0.5 + Math.random() * 0.8, 1, 0.5 + Math.random() * 0.8);
                this.add(m);
            }
        }
        // Ice: no random wall spikes (unmirrored colliders); see GAMEPLAY_LAYOUTS.ice.
        // Jungle: no random bushes; see GAMEPLAY_LAYOUTS.jungle.
        if (c.isColosseum) {
            // 4 arch-shaped torus segments at cardinal directions
            const mat = new THREE.MeshLambertMaterial({ color: 0xc9a878 });
            const geo = new THREE.TorusGeometry(1.8, 0.25, 8, 16, Math.PI);
            // Thin floating ornaments: pass-through by contract.
            [-halfW, halfW].forEach(x => {
                const m = new THREE.Mesh(geo, mat);
                m.position.set(x, 3, 0);
                m.rotation.y = Math.PI / 2;
                this.add(this._passThrough(m));
            });
            [-halfL, halfL].forEach(z => {
                const m = new THREE.Mesh(geo, mat);
                m.position.set(0, 3, z);
                this.add(this._passThrough(m));
            });
        }
        if (c.isCyber) {
            // 4 floating hologram rings at mid-height
            const mat = new THREE.MeshBasicMaterial({ color: 0x22ddff, transparent: true, opacity: 0.4 });
            const geo = new THREE.TorusGeometry(1.5, 0.06, 8, 24);
            for (let i = 0; i < 4; i++) {
                const m = new THREE.Mesh(geo, mat);
                m.position.set(
                    (i < 2 ? -1 : 1) * halfW * 0.5,
                    4 + i * 1.5,
                    (i % 2 === 0 ? -1 : 1) * halfL * 0.5
                );
                m.rotation.x = Math.PI / 3;
                this.add(m);
            }
        }
        if (c.isCloud) {
            // 8 fluffy sphere clusters above floor
            const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
            for (let i = 0; i < 8; i++) {
                const cluster = new THREE.Group();
                for (let j = 0; j < 3; j++) {
                    const r = 0.4 + Math.random() * 0.4;
                    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 6, 6), mat);
                    s.position.set((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.8);
                    cluster.add(s);
                }
                cluster.position.set(
                    (Math.random() - 0.5) * this.courtWidth * 0.6,
                    0.3 + Math.random() * 0.5,
                    (Math.random() - 0.5) * this.courtLength * 0.6
                );
                this.add(this._passThrough(cluster)); // cloud puffs
            }
        }
        if (c.isNeon) {
            // 6 neon tube lines along ceiling
            const colors = [0xff3d81, 0x2de2e6, 0xf5d300, 0xa855f7, 0xff6644, 0x44ff88];
            for (let i = 0; i < 6; i++) {
                const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length] });
                const geo = new THREE.CylinderGeometry(0.04, 0.04, 4, 4);
                const m = new THREE.Mesh(geo, mat);
                const ceilY = c.ceilingHeight > 0 ? c.ceilingHeight - 0.5 : 20;
                m.position.set(
                    (Math.random() - 0.5) * this.courtWidth * 0.7,
                    ceilY,
                    (Math.random() - 0.5) * this.courtLength * 0.7
                );
                m.rotation.z = Math.PI / 2;
                this.add(m);
            }
        }
        if (c.isEsport) {
            // 4 spot light cones hanging from ceiling
            const mat = new THREE.MeshLambertMaterial({ color: 0x333333 });
            const geo = new THREE.ConeGeometry(0.8, 1.5, 8);
            for (let i = 0; i < 4; i++) {
                const m = new THREE.Mesh(geo, mat);
                const ceilY = c.ceilingHeight > 0 ? c.ceilingHeight - 0.5 : 20;
                m.position.set(
                    (i < 2 ? -1 : 1) * halfW * 0.5,
                    ceilY - 0.75,
                    (i % 2 === 0 ? -1 : 1) * halfL * 0.5
                );
                m.rotation.x = Math.PI;
                this.add(m);
            }
        }
        if (c.isTemple) {
            // 4 guardian statue pillars at corners
            const mat = new THREE.MeshLambertMaterial({ color: 0x8a7a5a });
            const geo = new THREE.BoxGeometry(1.2, 5, 1.2);
            [[-halfW, -halfL], [halfW, -halfL], [-halfW, halfL], [halfW, halfL]].forEach(([x, z]) => {
                const m = new THREE.Mesh(geo, mat);
                m.position.set(x, 2.5, z);
                this.add(m);
                this._addSolidBox(m, x, z, 0.6, 0.6, 5, false);
            });
        }
        if (c.isMecha) {
            // 6 machinery cube details on the boundary walls (flush, out of reach)
            const mat = new THREE.MeshLambertMaterial({ color: 0x778899 });
            const geo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
            const wallW = this.courtWidth / 2 + 0.3;
            const wallL = this.courtLength / 2 + 0.3;
            for (let i = 0; i < 6; i++) {
                const m = new THREE.Mesh(geo, mat);
                const edge = i % 4;
                let x, z;
                if (edge === 0) { x = -wallW; z = (Math.random() - 0.5) * halfL * 2; }
                else if (edge === 1) { x = wallW; z = (Math.random() - 0.5) * halfL * 2; }
                else if (edge === 2) { z = -wallL; x = (Math.random() - 0.5) * halfW * 2; }
                else { z = wallL; x = (Math.random() - 0.5) * halfW * 2; }
                m.position.set(x, 2 + Math.random() * 4, z);
                this.add(m);
            }
        }
        if (c.isAtlantis) {
            // 8 bubble spheres scattered at mid-height
            const mat = new THREE.MeshBasicMaterial({ color: 0xbffbff, transparent: true, opacity: 0.3 });
            for (let i = 0; i < 8; i++) {
                const r = 0.2 + Math.random() * 0.3;
                const geo = new THREE.SphereGeometry(r, 8, 8);
                const m = new THREE.Mesh(geo, mat);
                m.position.set(
                    (Math.random() - 0.5) * this.courtWidth * 0.6,
                    3 + Math.random() * 5,
                    (Math.random() - 0.5) * this.courtLength * 0.6
                );
                this.add(m);
            }
        }
        // Pillar Hall: no decorative in-court columns — its real cover comes from
        // the gameplay layout, and look-alike props without colliders misread.
        if (c.isMinecraft) {
            // 4 blocky torch structures
            const stoneMat = new THREE.MeshLambertMaterial({ color: 0x888888 });
            const torchMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
            [[-halfW, -halfL], [halfW, -halfL], [-halfW, halfL], [halfW, halfL]].forEach(([x, z]) => {
                const base = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), stoneMat);
                base.position.set(x, 0.2, z);
                this.add(base);
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15), stoneMat);
                post.position.set(x, 0.7, z);
                this.add(post);
                const top = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), torchMat);
                top.position.set(x, 1.1, z);
                this.add(top);
            });
        }
    }

    updatePortals(dt) {
        if (!this.portalsEnabled || !this.portals?.length) return;
        this.portalTimer += dt;
        this.portals.forEach(p => {
            p.mesh.rotation.z += dt * 2;
            p.core.rotation.y -= dt;
            p.cooldown = Math.max(0, p.cooldown - dt);
        });
    }

    checkPortalCollision(ball) {
        if (!this.portalsEnabled || this.portals?.length !== 2) return false;
        for (let i = 0; i < this.portals.length; i++) {
            const portal = this.portals[i];
            if (portal.cooldown <= 0 && ball.position.distanceTo(portal.pos) < 2.2) {
                const exit = this.portals[1 - i];
                ball.position.copy(exit.pos);
                ball.position.y += 0.8;
                ball.velocity.multiplyScalar(1.08);
                portal.cooldown = 0.8;
                exit.cooldown = 0.8;
                return true;
            }
        }
        return false;
    }

}


