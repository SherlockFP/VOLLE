import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { HubCharacter, createCharacterTemplate, emoteClip } from './hub-character.js';
import { GeoBatch, animate, canvasTexture, facadeBox, paintSign, signAtlas, wallWithOpening, addBunting } from './map-art/kit.js';

// VOLLE City — the social hub. A central plaza with the Season Monument, the
// Arena Gate to the north, Shop Street to the west, the Locker Boutique and the
// Hall of Fame to the east, a target gallery, a rooftop parkour run, a pool and
// a live stage. Every static piece is merged into a handful of vertex-coloured
// batches so the whole city costs ~25 draw calls on a phone.
export const SOCIAL_HUB_MAP_ID = 'plaza';

const PLAZA_BOUNDS = Object.freeze({ minX: -76, maxX: 76, minY: -8, maxY: 32, minZ: -68, maxZ: 68 });
const PLAZA_GROUND_Y = 0;
const POSE_AREA = Object.freeze({ x: 44, z: 50, radius: 5.5 });

// Swim volumes. surfaceY sits above the 1.7 eye height so Player.getWaterAt
// actually flips into swim mode (surfaceY + .25 >= standing eye height).
const PLAZA_POOLS = Object.freeze([
    Object.freeze({ minX: -60, maxX: -34, minZ: 44, maxZ: 60, surfaceY: 1.55, floorY: -2.8, kind: 'pool' })
]);

export const SOCIAL_HUB_MAPS = Object.freeze({
    plaza: Object.freeze({
        id: SOCIAL_HUB_MAP_ID,
        name: 'VOLLE City',
        bounds: PLAZA_BOUNDS,
        spawn: Object.freeze({ x: 0, y: 2, z: 56 }),
        poseArea: POSE_AREA,
        zones: Object.freeze([
            Object.freeze({ id: 'lobby', name: 'Welcome Avenue', x: 0, z: 54 }),
            Object.freeze({ id: 'plaza', name: 'Monument Plaza', x: 0, z: 10 }),
            Object.freeze({ id: 'arena', name: 'Arena Gate', x: 0, z: -46 }),
            Object.freeze({ id: 'shops', name: 'Shop Street', x: -47, z: 6 }),
            Object.freeze({ id: 'locker', name: 'Locker Boutique', x: 46, z: 24 }),
            Object.freeze({ id: 'hall', name: 'Hall of Fame', x: 52, z: -8 }),
            Object.freeze({ id: 'training', name: 'Target Gallery', x: -44, z: -40 }),
            Object.freeze({ id: 'rooftop', name: 'Rooftop Run', x: 46, z: -46 }),
            Object.freeze({ id: 'pool', name: 'Pool Terrace', x: -47, z: 52 }),
            Object.freeze({ id: 'stage', name: 'Live Stage', x: 50, z: 50 })
        ])
    })
});

// Rooftop Run: stepping blocks spiralling to the Sky Deck. Each rise is 1.2 m
// (a single jump clears 1.6 m) and each gap is ~1.5 m.
const ROOFTOP_TOWER = Object.freeze({ x: 50, z: -46, halfWidth: 8, halfDepth: 8, topY: 15 });
const PARKOUR_STEPS = Object.freeze([
    [36, -36], [36, -40.5], [36, -45], [36, -49.5], [36, -54], [37.5, -58.5],
    [42, -60.5], [46.5, -60.5], [51, -60.5], [55.5, -60.5], [60, -60.5], [62, -55.5]
].map(([x, z], index) => Object.freeze([x, z, 1.5, 1.5, +(1.2 * (index + 1)).toFixed(1), 'parkour'])));

// [centerX, centerZ, halfWidth, halfDepth, topY, zone]
// Every block is solid from y = -2 up to topY and standable on its top face, so
// the same table drives collision, the walkable rooftops, the minimap and the
// mesh pass. Floors are painted decals, never blocks: the player has no step-up.
function buildPlazaBlocks() {
    const blocks = [
        // Shop Street (west), storefronts face east onto the street.
        [-57, 34, 7, 6, 8, 'shops'], [-57, 19, 7, 7.5, 12, 'shops'], [-57, 4, 7, 6, 10, 'shops'],
        [-57, -10, 7, 6, 9, 'shops'], [-57, -24, 7, 6, 11, 'shops'],
        // Locker Boutique + its mannequin plinth, Hall of Fame board (east).
        [57, 24, 7, 8, 10, 'locker'], [48.5, 24, 1.2, 5, .55, 'locker'],
        [58.5, -8, 1, 9, 10, 'hall'],
        // Season Monument pedestal (plaza centre).
        [0, 10, 2.6, 2.6, 1.4, 'plaza'],
        // Arena Gate pillars and flanking colonnade.
        [-12.5, -48, 4.5, 1.5, 22, 'arena'], [12.5, -48, 4.5, 1.5, 22, 'arena'],
        [-21.5, -49, 4.5, 1, 6, 'arena'], [21.5, -49, 4.5, 1, 6, 'arena'],
        // Target Gallery back wall.
        [-44, -63, 17, 1, 9, 'training'],
        // Rooftop Run tower and its steps.
        [ROOFTOP_TOWER.x, ROOFTOP_TOWER.z, ROOFTOP_TOWER.halfWidth, ROOFTOP_TOWER.halfDepth, ROOFTOP_TOWER.topY, 'rooftop'],
        ...PARKOUR_STEPS,
        // Pool coping.
        [-47, 43, 14, 1, .6, 'pool'], [-47, 61, 14, 1, .6, 'pool'], [-61, 52, 1, 8, .6, 'pool'], [-33, 52, 1, 8, .6, 'pool'],
        // Live Stage deck + backdrop.
        [58, 50, 6, 10, 1.2, 'stage'], [64.6, 50, .8, 10, 9, 'stage'],
        // Welcome arch pillars behind spawn.
        [-9, 64, 2, 1, 10, 'lobby'], [9, 64, 2, 1, 10, 'lobby']
    ];
    return Object.freeze(blocks.map(entry => Object.freeze(entry)));
}

const PLAZA_BLOCKS = buildPlazaBlocks();

// Rally Court beside the Welcome Avenue. The ball itself is simulated by
// server/hub-room.js (RALLY there holds the same numbers).
export const RALLY_COURT = Object.freeze({ x: 20.5, z: 34, r: 8.5, reach: 3.4, open: .55 });

// Ball position k = 0..1 along an exchange { f: [x, z], to: [x, z], ms }.
export function rallyBallAt({ f, to, ms }, k) {
    return { x: f[0] + (to[0] - f[0]) * k, y: 2 + (1.6 + ms / 1000) * 4 * k * (1 - k) - Math.max(0, k - 1) * 4, z: f[1] + (to[1] - f[1]) * k };
}

const PLAZA_LAYOUT = Object.freeze({
    blocks: PLAZA_BLOCKS,
    pools: PLAZA_POOLS,
    groundY: PLAZA_GROUND_Y,
    platform: Object.freeze({ x: 0, z: 0, y: PLAZA_GROUND_Y, halfWidth: 74, halfDepth: 66 })
});

// Interactive spots: walk into the radius, press E (or tap the on-screen
// button). `action` is either a game screen main.js opens, or a hub activity.
export const SOCIAL_HUB_SPOTS = Object.freeze([
    { id: 'arena', label: 'ARENA GATE', hint: 'Find a match', button: 'Play', action: 'play', x: 0, z: -42, radius: 6.5 },
    { id: 'monument', label: 'SEASON MONUMENT', hint: 'Open the Battle Pass', button: 'Open', action: 'battlepass', x: 0, z: 10, radius: 6 },
    { id: 'shop', label: 'VOLLE SHOP', hint: 'Skins, balls and knives', button: 'Shop', action: 'shop', x: -47, z: 19, radius: 4.5 },
    { id: 'cases', label: 'CASE VAULT', hint: 'Open cases', button: 'Open', action: 'shop', x: -47, z: 4, radius: 4.5 },
    { id: 'gems', label: 'GEM EXCHANGE', hint: 'Gems and bundles', button: 'Open', action: 'shop', x: -47, z: -10, radius: 4.5 },
    { id: 'arcade', label: 'ARCADE HALL', hint: 'Bot matches and drills', button: 'Enter', action: 'arcade', x: -47, z: -24, radius: 4.5 },
    { id: 'cafe', label: 'CITY CAFÉ', hint: 'Daily orb hunt board', button: 'Read', action: 'hunt-info', x: -47, z: 34, radius: 4.5 },
    { id: 'locker', label: 'LOCKER BOUTIQUE', hint: 'Change your look', button: 'Locker', action: 'locker', x: 44, z: 24, radius: 4.5 },
    { id: 'hall', label: 'HALL OF FAME', hint: 'Full leaderboard', button: 'Open', action: 'leaderboard', x: 52, z: -8, radius: 5 },
    { id: 'gallery', label: 'TARGET GALLERY', hint: '30 s throwing challenge', button: 'Start', action: 'gallery', x: -44, z: -31, radius: 3.5 },
    { id: 'rooftop', label: 'ROOFTOP RUN', hint: 'Race to the Sky Deck', button: 'Start', action: 'rooftop', x: 34, z: -30, radius: 3 },
    { id: 'rally', label: 'RALLY COURT', hint: 'Keep the ball up together', button: 'Serve', action: 'rally', x: RALLY_COURT.x, z: RALLY_COURT.z, radius: RALLY_COURT.r }
].map(spot => Object.freeze(spot)));

// Daily hunt: five glowing orbs picked per local day from these spots.
// y is the orb centre; some need a swim, a jump or the parkour route.
const HUNT_SPOTS = Object.freeze([
    [-70, 1.2, 0], [1.9, 2.6, 8.1], [54, 16.4, -42], [-47, 1.1, 52], [60, 2.4, 50],
    [0, 1.2, -60], [-66, 1.2, -50], [70, 1.2, -20], [36, 7.2, -54], [-20, 1.2, 40],
    [24, 1.2, 0], [70, 1.2, 64], [-72, 1.2, 64], [0, 1.2, 66.5]
].map(entry => Object.freeze(entry)));
export const HUB_HUNT_COUNT = 5;

