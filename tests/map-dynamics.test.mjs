// map-dynamics.test.mjs — the pure state functions behind map-pack dynamics
// (js/map-dynamics.js): every element's state is f(match time), so host and
// clients agree with no packets. Also drives the runtime against the REAL
// vendored three.js and a stub arena: colliders follow the mover, riders are
// carried, the ball is pushed out, hazards hit once per activation.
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
const {
    cycleTime, pathPosition, barrierAngle, barrierPoints, hazardPhase, hazardCycle, padLaunch,
    speedPadVelocity, elementFootprints, createMapDynamics, JUMP_PAD_RADIUS, DYNAMIC_TYPES,
    jumpPadLanding, speedPadEntry, segmentTouchesRect, nearestCues
} = await import('../js/map-dynamics.js');
const { blockCollider } = await import('../js/arena.js');

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ~ ${b}`);

test('cycleTime wraps into [0, period) for any t, negative included', () => {
    near(cycleTime(0, 4), 0);
    near(cycleTime(5, 4), 1);
    near(cycleTime(-1, 4), 3);
    near(cycleTime(3, 4, 2), 1);
});

test('pathPosition ping-pongs start -> end -> start once per period, eased at the ends', () => {
    const path = [{ x: -10, z: 5 }, { x: 10, z: 5 }];
    assert.deepEqual(pathPosition(path, 8, 0), { x: -10, z: 5 });
    near(pathPosition(path, 8, 4).x, 10);
    near(pathPosition(path, 8, 8).x, -10, 1e-9);
    near(pathPosition(path, 8, 2).x, 0, 1e-9); // quarter period = halfway
    // Eased: the first 0.1 s moves far less than the middle 0.1 s.
    const start = Math.abs(pathPosition(path, 8, 0.1).x - -10);
    const middle = Math.abs(pathPosition(path, 8, 2.1).x - pathPosition(path, 8, 2).x);
    assert.ok(start < middle / 10);
    // Polyline: halfway along the total length lands on the corner.
    const corner = pathPosition([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }], 4, 1);
    near(corner.x, 10, 1e-9);
    near(corner.z, 0, 1e-9);
    // Determinism: same t, same answer (host and client agree).
    assert.deepEqual(pathPosition(path, 8, 123.456), pathPosition(path, 8, 123.456));
});

test('rotating barrier: angle is linear in t, spin flips direction, circles span the bar', () => {
    const el = { type: 'rotatingBarrier', x: 3, z: -20, length: 6, radius: 0.5, period: 8, spin: 1 };
    near(barrierAngle(el, 0), 0);
    near(barrierAngle(el, 2), Math.PI / 2);
    near(barrierAngle({ ...el, spin: -1 }, 2), -Math.PI / 2);
    const points = barrierPoints(el, 0);
    near(points[0].x, -3);
    near(points.at(-1).x, 9);
    for (let i = 1; i < points.length; i++) {
        assert.ok(Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z) <= 1 + 1e-9, 'touching circles');
    }
});

test('hazard phases: warn >= its telegraph before every window, active for duration, idle otherwise', () => {
    const el = { period: 10, start: 4, duration: 1.5, warn: 2 };
    assert.equal(hazardPhase(el, 0), 'idle');
    assert.equal(hazardPhase(el, 1.99), 'idle');
    assert.equal(hazardPhase(el, 2.01), 'warn');
    assert.equal(hazardPhase(el, 3.99), 'warn');
    assert.equal(hazardPhase(el, 4), 'active');
    assert.equal(hazardPhase(el, 5.49), 'active');
    assert.equal(hazardPhase(el, 5.51), 'idle');
    assert.equal(hazardPhase(el, 14.5), 'active');
    // Every activation is preceded by the full telegraph.
    for (let t = 0; t < 40; t += 0.05) {
        if (hazardPhase(el, t) === 'active' && hazardPhase(el, t - 0.05) !== 'active') {
            assert.equal(hazardPhase(el, t - 1.9), 'warn');
        }
    }
    assert.notEqual(hazardCycle(el, 4.5), hazardCycle(el, 14.5));
    assert.equal(hazardCycle(el, 4.5), hazardCycle(el, 5.2));
});

test('pads: launch impulse and speed-pad velocity follow the element', () => {
    assert.deepEqual(padLaunch({ impulse: 13 }), { vy: 13, vx: 0, vz: 0 });
    assert.equal(padLaunch({}).vy, 14);
    const v = speedPadVelocity({ dir: { x: 3, z: 4 }, boost: 10 });
    near(v.vx, 6);
    near(v.vz, 8);
    assert.equal(elementFootprints({ type: 'jumpPad', x: 1, z: 2 })[0].hw, JUMP_PAD_RADIUS);
    assert.ok(DYNAMIC_TYPES.includes('windZone'));
});

function stubArena() {
    const scene = new THREE.Scene();
    const arena = {
        scene, objects: [], collidables: [], platforms: [], jumpPads: null,
        bounds: { minX: -50, maxX: 50, minZ: -60, maxZ: 60 },
        add(obj) { scene.add(obj); this.objects.push(obj); return obj; },
        _addSolidBox(mesh, x, z, hw, hd, h, standable = true, bottom = 0) {
            const box = blockCollider({ x, z, halfWidth: hw, halfDepth: hd, height: h, bottom });
            this.collidables.push({ mesh, pos: new THREE.Vector3(x, (bottom + h) / 2, z), radius: Math.min(hw, hd), ...box });
            if (standable === 'always' || (standable && h <= 4.5)) this.platforms.push({ x, z, y: h, halfWidth: hw, halfDepth: hd, solid: true });
        },
        _addSolidColumn(mesh, x, z, radius, top, standable = true, bottom = 0) {
            this.collidables.push({ mesh, pos: new THREE.Vector3(x, 1.7, z), radius, bottom, top });
        }
    };
    return arena;
}

test('runtime: moving cover drags its collider, carries a rider, shoves walkers and the ball', () => {
    const arena = stubArena();
    const el = { type: 'movingPlatform', halfWidth: 2, halfDepth: 2, height: 1.2, period: 8, path: [{ x: -10, z: 0 }, { x: 10, z: 0 }] };
    const dyn = createMapDynamics(arena, [el], THREE);
    assert.equal(arena.objects.length, 1, 'one mesh per element');
    const box = arena.collidables[0];
    near(box.minX, -12);
    const rider = { position: new THREE.Vector3(-10, 1.2 + 1.7, 0), height: 1.7, radius: 0.7 };
    const walker = { position: new THREE.Vector3(-7.2, 1.7, 0), height: 1.7, radius: 0.7 };
    const ball = { position: new THREE.Vector3(-6.5, 0.8, 0), velocity: new THREE.Vector3(0, 0, 0), radius: 0.47 };
    let t = 0;
    for (let i = 0; i < 60; i++) {
        t += 1 / 60;
        dyn.update(t, 1 / 60, { bodies: [rider, walker], ball });
    }
    const p = pathPosition(el.path, el.period, t);
    near(box.minX, p.x - 2, 1e-9);
    near(arena.platforms[0].x, p.x, 1e-9);
    near(arena.objects[0].position.x, p.x, 1e-9);
    near(rider.position.x, p.x, 1e-6);
    assert.ok(walker.position.x >= box.maxX + walker.radius - 1e-6, 'walker shoved ahead of the cover');
    assert.ok(ball.position.x >= box.maxX + ball.radius - 1e-6, 'ball pushed out');
    assert.ok(ball.velocity.x > 0, 'ball picks up the mover velocity');
    dyn.dispose();
});

test('runtime: hazard knockback + once-per-activation damage; bots step out of a telegraph', () => {
    const arena = stubArena();
    const el = { type: 'periodicHazard', x: 0, z: 0, halfWidth: 4, halfDepth: 2, period: 10, start: 4, duration: 1.5, warn: 2, damage: 20, knockback: 10 };
    const dyn = createMapDynamics(arena, [el], THREE);
    assert.ok(arena.objects[0].userData.passThrough);
    const player = { position: new THREE.Vector3(1, 1.7, 0.5), height: 1.7, radius: 0.7, verticalVel: 0, onGround: true };
    const bot = { position: new THREE.Vector3(-1, 0, 0), radius: 0.5, moveSpeed: 8 };
    dyn.update(3, 1 / 60, { bodies: [bot] });
    for (let i = 0; i < 60; i++) dyn.update(3 + i / 60, 1 / 60, { bodies: [bot] });
    assert.ok(Math.abs(bot.position.x) > 4 || Math.abs(bot.position.z) > 2, 'bot left the warned footprint');
    dyn.update(4.1, 1 / 60, { bodies: [player] });
    assert.equal(dyn.hazardDamage(player), 20);
    assert.equal(dyn.hazardDamage(player), 0, 'once per activation');
    assert.ok(player.verticalVel > 0);
    const x0 = player.position.x;
    dyn.update(4.2, 0.05, { bodies: [player] });
    assert.ok(player.position.x > x0, 'knocked away from the hazard centre');
    dyn.update(14.1, 1 / 60, { bodies: [] });
    player.position.set(0, 1.7, 0);
    assert.equal(dyn.hazardDamage(player), 20, 'next activation hits again');
});

test('runtime: jump pads register with the arena and leave on dispose; rotating bars move their circles', () => {
    const arena = stubArena();
    const dyn = createMapDynamics(arena, [
        { type: 'jumpPad', x: 5, z: 5, impulse: 12 },
        { type: 'rotatingBarrier', x: 0, z: -20, length: 4, radius: 0.5, height: 1.4, period: 4, spin: 1 }
    ], THREE);
    assert.equal(arena.jumpPads.length, 1);
    assert.equal(arena.jumpPads[0].impulse, 12);
    dyn.update(1, 1 / 60, {});
    const points = barrierPoints({ x: 0, z: -20, length: 4, radius: 0.5, period: 4, spin: 1 }, 1);
    const cols = arena.collidables.filter(c => !Number.isFinite(c.minX));
    near(cols[0].pos.x, points[0].x, 1e-9);
    near(cols[0].pos.z, points[0].z, 1e-9);
    dyn.dispose();
    assert.equal(arena.jumpPads.length, 0);
    assert.equal(createMapDynamics(arena, [], THREE), null);
});

test('jumpPadLanding: nearest top the launch clears, within reach, inset from the near edge', () => {
    const tops = [
        { x: 66, z: 36, y: 4.2, halfWidth: 2, halfDepth: 18 },   // rampart 3 m from the pad
        { x: 61, z: 36, y: 8, halfWidth: 2, halfDepth: 2 },      // too high for impulse 15 (peak 5.6)
        { x: 61, z: 36, y: 0.5, halfWidth: 4, halfDepth: 4 },    // too low to be worth a hop
        { x: 80, z: 36, y: 3, halfWidth: 2, halfDepth: 2 }       // out of reach
    ];
    const hit = jumpPadLanding(61, 36, 15, tops);
    assert.equal(hit.top, tops[0]);
    near(hit.x, 64.7, 1e-9);
    near(hit.z, 36, 1e-9);
    assert.equal(jumpPadLanding(61, 36, 9, tops), null, 'impulse 9 peaks at ~2 m');
    assert.equal(jumpPadLanding(61, 36, 15, []), null);
});

test('speedPadEntry: only when the push heads toward a far goal and the detour is small', () => {
    const pad = { type: 'speedPad', x: 0, z: -30, halfWidth: 2, halfDepth: 6, dir: { x: 0, z: 1 }, boost: 14 };
    const entry = speedPadEntry(pad, 1, -38, 0, -2);
    near(entry.x, 1, 1e-9);
    near(entry.z, -35.6, 1e-9);
    const side = speedPadEntry(pad, 6, -30, 0, -2);
    near(side.x, 1.6, 1e-9, 'stepping on from the side is fine');
    near(side.z, -30, 1e-9);
    assert.equal(speedPadEntry(pad, 1, -38, 0, -32), null, 'goal too close');
    assert.equal(speedPadEntry(pad, 1, -10, 0, -50), null, 'goal behind the push');
    assert.equal(speedPadEntry(pad, 30, -38, 30, -2), null, 'detour too long');
});

test('segmentTouchesRect + nearestCues', () => {
    const rect = { x: 0, z: 0, halfWidth: 2, halfDepth: 2 };
    assert.equal(segmentTouchesRect(rect, -10, 0, 10, 0), true);
    assert.equal(segmentTouchesRect(rect, -10, 5, 10, 5), false);
    assert.equal(segmentTouchesRect(rect, -10, 3, 10, 3, 1.5), true);
    const at = (kind, x, z, halfWidth = 1, halfDepth = 1) => ({ kind, el: { x, z, halfWidth, halfDepth } });
    const cues = [at('warn', 30, 0), at('warn', 6, 0), at('active', 100, 0), at('warn', -11, 0)];
    assert.deepEqual(nearestCues(cues, 0, 0).map(c => c.x), [5, -10]);
    assert.deepEqual(nearestCues(cues, 0, 0, 5).map(c => c.x), [5, -10, 29], 'out-of-range cue dropped');
    assert.deepEqual(nearestCues([], 0, 0), []);
    // A long strip sounds from its point nearest the listener, not its far-off centre.
    assert.deepEqual(nearestCues([at('active', 60, 0, 3, 50)], 20, 40), [{ kind: 'active', x: 57, z: 40 }]);
});

test('runtime: hazard phase changes emit one audio cue each (warn, then active), none on idle', () => {
    const arena = stubArena();
    const el = { type: 'periodicHazard', x: 3, z: 4, halfWidth: 2, halfDepth: 2, period: 10, start: 4, duration: 1.5, warn: 2 };
    const dyn = createMapDynamics(arena, [el], THREE);
    const seen = [];
    for (let i = 0; i <= 1000; i++) {
        dyn.update(i / 100, 0.01, {});
        for (const cue of dyn.cues) seen.push([i / 100, cue.kind, cue.el.x, cue.el.z]);
    }
    assert.deepEqual(seen, [[2, 'warn', 3, 4], [4, 'active', 3, 4]]);
});

test('runtime: botPadPlan pairs each jump pad with a reachable static top and skips movers', () => {
    const arena = stubArena();
    arena.platforms.push({ x: 66, z: 36, y: 4.2, halfWidth: 2, halfDepth: 18, solid: true });
    const dyn = createMapDynamics(arena, [
        { type: 'jumpPad', x: 61, z: 36, impulse: 15 },
        { type: 'jumpPad', x: -40, z: 0, impulse: 15 },
        { type: 'movingPlatform', halfWidth: 2, halfDepth: 2, height: 2, period: 8, path: [{ x: -38, z: 0 }, { x: -30, z: 0 }] },
        { type: 'speedPad', x: 0, z: -30, halfWidth: 2, halfDepth: 6, dir: { x: 0, z: 1 } },
        { type: 'periodicHazard', x: 0, z: 0, halfWidth: 2, halfDepth: 2, period: 8 }
    ], THREE);
    const plan = dyn.botPadPlan();
    assert.equal(plan.jumps.length, 1, 'the pad next to the moving platform has no landing');
    assert.equal(plan.jumps[0].landing.top.y, 4.2);
    assert.equal(plan.speeds.length, 1);
    assert.equal(plan.hazards.length, 1);
    assert.equal(dyn.botPadPlan(), plan, 'built once');
});
