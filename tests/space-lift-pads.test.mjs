// Space Station lift pads: the real Player.update on low gravity. A pad with a
// `push` sets a fixed horizontal launch, so walkers and sprinters both land on
// the mezzanine (deck y 5, z 39.5..48.5) instead of short of / past it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const threeUrl = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({
    resolve(specifier, context, nextResolve) {
        return specifier === 'three' ? { url: threeUrl, shortCircuit: true } : nextResolve(specifier, context);
    }
});

test('space lift pads land players on the mezzanine whatever their entry speed', async t => {
    const THREE = await import(threeUrl);
    const saved = ['document', 'window'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
    const document = new EventTarget();
    const window = new EventTarget();
    const canvas = { tagName: 'CANVAS' };
    Object.assign(document, { activeElement: canvas, pointerLockElement: null, hidden: false, body: { classList: { contains: () => false } } });
    window.matchMedia = () => ({ matches: false });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: window });
    const { Player } = await import('../js/player.js');
    const deck = { x: 44, z: 44, y: 5, halfWidth: 6, halfDepth: 4.5 };
    const player = new Player(
        { scene: new THREE.Scene(), domElement: canvas, createToonMaterial: color => new THREE.MeshBasicMaterial({ color }) },
        new THREE.PerspectiveCamera(75, 1, 0.1, 100),
        {
            bounds: { minX: -57, maxX: 57, minZ: -62, maxZ: 62, maxY: 34 }, ceilingHeight: 34,
            config: { lowGravity: true }, collidables: [], platforms: [deck],
            jumpPads: [{ position: new THREE.Vector3(44, 0, 36), impulse: 12.5, push: { x: 0, z: 4.5 } }]
        }
    );
    player.game = { state: 'PLAYING', ui: { spectating: false }, ball: { _warmup: false } };
    t.after(() => {
        player.cleanupInput();
        player.armGroup.removeFromParent();
        for (const [k, d] of saved) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
    });

    // Standing on the pad centre, front edge, back edge; and a sprinter at 12 m/s.
    for (const [z, vz] of [[36, 0], [33.4, 0], [38.6, 0], [33.4, 12]]) {
        player.position.set(44, player.height, z);
        player.velocity.set(0, 0, vz);
        player.verticalVel = 0;
        player.onGround = true;
        player._jumpPadCooldown = 0;
        for (let i = 0; i < 240; i++) player.update(1 / 60);
        assert.ok(Math.abs(player.position.y - (deck.y + player.height)) < 0.05 && player.onGround,
            `entry z=${z} v=${vz}: on the deck (y=${player.position.y.toFixed(2)} z=${player.position.z.toFixed(2)})`);
    }
});
