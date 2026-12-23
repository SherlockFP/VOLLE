// mesh-batch.js — draws many small meshes that move together as one skinned draw.
//
// A character is ~25 body boxes + 10 outline hulls + a knife + cosmetics, and every
// one of them used to be a draw call. The source meshes stay in the scene graph (rig,
// sockets, cosmetics, tests and animation code keep working on them) but are hidden
// through layers.mask, never through `visible`, which keeps meaning "part is shown".
//
//   createCharacterBatch — whole body into ≤2 draws (toon + standard) with per-vertex
//                          colour/surface; re-baked lazily after invalidate().
//   batchByMaterial      — viewmodel: one draw per original material, look untouched.
import * as THREE from 'three';
import { toonVertexShader } from './shaders/toon.vert.js';
import { toonFragmentShader } from './shaders/toon.frag.js';

// uv.x below zero marks what a vertex is; real UVs are never negative.
const UV_PLAIN = -1;      // no texture
const UV_HULL = -2;       // black outline hull: unlit, casts no shadow, not re-outlined
const UV_ACCESSORY = -3;  // knife/cosmetics: left out of the target outline
const ANIMATED_ROOTS = new Set(['pet', 'aura']);

let toonMaterial = null;
let depthMaterial = null;
let plainSurface = null;

function sharedToonMaterial() {
    return toonMaterial ||= new THREE.ShaderMaterial({
        vertexShader: toonVertexShader,
        fragmentShader: toonFragmentShader,
        vertexColors: true,
        uniforms: {
            uColor: { value: new THREE.Color(0xffffff) },
            uTexture: { value: null },
            uTextureEnabled: { value: false },
            uLightDir: { value: new THREE.Vector3(0.5, 1.0, 0.3).normalize() },
            uRimPower: { value: 5.0 }
        }
    });
}

// Only the body casts: outline hulls would fatten the shadow, and thin two-sided cosmetics
// (capes, wings) would shadow themselves into stripes. Collapse both in the depth pass.
function sharedDepthMaterial() {
    if (depthMaterial) return depthMaterial;
    depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depthMaterial.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec2 batchUv;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nif (batchUv.x < -1.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
    };
    return depthMaterial;
}

// MeshStandardMaterial whose roughness/metalness/emissive/unlit come from the vertex.
function createSurfaceMaterial(map = null) {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map });
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec3 batchSurface;\nattribute vec3 batchEmissive;\nvarying vec3 vBatchSurface;\nvarying vec3 vBatchEmissive;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBatchSurface = batchSurface;\nvBatchEmissive = batchEmissive;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vBatchSurface;\nvarying vec3 vBatchEmissive;')
            .replace('#include <map_fragment>', '#ifdef USE_MAP\nvec4 batchTexel = texture2D(map, vMapUv);\nif (vMapUv.x > -0.001) diffuseColor *= batchTexel;\n#endif')
            .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vBatchSurface.x;')
            .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vBatchSurface.y;')
            .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vBatchEmissive;')
            .replace('#include <opaque_fragment>', 'if (vBatchSurface.z > 0.5) outgoingLight = diffuseColor.rgb;\n#include <opaque_fragment>');
    };
    return material;
}

// Which merged draw a material can go into; null = keep it as its own mesh.
function materialClass(material) {
    if (!material || Array.isArray(material) || material.transparent) return null;
    if (material.isShaderMaterial) {
        if (material.uniforms?.outlineThickness) return 'hull';
        return material.uniforms?.uColor && !material.uniforms.uTextureEnabled?.value ? 'toon' : null;
    }
    if (material.vertexColors || material.flatShading || material.wireframe
        || Object.hasOwn(material, 'onBeforeCompile')) return null;
    if (material.isMeshStandardMaterial) {
        return material.normalMap || material.roughnessMap || material.metalnessMap || material.emissiveMap ? null : 'standard';
    }
    return material.isMeshBasicMaterial ? 'basic' : null;
}

