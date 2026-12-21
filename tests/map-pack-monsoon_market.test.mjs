// map-pack-monsoon_market.test.mjs — Monsoon Market: art inside the play
// volume is declared pass-through decor (the generic map-art check does not
// cover packs), the barge drifts the canal on the net line and gets its hull
// dressing on the same collider, and the gutter spills / speed pads are a
// fair, telegraphed pair per wing.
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
const { pathPosition, hazardPhase, HAZARD_MIN_WARN } = await import('../js/map-dynamics.js');
const pack = (await import('../js/map-packs/monsoon_market.js')).default;

function build(quality) {
    const renderer = {
        scene: new THREE.Scene(), _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'monsoon_market');
    art.buildMapArt(arena, arena._mapArtTier());
    return arena;
}

test('monsoon_market art inside the play volume is declared pass-through decor', () => {
    for (const quality of ['low', 'high']) {
        const arena = build(quality);
        const halfW = arena.courtWidth / 2;
        const halfL = arena.courtLength / 2;
        const v = new THREE.Vector3();
        const offenders = [];
        for (const object of arena.objects.filter(o => o.userData.mapArt)) {
            const pos = object.geometry?.getAttribute('position');
            if (!pos) continue;
            object.updateMatrixWorld(true);
            let inside = false;
            for (let k = 0; k < pos.count && !inside; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(object.matrixWorld);
                inside = Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < 6;
            }
            if (inside && !(object.userData.decorative && object.userData.passThrough)) offenders.push(object.name || object.type);
        }
        assert.deepEqual(offenders, [], `${quality}: solid-looking art inside the court below 6 m`);
        arena.clearMap();
    }
});

test('the barge drifts the canal on the net line and is dressed on its own collider', () => {
    const barge = pack.dynamics.find(el => el.look === 'barge');
    assert.ok(barge && barge.type === 'movingCover');
    for (let t = 0; t < barge.period; t += 0.5) {
        const p = pathPosition(barge.path, barge.period, t, barge.offset);
        assert.equal(p.z, 0, 'stays on the net line (its own mirror)');
        assert.ok(Math.abs(p.x) + barge.halfWidth < pack.map.courtWidth / 2 - 6, 'leaves the flank lanes free');
    }
    const arena = build('medium');
    const item = arena.dynamics.items.find(i => i.el === barge);
    assert.ok(item.dressed, 'hull dressing applied');
    item.mesh.geometry.computeBoundingBox();
    const bb = item.mesh.geometry.boundingBox;
    // The hull may poke past the box ends (bow/stern), never above its top.
    assert.ok(bb.max.y <= barge.height / 2 + 0.05, `hull top ${bb.max.y.toFixed(2)} within collider`);
    assert.ok(bb.max.z <= barge.halfDepth + 0.1 && bb.min.z >= -barge.halfDepth - 0.1, 'hull width matches collider');
    arena.clearMap();
});

test('each wing has a speed pad run into a telegraphed gutter spill, mirrored for both teams', () => {
    const pads = pack.dynamics.filter(el => el.type === 'speedPad');
    const spills = pack.dynamics.filter(el => el.type === 'periodicHazard');
    assert.equal(pads.length, 4);
    assert.equal(spills.length, 4);
    for (const pad of pads) {
        assert.equal(Math.sign(pad.dir.z), -Math.sign(pad.z), 'pads shove toward the net');
        const spill = spills.find(s => Math.sign(s.x) === Math.sign(pad.x) && Math.sign(s.z) === Math.sign(pad.z));
        assert.ok(spill, 'spill on the same lane');
        assert.ok(Math.abs(spill.x - pad.x) < spill.halfWidth, 'spill overlaps the pad lane');
        assert.ok(spill.warn >= HAZARD_MIN_WARN && spill.damage < 20);
        assert.equal(Math.sign(spill.knockDir.x), -Math.sign(spill.x), 'knocks toward the centre, not into the wall');
    }
    // Both teams' spills on one wing share a phase at every t.
    for (let t = 0; t < 24; t += 0.25) {
        for (const s of spills.filter(s => s.z < 0)) {
            const twin = spills.find(o => o.x === s.x && o.z === -s.z);
            assert.equal(hazardPhase(s, t), hazardPhase(twin, t));
        }
    }
});

test('every dynamic element stays live in the scene (never frozen into a static batch)', () => {
    // Regression: the four spills and two bollards share geometry + material, so
    // static batching merged them into one frozen copy: the spill telegraph never
    // showed and the bollards were invisible colliders.
    const arena = build('medium');
    const live = item => { let o = item.mesh; while (o.parent) o = o.parent; return o === arena.scene; };
    const lost = arena.dynamics.items.filter(item => !live(item)).map(item => `${item.el.type}@${item.el.x},${item.el.z}`);
    assert.deepEqual(lost, []);
    arena.clearMap();
});
