// Steelframe Site — the open 42nd floor of a tower under construction, at
// sunset. Concrete pour blocks and pallet stacks hold mid; a crane-slung cargo
// pallet sweeps across each front court; hoist decks on the wings are reached
// from launch pads; gusts at the open edges bend throws down the flanks.
// Landmark: a tower crane standing over the east edge, jib across the sky.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 150;
const L = 170;
const SPAWN_Z = 62;

const STEEL = 0xc2482a;      // red-oxide primed steel
const CRANE = 0xf2b51c;      // crane yellow
const CONCRETE = 0x9c968c;

export default Object.freeze({
    id: 'steelframe_site',
    name: Object.freeze({ en: 'Steelframe Site', tr: 'Çelik İskelet Şantiyesi' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 14, ceilingHeight: 0,
        floorRed: 0xc8603a, floorBlue: 0x3a6fb8, wallColor: 0xf2b51c,
        skyTop: 0x3a3c8a, skyBottom: 0xd89a8a, fogColor: 0xc8968c,
        floorMaterial: Object.freeze({ roughness: 0.85, metalness: 0.05, emissiveIntensity: 0.05 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['crane-pallet', 'edge-gusts', 'cabin-launch-pads', 'pour-cover']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    // Quadrant (+x, +z) shown; mirrorXZ copies it to the other wing and team.
    layout: () => ({
        idea: 'site-floor',
        blocks: [
            // Contested mid: waist-high pour barriers and cement pallets.
            ...mirrorXZ(9, 6, { halfWidth: 2.4, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(22, 10, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' }),
            ...mirrorXZ(36, 7, { halfWidth: 2.6, halfDepth: 1.6, height: 2.65, style: 'bunker' }),
            ...mirrorXZ(54, 11, { halfWidth: 1.2, halfDepth: 1.2, height: 1.25, style: 'field-crate' }),
            // Flank crates (the wing's height option is the hoist deck below).
            ...mirrorXZ(48, 44, { halfWidth: 1.6, halfDepth: 1.0, height: 1.36, style: 'crate-stack' }),
            ...mirrorXZ(20, 32, { halfWidth: 2.2, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            // Back court: cover in front of the spawn row.
            ...mirrorXZ(12, 47, { halfWidth: 3.05, halfDepth: 1.25, height: 2.6, style: 'container' }),
            ...mirrorXZ(36, 56, { halfWidth: 1.6, halfDepth: 1.0, height: 1.36, style: 'crate-stack' }),
            ...mirrorXZ(54, 64, { halfWidth: 2.4, halfDepth: 1.6, height: 2.65, style: 'bunker' })
        ],
        columns: mirrorXZ(68, 76, { radius: 0.8, height: 7, style: 'mast' })
    }),
    parkour: Object.freeze({ style: 'container', body: 0x5a6068, cap: CRANE }),
    weather: Object.freeze({ rain: 0.12 }),
    backdrop: 'city_high',
    lighting: Object.freeze({
        sun: [-0.78, 0.3, 0.22], sunColor: 0xffb27a, hemiSky: 0xc8d0ff, hemiGround: 0x7a6058,
        hemiIntensity: 0.75, ambient: 0xc0b0c0, ambientIntensity: 0.6, fogNear: 160, fogFar: 620
    }),
    sky: Object.freeze({ horizonColor: 0xffb878, sun: true, sunColor: 0xffb46a, cloudAmount: 0.4 }),
    presentation: Object.freeze({ exposure: 1.06, sun: 1.7, bloomRadius: 0.2, bloomThreshold: 0.8 }),
    theme: Object.freeze({ '--ui-primary': '#f2b51c', '--ui-secondary': '#e2683a', '--ui-bg': '#181420', '--ui-accent': '#ffd38a' }),
    dynamics: Object.freeze([
        // Crane-slung cargo pallet: slow sweep across each front court.
        ...pairZ({ type: 'movingCover', halfWidth: 2.4, halfDepth: 1.5, height: 2.3, period: 14,
            path: [{ x: -28, z: -18 }, { x: 28, z: -18 }], color: 0xd8902c, emissive: 0x2a1404 }),
        // Edge gusts on the open flanks, blowing in toward the court. Square on
        // purpose: the runtime turns the wind mesh to face its push, so a
        // non-square zone pushed along x draws rotated 90 degrees off its
        // real (unrotated) footprint. Kept clear of the hoist-deck lanes.
        ...pairZ({ type: 'windZone', x: 67, z: -48, halfWidth: 7, halfDepth: 7, push: { x: -3.2, z: 0 } }),
        ...pairZ({ type: 'windZone', x: -67, z: -48, halfWidth: 7, halfDepth: 7, push: { x: 3.2, z: 0 } }),
        // Material hoist decks on the wings: slow shuttle along the edge, top
        // always standable. Dynamics (not layout) so the height option exists
        // even when the per-match cover roll leaves the static cover out.
        ...pairZ({ type: 'movingPlatform', halfWidth: 1.6, halfDepth: 3, height: 2.6, period: 12,
            path: [{ x: 62, z: -25 }, { x: 62, z: -35 }], color: CRANE, emissive: 0x2a1c00 }),
        ...pairZ({ type: 'movingPlatform', halfWidth: 1.6, halfDepth: 3, height: 2.6, period: 12,
            path: [{ x: -62, z: -25 }, { x: -62, z: -35 }], color: CRANE, emissive: 0x2a1c00 }),
        // Launch pads onto the hoist decks.
        ...pairZ({ type: 'jumpPad', x: 56, z: -30, impulse: 14, color: 0x6dff8a }),
        ...pairZ({ type: 'jumpPad', x: -56, z: -30, impulse: 14, color: 0x6dff8a })
    ]),
    art: buildSiteArt,
    drawCallBudget: 120
});

// --- scenery (outside the court) -------------------------------------------------
// Five draw calls: one merged steel/concrete batch, safety netting, sign atlas,
// blinking crane beacons, and the poured-concrete court decal.
function buildSiteArt(ctx, kit) {
    const { THREE } = kit;
    const { halfW, halfL } = ctx;
    const steel = new kit.GeoBatch({ colors: true });
    const box = (x, y, z, sx, sy, sz, color, opts = {}) => steel.add(new THREE.BoxGeometry(1, 1, 1), x, y, z, { sx, sy, sz, color, ...opts });
    // I-beam: two flanges + web; axis 'y' (column), 'x' or 'z' (girder).
    const ibeam = (x, y, z, len, axis, color = STEEL, d = 0.55) => {
        if (axis === 'y') {
            box(x, y, z, d, len, 0.08, color);
            for (const s of [-1, 1]) box(x, y, z + s * d / 2, d, len, 0.07, color);
            box(x, y, z, 0.07, len, d, color);
        } else if (axis === 'x') {
            for (const s of [-1, 1]) box(x, y + s * d / 2, z, len, 0.07, d, color);
            box(x, y, z, len, d, 0.07, color);
        } else {
            for (const s of [-1, 1]) box(x, y + s * d / 2, z, d, 0.07, len, color);
            box(x, y, z, 0.07, d, len, color);
        }
    };

    // Floor slab beyond the court, out to the building edge, with a dark
    // drop-off face so the tower edge reads against the city far below.
    const edge = 12;
    const outerW = halfW + edge;
    const outerL = halfL + edge;
    for (const s of [-1, 1]) {
        box(s * (halfW + edge / 2), -0.35, 0, edge, 0.7, outerL * 2, CONCRETE);
        box(0, -0.35, s * (halfL + edge / 2), halfW * 2, 0.7, edge, CONCRETE);
        box(s * outerW, -2.2, 0, 0.6, 4.4, outerL * 2, 0x5a5654);
        box(0, -2.2, s * outerL, outerW * 2, 4.4, 0.6, 0x5a5654);
        // Yellow toe-board along the open edge.
        box(s * (outerW - 0.3), 0.18, 0, 0.12, 0.36, outerL * 2, CRANE);
        box(0, 0.18, s * (outerL - 0.3), outerW * 2, 0.36, 0.12, CRANE);
    }

    // Perimeter steel frame: columns at the slab edge rising to the next floor
    // (girder ring at 14 m and 26 m), rebar starters on top.
    const colsX = [];
    for (let z = -outerL; z <= outerL + 0.1; z += outerL / 5) colsX.push(z);
    const colsZ = [];
    for (let x = -outerW; x <= outerW + 0.1; x += outerW / 4) colsZ.push(x);
    const column = (x, z) => {
        ibeam(x, 13, z, 26, 'y');
        box(x, 0.3, z, 1.4, 0.6, 1.4, 0x6a6660);
        for (let k = 0; k < 4; k++) box(x + (k % 2 ? 0.25 : -0.25), 27.2, z + (k < 2 ? 0.25 : -0.25), 0.06, 2.4, 0.06, 0x7a4a2e);
    };
    for (const s of [-1, 1]) {
        for (const z of colsX) column(s * (outerW - 0.8), z);
        for (const x of colsZ.slice(1, -1)) column(x, s * (outerL - 0.8));
        for (const y of [14, 26]) {
            ibeam(s * (outerW - 0.8), y, 0, outerL * 2, 'z');
            ibeam(0, y, s * (outerL - 0.8), outerW * 2, 'x');
        }
    }
    // Cross girders of the floor above, spanning only the slab margin.
    for (const s of [-1, 1]) {
        for (const z of colsX) ibeam(s * (halfW + edge / 2 - 0.4), 26, z, edge - 1.6, 'x', 0x9a3c24);
    }

    // Scaffold towers at the four corners: tube frame, plank decks, toe boards.
    const scaffold = (cx, cz) => {
        const w = 6;
        const d = 4;
        const h = 22;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(cx + sx * w / 2, h / 2, cz + sz * d / 2, 0.14, h, 0.14, 0xb8bcc2);
        for (let y = 2; y <= h; y += 2) {
            for (const sz of [-1, 1]) box(cx, y, cz + sz * d / 2, w, 0.1, 0.1, 0xb8bcc2);
            for (const sx of [-1, 1]) box(cx + sx * w / 2, y, cz, 0.1, 0.1, d, 0xb8bcc2);
            if (y % 4 === 0) {
                box(cx, y - 0.05, cz, w - 0.2, 0.08, d - 0.2, 0x9a7444);
                box(cx, y + 0.15, cz - d / 2, w, 0.3, 0.05, CRANE);
            }
        }
        // Diagonal ledger braces.
        const diag = Math.hypot(w, 4);
        for (let y = 2; y < h; y += 4) box(cx, y + 2, cz + d / 2, diag, 0.08, 0.08, 0xd0d4da, { rz: Math.atan2(4, w) });
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) scaffold(sx * (halfW + 6), sz * (halfL + 5));

    // Material stacks on the slab margin: rebar bundles, formwork ply, drums.
    for (const s of [-1, 1]) {
        for (const z of [-50, -18, 18, 50]) {
            for (let k = 0; k < 6; k++) box(s * (halfW + 4 + k * 0.18), 0.25 + (k % 2) * 0.12, z, 0.1, 0.1, 9, 0x7a4a2e);
            box(s * (halfW + 8), 0.6, z + 6, 2.4, 1.2, 1.4, 0xc9a26a);
            box(s * (halfW + 8), 1.22, z + 6, 2.42, 0.06, 1.42, 0x8a6a3c);
        }
    }

    // Tower crane: lattice mast from the street, slewing deck, long jib out
    // over the court, counter-jib with ballast, A-frame tie lines.
    const crane = (cx, cz, ry, height, jib, counter, hookAt = jib * 0.62, hookY = height - 16, load = false) => {
        const rot = (u, v) => ({ x: cx + u * Math.cos(ry) - v * Math.sin(ry), z: cz + u * Math.sin(ry) + v * Math.cos(ry) });
        const base = -70;
        const m = 2.2;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(cx + sx * m / 2, (base + height) / 2, cz + sz * m / 2, 0.22, height - base, 0.22, CRANE);
        const diag = Math.hypot(m, 3);
        for (let y = base; y < height; y += 3) {
            for (const s of [-1, 1]) {
                box(cx, y, cz + s * m / 2, m, 0.12, 0.12, CRANE);
                box(cx + s * m / 2, y, cz, 0.12, 0.12, m, CRANE);
                box(cx, y + 1.5, cz + s * m / 2, diag, 0.1, 0.1, CRANE, { rz: s * Math.atan2(3, m) });
                box(cx + s * m / 2, y + 1.5, cz, 0.1, 0.1, diag, CRANE, { rx: s * Math.atan2(3, m) });
            }
        }
        // Slewing unit + operator cab.
        box(cx, height + 1, cz, 3.4, 2, 3.4, 0x3a3e44);
        const cab = rot(-1.2, 2.2);
        box(cab.x, height + 0.4, cab.z, 2, 2.4, 1.8, CRANE, { ry: -ry });
        box(cab.x, height + 0.8, cab.z, 2.04, 0.9, 1.84, 0x2a3e52, { ry: -ry });
        // Jib (triangular truss, drawn as 3 chords + verticals) and counter-jib.
        const chord = (u0, u1, v, y, color = CRANE) => {
            const a = rot((u0 + u1) / 2, v);
            box(a.x, y, a.z, Math.abs(u1 - u0), 0.16, 0.16, color, { ry: -ry });
        };
        const top = height + 2;
        chord(-jib, 0, -0.9, top, CRANE);
        chord(-jib, 0, 0.9, top, CRANE);
        chord(-jib, 0, 0, top + 1.6, CRANE);
        for (let u = -jib; u <= 0; u += 4) {
            const p = rot(u, 0);
            box(p.x, top + 0.8, p.z, 0.1, 1.6, 1.8, CRANE, { ry: -ry });
        }
        chord(0, counter, -1.1, top, 0xd8a018);
        chord(0, counter, 1.1, top, 0xd8a018);
        for (let u = 2; u <= counter; u += 3) {
            const p = rot(u, 0);
            box(p.x, top, p.z, 0.12, 0.12, 2.2, 0xd8a018, { ry: -ry });
        }
        const ballast = rot(counter - 2.5, 0);
        box(ballast.x, top - 1.6, ballast.z, 3.4, 3, 2.6, 0x8a8680, { ry: -ry });
        // A-frame apex + tie bars to the jib and counter-jib ends.
        box(cx, top + 4, cz, 0.3, 8, 0.3, CRANE);
        for (const [u, len] of [[-jib * 0.55, jib * 0.55], [counter, counter]]) {
            const mid = rot(u / 2, 0);
            const drop = top + 8 - (top + 1.6);
            const ang = Math.atan2(drop, Math.abs(u));
            box(mid.x, top + 1.6 + drop / 2, mid.z, Math.hypot(len, drop), 0.06, 0.06, 0x2a2a2a,
                { ry: -ry, rz: u < 0 ? -ang : ang });
        }
        // Trolley + hook block hanging over the court.
        const trolley = rot(-hookAt, 0);
        const drop = top - hookY;
        box(trolley.x, top - 0.4, trolley.z, 1.6, 0.6, 2.2, 0x3a3e44, { ry: -ry });
        for (const s of [-0.25, 0.25]) box(trolley.x + s, top - drop / 2, trolley.z, 0.06, drop, 0.06, 0x222222);
        box(trolley.x, hookY - 0.6, trolley.z, 1.1, 1.4, 0.7, 0xe0402a);
        if (load) {
            // A bundle of girders on slings: the landmark hanging over mid.
            for (const s of [-1, 1]) box(trolley.x + s * 3, hookY - 3, trolley.z, 0.05, 4.6, 0.05, 0x222222, { rz: -s * 0.55 });
            for (let k = 0; k < 3; k++) ibeam(trolley.x, hookY - 5.4 - k * 0.6, trolley.z + (k - 1) * 0.6, 14, 'x', STEEL, 0.5);
        }
        return [rot(-jib, 0), rot(counter, 0), { x: cx, z: cz }].map((p, i) => ({ x: p.x, y: i === 2 ? top + 8.3 : top + 0.4, z: p.z }));
    };
    const beacons = [
        ...crane(halfW + 32, 0, 0, 64, 110, 32, halfW + 32, 30, true),
        ...crane(-(halfW + 40), halfL * 0.2, Math.PI * 0.62, 52, 70, 24)
    ];

    const batchMesh = steel.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (batchMesh) {
        batchMesh.name = 'steelframe-structure';
        // The crane jibs and hook block cross the sky above the court.
        ctx.decor(batchMesh, 'crane jib and hook high above the play volume');
    }

    // Aircraft-warning beacons on the cranes (GPU blink, no JS per frame).
    const beaconMat = kit.animate(new THREE.MeshBasicMaterial({ color: 0xff2a1a }), ctx, { mode: 'blink', speed: 0.8, amp: 0.15 });
    const lights = kit.instanced(new THREE.SphereGeometry(0.55, 8, 6), beaconMat, beacons.map(p => ({ ...p, s: 1 })));
    if (lights) { lights.name = 'steelframe-beacons'; ctx.decor(lights, 'beacons on the crane'); }

    // Warm site work-lamps on every edge column, lit for the dusk shift.
    const lamps = [];
    for (const s of [-1, 1]) {
        for (const z of colsX) lamps.push({ x: s * (outerW - 1.6), y: 12.6, z, sx: 0.5, sy: 0.7, sz: 1.6 });
        for (const x of colsZ.slice(1, -1)) lamps.push({ x, y: 12.6, z: s * (outerL - 1.6), sx: 1.6, sy: 0.7, sz: 0.5 });
    }
    const lampMesh = kit.instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }), lamps);
    if (lampMesh) { lampMesh.name = 'steelframe-lamps'; ctx.add(lampMesh); }

    // Safety netting between the edge columns (alpha-tested, no sorting).
    const netTex = kit.canvasTexture(ctx, 128, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.strokeStyle = 'rgba(40,170,120,1)';
        g.lineWidth = 5;
        for (let i = 0; i <= 8; i++) {
            g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8, h); g.stroke();
            g.beginPath(); g.moveTo(0, i * h / 8); g.lineTo(w, i * h / 8); g.stroke();
        }
    }, { repeatX: 1, repeatY: 1 });
    if (netTex) {
        netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
        const net = new kit.GeoBatch();
        const netH = 8;
        for (const s of [-1, 1]) {
            net.add(new THREE.PlaneGeometry(outerL * 2, netH), s * (outerW - 0.2), 0.4 + netH / 2, 0, { ry: Math.PI / 2, uvScale: [outerL * 2 / 6, netH / 6] });
            net.add(new THREE.PlaneGeometry(outerW * 2, netH), 0, 0.4 + netH / 2, s * (outerL - 0.2), { uvScale: [outerW * 2 / 6, netH / 6] });
        }
        const netMesh = net.build(new THREE.MeshLambertMaterial({ map: netTex, alphaTest: 0.4, side: THREE.DoubleSide }));
        if (netMesh) { netMesh.name = 'steelframe-netting'; ctx.add(netMesh); }
    }

    // Site signage: one atlas, hung on the scaffolds and the end netting.
    const signs = kit.signAtlas(ctx, 2, 2, 512, 192, (g, i, x, y, w, h) => {
        const styles = [
            ['LEVEL 42', { bg: '#f2b51c', fg: '#1a1a1a', border: '#1a1a1a', sub: 'STEELFRAME TOWER' }],
            ['HARD HAT AREA', { bg: '#1f5fa8', fg: '#ffffff', border: '#ffffff', sub: 'PPE BEYOND THIS POINT' }],
            ['OPEN EDGE', { bg: '#d8362a', fg: '#ffffff', border: '#ffd23a', sub: 'KEEP BEHIND THE NETTING' }],
            ['STEELFRAME', { bg: '#202428', fg: '#f2b51c', border: '#f2b51c', sub: 'TOPPING OUT SOON' }]
        ];
        const [text, style] = styles[i];
        paintStripes(g, x, y, w, h);
        kit.paintSign(g, x, y, w, h, text, style);
    });
    if (signs.texture) {
        const board = new kit.GeoBatch();
        // Big LEVEL 42 boards above each back netting, facing the court.
        for (const s of [-1, 1]) {
            board.add(new THREE.PlaneGeometry(24, 9), 0, 18, s * (outerL - 1.2), { ry: s > 0 ? Math.PI : 0, ...signs.uv(0) });
            board.add(new THREE.PlaneGeometry(16, 6), s * (outerW - 1.2), 18, 0, { ry: -s * Math.PI / 2, ...signs.uv(3) });
            for (const sz of [-1, 1]) {
                board.add(new THREE.PlaneGeometry(6, 2.25), s * (halfW + 6), 5, sz * (halfL + 5) - sz * 2.1, { ry: sz > 0 ? Math.PI : 0, ...signs.uv(1) });
                board.add(new THREE.PlaneGeometry(8, 3), s * (outerW - 0.4), 4.5, sz * 42, { ry: -s * Math.PI / 2, ...signs.uv(2) });
            }
        }
        const boardMesh = board.build(new THREE.MeshBasicMaterial({ map: signs.texture, toneMapped: true }));
        if (boardMesh) { boardMesh.name = 'steelframe-signs'; ctx.add(boardMesh); }
    }

    // Poured-concrete court: formwork seams, cure blotches, survey sprays,
    // stencils. Subtle, so the court lines and the ball stay on top.
    const rng = ctx.rng;
    kit.courtDecal(ctx, (g, w, h, ppm) => {
        g.clearRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) {
            const r = (2 + rng() * 9) * ppm;
            const grad = g.createRadialGradient(0, 0, 0, 0, 0, r);
            const dark = rng() < 0.6;
            grad.addColorStop(0, dark ? 'rgba(40,34,30,0.22)' : 'rgba(255,240,220,0.12)');
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            g.save(); g.translate(rng() * w, rng() * h); g.fillStyle = grad;
            g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.restore();
        }
        // Formwork panel seams every 6 m.
        g.strokeStyle = 'rgba(30,26,24,0.22)';
        g.lineWidth = Math.max(1, ppm * 0.08);
        for (let x = 0; x < w; x += 6 * ppm) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (let y = 0; y < h; y += 6 * ppm) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        // Survey crosses (column grid set-out for the next floor).
        g.lineWidth = Math.max(2, ppm * 0.18);
        for (let gx = -2; gx <= 2; gx++) {
            for (let gz = -3; gz <= 3; gz++) {
                const cx = w / 2 + gx * 30 * ppm;
                const cy = h / 2 + gz * 24 * ppm;
                g.strokeStyle = (gx + gz) % 2 ? 'rgba(255,60,140,0.55)' : 'rgba(40,140,255,0.5)';
                g.beginPath(); g.moveTo(cx - ppm, cy); g.lineTo(cx + ppm, cy); g.moveTo(cx, cy - ppm); g.lineTo(cx, cy + ppm); g.stroke();
                g.beginPath(); g.arc(cx, cy, ppm * 0.7, 0, Math.PI * 2); g.stroke();
            }
        }
        // Hazard tape along the long edges.
        const band = ppm * 1.2;
        for (const y of [0, h - band]) paintStripes(g, 0, y, w, band, ppm * 2);
        // Stencils behind each spawn row.
        g.fillStyle = 'rgba(30,26,24,0.35)';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `900 ${Math.round(ppm * 6)}px Arial, sans-serif`;
        for (const s of [-1, 1]) {
            g.save();
            g.translate(w / 2, h / 2 + s * (SPAWN_Z + 12) * ppm);
            if (s < 0) g.rotate(Math.PI);
            g.fillText('L42', 0, 0);
            g.restore();
        }
    }, { opacity: 0.9 });
}

// Yellow/black chevron hazard band (canvas helper, used by signs and decal).
function paintStripes(g, x, y, w, h, step = 0) {
    const s = step || h / 2;
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#f2b51c';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#1a1a1a';
    for (let i = -h; i < w + h; i += s * 2) {
        g.beginPath();
        g.moveTo(x + i, y + h); g.lineTo(x + i + s, y + h); g.lineTo(x + i + s + h, y); g.lineTo(x + i + h, y);
        g.closePath(); g.fill();
    }
    g.restore();
}
