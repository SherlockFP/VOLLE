// map-rework-atlantis.test.mjs — Atlantis rework: a symmetric drowned-temple
// layout with real colliders and merged/instanced sea life (it used to cost
// ~240 arena draw calls from per-mesh kelp, coral and fish).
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
const { MAPS, Arena, getGameplayLayout } = await import('../js/arena.js');
const art = await import('../js/map-art/index.js');

function makeRenderer(quality) {
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x6fdfd9, 60, 180);
    const sun = new THREE.DirectionalLight(0xfff4e6, 1.8);
    scene.add(sun, new THREE.AmbientLight(0x8899cc, 0.6), new THREE.HemisphereLight(0xbfe6ff, 0xffd8a8, 0.45));
    return {
        scene, sun, _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
}

const drawCalls = objects => {
    let calls = 0;
    for (const root of objects) root.traverse(o => { if (o.visible !== false && (o.isMesh || o.isPoints || o.isLine)) calls++; });
    return calls;
};

test('atlantis layout is mirrored across both axes, keeps the centre lane and midline open', () => {
    const layout = getGameplayLayout('atlantis', MAPS.atlantis);
    const entries = [...layout.columns, ...layout.blocks];
    assert.ok(entries.length >= 16);
    const key = (x, z, style) => `${x}|${z}|${style}`;
    const all = new Set(entries.map(e => key(e.x, e.z, e.style)));
    for (const e of entries) {
        assert.ok(all.has(key(e.x, -e.z, e.style)), `${e.style} at ${e.x},${e.z} mirrored across the midline`);
        assert.ok(all.has(key(-e.x, e.z, e.style)), `${e.style} at ${e.x},${e.z} mirrored across the long axis`);
        const halfX = e.radius ?? e.halfWidth;
        const halfZ = e.radius ?? e.halfDepth;
        assert.ok(Math.abs(e.x) - halfX >= 6, `${e.style} leaves the centre lane open`);
        assert.ok(Math.abs(e.z) - halfZ >= 3, `${e.style} stays on its own half`);
    }
    assert.equal(MAPS.atlantis.gameplay.symmetric, true);
});

test('atlantis builds cheap: merged art on every tier, no colliders from art, decor declared', () => {
    for (const quality of ['low', 'medium', 'high']) {
        const arena = new Arena(makeRenderer(quality), 'atlantis');
        assert.equal(arena._atlantisKelp, undefined, 'no per-frame CPU sea life');
        const colliders = arena.collidables.length;
        assert.ok(colliders >= 20, 'layout registers real colliders');
        const base = drawCalls(arena.objects);
        const tier = arena._mapArtTier();
        const added = art.buildMapArt(arena, tier);
        const total = drawCalls(arena.objects);
        assert.ok(added >= 4 && added <= 10, `${quality}: art adds ${added} draws`);
        assert.ok(total <= 120, `${quality}: arena + art ${total} (base ${base}) <= 120`);
        assert.equal(arena.collidables.length, colliders, 'art never collides');
        const halfW = arena.courtWidth / 2;
        const halfL = arena.courtLength / 2;
        const v = new THREE.Vector3();
        for (const object of arena.objects.filter(o => o.userData.mapArt)) {
            const pos = object.geometry?.getAttribute('position');
            if (!pos || object.userData.decorative || object.name === 'map-art-court-decal') continue;
            object.updateMatrixWorld(true);
            for (let k = 0; k < pos.count; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(object.matrixWorld);
                assert.ok(!(Math.abs(v.x) < halfW - 0.01 && Math.abs(v.z) < halfL - 0.01 && v.y > 0.05 && v.y < arena.ceilingHeight),
                    `${quality}: undeclared art inside the play area (${object.type})`);
            }
        }
        arena.clearMap();
    }
});

test('atlantis fish never share the classic ball hue', async () => {
    const { readFile } = await import('node:fs/promises');
    const src = await readFile(new URL('../js/map-art/rework-atlantis.js', import.meta.url), 'utf8');
    const list = src.match(/const fishColors = \[([^\]]+)\]/);
    assert.ok(list, 'fish palette found');
    const color = new THREE.Color();
    const hsl = {};
    for (const hex of list[1].split(',').map(v => Number(v.trim()))) {
        color.setHex(hex).getHSL(hsl);
        const warm = hsl.h < 0.17 || hsl.h > 0.95;
        assert.ok(!(warm && hsl.s > 0.4), `fish 0x${hex.toString(16)} is warm like the ball`);
    }
});
