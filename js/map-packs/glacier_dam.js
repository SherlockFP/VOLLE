// Glacier Dam — a fight on the crest road of a huge concrete dam in an icy
// gorge. Lake side (-x): open water by the intake tower, frozen reservoir
// beyond, frost and two ice slides on the flank. Valley side (+x): spillway
// piers, a 60 m drop into a misty stilling basin, a crosswind blowing up the
// face and a spillway surge strip (amber siren plate first). Centre: sliding
// spillway gates open and shut the cover line in front of each team, under
// the gate gantry crane that spans the court (the landmark both spawns face).
// Red end: tunnel portal A, blue end: tunnel portal B.
import { mirrorXZ, pairZ } from './pack-kit.js';

const HALF_W = 75;
const HALF_L = 90;
const SPAWN_Z = 66;
const CONCRETE = 0xb9c0c6;
const STEEL = 0x3f5a72;

export default Object.freeze({
    id: 'glacier_dam',
    name: Object.freeze({ en: 'Glacier Dam', tr: 'Buzul Barajı' }),
    map: Object.freeze({
        courtWidth: HALF_W * 2, courtLength: HALF_L * 2, wallHeight: 14, ceilingHeight: 0,
        floorRed: 0xc04a4a, floorBlue: 0x3a7ac0, wallColor: 0xd6dde4,
        skyTop: 0x5d8fc8, skyBottom: 0xe8eef5, fogColor: 0xd9e3ec,
        floorMaterial: Object.freeze({ roughness: 0.62, metalness: 0.06, emissiveIntensity: 0.05 }),
        openAir: true, size: 'xxl', weather: 'snow',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['spillway-gates', 'snow-ploughs', 'ice-slides', 'valley-crosswind', 'spillway-surge', 'launch-pads']),
            fallDeathY: -12,
            playerSpawnZ: SPAWN_Z
        })
    }),
    // One quadrant described, the rest mirrored. Lanes: centre road (open,
    // launch pad), gate line at z = +-22, lake flank (frost, berms, ice slide),
    // valley flank (piers, wind, surge strip). Height: parkour per quadrant,
    // pier/bunker tops, the riding tops of the gates, the launch pads.
    layout: () => ({
        idea: 'dam-crest',
        blocks: [
            ...mirrorXZ(8, 9, { halfWidth: 2.2, halfDepth: 1.5, height: 2.7, style: 'bunker' }),        // gate piers by the net
            ...mirrorXZ(22, 4, { halfWidth: 1.3, halfDepth: 1.3, height: 1.25, style: 'field-crate' }),  // net-side crates
            ...mirrorXZ(28, 15, { halfWidth: 3, halfDepth: 1.8, height: 2.7, style: 'bunker' }),        // mid-flank blocks
            ...mirrorXZ(12, 38, { halfWidth: 3, halfDepth: 0.55, height: 1.1, style: 'jersey' }),        // low line behind the gates
            ...mirrorXZ(22, 48, { halfWidth: 2.8, halfDepth: 1.6, height: 2.7, style: 'bunker' }),      // back-mid blocks
            ...mirrorXZ(30, 58, { halfWidth: 3, halfDepth: 0.55, height: 1.1, style: 'jersey' }),        // spawn-front barriers
            ...mirrorXZ(34, 76, { halfWidth: 3, halfDepth: 0.55, height: 1.1, style: 'jersey' }),        // back road barriers
            ...mirrorXZ(56, 82, { halfWidth: 1.2, halfDepth: 1.2, height: 1.3, style: 'pallet' }),       // sandbag pallets
            // Flanks: snow drifts, salt crates and spillway piers (kept clear of
            // the ice slides at x = -60 and the surge strip at z = +-50).
            ...mirrorXZ(48, 20, { halfWidth: 3.6, halfDepth: 1.1, height: 1.2, style: 'berm' }),
            ...mirrorXZ(68, 42, { halfWidth: 1.2, halfDepth: 3.6, height: 1.2, style: 'berm' }),
            ...mirrorXZ(42, 62, { halfWidth: 1.4, halfDepth: 1.4, height: 1.25, style: 'field-crate' }),
            ...mirrorXZ(52, 24, { halfWidth: 1.6, halfDepth: 3.4, height: 2.7, style: 'bunker' }),
            ...mirrorXZ(64, 64, { halfWidth: 1.6, halfDepth: 3, height: 2.7, style: 'bunker' })
        ],
        // Signal masts down both touchlines (red/white, lit tip).
        columns: [
            ...mirrorXZ(72, 20, { radius: 0.8, height: 7, style: 'mast' }),
            ...mirrorXZ(72, 72, { radius: 0.8, height: 7, style: 'mast' })
        ]
    }),
    parkour: Object.freeze({ style: 'ice', body: 0x8fb4d0, cap: 0xeef8ff }),
    weather: Object.freeze({ snow: 0.45 }),
    // Flat snowfield beyond a 90 m hole: the art below fills the hole with the
    // dam, lake and gorge, and the far plain reads as the frozen reservoir.
    backdrop: 'far_snow',
    theme: Object.freeze({ '--ui-primary': '#3fb6e8', '--ui-secondary': '#e8eef4', '--ui-bg': '#0c1620', '--ui-accent': '#ffb020' }),
    lighting: Object.freeze({
        sun: [0.62, 0.48, -0.32], sunColor: 0xfff0dc, hemiSky: 0xd8e8ff, hemiGround: 0x8a98ac,
        hemiIntensity: 0.6, ambient: 0xa8b8d0, ambientIntensity: 0.46, fogNear: 110, fogFar: 460
    }),
    sky: Object.freeze({ horizonColor: 0xf2ebe4, sun: true, sunColor: 0xffe2b8, cloudAmount: 0.38 }),
    presentation: Object.freeze({ exposure: 0.97, sun: 1.6, bloomRadius: 0.16, bloomThreshold: 0.86 }),
    dynamics: Object.freeze([
        // Spillway gates: two leaves per team slide shut across the cover line
        // (centre lane stays open) and back into their housings every 16 s.
        ...pairZ({ type: 'movingCover', halfWidth: 3.6, halfDepth: 0.7, height: 2.4, period: 16,
            path: [{ x: -6.6, z: -22 }, { x: -17.5, z: -22 }], color: STEEL, emissive: 0x0a1420 }),
        ...pairZ({ type: 'movingCover', halfWidth: 3.6, halfDepth: 0.7, height: 2.4, period: 16,
            path: [{ x: 6.6, z: -22 }, { x: 17.5, z: -22 }], color: STEEL, emissive: 0x0a1420 }),
        // Snow ploughs shuttle along the flank lanes at z = +-40 (orange, out
        // of phase with the gates): moving cover that is there in every match,
        // with or without the rolled static cover.
        ...pairZ({ type: 'movingCover', halfWidth: 2.5, halfDepth: 1.2, height: 2, period: 11, offset: 3,
            path: [{ x: 26, z: -40 }, { x: 44, z: -40 }], color: 0xe8862a, emissive: 0x2a1204 }),
        ...pairZ({ type: 'movingCover', halfWidth: 2.5, halfDepth: 1.2, height: 2, period: 11, offset: 3,
            path: [{ x: -26, z: -40 }, { x: -44, z: -40 }], color: 0xe8862a, emissive: 0x2a1204 }),
        // Ice slides on the lake flank: frozen spray runs you toward the net.
        // shortcut: speed pads stand in for low-friction ice, the dynamics
        // contract has no per-zone friction (only whole-map `slippery`).
        ...pairZ({ type: 'speedPad', x: -60, z: -40, halfWidth: 3.2, halfDepth: 13, dir: { x: 0, z: 1 },
            boost: 9, duration: 0.45, color: 0xcff2ff }),
        // Valley crosswind up the dam face, along the whole valley flank.
        Object.freeze({ type: 'windZone', x: 60, z: 0, halfWidth: 13, halfDepth: 86, push: { x: -2.4, z: 0 } }),
        // Spillway surge: water sheets across the valley flank strip.
        ...pairZ({ type: 'periodicHazard', look: 'surge', x: 59, z: -50, halfWidth: 14, halfDepth: 2.5, height: 1.4,
            period: 15, start: 6, duration: 2.2, warn: 2.5, damage: 15, knockback: 12, knockDir: { x: -1, z: 0 }, color: 0x8fdcff }),
        // Launch pads on the centre road: lob over the gates or reach a pier.
        ...pairZ({ type: 'jumpPad', x: 0, z: -42, impulse: 13, color: 0x9ff4ff })
    ]),
    art: buildGlacierDamArt,
    drawCallBudget: 120
});

