// Sandstone Citadel — a sun-bleached fortress town. Two walled courtyards
// (one per team) meet at the Gate Line on the midline: three stone arches
// per side of a central Great Arch, where an iron portcullis slides back and
// forth on a 12 s timer, always shutting half of the centre throw lane.
// Ramparts run along both flanks (4.2 m wall-walks with merlons), reached by
// jump pads or a two-step stair at their midline end. Landmark: the Sun Keep,
// a gold-domed tower east of the Gate Line, visible from both spawns.
//
// Gameplay colliders come only from layout() and dynamics; art() dresses
// them (stone shells over the invisible-height layout boxes) and builds the
// town outside the court. Art budget: 6 draw calls (stone, atlas, stucco
// houses, cloth, court decal, glow) on top of the instanced layout families.
import { mirrorXZ, pairZ } from './pack-kit.js';

const W = 140;
const L = 180;
const SPAWN_Z = 66;
const STONE = 0xd9b98a;

// --- static cover (x > 0, z > 0 quadrant; mirrored to all four) -------------------
// Every entry is one exact solid box / column. Entries with `shell` get a
// sandstone mesh in art(); their layout style only adds a small hidden base.
// Pier colliders run up to the stonework they carry (arch spring 9-9.5 m),
// so a high lob meets stone where stone is drawn.
const GREAT = { spring: 9.5, apex: 14.5, top: 16.5 };
const FLANK = { spring: 9, apex: 12.6, top: 14.4 };
const PIERS = [
    { x: 11.5, hw: 2.5, hd: 2.5, h: GREAT.top + 3 },   // Great Arch piers (opening |x| < 9) + attic
    { x: 30, hw: 2.5, hd: 2.5, h: FLANK.top },          // flank arch piers
    { x: 50, hw: 2.5, hd: 2.5, h: FLANK.top }
];
// Portcullis: two grille leaves slide out of slots in the Great Arch piers
// (hidden inside them when open) and shut the arch to its middle 11 m,
// keeping the ball's serve drop at the centre clear.
const GATE = { hw: 1.9, open: 11.5, shut: 7.4, height: 7.5, period: 14 };
// Colliders keep 2 m off the side walls (tests): the strip behind each
// rampart is a narrow ground-level alley, open at both ends.
const RAMPART = { x: 65.95, z: 36, hw: 1.95, hd: 18, h: 4.2 };
const MERLON_Z = [20, 26, 32, 40, 46, 52];          // gap at the pad (z 33.2..38.8)
const STEPS = [{ z: 12.75, h: 1.4 }, { z: 16.25, h: 2.8 }];
const SCREENS = [                                     // tall shelled cover (full ball cover)
    { x: 16, z: 28, hw: 4, hd: 0.8, h: 3.4 },
    { x: 48, z: 42, hw: 2.2, hd: 2.2, h: 3.4 },
    { x: 46, z: 68, hw: 2, hd: 3, h: 3.4 }
];
const PALMS = [[7, 16], [50, 22], [30, 58], [57, 80]]; // palm planters (x, z)
const PAD_X = 61;

function quadrantBlocks() {
    const shell = { style: 'crate-stack', shell: true };
    const blocks = [];
    for (const p of PIERS) blocks.push(...mirrorXZ(p.x, 0, { ...shell, halfWidth: p.hw, halfDepth: p.hd, height: p.h }));
    blocks.push(...mirrorXZ(RAMPART.x, RAMPART.z, { ...shell, halfWidth: RAMPART.hw, halfDepth: RAMPART.hd, height: RAMPART.h }));
    for (const z of MERLON_Z) blocks.push(...mirrorXZ(64.5, z, { ...shell, halfWidth: 0.5, halfDepth: 1.2, height: 5.4 }));
    for (const s of STEPS) blocks.push(...mirrorXZ(65.5, s.z, { ...shell, halfWidth: 2, halfDepth: 1.75, height: s.h }));
    for (const s of SCREENS) blocks.push(...mirrorXZ(s.x, s.z, { ...shell, halfWidth: s.hw, halfDepth: s.hd, height: s.h }));
    for (const [x, z] of PALMS) blocks.push(...mirrorXZ(x, z, { style: 'planter', halfWidth: 1.6, halfDepth: 1.6, height: 1.3 }));
    blocks.push(
        ...mirrorXZ(21, 11, { style: 'stall', halfWidth: 3.4, halfDepth: 1.5, height: 2.2 }),
        ...mirrorXZ(16, 80, { style: 'stall', halfWidth: 3.4, halfDepth: 1.5, height: 2.2 }),
        ...mirrorXZ(41, 9, { style: 'crate-stack', halfWidth: 1.4, halfDepth: 1.4, height: 1.4 }),
        ...mirrorXZ(8, 56, { style: 'crate-stack', halfWidth: 1.4, halfDepth: 1.4, height: 1.4 }),
        ...mirrorXZ(36, 48, { style: 'cart', halfWidth: 2.4, halfDepth: 1.1, height: 1.6 })
    );
    return blocks;
}
const BLOCKS = Object.freeze(quadrantBlocks());
const COLUMNS = Object.freeze(mirrorXZ(22, 42, { style: 'well', radius: 1.8, height: 1.1, lowCover: true }));

