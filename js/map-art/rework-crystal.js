// map-art/rework-crystal.js — Crystal Cave identity: the cracked-open geode
// at the centre spot (floor rings + veins running to the two geode halves at
// the net, which are real cover in GAMEPLAY_LAYOUTS.crystal), a floating
// crystal heart above the drop zone and a giant crystal spire behind each
// back line to navigate by. Pastel lilac / mint / sky; the ball (warm) and
// the red/blue team floor stay the strongest colours on court.
// Three draw calls on every tier (decal, heart, spires); Medium+ animates the heart.
import { THREE, GeoBatch, animate, courtDecal } from './kit.js';

const LILAC = 0xc9b3ff;
const MINT = 0xa8f0d8;
const SKY = 0xa9dcff;
const ROSE = 0xffc4dc;
const AMETHYST = 0x6a54b8;

export function buildCrystalCaveArt(ctx) {
    const { halfL, rng } = ctx;

    // --- Centre geode: banded agate rings + crystal veins to the net geodes.
    courtDecal(ctx, (g, w, h, ppm) => {
        const cx = w / 2;
        const cy = h / 2;
        const bands = [
            [8.6, 'rgba(74,58,140,0.55)'], [7.6, 'rgba(201,179,255,0.55)'], [6.6, 'rgba(120,96,200,0.5)'],
            [5.5, 'rgba(168,240,216,0.5)'], [4.4, 'rgba(150,120,230,0.5)'], [3.2, 'rgba(234,220,255,0.6)']
        ];
        for (const [radius, fill] of bands) {
            g.fillStyle = fill;
            g.beginPath();
            for (let k = 0; k <= 40; k++) {
                const a = (k / 40) * Math.PI * 2;
                const wobble = 1 + 0.05 * Math.sin(a * 5 + radius) + 0.03 * Math.sin(a * 11);
                const x = cx + Math.cos(a) * radius * wobble * ppm;
                const y = cy + Math.sin(a) * radius * wobble * ppm;
                if (k) g.lineTo(x, y); else g.moveTo(x, y);
            }
            g.fill();
        }
        // Crystal star in the hollow (the ball drop spot).
        g.fillStyle = 'rgba(255,255,255,0.7)';
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            g.beginPath();
            g.moveTo(cx, cy);
            g.lineTo(cx + Math.cos(a - 0.18) * 1.2 * ppm, cy + Math.sin(a - 0.18) * 1.2 * ppm);
            g.lineTo(cx + Math.cos(a) * (k % 2 ? 2 : 2.8) * ppm, cy + Math.sin(a) * (k % 2 ? 2 : 2.8) * ppm);
            g.lineTo(cx + Math.cos(a + 0.18) * 1.2 * ppm, cy + Math.sin(a + 0.18) * 1.2 * ppm);
            g.fill();
        }
        // Veins along the net line out to the geode halves at x = +-14 m.
        g.strokeStyle = 'rgba(201,179,255,0.6)';
        g.lineCap = 'round';
        for (const side of [-1, 1]) {
            for (const [offset, width] of [[0, 0.35], [0.8, 0.18], [-0.8, 0.18]]) {
                g.lineWidth = width * ppm;
                g.beginPath();
                g.moveTo(cx + side * 8 * ppm, cy + offset * 0.4 * ppm);
                for (let s = 9; s <= 12; s++) g.lineTo(cx + side * s * ppm, cy + (offset + Math.sin(s * 1.7) * 0.3) * ppm);
                g.stroke();
            }
        }
    }, { opacity: 0.9 });

    // --- Floating crystal heart above the drop zone (the landmark).
    const heart = new GeoBatch({ colors: true });
    // The ball drops from (0, spawn y, 0): hang the heart's lowest point (bob
    // included) clear above it so the opening drop is never hidden inside it.
    const heartY = (ctx.arena?.spawnPoint?.y ?? 12) + 6;
    heart.add(new THREE.OctahedronGeometry(1, 0), 0, heartY, 0, { sx: 2.2, sy: 4.4, sz: 2.2, color: 0xf2eaff });
    heart.add(new THREE.OctahedronGeometry(1, 0), 0, heartY, 0, { sx: 1.4, sy: 3.2, sz: 1.4, ry: Math.PI / 4, color: LILAC });
    const satellites = [LILAC, MINT, SKY, ROSE, MINT, SKY];
    satellites.forEach((color, k) => {
        const a = (k / satellites.length) * Math.PI * 2;
        heart.add(new THREE.OctahedronGeometry(0.6, 0), Math.cos(a) * 4.6, heartY + (k % 2 ? 1 : -1), Math.sin(a) * 4.6,
            { sy: 1.8, ry: a, color });
    });
    heart.add(new THREE.TorusGeometry(5.6, 0.12, 6, 48), 0, heartY, 0, { rx: Math.PI / 2, color: MINT });
    heart.add(new THREE.TorusGeometry(6.4, 0.08, 6, 48), 0, heartY - 0.6, 0, { rx: Math.PI / 2 - 0.12, color: LILAC });
    const heartMesh = heart.build(animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx, { mode: 'bob', amp: 0.45, speed: 0.9 }));
    if (heartMesh) ctx.decor(heartMesh, 'floating crystal heart 13-23 m above the centre spot, above the ball drop');

    // --- A giant crystal spire behind each back line (red north, blue south).
    const spires = new GeoBatch({ colors: true });
    const shard = (x, z, height, width, color, tiltX = 0, tiltZ = 0) => {
        // Hex prism body + pointed tip, sunk slightly into the ground.
        spires.add(new THREE.CylinderGeometry(width * 0.5, width * 0.56, height * 0.78, 6), x, height * 0.39 - 0.5, z,
            { rx: tiltX, rz: tiltZ, color });
        const tipX = x - Math.sin(tiltZ) * height * 0.78;
        const tipZ = z + Math.sin(tiltX) * height * 0.78;
        spires.add(new THREE.ConeGeometry(width * 0.5, height * 0.26, 6), tipX, height * 0.78 + height * 0.13 - 0.5, tipZ,
            { rx: tiltX, rz: tiltZ, color });
    };
    // Rolled once and mirrored so both teams see the same skyline behind the enemy.
    const scatter = Array.from({ length: 6 }, () => [(rng() - 0.5) * 30, 6 + rng() * 6, 4 + rng() * 6, 1.4 + rng(),
        (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.5]);
    for (const side of [-1, 1]) {
        const z = side * (halfL + 12);
        shard(0, z, 34, 5.2, side < 0 ? ROSE : SKY);
        shard(-6, z + side * 2, 22, 3.6, LILAC, side * 0.18, 0.22);
        shard(6, z + side * 2, 24, 3.8, MINT, side * 0.16, -0.24);
        shard(-11, z + side * 5, 14, 2.8, SKY, side * 0.2, 0.35);
        shard(11, z + side * 5, 15, 2.8, LILAC, side * 0.2, -0.35);
        scatter.forEach(([x, dz, height, width, tiltX, tiltZ], k) => {
            shard(side * x, z + side * dz, height, width, [LILAC, MINT, SKY, AMETHYST][k % 4], side * tiltX, side * tiltZ);
        });
    }
    const spireMesh = spires.build(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a2048, flatShading: true }));
    if (spireMesh) ctx.add(spireMesh);
}
