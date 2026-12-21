// map-art/rework-space.js — Space Station ('space'): an observation deck of an
// orbital station. Cover, lift pads and mezzanines are gameplay (js/arena.js
// GAMEPLAY_LAYOUTS.space + buildSpaceMap); this file only dresses the space
// OUTSIDE the court plus one floor decal, so nothing here collides.
// Landmarks, one per end so each spawn faces one: a banded gas giant with a
// tilted ring behind the BLUE end, a docking pier with a moored ore freighter
// and a grey moon behind the RED end. Big window frames ring the deck.
// Budget: decal + hull batch + glow batch + planet + ring = 5 draws.
import { THREE, GeoBatch, animate, canvasTexture, courtDecal } from './kit.js';

const HULL = 0xc9d1de;
const HULL_DARK = 0x2c3446;
const TRIM = 0xe0782a;
const GLOW = 0x5ff0ff;
const RED = '192,57,43';
const BLUE = '46,111,216';

export function buildSpaceArt(ctx) {
    const { halfW, halfL, rng } = ctx;
    const low = ctx.tier === 'low';
    const frameX = halfW + 16;
    const frameZ = halfL + 16;
    const hull = new GeoBatch({ colors: true });
    const glow = new GeoBatch({ colors: true });

    // Deck apron between the court and the windows (below the floor plane).
    const apron = 17;
    for (const s of [-1, 1]) {
        hull.add(new THREE.BoxGeometry(apron, 0.4, 2 * (halfL + apron)), s * (halfW + apron / 2), -0.45, 0, { color: HULL_DARK });
        hull.add(new THREE.BoxGeometry(2 * halfW, 0.4, apron), 0, -0.45, s * (halfL + apron / 2), { color: HULL_DARK });
    }

    // Window frames: tall mullions, a sill and a header on every side. The end
    // headers sit high so the landmarks read through the glass from the spawns.
    const sideH = 34;
    const endH = 46;
    for (const s of [-1, 1]) {
        for (let z = -frameZ; z <= frameZ + 0.01; z += (2 * frameZ) / 10) {
            hull.add(new THREE.BoxGeometry(1.1, sideH, 1.1), s * frameX, sideH / 2, z, { color: HULL });
        }
        hull.add(new THREE.BoxGeometry(1.6, 1.2, 2 * frameZ + 1.6), s * frameX, 0.6, 0, { color: HULL });
        hull.add(new THREE.BoxGeometry(2.2, 2.4, 2 * frameZ + 2.2), s * frameX, sideH, 0, { color: HULL });
        glow.add(new THREE.BoxGeometry(0.3, 0.25, 2 * frameZ), s * (frameX - 0.9), 1.15, 0, { color: GLOW });
        for (let x = -frameX; x <= frameX + 0.01; x += (2 * frameX) / 8) {
            hull.add(new THREE.BoxGeometry(1.1, endH, 1.1), x, endH / 2, s * frameZ, { color: HULL });
        }
        hull.add(new THREE.BoxGeometry(2 * frameX + 1.6, 1.2, 1.6), 0, 0.6, s * frameZ, { color: HULL });
        hull.add(new THREE.BoxGeometry(2 * frameX + 2.2, 2.4, 2.2), 0, endH, s * frameZ, { color: HULL });
        glow.add(new THREE.BoxGeometry(2 * frameX, 0.25, 0.3), 0, 1.15, s * (frameZ - 0.9), { color: GLOW });
        for (const t of [-1, 1]) hull.add(new THREE.BoxGeometry(2.4, endH, 2.4), t * frameX, endH / 2, s * frameZ, { color: HULL });
    }

    // --- Red end: docking pier out to a moored ore freighter ------------------
    const pierY = 9;
    const pierEnd = halfL + 92;
    const pierLen = pierEnd - frameZ;
    const pierMid = -(frameZ + pierLen / 2);
    hull.add(new THREE.CylinderGeometry(2.6, 2.6, pierLen, 14), 0, pierY, pierMid, { rx: Math.PI / 2, color: HULL });
    for (const sx of [-1, 1]) {
        hull.add(new THREE.BoxGeometry(0.6, 0.6, pierLen), sx * 3.6, pierY + 3.2, pierMid, { color: HULL_DARK });
        hull.add(new THREE.BoxGeometry(0.6, 0.6, pierLen), sx * 3.6, pierY - 3.2, pierMid, { color: HULL_DARK });
    }
    for (let k = 0; k <= 8; k++) {
        const z = -(frameZ + (pierLen * k) / 8);
        hull.add(new THREE.TorusGeometry(3.1, 0.35, 6, 16), 0, pierY, z, { color: k % 2 ? HULL_DARK : TRIM });
        glow.add(new THREE.BoxGeometry(0.5, 0.5, 0.5), -3.6, pierY + 3.6, z, { color: 0xffa040 });
        glow.add(new THREE.BoxGeometry(0.5, 0.5, 0.5), 3.6, pierY + 3.6, z, { color: 0xffa040 });
    }
    // Pier pylon down to the hull below the deck.
    hull.add(new THREE.BoxGeometry(3, pierY + 30, 3), 0, (pierY - 30) / 2, -(frameZ + pierLen * 0.5), { color: HULL_DARK });

    // The freighter lies across the view, its airlock on the pier head.
    const fz = -(pierEnd + 14);
    const fy = 12;
    const hullLen = 150;
    hull.add(new THREE.BoxGeometry(hullLen, 16, 24), 0, fy, fz, { color: 0xb9c0cb });
    hull.add(new THREE.BoxGeometry(hullLen - 20, 6, 26), -6, fy - 9, fz, { color: 0x5a6273 });
    hull.add(new THREE.BoxGeometry(hullLen + 2, 2.2, 24.6), 0, fy + 3, fz, { color: TRIM });
    // Ore holds: a row of dark hoppers along the spine.
    for (let k = 0; k < 7; k++) {
        hull.add(new THREE.BoxGeometry(13, 9, 18), -58 + k * 17, fy + 12.5, fz, { color: k % 3 === 1 ? 0x8a5a3a : 0x4a505c });
    }
    // Bridge tower at the bow (+x), engine block and bells at the stern (-x).
    hull.add(new THREE.BoxGeometry(14, 18, 16), 66, fy + 16, fz, { color: 0xd8dde6 });
    hull.add(new THREE.BoxGeometry(16, 3, 18), 66, fy + 26, fz, { color: HULL_DARK });
    hull.add(new THREE.BoxGeometry(18, 22, 28), -hullLen / 2 - 6, fy + 2, fz, { color: 0x6a7282 });
    for (const [ey, ez] of [[-4, -7], [-4, 7], [8, -7], [8, 7]]) {
        hull.add(new THREE.CylinderGeometry(4.2, 5.6, 8, 12), -hullLen / 2 - 19, fy + ey, fz + ez, { rz: Math.PI / 2, color: 0x3a3f4c });
        glow.add(new THREE.CircleGeometry(4.6, 12), -hullLen / 2 - 23.1, fy + ey, fz + ez, { ry: -Math.PI / 2, color: 0x7fd8ff });
    }
    // Bridge window band and running lights.
    glow.add(new THREE.BoxGeometry(14.2, 1.4, 16.2), 66, fy + 22, fz, { color: 0xfff0c0 });
    for (let k = 0; k < 12; k++) glow.add(new THREE.BoxGeometry(2.2, 0.8, 0.3), -60 + k * 11, fy + 6, fz + 12.2, { color: 0xfff0c0 });
    // Docking collar on the freighter's flank.
    hull.add(new THREE.CylinderGeometry(4.2, 4.2, 6, 14), 0, pierY, fz + 13, { rx: Math.PI / 2, color: TRIM });
    // Grey moon behind and left of the freighter, with painted craters.
    hull.add(new THREE.SphereGeometry(48, 28, 18), -170, 62, -(halfL + 430), { color: 0x9aa0ab });
    for (let i = 0; i < (low ? 0 : 14); i++) {
        const a = rng() * Math.PI * 2;
        const e = (rng() - 0.3) * 0.9;
        const r = 3 + rng() * 7;
        const n = new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
        if (n.z < 0.1) n.z = 0.1 + rng() * 0.5;
        n.normalize().multiplyScalar(47.6);
        const crater = new THREE.CircleGeometry(r, 12);
        crater.lookAt(n);
        hull.add(crater, -170 + n.x, 62 + n.y, -(halfL + 430) + n.z, { color: 0x6c727e });
    }

    // --- Blue end: banded gas giant with a tilted ring ------------------------
    const planetPos = new THREE.Vector3(120, 64, halfL + 560);
    const bands = canvasTexture(ctx, 64, 256, (g, w, h) => {
        const stops = ['#f0d6a8', '#d99a62', '#f4e2c0', '#c07a4a', '#e8c08a', '#a86038', '#f2dcb4', '#d0905a', '#ecd0a0'];
        let y = 0;
        while (y < h) {
            const t = 6 + Math.floor(rng() * 22);
            g.fillStyle = stops[Math.floor(rng() * stops.length)];
            g.fillRect(0, y, w, t);
            y += t;
        }
        g.fillStyle = 'rgba(160,60,30,0.75)';
        g.beginPath();
        g.ellipse(w * 0.6, h * 0.62, 9, 5, 0, 0, Math.PI * 2);
        g.fill();
    });
    const planet = new THREE.Mesh(new THREE.SphereGeometry(160, 40, 28), new THREE.MeshLambertMaterial({
        color: 0xffffff, map: bands, emissive: 0xffffff, emissiveMap: bands, emissiveIntensity: 0.45, fog: false
    }));
    planet.position.copy(planetPos);
    planet.rotation.set(0.2, 0.4, -0.18);
    ctx.add(planet);
    const ringTex = canvasTexture(ctx, 512, 512, (g, w, h) => {
        const c = w / 2;
        const inner = (230 / 390) * c;
        for (let r = inner; r < c; r += 1) {
            const t = (r - inner) / (c - inner);
            const a = (0.35 + 0.45 * Math.abs(Math.sin(t * 23 + Math.sin(t * 7) * 2))) * (t < 0.62 || t > 0.68 ? 1 : 0.08);
            g.strokeStyle = `rgba(${220 + Math.round(30 * t)},${200 + Math.round(20 * t)},${170},${a.toFixed(3)})`;
            g.lineWidth = 1.5;
            g.beginPath();
            g.arc(c, c, r, 0, Math.PI * 2);
            g.stroke();
        }
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(230, 390, 96, 1), new THREE.MeshBasicMaterial({
        map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false
    }));
    ring.position.copy(planetPos);
    ring.rotation.set(-Math.PI / 2 + 0.42, 0, 0.22);
    ctx.add(ring);

    // --- Self-lit strips + beacons on the hull, header lights ----------------
    for (const s of [-1, 1]) {
        for (let x = -frameX; x <= frameX + 0.01; x += (2 * frameX) / 8) {
            glow.add(new THREE.BoxGeometry(1.2, 1.2, 1.2), x, endH + 1.9, s * frameZ, { color: s < 0 ? 0xff6a5a : 0x6aa8ff });
        }
    }

    // fog: false — the deck is in the clear and the moon/freighter would
    // otherwise fade into the fog colour; one batch for near and far hull.
    const hullMesh = hull.build(new THREE.MeshLambertMaterial({ color: 0xffffff, fog: false }));
    if (hullMesh) { hullMesh.receiveShadow = true; ctx.add(hullMesh); }
    const glowMesh = glow.build(animate(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), ctx,
        { mode: 'blink', speed: 0.35, amp: 0.55 }));
    if (glowMesh) ctx.add(glowMesh);

    // --- Deck markings: plating seams, lane lines, team end bands and
    // chevrons, hazard edges, lift bays under the mezzanines. Mirrored on z.
    courtDecal(ctx, (g, w, h, ppm) => {
        const X = x => (x + halfW) * ppm;
        const Z = z => (z + halfL) * ppm;
        g.strokeStyle = 'rgba(8,10,20,0.28)';
        g.lineWidth = Math.max(1, 0.06 * ppm);
        for (let x = -halfW + 5; x < halfW; x += 5) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
        for (let z = -halfL + 5; z < halfL; z += 5) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(w, Z(z)); g.stroke(); }
        // Lane lines: centre lane edges and outer-wing lane edges.
        g.strokeStyle = 'rgba(120,240,255,0.55)';
        g.lineWidth = 0.14 * ppm;
        for (const x of [-4.2, 4.2, -36.6, 36.6]) { g.beginPath(); g.moveTo(X(x), Z(-halfL + 3)); g.lineTo(X(x), Z(halfL - 3)); g.stroke(); }
        for (const [team, s] of [[RED, -1], [BLUE, 1]]) {
            // End band at the back line + team chevrons up the centre lane.
            g.fillStyle = `rgba(${team},0.9)`;
            const z0 = s < 0 ? -halfL : halfL - 2.6;
            g.fillRect(0, Z(z0), w, 2.6 * ppm);
            g.fillStyle = `rgba(${team},0.55)`;
            for (const z of [18, 25, 32]) {
                const tip = s * (z - 3);
                const base = s * z;
                g.beginPath();
                g.moveTo(X(-3.4), Z(base));
                g.lineTo(X(0), Z(tip));
                g.lineTo(X(3.4), Z(base));
                g.lineTo(X(3.4), Z(base + s * 1.2));
                g.lineTo(X(0), Z(tip + s * 1.2));
                g.lineTo(X(-3.4), Z(base + s * 1.2));
                g.closePath();
                g.fill();
            }
            // Lift bays: hazard frame around each mezzanine footprint + pad ring.
            for (const sx of [-1, 1]) {
                const x0 = sx * 44 - 6;
                const zA = s * 44 - 4.5;
                g.strokeStyle = 'rgba(242,194,48,0.85)';
                g.lineWidth = 0.35 * ppm;
                g.setLineDash([1 * ppm, 0.7 * ppm]);
                g.strokeRect(X(x0), Z(zA), 12 * ppm, 9 * ppm);
                g.setLineDash([]);
                g.strokeStyle = 'rgba(120,255,220,0.7)';
                g.lineWidth = 0.25 * ppm;
                g.beginPath();
                g.arc(X(sx * 44), Z(s * 36), 3.4 * ppm, 0, Math.PI * 2);
                g.stroke();
            }
        }
        // Hazard edges along both sidelines.
        const stripe = 1.1 * ppm;
        for (const x of [0, w - stripe]) {
            for (let y = 0, k = 0; y < h; y += stripe, k++) {
                g.fillStyle = k % 2 ? 'rgba(20,22,28,0.8)' : 'rgba(242,194,48,0.8)';
                g.fillRect(x, y, stripe, stripe);
            }
        }
        // Dock stencils, upright for the team standing on that end.
        g.fillStyle = 'rgba(235,242,255,0.5)';
        g.font = `900 ${Math.round(3.6 * ppm)}px Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('DOCK B', w / 2, Z(halfL - 7));
        g.save();
        g.translate(w / 2, Z(-halfL + 7));
        g.rotate(Math.PI);
        g.fillText('DOCK A', 0, 0);
        g.restore();
    });
}
