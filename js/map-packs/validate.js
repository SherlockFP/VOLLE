// validate.js — pure map-pack validator (tests/map-packs.test.mjs runs it over
// every pack). Returns a list of human-readable problems; [] = valid.
// Kept out of js/map-packs/index.js so runtime code never ships it.
import { MAP_LIMITS, isSafeText } from '../map-config.js';
import {
    DYNAMIC_TYPES, HAZARD_MIN_WARN, HAZARD_MAX_DAMAGE, elementFootprints, sampleTimes
} from '../map-dynamics.js';

export const MAX_PACK_DRAW_CALLS = 120;
export const CENTER_LANE_HALF_WIDTH = 2.5; // |x| < this stays free of static cover
export const SPAWN_CLEARANCE = 2.5;
// Column styles arena.js knows how to draw (unknown block styles fall back to
// a cabinet; unknown column styles would not render).
export const PACK_COLUMN_STYLES = Object.freeze([
    'stone', 'vent', 'stack', 'ruin', 'ruin-broken', 'pylon', 'well', 'mast', 'stone-lantern'
]);
export const PACK_PARKOUR_STYLES = Object.freeze(['wood', 'stone', 'container', 'pad', 'ice', 'block']);
const COLOR_FIELDS = ['floorRed', 'floorBlue', 'wallColor', 'skyTop', 'skyBottom', 'fogColor'];

const inRange = (value, [min, max]) => Number.isFinite(value) && value >= min && value <= max;

// Same depth rule as arena.js playerSpawnDepth / getPlayerSpawn (rows of 8).
export function packSpawnPoints(map) {
    const configured = Number(map?.gameplay?.playerSpawnZ);
    const depth = Number.isFinite(configured)
        ? Math.min(Math.abs(configured), map.courtLength / 2 - 3)
        : map.courtLength / 3;
    const points = [];
    for (let index = 0; index < 8; index++) {
        const side = index % 2 === 0 ? 1 : -1;
        const x = index === 0 ? 0 : side * Math.floor((index + 1) / 2) * 6;
        points.push({ x, z: -depth }, { x, z: depth });
    }
    return points;
}

// Planar footprints of the static layout: {x, z, hw, hd, style, height}.
export function layoutFootprints(layout) {
    const out = [];
    for (const c of layout?.columns || []) out.push({ kind: 'column', x: c.x, z: c.z, hw: c.radius, hd: c.radius, style: c.style, height: c.height });
    for (const b of layout?.blocks || []) out.push({ kind: 'block', x: b.x, z: b.z, hw: b.halfWidth, hd: b.halfDepth, style: b.style, height: b.height });
    return out;
}

const key = f => [f.kind || f.type || '', f.style || '', f.hw, f.hd, f.height ?? '', f.x.toFixed(2), f.z.toFixed(2)].join('|');
const mirrored = f => ({ ...f, z: f.z === 0 ? 0 : -f.z });

function symmetric(list) {
    const keys = new Map();
    for (const f of list) keys.set(key(f), (keys.get(key(f)) || 0) + 1);
    return list.every(f => keys.get(key(mirrored(f))) === keys.get(key(f)));
}

function touchesSpawn(f, spawns) {
    return spawns.some(s => Math.abs(s.x - f.x) < f.hw + SPAWN_CLEARANCE && Math.abs(s.z - f.z) < f.hd + SPAWN_CLEARANCE);
}