export function hubDayKey(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Deterministic per day, so every player in the city hunts the same orbs.
export function huntSpotsForDay(dayKey) {
    let seed = 2166136261;
    for (const char of String(dayKey)) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
    const order = HUNT_SPOTS.map((spot, index) => index);
    for (let i = order.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = seed % (i + 1);
        [order[i], order[j]] = [order[j], order[i]];
    }
    return order.slice(0, HUB_HUNT_COUNT).sort((a, b) => a - b);
}

// Target gallery scoring: bullseye 100 / inner 50 / outer 25, moving targets
// double, and every consecutive hit adds 10% (capped at 2x).
export const GALLERY_TARGET_RADIUS = 1.35;
export function scoreGalleryHit(distance, moving = false, streak = 0) {
    if (!Number.isFinite(distance) || distance > GALLERY_TARGET_RADIUS) return 0;
    const ring = distance < .45 ? 100 : distance < .9 ? 50 : 25;
    const multiplier = Math.min(2, 1 + Math.max(0, Math.floor(streak)) * .1);
    return Math.round(ring * (moving ? 2 : 1) * multiplier);
}

// Pure record update so the reward rules are testable. Rewards are score-only
// (personal bests, hub stars, hunt streak): nothing here mints currency.
export function applyHubRecord(records, event, dayKey = hubDayKey()) {
    const next = { galleryBest: 0, rooftopBest: null, stars: 0, hunt: null, rooftopDay: null, ...(records || {}) };
    if (event?.type === 'gallery') {
        const score = Math.max(0, Math.round(Number(event.score) || 0));
        next.galleryBest = Math.max(Number(next.galleryBest) || 0, score);
    } else if (event?.type === 'rooftop') {
        const time = Number(event.time);
        if (Number.isFinite(time) && time > 3) {
            if (!Number.isFinite(next.rooftopBest) || time < next.rooftopBest) next.rooftopBest = Math.round(time * 100) / 100;
            if (next.rooftopDay !== dayKey) { next.rooftopDay = dayKey; next.stars = (Number(next.stars) || 0) + 1; }
        }
    } else if (event?.type === 'orb') {
        const hunt = next.hunt?.day === dayKey ? { ...next.hunt, found: [...(next.hunt.found || [])] } : {
            day: dayKey, found: [], streak: next.hunt?.streak || 0, lastComplete: next.hunt?.lastComplete || null
        };
        if (huntSpotsForDay(dayKey).includes(event.spot) && !hunt.found.includes(event.spot)) {
            hunt.found.push(event.spot);
            if (hunt.found.length === HUB_HUNT_COUNT) {
                const yesterday = new Date(`${dayKey}T12:00:00`);
                yesterday.setDate(yesterday.getDate() - 1);
                hunt.streak = hunt.lastComplete === hubDayKey(yesterday) ? (hunt.streak || 0) + 1 : 1;
                hunt.lastComplete = dayKey;
                next.stars = (Number(next.stars) || 0) + 1;
            }
        }
        next.hunt = hunt;
    }
    return next;
}

const CHARACTER_ASSETS = ['a', 'f', 'k', 'r'].map(
    id => `assets/cc0/kenney/blocky-characters/character-${id}.glb`
);
const FURNITURE = 'assets/cc0/kenney/furniture-kit/';
const ARENA_KIT = 'assets/cc0/kenney/mini-arena/';
const PLATFORM_KIT = 'assets/cc0/kenney/platformer-kit/';
// [url, [x, y, z], scale, rotationY, colliderRadius]
const PROP_ASSETS = Object.freeze([
    // Lounge facing the stage.
    [`${FURNITURE}loungeSofa.glb`, [38, 0, 46], 2.2, Math.PI / 2, 2.2],
    [`${FURNITURE}loungeSofa.glb`, [38, 0, 54], 2.2, Math.PI / 2, 2.2],
    [`${FURNITURE}loungeChair.glb`, [40, 0, 38], 2.1, Math.PI / 3, 1.5],
    [`${FURNITURE}tableCoffee.glb`, [36, 0, 50], 2.1, 0, 1.2],
    [`${FURNITURE}lampRoundFloor.glb`, [36, 0, 40], 2.4, 0, .8],
    [`${FURNITURE}speaker.glb`, [55, 1.2, 41.5], 2.8, -Math.PI / 2, 1.4],
    [`${FURNITURE}speaker.glb`, [55, 1.2, 58.5], 2.8, -Math.PI / 2, 1.4],
    // Café terrace and Shop Street planters.
    [`${FURNITURE}tableCoffee.glb`, [-44, 0, 38.5], 1.9, 0, 1.1],
    [`${FURNITURE}loungeChair.glb`, [-41, 0, 38.5], 1.8, -Math.PI / 2, 1.1],
    [`${FURNITURE}pottedPlant.glb`, [-49, 0, 27], 2.6, 0, .9],
    [`${FURNITURE}pottedPlant.glb`, [-49, 0, 11], 2.6, 0, .9],
    [`${FURNITURE}pottedPlant.glb`, [-49, 0, -17], 2.6, 0, .9],
    [`${FURNITURE}plantSmall2.glb`, [46, 0, 18], 2.4, 0, .6],
    [`${FURNITURE}plantSmall2.glb`, [46, 0, 30], 2.4, 0, .6],
    // Pool loungers.
    [`${FURNITURE}loungeChair.glb`, [-56, 0, 65], 2, Math.PI, 1.3],
    [`${FURNITURE}loungeChair.glb`, [-48, 0, 65], 2, Math.PI, 1.3],
    [`${FURNITURE}loungeChair.glb`, [-40, 0, 65], 2, Math.PI, 1.3],
    // Mini Arena kit: Hall of Fame trophy + statues, plaza trees.
    [`${ARENA_KIT}trophy.glb`, [58.5, 10, -8], 3.2, -Math.PI / 2, 0],
    [`${ARENA_KIT}statue.glb`, [56, 0, -19], 1.8, -Math.PI / 2, 1.4],
    [`${ARENA_KIT}statue.glb`, [56, 0, 3], 1.8, -Math.PI / 2, 1.4],
    [`${ARENA_KIT}tree.glb`, [27, 0, 22], 2.6, .3, 1.4],
    [`${ARENA_KIT}tree.glb`, [-17, 0, 24], 2.6, 1.1, 1.4],
    [`${ARENA_KIT}tree.glb`, [17, 0, -4], 2.6, 2, 1.4],
    [`${ARENA_KIT}tree.glb`, [-17, 0, -4], 2.6, .7, 1.4],
    // Platformer kit: Sky Deck flags.
    [`${PLATFORM_KIT}flag.glb`, [56, 15, -52], 2.4, 0, 0],
    [`${PLATFORM_KIT}flag.glb`, [44, 15, -40], 2.4, Math.PI, 0]
]);
const CHEST_ASSET = `${PLATFORM_KIT}chest.glb`;
const MANNEQUINS = Object.freeze([[48.5, .55, 20.5, -Math.PI / 2, 1], [48.5, .55, 24, -Math.PI / 2, 2], [48.5, .55, 27.5, -Math.PI / 2, 3]]);

export const SOCIAL_LOBBY_PROP_COLLIDERS = Object.freeze(PROP_ASSETS.map(([url, position, , , radius]) => Object.freeze({
    url,
    position: Object.freeze({ x: position[0], y: position[1], z: position[2] }),
    radius
})));

export function createSocialColliderGrid(colliders, cellSize = 12, padding = 1) {
    const size = Math.max(1, Number(cellSize) || 12);
    const margin = Math.max(0, Number(padding) || 0);
    const cells = new Map();
    const key = (x, z) => `${x}:${z}`;
    for (const collider of colliders) {
        const center = collider.pos || collider.position;
        const radius = Number(collider.radius) || 0;
        const minX = Number.isFinite(collider.minX) ? collider.minX : center?.x - radius;
        const maxX = Number.isFinite(collider.maxX) ? collider.maxX : center?.x + radius;
        const minZ = Number.isFinite(collider.minZ) ? collider.minZ : center?.z - radius;
        const maxZ = Number.isFinite(collider.maxZ) ? collider.maxZ : center?.z + radius;
        if (![minX, maxX, minZ, maxZ].every(Number.isFinite)) continue;
        for (let x = Math.floor((minX - margin) / size); x <= Math.floor((maxX + margin) / size); x++) {
            for (let z = Math.floor((minZ - margin) / size); z <= Math.floor((maxZ + margin) / size); z++) {
                const cellKey = key(x, z);
                const entries = cells.get(cellKey) || [];
                entries.push(collider);
                cells.set(cellKey, entries);
            }
        }
    }
    return {
        cellSize: size,
        query(position) {
            if (!Number.isFinite(position?.x) || !Number.isFinite(position?.z)) return [];
            return cells.get(key(Math.floor(position.x / size), Math.floor(position.z / size))) || [];
        }
    };
}

export function createSocialBoundaryColliders(bounds, thickness = 1.5) {
    const edge = Math.max(.5, Number(thickness) || 1.5);
    const outerMinX = bounds.minX - edge;
    const outerMaxX = bounds.maxX + edge;
    const outerMinZ = bounds.minZ - edge;
    const outerMaxZ = bounds.maxZ + edge;
    return [
        { minX: outerMinX, maxX: bounds.minX, minY: bounds.minY, maxY: bounds.maxY, minZ: outerMinZ, maxZ: outerMaxZ, invisibleBoundary: true },
        { minX: bounds.maxX, maxX: outerMaxX, minY: bounds.minY, maxY: bounds.maxY, minZ: outerMinZ, maxZ: outerMaxZ, invisibleBoundary: true },
        { minX: outerMinX, maxX: outerMaxX, minY: bounds.minY, maxY: bounds.maxY, minZ: outerMinZ, maxZ: bounds.minZ, invisibleBoundary: true },
        { minX: outerMinX, maxX: outerMaxX, minY: bounds.minY, maxY: bounds.maxY, minZ: bounds.maxZ, maxZ: outerMaxZ, invisibleBoundary: true }
    ];
}

function getSocialHubMap() {
    return SOCIAL_HUB_MAPS[SOCIAL_HUB_MAP_ID];
}

function normalizeMapMarker(value, bounds) {
    const position = value?.position || value;
    const normalize = (coordinate, min, max) => Number.isFinite(coordinate)
        ? Math.min(1, Math.max(0, (coordinate - min) / (max - min)))
        : null;
    const x = normalize(position?.x, bounds.minX, bounds.maxX);
    const z = normalize(position?.z, bounds.minZ, bounds.maxZ);
    return x === null || z === null ? null : { x, z };
}

export function getSocialLobbyMapState(player, presence) {
    const map = getSocialHubMap();
    return {
        bounds: map.bounds,
        player: normalizeMapMarker(player, map.bounds),
        visitors: (Array.isArray(presence) ? presence : []).flatMap(visitor => {
            const marker = normalizeMapMarker(visitor, map.bounds);
            return marker ? [{ id: visitor.id ?? null, name: visitor.name ?? null, local: Boolean(visitor.local), ...marker }] : [];
        })
    };
}

export function createSocialLobbyArena() {
    const map = getSocialHubMap();
    const layout = PLAZA_LAYOUT;
    const boundaries = createSocialBoundaryColliders(map.bounds);
    const blocks = layout.blocks.map(([x, z, halfWidth, halfDepth, topY, zone]) => ({
        minX: x - halfWidth, maxX: x + halfWidth, minY: -2, maxY: topY, minZ: z - halfDepth, maxZ: z + halfDepth, zone
    }));
    const props = SOCIAL_LOBBY_PROP_COLLIDERS.filter(prop => prop.radius > 0)
        .map(({ position, radius }) => ({ pos: position, radius, zone: 'decor' }));
    const collidables = [...boundaries, ...blocks, ...props];
    const grid = createSocialColliderGrid(collidables, 22);
    // Highest-first so a fast fall through several decks lands on the top one;
    // the ground shelf stays last as the fallback.
    const platforms = layout.blocks
        .map(([x, z, halfWidth, halfDepth, topY]) => ({ x, z, y: topY, halfWidth, halfDepth }))
        .sort((a, b) => b.y - a.y);
    platforms.push({ ...layout.platform });
    return {
        bounds: map.bounds,
        ceilingHeight: map.bounds.maxY,
        config: { name: `VOLLE Social Hub - ${map.name}`, zones: map.zones, lowGravity: false, slippery: false, gameplay: { sandTraction: 1 } },
        collidables,
        getNearbyCollidables: position => grid.query(position),
        platforms,
        jumpPads: [],
        getWaterAt(position) {
            if (!Number.isFinite(position?.x) || !Number.isFinite(position?.z)) return null;
            const pool = layout.pools.find(entry => position.x >= entry.minX && position.x <= entry.maxX && position.z >= entry.minZ && position.z <= entry.maxZ);
            return pool ? { kind: pool.kind || 'pool', surfaceY: pool.surfaceY, floorY: pool.floorY } : null;
        },
        getHazardAt: () => null,
        getPlayerSpawn: () => new THREE.Vector3(map.spawn.x, map.spawn.y, map.spawn.z)
    };
}

// ---------------------------------------------------------------------------
// Visual build. Palette: warm evening stone, teal/magenta neon, lit windows.
const PALETTE = Object.freeze({
    stone: 0xcbb89c, stoneDark: 0x8d7c69, trim: 0xf4ead8, metal: 0x4b5663, wood: 0x7a5236,
    leaf: 0x3f7d4a, leafLight: 0x6aa84f, trunk: 0x5b3a26, hedge: 0x2f6440, red: 0xe0464f, blue: 0x3f7ff0,
    teal: 0x35e8d6, magenta: 0xff4fb8, gold: 0xffc04d, warm: 0xffd59a, asphalt: 0x3a3d44
});

const SIGNS = Object.freeze([
    ['ARENA', { sub: 'FIND A MATCH', bg: '#101a2e', fg: '#7ff3ff', border: '#35e8d6', glow: '#35e8d6' }],
    ['VOLLE SHOP', { bg: '#2a0f22', fg: '#ffd1f0', border: '#ff4fb8', glow: '#ff4fb8' }],
    ['CASE VAULT', { bg: '#1d1430', fg: '#ffe08a', border: '#ffc04d', glow: '#ffc04d' }],
    ['GEM EXCHANGE', { bg: '#0d2230', fg: '#a8f0ff', border: '#4fd1ff', glow: '#4fd1ff' }],
    ['ARCADE', { bg: '#1a0b2e', fg: '#c9a6ff', border: '#9c5cff', glow: '#9c5cff' }],
    ['CITY CAFÉ', { bg: '#2c1a0c', fg: '#ffe2b8', border: '#ff9a3c', glow: '#ff9a3c' }],
    ['LOCKER', { sub: 'BOUTIQUE', bg: '#101820', fg: '#ffffff', border: '#35e8d6', glow: '#35e8d6' }],
    ['HALL OF FAME', { bg: '#1c1406', fg: '#ffd36b', border: '#ffc04d', glow: '#ffc04d' }],
    ['TARGET GALLERY', { bg: '#2a1006', fg: '#ffd0b0', border: '#ff7a3c', glow: '#ff7a3c' }],
    ['ROOFTOP RUN', { sub: 'START HERE', bg: '#0b1c2c', fg: '#bff5ff', border: '#35e8d6', glow: '#35e8d6' }],
    ['SKY DECK', { bg: '#0b1c2c', fg: '#ffffff', border: '#ff4fb8', glow: '#ff4fb8' }],
    ['SEASON 1', { sub: 'BATTLE PASS', bg: '#1d1430', fg: '#ffe08a', border: '#ffc04d', glow: '#ffc04d' }],
    ['VOLLE CITY', { bg: '#0b1626', fg: '#ffffff', border: '#35e8d6', glow: '#35e8d6' }],
    ['POOL', { bg: '#062a33', fg: '#9ff7ff', border: '#35e8d6', glow: '#35e8d6' }],
    ['LIVE STAGE', { bg: '#24061c', fg: '#ffd1f0', border: '#ff4fb8', glow: '#ff4fb8' }],
    ['WELCOME', { sub: 'PRESS E AT GLOWING RINGS', bg: '#0b1626', fg: '#ffffff', border: '#ffc04d', glow: '#ffc04d' }],
    ['RALLY COURT', { sub: 'KEEP IT UP TOGETHER', bg: '#0b2a30', fg: '#ffffff', border: '#ff9a3c', glow: '#ff7a3c' }]
]);
const SIGN_INDEX = Object.freeze(Object.fromEntries(SIGNS.map(([text], index) => [text, index])));

function createHubContext() {
    return { textures: [], time: { value: 0 }, animate: true, high: false };
}

function tiled(texture) {
    if (texture) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
}

function createHubMaterials(ctx) {
    const facadeMap = tiled(canvasTexture(ctx, 512, 512, (g, w, h) => paintFacade(g, w, h, false)));
    const facadeGlow = tiled(canvasTexture(ctx, 512, 512, (g, w, h) => paintFacade(g, w, h, true)));
    return {
        solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86, metalness: .04, flatShading: true }),
        facade: new THREE.MeshStandardMaterial({
            vertexColors: true, map: facadeMap, emissiveMap: facadeGlow, emissive: 0xffffff,
            emissiveIntensity: facadeGlow ? .85 : 0, roughness: .8
        }),
        glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }),
        water: animate(new THREE.MeshStandardMaterial({
            color: 0x2fb8d8, roughness: .12, metalness: .1, transparent: true, opacity: .82, depthWrite: false
        }), ctx, { mode: 'shimmer', amp: .12, speed: 1.4, freq: .55 })
    };
}

