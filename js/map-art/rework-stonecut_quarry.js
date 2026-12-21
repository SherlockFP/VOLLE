// map-art/rework-stonecut_quarry.js — Stonecut Quarry: an open-pit limestone
// quarry on a warm afternoon. The court is the pit floor; carved benches step
// up behind every line, a timber guyed derrick on each flank swings a cut
// block over the sideline (the landmark, visible from both spawns), cut-block
// stacks, ore-cart rails and floodlight poles fill the benches, and team
// bunting marks each end. Palette: cream limestone, warm grey granite, oiled
// timber, safety yellow; nothing green, so red and blue read on every surface.
// Cover skins dress the layout colliders (QUARRY_BLOCKS in js/arena.js).
import { THREE, GeoBatch, canvasTexture, addBunting, signAtlas, paintSign, courtDecal } from './kit.js';
import { QUARRY_BLOCKS } from '../arena.js';
import { TEAM_COLORS } from '../team-colors.js';

const LIME = 0xe2d6bc;
const LIME_DARK = 0xc4b494;
const GRANITE = 0x9a948a;
const TIMBER = 0xb07a48;
const TIMBER_DARK = 0x86582f;
const STEEL = 0x4a4f56;
const YELLOW = 0xf2b632;

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// Stone face: limestone grain, horizontal strata and the vertical half-pipes
// that drill-and-split quarrying leaves. White-ish, tinted by vertex colour.
function stoneTexture(ctx) {
    const texture = canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#efe9de';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 2200; i++) {
            const v = 200 + Math.floor(ctx.rng() * 55);
            g.fillStyle = `rgba(${v},${v - 6},${v - 16},0.55)`;
            g.fillRect(ctx.rng() * w, ctx.rng() * h, 1 + ctx.rng() * 2, 1 + ctx.rng() * 2);
        }
        for (let y = 20; y < h; y += 36 + Math.floor(ctx.rng() * 20)) {
            g.fillStyle = 'rgba(120,104,84,0.22)';
            g.fillRect(0, y, w, 2 + ctx.rng() * 3);
        }
        for (let x = 10; x < w; x += 32) {
            g.fillStyle = 'rgba(90,80,66,0.18)';
            g.fillRect(x, 0, 3, h);
            g.fillStyle = 'rgba(255,255,255,0.18)';
            g.fillRect(x + 3, 0, 2, h);
        }
    });
    if (texture) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
}

// Faces tile the texture every ~4 m.
const tile = (w, h) => ({ uvScale: [Math.max(1, w / 4), Math.max(1, h / 4)] });

