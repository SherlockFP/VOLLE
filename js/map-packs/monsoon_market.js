// Monsoon Market — a floating market on timber piers over a canal town, at
// dusk in the rain. The court is one big pier deck; a canal crosses it on the
// net line and runs out between stilt shophouses on both flanks. Paper
// lanterns hang over the lanes, and the Rain Bell Tower (west, on the
// midline, crowned by a giant red lantern) is in view from both spawns, with
// the humpback Lantern Bridge across the canal mouth to the east.
//
// Flow: spawn quays at z = ±68, a contested canal mid with a drifting cargo
// barge as moving cover, stall rows on both banks, crate cover on the
// approaches and two boardwalk flank lanes. Height: a teahouse veranda deck
// per quadrant, the barge roof, the auto parkour. Dynamics:
//  - The barge drifts the canal end to end (28 s round trip): mid cover that
//    keeps shifting the sightlines across the net. Hop on its roof.
//  - Boardwalk speed pads on the flank lanes shove you toward the net.
//  - Rain tanks on each flank overflow every 12 s (2 s amber telegraph): the
//    gutter spill knocks you toward the centre — time your speed-pad run.
//  - Mooring bollards on the canal line kick a glancing ball on.
import { mirrorXZ, pairZ } from './pack-kit.js';

const HALF_W = 75;
const HALF_L = 90;
const SPAWN_Z = 68;
const CANAL_HD = 7;           // canal strip across the net (|z| < 7), painted water
const BARGE = Object.freeze({ reach: 44, halfWidth: 6, halfDepth: 2.2, height: 2.2, period: 28 });
const LANE_X = 62;            // boardwalk flank lanes (speed pads + gutter spills)
const SPILL_Z = 26;
const TEAK = 0x5a3a26;
const LANTERN_RED = 0xff5a3a;

const spill = (x, start) => pairZ({
    type: 'periodicHazard', x, z: -SPILL_Z, halfWidth: 4, halfDepth: 3, height: 3.4,
    period: 12, start, duration: 1.4, warn: 2, damage: 12, knockback: 14,
    knockDir: { x: -Math.sign(x), z: 0 }, color: 0xa8e4ff
});

const pad = x => pairZ({
    type: 'speedPad', x, z: -52, halfWidth: 2.4, halfDepth: 6, dir: { x: 0, z: 1 },
    boost: 14, duration: 0.8, color: 0xffc46a
});

