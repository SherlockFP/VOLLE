// Rustline Rail Yard — a big freight yard at golden hour. Two live main lines
// run the outer flanks (x = ±54): every 11 s a freight train thunders down one
// of them (east line runs red -> blue, west line blue -> red), announced by
// flashing crossing lights and a blinking amber lane 3 s ahead. Slow boxcars
// shunt up and down an inner siding on each flank as moving, rideable cover.
// A gantry crane straddling the midline is the landmark seen from both spawns.
//
// Gameplay state is the pack's dynamics only (periodicHazard segments that
// follow the train, movingCover boxcars). The art layer draws the train from
// the same numbers (trainHeadS) and the same host clock (arena.dynamics.time),
// so what you see is what hits you.
import { mirrorXZ, pairZ } from './pack-kit.js';

const HALF_W = 70;
const HALF_L = 85;
const TRACK_X = 54;          // main lines (train lanes), one per flank
const LANE_HW = 2.4;         // hazard half-width: rails + clearance
const SIDING_X = 42;         // boxcar shunting siding, one per flank
// Hazard segments tile the lane (the validator keeps 1 m off the end walls).
// Short segments keep a hit within one pitch (~10 m, 0.23 s) of the drawn
// train; the 0.5 m gap is the body pad, so padded neighbours touch without
// overlapping (no double hit on a seam, no safe seam either).
const SEGS = 16;
const SEG_PITCH = 2 * (HALF_L - 1) / SEGS;

// One schedule for both lines; the west line is half a period later.
export const TRAIN = Object.freeze({
    period: 22,    // s between trains on one line
    enter: 5,      // s into the cycle when the head reaches the near court edge
    speed: 45,     // m/s
    length: 72,    // m, loco + 4 cars (matches the art)
    warnLead: 3,   // s of lights / amber lane before the head enters the court
    segHalf: SEG_PITCH / 2 - 0.5 // hazard segment half-length
});
export const TRACKS = Object.freeze([
    Object.freeze({ x: TRACK_X, dir: 1, offset: 0 }),
    Object.freeze({ x: -TRACK_X, dir: -1, offset: TRAIN.period / 2 })
]);

const cycle = (t, period, offset) => {
    const x = (t + offset) % period;
    return x < 0 ? x + period : x;
};

// Head of the train along its travel axis s = dir * z (court edge at -HALF_L
// when it enters). Values far outside the court mean the train is off-stage.
export function trainHeadS(track, t) {
    return -HALF_L + TRAIN.speed * (cycle(t, TRAIN.period, track.offset) - TRAIN.enter);
}

// periodicHazard segments that turn active exactly while the train overlaps
// them; all of a line's segments start blinking together warnLead s early.
function trainHazards(track) {
    const out = [];
    for (let i = 0; i < SEGS; i++) {
        const sc = -(HALF_L - 1) + SEG_PITCH * (i + 0.5);
        const lead = (sc - TRAIN.segHalf + HALF_L) / TRAIN.speed;
        out.push(Object.freeze({
            type: 'periodicHazard', look: 'train', x: track.x, z: track.dir * sc,
            halfWidth: LANE_HW, halfDepth: TRAIN.segHalf, height: 4.6,
            period: TRAIN.period, offset: track.offset, start: TRAIN.enter + lead,
            duration: (2 * TRAIN.segHalf + TRAIN.length) / TRAIN.speed,
            warn: TRAIN.warnLead + lead,
            damage: 25, knockback: 18, knockDir: Object.freeze({ x: -Math.sign(track.x), z: 0 }),
            color: 0xff5a1a
        }));
    }
    return out;
}

const boxcar = (x, offset) => pairZ({
    type: 'movingCover', path: [{ x, z: 9 }, { x, z: 45 }], period: 20, offset,
    halfWidth: 1.6, halfDepth: 6.5, height: 3.0, color: 0x9a4a2c, emissive: 0x160a05
});

// --- art helpers (pure; THREE comes from the kit) ------------------------------
// Boxcar atlas: u 0..0.75 = car side, 0.75..1 top half = ribbed roof/end,
// 0.75..1 bottom half = plain painted steel (loco hoods, tanks).
const UV_SIDE = [0, 0, 0.75, 1];
const UV_ROOF = [0.76, 0.52, 0.99, 0.99];
const UV_PLAIN = [0.77, 0.04, 0.98, 0.46];

