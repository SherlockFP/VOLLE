// map-art/rework-atlantis.js — identity scenery for Atlantis (drowned temple).
//
// Replaces the old per-mesh kelp / coral / fish groups (~200 draw calls) with
// a handful of merged batches: two domed temples behind the end lines (one per
// team, mirrored across the midline), kelp beds outside the court that sway on
// the GPU, two fish schools that orbit on the GPU, rising bubble streams and a
// mosaic + caustics floor decal. Cover and colliders live in js/arena.js
// (GAMEPLAY_LAYOUTS.atlantis); nothing here collides.
import { THREE, GeoBatch, animate, courtDecal } from './kit.js';

const TAU = Math.PI * 2;

// One drowned temple: stepped podium, a ring of columns under a dome, a glowing
// heart between the columns and a few toppled drums. Built in local metres
// around (0, cz), scaled by TEMPLE_SCALE; `dir` = +1 / -1 end (stairs face the court).
const TEMPLE_SCALE = 1.35;

function addTemple(stone, glow, cz, dir) {
    const k = TEMPLE_SCALE;
    const put = (batch, geo, x, y, z, opts = {}) => {
        geo.scale(k, k, k);
        batch.add(geo, x * k, y * k, cz + z * k, opts);
    };
    const tiers = [[38, 30, 0x3a7a82], [32, 25, 0x468a90], [26, 20, 0x54989a]];
    tiers.forEach(([w, d, color], i) => put(stone, new THREE.BoxGeometry(w, 1.6, d), 0, 0.8 + i * 1.6, 0, { color }));
    for (let s = 0; s < 4; s++) {
        put(stone, new THREE.BoxGeometry(12, 1.2 * (s + 1), 1.6), 0, 0.6 * (s + 1), -dir * (15.8 - s * 1.6), { color: 0x5fa6a4 });
    }
    const base = 4.8;
    const colH = 12;
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const x = Math.cos(a) * 9.5;
        const z = Math.sin(a) * 9.5;
        put(stone, new THREE.CylinderGeometry(0.95, 1.1, colH, 12), x, base + colH / 2, z, { color: 0xa8e0d6 });
        put(stone, new THREE.BoxGeometry(2.6, 0.6, 2.6), x, base + colH - 0.3, z, { ry: -a, color: 0xd9b35a });
    }
    put(stone, new THREE.CylinderGeometry(11.2, 11.2, 1.8, 36), 0, base + colH + 0.9, 0, { color: 0x8ccfc6 });
    put(stone, new THREE.SphereGeometry(10.6, 28, 12, 0, TAU, 0, Math.PI / 2), 0, base + colH + 1.8, 0, { sy: 0.82, color: 0x74c7bd });
    const domeTop = base + colH + 1.8 + 10.6 * 0.82;
    put(stone, new THREE.CylinderGeometry(1.6, 2, 2.4, 12), 0, domeTop + 0.9, 0, { color: 0xd9b35a });
    // Toppled drums on the lowest tier and a fallen shaft beside the podium.
    for (const sx of [-1, 1]) {
        put(stone, new THREE.CylinderGeometry(1.1, 1.1, 2, 12), sx * 15, 2.7, -dir * 9, { rx: Math.PI / 2, ry: sx * 0.6, color: 0x8fc8be });
        put(stone, new THREE.CylinderGeometry(1, 1.1, 9, 12), sx * 21, 1, dir * 4, { rz: Math.PI / 2, ry: sx * 0.3, color: 0x9ad3c8 });
    }
    // Glowing rune bands, the temple's heart and the dome beacon (unlit).
    put(glow, new THREE.TorusGeometry(10.7, 0.22, 6, 56), 0, base + colH + 1.85, 0, { rx: Math.PI / 2, color: 0x5ff6ff });
    put(glow, new THREE.TorusGeometry(6.4, 0.18, 6, 40), 0, base + colH + 1.8 + 10.6 * 0.82 * 0.78, 0, { rx: Math.PI / 2, color: 0xffd86a });
    put(glow, new THREE.SphereGeometry(2.6, 18, 12), 0, base + 5.5, 0, { color: 0x8ff8ff });
    put(glow, new THREE.SphereGeometry(1.1, 14, 10), 0, domeTop + 2.8, 0, { color: 0xffe9a0 });
    put(glow, new THREE.BoxGeometry(26.2, 0.18, 0.18), 0, 4.85, -dir * 10.05, { color: 0x5ff6ff });
}

