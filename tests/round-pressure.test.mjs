// round-pressure.test.mjs — pure schedule behind the casual-round stall breaker
// and underdog shield (js/round-pressure.js), plus the wiring that keeps it
// out of ranked and host-authoritative.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
    ROUND_PRESSURE, PRESSURE_EXCLUDED_MODES, pressurePhase, pressureBallMul, zoneRadius, isOutsideZone, underdogTeam
} = await import('../js/round-pressure.js');

const game = readFileSync(new URL('../js/game.js', import.meta.url), 'utf8');
const bot = readFileSync(new URL('../js/bot.js', import.meta.url), 'utf8');

test('phase schedule: calm -> pressure -> zone', () => {
    assert.equal(pressurePhase(0), 'calm');
    assert.equal(pressurePhase(NaN), 'calm');
    assert.equal(pressurePhase(ROUND_PRESSURE.pressureAt - 0.01), 'calm');
    assert.equal(pressurePhase(ROUND_PRESSURE.pressureAt), 'pressure');
    assert.equal(pressurePhase(ROUND_PRESSURE.zoneAt), 'zone');
});

test('ball floor ramps monotonically from 1 to maxBallMul and clamps', () => {
    assert.equal(pressureBallMul(0), 1);
    assert.equal(pressureBallMul(ROUND_PRESSURE.pressureAt), 1);
    assert.equal(pressureBallMul(ROUND_PRESSURE.zoneFullAt), ROUND_PRESSURE.maxBallMul);
    assert.equal(pressureBallMul(1e6), ROUND_PRESSURE.maxBallMul);
    let last = 0;
    for (let t = 0; t <= 120; t += 5) {
        const v = pressureBallMul(t);
        assert.ok(v >= last);
        last = v;
    }
});

test('zone shrinks from full court to the minimum, never below it', () => {
    assert.equal(zoneRadius(ROUND_PRESSURE.zoneAt, 80), 80);
    assert.equal(zoneRadius(ROUND_PRESSURE.zoneFullAt, 80), ROUND_PRESSURE.minRadius);
    assert.equal(zoneRadius(1e6, 80), ROUND_PRESSURE.minRadius);
    const mid = zoneRadius((ROUND_PRESSURE.zoneAt + ROUND_PRESSURE.zoneFullAt) / 2, 80);
    assert.ok(mid < 80 && mid > ROUND_PRESSURE.minRadius);
    assert.equal(zoneRadius(1e6, 5), 5); // tiny court: minimum capped at full
    assert.equal(isOutsideZone(0, 9.9, 0, 0, 10), false);
    assert.equal(isOutsideZone(0, 10.1, 0, 0, 10), true);
});

test('underdog team needs a 2-round deficit', () => {
    assert.equal(underdogTeam(0, 0), null);
    assert.equal(underdogTeam(2, 1), null);
    assert.equal(underdogTeam(3, 1), 'blue');
    assert.equal(underdogTeam(1, 4), 'red');
});

test('ranked/special modes stay clean and only the host applies effects', () => {
    for (const id of ['competitive', 'hotpotato', 'goal_rush', 'rally_duel', 'ffa']) {
        assert.ok(PRESSURE_EXCLUDED_MODES.includes(id), id);
    }
    assert.match(game, /_roundPressureEnabled\(\) \{\s*return !this\._powerUpsDisabled/);
    assert.match(game, /if \(this\._zoneTick\(player, dt\)\)/); // inside host-only updateMapHazards
    assert.match(game, /if \(authoritative\) this\._updateBotSeek\(\);/);
    assert.match(game, /if \(!fromNetwork\) this\._grantUnderdogShield\(\);/);
});

test('bots honour the speed pickup and the host-assigned seek target', () => {
    assert.match(bot, /_powerUpSpeedMultiplier/);
    assert.match(bot, /_seekPoint\(moveSpeed, dt\)/);
});
