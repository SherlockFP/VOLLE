// map-pack-rail_yard.test.mjs — Rustline Rail Yard: the drawn train and the
// hazard segments agree (a segment is active exactly while the train covers
// it), every line is telegraphed before its train arrives, the movers keep
// clear of the main lines, and the art adds no colliders.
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
const pack = (await import('../js/map-packs/rail_yard.js')).default;
const { TRAIN, TRACKS, trainHeadS } = await import('../js/map-packs/rail_yard.js');
const { validateMapPack } = await import('../js/map-packs/validate.js');
const { hazardPhase, elementFootprints, sampleTimes } = await import('../js/map-dynamics.js');
const { Arena } = await import('../js/arena.js');
const art = await import('../js/map-art/index.js');

const halfL = pack.map.courtLength / 2;
const hazards = pack.dynamics.filter(el => el.type === 'periodicHazard');

test('rail_yard passes the pack validator', () => {
    assert.deepEqual(validateMapPack(pack), []);
    assert.equal(hazards.length, 32);
});

test('each hazard segment is active exactly while the drawn train overlaps it', () => {
    for (const [ti, track] of TRACKS.entries()) {
        const segs = hazards.filter(el => Math.sign(el.x) === Math.sign(track.x));
        assert.equal(segs.length, 16, `line ${ti} has 16 segments`);
        // Segments tile the lane: padded (0.5 m body) neighbours touch, never overlap,
        // and no segment is longer than ~11 m (a hit lands within one pitch of the train).
        const zs = segs.map(el => el.z).sort((a, b) => a - b);
        for (let i = 1; i < zs.length; i++) assert.ok(Math.abs(zs[i] - zs[i - 1] - 2 * (segs[0].halfDepth + 0.5)) < 1e-9);
        assert.ok(2 * segs[0].halfDepth + 1 <= 11);
        for (let t = 0; t < TRAIN.period * 2; t += 0.05) {
            const head = trainHeadS(track, t);
            const tail = head - TRAIN.length;
            for (const el of segs) {
                const s = track.dir * el.z;
                const overlap = head > s - el.halfDepth + 1e-6 && tail < s + el.halfDepth - 1e-6;
                // 1 ms of slack at the window edges (floating point).
                const near = [0.001, -0.001].map(d => hazardPhase(el, t + d) === 'active');
                if (overlap) assert.ok(near.some(Boolean), `line ${ti} seg ${el.z} should be active at t=${t.toFixed(2)}`);
                else assert.ok(!near.every(Boolean), `line ${ti} seg ${el.z} should be idle at t=${t.toFixed(2)}`);
            }
        }
    }
});

test('the whole lane is warned at least warnLead seconds before the train enters the court', () => {
    for (const track of TRACKS) {
        // Cycle time when the head crosses the near court edge: c = enter.
        const tEnter = (TRAIN.enter - track.offset + TRAIN.period) % TRAIN.period;
        for (const el of hazards.filter(h => Math.sign(h.x) === Math.sign(track.x))) {
            assert.equal(hazardPhase(el, tEnter - TRAIN.warnLead + 0.05), 'warn');
            assert.ok(el.warn >= TRAIN.warnLead && el.damage <= 40);
        }
        assert.ok(Math.abs(trainHeadS(track, tEnter) + halfL) < 1e-9);
    }
    // The two lines never run at the same time.
    const busy = (track, t) => {
        const head = trainHeadS(track, t);
        return head > -halfL && head - TRAIN.length < halfL;
    };
    for (let t = 0; t < TRAIN.period; t += 0.1) assert.ok(!(busy(TRACKS[0], t) && busy(TRACKS[1], t)), `both lines busy at ${t}`);
});

test('shunting boxcars stay on their siding, clear of the main-line lanes', () => {
    const laneInner = Math.min(...hazards.map(el => Math.abs(el.x) - el.halfWidth));
    for (const el of pack.dynamics.filter(d => d.type === 'movingCover')) {
        for (const t of [0, ...sampleTimes(el, 24)]) {
            for (const f of elementFootprints(el, t)) {
                assert.ok(Math.abs(f.x) + f.hw < laneInner - 4, 'boxcar leaves walking room before the lane');
                assert.ok(Math.abs(f.z) - f.hd > 1, 'boxcar never touches the net');
            }
        }
    }
});

function makeRenderer(quality) {
    const scene = new THREE.Scene();
    return {
        scene, _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
}

test('art adds no colliders, declares what reaches into the court, and drives the train from the host clock', () => {
    for (const quality of ['low', 'medium']) {
        const arena = new Arena(makeRenderer(quality), 'rail_yard');
        const colliders = arena.collidables.length;
        const added = art.buildMapArt(arena, arena._mapArtTier());
        assert.ok(added >= 8, `${quality}: builds a real place (${added} art objects)`);
        assert.equal(arena.collidables.length, colliders, 'art adds no colliders');
        const halfW = arena.courtWidth / 2;
        const v = new THREE.Vector3();
        for (const object of arena.objects.filter(o => o.userData.mapArt && !o.userData.decorative)) {
            const pos = object.geometry?.getAttribute('position');
            if (!pos || object.isInstancedMesh) continue;
            object.updateMatrixWorld(true);
            for (let k = 0; k < pos.count; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(object.matrixWorld);
                const inside = Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < 40;
                assert.ok(!inside, `${quality}: undeclared art inside the court (${object.name || object.type} ${object.material?.type} ${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)})`);
            }
        }
        // Per-frame driver: train placed at trainHeadS, segment boxes hidden, amber
        // lane plate from the train's tail to the far court edge.
        const driver = arena.objects.find(o => typeof o.onBeforeRender === 'function' && o.frustumCulled === false && o.userData.mapArt && !o.isInstancedMesh && o.onBeforeRender.length === 0);
        assert.ok(driver, 'a per-frame driver is installed');
        const trains = arena.objects.filter(o => o.userData.decorative?.startsWith('passing freight train'));
        assert.equal(trains.length, 2);
        const t = (TRAIN.enter + 2) % TRAIN.period; // east line mid-run
        arena.dynamics.update(t, 1 / 60, { bodies: [] });
        driver.onBeforeRender();
        assert.equal(trains[0].visible, true);
        assert.ok(Math.abs(trains[0].position.z - trainHeadS(TRACKS[0], t)) < 1e-9);
        for (const item of arena.dynamics.items.filter(i => i.el.look === 'train')) assert.equal(item.mesh.visible, false);
        const plates = arena.objects.filter(o => o.userData.decorative?.startsWith('amber lane'));
        assert.equal(plates.length, 2);
        const tail = trainHeadS(TRACKS[0], t) - TRAIN.length;
        assert.equal(plates[0].visible, true);
        assert.ok(Math.abs(plates[0].position.z - plates[0].scale.y / 2 - Math.max(-halfL, tail)) < 1e-9, 'plate starts at the tail');
        assert.equal(plates[1].visible, false, 'the west line is quiet');
        arena.dynamics.update(TRAIN.enter - TRAIN.warnLead + 0.5, 1 / 60, { bodies: [] });
        driver.onBeforeRender();
        assert.equal(plates[0].visible, true, 'lane is lit before the train enters');
        assert.ok(Math.abs(plates[0].scale.y - 2 * halfL) < 1e-9, 'whole lane lit during the warning');
        arena.clearMap();
        assert.equal(arena.objects.length, 0);
    }
});
