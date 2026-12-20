// Lantern Old Town — a cobbled market square on a warm autumn night.
// Half-timbered houses ring the court, string lights criss-cross overhead and
// the Old Clock Tower (west flank, on the midline) is in view from both spawns.
//
// Flow: two spawn yards (z = ±64), a contested fountain mid on the net, market
// stalls as mid cover, cart lanes on both flanks (x = ±50). Height: stall
// canopies, the rolling carts and the auto parkour (decks cost ~6 draw calls
// each, so none here). Dynamics:
//  - The clock chimes every 15 s: the four ring jets around the fountain warn
//    (amber), then burst; 3 s later the centre jet bursts. Short knockback.
//  - Market carts roll up and down each flank lane (moving, standable cover).
import { mirrorXZ, pairZ } from './pack-kit.js';

const CHIME = 15; // seconds per clock chime (all fountain jets share it)

const jet = (x, z, start, halfWidth, halfDepth) => Object.freeze({
    type: 'periodicHazard', look: 'fountain', x, z, halfWidth, halfDepth, height: 3.4,
    period: CHIME, start, duration: 1.4, warn: 2, damage: 15, knockback: 15, color: 0x7fdcff
});

// Fountain on the net: ring jets first, then the centre jet.
const JETS = Object.freeze([
    jet(0, 0, 9, 6, 2.5),
    ...pairZ(jet(-10, -6, 6, 2, 2)),
    ...pairZ(jet(10, -6, 6, 2, 2))
]);

const cart = x => pairZ({
    type: 'movingCover', halfWidth: 1.3, halfDepth: 2.6, height: 2.2, period: 14,
    path: [{ x, z: -14 }, { x, z: -44 }], color: 0xc8843c, emissive: 0x4a2408
});

// Flower barrows roll across each half (z = ±33, x 7..25, clear of all static
// cover and the auto parkour at x ±32..37): mid cover that is there even when
// the per-match cover roll is off. Waist-high: blocks a low throw, hop onto it.
const BARROW_Z = 33;
const barrow = sx => pairZ({
    type: 'movingCover', halfWidth: 2, halfDepth: 1.2, height: 1.5, period: 14,
    path: [{ x: sx * 7, z: -BARROW_Z }, { x: sx * 25, z: -BARROW_Z }], color: 0x8a5a7a, emissive: 0x3a1430
});