export default Object.freeze({
    id: 'monsoon_market',
    name: Object.freeze({ en: 'Monsoon Market', tr: 'Muson Pazarı' }),
    map: Object.freeze({
        courtWidth: HALF_W * 2, courtLength: HALF_L * 2, wallHeight: 12, ceilingHeight: 0,
        floorRed: 0xb04a32, floorBlue: 0x2a7090, wallColor: 0x8a5a3a,
        skyTop: 0x0a1020, skyBottom: 0x2a2840, fogColor: 0x2e3446,
        floorMaterial: Object.freeze({ roughness: 0.55, metalness: 0.08, emissiveIntensity: 0.1 }),
        openAir: true, size: 'xxl', weather: 'rain',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['drifting-barge', 'gutter-spill', 'boardwalk-speed-pads', 'mooring-bollards', 'teahouse-decks']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({
        idea: 'floating-market',
        blocks: [
            // Canal banks: stall rows facing the water.
            ...mirrorXZ(16, 12, { halfWidth: 3.4, halfDepth: 1.5, height: 2.2, style: 'stall' }),
            ...mirrorXZ(44, 12, { halfWidth: 3.4, halfDepth: 1.5, height: 2.2, style: 'stall' }),
            // Approaches: crate stacks and fish carts break the long lanes.
            ...mirrorXZ(26, 24, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(8, 34, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(20, 46, { halfWidth: 1.2, halfDepth: 2.4, height: 1.8, style: 'cart' }),
            ...mirrorXZ(6, 54, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' }),
            ...mirrorXZ(52, 36, { halfWidth: 3, halfDepth: 0.8, height: 1.3, style: 'planter' }),
            ...mirrorXZ(66, 12, { halfWidth: 1.2, halfDepth: 1.2, height: 1.25, style: 'field-crate' }),
            ...mirrorXZ(40, 64, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' })
        ],
        columns: [
            ...mirrorXZ(30, 9, { radius: 0.9, height: 2.6, style: 'stone-lantern', lowCover: true }),
            ...mirrorXZ(12, 62, { radius: 0.9, height: 2.6, style: 'stone-lantern', lowCover: true })
        ],
        // Teahouse verandas: the height option on each wing (double jump).
        decks: mirrorXZ(46, 47, { halfWidth: 7, halfDepth: 2.5, y: 2.6, legRadius: 0.4 })
    }),
    parkour: Object.freeze({ style: 'wood', body: 0x4a2e1e, cap: 0xd8a050 }),
    weather: Object.freeze({ rain: 0.4, storm: 0.1 }), // pool cap 0.5; the wet dusk palette carries the monsoon
    // Ground ring starts 310 m out below the water: only green hills in the haze.
    backdrop: 'far_jungle',
    theme: Object.freeze({ '--ui-primary': '#e0603a', '--ui-secondary': '#2f8fae', '--ui-bg': '#10141e', '--ui-accent': '#ffb45a' }),
    // Sun due west, behind the Rain Bell Tower: side-on for both teams (no team squints into it).
    lighting: Object.freeze({ sun: [-0.78, 0.32, 0], sunColor: 0xffa070, hemiSky: 0x7a8ab0, hemiGround: 0x4a3428,
        hemiIntensity: 0.8, ambient: 0x8a849a, ambientIntensity: 0.7, fogNear: 100, fogFar: 360 }),
    sky: Object.freeze({ horizonColor: 0x6a3a48, sun: true, sunColor: 0xff7a3a, cloudAmount: 0.4, stars: 0 }),
    presentation: Object.freeze({ exposure: 1.0, sun: 1.5, bloomRadius: 0.3, bloomThreshold: 0.75 }),
    dynamics: Object.freeze([
        // Cargo barge drifting the canal on the net line (its own mirror).
        Object.freeze({ type: 'movingCover', look: 'barge', halfWidth: BARGE.halfWidth, halfDepth: BARGE.halfDepth,
            height: BARGE.height, period: BARGE.period,
            path: Object.freeze([{ x: -BARGE.reach, z: 0 }, { x: BARGE.reach, z: 0 }]), color: 0x6a4630, emissive: 0x1a0c06 }),
        ...pad(-LANE_X),
        ...pad(LANE_X),
        // Rain tanks overflow: west wing first, east wing half a cycle later.
        ...spill(-(LANE_X + 2), 3),
        ...spill(LANE_X + 2, 9),
        // Mooring bollards at the canal mouths.
        Object.freeze({ type: 'ballBumper', x: -58, z: 0, radius: 0.7, height: 1.1, boost: 1.3, color: 0xf0b848 }),
        Object.freeze({ type: 'ballBumper', x: 58, z: 0, radius: 0.7, height: 1.1, boost: 1.3, color: 0xf0b848 })
    ]),
    art: buildMonsoonMarketArt,
    drawCallBudget: 120
});

// --- scenery ------------------------------------------------------------------
// Everything outside the court except the floor-level decal / canal sheen and
// the overhead lantern strands + rain-tank gutters (declared decor).

const WOOD = [0x6a4630, 0x5a3a26, 0x7a5236, 0x4e3222];
const PLANK_WALL = [0x8a6244, 0x7a5a40, 0x9a7050, 0x6e5440, 0x8c5e3c, 0x7c6a52];
const ROOF = [0x7a3424, 0x5a2c22, 0x4a3a34, 0x6a4a2a, 0x8a4a2c];
const CLOTH = [0xd8402c, 0x2a8a96, 0xe8a830, 0x8a3a6a, 0x3a8a4a, 0xe86a3a];
const LANTERN = [0xff5a3a, 0xff8a3a, 0xffc060, 0xff4a5a];

function buildMonsoonMarketArt(ctx, kit) {
    const { THREE, GeoBatch, instanced, animate, canvasTexture, courtDecal, signAtlas, paintSign, facadeBox } = kit;
    const { halfW, halfL, rng } = ctx;
    const low = ctx.tier === 'low';
    const WATER_Y = -1.1;
    const RING = 8;                 // boardwalk ring width around the court
    const ROW_X = halfW + 26;       // flank shophouse rows (centre line)
    const ROW_Z = halfL + 26;       // end rows
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt, rb, h, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, seg);
    const pick = list => list[Math.floor(rng() * list.length)];
    // Pass-through scenery that reaches into the court (never collides).
    const decor = (object, why) => { object.userData.passThrough = true; return ctx.decor(object, why); };

    // --- Canal water all around (faint GPU shimmer: strong bands read as a grid from above).
    const water = new THREE.Mesh(new THREE.PlaneGeometry(680, 680),
        animate(new THREE.MeshLambertMaterial({ color: 0x1a3a44, emissive: 0x06121a }), ctx,
            { mode: 'shimmer', amp: 0.025, speed: 0.9, freq: 0.18 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = WATER_Y;
    water.name = 'monsoon-water';
    ctx.add(water);

    // --- Pier decks: boardwalk ring, house verandas, landing stages (one plank texture).
    const planks = canvasTexture(ctx, 128, 128, (g, w, h) => {
        for (let i = 0; i < 8; i++) {
            const v = 120 + Math.floor(rng() * 50);
            g.fillStyle = `rgb(${v},${Math.floor(v * 0.72)},${Math.floor(v * 0.5)})`;
            g.fillRect(0, i * 16, w, 16);
            g.fillStyle = 'rgba(20,10,6,0.6)';
            g.fillRect(0, i * 16 + 14, w, 2);
            g.fillRect(Math.floor(rng() * w), i * 16, 2, 14);
        }
    });
    if (planks) planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
    const decks = new GeoBatch();
    // Plank deck (top at y), u along x: uv repeats per 4 m.
    const deck = (x, z, w, d, y = -0.02) => {
        decks.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), x, y, z, { uvScale: [w / 4, d / 4] });
    };
    // Ring around the court, split where the canal runs out on both flanks.
    for (const sz of [-1, 1]) deck(0, sz * (halfL + RING / 2), (halfW + RING) * 2, RING);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const z0 = CANAL_HD;
        const z1 = halfL;
        deck(sx * (halfW + RING / 2), sz * (z0 + z1) / 2, RING, z1 - z0);
    }

    // Structure batch: pilings, house frames, roofs, boats, tower, bridge, gates.
    const s = new GeoBatch({ colors: true });
    const facades = new GeoBatch({ colors: true });
    const awnings = new GeoBatch({ colors: true });
    const lanterns = [];
    const pools = [];
    const hipRoof = (w, d, rise) => new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).scale(w, rise, d);

    // Boardwalk pilings + edge beams.
    const pile = (x, z) => s.add(cyl(0.22, 0.26, 2.2), x, WATER_Y + 0.6, z, { color: 0x3a2618 });
    for (let x = -halfW - RING; x <= halfW + RING; x += 6) for (const sz of [-1, 1]) pile(x, sz * (halfL + RING));
    for (let z = -halfL; z <= halfL; z += 6) {
        if (Math.abs(z) < CANAL_HD) continue;
        for (const sx of [-1, 1]) pile(sx * (halfW + RING), z);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        s.add(box(0.4, 0.5, halfL - CANAL_HD), sx * (halfW + RING), -0.26, sz * (halfL + CANAL_HD) / 2, { color: 0x3a2618 });
        // Quay posts either side of the canal mouth.
        s.add(cyl(0.35, 0.4, 3.4), sx * (halfW + RING - 0.5), 0.6, sz * (CANAL_HD + 0.5), { color: 0x2e1e14 });
    }
    for (const sz of [-1, 1]) s.add(box((halfW + RING) * 2, 0.5, 0.4), 0, -0.26, sz * (halfL + RING), { color: 0x3a2618 });

    // Stilt shophouse: plank facade on stilts, hip roof, veranda, cloth awning
    // and a lantern toward the water. along 'z' = flank row (front faces x).
    const house = (x, z, len, h, depth, along, front, lit = true) => {
        const stilt = 1.4;
        const w = along === 'z' ? depth : len;
        const d = along === 'z' ? len : depth;
        for (const ox of [-w / 2 + 0.4, w / 2 - 0.4]) for (const oz of [-d / 2 + 0.4, d / 2 - 0.4]) {
            s.add(cyl(0.2, 0.24, stilt - WATER_Y + 0.4), x + ox, (stilt + WATER_Y) / 2 - 0.2, z + oz, { color: 0x2e1e14 });
        }
        s.add(box(w + 1.2, 0.35, d + 1.2), x, stilt, z, { color: pick(WOOD) });
        facades.add(facadeBox(w, h, d, 6, h), x, stilt + h / 2 + 0.17, z, { color: pick(PLANK_WALL) });
        const rise = 2.6 + depth * 0.25;
        s.add(hipRoof(w + 2.4, d + 2.4, rise), x, stilt + h + rise / 2 + 0.15, z, { color: pick(ROOF) });
        if (!front) return;
        // Veranda + awning on the water side.
        const fx = along === 'z' ? x + front * (w / 2 + 1.2) : x;
        const fz = along === 'z' ? z : z + front * (d / 2 + 1.2);
        if (along === 'z') {
            s.add(box(2.4, 0.3, d), fx, stilt, fz, { color: pick(WOOD) });
            awnings.add(new THREE.PlaneGeometry(3.2, d * 0.86, 1, 3).rotateY(Math.PI / 2).rotateZ(-front * 1.2),
                fx + front * 0.4, stilt + 3.2, fz, { color: pick(CLOTH) });
        } else {
            s.add(box(w, 0.3, 2.4), fx, stilt, fz, { color: pick(WOOD) });
            awnings.add(new THREE.PlaneGeometry(w * 0.86, 3.2, 3, 1).rotateX(-Math.PI / 2 + front * 0.37),
                fx, stilt + 3.2, fz + front * 0.4, { color: pick(CLOTH) });
        }
        if (lit) {
            lanterns.push({ x: fx + (along === 'z' ? front * 1.4 : 0), y: stilt + 2.4, z: fz + (along === 'z' ? 0 : front * 1.4), s: 0.55, color: pick(LANTERN) });
            pools.push({ x: fx + (along === 'z' ? front * 4 : 0), z: fz + (along === 'z' ? 0 : front * 4), s: 9 });
        }
    };
    // Flank rows face the court across the water channel; gaps for the canal
    // (both flanks) and the Rain Bell Tower square (west).
    for (const sx of [-1, 1]) {
        for (let z = -halfL - 30; z < halfL + 30;) {
            const len = 8 + Math.floor(rng() * 3) * 2;
            const zc = z + len / 2;
            if (Math.abs(zc) > (sx < 0 ? 20 : 15) + len / 2) house(sx * ROW_X, zc, len, 5 + Math.floor(rng() * 3) * 1.5, 10, 'z', -sx);
            z += len + 1.6;
        }
        for (let z = -halfL - 40; z < halfL + 40;) {
            const len = 9 + Math.floor(rng() * 3) * 2;
            const zc = z + len / 2;
            if (Math.abs(zc) > (sx < 0 ? 22 : 16) + len / 2) house(sx * (ROW_X + 16), zc, len, 8 + Math.floor(rng() * 3) * 2, 10, 'z', 0);
            z += len + 1.2;
        }
    }
    // End rows behind the spawns, with a canal gateway behind each team.
    for (const sz of [-1, 1]) {
        for (let x = -ROW_X - 4; x < ROW_X + 4;) {
            const len = 8 + Math.floor(rng() * 3) * 2;
            const xc = x + len / 2;
            if (Math.abs(xc) > 13 + len / 2) house(xc, sz * ROW_Z, len, 5 + Math.floor(rng() * 3) * 1.5, 10, 'x', -sz);
            x += len + 1.6;
        }
        for (let x = -ROW_X - 14; x < ROW_X + 14;) {
            const len = 9 + Math.floor(rng() * 3) * 2;
            const xc = x + len / 2;
            if (Math.abs(xc) > 14 + len / 2) house(xc, sz * (ROW_Z + 16), len, 8 + Math.floor(rng() * 3) * 2, 10, 'x', 0);
            x += len + 1.2;
        }
    }
    // The floating town beyond: scattered stilt roofs fading into the rain haze.
    const townCount = low ? 50 : 80;
    for (let placed = 0, tries = 0; placed < townCount && tries < townCount * 5; tries++) {
        const a = rng() * Math.PI * 2;
        const dist = 150 + rng() * 120;
        const x = Math.cos(a) * dist;
        const z = Math.sin(a) * dist * 1.1;
        if (Math.abs(x) < ROW_X + 30 && Math.abs(z) < ROW_Z + 30) continue;
        house(x, z, 8 + rng() * 8, 5 + rng() * 6, 9, rng() < 0.5 ? 'x' : 'z', 0, false);
        if (rng() < 0.5) lanterns.push({ x, y: 4 + rng() * 3, z, s: 0.9, color: pick(LANTERN) });
        placed++;
    }

    // Moored market boats in the flank channels and the end channels.
    const boat = (x, z, along, len) => {
        const ry = along === 'z' ? 0 : Math.PI / 2;
        const c = Math.cos(ry);
        const sn = Math.sin(ry);
        const at = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
        const hull = pick([0x3a5a6a, 0x6a3020, 0x2a4a3a, 0x5a4a2a]);
        let [px, pz] = at(0, 0);
        s.add(box(2.6, 0.8, len), px, WATER_Y + 0.35, pz, { ry, color: hull });
        for (const e of [-1, 1]) {
            [px, pz] = at(0, e * (len / 2 + 0.9));
            s.add(new THREE.ConeGeometry(1.3, 1.8, 4).rotateX(e * Math.PI / 2).rotateZ(Math.PI / 4).scale(1, 0.45, 1), px, WATER_Y + 0.45, pz, { ry, color: hull });
        }
        [px, pz] = at(0, 0);
        s.add(box(2.7, 0.14, len + 0.2), px, WATER_Y + 0.8, pz, { ry, color: 0xd8b070 });
        // Woven canopy over the stern half, produce heaped at the bow.
        [px, pz] = at(0, len * 0.22);
        s.add(new THREE.CylinderGeometry(1.4, 1.4, len * 0.45, 8, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), px, WATER_Y + 0.9, pz,
            { ry, color: pick([0xb08a50, 0x9a7a4a, 0xc8a060]) });
        for (let k = 0; k < 4; k++) {
            [px, pz] = at((k % 2 - 0.5) * 1.1, -len * 0.25 + (k >> 1) * 1.1);
            s.add(new THREE.IcosahedronGeometry(0.55, 0), px, WATER_Y + 1.1, pz, { color: pick([0xe8702a, 0xd83a2a, 0xe8c040, 0x6a9a2a, 0x8a3a8a]) });
        }
        [px, pz] = at(0, len * 0.5);
        lanterns.push({ x: px, y: WATER_Y + 2.6, z: pz, s: 0.4, color: pick(LANTERN) });
        s.add(cyl(0.05, 0.05, 2), px, WATER_Y + 1.6, pz, { color: 0x2a1a10 });
    };
    const channelX = halfW + RING + 5;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        for (const z of [16, 34, 54, 74, 96]) boat(sx * (channelX + (z % 3)), sz * z, 'z', 7 + (z % 4));
    }
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
        for (const x of [24, 46, 68]) boat(sx * x, sz * (halfL + RING + 5), 'x', 7 + (x % 3));
    }

    // Rain tanks on the boardwalk beside each gutter spill (the hazard's source).
    const tanks = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = sx * (halfW + 4);
        const z = sz * SPILL_Z;
        tanks.push([x, z, sx]);
        for (const ox of [-1.4, 1.4]) for (const oz of [-1.4, 1.4]) s.add(cyl(0.18, 0.18, 6), x + ox, 3, z + oz, { color: 0x2e1e14 });
        s.add(box(3.6, 0.4, 3.6), x, 6.1, z, { color: TEAK });
        s.add(cyl(1.7, 1.6, 3, 12), x, 7.8, z, { color: 0x3a6a7a });
        for (const y of [6.8, 8.8]) s.add(cyl(1.76, 1.76, 0.18, 12), x, y, z, { color: 0x2a2a2a });
        s.add(new THREE.ConeGeometry(2, 1, 12), x, 9.8, z, { color: 0x5a2c22 });
    }

    // --- Rain Bell Tower (west, on the midline): stilted, tiered teak tower
    // with flared roofs and a giant red lantern crown.
    const TX = -(halfW + 34);
    s.add(box(22, 0.6, 22), TX, 1.2, 0, { color: TEAK });
    for (const ox of [-10, -3.4, 3.4, 10]) for (const oz of [-10, -3.4, 3.4, 10]) s.add(cyl(0.35, 0.4, 3), TX + ox, -0.2, oz, { color: 0x2e1e14 });
    const tiers = [[13, 9], [11, 7.5], [9, 6.5], [7, 6]];
    let ty = 1.5;
    tiers.forEach(([w, h], i) => {
        s.add(box(w, h, w), TX, ty + h / 2, 0, { color: i % 2 ? 0x8a5a3a : 0x7a4a2e });
        for (const ox of [-1, 1]) for (const oz of [-1, 1]) s.add(box(0.7, h, 0.7), TX + ox * w / 2, ty + h / 2, oz * w / 2, { color: 0x3a2214 });
        s.add(box(w + 0.6, 0.5, w + 0.6), TX, ty + h, 0, { color: 0xc8963a });
        s.add(hipRoof(w + 6, w + 6, 2.6), TX, ty + h + 1.5, 0, { color: 0x6a2a1e });
        // Lantern at each eave corner.
        for (const ox of [-1, 1]) for (const oz of [-1, 1]) lanterns.push({ x: TX + ox * (w / 2 + 2.6), y: ty + h - 0.2, z: oz * (w / 2 + 2.6), s: 0.7, color: 0xffb050 });
        ty += h + 2.6;
    });
    const crownY = ty + 6;
    s.add(cyl(0.3, 0.3, 6), TX, ty + 2, 0, { color: 0x3a2214 });
    s.add(cyl(1.6, 1.6, 0.6, 12), TX, crownY + 5.6, 0, { color: 0x2a1a10 });
    s.add(cyl(1.6, 1.6, 0.6, 12), TX, crownY - 5.6, 0, { color: 0x2a1a10 });
    s.add(new THREE.ConeGeometry(0.4, 4, 6), TX, crownY + 8, 0, { color: 0xe0b050 });
    // Bell under the lowest roof.
    s.add(cyl(1.4, 2, 2.6, 10), TX, 13, 7.6, { color: 0x8a6a2a });

    // --- Lantern Bridge (east): humpback footbridge over the canal mouth.
    const BX = halfW + 16;
    const span = 34;
    const seg = 14;
    for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI;
        const a1 = ((i + 1) / seg) * Math.PI;
        const z0 = -span / 2 + (span * i) / seg;
        const z1 = z0 + span / seg;
        const y0 = 1 + Math.sin(a0) * 5.5;
        const y1 = 1 + Math.sin(a1) * 5.5;
        const len = Math.hypot(z1 - z0, y1 - y0);
        const tilt = Math.atan2(y1 - y0, z1 - z0);
        s.add(box(5, 0.5, len + 0.1), BX, (y0 + y1) / 2, (z0 + z1) / 2, { rx: -tilt, color: 0x6a4026 });
        for (const ox of [-2.4, 2.4]) {
            s.add(box(0.25, 0.25, len + 0.1), BX + ox, (y0 + y1) / 2 + 1.2, (z0 + z1) / 2, { rx: -tilt, color: 0xb8302a });
            s.add(box(0.2, 1.2, 0.2), BX + ox, y0 + 0.6, z0, { color: 0xb8302a });
            if (i % 3 === 1) lanterns.push({ x: BX + ox, y: y0 + 1.9, z: z0, s: 0.45, color: 0xffb050 });
        }
    }
    for (const sz of [-1, 1]) for (const ox of [-2, 2]) s.add(cyl(0.4, 0.45, 4), BX + ox, WATER_Y + 1.5, sz * 9, { color: 0x2e1e14 });

    // --- Canal gateways behind each spawn: twin posts, double beam, team banner.
    const gates = [];
    for (const sz of [-1, 1]) {
        const gz = sz * (halfL + RING + 6);
        gates.push(gz);
        for (const sx of [-1, 1]) {
            s.add(box(1.4, 14, 1.4), sx * 10, 6.5, gz, { color: 0xa02a22 });
            s.add(box(2.4, 1.2, 2.4), sx * 10, 0, gz, { color: 0x3a2214 });
        }
        s.add(box(26, 1.2, 1.6), 0, 13.6, gz, { color: 0x6a2018 });
        s.add(box(23, 0.8, 1.2), 0, 11.2, gz, { color: 0xa02a22 });
        s.add(box(8, 6, 0.3), 0, 7.6, gz - sz * 0.8, { color: sz < 0 ? 0xc0392b : 0x2a6aa8 });
        for (const sx of [-1, 1]) lanterns.push({ x: sx * 6, y: 10, z: gz - sz * 1.2, s: 0.9, color: LANTERN_RED });
    }

    // --- Overhead lantern strands across the court (high above throw arcs).
    const wire = [];
    const strand = (a, b, sag, count) => {
        let prev = null;
        for (let k = 0; k <= count; k++) {
            const t = k / count;
            const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t];
            if (k > 0 && k < count) lanterns.push({ x: p[0], y: p[1] - 0.7, z: p[2], s: 0.5, color: LANTERN[k % LANTERN.length] });
            if (prev) wire.push(...prev, ...p);
            prev = p;
        }
    };
    const hy = 16;
    for (const z of [-62, -38, -14, 14, 38, 62]) strand([-(halfW + 8), hy, z], [halfW + 8, hy, z + Math.sign(z) * 8], 3.2, low ? 14 : 24);
    // From the tower crown out to the flank rows: the landmark's lantern lines.
    for (const sz of [-1, 1]) strand([TX, crownY - 2, 0], [-(halfW + 4), 10, sz * 40], 2, low ? 8 : 12);
    // Rain-tank gutters: sloped troughs out over each spill lane.
    const gutters = new GeoBatch({ colors: true });
    for (const [x, z, sx] of tanks) {
        const x1 = sx * (LANE_X + 2);
        const len = Math.abs(x - x1);
        gutters.add(new THREE.CylinderGeometry(0.45, 0.45, len, 8, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI),
            (x + x1) / 2, 7.4, z, { rz: sx * 0.08, color: 0x7a8a8a });
        gutters.add(box(1.6, 0.3, 1.2), x1, 7, z, { color: 0x5a6a6a });
        wire.push(x, 9.6, z, x1, 7.6, z);
    }
    const gutterMesh = gutters.build(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    if (gutterMesh) decor(gutterMesh, 'rain-tank gutters overhang the spill lanes high above the players');

    const structure = s.build(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
    structure.name = 'monsoon-structure';
    ctx.add(structure);

    // Facades: plank walls with shutters, lit windows glow (emissive map).
    const drawFacade = lit => (g, w, h) => {
        g.fillStyle = lit ? '#000000' : '#ffffff';
        g.fillRect(0, 0, w, h);
        if (!lit) {
            for (let x = 0; x < w; x += 8) {
                g.fillStyle = `rgba(40,24,14,${0.25 + rng() * 0.2})`;
                g.fillRect(x, 0, 1.5, h);
            }
            for (let i = 0; i < 300; i++) {
                g.fillStyle = `rgba(30,40,40,${rng() * 0.12})`;
                g.fillRect(rng() * w, rng() * h * 0.4, 2, 6 + rng() * 20); // rain streaks
            }
            g.fillStyle = 'rgba(30,18,10,0.7)';
            g.fillRect(0, h - 6, w, 6);
        }
        const win = (x, y, ww, hh, on) => {
            if (lit) {
                g.fillStyle = on ? '#ff9a40' : '#000000';
                g.fillRect(x, y, ww, hh);
                return;
            }
            g.fillStyle = on ? '#ffc070' : '#1a1e26';
            g.fillRect(x, y, ww, hh);
            g.fillStyle = '#3a2214';
            for (let k = 1; k < 4; k++) g.fillRect(x + (ww * k) / 4 - 1, y, 2, hh);
            // Open shutters either side.
            g.fillStyle = '#2a5a5a';
            g.fillRect(x - ww * 0.35, y, ww * 0.3, hh);
            g.fillRect(x + ww * 1.05, y, ww * 0.3, hh);
        };
        win(w * 0.18, h * 0.22, w * 0.24, h * 0.28, true);
        win(w * 0.6, h * 0.22, w * 0.24, h * 0.28, rng() < 0.7);
        win(w * 0.15, h * 0.62, w * 0.5, h * 0.3, true);
    };
    const facade = canvasTexture(ctx, 128, 128, drawFacade(false));
    const facadeLit = canvasTexture(ctx, 128, 128, drawFacade(true));
    for (const t of [facade, facadeLit]) if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const facadeMesh = facades.build(new THREE.MeshLambertMaterial({
        color: 0xffffff, map: facade, emissive: 0xffffff, emissiveMap: facadeLit, emissiveIntensity: facadeLit ? 0.85 : 0
    }));
    if (facadeMesh) ctx.add(facadeMesh);

    const deckMesh = decks.build(new THREE.MeshLambertMaterial({ color: planks ? 0xffffff : 0x6a4630, map: planks }));
    if (deckMesh) { deckMesh.receiveShadow = true; ctx.add(deckMesh); }

    // Striped awnings (flutter in the rain wind).
    const stripes = canvasTexture(ctx, 64, 64, (g, w, h) => {
        for (let i = 0; i < 8; i++) {
            g.fillStyle = i % 2 ? '#ffffff' : '#e8dcc4';
            g.fillRect(i * 8, 0, 8, h);
        }
    });
    const awningMesh = awnings.build(animate(new THREE.MeshLambertMaterial({ color: 0xffffff, map: stripes, side: THREE.DoubleSide }), ctx,
        { mode: 'wave', amp: 0.06, speed: 1.6, freq: 0.3 }));
    if (awningMesh) ctx.add(awningMesh);

    // Paper lanterns: one instanced mesh (giant tower crown included).
    lanterns.push({ x: TX, y: crownY, z: 0, sx: 5, sy: 6, sz: 5, color: LANTERN_RED });
    const lanternMesh = instanced(new THREE.IcosahedronGeometry(1, 1).scale(1, 1.2, 1),
        animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx, { mode: 'flicker', amp: 0.7, speed: 4 }), lanterns);
    if (lanternMesh) decor(lanternMesh, 'paper lanterns hang high above the throw arcs');
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    decor(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1a120c })), 'lantern strands and tank stays');

    // Warm lantern reflections on the water (additive pools).
    const poolTex = canvasTexture(ctx, 64, 64, (g, w, h) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grad.addColorStop(0, 'rgba(255,150,80,0.8)');
        grad.addColorStop(1, 'rgba(255,150,80,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    });
    pools.push({ x: TX + 14, z: 0, s: 34 }, { x: BX, z: 0, s: 18 });
    const poolMesh = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: poolTex, color: poolTex ? 0xffffff : 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
        pools.map(p => ({ x: p.x, y: WATER_Y + 0.05, z: p.z, s: p.s })));
    if (poolMesh) { poolMesh.renderOrder = 2; ctx.add(poolMesh); }

    // Signs: gateway quay names, shop boards on the flank rows, tower plaque.
    const SIGNS = ['RED QUAY', 'BLUE QUAY', 'RAIN BELL', 'NOODLES', 'FRUIT', 'TEA HOUSE', 'SPICES', 'LANTERNS'];
    const atlas = signAtlas(ctx, 2, 4, 256, 96, (g, i, x, y, w, h) => {
        const gate = i < 2;
        paintSign(g, x, y, w, h, SIGNS[i], {
            bg: gate ? (i === 0 ? '#8c2a1c' : '#1f3d73') : '#24160e', border: '#e8b050',
            fg: gate ? '#fff2cc' : '#ffd890', font: 'Georgia, serif', glow: gate ? null : '#ff8a30'
        });
    });
    const signs = new GeoBatch();
    gates.forEach((gz, i) => signs.add(new THREE.PlaneGeometry(10, 3.4), 0, 16, gz - Math.sign(gz) * 0.85,
        { ry: gz > 0 ? Math.PI : 0, ...atlas.uv(i) }));
    signs.add(new THREE.PlaneGeometry(7, 2.6), TX + 6.6, 5.4, 0, { ry: Math.PI / 2, ...atlas.uv(2) });
    let si = 3;
    for (const sx of [-1, 1]) for (const z of [-58, -34, 34, 58]) {
        signs.add(new THREE.PlaneGeometry(4.6, 1.7), sx * (ROW_X - 5.1), 6.6, z, { ry: sx > 0 ? -Math.PI / 2 : Math.PI / 2, ...atlas.uv(3 + (si++ % 5)) });
    }
    const signMesh = signs.build(new THREE.MeshBasicMaterial({ map: atlas.texture, color: atlas.texture ? 0xffffff : 0x2a1a10, side: THREE.DoubleSide }));
    if (signMesh) ctx.add(signMesh);

    // Canal across the net: a shimmering water sheet flush with the deck.
    const canal = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, CANAL_HD * 2 - 1.2),
        animate(new THREE.MeshBasicMaterial({ color: 0x0e3440, transparent: true, opacity: 0.85, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), ctx, { mode: 'shimmer', amp: 0.08, speed: 1.1, freq: 0.45 }));
    canal.rotation.x = -Math.PI / 2;
    canal.position.y = 0.016;
    canal.renderOrder = 2;
    canal.name = 'monsoon-canal';
    ctx.add(canal);

    // Court: pier planks along z, three pier lanes split by grated gaps,
    // quay timbers at the canal, gutter grates and boardwalk lane marks.
    courtDecal(ctx, (g, w, h, ppm) => {
        g.fillStyle = 'rgba(40,24,16,0.28)';
        g.fillRect(0, 0, w, h);
        const pw = 0.9 * ppm;
        for (let x = 0, col = 0; x < w; x += pw, col++) {
            g.fillStyle = 'rgba(14,8,4,0.55)';
            g.fillRect(x, 0, Math.max(1.5, ppm * 0.1), h);
            // Butt joints staggered per plank.
            for (let y = ((col * 37) % 5) * ppm; y < h; y += 5 * ppm) g.fillRect(x, y, pw, Math.max(1, ppm * 0.06));
            const v = rng();
            g.fillStyle = v < 0.5 ? `rgba(0,0,0,${v * 0.18})` : `rgba(255,220,180,${(v - 0.5) * 0.1})`;
            g.fillRect(x, 0, pw, h);
        }
        // Wet sheen patches.
        for (let i = 0; i < 46; i++) {
            const r = (2 + rng() * 5) * ppm;
            const x = rng() * w;
            const y = rng() * h;
            const grad = g.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0, i % 3 ? 'rgba(20,30,40,0.18)' : 'rgba(255,170,110,0.12)');
            grad.addColorStop(1, 'rgba(20,30,40,0)');
            g.fillStyle = grad;
            g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        const cx = w / 2;
        const cz = h / 2;
        // Grated gaps between the pier lanes (water glints below).
        for (const lx of [-30, 30]) {
            const x0 = cx + (lx - 1) * ppm;
            g.fillStyle = 'rgba(14,40,48,0.6)';
            g.fillRect(x0, 0, 2 * ppm, h);
            g.fillStyle = 'rgba(10,6,4,0.55)';
            for (let y = 0; y < h; y += 0.5 * ppm) g.fillRect(x0, y, 2 * ppm, 0.12 * ppm);
        }
        // Quay timbers + bollard caps along the canal.
        for (const sz of [-1, 1]) {
            g.fillStyle = 'rgba(30,18,10,0.75)';
            g.fillRect(0, cz + sz * CANAL_HD * ppm - 0.6 * ppm, w, 1.2 * ppm);
            g.fillStyle = 'rgba(230,180,90,0.35)';
            for (let x = 4; x < w / ppm; x += 8) {
                g.beginPath(); g.arc(x * ppm, cz + sz * CANAL_HD * ppm, 0.35 * ppm, 0, Math.PI * 2); g.fill();
            }
        }
        // Gutter grates: the exact footprint of every spill, amber-trimmed.
        g.lineWidth = 0.25 * ppm;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const x0 = cx + (sx * (LANE_X + 2) - 4) * ppm;
            const z0 = cz + (sz * SPILL_Z - 3) * ppm;
            g.fillStyle = 'rgba(16,24,30,0.5)';
            g.fillRect(x0, z0, 8 * ppm, 6 * ppm);
            g.strokeStyle = 'rgba(230,170,60,0.7)';
            g.strokeRect(x0, z0, 8 * ppm, 6 * ppm);
            g.lineWidth = 0.1 * ppm;
            for (let gx = x0 + 0.5 * ppm; gx < x0 + 8 * ppm; gx += 0.5 * ppm) {
                g.beginPath(); g.moveTo(gx, z0); g.lineTo(gx, z0 + 6 * ppm); g.stroke();
            }
            g.lineWidth = 0.25 * ppm;
        }
        // Boardwalk lane edges on the flanks.
        g.strokeStyle = 'rgba(255,200,120,0.18)';
        g.lineWidth = 0.3 * ppm;
        for (const sx of [-1, 1]) for (const off of [-4, 4]) {
            g.beginPath();
            g.moveTo(cx + (sx * LANE_X + off) * ppm, cz - (halfL - 4) * ppm);
            g.lineTo(cx + (sx * LANE_X + off) * ppm, cz - (CANAL_HD + 1) * ppm);
            g.moveTo(cx + (sx * LANE_X + off) * ppm, cz + (CANAL_HD + 1) * ppm);
            g.lineTo(cx + (sx * LANE_X + off) * ppm, cz + (halfL - 4) * ppm);
            g.stroke();
        }
        g.fillStyle = 'rgba(255,230,190,0.15)';
        g.font = `900 ${Math.round(4 * ppm)}px Georgia, serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('BLUE QUAY', cx, h * 0.955);
        g.save();
        g.translate(cx, h * 0.045);
        g.rotate(Math.PI);
        g.fillText('RED QUAY', 0, 0);
        g.restore();
    });

    // --- Barge dressing: the drifting movingCover gets a hull, a tarp-roofed
    // cargo house and a lantern (same collider box: 12 x 2.2 x 4.4).
    const bargeGeo = () => {
        const b = new GeoBatch({ colors: true });
        const { halfWidth: hw, halfDepth: hd, height } = BARGE;
        const y0 = -height / 2;     // local floor level (mesh sits at y = height / 2)
        b.add(box(hw * 2 - 1.6, 1.3, hd * 2), 0, y0 + 0.4, 0, { color: 0x4a3020 });
        for (const e of [-1, 1]) {
            b.add(new THREE.ConeGeometry(hd * 1.2, 1.8, 4).rotateZ(-e * Math.PI / 2).rotateX(Math.PI / 4).scale(1, 0.55, 0.82),
                e * (hw - 0.9), y0 + 0.45, 0, { color: 0x4a3020 });
        }
        b.add(box(hw * 2 - 1.4, 0.15, hd * 2 + 0.15), 0, y0 + 1.1, 0, { color: 0xc89a50 });
        b.add(box(hw * 2 - 3.6, 0.8, hd * 2 - 0.4), 0, y0 + 1.5, 0, { color: 0x6a4a30 });
        b.add(new THREE.CylinderGeometry(hd - 0.1, hd - 0.1, hw * 2 - 3.2, 10, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.24, 1),
            0, y0 + 1.68, 0, { color: 0x2a7a7a });
        for (const e of [-1, 1]) b.add(box(0.9, 0.9, 0.9), e * (hw - 2.6), y0 + 1.6, e * 0.9, { color: 0xb07a3a });
        b.add(cyl(0.06, 0.06, 1), hw - 1.4, y0 + 1.6, 0, { color: 0x2a1a10 });
        const mesh = b.build(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x24140a, flatShading: true }));
        return mesh;
    };
    const dressMovers = dynamics => {
        for (const item of dynamics?.items || []) {
            if (item.el.look !== 'barge' || item.dressed) continue;
            const built = bargeGeo();
            if (!built) continue;
            item.mesh.geometry.dispose();
            item.mesh.material.dispose();
            item.mesh.geometry = built.geometry;
            item.mesh.material = built.material;
            item.dressed = true;
        }
    };
    dressMovers(ctx.arena.dynamics);
    // Dynamics can be rebuilt after the art chunk lands: dress lazily too.
    water.frustumCulled = false;
    water.onBeforeRender = () => dressMovers(ctx.arena.dynamics);
}
