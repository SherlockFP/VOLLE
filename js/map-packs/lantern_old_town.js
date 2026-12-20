// Lantern Old Town — a rainy night square of market stalls. Cobbled ramps on
// the wings are speed lanes that fling you toward the net.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'lantern_old_town',
    name: Object.freeze({ en: 'Lantern Old Town', tr: 'Fenerli Eski Şehir' }),
    map: Object.freeze({
        courtWidth: 120, courtLength: 150, wallHeight: 16, ceilingHeight: 0,
        floorRed: 0xb03a3a, floorBlue: 0x2a6a8a, wallColor: 0xe0a050,
        skyTop: 0x0a0f24, skyBottom: 0x3a2a4a, fogColor: 0x2a2236,
        floorMaterial: Object.freeze({ roughness: 0.55, metalness: 0.1, emissiveIntensity: 0.1 }),
        openAir: true, size: 'xxl', weather: 'rain',
        gameplay: Object.freeze({ mechanics: Object.freeze(['speed-lanes', 'market-stalls']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'lantern-square',
        blocks: [
            ...mirrorXZ(18, 10, { halfWidth: 3.4, halfDepth: 1.5, height: 2.2, style: 'stall' }),
            ...mirrorXZ(8, 34, { halfWidth: 1.2, halfDepth: 2.4, height: 1.8, style: 'cart' })
        ],
        columns: mirrorXZ(40, 40, { radius: 1, height: 2.6, style: 'stone-lantern', lowCover: true })
    }),
    parkour: Object.freeze({ style: 'wood', body: 0x6a3a24, cap: 0xe0a050 }),
    weather: Object.freeze({ rain: 0.45 }),
    backdrop: 'city_night',
    sky: Object.freeze({ horizonColor: 0x4a2a4a, sun: true, sunColor: 0xd6ddff, cloudAmount: 0.4, stars: 0.6 }),
    lighting: Object.freeze({ sun: [-0.4, 0.55, 0.7], sunColor: 0xb8c4ff, hemiSky: 0x6a5a9a, hemiGround: 0x3a2418,
        hemiIntensity: 0.75, ambient: 0x7a6a8a, ambientIntensity: 0.75, fogNear: 70, fogFar: 300 }),
    dynamics: Object.freeze([
        ...pairZ({ type: 'speedPad', x: -30, z: -16, halfWidth: 3, halfDepth: 4, dir: { x: 0, z: 1 }, boost: 14, duration: 0.7, color: 0xffb347 }),
        ...pairZ({ type: 'speedPad', x: 30, z: -16, halfWidth: 3, halfDepth: 4, dir: { x: 0, z: 1 }, boost: 14, duration: 0.7, color: 0xffb347 })
    ]),
    drawCallBudget: 120
});
