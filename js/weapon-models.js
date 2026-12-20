import * as THREE from 'three';
import { SKIN_PATTERN_KINDS, paintBallSkinPattern } from './ball-skin-fx.js';

// Every knife silhouette this module can build. js/knife-animation.js keeps one
// viewmodel frame entry per id — tests/viewmodel-cosmetics.test.mjs pins them in sync.
export const KNIFE_MODELS = Object.freeze([
    'classic', 'bayonet', 'karambit', 'butterfly', 'tanto', 'cleaver', 'dagger',
    'kukri', 'gut', 'huntsman', 'talon', 'flip'
]);

function mat(color, metalness = 0.2, roughness = 0.55, emissive = 0x000000) {
    return new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive });
}

// Optional etched blade pattern (KNIVES[id].pattern): the ball-skin painter's grayscale map
// multiplies the blade colour, so linework reads as engraving. One shared texture per kind —
// never disposed with a knife (material.dispose() leaves maps alone), so the cache stays valid.
const bladePatternCache = new Map();
function bladePatternTexture(kind) {
    if (!SKIN_PATTERN_KINDS.includes(kind) || kind === 'plain') return null;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    if (!bladePatternCache.has(kind)) {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        const image = ctx.createImageData(size, size);
        image.data.set(paintBallSkinPattern({ kind, size, seed: 11, legendary: true }));
        ctx.putImageData(image, 0, 0);
        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(3, 3);
        texture.colorSpace = THREE.SRGBColorSpace;
        bladePatternCache.set(kind, texture);
    }
    return bladePatternCache.get(kind);
}

function finishMaterials(style) {
    const color = new THREE.Color(style.color || '#d7f3ff');
    const accentColor = new THREE.Color(style.accent || style.color || '#4e7d99');
    const finish = style.finish || 'satin';
    const wear = Math.max(0, Math.min(1, Number(style.wear) || 0));
    const energetic = ['ember', 'frost', 'reactor', 'aurora'].includes(finish);
    const spectral = ['prism', 'aurora', 'sunset'].includes(finish);
    const blade = new THREE.MeshPhysicalMaterial({
        color,
        map: bladePatternTexture(style.pattern),
        metalness: Math.max(0.58, 0.94 - wear * 0.28),
        roughness: Math.min(0.72, 0.16 + wear * 0.45),
        clearcoat: 0.72,
        clearcoatRoughness: 0.12 + wear * 0.3,
        iridescence: spectral ? 0.85 : 0,
        iridescenceIOR: 1.7,
        emissive: energetic ? color.clone().multiplyScalar(0.11) : color.clone().multiplyScalar(0.025),
        emissiveIntensity: energetic ? 1.35 : 0.55
    });
    const edge = new THREE.MeshPhysicalMaterial({
        color: accentColor,
        metalness: 0.9,
        roughness: Math.min(0.62, 0.12 + wear * 0.42),
        clearcoat: 0.9,
        emissive: energetic ? accentColor.clone().multiplyScalar(0.15) : accentColor.clone().multiplyScalar(0.035),
        emissiveIntensity: energetic ? 1.5 : 0.6
    });
    return {
        blade,
        edge,
        dark: mat(0x111820, 0.66, 0.3 + wear * 0.2),
        grip: mat(style.grip || 0x202a32, 0.38, 0.64),
        finish,
        accentColor
    };
}