export function validateMapPack(pack, { takenIds = [] } = {}) {
    const errors = [];
    const err = text => errors.push(`${pack?.id || '?'}: ${text}`);
    if (!pack || typeof pack !== 'object') return ['pack is not an object'];
    if (!Object.isFrozen(pack)) err('pack object must be frozen');
    if (!/^[a-z][a-z0-9_]{2,40}$/.test(pack.id || '')) err('id must be snake_case [a-z0-9_]');
    if (takenIds.includes(pack.id)) err('id collides with an existing map');
    for (const lang of ['en', 'tr']) {
        const name = pack.name?.[lang];
        if (typeof name !== 'string' || !name.trim() || !isSafeText(name) || name.length > 40) err(`name.${lang} missing or unsafe`);
    }

    const map = pack.map;
    if (!map || typeof map !== 'object') return [...errors, `${pack.id}: map entry missing`];
    if (!inRange(map.courtWidth, MAP_LIMITS.width)) err('courtWidth out of MAP_LIMITS');
    if (!inRange(map.courtLength, MAP_LIMITS.length)) err('courtLength out of MAP_LIMITS');
    if (!inRange(map.wallHeight, MAP_LIMITS.wallHeight)) err('wallHeight out of MAP_LIMITS');
    if (!inRange(map.ceilingHeight, MAP_LIMITS.ceilingHeight)) err('ceilingHeight out of MAP_LIMITS');
    for (const field of COLOR_FIELDS) {
        if (!Number.isInteger(map[field]) || map[field] < 0 || map[field] > 0xffffff) err(`map.${field} must be a 0xRRGGBB number`);
    }
    if (!Array.isArray(map.gameplay?.mechanics)) err('map.gameplay.mechanics must be an array');
    if ('name' in map) err('map.name is derived from pack.name; leave it out');
    if (!Number.isFinite(pack.drawCallBudget) || pack.drawCallBudget <= 0 || pack.drawCallBudget > MAX_PACK_DRAW_CALLS) {
        err(`drawCallBudget must be 1..${MAX_PACK_DRAW_CALLS}`);
    }
    if (pack.parkour && !PACK_PARKOUR_STYLES.includes(pack.parkour.style)) err('parkour.style unknown');
    if (pack.weather) {
        const total = Object.values(pack.weather).reduce((sum, v) => sum + v, 0);
        if (!(total >= 0 && total <= 1)) err('weather chances must sum to 0..1');
    }
    if (pack.art != null && typeof pack.art !== 'function') err('art must be a function(ctx, kit)');
    if (errors.length) return errors;

    const halfW = map.courtWidth / 2;
    const halfL = map.courtLength / 2;
    const spawns = packSpawnPoints(map);
    const inBounds = f => Math.abs(f.x) + f.hw <= halfW - 1 && Math.abs(f.z) + f.hd <= halfL - 1;

    let layout = null;
    if (typeof pack.layout !== 'function') err('layout must be a function(config)');
    else {
        try { layout = pack.layout(map); } catch (error) { err(`layout threw: ${error.message}`); }
    }
    if (layout) {
        if (typeof layout.idea !== 'string' || !layout.idea) err('layout.idea missing');
        for (const c of layout.columns || []) if (!PACK_COLUMN_STYLES.includes(c.style)) err(`column style ${c.style} unknown`);
        const feet = layoutFootprints(layout);
        for (const f of feet) {
            if (![f.x, f.z, f.hw, f.hd, f.height].every(Number.isFinite) || f.hw <= 0 || f.hd <= 0 || f.height <= 0) {
                err(`layout ${f.kind} has invalid numbers`);
                continue;
            }
            if (!inBounds(f)) err(`layout ${f.kind} at (${f.x}, ${f.z}) leaves the court`);
            if (Math.abs(f.x) - f.hw < CENTER_LANE_HALF_WIDTH) err(`layout ${f.kind} at (${f.x}, ${f.z}) blocks the centre lane`);
            if (touchesSpawn(f, spawns)) err(`layout ${f.kind} at (${f.x}, ${f.z}) crowds a spawn`);
        }
        if (!symmetric(feet)) err('layout is not mirror-symmetric across the midline (z -> -z)');
    }

    const dynamics = pack.dynamics;
    if (!Array.isArray(dynamics) || !dynamics.length) err('dynamics must list at least one element');
    else {
        const probes = new Map();
        for (const [index, el] of dynamics.entries()) {
            const label = `dynamics[${index}] ${el?.type}`;
            if (!DYNAMIC_TYPES.includes(el?.type)) { err(`${label}: unknown type`); continue; }
            if ((el.type === 'movingCover' || el.type === 'movingPlatform')) {
                if (!Array.isArray(el.path) || el.path.length < 2) err(`${label}: path needs 2+ points`);
                if (!(el.period > 0)) err(`${label}: period must be > 0`);
                if (!(el.halfWidth > 0 && el.halfDepth > 0)) err(`${label}: halfWidth/halfDepth required`);
            } else if (!Number.isFinite(el.x) || !Number.isFinite(el.z)) err(`${label}: x/z required`);
            if (el.type === 'rotatingBarrier' && !(el.period > 0 && el.length > 0)) err(`${label}: period and length required`);
            if (el.type === 'periodicHazard') {
                if (!(el.warn >= HAZARD_MIN_WARN)) err(`${label}: telegraph warn must be >= ${HAZARD_MIN_WARN}s`);
                if (!(el.duration > 0) || !(el.period > el.warn + el.duration)) err(`${label}: period must exceed warn + duration`);
                if (!(el.damage > 0 && el.damage <= HAZARD_MAX_DAMAGE)) err(`${label}: damage must be 1..${HAZARD_MAX_DAMAGE} (never instant death)`);
            }
            if (['speedPad', 'windZone', 'periodicHazard'].includes(el.type) && !(el.halfWidth > 0 && el.halfDepth > 0)) {
                err(`${label}: halfWidth/halfDepth required`);
            }
            if (errors.length) continue;
            for (const t of [0, 1.3, 2.9, 4.1, 7.7, ...sampleTimes(el)]) {
                for (const f of elementFootprints(el, t)) {
                    if (!inBounds(f)) err(`${label} leaves the court at t=${t.toFixed(1)}`);
                    if (touchesSpawn(f, spawns)) err(`${label} crowds a spawn at t=${t.toFixed(1)}`);
                    const list = probes.get(t) || [];
                    list.push({ type: el.type, ...f });
                    probes.set(t, list);
                }
            }
        }
        if (!errors.length) {
            for (const [t, list] of probes) {
                if (!symmetric(list)) { err(`dynamics are not mirror-symmetric at t=${t.toFixed(1)} (use pairZ)`); break; }
            }
        }
    }
    return [...new Set(errors)];
}
