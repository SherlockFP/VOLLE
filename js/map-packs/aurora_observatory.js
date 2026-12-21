// Aurora Observatory — a stone summit terrace at night under a green aurora.
// The great domed telescope stands off the east end of the midline (x > 0,
// z = 0), in view from both spawns; its dome turns with the match clock.
//
// Flow: spawn yards at z = +-66 behind low stone parapets, a contested mid
// round the brass orrery arms on the net, instrument plinths (standable) as
// mid cover, open flanks along the cliff edge. Height: a stone terrace per
// wing (jump pad in front), plinth tops and the auto parkour. Dynamics:
//  - Orrery arms: one brass arm per half on the astrolabe ring, pivots at
//    z = +-ORRERY_Z, counter-rotating so both halves see the same sweep at
//    every instant. Separate pivots: a shared one made a scissor that pinched
//    and flung players and the ball.
//  - Jump pads up onto each wing terrace.
//  - Cold gusts: the open cliff flanks frost over (blinking warn plate) and a
//    gust shoves you in from the edge; the east and west edges alternate.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 150;
const L = 176;
const SPAWN_Z = 66;
const STONE = 0x6a6e7c;
const SNOW = 0xeef4fa;
const BRASS = 0xd9a54a;
const AURORA = 0x5cf2a8;

// Wing terraces (standable stone tops) and the pads in front of them.
const TERRACE = { x: 54, z: 46, halfWidth: 8, halfDepth: 4.5, height: 3 };
const PAD_Z = TERRACE.z - TERRACE.halfDepth - 3.6;
// Instrument plinths: standable mid cover.
const PLINTH = { x: 22, z: 18, halfWidth: 3.6, halfDepth: 2.4, height: 2.6 };
// Stone blocks beside the spawn rows.
const BACK = { x: 36, z: 60, halfWidth: 1.4, halfDepth: 3, height: 2.6 };
// Gust strips on the open flanks (x = +-68), one per quarter.
const GUST = { x: 68, z: 16, halfWidth: 5, halfDepth: 12 };
// Orrery arms: one turn per ORRERY seconds; the swept circle (ORRERY_LEN +
// 0.6) stays clear of the centre spot, the net and the mid parapets.
const ORRERY = 12;
const ORRERY_Z = 12;
const ORRERY_LEN = 6;

const gust = (sx, start) => pairZ({
    type: 'periodicHazard', x: sx * GUST.x, z: -GUST.z, halfWidth: GUST.halfWidth, halfDepth: GUST.halfDepth,
    height: 2.4, period: 13, start, duration: 1.6, warn: 2.4, damage: 5, knockback: 16,
    knockDir: { x: -sx, z: 0 }, color: 0xbfeaff
});

