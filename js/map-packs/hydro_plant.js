// Hydro Plant — the machine floor of a dam's turbine hall. Generator units
// line both walls, tailrace water runs behind each spawn, and a turbine
// runner hangs from the overhead crane above the net (the landmark both
// spawns see). Mid: a pressure-release vent in the centre lane, standable
// turbine housings. Flanks: spinning turbine-blade gates. Back court: a
// catwalk per wing reached by steam-vent geysers.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 150;
const L = 180;
const SPAWN_Z = 70;
const STEEL = 0x34464e;
const TEAL = 0x3fd8d0;
const AMBER = 0xf2b134;

// Steam vents: flank geysers beside each catwalk, one centre geyser per side.
const VENTS = [
    { x: 39, z: 52, impulse: 14 },
    { x: -39, z: 52, impulse: 14 },
    { x: 0, z: 38, impulse: 16 }
];
// Pressure-release vent across the centre lane on each side of the net.
const HAZARD = { x: 0, z: 14, halfWidth: 6, halfDepth: 3 };
// Mid turbine housings (standable cover); the art paints them.
const HOUSING = { x: 20, z: 20, halfWidth: 4, halfDepth: 3, height: 2.7 };
// Turbine-blade gates on the mid-flanks.
const GATES = [{ x: 50, z: 16, spin: 1 }, { x: -50, z: 16, spin: -1 }];

