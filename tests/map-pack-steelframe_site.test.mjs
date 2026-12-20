// map-pack-steelframe_site.test.mjs — design promises of the Steelframe Site
// pack that the generic validator does not check: a big court, launch pads
// that really reach the hoist decks, inward edge gusts, and a crane
// pallet that sweeps mid without ever pinching against static cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import pack from '../js/map-packs/steelframe_site.js';
import { validateMapPack, layoutFootprints } from '../js/map-packs/validate.js';
import { elementFootprints, sampleTimes, padLaunch, JUMP_PAD_RADIUS } from '../js/map-dynamics.js';

const GRAVITY = 20; // js/player.js
const STANDABLE_MAX = 4.5; // SOLID_TOP_STANDABLE_MAX

test('steelframe_site validates and is a big court', () => {
    assert.deepEqual(validateMapPack(pack), []);
    assert.ok(pack.map.courtLength >= 140 && pack.map.courtWidth >= 120);
    assert.ok(pack.map.gameplay.playerSpawnZ <= pack.map.courtLength / 2 - 3);
});

test('every launch pad reaches a hoist deck beside it at every moment', () => {
    // The decks are dynamics, so they exist even when the per-match cover
    // roll leaves the static layout out.
    const decks = pack.dynamics.filter(el => el.type === 'movingPlatform');
    const pads = pack.dynamics.filter(el => el.type === 'jumpPad');
    assert.equal(pads.length, 4);
    for (const pad of pads) {
        const apex = padLaunch(pad).vy ** 2 / (2 * GRAVITY);
        const deck = decks.find(d => Math.sign(d.path[0].x) === Math.sign(pad.x) && Math.sign(d.path[0].z) === Math.sign(pad.z));
        assert.ok(deck, `pad at (${pad.x}, ${pad.z}) has a deck on its wing`);
        assert.ok(deck.height <= STANDABLE_MAX && apex > deck.height + 1, `apex ${apex.toFixed(1)} clears the ${deck.height} m deck`);
        for (const t of [0, ...sampleTimes(deck, 16)]) {
            const [f] = elementFootprints(deck, t);
            const gap = Math.max(Math.abs(f.x - pad.x) - f.hw, Math.abs(f.z - pad.z) - f.hd) - JUMP_PAD_RADIUS;
            assert.ok(gap > 0 && gap < 3, `deck ${gap.toFixed(2)} m from pad at t=${t.toFixed(2)}`);
        }
    }
});

test('edge gusts sit on the open flanks and blow in toward the court', () => {
    const winds = pack.dynamics.filter(el => el.type === 'windZone');
    assert.equal(winds.length, 4);
    for (const w of winds) {
        assert.ok(Math.abs(w.x) + w.halfWidth > pack.map.courtWidth / 2 - 2, 'touches the open edge');
        assert.ok(Math.sign(w.push.x) === -Math.sign(w.x), 'pushes inward');
        assert.ok(w.push.z === 0, 'no push along the court');
        // The wind mesh is rotated to face its push; only a square zone draws
        // where it really pushes.
        assert.equal(w.halfWidth, w.halfDepth, 'square, so the rotated visual matches the push area');
        assert.ok(Math.abs(w.x) + w.halfWidth <= pack.map.courtWidth / 2, 'drawn inside the court');
    }
    // Riders on a hoist deck are never blown off it.
    for (const deck of pack.dynamics.filter(el => el.type === 'movingPlatform')) {
        for (const t of sampleTimes(deck, 16)) {
            const [f] = elementFootprints(deck, t);
            for (const w of winds) {
                const apart = Math.abs(f.x - w.x) >= f.hw + w.halfWidth || Math.abs(f.z - w.z) >= f.hd + w.halfDepth;
                assert.ok(apart, `deck at (${f.x}, ${f.z}) inside a gust`);
            }
        }
    }
});

test('the crane pallet sweeps across mid; no mover ever pinches static cover', () => {
    const statics = layoutFootprints(pack.layout(pack.map));
    const movers = pack.dynamics.filter(el => el.type === 'movingCover' || el.type === 'movingPlatform');
    assert.equal(movers.length, 6);
    for (const el of movers.filter(m => m.type === 'movingCover')) {
        const xs = el.path.map(p => p.x);
        assert.ok(Math.min(...xs) < -20 && Math.max(...xs) > 20, 'crosses the centre lane');
    }
    for (const el of movers) {
        for (const t of [0, ...sampleTimes(el, 32)]) {
            for (const f of elementFootprints(el, t)) {
                for (const s of statics) {
                    const gap = Math.max(Math.abs(f.x - s.x) - f.hw - s.hw, Math.abs(f.z - s.z) - f.hd - s.hd);
                    assert.ok(gap >= 1.5, `mover within ${gap.toFixed(2)} m of ${s.style} at t=${t.toFixed(2)}`);
                }
            }
        }
    }
});
