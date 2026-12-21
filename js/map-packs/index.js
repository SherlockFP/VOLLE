// map-packs/index.js — every self-contained map pack (one file per map).
// js/arena.js merges them into its per-map tables (registerMapPacks), and
// js/sports.js adds MAP_PACK_IDS to the dodgeball pool (which the server's
// lobby allowlist reads too). Contract: docs/MAP_PACKS.md. Pack files import
// only ./pack-kit.js; this chain (i18n, map-dynamics) stays free of three.js
// and the DOM so the server can require it.
import railYard from './rail_yard.js';
import sandstoneCitadel from './sandstone_citadel.js';
import emberFoundry from './ember_foundry.js';
import skylineAtrium from './skyline_atrium.js';
import steelframeSite from './steelframe_site.js';
import lanternOldTown from './lantern_old_town.js';
import cargoFreighter from './cargo_freighter.js';
import glacierDam from './glacier_dam.js';
import mesaSpeedway from './mesa_speedway.js';
import hydroPlant from './hydro_plant.js';
import auroraObservatory from './aurora_observatory.js';
import monsoonMarket from './monsoon_market.js';
import circuitFoundry from './circuit_foundry.js';
import sunkenGalleon from './sunken_galleon.js';
import { getLanguage } from '../i18n.js';
// Re-exported so js/arena.js needs a single import line for the whole pack layer.
export { createMapDynamics } from '../map-dynamics.js';

export const MAP_PACKS = Object.freeze([
    railYard, sandstoneCitadel, emberFoundry, skylineAtrium, steelframeSite,
    lanternOldTown, cargoFreighter, glacierDam, mesaSpeedway, hydroPlant, auroraObservatory, monsoonMarket, circuitFoundry, sunkenGalleon
]);

export const MAP_PACK_IDS = Object.freeze(MAP_PACKS.map(pack => pack.id));

// Pack name in the active UI language (English fallback).
export function packDisplayName(pack) {
    return pack.name[getLanguage()] || pack.name.en;
}

const css = hex => `#${(hex >>> 0).toString(16).padStart(6, '0').slice(-6)}`;

// The value a pack contributes to one per-map table, with fallbacks for the
// optional fields (null = the table keeps its own default for this map).
export function packField(pack, field) {
    const map = pack.map;
    switch (field) {
        case 'parkour': return pack.parkour || { style: 'block', body: map.wallColor, cap: map.floorBlue };
        case 'weather': return pack.weather || {};
        case 'backdrop': return pack.backdrop || 'city_day';
        case 'theme': return pack.theme || {
            '--ui-primary': css(map.floorRed), '--ui-secondary': css(map.floorBlue),
            '--ui-bg': '#10141c', '--ui-accent': css(map.wallColor)
        };
        default: return pack[field] ?? null; // lighting, sky, presentation, art
    }
}

// { [packId]: value } for every pack that has a value for `field`.
export function packTable(field) {
    const out = {};
    for (const pack of MAP_PACKS) {
        const value = packField(pack, field);
        if (value != null) out[pack.id] = Object.isFrozen(value) || typeof value === 'function' ? value : Object.freeze(value);
    }
    return out;
}
