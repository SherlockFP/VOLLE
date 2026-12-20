// Skyline Atrium — a glass-roofed tower terrace. Window-cleaning gondolas
// glide across each back court (ride them for height) and launch pads in
// each front court throw you over the cover.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'skyline_atrium',
    name: Object.freeze({ en: 'Skyline Atrium', tr: 'Gökdelen Atriumu' }),
    map: Object.freeze({
        courtWidth: 110, courtLength: 150, wallHeight: 16, ceilingHeight: 0,
        floorRed: 0xd2466a, floorBlue: 0x2a8fd0, wallColor: 0xbfe4ff,
        skyTop: 0x2a6ad8, skyBottom: 0xdff0ff, fogColor: 0xcfe2f6,
        floorMaterial: Object.freeze({ roughness: 0.35, metalness: 0.25, emissiveIntensity: 0.07 }),
        openAir: true, size: 'large', weather: 'clear',
        gameplay: Object.freeze({ mechanics: Object.freeze(['gondola-platforms', 'launch-pads', 'ac-unit-cover']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'terrace-gondolas',
        blocks: mirrorXZ(18, 10, { halfWidth: 3, halfDepth: 1.5, height: 2.4, style: 'ac' }),
        columns: mirrorXZ(38, 40, { radius: 1.1, height: 4.4, style: 'stack' })
    }),
    parkour: Object.freeze({ style: 'pad', body: 0x2a3446, cap: 0x7fd4ff, glow: true }),
    weather: Object.freeze({ rain: 0.2 }),
    backdrop: 'city_high',
    dynamics: Object.freeze([
        ...pairZ({ type: 'movingPlatform', halfWidth: 3, halfDepth: 2, height: 1.4, period: 12,
            path: [{ x: -16, z: -34 }, { x: 16, z: -34 }], color: 0xdfe6ee }),
        ...pairZ({ type: 'jumpPad', x: -12, z: -18, impulse: 13, color: 0x5cf0ff }),
        ...pairZ({ type: 'jumpPad', x: 12, z: -18, impulse: 13, color: 0x5cf0ff })
    ]),
    drawCallBudget: 120
});
