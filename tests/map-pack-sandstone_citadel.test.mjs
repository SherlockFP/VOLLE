// map-pack-sandstone_citadel.test.mjs — the Sandstone Citadel's routes work:
// rampart pads clear the 4.2 m wall-walk through a merlon gap, the stair rises
// in jumpable steps, and the sliding portcullis always leaves half of the
// Great Arch open without ever entering a pier.
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: pack } = await import('../js/map-packs/sandstone_citadel.js');
const { elementFootprints, sampleTimes, JUMP_PAD_RADIUS } = await import('../js/map-dynamics.js');

const GRAVITY = 20; // js/player.js
const JUMP_APEX = 1.6;
const layout = pack.layout(pack.map);
const near = (b, x, z) => Math.abs(b.x - x) < 1e-6 && Math.abs(b.z - z) < 1e-6;

test('rampart pads launch above the wall-walk, beside it, into a merlon gap', () => {
    const pads = pack.dynamics.filter(el => el.type === 'jumpPad');
    assert.equal(pads.length, 4);
    for (const pad of pads) {
        const rampart = layout.blocks.find(b => b.height === 4.2 && Math.sign(b.x) === Math.sign(pad.x) && Math.sign(b.z) === Math.sign(pad.z));
        assert.ok(rampart, `rampart beside pad (${pad.x}, ${pad.z})`);
        assert.ok(pad.impulse ** 2 / (2 * GRAVITY) >= rampart.height + 1, 'apex clears the wall-walk by 1 m');
        const gap = Math.abs(rampart.x - pad.x) - rampart.halfWidth - JUMP_PAD_RADIUS;
        assert.ok(gap > 0 && gap < 1.5, `pad edge sits ${gap.toFixed(2)} m from the rampart face`);
        const merlons = layout.blocks.filter(b => b.height === 5.4 && Math.sign(b.x) === Math.sign(pad.x) && Math.sign(b.z) === Math.sign(pad.z));
        for (const m of merlons) assert.ok(Math.abs(m.z - pad.z) - m.halfDepth >= 2.5, 'no merlon in front of the pad');
    }
});

test('the rampart stair rises in single jumps', () => {
    const steps = layout.blocks.filter(b => b.x === 65.5 && b.z > 0).sort((a, b) => a.height - b.height);
    const heights = [0, ...steps.map(s => s.height), 4.2];
    for (let i = 1; i < heights.length; i++) assert.ok(heights[i] - heights[i - 1] <= JUMP_APEX - 0.15, `step ${i} rise`);
    assert.ok(layout.blocks.some(b => near(b, 65.95, 36) && b.height === 4.2));
});

test('the portcullis leaves keep the serve drop clear, narrow the Great Arch, then vanish into the piers', () => {
    const leaves = pack.dynamics.filter(el => el.type === 'movingCover');
    assert.equal(leaves.length, 2);
    const pier = layout.blocks.find(b => b.z === 0 && b.x > 0 && b.x < 20);
    const archHalf = pier.x - pier.halfWidth;
    let shut = 0;
    let open = Infinity;
    for (const t of [0, ...sampleTimes(leaves[0], 28)]) {
        let blocked = 0;
        for (const el of leaves) {
            const [f] = elementFootprints(el, t);
            // The ball is served at x = z = 0 (map-layouts keeps 5.47 m clear around it).
            assert.ok(Math.abs(f.x) - f.hw > 0.47 + 5, `serve drop clear at t=${t}`);
            assert.ok(Math.abs(f.x) + f.hw <= pier.x + pier.halfWidth, `leaf stays within its pier slot at t=${t}`);
            blocked += Math.max(0, Math.min(archHalf, Math.abs(f.x) + f.hw) - Math.max(0, Math.abs(f.x) - f.hw));
        }
        shut = Math.max(shut, blocked / (2 * archHalf));
        open = Math.min(open, blocked / (2 * archHalf));
    }
    assert.ok(shut >= 0.35, `shut leaves cover ${(shut * 100).toFixed(0)}% of the arch`);
    assert.ok(open === 0, `open leaves cover ${(open * 100).toFixed(0)}% of the arch`);
});

test('the Great Arch clears the ball serve height and the piers reach the stone they carry', () => {
    const piers = layout.blocks.filter(b => b.z === 0);
    assert.equal(piers.length, 6);
    for (const p of piers) assert.ok(p.height >= 14.4, `pier at x=${p.x} is ${p.height} m tall`);
    const spawnY = pack.map.gameplay.ballSpawnHeight ?? 12;
    assert.ok(spawnY + 0.47 < 14.5, 'served ball starts below the Great Arch apex');
});

// Most matches roll in-court props off (game.js rollMapProps): no layout, so
// no colliders. The stone that wraps them must not be drawn then, or players
// and the ball pass through solid-looking piers, ramparts and walls.
test('with in-court props off, the art leaves the court empty (no collider-less stone)', async () => {
    const { registerHooks } = await import('node:module');
    const vendor = new URL('../vendor/three/', import.meta.url);
    registerHooks({
        resolve(specifier, context, nextResolve) {
            if (specifier === 'three') return { url: new URL('three.module.js', vendor).href, shortCircuit: true };
            if (specifier.startsWith('three/addons/')) return { url: new URL(`addons/${specifier.slice(13)}`, vendor).href, shortCircuit: true };
            return nextResolve(specifier, context);
        }
    });
    const { installFakeDocument } = await import('./helpers/fake-canvas.mjs');
    installFakeDocument();
    globalThis.window ||= { innerWidth: 1280, innerHeight: 720 };
    const THREE = await import('three');
    const { Arena } = await import('../js/arena.js');
    const art = await import('../js/map-art/index.js');
    const renderer = {
        scene: new THREE.Scene(), sun: new THREE.DirectionalLight(), _quality: 'medium',
        renderer: { setClearColor() {}, toneMappingExposure: 1 },
        createToonMaterial: color => new THREE.MeshBasicMaterial({ color }),
        shouldLightDecor: () => true, setBloomProfile() {}
    };
    const arena = new Arena(renderer, 'sandstone_citadel');
    const inCourt = () => {
        const v = new THREE.Vector3();
        let n = 0;
        for (const o of arena.objects.filter(o => o.userData.mapArt && o.geometry)) {
            o.updateMatrixWorld(true);
            const pos = o.geometry.getAttribute('position');
            for (let k = 0; k < pos.count; k++) {
                v.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
                if (Math.abs(v.x) < 69.9 && Math.abs(v.z) < 89.9 && v.y > 0.1 && v.y < 30) n++;
            }
        }
        return n;
    };
    for (const props of [true, false]) {
        arena.rebuild('sandstone_citadel', { props });
        art.buildMapArt(arena, 'medium');
        if (props) assert.ok(inCourt() > 1000, 'props on: the Gate Line and ramparts are drawn');
        else assert.equal(inCourt(), 0, 'props off: nothing solid-looking stands in the court');
    }
    arena.clearMap();
});