function bladeGeometry(length, width, profile = 'drop') {
    const shape = new THREE.Shape();
    if (profile === 'tanto') {
        // Chisel tip: straight spine, flat angled point — reads as a hard silhouette
        // next to the drop-point/bayonet curves.
        shape.moveTo(-width * 0.5, 0);
        shape.lineTo(-width * 0.5, length * 0.84);
        shape.lineTo(-width * 0.06, length);
        shape.lineTo(width * 0.5, length * 0.66);
        shape.lineTo(width * 0.5, 0);
        shape.closePath();
        return extrudeBlade(shape);
    }
    if (profile === 'crescent') {
        // Karambit claw: one continuous crescent, spine sweeping out to a hooked tip.
        shape.moveTo(-width * 0.5, 0);
        shape.quadraticCurveTo(-width * 0.7, length * 0.72, width * 1.45, length);
        shape.quadraticCurveTo(width * 0.2, length * 0.62, width * 0.5, 0);
        shape.closePath();
        return extrudeBlade(shape);
    }
    if (profile === 'talon') {
        shape.moveTo(-width * 0.5, 0);
        shape.quadraticCurveTo(-width * 0.55, length * 0.78, width * 0.95, length);
        shape.quadraticCurveTo(width * 0.25, length * 0.7, width * 0.5, 0);
        shape.closePath();
        return extrudeBlade(shape);
    }
    if (profile === 'kukri') {
        // Forward-drooping recurve: narrow at the guard, heavy belly near the tip.
        shape.moveTo(-width * 0.38, 0);
        shape.quadraticCurveTo(-width * 0.2, length * 0.55, width * 0.45, length);
        shape.quadraticCurveTo(width * 1.3, length * 0.62, width * 0.4, 0);
        shape.closePath();
        return extrudeBlade(shape);
    }
    if (profile === 'gut') {
        // Drop point with a gut-hook notch cut into the spine.
        shape.moveTo(-width * 0.5, 0);
        shape.lineTo(-width * 0.5, length * 0.5);
        shape.lineTo(-width * 0.22, length * 0.56);
        shape.quadraticCurveTo(-width * 0.12, length * 0.6, -width * 0.36, length * 0.66);
        shape.quadraticCurveTo(-width * 0.32, length * 0.9, 0, length);
        shape.quadraticCurveTo(width * 0.62, length * 0.7, width * 0.52, 0);
        shape.closePath();
        return extrudeBlade(shape);
    }
    if (profile === 'clip') {
        // Huntsman clip point: straight spine that drops sharply into the tip.
        shape.moveTo(-width * 0.5, 0);
        shape.lineTo(-width * 0.5, length * 0.62);
        shape.lineTo(-width * 0.12, length * 0.86);
        shape.lineTo(0, length);
        shape.quadraticCurveTo(width * 0.66, length * 0.72, width * 0.52, 0);
        shape.closePath();
        return extrudeBlade(shape);
    }
    if (profile === 'dagger') {
        // Symmetric double-edged stiletto — no belly, mirrored taper to a needle point.
        shape.moveTo(-width * 0.5, 0);
        shape.lineTo(-width * 0.42, length * 0.66);
        shape.lineTo(0, length);
        shape.lineTo(width * 0.42, length * 0.66);
        shape.lineTo(width * 0.5, 0);
        shape.closePath();
        return extrudeBlade(shape);
    }
    const shoulder = profile === 'bayonet' ? 0.42 : 0.22;
    const tipBack = profile === 'bayonet' ? 0.9 : 0.76;
    shape.moveTo(-width * 0.5, 0);
    shape.lineTo(-width * 0.48, length * shoulder);
    shape.lineTo(-width * 0.24, length * tipBack);
    shape.lineTo(0, length);
    shape.lineTo(width * 0.48, length * (profile === 'bayonet' ? 0.78 : 0.66));
    shape.lineTo(width * 0.52, 0);
    shape.closePath();
    return extrudeBlade(shape);
}

function extrudeBlade(shape) {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.028, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2 });
    geometry.translate(0, 0, -0.014);
    geometry.rotateX(-Math.PI / 2);
    geometry.computeVertexNormals();
    return geometry;
}

function addBlade(parent, materials, { length = 0.52, width = 0.14, profile = 'drop', z = 0 } = {}) {
    const blade = new THREE.Mesh(bladeGeometry(length, width, profile), materials.blade);
    blade.position.z = z;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.009, length * 0.62), materials.edge);
    edge.position.set(width * 0.09, -0.019, z - length * 0.43);
    edge.rotation.y = profile === 'bayonet' ? -0.045 : -0.08;
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(width * 0.32, 0.008, length * 0.5), materials.dark);
    fuller.position.set(-width * 0.12, 0.019, z - length * 0.38);
    fuller.rotation.y = 0.035;
    parent.add(blade, edge, fuller);
    return blade;
}

function addGripRibs(parent, material, z, count = 5, spread = 0.24) {
    for (let index = 0; index < count; index++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.009, 5, 10), material);
        rib.rotation.x = Math.PI / 2;
        rib.position.z = z + (index / Math.max(1, count - 1) - 0.5) * spread;
        parent.add(rib);
    }
}

function saveInspectBase(part) {
    part.userData.inspectBase = {
        x: part.rotation.x,
        y: part.rotation.y,
        z: part.rotation.z
    };
    return part;
}