// One facade tile = 16 m x 16 m: four floors of four windows, about half lit so
// towers read as homes, not as a yellow grid. The top texel row is the roof
// colour (facadeBox samples it for roofs).
const LIT_WINDOWS = Object.freeze(['#ffbf6a', '', '#ffa850', '#1f3346', '', '#ffcf8a', '', '#5fb8c9', '#ffb45c', '', '#1f3346', '#ffbf6a', '', '#ff9d5c', '#ffd596', '']);
function paintFacade(g, w, h, glow) {
    g.fillStyle = glow ? '#000' : '#e9e1d2';
    g.fillRect(0, 0, w, h);
    const cell = w / 4;
    if (!glow) {
        g.fillStyle = '#d6ccba';
        for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 1);
        g.fillStyle = '#bfb39f';
        for (let row = 1; row <= 4; row++) g.fillRect(0, row * cell - 6, w, 6);
        g.fillStyle = '#4a4f57';
        g.fillRect(0, 0, w, 4);
    }
    for (let i = 0; i < 16; i++) {
        const x = (i % 4) * cell + 22;
        const y = Math.floor(i / 4) * cell + 26;
        if (glow) {
            g.fillStyle = LIT_WINDOWS[i] || '#0d1826';
            g.fillRect(x + 4, y + 4, 76, 70);
            continue;
        }
        g.fillStyle = '#5d5145';
        g.fillRect(x - 4, y - 4, 92, 86);
        g.fillStyle = '#2a4058';
        g.fillRect(x + 4, y + 4, 76, 70);
        g.fillStyle = '#5d5145';
        g.fillRect(x + 40, y + 4, 4, 70);
    }
}

// Painted city floor: one low-frequency layout texture (paths, plaza rings,
// lawns, district floors and baked contact shadows) multiplied by a tiled
// paving detail texture in the shader. One draw call for the whole ground.
const GROUND = Object.freeze({ minX: -78, maxX: 78, minZ: -70, maxZ: 70 });

function paintGroundLayout(g, size) {
    const sx = size / (GROUND.maxX - GROUND.minX);
    const sz = size / (GROUND.maxZ - GROUND.minZ);
    const X = x => (x - GROUND.minX) * sx;
    const Z = z => (z - GROUND.minZ) * sz;
    const rect = (x0, z0, x1, z1, fill) => { g.fillStyle = fill; g.fillRect(X(x0), Z(z0), (x1 - x0) * sx, (z1 - z0) * sz); };
    const circle = (x, z, r, fill, stroke = null, width = 1) => {
        g.beginPath();
        g.ellipse(X(x), Z(z), r * sx, r * sz, 0, 0, Math.PI * 2);
        if (fill) { g.fillStyle = fill; g.fill(); }
        if (stroke) { g.strokeStyle = stroke; g.lineWidth = width * sx; g.stroke(); }
    };
    rect(GROUND.minX, GROUND.minZ, GROUND.maxX, GROUND.maxZ, '#b9a68b');
    // Lawns.
    for (const [x0, z0, x1, z1] of [[-30, 20, -10, 48], [10, 20, 30, 48], [-32, -22, -12, 2], [12, -22, 32, 2], [-26, 46, -12, 66], [12, 46, 30, 66], [-76, -68, -66, 30], [66, -68, 76, -26]]) {
        rect(x0, z0, x1, z1, '#5d8c4e');
        rect(x0 + 1, z0 + 1, x1 - 1, z1 - 1, '#6b9a57');
    }
    // Welcome avenue + north avenue.
    rect(-8, 18, 8, 70, '#d8c7a8');
    rect(-7, -46, 7, -10, '#d8c7a8');
    for (let z = 22; z < 70; z += 4) rect(-8, z, 8, z + .25, '#c4b192');
    rect(-8, 18, -7, 70, '#8f7f6b'); rect(7, 18, 8, 70, '#8f7f6b');
    // Team stripes leading to the Arena Gate.
    rect(-6, -46, -5, -10, '#c8434b'); rect(5, -46, 6, -10, '#3f72d8');
    // Monument plaza.
    circle(0, 10, 23, '#cdbb9d');
    circle(0, 10, 23, null, '#8f7f6b', .8);
    circle(0, 10, 17, null, '#e8dcc6', 1.6);
    circle(0, 10, 11, '#d9cbb1', '#8f7f6b', .5);
    for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        g.beginPath();
        g.moveTo(X(Math.cos(a) * 11), Z(10 + Math.sin(a) * 11));
        g.lineTo(X(Math.cos(a) * 23), Z(10 + Math.sin(a) * 23));
        g.strokeStyle = i % 2 ? '#bca98b' : '#e9dcc4';
        g.lineWidth = .35 * sx;
        g.stroke();
    }
    // Rally Court: clay ring, blue floor, centre spot and a path from the avenue.
    const court = RALLY_COURT;
    rect(8, court.z - 3, court.x, court.z + 3, '#d8c7a8');
    circle(court.x, court.z, court.r + 1.8, '#d9694a');
    circle(court.x, court.z, court.r, '#2f7fa8', '#ffffff', .3);
    circle(court.x, court.z, court.r * .55, '#3b93bd', '#ffffff', .22);
    circle(court.x, court.z, 1.1, '#ffc04d', '#ffffff', .22);
    // Shop Street cobbles + east boulevard.
    rect(-50, -32, -36, 44, '#9a8670');
    for (let z = -32; z < 44; z += 2) rect(-50, z, -36, z + .12, '#86735e');
    rect(-44, -32, -42, 44, '#b5a083');
    rect(36, -24, 50, 34, '#a8957a');
    // Cross street linking districts.
    rect(-50, 2, 50, 18, '#c9b797');
    // District floors.
    rect(-66, -61, -24, -26, '#c48a5c');               // gallery clay
    rect(-60, -35, -28, -34.4, '#fff6e6');             // throw line
    rect(28, -66, 70, -26, '#2b4766');                 // parkour rubber
    circle(34, -30, 2.6, '#35e8d6');
    circle(34, -30, 1.8, '#2b4766');
    rect(32, 32, 52, 66, '#7a5236');                   // lounge deck
    for (let x = 32; x < 52; x += 1.2) rect(x, 32, x + .1, 66, '#5e3e28');
    rect(-66, 38, -28, 68, '#e1d8c6');                 // pool deck
    for (let x = -66; x < -28; x += 2) rect(x, 38, x + .08, 68, '#c8bfae');
    // Pose pad.
    circle(POSE_AREA.x, POSE_AREA.z, POSE_AREA.radius, '#ff4fb8');
    circle(POSE_AREA.x, POSE_AREA.z, POSE_AREA.radius - .6, '#3a1430');
    // Interact rings.
    for (const spot of SOCIAL_HUB_SPOTS) if (spot.id !== 'rally') circle(spot.x, spot.z, Math.min(spot.radius, 3.2), null, '#fff3cf', .35);
    // Contact shadows under every block (soft, baked).
    g.save();
    g.filter = 'blur(6px)';
    g.fillStyle = 'rgba(30,20,12,.42)';
    for (const [x, z, hw, hd, top] of PLAZA_BLOCKS) {
        if (top < 1) continue;
        const pad = Math.min(2.4, top * .25);
        g.fillRect(X(x - hw - pad * .4), Z(z - hd - pad * .4), (hw * 2 + pad) * sx, (hd * 2 + pad) * sz);
    }
    g.restore();
}

function paintPavingDetail(g, w, h) {
    g.fillStyle = '#d0d0d0';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
        const v = 190 + ((i * 97) % 60);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect((i * 73) % w, (i * 151) % h, 2 + i % 3, 2 + (i >> 2) % 3);
    }
    g.fillStyle = '#9c9c9c';
    for (let y = 0; y < h; y += h / 4) g.fillRect(0, y, w, 2);
    for (let row = 0; row < 4; row++) {
        for (let x = (row % 2) * (w / 8); x < w; x += w / 4) g.fillRect(x, row * h / 4, 2, h / 4);
    }
}

function createGround(ctx) {
    const layout = canvasTexture(ctx, 1024, 1024, (g, w) => paintGroundLayout(g, w));
    const detail = tiled(canvasTexture(ctx, 256, 256, paintPavingDetail, { srgb: false }));
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, map: layout, roughness: .92 });
    if (detail) {
        material.onBeforeCompile = shader => {
            shader.uniforms.uHubDetail = { value: detail };
            shader.fragmentShader = `uniform sampler2D uHubDetail;\n${shader.fragmentShader}`.replace(
                '#include <map_fragment>',
                '#include <map_fragment>\n    diffuseColor.rgb *= texture2D(uHubDetail, vMapUv * 60.0).rgb * 1.18;'
            );
        };
        material.customProgramCacheKey = () => 'volle-hub-ground';
    }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(GROUND.maxX - GROUND.minX, GROUND.maxZ - GROUND.minZ), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.name = 'volle-city-ground';
    mesh.receiveShadow = true;
    return mesh;
}

// --- static batch helpers ---------------------------------------------------
const box = (batch, w, h, d, x, y, z, color, opts = {}) => batch.add(new THREE.BoxGeometry(w, h, d), x, y, z, { ...opts, color });
const cyl = (batch, rTop, rBottom, h, x, y, z, color, segments = 8, opts = {}) => batch.add(new THREE.CylinderGeometry(rTop, rBottom, h, segments), x, y, z, { ...opts, color });

function addTree(solid, x, z, scale = 1, seed = 0) {
    cyl(solid, .28 * scale, .4 * scale, 3.2 * scale, x, 1.6 * scale, z, PALETTE.trunk, 6);
    const colors = [PALETTE.leaf, PALETTE.leafLight, 0x4f8f3e];
    solid.add(new THREE.IcosahedronGeometry(2.4 * scale, 0), x, 4.4 * scale, z, { color: colors[seed % 3], ry: seed });
    solid.add(new THREE.IcosahedronGeometry(1.7 * scale, 0), x + .9 * scale, 5.6 * scale, z - .4 * scale, { color: colors[(seed + 1) % 3], ry: seed * 2 });
}

function addPalm(solid, x, z, seed = 0) {
    for (let i = 0; i < 5; i++) cyl(solid, .22, .3, 1.5, x + i * .12, .75 + i * 1.4, z, PALETTE.trunk, 6, { rz: -.06 * i });
    for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + seed;
        box(solid, 3.6, .12, .9, x + .6 + Math.cos(a) * 1.6, 7.2, z + Math.sin(a) * 1.6, 0x3f8f45, { ry: -a, rz: -.35 });
    }
}

function addLamp(solid, glow, x, z, height = 6) {
    cyl(solid, .1, .16, height, x, height / 2, z, PALETTE.metal, 6);
    box(solid, .9, .18, .9, x, height + .05, z, PALETTE.metal);
    glow.add(new THREE.OctahedronGeometry(.42, 0), x, height - .32, z, { color: PALETTE.warm });
    LAMP_HEADS.push(x, height - .32, z);
}

// Soft halo on every street lamp: one additive point cloud, no real lights.
const LAMP_HEADS = [];
function createLampHalos(ctx) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(LAMP_HEADS.splice(0), 3));
    const map = canvasTexture(ctx, 64, 64, (g, w) => {
        const glow = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        glow.addColorStop(0, 'rgba(255,214,150,.95)');
        glow.addColorStop(.25, 'rgba(255,180,95,.4)');
        glow.addColorStop(1, 'rgba(255,150,70,0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, w, w);
    });
    const halos = new THREE.Points(geometry, new THREE.PointsMaterial({
        map, size: 5.5, sizeAttenuation: true, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
    }));
    halos.name = 'volle-city-lamp-halos';
    return halos;
}

function addBench(solid, x, z, ry = 0) {
    box(solid, 2.6, .14, .7, x, .55, z, PALETTE.wood, { ry });
    box(solid, 2.6, .5, .12, x - Math.sin(ry) * .32, .85, z - Math.cos(ry) * .32, PALETTE.wood, { ry });
    box(solid, .12, .5, .6, x - Math.cos(ry) * 1.1, .27, z + Math.sin(ry) * 1.1, PALETTE.metal, { ry });
    box(solid, .12, .5, .6, x + Math.cos(ry) * 1.1, .27, z - Math.sin(ry) * 1.1, PALETTE.metal, { ry });
}

function addSign(signs, atlas, text, x, y, z, ry, width = 8) {
    signs.add(new THREE.PlaneGeometry(width, width / 4), x, y, z, { ry, ...atlas.uv(SIGN_INDEX[text]) });
}

