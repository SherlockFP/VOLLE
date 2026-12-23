// tests/mesh-batch.test.mjs — characters, the viewmodel and hit particles are merged into a
// few draws. The merged vertices must land exactly where the hidden source parts are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const THREE_URL = new URL('../vendor/three/three.module.js', import.meta.url).href;
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === 'three') return { url: THREE_URL, shortCircuit: true };
        return nextResolve(specifier, context);
    }
});

const THREE = await import('three');
const { createCharacterRig } = await import('../js/character-rig.js');
const { createCharacterAnimator } = await import('../js/character-anim.js');
const { batchByMaterial } = await import('../js/mesh-batch.js');
const { particleLayerFor } = await import('../js/particle-layer.js');
const { createKnifeModel } = await import('../js/weapon-models.js');
const { applyEntityCosmetics, updateEntityCosmetics, spawnImpactCosmetic } = await import('../js/cosmetic-models.js');
const { COSMETICS } = await import('../js/cosmetic-catalog.js');
const { Juice } = await import('../js/juice.js');

const toon = color => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTextureEnabled: { value: false } }
});
const outline = geometry => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { outlineThickness: { value: 0.055 } }, side: THREE.BackSide }));
    mesh.scale.setScalar(1.05);
    return mesh;
};

function character({ bot = false } = {}) {
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    scene.add(group);
    const rig = createCharacterRig(bot ? { materialFactory: toon, outlineFactory: outline } : {});
    group.add(rig.root);
    const knifeGroup = createKnifeModel();
    rig.sockets.handR.add(knifeGroup);
    const batch = rig.enableBatch(group);
    return { scene, group, rig, knifeGroup, batch, animator: createCharacterAnimator(rig) };
}

const isDrawn = object => object.layers.test(new THREE.Layers());
function draws(root) {
    const list = [];
    root.traverseVisible(object => { if ((object.isMesh || object.isSprite) && isDrawn(object)) list.push(object); });
    return list;
}

function mergedPositions(mesh) {
    mesh.skeleton.update();
    const position = mesh.geometry.getAttribute('position');
    return Array.from({ length: position.count }, (_, i) =>
        mesh.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(position, i)).applyMatrix4(mesh.matrixWorld));
}

function assertPartIsIn(part, points, label) {
    // Hidden static parts stop updating their own world matrix; rebuild it from the live parent.
    const world = part.parent.matrixWorld.clone().multiply(new THREE.Matrix4().compose(part.position, part.quaternion, part.scale));
    const position = part.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
        const expected = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(world);
        assert.ok(points.some(point => point.distanceTo(expected) < 1e-4), `${label} vertex ${i} is missing from the batch`);
    }
}

test('a bot draws in two calls and its merged vertices follow the pose', () => {
    const { scene, group, rig, batch, animator } = character({ bot: true });
    group.position.set(3, 0, -7);
    group.rotation.y = 1.1;
    animator.play('deflect');
    animator.update(0.12, { speed: 9, grounded: true, alive: true });
    scene.updateMatrixWorld();
    assert.equal(draws(group).length, 2, 'toon body + standard knife');
    assert.equal(batch.body, batch.toon);
    const points = mergedPositions(batch.toon);
    for (const [joint, name] of [['head', 'head-mesh'], ['elbowR', 'forearm-R'], ['kneeL', 'calf-L'], ['torso', 'signature-chest']]) {
        assertPartIsIn(rig.joints[joint].children.find(child => child.name === name), points, name);
    }
});

test('changes re-bake before the next frame: team colour, hidden parts, knife swap', () => {
    const { scene, group, rig, batch } = character();
    const colors = () => {
        const attribute = batch.standard.geometry.getAttribute('color');
        return Array.from({ length: attribute.count }, (_, i) => new THREE.Color().fromBufferAttribute(attribute, i).getHex());
    };
    rig.setTeam('red');
    scene.updateMatrixWorld();
    assert.ok(colors().includes(0xcc3333) && !colors().includes(0x3355cc));
    rig.setTeam('blue');
    scene.updateMatrixWorld();
    assert.ok(colors().includes(0x3355cc) && !colors().includes(0xcc3333));

    const before = batch.standard.geometry.getAttribute('position').count;
    rig.setAvatarAtlasTexture(new THREE.Texture(), 'slim');
    scene.updateMatrixWorld();
    assert.ok(batch.standard.geometry.getAttribute('position').count < before, 'the procedural face left the batch');
    assert.ok(batch.standard.material.map, 'the atlas is on the merged material');
    assert.equal(draws(group).length, 1);
    rig.setAvatarAtlasTexture(null);
    scene.updateMatrixWorld();
    assert.equal(batch.standard.geometry.getAttribute('position').count, before);
    assert.equal(batch.standard.material.map, null);
});

