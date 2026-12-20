// Sandstone Citadel — a sun-baked courtyard of broken colonnades. A pair of
// gate beams sweeps each back court; time the gap or hop the 1.5 m beam.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'sandstone_citadel',
    name: Object.freeze({ en: 'Sandstone Citadel', tr: 'Kumtaşı Hisar' }),
    map: Object.freeze({
        courtWidth: 130, courtLength: 160, wallHeight: 20, ceilingHeight: 0,
        floorRed: 0xc0603a, floorBlue: 0x3a7f9a, wallColor: 0xd9b98a,
        skyTop: 0x3c8fd8, skyBottom: 0xf6e2bf, fogColor: 0xe8d2ad,
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({ mechanics: Object.freeze(['sweeping-gates', 'colonnade-cover']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'citadel-colonnade',
        columns: [
            ...mirrorXZ(14, 12, { radius: 1.5, height: 8, style: 'ruin' }),
            ...mirrorXZ(48, 18, { radius: 1.3, height: 3.4, style: 'ruin-broken', lowCover: true })
        ],
        blocks: mirrorXZ(18, 40, { halfWidth: 4, halfDepth: 1.1, height: 2.2, style: 'fallen' })
    }),
    parkour: Object.freeze({ style: 'stone', body: 0xb8946a, cap: 0xe8d2a8 }),
    weather: Object.freeze({ rain: 0.08 }),
    backdrop: 'canyon',
    lighting: Object.freeze({ sun: [0.55, 0.5, -0.6], sunColor: 0xffd8a0, hemiSky: 0xffe6c0, hemiGround: 0xa06a40,
        hemiIntensity: 0.55, ambient: 0xc8a080, ambientIntensity: 0.45, fogNear: 100, fogFar: 380 }),
    dynamics: Object.freeze([
        ...pairZ({ type: 'rotatingBarrier', x: 0, z: -30, length: 7, radius: 0.55, height: 1.5, period: 7, spin: 1, color: 0xa0522d })
    ]),
    drawCallBudget: 120
});