function addCombatKnife(group, materials, bayonet = false) {
    addBlade(group, materials, { length: bayonet ? 0.62 : 0.54, width: bayonet ? 0.125 : 0.16, profile: bayonet ? 'bayonet' : 'drop', z: 0.015 });
    const guard = new THREE.Mesh(new THREE.BoxGeometry(bayonet ? 0.22 : 0.24, 0.055, 0.07), materials.edge);
    guard.position.z = 0.04;
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.25, 4, 10), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.22;
    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.065, 10), materials.dark);
    pommel.rotation.x = Math.PI / 2;
    pommel.position.z = 0.39;
    group.add(guard, handle, pommel);
    addGripRibs(group, materials.edge, 0.22, bayonet ? 6 : 5, 0.23);
    if (bayonet) {
        const guardRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 14), materials.edge);
        guardRing.rotation.x = Math.PI / 2;
        guardRing.position.set(-0.1, 0, 0.035);
        group.add(guardRing);
    }
}

function addKarambit(group, materials) {
    const claw = new THREE.Group();
    const blade = new THREE.Mesh(bladeGeometry(0.42, 0.11, 'crescent'), materials.blade);
    const edgeShape = new THREE.Shape();
    edgeShape.moveTo(0.047, 0.02);
    edgeShape.quadraticCurveTo(0.012, 0.26, 0.155, 0.415);
    edgeShape.quadraticCurveTo(0.03, 0.25, 0.062, 0.02);
    edgeShape.closePath();
    const edgeGeo = new THREE.ExtrudeGeometry(edgeShape, { depth: 0.034, bevelEnabled: false });
    edgeGeo.translate(0, 0, -0.017);
    edgeGeo.rotateX(-Math.PI / 2);
    const edge = new THREE.Mesh(edgeGeo, materials.edge);
    claw.add(blade, edge);
    claw.position.set(-0.01, 0, 0.03);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), materials.edge);
    guard.position.z = 0.045;
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.22, 4, 12), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.19;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 22), materials.edge);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(0, 0, 0.38);
    group.add(saveInspectBase(claw), guard, handle, ring);
    addGripRibs(group, materials.dark, 0.19, 4, 0.18);
    group.userData.inspectParts = [claw];
}

// Kukri: heavy forward-weighted recurve with a notched ricasso and a flared grip.
function addKukri(group, materials) {
    addBlade(group, materials, { length: 0.56, width: 0.15, profile: 'kukri', z: 0.02 });
    const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), materials.edge);
    bolster.rotation.x = Math.PI / 2;
    bolster.position.z = 0.045;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.27, 12), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.21;
    const flare = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), materials.dark);
    flare.scale.set(1, 0.8, 0.6);
    flare.position.z = 0.36;
    group.add(bolster, handle, flare);
    addGripRibs(group, materials.edge, 0.21, 3, 0.16);
}

// Gut knife: drop point with a spine hook, finger-grooved handle.
function addGut(group, materials) {
    addBlade(group, materials, { length: 0.5, width: 0.15, profile: 'gut', z: 0.02 });
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.05, 0.05), materials.edge);
    guard.position.z = 0.045;
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.24, 4, 12), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.21;
    group.add(guard, handle);
    for (let index = 0; index < 3; index++) {
        const groove = new THREE.Mesh(new THREE.TorusGeometry(0.063, 0.01, 6, 14), materials.dark);
        groove.rotation.x = Math.PI / 2;
        groove.position.z = 0.13 + index * 0.075;
        group.add(groove);
    }
}

// Huntsman: clip point, serrated spine, full guard and lanyard pommel.
function addHuntsman(group, materials) {
    addBlade(group, materials, { length: 0.6, width: 0.16, profile: 'clip', z: 0.02 });
    for (let index = 0; index < 7; index++) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.03, 4), materials.edge);
        tooth.rotation.z = Math.PI / 2;
        tooth.position.set(-0.09, 0, -0.06 - index * 0.042);
        group.add(tooth);
    }
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.05), materials.edge);
    guard.position.z = 0.045;
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.25, 4, 12), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.22;
    const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 14), materials.edge);
    pommel.position.z = 0.4;
    group.add(guard, handle, pommel);
    addGripRibs(group, materials.dark, 0.22, 5, 0.22);
}

// Talon: long flowing claw on a slim skeletonised handle.
function addTalon(group, materials) {
    const claw = new THREE.Group();
    claw.add(new THREE.Mesh(bladeGeometry(0.5, 0.1, 'talon'), materials.blade));
    claw.position.z = 0.03;
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.26, 4, 12), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 8, 20), materials.edge);
    ring.rotation.y = Math.PI / 2;
    ring.position.z = 0.38;
    group.add(saveInspectBase(claw), handle, ring);
    for (let index = 0; index < 3; index++) {
        const cut = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.05), materials.dark);
        cut.position.set(0, 0, 0.12 + index * 0.08);
        group.add(cut);
    }
    group.userData.inspectParts = [claw];
}

