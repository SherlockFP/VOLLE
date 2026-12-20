// map-pack-glacier_dam.test.mjs — the Glacier Dam pack keeps the promises of
// its design: big court, brief dynamics present, spillway gates never close
// the centre lane and never pinch a body against the static cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { installFakeDocument } from './helpers/fake-canvas.mjs';
import pack from '../js/map-packs/glacier_dam.js';
import { validateMapPack } from '../js/map-packs/validate.js';
import { elementFootprints, sampleTimes } from '../js/map-dynamics.js';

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

test('glacier_dam is a valid, large pack with the dam mechanics', () => {
    assert.deepEqual(validateMapPack(pack), []);
    assert.ok(pack.map.courtWidth >= 140 && pack.map.courtLength >= 170, 'big court');
    const types = new Set(pack.dynamics.map(el => el.type));
    for (const type of ['movingCover', 'speedPad', 'windZone', 'periodicHazard', 'jumpPad']) assert.ok(types.has(type), type);
    const wind = pack.dynamics.find(el => el.type === 'windZone');
    assert.ok(wind.x > 0 && wind.push.x < 0, 'crosswind blows from the valley side toward the lake');
});

test('spillway gates and ploughs keep the centre lane open and leave walking room around static cover', () => {
    const gates = pack.dynamics.filter(el => el.type === 'movingCover');
    assert.equal(gates.length, 8);
    const blocks = pack.layout(pack.map).blocks;
    for (const gate of gates) {
        for (const t of [0, ...sampleTimes(gate, 32)]) {
            const [f] = elementFootprints(gate, t);
            assert.ok(Math.abs(f.x) - f.hw >= 2.5, `gate at t=${t.toFixed(2)} stays out of the centre lane`);
            for (const b of blocks) {
                const gap = Math.max(Math.abs(f.x - b.x) - f.hw - b.halfWidth, Math.abs(f.z - b.z) - f.hd - b.halfDepth);
                assert.ok(gap >= 1.5, `gate at t=${t.toFixed(2)} pinches cover at (${b.x}, ${b.z})`);
            }
        }
    }
});

// The gantry spans the net: its beam and name boards must sit above the ball
// ceiling (or be declared decorative), so no lob ever flies through them.
test('no undeclared art inside the play volume (gantry clears the ball ceiling)', async () => {
    const THREE = await import('three');
    const { Arena } = await import('../js/arena.js');
    const art = await import('../js/map-art/index.js');
    const renderer = {
        scene: new THREE.Scene(), _quality: 'high',
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => true,
        setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'glacier_dam');
    art.buildMapArt(arena, 'high');
    const top = arena.bounds.maxY;
    const halfW = arena.courtWidth / 2;
    const halfL = arena.courtLength / 2;
    const v = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const offenders = [];
    for (const object of arena.objects.filter(o => o.userData.mapArt && !o.userData.decorative)) {
        const pos = object.geometry?.getAttribute('position');
        if (!pos) continue;
        object.updateMatrixWorld(true);
        for (let i = 0; i < (object.isInstancedMesh ? object.count : 1); i++) {
            if (object.isInstancedMesh) { object.getMatrixAt(i, m); m.premultiply(object.matrixWorld); } else m.copy(object.matrixWorld);
            for (let k = 0; k < pos.count; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(m);
                if (Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < top) {
                    offenders.push(`${object.type} at (${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`);
                    break;
                }
            }
        }
    }
    assert.deepEqual(offenders, []);
    arena.clearMap();
});
