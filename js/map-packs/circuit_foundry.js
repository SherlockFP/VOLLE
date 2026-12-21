// Circuit Foundry — the players are tiny on a giant circuit board at night.
// Chips are the cover, SMD resistors the knee-high walls, gold traces the
// lanes. A grey ribbon cable arches over the net from a heat-sinked CPU (west)
// to a bank of black-and-gold capacitors (east): the landmark both spawns see.
//
// Flow: spawn rows at z = ±70, a contested mid of low CPU chips around the
// net, flank trace lanes at x = ±54, and a big IC per wing (z = ±44) climbed
// by solder-bridge steps from behind. Dynamics:
//  - Data pulses: each flank trace and the centre bus fire telegraphed strips
//    in sequence (outer segment first), so a pulse runs toward the net.
//  - Capacitor towers are ball bumpers (two on the net, four on the flanks).
//  - Chip carriers slide across each half's approach (moving, standable cover).
//  - Via pads launch players for height.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 150;
const L = 180;
const SPAWN_Z = 70;
const CYAN = 0x46f0ff;
const GOLD = 0xe8b84a;
const MASK = 0x123f2e; // solder-mask green

// Chips (cover with chip skins). Quadrant x > 0, z > 0; mirrored to all four.
const CHIPS = Object.freeze([
    { x: 13, z: 9, halfWidth: 4.5, halfDepth: 3.5, height: 2.0, label: 'U1' },   // mid CPU chips by the net
    { x: 44, z: 8, halfWidth: 3, halfDepth: 3, height: 2.2, label: 'U2' },       // flank mid
    { x: 16, z: 46, halfWidth: 2.5, halfDepth: 2.5, height: 2.2, label: 'U3' },  // approach
    { x: 42, z: 44, halfWidth: 6, halfDepth: 4.5, height: 3.4, label: 'U4' },    // big IC: the wing's height
    { x: 62, z: 60, halfWidth: 3, halfDepth: 2, height: 1.6, label: 'U5' },      // back flank
    { x: 36, z: 66, halfWidth: 2.5, halfDepth: 2.5, height: 2.2, label: 'U6' }   // beside the spawn row
]);
// SMD resistors: hop-over walls.
const RESISTORS = Object.freeze([
    { x: 9, z: 26, halfWidth: 3.2, halfDepth: 0.8, height: 1.3, label: 'R1' },
    { x: 62, z: 30, halfWidth: 3, halfDepth: 0.8, height: 1.3, label: 'R2' },
    { x: 10, z: 80, halfWidth: 3, halfDepth: 0.8, height: 1.3, label: 'R3' }
]);
// Voltage regulators with finned heat sinks: the tall cover (mid flanks and
// the approach), well above a double jump.
const REGULATORS = Object.freeze([
    { x: 30, z: 10, halfWidth: 1.6, halfDepth: 1.6, height: 5, label: 'Q1' },
    { x: 28, z: 31, halfWidth: 1.6, halfDepth: 1.0, height: 6, label: 'Q2' }
]);
// Solder-bridge steps up the back of the big IC (rise 1.1-1.2 each).
const STEPS = Object.freeze([
    { x: 42, z: 49.6, halfWidth: 2, halfDepth: 1.1, height: 2.3 },
    { x: 42, z: 51.8, halfWidth: 2, halfDepth: 1.1, height: 1.2 }
]);

// Flank trace lanes and the centre bus: the data-pulse strips.
const LANE_X = 54;
const LANE_HW = 2.2;
const PULSE = { period: 10, warn: 2, duration: 1.0, damage: 10, knockback: 12, height: 0.9, color: CYAN };
const LANE_SEGMENTS = Object.freeze([{ z: 39, start: 0 }, { z: 26, start: 0.7 }, { z: 13, start: 1.4 }]);
const BUS = { x: 0, z: 16, halfWidth: 2.5, halfDepth: 5, start: 5 };
// Capacitor towers (ball bumpers): on the net and on the flanks.
const CAPS = Object.freeze([
    { x: 26, z: 0, radius: 1.5, height: 3.6 },
    { x: -26, z: 0, radius: 1.5, height: 3.6 },
    { x: 64, z: 20, radius: 1.3, height: 3 },
    { x: -64, z: 20, radius: 1.3, height: 3 }
]);
const CARRIER = { z: 20, from: 18, to: 38, halfWidth: 2.5, halfDepth: 1.5, height: 2.0, period: 12 };
const VIAS = Object.freeze([{ x: 24, z: 54 }, { x: -24, z: 54 }]);

