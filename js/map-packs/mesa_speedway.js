// Mesa Speedway — a huge desert pit lane. Speed strips on the wings sling you
// forward; bumpers on the midline turn soft shots into fast angles.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'mesa_speedway',
    name: Object.freeze({ en: 'Mesa Speedway', tr: 'Mesa Pisti' }),
    map: Object.freeze({
        courtWidth: 160, courtLength: 190, wallHeight: 16, ceilingHeight: 0,
        floorRed: 0xd0582a, floorBlue: 0x2a78a8, wallColor: 0xf0e0c0,
        skyTop: 0x3a88d8, skyBottom: 0xf8dcb0, fogColor: 0xf0d0a8,
        floorMaterial: Object.freeze({ roughness: 0.82, metalness: 0.05, emissiveIntensity: 0.05 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({ mechanics: Object.freeze(['speed-strips', 'midline-bumpers']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'pit-lane',
        blocks: [
            ...mirrorXZ(14, 20, { halfWidth: 2.2, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(44, 50, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' })
        ],
        columns: mirrorXZ(62, 14, { radius: 1.3, height: 5, style: 'stone' })
    }),
    parkour: Object.freeze({ style: 'stone', body: 0xa8703f, cap: 0xd0a070 }),
    weather: Object.freeze({ rain: 0.05 }),
    backdrop: 'canyon',
    dynamics: Object.freeze([
        ...pairZ({ type: 'speedPad', x: -52, z: -22, halfWidth: 3, halfDepth: 6, dir: { x: 0, z: 1 }, boost: 16, duration: 0.8, color: 0xff6a2a }),
        ...pairZ({ type: 'speedPad', x: 52, z: -22, halfWidth: 3, halfDepth: 6, dir: { x: 0, z: 1 }, boost: 16, duration: 0.8, color: 0xff6a2a }),
        Object.freeze({ type: 'ballBumper', x: -26, z: 0, radius: 1.2, height: 2.4, boost: 1.3, color: 0xffd23a }),
        Object.freeze({ type: 'ballBumper', x: 26, z: 0, radius: 1.2, height: 2.4, boost: 1.3, color: 0xffd23a })
    ]),
    drawCallBudget: 120
});
