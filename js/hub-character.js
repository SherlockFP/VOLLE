// hub-character.js — animated city people in one draw call each. A Kenney
// blocky character is six rigid meshes on a node hierarchy; the parts are merged
// into one skinned geometry (weight 1 per part) that every visitor shares.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SCALE = .74;             // 2.0 m tall, matching the 1.7 m player eye height
const FADE = .18;
// Emote wheel ids -> a gesture clip; everything else nods.
const EMOTE_CLIPS = Object.freeze({
    cry: 'emote-no', angry: 'emote-no', oops: 'emote-no', skull: 'die',
    wow: 'interact-right', flex: 'holding-both', fire: 'attack-kick-right', gg: 'interact-right'
});

export function emoteClip(emoteId) { return EMOTE_CLIPS[emoteId] || 'emote-yes'; }

export function createCharacterTemplate(gltf) {
    const names = [];
    const parts = [];
    let material = null;
    const boneOf = node => {
        const bone = new THREE.Bone();
        bone.name = node.name;
        bone.position.copy(node.position);
        bone.quaternion.copy(node.quaternion);
        bone.scale.copy(node.scale);
        if (node.isMesh) {
            const geometry = node.geometry.toNonIndexed();
            for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
            const count = geometry.getAttribute('position').count;
            const index = new Uint16Array(count * 4);
            const weight = new Float32Array(count * 4);
            for (let i = 0; i < count; i++) { index[i * 4] = names.length; weight[i * 4] = 1; }
            geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
            geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
            names.push(node.name);
            parts.push(geometry);
            material ||= node.material;
        }
        for (const child of node.children) bone.add(boneOf(child));
        return bone;
    };
    const bones = boneOf(gltf.scene);
    const geometry = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    return { bones, names, geometry, material, clips: new Map((gltf.animations || []).map(clip => [clip.name, clip])) };
}

export class HubCharacter {
    constructor(template) {
        this.template = template;
        this.root = template.bones.clone(true);
        this.root.scale.setScalar(SCALE);
        this.root.rotation.y = Math.PI; // the kit faces +z, players look down -z
        const bones = template.names.map(name => this.root.getObjectByName(name));
        this.mesh = new THREE.SkinnedMesh(template.geometry, template.material);
        // Parts are modelled in bone space, so every bind inverse is the identity.
        this.mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
        this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.8);
        this.mixer = new THREE.AnimationMixer(this.root);
        this._action = null;
        this._name = '';
        this._gesture = 0;
        this.play('idle');
    }

    addTo(group) { group.add(this.root, this.mesh); }

    play(name, once = false) {
        const clip = this.template.clips.get(name);
        if (!clip || (name === this._name && !once)) return;
        const action = this.mixer.clipAction(clip).reset();
        action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
        action.clampWhenFinished = once;
        if (this._action && this._action !== action) this._action.fadeOut(FADE);
        action.fadeIn(FADE).play();
        this._action = action;
        this._name = name;
    }

    gesture(name, seconds = 1.2) {
        this.play(name, true);
        this._gesture = seconds;
    }

    // speed: ground speed in m/s; moving interrupts a gesture.
    update(dt, speed) {
        this._gesture = speed > 1 ? 0 : this._gesture - dt;
        if (this._gesture <= 0) this.play(speed > 7 ? 'sprint' : speed > .6 ? 'walk' : 'idle');
        this.mixer.update(dt);
    }

    dispose() {
        this.mixer.stopAllAction();
        this.mesh.skeleton.dispose();
    }
}
