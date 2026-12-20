// Hydro Plant — a turbine hall. Steam vents blast between pylons (2 s hiss
// light first), turbine gates slide across each back court.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'hydro_plant',
    name: Object.freeze({ en: 'Hydro Plant', tr: 'Hidroelektrik Santrali' }),
    map: Object.freeze({
        courtWidth: 120, courtLength: 150, wallHeight: 20, ceilingHeight: 30,
        floorRed: 0xc0443a, floorBlue: 0x2a8a9a, wallColor: 0x8aa0a8,
        skyTop: 0x1a2a34, skyBottom: 0x4a6a74, fogColor: 0x34464e,
        floorMaterial: Object.freeze({ roughness: 0.45, metalness: 0.3, emissiveIntensity: 0.08 }),
        size: 'xxl', weather: 'indoor',
        gameplay: Object.freeze({ mechanics: Object.freeze(['steam-vents', 'turbine-gates', 'reactor-pylons']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'turbine-hall',
        columns: mirrorXZ(16, 16, { radius: 1.4, height: 9, style: 'pylon' }),
        blocks: mirrorXZ(30, 7, { halfWidth: 3, halfDepth: 0.9, height: 2, style: 'barrier' })
    }),
    parkour: Object.freeze({ style: 'pad', body: 0x34464e, cap: 0x6fe8ff, glow: true }),
    weather: Object.freeze({}),
    backdrop: 'highlands',
    dynamics: Object.freeze([
        ...pairZ({ type: 'periodicHazard', look: 'steam', x: 0, z: -16, halfWidth: 5, halfDepth: 2.5, height: 3,
            period: 9, start: 2, duration: 1.4, warn: 2, damage: 15, knockback: 12, color: 0xe8f4ff }),
        ...pairZ({ type: 'movingCover', halfWidth: 4, halfDepth: 0.8, height: 2.4, period: 10,
            path: [{ x: -18, z: -36 }, { x: 18, z: -36 }], color: 0x4a6a74 })
    ]),
    drawCallBudget: 120
});