export default Object.freeze({
    id: 'sandstone_citadel',
    name: Object.freeze({ en: 'Sandstone Citadel', tr: 'Kumtaşı Hisar' }),
    map: Object.freeze({
        courtWidth: W, courtLength: L, wallHeight: 14, ceilingHeight: 0,
        floorRed: 0xb4533a, floorBlue: 0x2f6f8f, wallColor: STONE,
        skyTop: 0x2f86d6, skyBottom: 0xf7e3c0, fogColor: 0xeed9b4,
        floorMaterial: Object.freeze({ roughness: 0.9, metalness: 0.02, emissiveIntensity: 0.04 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['rampart-pads', 'sliding-portcullis', 'gate-arches']),
            fallDeathY: -12, playerSpawnZ: SPAWN_Z
        })
    }),
    layout: () => ({ idea: 'citadel-gates', columns: COLUMNS, blocks: BLOCKS }),
    parkour: Object.freeze({ style: 'stone', body: 0xb8946a, cap: 0xf0dcb4 }),
    weather: Object.freeze({}),
    backdrop: 'canyon',
    lighting: Object.freeze({ sun: [0.62, 0.58, -0.52], sunColor: 0xffe2b0, hemiSky: 0xcfe4ff, hemiGround: 0xb0784a,
        hemiIntensity: 0.6, ambient: 0xd8b890, ambientIntensity: 0.42, fogNear: 140, fogFar: 520 }),
    sky: Object.freeze({ horizonColor: 0xf6d7a4, sun: true, sunColor: 0xffe0a8, cloudAmount: 0.18 }),
    dynamics: Object.freeze([
        // The portcullis leaves: on the midline, so each is its own mirror.
        // Eased ping-pong: the arch lingers open, then narrows to 11 m.
        ...[-1, 1].map(sx => Object.freeze({ type: 'movingCover', period: GATE.period, halfWidth: GATE.hw, halfDepth: 0.4,
            height: GATE.height, color: 0x3a3430, path: Object.freeze([{ x: sx * GATE.open, z: 0 }, { x: sx * GATE.shut, z: 0 }]) })),
        // Rampart pads: one per flank per team, aimed at the merlon gap.
        ...pairZ({ type: 'jumpPad', x: PAD_X, z: -RAMPART.z, impulse: 15, color: 0xffc43a }),
        ...pairZ({ type: 'jumpPad', x: -PAD_X, z: -RAMPART.z, impulse: 15, color: 0xffc43a })
    ]),
    art: buildCitadelArt,
    drawCallBudget: 120
});

// --- art -----------------------------------------------------------------------------
// Everything below is scenery: one merged mesh per material (stone, atlas,
// stucco houses, cloth, glow) + the court decal. In-court pieces only wrap
// layout colliders, hang above 7 m (arches) or are soft (palm fronds, cloth).
const TAU = Math.PI * 2;
const TILE = 4;                       // metres per repeat of the ashlar texture
const CURTAIN_X = 82;                 // outer citadel walls sit behind the spectator stands
const BACK_Z = 100;
const SAND = 0xf6e2bc;
const SAND_DEEP = 0xe8c99a;
const SHADE = 0xc9a678;
const ROSE = 0xf2cdb0;
const GOLD = 0xf2b632;
const IRON = 0x3a3430;
const RED = 0xc8402e;
const BLUE = 0x2f6fb8;
const SAFFRON = 0xe8a23a;
// Atlas rects (px in a 512 x 512 canvas).
const A_WHITE = [0, 0, 64, 64];
const A_FROND = [64, 0, 96, 384];
const A_SUN = [160, 0, 192, 192];
const A_DOOR = [352, 0, 160, 192];
const A_SIGNS = [[0, 384], [256, 384], [0, 448], [256, 448]].map(([x, y]) => [x, y, 256, 64]);
const SIGN_TEXT = ['RED GATE', 'BLUE GATE', 'WEST WALL', 'EAST WALL'];

function rectUv(rect) {
    const [x, y, w, h] = rect;
    return { uvScale: [w / 512, h / 512], uvOffset: [x / 512, 1 - (y + h) / 512] };
}
const WHITE_UV = { uvConst: [(A_WHITE[0] + 32) / 512, 1 - (A_WHITE[1] + 32) / 512] };

function noise(g, rng, w, h, count, rgb, alpha, size = 2) {
    for (let i = 0; i < count; i++) {
        g.fillStyle = `rgba(${rgb},${rng() * alpha})`;
        g.fillRect(rng() * w, rng() * h, size, size);
    }
}