// Storefronts face +x (east) onto Shop Street.
function addShopStreet(batches, atlas) {
    const { solid, facade, glow, signs } = batches;
    const fronts = [
        ['CITY CAFÉ', 0xf0c9a0, 0xff9a3c], ['VOLLE SHOP', 0xf2d2e4, 0xff4fb8], ['CASE VAULT', 0xe3d6f0, 0xffc04d],
        ['GEM EXCHANGE', 0xcfe6f0, 0x4fd1ff], ['ARCADE', 0xd9cdf2, 0x9c5cff]
    ];
    PLAZA_BLOCKS.filter(block => block[5] === 'shops').forEach(([x, z, hw, hd, top], index) => {
        const [label, tint, neon] = fronts[index];
        facade.add(facadeBox(hw * 2, top, hd * 2, 16, 16), x, top / 2, z, { color: tint });
        const face = x + hw;
        box(solid, .3, 3.2, hd * 2 - 3, face + .15, 1.6, z, 0x2b2f36);               // shopfront frame
        glow.add(new THREE.PlaneGeometry(hd * 2 - 4, 2.6), face + .32, 1.7, z, { ry: Math.PI / 2, color: 0xc9925a }); // lit window
        // Window display: pedestals with the shop's colour of merchandise.
        for (const dz of [-hd + 3.2, hd - 3.2]) {
            box(solid, .9, .9, 1.4, face + .8, .45, z + dz, 0xf4ead8);
            solid.add(new THREE.IcosahedronGeometry(.45, 1), face + .8, 1.35, z + dz, { color: neon });
            glow.add(new THREE.BoxGeometry(.92, .06, 1.42), face + .8, .92, z + dz, { color: neon });
        }
        box(solid, .3, 2.6, 1.6, face + .34, 1.3, z, 0x1b1e24);                       // door
        box(solid, 2.8, .25, hd * 2 - 1.5, face + 1.3, 3.75, z, neon, { rz: -.28 });  // awning
        glow.add(new THREE.BoxGeometry(.12, .12, hd * 2 - 1.5), face + 2.65, 3.4, z, { color: neon });
        glow.add(new THREE.BoxGeometry(.18, .18, hd * 2), face + .1, top - .1, z, { color: neon }); // roof neon
        addSign(signs, atlas, label, face + .34, 5.6, z, Math.PI / 2, Math.min(9, hd * 2 - 2));
    });
    // Bunting across the street + lamps along both kerbs.
    for (let z = -26; z <= 38; z += 16) {
        addBunting(glow, [-49.6, 7.2, z], [-37, 6.2, z + 6], { count: 12, sag: 1, size: .7, colors: [PALETTE.teal, PALETTE.magenta, PALETTE.gold, 0xffffff] });
    }
    for (let z = -28; z <= 40; z += 11) addLamp(solid, glow, -37, z, 5.5);
}

function addLockerAndHall(batches, atlas) {
    const { solid, facade, glow, signs } = batches;
    const [x, z, hw, hd, top] = PLAZA_BLOCKS.find(block => block[5] === 'locker');
    facade.add(facadeBox(hw * 2, top, hd * 2, 16, 16), x, top / 2, z, { color: 0xd8e6ea });
    const face = x - hw;
    glow.add(new THREE.PlaneGeometry(hd * 2 - 2, 5.2), face - .05, 3, z, { ry: -Math.PI / 2, color: 0xbff5ff }); // glass front
    box(solid, .4, .4, hd * 2, face - .2, 5.8, z, PALETTE.metal);
    glow.add(new THREE.BoxGeometry(.2, .2, hd * 2), face - .3, top - .1, z, { color: PALETTE.teal });
    addSign(signs, atlas, 'LOCKER', face - .32, 7.6, z, -Math.PI / 2, 9);
    // Mannequin plinth.
    const plinth = PLAZA_BLOCKS.find(block => block[5] === 'locker' && block[4] < 1);
    box(solid, plinth[2] * 2, plinth[4], plinth[3] * 2, plinth[0], plinth[4] / 2, plinth[1], PALETTE.trim);
    glow.add(new THREE.BoxGeometry(plinth[2] * 2 + .1, .08, plinth[3] * 2 + .1), plinth[0], plinth[4] + .02, plinth[1], { color: PALETTE.teal });

    // Hall of Fame: stone board with gold trim; the leaderboard canvas is a
    // separate live mesh (see _buildLeaderboard).
    const hall = PLAZA_BLOCKS.find(block => block[5] === 'hall');
    box(solid, hall[2] * 2, hall[4], hall[3] * 2, hall[0], hall[4] / 2, hall[1], 0x3a3550);
    box(solid, hall[2] * 2 + .6, .5, hall[3] * 2 + .6, hall[0], hall[4], hall[1], PALETTE.gold);
    glow.add(new THREE.BoxGeometry(.1, .14, hall[3] * 2), hall[0] - hall[2] - .06, .35, hall[1], { color: PALETTE.gold });
    addSign(signs, atlas, 'HALL OF FAME', hall[0] - hall[2] - .08, 8.75, hall[1], -Math.PI / 2, 9);
    for (const dz of [-9.6, 9.6]) {
        cyl(solid, .55, .7, 9, hall[0], 4.5, hall[1] + dz, PALETTE.trim, 10);
        glow.add(new THREE.SphereGeometry(.5, 10, 8), hall[0], 9.4, hall[1] + dz, { color: PALETTE.gold });
    }
}

function addArenaGate(batches, atlas) {
    const { solid, glow, signs } = batches;
    solid.add(wallWithOpening(34, 22, 3, { kind: 'horseshoe', ow: 16, oh: 17 }), 0, 0, -48, { color: 0xd9cdb6 });
    box(solid, 36, 1.4, 3.6, 0, 22.5, -48, PALETTE.stoneDark);
    for (const side of [-1, 1]) {
        const color = side < 0 ? PALETTE.red : PALETTE.blue;
        box(solid, 4, 12, .2, side * 12.5, 12, -46.35, color);                        // team banners
        glow.add(new THREE.BoxGeometry(4, .25, .1), side * 12.5, 6, -46.2, { color: side < 0 ? 0xff6b74 : 0x6fa8ff });
        glow.add(new THREE.BoxGeometry(.3, 21, .3), side * 8.4, 10.5, -46.4, { color: PALETTE.teal });
        // Colonnade with lanterns.
        box(solid, 9, 6, 2, side * 21.5, 3, -49, 0xc4b496);
        box(solid, 9.6, .5, 2.6, side * 21.5, 6.2, -49, PALETTE.stoneDark);
        for (const dx of [-3.5, 0, 3.5]) glow.add(new THREE.OctahedronGeometry(.35, 0), side * 21.5 + dx, 4.6, -47.9, { color: PALETTE.warm });
    }
    addSign(signs, atlas, 'ARENA', 0, 19.6, -46.4, 0, 12);
    // The stadium beyond the gate: the city's biggest landmark.
    const bowl = new THREE.CylinderGeometry(46, 40, 24, 28, 1, true);
    solid.add(bowl, 0, 12, -128, { color: 0x8794a6 });
    glow.add(new THREE.CylinderGeometry(46.4, 46.4, 1.2, 28, 1, true), 0, 22, -128, { color: PALETTE.teal });
    glow.add(new THREE.CylinderGeometry(43.5, 43.5, .8, 28, 1, true), 0, 12, -128, { color: PALETTE.magenta });
    for (const [x, z] of [[-38, -96], [38, -96], [-52, -140], [52, -140]]) {
        cyl(solid, .6, .9, 34, x, 17, z, PALETTE.metal, 6);
        glow.add(new THREE.BoxGeometry(5, 2.2, 1), x, 35, z, { color: 0xf6fbff });
    }
}

function addMonument(batches, atlas) {
    const { solid, glow, signs } = batches;
    const [x, z, hw, hd, top] = PLAZA_BLOCKS.find(block => block[5] === 'plaza');
    box(solid, hw * 2, top, hd * 2, x, top / 2, z, 0xe6dcc8);
    box(solid, hw * 2 + .8, .3, hd * 2 + .8, x, .15, z, PALETTE.stoneDark);
    cyl(solid, .9, 1.6, 9, x, top + 4.5, z, 0xf4ead8, 4, { ry: Math.PI / 4 });
    glow.add(new THREE.TorusGeometry(hw + .25, .08, 4, 24), x, top + .02, z, { rx: Math.PI / 2, color: PALETTE.gold });
    for (const ry of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const dx = Math.sin(ry) * (hw + .03);
        const dz = Math.cos(ry) * (hd + .03);
        addSign(signs, atlas, 'SEASON 1', x + dx, .75, z + dz, ry, 4.2);
    }
    // Splash fountain ring (water lives in the water batch).
    for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        box(solid, 3.2, .5, .7, x + Math.cos(a) * 8.6, .25, z + Math.sin(a) * 8.6, 0xd9cdb6, { ry: -a + Math.PI / 2 });
    }
}

function addTrainingYard(batches, atlas) {
    const { solid, glow, signs } = batches;
    const [x, z, hw, hd, top] = PLAZA_BLOCKS.find(block => block[5] === 'training');
    box(solid, hw * 2, top, hd * 2, x, top / 2, z, 0x9b5a3c);
    box(solid, hw * 2 + .6, .4, hd * 2 + .6, x, top, z, PALETTE.trim);
    glow.add(new THREE.BoxGeometry(hw * 2, .15, .1), x, .9, z + hd + .06, { color: 0xff7a3c });
    addSign(signs, atlas, 'TARGET GALLERY', x, top - 1.3, z + hd + .08, 0, 12);
    // Side fences.
    for (const fx of [-66, -24]) {
        for (let fz = -60; fz <= -36; fz += 3) cyl(solid, .1, .1, 1.3, fx, .65, fz, PALETTE.wood, 5);
        box(solid, .12, .12, 24, fx, 1.1, -48, PALETTE.wood);
    }
    for (const fz of [-58, -46, -38]) addLamp(solid, glow, -25, fz, 5);
}

function addRooftopRun(batches, atlas) {
    const { solid, facade, glow, signs } = batches;
    const tower = ROOFTOP_TOWER;
    facade.add(facadeBox(tower.halfWidth * 2, tower.topY, tower.halfDepth * 2, 16, 16), tower.x, tower.topY / 2, tower.z, { color: 0xc9d6e6 });
    // Sky Deck railing + neon edge.
    for (const [dx, dz, w, d] of [[0, -8, 16, .2], [0, 8, 16, .2], [-8, 0, .2, 16], [8, 0, .2, 16]]) {
        glow.add(new THREE.BoxGeometry(w + .1, .12, d + .1), tower.x + dx, tower.topY + 1, tower.z + dz, { color: PALETTE.magenta });
        box(solid, w, .9, d, tower.x + dx, tower.topY + .45, tower.z + dz, PALETTE.metal);
    }
    addSign(signs, atlas, 'SKY DECK', tower.x, tower.topY - 1.6, tower.z + tower.halfDepth + .06, 0, 9);
    box(solid, tower.halfWidth * 2 - .4, .08, tower.halfDepth * 2 - .4, tower.x, tower.topY + .04, tower.z, 0x2b4766);
    glow.add(new THREE.RingGeometry(2.6, 3, 24), tower.x, tower.topY + .1, tower.z, { rx: -Math.PI / 2, color: PALETTE.gold });
    PARKOUR_STEPS.forEach(([x, z, hw, hd, top], index) => {
        box(solid, hw * 2, .5, hd * 2, x, top - .25, z, index % 2 ? 0x3d6fa8 : 0x4a86c4);
        glow.add(new THREE.BoxGeometry(hw * 2 + .06, .08, hd * 2 + .06), x, top - .02, z, { color: index === PARKOUR_STEPS.length - 1 ? PALETTE.gold : PALETTE.teal });
        cyl(solid, .12, .12, top - .5, x, (top - .5) / 2, z, PALETTE.metal, 5);
    });
    addSign(signs, atlas, 'ROOFTOP RUN', 30.9, 3.4, -30, -Math.PI / 2, 5);
    cyl(solid, .12, .12, 2.6, 30.8, 1.3, -31.6, PALETTE.metal, 5);
    cyl(solid, .12, .12, 2.6, 30.8, 1.3, -28.4, PALETTE.metal, 5);
}

function addPoolAndStage(batches, atlas) {
    const { solid, glow, signs } = batches;
    for (const [x, z, hw, hd, top, zone] of PLAZA_BLOCKS) {
        if (zone === 'pool') box(solid, hw * 2, top, hd * 2, x, top / 2, z, 0xf1ece0);
    }
    const pool = PLAZA_POOLS[0];
    box(solid, pool.maxX - pool.minX, .4, pool.maxZ - pool.minZ, (pool.minX + pool.maxX) / 2, pool.floorY, (pool.minZ + pool.maxZ) / 2, 0x4fc3d9);
    addSign(signs, atlas, 'POOL', -47, 3.2, 62.2, Math.PI, 5);
    box(solid, .2, 3, .2, -47, 1.5, 62.2, PALETTE.metal);
    for (const [x, z] of [[-64, 42], [-64, 62], [-30, 40], [-30, 64], [-70, 52]]) addPalm(solid, x, z, x + z);
    // Live Stage.
    const deck = PLAZA_BLOCKS.find(block => block[5] === 'stage' && block[4] < 2);
    const wall = PLAZA_BLOCKS.find(block => block[5] === 'stage' && block[4] > 2);
    box(solid, deck[2] * 2, deck[4], deck[3] * 2, deck[0], deck[4] / 2, deck[1], 0x2a2230);
    glow.add(new THREE.BoxGeometry(.1, .1, deck[3] * 2), deck[0] - deck[2] - .05, deck[4] - .05, deck[1], { color: PALETTE.magenta });
    box(solid, wall[2] * 2, wall[4], wall[3] * 2, wall[0], wall[4] / 2, wall[1], 0x1c1824);
    for (let i = 0; i < 7; i++) {
        glow.add(new THREE.PlaneGeometry(.35, 6.5), wall[0] - wall[2] - .02, 4.6, wall[1] - 7.5 + i * 2.5, { ry: -Math.PI / 2, color: i % 2 ? PALETTE.magenta : PALETTE.teal });
    }
    addSign(signs, atlas, 'LIVE STAGE', wall[0] - wall[2] - .04, 7.9, wall[1], -Math.PI / 2, 10);
    // Truss.
    for (const dz of [-9.5, 9.5]) cyl(solid, .2, .2, 9.5, deck[0] - 5.5, 4.75, deck[1] + dz, PALETTE.metal, 6);
    box(solid, .5, .5, 19.4, deck[0] - 5.5, 9.4, deck[1], PALETTE.metal);
    for (let i = 0; i < 6; i++) glow.add(new THREE.ConeGeometry(.35, .6, 6), deck[0] - 5.5, 8.9, deck[1] - 7.5 + i * 3, { rx: Math.PI, color: i % 2 ? 0xfff0c0 : PALETTE.magenta });
}

