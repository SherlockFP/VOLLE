// map-pack-circuit_foundry.test.mjs — Circuit Foundry's art stays out of play
// (everything inside the court volume is declared pass-through decor, the
// ribbon-cable landmark arches above the ball's reach), every cover block
// gets a chip / resistor / solder skin, and the data pulses on each trace
// fire outer segment first so the pulse runs toward the net.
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
const { Arena, getArenaBounds } = await import('../js/arena.js');
const art = await import('../js/map-art/index.js');
const { hazardPhase } = await import('../js/map-dynamics.js');
const pack = (await import('../js/map-packs/circuit_foundry.js')).default;

function build(quality) {
    const renderer = {
        scene: new THREE.Scene(), _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'circuit_foundry');
    art.buildMapArt(arena, arena._mapArtTier());
    return arena;
}

test('circuit_foundry art inside the play volume is pass-through decor, and every cover block is skinned', () => {
    for (const quality of ['low', 'high']) {
        const arena = build(quality);
        const halfW = arena.courtWidth / 2;
        const halfL = arena.courtLength / 2;
        const top = getArenaBounds(arena.config).maxY;
        const v = new THREE.Vector3();
        const offenders = [];
        let skins = null;
        for (const object of arena.objects.filter(o => o.userData.mapArt)) {
            const pos = object.geometry?.getAttribute('position');
            if (!pos) continue;
            object.updateMatrixWorld(true);
            let inside = false;
            for (let k = 0; k < pos.count && !inside; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(object.matrixWorld);
                inside = Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < top + 6;
            }
            if (!inside) continue;
            if (!(object.userData.decorative && object.userData.passThrough)) offenders.push(object.name || object.type);
            if (object.name === 'circuit-skins') skins = object;
        }
        assert.deepEqual(offenders, [], `${quality}: solid-looking art inside the court`);
        assert.ok(skins, `${quality}: cover skins built`);
        skins.geometry.computeBoundingBox();
        const pos = skins.geometry.getAttribute('position');
        for (const block of pack.layout(arena.config).blocks) {
            // The skin reaches the block's top over its footprint (it hides the stock style).
            let covered = false;
            for (let k = 0; k < pos.count && !covered; k++) {
                v.fromBufferAttribute(pos, k);
                covered = Math.abs(v.x - block.x) <= block.halfWidth + 0.1 && Math.abs(v.z - block.z) <= block.halfDepth + 0.1
                    && v.y >= block.height - 0.01;
            }
            assert.ok(covered, `skin over block ${block.x},${block.z}`);
        }
        arena.clearMap();
    }
});

test('circuit_foundry data pulses run toward the net and never overlap the cover', () => {
    const pulses = pack.dynamics.filter(el => el.type === 'periodicHazard');
    const lanes = new Map();
    for (const el of pulses) {
        if (el.x === 0) continue;
        const key = `${el.x}|${Math.sign(el.z)}`;
        lanes.set(key, [...(lanes.get(key) || []), el]);
    }
    assert.equal(lanes.size, 4, 'two flank traces on each half');
    for (const segments of lanes.values()) {
        const ordered = [...segments].sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
        for (let i = 1; i < ordered.length; i++) assert.ok(ordered[i].start > ordered[i - 1].start, 'outer segment fires first');
        // At the moment the outer segment fires, the inner one is telegraphing.
        const t = ordered[0].start + 0.1;
        assert.equal(hazardPhase(ordered[0], t), 'active');
        assert.equal(hazardPhase(ordered[1], t), 'warn');
    }
    const blocks = pack.layout(pack.map).blocks;
    for (const el of pulses) {
        for (const b of blocks) {
            const apart = Math.abs(el.x - b.x) >= el.halfWidth + b.halfWidth || Math.abs(el.z - b.z) >= el.halfDepth + b.halfDepth;
            assert.ok(apart, `pulse ${el.x},${el.z} overlaps block ${b.x},${b.z}`);
        }
    }
});