function buildCitadelArt(ctx, kit) {
    const { THREE, GeoBatch } = kit;
    const { rng, halfW, halfL } = ctx;
    const low = ctx.tier === 'low';
    // Matches roll in-court props (Game rollMapProps, mostly off); without the
    // layout there are no colliders, so the stone that wraps them must go too.
    const props = ctx.arena.propsEnabled !== false;

    // --- textures -------------------------------------------------------------------
    const ashlar = kit.canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#a48260';
        g.fillRect(0, 0, w, h);
        const rows = 6;
        const rh = h / rows;
        for (let r = 0; r < rows; r++) {
            let x = -(r % 2) * 40 - rng() * 20;
            while (x < w) {
                const bw = 46 + rng() * 54;
                const v = 222 + Math.floor(rng() * 30);
                g.fillStyle = `rgb(${v},${v - 6},${v - 18})`;
                g.fillRect(x + 1.5, r * rh + 1.5, bw - 3, rh - 3);
                g.fillStyle = 'rgba(255,255,255,0.18)';
                g.fillRect(x + 1.5, r * rh + 1.5, bw - 3, 2);
                g.fillStyle = 'rgba(90,60,30,0.12)';
                g.fillRect(x + 1.5, r * rh + rh - 5, bw - 3, 3.5);
                x += bw;
            }
        }
        noise(g, rng, w, h, 1600, '110,75,40', 0.16);
        noise(g, rng, w, h, 500, '255,250,235', 0.2);
    }, { repeatX: 1, repeatY: 1 });
    if (ashlar) ashlar.wrapS = ashlar.wrapT = THREE.RepeatWrapping;

    const atlas = kit.canvasTexture(ctx, 512, 512, (g) => {
        g.clearRect(0, 0, 512, 512);
        g.fillStyle = '#ffffff';
        g.fillRect(...A_WHITE);
        // Palm frond: pale leaflets around a rib (tinted green per vertex).
        const [fx, fy, fw, fh] = A_FROND;
        const cx = fx + fw / 2;
        g.strokeStyle = '#d6dccb';
        g.lineCap = 'round';
        for (let i = 0; i < 30; i++) {
            const y = fy + fh - 8 - i * (fh - 24) / 30;
            const len = (fw / 2 - 4) * Math.sin(Math.PI * (0.15 + 0.85 * (i / 30)));
            g.lineWidth = 7;
            g.strokeStyle = i % 3 ? '#eef6e4' : '#d8e6c6';
            for (const side of [-1, 1]) {
                g.beginPath();
                g.moveTo(cx, y);
                g.lineTo(cx + side * len, y - 20);
                g.stroke();
            }
        }
        g.strokeStyle = '#b9a77e';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(cx, fy + fh);
        g.lineTo(cx, fy + 6);
        g.stroke();
        // Sun emblem: gold disc with rays on a deep blue tile.
        const [sx, sy, sw] = A_SUN;
        const r = sw / 2;
        g.fillStyle = '#1f3f7a';
        g.fillRect(sx, sy, sw, sw);
        g.strokeStyle = '#f6e2b0';
        g.lineWidth = 6;
        g.strokeRect(sx + 6, sy + 6, sw - 12, sw - 12);
        g.fillStyle = '#f4b52c';
        g.beginPath();
        for (let k = 0; k < 32; k++) {
            const a = (k / 32) * TAU;
            const rr = k % 2 ? r * 0.52 : r * 0.84;
            g.lineTo(sx + r + Math.cos(a) * rr, sy + r + Math.sin(a) * rr);
        }
        g.closePath();
        g.fill();
        g.fillStyle = '#ffd866';
        g.beginPath();
        g.arc(sx + r, sy + r, r * 0.4, 0, TAU);
        g.fill();
        g.fillStyle = '#c47a1a';
        g.beginPath();
        g.arc(sx + r, sy + r, r * 0.3, 0, TAU);
        g.fill();
        // Gate door: dark planks, iron straps and studs.
        const [dx, dy, dw, dh] = A_DOOR;
        g.fillStyle = '#5a3a22';
        g.fillRect(dx, dy, dw, dh);
        for (let k = 0; k < 8; k++) {
            g.fillStyle = k % 2 ? '#6b4528' : '#4e321d';
            g.fillRect(dx + k * dw / 8 + 1, dy, dw / 8 - 2, dh);
        }
        g.fillStyle = '#2a2420';
        for (const t of [0.2, 0.5, 0.8]) g.fillRect(dx, dy + dh * t, dw, 9);
        g.fillStyle = '#9a8a70';
        for (const t of [0.2, 0.5, 0.8]) for (let k = 0; k < 8; k++) g.fillRect(dx + 8 + k * 20, dy + dh * t + 2, 5, 5);
        // Callout signs: cream lettering on painted plates.
        A_SIGNS.forEach((rect, i) => kit.paintSign(g, rect[0], rect[1], rect[2], rect[3], SIGN_TEXT[i], {
            bg: i === 0 ? '#8e2a20' : i === 1 ? '#1f4f8e' : '#6a4a2a', fg: '#fbecc8', border: '#e8c070'
        }));
    });

    const stucco = kit.canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#f4ece0';
        g.fillRect(0, 0, w, h);
        noise(g, rng, w, h, 1400, '150,110,70', 0.09, 3);
        for (let floor = 0; floor < 2; floor++) {
            const y0 = floor * h / 2;
            g.fillStyle = 'rgba(150,110,70,0.35)';
            g.fillRect(0, y0 + h / 2 - 6, w, 5);
            for (let k = 0; k < 2; k++) {
                const x = k * w / 2 + w / 4;
                const ww = 34;
                const top = y0 + 30;
                g.fillStyle = '#3a2a22';
                g.beginPath();
                g.moveTo(x - ww / 2, y0 + h / 2 - 22);
                g.lineTo(x - ww / 2, top + ww / 2);
                g.arc(x, top + ww / 2, ww / 2, Math.PI, 0);
                g.lineTo(x + ww / 2, y0 + h / 2 - 22);
                g.closePath();
                g.fill();
                g.fillStyle = floor ? '#2f7f8a' : '#8a5a2e';
                g.fillRect(x - ww / 2 - 12, top + 12, 10, y0 + h / 2 - 34 - top);
                g.fillRect(x + ww / 2 + 2, top + 12, 10, y0 + h / 2 - 34 - top);
            }
        }
        g.fillStyle = '#efe4d2';
        g.fillRect(0, 0, w, 8);
    });

    const banner = kit.canvasTexture(ctx, 64, 128, (g, w, h) => {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(0, 0, w, 10);
        g.fillStyle = '#ffe9b0';
        g.fillRect(4, 14, w - 8, 3);
        g.fillRect(4, h - 30, w - 8, 3);
        g.beginPath();
        g.arc(w / 2, h * 0.45, 15, 0, TAU);
        g.fill();
        g.beginPath();
        g.moveTo(0, h - 22);
        g.lineTo(w / 2, h);
        g.lineTo(w, h - 22);
        g.lineTo(w, h);
        g.lineTo(0, h);
        g.closePath();
        g.globalCompositeOperation = 'destination-out';
        g.fill();
    });

    // --- batches --------------------------------------------------------------------
    const stone = new GeoBatch({ colors: true });
    const art = new GeoBatch({ colors: true });
    const houses = new GeoBatch({ colors: true });
    const cloth = new GeoBatch({ colors: true });
    const glow = new GeoBatch({ colors: true });

    // Box with world-scaled UVs on every face (ashlar courses stay 0.67 m).
    const sbox = (x, y, z, w, h, d, color = SAND, opts = {}) => {
        const geo = new THREE.BoxGeometry(w, h, d);
        const uv = geo.getAttribute('uv');
        const spans = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
        for (let f = 0; f < 6; f++) {
            for (let v = 0; v < 4; v++) {
                const i = f * 4 + v;
                uv.setXY(i, uv.getX(i) * spans[f][0] / TILE + x * 0.07, uv.getY(i) * spans[f][1] / TILE);
            }
        }
        stone.add(geo, x, y + h / 2, z, { ...opts, color });
    };
    const scyl = (x, y, z, r, h, color = SAND, seg = 20, rTop = r) => {
        const geo = new THREE.CylinderGeometry(rTop, r, h, seg, 1);
        stone.add(geo, x, y + h / 2, z, { color, uvScale: [TAU * r / TILE, h / TILE] });
    };
    const abox = (x, y, z, w, h, d, color, opts = {}) => art.add(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, { ...WHITE_UV, ...opts, color });
    const plate = (rect, x, y, z, w, h, ry, color = 0xffffff) => art.add(new THREE.PlaneGeometry(w, h), x, y, z, { ...rectUv(rect), ry, color });
    // Merlons along a wall top running along x (alongX) or z.
    const merlons = (from, to, fixed, y, alongX, depth = 0.8, color = SAND) => {
        const n = Math.max(1, Math.floor(Math.abs(to - from) / 2.4));
        for (let k = 0; k <= n; k++) {
            const p = from + (to - from) * (k / n);
            if (alongX) sbox(p, y, fixed, 1.2, 1.1, depth, color);
            else sbox(fixed, y, p, depth, 1.1, 1.2, color);
        }
    };
    // Spandrel over a pointed arch between x0..x1 (springs at `spring`,
    // apex at `apex`, solid up to `top`), `depth` thick, centred on z.
    const archSpan = (x0, x1, spring, apex, top, depth, z = 0, color = SAND, ry = 0) => {
        const mid = (x0 + x1) / 2;
        const shape = new THREE.Shape();
        shape.moveTo(x0, spring);
        shape.lineTo(x0, top);
        shape.lineTo(x1, top);
        shape.lineTo(x1, spring);
        const rise = apex - spring;
        shape.quadraticCurveTo(x1 - (x1 - x0) * 0.02, spring + rise * 0.8, mid, apex);
        shape.quadraticCurveTo(x0 + (x1 - x0) * 0.02, spring + rise * 0.8, x0, spring);
        const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
        geo.translate(0, 0, -depth / 2);
        stone.add(geo, 0, 0, z, { color, ry, uvScale: [1 / TILE, 1 / TILE] });
        // Voussoir trim: a darker band hugging the intrados (reads the arch shape).
        const trim = new THREE.Shape();
        const t = 0.55;
        trim.moveTo(x1, spring);
        trim.quadraticCurveTo(x1 - (x1 - x0) * 0.02, spring + rise * 0.8, mid, apex);
        trim.quadraticCurveTo(x0 + (x1 - x0) * 0.02, spring + rise * 0.8, x0, spring);
        trim.lineTo(x0 - t, spring);
        trim.quadraticCurveTo(x0 - t + (x1 - x0) * 0.02, spring + rise * 0.8 + t, mid, apex + t);
        trim.quadraticCurveTo(x1 + t - (x1 - x0) * 0.02, spring + rise * 0.8 + t, x1 + t, spring);
        trim.closePath();
        const tgeo = new THREE.ExtrudeGeometry(trim, { depth: depth + 0.3, bevelEnabled: false, curveSegments: 10 });
        tgeo.translate(0, 0, -(depth + 0.3) / 2);
        stone.add(tgeo, 0, 0, z, { color: SHADE, ry, uvScale: [1 / TILE, 1 / TILE] });
    };
    const palm = (x, y, z, height = 7, lean = 0.6) => {
        const segs = 6;
        const dir = rng() * TAU;
        let px = x;
        let pz = z;
        for (let k = 0; k < segs; k++) {
            const h = height / segs;
            const r = 0.34 - k * 0.025;
            const off = lean * Math.pow((k + 1) / segs, 2);
            const nx = x + Math.cos(dir) * off;
            const nz = z + Math.sin(dir) * off;
            art.add(new THREE.CylinderGeometry(r - 0.02, r, h * 1.04, 7, 1), (px + nx) / 2, y + h * (k + 0.5), (pz + nz) / 2, { ...WHITE_UV, color: k % 2 ? 0x8a6a46 : 0x7a5a3a });
            px = nx;
            pz = nz;
        }
        const top = y + height;
        for (let k = 0; k < 9; k++) {
            const geo = new THREE.PlaneGeometry(1.5, 4.6);
            geo.translate(0, 2.3, 0);
            geo.rotateX(1.05 + (k % 3) * 0.22);
            art.add(geo, px, top, pz, { ...rectUv(A_FROND), ry: k * TAU / 9 + dir, color: k % 2 ? 0x6f9e3c : 0x5a8a34 });
        }
        for (let k = 0; k < 3; k++) {
            art.add(new THREE.SphereGeometry(0.22, 6, 4), px + Math.cos(k * 2.1) * 0.35, top - 0.25, pz + Math.sin(k * 2.1) * 0.35, { ...WHITE_UV, color: 0x6a4a22 });
        }
    };
    const banners = (x, yTop, z, w, h, ry, color) => {
        cloth.add(new THREE.PlaneGeometry(w, h, 1, 4), x, yTop - h / 2, z, { ry, color });
        abox(x, yTop, z, w + 0.5, 0.16, 0.16, 0x4a3420, { ry });
    };
    const brazier = (x, y, z, s = 1) => {
        scyl(x, y, z, 0.7 * s, 0.7 * s, SHADE, 10, 0.95 * s);
        if (low) return;
        for (const ry of [0, Math.PI / 2]) glow.add(new THREE.PlaneGeometry(1.5 * s, 2.2 * s), x, y + 0.7 * s + 1.0 * s, z, { ry, rz: Math.PI, color: 0xffa040 });
    };

    // --- Gate Line: piers, pointed arches, wall-walk, the Sun Gate tower ------------
    if (props) buildGateLine();
    function buildGateLine() {
        for (const p of PIERS) {
            for (const sx of [-1, 1]) {
                const x = sx * p.x;
                sbox(x, 0, 0, p.hw * 2 + 0.8, 0.9, p.hd * 2 + 0.8, SHADE);
                const spring = p.x < 20 ? GREAT.spring : FLANK.spring;
                sbox(x, 0, 0, p.hw * 2 + 0.1, p.h, p.hd * 2 + 0.1, SAND);
                sbox(x, spring - 0.3, 0, p.hw * 2 + 0.6, 0.5, p.hd * 2 + 0.6, SAND_DEEP);
                for (const sz of [-1, 1]) banners(x, spring - 0.6, sz * (p.hd + 0.12), p.hw * 1.3, 5, sz < 0 ? Math.PI : 0, sz < 0 ? RED : BLUE);
            }
        }
        const SPAN = 4.6;
        archSpan(-9, 9, GREAT.spring, GREAT.apex, GREAT.top, SPAN, 0, SAND);
        for (const sx of [-1, 1]) {
            const spans = [[14, 27.5], [32.5, 47.5], [52.5, CURTAIN_X - 2]];
            for (const [a, b] of spans) {
                const [x0, x1] = sx > 0 ? [a, b] : [-b, -a];
                archSpan(x0, x1, FLANK.spring, FLANK.apex, FLANK.top, SPAN, 0, SAND);
            }
            // Wall-walk cornice + merlons over the flank arches.
            sbox(sx * 47.5, FLANK.top, 0, 70, 0.4, SPAN + 0.6, SAND_DEEP);
            for (const sz of [-1, 1]) merlons(sx * 14, sx * (CURTAIN_X - 2), sz * 2.3, FLANK.top + 0.4, true, 0.7);
        }
        // Attic over the Great Arch, then the Sun Gate tower: visible from both spawns.
        const A = GREAT.top; // attic base
        sbox(0, A, 0, 28, 3, SPAN + 0.4, SAND);
        sbox(0, A + 2.9, 0, 29, 0.4, SPAN + 1, SAND_DEEP);
        for (const sz of [-1, 1]) merlons(-13.5, 13.5, sz * 2.4, A + 3.3, true, 0.7);
        sbox(0, A + 3.3, 0, 8, 10.5, 6, ROSE);
        sbox(0, A + 13.8, 0, 9, 0.6, 7, SAND_DEEP);
        for (const cx of [-1, 1]) for (const cz of [-1, 1]) sbox(cx * 3.6, A + 14.4, cz * 2.6, 0.8, 4.2, 0.8, SAND);
        sbox(0, A + 18.6, 0, 9, 0.7, 7, SAND_DEEP);
        art.add(new THREE.SphereGeometry(4, 20, 10, 0, TAU, 0, Math.PI / 2), 0, A + 19.3, 0, { ...WHITE_UV, color: GOLD, sy: 1.25 });
        abox(0, A + 24, 0, 0.3, 3.2, 0.3, GOLD);
        art.add(new THREE.SphereGeometry(0.55, 10, 6), 0, A + 27.4, 0, { ...WHITE_UV, color: GOLD });
        art.add(new THREE.SphereGeometry(1.3, 12, 8), 0, A + 16, 0, { ...WHITE_UV, color: 0xc88a2a }); // the bell
        for (const sz of [-1, 1]) plate(A_SUN, 0, A + 8.2, sz * 3.05, 6.2, 6.2, sz < 0 ? Math.PI : 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) brazier(sx * 12.6, A + 3.3, sz * 1.6, 0.9);
    }

    // --- Ramparts: shells, merlons, stair, outer parapet -----------------------------
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const x = sx * RAMPART.x;
            const z = sz * RAMPART.z;
            if (props) {
                sbox(x, 0, z, RAMPART.hw * 2 + 0.1, RAMPART.h, RAMPART.hd * 2 + 0.1, SAND_DEEP);
                sbox(x - sx * 0.1, RAMPART.h - 0.3, z, RAMPART.hw * 2 + 0.5, 0.35, RAMPART.hd * 2 + 0.5, SAND);
                sbox(x - sx * (RAMPART.hw - 0.05), 0, z, 0.3, 0.8, RAMPART.hd * 2 + 0.3, SHADE);
                // 1.16 wide: its inner face must not share the rampart shell's plane (z-fighting).
                for (const mz of MERLON_Z) sbox(sx * 64.5, 0, sz * mz, 1.16, 5.4, 2.5, SAND);
                for (const s of STEPS) sbox(sx * 65.5, 0, sz * s.z, 4.1, s.h, 3.55, SHADE);
                sbox(sx * 70.3, 0, z, 0.6, RAMPART.h + 1.1, RAMPART.hd * 2 + 0.4, SAND);
            }
            // Hanging banners on the curtain wall above each rampart.
            for (const bz of [24, 48]) banners(sx * (CURTAIN_X - 2.05), 9, sz * bz, 2.6, 5, sx > 0 ? -Math.PI / 2 : Math.PI / 2, sz < 0 ? RED : BLUE);
            plate(A_SIGNS[sx < 0 ? 2 : 3], sx * (CURTAIN_X - 2.05), 7.4, sz * 36, 12, 3, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
        }
    }
    // Shelled cover: low courtyard walls and square bastion stubs.
    for (const s of props ? SCREENS : []) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const x = sx * s.x;
            const z = sz * s.z;
            sbox(x, 0, z, s.hw * 2 + 0.1, s.h, s.hd * 2 + 0.1, ROSE);
            sbox(x, s.h, z, s.hw * 2 + 0.4, 0.25, s.hd * 2 + 0.4, SAND);
            sbox(x, 0, z, s.hw * 2 + 0.4, 0.6, s.hd * 2 + 0.4, SHADE);
        }
    }
    for (const [px, pz] of props ? PALMS : []) for (const sx of [-1, 1]) for (const sz of [-1, 1]) palm(sx * px, 1.28, sz * pz, 6.5 + rng() * 2.5);

    // --- Outer citadel: curtain walls, towers, gatehouses ----------------------------
    const wallTop = 10;
    for (const sx of [-1, 1]) {
        sbox(sx * CURTAIN_X, 0, 0, 4, wallTop, BACK_Z * 2 + 4, SAND_DEEP);
        merlons(-BACK_Z, BACK_Z, sx * (CURTAIN_X - 1.6), wallTop, false, 0.8);
        for (const tz of [-BACK_Z, -54, 0, 54, BACK_Z]) {
            const r = tz === 0 ? 6.5 : 4.5;
            const h = tz === 0 ? 22 : 15;
            scyl(sx * (CURTAIN_X + (tz === 0 ? 4 : 1.5)), 0, tz, r, h, SAND, 22);
            scyl(sx * (CURTAIN_X + (tz === 0 ? 4 : 1.5)), h, tz, r + 0.6, 1.1, SAND_DEEP, 22);
            for (let k = 0; k < 10; k++) {
                const a = (k / 10) * TAU;
                sbox(sx * (CURTAIN_X + (tz === 0 ? 4 : 1.5)) + Math.cos(a) * (r + 0.1), h + 1.1, tz + Math.sin(a) * (r + 0.1), 1.2, 1.2, 1.2, SAND, { ry: -a });
            }
            if (tz === 0) {
                abox(sx * (CURTAIN_X + 4), h + 1.1, 0, 0.25, 9, 0.25, 0x5a4a3a);
                cloth.add(new THREE.PlaneGeometry(4.5, 2.6, 4, 1), sx * (CURTAIN_X + 4) + 0, h + 8.6, 2.3, { ry: Math.PI / 2, color: SAFFRON });
                brazier(sx * (CURTAIN_X + 4), h + 1.1, 0);
            }
        }
    }
    for (const sz of [-1, 1]) {
        const z = sz * BACK_Z;
        const team = sz < 0 ? RED : BLUE;
        for (const sx of [-1, 1]) sbox(sx * 44, 0, z, 72, wallTop, 4, SAND_DEEP);
        merlons(-CURTAIN_X, CURTAIN_X, z - sz * 1.6, wallTop, true, 0.8);
        // Gatehouse: pointed gate, studded doors, twin square towers.
        stone.add(kit.wallWithOpening(16, 16, 5, { kind: 'pointed', ow: 9, oh: 12 }), 0, 0, z + sz * 0.5, { color: SAND, uvScale: [1 / TILE, 1 / TILE] });
        abox(0, 0, z + sz * 2.6, 9.2, 12, 0.4, 0xffffff, { ...rectUv(A_DOOR) });
        for (const sx of [-1, 1]) {
            sbox(sx * 10.5, 0, z + sz * 1, 7, 24, 7, ROSE);
            sbox(sx * 10.5, 24, z + sz * 1, 8, 0.8, 8, SAND_DEEP);
            for (const k of [-3, -1, 1, 3]) {
                sbox(sx * 10.5 + k, 24.8, z + sz * 1 - 3.6, 1, 1.2, 0.7, SAND);
                sbox(sx * 10.5 + k, 24.8, z + sz * 1 + 3.6, 1, 1.2, 0.7, SAND);
            }
            brazier(sx * 10.5, 24.8, z + sz * 1, 1.1);
            banners(sx * 10.5, 22, z - sz * 2.56, 4.2, 12, sz < 0 ? 0 : Math.PI, team);
        }
        sbox(0, 16, z + sz * 0.5, 14, 2, 5, SAND_DEEP);
        plate(A_SIGNS[sz < 0 ? 0 : 1], 0, 14, z - sz * 2.06, 8, 2, sz < 0 ? 0 : Math.PI);
        plate(A_SUN, 0, 19.6, z - sz * 2.6, 3.4, 3.4, sz < 0 ? 0 : Math.PI);
    }

    // --- The Sun Keep (east) and the aqueduct (west): flank landmarks --------------
    const KX = CURTAIN_X + 38;
    sbox(KX, 0, 0, 30, 15, 30, SAND_DEEP);
    merlons(KX - 15, KX + 15, -15.2, 15, true, 0.7);
    merlons(KX - 15, KX + 15, 15.2, 15, true, 0.7);
    merlons(-15, 15, KX - 15.2, 15, false, 0.7);
    sbox(KX, 15, 0, 22, 12, 22, SAND);
    merlons(-11, 11, KX - 11.2, 27, false, 0.7);
    sbox(KX, 27, 0, 15, 10, 15, ROSE);
    scyl(KX, 37, 0, 6.6, 5, SAND, 24);
    art.add(new THREE.SphereGeometry(6.9, 24, 12, 0, TAU, 0, Math.PI / 2), KX, 42, 0, { ...WHITE_UV, color: GOLD, sy: 1.2 });
    abox(KX, 49.5, 0, 0.5, 6, 0.5, GOLD);
    art.add(new THREE.SphereGeometry(1, 10, 6), KX, 56, 0, { ...WHITE_UV, color: GOLD });
    plate(A_SUN, KX - 11.06, 20.5, 0, 11, 11, -Math.PI / 2);
    for (const bz of [-7, 7]) banners(KX - 15.06, 14.5, bz, 3, 9, -Math.PI / 2, SAFFRON);
    brazier(KX, 56.6, 0, 1.4);
    const AX = -(CURTAIN_X + 34);
    for (let z = -170; z <= 170; z += 12) {
        sbox(AX, 0, z, 3, 20, 3, SAND_DEEP);
    }
    // Aqueduct arches run along z: build each span along x, then turn it.
    for (let z = -170; z < 170; z += 12) archSpanAlongZ(z + 1.5, z + 10.5);
    function archSpanAlongZ(z0, z1) {
        const before = stone.parts.length;
        archSpan(z0, z1, 9, 13, 16, 2.6, 0, SAND_DEEP, 0);
        for (let i = before; i < stone.parts.length; i++) {
            stone.parts[i].rotateY(-Math.PI / 2); // shape x -> world z
            stone.parts[i].translate(AX, 0, 0);
        }
    }
    sbox(AX, 16, 0, 3.4, 1.4, 344, SHADE);
    sbox(AX, 17.4, 0, 3.6, 0.5, 344, SAND);

    // --- Town: stucco houses stepping up behind the walls ---------------------------
    const tints = [0xf6efe2, 0xf0dcc0, 0xeac9a6, 0xf3e3cf, 0xe6c8b8, 0xf8f2e8];
    const keepOut = (x, z, r) => (Math.abs(x - KX) < 24 + r && Math.abs(z) < 24 + r) || Math.abs(x - AX) < 6 + r;
    const placeHouse = (x, z, w, d, h) => {
        houses.add(kit.facadeBox(w, h, d, 8, 8), x, h / 2 - 0.5, z, { color: tints[Math.floor(rng() * tints.length)] });
        if (rng() < 0.35) sbox(x, h - 0.5, z, w + 0.3, 0.6, d + 0.3, SAND); // roof parapet
    };
    const count = low ? 70 : 130;
    let made = 0;
    for (let tries = 0; made < count && tries < count * 6; tries++) {
        const side = rng() < 0.5 ? -1 : 1;
        const ends = rng() < 0.3;
        const x = ends ? (rng() * 2 - 1) * (CURTAIN_X + 60) : side * (CURTAIN_X + 9 + rng() * 70);
        const z = ends ? side * (BACK_Z + 9 + rng() * 50) : (rng() * 2 - 1) * (BACK_Z + 40);
        const w = 7 + rng() * 7;
        const d = 7 + rng() * 7;
        if (keepOut(x, z, Math.max(w, d) / 2)) continue;
        const dist = ends ? Math.abs(z) - BACK_Z : Math.abs(x) - CURTAIN_X;
        placeHouse(x, z, w, d, 7 + Math.min(16, dist * 0.18) + rng() * 6);
        made++;
        if (!low && rng() < 0.18) palm(x + w / 2 + 1.5, -0.5, z, 9 + rng() * 4, 1.2);
    }

    // --- Court decal: flagstones, sand drift, processional way, rosettes ------------
    kit.courtDecal(ctx, (g, w, h, s) => {
        const X = x => (x + halfW) * s;
        const Z = z => (z + halfL) * s;
        // Flagstones: staggered 3 x 2 m slabs, mortar lines + per-slab tone.
        for (let z = -halfL; z < halfL; z += 2) {
            const off = (Math.round(z / 2) % 2) * 1.5;
            for (let x = -halfW - off; x < halfW; x += 3) {
                const tone = rng();
                g.fillStyle = tone < 0.5 ? `rgba(255,240,215,${0.04 + tone * 0.08})` : `rgba(90,55,25,${(tone - 0.5) * 0.12})`;
                g.fillRect(X(x) + 1, Z(z) + 1, 3 * s - 2, 2 * s - 2);
            }
        }
        g.strokeStyle = 'rgba(70,40,20,0.22)';
        g.lineWidth = Math.max(1, s * 0.06);
        for (let z = -halfL; z <= halfL; z += 2) {
            g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(w, Z(z)); g.stroke();
            const off = (Math.round(z / 2) % 2) * 1.5;
            for (let x = -halfW - off; x < halfW; x += 3) {
                g.beginPath(); g.moveTo(X(x), Z(z)); g.lineTo(X(x), Z(z + 2)); g.stroke();
            }
        }
        // Sand blown against the ramparts and the back walls.
        for (const sx of [-1, 1]) {
            const grad = g.createLinearGradient(X(sx * halfW), 0, X(sx * (halfW - 14)), 0);
            grad.addColorStop(0, 'rgba(236,200,140,0.55)');
            grad.addColorStop(1, 'rgba(236,200,140,0)');
            g.fillStyle = grad;
            g.fillRect(sx < 0 ? 0 : X(halfW - 14), 0, 14 * s, h);
        }
        // Processional way down the centre lane, gate to gate.
        g.fillStyle = 'rgba(255,236,200,0.16)';
        g.fillRect(X(-3), 0, 6 * s, h);
        g.strokeStyle = 'rgba(230,180,90,0.5)';
        g.lineWidth = s * 0.25;
        for (const x of [-3, 3]) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
        // Courtyard rosettes (8-point stars) in each team's mid court.
        for (const cz of [-40, 40]) {
            g.save();
            g.translate(X(0), Z(cz));
            g.strokeStyle = 'rgba(255,236,190,0.42)';
            g.lineWidth = s * 0.35;
            g.beginPath(); g.arc(0, 0, 9 * s, 0, TAU); g.stroke();
            g.beginPath(); g.arc(0, 0, 6.5 * s, 0, TAU); g.stroke();
            g.beginPath();
            for (let k = 0; k <= 16; k++) {
                const a = (k / 16) * TAU;
                const rr = (k % 2 ? 3 : 6.3) * s;
                g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
            }
            g.stroke();
            g.restore();
        }
        // Pad callouts.
        g.fillStyle = 'rgba(255,230,170,0.6)';
        g.font = `900 ${Math.round(s * 1.6)}px Arial, sans-serif`;
        g.textAlign = 'center';
        for (const sx of props ? [-1, 1] : []) for (const sz of [-1, 1]) {
            g.save();
            g.translate(X(sx * (PAD_X - 4.4)), Z(sz * RAMPART.z));
            g.rotate(sx * Math.PI / 2);
            g.fillText('RAMPART', 0, 0);
            g.restore();
        }
    }, { opacity: 1 });

    // --- portcullis: dress the moving cover as an iron grille ------------------------
    const leaves = (ctx.arena.dynamics?.items || []).filter(item => item.el.type === 'movingCover' && item.el.path?.[0]?.z === 0);
    if (leaves.length) {
        const grille = kit.canvasTexture(ctx, 64, 64, (g, w, h) => {
            g.clearRect(0, 0, w, h);
            g.fillStyle = '#4a403a';
            g.fillRect(24, 0, 16, h);
            g.fillRect(0, 26, w, 12);
            g.fillStyle = '#7a6a5a';
            g.fillRect(26, 0, 3, h);
            g.fillRect(28, 28, 8, 8);
        }, { repeatX: 5, repeatY: 5 });
        const iron = new THREE.MeshLambertMaterial({ map: grille, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xffffff });
        for (const leaf of leaves) {
            leaf.mesh.material.dispose();
            leaf.mesh.material = iron;
        }
    }

    // --- meshes ---------------------------------------------------------------------
    const stoneMesh = stone.build(new THREE.MeshLambertMaterial({ color: 0xffffff, map: ashlar }));
    if (stoneMesh) {
        stoneMesh.receiveShadow = true;
        ctx.decor(stoneMesh, 'stone shells wrap layout colliders; arches span above 7 m');
    }
    const artMesh = art.build(new THREE.MeshLambertMaterial({ color: 0xffffff, map: atlas, alphaTest: 0.5, side: THREE.DoubleSide }));
    if (artMesh) ctx.decor(artMesh, 'palm fronds/trunks over planters, signs and gold trim');
    const houseMesh = houses.build(new THREE.MeshLambertMaterial({ color: 0xffffff, map: stucco }));
    if (houseMesh) ctx.add(houseMesh);
    const clothMesh = cloth.build(kit.animate(new THREE.MeshLambertMaterial({ color: 0xffffff, map: banner, side: THREE.DoubleSide, alphaTest: 0.5 }), ctx,
        { mode: 'wave', amp: 0.18, speed: 1.6, freq: 0.4, anchorTop: true }));
    if (clothMesh) {
        clothMesh.userData.passThrough = true;
        ctx.decor(clothMesh, 'hanging cloth banners');
    }
    const glowMesh = glow.build(kit.animate(new THREE.MeshBasicMaterial({ color: 0xffffff, map: kit.glowTexture(ctx, '255,190,110'),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), ctx, { mode: 'flicker', amp: 0.6, speed: 9 }));
    if (glowMesh) {
        glowMesh.userData.passThrough = true;
        ctx.add(glowMesh);
    }
}
