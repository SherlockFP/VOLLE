// crystal-rework.test.mjs — Crystal Cave identity art (js/map-art/rework-crystal.js):
// adds no colliders, is seeded, declares everything in the court decorative and
// keeps the floating heart clear of the opening ball drop.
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

function build(quality) {
    const scene = new THREE.Scene();
    const renderer = {
        scene, sun: new THREE.DirectionalLight(), _quality: quality,
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => quality !== 'low',
        setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'crystal');
    const colliders = arena.collidables.length;
    const added = art.buildMapArt(arena, arena._mapArtTier());
    return { arena, colliders, added, artObjects: arena.objects.filter(o => o.userData.mapArt) };
}

test('crystal art: no colliders, seeded, heart floats clear above the ball drop', () => {
    for (const quality of ['low', 'medium']) {
        const first = build(quality);
        assert.ok(first.added >= 3, `crystal@${quality} builds its identity (${first.added})`);
        assert.equal(first.arena.collidables.length, first.colliders, 'art adds no colliders');
        const shape = objects => objects.map(o => `${o.type}:${o.geometry?.getAttribute('position')?.count}`).join(',');
        const second = build(quality);
        assert.equal(shape(second.artObjects), shape(first.artObjects), 'art is seeded');

        const heart = first.artObjects.find(o => /heart/.test(o.userData.decorative || ''));
        assert.ok(heart, 'heart is declared decorative');
        heart.geometry.computeBoundingBox();
        const bobAmp = 0.45;
        const ballTop = first.arena.getSpawnPoint().y + 0.47;
        assert.ok(heart.geometry.boundingBox.min.y - bobAmp > ballTop + 0.3,
            `heart bottom ${heart.geometry.boundingBox.min.y.toFixed(2)} clears the ball drop at ${ballTop}`);
        assert.ok(heart.geometry.boundingBox.max.y + bobAmp < first.arena.ceilingHeight, 'heart stays under the ceiling');
        first.arena.clearMap();
        second.arena.clearMap();
    }
});
