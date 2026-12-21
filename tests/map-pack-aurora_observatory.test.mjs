// map-pack-aurora_observatory.test.mjs — Aurora Observatory: art inside the
// play volume is pass-through decor, the orrery arms are a fair mirrored pair
// that never pinch, the gusts alternate edges and shove inward, each terrace has a
// pad in front of it, and the landmark dome sits off the midline and turns on
// the match clock.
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
const { barrierPoints, hazardPhase } = await import('../js/map-dynamics.js');
const pack = (await import('../js/map-packs/aurora_observatory.js')).default;

function build(quality) {
    const renderer = {
        scene: new THREE.Scene(), _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'aurora_observatory');
    art.buildMapArt(arena, arena._mapArtTier());
    return arena;
}

test('aurora_observatory art inside the play volume is declared pass-through decor', () => {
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
                inside = Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < 40;
            }
            if (inside && !(object.userData.decorative && object.userData.passThrough)) offenders.push(object.name || object.type);
        }
        assert.deepEqual(offenders, [], `${quality}: solid-looking art inside the court`);
        arena.clearMap();
    }
});

test('orrery arms: a counter-rotating mirrored pair, one per half, mirror-fair at every instant', () => {
    const arms = pack.dynamics.filter(el => el.type === 'rotatingBarrier');
    assert.equal(arms.length, 2);
    assert.deepEqual(arms.map(a => [a.x, a.z, a.spin].join()).sort(), ['0,-12,1', '0,12,-1']);
    for (const t of [0, 1.7, 3.3, 7.9]) {
        const [a, b] = arms.map(el => barrierPoints(el, t));
        a.forEach((p, i) => {
            assert.ok(Math.abs(p.x - b[i].x) < 1e-9 && Math.abs(p.z + b[i].z) < 1e-9, `t=${t} point ${i}`);
        });
    }
});

test('orrery arms never pinch: their sweeps clear each other, the net and every block by a body width', () => {
    const arms = pack.dynamics.filter(el => el.type === 'rotatingBarrier');
    const { blocks } = pack.layout(pack.map);
    for (const arm of arms) {
        const reach = arm.length + arm.radius;
        assert.ok(Math.abs(arm.z) - reach > 1.2, 'sweep stays off the net (no shared pivot scissor)');
        for (const b of blocks) {
            const dx = Math.max(0, Math.abs(b.x - arm.x) - b.halfWidth);
            const dz = Math.max(0, Math.abs(b.z - arm.z) - b.halfDepth);
            assert.ok(Math.hypot(dx, dz) - reach > 1.2, `arm at z=${arm.z} pinches against the block at ${b.x},${b.z}`);
        }
    }
});

test('cold gusts push inward from the open edges, and the two edges never blow together', () => {
    const gusts = pack.dynamics.filter(el => el.type === 'periodicHazard');
    assert.equal(gusts.length, 4);
    for (const g of gusts) {
        assert.equal(Math.sign(g.knockDir.x), -Math.sign(g.x), 'shoves away from the cliff edge');
        assert.ok(g.damage <= 5 && g.warn >= 2);
    }
    for (let t = 0; t < 26; t += 0.25) {
        const live = new Set(gusts.filter(g => hazardPhase(g, t) === 'active').map(g => Math.sign(g.x)));
        assert.ok(live.size <= 1, `t=${t}: both edges gusting`);
    }
});

test('every wing terrace has a jump pad in front of it', () => {
    const { blocks } = pack.layout(pack.map);
    const terraces = blocks.filter(b => b.style === 'bunker' && b.height === 3);
    const pads = pack.dynamics.filter(el => el.type === 'jumpPad');
    assert.equal(terraces.length, 4);
    for (const t of terraces) {
        assert.ok(pads.some(p => p.x === t.x && Math.sign(p.z) === Math.sign(t.z)
            && Math.abs(t.z) - t.halfDepth - Math.abs(p.z) > 2.9), `pad in front of terrace ${t.x},${t.z}`);
    }
});

test('the landmark dome sits off the east end of the midline and turns with the match clock', () => {
    const arena = build('medium');
    const dome = arena.objects.find(o => o.name === 'aurora-dome');
    assert.ok(dome, 'dome built');
    assert.ok(dome.position.x > arena.courtWidth / 2 + 20 && dome.position.z === 0);
    const before = dome.rotation.y;
    arena.dynamics.time = 15;
    dome.onBeforeRender();
    assert.notEqual(dome.rotation.y, before);
    arena.clearMap();
});