// Flip knife: modern drop point with a flipper tab and clean scales.
function addFlip(group, materials) {
    addBlade(group, materials, { length: 0.5, width: 0.14, profile: 'drop', z: 0.02 });
    const flipper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.06), materials.edge);
    flipper.position.set(0.1, 0, 0.03);
    flipper.rotation.y = 0.5;
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 12), materials.edge);
    pivot.position.z = 0.05;
    const scales = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.32), materials.grip);
    scales.position.z = 0.22;
    const liner = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.03, 0.31), materials.dark);
    liner.position.z = 0.22;
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.22), materials.edge);
    clip.position.set(-0.055, 0.03, 0.24);
    group.add(flipper, pivot, scales, liner, clip);
}

function addButterfly(group, materials) {
    const bladeRoot = new THREE.Group();
    addBlade(bladeRoot, materials, { length: 0.5, width: 0.13, profile: 'bayonet', z: 0.01 });
    const left = new THREE.Group();
    const right = new THREE.Group();
    for (const [side, holder] of [[-1, left], [1, right]]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.35), materials.grip);
        rail.position.set(side * 0.075, 0, 0.2);
        holder.add(rail);
        for (let index = 0; index < 3; index++) {
            const cutout = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.008, 5, 10), materials.edge);
            cutout.rotation.x = Math.PI / 2;
            cutout.position.set(side * 0.075, -0.034, 0.09 + index * 0.1);
            holder.add(cutout);
        }
    }
    left.rotation.z = -0.08;
    right.rotation.z = 0.08;
    // ponytail: authored rest state is CLOSED — blade folds back along the grip axis (pivot near
    // z=0.035, close to bladeRoot's local origin) so it tucks between the rails instead of always
    // reading as an exposed forward blade. knife-animation.js swings it back open per action.
    bladeRoot.rotation.y = Math.PI;
    bladeRoot.position.z = -0.09;
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 12), materials.edge);
    pivot.rotation.z = Math.PI / 2;
    pivot.position.z = 0.035;
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.038, 0.07), materials.dark);
    latch.position.z = 0.39;
    group.add(saveInspectBase(bladeRoot), saveInspectBase(left), saveInspectBase(right), pivot, latch);
    group.userData.inspectParts = [left, right, bladeRoot];
}

// Straight chisel-tip blade, square guard, long wrapped grip. Silhouette reads as one
// hard rectangle + angled point, the opposite of the karambit's curve.
function addTanto(group, materials) {
    addBlade(group, materials, { length: 0.5, width: 0.15, profile: 'tanto', z: 0.02 });
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.07, 0.055), materials.edge);
    collar.position.z = 0.045;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.075, 0.3), materials.grip);
    handle.position.z = 0.2;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.085, 0.045), materials.dark);
    cap.position.z = 0.37;
    group.add(collar, handle, cap);
    for (let index = 0; index < 4; index++) {
        const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.085, 0.03), materials.edge);
        wrap.position.z = 0.09 + index * 0.072;
        wrap.rotation.z = index % 2 ? 0.2 : -0.2;
        group.add(wrap);
    }
}

// Broad rectangular blade with a bolt hole near the spine and a stubby handle —
// the heaviest, widest silhouette in the set.
function addCleaver(group, materials) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.034, 0.42), materials.blade);
    blade.position.set(0, 0.03, -0.24);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.014, 0.4), materials.edge);
    edge.position.set(0, -0.028, -0.24);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.026, 0.42), materials.dark);
    spine.position.set(0.125, 0.05, -0.24);
    const hole = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.012, 6, 14), materials.edge);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(0.08, 0.03, -0.36);
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.07), materials.edge);
    bolster.position.set(0, 0.02, 0.02);
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.2, 4, 10), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0.01, 0.17);
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), materials.dark);
    butt.position.set(0, 0.01, 0.3);
    group.add(blade, edge, spine, hole, bolster, handle, butt);
}

// Symmetric double-edged dagger: wide crossguard, tapered grip, round pommel.
function addDagger(group, materials) {
    addBlade(group, materials, { length: 0.58, width: 0.13, profile: 'dagger', z: 0.02 });
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.042, 0.055), materials.edge);
    guard.position.z = 0.045;
    const guardTipL = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.07, 6), materials.edge);
    guardTipL.rotation.z = Math.PI / 2;
    guardTipL.position.set(-0.2, 0, 0.045);
    const guardTipR = guardTipL.clone();
    guardTipR.rotation.z = -Math.PI / 2;
    guardTipR.position.x = 0.2;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.062, 0.28, 8), materials.grip);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.21;
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), materials.dark);
    pommel.position.z = 0.37;
    group.add(guard, guardTipL, guardTipR, handle, pommel);
    addGripRibs(group, materials.dark, 0.21, 4, 0.2);
}

