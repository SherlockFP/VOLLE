// Skyline Atrium — the 88th-floor sky lobby of a glass tower at night.
// A long marble hall under a truss roof: three mezzanine levels and scissor
// escalators line both sides, rain streams down the end curtain walls and the
// city glows behind them. A gold halo chandelier hangs over the net, visible
// from both spawns.
//
// Zones (per team): spawn lobby -> reception desks -> contested mid (revolving
// doors on the centre lane, planters beside it); flanks carry escalator cars
// (moving 1.3 m platforms, the always-on height option) and travelators
// (speed strips toward mid); sliding lobby screens give moving full cover
// in the back court. With the cover roll on, desks, kiosks and
// planters add cover and the parkour perches a second height option.
// Layout uses instanced landmark styles only (decks/pylons cost ~10 calls each).
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 140;            // court width  (x)
const L = 176;            // court length (z)
const SPAWN_Z = 64;
const SIDE_X = 84;        // mezzanine front edge (outside court + stands)
const END_Z = 104;        // end curtain walls
const ROOF_Y = 46;
const LEVELS = [9.5, 19, 28.5];
// Travelator lanes sit outside the parkour chain (x 30..38 at z +/-32), so a
// boosted run never ends face-first in the perch.
const TRAVEL_X = 44;
// Sliding lobby screens: full-height moving cover so the court is never bare
// when the cover roll is off (70% of matches). Each half has a pair that
// closes toward the centre lane together and never enters it.
const SCREEN_Z = 28;
const SCREEN_X = [8, 24];   // centre travel, |x|; half-width 3 -> 5..27

// Revolving door: two bars through one pivot, a quarter turn apart = 4 wings.
const door = (offset) => ({ type: 'rotatingBarrier', x: 0, z: -20, length: 3.4, radius: 0.5,
    height: 1.4, period: 9, offset, spin: 1, color: 0xffd070 });

const screen = (sx) => ({ type: 'movingCover', halfWidth: 3, halfDepth: 0.5, height: 2.2, period: 14, offset: 0,
    path: [{ x: sx * SCREEN_X[1], z: -SCREEN_Z }, { x: sx * SCREEN_X[0], z: -SCREEN_Z }], color: 0xd8c49a, emissive: 0x2a1e0c });

