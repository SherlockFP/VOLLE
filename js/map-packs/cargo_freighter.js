// Cargo Freighter — the open cargo deck of a giant container ship running
// through a storm at dusk. The court is the deck between the bulwarks; the
// ship carries on past both end lines (stacked bays), the sea churns 14 m
// below, and a gantry bridge arches over midship as the landmark both spawns
// see.
//
// Lanes: a free centre lane over the hatch covers, two inner container lanes,
// and two flank corridors between a double-stack wall and the low rail.
// Height: auto parkour perch per quadrant, single containers that step onto
// the double stacks, and the crane container (a raised moving platform)
// shuttling between the two stack walls of each half.
// Dynamics: crane containers (ride them, or duck the ball under them), a
// crosswind over the midship lane, wave spray breaking over each rail in
// turn (2 s amber telegraph, knockback toward the centre), and yellow
// mooring bollards on the net line that kick the ball on.
import { mirrorXZ, pairZ } from './pack-kit.js';

const HALF_W = 64;
const HALF_L = 88;
// Crane container: hangs between the two double-stack walls of a half and
// tops out flush with them (5.2 m), so riders step across from the stacks.
const STACK_X = 42;
const CRANE_Z = -18;
const CRANE_REACH = STACK_X - 1.25 - 3.05 - 0.1;

const SEA_Y = -14;
const WALL_H = 14; // the shell hangs its team banners from this height (y 7..13 at the court edge)
const HULL = 0x1c2b3a;
const BULWARK = 0xb9b2a2;
const DECK = 0x46524e;
const STEEL = [0xa8382a, 0x2b5d8a, 0x3f7a4a, 0xd9772b, 0x8a8f96, 0x6a3a6a, 0xc9a43a, 0x24707a];

