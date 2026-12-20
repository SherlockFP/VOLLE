// map-pack-skyline_atrium.test.mjs — design guarantees of the Skyline Atrium
// pack that the generic map-pack validator does not check.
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

const { default: pack } = await import('../js/map-packs/skyline_atrium.js');
const { validateMapPack } = await import('../js/map-packs/validate.js');
const { barrierAngle, elementFootprints, sampleTimes, speedPadVelocity } = await import('../js/map-dynamics.js');
const { getParkourLayout } = await import('../js/arena.js');

const byType = type => pack.dynamics.filter(el => el.type === type);

test('skyline_atrium passes the validator and is a big court', () => {
    assert.deepEqual(validateMapPack(pack), []);
    assert.ok(pack.map.courtLength >= 140 && pack.map.courtWidth >= 120);
    assert.ok(pack.drawCallBudget <= 120);
});

test('each revolving door is two bars a quarter turn apart (four wings)', () => {
    const doors = byType('rotatingBarrier');
    assert.equal(doors.length, 4);
    for (const z of [-20, 20]) {
        const pair = doors.filter(el => el.z === z);
        assert.equal(pair.length, 2);
        for (const t of [0, 1.3, 4.4]) {
            const diff = Math.abs(barrierAngle(pair[0], t) - barrierAngle(pair[1], t)) % Math.PI;
            assert.ok(Math.abs(diff - Math.PI / 2) < 1e-9, `wings at z=${z} t=${t}`);
        }
        assert.ok(pair[0].height <= 1.5, 'door wings are jumpable');
    }
});

test('escalator cars stay on their own half and travelators push toward mid', () => {
    for (const el of byType('movingPlatform')) {
        const side = Math.sign(el.path[0].z);
        for (const t of sampleTimes(el, 16)) {
            for (const f of elementFootprints(el, t)) assert.ok(Math.sign(f.z) === side && Math.abs(f.z) - f.hd > 2, 'car stays off the net');
        }
    }
    for (const el of byType('speedPad')) assert.equal(Math.sign(el.dir.z), -Math.sign(el.z), 'travelator points at the net');
});

test('a boosted travelator run never ends in the parkour chain or cover', () => {
    const obstacles = [
        ...getParkourLayout(pack.id).pieces,
        ...pack.layout(pack.map).blocks
    ];
    for (const el of byType('speedPad')) {
        const { vz } = speedPadVelocity(el);
        // Rider keeps the push for its duration (0.8 s) after leaving the strip.
        const exitZ = el.z + Math.sign(vz) * el.halfDepth;
        const endZ = exitZ + vz * 0.8;
        const [z0, z1] = [Math.min(el.z, endZ), Math.max(el.z, endZ)];
        for (const o of obstacles) {
            const hitX = Math.abs(o.x - el.x) < o.halfWidth + el.halfWidth + 0.5;
            const hitZ = o.z + o.halfDepth > z0 && o.z - o.halfDepth < z1;
            assert.ok(!(hitX && hitZ), `travelator at (${el.x}, ${el.z}) runs into (${o.x}, ${o.z})`);
        }
    }
});

test('sliding screens are full cover that never blocks the centre lane or crowds cover', () => {
    const screens = byType('movingCover');
    assert.equal(screens.length, 4);
    const blocks = pack.layout(pack.map).blocks;
    for (const el of screens) {
        assert.ok(el.height >= 2, 'screens hide a standing player');
        for (const t of sampleTimes(el, 32)) {
            for (const f of elementFootprints(el, t)) {
                assert.ok(Math.abs(f.x) - f.hw >= 4, `screen enters the centre lane at t=${t}`);
                for (const b of blocks) {
                    const gap = Math.max(Math.abs(f.x - b.x) - f.hw - b.halfWidth, Math.abs(f.z - b.z) - f.hd - b.halfDepth);
                    assert.ok(gap >= 1.5, `screen crowds ${b.style} at (${b.x}, ${b.z})`);
                }
            }
        }
    }
});