function remapFace(uv, face, [u0, v0, u1, v1]) {
    for (let v = 0; v < 4; v++) {
        const i = face * 4 + v;
        uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
}

// Box faces: +x, -x, +y, -y, +z, -z. Long axis z: sides get the car art.
function carUV(geo, plain = false) {
    const uv = geo.getAttribute('uv');
    for (let face = 0; face < 6; face++) {
        remapFace(uv, face, plain ? UV_PLAIN : face < 2 ? UV_SIDE : face === 3 ? UV_PLAIN : UV_ROOF);
    }
    uv.needsUpdate = true;
    return geo;
}

function speckle(g, w, h, rng, count, colors, size = [1, 3]) {
    for (let i = 0; i < count; i++) {
        g.fillStyle = colors[Math.floor(rng() * colors.length)];
        const s = size[0] + rng() * (size[1] - size[0]);
        g.fillRect(rng() * w, rng() * h, s, s * (0.6 + rng() * 0.8));
    }
}

function paintCarAtlas(g, w, h, rng) {
    const sw = w * 0.75;
    // Side: light neutral steel (tinted per car by vertex colour).
    g.fillStyle = '#e4ddd2';
    g.fillRect(0, 0, sw, h);
    for (let x = 6; x < sw; x += 24) {
        g.fillStyle = 'rgba(60,40,30,0.28)';
        g.fillRect(x, h * 0.1, 5, h * 0.74);
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.fillRect(x + 5, h * 0.1, 2, h * 0.74);
    }
    g.fillStyle = 'rgba(40,28,22,0.55)';
    g.fillRect(0, 0, sw, h * 0.07);
    g.fillRect(0, h * 0.83, sw, h * 0.04);
    // Sliding door + rails.
    g.fillStyle = 'rgba(70,46,34,0.42)';
    g.fillRect(sw * 0.4, h * 0.12, sw * 0.2, h * 0.7);
    g.fillStyle = 'rgba(30,22,18,0.8)';
    g.fillRect(sw * 0.38, h * 0.1, sw * 0.24, 5);
    g.fillRect(sw * 0.38, h * 0.8, sw * 0.24, 5);
    g.fillRect(sw * 0.57, h * 0.42, 6, h * 0.12);
    // Stencils: road name + car number (original livery).
    g.fillStyle = 'rgba(250,244,232,0.92)';
    g.font = `900 ${Math.round(h * 0.15)}px Arial, sans-serif`;
    g.textBaseline = 'middle';
    g.fillText('RUSTLINE', sw * 0.06, h * 0.3);
    g.font = `700 ${Math.round(h * 0.09)}px Arial, sans-serif`;
    g.fillText('RLX 40 217', sw * 0.06, h * 0.46);
    g.fillText('CAPY 100000', sw * 0.68, h * 0.62);
    g.fillStyle = '#f2c230';
    g.fillRect(sw * 0.06, h * 0.56, sw * 0.18, h * 0.04);
    // Weathering streaks.
    for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(${90 + rng() * 40},${50 + rng() * 20},30,${0.05 + rng() * 0.12})`;
        g.fillRect(rng() * sw, h * (0.08 + rng() * 0.5), 2 + rng() * 5, h * (0.1 + rng() * 0.3));
    }
    // Underframe band with bogie silhouettes.
    g.fillStyle = '#2a2420';
    g.fillRect(0, h * 0.87, sw, h * 0.13);
    g.fillStyle = '#141110';
    for (const cx of [0.12, 0.22, 0.78, 0.88]) {
        g.beginPath();
        g.arc(sw * cx, h * 0.95, h * 0.07, 0, Math.PI * 2);
        g.fill();
    }
    // Roof / ends: ribbed weathered steel.
    g.fillStyle = '#b9b2a8';
    g.fillRect(sw, 0, w - sw, h / 2);
    for (let y = 4; y < h / 2; y += 12) {
        g.fillStyle = 'rgba(40,30,24,0.35)';
        g.fillRect(sw, y, w - sw, 3);
    }
    // Plain painted steel with grime.
    g.fillStyle = '#e8e2d8';
    g.fillRect(sw, h / 2, w - sw, h / 2);
    speckle(g, w - sw, h / 2, rng, 260, ['rgba(80,60,40,0.12)', 'rgba(255,255,255,0.12)'], [1, 4]);
}

function paintGravel(g, w, h, rng) {
    g.fillStyle = '#7d6f61';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, rng, 2600, ['#6a5e52', '#8f8274', '#5a5048', '#a09282', '#74675a', '#9a7a5a'], [1, 3.5]);
    for (let i = 0; i < 6; i++) {
        const grad = g.createRadialGradient(rng() * w, rng() * h, 2, rng() * w, rng() * h, 40 + rng() * 50);
        grad.addColorStop(0, 'rgba(40,30,24,0.22)');
        grad.addColorStop(1, 'rgba(40,30,24,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    }
}

// One 2.6 m tile of track bed: ballast with 4 timber sleepers (rails are 3D).
function paintTrackBed(g, w, h, rng) {
    g.fillStyle = '#6b6158';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, rng, 900, ['#5a524a', '#857a6e', '#4a433c', '#9a8e80'], [1, 3]);
    for (let k = 0; k < 4; k++) {
        const y = (k + 0.5) * (h / 4);
        g.fillStyle = '#4a3828';
        g.fillRect(w * 0.12, y - h * 0.045, w * 0.76, h * 0.09);
        g.fillStyle = 'rgba(255,220,170,0.12)';
        g.fillRect(w * 0.12, y - h * 0.045, w * 0.76, h * 0.015);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, w * 0.06, h);
    g.fillRect(w * 0.94, 0, w * 0.06, h);
}

const SIGNS = [
    ['RUSTLINE', { bg: '#1d1712', fg: '#f2b33a', border: '#f2b33a', sub: 'FREIGHT YARD 7', subColor: '#f4e6cc' }],
    ['TRACK 1', { bg: '#f4efe4', fg: '#1d1712', border: '#1d1712' }],
    ['TRACK 2', { bg: '#f4efe4', fg: '#1d1712', border: '#1d1712' }],
    ['LIVE TRACK', { bg: '#f2c230', fg: '#14110e', border: '#14110e', sub: 'TRAINS PASS AT SPEED', subColor: '#14110e' }],
    ['CLEAR WHEN', { bg: '#a8281c', fg: '#fff4e0', sub: 'LIGHTS FLASH', subColor: '#fff4e0' }],
    ['', { bg: '#fff6dc' }],
    ['DOCK A', { bg: '#2a3a44', fg: '#f4efe4', border: '#f2b33a' }],
    ['DOCK B', { bg: '#2a3a44', fg: '#f4efe4', border: '#f2b33a' }]
];

export default Object.freeze({
    id: 'rail_yard',
    name: Object.freeze({ en: 'Rustline Rail Yard', tr: 'Paslı Hat Demiryolu' }),
    map: Object.freeze({
        courtWidth: HALF_W * 2, courtLength: HALF_L * 2, wallHeight: 16, ceilingHeight: 0,
        floorRed: 0xa4583a, floorBlue: 0x3e7480, wallColor: 0xb8743a,
        skyTop: 0x5f86bd, skyBottom: 0xf6c48a, fogColor: 0xe6b88c,
        floorMaterial: Object.freeze({ roughness: 0.86, metalness: 0.06, emissiveIntensity: 0.05 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['flank-trains', 'shunting-boxcars', 'container-cover']),
            fallDeathY: -12, playerSpawnZ: 60
        })
    }),
    // Static cover (built on the per-match cover roll). Quadrant x>0, z>0 is
    // mirrored to all four: mid containers, a lane of low barriers, an outer
    // siding strip of containers between the main line and the fence.
    layout: () => ({
        idea: 'freight-yard',
        blocks: [
            ...mirrorXZ(12, 14, { halfWidth: 3.05, halfDepth: 1.25, height: 2.6, style: 'container' }),
            ...mirrorXZ(7, 30, { halfWidth: 2.2, halfDepth: 0.5, height: 1.1, style: 'jersey' }),
            ...mirrorXZ(22, 6, { halfWidth: 1.1, halfDepth: 1.1, height: 1.3, style: 'pallet' }),
            ...mirrorXZ(26, 20, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(20, 44, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(63.5, 16, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(63.5, 34, { halfWidth: 1.25, halfDepth: 3.05, height: 5.2, style: 'container-stack' }),
            ...mirrorXZ(63.5, 47, { halfWidth: 1.25, halfDepth: 3.05, height: 2.6, style: 'container' }),
            ...mirrorXZ(63, 70, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' })
        ]
    }),
    parkour: Object.freeze({ style: 'container', body: 0x7d3a2a, cap: 0xe8a23a }),
    weather: Object.freeze({}),
    backdrop: 'far_desert',
    theme: Object.freeze({ '--ui-primary': '#e8a23a', '--ui-secondary': '#3e7f86', '--ui-bg': '#17110c', '--ui-accent': '#c4552c' }),
    lighting: Object.freeze({
        sun: [-0.74, 0.34, 0.58], sunColor: 0xffc27a, hemiSky: 0xffe2bd, hemiGround: 0x6a4a34,
        hemiIntensity: 0.62, ambient: 0xc8906c, ambientIntensity: 0.42, fogNear: 140, fogFar: 460
    }),
    sky: Object.freeze({ horizonColor: 0xffb46e, sun: true, sunColor: 0xffb35a, cloudAmount: 0.35 }),
    presentation: Object.freeze({ exposure: 1.06, sun: 2.0, bloomRadius: 0.2, bloomThreshold: 0.8 }),
    dynamics: Object.freeze([
        ...TRACKS.flatMap(trainHazards),
        ...boxcar(SIDING_X, 0),
        ...boxcar(-SIDING_X, 10)
    ]),

    art(ctx, kit) {
        const { THREE } = kit;
        const rng = ctx.rng;
        const low = ctx.tier === 'low';
        const halfW = ctx.halfW;
        const halfL = ctx.halfL;
        const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        const cyl = (rt, rb, h, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);

        // --- textures ---
        const carTex = kit.canvasTexture(ctx, 1024, 256, (g, w, h) => paintCarAtlas(g, w, h, rng));
        const gravelTex = kit.canvasTexture(ctx, 256, 256, (g, w, h) => paintGravel(g, w, h, rng));
        const bedTex = kit.canvasTexture(ctx, 128, 256, (g, w, h) => paintTrackBed(g, w, h, rng));
        for (const tex of [gravelTex, bedTex]) if (tex) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        const signs = kit.signAtlas(ctx, 4, 2, 256, 128, (g, i, x, y, w, h) => kit.paintSign(g, x, y, w, h, SIGNS[i][0], SIGNS[i][1]));

        // --- yard ground around the court (4 strips, no overlap with the floor) ---
        const ground = new kit.GeoBatch();
        const R = 420; // far edge sits in the fog
        const strip = (cx, cz, w, d) => ground.add(new THREE.PlaneGeometry(w, d), cx, -0.01, cz,
            { rx: -Math.PI / 2, uvScale: [w / 14, d / 14] });
        for (const sd of [-1, 1]) {
            strip(0, sd * (halfL + R) / 2, 2 * R, R - halfL);
            strip(sd * (halfW + R) / 2, 0, R - halfW, 2 * halfL);
        }
        const groundMesh = ground.build(new THREE.MeshLambertMaterial({ map: gravelTex, color: 0xf2dcc0 }));
        groundMesh.receiveShadow = true;
        ctx.add(groundMesh);

        // --- track beds: main lines run off to the horizon, sidings in/out of court ---
        const beds = new kit.GeoBatch();
        const bed = (x, z0, z1) => beds.add(new THREE.PlaneGeometry(4.2, z1 - z0), x, 0.012, (z0 + z1) / 2,
            { rx: -Math.PI / 2, uvScale: [1, (z1 - z0) / 2.6] });
        const outerSidings = [halfW + 18, halfW + 24, halfW + 30];
        for (const sx of [-1, 1]) {
            bed(sx * TRACK_X, -R, R);
            bed(sx * SIDING_X, -54, 54);
            for (const x of outerSidings) bed(sx * x, -150, 150);
        }
        const bedMat = new THREE.MeshLambertMaterial({ map: bedTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        const bedMesh = beds.build(bedMat);
        bedMesh.receiveShadow = true;
        ctx.decor(bedMesh, 'track bed decal 1 cm above the floor (walkable)');

        // --- untextured steel / structure batch ---
        const steel = new kit.GeoBatch({ colors: true });
        const RAIL = 0xb8b2aa;
        const rails = (x, z0, z1) => {
            for (const o of [-0.72, 0.72]) steel.add(box(0.12, 0.15, z1 - z0), x + o, 0.08, (z0 + z1) / 2, { color: RAIL });
        };
        for (const sx of [-1, 1]) {
            rails(sx * TRACK_X, -R, R);
            rails(sx * SIDING_X, -54, 54);
            for (const x of outerSidings) rails(sx * x, -150, 150);
            // Wheel stops at both siding ends (flush, inside the court).
            for (const sz of [-1, 1]) steel.add(box(2.2, 0.35, 0.4), sx * SIDING_X, 0.18, sz * 54.4, { color: 0xd8b02a });
        }
        // Boundary fence (just outside the court), gaps where the main lines cross.
        const FENCE = 0x3a3430;
        const fenceX = halfW + 0.6;
        const fenceZ = halfL + 0.6;
        for (const sx of [-1, 1]) {
            steel.add(box(0.12, 0.12, 2 * halfL), sx * fenceX, 1.3, 0, { color: 0xd8b02a });
            steel.add(box(0.08, 0.08, 2 * halfL), sx * fenceX, 0.7, 0, { color: FENCE });
            for (let z = -halfL; z <= halfL + 0.1; z += 6) steel.add(box(0.14, 1.4, 0.14), sx * fenceX, 0.7, z, { color: FENCE });
        }
        for (const sz of [-1, 1]) {
            for (const [x0, x1] of [[-halfW, -TRACK_X - 4], [-TRACK_X + 4, TRACK_X - 4], [TRACK_X + 4, halfW]]) {
                steel.add(box(x1 - x0, 0.12, 0.12), (x0 + x1) / 2, 1.3, sz * fenceZ, { color: 0xd8b02a });
                steel.add(box(x1 - x0, 0.08, 0.08), (x0 + x1) / 2, 0.7, sz * fenceZ, { color: FENCE });
                for (let x = x0; x <= x1 + 0.1; x += 6) steel.add(box(0.14, 1.4, 0.14), x, 0.7, sz * fenceZ, { color: FENCE });
            }
        }

        // Signal bridges just beyond each end line: truss over the whole yard
        // with a signal head above each main line.
        const lamps = [];   // crossing / signal lamps (one instanced mesh)
        const glowCells = []; // floodlight heads (sign atlas white cell)
        const signParts = [];
        const BRIDGE = 0x4a4f55;
        for (const sz of [-1, 1]) {
            const z = sz * (halfL + 9);
            for (const sx of [-1, 1]) {
                steel.add(box(1.0, 10, 1.0), sx * 78, 5, z, { color: BRIDGE });
                steel.add(box(2.4, 0.6, 2.4), sx * 78, 0.3, z, { color: 0x8a8278 });
            }
            for (const y of [8.2, 10]) steel.add(box(158, 0.4, 0.5), 0, y, z, { color: BRIDGE });
            for (let x = -76; x <= 76; x += 4) {
                steel.add(box(0.18, 1.8, 0.18), x, 9.1, z, { color: BRIDGE });
                steel.add(box(0.12, 2.5, 0.12), x + 2, 9.1, z, { rz: 0.8 * (x % 8 === 0 ? 1 : -1), color: BRIDGE });
            }
            for (const sx of [-1, 1]) {
                steel.add(box(1.1, 2.6, 0.7), sx * TRACK_X, 6.5, z, { color: 0x1c1c1e });
                steel.add(box(1.6, 0.12, 0.9), sx * TRACK_X, 7.85, z, { color: 0x1c1c1e });
                for (const ly of [7.3, 6.5, 5.7]) lamps.push({ x: sx * TRACK_X, y: ly, z: z - sz * 0.4, s: 0.38, track: sx });
                signParts.push({ cell: sx > 0 ? 1 : 2, x: sx * TRACK_X + sx * 4.5, y: 9.1, z: z - sz * 0.3, w: 5, h: 2.5, ry: sz > 0 ? Math.PI : 0 });
            }
            // Crossing posts with wig-wag lamps where the main lines leave the court.
            for (const sx of [-1, 1]) {
                for (const ox of [-3.6, 3.6]) {
                    const x = sx * TRACK_X + ox;
                    const pz = sz * (halfL + 2.5);
                    steel.add(cyl(0.12, 0.14, 4.2, 8), x, 2.1, pz, { color: 0xe8e4dc });
                    steel.add(box(1.6, 0.5, 0.3), x, 3.4, pz, { color: 0x1c1c1e });
                    steel.add(box(2.2, 0.35, 0.08), x, 4.1, pz, { rz: 0.6, color: 0xf2efe6 });
                    steel.add(box(2.2, 0.35, 0.08), x, 4.1, pz, { rz: -0.6, color: 0xf2efe6 });
                    for (const lx of [-0.5, 0.5]) lamps.push({ x: x + lx, y: 3.4, z: pz - sz * 0.2, s: 0.34, track: sx });
                }
            }
        }
        // Flank beacons on the fence line, facing in, every 30 m along each main line.
        for (const sx of [-1, 1]) {
            for (let z = -75; z <= 75; z += 30) {
                const x = sx * (halfW + 1.4);
                steel.add(cyl(0.1, 0.12, 3.2, 6), x, 1.6, z, { color: 0x2a2624 });
                steel.add(box(0.5, 0.7, 0.5), x, 3.35, z, { color: 0x1c1c1e });
                lamps.push({ x: x - sx * 0.28, y: 3.4, z, s: 0.4, track: sx });
            }
        }

        // Landmark: a gantry crane straddling the yard over the midline.
        const CRANE = 0xe0962e;
        const CRANE_DARK = 0x3a2c22;
        for (const sx of [-1, 1]) {
            const x = sx * 82;
            for (const lz of [-7, 7]) {
                steel.add(box(1.4, 26, 1.4), x, 13, lz * 0.82, { rx: -lz * 0.012, color: CRANE });
                steel.add(box(2.6, 1.6, 3.2), x, 0.8, lz, { color: CRANE_DARK });
            }
            steel.add(box(2.0, 1.2, 15), x, 1.4, 0, { color: CRANE });
            for (const y of [9, 17]) steel.add(box(1.0, 1.0, 11.5), x, y, 0, { color: CRANE });
            for (const [y, r] of [[5, 0.62], [13, -0.62], [21, 0.62]]) steel.add(box(0.5, 9.8, 0.5), x, y, 0, { rx: r, color: CRANE });
            for (const sz of [-1, 1]) steel.add(box(0.15, 0.16, 60), x + sz * 1.0, 0.08, 0, { color: RAIL });
        }
        for (const gz of [-2.4, 2.4]) {
            steel.add(box(176, 3.2, 1.3), 0, 27.6, gz, { color: CRANE });
            steel.add(box(176, 0.3, 1.5), 0, 26.0, gz, { color: CRANE_DARK });
        }
        for (let x = -84; x <= 84; x += 12) steel.add(box(0.6, 3.2, 3.6), x, 27.6, 0, { color: CRANE_DARK });
        steel.add(box(8, 3, 7), 76, 24.5, 0, { color: 0x50483e }); // trolley, parked over the east sidings
        steel.add(box(3, 2.6, 3), 76, 22.6, 4.2, { color: 0xf0e8d8 });
        for (const ox of [-1.6, 1.6]) steel.add(box(0.08, 9, 0.08), 76 + ox, 18.5, 0, { color: 0x222222 });
        steel.add(box(2.8, 0.5, 13), 76, 13.8, 0, { color: 0xe8b830 });
        const cargo = new kit.GeoBatch({ colors: true });
        cargo.add(carUV(box(2.5, 2.6, 12.2)), 76, 12.2, 0, { color: 0x2f6f8a });

        // Water tower: second skyline marker, off the west flank.
        const TOWER = 0x9a4a2c;
        for (const [lx, lz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) steel.add(box(0.6, 22, 0.6), -118 + lx, 11, 6 + lz, { color: 0x4a3a30 });
        steel.add(cyl(7, 7, 9, 18), -118, 26.5, 6, { color: TOWER });
        steel.add(cyl(0.6, 7.4, 3.6, 18), -118, 32.8, 6, { color: 0x5c2c1c });
        steel.add(box(1.0, 0.3, 14), -118, 22, 6, { color: 0x4a3a30 });

        // Skyline: a grain elevator beyond the east sidings, stacks to the south-west.
        for (let i = 0; i < 10; i++) {
            const ex = 150 + (i % 5) * 8.4;
            const ez = -30 + Math.floor(i / 5) * 8.4;
            steel.add(cyl(4.1, 4.1, 40, 16), ex, 20, ez, { color: i % 2 ? 0xd9cbb4 : 0xcfc0a8 });
            steel.add(cyl(1.2, 4.1, 2.4, 16), ex, 41.2, ez, { color: 0xb8a890 });
        }
        steel.add(box(14, 16, 12), 167, 50, -26, { color: 0xbfae94 });
        steel.add(box(14.4, 1.2, 12.4), 167, 58.6, -26, { color: 0x7a5a44 });
        steel.add(box(3, 3, 64), 140, 30, 4, { rx: 0.45, color: 0x8a7a66 });
        steel.add(box(46, 9, 16), 162, 4.5, 4, { color: 0xa07a5a });
        for (const [cx, cz, h] of [[-150, -160, 70], [-128, -178, 56]]) {
            for (let k = 0; k < 5; k++) {
                steel.add(cyl(2.6 - k * 0.2, 2.8 - k * 0.2, h / 5, 12), cx, h / 10 + (h / 5) * k, cz, { color: k === 4 ? 0x2a2420 : k % 2 ? 0xd8c8b0 : 0x9a4a2c });
            }
            steel.add(box(22, 12, 16), cx + 10, 6, cz + 4, { color: 0x8a6a52 });
        }

        // Floodlight masts at the four yard corners.
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                const x = sx * (halfW + 14);
                const z = sz * (halfL + 16);
                steel.add(cyl(0.35, 0.7, 30, 8), x, 15, z, { color: 0x6a6660 });
                steel.add(box(6, 0.4, 1.2), x, 30.2, z, { color: 0x3a3632 });
                steel.add(box(6, 3, 0.5), x, 31.8, z + sz * 0.4, { rx: -sz * 0.35, color: 0x2a2826 });
                glowCells.push({ x, y: 31.8, z: z - sz * 0.05, w: 5.6, h: 2.6, ry: sz > 0 ? Math.PI : 0, rx: sz * 0.35 });
            }
        }

        // Freight houses behind each end (distinct back-of-spawn silhouettes).
        for (const sz of [-1, 1]) {
            const z = sz * (halfL + 46);
            steel.add(box(64, 9, 18), 0, 4.5, z, { color: sz > 0 ? 0x8a6a52 : 0x7a5a48 });
            for (let k = -3; k <= 3; k++) steel.add(box(8.6, 3.4, 18.4), k * 9, 10.2, z, { rz: 0.45, color: 0x5a4c44 });
            steel.add(box(66, 0.8, 4), 0, 6.4, z - sz * 10.5, { color: 0x3c3430 });
            for (let k = -3; k <= 3; k++) steel.add(box(5, 4.6, 0.2), k * 9, 2.3, z - sz * 9.05, { color: 0x2c2622 });
            signParts.push({ cell: sz > 0 ? 7 : 6, x: 0, y: 8, z: z - sz * 9.1, w: 10, h: 2.6, ry: sz > 0 ? Math.PI : 0 });
        }

        // Parked rolling stock on the outer sidings (seeded, both flanks).
        const tints = [0xb5532f, 0x3e7f86, 0xc99a3a, 0x7d3a2a, 0x667079, 0x8a2f24];
        const cars = cargo;
        const step = low ? 16.5 : 13.6;
        for (const sx of [-1, 1]) {
            outerSidings.forEach((x, row) => {
                for (let z = -140 + row * 5; z <= 140; z += step) {
                    if (rng() < 0.22) continue;
                    const cx = sx * x;
                    const kind = rng();
                    steel.add(box(2.6, 0.5, 12.2), cx, 1.15, z, { color: 0x26211d });
                    for (const bz of [-4.6, 4.6]) steel.add(box(2.2, 0.8, 2.6), cx, 0.55, z + bz, { color: 0x1a1715 });
                    if (kind < 0.55) {
                        cars.add(carUV(box(3, 3.2, 12.2)), cx, 2.95, z, { color: tints[Math.floor(rng() * tints.length)] });
                    } else if (kind < 0.8) {
                        steel.add(cyl(1.5, 1.5, 11.6, 12), cx, 3.0, z, { rx: Math.PI / 2, color: [0x2a2a2c, 0xd8d4cc, 0x4a5a3a][Math.floor(rng() * 3)] });
                        steel.add(cyl(0.6, 0.6, 0.5, 8), cx, 4.6, z, { color: 0x2a2a2c });
                    } else {
                        steel.add(box(3, 2.4, 11.8), cx, 3.0, z, { color: 0x5e4a3a });
                        for (const hz of [-3, 0, 3]) steel.add(cyl(0.01, 1.4, 1.2, 4), cx, 1.6, z + hz, { rx: Math.PI, ry: Math.PI / 4, color: 0x4e3e30 });
                        steel.add(box(2.6, 0.6, 11), cx, 4.4, z, { color: 0x3a3028 });
                    }
                }
            });
        }
        // Container stacks + sleeper piles between the freight houses and the stands.
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                const tiers = [3, 2, 1, 2];
                tiers.forEach((n, i) => {
                    for (let k = 0; k < n; k++) {
                        cars.add(carUV(box(2.5, 2.6, 12.2)), sx * (30 + i * 2.7), 1.3 + k * 2.62, sz * (halfL + 22),
                            { ry: Math.PI / 2 * 0, color: tints[(i + k + (sx > 0 ? 0 : 2)) % tints.length] });
                    }
                });
                for (let k = 0; k < 4; k++) steel.add(box(2.8, 0.26, 0.3 * 8), sx * 64, 0.13 + k * 0.27, sz * (halfL + 5 + k * 0.1), { color: 0x4a3828 });
                steel.add(box(1.4, 1.8, 0.9), sx * (TRACK_X + 6), 0.9, sz * (halfL + 5), { color: 0x8a9096 });
            }
        }

        const steelMat = new THREE.MeshLambertMaterial({ vertexColors: true });
        const steelMesh = steel.build(steelMat);
        ctx.decor(steelMesh, 'flush rails 15 cm tall and siding wheel stops; everything taller stands outside the court');

        const carMat = new THREE.MeshLambertMaterial({ map: carTex, vertexColors: true });
        const carMesh = cars.build(carMat);
        ctx.add(carMesh);

        // Signs + floodlight faces (one unlit atlas mesh).
        const signBatch = new kit.GeoBatch();
        for (const gz of [-1, 1]) {
            signBatch.add(new THREE.PlaneGeometry(12.8, 6.4), 0, 27.4, gz * 3.2, { ry: gz > 0 ? 0 : Math.PI, ...signs.uv(0) });
        }
        for (const s of signParts) signBatch.add(new THREE.PlaneGeometry(s.w, s.h), s.x, s.y, s.z, { ry: s.ry, ...signs.uv(s.cell) });
        for (const s of glowCells) signBatch.add(new THREE.PlaneGeometry(s.w, s.h), s.x, s.y, s.z, { ry: s.ry, rx: s.rx, ...signs.uv(5) });
        // Warning boards on the fence by each main line, facing the court.
        for (const sx of [-1, 1]) {
            for (const z of [-45, 15]) {
                signBatch.add(new THREE.PlaneGeometry(4, 2), sx * (halfW + 1.0), 2.6, z * sx, { ry: -sx * Math.PI / 2, ...signs.uv(3) });
                signBatch.add(new THREE.PlaneGeometry(4, 2), sx * (halfW + 1.0), 2.6, (z + 30) * sx, { ry: -sx * Math.PI / 2, ...signs.uv(4) });
            }
        }
        ctx.decor(signBatch.build(new THREE.MeshBasicMaterial({ map: signs.texture, side: THREE.DoubleSide })),
            'name boards on the crane girder, 26 m above the court');

        // Ballast grain over the team floor: a tiled, mostly transparent
        // pebble layer (keeps the red/blue halves readable).
        const grainTex = kit.canvasTexture(ctx, 256, 256, (g, w, h) => {
            g.clearRect(0, 0, w, h);
            for (let i = 0; i < 1500; i++) {
                const dark = rng() < 0.6;
                g.fillStyle = dark ? `rgba(28,20,14,${0.18 + rng() * 0.22})` : `rgba(255,244,226,${0.04 + rng() * 0.06})`;
                g.beginPath();
                g.ellipse(rng() * w, rng() * h, 1.5 + rng() * 3, 1 + rng() * 2.2, rng() * Math.PI, 0, Math.PI * 2);
                g.fill();
            }
        });
        if (grainTex) {
            grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping;
            grainTex.repeat.set(2 * halfW / 3, 2 * halfL / 3);
            const grain = new THREE.Mesh(new THREE.PlaneGeometry(2 * halfW, 2 * halfL), new THREE.MeshBasicMaterial({
                map: grainTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
            }));
            grain.rotation.x = -Math.PI / 2;
            grain.position.y = 0.011;
            grain.renderOrder = 1;
            ctx.decor(grain, 'ballast grain decal flush with the floor');
        }

        // Court decal: yellow clearance lines + stencils on the lanes. yellow clearance lines + stencils on the lanes.
        kit.courtDecal(ctx, (g, w, h, ppm) => {
            g.clearRect(0, 0, w, h);
            const X = x => (x + halfW) * ppm;
            const Z = z => (z + halfL) * ppm;
            for (const sx of [-1, 1]) {
                for (const edge of [-1, 1]) {
                    const x = sx * TRACK_X + edge * (LANE_HW + 0.5);
                    g.fillStyle = 'rgba(242,194,48,0.95)';
                    g.fillRect(X(x) - 0.14 * ppm, 0, 0.28 * ppm, h);
                    for (let z = -halfL; z < halfL; z += 2.4) {
                        g.fillStyle = 'rgba(20,16,14,0.8)';
                        g.fillRect(X(x + edge * 0.35) - 0.18 * ppm, Z(z), 0.36 * ppm, 1.2 * ppm);
                    }
                }
                // Siding gravel bed outline.
                g.strokeStyle = 'rgba(242,194,48,0.55)';
                g.lineWidth = 0.2 * ppm;
                g.setLineDash([1.2 * ppm, 1.2 * ppm]);
                g.strokeRect(X(sx * SIDING_X - 2.4), Z(-54.6), 4.8 * ppm, 109.2 * ppm);
                g.setLineDash([]);
                for (const z of [-66, -36, 36, 66]) {
                    g.save();
                    g.translate(X(sx * (TRACK_X - LANE_HW - 2.2)), Z(z));
                    g.rotate(sx * Math.PI / 2);
                    g.fillStyle = 'rgba(242,194,48,0.85)';
                    g.font = `900 ${Math.round(1.5 * ppm)}px Arial, sans-serif`;
                    g.textAlign = 'center';
                    g.textBaseline = 'middle';
                    g.fillText('LIVE TRACK', 0, 0);
                    g.restore();
                }
            }
        }, { opacity: 1 });

        // --- the trains (one merged mesh each, drawn only while on stage) ---
        const trainMeshes = TRACKS.map((track, ti) => {
            const b = new kit.GeoBatch({ colors: true });
            const loco = ti === 0 ? 0xe0892a : 0x2f6f8a;
            const dark = 0x1e1a18;
            // Loco, forward = +z, head at z = 0.
            b.add(carUV(box(3.0, 0.5, 18), true), 0, 1.15, -9, { color: dark });
            for (const bz of [-3, -15]) b.add(carUV(box(2.6, 0.9, 3.6), true), 0, 0.55, bz, { color: 0x141210 });
            b.add(carUV(box(2.3, 2.9, 11), true), 0, 2.85, -12.5, { color: loco });
            b.add(carUV(box(2.4, 0.3, 11), true), 0, 4.35, -12.5, { color: 0x4a4640 });
            for (const fz of [-9, -12.5, -16]) b.add(cyl(0.75, 0.75, 0.2, 12), 0, 4.55, fz, { color: 0x1e1c1a });
            for (const hx of [-1.42, 1.42]) b.add(carUV(box(0.06, 0.06, 11.5), true), hx, 2.45, -12.5, { color: 0xffd23a });
            for (const hx of [-0.9, 0.9]) b.add(carUV(box(0.3, 0.22, 0.08), true), hx, 1.95, -0.04, { color: 0xfff6d0 });
            b.add(carUV(box(3.0, 3.1, 4), true), 0, 2.95, -4.5, { color: loco });
            b.add(carUV(box(3.04, 0.8, 4.04), true), 0, 3.6, -4.5, { color: 0x1a2228 });
            b.add(carUV(box(3.1, 0.25, 4.1), true), 0, 4.6 - 0.1, -4.5, { color: 0x2a2624 });
            b.add(carUV(box(2.6, 1.9, 2.4), true), 0, 2.35, -1.3, { color: loco });
            b.add(carUV(box(2.64, 0.45, 0.1), true), 0, 1.6, -0.02, { color: 0xffd23a });
            b.add(carUV(box(0.7, 0.4, 0.1), true), 0, 3.15, -0.08, { color: 0xfff6d0 });
            b.add(carUV(box(1.4, 0.36, 0.08), true), 0, 4.25, -2.5, { color: 0x14110e });
            b.add(carUV(box(2.8, 0.12, 0.12), true), 0, 4.5 - 0.1, -6.6, { color: 0xffd23a });
            for (let i = 0; i < 4; i++) {
                const cz = -(18 + 0.9 + 6.1 + i * 13.3);
                b.add(carUV(box(2.6, 0.5, 12.2), true), 0, 1.15, cz, { color: dark });
                for (const bz of [-4.6, 4.6]) b.add(carUV(box(2.2, 0.8, 2.6), true), 0, 0.55, cz + bz, { color: 0x141210 });
                b.add(carUV(box(3.0, 3.2, 12.2)), 0, 2.75, cz, { color: tints[(i * 2 + ti) % tints.length] });
            }
            const mesh = b.build(carMat);
            mesh.visible = false;
            mesh.rotation.y = track.dir > 0 ? 0 : Math.PI;
            mesh.position.x = track.x;
            mesh.frustumCulled = false;
            return ctx.decor(mesh, 'passing freight train: hazard lane volume, not a collider');
        });

        // Lamps: one instanced mesh, per-instance colour flipped when a line's state changes.
        const lampMesh = kit.instanced(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }),
            lamps.map(l => ({ ...l, color: 0x3a0e08 })));
        ctx.add(lampMesh);

        // Amber lane telegraph, one plate per line: covers the lane from the
        // train's tail to the far court edge while the line is alarmed (the
        // 32 hazard segment boxes stay hidden: this plate + the train are the look).
        const laneMat = new THREE.MeshBasicMaterial({
            color: 0xffb020, transparent: true, opacity: 0.6, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        });
        const lanePlates = TRACKS.map(track => {
            const plate = new THREE.Mesh(new THREE.PlaneGeometry(2 * LANE_HW, 1), laneMat);
            plate.rotation.x = -Math.PI / 2;
            plate.position.set(track.x, 0.03, 0);
            plate.visible = false;
            plate.renderOrder = 2;
            return ctx.decor(plate, 'amber lane telegraph flush with the floor');
        });

        // Dynamics dressing: shunting boxcars (movers) get the car skin; the
        // train hazard boxes are hidden (fallback look if this chunk fails).
        const dressMovers = dynamics => {
            for (const item of dynamics?.items || []) {
                if (item.el.look === 'train') item.mesh.visible = false;
                if (item.el.type !== 'movingCover' || item.dressed) continue;
                carUV(item.mesh.geometry);
                item.mesh.material.map = carTex;
                item.mesh.material.color.setHex(item.el.path[0].x > 0 ? 0xc8643a : 0xb05a34);
                item.mesh.material.needsUpdate = true;
                item.dressed = true;
            }
        };

        // Per-frame driver (cheap): train position + visibility, amber lane
        // plate ahead of the train, crossing lamps blink while a line is alarmed.
        const lampColor = new THREE.Color();
        const lampState = [null, null];
        const runway = 170; // m of visible approach / exit outside the court
        steelMesh.frustumCulled = false;
        steelMesh.onBeforeRender = () => {
            const dynamics = ctx.arena.dynamics;
            const t = dynamics?.time;
            if (!Number.isFinite(t)) return;
            dressMovers(dynamics);
            TRACKS.forEach((track, ti) => {
                const head = trainHeadS(track, t);
                const mesh = trainMeshes[ti];
                const onStage = head > -halfL - runway && head - TRAIN.length < halfL + runway;
                mesh.visible = onStage;
                if (onStage) mesh.position.z = track.dir * head;
                const c = cycle(t, TRAIN.period, track.offset);
                const alarm = c > TRAIN.enter - TRAIN.warnLead && head - TRAIN.length < halfL;
                const on = alarm && Math.floor(t * 2.6) % 2 === 0;
                const plate = lanePlates[ti];
                plate.visible = alarm;
                if (alarm) {
                    const s0 = Math.max(-halfL, head - TRAIN.length);
                    plate.scale.y = Math.max(0.01, halfL - s0);
                    plate.position.z = track.dir * (s0 + halfL) / 2;
                    laneMat.opacity = on ? 0.62 : 0.3;
                }
                if (lampState[ti] !== on) {
                    lampState[ti] = on;
                    lamps.forEach((l, i) => {
                        if (l.track !== Math.sign(track.x)) return;
                        lampMesh.setColorAt(i, lampColor.setHex(on ? 0xff2a12 : 0x3a0e08));
                    });
                    lampMesh.instanceColor.needsUpdate = true;
                }
            });
        };
        dressMovers(ctx.arena.dynamics);
    },
    drawCallBudget: 120
});