function addWelcomeArch(batches, atlas) {
    const { solid, glow, signs } = batches;
    solid.add(wallWithOpening(22, 10, 2, { kind: 'horseshoe', ow: 14, oh: 8.6 }), 0, 0, 64, { color: 0xe2d6c0 });
    glow.add(new THREE.BoxGeometry(22.2, .2, 2.2), 0, 10.05, 64, { color: PALETTE.teal });
    addSign(signs, atlas, 'VOLLE CITY', 0, 9, 62.95, Math.PI, 9);
    addSign(signs, atlas, 'VOLLE CITY', 0, 9, 65.05, 0, 9);
    addSign(signs, atlas, 'WELCOME', -11.5, 3.1, 44, .5, 5);
    box(solid, .16, 2.4, .16, -13.6, 1.2, 43.1, PALETTE.metal);
    box(solid, .16, 2.4, .16, -9.4, 1.2, 44.9, PALETTE.metal);
    // Flower planters along the avenue.
    const flowers = [0xff6f91, 0xffc04d, 0xb46bff, 0xffffff];
    for (let z = 22; z <= 58; z += 6) {
        for (const side of [-1, 1]) {
            if (side > 0 && Math.abs(z - RALLY_COURT.z) < 8) continue; // the court opens onto the avenue
            box(solid, 1.4, .6, 3.6, side * 10.8, .3, z, 0x8d7c69);
            for (let i = 0; i < 5; i++) solid.add(new THREE.IcosahedronGeometry(.32, 0), side * (10.5 + (i % 2) * .6), .75, z - 1.4 + i * .7, { color: flowers[(i + z) % 4] });
        }
    }
}

function addRallyCourt(batches, atlas) {
    const { solid, glow, signs } = batches;
    const { x, z, r } = RALLY_COURT;
    // Eight light masts with a string of bulbs between them; open to the avenue.
    const masts = [];
    for (let i = 0; i < 8; i++) {
        const a = (i + .5) / 8 * Math.PI * 2;
        const mast = [x + Math.cos(a) * (r + 1.2), 6.4, z + Math.sin(a) * (r + 1.2)];
        masts.push(mast);
        cyl(solid, .1, .16, 6.4, mast[0], 3.2, mast[2], PALETTE.trim, 6);
        glow.add(new THREE.SphereGeometry(.3, 8, 6), mast[0], 6.6, mast[2], { color: i % 2 ? PALETTE.magenta : PALETTE.teal });
    }
    masts.forEach((from, i) => {
        const to = masts[(i + 1) % masts.length];
        for (let k = 1; k < 7; k++) {
            const t = k / 7;
            glow.add(new THREE.OctahedronGeometry(.13, 0), from[0] + (to[0] - from[0]) * t, 6.4 - Math.sin(Math.PI * t) * .9, from[2] + (to[2] - from[2]) * t, { color: PALETTE.warm });
        }
    });
    for (const [dz, ry] of [[-r - 1.6, 0], [r + 1.6, Math.PI]]) {
        addSign(signs, atlas, 'RALLY COURT', x, 4.2, z + dz + (ry ? -.08 : .08), ry, 7);
        addSign(signs, atlas, 'RALLY COURT', x, 4.2, z + dz - (ry ? -.08 : .08), Math.PI - ry, 7);
        for (const dx of [-3.2, 3.2]) cyl(solid, .1, .1, 5, x + dx, 2.5, z + dz, PALETTE.metal, 6);
    }
}

// An airship over the Arena Gate: the landmark you see from everywhere.
function addAirship(batches, atlas) {
    const { solid, glow, signs } = batches;
    const [x, y, z] = [-34, 46, -78];
    solid.add(new THREE.SphereGeometry(1, 20, 12), x, y, z, { sx: 19, sy: 6, sz: 6, color: 0xf6e7d2 });
    solid.add(new THREE.SphereGeometry(1, 20, 12), x, y - .1, z, { sx: 17, sy: 6.15, sz: 4, color: PALETTE.red });
    box(solid, 8, 2, 2.4, x, y - 6.6, z, PALETTE.metal);
    glow.add(new THREE.BoxGeometry(7, .7, 2.5), x, y - 6.4, z, { color: PALETTE.warm });
    for (const [dy, dz, h, d] of [[4, 0, 5, .4], [-4, 0, 5, .4], [0, 4, .4, 5], [0, -4, .4, 5]]) box(solid, 5, h, d, x - 16.5, y + dy, z + dz, PALETTE.blue);
    addSign(signs, atlas, 'VOLLE CITY', x + 1, y + .4, z + 6.35, 0, 17);
}

function addCityDressing(batches) {
    const { solid, glow } = batches;
    // Avenue lamps and plaza ring lamps.
    for (let z = 24; z <= 60; z += 9) { addLamp(solid, glow, -9.2, z); if (z !== 33) addLamp(solid, glow, 9.2, z); }
    for (let z = -40; z <= -14; z += 9) { addLamp(solid, glow, -8.4, z); addLamp(solid, glow, 8.4, z); }
    for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 + Math.PI / 8;
        addLamp(solid, glow, Math.cos(a) * 21, 10 + Math.sin(a) * 21, 6.5);
        addBench(solid, Math.cos(a + Math.PI / 8) * 19, 10 + Math.sin(a + Math.PI / 8) * 19, -(a + Math.PI / 8) - Math.PI / 2);
    }
    for (const x of [-48, -38, 38, 48]) addLamp(solid, glow, x, 10, 6);
    // Trees in lawns and along the edges.
    const trees = [[-26, 26], [-14, 40], [31, 45], [13, 47], [-28, -16], [-14, -18], [28, -14], [14, -20],
        [-20, 60], [22, 60], [-72, -60], [-72, -20], [-72, 16], [71, -60], [71, -36], [70, 8], [30, 8], [-30, 8]];
    trees.forEach(([x, z], i) => addTree(solid, x, z, .9 + (i % 3) * .15, i));
    // Perimeter: hedge line at the play bounds, a kerb and street ring outside.
    const b = PLAZA_BOUNDS;
    for (const [x, z, w, d] of [[0, b.minZ - .6, b.maxX * 2 + 2, 1.2], [0, b.maxZ + .6, b.maxX * 2 + 2, 1.2], [b.minX - .6, 0, 1.2, b.maxZ * 2], [b.maxX + .6, 0, 1.2, b.maxZ * 2]]) {
        box(solid, w, 1.5, d, x, .75, z, PALETTE.hedge);
    }
    box(solid, 420, .1, 420, 0, -.3, 0, PALETTE.asphalt); // well below y=0: a 1 cm gap z-fought the ground at phone DPR
}

// Skyline ring outside the bounds: big lit-window towers give the plaza a city
// around it. Seeded so screenshots and draw budgets are stable.
function addSkyline(batches) {
    const { facade, glow } = batches;
    let seed = 1337;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const tints = [0xd7cdbf, 0xc6d0dc, 0xe6c9b4, 0xbfc7d6, 0xd9d2e8, 0xc9dccb];
    for (let i = 0; i < 46; i++) {
        const a = i / 46 * Math.PI * 2 + rand() * .05;
        const ring = 104 + rand() * 46;
        const x = Math.cos(a) * ring * 1.05;
        const z = Math.sin(a) * ring;
        if (z < -80 && Math.abs(x) < 60) continue; // keep the stadium clear
        const w = 14 + rand() * 18;
        const d = 14 + rand() * 18;
        const h = 18 + rand() * rand() * 70;
        facade.add(facadeBox(w, h, d, 16, 16), x, h / 2, z, { ry: -a, color: tints[i % tints.length] });
        if (h > 40) glow.add(new THREE.BoxGeometry(1, 1, 1), x, h + .6, z, { color: i % 2 ? 0xff4040 : PALETTE.teal });
    }
}

function createSky() {
    return new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { sunDirection: { value: new THREE.Vector3(.27, .33, -.9).normalize() } },
        vertexShader: 'varying vec3 vDir; void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `varying vec3 vDir;uniform vec3 sunDirection;
void main(){float h=clamp(vDir.y,-.2,1.);
vec3 horizon=vec3(1.,.62,.36);vec3 mid=vec3(.93,.42,.50);vec3 top=vec3(.12,.16,.44);
float s=max(dot(vDir,sunDirection),0.);
vec3 c=mix(horizon,mid,smoothstep(.02,.24,h));c=mix(c,vec3(.45,.28,.58),smoothstep(.2,.42,h));c=mix(c,top,smoothstep(.36,.85,h));
c+=vec3(1.,.62,.25)*pow(s,7.)*.38;c=mix(c,vec3(1.,.93,.72),smoothstep(.9955,.9968,s));
vec2 q=vDir.xz/(h+.22);float cloud=sin(q.x*2.1+sin(q.y*1.7))*sin(q.y*3.1+q.x*.6+sin(q.x*1.3)*1.4);
c=mix(c,mix(vec3(1.,.72,.55),vec3(1.,.55,.6),h*2.),smoothstep(.35,.9,cloud)*smoothstep(.04,.2,h)*(1.-smoothstep(.55,.9,h))*.55);
float star=step(.9975,fract(sin(dot(floor(vDir*140.),vec3(12.9,78.2,37.7)))*43758.5));c+=star*smoothstep(.45,.8,h)*.7;
gl_FragColor=vec4(c,1.);}`
    }));
}

function createPortal(time) {
    const material = new THREE.ShaderMaterial({
        uniforms: { uTime: time },
        side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `varying vec2 vUv;uniform float uTime;
void main(){vec2 p=(vUv-vec2(.5,.42))*vec2(1.,1.1);float r=length(p);float a=atan(p.y,p.x);
float sw=.5+.5*sin(a*5.+r*22.-uTime*3.2);vec3 c=mix(vec3(.12,.55,1.),vec3(.95,.35,1.),sw);
c=mix(c,vec3(.75,1.,1.),(1.-smoothstep(0.,.3,r))*.45);gl_FragColor=vec4(c,1.);}`
    });
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(17, 18), material);
    portal.position.set(0, 9, -48);
    portal.name = 'volle-city-arena-portal';
    return portal;
}

function createTargetTexture(ctx) {
    return canvasTexture(ctx, 128, 128, (g, w) => {
        const rings = ['#ffffff', '#e0464f', '#ffffff', '#e0464f', '#ffc04d'];
        rings.forEach((color, i) => {
            g.beginPath();
            g.arc(w / 2, w / 2, w / 2 * (1 - i * .2), 0, Math.PI * 2);
            g.fillStyle = color;
            g.fill();
        });
    });
}

// Leaderboard board: drawn on its own canvas so updates never re-upload the
// sign atlas.
function drawHallBoard(g, w, h, { entries = [], offline = false, records = {}, bests = {} } = {}) {
    g.fillStyle = '#16142a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffc04d';
    g.lineWidth = 8;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.lineWidth = 2;
    g.strokeRect(w / 2, 36, 0, 292);
    const mid = w / 2 + 32;
    const line = (text, x, y, font, color, align = 'left') => {
        g.font = `${font} Arial, sans-serif`;
        g.fillStyle = color;
        g.textAlign = align;
        g.fillText(text, x, y);
    };
    line('TOP PLAYERS', 44, 74, '900 42px', '#ffd36b');
    const rows = entries.slice(0, 5);
    if (!rows.length) line(offline ? 'Rankings offline right now.' : 'Play Ranked to claim a spot!', 44, 126, '700 28px', '#c7c2e0');
    rows.forEach((entry, i) => {
        const y = 124 + i * 44;
        line(`#${entry.rank ?? i + 1}`, 44, y, '700 30px', ['#ffd36b', '#e3e7f0', '#e0a070', '#c7c2e0', '#c7c2e0'][i]);
        line(String(entry.displayName || entry.name || 'Player').slice(0, 13), 108, y, '700 30px', '#ffffff');
        line(`${Number(entry.elo) || 0}`, w / 2 - 28, y, '700 30px', '#9fe7ff', 'right');
    });
    line('TODAY IN THE CITY', mid, 74, '900 42px', '#7ff3ff');
    [['Rally court', bests.rally, ' hits'], ['Target gallery', bests.gallery, ' pts'], ['Rooftop run', bests.rooftop, ' s']].forEach(([label, best, unit], i) => {
        const y = 124 + i * 72;
        line(label, mid, y, '700 26px', '#c7c2e0');
        line(best ? `${best.v}${unit}` : 'open', w - 44, y, '900 30px', best ? '#ffd36b' : '#8f8aa8', 'right');
        line(best ? String(best.name).slice(0, 26) : 'Be the first today', mid, y + 32, '700 28px', best ? '#ffffff' : '#8f8aa8');
    });
    line('YOUR CITY RECORDS', 44, 376, '900 34px', '#ff9ad8');
    const rooftop = Number.isFinite(records.rooftopBest) ? `${records.rooftopBest.toFixed(2)} s` : '-';
    const hunt = records.hunt?.streak ? `${records.hunt.streak} day${records.hunt.streak === 1 ? '' : 's'}` : '-';
    line(`Gallery best  ${records.galleryBest || 0}`, 44, 416, '700 28px', '#ffffff');
    line(`Rooftop run  ${rooftop}`, 44, 452, '700 28px', '#ffffff');
    line(`Hunt streak  ${hunt}`, mid, 416, '700 28px', '#ffffff');
    line(`City stars  ★ ${records.stars || 0}`, mid, 452, '700 28px', '#ffffff');
}

