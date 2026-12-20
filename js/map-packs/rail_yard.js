// Rustline Rail Yard — open freight yard split by a live track on the
// midline. A freight train runs the centre every 16 s (2.5 s of flashing
// signal first) and rail carts shuttle across each front court.
import { mirrorXZ, pairZ } from './pack-kit.js';

export default Object.freeze({
    id: 'rail_yard',
    name: Object.freeze({ en: 'Rustline Rail Yard', tr: 'Paslı Hat Demiryolu' }),
    map: Object.freeze({
        courtWidth: 140, courtLength: 170, wallHeight: 16, ceilingHeight: 0,
        floorRed: 0xb4532a, floorBlue: 0x2b7c8a, wallColor: 0xc98a4b,
        skyTop: 0x4f86c6, skyBottom: 0xf1d9b5, fogColor: 0xd9c4a3,
        floorMaterial: Object.freeze({ roughness: 0.78, metalness: 0.12, emissiveIntensity: 0.06 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({ mechanics: Object.freeze(['midline-train', 'rail-carts', 'container-cover']), fallDeathY: -12, playerSpawnZ: 60 })
    }),
    layout: () => ({
        idea: 'freight-lanes',
        blocks: [
            ...mirrorXZ(16, 14, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(10, 40, { halfWidth: 2.2, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(50, 46, { halfWidth: 3.05, halfDepth: 1.25, height: 5.2, style: 'container-stack' })
        ]
    }),
    parkour: Object.freeze({ style: 'container', body: 0x6b3a22, cap: 0xf2b134 }),
    weather: Object.freeze({ rain: 0.25 }),
    backdrop: 'factory',
    lighting: Object.freeze({ sun: [0.5, 0.55, -0.66], sunColor: 0xffd8a8, hemiSky: 0xdfe6f0, hemiGround: 0x8a6040,
        hemiIntensity: 0.55, ambient: 0xb09080, ambientIntensity: 0.5, fogNear: 100, fogFar: 380 }),
    sky: Object.freeze({ horizonColor: 0xf1c58f, sun: true, sunColor: 0xffd59a, cloudAmount: 0.3 }),
    dynamics: Object.freeze([
        Object.freeze({ type: 'periodicHazard', look: 'train', x: 0, z: 0, halfWidth: 68, halfDepth: 2.2, height: 3.2,
            period: 16, start: 6, duration: 2.2, warn: 2.5, damage: 20, knockback: 16, color: 0xffd23a }),
        ...pairZ({ type: 'movingCover', halfWidth: 3, halfDepth: 1.4, height: 2.2, period: 9,
            path: [{ x: -22, z: -22 }, { x: 22, z: -22 }], color: 0x8a5a3a })
    ]),
    // Scenery outside the court: two parked freight trains on the sidings.
    art(ctx, kit) {
        const { THREE } = kit;
        const cars = [];
        for (const side of [-1, 1]) {
            for (let i = -5; i <= 5; i++) {
                cars.push({ x: side * (ctx.halfW + 16), y: 2.2, z: i * 15, sx: 3.6, sy: 4.4, sz: 13.5, color: i % 2 ? 0x7a3b22 : 0x2f5f6b });
            }
        }
        const mesh = kit.instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), cars);
        if (mesh) ctx.add(mesh);
    },
    drawCallBudget: 120
});
