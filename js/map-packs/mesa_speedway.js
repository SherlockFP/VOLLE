// Mesa Speedway — the infield and pit lane of a desert race track under a red
// mesa. Spawns sit on the starting grid; the contested infield is split by the
// start/finish line (the net) with tyre-stack bumpers on it. Pit garages give
// each side a roof to fight from, orange speed strips sling flank runners
// toward the line, and on each outer pit lane a pace car laps its half: the
// lane blinks amber for 2 s, then the car's slipstream sweeps it red.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 150;
const L = 180;
const LANE_X = 66;          // outer pit lane (pace car + its hazard strip)
const CAR_PERIOD = 16;      // one out-and-back lap per half
// The car passes the middle of its lane at u = 0.25 and 0.75 of its period,
// so the hazard (period CAR_PERIOD / 2) is active exactly while it rushes by.
const HAZARD = { period: CAR_PERIOD / 2, start: 3.2, duration: 1.6, warn: 2 };

const paceLane = (side, offset) => [
    ...pairZ({ type: 'movingCover', halfWidth: 1.3, halfDepth: 2.6, height: 1.5, period: CAR_PERIOD, offset,
        path: [{ x: side * LANE_X, z: -82 }, { x: side * LANE_X, z: -12 }], color: 0xffc21a, emissive: 0x3a2400 }),
    ...pairZ({ type: 'periodicHazard', look: 'pace-car', x: side * LANE_X, z: -47, halfWidth: 3.4, halfDepth: 37.6, height: 1.3,
        ...HAZARD, offset, damage: 15, knockback: 20, knockDir: { x: -side, z: 0 }, color: 0xff3a1a })
];