export default Object.freeze({
    id: 'skyline_atrium',
    name: Object.freeze({ en: 'Skyline Atrium', tr: 'Gökdelen Atriumu' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 20, ceilingHeight: 34,
        floorRed: 0xb4465c, floorBlue: 0x2f78c0, wallColor: 0x9fc4e0,
        skyTop: 0x050a18, skyBottom: 0x1d2448, fogColor: 0x161c30,
        floorMaterial: Object.freeze({ roughness: 0.28, metalness: 0.2, emissiveIntensity: 0.08 }),
        openAir: false, size: 'xxl', weather: 'indoor',
        callouts: Object.freeze(['Halo', 'Revolving Doors', 'Reception', 'Escalators', 'Travelator', 'Screens', 'Kiosks', 'Planters', 'Lobby']),
        gameplay: Object.freeze({
            mechanics: Object.freeze(['revolving-doors', 'escalator-cars', 'sliding-screens', 'travelators', 'reception-desks', 'open-center-lane']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({
        idea: 'sky-lobby',
        blocks: [
            // Low planters hugging the centre lane at mid.
            ...mirrorXZ(10, 8, { halfWidth: 4, halfDepth: 0.8, height: 1.3, style: 'planter' }),
            // Reception desks in front of each spawn lobby (full cover).
            ...mirrorXZ(15, 44, { halfWidth: 4.2, halfDepth: 1.6, height: 2.7, style: 'bunker' }),
            // Kiosk cubes in the half-court diagonals.
            ...mirrorXZ(22, 22, { halfWidth: 1.3, halfDepth: 1.3, height: 1.3, style: 'field-crate' }),
            // Flank planters at mid.
            ...mirrorXZ(50, 8, { halfWidth: 0.8, halfDepth: 4.5, height: 1.3, style: 'planter' })
        ]
    }),
    parkour: Object.freeze({ style: 'pad', body: 0x2a3446, cap: 0xe8c27a, glow: true }),
    weather: Object.freeze({}),
    backdrop: 'city_night',
    theme: Object.freeze({ '--ui-primary': '#e8c27a', '--ui-secondary': '#5fc8ff', '--ui-bg': '#0a0f1c', '--ui-accent': '#ffe3a8' }),
    lighting: Object.freeze({ sun: [0.3, 0.9, 0.3], sunColor: 0xffe4c4, hemiSky: 0x8ea4d8, hemiGround: 0x5a4636,
        hemiIntensity: 0.95, ambient: 0x8a90a8, ambientIntensity: 0.85, fogNear: 110, fogFar: 420 }),
    sky: Object.freeze({ horizonColor: 0x2c2f5c, sun: false, sunColor: 0xcfd8ff, cloudAmount: 0.35, stars: true }),
    presentation: Object.freeze({ exposure: 1.15, sun: 0.95, bloomRadius: 0.24, bloomThreshold: 0.8 }),
    dynamics: Object.freeze([
        // Revolving doors on the centre lane, one per half (mirror spins the other way).
        ...pairZ(door(0)),
        ...pairZ(door(9 / 4)),
        // Escalator cars: ride from the lobby to the flank-mid and back.
        ...pairZ({ type: 'movingPlatform', halfWidth: 2.2, halfDepth: 3.2, height: 1.3, period: 16, offset: 0,
            path: [{ x: -58, z: -62 }, { x: -58, z: -16 }], color: 0xcfd8e4, emissive: 0x1c2a3a }),
        ...pairZ({ type: 'movingPlatform', halfWidth: 2.2, halfDepth: 3.2, height: 1.3, period: 16, offset: 8,
            path: [{ x: 58, z: -62 }, { x: 58, z: -16 }], color: 0xcfd8e4, emissive: 0x1c2a3a }),
        // Lobby screens: brass-framed partitions on floor tracks.
        ...pairZ(screen(-1)),
        ...pairZ(screen(1)),
        // Travelators: speed strips from the back court toward mid.
        ...pairZ({ type: 'speedPad', x: -TRAVEL_X, z: -46, halfWidth: 1.4, halfDepth: 9, dir: { x: 0, z: 1 }, boost: 11, color: 0x5fd8ff }),
        ...pairZ({ type: 'speedPad', x: TRAVEL_X, z: -46, halfWidth: 1.4, halfDepth: 9, dir: { x: 0, z: 1 }, boost: 11, color: 0x5fd8ff })
    ]),
    art: buildSkylineAtrium,
    drawCallBudget: 120
});

// ---------------------------------------------------------------------------
// Scenery (outside the court, plus the halo chandelier above it). Calls:
// floor 1, structure 1, lights 1, glass 1, signs 1, halo 1, court decal 1,
// greenery 1 (medium/high only).
// ---------------------------------------------------------------------------
function buildSkylineAtrium(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const { halfW, halfL } = ctx;
    const tex = (w, h, draw, opts) => kit.canvasTexture(ctx, w, h, draw, opts);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const backX = SIDE_X + 22;

    // --- polished stone floor around the court ---------------------------------
    const marble = tex(256, 256, (g, w, h) => {
        g.fillStyle = '#4a5368'; // darker read as a black void beside the court at night
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 40; i++) {
            g.strokeStyle = `rgba(200,210,235,${0.03 + ctx.rng() * 0.05})`;
            g.lineWidth = 1 + ctx.rng() * 2;
            g.beginPath();
            let x = ctx.rng() * w;
            let y = ctx.rng() * h;
            g.moveTo(x, y);
            for (let k = 0; k < 6; k++) { x += (ctx.rng() - 0.5) * 60; y += ctx.rng() * 40; g.lineTo(x, y); }
            g.stroke();
        }
        g.strokeStyle = 'rgba(232,194,122,0.55)';
        g.lineWidth = 3;
        g.strokeRect(1, 1, w - 2, h - 2);
    }, { repeatX: (backX * 2) / 8, repeatY: (END_Z * 2 + 8) / 8 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(backX * 2, END_Z * 2 + 8),
        new THREE.MeshLambertMaterial({ color: 0xb8c0d0, map: marble }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.04;
    floor.name = 'skyline-floor';
    ctx.add(floor);

    // --- structure: mezzanines, columns, escalators, roof trusses, mullions ----
    const s = new GeoBatch({ colors: true });
    const SLAB = 0xb4bac6;
    const STEEL = 0x3a4352;
    const DARK = 0x1c2230;
    const BRONZE = 0x8a6a3a;
    const runZ = END_Z * 2;
    for (const sx of [-1, 1]) {
        for (const y of LEVELS) {
            s.add(box(backX - SIDE_X, 0.9, runZ), sx * (SIDE_X + backX) / 2, y, 0, { color: SLAB });
            // Frosted balustrade + bronze cap.
            s.add(box(0.12, 1.1, runZ), sx * (SIDE_X + 0.2), y + 1, 0, { color: 0x6f8fa8 });
            s.add(box(0.3, 0.1, runZ), sx * (SIDE_X + 0.2), y + 1.6, 0, { color: BRONZE });
        }
        // Back wall of the shops / offices.
        s.add(box(1, ROOF_Y, runZ), sx * backX, ROOF_Y / 2, 0, { color: 0x262c3a });
        for (const y of [0, ...LEVELS]) {
            for (let z = -END_Z + 6; z <= END_Z - 6; z += 12) s.add(box(0.5, 6.4, 0.5), sx * (backX - 0.9), y + 3.6, z, { color: DARK });
        }
        // Atrium columns full height.
        for (let z = -END_Z + 8; z <= END_Z - 8; z += 24) {
            s.add(new THREE.CylinderGeometry(1.2, 1.2, ROOF_Y, 12), sx * (SIDE_X + 1.5), ROOF_Y / 2, z, { color: 0xe6e8ee });
            s.add(new THREE.CylinderGeometry(1.6, 1.6, 0.6, 12), sx * (SIDE_X + 1.5), 0.3, z, { color: BRONZE });
        }
        // Scissor escalators, floor -> level 1, two per side, mirrored in z.
        for (const sz of [-1, 1]) {
            const run = 20;
            const rise = LEVELS[0];
            const len = Math.hypot(run, rise);
            const ang = -Math.atan2(rise, run) * sz;
            const zc = sz * (40 + run / 2);
            const xc = sx * (halfW + 12);
            s.add(box(2.2, 0.8, len), xc, rise / 2, zc, { rx: ang, color: STEEL });
            for (const side of [-1, 1]) s.add(box(0.15, 1, len), xc + side * 1.1, rise / 2 + 0.7, zc, { rx: ang, color: 0x7f9ab4 });
            // Step treads.
            for (let k = 0; k < 18; k++) {
                const t = (k + 0.5) / 18;
                s.add(box(2, 0.2, 0.5), xc, rise * t + 0.45, sz * (40 + run * t), { color: 0x9aa4b4 });
            }
        }
    }
    // Roof trusses + ridge beams.
    for (let z = -END_Z; z <= END_Z; z += 13) {
        s.add(box(backX * 2, 1.2, 0.6), 0, ROOF_Y, z, { color: STEEL });
        s.add(box(backX * 2, 0.3, 0.3), 0, ROOF_Y - 2.4, z, { color: STEEL });
    }
    for (const x of [-60, -30, 0, 30, 60]) s.add(box(0.6, 0.8, runZ), x, ROOF_Y + 0.4, 0, { color: STEEL });
    // End curtain-wall mullions + transoms.
    for (const sz of [-1, 1]) {
        for (let x = -backX; x <= backX; x += 7) s.add(box(0.5, ROOF_Y, 0.6), x, ROOF_Y / 2, sz * END_Z, { color: DARK });
        for (let y = 0.4; y <= ROOF_Y; y += 7.5) s.add(box(backX * 2, 0.35, 0.6), 0, y, sz * END_Z, { color: DARK });
        // Reception counter + lounge sofas behind each baseline.
        s.add(box(30, 1.2, 2), 0, 0.6, sz * (halfL + 11), { color: 0xe8e4dc });
        s.add(box(30.4, 0.12, 2.3), 0, 1.25, sz * (halfL + 11), { color: BRONZE });
        for (const x of [-34, -22, 22, 34]) s.add(box(6, 0.8, 2.2), x, 0.4, sz * (halfL + 13), { color: 0x3a3048 });
    }
    // Halo cables to the roof (thin) are part of the halo mesh below.
    const structure = s.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    structure.name = 'skyline-structure';
    ctx.add(structure);

    // --- light strips, shop windows, escalator handrails (one emissive batch) --
    const l = new GeoBatch({ colors: true });
    const WARM = 0xffd9a0;
    const COOL = 0x7fe0ff;
    // Shop glass is dim (it should read as lit interiors, not white cards);
    // a bright fascia strip on top carries each tenant's colour.
    const shopTints = [[0x6a5236, 0xffc878], [0x2e4c66, 0x7fd8ff], [0x5a3450, 0xff8ac8], [0x3a5640, 0x9fffb0], [0x5c5040, 0xfff0d0]];
    for (const sx of [-1, 1]) {
        for (const [i, y] of LEVELS.entries()) {
            l.add(box(0.15, 0.18, runZ), sx * (SIDE_X - 0.05), y - 0.5, 0, { color: i === 1 ? COOL : WARM });
            l.add(box(0.12, 0.06, runZ), sx * (SIDE_X + 0.2), y + 1.68, 0, { color: 0xfff0d0 });
        }
        // Lit shop / office fronts on every level, ground floor too.
        for (const y of [0, ...LEVELS]) {
            for (let z = -END_Z + 6; z < END_Z - 6; z += 12) {
                const [glass, fascia] = shopTints[Math.floor(ctx.rng() * shopTints.length)];
                l.add(box(0.2, 5, 9), sx * (backX - 0.6), y + 3.4, z + 6, { color: glass });
                l.add(box(0.25, 0.7, 9), sx * (backX - 0.7), y + 6.4, z + 6, { color: fascia });
            }
        }
        for (const sz of [-1, 1]) {
            const run = 20;
            const rise = LEVELS[0];
            const ang = -Math.atan2(rise, run) * sz;
            for (const side of [-1, 1]) {
                l.add(box(0.12, 0.12, Math.hypot(run, rise)), sx * (halfW + 12) + side * 1.1, rise / 2 + 1.25, sz * (40 + run / 2), { rx: ang, color: COOL });
            }
        }
    }
    // Skylight strips along the trusses + a warm ring of downlights per bay.
    for (let z = -END_Z; z <= END_Z; z += 13) l.add(box(backX * 2 - 4, 0.12, 0.2), 0, ROOF_Y - 0.7, z, { color: 0xcfe4ff });
    for (const sz of [-1, 1]) {
        // Glowing door header above each lobby.
        l.add(box(32, 0.3, 0.3), 0, 3.2, sz * (halfL + 10), { color: WARM });
        // Aircraft-warning red dots on the end mullions (night tower feel).
        for (let x = -backX + 7; x < backX; x += 14) l.add(box(0.5, 0.5, 0.2), x, ROOF_Y - 1, sz * (END_Z - 0.4), { color: 0xff4040 });
    }
    const lights = l.build(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    lights.name = 'skyline-lights';
    ctx.add(lights);

    // --- rain-streaked curtain walls (ends) -----------------------------------
    // Canvas x runs DOWN the glass (uv swapped below) so the art 'scroll' mode,
    // which pans u, makes the streaks run.
    const rain = tex(512, 256, (g, w, h) => {
        g.fillStyle = 'rgba(70,100,150,0.16)';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) {
            const y = ctx.rng() * h;
            const x = ctx.rng() * w;
            const len = 20 + ctx.rng() * 120;
            const grad = g.createLinearGradient(x, 0, x + len, 0);
            grad.addColorStop(0, 'rgba(210,228,255,0)');
            grad.addColorStop(1, `rgba(210,228,255,${0.25 + ctx.rng() * 0.4})`);
            g.fillStyle = grad;
            g.fillRect(x, y, len, 1 + (ctx.rng() < 0.2 ? 1 : 0));
            g.fillStyle = 'rgba(235,245,255,0.55)';
            g.fillRect(x + len, y - 1, 2, 3);
        }
    }, { repeatX: 1, repeatY: 1 });
    if (rain) rain.wrapS = rain.wrapT = THREE.RepeatWrapping;
    const gb = new GeoBatch();
    for (const sz of [-1, 1]) {
        gb.add(new THREE.PlaneGeometry(backX * 2, ROOF_Y), 0, ROOF_Y / 2, sz * (END_Z - 0.1), { ry: sz < 0 ? 0 : Math.PI, uvScale: [backX / 18, ROOF_Y / 22] });
    }
    const glass = gb.build(kit.animate(new THREE.MeshBasicMaterial({
        color: 0x9fc4ff, map: rain, transparent: true, opacity: 0.85, depthWrite: false
    }), ctx, { mode: 'scroll', speed: -0.12 }));
    const uv = glass.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
    glass.name = 'skyline-glass';
    ctx.add(glass);

    // --- signage (one atlas) ---------------------------------------------------
    const SIGNS = [
        ['SKYLINE', { bg: 'rgba(8,12,24,0.9)', fg: '#ffe3a8', glow: '#e8c27a', sub: 'SKY LOBBY  ·  LEVEL 88' }],
        ['L89 · SKY LOUNGE', { bg: 'rgba(8,12,24,0.85)', fg: '#bfe8ff', glow: '#5fc8ff' }],
        ['L90 · OBSERVATION', { bg: 'rgba(8,12,24,0.85)', fg: '#ffe3a8', glow: '#e8c27a' }],
        ['L91 · BOARDROOMS', { bg: 'rgba(8,12,24,0.85)', fg: '#ffc0d8', glow: '#ff7ab0' }],
        ['RECEPTION', { bg: 'rgba(20,16,10,0.9)', fg: '#ffe3a8', border: '#e8c27a' }],
        ['◀ ESCALATORS ▶', { bg: 'rgba(8,12,24,0.85)', fg: '#7fe0ff' }],
        ['RED WING', { bg: 'rgba(60,10,20,0.9)', fg: '#ff9aa8', border: '#ff5a70' }],
        ['BLUE WING', { bg: 'rgba(10,24,60,0.9)', fg: '#9fd0ff', border: '#4aa0ff' }]
    ];
    const atlas = kit.signAtlas(ctx, 2, 4, 512, 128, (g, i, x, y, w, h) => kit.paintSign(g, x, y, w, h, SIGNS[i][0], SIGNS[i][1]));
    const sg = new GeoBatch();
    const sign = (i, w, h, x, y, z, ry) => sg.add(new THREE.PlaneGeometry(w, h), x, y, z, { ry, ...atlas.uv(i) });
    for (const sz of [-1, 1]) {
        const ry = sz < 0 ? 0 : Math.PI;
        const zIn = sz * (END_Z - 1.2);
        sign(0, 40, 10, 0, 22, zIn, ry);                                  // landmark wordmark, seen from the far spawn
        sign(4, 14, 3.5, 0, 5, sz * (halfL + 9.8), ry);                    // reception over the lobby door
        sign(sz < 0 ? 6 : 7, 16, 4, 0, 11, zIn, ry);
    }
    for (const sx of [-1, 1]) {
        const ry = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
        for (const z of [-48, 48]) {
            LEVELS.forEach((y, k) => sign(1 + k, 14, 3.5, sx * (SIDE_X - 0.3), y - 1.8, z, ry));
            sign(5, 10, 2.5, sx * (halfW + 12), LEVELS[0] + 3.5, z * 1.05, ry);
        }
    }
    const signs = sg.build(new THREE.MeshBasicMaterial({ map: atlas.texture, transparent: true }));
    if (signs) { signs.name = 'skyline-signs'; ctx.add(signs); }

    // --- the halo: gold ring chandelier over the net (landmark) ---------------
    const h = new GeoBatch({ colors: true });
    const HALO_Y = 26;
    h.add(new THREE.TorusGeometry(16, 0.5, 8, 72), 0, HALO_Y, 0, { rx: Math.PI / 2, color: 0xffd58a });
    h.add(new THREE.TorusGeometry(10, 0.35, 8, 56), 0, HALO_Y + 3, 0, { rx: Math.PI / 2, color: 0x9fe8ff });
    h.add(new THREE.TorusGeometry(4, 0.3, 6, 32), 0, HALO_Y + 5.5, 0, { rx: Math.PI / 2, color: 0xffe9c0 });
    for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const drop = 1.5 + ((i * 7) % 5) * 0.7;
        h.add(box(0.14, drop, 0.14), Math.cos(a) * 16, HALO_Y - drop / 2, Math.sin(a) * 16, { color: i % 2 ? 0xfff2d0 : 0xffc870 });
    }
    // Hangers to the roof: six on the outer ring, three each on the inner rings.
    for (const [r, y, n] of [[16, HALO_Y, 6], [10, HALO_Y + 3, 3], [4, HALO_Y + 5.5, 3]]) {
        for (let i = 0; i < n; i++) {
            const a = ((i + 0.5) / n) * Math.PI * 2;
            const cable = ROOF_Y - y;
            h.add(box(0.06, cable, 0.06), Math.cos(a) * r, y + cable / 2, Math.sin(a) * r, { color: 0x6a6a70 });
        }
    }
    const halo = h.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx, { mode: 'pulse', amp: 0.75, speed: 1.2, freq: 0.15 }));
    halo.name = 'skyline-halo';
    ctx.decor(halo, 'hanging halo chandelier 26 m up; light sculpture, no collision');

    // --- court inlay: tile seams, brass compass, lobby lettering ------------------
    kit.courtDecal(ctx, (g, w, hh, ppm) => {
        const cx = w / 2;
        const cy = hh / 2;
        g.strokeStyle = 'rgba(255,255,255,0.07)';
        g.lineWidth = Math.max(1, ppm * 0.06);
        for (let x = 0; x <= W; x += 4) { g.beginPath(); g.moveTo(x * ppm, 0); g.lineTo(x * ppm, hh); g.stroke(); }
        for (let z = 0; z <= L; z += 4) { g.beginPath(); g.moveTo(0, z * ppm); g.lineTo(w, z * ppm); g.stroke(); }
        g.strokeStyle = 'rgba(232,194,122,0.55)';
        g.lineWidth = ppm * 0.25;
        for (const r of [12, 16]) { g.beginPath(); g.arc(cx, cy, r * ppm, 0, Math.PI * 2); g.stroke(); }
        g.fillStyle = 'rgba(232,194,122,0.35)';
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const r = (i % 2 ? 7 : 11) * ppm;
            g.beginPath();
            g.moveTo(cx, cy);
            g.lineTo(cx + Math.cos(a - 0.12) * 2 * ppm, cy + Math.sin(a - 0.12) * 2 * ppm);
            g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
            g.lineTo(cx + Math.cos(a + 0.12) * 2 * ppm, cy + Math.sin(a + 0.12) * 2 * ppm);
            g.closePath();
            g.fill();
        }
        // Floor guides for the dynamics: brass rings under the revolving
        // doors, dashed lanes for the escalator cars, cyan travelator beds.
        const at = (x, z) => [cx + x * ppm, cy + z * ppm];
        for (const sz of [-1, 1]) {
            const [dx, dz] = at(0, sz * 20);
            g.strokeStyle = 'rgba(255,208,112,0.75)';
            g.lineWidth = ppm * 0.3;
            g.beginPath(); g.arc(dx, dz, 3.9 * ppm, 0, Math.PI * 2); g.stroke();
            g.fillStyle = 'rgba(255,208,112,0.14)';
            g.beginPath(); g.arc(dx, dz, 3.9 * ppm, 0, Math.PI * 2); g.fill();
            for (const sx of [-1, 1]) {
                g.strokeStyle = 'rgba(207,216,228,0.5)';
                g.lineWidth = ppm * 0.2;
                g.setLineDash([ppm * 1.5, ppm * 1.2]);
                for (const edge of [-2.6, 2.6]) {
                    const [x0, z0] = at(sx * 58 + edge, sz * 13);
                    const [, z1] = at(0, sz * 65);
                    g.beginPath(); g.moveTo(x0, z0); g.lineTo(x0, z1); g.stroke();
                }
                g.setLineDash([]);
                // Brass floor track under each sliding screen.
                const [rx0, rz] = at(sx * (SCREEN_X[0] - 3.4), sz * SCREEN_Z);
                const [rx1] = at(sx * (SCREEN_X[1] + 3.4), 0);
                g.fillStyle = 'rgba(232,194,122,0.5)';
                g.fillRect(Math.min(rx0, rx1), rz - 0.7 * ppm, Math.abs(rx1 - rx0), 1.4 * ppm);
                const [tx, tz] = at(sx * TRAVEL_X, sz * 46);
                g.fillStyle = 'rgba(95,216,255,0.12)';
                g.fillRect(tx - 1.9 * ppm, tz - 9.5 * ppm, 3.8 * ppm, 19 * ppm);
            }
        }
        // Brass border bands near each baseline + lobby lettering.
        g.fillStyle = 'rgba(232,194,122,0.4)';
        for (const z of [6, L - 6.5]) g.fillRect(4 * ppm, z * ppm, (W - 8) * ppm, 0.5 * ppm);
        g.font = `900 ${Math.round(ppm * 5)}px Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = 'rgba(255,240,210,0.22)';
        g.fillText('SKYLINE · L88', cx, 12 * ppm);
        g.save();
        g.translate(cx, hh - 12 * ppm);
        g.rotate(Math.PI);
        g.fillText('SKYLINE · L88', 0, 0);
        g.restore();
    }, { opacity: 0.9 });

    // --- greenery on the mezzanines + lobby (medium/high) ------------------------
    if (ctx.tier === 'low') return;
    const trees = [];
    for (const sx of [-1, 1]) {
        for (const y of [0, ...LEVELS]) {
            for (let z = -END_Z + 14; z < END_Z - 8; z += 16) {
                trees.push({ x: sx * (SIDE_X + 4), y: y + 1.6 + (y ? 0.5 : 0), z: z + (y % 2) * 4, sx: 1.6, sy: 2, sz: 1.6, color: ctx.rng() < 0.5 ? 0x3f7a4a : 0x2f6a5a });
            }
        }
    }
    for (const sz of [-1, 1]) for (const x of [-46, -40, 40, 46]) trees.push({ x, y: 1.8, z: sz * (halfL + 12), s: 1.8, color: 0x3f7a4a });
    const green = kit.instanced(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), trees);
    if (green) { green.name = 'skyline-greenery'; ctx.add(green); }
}
