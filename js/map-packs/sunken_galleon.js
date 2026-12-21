// Sunken Galleon Cove — a sea cave at low tide. A wooden galleon wrecked
// across the cove and split open along its keel, which lies on the net: its
// two broadsides fell outward and now form a raised deck on each side of mid
// (barrel jump pads behind them), its bow and stern sit in the two sea mouths
// beyond the side walls, and a rock arch spans the cove over the net with
// light shafts falling through the roof opening. Bioluminescent algae glows
// on the rocks and in the tide pools.
//
// Lanes: centre breach (|x| < 5) through the hull, a gun-port breach between
// the two deck sections, open flanks over the low rock shelves. Height: the
// hull decks (2.9 m, pads or double jump) and the auto parkour per quadrant.
// Dynamics: the tide surges over each low flank in turn (2.5 s amber
// telegraph, shoves toward the centre), a net-wrapped cargo bale swings across
// each back-mid lane as moving cover, barrel jump pads up to the decks.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 150;
const L = 176;
const SPAWN_Z = 68;
const WOOD = 0x6b4a2e;
const WOOD_DK = 0x4a3220;
const ALGAE = 0x5dffd2;

// Split hull: two deck sections per side; the art skins these blocks.
const HULL_Z = 13;
const HULL = [
    { x: 11, halfWidth: 6, halfDepth: 2.2, height: 2.9 },
    { x: 29, halfWidth: 6, halfDepth: 2.2, height: 2.9 }
];
// Barrel jump pads behind the decks.
const PADS = [{ x: 20, z: 22 }, { x: -20, z: 22 }];
// Masts standing on the keel line (the net), x = +-MAST_X.
const MAST_X = 20;
const MAST_H = 24;
// Foremast stumps and sea stacks (layout columns, skinned in the art).
const STUMP = { x: 44, z: 9 };
const STACK = { x: 56, z: 42 };
// Tide surge strips over the low flank shelves.
const TIDE = { x: W / 2 - 7.5, halfWidth: 6, halfDepth: 48 };
// Cargo bale swing line (one per half).
const NET_Z = 40;

