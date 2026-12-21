// bot-pads.test.mjs — host bots use map-pack pads (js/bot.js _updatePads):
// walk to a jump pad and hop onto the top its launch clears, or step on a
// speed pad that pushes toward their goal; one trip per cooldown, never into
// a hazard. Runs the shipped Bot source with the real pad helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as dyn from '../js/map-dynamics.js';

const source = readFileSync(new URL('../js/bot.js', import.meta.url), 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace(/^export /gm, '');
class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { return this.set(v.x, v.y, v.z); }
    subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y, a.z - b.z); }
    length() { return Math.hypot(this.x, this.y, this.z); }
    normalize() { return this.multiplyScalar(1 / (this.length() || 1)); }
    multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s); }
    add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
    addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
    negate() { return this.multiplyScalar(-1); }
}
const rng = Object.create(Math);
rng.random = () => 0.1; // always rolls a jump-pad trip when one fits
const Bot = runInNewContext(`${source}\nBot`, {
    THREE: { Vector3 }, Math: rng, tickSkillCooldowns() {}, useSkill() {},
    insideRect: dyn.insideRect, speedPadEntry: dyn.speedPadEntry,
    segmentTouchesRect: dyn.segmentTouchesRect, speedPadVelocity: dyn.speedPadVelocity
});

const RAMPART = { x: -16, z: -20, y: 4.2, halfWidth: 2, halfDepth: 8 };
function fixture(plan, at = { x: -6, z: -14 }) {
    const bot = Object.assign(Object.create(Bot.prototype), {
        alive: true, hp: 100, maxHp: 100, shield: 0, radius: 0.5,
        loadout: { skill: 'slow' }, skillCooldowns: {}, runeBonuses: {},
        skillChance: 0, moveSpeed: 5.5, team: 'red',
        position: new Vector3(at.x, 0, at.z), velocity: new Vector3(),
        group: { position: new Vector3(), rotation: {}, scale: { setScalar() {} } },
        arena: { bounds: { minX: -20, maxX: 20, minZ: -30, maxZ: 30 }, collidables: [], platforms: [RAMPART],
            dynamics: { botPadPlan: () => plan } },
        spawnAnim: 1, attackTimer: 0, strafeTimer: 100, strafeDir: 1,
        _gameRef: {}, _defenseIntent: 'none', _defenseDodgeLatch: 0, _padCooldown: 0,
        _tendencyDepthBias: 0, _tendencyApproachMul: 1, _tendencyLateralMul: 1,
        drawHpBar() {}, setTargetOutline() {},
    });
    for (const key of ['_toBall', '_ballDir', '_predOffset', '_interceptTarget',
        '_toIntercept', '_dodgeDir', '_perpDir']) bot[key] = new Vector3();
    return bot;
}
const jumpPlan = (hazards = []) => ({
    jumps: [{ x: -12, z: -20, landing: dyn.jumpPadLanding(-12, -20, 15, [RAMPART]) }], speeds: [], hazards
});

test('a free bot walks to a jump pad, hops onto the rampart, holds it, then walks off', () => {
    const bot = fixture(jumpPlan());
    let maxY = 0;
    let topAt = -1;
    for (let frame = 0; frame < 60 * 8.5; frame++) {
        bot.update(1 / 60, null);
        maxY = Math.max(maxY, bot.position.y);
        if (topAt < 0 && bot._pkMode === 2) topAt = frame;
    }
    assert.equal(bot.padUses, 1, 'one trip per cooldown, no looping');
    assert.ok(topAt > 0, 'reached the top');
    assert.ok(Math.abs(maxY - 4.6) < 0.05, `arc peaks just above the 4.2 m top (${maxY})`);
    assert.equal(bot.position.y, 0, 'walked off again once the hold ran out');
});

test('a pad inside a hazard is never chosen; a targeted bot drops the trip', () => {
    const hazard = { type: 'periodicHazard', x: -12, z: -20, halfWidth: 2, halfDepth: 2 };
    const avoid = fixture(jumpPlan([hazard]));
    for (let frame = 0; frame < 60 * 6; frame++) avoid.update(1 / 60, null);
    assert.equal(avoid.padUses, undefined);
    assert.equal(avoid.position.y, 0);

    const busy = fixture(jumpPlan());
    busy.update(1 / 60, null);
    assert.ok(busy._padGoal, 'trip planned');
    busy._updatePads(1 / 60, { active: true, targetPlayer: busy }, 5.5);
    assert.equal(busy._padGoal, null);
    assert.ok(busy._padCooldown > 0);
});

test('a bot heading for a far goal steps onto a speed pad that pushes that way', () => {
    const pad = { type: 'speedPad', x: -4, z: -20, halfWidth: 1.5, halfDepth: 5, dir: { x: 0, z: 1 }, boost: 14 };
    const bot = fixture({ jumps: [], speeds: [pad], hazards: [] }, { x: -2, z: -27 });
    bot.seekTarget = { x: -4, z: -3 };
    let onPad = false;
    for (let frame = 0; frame < 60 * 3 && !onPad; frame++) {
        bot.update(1 / 60, null);
        onPad = dyn.insideRect(pad, bot.position.x, bot.position.z);
    }
    assert.ok(onPad, 'walked onto the pad');
    assert.equal(bot.padUses, 1);
    // The push must not cross a hazard: same goal, hazard in the push lane -> skipped.
    const blocked = fixture({ jumps: [], speeds: [pad], hazards: [{ x: -4, z: -12, halfWidth: 2, halfDepth: 1 }] }, { x: -2, z: -27 });
    blocked.seekTarget = { x: -4, z: -3 };
    blocked.update(1 / 60, null);
    assert.ok(!blocked._padGoal, "push lane crosses a hazard");
});
