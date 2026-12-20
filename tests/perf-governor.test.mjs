import test from 'node:test';
import assert from 'node:assert/strict';
import { ADAPTIVE_LEVELS, FrameGovernor, detectDeviceProfile } from '../js/perf-governor.js';

// Feed `ms` of frames at a fixed interval; returns every level change seen.
function run(governor, frameMs, totalMs, hold = false) {
    const changes = [];
    for (let t = 0; t < totalMs; t += frameMs) {
        const level = governor.sample(frameMs, hold);
        if (level !== null) changes.push(level);
    }
    return changes;
}

test('smooth 60 fps never changes level', () => {
    const g = new FrameGovernor();
    assert.deepEqual(run(g, 16.7, 60000), []);
    assert.equal(g.level, 0);
});

test('sustained frame drops step down one level at a time, not on a single bad window', () => {
    const g = new FrameGovernor({ settleMs: 0 });
    assert.deepEqual(run(g, 33, 1100), [], 'one bad window is not enough');
    assert.deepEqual(run(g, 33, 1100), [1]);
    run(g, 33, 6000);
    assert.ok(g.level >= 2 && g.level <= ADAPTIVE_LEVELS.length - 1);
    run(g, 33, 60000);
    assert.equal(g.level, ADAPTIVE_LEVELS.length - 1, 'stops at the last level');
});

test('recovers after a long clean stretch and backs off when the probe fails (no oscillation)', () => {
    const g = new FrameGovernor({ settleMs: 0, upgradeAfterMs: 4000 });
    run(g, 33, 2500);
    assert.equal(g.level, 1);
    assert.deepEqual(run(g, 16.7, 3900), [], 'waits the full clean period');
    assert.deepEqual(run(g, 16.7, 1200), [0]);
    // Level 0 is too heavy again: drop back, and the next probe waits twice as long.
    assert.deepEqual(run(g, 33, 2500), [1]);
    assert.deepEqual(run(g, 16.7, 6000), [], 'backed-off wait');
    assert.deepEqual(run(g, 16.7, 3000), [0]);
});

test('hold defers changes during critical moments; stalls and tab switches are ignored', () => {
    const g = new FrameGovernor({ settleMs: 0 });
    assert.deepEqual(run(g, 40, 5000, true), []);
    assert.equal(g.level, 0);
    assert.deepEqual(run(g, 40, 1100), [1], 'applies once the hold ends');
    const h = new FrameGovernor({ settleMs: 0 });
    assert.deepEqual(run(h, 1000, 30000), [], 'frames over 250 ms are not a render signal');
});

test('a 30 fps cap is judged against its own budget', () => {
    const g = new FrameGovernor({ settleMs: 0 });
    g.setTargetFps(30);
    assert.deepEqual(run(g, 33.4, 20000), []);
});

test('device profile: phones are mobile, only reported weak hardware is low-end', () => {
    const env = (ua, extra = {}, coarse = false) => ({
        navigator: { userAgent: ua, maxTouchPoints: coarse ? 5 : 0, hardwareConcurrency: 8, ...extra },
        matchMedia: () => ({ matches: coarse })
    });
    const desktop = detectDeviceProfile(env('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130'));
    assert.equal(desktop.mobile, false);
    const iphone = detectDeviceProfile(env('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148', { hardwareConcurrency: 4 }, true));
    assert.deepEqual([iphone.mobile, iphone.lowEnd], [true, false]);
    const ipad = detectDeviceProfile(env('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', {}, true));
    assert.equal(ipad.mobile, true);
    const cheap = detectDeviceProfile(env('Mozilla/5.0 (Linux; Android 11; SM-A125F) Mobile', { deviceMemory: 2 }, true));
    assert.deepEqual([cheap.mobile, cheap.lowEnd], [true, true]);
});