export default Object.freeze({
    id: 'hydro_plant',
    name: Object.freeze({ en: 'Hydro Plant', tr: 'Hidroelektrik Santrali' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 20, ceilingHeight: 26,
        floorRed: 0xc0443a, floorBlue: 0x2a8a9a, wallColor: 0x8a9aa2,
        skyTop: 0x5d7f9c, skyBottom: 0xc4d2d8, fogColor: 0x8a9ca6,
        floorMaterial: Object.freeze({ roughness: 0.55, metalness: 0.2, emissiveIntensity: 0.08 }),
        size: 'xxl', weather: 'indoor',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['steam-geysers', 'turbine-gates', 'pressure-release', 'catwalks']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({
        idea: 'turbine-hall',
        blocks: [
            // Mid: knee-high pipe barriers by the net, standable turbine housings.
            ...mirrorXZ(9, 7, { halfWidth: 2.4, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(HOUSING.x, HOUSING.z, { halfWidth: HOUSING.halfWidth, halfDepth: HOUSING.halfDepth, height: HOUSING.height, style: 'bunker' }),
            // Flanks: crates by the net, a container lane edge further back.
            ...mirrorXZ(42, 5, { halfWidth: 1.5, halfDepth: 1, height: 1.36, style: 'crate-stack' }),
            ...mirrorXZ(64, 30, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            // Back court: tall stacks end-on beside the spawn lanes (no wall in
            // front of a spawn slot), low cover between.
            ...mirrorXZ(31, 52, { halfWidth: 1.25, halfDepth: 3.05, height: 5.2, style: 'container-stack' }),
            ...mirrorXZ(10, 46, { halfWidth: 2.2, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(66, 64, { halfWidth: 1.2, halfDepth: 1.2, height: 1.25, style: 'field-crate' })
        ],
        // Catwalk per wing: the back-court height option (geyser or double jump).
        decks: mirrorXZ(54, 54, { halfWidth: 9, halfDepth: 2.5, y: 2.6, legRadius: 0.45 })
    }),
    parkour: Object.freeze({ style: 'container', body: STEEL, cap: AMBER }),
    weather: Object.freeze({}),
    backdrop: 'factory',
    lighting: Object.freeze({ sun: [0.3, 0.9, 0.25], sunColor: 0xf4f8ff, hemiSky: 0xdfeaf2, hemiGround: 0x6a7a80,
        hemiIntensity: 0.6, ambient: 0x9cb0bc, ambientIntensity: 0.55, fogNear: 90, fogFar: 340 }),
    sky: Object.freeze({ horizonColor: 0xc4d2d8, sun: false, sunColor: 0xf4f8ff, cloudAmount: 0.5 }),
    dynamics: Object.freeze([
        ...VENTS.flatMap(v => pairZ({ type: 'jumpPad', x: v.x, z: v.z, impulse: v.impulse, color: 0x9ff4ff })),
        ...pairZ({ type: 'periodicHazard', ...HAZARD, height: 3,
            period: 11, start: 4, duration: 1.6, warn: 2.2, damage: 15, knockback: 13, color: 0xe8f6ff }),
        ...GATES.flatMap(g => pairZ({ type: 'rotatingBarrier', x: g.x, z: g.z, length: 6, radius: 0.6, height: 1.2,
            period: 7, spin: g.spin, color: AMBER }))
    ]),
    art(ctx, kit) {
        buildHall(ctx, kit);
    },
    drawCallBudget: 120
});

// --- art ----------------------------------------------------------------------
// Everything outside the court except the floor decal (y ~ 0) and the steam
// plumes (declared decor). ~9 draw calls: merged batches, one per material.
function buildHall(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const { halfW, halfL } = ctx;
    const WX = halfW + 24; // side walls
    const WZ = halfL + 24; // end walls
    const TOP = 36;        // wall top / truss bottom
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt, rb, h, seg = 20, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
    // Wall piers + roof trusses, mirrored about z = 0 and clear of the unit
    // signs at z = +-22 / +-66 (each sign sits in the bay between two piers).
    const PIERS = [11, 33, 55, 77, 99, WZ - 1].flatMap(z => [-z, z]);

    // Hall floor around the court: steel-trowelled concrete with slab joints.
    const concrete = kit.canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#7d878c';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
            const v = 105 + Math.floor(ctx.rng() * 40);
            g.fillStyle = `rgba(${v},${v + 6},${v + 10},0.25)`;
            g.fillRect(ctx.rng() * w, ctx.rng() * h, 2 + ctx.rng() * 6, 2 + ctx.rng() * 6);
        }
        g.strokeStyle = 'rgba(40,48,54,0.7)';
        g.lineWidth = 3;
        g.strokeRect(0, 0, w, h);
    }, { repeatX: (WX * 2) / 8, repeatY: (WZ * 2) / 8 });
    const shape = new THREE.Shape([
        new THREE.Vector2(-WX, -WZ), new THREE.Vector2(WX, -WZ), new THREE.Vector2(WX, WZ), new THREE.Vector2(-WX, WZ)
    ]);
    shape.holes.push(new THREE.Path([
        new THREE.Vector2(-halfW, -halfL), new THREE.Vector2(-halfW, halfL), new THREE.Vector2(halfW, halfL), new THREE.Vector2(halfW, -halfL)
    ]));
    const floorGeo = new THREE.ShapeGeometry(shape);
    const fuv = floorGeo.getAttribute('uv');
    const fpos = floorGeo.getAttribute('position');
    for (let i = 0; i < fuv.count; i++) fuv.setXY(i, (fpos.getX(i) + WX) / (WX * 2), (fpos.getY(i) + WZ) / (WZ * 2));
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ color: concrete ? 0xffffff : 0x7d878c, map: concrete }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    floor.name = 'hydro-hall-floor';
    ctx.add(floor);

    // Structure: walls, pilasters, window mullions, trusses, roof, crane,
    // generators, penstock pipes, cabinets. One vertex-coloured batch.
    const CONCRETE = 0xb4bcc0;
    const CONCRETE_DK = 0x8e989e;
    const STEEL_DK = 0x2c3a42;
    const PAINT = 0x2f7f86;   // machine teal
    const YELLOW = 0xf2b134;
    const s = new GeoBatch({ colors: true });
    // Side walls: solid lower wall + window band (mullions only: the backdrop shows through).
    for (const sx of [-1, 1]) {
        const x = sx * WX;
        s.add(box(1.2, 14, WZ * 2), x, 7, 0, { color: CONCRETE });
        s.add(box(1.6, 1.2, WZ * 2), x - sx * 0.2, 14.6, 0, { color: CONCRETE_DK });
        s.add(box(1.6, 1.6, WZ * 2), x - sx * 0.2, TOP - 0.8, 0, { color: CONCRETE_DK });
        for (const z of PIERS) s.add(box(2.4, TOP, 2.4), x - sx * 0.8, TOP / 2, z, { color: CONCRETE_DK });
        for (let z = -WZ + 3; z < WZ; z += 6) {
            if (PIERS.some(p => Math.abs(p - z) < 1.6)) continue;
            s.add(box(0.5, TOP - 16, 0.4), x, 15.2 + (TOP - 16) / 2, z, { color: STEEL_DK });
        }
        s.add(box(0.5, 0.35, WZ * 2), x, 23, 0, { color: STEEL_DK });
        // Crane rail on brackets.
        s.add(box(1.6, 1.0, WZ * 2), x - sx * 1.8, 29.9, 0, { color: YELLOW });
        // Penstock main along the wall + drops into each generator.
        s.add(cyl(1.3, 1.3, WZ * 2, 16), x - sx * 3.2, 17.5, 0, { rx: Math.PI / 2, color: PAINT });
        for (const z of PIERS) s.add(cyl(1.42, 1.42, 0.5, 16), x - sx * 3.2, 17.5, z, { rx: Math.PI / 2, color: STEEL_DK });
    }
    // End walls: intake arches below, window band above.
    for (const sz of [-1, 1]) {
        const z = sz * WZ;
        s.add(box(WX * 2, 2.5, 1.2), 0, 1.25, z, { color: CONCRETE });
        // Wall between the three intake portals (openings at x = -54, 0, 54, 28 m wide).
        for (const sx of [-1, 1]) {
            s.add(box(26, 14, 1.2), sx * 27, 9, z, { color: CONCRETE });
            s.add(box(WX - 68, 14, 1.2), sx * (68 + WX) / 2, 9, z, { color: CONCRETE });
        }
        for (const x of [-54, 0, 54]) {
            // Intake portals (water falls through them into the tailrace).
            s.add(box(28, 2, 2.4), x, 15, z - sz * 0.4, { color: CONCRETE_DK });
            for (const ex of [-14, 14]) s.add(box(2, 16, 2.4), x + ex, 8, z - sz * 0.4, { color: CONCRETE_DK });
        }
        s.add(box(WX * 2, 1.2, 1.6), 0, 16.6, z - sz * 0.2, { color: CONCRETE_DK });
        s.add(box(WX * 2, 1.6, 1.6), 0, TOP - 0.8, z - sz * 0.2, { color: CONCRETE_DK });
        for (let x = -WX + 6; x < WX; x += 6) s.add(box(0.4, TOP - 17.8, 0.5), x, 17.2 + (TOP - 17.8) / 2, z, { color: STEEL_DK });
        s.add(box(WX * 2, 0.35, 0.5), 0, 24.5, z, { color: STEEL_DK });
        // Tailrace channel curb + amber railing (the channel runs to the wall).
        s.add(box(WX * 2, 0.9, 0.8), 0, 0.45, sz * (halfL + 10), { color: CONCRETE_DK });
        s.add(box(WX * 2, 0.12, 0.12), 0, 1.9, sz * (halfL + 9.7), { color: YELLOW });
        for (let x = -WX + 3; x < WX; x += 4) s.add(box(0.12, 1.1, 0.12), x, 1.4, sz * (halfL + 9.7), { color: YELLOW });
    }
    // Roof: trusses every 18 m, purlins, deck.
    for (const z of PIERS) {
        s.add(box(WX * 2, 0.8, 0.8), 0, TOP + 0.4, z, { color: STEEL_DK });
        s.add(box(WX * 2, 0.6, 0.6), 0, TOP + 4.2, z, { color: STEEL_DK });
        for (let x = -WX; x < WX; x += 9) {
            const len = Math.hypot(9, 3.8);
            s.add(box(len, 0.35, 0.35), x + 4.5, TOP + 2.3, z, { rz: Math.atan2(3.8, 9) * ((Math.round((x + WX) / 9) % 2) ? 1 : -1), color: STEEL_DK });
        }
    }
    for (let x = -WX; x <= WX + 0.1; x += 15) s.add(box(0.5, 0.5, WZ * 2), x, TOP + 4.6, 0, { color: STEEL_DK });
    s.add(box(WX * 2 + 4, 0.6, WZ * 2 + 4), 0, TOP + 5.2, 0, { color: 0x8a989f });
    // Overhead crane over the net with a turbine runner on the hook (all
    // above the 26 m ball ceiling).
    for (const gz of [-3, 3]) {
        s.add(box(WX * 2 - 4, 1.8, 1.1), 0, 31.4, gz, { color: YELLOW });
        s.add(box(WX * 2 - 4, 0.5, 1.12), 0, 31.4, gz, { color: 0x1c2228 });
    }
    for (const sx of [-1, 1]) s.add(box(3, 2.4, 8), sx * (WX - 2.6), 31.4, 0, { color: YELLOW });
    s.add(box(6, 2, 7.4), 0, 33.2, 0, { color: 0xd8dde2 });
    for (const cx of [-0.8, 0.8]) s.add(box(0.14, 2.8, 0.14), cx, 31, 0, { color: 0x1c2228 });
    // Runner on the hook: hub + six pitched blades (bronze), lowest point y 26.2.
    s.add(cyl(2.4, 1.6, 2.6, 24), 0, 28.3, 0, { color: 0xc8913a });
    s.add(new THREE.SphereGeometry(1.6, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0, 27.8, 0, { color: 0xb07a2c });
    for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        s.add(box(5.4, 0.3, 2.2), Math.cos(a) * 4.6, 28.2, Math.sin(a) * 4.6, { ry: -a, rx: 0.5, color: 0xd9a24a });
    }
    // Generator units along both walls: stator drum, top bracket, exciter.
    for (const sx of [-1, 1]) {
        const gx = sx * (halfW + 15);
        for (const gz of [-66, -22, 22, 66]) {
            s.add(cyl(5.6, 6, 6.5, 28), gx, 3.25, gz, { color: PAINT });
            s.add(cyl(6.3, 6.3, 0.6, 28), gx, 6.8, gz, { color: STEEL_DK });
            s.add(cyl(4.4, 5.4, 1.6, 28), gx, 7.9, gz, { color: 0xc8d2d6 });
            s.add(cyl(2.2, 2.6, 2.4, 20), gx, 9.9, gz, { color: PAINT });
            s.add(cyl(1.4, 1.4, 0.5, 16), gx, 11.3, gz, { color: YELLOW });
            for (let k = 0; k < 8; k++) {
                const a = (k / 8) * Math.PI * 2;
                s.add(box(0.5, 6.2, 0.6), gx + Math.cos(a) * 5.85, 3.25, gz + Math.sin(a) * 5.85, { ry: -a, color: STEEL_DK });
            }
            s.add(cyl(0.9, 0.9, 6.4, 12), gx + sx * 4.5, 13.8, gz, { color: PAINT });
            // Unit control cabinet beside the drum, facing the court.
            s.add(box(1.2, 2.4, 4), gx, 1.2, gz - Math.sign(gz) * 9.5, { color: 0x5a6a72 });
        }
    }
    // Stair towers by the catwalk wings (outside the court, behind each corner).
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        s.add(box(6, 9, 6), sx * (halfW + 15), 4.5, sz * (halfL + 4), { color: CONCRETE_DK });
        s.add(box(6.4, 0.4, 6.4), sx * (halfW + 15), 9.2, sz * (halfL + 4), { color: YELLOW });
    }
    const structure = s.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (structure) { structure.name = 'hydro-hall-structure'; ctx.add(structure); }

    // Self-lit parts: lamp rows under the trusses, generator status rings,
    // cabinet screens, hazard stripes on the crane. One unlit batch.
    const lights = new GeoBatch({ colors: true });
    const BAYS = [0, 22, 44, 66, 88, 106].flatMap(z => (z ? [-z, z] : [0]));
    for (const z of BAYS) {
        for (let x = -WX + 12; x < WX; x += 24) lights.add(box(5, 0.25, 0.8), x, TOP - 0.2, z, { color: 0xf4fbff });
    }
    // Daylight skylights between the trusses.
    for (const x of [-72, -36, 0, 36, 72]) {
        for (const z of BAYS) if (Math.abs(z) < 100) lights.add(new THREE.PlaneGeometry(7, 15), x, TOP + 4.85, z, { rx: Math.PI / 2, color: 0xd6ecf4 });
    }
    for (const sx of [-1, 1]) {
        const gx = sx * (halfW + 15);
        for (const gz of [-66, -22, 22, 66]) {
            lights.add(new THREE.TorusGeometry(5.7, 0.16, 6, 40), gx, 5.6, gz, { rx: Math.PI / 2, color: 0x6ff6ee });
            lights.add(new THREE.TorusGeometry(4.5, 0.14, 6, 36), gx, 8.75, gz, { rx: Math.PI / 2, color: 0x6ff6ee });
            lights.add(box(0.1, 1.2, 3), gx - sx * 0.65, 1.6, gz - Math.sign(gz) * 9.5, { color: 0x7dffb0 });
        }
    }
    const lightMesh = lights.build(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    if (lightMesh) { lightMesh.name = 'hydro-hall-lights'; ctx.add(lightMesh); }

    // Tailrace water behind each spawn + spillway sheets through the intakes.
    const water = new GeoBatch();
    for (const sz of [-1, 1]) {
        water.add(new THREE.PlaneGeometry(WX * 2, WZ - halfL - 10.4), 0, 0.35, sz * (WZ + halfL + 10.4) / 2, { rx: -Math.PI / 2 });
    }
    const waterMesh = water.build(kit.animate(new THREE.MeshLambertMaterial({ color: 0x1f9aa0, emissive: 0x0b4a50 }),
        ctx, { mode: 'shimmer', amp: 0.18, speed: 1.6, freq: 0.35 }));
    if (waterMesh) { waterMesh.name = 'hydro-tailrace'; ctx.add(waterMesh); }
    // Streaks run along canvas x; the texture is turned 90 degrees so they
    // hang vertically and the 'scroll' mode (which moves u) makes them fall.
    const fallTex = kit.canvasTexture(ctx, 256, 64, (g, w, h) => {
        g.fillStyle = '#2aa7ae';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 140; i++) {
            g.fillStyle = `rgba(230,255,255,${0.15 + ctx.rng() * 0.5})`;
            g.fillRect(ctx.rng() * w, ctx.rng() * h, 10 + ctx.rng() * 40, 1 + ctx.rng() * 2);
        }
    }, { repeatX: 2, repeatY: 3 });
    const falls = new GeoBatch();
    for (const sz of [-1, 1]) for (const x of [-54, 0, 54]) {
        falls.add(new THREE.PlaneGeometry(26, 14), x, 7, sz * (WZ - 1.8), { ry: sz > 0 ? Math.PI : 0, uvScale: [1, 1] });
    }
    const fallMat = new THREE.MeshBasicMaterial({ color: fallTex ? 0xffffff : 0x2aa7ae, map: fallTex });
    if (fallTex) {
        fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
        fallTex.center.set(0.5, 0.5);
        fallTex.rotation = Math.PI / 2;
    }
    const fallMesh = falls.build(kit.animate(fallMat, ctx, { mode: 'scroll', speed: 0.6 }));
    if (fallMesh) { fallMesh.name = 'hydro-spillways'; ctx.add(fallMesh); }

    // Signage atlas: unit numbers over each generator, hall names over the intakes.
    const SIGNS = ['UNIT 1', 'UNIT 2', 'UNIT 3', 'UNIT 4', 'TURBINE HALL', 'HIGH PRESSURE', 'STEAM VENTS', 'TAILRACE'];
    const atlas = kit.signAtlas(ctx, 2, 4, 512, 128, (g, i, x, y, w, h) => {
        const warn = i === 5 || i === 6;
        kit.paintSign(g, x, y, w, h, SIGNS[i], warn
            ? { bg: '#f2b134', fg: '#1a1f24', border: '#1a1f24' }
            : { bg: '#1d3a44', fg: '#e8fbff', border: '#6ff6ee' });
    });
    if (atlas.texture) {
        const signs = new GeoBatch();
        const add = (i, x, y, z, ry, w = 12) => signs.add(new THREE.PlaneGeometry(w, w / 4), x, y, z, { ry, ...atlas.uv(i) });
        for (const sx of [-1, 1]) {
            [-66, -22, 22, 66].forEach((gz, k) => add(sx < 0 ? k : 3 - k, sx * (WX - 0.7), 20.6, gz, -sx * Math.PI / 2, 10));
        }
        for (const sz of [-1, 1]) {
            const ry = sz > 0 ? Math.PI : 0;
            add(4, 0, 20.5, sz * (WZ - 0.8), ry, 22);
            add(7, -54, 18.5, sz * (WZ - 0.8), ry, 12);
            add(7, 54, 18.5, sz * (WZ - 0.8), ry, 12);
            add(5, -27, 4.5, sz * (WZ - 0.75), ry, 10);
            add(6, 27, 4.5, sz * (WZ - 0.75), ry, 10);
        }
        const signMesh = signs.build(new THREE.MeshBasicMaterial({ map: atlas.texture }));
        if (signMesh) { signMesh.name = 'hydro-signs'; ctx.add(signMesh); }
    }

    // Steam plumes over the geysers (pass-through VFX inside the court).
    const steamTex = kit.canvasTexture(ctx, 64, 128, (g, w, h) => {
        const grad = g.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, 'rgba(255,255,255,0.75)');
        grad.addColorStop(0.5, 'rgba(235,250,255,0.3)');
        grad.addColorStop(1, 'rgba(235,250,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        // Carve vertical gaps so the column reads as wisps, not a glass tube.
        g.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 16; i++) {
            g.fillStyle = `rgba(0,0,0,${0.45 + ctx.rng() * 0.5})`;
            g.fillRect(ctx.rng() * w, ctx.rng() * h * 0.3, 2 + ctx.rng() * 7, h);
        }
        g.globalCompositeOperation = 'source-over';
    });
    const steam = new GeoBatch();
    for (const v of VENTS) for (const sz of [-1, 1]) {
        steam.add(cyl(2.9, 2.2, 7, 16, true), v.x, 3.6, sz * v.z);
        steam.add(cyl(1.6, 1.2, 10, 12, true), v.x, 5.1, sz * v.z, { ry: 0.7 });
    }
    const steamMesh = steam.build(kit.animate(new THREE.MeshBasicMaterial({
        color: 0xe4f6ff, map: steamTex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        opacity: steamTex ? 0.4 : 0.2
    }), ctx, { mode: 'pulse', amp: 0.55, speed: 3, freq: 0.08 }));
    if (steamMesh) {
        steamMesh.name = 'hydro-steam';
        steamMesh.userData.passThrough = true;
        ctx.decor(steamMesh, 'steam plume over a geyser jump pad (pass-through vfx)');
    }

    // Turbine housings: machine-teal paint + status band on the stock bunker
    // faces (flush skins; the bunker underneath is the collider).
    const skin = new GeoBatch({ colors: true });
    const { halfWidth: hw, halfDepth: hd } = HOUSING;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const cx = sx * HOUSING.x;
        const cz = sz * HOUSING.z;
        for (const f of [-1, 1]) {
            for (const [y, h, color] of [[1.45, 1.5, PAINT], [2.32, 0.16, 0x6ff6ee]]) {
                skin.add(new THREE.PlaneGeometry(hd * 2 - 0.4, h), cx + f * (hw + 0.03), y, cz, { ry: f * Math.PI / 2, color });
                skin.add(new THREE.PlaneGeometry(hw * 2 - 0.4, h), cx, y, cz + f * (hd + 0.03), { ry: f > 0 ? 0 : Math.PI, color });
            }
        }
    }
    const skinMesh = skin.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (skinMesh) {
        skinMesh.name = 'hydro-housing-skins';
        skinMesh.userData.passThrough = true;
        ctx.decor(skinMesh, 'paint skins flush on the turbine-housing cover blocks');
    }

    // Floor paint: slab joints, hazard stripes round the vents and the
    // pressure-release grate, flank lane arrows, unit stencils.
    kit.courtDecal(ctx, (g, w, h, px) => {
        const X = x => (x + halfW) * px;
        const Z = z => (z + halfL) * px;
        g.strokeStyle = 'rgba(20,28,34,0.28)';
        g.lineWidth = Math.max(1, px * 0.12);
        for (let x = -halfW + 10; x < halfW; x += 10) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
        for (let z = -halfL + 10; z < halfL; z += 10) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(w, Z(z)); g.stroke(); }
        const stripes = (x0, z0, x1, z1, band) => {
            g.save();
            g.beginPath();
            g.rect(X(x0) - band, Z(z0) - band, X(x1) - X(x0) + band * 2, Z(z1) - Z(z0) + band * 2);
            g.rect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0));
            g.clip('evenodd');
            g.fillStyle = 'rgba(242,177,52,0.85)';
            g.fillRect(X(x0) - band, Z(z0) - band, X(x1) - X(x0) + band * 2, Z(z1) - Z(z0) + band * 2);
            g.fillStyle = 'rgba(22,26,30,0.85)';
            for (let d = -h; d < w + h; d += band * 2) {
                g.beginPath();
                g.moveTo(d, Z(z0) - band); g.lineTo(d + band, Z(z0) - band);
                g.lineTo(d + band + (Z(z1) - Z(z0) + band * 2), Z(z1) + band); g.lineTo(d + (Z(z1) - Z(z0) + band * 2), Z(z1) + band);
                g.closePath(); g.fill();
            }
            g.restore();
        };
        for (const sz of [-1, 1]) {
            const z0 = sz * HAZARD.z - HAZARD.halfDepth;
            stripes(HAZARD.x - HAZARD.halfWidth, z0, HAZARD.x + HAZARD.halfWidth, z0 + HAZARD.halfDepth * 2, px * 0.6);
            // Grate slots inside the pressure vent.
            g.fillStyle = 'rgba(16,22,26,0.55)';
            for (let x = -HAZARD.halfWidth + 0.6; x < HAZARD.halfWidth - 0.4; x += 0.9) {
                g.fillRect(X(x), Z(z0 + 0.4), px * 0.45, px * (HAZARD.halfDepth * 2 - 0.8));
            }
            for (const v of VENTS) {
                const cx = X(v.x);
                const cz = Z(sz * v.z);
                g.lineWidth = px * 0.55;
                for (let k = 0; k < 12; k++) {
                    g.strokeStyle = k % 2 ? 'rgba(22,26,30,0.85)' : 'rgba(242,177,52,0.9)';
                    g.beginPath(); g.arc(cx, cz, px * 3.4, (k / 12) * Math.PI * 2, ((k + 1) / 12) * Math.PI * 2); g.stroke();
                }
            }
            // Flow arrows down each flank lane (towards the net).
            g.fillStyle = 'rgba(232,248,250,0.4)';
            for (const sx of [-1, 1]) for (const az of [24, 40, 76]) {
                const ax = X(sx * 56);
                const tip = Z(sz * (az - 3));
                const back = Z(sz * (az + 3));
                g.beginPath();
                g.moveTo(ax, tip); g.lineTo(ax + px * 2.6, back); g.lineTo(ax, back - (back - tip) * 0.35); g.lineTo(ax - px * 2.6, back);
                g.closePath(); g.fill();
            }
            // Unit stencils in the back courts.
            g.save();
            g.fillStyle = 'rgba(235,245,248,0.22)';
            g.font = `900 ${Math.round(px * 5)}px Arial, sans-serif`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.translate(X(0), Z(sz * 62));
            if (sz < 0) g.rotate(Math.PI);
            g.fillText(sz < 0 ? 'UNIT A' : 'UNIT B', 0, 0);
            g.restore();
        }
    }, { opacity: 1 });
}
