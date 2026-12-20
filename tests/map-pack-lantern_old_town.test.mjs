// map-pack-lantern_old_town.test.mjs — Lantern Old Town keeps its promises:
// a big court, the chime sequence (ring jets burst before the centre jet,
// both telegraphed), carts that stay in their own half, and a height option.
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: pack } = await import('../js/map-packs/lantern_old_town.js');
const { hazardPhase, elementFootprints, sampleTimes } = await import('../js/map-dynamics.js');
const { layoutFootprints } = await import('../js/map-packs/validate.js');

const movers = pack.dynamics.filter(el => el.type === 'movingCover');
const carts = movers.filter(el => Math.abs(el.path[0].x) === 50);
const barrows = movers.filter(el => !carts.includes(el));

test('lantern_old_town is a big, team-symmetric square', () => {
    assert.ok(pack.map.courtWidth >= 120 && pack.map.courtLength >= 140);
    const layout = pack.layout(pack.map);
    // Height options per side: stall canopies (static) and carts (always on), within a double jump (3.2 m).
    const stalls = layout.blocks.filter(b => b.style === 'stall');
    assert.ok(stalls.some(b => b.z < 0) && stalls.some(b => b.z > 0));
    assert.ok(stalls.every(b => b.height > 1.6 && b.height < 3.2));
    assert.ok(pack.dynamics.filter(el => el.type === 'movingCover').every(el => el.height < 3.2));
});

test('the clock chime fires the ring jets, then the centre jet, each telegraphed', () => {
    const jets = pack.dynamics.filter(el => el.type === 'periodicHazard');
    const centre = jets.find(el => el.x === 0 && el.z === 0);
    const ring = jets.filter(el => el !== centre);
    assert.equal(ring.length, 4);
    assert.equal(new Set(jets.map(el => el.period)).size, 1, 'one shared chime clock');
    const firstActive = el => { for (let t = 0; t < el.period; t += 0.05) if (hazardPhase(el, t) === 'active') return t; return -1; };
    assert.ok(firstActive(ring[0]) < firstActive(centre), 'ring jets lead the centre jet');
    for (const el of jets) {
        assert.equal(hazardPhase(el, el.start - 0.5), 'warn');
        assert.ok(el.damage <= 20 && el.warn >= 2);
    }
});

test('market carts stay on their flank lane and in their own half', () => {
    assert.equal(carts.length, 4);
    for (const el of carts) {
        for (const t of sampleTimes(el, 24)) {
            const [f] = elementFootprints(el, t);
            assert.ok(Math.abs(Math.abs(f.x) - 50) < 1e-9);
            assert.ok(Math.abs(f.z) - f.hd > 8, 'cart never reaches the net');
        }
    }
});

test('flower barrows give mid cover in every match without touching static cover or the centre lane', () => {
    assert.equal(barrows.length, 4);
    const statics = layoutFootprints(pack.layout(pack.map));
    const jets = pack.dynamics.filter(el => el.type === 'periodicHazard').flatMap(el => elementFootprints(el, 0));
    for (const el of barrows) {
        assert.ok(el.height > 1 && el.height < 3.2, 'waist-high cover a player can hop onto');
        for (const t of sampleTimes(el, 32)) {
            const [f] = elementFootprints(el, t);
            assert.ok(Math.abs(f.x) - f.hw >= 2.5, 'centre lane stays open');
            assert.ok(Math.abs(f.z) - f.hd > 8, 'barrow stays in its own half');
            for (const o of [...statics, ...jets]) {
                const overlap = Math.abs(f.x - o.x) < f.hw + o.hw && Math.abs(f.z - o.z) < f.hd + o.hd;
                assert.ok(!overlap, `barrow at t=${t.toFixed(1)} runs into ${o.style || 'a jet'} at (${o.x}, ${o.z})`);
            }
        }
    }
});