export function buildStonecutQuarryArt(ctx) {
    const { halfW, halfL, rng } = ctx;
    const stoneMap = stoneTexture(ctx);
    const lit = () => new THREE.MeshLambertMaterial({ color: 0xffffff, map: stoneMap });
    const s = new GeoBatch({ colors: true });      // benches, derricks, stacks
    const glow = new GeoBatch({ colors: true });   // floodlight heads

    // --- Pit floor apron (under the court and out to the first bench) ----------
    const apronX = halfW + 30;
    const apronZ = halfL + 13;
    const gravel = canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#d6c9ad';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 3000; i++) {
            const v = 170 + Math.floor(rng() * 70);
            g.fillStyle = `rgba(${v},${v - 10},${v - 28},0.6)`;
            g.fillRect(rng() * w, rng() * h, 1 + rng() * 2.5, 1 + rng() * 2.5);
        }
        g.strokeStyle = 'rgba(120,100,76,0.25)';
        g.lineWidth = 6;
        g.setLineDash([10, 6]);
        g.beginPath(); g.moveTo(30, 0); g.bezierCurveTo(70, 100, 10, 170, 50, 256); g.stroke();
        g.beginPath(); g.moveTo(48, 0); g.bezierCurveTo(88, 100, 28, 170, 68, 256); g.stroke();
    }, { repeatX: apronX / 10, repeatY: apronZ / 10 });
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(apronX * 2, apronZ * 2),
        new THREE.MeshLambertMaterial({ color: 0xffffff, map: gravel }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.04;
    apron.receiveShadow = true;
    ctx.add(apron);

    // Sawn paving: staggered 6 x 4 m slab joints, faint so team colours and
    // court lines stay dominant; a little scree drifts in along the edges.
    courtDecal(ctx, (g, w, h, ppm) => {
        g.strokeStyle = 'rgba(40,26,16,0.2)';
        g.lineWidth = Math.max(1, 0.09 * ppm);
        const row = 4 * ppm;
        const slab = 6 * ppm;
        for (let r = 0, y = 0; y <= h; r++, y += row) {
            g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
            for (let x = (r % 2) * slab / 2; x <= w; x += slab) {
                g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.min(h, y + row)); g.stroke();
            }
        }
        for (let i = 0; i < 260; i++) {
            const edge = rng() < 0.5;
            const x = edge ? (rng() < 0.5 ? rng() * 0.05 : 1 - rng() * 0.05) * w : rng() * w;
            const y = edge ? rng() * h : (rng() < 0.5 ? rng() * 0.04 : 1 - rng() * 0.04) * h;
            g.fillStyle = `rgba(226,214,188,${0.35 + rng() * 0.4})`;
            g.fillRect(x, y, (0.1 + rng() * 0.3) * ppm, (0.1 + rng() * 0.25) * ppm);
        }
    });

    // --- Carved benches: three steps up behind each back line and each flank ---
    // Back and flank tops sit at different heights so overlapping corners never
    // share a coplanar face.
    const benchTone = [LIME, LIME_DARK, 0xd4c6a6];
    const backTop = [4.5, 9, 13.5];
    const flankTop = [5, 9.5, 14];
    const reachX = halfW + 36;
    for (let k = 0; k < 3; k++) {
        for (const sz of [-1, 1]) {
            const z = sz * (halfL + 9 + 7 * k);
            s.add(box(reachX * 2, backTop[k], 7), 0, backTop[k] / 2, z, { color: benchTone[k], ...tile(reachX * 2, backTop[k]) });
            // Dark drill-scar band along the face foot.
            s.add(box(reachX * 2, 0.5, 0.1), 0, 0.25, z - sz * 3.52, { color: GRANITE });
        }
        for (const sx of [-1, 1]) {
            const x = sx * (halfW + 17.5 + 7 * k);
            s.add(box(7, flankTop[k], (halfL + 30) * 2), x, flankTop[k] / 2, 0, { color: benchTone[(k + 1) % 3], ...tile((halfL + 30) * 2, flankTop[k]) });
        }
    }

    // --- Cut-block stacks and ore-cart rails on the first back bench -----------
    for (const sz of [-1, 1]) {
        const zb = sz * (halfL + 9);
        for (let x = -halfW + 4; x <= halfW - 4; x += 9) {
            if (Math.abs(x) < 12) continue;   // sign sits behind the centre
            const layers = 1 + Math.floor(rng() * 3);
            for (let l = 0; l < layers; l++) {
                const w = 2.6 - l * 0.3;
                s.add(box(w, 1.3, 1.8), x + (rng() - 0.5) * 0.4, backTop[0] + 0.65 + l * 1.3, zb + sz * 1.6,
                    { color: [LIME, 0xd8cbb0, GRANITE][Math.floor(rng() * 3)], ...tile(w, 1.3) });
            }
        }
        for (const off of [-0.55, 0.55]) s.add(box(reachX * 2, 0.12, 0.12), 0, backTop[0] + 0.06, zb - sz * 1.6 + off, { color: STEEL });
        for (const cx of [-30, 26]) {
            s.add(box(2.4, 1.1, 1.4), cx, backTop[0] + 0.85, zb - sz * 1.6, { color: 0x6a5a4a });
            s.add(box(2.2, 0.3, 1.2), cx, backTop[0] + 1.5, zb - sz * 1.6, { color: GRANITE });
        }
        // Team bunting along the first bench lip: red end at -z, blue at +z.
        const team = sz < 0 ? TEAM_COLORS.red : TEAM_COLORS.blue;
        addBunting(s, [-halfW, backTop[0] + 3.2, zb - sz * 3.4], [halfW, backTop[0] + 3.2, zb - sz * 3.4],
            { count: 30, sag: 1.4, size: 1.3, colors: [team, 0xf4ecd8] });
        for (const x of [-halfW, 0, halfW]) s.add(box(0.25, 3.4, 0.25), x, backTop[0] + 1.7, zb - sz * 3.4, { color: TIMBER_DARK });
    }

    // --- Floodlight poles at the pit corners --------------------------------------
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const x = sx * (halfW + 6);
            const z = sz * (halfL + 4);
            s.add(box(0.5, 16, 0.5), x, 8, z, { color: TIMBER });
            s.add(box(3.2, 0.3, 0.6), x, 15.6, z, { color: STEEL });
            for (const u of [-1, 1]) glow.add(box(1.1, 0.7, 0.2), x + u * 0.9, 15.1, z - sz * 0.35, { color: 0xfff2cc });
        }
    }

    // --- Landmark: a guyed timber derrick on each flank, block on the hook -------
    const cables = [];
    for (const sx of [-1, 1]) {
        const bx = sx * (halfW + 24.5);
        const by = flankTop[1];
        const mastH = 24;
        // Lattice mast: four posts, ties every 3 m, X-braces on two faces.
        for (const px of [-0.8, 0.8]) for (const pz of [-0.8, 0.8]) s.add(box(0.32, mastH, 0.32), bx + px, by + mastH / 2, pz, { color: TIMBER });
        for (let y = 3; y < mastH; y += 3) {
            for (const pz of [-0.8, 0.8]) s.add(box(1.9, 0.2, 0.2), bx, by + y, pz, { color: TIMBER_DARK });
            for (const px of [-0.8, 0.8]) s.add(box(0.2, 0.2, 1.9), bx + px, by + y, 0, { color: TIMBER_DARK });
            for (const pz of [-0.8, 0.8]) s.add(box(0.14, 3.4, 0.14), bx, by + y - 1.5, pz, { rz: (y % 6 ? 1 : -1) * 0.49, color: TIMBER_DARK });
        }
        s.add(box(2.6, 0.5, 2.6), bx, by + mastH + 0.25, 0, { color: STEEL });
        s.add(box(4, 1.2, 4), bx, by + 0.6, 0, { color: GRANITE, ...tile(4, 1.2) });
        // Boom: pivots at the mast foot and leans out over the stands.
        const angle = 0.62;
        const len = 28;
        const pivotY = by + 2;
        const tipX = bx - sx * Math.cos(angle) * len;
        const tipY = pivotY + Math.sin(angle) * len;
        for (const pz of [-0.45, 0.45]) {
            s.add(box(len, 0.36, 0.36), (bx + tipX) / 2, (pivotY + tipY) / 2, pz, { rz: -sx * angle, color: YELLOW });
        }
        for (let t = 0.1; t < 1; t += 0.12) {
            s.add(box(0.16, 0.16, 1.1), bx + (tipX - bx) * t, pivotY + (tipY - pivotY) * t, 0, { color: TIMBER_DARK });
        }
        s.add(box(1.2, 1.2, 1.4), tipX, tipY, 0, { color: STEEL });
        // Cab and winch at the mast foot.
        s.add(box(3.4, 2.6, 2.8), bx + sx * 3, by + 1.3, 3, { color: YELLOW });
        s.add(box(3.5, 0.3, 2.9), bx + sx * 3, by + 2.75, 3, { color: STEEL });
        s.add(box(0.1, 1, 1.8), bx + sx * 1.25, by + 1.7, 3, { color: 0x30363c });
        // Cut block on the hook.
        const blockY = tipY - 9;
        s.add(box(3.2, 2, 2), tipX, blockY, 0, { color: LIME, ...tile(3.2, 2) });
        s.add(box(0.2, 0.2, 2.4), tipX - 1, blockY + 1.1, 0, { color: STEEL });
        s.add(box(0.2, 0.2, 2.4), tipX + 1, blockY + 1.1, 0, { color: STEEL });
        cables.push([tipX, tipY, 0, tipX - 1, blockY + 1.1, 0], [tipX, tipY, 0, tipX + 1, blockY + 1.1, 0]);
        // Hoist line runs boom tip -> mast head; guy lines fan out to the rim.
        const headY = by + mastH + 0.5;
        cables.push([tipX, tipY, 0, bx, headY, 0]);
        for (const gz of [-1, 1]) {
            cables.push([bx, headY, 0, bx + sx * 12, flankTop[2], gz * 26]);
            cables.push([bx, headY, 0, bx - sx * 6, flankTop[0], gz * 30]);
        }
    }
    const cableGeo = new THREE.BufferGeometry();
    cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(cables.flat(), 3));
    ctx.add(new THREE.LineSegments(cableGeo, new THREE.LineBasicMaterial({ color: 0x2a2622 })));

    // --- Quarry sign on the second back bench, both ends --------------------------
    const signs = signAtlas(ctx, 1, 1, 512, 128, (g, i, x, y, w, h) => {
        paintSign(g, x, y, w, h, 'STONECUT QUARRY', { bg: '#2b241c', fg: '#f2e2c0', border: '#f2b632', sub: 'TAŞKESEN OCAĞI', subColor: '#f2b632' });
    });
    if (signs.texture) {
        const plate = new GeoBatch();
        for (const sz of [-1, 1]) {
            plate.add(new THREE.PlaneGeometry(16, 4), 0, backTop[0] + 2.2, sz * (halfL + 9 + 7 - 3.56), { ry: sz < 0 ? 0 : Math.PI, ...signs.uv(0) });
        }
        const plateMesh = plate.build(new THREE.MeshBasicMaterial({ map: signs.texture, toneMapped: false }));
        if (plateMesh) ctx.add(plateMesh);
    }

    // --- Cover skins over the layout colliders --------------------------------------
    if (ctx.arena.propsEnabled !== false) {
        const cover = new GeoBatch({ colors: true });
        for (const b of QUARRY_BLOCKS) skinBlock(cover, b, rng);
        const coverMesh = cover.build(lit());
        if (coverMesh) ctx.decor(coverMesh, 'stone, timber and cart skins drawn over the layout box colliders');
    }

    const stoneMesh = s.build(lit());
    if (stoneMesh) ctx.add(stoneMesh);
    const glowMesh = glow.build(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    if (glowMesh) ctx.add(glowMesh);
}

