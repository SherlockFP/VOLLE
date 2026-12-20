// Cargo Freighter — a long, narrow deck at sea. Loose containers slide across
// each front court and a steady crosswind blows over the midship lane
// (players and the ball drift with it).
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'cargo_freighter',
    name: Object.freeze({ en: 'Cargo Freighter', tr: 'Yük Gemisi' }),
    map: Object.freeze({
        courtWidth: 100, courtLength: 170, wallHeight: 14, ceilingHeight: 0,
        floorRed: 0xb8402e, floorBlue: 0x23708f, wallColor: 0xe8e0d0,
        skyTop: 0x34618f, skyBottom: 0xc8d8e4, fogColor: 0xa8bccb,
        floorMaterial: Object.freeze({ roughness: 0.72, metalness: 0.22, emissiveIntensity: 0.06 }),
        openAir: true, hasOcean: true, size: 'large', weather: 'clear',
        gameplay: Object.freeze({ mechanics: Object.freeze(['sliding-containers', 'crosswind']), fallDeathY: -12, playerSpawnZ: 62 })
    }),
    layout: () => ({
        idea: 'deck-containers',
        blocks: [
            ...mirrorXZ(20, 42, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(12, 10, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' })
        ]
    }),
    parkour: Object.freeze({ style: 'container', body: 0x2c5d7a, cap: 0xff9a2e }),
    weather: Object.freeze({ rain: 0.4 }),
    backdrop: 'far_harbor',
    dynamics: Object.freeze([
        ...pairZ({ type: 'movingCover', halfWidth: 3.05, halfDepth: 1.25, height: 2.6, period: 11,
            path: [{ x: -14, z: -24 }, { x: 14, z: -24 }], color: 0xd9772b }),
        Object.freeze({ type: 'windZone', x: 0, z: 0, halfWidth: 40, halfDepth: 7, push: { x: 3, z: 0 }, ball: true })
    ]),
    drawCallBudget: 120
});
