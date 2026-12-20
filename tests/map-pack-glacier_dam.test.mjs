// map-pack-glacier_dam.test.mjs — the Glacier Dam pack keeps the promises of
// its design: big court, brief dynamics present, spillway gates never close
// the centre lane and never pinch a body against the static cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import pack from '../js/map-packs/glacier_dam.js';
import { validateMapPack } from '../js/map-packs/validate.js';
import { elementFootprints, sampleTimes } from '../js/map-dynamics.js';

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