function relativeMatrix(object, ancestor, out) {
    out.identity();
    for (let node = object; node && node !== ancestor; node = node.parent) {
        if (node.matrixAutoUpdate) node.updateMatrix();
        out.premultiply(node.matrix);
    }
    return out;
}

// Appends one mesh (in `bone` space) to the growing vertex arrays.
function appendMesh(out, mesh, bone, { flip = false, inflate = 0, uvFlag = null } = {}) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    if (!position || !normal) return 0;
    const matrix = relativeMatrix(mesh, bone, new THREE.Matrix4());
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const vertex = new THREE.Vector3();
    const direction = new THREE.Vector3();
    // Body parts are boxes: push a corner out along all three of its faces so the hull stays
    // closed. Pushing along face normals tears every edge open.
    const isBox = geometry.type === 'BoxGeometry';
    const corner = new THREE.Vector3();
    const axis = new THREE.Vector3();
    let boneIndex = out.bones.indexOf(bone);
    if (boneIndex < 0) boneIndex = out.bones.push(bone) - 1;
    const base = out.position.length / 3;
    const facing = flip && !inflate ? -1 : 1;
    for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i);
        direction.fromBufferAttribute(normal, i);
        corner.copy(direction);
        if (isBox) corner.set(Math.sign(vertex.x), Math.sign(vertex.y), Math.sign(vertex.z));
        if (inflate) vertex.addScaledVector(corner, inflate);
        vertex.applyMatrix4(matrix);
        direction.applyMatrix3(normalMatrix).normalize().multiplyScalar(facing);
        out.position.push(vertex.x, vertex.y, vertex.z);
        out.normal.push(direction.x, direction.y, direction.z);
        // Target outline: same corner direction in bone space, unit length per axis whatever the
        // part's scale. Zero off the limbs, or eyes and badges would draw red frames on the body.
        let hullX = 0, hullY = 0, hullZ = 0;
        for (let column = 0; column < 3 && mesh.userData.rigPart === 'limb'; column++) {
            axis.setFromMatrixColumn(matrix, column).normalize().multiplyScalar(corner.getComponent(column));
            hullX += axis.x; hullY += axis.y; hullZ += axis.z;
        }
        out.hull.push(hullX, hullY, hullZ);
        if (uvFlag !== null) out.uv.push(uvFlag, 0);
        else out.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
        out.skinIndex.push(boneIndex, 0, 0, 0);
        out.skinWeight.push(255, 0, 0, 0);
    }
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    const reversed = flip !== (matrix.determinant() < 0);
    for (let i = 0; i + 2 < count; i += 3) {
        const a = index ? index.getX(i) : i;
        const b = index ? index.getX(i + 1) : i + 1;
        const c = index ? index.getX(i + 2) : i + 2;
        out.index.push(base + a, base + (reversed ? c : b), base + (reversed ? b : c));
    }
    return position.count;
}

const newArrays = () => ({
    position: [], normal: [], hull: [], uv: [], color: [], surface: [], emissive: [], skinIndex: [], skinWeight: [], index: [], bones: []
});

function writeGeometry(geometry, arrays, surfaceAttributes) {
    // Frees the previous bake's GPU buffers; three re-uploads the new attributes.
    geometry.dispose();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(arrays.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normal, 3));
    const uv = new THREE.Float32BufferAttribute(arrays.uv, 2);
    geometry.setAttribute('uv', uv);
    geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(arrays.skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(arrays.skinWeight, 4, true));
    if (arrays.color.length) {
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(arrays.color, 3));
        // `uv` is only declared by programs that sample a map; the depth pass needs the flag too.
        geometry.setAttribute('batchUv', uv);
        // Only the target outline reads this.
        geometry.setAttribute('batchHull', new THREE.Float32BufferAttribute(arrays.hull, 3));
    }
    if (surfaceAttributes) {
        geometry.setAttribute('batchSurface', new THREE.Float32BufferAttribute(arrays.surface, 3));
        geometry.setAttribute('batchEmissive', new THREE.Float32BufferAttribute(arrays.emissive, 3));
    }
    geometry.setIndex(arrays.index);
}