const quad = (list, style) => list.flatMap(({ label, ...b }) => mirrorXZ(b.x, b.z, { ...b, style }));

export default Object.freeze({
    id: 'circuit_foundry',
    name: Object.freeze({ en: 'Circuit Foundry', tr: 'Devre Dökümhanesi' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 6, ceilingHeight: 0,
        floorRed: 0x9a3440, floorBlue: 0x24609a, wallColor: MASK,
        skyTop: 0x061424, skyBottom: 0x1f5450, fogColor: 0x14363a,
        // Matte: a glossier floor threw a white sun glare across the near court.
        floorMaterial: Object.freeze({ roughness: 0.8, metalness: 0.05, emissiveIntensity: 0.1 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['data-pulse-traces', 'capacitor-bumpers', 'chip-carriers', 'via-pads', 'solder-bridges']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({
        idea: 'circuit-board',
        // 'pallet' renders inside every footprint here; the art skins them as chips.
        blocks: [...quad(CHIPS, 'pallet'), ...quad(RESISTORS, 'pallet'), ...quad(REGULATORS, 'pallet'), ...quad(STEPS, 'pallet')]
    }),
    parkour: Object.freeze({ style: 'pad', body: 0x1a1d22, cap: CYAN, glow: true }),
    weather: Object.freeze({}),
    backdrop: 'space', // no ground: the board runs to the horizon under a far station
    theme: Object.freeze({ '--ui-primary': '#46f0ff', '--ui-secondary': '#e8b84a', '--ui-bg': '#06100e', '--ui-accent': '#7dffb0' }),
    lighting: Object.freeze({ sun: [0.35, 0.85, 0.4], sunColor: 0xd8f4ff, hemiSky: 0x9ab8d8, hemiGround: 0x2a4a3a,
        hemiIntensity: 1.0, ambient: 0x8aa0b0, ambientIntensity: 0.85, fogNear: 130, fogFar: 480 }),
    sky: Object.freeze({ horizonColor: 0x2a6a62, sun: false, sunColor: 0xd8f4ff, cloudAmount: 0.15, stars: 0.6 }),
    presentation: Object.freeze({ exposure: 1.12, sun: 1.2, bloomRadius: 0.22, bloomThreshold: 0.74 }),
    dynamics: Object.freeze([
        ...[-1, 1].flatMap(sx => LANE_SEGMENTS.flatMap(s => pairZ({
            type: 'periodicHazard', x: sx * LANE_X, z: s.z, halfWidth: LANE_HW, halfDepth: 6.5, start: s.start, ...PULSE
        }))),
        ...pairZ({ type: 'periodicHazard', ...BUS, ...PULSE }),
        ...CAPS.flatMap(c => {
            const el = { type: 'ballBumper', ...c, boost: 1.35, color: 0x2fd0e0 };
            return c.z === 0 ? [Object.freeze(el)] : pairZ(el);
        }),
        ...[1, -1].flatMap((sx, k) => pairZ({
            type: 'movingCover', halfWidth: CARRIER.halfWidth, halfDepth: CARRIER.halfDepth, height: CARRIER.height,
            period: CARRIER.period, offset: k * CARRIER.period / 2,
            path: [{ x: sx * CARRIER.from, z: CARRIER.z }, { x: sx * CARRIER.to, z: CARRIER.z }],
            color: 0x2a2e36, emissive: 0x0c3a30
        })),
        ...VIAS.flatMap(v => pairZ({ type: 'jumpPad', x: v.x, z: v.z, impulse: 15, color: GOLD }))
    ]),
    art: buildCircuitFoundry,
    drawCallBudget: 120
});

// --- art ------------------------------------------------------------------------
// Calls: board 1, structure 1, glow traces 1, LEDs 1, skins 1, court decals 2.
// Everything is outside the court except the decals (y ~ 0) and the skins
// (flush on the cover blocks / bumpers, declared pass-through decor).
const all4 = list => list.flatMap(b => [1, -1].flatMap(sx => [1, -1].map(sz => ({ ...b, x: sx * b.x, z: sz * b.z, sx, sz }))));

function buildCircuitFoundry(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const { halfW, halfL, rng } = ctx;
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt, rb, h, seg = 24) => new THREE.CylinderGeometry(rt, rb, h, seg);
    const reach = 1400; // the board runs to the fogged horizon

    // --- the board: solder mask with buried traces, vias and pads -------------
    const pcb = kit.canvasTexture(ctx, 512, 512, (g, w, h) => {
        g.fillStyle = '#0d3527';
        g.fillRect(0, 0, w, h);
        g.lineCap = 'round';
        for (let i = 0; i < 26; i++) {
            g.strokeStyle = rng() < 0.75 ? 'rgba(40,120,84,0.9)' : 'rgba(150,120,60,0.8)';
            g.lineWidth = 3 + Math.floor(rng() * 3) * 3;
            let x = Math.floor(rng() * 16) * 32;
            let y = Math.floor(rng() * 16) * 32;
            g.beginPath();
            g.moveTo(x, y);
            for (let k = 0; k < 4; k++) {
                const d = 32 + Math.floor(rng() * 4) * 32;
                const dir = Math.floor(rng() * 4);
                if (dir === 0) x += d; else if (dir === 1) y += d; else if (dir === 2) { x += d; y += d; } else { x += d; y -= d; }
                g.lineTo(x, y);
            }
            g.stroke();
            g.fillStyle = '#c9a24a';
            g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#0a1a14';
            g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
        }
        for (let i = 0; i < 10; i++) {
            g.fillStyle = 'rgba(205,170,90,0.85)';
            const x = rng() * w;
            const y = rng() * h;
            for (let k = 0; k < 6; k++) g.fillRect(x + k * 10, y, 6, 14);
        }
        g.fillStyle = 'rgba(230,240,235,0.35)';
        g.font = 'bold 22px monospace';
        for (const [i, t] of ['C12', 'R40', 'U9', 'L3', 'Q7', 'TP2'].entries()) g.fillText(t, 30 + (i % 3) * 160, 90 + Math.floor(i / 3) * 250);
    }, { repeatX: reach / 24, repeatY: reach / 24 });
    // A hole under the court: the board never overlaps the court floor (one
    // full quad under it z-fought / won on phones at grazing angles).
    const V2 = (x, y) => new THREE.Vector2(x, y);
    const outline = new THREE.Shape([V2(-reach, -reach), V2(reach, -reach), V2(reach, reach), V2(-reach, reach)]);
    outline.holes.push(new THREE.Path([V2(-halfW, -halfL), V2(-halfW, halfL), V2(halfW, halfL), V2(halfW, -halfL)]));
    const boardGeo = new THREE.ShapeGeometry(outline);
    const buv = boardGeo.getAttribute('uv');
    const bpos = boardGeo.getAttribute('position');
    for (let i = 0; i < buv.count; i++) buv.setXY(i, (bpos.getX(i) + reach) / (reach * 2), (bpos.getY(i) + reach) / (reach * 2));
    const board = new THREE.Mesh(boardGeo, new THREE.MeshLambertMaterial({ color: pcb ? 0xffffff : 0x0d3527, map: pcb }));
    board.rotation.x = -Math.PI / 2;
    board.position.y = -0.04;
    board.name = 'circuit-board';
    ctx.add(board);

    // --- giant components: CPU + heat sink (west), capacitor bank (east),
    // ribbon cable arching over the net, DIP chips / headers / coils at the ends.
    const s = new GeoBatch({ colors: true });
    const ALU = 0xaeb8c2;
    const SILVER = 0xc8ccd4;
    const BLACK = 0x17181c;
    const SUB = 0x1f5a3c;
    const COPPER = 0xc87a3a;
    // CPU package with a finned heat sink: the west landmark.
    const cpuX = -(halfW + 62);
    s.add(box(64, 2.4, 64), cpuX, 1.2, 0, { color: SUB });
    s.add(box(46, 3, 46), cpuX, 3.9, 0, { color: SILVER });
    s.add(box(44, 3, 44), cpuX, 6.9, 0, { color: COPPER });
    // Fins run east-west so the court sees them edge-on (slats with gaps).
    for (let k = 0; k < 15; k++) s.add(box(44, 26, 1), cpuX, 21.4, -21 + k * 3, { color: ALU });
    for (const x of [-22.5, 22.5]) s.add(box(1, 6, 44), cpuX + x, 11.4, 0, { color: 0x7d8792 });
    s.add(box(46, 1.2, 46), cpuX, 35, 0, { color: 0x5a636e });
    // Fan shroud on top: frame + hub + blades.
    s.add(box(40, 4, 40), cpuX, 37.6, 0, { color: BLACK });
    s.add(cyl(5, 5, 4.6, 24), cpuX, 37.8, 0, { color: 0x2c2f36 });
    for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        s.add(box(13, 0.5, 5), cpuX + Math.cos(a) * 11, 39.9, Math.sin(a) * 11, { ry: -a, rx: 0.35, color: 0x3a3e48 });
    }
    // Capacitor bank: black sleeves, gold polarity stripe facing the court, scored silver tops.
    const capX = halfW + 52;
    for (const [z, r, h] of [[-30, 9, 34], [0, 11, 44], [30, 9, 34]]) {
        s.add(cyl(r, r, h, 32), capX, h / 2, z, { color: BLACK });
        s.add(cyl(r + 0.3, r + 0.3, 2, 32), capX, h - 2.4, z, { color: 0x2a2c33 });
        s.add(box(0.6, h - 6, r * 0.9), capX - r + 0.1, h / 2, z, { color: GOLD });
        s.add(cyl(r - 0.6, r - 0.6, 0.6, 32), capX, h + 0.2, z, { color: SILVER });
        for (const ry of [Math.PI / 4, -Math.PI / 4]) s.add(box(r * 1.6, 0.3, 0.5), capX, h + 0.55, z, { ry, color: 0x55585f });
    }
    // Ribbon cable from the CPU to the caps, high over the net (lowest over the court: ~34 m).
    const span = halfW + 44;
    const arch = x => 14 + 34 * (1 - (x / span) ** 2);
    const endX = halfW + 40;
    const SEG = 36;
    for (let i = 0; i < SEG; i++) {
        const x0 = -endX + (2 * endX * i) / SEG;
        const x1 = -endX + (2 * endX * (i + 1)) / SEG;
        const y0 = arch(x0);
        const y1 = arch(x1);
        const len = Math.hypot(x1 - x0, y1 - y0) + 0.1;
        const rz = Math.atan2(y1 - y0, x1 - x0);
        const mx = (x0 + x1) / 2;
        const my = (y0 + y1) / 2;
        s.add(box(len, 0.7, 12), mx, my, 0, { rz, color: 0xb4b8c0 });
        s.add(box(len, 0.74, 0.8), mx, my, 5.7, { rz, color: 0xc0303a }); // pin-1 stripe
        for (let c = -5; c <= 4; c += 1.5) s.add(box(len, 0.72, 0.18), mx, my, c, { rz, color: 0x8e939c });
    }
    for (const sx of [-1, 1]) {
        const y = arch(endX);
        s.add(box(0.7, y, 12), sx * endX, y / 2, 0, { color: 0xb4b8c0 });
        s.add(box(4, 3, 15), sx * endX, 1.5, 0, { color: BLACK });
    }
    // Ends: DIP chips, a crystal can, a pin header and coils behind each spawn row.
    for (const sz of [-1, 1]) {
        const z = sz * (halfL + 30);
        for (const x of [-52, 0, 52]) {
            s.add(box(28, 5, 11), x, 3, z, { color: BLACK });
            s.add(cyl(1.2, 1.2, 0.3, 16), x - 11, 5.6, z - 3 * sz, { color: 0x3a3c44 });
            for (let px = -12.5; px <= 12.6; px += 2.5) {
                for (const side of [-1, 1]) {
                    s.add(box(1.1, 0.5, 1.6), x + px, 3.4, z + side * 6.2, { color: SILVER });
                    s.add(box(1.1, 3.4, 0.5), x + px, 1.7, z + side * 6.9, { color: SILVER });
                }
            }
        }
        // Crystal can (rounded silver capsule).
        for (const sx of [-1, 1]) {
            const cx = sx * (halfW + 22);
            s.add(box(14, 5, 6), cx, 2.5, z, { color: SILVER });
            for (const e of [-7, 7]) s.add(cyl(3, 3, 5, 20), cx + e, 2.5, z, { color: SILVER });
        }
        // Pin header.
        const hz = sz * (halfL + 58);
        s.add(box(70, 3, 3.4), 0, 1.5, hz, { color: BLACK });
        for (let x = -33.75; x <= 33.8; x += 2.5) s.add(box(0.7, 9, 0.7), x, 5, hz, { color: GOLD });
        // Inductor coils at the corners.
        for (const sx of [-1, 1]) {
            s.add(box(16, 2, 10), sx * (halfW + 30), 1, sz * (halfL + 62), { color: 0x23262c });
            s.add(new THREE.TorusGeometry(7, 2.6, 10, 28), sx * (halfW + 30), 9.6, sz * (halfL + 62), { color: COPPER });
        }
    }
    // Small SMD parts scattered over the board (resistors, caps, LEDs' bodies).
    const smd = [];
    for (let i = 0; i < 70; i++) {
        const a = rng() * Math.PI * 2;
        const x = Math.cos(a) * (halfW + 30 + rng() * 130);
        const z = Math.sin(a) * (halfL + 30 + rng() * 120);
        if (Math.abs(z) < 26 && Math.abs(x) > halfW) continue; // keep the landmarks clear
        smd.push({ x, z, ry: Math.round(rng() * 2) * Math.PI / 2, kind: rng() });
    }
    for (const p of smd) {
        const len = 6 + p.kind * 6;
        const body = p.kind < 0.5 ? BLACK : 0xb59a6a;
        s.add(box(len, 1.6, 3), p.x, 0.8, p.z, { ry: p.ry, color: body });
        for (const e of [-1, 1]) {
            s.add(box(1.2, 1.7, 3.1), p.x + Math.cos(p.ry) * e * (len / 2 - 0.5), 0.85, p.z - Math.sin(p.ry) * e * (len / 2 - 0.5), { ry: p.ry, color: SILVER });
        }
    }
    const structure = s.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (structure) { structure.name = 'circuit-components'; ctx.add(structure); }

    // --- glowing traces on the board, pulsing outward from the court ----------
    const glow = new GeoBatch({ colors: true });
    const trace = (points, width, color) => {
        for (let i = 0; i + 1 < points.length; i++) {
            const [ax, az] = points[i];
            const [bx, bz] = points[i + 1];
            const len = Math.hypot(bx - ax, bz - az);
            glow.add(box(len + width, 0.06, width), (ax + bx) / 2, 0.02, (az + bz) / 2, { ry: -Math.atan2(bz - az, bx - ax), color });
        }
        const [ex, ez] = points[points.length - 1];
        glow.add(box(width * 2.6, 0.07, width * 2.6), ex, 0.025, ez, { color: GOLD });
    };
    for (const sz of [-1, 1]) {
        const e = halfL + 1;
        trace([[0, sz * e], [0, sz * (e + 20)], [-14, sz * (e + 34)], [-14, sz * (e + 120)]], 1.6, CYAN);
        for (const sx of [-1, 1]) {
            trace([[sx * LANE_X, sz * e], [sx * LANE_X, sz * (e + 14)], [sx * (LANE_X + 16), sz * (e + 30)], [sx * (LANE_X + 16), sz * (e + 110)]], 1.6, CYAN);
            trace([[sx * 26, sz * e], [sx * 26, sz * (e + 22)]], 0.8, 0x7dffb0);
            // Side traces from the flanks out to the components.
            const ex = sx * (halfW + 1);
            trace([[ex, sz * 40], [sx * (halfW + 24), sz * 40], [sx * (halfW + 50), sz * 66], [sx * (halfW + 140), sz * 66]], 1.2, CYAN);
            trace([[ex, sz * 70], [sx * (halfW + 40), sz * 70]], 0.8, 0x7dffb0);
        }
    }
    // Heat-sink core glow and the data stripe along the ribbon cable.
    glow.add(box(44.4, 0.8, 44.4), cpuX, 8.6, 0, { color: CYAN });
    for (let i = 0; i < SEG; i++) {
        const x0 = -endX + (2 * endX * i) / SEG;
        const x1 = -endX + (2 * endX * (i + 1)) / SEG;
        const len = Math.hypot(x1 - x0, arch(x1) - arch(x0)) + 0.1;
        glow.add(box(len, 0.76, 0.5), (x0 + x1) / 2, (arch(x0) + arch(x1)) / 2, 0, { rz: Math.atan2(arch(x1) - arch(x0), x1 - x0), color: CYAN });
    }
    const glowMesh = glow.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx,
        { mode: 'pulse', amp: 0.25, speed: 3, freq: 0.07 }));
    if (glowMesh) { glowMesh.name = 'circuit-glow-traces'; ctx.add(glowMesh); }

    // --- status LEDs (blinking) -----------------------------------------------
    const leds = new GeoBatch({ colors: true });
    const LED = [0x7dff6a, 0xff4a4a, 0xffc04a, CYAN];
    for (let k = 0; k < 8; k++) leds.add(box(2, 1, 2), cpuX - 28, 3, -21 + k * 6, { color: LED[k % 4] });
    for (const sz of [-1, 1]) for (const x of [-52, 0, 52]) leds.add(box(2.2, 0.6, 1.4), x + 10, 5.6, sz * (halfL + 30), { color: LED[(x / 52 + 1) % 4] });
    for (const p of smd.filter(p => p.kind > 0.82)) leds.add(new THREE.SphereGeometry(1.4, 10, 6), p.x, 2.2, p.z, { color: LED[Math.floor(p.kind * 40) % 4] });
    const ledMesh = leds.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx,
        { mode: 'blink', amp: 0.2, speed: 0.7 }));
    if (ledMesh) { ledMesh.name = 'circuit-leds'; ctx.add(ledMesh); }

    // --- skins on the cover blocks and the capacitor bumpers (pass-through) ----
    const skin = new GeoBatch({ colors: true });
    for (const c of all4(CHIPS)) {
        const { x, z, halfWidth: hw, halfDepth: hd, height: h } = c;
        skin.add(box(hw * 2 + 0.06, h + 0.01, hd * 2 + 0.06), x, h / 2, z, { color: BLACK });
        skin.add(box(hw * 2 - 0.6, 0.04, hd * 2 - 0.6), x, h + 0.03, z, { color: 0x26292f });
        // Pin-1 dot toward the net-side outer corner.
        skin.add(cyl(0.35, 0.35, 0.06, 12), x - c.sx * (hw - 0.8), h + 0.05, z - c.sz * (hd - 0.8), { color: 0xe8ecef });
        // Gull-wing legs on all four sides.
        const legY = Math.min(1.0, h * 0.4);
        for (const [len, half, alongX] of [[hw, hd, true], [hd, hw, false]]) {
            for (let u = -len + 0.6; u <= len - 0.5; u += 1.2) {
                for (const side of [-1, 1]) {
                    const lx = alongX ? x + u : x + side * (half + 0.25);
                    const lz = alongX ? z + side * (half + 0.25) : z + u;
                    const fx = alongX ? x + u : x + side * (half + 0.5);
                    const fz = alongX ? z + side * (half + 0.5) : z + u;
                    skin.add(box(alongX ? 0.4 : 0.5, 0.16, alongX ? 0.5 : 0.4), lx, legY, lz, { color: SILVER });
                    skin.add(box(alongX ? 0.4 : 0.14, legY, alongX ? 0.14 : 0.4), fx, legY / 2, fz, { color: SILVER });
                }
            }
        }
    }
    for (const r of all4(RESISTORS)) {
        const { x, z, halfWidth: hw, halfDepth: hd, height: h } = r;
        skin.add(box(hw * 2 - 1, h + 0.01, hd * 2 + 0.04), x, h / 2, z, { color: 0x1b1b1e });
        for (const e of [-1, 1]) skin.add(box(0.52, h + 0.03, hd * 2 + 0.06), x + e * (hw - 0.25), (h + 0.03) / 2, z, { color: SILVER });
        for (const [k, w] of [[-0.9, 0.5], [0, 0.5], [0.9, 0.5]]) skin.add(box(w, 0.03, 0.5), x + k, h + 0.02, z, { color: 0xe8ecef });
    }
    for (const q of all4(REGULATORS)) {
        const { x, z, halfWidth: hw, halfDepth: hd, height: h } = q;
        const body = h * 0.55;
        skin.add(box(hw * 2 + 0.06, body + 0.01, hd * 2 + 0.06), x, body / 2, z, { color: BLACK });
        // Heat sink: base plate + fins across the long side, flush with the collider top.
        skin.add(box(hw * 2 + 0.06, 0.3, hd * 2 + 0.06), x, body + 0.15, z, { color: 0x8e98a2 });
        const fins = Math.round(hw * 2 / 0.45);
        for (let k = 0; k < fins; k++) {
            skin.add(box(0.16, h - body - 0.3 + 0.01, hd * 2 + 0.06), x - hw + 0.08 + k * ((hw * 2 - 0.16) / (fins - 1)), (body + 0.3 + h) / 2, z, { color: ALU });
        }
        // Three legs into the board on the net side + a part number stripe.
        for (const u of [-0.6, 0, 0.6]) skin.add(box(0.22, 0.5, 0.5), x + u * hw, 0.25, z - q.sz * (hd + 0.25), { color: SILVER });
        skin.add(box(hw * 1.4, 0.18, 0.04), x, body * 0.6, z - q.sz * (hd + 0.04), { color: 0xe8ecef });
    }
    for (const st of all4(STEPS)) {
        const { x, z, halfWidth: hw, halfDepth: hd, height: h } = st;
        skin.add(box(hw * 2 + 0.04, h + 0.01, hd * 2 + 0.04), x, h / 2, z, { color: 0xb8c0c8 });
        skin.add(box(hw * 2 - 0.3, 0.06, hd * 2 - 0.3), x, h + 0.02, z, { color: 0xdfe4ea });
    }
    for (const c of CAPS.flatMap(cap => (cap.z === 0 ? [cap] : [cap, { ...cap, z: -cap.z }]))) {
        skin.add(cyl(c.radius * 0.94, c.radius * 0.94, 0.08, 24), c.x, c.height + 0.04, c.z, { color: SILVER });
        for (const ry of [Math.PI / 4, -Math.PI / 4]) skin.add(box(c.radius * 1.5, 0.04, 0.12), c.x, c.height + 0.1, c.z, { ry, color: 0x45484f });
        skin.add(cyl(c.radius * 1.12, c.radius * 1.14, 0.35, 24), c.x, 0.175, c.z, { color: 0x202227 });
        skin.add(cyl(c.radius * 1.02, c.radius * 1.02, 0.5, 24), c.x, c.height * 0.72, c.z, { color: GOLD });
    }
    const skinMesh = skin.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (skinMesh) {
        skinMesh.name = 'circuit-skins';
        skinMesh.userData.passThrough = true;
        ctx.decor(skinMesh, 'chip / resistor / solder / capacitor skins flush on cover blocks and bumpers');
    }

    // --- court: copper traces, pads and silkscreen; a glowing layer pulses ----
    const X = (px, x) => (x + halfW) * px;
    const Z = (px, z) => (z + halfL) * px;
    const lanes = sz => [
        // Flank traces jog in toward each spawn corner; the bus runs the centre.
        ...[-1, 1].map(sx => [[sx * LANE_X, sz * 3], [sx * LANE_X, sz * 56], [sx * (LANE_X - 14), sz * 70], [sx * (LANE_X - 14), sz * 88]]),
        [[0, sz * 3], [0, sz * 88]],
        ...[-1, 1].map(sx => [[sx * 26, sz * 2], [sx * 26, sz * 18], [sx * 13, sz * 31], [sx * 4, sz * 31]])
    ];
    const path = (g, px, pts) => {
        g.beginPath();
        pts.forEach(([x, z], i) => (i ? g.lineTo(X(px, x), Z(px, z)) : g.moveTo(X(px, x), Z(px, z))));
        g.stroke();
    };
    kit.courtDecal(ctx, (g, w, h, px) => {
        g.lineCap = 'round';
        g.lineJoin = 'round';
        for (const sz of [-1, 1]) {
            g.strokeStyle = 'rgba(214,168,74,0.45)';
            for (const [k, pts] of lanes(sz).entries()) {
                g.lineWidth = px * (k < 2 ? LANE_HW * 2 : k === 2 ? 3 : 1.4);
                path(g, px, pts);
            }
            // Pads under the capacitors and via rings.
            for (const c of CAPS) {
                if (c.z !== 0 && sz < 0) continue;
                g.fillStyle = 'rgba(214,168,74,0.6)';
                const r = (c.radius + 0.9) * px;
                g.fillRect(X(px, c.x) - r, Z(px, sz * c.z) - r, r * 2, r * 2);
            }
            for (const v of VIAS) {
                g.strokeStyle = 'rgba(232,184,74,0.85)';
                g.lineWidth = px * 0.8;
                g.beginPath(); g.arc(X(px, v.x), Z(px, sz * v.z), px * 3.6, 0, Math.PI * 2); g.stroke();
            }
            // Component outlines (silkscreen), pin-1 marks and reference labels.
            g.strokeStyle = 'rgba(236,242,240,0.55)';
            g.fillStyle = 'rgba(236,242,240,0.6)';
            g.lineWidth = px * 0.25;
            g.font = `700 ${Math.round(px * 2.6)}px monospace`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            for (const sx of [-1, 1]) {
                for (const c of [...CHIPS, ...RESISTORS, ...REGULATORS]) {
                    const x0 = X(px, sx * c.x - c.halfWidth - 1.1);
                    const z0 = Z(px, sz * c.z - c.halfDepth - 1.1);
                    g.strokeRect(x0, z0, (c.halfWidth + 1.1) * 2 * px, (c.halfDepth + 1.1) * 2 * px);
                    // Labels read from the own spawn (red's half is turned around).
                    g.save();
                    g.translate(X(px, sx * c.x), Z(px, sz * (c.z + c.halfDepth + 2.4)));
                    if (sz < 0) g.rotate(Math.PI);
                    g.fillText(c.label, 0, 0);
                    g.restore();
                }
            }
            // Board name in each back court.
            g.save();
            g.fillStyle = 'rgba(236,242,240,0.3)';
            g.font = `900 ${Math.round(px * 4.4)}px monospace`;
            g.translate(X(px, 0), Z(px, sz * 60));
            if (sz < 0) g.rotate(Math.PI);
            g.fillText(sz < 0 ? 'BANK A  rev.2' : 'BANK B  rev.2', 0, 0);
            g.restore();
        }
    }, { opacity: 1 });
    kit.courtDecal(ctx, (g, w, h, px) => {
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.strokeStyle = 'rgba(40,200,230,0.75)';
        for (const sz of [-1, 1]) {
            for (const [k, pts] of lanes(sz).entries()) {
                g.lineWidth = px * (k < 3 ? 0.45 : 0.3);
                path(g, px, pts);
            }
        }
    }, { opacity: 0.55, blending: THREE.AdditiveBlending, anim: { mode: 'pulse', amp: 0.15, speed: 3, freq: 0.07 } });
}