export default Object.freeze({
    id: 'sunken_galleon',
    name: Object.freeze({ en: 'Sunken Galleon Cove', tr: 'Batık Kalyon Koyu' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 6, ceilingHeight: 0,
        floorRed: 0xc8643c, floorBlue: 0x2f86a6, wallColor: 0x5a6e70,
        skyTop: 0x5fb2d6, skyBottom: 0xcfeef0, fogColor: 0x2f6470,
        floorMaterial: Object.freeze({ roughness: 0.6, metalness: 0.08, emissiveIntensity: 0.08 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['tide-surge', 'swinging-cargo-net', 'barrel-jump-pads', 'hull-decks']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({
        idea: 'split-hull',
        blocks: [
            // Mid: the two broadsides of the split hull (standable decks).
            ...HULL.flatMap(h => mirrorXZ(h.x, HULL_Z, { halfWidth: h.halfWidth, halfDepth: h.halfDepth, height: h.height, style: 'bunker' })),
            // Knee-high spars by the net, salvage crates beside each pad.
            ...mirrorXZ(12, 4.5, { halfWidth: 3.5, halfDepth: 0.55, height: 1.1, style: 'fallen' }),
            ...mirrorXZ(26.5, 25, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            // Flanks: boulder clusters at the shelf edge.
            ...mirrorXZ(52, 24, { halfWidth: 2.2, halfDepth: 1.6, height: 1.7, style: 'rockery' }),
            // Back court: crates and a beached spar beside the spawn lanes.
            ...mirrorXZ(8, 52, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(38, 54, { halfWidth: 3.5, halfDepth: 0.7, height: 1.4, style: 'fallen' }),
            ...mirrorXZ(52, 64, { halfWidth: 2.2, halfDepth: 1.6, height: 1.7, style: 'rockery' })
        ],
        columns: [
            // Masts on the keel line: tall landmark cover at the net.
            ...mirrorXZ(MAST_X, 0, { radius: 0.9, height: MAST_H, style: 'ruin-broken' }),
            // Broken foremast stumps on the mid flanks, sea stacks further back.
            ...mirrorXZ(STUMP.x, STUMP.z, { radius: 1.1, height: 5, style: 'ruin-broken' }),
            ...mirrorXZ(STACK.x, STACK.z, { radius: 2.2, height: 7, style: 'stone' })
        ]
    }),
    parkour: Object.freeze({ style: 'wood', body: WOOD, cap: 0x2f9a86 }),
    // Under the cave roof: no rain (it would also streak across the ball's path).
    weather: Object.freeze({}),
    backdrop: 'far_jungle',
    theme: Object.freeze({ '--ui-primary': '#e07040', '--ui-secondary': '#2f9ab8', '--ui-bg': '#0b1a20', '--ui-accent': '#5dffd2' }),
    lighting: Object.freeze({ sun: [0.3, 0.95, 0], sunColor: 0xffe6b8, hemiSky: 0x9fd6de, hemiGround: 0x34484a,
        hemiIntensity: 0.85, ambient: 0x7aa8b4, ambientIntensity: 0.7, fogNear: 80, fogFar: 320 }),
    sky: Object.freeze({ horizonColor: 0xcfeef0, sun: true, sunColor: 0xfff0c8, cloudAmount: 0.35 }),
    presentation: Object.freeze({ exposure: 1.05, sun: 1.5, bloomRadius: 0.3, bloomThreshold: 0.72 }),
    dynamics: Object.freeze([
        ...PADS.flatMap(p => pairZ({ type: 'jumpPad', x: p.x, z: p.z, impulse: 14, color: 0x7dffd8 })),
        // Cargo bale swinging across the back-mid lane; ~6 m/s peak at a 9 s period.
        ...pairZ({ type: 'movingCover', halfWidth: 2.3, halfDepth: 0.45, bottom: 0.35, height: 3.3, period: 9,
            path: [{ x: -17, z: NET_Z }, { x: 17, z: NET_Z }], color: 0x8a6a3e, emissive: 0x1c1208 }),
        // Tide surge over each low flank in turn, shoving toward the centre.
        Object.freeze({ type: 'periodicHazard', x: -TIDE.x, z: 0, halfWidth: TIDE.halfWidth, halfDepth: TIDE.halfDepth,
            height: 1.8, period: 14, start: 4, duration: 1.8, warn: 2.5, damage: 12, knockback: 13, knockDir: { x: 1, z: 0 }, color: 0x9ff6ff }),
        Object.freeze({ type: 'periodicHazard', x: TIDE.x, z: 0, halfWidth: TIDE.halfWidth, halfDepth: TIDE.halfDepth,
            height: 1.8, period: 14, start: 11, duration: 1.8, warn: 2.5, damage: 12, knockback: 13, knockDir: { x: -1, z: 0 }, color: 0x9ff6ff })
    ]),
    art: buildCove,
    drawCallBudget: 120
});

// --- art ----------------------------------------------------------------------
// ~9 draw calls: floor ring, rocks, wreck wood, sails, sea, algae glow, light
// shafts, hull skins (decor) and the court decal. Everything in the play
// volume (court footprint below ARCH_CLEAR) is declared pass-through decor.
export const ARCH_CLEAR = 24;

function buildCove(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const { halfW, halfL, rng } = ctx;
    const WX = halfW + 44;
    const WZ = halfL + 34;
    const MOUTH = 46; // |z| < MOUTH: the side walls open to the sea
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt, rb, h, seg = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
    const rockGeo = () => new THREE.DodecahedronGeometry(1, 0);
    const lit = () => new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true });
    const ROCK = [0x3c4a4c, 0x46555a, 0x34413f, 0x4f5c58];
    const rockColor = () => ROCK[Math.floor(rng() * ROCK.length)];
    // Rocks are placed for z >= 0 and mirrored, so both ends of the cove match.
    const both = (fn) => { for (const sz of [-1, 1]) fn(sz); };

    // Cove floor around the court: wet sand + shingle, with the court cut out.
    const sand = kit.canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#8a8068';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 1100; i++) {
            const v = 90 + Math.floor(rng() * 60);
            g.fillStyle = `rgba(${v},${v - 6},${v - 22},0.35)`;
            g.fillRect(rng() * w, rng() * h, 1 + rng() * 4, 1 + rng() * 4);
        }
    }, { repeatX: WX / 8, repeatY: WZ / 8 });
    // The outline stops short of the two sea mouths so the sea shows there.
    const M = halfW + 8;
    const shape = new THREE.Shape([
        [-WX, -WZ], [WX, -WZ], [WX, -MOUTH - 8], [M, -MOUTH + 6], [M, MOUTH - 6], [WX, MOUTH + 8],
        [WX, WZ], [-WX, WZ], [-WX, MOUTH + 8], [-M, MOUTH - 6], [-M, -MOUTH + 6], [-WX, -MOUTH - 8]
    ].map(([x, z]) => new THREE.Vector2(x, z)));
    shape.holes.push(new THREE.Path([
        new THREE.Vector2(-halfW, -halfL), new THREE.Vector2(-halfW, halfL), new THREE.Vector2(halfW, halfL), new THREE.Vector2(halfW, -halfL)
    ]));
    const floorGeo = new THREE.ShapeGeometry(shape);
    const fuv = floorGeo.getAttribute('uv');
    const fpos = floorGeo.getAttribute('position');
    for (let i = 0; i < fuv.count; i++) fuv.setXY(i, (fpos.getX(i) + WX) / (WX * 2), (fpos.getY(i) + WZ) / (WZ * 2));
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ color: sand ? 0xffffff : 0x8a8068, map: sand }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.name = 'cove-floor';
    ctx.add(floor);

    // Open sea under and around the cove: shows in both side mouths (where
    // the tide comes in) and out to the horizon past the cliffs.
    const sea = new GeoBatch();
    sea.add(new THREE.PlaneGeometry(2400, 2400), 0, -0.3, 0, { rx: -Math.PI / 2 });
    const seaMesh = sea.build(kit.animate(new THREE.MeshLambertMaterial({ color: 0x1d8a94, emissive: 0x0b3d44 }),
        ctx, { mode: 'shimmer', amp: 0.16, speed: 1.2, freq: 0.3 }));
    if (seaMesh) { seaMesh.name = 'cove-sea'; ctx.add(seaMesh); }

    // Cave walls, roof rim and the rock arch over the net. One flat-shaded batch.
    const rocks = new GeoBatch({ colors: true });
    const rock = (x, y, z, sx, sy, sz, color = rockColor()) => rocks.add(rockGeo(), x, y, z, {
        sx, sy, sz, rx: rng() * 0.6, ry: rng() * Math.PI, color
    });
    // End walls behind both spawns: two tiers leaning in, then the roof rim.
    both(sz => {
        for (let x = -WX; x <= WX; x += 10) {
            rock(x + rng() * 4, 12, sz * (halfL + 20 + rng() * 5), 9 + rng() * 4, 16 + rng() * 6, 8 + rng() * 3);
            rock(x + rng() * 4, 32, sz * (halfL + 16 + rng() * 4), 9 + rng() * 3, 10 + rng() * 4, 9 + rng() * 3);
            rock(x + rng() * 4, 46, sz * (halfL + 4 + rng() * 6), 10 + rng() * 3, 5 + rng() * 2, 12 + rng() * 4);
        }
        // Side walls past the sea mouths.
        for (const sx of [-1, 1]) {
            for (let z = MOUTH + 4; z <= WZ; z += 10) {
                rock(sx * (halfW + 22 + rng() * 5), 12, sz * (z + rng() * 3), 8 + rng() * 3, 16 + rng() * 6, 9 + rng() * 4);
                rock(sx * (halfW + 18 + rng() * 4), 32, sz * (z + rng() * 3), 9 + rng() * 3, 10 + rng() * 4, 9 + rng() * 3);
                rock(sx * (halfW + 8 + rng() * 6), 46, sz * (z + rng() * 3), 12 + rng() * 4, 5 + rng() * 2, 10 + rng() * 3);
            }
            // Low rock shelf at each mouth edge (what the tide washes over).
            for (let z = 4; z < MOUTH + 4; z += 7) rock(sx * (halfW + 9 + rng() * 2), 0.2, sz * z, 3 + rng() * 2, 1 + rng() * 0.6, 3 + rng() * 2);
            // Sea arches framing each mouth: pillars at +-MOUTH and a lintel.
            rock(sx * (halfW + 26), 14, sz * (MOUTH - 2), 7, 22, 7);
            for (let z = 0; z <= MOUTH; z += 8) rock(sx * (halfW + 26), 40 + (z / MOUTH) * 2, sz * z, 8, 6, 7);
        }
    });
    // The rock bridge across the cove over the net; its underside stays above ARCH_CLEAR.
    for (let x = -WX; x <= WX; x += 7) {
        const t = Math.abs(x) / WX;
        const y = 31 + 16 * t * t;
        rock(x, y, 0, 6.5, 5, 7.5);
        if (Math.abs(x) > 40) rock(x, y + 7, 0, 7, 6, 8);
    }
    const rockMesh = rocks.build(lit());
    if (rockMesh) { rockMesh.name = 'cove-rocks'; ctx.add(rockMesh); }

    // The wreck: bow (+x) and stern (-x) beached in the sea mouths, keel on
    // z = 0, broken ends toward the court; masts on the keel line inside the
    // court are layout columns, the art adds their yards and rigging above.
    const wood = new GeoBatch({ colors: true });
    const PLANK = [0xa07040, 0x8c6036, 0xb0804c];
    const hullHalf = y => 8.5 * Math.sqrt(Math.max(0, 1 - ((y - 8) / 10) ** 2)); // beam at height y
    for (const sx of [-1, 1]) {
        const x0 = halfW + 10;       // broken end
        const len = 52;
        const end = sx > 0 ? 'bow' : 'stern';
        // Strakes: planks run along x, tapering toward the far end.
        for (let k = 0; k < 9; k++) {
            const y = -1 + k * 1.15;
            for (let s = 0; s < len; s += 4) {
                const taper = end === 'bow' ? 1 - (s / len) ** 2 * 0.75 : 1 - (s / len) * 0.15;
                const ragged = s === 0 ? rng() * 3 : 0; // jagged break at the court end
                if (k > 6 && s < 6) continue;
                const zz = Math.max(0.6, hullHalf(y) * taper);
                for (const sz of [-1, 1]) {
                    wood.add(box(4.05 - ragged, 1.05, 0.35), sx * (x0 + s + 2 + ragged / 2), y, sz * zz,
                        { ry: sz * sx * (end === 'bow' ? 0.05 + s / len * 0.25 : 0.02), color: PLANK[(k + s / 4) % 3 | 0] });
                }
            }
        }
        // Ribs exposed at the broken end.
        for (let s = 0; s < 10; s += 2.5) {
            for (let k = 0; k < 8; k++) {
                const y = 0 + k * 1.4;
                for (const sz of [-1, 1]) wood.add(box(0.5, 1.5, 0.5), sx * (x0 - 1.5 + s), y, sz * hullHalf(y) * 0.97, { color: WOOD_DK });
            }
        }
        // Keel, deck beams and a stern castle or bowsprit.
        wood.add(box(len + 4, 1.2, 1.2), sx * (x0 + len / 2), -0.4, 0, { color: WOOD_DK });
        for (let s = 8; s < len - 4; s += 3) wood.add(box(0.4, 0.4, hullHalf(8) * 2 * (end === 'bow' ? 1 - (s / len) ** 2 * 0.7 : 1)), sx * (x0 + s), 8.4, 0, { color: WOOD_DK });
        if (end === 'stern') {
            wood.add(box(14, 6, 15), sx * (x0 + len - 8), 12, 0, { color: 0x5a3e26 });
            wood.add(box(14.4, 0.5, 15.4), sx * (x0 + len - 8), 15.2, 0, { color: WOOD_DK });
            for (const z of [-5, -1.7, 1.7, 5]) wood.add(box(0.3, 2, 1.6), sx * (x0 + len - 0.9), 12, z, { color: 0xffc46a });
        } else {
            wood.add(cyl(0.35, 0.7, 26, 8), sx * (x0 + len + 8), 13, 0, { rz: sx * -1.15, color: WOOD_DK });
        }
        // A tall mast on each beached end: the far silhouette from both spawns.
        const mx = sx * (x0 + 26);
        wood.add(cyl(0.6, 0.85, 40, 10), mx, 18, 0, { color: WOOD_DK });
        for (const [y, w] of [[30, 22], [22, 26]]) wood.add(cyl(0.3, 0.3, w, 6), mx, y, 0, { rx: Math.PI / 2, color: WOOD_DK });
        wood.add(box(2.4, 1.2, 2.4), mx, 34, 0, { color: WOOD });
    }
    // In-court masts: rigging blocks, iron bands and a yard above the play volume.
    for (const sx of [-1, 1]) {
        const x = sx * MAST_X;
        wood.add(cyl(0.6, 0.75, 6, 10), x, MAST_H + 3, 0, { color: WOOD_DK });
        wood.add(cyl(0.28, 0.28, 16, 6), x, MAST_H + 4.6, 0, { rz: Math.PI / 2, color: WOOD_DK });
        // Crow's nest under the topmast.
        wood.add(cyl(1.5, 1.1, 1.2, 10), x, MAST_H + 1.2, 0, { color: WOOD });
    }
    const woodMesh = wood.build(lit());
    if (woodMesh) { woodMesh.name = 'galleon-wreck'; ctx.add(woodMesh); }

    // Torn sails: tattered cloth on the beached masts (outside the court).
    const sailTex = kit.canvasTexture(ctx, 128, 128, (g, w, h) => {
        g.fillStyle = '#d8ccb0';
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(120,100,70,0.35)';
        for (let i = 0; i < 6; i++) g.fillRect(0, (i + 0.5) * h / 6, w, 2);
        g.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 9; i++) {
            const x = rng() * w;
            g.beginPath();
            g.moveTo(x - 10, h); g.lineTo(x + 6, h * (0.3 + rng() * 0.4)); g.lineTo(x + 18, h);
            g.closePath(); g.fill();
        }
        g.globalCompositeOperation = 'source-over';
    });
    const sails = new GeoBatch();
    for (const sx of [-1, 1]) {
        const mx = sx * (halfW + 36);
        sails.add(new THREE.PlaneGeometry(18, 8, 4, 2), mx + 0.6 * sx, 26, 0, { ry: Math.PI / 2 });
        sails.add(new THREE.PlaneGeometry(14, 6, 4, 2), mx + 0.6 * sx, 18.5, 0, { ry: Math.PI / 2 });
        // Torn topsails over the net, facing both spawns (above ARCH_CLEAR).
        sails.add(new THREE.PlaneGeometry(14, 4, 4, 2), sx * MAST_X, ARCH_CLEAR + 2.5, 0);
    }
    const sailMesh = sails.build(kit.animate(new THREE.MeshLambertMaterial({
        color: 0xffffff, map: sailTex, transparent: !!sailTex, alphaTest: 0.4, side: THREE.DoubleSide
    }), ctx, { mode: 'wave', amp: 0.5, speed: 1.4, freq: 0.2, anchorTop: true }));
    if (sailMesh) { sailMesh.name = 'galleon-sails'; ctx.add(sailMesh); }

    // Bioluminescent algae: glowing crusts at the cave-wall feet, along the
    // shelves and on the wreck's waterline. One unlit, slowly pulsing batch.
    const algae = new GeoBatch({ colors: true });
    const GLOW = [0x5dffd2, 0x3fd8ff, 0x8affa0];
    const blob = (x, y, z, s) => algae.add(new THREE.IcosahedronGeometry(1, 0), x, y, z,
        { sx: s, sy: s * 0.35, sz: s * (0.6 + rng() * 0.6), ry: rng() * 3, color: GLOW[Math.floor(rng() * 3)] });
    both(sz => {
        for (let x = -WX + 6; x < WX; x += 5 + rng() * 4) blob(x, 0.3 + rng() * 3, sz * (halfL + 12 + rng() * 3), 1 + rng() * 1.6);
        for (const sx of [-1, 1]) {
            for (let z = MOUTH + 6; z < WZ; z += 6 + rng() * 4) blob(sx * (halfW + 14 + rng() * 3), 0.3 + rng() * 3, sz * z, 1 + rng() * 1.6);
            for (let z = 6; z < MOUTH; z += 5 + rng() * 3) blob(sx * (halfW + 3 + rng() * 3), 0.25, sz * z, 0.8 + rng());
            for (let s = 0; s < 44; s += 4 + rng() * 3) blob(sx * (halfW + 12 + s), 0.6 + rng() * 1.2, sz * (hullHalf(0.5) + 0.3), 0.7 + rng() * 0.8);
        }
        // Speckles under the arch rim.
        for (let x = -60; x <= 60; x += 9) blob(x + rng() * 4, 25.5 + rng() * 2, sz * (4 + rng() * 3), 0.6 + rng() * 0.6);
    });
    const algaeMesh = algae.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx,
        { mode: 'pulse', amp: 0.55, speed: 1.1, freq: 0.05 }));
    if (algaeMesh) { algaeMesh.name = 'cove-algae'; ctx.add(algaeMesh); }

    // Shafts of light through the roof opening, either side of the arch.
    const shaftTex = kit.canvasTexture(ctx, 32, 128, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, 'rgba(255,240,200,0.3)');
        grad.addColorStop(0.7, 'rgba(255,236,190,0.08)');
        grad.addColorStop(1, 'rgba(255,236,190,0.02)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    });
    const shafts = new GeoBatch();
    for (const sz of [-1, 1]) {
        shafts.add(cyl(4, 7, 46, 16, true), 6, 23, sz * 30, { rz: -0.2 });
        shafts.add(cyl(3, 6, 46, 14, true), -30, 23, sz * 52, { rz: -0.2 });
        shafts.add(cyl(3, 6, 46, 14, true), 38, 23, sz * 20, { rz: -0.2 });
    }
    const shaftMesh = shafts.build(new THREE.MeshBasicMaterial({
        color: 0xfff0c8, map: shaftTex, transparent: true, opacity: shaftTex ? 0.25 : 0.06, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
    }));
    if (shaftMesh) {
        shaftMesh.name = 'cove-light-shafts';
        shaftMesh.userData.passThrough = true;
        ctx.decor(shaftMesh, 'light shafts from the roof opening (pass-through vfx)');
    }

    // In-court skins: hull planking on the deck blocks (flush, the bunker
    // underneath is the collider), wooden staves round each barrel pad.
    const skin = new GeoBatch({ colors: true });
    for (const h of HULL) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const cx = sx * h.x;
        const cz = sz * HULL_Z;
        const hw = h.halfWidth + 0.04;
        const hd = h.halfDepth + 0.04;
        const strakes = 5;
        for (let k = 0; k < strakes; k++) {
            const y = (k + 0.5) * h.height / strakes;
            const ph = h.height / strakes - 0.04;
            const color = PLANK[(k + (sx > 0 ? 1 : 0)) % 3];
            for (const f of [-1, 1]) {
                skin.add(new THREE.PlaneGeometry(hw * 2, ph), cx, y, cz + f * hd, { ry: f > 0 ? 0 : Math.PI, color });
                skin.add(new THREE.PlaneGeometry(hd * 2, ph), cx + f * hw, y, cz, { ry: f * Math.PI / 2, color });
            }
        }
        // Deck boards on top + a dark rail along the net-facing edge.
        for (let i = 0; i < 6; i++) {
            const bx = cx - hw + (i + 0.5) * hw * 2 / 6;
            skin.add(new THREE.PlaneGeometry(hw * 2 / 6 - 0.06, hd * 2), bx, h.height + 0.02, cz, { rx: -Math.PI / 2, color: i % 2 ? 0xc09868 : 0xb08858 });
        }
        skin.add(box(hw * 2, 0.18, 0.2), cx, h.height + 0.09, cz - sz * (hd - 0.1), { color: WOOD_DK });
        // Glowing algae line along the waterline of each section.
        for (const f of [-1, 1]) skin.add(new THREE.PlaneGeometry(hw * 2 - 0.6, 0.12), cx, 0.35, cz + f * (hd + 0.03), { ry: f > 0 ? 0 : Math.PI, color: ALGAE });
    }
    // Dark-wood skins and iron bands on the in-court masts (the column is the collider).
    for (const sx of [-1, 1]) skin.add(cyl(0.93, 0.95, MAST_H, 12, true), sx * MAST_X, MAST_H / 2, 0, { color: 0x6a4a2e });
    // The engine draws the stump and sea-stack columns as pale sandstone; dress
    // them as a broken wooden foremast and dark sea-cave rock (colliders unchanged).
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        skin.add(cyl(1.02, 1.16, 5.05, 10), sx * STUMP.x, 2.52, sz * STUMP.z, { color: 0x5a3e26 });
        skin.add(cyl(2.9, 2.3, 7.52, 8), sx * STACK.x, 3.76, sz * STACK.z, { color: 0x2c3436 });
    }
    for (const sx of [-1, 1]) for (const y of [4, 9, 14, 19]) skin.add(new THREE.TorusGeometry(0.95, 0.09, 4, 16), sx * MAST_X, y, 0, { rx: Math.PI / 2, color: 0x2a2a2a });
    for (const p of PADS) for (const sz of [-1, 1]) {
        skin.add(cyl(3.05, 3.1, 0.34, 24, true), p.x, 0.17, sz * p.z, { color: 0x7a5432 });
        for (const y of [0.08, 0.3]) skin.add(new THREE.TorusGeometry(3.12, 0.05, 4, 32), p.x, y, sz * p.z, { rx: Math.PI / 2, color: 0x2a2a2a });
    }
    const skinMesh = skin.build(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3a2412, side: THREE.DoubleSide }));
    if (skinMesh) {
        skinMesh.name = 'galleon-hull-skins';
        skinMesh.userData.passThrough = true;
        ctx.decor(skinMesh, 'plank skins flush on the hull-deck cover blocks and barrel-pad rims');
    }

    // Floor paint: wet tide flats on the flanks with tide pools, sand ripples,
    // the keel's shadow on the net line and algae speckle round the pools.
    kit.courtDecal(ctx, (g, w, h, px) => {
        const X = x => (x + halfW) * px;
        const Z = z => (z + halfL) * px;
        // Sand ripples.
        g.strokeStyle = 'rgba(60,44,24,0.10)';
        g.lineWidth = Math.max(1, px * 0.25);
        for (let z = -halfL + 3; z < halfL; z += 3.2) {
            g.beginPath();
            for (let x = -halfW; x <= halfW; x += 4) {
                const y = Z(z + Math.sin(x * 0.12 + z * 0.3) * 0.6);
                if (x === -halfW) g.moveTo(X(x), y); else g.lineTo(X(x), y);
            }
            g.stroke();
        }
        // Wet tide flats under the surge strips, with a foam line on the inner edge.
        for (const sx of [-1, 1]) {
            const inner = sx * (TIDE.x - TIDE.halfWidth);
            const outer = sx * halfW;
            const x0 = Math.min(inner, outer);
            const grad = g.createLinearGradient(X(inner), 0, X(outer), 0);
            grad.addColorStop(0, 'rgba(20,70,80,0.15)');
            grad.addColorStop(1, 'rgba(14,60,72,0.55)');
            g.fillStyle = grad;
            g.fillRect(X(x0), Z(-TIDE.halfDepth), Math.abs(outer - inner) * px, TIDE.halfDepth * 2 * px);
            g.strokeStyle = 'rgba(230,252,255,0.55)';
            g.lineWidth = px * 0.35;
            g.beginPath();
            for (let z = -TIDE.halfDepth; z <= TIDE.halfDepth; z += 1.5) {
                const x = X(inner + sx * Math.sin(z * 0.4) * 0.5);
                if (z === -TIDE.halfDepth) g.moveTo(x, Z(z)); else g.lineTo(x, Z(z));
            }
            g.stroke();
        }
        // Tide pools: in the flats and beside the back-court rocks.
        const pools = [[66, 16, 3.2, 2], [69, 34, 2.4, 3], [64, 4, 2, 1.4], [58, 54, 3, 2], [30, 66, 2.2, 1.5], [46, 32, 2, 1.4]];
        for (const [px0, pz0, rx, rz] of pools) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const cx = X(sx * px0);
            const cz = Z(sz * pz0);
            g.fillStyle = 'rgba(12,70,84,0.75)';
            g.beginPath(); g.ellipse(cx, cz, rx * px, rz * px, 0, 0, Math.PI * 2); g.fill();
            g.strokeStyle = 'rgba(93,255,210,0.8)';
            g.lineWidth = px * 0.25;
            g.beginPath(); g.ellipse(cx, cz, rx * px * 1.05, rz * px * 1.05, 0, 0, Math.PI * 2); g.stroke();
            g.fillStyle = 'rgba(140,255,220,0.85)';
            for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2 + px0;
                const r = 1.25 + 0.25 * Math.sin(i * 7.1);
                g.fillRect(cx + Math.cos(a) * rx * px * r, cz + Math.sin(a) * rz * px * r, px * 0.25, px * 0.25);
            }
        }
        // The keel's dark timber under the net, broken through at the centre breach.
        g.fillStyle = 'rgba(40,26,14,0.55)';
        for (const sx of [-1, 1]) g.fillRect(X(sx > 0 ? 5 : -halfW + 12), Z(-0.6), (halfW - 17) * px, 1.2 * px);
    }, { opacity: 1 });
}
