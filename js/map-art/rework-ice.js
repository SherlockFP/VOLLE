// map-art/rework-ice.js — Ice Palace identity scenery (outside the court) and
// the court decal that marks the slippery ice patches.
//
// Landmarks, all mirror-symmetric across the net (z = 0) so neither team
// gets the better view: the Palace of spires on the west flank, the Glacier
// Seat (a carved ice dais and crystal-fan seat) on the east flank, and an ice
// gate behind each back line lit in that team's colour. Palette: frost white,
// glacier blue, deep roof blue, cyan glow. Two draw calls on every tier: the
// landmarks (sun shading baked into vertex colours, glow parts left unshaded,
// one unlit material) and the court decal.
import { THREE, GeoBatch, courtDecal } from './kit.js';

const FROST = 0xeaf6ff;
const WALL = 0xbcdcf0;
const WALL_SHADE = 0x9cc6e4;
const ROOF = 0x2f6aa8;
const GLACIER = 0x5d9fd0;
const CRYSTAL = 0xa8e4ff;
const GLOW = 0x8ff4ff;

// Same direction as MAP_LIGHTING.ice.sun (js/arena.js).
const SUN = new THREE.Vector3(0.78, 0.62, 0).normalize();

// Flat per-face shading baked into the vertex colours of merged-ready parts.
function bakeSunShading(parts) {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (const geo of parts) {
        const pos = geo.getAttribute('position');
        const col = geo.getAttribute('color');
        for (let i = 0; i + 2 < pos.count; i += 3) {
            a.fromBufferAttribute(pos, i);
            b.fromBufferAttribute(pos, i + 1).sub(a);
            c.fromBufferAttribute(pos, i + 2).sub(a);
            const n = b.cross(c).normalize();
            const shade = Math.min(1.08, 0.5 + 0.44 * Math.max(0, n.dot(SUN)) + 0.14 * Math.max(0, n.y));
            for (let k = i; k < i + 3; k++) col.setXYZ(k, col.getX(k) * shade, col.getY(k) * shade, col.getZ(k) * shade);
        }
    }
}

const hex = (r, h) => new THREE.CylinderGeometry(r * 0.92, r, h, 6);
const spike = (r, h) => new THREE.ConeGeometry(r, h, 6);

// Tower: hex shaft from y0 to y0 + h, frost band, deep-blue spire, glow tip.
function tower(lit, glow, x, z, r, y0, h, roofH) {
    lit.add(hex(r, h), x, y0 + h / 2, z, { color: WALL });
    lit.add(hex(r * 1.12, 0.8), x, y0 + h + 0.4, z, { color: FROST });
    lit.add(spike(r * 1.15, roofH), x, y0 + h + 0.8 + roofH / 2, z, { color: ROOF });
    glow.add(new THREE.OctahedronGeometry(r * 0.35, 0), x, y0 + h + 0.8 + roofH + r * 0.3, z, { color: GLOW });
    // Slit windows on the court-facing quarter.
    for (const k of [0.35, 0.62]) glow.add(new THREE.BoxGeometry(0.5, h * 0.12, 0.5), x + Math.sign(-x) * r * 0.86, y0 + h * k, z, { color: GLOW });
}

function crystalCluster(lit, rng, x, z, scale) {
    for (let k = 0; k < 5; k++) {
        const a = rng() * Math.PI * 2;
        const h = (4 + rng() * 6) * scale;
        lit.add(spike(0.8 * scale + rng() * scale, h), x + Math.cos(a) * 1.5 * scale, h / 2 - 0.4, z + Math.sin(a) * 1.5 * scale,
            { rx: Math.sin(a) * 0.35, rz: -Math.cos(a) * 0.35, color: k % 2 ? CRYSTAL : GLACIER });
    }
}

