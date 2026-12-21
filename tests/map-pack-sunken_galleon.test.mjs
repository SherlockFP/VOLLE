// map-pack-sunken_galleon.test.mjs — Sunken Galleon Cove keeps its art out of
// play (everything inside the court below the rock arch is declared
// pass-through decor, the arch and mast tops clear ARCH_CLEAR), its dynamics
// match the brief (alternating tide surges on both flanks, a swinging cargo
// bale per half, barrel pads behind the hull decks) and the deck tops are
// reachable from those pads.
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
const { Arena } = await import('../js/arena.js');
const art = await import('../js/map-art/index.js');
const { hazardPhase, padLaunch } = await import('../js/map-dynamics.js');
const mod = await import('../js/map-packs/sunken_galleon.js');
const pack = mod.default;

function build(quality) {
    const renderer = {
        scene: new THREE.Scene(), _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'sunken_galleon');
    art.buildMapArt(arena, arena._mapArtTier());
    return arena;
}

test('sunken_galleon art inside the play volume is declared pass-through decor', () => {
    for (const quality of ['low', 'high']) {
        const arena = build(quality);
        const halfW = arena.courtWidth / 2;
        const halfL = arena.courtLength / 2;
        const v = new THREE.Vector3();
        const offenders = [];
        for (const object of arena.objects.filter(o => o.userData.mapArt)) {
            const pos = object.geometry?.getAttribute('position');
            if (!pos) continue;
            object.updateMatrixWorld(true);
            let inside = false;
            for (let k = 0; k < pos.count && !inside; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(object.matrixWorld);
                inside = Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < mod.ARCH_CLEAR;
            }
            if (inside && !(object.userData.decorative && object.userData.passThrough)) offenders.push(object.name || object.type);
        }
        assert.deepEqual(offenders, [], `${quality}: solid-looking art inside the court`);
        for (const name of ['cove-rocks', 'galleon-wreck', 'cove-algae', 'galleon-hull-skins']) {
            assert.ok(arena.objects.some(o => o.name === name), `${quality}: ${name} built`);
        }
        arena.clearMap();
    }
});

test('tide surges alternate over both flanks, telegraphed, and shove toward the centre', () => {
    const tides = pack.dynamics.filter(el => el.type === 'periodicHazard');
    assert.equal(tides.length, 2);
    assert.deepEqual(tides.map(el => Math.sign(el.x)).sort(), [-1, 1]);
    for (const el of tides) {
        assert.equal(Math.sign(el.knockDir.x), -Math.sign(el.x), 'pushes inward');
        assert.ok(el.warn >= 2 && el.damage <= 15);
    }
    // Never both surging at once.
    for (let t = 0; t < 28; t += 0.1) {
        assert.ok(!tides.every(el => hazardPhase(el, t) === 'active'), `both tides active at t=${t.toFixed(1)}`);
    }
});

test('a cargo bale swings across each half, and barrel pads reach the hull decks', () => {
    const nets = pack.dynamics.filter(el => el.type === 'movingCover');
    assert.equal(nets.length, 2);
    assert.deepEqual(nets.map(el => Math.sign(el.path[0].z)).sort(), [-1, 1]);
    const layout = pack.layout(pack.map);
    const decks = layout.blocks.filter(b => b.style === 'bunker');
    const pads = pack.dynamics.filter(el => el.type === 'jumpPad');
    assert.equal(pads.length, 4);
    for (const pad of pads) {
        const { vy } = padLaunch(pad);
        const apex = (vy * vy) / (2 * 20); // player gravity is 20 m/s^2 (js/player.js)
        const deck = decks.find(b => Math.sign(b.z) === Math.sign(pad.z) && Math.sign(b.x) === Math.sign(pad.x));
        assert.ok(deck, 'a deck behind every pad');
        assert.ok(apex > deck.height + 0.3, `pad apex ${apex.toFixed(2)} clears the ${deck.height} m deck`);
        assert.ok(Math.abs(pad.z - deck.z) - deck.halfDepth < 7, 'deck edge within a hop of the pad');
    }
});