export default Object.freeze({
    id: 'cargo_freighter',
    name: Object.freeze({ en: 'Cargo Freighter', tr: 'Yük Gemisi' }),
    map: Object.freeze({
        courtWidth: HALF_W * 2, courtLength: HALF_L * 2, wallHeight: WALL_H, ceilingHeight: 0,
        floorRed: 0xb8402e, floorBlue: 0x23708f, wallColor: BULWARK,
        skyTop: 0x1b2232, skyBottom: 0xc7835a, fogColor: 0x6d6a72,
        floorMaterial: Object.freeze({ roughness: 0.62, metalness: 0.28, emissiveIntensity: 0.06 }),
        wallDecor: true, // team banners hang from the signal masts built below
        openAir: true, size: 'xxl', weather: 'storm',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['crane-containers', 'crosswind', 'wave-spray', 'bollard-bumpers']),
            fallDeathY: -12, playerSpawnZ: 68
        })
    }),
    layout: () => ({
        idea: 'container-deck',
        blocks: [
            // Double-stack walls that split each half into inner lanes + a flank corridor.
            ...mirrorXZ(STACK_X, 18, { halfWidth: 1.25, halfDepth: 6.1, height: 5.2, style: 'container-stack' }),
            // Single containers end-on to them: the step up onto the stack tops.
            ...mirrorXZ(STACK_X, 29, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            // Back-court walls guarding the spawn flanks.
            ...mirrorXZ(40, 62, { halfWidth: 1.25, halfDepth: 6.1, height: 5.2, style: 'container-stack' }),
            // Spawn-front cover (lying across the lane) and inner-lane containers.
            ...mirrorXZ(12, 50, { halfWidth: 3.05, halfDepth: 1.25, height: 2.6, style: 'container' }),
            ...mirrorXZ(18, 36, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            // Raised hatch covers either side of the centre lane (mantle-able).
            ...mirrorXZ(9, 12, { halfWidth: 3.2, halfDepth: 2, height: 2.7, style: 'bunker' }),
            // Low cargo: pallets, lashed crates, deck lockers.
            ...mirrorXZ(5.5, 40, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' }),
            ...mirrorXZ(26, 6, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(54, 46, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(22, 58, { halfWidth: 1.3, halfDepth: 1.3, height: 1.3, style: 'field-crate' }),
            ...mirrorXZ(52, 70, { halfWidth: 3.05, halfDepth: 1.25, height: 2.6, style: 'container' })
        ],
        columns: [
            // Mushroom ventilators in the flank corridors, crane posts behind the spawns.
            ...mirrorXZ(50, 26, { radius: 0.9, height: 2.4, style: 'vent' }),
            ...mirrorXZ(30, 78, { radius: 0.8, height: 7, style: 'mast' })
        ]
    }),
    parkour: Object.freeze({ style: 'container', body: 0x2c4a5e, cap: 0xf2b134 }),
    weather: Object.freeze({ rain: 0.3, storm: 0.2 }), // the pool cap is 0.5; dusk light carries the storm mood
    // Its ground ring starts 310 m out and sits at -1.4: the sea bowl below
    // rises over it, leaving only far headlands in the haze.
    backdrop: 'far_jungle',
    theme: Object.freeze({ '--ui-primary': '#e0643a', '--ui-secondary': '#2f8fb0', '--ui-bg': '#0e141c', '--ui-accent': '#f2b134' }),
    lighting: Object.freeze({ sun: [-0.62, 0.34, -0.5], sunColor: 0xffb27a, hemiSky: 0x8a98b4, hemiGround: 0x3c3a3a,
        hemiIntensity: 0.62, ambient: 0x8a92a8, ambientIntensity: 0.55, fogNear: 90, fogFar: 340 }),
    sky: Object.freeze({ horizonColor: 0xe39a64, sun: true, sunColor: 0xffa060, cloudAmount: 0.8 }),
    presentation: Object.freeze({ exposure: 1.1, sun: 1.7, bloomRadius: 0.2, bloomThreshold: 0.8 }),
    dynamics: Object.freeze([
        // Crane containers, one per half, shuttling between the stack walls. The
        // eased ping-pong peaks at pi * 75 m / period: 30 s keeps riders near run speed.
        ...pairZ({ type: 'movingPlatform', halfWidth: 3.05, halfDepth: 1.25, bottom: 2.6, height: 5.2, period: 30,
            path: [{ x: -CRANE_REACH, z: CRANE_Z }, { x: CRANE_REACH, z: CRANE_Z }], color: 0xd9772b, emissive: 0x2a1004 }),
        // Crosswind over the midship lane (port -> starboard); drifts the ball too.
        Object.freeze({ type: 'windZone', x: 0, z: 0, halfWidth: HALF_W - 2, halfDepth: 7, push: { x: 3.5, z: 0 }, ball: true }),
        // Wave spray breaking over each low rail in turn; shoves toward the centre.
        Object.freeze({ type: 'periodicHazard', x: -(HALF_W - 6.5), z: 0, halfWidth: 5, halfDepth: 36, height: 3.4,
            period: 12, start: 3, duration: 1.6, warn: 2, damage: 15, knockback: 12, knockDir: { x: 1, z: 0 }, color: 0xcff2ff }),
        Object.freeze({ type: 'periodicHazard', x: HALF_W - 6.5, z: 0, halfWidth: 5, halfDepth: 36, height: 3.4,
            period: 12, start: 9, duration: 1.6, warn: 2, damage: 15, knockback: 12, knockDir: { x: -1, z: 0 }, color: 0xcff2ff }),
        // Mooring bollards on the net line: a ball glancing off one speeds up.
        Object.freeze({ type: 'ballBumper', x: -20, z: 0, radius: 0.8, height: 1.1, boost: 1.3, color: 0xf2c230 }),
        Object.freeze({ type: 'ballBumper', x: 20, z: 0, radius: 0.8, height: 1.1, boost: 1.3, color: 0xf2c230 })
    ]),
    art: buildFreighterArt,
    drawCallBudget: 120
});

// --- scenery (outside the court; the overhead arch/gantry are decor) -------
function buildFreighterArt(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const { halfW, halfL, rng } = ctx;
    const lit = () => new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true });
    const glow = () => new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: true });
    const box = (b, w, h, d, x, y, z, color, opts = {}) => b.add(new THREE.BoxGeometry(w, h, d), x, y, z, { color, ...opts });
    const ext = 70; // ship deck past each end line
    const shipL = halfL + ext;

    // Sea: a bowl that sits 14 m under the deck by the hull and rises to the
    // horizon over the backdrop's far ground ring.
    const sea = new THREE.Mesh(new THREE.RingGeometry(0, 1800, 64, 24).rotateX(-Math.PI / 2), null);
    const ring = sea.geometry.getAttribute('position');
    for (let i = 0; i < ring.count; i++) {
        const r = Math.hypot(ring.getX(i), ring.getZ(i));
        const t = Math.min(1, Math.max(0, (r - 120) / 240));
        ring.setY(i, SEA_Y + (-1.0 - SEA_Y) * t * t * (3 - 2 * t));
    }
    sea.geometry.computeVertexNormals();
    sea.material = kit.animate(new THREE.MeshLambertMaterial({ color: 0x1d3442 }), ctx,
        { mode: 'shimmer', amp: 0.06, speed: 1.3, freq: 0.08 });
    ctx.add(sea);

    // Hull, bulwarks, the deck beyond both ends and its container bays.
    const hull = new GeoBatch({ colors: true });
    const hullX = halfW + 1.2;
    for (const s of [-1, 1]) {
        box(hull, 1.6, 15.5, shipL * 2, s * hullX, -7.4, 0, HULL);               // topsides
        box(hull, 1.7, 0.7, shipL * 2, s * hullX, SEA_Y + 1.6, 0, 0xe8e4da);       // boot stripe
        box(hull, 1.7, 1.4, shipL * 2, s * hullX, SEA_Y + 0.6, 0, 0x8a2a22);       // antifouling at the waterline
        box(hull, 0.35, 1.25, shipL * 2, s * (halfW + 0.35), 0.62, 0, BULWARK);    // bulwark
        box(hull, 0.5, 0.12, shipL * 2, s * (halfW + 0.35), 1.3, 0, 0xd9d2c0);      // capping rail
        box(hull, 0.4, 0.3, shipL * 2, s * (halfW + 0.33), 0.15, 0, 0xc0392b);      // red scupper band (inner face 5 cm proud)
        for (let z = -shipL + 3; z < shipL; z += 6) box(hull, 0.5, 1.25, 0.28, s * (halfW + 0.7), 0.62, z, 0x8f887a); // stanchions
        // Mooring bollards + fairleads along the rail, outside the court.
        for (const z of [-halfL - 20, -halfL - 44, halfL + 20, halfL + 44]) {
            box(hull, 0.9, 1.0, 0.9, s * (halfW - 2), 0.5, z, 0xf2c230);
            box(hull, 0.9, 1.0, 0.9, s * (halfW - 2), 0.5, z + 1.6, 0xf2c230);
        }
    }
    // Signal masts carrying the shell's team banners (3 x 6 m, top 1 m under
    // the wall height) at mid-side and mid-end; without them they float.
    for (const [x, z, alongX] of [[-halfW, -halfL / 2], [halfW, -halfL / 2], [-halfW, halfL / 2], [halfW, halfL / 2], [0, -halfL, true], [0, halfL, true]]) {
        const ox = Math.sign(x) * 0.45;
        const oz = Math.sign(z) * 0.45;
        for (const k of [-1.75, 1.75]) {
            box(hull, 0.3, WALL_H, 0.3, alongX ? k : x + ox, WALL_H / 2, alongX ? z + oz : z + k, 0x8f887a);
        }
        box(hull, alongX ? 3.8 : 0.25, 0.25, alongX ? 0.25 : 3.8, alongX ? 0 : x + ox, WALL_H - 0.9, alongX ? z + oz : z, 0x8f887a);
    }
    // Deck past the end lines and the transverse coamings that close each bay.
    for (const s of [-1, 1]) {
        box(hull, hullX * 2, 0.4, ext, 0, -0.25, s * (halfL + ext / 2), DECK);
        box(hull, hullX * 2 + 1.6, 15.5, 1.6, 0, -7.4, s * (shipL + 0.8), HULL);
        // Container bays: four bays of stacks across the beam, 2..6 tiers.
        for (let bay = 0; bay < 4; bay++) {
            const z = s * (halfL + 9 + bay * 15);
            for (let x = -halfW + 2; x <= halfW - 2; x += 2.6) {
                const tiers = 2 + Math.floor(rng() * (bay === 0 ? 3 : 5));
                for (let t = 0; t < tiers; t++) {
                    box(hull, 2.44, 2.55, 12.2, x, 1.3 + t * 2.6, z, STEEL[Math.floor(rng() * STEEL.length)]);
                }
            }
            // Lashing bridge in front of each bay.
            box(hull, halfW * 2, 0.25, 1.4, 0, 4.2, z - s * 7.2, 0x5a646a);
            for (let x = -halfW + 4; x <= halfW - 4; x += 12) box(hull, 0.3, 4.2, 0.3, x, 2.1, z - s * 7.2, 0x5a646a);
        }
        // Bow (+z) tapers to a stem; the stern (-z) carries a raised poop deck.
        if (s > 0) {
            const bow = new THREE.Shape();
            bow.moveTo(-hullX - 0.8, 0);
            bow.quadraticCurveTo(-hullX * 0.7, 34, 0, 52);
            bow.quadraticCurveTo(hullX * 0.7, 34, hullX + 0.8, 0);
            bow.lineTo(-hullX - 0.8, 0);
            const prism = new THREE.ExtrudeGeometry(bow, { depth: 17, bevelEnabled: false, curveSegments: 8 });
            prism.rotateX(Math.PI / 2); // shape y -> world -z, extrusion -> world -y
            hull.add(prism, 0, 1.6, shipL, { color: HULL });
            box(hull, 24, 3, 14, 0, 1.5, shipL + 12, 0xd9d2c0); // forecastle
        } else {
            box(hull, hullX * 2 + 1.6, 4, 20, 0, 2, -shipL - 10, 0xe6e1d6);
            box(hull, hullX * 2 + 1.6, 19.5, 20, 0, -9.75 + 0.05, -shipL - 10, HULL);
        }
        // Foremast / aft mast at the far ends.
        box(hull, 1.4, 22, 1.4, 0, 11, s * (shipL - 6), 0xd9d2c0);
        box(hull, 8, 0.5, 0.5, 0, 18, s * (shipL - 6), 0xd9d2c0);
    }

    // Midship bridge: two legs on sponsons outside the hull, an arch-borne
    // wheelhouse high over the net line, funnel and radar on top.
    const legX = halfW + 8;
    const archY = 27;
    for (const s of [-1, 1]) {
        box(hull, 10, 6, 18, s * legX, -6, 0, HULL);                         // sponson
        box(hull, 8, archY + 6, 12, s * legX, archY / 2 - 3, 0, 0xe6e1d6); // leg (accommodation)
        box(hull, 8.2, 0.5, 12.2, s * legX, 8, 0, 0xc9c2b4);
        box(hull, 8.2, 0.5, 12.2, s * legX, 16, 0, 0xc9c2b4);
        // Lifeboats on davits, outboard of each leg.
        for (const z of [-9, 9]) {
            hull.add(new THREE.CapsuleGeometry(1.25, 5, 4, 8), s * (legX + 5.2), 6.5, z, { rx: Math.PI / 2, color: 0xff6a1a });
            box(hull, 2.2, 0.35, 6.6, s * (legX + 5.2), 7.75, z, 0xf4f0e6);
            for (const dz of [-2.8, 2.8]) box(hull, 0.3, 4, 0.3, s * (legX + 3.6), 8, z + dz, 0x8f887a);
            for (const dz of [-2.8, 2.8]) box(hull, 2, 0.3, 0.3, s * (legX + 4.5), 10, z + dz, 0x8f887a);
        }
    }
    const span = (legX + 4) * 2;
    box(hull, span, 2.2, 13, 0, archY, 0, 0xe6e1d6);                // arch girder
    box(hull, span * 0.7, 6, 11, 0, archY + 4.1, 0, 0xf0ece2);         // wheelhouse
    box(hull, span * 0.72, 0.5, 12, 0, archY + 7.3, 0, 0x2f3438);      // roof
    box(hull, span + 8, 0.4, 4, 0, archY + 2.6, 0, 0xd9d2c0);          // bridge wings
    box(hull, 7, 14, 9, -18, archY + 14, 0, 0xc0392b);                // funnel (two-tone)
    box(hull, 7.1, 3, 9.1, -18, archY + 19.5, 0, 0x1a1d22);
    box(hull, 0.8, 12, 0.8, 16, archY + 13, 0, 0xd9d2c0);              // radar mast
    box(hull, 6, 0.4, 0.8, 16, archY + 17, 0, 0x2f3438);
    box(hull, 3, 0.5, 0.5, 16, archY + 19.4, 0, 0xd9d2c0);
    // Crane gantries over each crane lane (legs outside the rails).
    for (const sz of [-1, 1]) {
        const z = sz * -CRANE_Z;
        box(hull, span - 6, 1.6, 1.8, 0, 16, z, 0xf2b134);
        for (const s of [-1, 1]) {
            box(hull, 1.4, 17, 1.4, s * (halfW + 3), 7.5, z - 1.6, 0xf2b134);
            box(hull, 1.4, 17, 1.4, s * (halfW + 3), 7.5, z + 1.6, 0xf2b134);
            box(hull, 3, 3, 4, s * (halfW + 3), 17.5, z, 0x2f3438);         // winch house
        }
    }
    // Distant ships riding out the storm.
    const far = [[-0.9, 520], [2.2, 610], [3.6, 560], [5.1, 640]];
    for (const [a, r] of far) {
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        box(hull, 14, 7, 90, x, -1.5, z, 0x1a2028, { ry: a });
        box(hull, 12, 10, 14, x + Math.sin(a) * 30, 6, z - Math.cos(a) * 30, 0x2a3038, { ry: a });
    }
    ctx.decor(ctx.add(hull.build(lit())), 'ship structure; the arch and gantries span the court high above play');

    // Lit windows, nav lights, floodlights (one unlit batch).
    const lamps = new GeoBatch({ colors: true });
    for (const s of [-1, 1]) {
        for (let y = 2; y < archY - 2; y += 3.2) {
            for (const z of [-4, -1.3, 1.3, 4]) {
                if (rng() < 0.75) box(lamps, 0.1, 1, 1.4, s * (legX - 4.05), y, z, rng() < 0.2 ? 0xbfe4ff : 0xffd38a);
            }
        }
        box(lamps, 0.6, 0.6, 0.6, s * (span / 2 + 4), archY + 3.2, 0, s < 0 ? 0xff2a1a : 0x2aff6a); // port red / starboard green
        for (const z of [-60, -30, 30, 60]) box(lamps, 0.5, 0.3, 1.6, s * (halfW + 0.4), 1.5, z, 0xfff2c8); // rail lamps
        box(lamps, 1.2, 0.5, 1.2, s * (halfW + 3), 16.6, CRANE_Z + 2.4, 0xfff6d8);
        box(lamps, 1.2, 0.5, 1.2, s * (halfW + 3), 16.6, -CRANE_Z - 2.4, 0xfff6d8);
    }
    // Wheelhouse glazing: dark panes, a few lit by the chart tables.
    for (const sz of [-1, 1]) {
        for (let x = -span * 0.33 + 1.2; x < span * 0.33; x += 2.6) {
            box(lamps, 2.2, 2.2, 0.1, x, archY + 4.6, sz * 5.56, rng() < 0.3 ? 0xffc870 : 0x24384a);
        }
    }
    for (const [a, r] of far) {
        for (const k of [-30, 0, 30]) box(lamps, 1.2, 1.2, 1.2, Math.cos(a) * r + Math.sin(a) * k, 3, Math.sin(a) * r - Math.cos(a) * k, 0xffd38a);
    }
    ctx.add(lamps.build(glow()));

    // Masthead / funnel beacons blink (medium+).
    if (ctx.animate) {
        const beacons = new GeoBatch({ colors: true });
        box(beacons, 0.9, 0.9, 0.9, 16, archY + 20, 0, 0xff3020);
        box(beacons, 0.9, 0.9, 0.9, -18, archY + 21.6, 0, 0xff3020);
        for (const s of [-1, 1]) box(beacons, 0.9, 0.9, 0.9, 0, 22.4, s * (shipL - 6), 0xffffff);
        ctx.add(beacons.build(kit.animate(glow(), ctx, { mode: 'blink', amp: 0.15, speed: 0.6 })));
        // Foam where the swell hits the hull.
        const foam = new GeoBatch({ colors: true });
        for (const s of [-1, 1]) {
            for (let z = -shipL; z < shipL; z += 9) {
                box(foam, 3 + rng() * 3, 0.5, 7 + rng() * 4, s * (hullX + 2 + rng() * 2), SEA_Y + 0.3, z, 0xe8f2f6);
            }
        }
        ctx.add(foam.build(kit.animate(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75 }), ctx,
            { mode: 'bob', amp: 0.45, speed: 1.6 })));
    }

    // Signs: ship name on the wheelhouse (both faces) and the hull, bay boards.
    const atlas = kit.signAtlas(ctx, 2, 2, 512, 128, (g, i, x, y, w, h) => {
        const labels = [
            ['NORTHWIND MERIDIAN', { bg: '#f0ece2', fg: '#1c2b3a', border: '#c0392b' }],
            ['NORTHWIND MERIDIAN', { fg: '#f0ece2', sub: 'PORT OF REGISTRY  -  SALTMERE' }],
            ['BAY 12', { bg: '#f2b134', fg: '#1a1d22', border: '#1a1d22' }],
            ['MIND THE SPRAY', { bg: '#1a1d22', fg: '#f2b134', border: '#f2b134', sub: 'WAVES BREAK OVER THE RAIL', subColor: '#cff2ff' }]
        ];
        const [text, style] = labels[i];
        kit.paintSign(g, x, y, w, h, text, style);
    });
    if (atlas.texture) {
        const signs = new GeoBatch();
        const plane = (w, h, x, y, z, ry, cell) => signs.add(new THREE.PlaneGeometry(w, h), x, y, z, { ry, ...atlas.uv(cell) });
        plane(28, 7, 0, archY + 4.4, 5.62, 0, 0);
        plane(28, 7, 0, archY + 4.4, -5.62, Math.PI, 0);
        for (const s of [-1, 1]) {
            for (const z of [-halfL - 30, halfL + 30]) plane(44, 11, s * (hullX + 0.85), -5, z, s * Math.PI / 2, 1);
            for (const z of [-halfL - 1.5, halfL + 1.5]) plane(6, 1.5, s * (halfW + 3), 12, z, z < 0 ? 0 : Math.PI, 2);
            for (const z of [-36, 36]) plane(5, 1.25, s * (halfW + 0.56), 0.75, z, -s * Math.PI / 2, 3);
        }
        const mesh = signs.build(new THREE.MeshLambertMaterial({ map: atlas.texture, transparent: true, side: THREE.DoubleSide }));
        if (mesh) ctx.add(mesh);
    }

    // Deck paint over the court: plating seams, hatch panels, walkways,
    // tie-down sockets, spray-zone striping by the rails, bay numbers.
    kit.courtDecal(ctx, (g, w, h, s) => {
        const X = x => (x + halfW) * s;
        const Z = z => (z + halfL) * s;
        g.strokeStyle = 'rgba(20,24,28,0.22)';
        g.lineWidth = Math.max(1, s * 0.08);
        for (let z = -halfL; z <= halfL; z += 3) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(w, Z(z)); g.stroke(); }
        for (let x = -halfW; x <= halfW; x += 8) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
        // Hatch covers: big panels with heavy seams across the inner deck.
        for (const sz of [-1, 1]) {
            for (const [z0, z1] of [[4, 26], [30, 56]]) {
                const a = Z(sz < 0 ? -z1 : z0);
                const b = Z(sz < 0 ? -z0 : z1);
                for (const [x0, x1] of [[-36, -3], [3, 36]]) {
                    g.fillStyle = 'rgba(30,36,40,0.16)';
                    g.fillRect(X(x0), a, X(x1) - X(x0), b - a);
                    g.strokeStyle = 'rgba(16,18,22,0.5)';
                    g.lineWidth = s * 0.35;
                    g.strokeRect(X(x0), a, X(x1) - X(x0), b - a);
                    g.lineWidth = s * 0.15;
                    for (let x = x0 + 5.5; x < x1; x += 5.5) { g.beginPath(); g.moveTo(X(x), a); g.lineTo(X(x), b); g.stroke(); }
                }
            }
        }
        // Yellow walkways inside the stack walls and tie-down sockets.
        g.fillStyle = 'rgba(242,177,52,0.55)';
        for (const sx of [-1, 1]) {
            g.fillRect(X(sx * 45.5) - s * 0.2, 0, s * 0.4, h);
            g.fillRect(X(sx * 38) - s * 0.2, 0, s * 0.4, h);
        }
        g.fillStyle = 'rgba(14,16,20,0.45)';
        for (let x = -60; x <= 60; x += 2.6) {
            for (const z of [-75, -44, -21, 21, 44, 75]) g.fillRect(X(x) - s * 0.25, Z(z) - s * 0.25, s * 0.5, s * 0.5);
        }
        // Spray zone striping along both rails (the hazard footprint).
        for (const sx of [-1, 1]) {
            const x0 = X(sx < 0 ? -halfW + 1.5 : halfW - 11.5);
            g.save();
            g.beginPath();
            g.rect(x0, Z(-36), s * 10, Z(36) - Z(-36));
            g.clip();
            g.strokeStyle = 'rgba(207,242,255,0.28)';
            g.lineWidth = s * 0.9;
            for (let k = -40; k < 120; k += 3) { g.beginPath(); g.moveTo(x0, Z(-36 + k)); g.lineTo(x0 + s * 10, Z(-36 + k - 10)); g.stroke(); }
            g.restore();
        }
        // Bay numbers stencilled toward each team.
        g.fillStyle = 'rgba(236,232,220,0.55)';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `900 ${Math.round(s * 4)}px Arial, sans-serif`;
        for (const [label, x, z, flip] of [['07', -20, -44, false], ['08', 20, -44, false], ['09', -20, 44, true], ['10', 20, 44, true]]) {
            g.save();
            g.translate(X(x), Z(z));
            if (flip) g.rotate(Math.PI);
            g.fillText(label, 0, 0);
            g.restore();
        }
    }, { opacity: 0.9 });
}
