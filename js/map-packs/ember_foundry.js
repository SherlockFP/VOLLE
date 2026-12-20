// Ember Foundry — an indoor casting hall. Molten splash pits erupt between
// the net and each back court (2 s glow first); bumpers by the net kick
// cross-court shots.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'ember_foundry',
    name: Object.freeze({ en: 'Ember Foundry', tr: 'Kor Dökümhanesi' }),
    map: Object.freeze({
        courtWidth: 120, courtLength: 140, wallHeight: 22, ceilingHeight: 32,
        floorRed: 0xa8341e, floorBlue: 0x2c5f8a, wallColor: 0x5a4a44,
        skyTop: 0x2a1410, skyBottom: 0x6a3420, fogColor: 0x3a2018,
        floorMaterial: Object.freeze({ roughness: 0.6, metalness: 0.3, emissiveIntensity: 0.1 }),
        size: 'xxl', weather: 'indoor',
        gameplay: Object.freeze({ mechanics: Object.freeze(['molten-splash', 'net-bumpers']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'casting-hall',
        blocks: mirrorXZ(20, 10, { halfWidth: 3, halfDepth: 0.9, height: 2, style: 'cargo' }),
        columns: mirrorXZ(40, 40, { radius: 1.2, height: 6, style: 'stack' })
    }),
    parkour: Object.freeze({ style: 'stone', body: 0x3a2a26, cap: 0xff7a2a, glow: true }),
    weather: Object.freeze({}),
    backdrop: 'volcanic',
    presentation: Object.freeze({ exposure: 1.12, sun: 1.6, bloomRadius: 0.2, bloomThreshold: 0.74 }),
    dynamics: Object.freeze([
        ...pairZ({ type: 'periodicHazard', look: 'molten', x: 0, z: -24, halfWidth: 6, halfDepth: 3, height: 2.2,
            period: 10, start: 3, duration: 1.6, warn: 2, damage: 18, knockback: 13 }),
        Object.freeze({ type: 'ballBumper', x: -14, z: 0, radius: 1.1, height: 2.4, boost: 1.3, color: 0xff8a3a }),
        Object.freeze({ type: 'ballBumper', x: 14, z: 0, radius: 1.1, height: 2.4, boost: 1.3, color: 0xff8a3a })
    ]),
    drawCallBudget: 120
});
