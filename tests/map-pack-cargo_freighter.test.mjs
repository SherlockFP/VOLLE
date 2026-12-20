// map-pack-cargo_freighter.test.mjs — design invariants of the Cargo
// Freighter pack that the generic pack validator does not know about.
import test from 'node:test';
import assert from 'node:assert/strict';
import pack from '../js/map-packs/cargo_freighter.js';
import { pathPosition, hazardPhase, sampleTimes } from '../js/map-dynamics.js';

const layout = pack.layout(pack.map);
const blocks = layout.blocks;
const cranes = pack.dynamics.filter(el => el.type === 'movingPlatform');
const sprays = pack.dynamics.filter(el => el.type === 'periodicHazard');
const overlap = (a, b, pad = 0) => Math.abs(a.x - b.x) < a.hw + b.hw + pad && Math.abs(a.z - b.z) < a.hd + b.hd + pad;
const foot = b => ({ x: b.x, z: b.z, hw: b.halfWidth, hd: b.halfDepth });

test('crane containers ride flush with the stack walls and never clip static cover', () => {
    assert.equal(cranes.length, 2);
    const stacks = blocks.filter(b => b.style === 'container-stack' && Math.abs(b.z) < 30);
    for (const crane of cranes) {
        assert.ok(stacks.every(s => s.height === crane.height), 'crane top is flush with the double stacks');
        assert.ok(crane.bottom >= 1.8 + 0.4, 'players walk (and the ball flies) under a crane container');
        // Eased ping-pong peaks at pi * run / period: keep riders near run speed (14 s was ~17 m/s).
        const run = Math.hypot(crane.path[1].x - crane.path[0].x, crane.path[1].z - crane.path[0].z);
        assert.ok(Math.PI * run / crane.period <= 9, `crane peak speed ${(Math.PI * run / crane.period).toFixed(1)} m/s`);
        for (const t of [0, ...sampleTimes(crane, 32)]) {
            const p = pathPosition(crane.path, crane.period, t, crane.offset);
            const box = { x: p.x, z: p.z, hw: crane.halfWidth, hd: crane.halfDepth };
            for (const b of blocks) {
                // Anything under the crane must stay below its bottom.
                if (overlap(box, foot(b))) assert.ok(b.height <= crane.bottom, `crane clips ${b.style} at t=${t.toFixed(1)}`);
            }
        }
        // At each end of its run it docks beside a stack wall (step-across gap < 0.5 m).
        for (const end of crane.path) {
            const gap = Math.min(...stacks.filter(s => Math.abs(s.z - end.z) < s.halfDepth)
                .map(s => Math.abs(s.x - end.x) - s.halfWidth - crane.halfWidth));
            assert.ok(gap > 0 && gap < 0.5, `dock gap ${gap}`);
        }
    }
});

test('every raised stack can be climbed from a neighbouring step container', () => {
    for (const stack of blocks.filter(b => b.style === 'container-stack' && Math.abs(b.z) < 30)) {
        const step = blocks.find(b => b.style === 'container' && b !== stack && overlap(foot(stack), foot(b), 2));
        assert.ok(step, `stack at ${stack.x},${stack.z} has a step`);
        assert.ok(step.height <= 3.2 && stack.height - step.height <= 3.2, 'double-jump reach');
    }
});

test('wave spray alternates rails (one side is always safe) and is telegraphed', () => {
    assert.equal(sprays.length, 2);
    assert.equal(sprays[0].x, -sprays[1].x, 'one hazard per rail');
    for (let t = 0; t < 24; t += 0.05) {
        assert.ok(!(hazardPhase(sprays[0], t) === 'active' && hazardPhase(sprays[1], t) === 'active'), `both rails active at t=${t}`);
    }
    for (const el of sprays) {
        assert.ok(el.warn >= 2 && el.damage <= 20, 'fair telegraph and light damage');
        assert.equal(Math.sign(el.knockDir.x), -Math.sign(el.x), 'spray shoves toward the centre, never overboard');
    }
});

test('the crosswind covers the midship lane and the pack ships its own scenery', () => {
    const wind = pack.dynamics.find(el => el.type === 'windZone');
    assert.ok(wind && wind.z === 0 && wind.halfWidth >= pack.map.courtWidth / 2 - 3);
    assert.equal(typeof pack.art, 'function');
    assert.ok(pack.map.courtWidth >= 120 && pack.map.courtLength >= 140, 'a big map');
});
