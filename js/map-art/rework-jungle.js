// map-art/rework-jungle.js — Jungle: a ruined river shrine in the rainforest.
//
// The river runs along the midline: it drops off the Falls cliff (west),
// crosses the court as a shallow ford with two deep pools on the wings (the
// existing water slow-zones) and disappears under the roots of the Great
// Tree (east), whose canopy towers over the court and carries rope platforms.
// Palette: weathered grey-ochre stone, moss, bark, turquoise water, teal
// glyph glow in the court cover; team floors stay red/blue so nothing in court is green-on-green.
//
// In-court cover (colliders + instanced parts) is GAMEPLAY_LAYOUTS.jungle and
// the jungle cases of _buildLandmarkProp in js/arena.js; this file is the
// scenery outside the court (map-art chunk; kit passed in like map packs).

const STONE = 0xc4b998;
const STONE_DARK = 0xa39a7c;
const STONE_LIGHT = 0xdcd2b0;
const BARK = 0x5a4026;
const WOOD = 0x6b4a2e;
const VINE = 0x3f7a2c;


// --- Scenery outside the court ------------------------------------------------
export function buildJungleArt(ctx, kit) {
    const { THREE, GeoBatch, animate, canvasTexture, courtDecal } = kit;
    const { halfW, halfL, rng, tier } = ctx;
    const low = tier === 'low';
    const s = new GeoBatch({ colors: true });
    const leaf = [0x2f6e2f, 0x3d8a3a, 0x24602c, 0x4f9a3e, 0x356f2a];
    const pick = list => list[Math.floor(rng() * list.length)];

    // Cylinder from a to b (branches, poles, ropes).
    const beam = (a, b, r0, r1, color, seg = 7) => {
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const len = Math.hypot(dx, dy, dz);
        const geo = new THREE.CylinderGeometry(r1, r0, len, seg);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
        const e = new THREE.Euler().setFromQuaternion(q);
        s.add(geo, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, { rx: e.x, ry: e.y, rz: e.z, color });
    };
    const blob = (x, y, z, r, color, sy = 0.55) => s.add(new THREE.IcosahedronGeometry(1, 1), x, y, z, { sx: r, sy: r * sy, sz: r, ry: rng() * 6, color });

    // --- Great Tree (east, on the river line) ---------------------------------
    const TX = halfW + 32;
    s.add(new THREE.CylinderGeometry(5.5, 8.5, 46, 12), TX, 23, 0, { color: BARK });
    for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + 0.2;
        s.add(new THREE.BoxGeometry(11, 10, 1.5), TX + Math.cos(a) * 8.5, 3.2, Math.sin(a) * 8.5, { ry: -a, rz: -0.42, color: k % 2 ? BARK : 0x4c3620 });
    }
    // Strangler roots spiralling up the trunk.
    for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        beam([TX + Math.cos(a) * 8, 0, Math.sin(a) * 8], [TX + Math.cos(a + 1.1) * 5.6, 30, Math.sin(a + 1.1) * 5.6], 0.9, 0.5, 0x6a5034);
    }
    const crown = [];
    const branches = 7;
    for (let k = 0; k < branches; k++) {
        const a = (k / branches) * Math.PI * 2 + Math.PI;
        const reach = 20 + (k % 3) * 4;
        const end = [TX + Math.cos(a) * reach, 44 + (k % 2) * 6, Math.sin(a) * reach * 1.15];
        beam([TX + Math.cos(a) * 3, 36, Math.sin(a) * 3], end, 2.2, 1.1, BARK);
        crown.push(end);
    }
    crown.push([TX, 54, 0]);
    for (const [x, y, z] of crown) {
        blob(x, y + 2, z, 11 + rng() * 3, pick(leaf));
        blob(x + 5, y + 4, z + 4, 7 + rng() * 2, pick(leaf));
        blob(x - 4, y + 1, z - 5, 7 + rng() * 2, pick(leaf));
    }
    // Vines hanging from the canopy (outside the court: x stays past the stands).
    for (let k = 0; k < (low ? 10 : 22); k++) {
        const x = TX - 18 + rng() * 34;
        const z = (rng() - 0.5) * 50;
        const len = 10 + rng() * 14;
        s.add(new THREE.BoxGeometry(0.22, len, 0.22), Math.max(x, halfW + 16), 44 - len / 2, z, { color: VINE });
    }
    // Rope platforms: a deck ring round the trunk and two lookouts on stilts,
    // joined by sagging plank bridges.
    const deckY = 16;
    s.add(new THREE.CylinderGeometry(11, 11, 0.6, 20), TX, deckY, 0, { color: WOOD });
    for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        s.add(new THREE.BoxGeometry(0.22, 1.4, 0.22), TX + Math.cos(a) * 10.7, deckY + 1, Math.sin(a) * 10.7, { color: BARK });
    }
    const lookouts = [[halfW + 15, -26], [halfW + 15, 26]];
    for (const [lx, lz] of lookouts) {
        const ly = 12;
        for (const ox of [-2, 2]) for (const oz of [-2, 2]) beam([lx + ox, 0, lz + oz], [lx + ox * 0.8, ly + 4, lz + oz * 0.8], 0.3, 0.25, BARK, 5);
        s.add(new THREE.BoxGeometry(5.4, 0.5, 5.4), lx, ly, lz, { color: WOOD });
        s.add(new THREE.ConeGeometry(4.6, 3, 4), lx, ly + 5.6, lz, { ry: Math.PI / 4, color: 0xb59a55 });
        // Plank bridge from the lookout to the tree deck.
        const from = [lx + 2.7, ly + 0.2, lz - Math.sign(lz) * 2.7];
        const to = [TX - Math.cos(Math.sign(lz) * 0.9) * 10.5, deckY + 0.2, Math.sign(lz) * 7];
        const n = 16;
        const dir = Math.atan2(to[2] - from[2], to[0] - from[0]);
        for (let i = 0; i <= n; i++) {
            const t = i / n;
            const x = from[0] + (to[0] - from[0]) * t;
            const z = from[2] + (to[2] - from[2]) * t;
            const y = from[1] + (to[1] - from[1]) * t - Math.sin(Math.PI * t) * 2.2;
            s.add(new THREE.BoxGeometry(0.6, 0.12, 2.2), x, y, z, { ry: -dir, color: i % 2 ? WOOD : 0x7d5a38 });
        }
        for (const side of [-1, 1]) {
            const ox = -Math.sin(dir) * side * 1.1;
            const oz = Math.cos(dir) * side * 1.1;
            for (let i = 0; i < n; i++) {
                const p = t => [from[0] + (to[0] - from[0]) * t + ox, from[1] + (to[1] - from[1]) * t - Math.sin(Math.PI * t) * 2.2 + 1.1, from[2] + (to[2] - from[2]) * t + oz];
                beam(p(i / n), p((i + 1) / n), 0.05, 0.05, 0xc8b48a, 4);
            }
        }
    }

    // --- Falls cliff (west, on the river line) --------------------------------
    const FX = -(halfW + 34);
    const cliffFace = FX + 8; // court-facing face of the cliff
    for (const sz of [-1, 1]) {
        // Two massifs either side of the notch the water pours through.
        s.add(new THREE.BoxGeometry(18, 36, 30), FX - 1, 18, sz * 21, { color: STONE_DARK });
        s.add(new THREE.BoxGeometry(14, 6, 26), FX + 2, 37, sz * 20, { color: STONE });
        for (let k = 0; k < 6; k++) {
            s.add(new THREE.DodecahedronGeometry(4 + rng() * 4, 0), cliffFace - 1 + rng() * 2, 4 + k * 5.5, sz * (10 + rng() * 22),
                { color: k % 2 ? STONE : STONE_DARK, ry: rng() * 6 });
        }
        for (let k = 0; k < 5; k++) blob(FX - 6 + rng() * 14, 40.5, sz * (8 + rng() * 22), 5 + rng() * 3, pick(leaf), 0.45);
    }
    s.add(new THREE.BoxGeometry(18, 30, 12), FX - 3, 15, 0, { color: STONE_DARK }); // notch back wall
    s.add(new THREE.BoxGeometry(6, 1.2, 12), FX + 4, 30.6, 0, { color: STONE_LIGHT }); // lip
    // Boulders round the plunge pool and along the river banks.
    for (let k = 0; k < (low ? 12 : 26); k++) {
        const side = k % 2 ? 1 : -1;
        const onWest = k % 4 < 2;
        const x = onWest ? -(halfW + 3 + rng() * (-cliffFace - halfW - 3)) : halfW + 3 + rng() * 14;
        s.add(new THREE.DodecahedronGeometry(0.7 + rng() * 1.1, 0), x, 0.3, side * (3.6 + rng() * 1.6), { color: pick([STONE, STONE_DARK, 0x6e7a5a]), ry: rng() * 6 });
    }
    // Jungle trees round the court (all tiers): trunks + canopies.
    const trees = [];
    const addTree = (x, z) => trees.push({ x, z, s: 0.9 + rng() * 0.6, ry: rng() * 6 });
    for (let i = 0; i < (low ? 16 : 30); i++) {
        const sz = i % 2 ? 1 : -1;
        addTree((rng() - 0.5) * (halfW * 2 + 40), sz * (halfL + 18 + rng() * 26));
    }
    for (let i = 0; i < (low ? 8 : 16); i++) {
        const sx = i % 2 ? 1 : -1;
        const z = (rng() < 0.5 ? -1 : 1) * (14 + rng() * (halfL + 10));
        addTree(sx * (halfW + 14 + rng() * 22), z);
    }
    for (const t of trees) {
        s.add(new THREE.CylinderGeometry(0.6, 1.0, 16, 7), t.x, 8 * t.s, t.z, { sx: t.s, sy: t.s, sz: t.s, ry: t.ry, color: BARK });
        blob(t.x, 16 * t.s + 1, t.z, 6 * t.s, pick(leaf), 0.57);
        blob(t.x + 2.5 * t.s, 14 * t.s, t.z + 1.5, 4 * t.s, pick(leaf), 0.6);
    }
    // Spray at the foot of the falls (static, part of the batch).
    for (let k = 0; k < 12; k++) s.add(new THREE.IcosahedronGeometry(1, 0), cliffFace + 1 + rng() * 5, 0.5, (rng() - 0.5) * 10, { sx: 1.2 + rng(), sy: 0.8, sz: 1.2 + rng(), color: 0xeaf8ff });

    // River from the falls pool to the tree roots (flat water colour, part of
    // the batch: one draw call less than a separate animated surface).
    const riverHalf = 2.8;
    const westLen = -(cliffFace) - halfW;
    const WATER = 0x3fa7b8;
    s.add(new THREE.PlaneGeometry(westLen + 2, riverHalf * 2), -(halfW + westLen / 2) + 1, 0.06, 0, { rx: -Math.PI / 2, color: WATER });
    s.add(new THREE.PlaneGeometry(TX - 8 - halfW + 2, riverHalf * 2), (halfW + TX - 8) / 2 - 1, 0.06, 0, { rx: -Math.PI / 2, color: WATER });
    s.add(new THREE.CircleGeometry(11, 24), cliffFace + 6, 0.06, 0, { rx: -Math.PI / 2, color: WATER });

    const scenery = s.build(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
    if (scenery) { scenery.receiveShadow = true; ctx.add(scenery); }

    // --- Waterfall --------------------------------------------------------------
    const fallTex = canvasTexture(ctx, 128, 64, (g, w, h) => {
        g.fillStyle = '#bfe9f2';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
            g.fillStyle = `rgba(255,255,255,${0.35 + rng() * 0.5})`;
            g.fillRect(rng() * w, rng() * h, 10 + rng() * 40, 1 + rng() * 2);
        }
    }, { repeatX: 3, repeatY: 2 });
    // Plane's u runs down the drop so the 'scroll' mode makes the water fall.
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(30, 9),
        animate(new THREE.MeshBasicMaterial({ color: 0xffffff, map: fallTex, transparent: true, opacity: 0.92 }), ctx, { mode: 'scroll', speed: -0.6 }));
    fall.position.set(cliffFace - 1.6, 15.5, 0); // just in front of the notch wall (x = cliffFace - 2)
    fall.rotation.set(0, Math.PI / 2, -Math.PI / 2);
    ctx.add(fall);
    // --- Court: the shallow ford across the midline, deep pools on the wings
    // (the water slow-zones), faint shrine paving joints and moss on the edges.
    const pools = (ctx.arena.hazardZones || []).filter(zone => zone.kind === 'water');
    const decal = courtDecal(ctx, (g, w, h, ppm) => {
        const X = x => (x + halfW) * ppm;
        const Z = z => (z + halfL) * ppm;
        g.strokeStyle = 'rgba(30,20,10,0.10)';
        g.lineWidth = 0.08 * ppm;
        for (let z = -halfL; z <= halfL; z += 4) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(w, Z(z)); g.stroke(); }
        for (let x = -halfW; x <= halfW; x += 6) {
            for (let z = -halfL; z < halfL; z += 4) {
                const ox = ((z / 4) % 2 ? 3 : 0);
                g.beginPath(); g.moveTo(X(x + ox), Z(z)); g.lineTo(X(x + ox), Z(z + 4)); g.stroke();
            }
        }
        // Moss creeping in from the sidelines.
        for (let i = 0; i < 220; i++) {
            const side = i % 2 ? 1 : -1;
            const x = side * (halfW - rng() * rng() * 6);
            g.fillStyle = `rgba(${70 + rng() * 30},${120 + rng() * 40},${50 + rng() * 20},${0.25 + rng() * 0.3})`;
            g.beginPath();
            g.ellipse(X(x), Z((rng() - 0.5) * halfL * 2), (0.4 + rng()) * ppm, (0.6 + rng() * 1.4) * ppm, rng() * 3, 0, Math.PI * 2);
            g.fill();
        }
        // River band with pale stone banks (bank colour keeps it apart from
        // the blue team floor).
        g.fillStyle = 'rgba(214,206,176,0.95)';
        g.fillRect(0, Z(-riverHalf - 0.6), w, (riverHalf + 0.6) * 2 * ppm);
        for (const pool of pools) {
            g.beginPath(); g.arc(X(pool.x), Z(pool.z), (pool.radius + 0.6) * ppm, 0, Math.PI * 2); g.fill();
        }
        const river = g.createLinearGradient(0, Z(-riverHalf), 0, Z(riverHalf));
        river.addColorStop(0, 'rgba(70,175,180,0.95)');
        river.addColorStop(0.5, 'rgba(40,140,165,0.95)');
        river.addColorStop(1, 'rgba(70,175,180,0.95)');
        g.fillStyle = river;
        g.fillRect(0, Z(-riverHalf), w, riverHalf * 2 * ppm);
        for (const pool of pools) {
            g.fillStyle = 'rgba(28,110,140,0.96)';
            g.beginPath(); g.arc(X(pool.x), Z(pool.z), pool.radius * ppm, 0, Math.PI * 2); g.fill();
        }
        g.strokeStyle = 'rgba(235,250,255,0.45)';
        g.lineWidth = 0.07 * ppm;
        for (let i = 0; i < 70; i++) {
            const x = (rng() - 0.5) * halfW * 2;
            const z = (rng() - 0.5) * riverHalf * 1.6;
            g.beginPath(); g.moveTo(X(x), Z(z)); g.quadraticCurveTo(X(x + 0.8), Z(z - 0.25), X(x + 1.8), Z(z)); g.stroke();
        }
        // Bank stones.
        for (let i = 0; i < 160; i++) {
            const side = i % 2 ? 1 : -1;
            const v = 150 + Math.floor(rng() * 50);
            g.fillStyle = `rgb(${v},${v - 6},${v - 26})`;
            g.beginPath();
            g.arc(X((rng() - 0.5) * halfW * 2), Z(side * (riverHalf + 0.25 + rng() * 0.3)), (0.18 + rng() * 0.25) * ppm, 0, Math.PI * 2);
            g.fill();
        }
    });
    // The decal paints the deep pools; the generic hazard discs on top would
    // only cost two extra transparent passes each.
    if (decal) for (const pool of pools) if (pool.mesh) pool.mesh.visible = false;
}
