// Glacier Dam — the crest of a dam in snow. Spillway surges sweep a strip of
// each back court (2 s siren light first); launch pads lift you onto the
// bunkers.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'glacier_dam',
    name: Object.freeze({ en: 'Glacier Dam', tr: 'Buzul Barajı' }),
    map: Object.freeze({
        courtWidth: 140, courtLength: 160, wallHeight: 18, ceilingHeight: 0,
        floorRed: 0xc04a4a, floorBlue: 0x3a7ac0, wallColor: 0xdfe8f2,
        skyTop: 0x6a9ad0, skyBottom: 0xeef4fa, fogColor: 0xdfe8f0,
        floorMaterial: Object.freeze({ roughness: 0.5, metalness: 0.08, emissiveIntensity: 0.06 }),
        openAir: true, size: 'xxl', weather: 'snow',
        gameplay: Object.freeze({ mechanics: Object.freeze(['spillway-surge', 'launch-pads', 'bunker-cover']), fallDeathY: -12 })
    }),
    layout: () => ({
        idea: 'dam-crest',
        blocks: [
            ...mirrorXZ(18, 12, { halfWidth: 3.2, halfDepth: 2, height: 2.7, style: 'bunker' }),
            ...mirrorXZ(46, 8, { halfWidth: 1, halfDepth: 3.6, height: 1.2, style: 'berm' })
        ],
        columns: mirrorXZ(52, 42, { radius: 0.8, height: 7, style: 'mast' })
    }),
    parkour: Object.freeze({ style: 'ice', body: 0x9fc4e0, cap: 0xeef8ff }),
    weather: Object.freeze({ snow: 0.45 }),
    backdrop: 'alpine',
    dynamics: Object.freeze([
        ...pairZ({ type: 'periodicHazard', look: 'surge', x: 0, z: -38, halfWidth: 20, halfDepth: 3, height: 1.6,
            period: 14, start: 5, duration: 2, warn: 2, damage: 15, knockback: 12, color: 0x7fd0ff }),
        ...pairZ({ type: 'jumpPad', x: -30, z: -12, impulse: 13, color: 0x9ff4ff }),
        ...pairZ({ type: 'jumpPad', x: 30, z: -12, impulse: 13, color: 0x9ff4ff })
    ]),
    drawCallBudget: 120
});