test('hats, shoes and gloves join the body draw; wings and capes keep animating', () => {
    const { scene, group, rig, batch } = character();
    const entity = { group, rig };
    const id = type => Object.values(COSMETICS).find(item => item.type === type).id;
    applyEntityCosmetics(entity, { hat: id('hat'), shoes: id('shoes'), gloves: id('gloves'), wings: id('wings'), mask: id('mask'), pet: id('pet') });
    scene.updateMatrixWorld();
    assert.equal(draws(group).length, 1, 'six cosmetics add no draw');
    const wings = entity._rigCosmetics.find(model => model.name === 'cosmetic-wings');
    const wing = wings.children.find(child => child.isMesh);
    for (const time of [0, 0.3]) {
        updateEntityCosmetics(entity, time);
        scene.updateMatrixWorld();
        assertPartIsIn(wing, mergedPositions(batch.standard), `wing at ${time}s`);
    }
    applyEntityCosmetics(entity, {});
    scene.updateMatrixWorld();
    assert.ok(!batch.standard.skeleton.bones.includes(wing), 'removed cosmetics leave the skeleton');
});

test('cosmetics and the knife are flagged out of the target outline and the shadow', () => {
    const { batch, scene } = character();
    scene.updateMatrixWorld();
    const uv = batch.standard.geometry.getAttribute('uv');
    const flags = new Set(Array.from({ length: uv.count }, (_, i) => uv.getX(i)));
    assert.deepEqual([...flags].sort(), [-1, -3], 'body = -1, accessory = -3');
    assert.equal(batch.standard.geometry.getAttribute('batchUv'), uv);
    assert.ok(batch.standard.customDepthMaterial);
});

test('disposing the rig frees the merged buffers and detaches the batch', () => {
    const { batch, group, rig } = character({ bot: true });
    let disposed = 0;
    for (const mesh of [batch.toon, batch.standard]) mesh.geometry.addEventListener('dispose', () => disposed++);
    rig.dispose();
    assert.equal(disposed, 2);
    assert.ok(!group.children.includes(batch.node));
});

test('batchByMaterial: one draw per material, every part stays its own bone, repeat calls do not stack', () => {
    const knife = createKnifeModel({ model: 'butterfly' });
    const materials = new Set();
    knife.traverse(object => { if (object.isMesh) materials.add(object.material); });
    batchByMaterial(knife);
    assert.equal(draws(knife).length, materials.size);
    batchByMaterial(knife);
    assert.equal(draws(knife).length, materials.size);
    const batch = knife.children.find(child => child.userData.materialBatch);
    const part = batch.skeleton.bones[1];
    part.rotation.z += 0.7;
    knife.updateMatrixWorld(true);
    assertPartIsIn(part, mergedPositions(batch), 'animated knife part');
});

test('a kill burst is a handful of draws, and dead particles leave the layer', () => {
    const scene = new THREE.Scene();
    const juice = new Juice(new THREE.PerspectiveCamera(), { scene });
    const layer = particleLayerFor(scene);
    assert.equal(juice.particleLayer, layer, 'one shared layer per scene');
    juice.killBurst(new THREE.Vector3(1, 2, 3));
    const frame = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => 0;
    spawnImpactCosmetic(scene, Object.values(COSMETICS).find(item => item.type === 'impact').id, new THREE.Vector3());
    globalThis.requestAnimationFrame = frame;
    scene.updateMatrixWorld();
    const active = layer.batches.filter(batch => batch.mesh.count > 0);
    assert.equal(active.reduce((sum, batch) => sum + batch.mesh.count, 0), layer.live.size);
    assert.ok(layer.live.size > 80, 'the burst itself is unchanged');
    assert.ok(active.length <= 7, `${active.length} draws for ${layer.live.size} particles`);

    const particle = juice.particles[0].mesh;
    const batch = active.find(entry => entry.source === particle.geometry);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    let found = false;
    for (let i = 0; i < batch.mesh.count; i++) {
        batch.mesh.getMatrixAt(i, matrix);
        found ||= position.setFromMatrixPosition(matrix).distanceTo(particle.position) < 1e-4;
    }
    assert.ok(found, 'instances sit where the particles are');
    const before = layer.live.size;
    const own = juice.particles.length;
    for (let i = 0; i < 90; i++) juice.updateParticles(1 / 60);
    assert.equal(layer.live.size, before - own);
});

test('the animator reuses one pose per character and matches the pure reducer', async () => {
    const { resolvePose, createAnimatorState, stepAnimator } = await import('../js/character-pose.js');
    const poses = [];
    const animator = createCharacterAnimator({ applyPose: pose => poses.push(pose) });
    let controller = createAnimatorState(0);
    for (const speed of [0, 5, 5, 12, 12, 0]) {
        const facts = { speed, grounded: true, alive: true, aim: 0.2 };
        controller = stepAnimator(controller, 0.05, facts);
        assert.deepEqual(animator.update(0.05, facts), resolvePose(controller, facts), 'same pose, cross-fade included');
    }
    assert.equal(new Set(poses).size, 1);
});