// Every skin encloses its collider box (plus 3 cm, so the arena's crate inside
// never shows) and stays at or under the collider top.
function skinBlock(b, block, rng) {
    const { x, z, halfWidth: hw, halfDepth: hd, height: h, skin } = block;
    const w = hw * 2 + 0.06;
    const d = hd * 2 + 0.06;
    const alongX = hw >= hd;
    if (skin === 'crib') {
        // Timber crib: a gravel core behind interlocking log courses.
        b.add(box(w - 0.04, h - 0.08, d - 0.04), x, (h - 0.08) / 2, z, { color: 0x8c8474, ...tile(w, h) }); // under the cap: no coplanar top
        const course = h / 10;
        for (let i = 0; i < 10; i++) {
            const y = course * (i + 0.5);
            const tone = i % 3 === 0 ? TIMBER_DARK : TIMBER;
            if (i % 2 === 0) for (const sx of [-1, 1]) b.add(box(0.36, course * 0.92, d), x + sx * (w / 2 - 0.18), y, z, { color: tone });
            else for (const sz of [-1, 1]) b.add(box(w, course * 0.92, 0.36), x, y, z + sz * (d / 2 - 0.18), { color: tone });
        }
        b.add(box(w, 0.08, d), x, h - 0.04, z, { color: TIMBER_DARK });
        return;
    }
    if (skin === 'cart') {
        // Ore cart on a short rail spur: steel tub, wheels, a heap of spoil.
        const len = alongX ? w : d;
        for (const off of [-0.45, 0.45]) {
            b.add(box(alongX ? len + 2 : 0.1, 0.1, alongX ? 0.1 : len + 2), x + (alongX ? 0 : off * hw * 2), 0.05, z + (alongX ? off * hd * 2 : 0), { color: STEEL });
        }
        b.add(box(w, h - 0.3, d), x, (h - 0.3) / 2, z, { color: 0x8a5a3a });
        b.add(box(w + 0.04, 0.16, d + 0.04), x, h - 0.39, z, { color: STEEL }); // rim top 1 cm under the tub top
        b.add(box(w + 0.04, 0.16, d + 0.04), x, 0.3, z, { color: STEEL });
        for (let k = 0; k < 6; k++) {
            const u = (rng() - 0.5) * (alongX ? w : d) * 0.6;
            const v = (rng() - 0.5) * (alongX ? d : w) * 0.5;
            const r = 0.35 + rng() * 0.15;
            b.add(new THREE.DodecahedronGeometry(r, 0), x + (alongX ? u : v), h - r, z + (alongX ? v : u),
                { color: [GRANITE, LIME_DARK, 0xb0a48e][k % 3] });
        }
        return;
    }
    // Dressed stone: ashlar courses, steps and the terrace. Joint grooves
    // stand 2 cm proud of the face (no coplanar faces).
    const tone = skin === 'terrace' ? LIME_DARK : skin === 'step' ? 0xd2c4a4 : LIME;
    b.add(box(w, h, d), x, h / 2, z, { color: tone, ...tile(Math.max(w, d), h) });
    const courses = Math.max(1, Math.round(h / 1.15));
    for (let c = 1; c < courses; c++) b.add(box(w + 0.04, 0.07, d + 0.04), x, (h * c) / courses, z, { color: GRANITE });
    const along = alongX ? w : d;
    const joints = Math.max(1, Math.round(along / 2.2));
    for (let j = 1; j < joints; j++) {
        const u = -along / 2 + (along * j) / joints + (rng() - 0.5) * 0.4;
        b.add(box(alongX ? 0.07 : w + 0.04, h - 0.02, alongX ? d + 0.04 : 0.07), x + (alongX ? u : 0), h / 2, z + (alongX ? 0 : u), { color: GRANITE });
    }
    // Safety-yellow nose on the net-facing edge of every walkable top.
    if (skin === 'terrace' || skin === 'step') {
        b.add(box(w + 0.04, 0.08, 0.3), x, h - 0.03, z - Math.sign(z) * (d / 2 - 0.13), { color: YELLOW }); // 1 cm proud of the top
    }
}