export function createKnifeModel(style = {}) {
    const group = new THREE.Group();
    const materials = finishMaterials(style);
    const model = KNIFE_MODELS.includes(style.model) ? style.model : 'classic';
    if (model === 'karambit') addKarambit(group, materials);
    else if (model === 'butterfly') addButterfly(group, materials);
    else if (model === 'tanto') addTanto(group, materials);
    else if (model === 'cleaver') addCleaver(group, materials);
    else if (model === 'dagger') addDagger(group, materials);
    else if (model === 'kukri') addKukri(group, materials);
    else if (model === 'gut') addGut(group, materials);
    else if (model === 'huntsman') addHuntsman(group, materials);
    else if (model === 'talon') addTalon(group, materials);
    else if (model === 'flip') addFlip(group, materials);
    else addCombatKnife(group, materials, model === 'bayonet');

    const seed = Math.abs(Math.trunc(Number(style.patternSeed) || 0));
    if (materials.finish !== 'satin') {
        for (let index = 0; index < 3; index++) {
            const band = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.008, 0.2), index % 2 ? materials.edge : materials.blade);
            band.position.set(((seed + index * 7) % 11 - 5) * 0.008, 0.026, -0.11 - index * 0.1);
            band.rotation.y = ((seed + index * 13) % 17 - 8) * 0.025;
            group.add(band);
        }
    }
    group.userData.weaponType = 'knife';
    group.userData.model = model;
    group.userData.finish = materials.finish;
    return group;
}

export function createKnucklesModel(team = 'red') {
    const group = new THREE.Group();
    const teamColor = team === 'red' ? 0xe94b55 : 0x3f8fff;
    const metal = mat(teamColor, 0.8, 0.22, new THREE.Color(teamColor).multiplyScalar(0.05));
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.07, 0.1), metal);
    grip.position.set(0, -0.045, 0.02);
    group.add(grip);
    for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.014, 6, 12), metal);
        ring.rotation.x = Math.PI / 2;
        ring.position.set((i - 1.5) * 0.055, 0.025, -0.05);
        group.add(ring);
    }
    group.userData.weaponType = 'knuckles';
    return group;
}

export function createRocketLauncherModel(team = 'red') {
    const group = new THREE.Group();
    const teamColor = team === 'red' ? 0xb52f38 : 0x2869b8;
    const barrelMat = mat(0x30373c, 0.72, 0.34);
    const bodyMat = mat(teamColor, 0.58, 0.38);
    const accentMat = mat(0xe6aa45, 0.7, 0.28, 0x241400);

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.82, 12), barrelMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.z = -0.18;
    const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.3, 12), bodyMat);
    jacket.rotation.x = Math.PI / 2;
    jacket.position.z = -0.05;
    const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 16), accentMat);
    muzzle.position.z = -0.6;
    const rear = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.16, 12), bodyMat);
    rear.rotation.x = Math.PI / 2;
    rear.position.z = 0.3;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.12), barrelMat);
    grip.position.set(0, -0.18, 0.02);
    grip.rotation.x = -0.2;
    group.add(tube, jacket, muzzle, rear, grip);
    group.userData.weaponType = 'rocket';
    return group;
}

export function createRocketProjectileModel(team = 'red') {
    const group = new THREE.Group();
    const bodyMat = mat(team === 'red' ? 0xd94747 : 0x3f7ed8, 0.48, 0.35);
    const noseMat = mat(0xd8dde3, 0.8, 0.22);
    const finMat = mat(0x24292e, 0.55, 0.4);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.48, 10), bodyMat);
    body.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 10), noseMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -0.32;
    group.add(body, nose);
    for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.13, 0.16), finMat);
        const angle = i * Math.PI / 2;
        fin.position.set(Math.cos(angle) * 0.1, Math.sin(angle) * 0.1, 0.2);
        fin.rotation.z = angle;
        group.add(fin);
    }
    const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.075, 0.28, 8),
        new THREE.MeshBasicMaterial({ color: 0xffb132, transparent: true, opacity: 0.88 })
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.z = 0.38;
    group.add(flame);
    group.userData.flame = flame;
    return group;
}

export function disposeObject3D(object) {
    object?.traverse(child => {
        child.geometry?.dispose?.();
        if (Array.isArray(child.material)) child.material.forEach(material => material.dispose?.());
        else child.material?.dispose?.();
    });
    object?.removeFromParent?.();
}