// --- scenery (outside the court; runs in the lazily loaded map-art chunk) ----
function buildGlacierDamArt(ctx, kit) {
    const { THREE, GeoBatch, instanced, animate, canvasTexture, courtDecal, signAtlas, paintSign } = kit;
    const { halfW, halfL, rng } = ctx;
    const live = ctx.animate;
    const crestX = halfW + 23;          // parapet line (stands sit inside it)
    const portalZ = halfL + 38;         // tunnel portals at both road ends
    const lakeY = -1.3;
    const basinY = -58;

    const lit = new GeoBatch({ colors: true });   // concrete, rock, steel
    const glow = new GeoBatch({ colors: true });  // lamps, windows, team light bands
    const water = new GeoBatch({ colors: true });
    const box = (b, w, h, d, x, y, z, color, opts = {}) => b.add(new THREE.BoxGeometry(w, h, d), x, y, z, { color, ...opts });
    // Rock massif: three faceted spires (footprint sx x sz, height sy above
    // y) with snow-loaded tips.
    const rock = (x, y, z, sx, sy, sz, color = 0x66707c, cap = 0xf2f6fa) => {
        for (let k = 0; k < 3; k++) {
            const h = sy * (0.6 + rng() * 0.6) * (k === 0 ? 1.25 : 1);
            const r = Math.min(sx, sz) * (0.55 + rng() * 0.35);
            const px = x + (rng() * 2 - 1) * sx * 0.45;
            const pz = z + (rng() * 2 - 1) * sz * 0.45;
            const ry = rng() * 6;
            lit.add(new THREE.ConeGeometry(r, h, 6, 1), px, y + h / 2 - 6, pz, { ry, sx: sx / Math.min(sx, sz), sz: sz / Math.min(sx, sz) * 0.8, color });
            lit.add(new THREE.ConeGeometry(r * 0.42, h * 0.42, 6, 1), px, y + h * 0.79 - 6 + 0.3, pz, { ry, sx: sx / Math.min(sx, sz) * 1.02, sz: sz / Math.min(sx, sz) * 0.82, color: cap });
        }
    };

    // Crest deck under the stands, the road out to both portals, parapets.
    box(lit, crestX * 2, 2, portalZ * 2 + 8, 0, -1.05, 0, 0x9aa2aa);
    for (const sx of [-1, 1]) {
        box(lit, 1, 1.3, portalZ * 2, sx * crestX, 0.6, 0, CONCRETE);
        box(lit, 1.2, 0.12, portalZ * 2, sx * crestX, 1.3, 0, 0xe8edf2);
        for (let z = -portalZ + 8; z <= portalZ - 8; z += 16) {
            box(lit, 0.22, 7, 0.22, sx * (crestX - 0.4), 3.5, z, 0x48525c);
            box(lit, 1.8, 0.2, 0.4, sx * (crestX - 1.1), 7, z, 0x48525c);
            box(glow, 0.8, 0.14, 0.5, sx * (crestX - 1.8), 6.86, z, 0xffe6b0);
        }
    }

    // Valley side: the downstream face drops to the stilling basin.
    const faceRun = 44;
    const faceAngle = Math.atan2(-basinY, faceRun);
    const faceLen = Math.hypot(faceRun, basinY);
    box(lit, faceLen, 4, portalZ * 2, crestX + faceRun / 2 + 1, basinY / 2 - 1.5, 0, 0xa9b1b8, { rz: -faceAngle });
    for (let z = -portalZ + 12; z < portalZ; z += 16) {   // monolith joints down the face
        box(lit, faceLen, 0.3, 0.5, crestX + faceRun / 2 + 1 + Math.sin(faceAngle) * 2.05, basinY / 2 - 1.5 + Math.cos(faceAngle) * 2.05, z, 0x8a939b, { rz: -faceAngle });
    }
    for (let k = 1; k <= 4; k++) {    // inspection galleries across the face
        const t = k / 5;
        box(lit, 1.6, 0.5, portalZ * 2 - 6, crestX + faceRun * t + 1.8, basinY * t + 0.4, 0, 0x7d868f);
    }
    box(lit, 70, 2, (portalZ + 40) * 2, crestX + faceRun + 35, basinY - 1, 0, 0x6f7a78);   // basin floor
    // Spillway piers + hoist houses along the valley parapet.
    for (let z = -60; z <= 60; z += 15) {
        box(lit, 10, 8, 3.2, crestX + 4, 3, z, CONCRETE);
        box(lit, 7, 3, 4.2, crestX + 4, 8.5, z, 0xdfe5ea);
        box(lit, 7.2, 0.4, 4.4, crestX + 4, 10.2, z, 0x56616c);
        box(glow, 0.1, 0.8, 2.4, crestX + 0.48, 8.6, z, 0xffd27a);
    }
    for (let z = -52.5; z <= 52.5; z += 15) {
        const chute = Math.abs(z) > 20 && Math.abs(z) < 40;
        box(lit, 3, 4.6, 11.6, crestX + 6.5, chute ? 6.6 : 2.4, z, STEEL, { rz: 0.25 });   // radial gate (raised over a chute)
    }

    // Lake side: upstream face into open water, ice shelf beyond, intake tower.
    box(lit, 4, 6, portalZ * 2, -crestX - 2.2, -2.5, 0, 0x8e979f);
    water.add(new THREE.BoxGeometry(halfW + 90 - crestX + 6, 0.2, portalZ * 2 + 40), -(crestX + halfW + 90) / 2, lakeY, 0, { color: 0x2e5f7c });
    box(lit, 24, 1.4, (halfL + 110) * 2, -(halfW + 90) - 4, -0.55, 0, 0xe4edf5);            // frozen reservoir edge
    for (let i = 0; i < 38; i++) {                                                              // drifting floes
        const x = -(crestX + 10 + rng() * (halfW + 90 - crestX - 16));
        const z = (rng() * 2 - 1) * (portalZ + 10);
        const r = 1.5 + rng() * 4.5;
        lit.add(new THREE.CylinderGeometry(r, r * 1.08, 0.5, 7), x, lakeY + 0.2, z, { ry: rng() * 6, sz: 0.6 + rng() * 0.5, color: rng() < 0.3 ? 0xd6e8f4 : 0xf2f7fb });
    }
    const towerX = -(crestX + 24);
    lit.add(new THREE.CylinderGeometry(7, 8, 32, 20), towerX, 10, 0, { color: CONCRETE });
    box(lit, 17, 8, 17, towerX, 30, 0, 0xe3e8ed);
    box(lit, 18, 0.8, 18, towerX, 34.4, 0, 0x56616c);
    box(lit, 6, 3, 6, towerX, 36.3, 0, 0x8a949e);
    lit.add(new THREE.CylinderGeometry(0.25, 0.4, 16, 6), towerX, 45, 0, { color: 0xe0402a });
    box(glow, 17.2, 1.6, 17.2, towerX, 30.6, 0, 0x9fe3ff);                                       // control-room glazing
    box(lit, 22, 1, 4, -(crestX + 11), 0.2, 0, 0x9aa2aa);                                       // access bridge
    for (const sz of [-1, 1]) box(lit, 22, 1, 0.2, -(crestX + 11), 1.2, sz * 2, 0x48525c);

    // Gate gantry crane spanning the court at the net: the landmark. The beam's
    // underside sits just above the ball ceiling (arena bounds.maxY = 24 on
    // open-air maps), so no lob ever passes through it or its name boards.
    const gantryY = 24.5;
    const legX = crestX - 3;
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) box(lit, 1.4, gantryY, 1.4, sx * legX, gantryY / 2, sz * 5, 0xe8a21c, { rx: -sz * 0.08 });
        box(lit, 2.2, 3, 12, sx * legX, 1.5, 0, 0x56616c);
        box(lit, 1.2, 0.8, 10, sx * legX, gantryY * 0.5, 0, 0xe8a21c);
    }
    box(lit, legX * 2 + 3, 2.6, 3.2, 0, gantryY + 1, 0, 0xe8a21c);                              // beam: underside at y 24.2
    box(lit, legX * 2 + 3, 0.4, 3.6, 0, gantryY + 2.5, 0, 0x2f343b);
    box(lit, 7, 4, 6, 18, gantryY + 4.7, 0, 0xd8dde2);                                           // hoist trolley

    // Abutments: rock shoulders at both ends of the gorge, tunnel portals in them.
    for (const sz of [-1, 1]) {
        const z = sz * portalZ;
        rock(-crestX - 30, 0, z + sz * 30, 46, 50, 30);
        rock(crestX + 40, -50, z + sz * 32, 54, 100, 34);
        rock(0, 0, z + sz * 30, 36, 50, 22, 0x707a86);
        rock(-crestX - 70, 0, z + sz * 18, 40, 70, 34);
        rock(crestX + faceRun + 50, -58, z + sz * 6, 50, 130, 40);
        box(lit, 26, 15, 6, 0, 7.5, z, 0xa7aeb5);
        box(lit, 28, 1.6, 7, 0, 15.6, z, 0x56616c);
        // Mouth, band and lamps stand proud of the court-facing face (z - sz * 3).
        box(lit, 12, 9, 1, 0, 4.5, z - sz * 2.7, 0x1a1e24);                                       // portal mouth
        box(glow, 13, 0.6, 0.2, 0, 9.6, z - sz * 3.1, sz < 0 ? 0xff5a4a : 0x4aa8ff);          // team light band
        for (const sx of [-1, 1]) box(glow, 0.5, 0.5, 0.2, sx * 9, 11.8, z - sz * 3.1, 0xffe6b0);
    }
    // Snow ground on the abutments (|z| beyond the portals), a plug where the
    // face slab ends, and the cliff that closes the gorge under the far plain.
    for (const sz of [-1, 1]) {
        const z0 = portalZ - 4;
        const z1 = halfL + 92;
        box(lit, halfW + 90 + crestX, 30, z1 - z0, (crestX - halfW - 90) / 2, -14.5, sz * (z0 + z1) / 2, 0xe6edf4);
        rock(crestX + 22, -58, sz * (portalZ + 14), 30, 80, 22);
    }
    box(lit, 14, 66, (halfL + 92) * 2, halfW + 96, -30, 0, 0x5e6874);
    // Gorge walls downstream and the far ridge that closes the valley view.
    for (const sz of [-1, 1]) rock(crestX + 80, -58, sz * (halfL + 30), 40, 130, 60, 0x5e6874);
    rock(halfW + 175, -58, 0, 50, 170, 140, 0x5a6470);
    rock(halfW + 150, -58, -90, 40, 110, 50);
    rock(halfW + 150, -58, 90, 40, 110, 50);

    const litMesh = lit.build(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
    if (litMesh) { litMesh.receiveShadow = true; ctx.add(litMesh); }
    const glowMesh = glow.build(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    if (glowMesh) ctx.add(glowMesh);

    // Water: lake + stilling basin + spillway chutes (foam scroll on the chutes).
    water.add(new THREE.BoxGeometry(60, 0.2, (portalZ + 20) * 2), crestX + faceRun + 32, basinY + 0.4, 0, { color: 0x3f7e8e });
    const waterMesh = water.build(animate(new THREE.MeshLambertMaterial({ color: 0xffffff }), ctx, { mode: 'shimmer', amp: 0.18, speed: 0.6, freq: 0.08 }));
    if (waterMesh) ctx.add(waterMesh);
    const foam = canvasTexture(ctx, 64, 256, (g, w, h) => {
        g.fillStyle = '#cfe9f2';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) {
            g.fillStyle = `rgba(255,255,255,${0.3 + rng() * 0.6})`;
            g.fillRect(rng() * w, rng() * h, 2 + rng() * 6, 6 + rng() * 26);
        }
    });
    if (foam) foam.wrapS = foam.wrapT = THREE.RepeatWrapping;
    // Chutes lie on the face slab's top surface (slab centre + 2.1 m along its normal).
    const chutes = new GeoBatch();
    const nx = Math.sin(faceAngle);
    const ny = Math.cos(faceAngle);
    for (const z of [-30, 30]) {
        const plane = new THREE.PlaneGeometry(faceLen, 9).rotateX(-Math.PI / 2);
        chutes.add(plane, crestX + faceRun / 2 + 1 + nx * 2.1, basinY / 2 - 1.5 + ny * 2.1, z, { rz: -faceAngle });
    }
    const chuteMesh = chutes.build(animate(new THREE.MeshBasicMaterial({ map: foam, color: foam ? 0xffffff : 0xdff2fa }), ctx, { mode: 'scroll', speed: 0.6 }));
    if (chuteMesh) ctx.add(chuteMesh);

    // Distant peaks and the glacier tongue above the frozen reservoir.
    const peaks = new GeoBatch({ colors: true });
    const count = ctx.tier === 'low' ? 12 : 20;
    for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rng() * 0.2;
        const d = 360 + rng() * 160;
        const h = 110 + rng() * 150;
        const r = 90 + rng() * 80;
        peaks.add(new THREE.ConeGeometry(r, h, 7, 1), Math.cos(a) * d, h / 2 - 20, Math.sin(a) * d, { ry: rng() * 6, color: 0x5f6874 });
        peaks.add(new THREE.ConeGeometry(r * 0.52, h * 0.52, 7, 1), Math.cos(a) * d, h * 0.74 - 20, Math.sin(a) * d, { ry: rng() * 6, color: 0xf4f7fa });
    }
    peaks.add(new THREE.BoxGeometry(260, 18, 90), -460, 6, 0, { rz: -0.12, color: 0xdcebf6 });   // glacier tongue
    const peakMesh = peaks.build(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
    if (peakMesh) ctx.add(peakMesh);

    // Signs: the gantry name boards face both spawns; callouts on the scenery.
    const LABELS = ['GLACIER DAM', 'INTAKE', 'SPILLWAY', 'TUNNEL A', 'TUNNEL B', 'THIN ICE', 'GATE 1', 'GATE 2'];
    const atlas = signAtlas(ctx, 2, 4, 512, 128, (g, i, x, y, w, h) => {
        paintSign(g, x, y, w, h, LABELS[i], {
            bg: i === 0 ? '#14324a' : i === 5 ? '#f2c230' : '#1c232c',
            border: i === 5 ? '#1c1c1c' : '#e8eef4',
            fg: i === 5 ? '#1c1c1c' : '#ffffff',
            sub: i === 0 ? 'EL. 1842 m  ·  GATE GANTRY' : undefined,
            subColor: '#9fe3ff'
        });
    });
    const signs = new GeoBatch();
    for (const sz of [-1, 1]) {
        // Fascia boards on the beam faces (y 24.3 to 29.3): above the ball ceiling, below the phone HUD from each spawn.
        signs.add(new THREE.PlaneGeometry(20, 5), 0, gantryY + 2.3, sz * 1.85, { ry: sz < 0 ? Math.PI : 0, ...atlas.uv(0) });
        signs.add(new THREE.PlaneGeometry(10, 2.5), 0, 13, sz * (portalZ - 3.1), { ry: sz < 0 ? 0 : Math.PI, ...atlas.uv(sz < 0 ? 3 : 4) });
    }
    signs.add(new THREE.PlaneGeometry(12, 3), towerX + 8.75, 30.8, 0, { ry: Math.PI / 2, ...atlas.uv(1) });
    // SPILLWAY on the hoist houses of the z = +-30 piers (above their window strip).
    for (const z of [-30, 30]) signs.add(new THREE.PlaneGeometry(4, 1), crestX + 0.4, 9.5, z, { ry: -Math.PI / 2, ...atlas.uv(2) });
    // THIN ICE on the lake parapet's inner face, level with the ice slides.
    for (const z of [-48, 48]) signs.add(new THREE.PlaneGeometry(4, 1), -crestX + 0.6, 0.62, z, { ry: Math.PI / 2, ...atlas.uv(5) });
    const signMesh = signs.build(new THREE.MeshBasicMaterial({ map: atlas.texture, color: atlas.texture ? 0xffffff : 0x14324a, side: THREE.DoubleSide }));
    if (signMesh) ctx.add(signMesh);

    // Aviation beacons: gantry, intake mast, portals.
    const beacons = [{ x: 0, y: gantryY + 3, z: 0 }, { x: -legX, y: gantryY + 3, z: 0 }, { x: legX, y: gantryY + 3, z: 0 },
        { x: towerX, y: 53.2, z: 0 }, { x: 0, y: 16.8, z: -portalZ }, { x: 0, y: 16.8, z: portalZ }];
    const beaconMesh = instanced(new THREE.SphereGeometry(0.6, 8, 6),
        animate(new THREE.MeshBasicMaterial({ color: 0xff2a1a }), ctx, { mode: 'blink', amp: 0.12, speed: 0.7 }), beacons);
    if (beaconMesh) ctx.add(beaconMesh);

    if (live) {
        // Snow-laden pines on the abutments and along the lake shore.
        const tree = new GeoBatch({ colors: true });
        tree.add(new THREE.CylinderGeometry(0.25, 0.35, 3, 6), 0, 1.5, 0, { color: 0x4a3526 });
        for (let k = 0; k < 3; k++) {
            const r = 2.6 - k * 0.7;
            tree.add(new THREE.ConeGeometry(r, 3.2, 7), 0, 3.2 + k * 2, 0, { color: 0x24452f });
            tree.add(new THREE.ConeGeometry(r * 0.72, 1.4, 7), 0, 4.3 + k * 2, 0, { color: 0xeef3f8 });
        }
        const scratch = new THREE.MeshBasicMaterial();
        const treeGeo = tree.build(scratch)?.geometry;
        scratch.dispose();
        const pines = [];
        for (let i = 0; i < (ctx.high ? 160 : 110); i++) {
            const z = (rng() < 0.5 ? -1 : 1) * (portalZ + 8 + rng() * 120);
            const x = -(halfW + 120) + rng() * (halfW + 200);
            // Inside the gorge band the snow ground runs x = -(halfW + 90)..crestX: no pines floating over the drop.
            if (Math.abs(z) < halfL + 92 && (x > crestX - 3 || x < -(halfW + 88))) continue;
            pines.push({ x, y: Math.abs(z) < halfL + 92 ? 0.5 : 0, z, s: 1 + rng() * 1.4, ry: rng() * 6 });
        }
        if (treeGeo) {
            const pineMesh = instanced(treeGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), pines);
            if (pineMesh) ctx.add(pineMesh);
        }
        // Mist: soft layers drifting in the gorge and over the open water.
        const mistTex = canvasTexture(ctx, 256, 64, (g, w, h) => {
            g.clearRect(0, 0, w, h);
            for (let i = 0; i < 26; i++) {
                const x = rng() * w;
                const y = h * (0.3 + rng() * 0.4);
                const r = 18 + rng() * 40;
                const puff = g.createRadialGradient(x, y, 0, x, y, r);
                puff.addColorStop(0, `rgba(255,255,255,${0.25 + rng() * 0.3})`);
                puff.addColorStop(1, 'rgba(255,255,255,0)');
                g.fillStyle = puff;
                g.fillRect(x - r, y - r, r * 2, r * 2);
            }
        });
        if (mistTex) mistTex.wrapS = THREE.RepeatWrapping;
        const mist = new GeoBatch();
        for (let k = 0; k < 4; k++) {
            mist.add(new THREE.PlaneGeometry((portalZ + 30) * 2, 16), crestX + 30 + k * 14, basinY + 14 + k * 9, 0, { ry: Math.PI / 2, uvScale: [3, 1] });
        }
        mist.add(new THREE.PlaneGeometry((portalZ + 30) * 2, 6), -(crestX + 40), lakeY + 2.4, 0, { ry: Math.PI / 2, uvScale: [4, 1] });
        const mistMesh = mist.build(animate(new THREE.MeshBasicMaterial({
            map: mistTex, color: mistTex ? 0xffffff : 0x000000, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide, fog: true
        }), ctx, { mode: 'scroll', speed: 0.02 }));
        if (mistMesh) ctx.add(mistMesh);
    }

    // Court: crest-road concrete. Slab joints, road paint, frost on the lake
    // flank, spillway grating on the valley flank, gate rails, elevations.
    courtDecal(ctx, (g, w, h, ppm) => {
        const px = x => (x + halfW) * ppm;
        const pz = z => (z + halfL) * ppm;
        g.strokeStyle = 'rgba(40,52,64,0.22)';
        g.lineWidth = Math.max(1, 0.12 * ppm);
        for (let x = -halfW + 7.5; x < halfW; x += 7.5) { g.beginPath(); g.moveTo(px(x), 0); g.lineTo(px(x), h); g.stroke(); }
        for (let z = -halfL + 9; z < halfL; z += 9) { g.beginPath(); g.moveTo(0, pz(z)); g.lineTo(w, pz(z)); g.stroke(); }
        for (let i = 0; i < 260; i++) {   // weathered slabs
            g.fillStyle = `rgba(${rng() < 0.5 ? '255,255,255' : '30,40,50'},${0.03 + rng() * 0.05})`;
            g.fillRect(px(-halfW + Math.floor(rng() * 20) * 7.5), pz(-halfL + Math.floor(rng() * 20) * 9), 7.5 * ppm, 9 * ppm);
        }
        // Road: dashed amber centre line + white edge lines of the old crest road.
        g.fillStyle = 'rgba(255,176,32,0.55)';
        for (let z = -halfL + 2; z < halfL - 2; z += 8) if (Math.abs(z + 2) > 4) g.fillRect(px(-0.15), pz(z), 0.3 * ppm, 4 * ppm);
        g.fillStyle = 'rgba(255,255,255,0.35)';
        for (const x of [-30, 30]) g.fillRect(px(x) - 0.12 * ppm, 0, 0.24 * ppm, h);
        // Gate rails the spillway leaves run in.
        g.fillStyle = 'rgba(30,38,48,0.55)';
        for (const z of [-22, 22]) for (const sx of [-1, 1]) g.fillRect(px(sx < 0 ? -21.6 : 2.6), pz(z) - 0.45 * ppm, 19 * ppm, 0.9 * ppm);
        g.fillStyle = 'rgba(255,176,32,0.5)';
        for (const z of [-22, 22]) for (let x = -21; x <= 21; x += 2) if (Math.abs(x) > 2) g.fillRect(px(x), pz(z) + (z < 0 ? -1.4 : 1.0) * ppm, 1 * ppm, 0.4 * ppm);
        // Frost on the lake flank.
        for (let i = 0; i < 70; i++) {
            const x = -halfW + rng() * 34;
            const z = (rng() * 2 - 1) * halfL;
            const r = (1.5 + rng() * 3.5) * ppm;
            const frost = g.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), r);
            frost.addColorStop(0, 'rgba(235,246,255,0.22)');
            frost.addColorStop(1, 'rgba(235,246,255,0)');
            g.fillStyle = frost;
            g.fillRect(px(x) - r, pz(z) - r, r * 2, r * 2);
        }
        // Spillway grating along the valley touchline.
        g.fillStyle = 'rgba(24,30,38,0.4)';
        g.fillRect(px(halfW - 3), 0, 2.4 * ppm, h);
        g.strokeStyle = 'rgba(200,210,220,0.35)';
        g.lineWidth = Math.max(1, 0.08 * ppm);
        for (let z = -halfL; z < halfL; z += 0.8) { g.beginPath(); g.moveTo(px(halfW - 3), pz(z)); g.lineTo(px(halfW - 0.6), pz(z)); g.stroke(); }
        // Blown snow at the edges.
        for (let i = 0; i < 50; i++) {
            const x = rng() < 0.5 ? -halfW + rng() * 6 : halfW - rng() * 6;
            const z = (rng() * 2 - 1) * halfL;
            const r = (2 + rng() * 5) * ppm;
            const drift = g.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), r);
            drift.addColorStop(0, 'rgba(250,252,255,0.35)');
            drift.addColorStop(1, 'rgba(250,252,255,0)');
            g.fillStyle = drift;
            g.fillRect(px(x) - r, pz(z) - r, r * 2, r * 2);
        }
        // Elevation stencils at both ends, readable from each spawn.
        g.fillStyle = 'rgba(255,255,255,0.28)';
        g.font = `900 ${Math.round(4.5 * ppm)}px Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.save();
        g.translate(px(0), pz(-halfL + 9));
        g.rotate(Math.PI);
        g.fillText('EL. 1842', 0, 0);
        g.restore();
        g.fillText('EL. 1842', px(0), pz(halfL - 9));
        g.font = `900 ${Math.round(3 * ppm)}px Arial, sans-serif`;
        g.fillStyle = 'rgba(30,40,52,0.35)';
        for (const [x, label] of [[-58, 'INTAKE'], [60, 'SPILLWAY']]) {
            g.save();
            g.translate(px(x), pz(0));
            g.rotate(x < 0 ? -Math.PI / 2 : Math.PI / 2);
            g.fillText(label, 0, 0);
            g.restore();
        }
    }, { opacity: 0.9 });
}