function writeSkeleton(skeleton, bones) {
    skeleton.dispose();
    skeleton.bones = bones;
    // Vertices are stored in bone space, so every inverse bind matrix is the identity.
    skeleton.boneInverses = bones.map(() => new THREE.Matrix4());
    skeleton.init();
}

function createSkinnedMesh(name, material, sphere) {
    const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), material);
    mesh.name = name;
    mesh.bind(new THREE.Skeleton([], []), new THREE.Matrix4());
    if (sphere) mesh.boundingSphere = sphere;
    else mesh.frustumCulled = false;
    return mesh;
}

function hideSource(mesh, isStatic) {
    mesh.layers.mask = 0;
    mesh.userData.batched = true;
    // A part glued to a bone is never read again: stop composing its matrices every frame.
    if (isStatic) { mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false; }
}

function restoreSource(mesh) {
    mesh.layers.mask = 1;
    mesh.userData.batched = false;
    mesh.matrixAutoUpdate = true;
    mesh.matrixWorldAutoUpdate = true;
}

/**
 * @param {THREE.Object3D} container entity group (rig root, cosmetics root, sprites)
 * @param {object} rig RigHandle — its joints and root are the bones
 * @returns {{ node, toon, standard, invalidate, dispose }}
 */
export function createCharacterBatch(container, rig, { castShadow = true } = {}) {
    const node = new THREE.Group();
    node.name = 'character-batch';
    // Fits every pose, wings, hats, the pet and a lying knockout.
    const sphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
    const toon = createSkinnedMesh('character-batch-toon', sharedToonMaterial(), sphere);
    const standard = createSkinnedMesh('character-batch-standard', plainSurface ||= createSurfaceMaterial(), sphere);
    toon.customDepthMaterial = standard.customDepthMaterial = sharedDepthMaterial();
    toon.castShadow = standard.castShadow = standard.receiveShadow = castShadow;
    node.add(toon, standard);

    const joints = new Set([rig.root, ...Object.values(rig.joints)]);
    let sources = [];
    let dirty = true;
    let textured = null;

    // Nearest thing that moves: a rig joint, an animated cosmetic, or the container.
    function boneFor(mesh) {
        let animatedRoot = null;
        let bone = container;
        for (let object = mesh; object && object !== container; object = object.parent) {
            if (object.userData.update || object.userData.cape) return mesh;
            if (ANIMATED_ROOTS.has(object.userData.cosmeticType)) animatedRoot = object;
            if (joints.has(object)) { bone = object; break; }
        }
        return animatedRoot || bone;
    }

    function collect(object, list) {
        if (object === node || object.visible === false) return;
        if (object.isMesh && !object.isSkinnedMesh && !object.isInstancedMesh) list.push(object);
        for (const child of object.children) collect(child, list);
    }

    function bake() {
        dirty = false;
        for (const mesh of sources) restoreSource(mesh);
        const candidates = [];
        collect(container, candidates);
        // One texture per draw: the avatar atlas / painted face wins over anything else.
        let map = null;
        for (const mesh of candidates) if (mesh.userData.rigPart && mesh.material?.map) { map = mesh.material.map; break; }
        const toonArrays = newArrays();
        const standardArrays = newArrays();
        sources = [];
        for (const mesh of candidates) {
            const material = mesh.material;
            const kind = materialClass(material);
            if (!kind || (material.map && material.map !== map)) continue;
            const bone = boneFor(mesh);
            const uvFlag = mesh.userData.rigPart ? (material.map ? null : UV_PLAIN) : UV_ACCESSORY;
            if (kind === 'hull') {
                const count = appendMesh(toonArrays, mesh, bone, {
                    flip: true, inflate: material.uniforms.outlineThickness.value, uvFlag: UV_HULL
                });
                for (let i = 0; i < count; i++) toonArrays.color.push(0, 0, 0);
            } else if (kind === 'toon') {
                const color = material.uniforms.uColor.value;
                const count = appendMesh(toonArrays, mesh, bone, { uvFlag });
                for (let i = 0; i < count; i++) toonArrays.color.push(color.r, color.g, color.b);
            } else {
                const basic = kind === 'basic';
                const glow = basic ? 0 : material.emissiveIntensity;
                const emissive = material.emissive;
                for (const flip of material.side === THREE.DoubleSide ? [false, true] : [material.side === THREE.BackSide]) {
                    const count = appendMesh(standardArrays, mesh, bone, { flip, uvFlag });
                    for (let i = 0; i < count; i++) {
                        standardArrays.color.push(material.color.r, material.color.g, material.color.b);
                        standardArrays.surface.push(basic ? 1 : material.roughness, basic ? 0 : material.metalness, basic ? 1 : 0);
                        standardArrays.emissive.push(basic ? 0 : emissive.r * glow, basic ? 0 : emissive.g * glow, basic ? 0 : emissive.b * glow);
                    }
                }
            }
            hideSource(mesh, bone !== mesh);
            sources.push(mesh);
        }
        for (const [mesh, arrays] of [[toon, toonArrays], [standard, standardArrays]]) {
            mesh.visible = arrays.index.length > 0;
            if (!mesh.visible) continue;
            writeGeometry(mesh.geometry, arrays, mesh === standard);
            writeSkeleton(mesh.skeleton, arrays.bones);
        }
        if (map) {
            textured ||= createSurfaceMaterial(map);
            textured.map = map;
        }
        standard.material = map ? textured : plainSurface;
    }

    // Runs inside scene.updateMatrixWorld, i.e. before three builds its draw list, so a
    // skin/hat/team change is baked in the same frame no matter which screen made it.
    node.updateMatrixWorld = function (force) {
        if (dirty) bake();
        THREE.Group.prototype.updateMatrixWorld.call(this, force);
    };
    container.add(node);
    bake();

    return {
        node, toon, standard,
        // The merged draw that holds the body: what a target outline should trace.
        get body() { return toon.visible ? toon : standard; },
        invalidate() { dirty = true; },
        dispose() {
            node.removeFromParent();
            for (const mesh of [toon, standard]) {
                mesh.geometry.dispose();
                mesh.skeleton.dispose();
            }
            textured?.dispose();
        }
    };
}

