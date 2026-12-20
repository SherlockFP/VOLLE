// Ember Foundry — a night shift in a steel mill's casting hall.
//
// Layout (red z < 0, blue z > 0, mirrored on both axes):
//   back court  — spawn row, a raised Pour Deck on each flank (3.6 m, two
//                 1.2 m steps facing the net) and a conveyor belt that runs
//                 along each sideline toward mid;
//   mid court   — ingot stacks (waist-high) and moulds (head-high) around an
//                 open centre lane; an overhead crane carries a hot steel
//                 slab across each half (moving cover you can also ride);
//   flanks      — molten channels glow just outside both sidelines; next to
//                 them a splash zone erupts on a timer (2 s amber blink first),
//                 alternating between the two wings.
// Landmarks: the Blast Furnace (west) and Ladle 7 (east) both sit on the
// midline, so they read from either spawn; they feed the sideline channels.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 150;
const L = 176;
const SPAWN_Z = 64;
const CRANE_Z = 22;           // crane lanes at z = ±22
const CRANE_TRAVEL = 40;      // slab centre x in [-40, 40]
const GIRDER_Y = 20;
// High-bay lamp rows: mirrored, and clear of the crane girders at z = ±22.
const LAMP_Z = [-70, -40, -8, 8, 40, 70];
const SLAB = { halfWidth: 3.2, halfDepth: 1.4, bottom: 0.5, height: 2.9 };

// One quadrant (x > 0, z < 0) of static cover; mirrorXZ makes the rest.
// kind drives the art skin; the arena draws a low crate inside each collider.
const COVER = [
    { kind: 'deck', x: 50, z: -58, halfWidth: 8, halfDepth: 3.5, height: 3.6 },
    { kind: 'stair', x: 50, z: -53, halfWidth: 2, halfDepth: 1.5, height: 2.4 },
    { kind: 'stair', x: 50, z: -50, halfWidth: 2, halfDepth: 1.5, height: 1.2 },
    { kind: 'ingot', x: 11, z: -40, halfWidth: 3, halfDepth: 1, height: 1.3 },
    { kind: 'mould', x: 26, z: -46, halfWidth: 1.5, halfDepth: 2.6, height: 2.6 },
    { kind: 'ingot', x: 9, z: -12, halfWidth: 2.6, halfDepth: 1, height: 1.3 },
    { kind: 'mould', x: 32, z: -13, halfWidth: 1.6, halfDepth: 1.6, height: 2.6 },
    { kind: 'mould', x: 60, z: -38, halfWidth: 2.4, halfDepth: 3, height: 2.6 },
    { kind: 'mould', x: 54, z: -6, halfWidth: 1.6, halfDepth: 2.2, height: 2.6 }
];
const coverBlocks = () => COVER.flatMap(({ kind, ...b }) => mirrorXZ(b.x, b.z, { ...b, style: 'field-crate', skin: kind }));

const splash = (x, start) => pairZ({
    type: 'periodicHazard', look: 'molten', x, z: -22, halfWidth: 6, halfDepth: 5, height: 2.4,
    period: 11, start, duration: 1.6, warn: 2, damage: 15, knockback: 12,
    knockDir: { x: -Math.sign(x), z: 0 }, color: 0xff6a14
});
const conveyor = x => pairZ({
    type: 'speedPad', x, z: -50, halfWidth: 1.6, halfDepth: 6, dir: { x: 0, z: 1 }, boost: 12, duration: 0.6, color: 0xffb020
});