function createNameplate(name, npc = false) {
    if (typeof document === 'undefined' || !THREE.Sprite || !THREE.CanvasTexture) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.font = '800 46px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const width = Math.min(500, g.measureText(name).width + 56);
    g.fillStyle = npc ? 'rgba(70, 14, 48, .86)' : 'rgba(3, 18, 30, .82)';
    g.beginPath();
    g.roundRect?.(256 - width / 2, 12, width, 72, 36);
    g.fill();
    g.fillStyle = npc ? '#ffb3dc' : '#ffffff';
    g.fillText(name, 256, 50, 470);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.scale.set(2.9, .54, 1);
    sprite.position.set(0, 2.45, 0);
    sprite.renderOrder = 5;
    return sprite;
}

function disposeObjectResources(...roots) {
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    for (const root of roots) {
        root?.traverse?.(child => {
            if (child.geometry) geometries.add(child.geometry);
            for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
                if (!material) continue;
                materials.add(material);
                for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
            }
        });
    }
    textures.forEach(texture => texture.dispose?.());
    materials.forEach(material => material.dispose?.());
    geometries.forEach(geometry => geometry.dispose?.());
}

// Bakes a loaded model into batches: flat-colour materials become vertex
// colours in `colorBatch`; textured materials share one batch per texture
// (atlasKey: every GLB of a kit loads its own copy of the same colormap).
function bakeModel(root, colorBatch, textureBatches, atlasKey = '') {
    root.updateMatrixWorld(true);
    root.traverse(child => {
        if (!child.isMesh || !child.geometry) return;
        const material = Array.isArray(child.material) ? child.material[0] : child.material;
        const geometry = child.geometry.clone().applyMatrix4(child.matrixWorld);
        if (material?.map) {
            const key = atlasKey || material.map.source?.uuid || material.map.uuid;
            if (!textureBatches.has(key)) textureBatches.set(key, { batch: new GeoBatch(), material });
            textureBatches.get(key).batch.add(geometry);
        } else {
            colorBatch.add(geometry, 0, 0, 0, { color: material?.color?.getHex?.() ?? 0xcccccc });
        }
    });
}

const GALLERY = Object.freeze({ wallZ: -61.9, lineZ: -34.4, duration: 30, minX: -60, maxX: -28, cooldown: .3 });
const ROOFTOP_TIMEOUT = 150;
const COACH_HOME = Object.freeze([RALLY_COURT.x + 5, 1.7, RALLY_COURT.z - 5]);
const NAMEPLATE_RANGE = 45;
const PRESENCE_MS = 100; // server/hub-room.js TICK_MS

export class SocialLobby {
    constructor(renderer, player, options = {}) {
        this.renderer = renderer;
        this.scene = renderer?.scene;
        this.player = player;
        this.onAssetProgress = options.onAssetProgress || null;
        this.onPoseArea = options.onPoseArea || null;
        this.drivePlayer = options.drivePlayer !== false;
        this.onPresence = options.onPresence || (() => {});
        this.onAction = options.onAction || (() => {});
        this.onHud = options.onHud || (() => {});
        this.onToast = options.onToast || (() => {});
        this.onRallyHit = options.onRallyHit || (() => {});
        this.onScore = options.onScore || (() => {});
        this.records = options.records || null;
        this.fetchLeaderboard = options.fetchLeaderboard || null;
        this.root = new THREE.Group();
        this.root.name = 'social-lobby';
        this.root.visible = false;
        this.active = false;
        this.mapId = SOCIAL_HUB_MAP_ID;
        this.arena = createSocialLobbyArena();
        this.arenas = { [SOCIAL_HUB_MAP_ID]: this.arena };
        this.mixers = [];
        this.visitors = new Map();
        this.characterTemplates = [];
        this._savedArena = null;
        this._elapsed = 0;
        this._presenceDirty = true;
        this._insidePoseArea = false;
        this._disposed = false;
        this._waterMeshes = [];
        this._spot = null;
        this._hudKey = '';
        this._gallery = null;
        this._rooftop = null;
        this._rally = null;
        this._rallyWant = 0;
        this._selfId = null;
        this._call = null;
        this._cityBests = {};
        this._huntDay = null;
        this._boundaryColliders = this.arena.collidables.filter(collider => collider.invisibleBoundary);
        this._mapBlocks = Object.freeze(this.arena.collidables.filter(collider => Number.isFinite(collider.minX) && !collider.invisibleBoundary));
        this._buildPlazaWorld();
        this.scene?.add(this.root);
        this._assetLoadPromise = null;
        this.ready = Promise.resolve();
    }

    _buildPlazaWorld() {
        const world = new THREE.Group();
        world.name = 'warrball-volle-city';
        const ctx = createHubContext();
        this._artCtx = ctx;
        const materials = createHubMaterials(ctx);
        this._hubMaterials = materials;
        const batches = {
            solid: new GeoBatch({ colors: true }),
            facade: new GeoBatch({ colors: true }),
            glow: new GeoBatch({ colors: true }),
            signs: new GeoBatch(),
            water: new GeoBatch()
        };
        const atlas = signAtlas(ctx, 4, 5, 512, 128, (g, index, x, y, w, h) => {
            const [text, style] = SIGNS[index] || ['', {}];
            paintSign(g, x, y, w, h, text, style);
        });

        world.add(createGround(ctx));
        addShopStreet(batches, atlas);
        addLockerAndHall(batches, atlas);
        addArenaGate(batches, atlas);
        addMonument(batches, atlas);
        addTrainingYard(batches, atlas);
        addRooftopRun(batches, atlas);
        addPoolAndStage(batches, atlas);
        addWelcomeArch(batches, atlas);
        addRallyCourt(batches, atlas);
        addAirship(batches, atlas);
        addCityDressing(batches);
        addSkyline(batches);

        const pool = PLAZA_POOLS[0];
        batches.water.add(new THREE.PlaneGeometry(pool.maxX - pool.minX, pool.maxZ - pool.minZ), (pool.minX + pool.maxX) / 2, pool.surfaceY, (pool.minZ + pool.maxZ) / 2, { rx: -Math.PI / 2 });
        batches.water.add(new THREE.RingGeometry(3.2, 8.3, 28), 0, .32, 10, { rx: -Math.PI / 2 });

        this._propBatch = new GeoBatch({ colors: true });
        const named = (mesh, name) => { if (mesh) { mesh.name = name; world.add(mesh); } return mesh; };
        named(batches.solid.build(materials.solid), 'volle-city-solid');
        named(batches.facade.build(materials.facade), 'volle-city-facades');
        named(batches.glow.build(materials.glow), 'volle-city-neon');
        named(batches.signs.build(new THREE.MeshBasicMaterial({ map: atlas.texture, toneMapped: false })), 'volle-city-signs');
        const water = named(batches.water.build(materials.water), 'volle-city-water');
        if (water) {
            water.renderOrder = 2;
            water.userData.waterBaseY = 0;
            this._waterMeshes.push(water);
        }

        world.add(createPortal(ctx.time), createLampHalos(ctx));
        this._buildMonumentCrystal(world);
        this._buildGallery(world);
        this._buildHunt(world);
        this._buildRally(world);
        this._buildSpotPins(world);
        this._buildLeaderboard(world);

        world.add(createSky());
        // The renderer's sun + ambient already light the scene; one warm/cool
        // hemisphere sets the evening mood. No point lights: neon is unlit.
        world.add(new THREE.HemisphereLight(0xffd2b0, 0x3a4a66, .55));
        this.root.add(world);
        this.mapWorlds = { [SOCIAL_HUB_MAP_ID]: world };
        this.plazaWorld = world;
    }

    _buildMonumentCrystal(world) {
        const batch = new GeoBatch({ colors: true });
        batch.add(new THREE.OctahedronGeometry(2, 0), 0, 0, 0, { sy: 1.5, color: 0xffd36b });
        batch.add(new THREE.TorusGeometry(3.4, .14, 4, 32), 0, 0, 0, { rx: Math.PI / 2, color: 0x35e8d6 });
        const crystal = batch.build(new THREE.MeshBasicMaterial({ toneMapped: false }));
        crystal.position.set(0, 14.2, 10);
        crystal.name = 'volle-city-season-crystal';
        world.add(crystal);
        this._crystal = crystal;
    }