/**
 * Merges every mesh under `group` that shares a material object into one skinned draw
 * with that same material. Each source mesh is its own bone, so finger curls, butterfly
 * handles and inspect parts keep animating. Call again after swapping parts.
 */
export function batchByMaterial(group) {
    if (!group) return;
    for (const old of group.children.filter(child => child.userData.materialBatch)) {
        for (const mesh of old.skeleton.bones) restoreSource(mesh);
        old.removeFromParent();
        old.geometry.dispose();
        old.skeleton.dispose();
    }
    const byMaterial = new Map();
    const collect = object => {
        if (object.visible === false && object !== group) return;
        if (object.isMesh && !Array.isArray(object.material)) {
            const list = byMaterial.get(object.material);
            if (list) list.push(object); else byMaterial.set(object.material, [object]);
        }
        for (const child of object.children) collect(child);
    };
    collect(group);
    for (const [material, meshes] of byMaterial) {
        if (meshes.length < 2) continue;
        const arrays = newArrays();
        for (const mesh of meshes) appendMesh(arrays, mesh, mesh);
        const batch = createSkinnedMesh('material-batch', material, null);
        batch.userData.materialBatch = true;
        batch.renderOrder = meshes[0].renderOrder;
        writeGeometry(batch.geometry, arrays, false);
        writeSkeleton(batch.skeleton, arrays.bones);
        // disposeObject3D(knife) frees the geometry; the bone texture goes with it.
        batch.geometry.addEventListener('dispose', () => batch.skeleton.dispose());
        for (const mesh of meshes) hideSource(mesh, false);
        group.add(batch);
    }
}
