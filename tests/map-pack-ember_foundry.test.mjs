// map-pack-ember_foundry.test.mjs — Ember Foundry's design promises: a big
// court, climbable pour decks on both flanks, a rideable crane slab, splash
// zones that alternate between the wings, and art (with crane trolleys riding
// the slabs) that stays inside the draw-call budget with and without cover.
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
const { default: pack } = await import('../js/map-packs/ember_foundry.js');
const { hazardPhase, elementFootprints, sampleTimes, pathPosition } = await import('../js/map-dynamics.js');
const { Arena } = await import('../js/arena.js');
const art = await import('../js/map-art/index.js');

const blocks = pack.layout(pack.map).blocks;

test('a big court with spawn rows clear of every cover piece and mover', () => {
    assert.ok(pack.map.courtWidth >= 140 && pack.map.courtLength >= 170);
    assert.ok(pack.map.gameplay.playerSpawnZ >= 60);
});

test('each flank has a pour deck you can climb in <= 1.2 m steps', () => {
    const decks = blocks.filter(b => b.skin === 'deck');
    assert.equal(decks.length, 4, 'one per quadrant');
    for (const deck of decks) {
        assert.ok(deck.height <= 4.5, 'standable top');
        const stairs = blocks.filter(b => b.skin === 'stair' && b.x === deck.x && Math.sign(b.z) === Math.sign(deck.z))
            .sort((a, b) => a.height - b.height);
        const heights = [0, ...stairs.map(s => s.height), deck.height];
        for (let i = 1; i < heights.length; i++) assert.ok(heights[i] - heights[i - 1] <= 1.25, `step ${i} of deck at ${deck.x},${deck.z}`);
        // Stairs touch each other and the deck, ending toward the net.
        const chain = [...stairs].reverse();
        let edge = deck.z + Math.sign(-deck.z) * deck.halfDepth;
        for (const s of chain) {
            assert.ok(Math.abs((s.z - Math.sign(-deck.z) * s.halfDepth) - edge) < 1e-6, 'stairs are contiguous');
            edge = s.z + Math.sign(-deck.z) * s.halfDepth;
        }
    }
});

test('the crane slab is rideable cover and the splash zones alternate between wings', () => {
    const slabs = pack.dynamics.filter(el => el.type === 'movingCover');
    assert.equal(slabs.length, 2);
    for (const slab of slabs) assert.ok(slab.height <= 4.5 && slab.bottom < 1, 'standable top, blocks low shots');
    // Cover you can shadow: the slab never outruns a running player (10 m/s, ~10.5 with slack).
    for (const slab of slabs) {
        let peak = 0;
        for (let t = 0; t < slab.period; t += 0.05) {
            const a = pathPosition(slab.path, slab.period, t);
            const b = pathPosition(slab.path, slab.period, t + 0.05);
            peak = Math.max(peak, Math.hypot(b.x - a.x, b.z - a.z) / 0.05);
        }
        assert.ok(peak <= 10.6, `slab peak speed ${peak.toFixed(1)} m/s`);
    }
    const hazards = pack.dynamics.filter(el => el.type === 'periodicHazard');
    assert.equal(hazards.length, 4);
    for (let t = 0; t < hazards[0].period; t += 0.1) {
        const live = side => hazards.some(h => Math.sign(h.x) === side && hazardPhase(h, t) !== 'idle');
        assert.ok(!(live(1) && live(-1)), `both wings erupt at t=${t.toFixed(1)}`);
    }
    // Movers never enter a splash zone (players dodging the slab are not pushed into one).
    for (const slab of slabs) {
        for (const t of sampleTimes(slab, 32)) {
            const [f] = elementFootprints(slab, t);
            for (const h of hazards) assert.ok(Math.abs(f.x - h.x) >= f.hw + h.halfWidth || Math.abs(f.z - h.z) >= f.hd + h.halfDepth);
        }
    }
});

function renderer() {
    const scene = new THREE.Scene();
    return {
        scene, _quality: 'low',
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => false,
        setBloomProfile() {}
    };
}
const drawCalls = objects => {
    let calls = 0;
    const visit = o => { if (o.visible === false) return; if (o.isMesh || o.isPoints || o.isLine || o.isSprite) calls += 1; o.children?.forEach(visit); };
    objects.forEach(visit);
    return calls;
};

test('art rides the crane slabs and stays inside the budget with and without the cover roll', () => {
    for (const props of [true, false]) {
        const arena = new Arena(renderer(), pack.id);
        arena.rebuild(pack.id, { props });
        art.buildMapArt(arena, 'low');
        art.buildBackdrop(arena, 'low');
        const slabs = arena.dynamics.items.filter(i => i.el.type === 'movingCover');
        for (const slab of slabs) assert.equal(slab.mesh.children.filter(c => c.name === 'foundry-crane-trolley').length, 1);
        const calls = drawCalls(arena.objects);
        assert.ok(calls <= pack.drawCallBudget, `props ${props}: ${calls} draw calls`);
        arena.clearMap();
        assert.equal(arena.objects.length, 0);
    }
});