export default Object.freeze({
    id: 'aurora_observatory',
    name: Object.freeze({ en: 'Aurora Observatory', tr: 'Kutup Işığı Gözlemevi' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 14, ceilingHeight: 0,
        floorRed: 0xb04a48, floorBlue: 0x3a6ec0, wallColor: 0x9aa2b4,
        skyTop: 0x040a1c, skyBottom: 0x1a4a48, fogColor: 0x10222e,
        floorMaterial: Object.freeze({ roughness: 0.7, metalness: 0.05, emissiveIntensity: 0.14 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['orrery-arms', 'terrace-pads', 'cold-gusts', 'wing-terraces']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({
        idea: 'summit-observatory',
        blocks: [
            // Mid: knee-high stone parapets by the net, standable instrument plinths.
            ...mirrorXZ(10, 8, { halfWidth: 2.6, halfDepth: 0.6, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(PLINTH.x, PLINTH.z, { halfWidth: PLINTH.halfWidth, halfDepth: PLINTH.halfDepth, height: PLINTH.height, style: 'bunker' }),
            // Flanks: instrument crates by the net, snow drifts mid-flank.
            ...mirrorXZ(46, 8, { halfWidth: 1.4, halfDepth: 1.4, height: 1.3, style: 'field-crate' }),
            ...mirrorXZ(52, 26, { halfWidth: 3.2, halfDepth: 1.1, height: 1.2, style: 'berm' }),
            // Wing terraces (pad in front, double jump from the drift).
            ...mirrorXZ(TERRACE.x, TERRACE.z, { halfWidth: TERRACE.halfWidth, halfDepth: TERRACE.halfDepth, height: TERRACE.height, style: 'bunker' }),
            // Back court: spawn-front parapets, stone blocks beside the spawn rows.
            ...mirrorXZ(12, 46, { halfWidth: 3, halfDepth: 0.6, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(BACK.x, BACK.z, { halfWidth: BACK.halfWidth, halfDepth: BACK.halfDepth, height: BACK.height, style: 'bunker' }),
            ...mirrorXZ(64, 72, { halfWidth: 1.2, halfDepth: 1.2, height: 1.25, style: 'field-crate' })
        ],
        columns: [
            // Telescope-mount pillars on the mid flanks, lanterns at the wing ends.
            ...mirrorXZ(30, 6, { radius: 1, height: 6, style: 'stone' }),
            ...mirrorXZ(70, 38, { radius: 0.8, height: 2.6, style: 'stone-lantern', lowCover: true }),
            ...mirrorXZ(20, 34, { radius: 0.8, height: 2.6, style: 'stone-lantern', lowCover: true })
        ]
    }),
    parkour: Object.freeze({ style: 'stone', body: 0x5a6070, cap: SNOW }),
    weather: Object.freeze({ snow: 0.3 }),
    backdrop: 'alpine',
    theme: Object.freeze({ '--ui-primary': '#5cf2a8', '--ui-secondary': '#8fb4ff', '--ui-bg': '#0a1220', '--ui-accent': '#d9a54a' }),
    lighting: Object.freeze({ sun: [-0.45, 0.75, 0.35], sunColor: 0xc8d8ff, hemiSky: 0x7ad8c0, hemiGround: 0x2e3450,
        hemiIntensity: 0.95, ambient: 0x8a96c0, ambientIntensity: 0.8, fogNear: 130, fogFar: 460 }),
    sky: Object.freeze({ horizonColor: 0x1f6a56, sun: true, sunColor: 0xe4ecff, cloudAmount: 0.08, stars: 1 }),
    presentation: Object.freeze({ exposure: 1.05, sun: 1.3, bloomRadius: 0.3, bloomThreshold: 0.8 }),
    dynamics: Object.freeze([
        // Orrery arms: a counter-rotating mirrored pair, one per half.
        ...pairZ({ type: 'rotatingBarrier', x: 0, z: -ORRERY_Z, length: ORRERY_LEN, radius: 0.6, height: 1.2, period: ORRERY, spin: 1, color: BRASS }),
        ...[TERRACE.x, -TERRACE.x].flatMap(x => pairZ({ type: 'jumpPad', x, z: -PAD_Z, impulse: 14, color: AURORA })),
        // Cold gusts: east edge, then the west edge half a cycle later.
        ...gust(1, 4),
        ...gust(-1, 10.5)
    ]),
    art: buildObservatoryArt,
    drawCallBudget: 120
});

// --- scenery (outside the court; runs in the lazily loaded map-art chunk) ----
// ~9 draw calls: plaza, stone batch, rotating dome, lights, star-chart signs,
// aurora, terrace snow caps, court decal.
function buildObservatoryArt(ctx, kit) {
    const { THREE, GeoBatch, canvasTexture, courtDecal, signAtlas } = kit;
    const { halfW, halfL, rng } = ctx;
    const PX = halfW + 34; // plaza edge (cliff parapet)
    const PZ = halfL + 34;
    const OX = halfW + 50;  // observatory centre on the midline axis
    const DR = 24;          // drum radius
    const DH = 22;          // drum height
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt, rb, h, seg = 24) => new THREE.CylinderGeometry(rt, rb, h, seg);

    // Flagstone plaza with drifted snow, out to the cliff parapet; the
    // observatory platform juts out past it on the east side.
    const flag = canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#5c6070';
        g.fillRect(0, 0, w, h);
        for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
            const v = 92 + Math.floor(rng() * 14);
            g.fillStyle = `rgb(${v},${v + 4},${v + 12})`;
            g.fillRect(c * 64 + (r % 2) * 32 + 2, r * 64 + 2, 60, 60);
        }
        // Drifted snow along the joints (soft, low contrast so the court stays the focus).
        for (let i = 0; i < 24; i++) {
            g.fillStyle = `rgba(226,236,246,${0.12 + rng() * 0.18})`;
            g.beginPath();
            g.ellipse(rng() * w, rng() * h, 10 + rng() * 30, 4 + rng() * 8, rng() * 3, 0, Math.PI * 2);
            g.fill();
        }
    }, { repeatX: PX / 8, repeatY: PZ / 8 });
    const shape = new THREE.Shape([
        new THREE.Vector2(-PX, -PZ), new THREE.Vector2(PX, -PZ), new THREE.Vector2(PX, PZ), new THREE.Vector2(-PX, PZ)
    ]);
    shape.holes.push(new THREE.Path([
        new THREE.Vector2(-halfW, -halfL), new THREE.Vector2(-halfW, halfL), new THREE.Vector2(halfW, halfL), new THREE.Vector2(halfW, -halfL)
    ]));
    const plazaGeo = new THREE.ShapeGeometry(shape);
    const uv = plazaGeo.getAttribute('uv');
    const pos = plazaGeo.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + PX) / (PX * 2), (pos.getY(i) + PZ) / (PZ * 2));
    const plaza = new THREE.Mesh(plazaGeo, new THREE.MeshLambertMaterial({ color: flag ? 0xffffff : 0x6a6e7c, map: flag }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.02;
    plaza.name = 'aurora-plaza';
    ctx.add(plaza);

    // Stone: cliff parapet with snow caps, the summit rock under the plaza,
    // the observatory drum and platform, lodges with snowy roofs behind both
    // spawns, lamp posts. One vertex-coloured batch.
    const STONE_LT = 0xb8b2a6;
    const STONE_DK = 0x4a4e5c;
    const SLATE = 0x2c3240;
    const s = new GeoBatch({ colors: true });
    // Parapet: 1.3 m wall + snow cap along all four plaza edges (gap for the observatory bridge).
    for (const sz of [-1, 1]) {
        s.add(box(PX * 2, 1.3, 1.2), 0, 0.65, sz * PZ, { color: STONE });
        s.add(box(PX * 2 + 0.4, 0.3, 1.6), 0, 1.45, sz * PZ, { color: SNOW });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        if (sx > 0) {
            const len = PZ - 14;
            s.add(box(1.2, 1.3, len), PX, 0.65, sz * (14 + len / 2), { color: STONE });
            s.add(box(1.6, 0.3, len + 0.4), PX, 1.45, sz * (14 + len / 2), { color: SNOW });
        } else if (sz > 0) {
            s.add(box(1.2, 1.3, PZ * 2), -PX, 0.65, 0, { color: STONE });
            s.add(box(1.6, 0.3, PZ * 2 + 0.4), -PX, 1.45, 0, { color: SNOW });
        }
    }
    for (const sx of [-1, 1]) for (let z = -PZ; z <= PZ; z += 12) {
        if (sx > 0 && Math.abs(z) < 14) continue;
        s.add(box(1.8, 1.9, 1.8), sx * PX, 0.95, z, { color: STONE_DK });
    }
    // Summit rock: the plaza sits on a cliff block that drops away.
    for (const sz of [-1, 1]) s.add(box(PX * 2 + 6, 40, 4), 0, -20.2, sz * (PZ + 1), { color: STONE_DK });
    for (const sx of [-1, 1]) s.add(box(4, 40, PZ * 2 + 6), sx * (PX + 1), -20.2, 0, { color: STONE_DK });
    // Observatory: bridge, round platform, drum, buttresses, cornice.
    s.add(box(OX - PX, 0.6, 20), (PX + OX) / 2 - 6, -0.2, 0, { color: STONE });
    for (const sz of [-1, 1]) s.add(box(OX - PX - 12, 1.3, 1), (PX + OX) / 2 - 6, 0.65, sz * 10, { color: STONE });
    s.add(cyl(DR + 10, DR + 12, 6, 40), OX, -2.9, 0, { color: STONE });
    s.add(cyl(DR + 10.6, DR + 10.6, 0.4, 40), OX, 0.2, 0, { color: SNOW });
    s.add(cyl(DR + 12, DR + 2, 40, 40), OX, -26, 0, { color: STONE_DK });
    s.add(cyl(DR, DR, DH, 40), OX, DH / 2, 0, { color: STONE_LT });
    s.add(cyl(DR + 1.2, DR + 1.2, 1.4, 40), OX, DH + 0.7, 0, { color: STONE });
    s.add(cyl(DR + 0.6, DR + 0.6, 1, 40), OX, 0.5, 0, { color: STONE });
    for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        s.add(box(2.4, DH - 1, 2.6), OX + Math.cos(a) * (DR + 0.4), (DH - 1) / 2, Math.sin(a) * (DR + 0.4), { ry: -a, color: STONE });
    }
    // Door portal facing the court.
    s.add(box(3, 10, 9), OX - DR - 0.6, 5, 0, { color: STONE });
    // Lodges with snowy roofs behind each spawn (mirrored, so both teams get the same view).
    for (const sz of [-1, 1]) {
        for (const [x, w, d, hgt] of [[-48, 16, 10, 7], [-22, 12, 9, 6], [26, 14, 10, 8], [54, 12, 9, 6]]) {
            const z = sz * (PZ - 8);
            s.add(box(w, hgt, d), x, hgt / 2, z, { color: STONE_LT });
            for (const side of [-1, 1]) {
                const run = d / 2 + 0.8;
                const rise = run * 0.6;
                const len = Math.hypot(run, rise);
                s.add(box(w + 1.2, 0.4, len), x, hgt + rise / 2, z + side * run / 2, { rx: side * Math.atan2(rise, run), color: SNOW });
                s.add(box(w + 1.4, 0.25, len), x, hgt + rise / 2 - 0.3, z + side * run / 2, { rx: side * Math.atan2(rise, run), color: SLATE });
            }
            s.add(box(1.4, 3, 1.4), x + w * 0.3, hgt + 2, z, { color: STONE });
        }
    }
    // Small instrument domes on the west cliff corners.
    for (const sz of [-1, 1]) {
        s.add(cyl(6, 6, 6, 24), -PX + 8, 3, sz * 30, { color: STONE_LT });
        s.add(new THREE.SphereGeometry(6.2, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), -PX + 8, 6, sz * 30, { color: 0xc8d2de });
    }
    // Lamp posts along the side parapets.
    for (const sx of [-1, 1]) for (let z = -PZ + 18; z < PZ; z += 24) {
        if (sx > 0 && Math.abs(z) < 16) continue;
        s.add(cyl(0.18, 0.22, 5, 8), sx * (PX - 2), 2.5, z, { color: SLATE });
    }
    const stone = s.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (stone) { stone.name = 'aurora-stone'; ctx.add(stone); }

    // Rotating dome: shell with an open slit, dark interior, telescope tube
    // out of the slit, snow cap. Built round its own pivot, turned per frame.
    const d = new GeoBatch({ colors: true });
    const R = DR - 0.4;
    const SLIT = 0.42;
    d.add(new THREE.SphereGeometry(R, 40, 14, SLIT / 2, Math.PI * 2 - SLIT, 0, Math.PI / 2), 0, 0, 0, { color: 0xc4ceda });
    d.add(new THREE.SphereGeometry(R - 0.5, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0, 0, { color: 0x10141e });
    d.add(new THREE.SphereGeometry(R + 0.08, 40, 4, 0, Math.PI * 2, 0, 0.42), 0, 0, 0, { color: SNOW });
    for (const side of [-1, 1]) {
        // Slit rails either side of the opening.
        const a = side * (SLIT / 2 + 0.03);
        const rail = new THREE.TorusGeometry(R + 0.2, 0.35, 6, 24, Math.PI / 2);
        d.add(rail, 0, 0, 0, { ry: Math.PI / 2 - a, color: BRASS });
    }
    const tilt = 0.85; // telescope elevation
    const tube = 30;
    // Tube out of the slit (local -x), cylinder axis tipped from +y to (-cos, sin).
    const along = (f, y = 2) => [-Math.cos(tilt) * tube * f, Math.sin(tilt) * tube * f + y, 0];
    const rz = Math.PI / 2 - tilt;
    d.add(cyl(3.2, 3.6, tube, 20), ...along(0.4), { rz, color: 0x46557a });
    for (const f of [0.0, 0.5, 0.88]) d.add(cyl(4, 4, 1.2, 20), ...along(f), { rz, color: BRASS });
    const dome = d.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (dome) {
        dome.name = 'aurora-dome';
        dome.position.set(OX, DH + 1.4, 0);
        ctx.add(dome);
        // Guide-star laser out of the telescope: sweeps the sky with the dome,
        // so the landmark reads from anywhere on the court.
        const beamLen = 420;
        const beamGeo = cyl(0.35, 0.9, beamLen, 8);
        beamGeo.translate(0, beamLen / 2 + tube * 0.9, 0);
        beamGeo.rotateZ(rz);
        beamGeo.translate(0, 2, 0);
        const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
            color: 0xffb04a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
        }));
        beam.name = 'aurora-guide-laser';
        beam.position.copy(dome.position);
        beam.frustumCulled = false;
        ctx.add(beam);
        // The dome turns once per five orrery turns, on the shared match clock
        // (slit and laser face the court at t = 0).
        dome.onBeforeRender = () => {
            const t = ctx.arena.dynamics?.time;
            if (Number.isFinite(t)) beam.rotation.y = dome.rotation.y = (t / (ORRERY * 5)) * Math.PI * 2;
        };
    }

    // Self-lit parts: lamp heads, drum windows, lodge windows, door. One unlit batch.
    const lights = new GeoBatch({ colors: true });
    const WARM = 0xffd38a;
    for (const sx of [-1, 1]) for (let z = -PZ + 18; z < PZ; z += 24) {
        if (sx > 0 && Math.abs(z) < 16) continue;
        lights.add(new THREE.SphereGeometry(0.55, 10, 8), sx * (PX - 2), 5.3, z, { color: WARM });
    }
    for (let k = 0; k < 16; k++) {
        const a = ((k + 0.5) / 16) * Math.PI * 2;
        lights.add(box(0.2, 4, 1.8), OX + Math.cos(a) * (DR + 0.05), DH * 0.6, Math.sin(a) * (DR + 0.05), { ry: -a, color: WARM });
    }
    lights.add(box(0.2, 7, 5), OX - DR - 2.2, 3.8, 0, { color: WARM });
    for (const sz of [-1, 1]) {
        for (const [x, w, hgt] of [[-48, 16, 7], [-22, 12, 6], [26, 14, 8], [54, 12, 6]]) {
            const z = sz * (PZ - 8) - sz * 5.1; // court-facing wall
            for (let wx = -w / 2 + 2.5; wx < w / 2 - 1; wx += 3.5) lights.add(new THREE.PlaneGeometry(1.4, 1.8), x + wx, hgt * 0.55, z, { ry: sz > 0 ? 0 : Math.PI, color: WARM });
        }
    }
    const lightMesh = lights.build(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    if (lightMesh) { lightMesh.name = 'aurora-lights'; ctx.add(lightMesh); }

    // Star charts: painted constellation boards on the parapets behind both
    // spawns and on the west cliff, plus the observatory name board.
    const LABELS = ['AURORA OBSERVATORY', 'SUMMIT 3412 m'];
    const atlas = signAtlas(ctx, 2, 2, 512, 256, (g, i, x, y, w, h) => {
        g.fillStyle = '#0c1630';
        g.fillRect(x, y, w, h);
        g.strokeStyle = '#d9a54a';
        g.lineWidth = 6;
        g.strokeRect(x + 4, y + 4, w - 8, h - 8);
        if (i >= 2) {
            g.fillStyle = '#e8f2ff';
            g.font = `900 ${i === 2 ? 46 : 60}px Arial, sans-serif`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(LABELS[i - 2], x + w / 2, y + h / 2, w - 48); // fit inside the cell
            return;
        }
        // Chart: graticule circles, ecliptic arc, random constellations.
        const cx = x + w / 2;
        const cy = y + h / 2;
        g.strokeStyle = 'rgba(143,180,255,0.45)';
        g.lineWidth = 2;
        for (const r of [40, 80, 115]) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); }
        for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 115, cy + Math.sin(a) * 115); g.stroke();
        }
        g.strokeStyle = 'rgba(92,242,168,0.8)';
        g.beginPath(); g.ellipse(cx, cy, 200, 70, i ? 0.3 : -0.3, 0, Math.PI * 2); g.stroke();
        for (let c = 0; c < 6; c++) {
            const ox = x + 40 + rng() * (w - 80);
            const oy = y + 30 + rng() * (h - 60);
            const pts = Array.from({ length: 4 + Math.floor(rng() * 3) }, () => [ox + (rng() - 0.5) * 90, oy + (rng() - 0.5) * 60]);
            g.strokeStyle = 'rgba(232,242,255,0.55)';
            g.beginPath();
            pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
            g.stroke();
            g.fillStyle = '#ffffff';
            for (const [px, py] of pts) { g.beginPath(); g.arc(px, py, 3 + rng() * 3, 0, Math.PI * 2); g.fill(); }
        }
        for (let k = 0; k < 120; k++) {
            g.fillStyle = `rgba(255,255,255,${0.3 + rng() * 0.5})`;
            g.fillRect(x + rng() * w, y + rng() * h, 2, 2);
        }
    });
    if (atlas.texture) {
        const signs = new GeoBatch();
        const add = (i, x, y, z, ry, w) => signs.add(new THREE.PlaneGeometry(w, w / 2), x, y, z, { ry, ...atlas.uv(i) });
        for (const sz of [-1, 1]) {
            const ry = sz > 0 ? Math.PI : 0;
            const z = sz * (PZ - 0.9);
            // Above the lodges: two charts and the name board, same for both ends.
            add(0, -36, 14, z, ry, 16);
            add(1, 36, 14, z, ry, 16);
            add(3, 0, 10, z, ry, 18);
            add(sz > 0 ? 1 : 0, -PX + 0.9, 6, sz * 60, Math.PI / 2, 12);
        }
        // Name board proud of the buttresses (outer face DR + 1.6) and above the door portal.
        add(2, OX - DR - 2.4, 15, 0, -Math.PI / 2, 16);
        const signMesh = signs.build(new THREE.MeshBasicMaterial({ map: atlas.texture, side: THREE.DoubleSide }));
        if (signMesh) { signMesh.name = 'aurora-star-charts'; ctx.add(signMesh); }
        // Board frames + posts behind the charts.
        const frames = new GeoBatch({ colors: true });
        for (const sz of [-1, 1]) {
            const z = sz * (PZ - 0.4);
            for (const [x, y, w] of [[-36, 14, 16], [36, 14, 16], [0, 10, 18]]) {
                frames.add(box(w + 0.8, w / 2 + 0.8, 0.5), x, y, z, { color: SLATE });
                for (const px of [-w / 3, w / 3]) frames.add(box(0.5, y, 0.5), x + px, y / 2, z, { color: SLATE });
            }
        }
        const frameMesh = frames.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
        if (frameMesh) { frameMesh.name = 'aurora-chart-frames'; ctx.add(frameMesh); }
    }

    // Aurora: additive curtains high over the summit, drifting streaks.
    const curtainTex = canvasTexture(ctx, 256, 128, (g, w, h) => {
        const grad = g.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, 'rgba(120,255,180,0)');
        grad.addColorStop(0.08, 'rgba(120,255,180,0.95)');
        grad.addColorStop(0.45, 'rgba(70,220,170,0.45)');
        grad.addColorStop(0.8, 'rgba(150,90,230,0.25)');
        grad.addColorStop(1, 'rgba(150,90,230,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 40; i++) {
            const x = rng() * w;
            const bw = 3 + rng() * 10;
            const band = g.createLinearGradient(x, 0, x + bw, 0);
            const a = 0.15 + rng() * 0.4;
            band.addColorStop(0, 'rgba(0,0,0,0)');
            band.addColorStop(0.5, `rgba(0,0,0,${a})`);
            band.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = band;
            g.fillRect(x, 0, bw, h);
        }
        g.globalCompositeOperation = 'source-over';
    }, { repeatX: 6, repeatY: 1 });
    const ribbons = [];
    const curtain = (cx, cz, radius, a0, a1, y0, height, wiggle) => {
        const n = 48;
        const p = [];
        const u = [];
        const idx = [];
        for (let i = 0; i <= n; i++) {
            const t = i / n;
            const a = a0 + (a1 - a0) * t;
            const r = radius + Math.sin(t * 9 + a0) * wiggle;
            const x = cx + Math.cos(a) * r;
            const z = cz + Math.sin(a) * r;
            const y = y0 + Math.sin(t * 5 + a0 * 3) * 12;
            p.push(x, y, z, x, y + height, z);
            u.push(t, 0, t, 1);
            if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(p.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
        geo.setIndex(idx);
        ribbons.push(geo);
    };
    curtain(-200, 0, 520, -1.0, 1.0, 140, 150, 60);
    curtain(-80, 60, 680, -0.6, 1.4, 190, 170, 80);
    curtain(-80, -60, 680, -1.4, 0.6, 190, 170, 80);
    curtain(100, 0, 760, 2.2, 4.1, 170, 160, 70);
    const ab = new GeoBatch();
    for (const geo of ribbons) ab.add(geo, 0, 0, 0);
    const auroraMat = new THREE.MeshBasicMaterial({
        color: curtainTex ? 0xffffff : AURORA, map: curtainTex, transparent: true, opacity: 0.6,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
    const auroraMesh = ab.build(ctx.animate ? kit.animate(auroraMat, ctx, { mode: 'scroll', speed: 0.012 }) : auroraMat);
    if (auroraMesh) {
        auroraMesh.name = 'aurora-curtains';
        auroraMesh.frustumCulled = false;
        auroraMesh.renderOrder = -1;
        ctx.add(auroraMesh);
    }

    // Ashlar stone skins on the terrace, plinth and back-block faces (flush
    // over the stock bunker colliders, which stay the real collision).
    const ashlar = canvasTexture(ctx, 128, 128, (g, w, h) => {
        g.fillStyle = '#3e4250';
        g.fillRect(0, 0, w, h);
        for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) {
            const v = 120 + Math.floor(rng() * 30);
            g.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
            g.fillRect(c * 64 + (r % 2) * 32 + 2, r * 32 + 2, 60, 28);
        }
    }, { repeatX: 1, repeatY: 1 });
    const skins = new GeoBatch();
    for (const b of [TERRACE, PLINTH, BACK]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const cx = sx * b.x;
        const cz = sz * b.z;
        const y = b.height / 2;
        for (const f of [-1, 1]) {
            skins.add(new THREE.PlaneGeometry(b.halfDepth * 2, b.height), cx + f * (b.halfWidth + 0.03), y, cz,
                { ry: f * Math.PI / 2, uvScale: [b.halfDepth / 2, b.height / 2] });
            skins.add(new THREE.PlaneGeometry(b.halfWidth * 2, b.height), cx, y, cz + f * (b.halfDepth + 0.03),
                { ry: f > 0 ? 0 : Math.PI, uvScale: [b.halfWidth / 2, b.height / 2] });
        }
    }
    if (ashlar) ashlar.wrapS = ashlar.wrapT = THREE.RepeatWrapping;
    const skinMesh = skins.build(new THREE.MeshLambertMaterial({ color: ashlar ? 0xffffff : 0x8a8478, map: ashlar }));
    if (skinMesh) {
        skinMesh.name = 'aurora-ashlar';
        skinMesh.userData.passThrough = true;
        ctx.decor(skinMesh, 'ashlar skins flush on the terrace, plinth and back-block faces');
    }

    // Snow caps on the terrace and plinth tops (flush skins over the colliders).
    const caps = new GeoBatch();
    for (const b of [TERRACE, PLINTH]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        caps.add(new THREE.PlaneGeometry(b.halfWidth * 2 - 0.3, b.halfDepth * 2 - 0.3), sx * b.x, b.height + 0.03, sz * b.z, { rx: -Math.PI / 2 });
    }
    const capMesh = caps.build(new THREE.MeshLambertMaterial({ color: SNOW, emissive: 0x1a2a3a }));
    if (capMesh) {
        capMesh.name = 'aurora-snow-caps';
        capMesh.userData.passThrough = true;
        ctx.decor(capMesh, 'snow skins flush on the terrace and plinth cover tops');
    }

    // Floor paint: astrolabe rings round the centre spot, constellation lines
    // in each half (mirrored), frost hatching on the gust strips, pad rings.
    courtDecal(ctx, (g, w, h, px) => {
        const X = x => (x + halfW) * px;
        const Z = z => (z + halfL) * px;
        g.strokeStyle = 'rgba(217,165,74,0.55)';
        g.lineWidth = px * 0.35;
        for (const r of [10.5, 14, 24]) { g.beginPath(); g.arc(X(0), Z(0), r * px, 0, Math.PI * 2); g.stroke(); }
        for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            const r0 = k % 6 ? 12.5 : 10.5;
            g.beginPath();
            g.moveTo(X(Math.cos(a) * r0), Z(Math.sin(a) * r0));
            g.lineTo(X(Math.cos(a) * 14), Z(Math.sin(a) * 14));
            g.stroke();
        }
        // Sweep ring under each orrery arm (reads the reach from anywhere).
        g.setLineDash([px * 1.2, px * 0.8]);
        for (const sz of [-1, 1]) { g.beginPath(); g.arc(X(0), Z(sz * ORRERY_Z), (ORRERY_LEN + 0.6) * px, 0, Math.PI * 2); g.stroke(); }
        g.setLineDash([]);
        const stars = [[8, 30], [16, 36], [26, 31], [34, 40], [40, 52], [24, 54], [12, 58]];
        for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
            g.strokeStyle = 'rgba(143,180,255,0.4)';
            g.lineWidth = px * 0.25;
            g.beginPath();
            stars.forEach(([x, z], k) => (k ? g.lineTo(X(sx * x), Z(sz * z)) : g.moveTo(X(sx * x), Z(sz * z))));
            g.stroke();
            g.fillStyle = 'rgba(232,242,255,0.65)';
            for (const [x, z] of stars) { g.beginPath(); g.arc(X(sx * x), Z(sz * z), px * 0.6, 0, Math.PI * 2); g.fill(); }
            // Frost hatching on the gust strip.
            const x0 = sx * GUST.x - GUST.halfWidth;
            const z0 = sz * GUST.z - GUST.halfDepth;
            g.strokeStyle = 'rgba(191,234,255,0.4)';
            g.lineWidth = px * 0.3;
            for (let z = z0 + 1; z < z0 + GUST.halfDepth * 2; z += 2) {
                g.beginPath(); g.moveTo(X(x0), Z(z)); g.lineTo(X(x0 + GUST.halfWidth * 2), Z(z + 1.2)); g.stroke();
            }
            g.strokeRect(X(x0), Z(z0), GUST.halfWidth * 2 * px, GUST.halfDepth * 2 * px);
            // Ring round the terrace pad.
            g.strokeStyle = 'rgba(92,242,168,0.75)';
            g.lineWidth = px * 0.4;
            g.beginPath(); g.arc(X(sx * TERRACE.x), Z(sz * PAD_Z), px * 3.6, 0, Math.PI * 2); g.stroke();
        }
    }, { opacity: 1 });
}