export default Object.freeze({
    id: 'ember_foundry',
    name: Object.freeze({ en: 'Ember Foundry', tr: 'Kor Dökümhanesi' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 22, ceilingHeight: 34,
        floorRed: 0x8a3a26, floorBlue: 0x2a5478, wallColor: 0x4a3c36,
        skyTop: 0x0c0706, skyBottom: 0x3a170c, fogColor: 0x2a150c,
        floorMaterial: Object.freeze({ roughness: 0.55, metalness: 0.35, emissiveIntensity: 0.08 }),
        size: 'xxl', weather: 'indoor', ambientParticles: 'ember',
        callouts: Object.freeze(['Furnace', 'Ladle', 'Pour Deck', 'Crane', 'Ingots', 'Moulds', 'Channel', 'Conveyor']),
        // Sideline seating only (one tier): the hall itself is the scenery.
        // Bounds cover the whole hall so the backdrop starts outside its walls.
        spectator: Object.freeze({
            bounds: Object.freeze({ minX: -W / 2 - 56, maxX: W / 2 + 34, minY: 0, maxY: 46, minZ: -L / 2 - 26, maxZ: L / 2 + 26 }),
            stands: Object.freeze([
                Object.freeze({ side: 'west', tiers: 1, length: 60, depth: 2.4, rise: 0.9, setback: 8 }),
                Object.freeze({ side: 'east', tiers: 1, length: 60, depth: 2.4, rise: 0.9, setback: 8 })
            ])
        }),
        gameplay: Object.freeze({
            mechanics: Object.freeze(['overhead-crane', 'molten-splash', 'conveyors', 'pour-decks', 'net-bumpers']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({ idea: 'casting-hall', blocks: coverBlocks() }),
    parkour: Object.freeze({ style: 'block', body: 0x3c3532, cap: 0xffa53a, glow: true }),
    weather: Object.freeze({}),
    backdrop: 'volcanic',
    theme: Object.freeze({ '--ui-primary': '#ff7a2a', '--ui-secondary': '#ffc24a', '--ui-bg': '#140a06', '--ui-accent': '#ffd27a' }),
    lighting: Object.freeze({ sun: [-0.45, 0.8, 0.25], sunColor: 0xffd2a4, hemiSky: 0xd8c0ae, hemiGround: 0x7a4024,
        hemiIntensity: 1.5, ambient: 0xb49484, ambientIntensity: 1.05, fogNear: 120, fogFar: 420 }),
    sky: Object.freeze({ horizonColor: 0x6a2a10, sun: false, sunColor: 0xff9a50, cloudAmount: 0.5 }),
    presentation: Object.freeze({ exposure: 1.15, sun: 1.5, bloomRadius: 0.22, bloomThreshold: 0.72 }),
    dynamics: Object.freeze([
        // Overhead crane: a hot slab swept across each half (rideable top).
        // 24 s round trip: peak ~10.5 m/s, about run speed, so it can be shadowed as cover.
        ...pairZ({ type: 'movingCover', ...SLAB, period: 24, path: [{ x: -CRANE_TRAVEL, z: -CRANE_Z }, { x: CRANE_TRAVEL, z: -CRANE_Z }],
            color: 0x5e5652, emissive: 0x4a1204 }), // dark steel, faint heat: reads against the red floor
        ...splash(66, 3),
        ...splash(-66, 8.5),
        ...conveyor(66),
        ...conveyor(-66),
        Object.freeze({ type: 'ballBumper', x: -20, z: 0, radius: 1.1, height: 2.4, boost: 1.3, color: 0xff8a3a }),
        Object.freeze({ type: 'ballBumper', x: 20, z: 0, radius: 1.1, height: 2.4, boost: 1.3, color: 0xff8a3a })
    ]),
    art: buildFoundry,
    drawCallBudget: 120
});

// --- art -------------------------------------------------------------------------
// Everything below is one of a handful of merged meshes: steel (vertex colours
// + panel texture), glow (unlit vertex colours), molten (scrolling lava),
// signs (atlas), the court decal and the hall apron; plus one trolley per crane
// slab, parented to the slab so it follows the host clock for free.
function buildFoundry(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const hx = ctx.halfW;
    const hz = ctx.halfL;
    const rng = ctx.rng;
    const westWall = -(hx + 52);
    const eastWall = hx + 30;
    const backZ = hz + 22;
    const roofY = 44;
    const colX = hx + 12;            // inner column rows / crane runways
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
    const STEEL = 0x9a9088;
    const DARK = 0x4a4440;
    const YELLOW = 0xe0a020;
    const RUST = 0x6a3a26;

    const steel = new GeoBatch({ colors: true });
    const glow = new GeoBatch({ colors: true });
    const molten = new GeoBatch();

    // Steel panel texture: per-face border, rivets, soot streaks (tinted by vertex colour).
    const panel = kit.canvasTexture(ctx, 128, 128, (g, w, h) => {
        g.fillStyle = '#d8d8d8';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
            const v = 170 + Math.floor(rng() * 70);
            g.fillStyle = `rgb(${v},${v},${v})`;
            g.fillRect(rng() * w, rng() * h, 2, 2);
        }
        const soot = g.createLinearGradient(0, 0, 0, h);
        soot.addColorStop(0, 'rgba(40,30,25,0.25)');
        soot.addColorStop(0.5, 'rgba(40,30,25,0)');
        soot.addColorStop(1, 'rgba(60,35,20,0.35)');
        g.fillStyle = soot;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(20,16,14,0.7)';
        g.lineWidth = 6;
        g.strokeRect(0, 0, w, h);
        g.fillStyle = 'rgba(30,24,20,0.8)';
        for (const p of [10, 64, 118]) for (const q of [10, 118]) { g.fillRect(p - 2, q - 2, 4, 4); g.fillRect(q - 2, p - 2, 4, 4); }
    });
    if (panel) panel.wrapS = panel.wrapT = THREE.RepeatWrapping;

    // --- hall apron, walls, columns, roof ------------------------------------------
    const plate = kit.canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#2c2826';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 2400; i++) {
            const v = 30 + Math.floor(rng() * 26);
            g.fillStyle = `rgb(${v + 4},${v},${v - 2})`;
            g.fillRect(rng() * w, rng() * h, 2, 2);
        }
        g.strokeStyle = 'rgba(0,0,0,0.6)';
        g.lineWidth = 3;
        for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(0, k * 128); g.lineTo(w, k * 128); g.moveTo(k * 128, 0); g.lineTo(k * 128, h); g.stroke(); }
        for (let i = 0; i < 5; i++) {
            const x = rng() * w;
            const y = rng() * h;
            const r = 20 + rng() * 40;
            const stain = g.createRadialGradient(x, y, 0, x, y, r);
            stain.addColorStop(0, 'rgba(90,40,18,0.35)');
            stain.addColorStop(1, 'rgba(90,40,18,0)');
            g.fillStyle = stain;
            g.fillRect(x - r, y - r, r * 2, r * 2);
        }
    }, { repeatX: 22, repeatY: 26 });
    const apronW = eastWall - westWall;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(apronW, backZ * 2),
        new THREE.MeshLambertMaterial({ color: 0xb0a8a0, map: plate }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.set((eastWall + westWall) / 2, -0.04, 0);
    apron.name = 'foundry-apron';
    ctx.add(apron);

    // Side walls: corrugated lower wall, dark glazing band (glow batch), upper wall.
    for (const [x, face] of [[westWall, 1], [eastWall, -1]]) {
        steel.add(box(1, 16, backZ * 2), x, 8, 0, { color: 0x8a7464 });
        steel.add(box(1, 14, backZ * 2), x, 37, 0, { color: 0x6a5850 });
        for (let z = -backZ + 6; z < backZ - 4; z += 12) {
            glow.add(box(0.2, 12, 9), x + face * 0.6, 23, z + 3, { color: 0x5a3426 });
        }
    }
    // Back walls with a wide bay door (shows the volcanic night outside).
    const door = 26;
    for (const sz of [-1, 1]) {
        const z = sz * backZ;
        const leftW = -door - westWall;
        const rightW = eastWall - door;
        steel.add(box(leftW, roofY, 1), westWall + leftW / 2, roofY / 2, z, { color: 0x806a5c });
        steel.add(box(rightW, roofY, 1), door + rightW / 2, roofY / 2, z, { color: 0x806a5c });
        steel.add(box(door * 2, roofY - 24, 1), 0, 24 + (roofY - 24) / 2, z, { color: 0x6a5850 });
        // Door frame in hazard yellow.
        for (const x of [-door, door]) steel.add(box(1.2, 24, 1.6), x, 12, z, { color: YELLOW });
        steel.add(box(door * 2 + 1.2, 1.2, 1.6), 0, 24, z, { color: YELLOW });
    }
    // Roof deck + trusses every 22 m.
    steel.add(box(apronW, 0.6, backZ * 2), (eastWall + westWall) / 2, roofY + 0.3, 0, { color: 0x3a302c });
    for (let z = -backZ + 11; z < backZ; z += 22) {
        steel.add(box(apronW, 0.8, 0.8), (eastWall + westWall) / 2, roofY - 0.6, z, { color: DARK });
        steel.add(box(apronW, 0.6, 0.6), (eastWall + westWall) / 2, roofY - 6, z, { color: DARK });
        for (let x = westWall + 6; x < eastWall - 3; x += 8) {
            const lean = ((Math.round((x - westWall) / 8) % 2) ? 1 : -1) * 0.62;
            steel.add(box(0.35, 7.4, 0.35), x, roofY - 3.3, z, { rz: lean, color: DARK });
        }
    }
    // Columns: inner rows carry the crane runways; outer rows hold the walls.
    for (let z = -backZ + 11; z < backZ; z += 22) {
        for (const x of [-colX, colX]) {
            steel.add(box(1.4, roofY, 1.4), x, roofY / 2, z, { color: STEEL });
            steel.add(box(2.4, 1.2, 2.4), x, 0.6, z, { color: 0x6a625c });
        }
        for (const x of [westWall + 1.4, eastWall - 1.4]) steel.add(box(1.2, roofY, 1.2), x, roofY / 2, z, { color: DARK });
    }
    // Crane runways along both column rows.
    for (const x of [-colX, colX]) steel.add(box(1.6, 1.6, backZ * 2), x, GIRDER_Y - 1.2, 0, { color: YELLOW });

    // --- high-bay lamps over the court (decor; bright downlights) -------------------
    for (const z of LAMP_Z) {
        for (const x of [-48, -16, 16, 48]) {
            steel.add(cyl(0.9, 1.5, 1.1, 10), x, 33, z, { color: DARK });
            glow.add(cyl(1.45, 1.45, 0.14, 10), x, 32.4, z, { color: 0xffffff });
        }
    }

    // --- molten channels along both sidelines -----------------------------------------
    const lava = kit.canvasTexture(ctx, 256, 64, (g, w, h) => {
        const base = g.createLinearGradient(0, 0, 0, h);
        base.addColorStop(0, '#b02a06');
        base.addColorStop(0.5, '#ff7a14');
        base.addColorStop(1, '#b02a06');
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
            const x = rng() * w;
            const y = rng() * h;
            const r = 4 + rng() * 12;
            g.fillStyle = rng() < 0.55 ? 'rgba(60,14,4,0.75)' : 'rgba(255,214,90,0.85)';
            g.beginPath();
            g.ellipse(x, y, r * 1.8, r * 0.6, 0, 0, Math.PI * 2);
            g.fill();
            // Wrap the streaks so the scroll seam is invisible.
            if (x + r * 1.8 > w) { g.beginPath(); g.ellipse(x - w, y, r * 1.8, r * 0.6, 0, 0, Math.PI * 2); g.fill(); }
        }
    });
    if (lava) lava.wrapS = lava.wrapT = THREE.RepeatWrapping;
    const chanX = hx + 3.6;
    const chanW = 3.2;
    const chanLen = hz + 8;
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            // Flows away from the midline on both halves (mirror-fair look).
            molten.add(new THREE.PlaneGeometry(chanLen, chanW), sx * chanX, 0.18, sz * chanLen / 2,
                { rx: -Math.PI / 2, rz: Math.PI / 2, uvScale: [sz * chanLen / 14, 1] });
        }
        for (const x of [hx + 1.5, hx + 5.7]) steel.add(box(1, 0.36, chanLen * 2), sx * x, 0.18, 0, { color: 0x6a5e56 });
        // Hot rim on the court-side curb: reads as molten even at a grazing angle.
        glow.add(box(0.25, 0.06, chanLen * 2), sx * (hx + 1.9), 0.38, 0, { color: 0xff7a1a });
    }
    // Feed runners from the landmarks into the channels at z = 0.
    molten.add(new THREE.PlaneGeometry(18, 2.6), -(hx + 11), 0.06, 0, { rx: -Math.PI / 2, uvScale: [1.4, 0.4] });
    molten.add(new THREE.PlaneGeometry(7.6, 2.6), hx + 5.8, 0.06, 0, { rx: -Math.PI / 2, uvScale: [0.6, 0.4] });

    // --- Blast Furnace (west landmark) ------------------------------------------------
    const fx = -(hx + 30);
    steel.add(box(24, 3, 24), fx, 1.5, 0, { color: 0x7a6a60 });
    steel.add(cyl(7.6, 9.2, 24, 24), fx, 15, 0, { color: 0x9a6a50 });
    for (const y of [6, 11, 16, 21, 26]) steel.add(cyl(9.6 - (y - 6) * 0.07, 9.6 - (y - 6) * 0.07, 0.7, 24), fx, y, 0, { color: DARK });
    steel.add(cyl(5, 7.6, 6, 20), fx, 30, 0, { color: 0x8a6048 });
    steel.add(cyl(3.2, 3.2, 8, 16), fx, 37, 0, { color: 0x7a5a48 });
    // Downcomer pipes arching to the two hot-blast stoves behind it.
    for (const sz of [-1, 1]) {
        const sxp = fx - 14;
        const szp = sz * 15;
        steel.add(cyl(4.2, 4.2, 30, 20), sxp, 15, szp, { color: 0x7a6656 });
        steel.add(new THREE.SphereGeometry(4.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), sxp, 30, szp, { color: 0x7a6656 });
        for (const y of [8, 16, 24]) steel.add(cyl(4.4, 4.4, 0.5, 20), sxp, y, szp, { color: DARK });
        steel.add(cyl(1.1, 1.1, 18, 10), fx - 7, 35, sz * 8, { rx: sz * 1.05, color: RUST });
        steel.add(cyl(1.2, 1.2, 12, 10), fx + 2, 28, sz * 9, { rz: 0.5, color: RUST });
    }
    // Tuyere ring + tap hole: the glowing heart of the landmark.
    glow.add(cyl(9.3, 9.3, 1.1, 32), fx, 8.5, 0, { color: 0xff8a30 });
    for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        glow.add(box(1.2, 0.5, 1.2), fx + Math.cos(a) * 9.6, 10, Math.sin(a) * 9.6, { ry: -a, color: 0xffd070 });
    }
    glow.add(box(1.4, 3.4, 4.4), fx + 9.4, 4.7, 0, { color: 0xffd080 });
    // Tap-hole pour stream into the runner.
    molten.add(new THREE.PlaneGeometry(3.2, 1.6), fx + 10.6, 2.0, 0, { ry: Math.PI / 2, rz: Math.PI / 2, uvScale: [0.5, 0.2] });

    // --- Ladle 7 (east landmark) --------------------------------------------------------
    const lx = hx + 18;
    for (const sz of [-1, 1]) {
        steel.add(box(1.6, 26, 1.6), lx, 13, sz * 11, { color: YELLOW });
        steel.add(box(3, 1.2, 3), lx, 0.6, sz * 11, { color: 0x6a625c });
    }
    steel.add(box(2, 2, 24), lx, 26, 0, { color: YELLOW });
    steel.add(box(3.4, 1.4, 4), lx, 24.4, 0, { color: DARK });
    // Ladle bowl hanging from two chains, tipped toward the court.
    const tip = 0.5;
    steel.add(cyl(5.2, 4.2, 7, 24), lx + 1, 13, 0, { rz: tip, color: 0x7a5a4a });
    steel.add(cyl(5.5, 5.5, 0.8, 24), lx + 1 - Math.sin(tip) * 3.5, 13 + Math.cos(tip) * 3.5, 0, { rz: tip, color: DARK });
    glow.add(cyl(4.9, 4.9, 0.1, 24), lx + 1 - Math.sin(tip) * 3.95, 13 + Math.cos(tip) * 3.95, 0, { rz: tip, color: 0xffb040 });
    for (const sz of [-1, 1]) {
        for (let k = 0; k < 10; k++) {
            steel.add(box(0.18, 0.9, 0.5), lx, 23.6 - k * 0.85, sz * 5.6, { ry: k % 2 ? Math.PI / 2 : 0, color: 0x3a3634 });
        }
        steel.add(box(0.8, 0.8, 0.8), lx, 15, sz * 5.6, { color: DARK });
    }
    // Pour: a ribbon of metal from the lip into the mould, then the runner.
    molten.add(new THREE.PlaneGeometry(13, 1.4), lx - 4.4, 8.2, 0, { ry: Math.PI / 2, rz: Math.PI / 2, uvScale: [1.5, 0.2] });
    steel.add(box(8, 1.4, 8), lx - 4.4, 0.7, 0, { color: 0x3a3430 });
    molten.add(new THREE.PlaneGeometry(6.6, 6.6), lx - 4.4, 1.45, 0, { rx: -Math.PI / 2, uvScale: [0.6, 3] });

    // --- overhead crane bridges (static girders; the trolley rides on the slab) ---------
    for (const sz of [-1, 1]) {
        const z = sz * CRANE_Z;
        for (const dz of [-1.3, 1.3]) {
            steel.add(box(colX * 2, 1.8, 0.7), 0, GIRDER_Y, z + dz, { color: YELLOW });
            steel.add(box(colX * 2, 0.16, 0.74), 0, GIRDER_Y - 0.55, z + dz, { color: DARK });
        }
        for (const x of [-colX, colX]) steel.add(box(2.4, 2.2, 6), x, GIRDER_Y + 0.6, z, { color: 0xc08818 });
        // Rail lights under the girders mark the crane lane from the floor.
        for (let x = -colX + 6; x < colX; x += 12) glow.add(box(0.6, 0.2, 0.6), x, GIRDER_Y - 1, z, { color: 0xffb030 });
    }

    // --- hanging chains + hooks over the apron and the sidelines ---------------------
    const chain = (x, z, top, links) => {
        for (let k = 0; k < links; k++) steel.add(box(0.14, 0.62, 0.36), x, top - k * 0.56, z, { ry: k % 2 ? Math.PI / 2 : 0, color: 0x2e2a28 });
        steel.add(box(0.5, 0.9, 0.18), x, top - links * 0.56 - 0.3, z, { color: 0x6a5a40 });
    };
    for (let z = -hz; z <= hz; z += 16) {
        for (const sx of [-1, 1]) chain(sx * (hx + 8 + (Math.abs(z) % 3)), z + 3, roofY - 6, 10 + Math.floor(rng() * 14));
    }
    for (const sz of [-1, 1]) for (const x of [-40, 0, 40]) chain(x, sz * (hz + 10), roofY - 6, 16);

    // --- small props: ingot pallets, gas bottles, slag pots on the apron --------------
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const z0 = sz * (hz - 6);
            const x0 = sx * (hx + 9.5);
            for (let k = 0; k < 3; k++) {
                steel.add(box(2.2, 0.45, 1.2), x0, 0.25 + k * 0.45, z0 - sz * k * 0.05, { ry: k % 2 ? Math.PI / 2 : 0, color: k === 2 ? 0x8a6a50 : 0x5a504a });
            }
            for (let k = 0; k < 4; k++) steel.add(cyl(0.3, 0.3, 1.6, 8), x0 + 2.2 + k * 0.7, 0.8, z0 + sz * 3, { color: k % 2 ? 0x2a6a3a : 0x8a2a2a });
            steel.add(cyl(1.6, 1.1, 2, 12), x0 - sx * 1, 1, sz * (hz - 20), { color: 0x3a3230 });
            glow.add(cyl(1.4, 1.4, 0.1, 12), x0 - sx * 1, 2.0, sz * (hz - 20), { color: 0xff7a20 });
        }
    }

    // --- cover skins (only when the per-match cover roll built the colliders) ----------
    if (ctx.arena.propsEnabled !== false) {
        for (const b of coverBlocks()) {
            const { x, z, halfWidth: hw, halfDepth: hd, height: h, skin } = b;
            const w = hw * 2 + 0.06;
            const d = hd * 2 + 0.06;
            if (skin === 'deck' || skin === 'stair') {
                steel.add(box(w, h - 0.3, d), x, (h - 0.3) / 2, z, { color: 0x8a7e74 });
                steel.add(box(w + 0.1, 0.3, d + 0.1), x, h - 0.15, z, { color: 0xb0a8a0, uvScale: [w / 1.5, d / 1.5] });
                // Hazard-yellow lip on the net-facing edge reads from mid.
                glow.add(box(w + 0.12, 0.08, 0.22), x, h + 0.01, z - Math.sign(z) * (d / 2 - 0.1), { color: 0xffc030 });
                if (skin === 'deck') {
                    // Back + side handrails (thin; the ball and players pass the rail tubes).
                    const back = z + Math.sign(z) * (d / 2 - 0.1);
                    steel.add(box(w, 0.1, 0.1), x, h + 1.05, back, { color: YELLOW });
                    for (const sx of [-1, 1]) steel.add(box(0.1, 0.1, d), x + sx * (w / 2 - 0.05), h + 1.05, z, { color: YELLOW });
                    for (let k = -hw; k <= hw + 0.01; k += 2) steel.add(box(0.1, 1.05, 0.1), x + k, h + 0.52, back, { color: YELLOW });
                }
            } else if (skin === 'ingot') {
                // Stacked cooled ingots, the top row still glowing.
                const rows = 3;
                const rh = h / rows;
                for (let r = 0; r < rows; r++) {
                    const along = r % 2 === 0;
                    const n = along ? Math.max(2, Math.round(d / 0.7)) : Math.max(2, Math.round(w / 0.9));
                    for (let k = 0; k < n; k++) {
                        const t = (k + 0.5) / n - 0.5;
                        const color = r === rows - 1 ? 0xb8683a : 0x8a8078;
                        if (along) steel.add(box(w, rh * 0.94, d / n * 0.92), x, rh * (r + 0.5), z + t * d, { color });
                        else steel.add(box(w / n * 0.92, rh * 0.94, d), x + t * w, rh * (r + 0.5), z, { color });
                    }
                }
                glow.add(box(w * 0.8, 0.04, d * 0.6), x, h + 0.01, z, { color: 0xff6a20 });
            } else {
                // Casting mould: dark iron box, cooling metal on top.
                steel.add(box(w, h, d), x, h / 2, z, { color: 0x6e625a });
                for (const sy of [0.3, h - 0.35]) steel.add(box(w + 0.08, 0.22, d + 0.08), x, sy, z, { color: RUST });
                glow.add(box(w - 0.5, 0.05, d - 0.5), x, h + 0.01, z, { color: 0xff5a10 });
            }
        }
    }

    // --- signs ---------------------------------------------------------------------------
    const signs = kit.signAtlas(ctx, 4, 2, 256, 96, (g, i, x, y, w, h) => {
        const plates = [
            ['EMBER FOUNDRY', { bg: '#1a0f0a', fg: '#ffb040', border: '#ff7a20', glow: '#ff5a10', sub: 'KOR DÖKÜMHANESİ', subColor: '#ffd8a0' }],
            ['BLAST FURNACE 3', { bg: '#2a1a12', fg: '#ffd27a', border: '#ffb040' }],
            ['DANGER', { bg: '#f2c230', fg: '#1a1a1a', border: '#1a1a1a', sub: 'MOLTEN METAL', subColor: '#1a1a1a' }],
            ['RED BAY', { bg: '#7a1a14', fg: '#ffffff', border: '#ff6a5a' }],
            ['BLUE BAY', { bg: '#143a6a', fg: '#ffffff', border: '#6ab0ff' }],
            ['LADLE 7', { bg: '#2a1a12', fg: '#ffd27a', border: '#ffb040' }],
            ['NO STANDING', { bg: '#f2c230', fg: '#1a1a1a', border: '#1a1a1a', sub: 'UNDER LOAD', subColor: '#1a1a1a' }],
            ['POUR DECK', { bg: '#2a2624', fg: '#ffc030', border: '#ffc030' }]
        ];
        const [text, style] = plates[i];
        kit.paintSign(g, x, y, w, h, text, style);
    });
    const signBatch = new GeoBatch();
    const sign = (i, x, y, z, ry, sx = 8) => signBatch.add(new THREE.PlaneGeometry(sx, sx * 96 / 256), x, y, z, { ry, ...signs.uv(i) });
    for (const sz of [-1, 1]) {
        const z = sz * (backZ - 0.7);
        const ry = sz < 0 ? 0 : Math.PI;
        sign(0, 0, 33.5, z, ry, 30);
        sign(sz < 0 ? 3 : 4, 0, 21.8, z, ry, 12);   // hangs under the bay-door lintel
        for (const sx of [-1, 1]) sign(6, sx * 14, GIRDER_Y, sz * (CRANE_Z + 1.66), sz < 0 ? Math.PI : 0, 5);
        for (const sx of [-1, 1]) sign(7, sx * 50, 10, z, ry, 9);
    }
    sign(1, fx + 12.1, 5.2, 0, Math.PI / 2, 10);
    sign(5, lx - 1.4, 26, 0, -Math.PI / 2, 9);
    for (let z = -hz + 20; z <= hz - 20; z += 34) {
        sign(2, -(hx + 6.4), 1.5, z, Math.PI / 2, 3.2);
        sign(2, hx + 6.4, 1.5, z, -Math.PI / 2, 3.2);
        for (const sx of [-1, 1]) steel.add(box(0.16, 1.2, 0.16), sx * (hx + 6.5), 0.6, z, { color: DARK });
    }
    if (signs.texture) {
        const mesh = signBatch.build(new THREE.MeshBasicMaterial({ map: signs.texture, toneMapped: false }));
        if (mesh) ctx.decor(mesh, 'wall and girder signage above or beside the play volume');
    } else {
        signBatch.parts.length = 0;
    }

    // --- court decal: plate seams, scorch at the splash zones, crane lanes, bay paint ---
    kit.courtDecal(ctx, (g, w, h, s) => {
        const X = x => (x + hx) * s;
        const Z = z => (z + hz) * s;
        g.strokeStyle = 'rgba(10,6,4,0.32)';
        g.lineWidth = Math.max(1, s * 0.08);
        for (let x = -hx; x <= hx; x += 6) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
        for (let z = -hz; z <= hz; z += 6) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(w, Z(z)); g.stroke(); }
        for (let i = 0; i < 40; i++) {
            const x = X((rng() - 0.5) * hx * 2);
            const y = Z((rng() - 0.5) * hz * 2);
            const r = (3 + rng() * 6) * s;
            const soot = g.createRadialGradient(x, y, 0, x, y, r);
            soot.addColorStop(0, 'rgba(20,10,6,0.28)');
            soot.addColorStop(1, 'rgba(20,10,6,0)');
            g.fillStyle = soot;
            g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        // Scorched floor and a hazard border mark where the splash zones erupt.
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                const cx = X(sx * 66);
                const cz = Z(sz * 22);
                const scorch = g.createRadialGradient(cx, cz, 0, cx, cz, 9 * s);
                scorch.addColorStop(0, 'rgba(30,8,2,0.7)');
                scorch.addColorStop(0.7, 'rgba(70,20,4,0.35)');
                scorch.addColorStop(1, 'rgba(70,20,4,0)');
                g.fillStyle = scorch;
                g.fillRect(cx - 9 * s, cz - 9 * s, 18 * s, 18 * s);
                g.setLineDash([s * 1.2, s * 0.8]);
                g.strokeStyle = 'rgba(255,190,40,0.85)';
                g.lineWidth = s * 0.35;
                g.strokeRect(cx - 6.2 * s, cz - 5.2 * s, 12.4 * s, 10.4 * s);
                g.setLineDash([]);
            }
            // Sideline hazard stripe along the channel edge.
            const edge = sx < 0 ? 0 : X(hx - 1);
            for (let z = -hz; z < hz; z += 2) {
                g.fillStyle = (Math.round(z / 2) % 2) ? 'rgba(240,190,40,0.8)' : 'rgba(20,18,16,0.8)';
                g.fillRect(edge, Z(z), s, s * 2);
            }
        }
        // Crane lanes: dashed yellow borders + "load path" arrows.
        for (const sz of [-1, 1]) {
            const z0 = Z(sz * CRANE_Z - 2.2);
            const z1 = Z(sz * CRANE_Z + 2.2);
            g.fillStyle = 'rgba(255,190,40,0.08)';
            g.fillRect(X(-CRANE_TRAVEL - 4), z0, (CRANE_TRAVEL + 4) * 2 * s, z1 - z0);
            g.strokeStyle = 'rgba(255,190,40,0.75)';
            g.lineWidth = s * 0.25;
            g.setLineDash([s * 2, s * 1.4]);
            for (const zz of [z0, z1]) { g.beginPath(); g.moveTo(X(-CRANE_TRAVEL - 4), zz); g.lineTo(X(CRANE_TRAVEL + 4), zz); g.stroke(); }
            g.setLineDash([]);
        }
        // Bay stencils in the back courts.
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `900 ${Math.round(s * 5)}px Arial, sans-serif`;
        for (const sz of [-1, 1]) {
            g.save();
            g.translate(X(0), Z(sz * (SPAWN_Z + 10)));
            if (sz > 0) g.rotate(Math.PI);
            g.fillStyle = sz < 0 ? 'rgba(255,120,100,0.35)' : 'rgba(120,180,255,0.35)';
            g.fillText(sz < 0 ? 'BAY 1' : 'BAY 2', 0, 0);
            g.restore();
        }
    }, { opacity: 0.95 });

    // --- build the batches ------------------------------------------------------------
    const steelMesh = steel.build(new THREE.MeshLambertMaterial({ color: 0xffffff, map: panel }));
    if (steelMesh) ctx.decor(steelMesh, 'hall structure, crane girders and cover skins drawn over layout colliders');
    const glowMesh = glow.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), ctx,
        { mode: 'flicker', amp: 0.8, speed: 5 }));
    if (glowMesh) ctx.decor(glowMesh, 'lamps, furnace glow and hot metal accents');
    const moltenMesh = molten.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff, map: lava, toneMapped: false, side: THREE.DoubleSide }), ctx,
        { mode: 'scroll', speed: 0.08 }));
    if (moltenMesh) ctx.decor(moltenMesh, 'molten channels and pours outside the court');

    // Radiant heat over the channels (additive), medium/high only.
    if (ctx.animate) {
        const heatTex = kit.glowTexture(ctx, '255,120,40');
        const heat = new GeoBatch();
        for (const sx of [-1, 1]) heat.add(new THREE.PlaneGeometry(chanLen * 2, 5), sx * chanX, 2.5, 0, { ry: Math.PI / 2 });
        // Texture runs bright at the top; flip so it glows from the metal upward.
        const heatMesh = heat.build(new THREE.MeshBasicMaterial({ map: heatTex, transparent: true, opacity: 0.4, depthWrite: false,
            blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
        if (heatMesh) { heatMesh.scale.y = -1; heatMesh.position.y = 5; ctx.decor(heatMesh, 'heat shimmer above the sideline channels'); }
        // Soft light cones under the high-bay lamps (faint: additive + double-sided, and balls arc through them).
        const coneTex = kit.canvasTexture(ctx, 8, 64, (g, w, h) => {
            const grad = g.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, 'rgba(255,226,180,0.9)');
            grad.addColorStop(1, 'rgba(255,200,140,0)');
            g.fillStyle = grad;
            g.fillRect(0, 0, w, h);
        });
        const cones = new GeoBatch();
        for (const z of LAMP_Z) {
            for (const x of [-48, -16, 16, 48]) cones.add(new THREE.CylinderGeometry(1.3, 8, 16, 14, 1, true), x, 24.4, z);
        }
        const coneMesh = cones.build(new THREE.MeshBasicMaterial({ map: coneTex, transparent: true, opacity: 0.07, depthWrite: false,
            blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
        if (coneMesh) ctx.decor(coneMesh, 'light cones under the high-bay lamps');
    }

    // --- crane trolleys: parented to each slab so they ride the host clock ------------
    for (const item of ctx.arena.dynamics?.items || []) {
        if (item.el.type !== 'movingCover') continue;
        const slabY = item.mesh.position.y;
        const top = SLAB.height - slabY;
        const t = new GeoBatch({ colors: true });
        t.add(box(4.2, 1.3, 3.4), 0, GIRDER_Y + 1.4 - slabY, 0, { color: 0xc08818 });
        t.add(box(1.6, 1.0, 1.6), 0, GIRDER_Y - 0.1 - slabY, 0, { color: DARK });
        const len = GIRDER_Y - 0.6 - slabY - top;
        for (const dx of [-2.2, 2.2]) for (const dz of [-0.7, 0.7]) t.add(box(0.08, len, 0.08), dx * 0.4, top + len / 2, dz, { rz: dx * 0.04, color: 0x1a1a1a });
        t.add(box(SLAB.halfWidth * 2 - 0.4, 0.25, 0.4), 0, top + 0.12, 0, { color: 0x2a2422 });
        const mesh = t.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
        if (mesh) {
            mesh.name = 'foundry-crane-trolley';
            mesh.userData.decorative = 'crane trolley and cables riding the moving slab';
            mesh.userData.passThrough = true; // cables are thin; the slab below is the collider
            item.mesh.add(mesh);
        }
    }
}