export function buildIcePalaceArt(ctx) {
    const { halfW, halfL, rng, config } = ctx;
    const lit = new GeoBatch({ colors: true });
    const glow = new GeoBatch({ colors: true });

    // --- The Palace (west flank), facing the court (+x) ---------------------
    const px = -(halfW + 48);
    lit.add(new THREE.BoxGeometry(30, 5, 76), px, 2.5, 0, { color: FROST });                 // ice plinth
    for (let s = 0; s < 4; s++) lit.add(new THREE.BoxGeometry(2, 1.25, 24), px + 16 + s * 2, 1.25 * (4 - s) - 0.625, 0, { color: FROST }); // grand stair
    lit.add(new THREE.BoxGeometry(20, 16, 44), px - 2, 13, 0, { color: WALL_SHADE });         // main hall
    lit.add(new THREE.BoxGeometry(21, 1.2, 45), px - 2, 21.6, 0, { color: FROST });
    for (let z = -20; z <= 20; z += 4) lit.add(new THREE.BoxGeometry(1.6, 1.6, 1.6), px + 7.6, 23, z, { color: FROST }); // crenellations
    for (const sz of [-1, 1]) lit.add(new THREE.BoxGeometry(14, 10, 14), px - 1, 10, sz * 30, { color: WALL_SHADE }); // wings
    // Front: tall pointed windows and the great gate, all glowing ice.
    for (let z = -18; z <= 18; z += 6) {
        if (Math.abs(z) < 4) continue;
        glow.add(new THREE.BoxGeometry(0.3, 6, 2), px + 8.05, 13, z, { color: GLOW });
        glow.add(new THREE.ConeGeometry(1, 1.6, 4), px + 8.05, 16.8, z, { ry: Math.PI / 4, sz: 0.25, color: GLOW });
    }
    glow.add(new THREE.BoxGeometry(0.3, 10, 7), px + 8.05, 10, 0, { color: GLOW });
    lit.add(new THREE.BoxGeometry(1.4, 1.4, 10), px + 8.4, 15.6, 0, { color: FROST });
    // Icicle fringe under the hall eave.
    for (let z = -21; z <= 21; z += 1.5) lit.add(spike(0.25, 1.4 + ((z * 7) % 3 + 3) % 3 * 0.5), px + 8.3, 20.2, z, { rx: Math.PI, color: CRYSTAL });
    // Spires: great central spire, inner pair, corner towers, wing towers.
    tower(lit, glow, px - 3, 0, 5, 21, 26, 24);
    for (const sz of [-1, 1]) {
        tower(lit, glow, px - 1, sz * 10, 2.6, 21, 20, 14);
        tower(lit, glow, px + 6, sz * 21, 3, 5, 24, 12);
        tower(lit, glow, px - 9, sz * 21, 3, 5, 30, 14);
        tower(lit, glow, px + 3, sz * 34, 2.4, 15, 8, 9);
    }

    // --- The Glacier Seat (east flank), facing the court (-x) ---------------
    const tx = halfW + 46;
    const k = 1.7; // scale: reads as a landmark from the far wing
    [[17, 2.4], [13, 2.4], [9.5, 2.4]].forEach(([r, h], i) => {
        lit.add(new THREE.CylinderGeometry(r * k * 0.8, (r + 0.6) * k * 0.8, h, 6), tx, h / 2 + i * h, 0, { ry: Math.PI / 6, color: i % 2 ? FROST : GLACIER });
    });
    for (let s = 0; s < 3; s++) lit.add(new THREE.BoxGeometry(3, 2.4 * (s + 1), 12), tx - 24 + s * 3 + 1.5, 1.2 * (s + 1), 0, { color: FROST });
    const seatY = 7.2;
    lit.add(new THREE.BoxGeometry(9 * k, 4 * k, 13 * k), tx + 1 * k, seatY + 2 * k, 0, { color: GLACIER });        // seat
    lit.add(new THREE.BoxGeometry(9.2 * k, 0.5 * k, 13.2 * k), tx + 1 * k, seatY + 4.25 * k, 0, { color: FROST });
    lit.add(new THREE.BoxGeometry(4 * k, 26 * k, 15 * k), tx + 6 * k, seatY + 13 * k, 0, { color: ROOF });  // back
    lit.add(new THREE.BoxGeometry(4.4 * k, 1 * k, 15.6 * k), tx + 6 * k, seatY + 26 * k, 0, { color: FROST });
    for (const sz of [-1, 1]) {
        lit.add(new THREE.BoxGeometry(9 * k, 3 * k, 2.4 * k), tx + 1 * k, seatY + 5.5 * k, sz * 7.7 * k, { color: WALL_SHADE }); // arms
        lit.add(new THREE.SphereGeometry(1.6 * k, 8, 6), tx - 3 * k, seatY + 7.4 * k, sz * 7.7 * k, { color: FROST });
        // Side pylons flanking the seat.
        lit.add(hex(2.2 * k, 20 * k), tx + 3 * k, 2.4 + 10 * k, sz * 13 * k, { color: GLACIER });
        lit.add(spike(2.4 * k, 8 * k), tx + 3 * k, 2.4 + 24 * k, sz * 13 * k, { color: CRYSTAL });
        glow.add(new THREE.BoxGeometry(0.4, 16 * k, 0.8), tx + 3 * k - 2 * k, 2.4 + 10 * k, sz * 13 * k, { color: GLOW });
    }
    // Crystal fan crowning the back: spikes splaying out from one hub.
    for (let f = -4; f <= 4; f++) {
        const tilt = f * 0.2;
        const len = (18 - Math.abs(f) * 1.8) * k;
        const hubY = seatY + 26 * k;
        lit.add(spike(1.6 * k, len), tx + 6 * k, hubY + Math.cos(tilt) * len / 2, Math.sin(tilt) * len / 2, { rx: tilt, color: f % 2 ? CRYSTAL : FROST });
    }
    glow.add(new THREE.BoxGeometry(0.3, 20 * k, 1.2 * k), tx + 3.95 * k, seatY + 15 * k, 0, { color: GLOW });    // seam on the back
    glow.add(new THREE.OctahedronGeometry(2.2 * k, 0), tx + 1 * k, seatY + 9.5 * k, 0, { color: GLOW });        // frozen heart
    // Shard ring around the dais.
    for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.3;
        const h = 9 + (i % 3) * 4;
        lit.add(spike(1.4, h), tx + Math.cos(a) * 24, h / 2 - 0.5, Math.sin(a) * 24, { rx: Math.sin(a) * 0.25, rz: -Math.cos(a) * 0.25, color: i % 2 ? CRYSTAL : GLACIER });
    }

    // --- Ice gates behind each back line, lit in that team's colour ---------
    const teams = [[-1, config.floorRed ?? 0xff5555], [1, config.floorBlue ?? 0x5588ff]];
    for (const [sz, team] of teams) {
        const gz = sz * (halfL + 24);
        for (const sx of [-1, 1]) {
            lit.add(hex(2.4, 22), sx * 13, 11, gz, { color: WALL });
            lit.add(spike(2.8, 9), sx * 13, 26.5, gz, { color: ROOF });
            glow.add(new THREE.OctahedronGeometry(1.1, 0), sx * 13, 32, gz, { color: team });
        }
        lit.add(new THREE.BoxGeometry(28, 2.6, 3), 0, 20, gz, { color: FROST });
        lit.add(spike(2.4, 5), 0, 23.8, gz, { color: ROOF });
        glow.add(new THREE.OctahedronGeometry(2, 0), 0, 17, gz, { color: team });
        glow.add(new THREE.BoxGeometry(22, 0.4, 3.2), 0, 18.6, gz, { color: team });
    }

    // --- Crystal clusters scattered at the landmark feet --------------------
    const clusters = ctx.tier === 'low' ? 6 : 14;
    for (let i = 0; i < clusters; i++) {
        const sz = i % 2 ? 1 : -1;
        const west = i % 4 < 2;
        const x = west ? -(halfW + 22 + rng() * 10) : halfW + 18 + rng() * 6;
        const z = sz * (22 + rng() * 30);
        crystalCluster(lit, rng, x, z, 0.8 + rng() * 0.6);
    }

    // One draw call for all landmarks: shaded parts + unshaded glow parts.
    bakeSunShading(lit.parts);
    lit.parts.push(...glow.parts);
    glow.parts = [];
    const landmarks = lit.build(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    if (landmarks) { landmarks.name = 'ice-palace-landmarks'; ctx.add(landmarks); }

    // --- Court: marked ice patches (the only slippery ground) + frost -------
    const patches = (ctx.arena.hazardZones || []).filter(zone => zone.kind === 'ice');
    courtDecal(ctx, (g, w, h, ppm) => {
        const cx = x => (x + halfW) * ppm;
        const cy = z => (z + halfL) * ppm;
        // Frost drifting in from the side lines.
        for (let i = 0; i < 36; i++) {
            const r = (2 + rng() * 5) * ppm;
            const x = rng() < 0.5 ? rng() * 0.08 * w : w - rng() * 0.08 * w;
            const y = rng() * h;
            const frost = g.createRadialGradient(x, y, 0, x, y, r);
            frost.addColorStop(0, 'rgba(245,250,255,0.5)');
            frost.addColorStop(1, 'rgba(245,250,255,0)');
            g.fillStyle = frost;
            g.fillRect(x - r, y - r, r * 2, r * 2);
        }
        for (const zone of patches) {
            const x = cx(zone.x);
            const y = cy(zone.z);
            const r = zone.radius * ppm;
            g.save();
            g.beginPath();
            g.arc(x, y, r, 0, Math.PI * 2);
            g.clip();
            const sheen = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
            sheen.addColorStop(0, 'rgba(235,250,255,0.95)');
            sheen.addColorStop(0.6, 'rgba(170,225,250,0.85)');
            sheen.addColorStop(1, 'rgba(120,200,240,0.85)');
            g.fillStyle = sheen;
            g.fillRect(x - r, y - r, r * 2, r * 2);
            // Glossy streaks.
            g.strokeStyle = 'rgba(255,255,255,0.75)';
            g.lineWidth = Math.max(1, 0.18 * ppm);
            for (let k = -2; k <= 2; k++) {
                g.beginPath();
                g.moveTo(x - r + k * r * 0.35, y + r);
                g.lineTo(x + r + k * r * 0.35, y - r);
                g.stroke();
            }
            // Cracks.
            g.strokeStyle = 'rgba(40,110,170,0.55)';
            g.lineWidth = Math.max(1, 0.08 * ppm);
            for (let k = 0; k < 5; k++) {
                let a = rng() * Math.PI * 2;
                let px = x;
                let py = y;
                g.beginPath();
                g.moveTo(px, py);
                for (let s = 0; s < 4; s++) {
                    a += (rng() - 0.5) * 0.9;
                    px += Math.cos(a) * r * 0.28;
                    py += Math.sin(a) * r * 0.28;
                    g.lineTo(px, py);
                }
                g.stroke();
            }
            g.restore();
            // Bold dashed rim: white / cyan, readable from across the court.
            g.lineWidth = 0.45 * ppm;
            g.setLineDash([1.2 * ppm, 0.8 * ppm]);
            g.strokeStyle = 'rgba(255,255,255,0.95)';
            g.beginPath(); g.arc(x, y, r - 0.25 * ppm, 0, Math.PI * 2); g.stroke();
            g.lineDashOffset = 1.2 * ppm;
            g.setLineDash([0.8 * ppm, 1.2 * ppm]);
            g.strokeStyle = 'rgba(20,150,220,0.95)';
            g.beginPath(); g.arc(x, y, r - 0.25 * ppm, 0, Math.PI * 2); g.stroke();
            g.setLineDash([]);
            g.lineDashOffset = 0;
        }
    });
}