export default Object.freeze({
    id: 'lantern_old_town',
    name: Object.freeze({ en: 'Lantern Old Town', tr: 'Fenerli Eski Şehir' }),
    map: Object.freeze({
        courtWidth: 144, courtLength: 180, wallHeight: 16, ceilingHeight: 0,
        floorRed: 0x9a4a3a, floorBlue: 0x2f5f7f, wallColor: 0xd9a860,
        skyTop: 0x0a0e2a, skyBottom: 0x3a2850, fogColor: 0x2c2440,
        floorMaterial: Object.freeze({ roughness: 0.7, metalness: 0.05, emissiveIntensity: 0.12 }),
        openAir: true, size: 'xxl', weather: 'clear',
        gameplay: Object.freeze({
            mechanics: Object.freeze(['fountain-chime-jets', 'market-carts', 'flower-barrows', 'stall-canopies']),
            fallDeathY: -12, playerSpawnZ: 64
        })
    }),
    layout: () => ({
        idea: 'market-square',
        blocks: [
            // Mid: stall rows either side of the fountain lane.
            ...mirrorXZ(14, 14, { halfWidth: 3.4, halfDepth: 1.5, height: 2.2, style: 'stall' }),
            ...mirrorXZ(40, 12, { halfWidth: 3.4, halfDepth: 1.5, height: 2.2, style: 'stall' }),
            // Approach: crate stacks and planters break the long sightlines.
            ...mirrorXZ(22, 26, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(62, 26, { halfWidth: 1.4, halfDepth: 1.4, height: 1.4, style: 'crate-stack' }),
            ...mirrorXZ(42, 54, { halfWidth: 3, halfDepth: 1, height: 1.2, style: 'planter' })
        ],
        columns: [
            ...mirrorXZ(8, 40, { radius: 1, height: 2.6, style: 'stone-lantern', lowCover: true }),
            ...mirrorXZ(58, 50, { radius: 1.5, height: 1.2, style: 'well', lowCover: true })
        ]
    }),
    parkour: Object.freeze({ style: 'wood', body: 0x5a3422, cap: 0xe0a050 }),
    weather: Object.freeze({ rain: 0.15 }),
    backdrop: 'far_garden',
    sky: Object.freeze({ horizonColor: 0x5a3a5a, sun: true, sunColor: 0xdfe6ff, cloudAmount: 0.25, stars: 0.8 }),
    lighting: Object.freeze({ sun: [0.4, 0.6, 0.65], sunColor: 0xb4c0ff, hemiSky: 0x7a6aaa, hemiGround: 0x6a4428,
        hemiIntensity: 0.85, ambient: 0x8a7a9a, ambientIntensity: 0.8, fogNear: 110, fogFar: 380 }),
    dynamics: Object.freeze([
        ...JETS,
        // Market carts on the flank lanes.
        ...cart(-50),
        ...cart(50),
        // Flower barrows across the mid of each half.
        ...barrow(-1),
        ...barrow(1)
    ]),
    art: buildLanternOldTownArt,
    drawCallBudget: 120
});

// --- scenery (outside the court; every tier, Low skips the animated extras) ---

const PLASTER = [0xf2e6cc, 0xe9d2a8, 0xf0d0b8, 0xdfe2d0, 0xf4dcae, 0xe6c8c8, 0xd8dcc0];
const ROOF = [0x6a2e22, 0x7a3a26, 0x553028, 0x4a3a40, 0x6e4430];
const TIMBER = '#3a2416';

function buildLanternOldTownArt(ctx, kit) {
    const { THREE, GeoBatch, instanced, animate, canvasTexture, courtDecal, signAtlas, paintSign, facadeBox } = kit;
    const { halfW, halfL, rng, high } = ctx;
    const low = ctx.tier === 'low';
    // Covers the backdrop's ground hole (far_garden leaves halfW/L + 70 open).
    const plazaX = halfW + 72;
    const plazaZ = halfL + 72;

    // Cobblestone plaza out to the house rows.
    const cobble = canvasTexture(ctx, 256, 256, (g, w, h) => {
        g.fillStyle = '#2a2430';
        g.fillRect(0, 0, w, h);
        for (let r = 0; r < 16; r++) {
            for (let c = 0; c < 16; c++) {
                const v = 70 + Math.floor(rng() * 40);
                g.fillStyle = `rgb(${v + 8},${v},${v - 6})`;
                const off = r % 2 ? 8 : 0;
                g.beginPath();
                g.ellipse((c * 16 + off) % w + 8, r * 16 + 8, 6.6, 6.2, rng(), 0, Math.PI * 2);
                g.fill();
            }
        }
        for (let i = 0; i < 600; i++) {
            g.fillStyle = `rgba(255,190,120,${rng() * 0.06})`;
            g.fillRect(rng() * w, rng() * h, 2, 2);
        }
    }, { repeatX: plazaX / 4, repeatY: plazaZ / 4 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(plazaX * 2, plazaZ * 2),
        new THREE.MeshLambertMaterial({ color: 0x9a8c8c, map: cobble }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.03;
    ground.receiveShadow = true;
    ctx.add(ground);

    // --- Half-timbered houses: one facade texture (+ a lit-window emissive map).
    const drawFacade = (lit) => (g, w, h) => {
        const floorH = h / 4;
        g.fillStyle = lit ? '#000000' : '#ffffff';
        g.fillRect(0, 0, w, h);
        if (!lit) {
            for (let i = 0; i < 900; i++) {
                g.fillStyle = `rgba(${rng() < 0.5 ? '110,80,50' : '255,255,255'},${rng() * 0.09})`;
                g.fillRect(rng() * w, rng() * h, 3, 3);
            }
            // Stone ground floor.
            g.fillStyle = '#9a8c7c';
            g.fillRect(0, h - floorH, w, floorH);
            for (let y = h - floorH; y < h; y += 12) {
                for (let x = ((y / 12) % 2) * 14; x < w; x += 28) {
                    g.strokeStyle = 'rgba(60,50,40,0.45)';
                    g.strokeRect(x, y, 28, 12);
                }
            }
            // Timber frame on the three upper floors.
            g.fillStyle = TIMBER;
            g.strokeStyle = TIMBER;
            for (let f = 0; f < 3; f++) {
                const y0 = f * floorH;
                g.fillRect(0, y0, w, 7);
                g.fillRect(0, y0 + floorH - 8, w, 8);
                for (const x of [0, w / 2 - 4, w - 8]) g.fillRect(x, y0, 8, floorH);
                g.lineWidth = 7;
                for (const [x0, x1] of [[8, w / 2 - 4], [w / 2 + 4, w - 8]]) {
                    g.beginPath();
                    g.moveTo(x0, y0 + floorH - 8);
                    g.lineTo(x0 + 22, y0 + 7);
                    g.moveTo(x1, y0 + floorH - 8);
                    g.lineTo(x1 - 22, y0 + 7);
                    g.stroke();
                }
            }
        }
        // Windows: two per upper floor, a shop window + door on the ground floor.
        const pane = (x, y, ww, hh, on) => {
            if (lit) {
                g.fillStyle = on ? '#ffb45a' : '#000000';
                g.fillRect(x, y, ww, hh);
                if (on) {
                    g.fillStyle = 'rgba(255,230,170,0.8)';
                    g.fillRect(x + 3, y + 3, ww - 6, hh * 0.4);
                }
            } else {
                g.fillStyle = on ? '#ffcf7a' : '#1d2030';
                g.fillRect(x, y, ww, hh);
                g.fillStyle = TIMBER;
                g.fillRect(x + ww / 2 - 1.5, y, 3, hh);
                g.fillRect(x, y + hh / 2 - 1.5, ww, 3);
                g.strokeStyle = '#2a1a10';
                g.lineWidth = 3;
                g.strokeRect(x, y, ww, hh);
                // Flower box.
                g.fillStyle = '#5a3a22';
                g.fillRect(x - 3, y + hh, ww + 6, 6);
                for (let k = 0; k < 5; k++) {
                    g.fillStyle = ['#e0405a', '#f0c040', '#f6f0f0', '#d0508a'][k % 4];
                    g.beginPath();
                    g.arc(x + 2 + k * (ww - 4) / 4, y + hh - 1, 3.2, 0, Math.PI * 2);
                    g.fill();
                }
            }
        };
        for (let f = 0; f < 3; f++) {
            for (const cx of [w * 0.25, w * 0.75]) pane(cx - 15, f * floorH + 22, 30, 36, (f + cx) % 3 !== 0);
        }
        pane(w * 0.12, h - floorH + 18, 52, 40, true);
        if (lit) {
            g.fillStyle = '#7a4a1a';
            g.fillRect(w * 0.68, h - floorH + 22, 34, floorH - 22);
        } else {
            g.fillStyle = '#4a2a18';
            g.fillRect(w * 0.68, h - floorH + 22, 34, floorH - 22);
            g.fillStyle = '#c89a4a';
            g.fillRect(w * 0.68 + 26, h - floorH / 2 + 10, 4, 4);
        }
    };
    const facade = canvasTexture(ctx, 256, 384, drawFacade(false));
    const facadeLit = canvasTexture(ctx, 256, 384, drawFacade(true));
    for (const t of [facade, facadeLit]) if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping;

    const houses = new GeoBatch({ colors: true });
    const roofs = new GeoBatch({ colors: true });
    const gable = (len, depth, rise) => {
        const s = new THREE.Shape();
        s.moveTo(-depth / 2 - 0.6, 0);
        s.lineTo(depth / 2 + 0.6, 0);
        s.lineTo(0, rise);
        s.closePath();
        return new THREE.ExtrudeGeometry(s, { depth: len + 0.8, bevelEnabled: false }).translate(0, 0, -(len + 0.8) / 2);
    };
    // House: front faces the court; `along` = 'z' for flank rows, 'x' for end rows.
    const house = (x, z, len, h, depth, along) => {
        const ry = along === 'z' ? 0 : Math.PI / 2;
        const w = along === 'z' ? depth : len;
        const d = along === 'z' ? len : depth;
        houses.add(facadeBox(w, h, d, 8, h), x, h / 2, z, { color: PLASTER[Math.floor(rng() * PLASTER.length)] });
        roofs.add(gable(len, depth, 3.5 + depth * 0.35), x, h, z, { ry, color: ROOF[Math.floor(rng() * ROOF.length)] });
        // Chimney.
        if (rng() < 0.6) roofs.add(new THREE.BoxGeometry(1, 3, 1), x + (rng() - 0.5) * 2, h + 3, z + (rng() - 0.5) * len * 0.6, { color: 0x6a5a50 });
    };
    const rowX = halfW + 18;
    for (const sx of [-1, 1]) {
        let z = -halfL - 30;
        while (z < halfL + 30) {
            const len = 8 + Math.floor(rng() * 3) * 2;
            // Leave the clock tower's square free on the west flank.
            if (!(sx < 0 && Math.abs(z + len / 2) < 16)) house(sx * (rowX + 5), z + len / 2, len, 15 + Math.floor(rng() * 3) * 2, 10, 'z');
            z += len + 0.3;
        }
    }
    const rowZ = halfL + 16;
    for (const sz of [-1, 1]) {
        let x = -rowX - 6;
        while (x < rowX + 6) {
            const len = 8 + Math.floor(rng() * 3) * 2;
            // A gateway street opens behind each spawn.
            if (x + len < -12 || x > 12) house(x + len / 2, sz * (rowZ + 5), len, 15 + Math.floor(rng() * 3) * 2, 10, 'x');
            x += len + 0.3;
        }
    }
    // Second row: taller townhouses peeking over the first.
    for (const sx of [-1, 1]) {
        for (let z = -halfL - 36; z < halfL + 36;) {
            const len = 9 + Math.floor(rng() * 3) * 2;
            if (!(sx < 0 && Math.abs(z + len / 2) < 14)) house(sx * (rowX + 18), z + len / 2, len, 19 + Math.floor(rng() * 4) * 2, 10, 'z');
            z += len + 0.3;
        }
    }
    for (const sz of [-1, 1]) {
        for (let x = -rowX - 12; x < rowX + 12;) {
            const len = 9 + Math.floor(rng() * 3) * 2;
            if (x + len < -14 || x > 14) house(x + len / 2, sz * (rowZ + 18), len, 19 + Math.floor(rng() * 4) * 2, 10, 'x');
            x += len + 0.3;
        }
    }
    // The town beyond: scattered roofs on the hills, fading into the haze.
    const townCount = low ? 70 : high ? 130 : 100;
    for (let placed = 0, tries = 0; placed < townCount && tries < townCount * 4; tries++) {
        const angle = rng() * Math.PI * 2;
        const dist = 115 + rng() * 120;
        const x = Math.cos(angle) * dist * 1.2;
        const z = Math.sin(angle) * dist;
        if (Math.abs(x) < rowX + 30 && Math.abs(z) < rowZ + 30) continue;
        house(x, z, 8 + rng() * 8, 13 + rng() * 10, 9, rng() < 0.5 ? 'x' : 'z');
        placed++;
    }
    const houseMesh = houses.build(new THREE.MeshLambertMaterial({
        color: 0xffffff, map: facade, emissive: 0xffffff, emissiveMap: facadeLit, emissiveIntensity: facadeLit ? 0.9 : 0
    }));
    if (houseMesh) { houseMesh.receiveShadow = true; ctx.add(houseMesh); }

    // --- Stone + wood batch: clock tower, gateways, lamp posts, market awnings.
    const stone = roofs;
    const TOWER = { x: -(halfW + 22), z: 0 };
    const tw = 12;
    stone.add(new THREE.BoxGeometry(tw + 4, 4, tw + 4), TOWER.x, 2, TOWER.z, { color: 0x7a6e62 });
    stone.add(new THREE.BoxGeometry(tw, 40, tw), TOWER.x, 24, TOWER.z, { color: 0xb8a890 });
    for (const y of [14, 28, 42]) stone.add(new THREE.BoxGeometry(tw + 1, 1, tw + 1), TOWER.x, y, TOWER.z, { color: 0x8a7a66 });
    // Corner buttresses.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        stone.add(new THREE.BoxGeometry(1.6, 44, 1.6), TOWER.x + sx * tw / 2, 22, TOWER.z + sz * tw / 2, { color: 0x9a8a74 });
    }
    // Belfry: open arches (four pillars) and a copper spire.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        stone.add(new THREE.BoxGeometry(2.2, 8, 2.2), TOWER.x + sx * 4.2, 48, TOWER.z + sz * 4.2, { color: 0xb8a890 });
    }
    stone.add(new THREE.BoxGeometry(tw + 1, 1.2, tw + 1), TOWER.x, 52.6, TOWER.z, { color: 0x8a7a66 });
    stone.add(new THREE.CylinderGeometry(1.6, 2.2, 3, 8), TOWER.x, 46, TOWER.z, { color: 0x7a5a2a }); // the bell
    stone.add(new THREE.ConeGeometry(9.4, 22, 4), TOWER.x, 64.2, TOWER.z, { ry: Math.PI / 4, color: 0x3f7a6a });
    stone.add(new THREE.ConeGeometry(0.3, 4, 6), TOWER.x, 77, TOWER.z, { color: 0xe0b050 });
    // Gateway arches behind each spawn (team banners hang from them).
    for (const sz of [-1, 1]) {
        const gz = sz * (rowZ + 5);
        for (const sx of [-1, 1]) stone.add(new THREE.BoxGeometry(4, 16, 10), sx * 9, 8, gz, { color: 0x8a7c6a });
        stone.add(new THREE.BoxGeometry(22, 4, 10), 0, 18, gz, { color: 0x8a7c6a });
        stone.add(new THREE.ConeGeometry(15, 6, 4), 0, 23, gz, { ry: Math.PI / 4, sx: 1, sz: 0.5, color: 0x5a2e26 });
        stone.add(new THREE.BoxGeometry(7, 9, 0.3), 0, 11.5, gz - sz * 5.3, { color: sz < 0 ? 0xc0392b : 0x2a6aa8 });
        stone.add(new THREE.BoxGeometry(7.6, 0.5, 0.4), 0, 16.1, gz - sz * 5.3, { color: 0xe0b050 });
    }
    // Lamp posts around the court edge + market awnings along the house rows.
    const lampSpots = [];
    for (const s of [-1, 1]) {
        for (let z = -halfL; z <= halfL; z += 20) lampSpots.push([s * (halfW + 5), z]);
        for (let x = -halfW + 12; x <= halfW - 12; x += 24) lampSpots.push([x, s * (halfL + 5)]);
    }
    for (const [x, z] of lampSpots) {
        stone.add(new THREE.CylinderGeometry(0.14, 0.2, 5, 6), x, 2.5, z, { color: 0x1e1a1a });
        stone.add(new THREE.BoxGeometry(0.7, 0.12, 0.7), x, 5.6, z, { color: 0x1e1a1a });
        stone.add(new THREE.ConeGeometry(0.55, 0.5, 4), x, 6.4, z, { ry: Math.PI / 4, color: 0x1e1a1a });
    }
    const stalls = [];
    for (const sx of [-1, 1]) {
        for (let z = -halfL + 8; z < halfL - 4; z += 14) {
            if (sx < 0 && Math.abs(z) < 18) continue;
            stalls.push([sx * (rowX - 4), z, sx]);
            stone.add(new THREE.BoxGeometry(2.4, 1, 5), sx * (rowX - 5), 0.5, z, { color: 0x6e4426 });
            for (let k = 0; k < 3; k++) {
                stone.add(new THREE.SphereGeometry(0.42, 7, 5), sx * (rowX - 5), 1.25, z - 1.6 + k * 1.6,
                    { color: [0xe06a2a, 0xc0392b, 0xe8c040, 0x6a8a2a][(k + Math.abs(z)) % 4] });
            }
            for (const dz of [-2.6, 2.6]) stone.add(new THREE.BoxGeometry(0.14, 3.4, 0.14), sx * (rowX - 6.6), 1.7, z + dz, { color: 0x5c3a22 });
        }
    }
    // Trees in planters on the plaza corners.
    const trees = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) trees.push([sx * (halfW + 14), sz * (halfL + 12)], [sx * (halfW + 14), sz * 40]);
    for (const [x, z] of trees) {
        stone.add(new THREE.BoxGeometry(3, 0.8, 3), x, 0.4, z, { color: 0x7a6e62 });
        stone.add(new THREE.CylinderGeometry(0.25, 0.35, 4, 6), x, 2.4, z, { color: 0x4a3426 });
        stone.add(new THREE.IcosahedronGeometry(2.6, 0), x, 5.6, z, { color: 0x3c5a2e });
        stone.add(new THREE.IcosahedronGeometry(1.8, 0), x + 0.8, 7.2, z - 0.4, { color: 0x4a6a36 });
    }
    const stoneMesh = stone.build(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    if (stoneMesh) { stoneMesh.receiveShadow = true; ctx.add(stoneMesh); }

    // Warm floodlight washes up the tower and the two gateways (additive).
    const wash = kit.glowTexture(ctx, '255,196,120');
    const washes = new GeoBatch();
    for (const [ox, oz, ry] of [[tw / 2 + 0.3, 0, Math.PI / 2], [0, tw / 2 + 0.3, 0], [0, -tw / 2 - 0.3, Math.PI]]) {
        washes.add(new THREE.PlaneGeometry(tw - 1, 30), TOWER.x + ox, 19, TOWER.z + oz, { ry, rz: Math.PI });
    }
    for (const sz of [-1, 1]) washes.add(new THREE.PlaneGeometry(20, 16), 0, 10, sz * (rowZ + 5) - sz * 5.4, { ry: sz > 0 ? Math.PI : 0, rz: Math.PI });
    const washMesh = washes.build(new THREE.MeshBasicMaterial({ map: wash, color: wash ? 0xffffff : 0x000000, transparent: true,
        opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    if (washMesh) ctx.add(washMesh);

    // --- Glowing clock dials on all four sides of the tower.
    const dial = canvasTexture(ctx, 256, 256, (g) => {
        // Clock face, ten to midnight.
        const cx = 128, cy = 128;
        g.fillStyle = '#1a1208';
        g.fillRect(0, 0, 256, 256);
        const grad = g.createRadialGradient(cx, cy, 10, cx, cy, 120);
        grad.addColorStop(0, '#fff4d0');
        grad.addColorStop(1, '#f0c870');
        g.fillStyle = grad;
        g.beginPath(); g.arc(cx, cy, 118, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#3a2410'; g.lineWidth = 8;
        g.beginPath(); g.arc(cx, cy, 116, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#3a2410';
        g.font = '700 26px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
        numerals.forEach((n, i) => {
            const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
            g.fillText(n, cx + Math.cos(a) * 90, cy + Math.sin(a) * 90);
        });
        g.lineCap = 'round';
        const hand = (a, len, wid) => {
            g.lineWidth = wid;
            g.beginPath(); g.moveTo(cx, cy);
            g.lineTo(cx + Math.cos(a - Math.PI / 2) * len, cy + Math.sin(a - Math.PI / 2) * len); g.stroke();
        };
        hand((11.83 / 12) * Math.PI * 2, 55, 9);
        hand((50 / 60) * Math.PI * 2, 85, 6);
        g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
    });
    const glows = new GeoBatch();
    for (const [ox, oz, ry] of [[0, tw / 2 + 0.05, 0], [0, -tw / 2 - 0.05, Math.PI], [tw / 2 + 0.05, 0, Math.PI / 2], [-tw / 2 - 0.05, 0, -Math.PI / 2]]) {
        glows.add(new THREE.CircleGeometry(5.2, 32), TOWER.x + ox, 35, TOWER.z + oz, { ry });
    }
    const glowMesh = glows.build(new THREE.MeshBasicMaterial({ map: dial, color: dial ? 0xffffff : 0xffe0a0, transparent: true, fog: false }));
    if (glowMesh) ctx.add(glowMesh);

    // --- Lights: string-light bulbs + lamp heads + window lanterns (one instanced mesh).
    const bulbs = [];
    const wire = [];
    const strand = (a, b, sag, count) => {
        let prev = null;
        for (let k = 0; k <= count; k++) {
            const t = k / count;
            const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t];
            if (k > 0 && k < count) bulbs.push({ x: p[0], y: p[1] - 0.3, z: p[2], s: 1, color: [0xffd27a, 0xffb050, 0xff8a5a, 0xfff0c0][k % 4] });
            if (prev) wire.push(...prev, ...p);
            prev = p;
        }
    };
    // Across the square, high above play (decorative; nothing in reach of a throw arc).
    const hy = 17;
    for (const z of [-60, -30, 30, 60]) strand([-(halfW + 6), hy, z], [halfW + 6, hy, z + Math.sign(z) * 12], 3, low ? 20 : 36);
    strand([-(halfW + 6), hy, -8], [halfW + 6, hy, 8], 3.5, low ? 20 : 36);
    // Along the house rows.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) strand([sx * (rowX - 1), 8, sz * 6], [sx * (rowX - 1), 8, sz * (halfL + 20)], 1.4, low ? 10 : 22);
    for (const [x, z] of lampSpots) bulbs.push({ x, y: 6, z, s: 1.9, color: 0xffc070 });
    const bulbMesh = instanced(new THREE.OctahedronGeometry(0.24, 0),
        animate(new THREE.MeshBasicMaterial({ color: 0xffffff }), ctx, { mode: 'flicker', amp: 0.6, speed: 5 }), bulbs);
    if (bulbMesh) ctx.decor(bulbMesh, 'string lights hang far above the throw arcs');
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    ctx.decor(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x241a14 })), 'string-light wires');

    // Warm light pools under the lamps (additive, flat on the plaza).
    const poolTex = canvasTexture(ctx, 64, 64, (g, w, h) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grad.addColorStop(0, 'rgba(255,190,110,0.85)');
        grad.addColorStop(1, 'rgba(255,190,110,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    });
    const pools = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: poolTex, color: poolTex ? 0xffffff : 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
        lampSpots.map(([x, z]) => ({ x, y: 0.05, z, s: 11 })).concat(stalls.map(([x, z]) => ({ x, y: 0.05, z, s: 8 }))));
    if (pools) { pools.renderOrder = 2; ctx.add(pools); }

    // Striped canvas awnings over the street stalls.
    const stripes = canvasTexture(ctx, 64, 64, (g, w, h) => {
        for (let i = 0; i < 8; i++) {
            g.fillStyle = i % 2 ? '#ffffff' : '#efe2c8';
            g.fillRect(i * 8, 0, 8, h);
        }
        g.fillStyle = 'rgba(0,0,0,0.15)';
        g.fillRect(0, h - 6, w, 6);
    });
    const awnings = new GeoBatch({ colors: true });
    const cloth = [0xc0392b, 0x2a7f8f, 0xe0a02a, 0x7a2f6a, 0x3f7a4a];
    stalls.forEach(([x, z, sx], i) => {
        awnings.add(new THREE.PlaneGeometry(4.4, 6, 2, 3).rotateX(-Math.PI / 2).rotateZ(sx * 0.35), x - sx * 2.4, 3.3, z, { color: cloth[i % cloth.length] });
    });
    const awningMesh = awnings.build(animate(new THREE.MeshLambertMaterial({ color: 0xffffff, map: stripes, side: THREE.DoubleSide }), ctx,
        { mode: 'wave', amp: 0.05, speed: 1.2, freq: 0.3 }));
    if (awningMesh) ctx.add(awningMesh);

    // Hanging shop signs + street name plaques.
    const SIGNS = ['BAKERY', 'LANTERNS', 'CLOCK SQ.', 'TAVERN', 'RED GATE', 'BLUE GATE', 'FLOWERS', 'CHEESE'];
    const atlas = signAtlas(ctx, 2, 4, 256, 96, (g, i, x, y, w, h) => {
        const gate = i === 4 || i === 5;
        paintSign(g, x, y, w, h, SIGNS[i], {
            bg: gate ? (i === 4 ? '#8c2a1c' : '#1f3d73') : '#2a1a10',
            border: '#e0b050', fg: gate ? '#fff2cc' : '#ffd890', font: 'Georgia, serif', glow: gate ? null : '#ff9a30'
        });
    });
    const signs = new GeoBatch();
    for (const sz of [-1, 1]) {
        signs.add(new THREE.PlaneGeometry(10, 3.6), 0, 18, sz * (rowZ + 5) - sz * 5.2, { ry: sz > 0 ? Math.PI : 0, ...atlas.uv(sz < 0 ? 4 : 5) });
    }
    let si = 0;
    for (const sx of [-1, 1]) {
        const ry = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        for (const z of [-62, -34, 34, 62]) {
            signs.add(new THREE.PlaneGeometry(4.2, 1.6), sx * (rowX - 0.4), 6.4, z, { ry, ...atlas.uv([0, 1, 3, 6, 7][si++ % 5]) });
        }
    }
    signs.add(new THREE.PlaneGeometry(7, 2.6), TOWER.x + tw / 2 + 0.06, 7.5, TOWER.z, { ry: Math.PI / 2, ...atlas.uv(2) });
    const signMesh = signs.build(new THREE.MeshBasicMaterial({ map: atlas.texture, color: atlas.texture ? 0xffffff : 0x2a1a10, side: THREE.DoubleSide }));
    if (signMesh) ctx.add(signMesh);

    // Court: worn cobble texture, a fountain basin mosaic on the net, faded
    // gate names at each back line. Kept faint so the ball always reads.
    courtDecal(ctx, (g, w, h, ppm) => {
        // Warm dusk wash, then setts in a running bond: dark joints, each
        // stone a slightly different tone. Low contrast keeps the ball readable.
        g.fillStyle = 'rgba(52,38,34,0.22)';
        g.fillRect(0, 0, w, h);
        const sw = 1.1 * ppm;
        const sh = 0.75 * ppm;
        for (let y = 0, row = 0; y < h; y += sh, row++) {
            const off = (row % 2) * sw * 0.5;
            for (let x = -off; x < w; x += sw) {
                const v = rng();
                g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.04 + v * 0.12})` : `rgba(255,236,210,${(v - 0.5) * 0.1})`;
                g.fillRect(x, y, sw, sh);
            }
            g.fillStyle = 'rgba(18,12,10,0.38)';
            g.fillRect(0, y, w, Math.max(1, sh * 0.12));
            for (let x = -off; x < w; x += sw) g.fillRect(x, y, Math.max(1, sw * 0.08), sh);
        }
        // Puddle sheen and worn patches.
        for (let i = 0; i < 40; i++) {
            const r = (1.5 + rng() * 4) * ppm;
            const x = rng() * w;
            const y = rng() * h;
            const grad = g.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0, i % 3 ? 'rgba(30,20,30,0.2)' : 'rgba(255,200,140,0.12)');
            grad.addColorStop(1, 'rgba(30,20,30,0)');
            g.fillStyle = grad;
            g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        // Fountain basin: stone rim + water ring, wide enough to hold every jet.
        const cx = w / 2;
        const cy = h / 2;
        const rx = 16.5 * ppm;
        const rz = 12 * ppm;
        g.fillStyle = 'rgba(40,120,170,0.5)';
        g.beginPath(); g.ellipse(cx, cy, rx, rz, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(232,214,180,0.8)';
        g.lineWidth = 1.2 * ppm;
        g.beginPath(); g.ellipse(cx, cy, rx, rz, 0, 0, Math.PI * 2); g.stroke();
        for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            g.fillStyle = k % 2 ? 'rgba(224,176,80,0.35)' : 'rgba(255,240,210,0.3)';
            g.beginPath();
            g.arc(cx + Math.cos(a) * (rx + 2.4 * ppm), cy + Math.sin(a) * (rz + 2.1 * ppm), 0.7 * ppm, 0, Math.PI * 2);
            g.fill();
        }
        // Jet grates: the exact footprint of every jet, so you know where the
        // water comes up before the (brief) amber telegraph starts.
        for (const el of JETS) {
            const x0 = cx + (el.x - el.halfWidth) * ppm;
            const z0 = cy + (el.z - el.halfDepth) * ppm;
            const gw = el.halfWidth * 2 * ppm;
            const gh = el.halfDepth * 2 * ppm;
            g.fillStyle = 'rgba(14,22,30,0.55)';
            g.fillRect(x0, z0, gw, gh);
            g.strokeStyle = 'rgba(190,140,60,0.75)';
            g.lineWidth = 0.3 * ppm;
            g.strokeRect(x0, z0, gw, gh);
            g.lineWidth = 0.12 * ppm;
            for (let gx = x0 + 0.6 * ppm; gx < x0 + gw; gx += 0.6 * ppm) {
                g.beginPath(); g.moveTo(gx, z0); g.lineTo(gx, z0 + gh); g.stroke();
            }
        }
        // Cart lanes: worn wheel ruts along both flanks.
        g.strokeStyle = 'rgba(20,12,10,0.22)';
        g.lineWidth = 0.35 * ppm;
        for (const lx of [-50, 50]) for (const off of [-1.1, 1.1]) {
            g.beginPath();
            g.moveTo(w / 2 + (lx + off) * ppm, h / 2 - 47 * ppm);
            g.lineTo(w / 2 + (lx + off) * ppm, h / 2 + 47 * ppm);
            g.stroke();
        }
        // Barrow tracks across each half.
        for (const bz of [-BARROW_Z, BARROW_Z]) for (const off of [-0.8, 0.8]) for (const sx of [-1, 1]) {
            g.beginPath();
            g.moveTo(w / 2 + sx * 5 * ppm, h / 2 + (bz + off) * ppm);
            g.lineTo(w / 2 + sx * 27 * ppm, h / 2 + (bz + off) * ppm);
            g.stroke();
        }
        g.fillStyle = 'rgba(255,235,200,0.16)';
        g.font = `900 ${Math.round(4 * ppm)}px Georgia, serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('BLUE GATE', w / 2, h * 0.95);
        g.save();
        g.translate(w / 2, h * 0.05);
        g.rotate(Math.PI);
        g.fillText('RED GATE', 0, 0);
        g.restore();
    });
}