    _buildGallery(world) {
        const texture = createTargetTexture(this._artCtx);
        const targets = new THREE.InstancedMesh(new THREE.CircleGeometry(GALLERY_TARGET_RADIUS, 24), new THREE.MeshBasicMaterial({ map: texture, color: 0xffffff }), 8);
        targets.name = 'volle-city-gallery-targets';
        this._galleryTargets = [];
        for (let i = 0; i < 8; i++) {
            const moving = i >= 5;
            this._galleryTargets.push({ baseX: -56 + (i % 5) * 6 + (moving ? 3 : 0), y: moving ? 6.2 : 2.6 + (i % 2) * 1.6, x: 0, moving, phase: i * 1.7, flash: 0 });
        }
        world.add(targets);
        const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.38, 1), new THREE.MeshBasicMaterial({ color: 0xff7a3c, toneMapped: false }));
        ball.visible = false;
        ball.name = 'volle-city-gallery-ball';
        world.add(ball);
        this._galleryMesh = targets;
        this._galleryBall = { mesh: ball, active: false, velocity: new THREE.Vector3(), life: 0 };
        this._matrix = new THREE.Matrix4();
        this._quat = new THREE.Quaternion();
        this._vec = new THREE.Vector3();
        this._scale = new THREE.Vector3();
        this._layoutGalleryTargets(0);
    }

    _layoutGalleryTargets(time) {
        const mesh = this._galleryMesh;
        if (!mesh) return;
        for (let i = 0; i < this._galleryTargets.length; i++) {
            const target = this._galleryTargets[i];
            target.x = target.moving ? target.baseX + Math.sin(time * 1.3 + target.phase) * 4 : target.baseX;
            const pop = 1 + Math.max(0, target.flash) * .6;
            this._vec.set(target.x, target.y, GALLERY.wallZ);
            this._scale.set(pop, pop, pop);
            mesh.setMatrixAt(i, this._matrix.compose(this._vec, this._quat.identity(), this._scale));
        }
        mesh.instanceMatrix.needsUpdate = true;
    }

    // Rally Court ball + landing marker (server/hub-room.js decides every flight).
    _buildRally(world) {
        const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.42, 2), new THREE.MeshStandardMaterial({ color: 0xff7a3c, emissive: 0xff5a1c, emissiveIntensity: .55, roughness: .5, flatShading: true }));
        const marker = new THREE.Mesh(new THREE.RingGeometry(.82, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }));
        ball.name = 'volle-city-rally-ball';
        marker.name = 'volle-city-rally-marker';
        marker.rotation.x = -Math.PI / 2;
        marker.position.y = .06;
        ball.visible = marker.visible = false;
        world.add(ball, marker);
        this._rallyMesh = { ball, marker };
    }

    _buildHunt(world) {
        const orbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.55, 1), new THREE.MeshBasicMaterial({ color: 0xffd36b, toneMapped: false }), HUB_HUNT_COUNT);
        const beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(.12, .45, 14, 6, 1, true), new THREE.MeshBasicMaterial({
            color: 0xffd36b, transparent: true, opacity: .22, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending
        }), HUB_HUNT_COUNT);
        orbs.name = 'volle-city-hunt-orbs';
        beams.name = 'volle-city-hunt-beams';
        orbs.frustumCulled = beams.frustumCulled = false;
        world.add(orbs, beams);
        this._hunt = { orbs, beams, spots: [], found: new Set() };
    }

    _refreshHunt() {
        const day = hubDayKey();
        if (day === this._huntDay) return;
        this._huntDay = day;
        const record = this._readRecords().hunt;
        this._hunt.spots = huntSpotsForDay(day);
        this._hunt.found = new Set(record?.day === day ? record.found || [] : []);
    }

    _layoutHunt(time) {
        const { orbs, beams, spots, found } = this._hunt;
        for (let i = 0; i < HUB_HUNT_COUNT; i++) {
            const index = spots[i];
            const spot = HUNT_SPOTS[index];
            const visible = spot && !found.has(index);
            const s = visible ? 1 : 0;
            this._quat.setFromAxisAngle(this._vec.set(0, 1, 0), time * 1.6 + i);
            this._vec.set(spot?.[0] || 0, (spot?.[1] || 0) + Math.sin(time * 2 + i) * .18, spot?.[2] || 0);
            orbs.setMatrixAt(i, this._matrix.compose(this._vec, this._quat, this._scale.set(s, s, s)));
            this._vec.y = (spot?.[1] || 0) + 6.5;
            beams.setMatrixAt(i, this._matrix.compose(this._vec, this._quat.identity(), this._scale.set(s, s, s)));
        }
        orbs.instanceMatrix.needsUpdate = true;
        beams.instanceMatrix.needsUpdate = true;
    }

    // Floating diamonds over every interactive spot, bobbing on the GPU.
    _buildSpotPins(world) {
        const pins = new GeoBatch({ colors: true });
        for (const spot of SOCIAL_HUB_SPOTS) {
            const activity = ['gallery', 'rooftop', 'rally'].includes(spot.action);
            const y = spot.id === 'monument' ? 3.4 : spot.id === 'arena' ? 3.6 : spot.id === 'rally' ? 9 : spot.id === 'hall' ? 1 : 3;
            pins.add(new THREE.OctahedronGeometry(.42, 0), spot.x, y, spot.z, { sy: 1.6, color: activity ? 0xff9a3c : 0x7ff3ff });
        }
        const material = animate(new THREE.MeshBasicMaterial({ toneMapped: false }), this._artCtx, { mode: 'bob', amp: .25, speed: 2.2 });
        const mesh = pins.build(material);
        if (mesh) { mesh.name = 'volle-city-spot-pins'; world.add(mesh); }
    }

    _buildLeaderboard(world) {
        if (typeof document === 'undefined') return;
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 480;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const hall = PLAZA_BLOCKS.find(block => block[5] === 'hall');
        const board = new THREE.Mesh(new THREE.PlaneGeometry(15, 7), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
        board.position.set(hall[0] - hall[2] - .07, 4.15, hall[1]);
        board.rotation.y = -Math.PI / 2;
        board.name = 'volle-city-hall-board';
        world.add(board);
        this._board = { canvas, texture, data: { entries: [], offline: false } };
        this._drawBoard();
    }

    _drawBoard() {
        const board = this._board;
        const g = board?.canvas.getContext('2d');
        if (!g) return;
        drawHallBoard(g, board.canvas.width, board.canvas.height, { ...board.data, records: this._readRecords(), bests: this._cityBests });
        board.texture.needsUpdate = true;
    }

    async refreshLeaderboard() {
        if (!this._board || typeof this.fetchLeaderboard !== 'function') return;
        try {
            const result = await this.fetchLeaderboard();
            this._board.data = { entries: result?.ok ? result.entries || [] : [], offline: !result?.ok };
        } catch {
            this._board.data = { entries: [], offline: true };
        }
        if (!this._disposed) this._drawBoard();
    }

    _readRecords() {
        try { return this.records?.load?.() || {}; } catch { return {}; }
    }

    _recordEvent(event) {
        const before = this._readRecords();
        const after = applyHubRecord(before, event);
        try { this.records?.save?.(after); } catch {}
        this._drawBoard();
        return { before, after };
    }

    async _loadAssets() {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const total = CHARACTER_ASSETS.length + PROP_ASSETS.length + 1;
        let loaded = 0;
        const complete = value => {
            loaded++;
            this.onAssetProgress?.({ loaded, total, progress: loaded / total });
            return value;
        };
        // One fetch per distinct file; every placement reuses the parsed scene.
        const cache = new Map();
        const load = url => {
            if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
            return cache.get(url);
        };
        const textureBatches = new Map();
        const characterJobs = CHARACTER_ASSETS.map((url, index) => load(url)
            .then(gltf => this._installCharacter(gltf, index)).catch(() => null).then(complete));
        const propJobs = PROP_ASSETS.map(([url, position, scale, rotationY]) => load(url).then(gltf => {
            if (this._disposed) return;
            const model = gltf.scene;
            model.position.set(...position);
            model.scale.setScalar(scale);
            model.rotation.set(0, rotationY, 0);
            bakeModel(model, this._propBatch, textureBatches, url.slice(0, url.lastIndexOf('/')));
        }).catch(() => null).then(complete));
        const chestJob = load(CHEST_ASSET).then(gltf => this._installChest(gltf)).catch(() => null).then(complete);
        await Promise.allSettled([...characterJobs, ...propJobs, chestJob]);
        if (this._disposed) return this;
        const props = this._propBatch.build(this._hubMaterials.solid);
        if (props) { props.name = 'volle-city-props'; this.plazaWorld.add(props); }
        for (const { batch, material } of textureBatches.values()) {
            const mesh = batch.build(material);
            if (mesh) { mesh.name = 'volle-city-kit-props'; this.plazaWorld.add(mesh); }
        }
        this._installMannequins();
        for (const visitor of this.visitors.values()) this._dress(visitor);
        return this;
    }

    loadAssets() {
        if (!this._assetLoadPromise) this._assetLoadPromise = this._loadAssets();
        this.ready = this._assetLoadPromise;
        return this._assetLoadPromise;
    }

    selectMap() {
        const map = getSocialHubMap();
        this.mapId = map.id;
        if (this.player && this.active) this.player.arena = this.arena;
        this._presenceDirty = true;
        return map;
    }

    _installCharacter(gltf, index) {
        if (this._disposed) return;
        this.characterTemplates[index] = { scene: gltf.scene, body: createCharacterTemplate(gltf) };
    }

    // Locker window mannequins: each character merged into one mesh.
    _installMannequins() {
        for (const [x, y, z, ry, index] of MANNEQUINS) {
            const template = this.characterTemplates[index % Math.max(1, this.characterTemplates.length)];
            if (!template?.scene) continue;
            const model = template.scene.clone(true);
            model.position.set(x, y, z);
            model.rotation.set(0, ry, 0);
            model.scale.setScalar(1.7);
            const batches = new Map();
            bakeModel(model, new GeoBatch({ colors: true }), batches);
            for (const { batch, material } of batches.values()) {
                const mesh = batch.build(material);
                if (mesh) { mesh.name = 'volle-city-mannequin'; this.plazaWorld.add(mesh); }
            }
        }
    }

    _installChest(gltf) {
        if (this._disposed) return;
        const chest = gltf.scene;
        chest.position.set(ROOFTOP_TOWER.x, ROOFTOP_TOWER.topY, ROOFTOP_TOWER.z);
        chest.scale.setScalar(2.4);
        chest.name = 'volle-city-sky-chest';
        this.plazaWorld.add(chest);
        const open = gltf.animations?.find(clip => /open/i.test(clip.name));
        if (open && THREE.AnimationMixer) {
            const mixer = new THREE.AnimationMixer(chest);
            const action = mixer.clipAction(open);
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
            this.mixers.push(mixer);
            this._chest = { action, model: chest };
        }
    }

    enter(spawn) {
        if (this._disposed || this.active) return false;
        const map = this.selectMap();
        this.active = true;
        this.root.visible = true;
        this._savedArena = this.player?.arena || null;
        if (this.player) {
            this.player.arena = this.arena;
            const target = spawn?.isVector3 ? spawn : new THREE.Vector3(spawn?.x ?? map.spawn.x, spawn?.y ?? map.spawn.y, spawn?.z ?? map.spawn.z);
            this.player.position.copy(target);
            this.player.velocity?.set(0, 0, 0);
            this.player.verticalVel = 0;
            this.player.onGround = true;
            this.player.alive = true;
            if (this.player.euler) { this.player.euler.x = .05; this.player.euler.y = 0; }
            this.player.camera?.position.copy(this.player.position);
        }
        this._huntDay = null;
        this._spot = null;
        this._hudKey = '';
        this._presenceDirty = true;
        this.setVisitor('coach', { name: 'Coach Volli', skin: 1, p: [...COACH_HOME, 0] });
        this._emitPresence();
        void this.refreshLeaderboard();
        return true;
    }

    exit() {
        if (!this.active) return false;
        this.active = false;
        this.root.visible = false;
        this._gallery = null;
        this._rooftop = null;
        this.setOnline(null);
        this._galleryBall && (this._galleryBall.active = this._galleryBall.mesh.visible = false);
        this.onHud(null);
        if (this.player && this._savedArena) this.player.arena = this._savedArena;
        this._savedArena = null;
        return true;
    }

    update(dt = 0) {
        if (!this.active || this._disposed) return;
        const step = Math.min(Math.max(Number(dt) || 0, 0), .1);
        this._elapsed += step;
        this._artCtx.time.value = this._elapsed;
        if (this.drivePlayer) this.player?.update?.(step);
        for (const mixer of this.mixers) mixer.update(step);
        const position = this.player?.getPosition?.() || this.player?.position;
        if (position) {
            const inside = Math.hypot(position.x - POSE_AREA.x, position.z - POSE_AREA.z) < POSE_AREA.radius;
            if (inside !== this._insidePoseArea) this.onPoseArea?.(inside);
            this._insidePoseArea = inside;
        }
        for (let i = 0; i < this._waterMeshes.length; i++) {
            const water = this._waterMeshes[i];
            water.position.y = (water.userData.waterBaseY ?? 0) + Math.sin(this._elapsed * 1.4 + i) * .025;
        }
        if (this._crystal) {
            this._crystal.rotation.y = this._elapsed * .6;
            this._crystal.position.y = 14.2 + Math.sin(this._elapsed * 1.1) * .4;
        }
        this._refreshHunt();
        if (position) {
            this._updateHunt(position);
            this._updateRooftop(position, step);
            this._updateRally(position, step);
            this._updateVisitors(position, step);
            if (this._chest) this._chest.model.visible = position.y > 10; // two draws, only seen from the deck
        }
        this._updateGallery(step, position);
        this._layoutHunt(this._elapsed);
        if (position) this._updateSpot(position);
        if (this._presenceDirty) this._emitPresence();
    }

    _updateSpot(position) {
        const feet = position.y - (this.player?.height || 1.7);
        let best = null;
        let bestDistance = Infinity;
        for (const spot of SOCIAL_HUB_SPOTS) {
            const distance = Math.hypot(position.x - spot.x, position.z - spot.z);
            if (distance < spot.radius && distance < bestDistance && feet < 3) {
                best = spot;
                bestDistance = distance;
            }
        }
        this._spot = best;
        this._emitHud();
    }

    _emitHud() {
        let prompt = null;
        let activity = null;
        if (this._gallery) {
            prompt = { label: 'TARGET GALLERY', hint: 'Aim and throw at the targets', button: 'Throw', key: 'E / Click' };
            activity = `TARGET GALLERY  ${Math.ceil(this._gallery.timeLeft)}s  ·  ${this._gallery.score} pts${this._gallery.streak > 1 ? `  ·  x${this._gallery.streak} streak` : ''}`;
        } else if (this._spot) {
            prompt = { label: this._spot.label, hint: this._spot.hint, button: this._spot.button, key: 'E' };
            if (this._spot.action === 'rally') Object.assign(prompt, this._rallyPrompt());
            else if (this._spot.action === 'play' && this._call) Object.assign(prompt, { hint: `${this._call.name} is waiting`, button: 'Join' });
            else if (this._spot.action === 'play' && this.visitors.size > 1) Object.assign(prompt, { hint: 'Everyone here gets an invite', button: 'Host' });
        }
        if (this._rooftop) activity = `ROOFTOP RUN  ${this._rooftop.time.toFixed(1)}s  ·  reach the Sky Deck`;
        if (this._rally && this._spot?.action === 'rally') activity = `RALLY  ${this._rally.n}${this._cityBests.rally ? `  ·  city best ${this._cityBests.rally.v}` : ''}`;
        const key = `${prompt?.label || ''}|${prompt?.hint || ''}|${prompt?.button || ''}|${activity || ''}`;
        if (key === this._hudKey) return;
        this._hudKey = key;
        this.onHud(prompt || activity ? { prompt, activity } : null);
    }

    // Returns true when the press was consumed (E key or touch button).
    interact() {
        if (!this.active) return false;
        if (this._gallery) return this._throwGalleryBall();
        const spot = this._spot;
        if (!spot) return false;
        if (spot.action === 'gallery') return this._startGallery();
        if (spot.action === 'rooftop') return this._startRooftop();
        if (spot.action === 'rally') return this._pressRally();
        if (spot.action === 'hunt-info') {
            const found = this._hunt.found.size;
            const streak = this._readRecords().hunt?.streak || 0;
            this.onToast(found >= HUB_HUNT_COUNT
                ? `Daily hunt complete! Streak: ${streak} day${streak === 1 ? '' : 's'}. New orbs tomorrow.`
                : `Daily hunt: ${found}/${HUB_HUNT_COUNT} golden orbs found. Look for the light beams around the city.`);
            return true;
        }
        this.onAction(spot.action, spot);
        return true;
    }

    // --- Target Gallery ------------------------------------------------------
    _startGallery() {
        this._gallery = { timeLeft: GALLERY.duration, score: 0, streak: 0, hits: 0, throws: 0, cooldown: 0 };
        this._rooftop = null;
        this.onToast('Target Gallery: 30 seconds. Stay behind the line, aim and throw (E / click / Throw).');
        this._emitHud();
        return true;
    }

    _throwGalleryBall() {
        const gallery = this._gallery;
        const ball = this._galleryBall;
        if (!gallery || gallery.cooldown > 0 || ball.active) return true;
        const position = this.player?.position;
        if (!position || position.z < GALLERY.lineZ) {
            this.onToast('Step back behind the white line to throw.');
            return true;
        }
        const camera = this.player.camera;
        const direction = this._vec;
        if (camera?.getWorldDirection) camera.getWorldDirection(direction);
        else direction.set(0, 0, -1);
        ball.mesh.position.copy(position);
        ball.mesh.position.y -= .25;
        ball.velocity.copy(direction).multiplyScalar(46);
        ball.active = true;
        ball.mesh.visible = true;
        ball.life = 0;
        gallery.throws++;
        gallery.lastHit = false;
        gallery.cooldown = GALLERY.cooldown;
        return true;
    }

    _updateGallery(step, position) {
        const gallery = this._gallery;
        for (const target of this._galleryTargets || []) target.flash = Math.max(0, target.flash - step * 3);
        this._layoutGalleryTargets(this._elapsed);
        const ball = this._galleryBall;
        if (ball?.active) {
            ball.life += step;
            ball.velocity.y -= 12 * step;
            const prevZ = ball.mesh.position.z;
            ball.mesh.position.addScaledVector(ball.velocity, step);
            const p = ball.mesh.position;
            if (prevZ > GALLERY.wallZ && p.z <= GALLERY.wallZ) this._resolveGalleryHit(p);
            if (p.z <= GALLERY.wallZ || p.y < 0 || ball.life > 2.5) {
                ball.active = false;
                ball.mesh.visible = false;
                if (gallery && !gallery.lastHit) gallery.streak = 0;
            }
        }
        if (!gallery) return;
        gallery.cooldown = Math.max(0, gallery.cooldown - step);
        gallery.timeLeft -= step;
        const away = position && (position.x < GALLERY.minX - 8 || position.x > GALLERY.maxX + 8 || position.z > -18);
        if (gallery.timeLeft <= 0 || away) this._finishGallery(away);
        else this._emitHud();
    }

    _resolveGalleryHit(point) {
        const gallery = this._gallery;
        if (!gallery) return;
        let best = null;
        let bestDistance = Infinity;
        for (const target of this._galleryTargets) {
            const distance = Math.hypot(point.x - target.x, point.y - target.y);
            if (distance < bestDistance) { best = target; bestDistance = distance; }
        }
        const points = scoreGalleryHit(bestDistance, best?.moving, gallery.streak);
        gallery.lastHit = points > 0;
        if (!points) { gallery.streak = 0; return; }
        gallery.streak++;
        gallery.hits++;
        gallery.score += points;
        best.flash = 1;
        if (!best.moving) best.baseX = GALLERY.minX + 2 + ((best.baseX - GALLERY.minX + 7.3 * gallery.hits) % (GALLERY.maxX - GALLERY.minX - 4));
    }

    _finishGallery(abandoned = false) {
        const gallery = this._gallery;
        this._gallery = null;
        if (!gallery) return;
        if (abandoned) {
            this.onToast('Target Gallery cancelled — you left the yard.');
        } else {
            const { before } = this._recordEvent({ type: 'gallery', score: gallery.score });
            if (gallery.score) this.onScore('gallery', gallery.score);
            const best = gallery.score > (Number(before.galleryBest) || 0);
            this.onToast(`Target Gallery: ${gallery.score} pts, ${gallery.hits}/${gallery.throws} hits.${best ? ' NEW PERSONAL BEST!' : ` Best: ${before.galleryBest || 0}`}`);
        }
        this._emitHud();
    }

    // --- Rooftop Run ---------------------------------------------------------
    _startRooftop() {
        this._gallery = null;
        this._rooftop = { time: 0, climbed: false };
        this.onToast('Rooftop Run! Jump up the blue steps to the Sky Deck. Touching the ground resets the run.');
        this._emitHud();
        return true;
    }

    _updateRooftop(position, step) {
        const run = this._rooftop;
        if (!run) return;
        run.time += step;
        const feet = position.y - (this.player?.height || 1.7);
        if (feet > 1) run.climbed = true;
        const tower = ROOFTOP_TOWER;
        const onRoof = feet >= tower.topY - .1
            && Math.abs(position.x - tower.x) <= tower.halfWidth && Math.abs(position.z - tower.z) <= tower.halfDepth;
        if (onRoof) {
            this._rooftop = null;
            const { before, after } = this._recordEvent({ type: 'rooftop', time: run.time });
            this.onScore('rooftop', run.time);
            const pb = !Number.isFinite(before.rooftopBest) || run.time < before.rooftopBest;
            const star = (after.stars || 0) > (before.stars || 0);
            this._chest?.action?.reset().play();
            this.onToast(`Sky Deck reached in ${run.time.toFixed(2)}s!${pb ? ' NEW PERSONAL BEST!' : ''}${star ? ' Daily chest: +1 City Star ★' : ''}`);
        } else if ((feet < .15 && run.climbed) || run.time > ROOFTOP_TIMEOUT) {
            this._rooftop = null;
            this.onToast('Rooftop Run reset — you touched the ground. Head back to the start pad.');
        }
        this._emitHud();
    }

    // --- Daily orb hunt -------------------------------------------------------
    _updateHunt(position) {
        const hunt = this._hunt;
        if (!hunt) return;
        for (const index of hunt.spots) {
            if (hunt.found.has(index)) continue;
            const [x, y, z] = HUNT_SPOTS[index];
            if (Math.hypot(position.x - x, position.y - .8 - y, position.z - z) > 1.9) continue;
            hunt.found.add(index);
            const { after } = this._recordEvent({ type: 'orb', spot: index });
            const count = hunt.found.size;
            this.onToast(count >= HUB_HUNT_COUNT
                ? `All ${HUB_HUNT_COUNT} golden orbs found! +1 City Star ★ · Streak ${after.hunt?.streak || 1}`
                : `Golden orb ${count}/${HUB_HUNT_COUNT} found!`);
        }
    }

    getSpots() { return SOCIAL_HUB_SPOTS; }

    getActivityState() {
        return {
            gallery: this._gallery ? { ...this._gallery } : null,
            rooftop: this._rooftop ? { ...this._rooftop } : null,
            hunt: {
                spots: [...(this._hunt?.spots || [])],
                found: [...(this._hunt?.found || [])],
                positions: (this._hunt?.spots || []).map(index => [...HUNT_SPOTS[index]])
            },
            spot: this._spot?.id || null
        };
    }

    // --- Rally Court ---------------------------------------------------------
    setRally(message) {
        this._rally = message.over ? null : { ...message, k: 0, at: performance.now() };
        this._rallyWant = 0;
        const { ball, marker } = this._rallyMesh;
        ball.visible = marker.visible = Boolean(this._rally);
        if (!this._rally) return;
        marker.position.x = message.to[0];
        marker.position.z = message.to[1];
        marker.material.color.set(message.w === this._selfId ? PALETTE.gold : message.w === 'coach' ? PALETTE.magenta : PALETTE.teal);
        this.visitors.get(message.by)?.body?.gesture('attack-melee-right', .5);
        if (message.w === 'coach') this._moveVisitor(this.visitors.get('coach'), [message.to[0], 1.7, message.to[1]], message.ms * .85);
    }

    isOnCourt() {
        const position = this.player?.position;
        return Boolean(position) && Math.hypot(position.x - RALLY_COURT.x, position.z - RALLY_COURT.z) < RALLY_COURT.r + 1;
    }

    _rallyPrompt() {
        if (!this._selfId) return { hint: 'Needs a connection to the city', button: 'Offline' };
        if (!this._rally) return { hint: this.visitors.size > 1 ? 'Pass it around' : 'Play with Coach Volli', button: 'Serve' };
        if (this._rally.w === this._selfId) return { hint: 'Yours! Reach the gold ring', button: 'HIT!' };
        return { hint: `Ball to ${this.visitors.get(this._rally.w)?.group.userData.displayName || 'a teammate'}`, button: 'Hit' };
    }

    // A press up to .35 s early still counts: it fires when the hit window opens.
    _pressRally() {
        if (this._selfId) {
            if (this._rally) this._rallyWant = .35;
            else this.onRallyHit(this.player?.euler?.y || 0);
        }
        return true;
    }

    _updateRally(position, step) {
        const rally = this._rally;
        if (!rally) return;
        rally.k = (performance.now() - rally.at) / rally.ms; // wall clock: the server's flight does not wait for slow frames
        const { ball, marker } = this._rallyMesh;
        const at = rallyBallAt(rally, rally.k);
        ball.position.set(at.x, Math.max(.4, at.y), at.z);
        ball.rotation.x += step * 6;
        marker.scale.setScalar(.8 + Math.max(0, 1 - rally.k) * 2.4);
        this._rallyWant -= step;
        if (this._rallyWant > 0 && rally.k >= RALLY_COURT.open + .03 && rally.by !== this._selfId
            && Math.hypot(position.x - rally.to[0], position.z - rally.to[1]) < RALLY_COURT.reach) {
            this._rallyWant = 0;
            this.onRallyHit(this.player?.euler?.y || 0);
        }
    }

    // --- Other people in the city ------------------------------------------------
    // selfId: this client's id in the online room, null while solo.
    setOnline(selfId, { call = null, bests = {} } = {}) {
        this._selfId = selfId;
        this.setCall(call);
        this.setCityBests(bests);
        this.setRally({ over: true });
        for (const id of [...this.visitors.keys()]) if (id !== 'coach') this.removeVisitor(id);
    }

    setCall(call) { this._call = call; }

    setCityBests(bests) {
        this._cityBests = bests;
        this._drawBoard();
    }

    // state: { name, skin, p: [x, eyeY, z, yaw] | null }. Unplaced visitors stay hidden.
    setVisitor(id, state) {
        let visitor = this.visitors.get(id);
        if (!visitor) {
            const group = new THREE.Group();
            group.name = `visitor-${id}`;
            group.visible = false;
            group.userData.displayName = String(state.name || 'Player').slice(0, 24);
            const nameplate = createNameplate(group.userData.displayName, id === 'coach');
            if (nameplate) group.add(nameplate);
            visitor = { group, nameplate, body: null, skin: Number(state.skin) || 0, from: null, to: null, t: 0, ms: PRESENCE_MS, speed: 0 };
            this.root.add(group);
            this.visitors.set(id, visitor);
            this._dress(visitor);
            this._presenceDirty = true;
        }
        if (state.p) this._moveVisitor(visitor, state.p);
        return visitor.group;
    }

    _dress(visitor) {
        const template = this.characterTemplates[visitor.skin % CHARACTER_ASSETS.length]?.body;
        if (visitor.body || !template) return;
        visitor.body = new HubCharacter(template);
        visitor.body.addTo(visitor.group);
    }

    // Glide from wherever the visitor is drawn now to the new pose.
    _moveVisitor(visitor, [x, y, z, yaw = visitor.to?.yaw || 0], ms = PRESENCE_MS * 1.2) {
        const { position, rotation } = visitor.group;
        const to = { x, y: y - (this.player?.height || 1.7), z, yaw };
        const jump = !visitor.to || Math.hypot(to.x - position.x, to.z - position.z) > 14;
        visitor.from = jump ? to : { x: position.x, y: position.y, z: position.z, yaw: rotation.y };
        Object.assign(visitor, { to, t: 0, ms });
        visitor.group.visible = true;
    }

    _updateVisitors(position, step) {
        for (const visitor of this.visitors.values()) {
            const { from, to, group, nameplate, body } = visitor;
            if (!to) continue;
            const old = { x: group.position.x, z: group.position.z };
            visitor.t = Math.min(1, visitor.t + step * 1000 / visitor.ms);
            const k = visitor.t;
            group.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, from.z + (to.z - from.z) * k);
            const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
            group.rotation.y = from.yaw + turn * k;
            const speed = step > 0 ? Math.hypot(group.position.x - old.x, group.position.z - old.z) / step : 0;
            visitor.speed += (Math.min(speed, 20) - visitor.speed) * Math.min(1, step * 8);
            const distance = Math.hypot(group.position.x - position.x, group.position.z - position.z);
            if (nameplate) {
                nameplate.visible = distance < NAMEPLATE_RANGE;
                const size = Math.min(2.6, Math.max(1, distance * .11)); // stays readable across the plaza
                nameplate.scale.set(2.9 * size, .54 * size, 1);
            }
            body?.update(step, visitor.speed);
        }
    }

    playEmote(id, emoteId) {
        const visitor = this.visitors.get(id);
        visitor?.body?.gesture(emoteClip(emoteId), 1.6);
        return visitor?.group || null;
    }

    removeVisitor(id) {
        const visitor = this.visitors.get(id);
        if (!visitor) return false;
        this.root.remove(visitor.group);
        visitor.body?.dispose(); // geometry and material belong to the shared template
        visitor.nameplate?.material.map.dispose();
        visitor.nameplate?.material.dispose();
        this.visitors.delete(id);
        this._presenceDirty = true;
        return true;
    }

    // Real players only: the coach is part of the city, not of its population.
    getPresence() {
        return [...this.visitors].filter(([id, visitor]) => id !== 'coach' && visitor.to).map(([id, visitor]) => ({
            id, local: false, name: visitor.group.userData.displayName,
            position: { x: visitor.group.position.x, y: visitor.group.position.y, z: visitor.group.position.z }
        }));
    }

    getMapBlocks() { return this._mapBlocks; }

    _emitPresence() {
        this._presenceDirty = false;
        this.onPresence(this.getPresence());
    }

    dispose() {
        if (this._disposed) return;
        this.exit();
        this._disposed = true;
        this.scene?.remove(this.root);
        disposeObjectResources(this.root, ...this.characterTemplates.map(template => template?.scene));
        for (const template of this.characterTemplates) template?.body.geometry.dispose();
        this.root.clear();
        this.visitors.clear();
        this.mixers.length = 0;
        this.characterTemplates.length = 0;
        this._waterMeshes.length = 0;
        this._crystal = null;
    }
}
