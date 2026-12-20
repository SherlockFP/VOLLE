// Audit #23: Ball.update's hot path reuses its vectors instead of cloning per frame.
// (Trajectory equality old vs new was verified bit-for-bit when this landed; the
// rewrites are identity-preserving: v.clone().multiplyScalar(dt) + p == p.addScaledVector(v, dt).)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';

const threeUrl = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
        return nextResolve(specifier, context);
    }
});
const THREE = await import(threeUrl);
const poolUrl = new URL('../js/objectPool.js', import.meta.url).href;
const ballSource = await readFile(new URL('../js/ball.js', import.meta.url), 'utf8');
const { Ball } = await import(`data:text/javascript;base64,${Buffer.from(ballSource
    .replace("import * as THREE from 'three';", `import * as THREE from '${threeUrl}';`)
    .replace("import { ObjectPool } from './objectPool.js';", `import { ObjectPool } from '${poolUrl}';`)
    .replace(/import \{[^}]*\} from '\.\/ball-skin-fx\.js';/, 'const getBallSkinTexture = () => null; const rimPowerForSkin = () => 5; const trailIntensityMultiplier = () => 1; class BallImpactFX { spawn() {} update() {} clear() {} }')
).toString('base64')}`);

test('Ball.update keeps one _prevPosition and steering scratch instead of cloning per frame', () => {
    const arena = {
        bounds: { minX: -40, maxX: 40, minY: 0, minZ: -40, maxZ: 40, maxY: 30 },
        ceilingHeight: 0, config: {}, collidables: [], getSpawnPoint: () => new THREE.Vector3(0, 6, 0)
    };
    const material = () => new THREE.ShaderMaterial({ uniforms: {
        uColor: { value: new THREE.Color() }, uTexture: { value: null },
        uTextureEnabled: { value: false }, uRimPower: { value: 5 }
    } });
    const ball = new Ball({ scene: new THREE.Scene(), createToonMaterial: material, createOutlineMesh: g => new THREE.Mesh(g), _quality: 'low' }, arena);
    ball.spawn();
    const target = { position: new THREE.Vector3(10, 1.7, -8), alive: true, team: 'red', height: 1.7 };
    target.getPosition = () => target.position.clone();
    for (const state of ['homing', 'rally']) {
        ball.position.set(-12, 3, 9);
        ball.velocity.set(20, 2, -5);
        ball.currentSpeed = 28;
        ball.state = state;
        ball.targetPlayer = target;
        ball.update(1 / 60);
        const prev = ball._prevPosition;
        const scratch = ball._steerScratch.velDir;
        const before = ball.position.clone();
        ball.update(1 / 60);
        assert.equal(ball._prevPosition, prev, `${state}: _prevPosition is reused`);
        assert.deepEqual(ball._prevPosition.toArray(), before.toArray(), `${state}: holds last frame's position`);
        assert.equal(ball._steerScratch.velDir, scratch);
    }
});
