// map-pack-hydro_plant.test.mjs — Hydro Plant's hall art stays out of play:
// everything inside the court volume below the ball ceiling is declared
// pass-through decor (the generic map-art check does not cover packs), the
// hanging turbine runner clears the ball ceiling, and each geyser pad has a
// steam plume over it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { installFakeDocument } from './helpers/fake-canvas.mjs';

const vendor = new URL('../vendor/three/', import.meta.url);
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === 'three') return { url: new URL('three.module.js', vendor).href, shortCircuit: true };
        if (specifier.startsWith('three/addons/')) {
            return { url: new URL(`addons/${specifier.slice('three/addons/'.length)}`, vendor).href, shortCircuit: true };
        }
        return nextResolve(specifier, context);
    }
});
installFakeDocument();
globalThis.window ||= { innerWidth: 1280, innerHeight: 720 };

const THREE = await import('three');
const { Arena } = await import('../js/arena.js');
const art = await import('../js/map-art/index.js');
const pack = (await import('../js/map-packs/hydro_plant.js')).default;

function build(quality) {
    const renderer = {
        scene: new THREE.Scene(), _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'hydro_plant');
    art.buildMapArt(arena, arena._mapArtTier());
    return arena;
}

test('hydro_plant art inside the play volume is declared pass-through decor', () => {
    for (const quality of ['low', 'high']) {
        const arena = build(quality);
        const halfW = arena.courtWidth / 2;
        const halfL = arena.courtLength / 2;
        const top = arena.ceilingHeight;
        const v = new THREE.Vector3();
        const offenders = [];
        let plumes = null;
        for (const object of arena.objects.filter(o => o.userData.mapArt)) {
            const pos = object.geometry?.getAttribute('position');
            if (!pos) continue;
            object.updateMatrixWorld(true);
            let inside = false;
            for (let k = 0; k < pos.count && !inside; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(object.matrixWorld);
                inside = Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < top;
            }
            if (!inside) continue;
            if (!(object.userData.decorative && object.userData.passThrough)) offenders.push(object.name || object.type);
            else if (object.name === 'hydro-steam') plumes = object;
        }
        assert.deepEqual(offenders, [], `${quality}: solid-looking art inside the court`);
        assert.ok(plumes, `${quality}: steam plumes built`);
        // One plume column pair per geyser pad, centred on the pad.
        plumes.geometry.computeBoundingBox();
        const pads = pack.dynamics.filter(el => el.type === 'jumpPad');
        for (const pad of pads) {
            let near = false;
            for (let k = 0; k < plumes.geometry.getAttribute('position').count && !near; k++) {
                v.fromBufferAttribute(plumes.geometry.getAttribute('position'), k);
                near = Math.hypot(v.x - pad.x, v.z - pad.z) < 3.2;
            }
            assert.ok(near, `plume over pad ${pad.x},${pad.z}`);
        }
        arena.clearMap();
    }
});

test('the hanging turbine runner and crane stay above the ball ceiling', () => {
    const arena = build('medium');
    const structure = arena.objects.find(o => o.name === 'hydro-hall-structure');
    assert.ok(structure, 'hall structure built');
    const pos = structure.geometry.getAttribute('position');
    const halfW = arena.courtWidth / 2;
    const halfL = arena.courtLength / 2;
    let lowest = Infinity;
    for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k);
        const z = pos.getZ(k);
        if (Math.abs(x) < halfW && Math.abs(z) < halfL) lowest = Math.min(lowest, pos.getY(k));
    }
    assert.ok(lowest > arena.ceilingHeight, `lowest overhead part ${lowest.toFixed(2)} > ceiling ${arena.ceilingHeight}`);
    arena.clearMap();
});

test('hall structure is mirrored front/back, so neither team gets a clipped or odd end', () => {
    const arena = build('medium');
    const structure = arena.objects.find(o => o.name === 'hydro-hall-structure');
    const pos = structure.geometry.getAttribute('position');
    const keys = new Set();
    const key = (x, y, z) => [x, y, z].map(v => Math.round(v * 10)).join('|');
    for (let k = 0; k < pos.count; k++) keys.add(key(pos.getX(k), pos.getY(k), pos.getZ(k)));
    const missing = [];
    // The pitched runner blades over the net are the one deliberate exception.
    for (let k = 0; k < pos.count; k++) {
        const z = pos.getZ(k);
        if (Math.abs(z) > 12 && !keys.has(key(pos.getX(k), pos.getY(k), -z))) missing.push(key(pos.getX(k), pos.getY(k), z));
    }
    assert.deepEqual(missing.slice(0, 5), [], `${missing.length} structure vertices have no z-mirror`);
    arena.clearMap();
});