export default Object.freeze({
    id: 'mesa_speedway',
    name: Object.freeze({ en: 'Mesa Speedway', tr: 'Mesa Pisti' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 14, ceilingHeight: 0,
        floorRed: 0xb84a30, floorBlue: 0x2f7fa8, wallColor: 0xe8d2a8,
        skyTop: 0x2f6fc8, skyBottom: 0xffd2a0, fogColor: 0xf2c79a,
        floorMaterial: Object.freeze({ roughness: 0.86, metalness: 0.04, emissiveIntensity: 0.05 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['speed-strips', 'tyre-bumpers', 'pace-car-lanes', 'pit-garage-roofs']),
            fallDeathY: -12
        })
    }),
    layout: () => ({
        idea: 'pit-lane',
        blocks: [
            // Infield: tyre-wall barriers either side of the line + fuel crates.
            ...mirrorXZ(18, 12, { halfWidth: 3.5, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(8, 26, { halfWidth: 1.1, halfDepth: 1.1, height: 1.2, style: 'field-crate' }),
            // Pit garages (2.6 m roofs) with a pallet step behind each.
            ...mirrorXZ(24, 36, { halfWidth: 4.5, halfDepth: 3, height: 2.6, style: 'bunker' }),
            ...mirrorXZ(24, 40.2, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' }),
            // Pit wall in front of the starting grid.
            ...mirrorXZ(10, 48, { halfWidth: 3.5, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            // Flank: team transporters (cover) and parked trailer stacks behind the grid.
            ...mirrorXZ(44, 16, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(36, 72, { halfWidth: 3.05, halfDepth: 1.25, height: 5.2, style: 'container-stack' })
        ],
        columns: mirrorXZ(54, 70, { radius: 0.7, height: 9, style: 'pylon' })
    }),
    parkour: Object.freeze({ style: 'block', body: 0x9a4a2c, cap: 0xf4f0e6 }),
    weather: Object.freeze({}),
    backdrop: 'canyon',
    lighting: Object.freeze({ sun: [-0.86, 0.5, 0], sunColor: 0xffc98a, hemiSky: 0xcfe2ff, hemiGround: 0xa0603a,
        hemiIntensity: 0.6, ambient: 0xc09878, ambientIntensity: 0.48, fogNear: 150, fogFar: 560 }),
    sky: Object.freeze({ horizonColor: 0xffb878, sun: true, sunColor: 0xffd090, cloudAmount: 0.15 }),
    dynamics: Object.freeze([
        // Speed strips on both flanks, always pushing toward the start/finish line.
        ...pairZ({ type: 'speedPad', x: -52, z: -38, halfWidth: 2.5, halfDepth: 7, dir: { x: 0, z: 1 }, boost: 16, duration: 0.8, color: 0xff7a1a }),
        ...pairZ({ type: 'speedPad', x: 52, z: -38, halfWidth: 2.5, halfDepth: 7, dir: { x: 0, z: 1 }, boost: 16, duration: 0.8, color: 0xff7a1a }),
        // Painted tyre stacks on the line: a ball that bounces off leaves faster.
        ...[-40, -14, 14, 40].map(x => Object.freeze({ type: 'ballBumper', x, z: 0, radius: 1.2, height: 2.4, boost: 1.35, color: 0xffd23a })),
        ...paceLane(1, 0),
        ...paceLane(-1, CAR_PERIOD / 4)
    ]),
    art: buildArt,
    drawCallBudget: 120
});

// --- scenery (outside the court) -------------------------------------------------
const SPONSORS = ['MESA SPEEDWAY', 'DUSTDEVIL TYRES', 'SUNFIRE FUEL', 'REDROCK GP', 'PIT LANE', 'COYOTE OIL', 'VOLLE 500', 'HIGH DESERT'];

function buildArt(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const { halfW, halfL, rng } = ctx;
    const lit = () => new THREE.MeshLambertMaterial({ color: 0xffffff });

    // Court paint: checkered start/finish band on the line, starting-grid boxes
    // on the spawn rows, pit-lane edge lines and tyre marks.
    kit.courtDecal(ctx, (g, w, h, px) => {
        const X = x => (x + halfW) * px;
        const Z = z => (z + halfL) * px;
        // Fine sand/rubber grain so the big floor never reads as flat paint.
        for (let i = 0; i < w * h / 40; i++) {
            g.fillStyle = rng() < 0.5 ? 'rgba(255,236,200,0.07)' : 'rgba(40,20,10,0.08)';
            g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
        }
        // Tyre marks (under the paint).
        g.strokeStyle = 'rgba(20,14,12,0.22)';
        g.lineCap = 'round';
        for (let i = 0; i < 26; i++) {
            const x = (rng() - 0.5) * (halfW * 1.5);
            const z = (rng() - 0.5) * (halfL * 1.6);
            const r = (8 + rng() * 22) * px;
            const a = rng() * Math.PI * 2;
            g.lineWidth = (0.35 + rng() * 0.25) * px;
            for (const o of [0, 1.6]) {
                g.beginPath();
                g.arc(X(x) + o * px, Z(z), r, a, a + 0.6 + rng() * 0.9);
                g.stroke();
            }
        }
        // Start/finish chequers (2 rows) either side of the net.
        const cell = 2 * px;
        for (let i = 0; i * cell < w; i++) {
            for (let row = -2; row < 2; row++) {
                g.fillStyle = (i + row) % 2 === 0 ? 'rgba(250,248,240,0.82)' : 'rgba(18,18,22,0.78)';
                g.fillRect(i * cell, Z(0) + row * cell, cell, cell);
            }
        }
        // Grid boxes behind each spawn (staggered, like a real grid).
        g.lineWidth = 0.35 * px;
        g.font = `900 ${Math.round(2.2 * px)}px Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (const sz of [-1, 1]) {
            for (let k = 0; k < 9; k++) {
                const x = (k - 4) * 6;
                const z = sz * (60 + 4 + (k % 2) * 3);
                g.strokeStyle = 'rgba(255,255,255,0.75)';
                g.beginPath();
                g.moveTo(X(x - 2.4), Z(z));
                g.lineTo(X(x + 2.4), Z(z));
                g.moveTo(X(x - 2.4), Z(z));
                g.lineTo(X(x - 2.4), Z(z + sz * 2));
                g.moveTo(X(x + 2.4), Z(z));
                g.lineTo(X(x + 2.4), Z(z + sz * 2));
                g.stroke();
                g.fillStyle = 'rgba(255,255,255,0.7)';
                g.fillText(String(k + 1), X(x), Z(z + sz * 3.6));
            }
        }
        // Pit-lane edges (dashed white) and the lane speed-limit paint.
        g.setLineDash([3 * px, 2 * px]);
        g.strokeStyle = 'rgba(255,255,255,0.7)';
        g.lineWidth = 0.4 * px;
        for (const sx of [-1, 1]) {
            for (const edge of [LANE_X - 4.2, LANE_X + 4.2]) {
                g.beginPath();
                g.moveTo(X(sx * edge), Z(-halfL + 4));
                g.lineTo(X(sx * edge), Z(halfL - 4));
                g.stroke();
            }
        }
        g.setLineDash([]);
        g.font = `900 ${Math.round(3.4 * px)}px Arial, sans-serif`;
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                g.save();
                g.translate(X(sx * LANE_X), Z(sz * 86));
                g.rotate(sz < 0 ? 0 : Math.PI);
                g.fillStyle = 'rgba(255,214,58,0.85)';
                g.fillText('PIT', 0, 0);
                g.restore();
            }
        }
        // Speed-strip run-ups: orange arrows past the end of each strip.
        g.fillStyle = 'rgba(255,122,26,0.55)';
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                for (let k = 0; k < 3; k++) {
                    const x = sx * 52;
                    const z = sz * (28 - k * 3.2);
                    g.beginPath();
                    g.moveTo(X(x - 2), Z(z));
                    g.lineTo(X(x), Z(z - sz * 2));
                    g.lineTo(X(x + 2), Z(z));
                    g.lineTo(X(x + 2), Z(z + sz * 0.8));
                    g.lineTo(X(x), Z(z - sz * 1.2));
                    g.lineTo(X(x - 2), Z(z + sz * 0.8));
                    g.fill();
                }
            }
        }
    }, { opacity: 0.95 });

    // Track apron around the court: asphalt with a red/white kerb texture strip.
    const asphalt = kit.canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#7a726a';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 3000; i++) {
            const v = 100 + Math.floor(rng() * 40);
            g.fillStyle = `rgb(${v},${v - 3},${v - 5})`;
            g.fillRect(rng() * w, rng() * h, 1 + rng() * 2, 1 + rng() * 2);
        }
        g.strokeStyle = 'rgba(0,0,0,0.25)';
        g.lineWidth = 2;
        for (let i = 0; i < 5; i++) {
            g.beginPath();
            g.moveTo(rng() * w, rng() * h);
            g.bezierCurveTo(rng() * w, rng() * h, rng() * w, rng() * h, rng() * w, rng() * h);
            g.stroke();
        }
    }, { repeatX: 1, repeatY: 1 });
    if (asphalt) asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping;
    const TRACK = 22;
    const apron = new GeoBatch();
    const outerX = halfW + TRACK;
    const outerZ = halfL + TRACK;
    for (const s of [-1, 1]) {
        apron.add(new THREE.PlaneGeometry(TRACK, outerZ * 2), s * (halfW + TRACK / 2), -0.02, 0, { rx: -Math.PI / 2, uvScale: [TRACK / 10, outerZ / 5] });
        apron.add(new THREE.PlaneGeometry(halfW * 2, TRACK), 0, -0.02, s * (halfL + TRACK / 2), { rx: -Math.PI / 2, uvScale: [halfW / 5, TRACK / 10] });
    }
    const apronMesh = apron.build(new THREE.MeshLambertMaterial({ color: 0xffffff, map: asphalt }));
    if (apronMesh) { apronMesh.receiveShadow = true; ctx.add(apronMesh); }

    // Kerbs, tyre walls, sponsor-board frames, grandstand, pit building, start
    // gantry and the hero mesa: one vertex-coloured batch.
    const s = new GeoBatch({ colors: true });
    const RED = 0xd83a2a;
    const WHITE = 0xf4efe4;
    const STEEL = 0x4a4e56;
    const CONCRETE = 0xcdbda4;
    const kerbStep = 3;
    for (const sx of [-1, 1]) {
        for (let z = -halfL; z < halfL; z += kerbStep) {
            s.add(new THREE.BoxGeometry(1.6, 0.12, kerbStep), sx * (halfW + 1.4), 0.06, z + kerbStep / 2, { color: Math.round(z / kerbStep) % 2 ? RED : WHITE });
        }
    }
    for (const sz of [-1, 1]) {
        for (let x = -halfW; x < halfW; x += kerbStep) {
            s.add(new THREE.BoxGeometry(kerbStep, 0.12, 1.6), x + kerbStep / 2, 0.06, sz * (halfL + 1.4), { color: Math.round(x / kerbStep) % 2 ? RED : WHITE });
        }
    }

    // Grandstand along -x: stepped tiers, roof on columns, back wall.
    const standX = -(outerX + 4);
    const standLen = 150;
    const tiers = 9;
    for (let k = 0; k < tiers; k++) {
        s.add(new THREE.BoxGeometry(2.2, 0.9, standLen), standX - k * 2.2, 0.45 + k * 0.9 + 0.9, 0, { color: k % 2 ? 0xbfae94 : CONCRETE });
    }
    s.add(new THREE.BoxGeometry(tiers * 2.2 + 2, 1.8, standLen + 2), standX - (tiers - 1) * 1.1, 0.9, 0, { color: 0x8a7a66 });
    const backX = standX - tiers * 2.2;
    s.add(new THREE.BoxGeometry(1, 16, standLen + 2), backX, 8, 0, { color: 0x6a5e52 });
    for (let z = -standLen / 2; z <= standLen / 2; z += 15) {
        s.add(new THREE.BoxGeometry(0.6, 15, 0.6), standX + 1.2, 7.5, z, { color: STEEL });
    }
    s.add(new THREE.BoxGeometry(tiers * 2.2 + 6, 0.5, standLen + 6), standX - tiers * 1.1 + 1.5, 16.2, 0, { rz: -0.08, color: 0xf2ede2 });
    s.add(new THREE.BoxGeometry(0.4, 1.4, standLen + 6), standX + 3.9, 15.7, 0, { color: RED });
    for (let z = -standLen / 2; z < standLen / 2; z += 12) {
        s.add(new THREE.BoxGeometry(tiers * 2.2 + 6, 0.1, 6), standX - tiers * 1.1 + 1.52, 16.5, z + 3, { rz: -0.08, color: RED });
    }

    // Pit building along +x: garage block with a control tower at the line.
    const pitX = outerX + 9;
    const pitLen = 150;
    s.add(new THREE.BoxGeometry(14, 7, pitLen), pitX + 7, 3.5, 0, { color: 0xe9e2d4 });
    s.add(new THREE.BoxGeometry(17, 0.6, pitLen + 3), pitX + 6, 7.3, 0, { color: STEEL });
    s.add(new THREE.BoxGeometry(14, 3.2, pitLen - 20), pitX + 8, 9.2, 0, { color: 0xd9cfbd });
    s.add(new THREE.BoxGeometry(10, 22, 12), pitX + 8, 11, 0, { color: 0xe9e2d4 });
    s.add(new THREE.BoxGeometry(12.5, 5, 14.5), pitX + 7.5, 24.5, 0, { color: 0x2b3a4a });
    s.add(new THREE.BoxGeometry(13.5, 0.8, 15.5), pitX + 7.5, 27.4, 0, { color: RED });
    s.add(new THREE.BoxGeometry(0.3, 8, 0.3), pitX + 9, 31.8, 0, { color: STEEL });

    // Start gantry over the line: two lattice pylons outside the court and a
    // beam above the ball's reach (light pods + banner are separate meshes).
    const beamY = Math.max(ctx.arena.bounds?.maxY ?? 30, 24) + 2;
    const gantryX = halfW + 4;
    for (const sx of [-1, 1]) {
        for (const ox of [-1.2, 1.2]) for (const oz of [-1.2, 1.2]) {
            s.add(new THREE.BoxGeometry(0.35, beamY + 2, 0.35), sx * gantryX + ox, (beamY + 2) / 2, oz, { color: 0xd8dde2 });
        }
        for (let y = 3; y < beamY; y += 3.5) {
            s.add(new THREE.BoxGeometry(2.6, 0.18, 0.18), sx * gantryX, y, 1.2, { color: 0xd8dde2 });
            s.add(new THREE.BoxGeometry(2.6, 0.18, 0.18), sx * gantryX, y, -1.2, { color: 0xd8dde2 });
        }
    }
    s.add(new THREE.BoxGeometry(gantryX * 2 + 3, 1.4, 3), 0, beamY + 1, 0, { color: 0xd8dde2 });

    // Tyre walls outside the kerbs: sparse stacks along the corners.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        for (let k = 0; k < 14; k++) {
            const along = k < 7;
            const x = along ? sx * (halfW + 3.6) : sx * (halfW - 4 - (k - 7) * 1.5);
            const z = along ? sz * (halfL - 4 - k * 1.5) : sz * (halfL + 3.6);
            for (let y = 0; y < 3; y++) s.add(new THREE.TorusGeometry(0.5, 0.22, 6, 12), x, 0.22 + y * 0.44, z, { rx: Math.PI / 2, color: y === 1 ? (sz < 0 ? 0xd8452a : 0x2f7fa8) : 0x1d1d20 });
        }
    }

    // Hero mesa: a stepped red butte beyond the pit building (seen from both
    // grids), plus a smaller pair behind the grandstand.
    const strata = [0x9a3f26, 0xb84f2c, 0xcf6a3a, 0xa8462a, 0xe08a52, 0xb04a2a];
    const mesa = (x, z, r, hgt) => {
        const bands = 6;
        for (let k = 0; k < bands; k++) {
            const t = k / bands;
            const r0 = r * (1.18 - t * 0.28);
            const r1 = r * (1.18 - (t + 1 / bands) * 0.28);
            s.add(new THREE.CylinderGeometry(r1, r0, hgt / bands, 11), x, (k + 0.5) * hgt / bands - 2, z, { ry: k * 0.37, color: strata[k] });
        }
        s.add(new THREE.CylinderGeometry(r * 0.86, r * 0.88, 3, 11), x, hgt - 0.5, z, { color: 0xd88050 });
    };
    mesa(halfW + 210, 0, 70, 95);
    mesa(-(halfW + 230), -120, 42, 70);
    mesa(-(halfW + 250), 130, 38, 60);
    // Distant rock spires (cheap, a few only on low).
    for (let i = 0; i < (ctx.tier === 'low' ? 4 : 10); i++) {
        const a = rng() * Math.PI * 2;
        const d = 260 + rng() * 120;
        s.add(new THREE.CylinderGeometry(4 + rng() * 4, 9 + rng() * 6, 30 + rng() * 40, 7), Math.cos(a) * d, 15, Math.sin(a) * d, { color: strata[i % strata.length] });
    }
    const structures = s.build(lit());
    if (structures) { structures.receiveShadow = true; ctx.add(structures); }

    // Signs: one atlas. Sponsor boards on the grandstand fascia and pit roof,
    // a chequered banner on the gantry and garage doors on the pit building.
    const atlas = kit.signAtlas(ctx, 2, 5, 512, 128, (g, i, x, y, w, h) => {
        if (i === 8) {
            // Chequered banner.
            const c = h / 4;
            for (let a = 0; a * c < w; a++) for (let b = 0; b < 4; b++) {
                g.fillStyle = (a + b) % 2 ? '#111' : '#f6f2ea';
                g.fillRect(x + a * c, y + b * c, c, c);
            }
            return;
        }
        if (i === 9) {
            // Garage doors strip.
            g.fillStyle = '#d9d3c6';
            g.fillRect(x, y, w, h);
            for (let d = 0; d < 4; d++) {
                g.fillStyle = '#3a3e46';
                g.fillRect(x + d * w / 4 + 10, y + 16, w / 4 - 20, h - 16);
                g.fillStyle = 'rgba(255,255,255,0.12)';
                for (let r = 0; r < 6; r++) g.fillRect(x + d * w / 4 + 10, y + 22 + r * 18, w / 4 - 20, 3);
                g.fillStyle = d % 2 ? '#d83a2a' : '#2f7fa8';
                g.fillRect(x + d * w / 4 + 10, y + 4, w / 4 - 20, 10);
            }
            return;
        }
        const palette = [['#d83a2a', '#fff'], ['#1b1d22', '#ffd23a'], ['#f4efe4', '#d83a2a'], ['#2f7fa8', '#fff']];
        const [bg, fg] = palette[i % palette.length];
        kit.paintSign(g, x, y, w, h, SPONSORS[i], { bg, fg, border: fg });
    });
    if (atlas.texture) {
        const signs = new GeoBatch();
        const plane = () => new THREE.PlaneGeometry(1, 1);
        // Grandstand fascia (faces +x toward the court).
        for (let k = 0; k < 7; k++) {
            signs.add(plane(), standX + 4.15, 15.7, -60 + k * 20, { ry: Math.PI / 2, sx: 18, sy: 3.6, ...atlas.uv(k % 8) });
        }
        // Low boards along the front of the stand.
        for (let k = 0; k < 7; k++) {
            signs.add(plane(), standX + 1.25, 0.9, -60 + k * 20, { ry: Math.PI / 2, sx: 14, sy: 1.6, ...atlas.uv((k + 3) % 8) });
        }
        // Pit roof boards (face -x) and garage doors.
        for (let k = 0; k < 6; k++) {
            signs.add(plane(), pitX - 0.05, 9.2, -55 + k * 22, { ry: -Math.PI / 2, sx: 18, sy: 3, ...atlas.uv((k + 5) % 8) });
        }
        for (let k = 0; k < 9; k++) {
            signs.add(plane(), pitX - 0.02, 3.2, -64 + k * 16, { ry: -Math.PI / 2, sx: 16, sy: 5.2, ...atlas.uv(9) });
        }
        // Control-tower name and the gantry banner (both faces).
        signs.add(plane(), pitX + 1.2, 18, 0, { ry: -Math.PI / 2, sx: 10, sy: 2.5, ...atlas.uv(0) });
        for (const face of [-1, 1]) {
            for (let x = -gantryX + 6; x < gantryX - 5; x += 10.4) {
                signs.add(plane(), x, beamY - 1.0, face * 1.55, { ry: face < 0 ? Math.PI : 0, sx: 10.4, sy: 2.6, ...atlas.uv(8) });
            }
            signs.add(plane(), 0, beamY + 1, face * 1.52, { ry: face < 0 ? Math.PI : 0, sx: 40, sy: 1.3, ...atlas.uv(0) });
        }
        const signMesh = signs.build(new THREE.MeshBasicMaterial({ color: 0xffffff, map: atlas.texture, side: THREE.DoubleSide }));
        if (signMesh) ctx.add(signMesh);
    }

    // Start lights on the gantry (blink on medium/high) and the crowd.
    const lights = new GeoBatch({ colors: true });
    for (const face of [-1, 1]) {
        for (let k = -2; k <= 2; k++) {
            lights.add(new THREE.SphereGeometry(0.55, 10, 8), k * 2.4, beamY - 3.6, face * 1.2, { color: k === 0 ? 0x5dff6a : 0xff3020 });
        }
    }
    const lightMesh = lights.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx, { mode: 'blink', amp: 0.25, speed: 0.5 }));
    if (lightMesh) ctx.add(lightMesh);

    if (ctx.tier !== 'low') {
        // Crowd: coloured specks on every tier (one batch) + bunting under the roof.
        const crowd = new GeoBatch({ colors: true });
        const shirts = [0xd83a2a, 0x2f7fa8, 0xffd23a, 0xf4efe4, 0x3f9a5a, 0xff7a1a, 0x8a4ab0];
        for (let k = 0; k < tiers; k++) {
            for (let z = -standLen / 2 + 2; z < standLen / 2 - 2; z += 1.6 + rng() * 1.4) {
                if (rng() < 0.28) continue;
                crowd.add(new THREE.BoxGeometry(0.6, 0.9, 0.6), standX - k * 2.2 - 0.3, 1.8 + k * 0.9 + 0.45 + 0.45, z, { color: shirts[Math.floor(rng() * shirts.length)] });
            }
        }
        const crowdMesh = crowd.build(kit.animate(lit(), ctx, { mode: 'bob', amp: 0.08, speed: 6 }));
        if (crowdMesh) ctx.add(crowdMesh);
        const flags = new GeoBatch({ colors: true });
        kit.addBunting(flags, [standX + 3.8, 14.8, -standLen / 2], [standX + 3.8, 14.8, standLen / 2], { count: 60, sag: 1.5, size: 1.1, colors: [RED, WHITE, 0x1b1d22, 0xffd23a] });
        kit.addBunting(flags, [-gantryX, beamY - 0.4, 0], [gantryX, beamY - 0.4, 0], { count: 44, sag: 2.5, size: 1.2, colors: [0x111111, WHITE] });
        const flagMat = kit.animate(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), ctx, { mode: 'wave', amp: 0.25, speed: 3, freq: 0.4 });
        const flagMesh = flags.build(flagMat);
        if (flagMesh) ctx.decor(flagMesh, 'gantry bunting hangs high above the line (no collider)');
    }

    // Tyre bands dressing the bumper columns (the column itself flashes above).
    const bands = [];
    for (const x of [-40, -14, 14, 40]) {
        for (let y = 0; y < 3; y++) bands.push({ x, y: 0.26 + y * 0.5, z: 0, rx: Math.PI / 2, s: 1.15, color: y === 1 ? WHITE : 0x1d1d20 });
    }
    const bandMesh = kit.instanced(new THREE.TorusGeometry(0.92, 0.26, 6, 16), lit(), bands);
    if (bandMesh) ctx.decor(bandMesh, 'tyre bands wrap the ball bumper collider');
}
