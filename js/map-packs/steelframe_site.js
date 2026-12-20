// Steelframe Site — a half-built tower floor. A low girder swings across each
// back court (jump it or wait), launch pads on the wings reach the scaffolds.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'steelframe_site',
    name: Object.freeze({ en: 'Steelframe Site', tr: 'Çelik İskelet Şantiyesi' }),
    map: Object.freeze({
        courtWidth: 150, courtLength: 170, wallHeight: 18, ceilingHeight: 0,
        floorRed: 0xd8662a, floorBlue: 0x3a6fb8, wallColor: 0xf2c230,
        skyTop: 0x5a9ae0, skyBottom: 0xeaf2fa, fogColor: 0xd8e2ec,
        floorMaterial: Object.freeze({ roughness: 0.7, metalness: 0.2, emissiveIntensity: 0.06 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({ mechanics: Object.freeze(['swinging-girder', 'launch-pads', 'container-cover']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'site-girders',
        blocks: [
            ...mirrorXZ(18, 14, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(30, 8, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' })
        ],
        columns: mirrorXZ(52, 44, { radius: 0.8, height: 7, style: 'mast' })
    }),
    parkour: Object.freeze({ style: 'container', body: 0x4f5961, cap: 0xf2c230 }),
    weather: Object.freeze({ rain: 0.25 }),
    backdrop: 'city_day',
    dynamics: Object.freeze([
        ...pairZ({ type: 'rotatingBarrier', x: 0, z: -26, length: 8, radius: 0.5, height: 1.4, period: 9, spin: 1, color: 0xf2c230 }),
        ...pairZ({ type: 'jumpPad', x: -46, z: -10, impulse: 14, color: 0x6dff8a }),
        ...pairZ({ type: 'jumpPad', x: 46, z: -10, impulse: 14, color: 0x6dff8a })
    ]),
    drawCallBudget: 120
});
