// Mesa Speedway: the pace car only sweeps its lane while the lane hazard is
// live, stays inside its lane, and never shares space with static cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import pack from '../js/map-packs/mesa_speedway.js';
import { validateMapPack, layoutFootprints } from '../js/map-packs/validate.js';
import { hazardPhase, pathPosition, elementFootprints, sampleTimes } from '../js/map-dynamics.js';

const cars = pack.dynamics.filter(el => el.type === 'movingCover');
const hazards = pack.dynamics.filter(el => el.type === 'periodicHazard');

test('mesa_speedway passes the pack validator', () => {
    assert.deepEqual(validateMapPack(pack), []);
});

test('each pace car rushes through the middle of its lane while that lane hazard is active', () => {
    assert.equal(cars.length, 4);
    assert.equal(hazards.length, 4);
    for (const car of cars) {
        const lane = hazards.find(h => h.x === car.path[0].x && Math.sign(h.z) === Math.sign(car.path[0].z));
        assert.ok(lane, 'car has a lane hazard');
        const mid = (car.path[0].z + car.path[1].z) / 2;
        // Car passes the lane centre at u = 0.25 and 0.75 of its period.
        for (const u of [0.25, 0.75]) {
            const t = u * car.period - (car.offset || 0) + car.period * 3;
            assert.ok(Math.abs(pathPosition(car.path, car.period, t, car.offset).z - mid) < 0.01);
            assert.equal(hazardPhase(lane, t), 'active', `lane live when the car passes (u=${u})`);
        }
        // And the car always stays inside the painted lane strip.
        for (const t of sampleTimes(car, 32)) {
            const p = pathPosition(car.path, car.period, t, car.offset);
            assert.ok(Math.abs(p.x - lane.x) + car.halfWidth <= lane.halfWidth);
            assert.ok(Math.abs(p.z - lane.z) + car.halfDepth <= lane.halfDepth + 0.01);
        }
    }
});

test('moving parts never overlap static cover', () => {
    const cover = layoutFootprints(pack.layout(pack.map));
    for (const el of pack.dynamics) {
        for (const t of [0, ...sampleTimes(el, 32)]) {
            for (const f of elementFootprints(el, t)) {
                if (!f.solid) continue;
                for (const c of cover) {
                    const gap = Math.max(Math.abs(f.x - c.x) - f.hw - c.hw, Math.abs(f.z - c.z) - f.hd - c.hd);
                    assert.ok(gap >= 1.5, `${el.type} near ${c.style} at t=${t.toFixed(2)}`);
                }
            }
        }
    }
});

test('lane hazard knocks a player from the lane centre all the way out of the lane', () => {
    // map-dynamics _knockback pushes at `knockback` m/s for 0.35 s.
    for (const h of hazards) assert.ok(h.knockback * 0.35 > h.halfWidth + 0.5, `${h.x},${h.z}`);
});

test('the sun crosses the court sideways, so neither team plays into it', () => {
    assert.equal(pack.lighting.sun[2], 0);
});