// Kelp blade with uv.x running 0 (root) -> 1 (tip): the 'wave' material
// anchors the root and sways the tip.
function kelpBlade(height) {
    const geo = new THREE.PlaneGeometry(0.8, height, 1, 6);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getY(i) + height / 2) / height, uv.getX(i));
    geo.translate(0, height / 2, 0);
    return geo;
}

// Fish facing along its orbit (kit 'orbit' turns the batch counter-clockwise
// seen from above, so +x of each fish points along (-sin a, cos a)).
function addFish(batch, rng, radius, y, color) {
    const a = rng() * TAU;
    const ry = -a - Math.PI / 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const s = 0.8 + rng() * 0.7;
    batch.add(new THREE.SphereGeometry(0.5, 8, 6), x, y, z, { ry, sx: 1.7 * s, sy: 0.65 * s, sz: 0.7 * s, color });
    batch.add(new THREE.ConeGeometry(0.36 * s, 0.6 * s, 4), x - Math.cos(ry) * 0.95 * s, y, z + Math.sin(ry) * 0.95 * s, { ry, rz: -Math.PI / 2, color });
}

export function buildAtlantisArt(ctx) {
    const { halfW, halfL, rng, tier } = ctx;
    const low = tier === 'low';

    // --- Temples: one behind each end line, mirrored across the midline.
    const stone = new GeoBatch({ colors: true });
    const glow = new GeoBatch({ colors: true });
    for (const dir of [-1, 1]) addTemple(stone, glow, dir * (halfL + 40), dir);
    ctx.add(stone.build(new THREE.MeshLambertMaterial({ color: 0xffffff })));
    ctx.add(glow.build(animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx, { mode: 'pulse', amp: 0.55, speed: 1.4, freq: 0.04 })));

    // --- Kelp beds just outside the court edges (never inside the play area).
    const kelp = new GeoBatch({ colors: true });
    const greens = [0x2bd68f, 0x3fbf6a, 0x6fe08a, 0x1fae7a];
    const clump = (x, z) => {
        const blades = low ? 2 : 3;
        for (let j = 0; j < blades; j++) {
            kelp.add(kelpBlade(4 + rng() * 6), x + (rng() - 0.5) * 1.2, 0, z + (rng() - 0.5) * 1.2,
                { ry: j * 2.1 + rng(), color: greens[Math.floor(rng() * greens.length)] });
        }
    };
    const step = low ? 9 : 5;
    for (let z = -halfL; z <= halfL; z += step) for (const sx of [-1, 1]) clump(sx * (halfW + 2.5 + rng() * 4), z);
    for (let x = -halfW + 4; x <= halfW - 4; x += step * 1.6) for (const sz of [-1, 1]) clump(x, sz * (halfL + 3 + rng() * 4));
    ctx.add(kelp.build(animate(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), ctx,
        { mode: 'wave', amp: 0.45, speed: 1.3, freq: 0.35 })));

    // --- Fish: a far school circling the whole arena outside the court and a
    // small one drifting high above play (y >= 16: under the ceiling, far over
    // every throw line a player contests).
    // Cool hues only: orange/yellow fish read as the classic ball (0xff8844)
    // when they cross behind or above the play.
    const fishColors = [0xd8f4ff, 0x8cf5ff, 0x6fe0c0, 0xb88cff, 0x9ab8ff];
    const far = new GeoBatch({ colors: true });
    for (let i = 0; i < (low ? 30 : 70); i++) addFish(far, rng, 92 + rng() * 40, 3 + rng() * 18, fishColors[i % fishColors.length]);
    ctx.add(far.build(animate(new THREE.MeshLambertMaterial({ color: 0xffffff }), ctx, { mode: 'orbit', amp: 0.8, speed: 0.06, freq: 0.7 })));
    if (!low) {
        const high = new GeoBatch({ colors: true });
        for (let i = 0; i < 26; i++) addFish(high, rng, 14 + rng() * 26, 17 + rng() * 9, fishColors[(i * 3) % fishColors.length]);
        ctx.decor(high.build(animate(new THREE.MeshLambertMaterial({ color: 0xffffff }), ctx, { mode: 'orbit', amp: 0.6, speed: 0.11, freq: 1.1 })),
            'fish school drifting high above play, pass-through wildlife');
    }

    // --- Floor: temple mosaic rosette + lane runes, shimmering like caustics.
    courtDecal(ctx, (g, w, h, s) => {
        const cx = w / 2;
        const cy = h / 2;
        g.lineCap = 'round';
        const ring = (r, color, width) => {
            g.strokeStyle = color;
            g.lineWidth = width * s;
            g.beginPath();
            g.arc(cx, cy, r * s, 0, TAU);
            g.stroke();
        };
        ring(4.5, 'rgba(255,216,106,0.75)', 0.35);
        ring(9, 'rgba(120,250,255,0.55)', 0.25);
        ring(17, 'rgba(120,250,255,0.35)', 0.2);
        // Eight-point shell rosette.
        g.fillStyle = 'rgba(255,216,106,0.28)';
        g.beginPath();
        for (let i = 0; i <= 16; i++) {
            const a = (i / 16) * TAU;
            const r = (i % 2 ? 3.2 : 8.4) * s;
            g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        g.fill();
        // Spokes out to the four colonnade columns.
        g.strokeStyle = 'rgba(120,250,255,0.4)';
        g.lineWidth = 0.22 * s;
        for (const [x, z] of [[12, 12], [-12, 12], [12, -12], [-12, -12]]) {
            g.beginPath();
            g.moveTo(cx + x * 0.4 * s, cy + z * 0.4 * s);
            g.lineTo(cx + x * s, cy + z * s);
            g.stroke();
            g.beginPath();
            g.arc(cx + x * s, cy + z * s, 2.6 * s, 0, TAU);
            g.stroke();
        }
        // Wave-glyph border tiles down both side lines.
        g.strokeStyle = 'rgba(255,216,106,0.35)';
        g.lineWidth = 0.18 * s;
        for (let z = -halfL + 4; z < halfL - 3; z += 4) {
            for (const sx of [-1, 1]) {
                const x = cx + sx * (halfW - 2.2) * s;
                const y = cy + z * s;
                g.beginPath();
                g.arc(x, y, 1.1 * s, Math.PI, TAU);
                g.arc(x + 0.55 * s, y, 0.55 * s, 0, Math.PI, true);
                g.stroke();
            }
        }
    }, { opacity: 0.9, anim: { mode: 'shimmer', amp: 0.22, speed: 1.1, freq: 0.3 } });

    if (low) return;

    // --- Bubbles rising from vents at the temples and along the side lines
    // (GPU: y wraps under the ceiling, no per-frame JS).
    const vents = [];
    for (const dir of [-1, 1]) {
        vents.push([0, dir * (halfL + 40), 30], [-18, dir * (halfL + 34), 18], [18, dir * (halfL + 34), 18]);
        for (const sx of [-1, 1]) vents.push([sx * (halfW + 5), dir * halfL * 0.45, 14]);
    }
    const perVent = 36;
    const pos = new Float32Array(vents.length * perVent * 3);
    let k = 0;
    for (const [vx, vz, spread] of vents) {
        for (let i = 0; i < perVent; i++) {
            pos[k++] = vx + (rng() - 0.5) * spread * 0.2;
            pos[k++] = rng() * 32;
            pos[k++] = vz + (rng() - 0.5) * spread * 0.2;
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xcffcff, size: 0.35, transparent: true, opacity: 0.7, depthWrite: false });
    mat.onBeforeCompile = shader => {
        shader.uniforms.uArtTime = ctx.time;
        shader.vertexShader = 'uniform float uArtTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
            transformed.y = mod(transformed.y + uArtTime * 1.8, 32.0);
            transformed.x += sin(uArtTime * 1.7 + position.y * 0.9) * 0.25;`);
    };
    mat.customProgramCacheKey = () => 'volle-atlantis-bubbles';
    const bubbles = new THREE.Points(geo, mat);
    bubbles.frustumCulled = false;
    ctx.add(bubbles);
}
