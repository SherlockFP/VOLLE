// map-art/rework-cloud.js — Cloud Realm identity: an arena floating on a warm
// dusk cloud bank. Palette: coral shrine stone, violet roofs, gold trim, teal
// moss, peach/lilac cloud. Landmarks: a Sky Gate behind each back line (twin
// coral pillars carrying a gold crescent arch and a team-coloured sail), a
// floating shrine island off each sideline, a gold halo high over the net.
// Everything sits outside the court footprint (or below the floor / above the
// ball ceiling), so nothing here needs a collider. Built on every tier; Low
// skips the outer cloud banks and gets static (unanimated) sails.
import { THREE, GeoBatch, instanced, animate, courtDecal } from './kit.js';

const STONE = 0xe2927c;
const STONE_DARK = 0xc9776a;
const ROOF = 0x6a58b0;
const GOLD = 0xffc84a;
const CREAM = 0xffe6c4;
const MOSS = 0x4fb3a0;
const CLOUD_TINTS = [0xffffff, 0xfff0f4, 0xffe8dc, 0xf0eaff];

export function buildCloudRealmArt(ctx) {
    const { halfW, halfL, rng } = ctx;
    const low = ctx.tier === 'low';
    const red = ctx.config.floorRed;
    const blue = ctx.config.floorBlue;

    // --- Cloud skirt: puffs hugging the court edge just below the floor -----
    const puffs = [];
    const edgePuff = (x, z, r) => puffs.push({
        x, y: -1.2 - r * 0.25, z, sx: r, sy: r * 0.45, sz: r, ry: rng() * 6.28,
        color: CLOUD_TINTS[Math.floor(rng() * CLOUD_TINTS.length)]
    });
    const step = low ? 9 : 6;
    for (let x = -halfW - 6; x <= halfW + 6; x += step) {
        for (const sz of [-1, 1]) edgePuff(x + rng() * 2, sz * (halfL + 5 + rng() * 3), 3.5 + rng() * 2.5);
    }
    for (let z = -halfL; z <= halfL; z += step) {
        for (const sx of [-1, 1]) edgePuff(sx * (halfW + 5 + rng() * 3), z + rng() * 2, 3.5 + rng() * 2.5);
    }
    // Outer cloud banks (outside the stands, below the floor line).
    if (!low) {
        for (let i = 0; i < 26; i++) {
            const a = (i / 26) * Math.PI * 2 + rng() * 0.2;
            const d = 1.25 + rng() * 0.35;
            const r = 6 + rng() * 6;
            puffs.push({
                x: Math.cos(a) * (halfW + 18) * d, y: -5 - rng() * 4, z: Math.sin(a) * (halfL + 18) * d,
                sx: r * 1.6, sy: r * 0.55, sz: r, ry: a, color: CLOUD_TINTS[i % CLOUD_TINTS.length]
            });
        }
    }
    const puffMesh = instanced(new THREE.IcosahedronGeometry(1, 1),
        new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x5a4a6a, emissiveIntensity: 0.25 }), puffs);
    if (puffMesh) { puffMesh.name = 'cloud-skirt'; ctx.add(puffMesh); }

    // --- Sky Gates (behind each back line) + side shrine islands ------------
    const s = new GeoBatch({ colors: true });
    const glows = [];
    const gateZ = halfL + 17;
    for (const sz of [-1, 1]) {
        const z = sz * gateZ;
        for (const sx of [-1, 1]) {
            const x = sx * 13;
            s.add(new THREE.CylinderGeometry(2.6, 3.2, 1.6, 8), x, 0.8, z, { color: ROOF });
            s.add(new THREE.CylinderGeometry(1.5, 1.9, 20, 8), x, 11.6, z, { color: STONE });
            for (const y of [4, 12, 19.6]) s.add(new THREE.CylinderGeometry(2.05, 2.05, 0.6, 8), x, y, z, { color: GOLD });
            s.add(new THREE.CylinderGeometry(2.4, 1.6, 1.4, 8), x, 22.3, z, { color: STONE_DARK });
            s.add(new THREE.ConeGeometry(2.2, 3.2, 8), x, 24.6, z, { color: ROOF });
            s.add(new THREE.SphereGeometry(0.6, 10, 8), x, 26.6, z, { color: GOLD });
        }
        // Crescent arch: half torus spanning the pillar tops, gold, with a
        // smaller inner arc in coral stone.
        s.add(new THREE.TorusGeometry(13, 1.1, 8, 28, Math.PI), 0, 21, z, { color: GOLD });
        s.add(new THREE.TorusGeometry(10.6, 0.55, 6, 24, Math.PI), 0, 21, z, { color: STONE_DARK });
        // Lintel beam below the arch.
        s.add(new THREE.BoxGeometry(30, 1.4, 2.4), 0, 17.4, z, { color: STONE_DARK });
        s.add(new THREE.BoxGeometry(31, 0.5, 2.8), 0, 18.3, z, { color: GOLD });
        // Lantern orbs hanging from the lintel, court side of the sail.
        for (const x of [-8, 0, 8]) {
            s.add(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 4), x, 15.6, z - sz * 1.8, { color: 0x4a3a5a });
            glows.push({ x, y: 14.1, z: z - sz * 1.8, s: 0.9, color: 0xffd27a });
        }
    }
    // Floating shrine islands off each sideline: inverted rock cone, mossy
    // top, an open round pavilion with a violet dome and gold finial.
    // Built in island-local units, scaled by k about its top centre. Placed
    // point-symmetric (x, z) -> (-x, -z) so both teams see the same sky, and
    // off z = 0 where the seeded backdrop drops a sky island at (117, 35, -22).
    const islandX = halfW + 78;
    const k = 0.72;
    for (const sx of [-1, 1]) {
        const x = sx * islandX;
        const y = 40;
        const z = sx * 34;
        const isl = (geo, lx, ly, lz, opts) => s.add(geo, x + lx * k, y + ly * k, z + sx * lz * k,
            { ...opts, sx: (opts.sx ?? 1) * k, sy: (opts.sy ?? 1) * k, sz: (opts.sz ?? 1) * k });
        isl(new THREE.ConeGeometry(14, 22, 9), 0, -11.4, 0, { rx: Math.PI, color: 0xc4b0ee });
        isl(new THREE.ConeGeometry(8, 12, 7), sx * 5, -14, 6, { rx: Math.PI, color: 0xb49ee4 });
        isl(new THREE.CylinderGeometry(14.2, 14, 1.2, 18), 0, 0, 0, { color: MOSS });
        isl(new THREE.CylinderGeometry(8.5, 9, 1.2, 16), 0, 1.2, 0, { color: CREAM });
        for (let c = 0; c < 8; c++) {
            const a = (c / 8) * Math.PI * 2;
            isl(new THREE.CylinderGeometry(0.5, 0.55, 7, 8), Math.cos(a) * 6.5, 5.3, Math.sin(a) * 6.5, { color: STONE });
        }
        isl(new THREE.CylinderGeometry(7.6, 7.6, 0.8, 16), 0, 9.2, 0, { color: GOLD });
        isl(new THREE.SphereGeometry(7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 9.6, 0, { sy: 0.7, color: ROOF });
        isl(new THREE.ConeGeometry(0.7, 4, 8), 0, 16.4, 0, { color: GOLD });
        glows.push({ x, y: y + 5 * k, z, s: 2.2 * k, color: 0xffe3a0 });
        // Small satellite rocks.
        for (const [dx, dz, r] of [[-6, -22, 3.5], [8, 20, 2.8], [2, -34, 2.2]]) {
            isl(new THREE.ConeGeometry(r, r * 2, 7), sx * dx, -4 - r, dz, { rx: Math.PI, color: 0xb49ee4 });
            isl(new THREE.CylinderGeometry(r * 1.02, r, 0.5, 7), sx * dx, -3.75, dz, { color: MOSS });
        }
    }
    const stone = s.build(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3a2a40, emissiveIntensity: 0.6 }));
    if (stone) { stone.name = 'cloud-sky-shrines'; ctx.add(stone); }

    // Halo over the net, above the ball ceiling.
    const halo = new GeoBatch({ colors: true });
    halo.add(new THREE.TorusGeometry(16, 0.45, 6, 48), 0, 44, 0, { rx: Math.PI / 2, color: GOLD });
    halo.add(new THREE.TorusGeometry(19, 0.18, 4, 48), 0, 44, 0, { rx: Math.PI / 2, color: 0xfff0c8 });
    for (const g of glows) halo.add(new THREE.SphereGeometry(g.s, 10, 8), g.x, g.y, g.z, { color: g.color });
    const haloMesh = halo.build(animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx, { mode: 'bob', amp: 0.25, speed: 0.8 }));
    if (haloMesh) { haloMesh.name = 'cloud-halo-lanterns'; ctx.add(haloMesh); }

    // Team sails hung inside each Sky Gate: red behind the red back line. Every
    // tier: they are the gates' team identity (animate() is static on Low).
    const sails = new GeoBatch({ colors: true });
    for (const sz of [-1, 1]) {
        const color = sz < 0 ? red : blue;
        const plane = new THREE.PlaneGeometry(9, 11, 6, 6);
        sails.add(plane, 0, 9.6, sz * (gateZ + 0.2), { color });
        for (const x of [-7.5, 7.5]) sails.add(new THREE.PlaneGeometry(3, 8, 2, 4), x, 10.4, sz * (gateZ + 0.2), { color: CREAM });
    }
    const sailMesh = sails.build(animate(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), ctx,
        { mode: 'wave', amp: 0.35, speed: 1.6, freq: 0.3, anchorTop: true }));
    if (sailMesh) { sailMesh.name = 'cloud-team-sails'; ctx.add(sailMesh); }

    // Court decal: pale-gold tile joints and a cloud-swirl seal per half so the
    // floor reads as shrine paving without lifting its darkness.
    courtDecal(ctx, (g, w, h, ppm) => {
        g.strokeStyle = 'rgba(255,214,150,0.12)';
        g.lineWidth = Math.max(1, ppm * 0.08);
        for (let x = 0; x <= w; x += ppm * 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (let y = 0; y <= h; y += ppm * 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.strokeStyle = 'rgba(255,220,160,0.2)';
        g.lineWidth = ppm * 0.35;
        for (const cy of [h * 0.25, h * 0.75]) {
            const cx = w / 2;
            g.beginPath(); g.arc(cx, cy, 5 * ppm, 0, Math.PI * 2); g.stroke();
            // Three curls: an original cloud-swirl seal.
            for (let k = 0; k < 3; k++) {
                const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
                const px = cx + Math.cos(a) * 2.2 * ppm;
                const py = cy + Math.sin(a) * 2.2 * ppm;
                g.beginPath();
                g.arc(px, py, 1.6 * ppm, a + Math.PI * 0.3, a + Math.PI * 1.7);
                g.stroke();
            }
        }
    }, { opacity: 1 });
}
