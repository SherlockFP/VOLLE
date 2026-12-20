// map-pack-skyline_atrium.test.mjs — design guarantees of the Skyline Atrium
// pack that the generic map-pack validator does not check.
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: pack } = await import('../js/map-packs/skyline_atrium.js');
const { validateMapPack } = await import('../js/map-packs/validate.js');
const { barrierAngle, elementFootprints, sampleTimes } = await import('../js/map-dynamics.js');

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
