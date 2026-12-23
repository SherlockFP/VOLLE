// particle-layer.js — draws every small effect mesh (hit bursts, sparks, ball impacts,
// cosmetic impacts/finishers) as instances: one draw per geometry instead of one per
// particle. A kill used to add ~150 draw calls to the frame it had to land in.
//
// The layer stands in for the scene: effects keep pooling and animating plain
// THREE.Mesh objects and call layer.add(mesh)/layer.remove(mesh). Those meshes never
// enter the scene graph; their matrix, colour and opacity are copied into instance
// buffers right before three builds its draw list.
import * as THREE from 'three';

const CAPACITY = 256; // shortcut: per geometry, extra particles are not drawn; raise if one shape ever exceeds it
const layers = new WeakMap();

function instanceMaterial(side, blending) {
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side, blending });
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec4 particleTint;\nvarying vec4 vParticleTint;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvParticleTint = particleTint;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec4 vParticleTint;')
            .replace('#include <color_fragment>', 'diffuseColor *= vParticleTint;');
    };
    return material;
}

class ParticleLayer {
    constructor(scene) {
        this.live = new Set();
        this.batches = [];
        this.node = new THREE.Group();
        this.node.name = 'particle-layer';
        const layer = this;
        this.node.updateMatrixWorld = function (force) {
            layer.sync();
            THREE.Group.prototype.updateMatrixWorld.call(this, force);
        };
        // Empty batches: both shader variants compile with the map, not on the first hit.
        const seed = new THREE.BufferGeometry();
        seed.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
        for (const side of [THREE.FrontSide, THREE.DoubleSide]) this._batch(seed, side, THREE.NormalBlending);
        scene.add(this.node);
    }

    add(mesh) { this.live.add(mesh); }

    remove(mesh) { this.live.delete(mesh); }

    _batch(geometry, side, blending) {
        for (const batch of this.batches) {
            if (batch.source === geometry && batch.side === side && batch.blending === blending) return batch;
        }
        const instanced = geometry.clone();
        const tint = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
        instanced.setAttribute('particleTint', tint);
        const mesh = new THREE.InstancedMesh(instanced, instanceMaterial(side, blending), CAPACITY);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        this.node.add(mesh);
        const batch = { source: geometry, side, blending, mesh, tint, count: 0, warm: false };
        mesh.onAfterRender = () => { batch.warm = true; };
        this.batches.push(batch);
        return batch;
    }

    sync() {
        for (const batch of this.batches) batch.count = 0;
        for (const particle of this.live) {
            if (particle.visible === false) continue;
            const { geometry, material } = particle;
            const batch = this._batch(geometry, material.side, material.blending);
            if (batch.count >= CAPACITY) continue;
            particle.updateMatrix();
            particle.matrix.toArray(batch.mesh.instanceMatrix.array, batch.count * 16);
            const { color } = material;
            const tint = batch.tint.array;
            const offset = batch.count * 4;
            tint[offset] = color.r; tint[offset + 1] = color.g; tint[offset + 2] = color.b; tint[offset + 3] = material.opacity;
            batch.count++;
        }
        for (const batch of this.batches) {
            const { mesh, tint, count } = batch;
            mesh.count = count;
            mesh.visible = count > 0 || !batch.warm;
            if (!count) continue;
            for (const [attribute, size] of [[mesh.instanceMatrix, 16], [tint, 4]]) {
                attribute.clearUpdateRanges();
                attribute.addUpdateRange(0, count * size);
                attribute.needsUpdate = true;
            }
        }
    }
}

// The scene's shared layer. Anything that is not a real THREE.Scene (unit-test fakes,
// a missing scene) is returned as is, so effects can always just add/remove.
export function particleLayerFor(scene) {
    if (!scene?.isScene) return scene;
    let layer = layers.get(scene);
    if (!layer) layers.set(scene, layer = new ParticleLayer(scene));
    return layer;
}
