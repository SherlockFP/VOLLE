// map-dynamics.js — declarative, network-deterministic dynamic map elements.
//
// Every element's state is a pure function of the match clock t (host clock in
// seconds, see Game.update): position, angle and hazard phase. Host and
// clients therefore agree without sending a single extra packet. Effects on
// bodies are applied by whoever simulates that body (the local player on
// every client, bots on the host); hazard DAMAGE is host-only
// (Game.updateMapHazards -> hazardDamage), the ball only where it is
// authoritative. Contract + field reference: docs/MAP_PACKS.md.
//
// Pure helpers are exported for tests and the pack validator; the runtime
// (createMapDynamics) receives THREE from the arena so this module has no
// imports and loads anywhere (node tests, server allowlist chain).

export const DYNAMIC_TYPES = Object.freeze([
    'jumpPad', 'speedPad', 'movingCover', 'movingPlatform',
    'rotatingBarrier', 'periodicHazard', 'windZone', 'ballBumper'
]);
// Matches the pad reach in js/player.js (dx^2 + dz^2 <= 8).
export const JUMP_PAD_RADIUS = Math.sqrt(8);
export const HAZARD_MIN_WARN = 1.5;
export const HAZARD_MAX_DAMAGE = 40;
const TAU = Math.PI * 2;
const BODY_HEIGHT = 1.8;

const num = (value, fallback) => (Number.isFinite(value) ? value : fallback);

// Seconds into the element's cycle, always in [0, period).
export function cycleTime(t, period, offset = 0) {
    const p = Math.max(1e-3, num(period, 1));
    const x = (num(t, 0) + num(offset, 0)) % p;
    return x < 0 ? x + p : x;
}

// Ping-pong along a polyline with eased turnarounds: start -> end -> start
// once per period. Points are {x, z}; one point = static.
export function pathPosition(path, period, t, offset = 0, out = { x: 0, z: 0 }) {
    const points = Array.isArray(path) ? path : [];
    if (points.length < 2) {
        out.x = num(points[0]?.x, 0);
        out.z = num(points[0]?.z, 0);
        return out;
    }
    const u = cycleTime(t, period, offset) / Math.max(1e-3, period);
    const s = (1 - Math.cos(TAU * u)) / 2; // 0 -> 1 -> 0, zero speed at the ends
    let total = 0;
    for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    let left = s * total;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (left <= len || i === points.length - 1) {
            const k = len > 0 ? Math.min(1, left / len) : 0;
            out.x = a.x + (b.x - a.x) * k;
            out.z = a.z + (b.z - a.z) * k;
            return out;
        }
        left -= len;
    }
    return out;
}

// Arm angle (radians, in the xz plane measured from +x toward +z).
export function barrierAngle(el, t) {
    return (el.spin === -1 ? -1 : 1) * TAU * cycleTime(t, el.period, el.offset) / Math.max(1e-3, el.period);
}

// Collision circle centres along a rotating bar that runs through its pivot
// (length = half-length per side). Touching circles: nothing slips through.
export function barrierPoints(el, t) {
    const a = barrierAngle(el, t);
    const r = num(el.radius, 0.6);
    const half = num(el.length, 6);
    const count = Math.max(2, Math.ceil((half * 2) / (r * 2)) + 1);
    const points = [];
    for (let i = 0; i < count; i++) {
        const d = -half + (half * 2 * i) / (count - 1);
        points.push({ x: el.x + Math.cos(a) * d, z: el.z + Math.sin(a) * d });
    }
    return points;
}

// 'idle' | 'warn' | 'active'. The window opens `start` seconds into each
// cycle and lasts `duration`; the telegraph runs for `warn` seconds before.
export function hazardPhase(el, t) {
    const period = Math.max(1e-3, num(el.period, 8));
    const c = cycleTime(t, period, el.offset);
    const start = num(el.start, 0);
    const duration = num(el.duration, 1);
    const warn = num(el.warn, 2);
    const since = ((c - start) % period + period) % period; // seconds since window opened
    if (since < duration) return 'active';
    if (since >= period - warn) return 'warn';
    return 'idle';
}

// Which activation the clock is in (damage lands once per activation).
export function hazardCycle(el, t) {
    const period = Math.max(1e-3, num(el.period, 8));
    return Math.floor((num(t, 0) + num(el.offset, 0) - num(el.start, 0)) / period);
}

// Launch velocity a pad gives: vertical impulse (+ optional planar shove).
export function padLaunch(el) {
    return {
        vy: num(el.impulse, 14),
        vx: num(el.push?.x, 0),
        vz: num(el.push?.z, 0)
    };
}

export function speedPadVelocity(el) {
    const dx = num(el.dir?.x, 0);
    const dz = num(el.dir?.z, 1);
    const len = Math.hypot(dx, dz) || 1;
    const boost = num(el.boost, 14);
    return { vx: (dx / len) * boost, vz: (dz / len) * boost };
}

export function insideRect(el, x, z, pad = 0) {
    return Math.abs(x - el.x) <= num(el.halfWidth, 1) + pad && Math.abs(z - el.z) <= num(el.halfDepth, 1) + pad;
}

// --- Bot pad planning + hazard audio cues (pure, host/client agnostic) -----------

// Where a bot launched straight up off a jump pad at (px, pz) with `impulse`
// m/s (gravity 20) can land: the nearest top whose height it clears with
// 0.4 m to spare and whose edge sits within `reach` of the pad centre.
// tops: [{x, z, y, halfWidth, halfDepth}]. Returns {top, x, z} (landing point
// inset `inset` from the edge nearest the pad) or null.
export function jumpPadLanding(px, pz, impulse, tops, { reach = 7, inset = 0.7, minRise = 1 } = {}) {
    const peak = (num(impulse, 14) ** 2) / 40;
    let best = null;
    let bestEdge = reach;
    for (const top of tops || []) {
        if (!(top.y >= minRise && top.y <= peak - 0.4)) continue;
        const ix = Math.min(inset, top.halfWidth);
        const iz = Math.min(inset, top.halfDepth);
        const x = Math.max(top.x - top.halfWidth + ix, Math.min(top.x + top.halfWidth - ix, px));
        const z = Math.max(top.z - top.halfDepth + iz, Math.min(top.z + top.halfDepth - iz, pz));
        const edge = Math.hypot(x - px, z - pz);
        if (edge > bestEdge) continue;
        bestEdge = edge;
        best = { top, x, z };
    }
    return best;
}

// Where to step on a speed pad on the way from (fx, fz) to (tx, tz), or null
// when the pad does not pay: the goal must be far (> 10 m), lie ahead of the
// pad along its push (cos > 0.7), and the entry may cost at most 4 m extra.
export function speedPadEntry(el, fx, fz, tx, tz) {
    const gx = tx - fx;
    const gz = tz - fz;
    const goal = Math.hypot(gx, gz);
    if (goal < 10) return null;
    const v = speedPadVelocity(el);
    const len = Math.hypot(v.vx, v.vz) || 1;
    const dx = v.vx / len;
    const dz = v.vz / len;
    if ((dx * gx + dz * gz) / goal < 0.7) return null;
    if ((tx - el.x) * dx + (tz - el.z) * dz < 0) return null;
    // Nearest point of the pad, 0.4 m inside its edge.
    const hw = Math.max(0, num(el.halfWidth, 1) - 0.4);
    const hd = Math.max(0, num(el.halfDepth, 1) - 0.4);
    const x = Math.max(el.x - hw, Math.min(el.x + hw, fx));
    const z = Math.max(el.z - hd, Math.min(el.z + hd, fz));
    const toEntry = Math.hypot(x - fx, z - fz);
    if (toEntry > 10 || toEntry + Math.hypot(tx - x, tz - z) > goal + 4) return null;
    return { x, z };
}

// True when the straight line a -> b passes within `pad` of the element's rect.
export function segmentTouchesRect(el, ax, az, bx, bz, pad = 0) {
    const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
    for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        if (insideRect(el, ax + (bx - ax) * k, az + (bz - az) * k, pad)) return true;
    }
    return false;
}

// The `max` cues nearest (x, z) within `range` m (computeStereoPan fades to
// silence at 60), nearest first, each placed at the point of its hazard
// closest to (x, z), so long strips sound beside you, not from their centre.
// Cues are the hazard phase changes MapDynamics.update collected ({kind, el}).
export function nearestCues(cues, x, z, max = 2, range = 60) {
    const out = [];
    for (const { kind, el } of cues || []) {
        const hw = num(el.halfWidth, 1);
        const hd = num(el.halfDepth, 1);
        const px = Math.max(el.x - hw, Math.min(el.x + hw, x));
        const pz = Math.max(el.z - hd, Math.min(el.z + hd, z));
        const d = Math.hypot(px - x, pz - z);
        if (d <= range) out.push({ kind, x: px, z: pz, d });
    }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, max).map(({ kind, x: cx, z: cz }) => ({ kind, x: cx, z: cz }));
}

// Planar footprints of an element at time t: {x, z, hw, hd, solid}. Used by
// the validator (bounds, symmetry, spawn clearance) and by bot avoidance.
export function elementFootprints(el, t = 0) {
    switch (el.type) {
        case 'movingCover':
        case 'movingPlatform': {
            const p = pathPosition(el.path, el.period, t, el.offset);
            return [{ x: p.x, z: p.z, hw: el.halfWidth, hd: el.halfDepth, solid: true }];
        }
        case 'rotatingBarrier':
            return barrierPoints(el, t).map(p => ({ x: p.x, z: p.z, hw: num(el.radius, 0.6), hd: num(el.radius, 0.6), solid: true }));
        case 'jumpPad':
            return [{ x: el.x, z: el.z, hw: JUMP_PAD_RADIUS, hd: JUMP_PAD_RADIUS, solid: false }];
        case 'ballBumper':
            return [{ x: el.x, z: el.z, hw: num(el.radius, 1.2), hd: num(el.radius, 1.2), solid: true }];
        default:
            return [{ x: el.x, z: el.z, hw: num(el.halfWidth, 1), hd: num(el.halfDepth, 1), solid: false }];
    }
}

// Time samples that cover an element's motion (validator + tests).
export function sampleTimes(el, count = 8) {
    const period = num(el.period, 0);
    if (!(period > 0)) return [0];
    return Array.from({ length: count }, (_, i) => (period * i) / count);
}

// --- runtime ------------------------------------------------------------------

function feetOf(body) {
    if (typeof body?.getFeetY === 'function') return body.getFeetY();
    const y = num(body?.position?.y, 0);
    return Number.isFinite(body?.height) ? y - body.height : y;
}

function rectOverlap(px, pz, radius, minX, maxX, minZ, maxZ) {
    const cx = Math.max(minX, Math.min(px, maxX));
    const cz = Math.max(minZ, Math.min(pz, maxZ));
    return (px - cx) ** 2 + (pz - cz) ** 2 < radius * radius;
}

// Shortest planar move that takes a circle out of an AABB (expanded by radius).
function pushOutOfBox(pos, radius, c) {
    const left = pos.x - (c.minX - radius);
    const right = (c.maxX + radius) - pos.x;
    const back = pos.z - (c.minZ - radius);
    const front = (c.maxZ + radius) - pos.z;
    const m = Math.min(left, right, back, front);
    if (m === left) { pos.x -= left; return { nx: -1, nz: 0 }; }
    if (m === right) { pos.x += right; return { nx: 1, nz: 0 }; }
    if (m === back) { pos.z -= back; return { nx: 0, nz: -1 }; }
    pos.z += front;
    return { nx: 0, nz: 1 };
}

function pushOutOfCircle(pos, radius, cx, cz, r) {
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const d = Math.hypot(dx, dz);
    const min = radius + r;
    if (d >= min) return null;
    const nx = d > 1e-4 ? dx / d : 1;
    const nz = d > 1e-4 ? dz / d : 0;
    pos.x = cx + nx * min;
    pos.z = cz + nz * min;
    return { nx, nz };
}

function chevronTexture(THREE, color) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext?.('2d');
    if (!g) return null;
    g.fillStyle = 'rgba(0,0,0,0)';
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = `#${color.toString(16).padStart(6, '0')}`;
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(10, 46); g.lineTo(32, 20); g.lineTo(54, 46);
    g.stroke();
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.userData.arenaOwned = true; // disposed by Arena.clearMap
    return texture;
}

export class MapDynamics {
    constructor(arena, elements, THREE) {
        this.arena = arena;
        this.THREE = THREE;
        this.items = [];
        this.time = 0;
        this._bodyPush = new WeakMap();
        this._hazardHits = new WeakMap();
        this.cues = [];
        for (const el of elements || []) {
            if (DYNAMIC_TYPES.includes(el?.type)) this.items.push(this._build(el));
        }
        this._apply(0, 0, null);
    }

    _mesh(geometry, material, x, y, z) {
        const mesh = new this.THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.userData.mapDynamic = true;
        mesh.userData.noBatch = true; // animated every frame: static batching would freeze a copy and orphan this one
        this.arena.add(mesh);
        return mesh;
    }

    _build(el) {
        const THREE = this.THREE;
        const arena = this.arena;
        const item = { el, mesh: null, solids: [], platform: null, last: null, flash: 0 };
        const color = num(el.color, 0xffb347);
        switch (el.type) {
            case 'movingCover':
            case 'movingPlatform': {
                const bottom = num(el.bottom, 0);
                const height = num(el.height, el.type === 'movingPlatform' ? 1.2 : 2.6);
                const p = pathPosition(el.path, el.period, 0, el.offset);
                item.mesh = this._mesh(
                    new THREE.BoxGeometry(el.halfWidth * 2, height - bottom, el.halfDepth * 2),
                    new THREE.MeshLambertMaterial({ color: num(el.color, 0x8a96a8), emissive: num(el.emissive, 0x1a1208) }),
                    p.x, (bottom + height) / 2, p.z
                );
                item.mesh.castShadow = true;
                const platforms = arena.platforms.length;
                arena._addSolidBox(item.mesh, p.x, p.z, el.halfWidth, el.halfDepth, height,
                    el.type === 'movingPlatform' ? 'always' : true, bottom);
                item.solids.push(arena.collidables[arena.collidables.length - 1]);
                if (arena.platforms.length > platforms) item.platform = arena.platforms[arena.platforms.length - 1];
                item.height = height;
                item.bottom = bottom;
                item.last = { x: p.x, z: p.z };
                break;
            }
            case 'rotatingBarrier': {
                const height = num(el.height, 1.6);
                const r = num(el.radius, 0.6);
                item.mesh = this._mesh(
                    new THREE.BoxGeometry(num(el.length, 6) * 2, height, r * 2),
                    new THREE.MeshLambertMaterial({ color: num(el.color, 0xd04a2a), emissive: 0x220800 }),
                    el.x, height / 2, el.z
                );
                for (const point of barrierPoints(el, 0)) {
                    arena._addSolidColumn(item.mesh, point.x, point.z, r, height, false);
                    item.solids.push(arena.collidables[arena.collidables.length - 1]);
                }
                item.height = height;
                item.bottom = 0;
                break;
            }
            case 'ballBumper': {
                const height = num(el.height, 2.4);
                const r = num(el.radius, 1.2);
                item.mesh = this._mesh(
                    new THREE.CylinderGeometry(r, r * 1.08, height, 18),
                    new THREE.MeshBasicMaterial({ color: num(el.color, 0x46e0ff) }),
                    el.x, height / 2, el.z
                );
                arena._addSolidColumn(item.mesh, el.x, el.z, r, height, false);
                item.solids.push(arena.collidables[arena.collidables.length - 1]);
                item.baseColor = new THREE.Color(num(el.color, 0x46e0ff));
                item.height = height;
                break;
            }
            case 'jumpPad': {
                item.mesh = this._mesh(
                    new THREE.CylinderGeometry(JUMP_PAD_RADIUS * 0.92, JUMP_PAD_RADIUS, 0.22, 20),
                    new THREE.MeshBasicMaterial({ color: num(el.color, 0x6dff8a) }),
                    el.x, 0.11, el.z
                );
                item.mesh.userData.passThrough = true;
                item.baseColor = new THREE.Color(num(el.color, 0x6dff8a));
                item.pad = { position: new THREE.Vector3(el.x, 0, el.z), impulse: padLaunch(el).vy };
                (arena.jumpPads ||= []).push(item.pad);
                break;
            }
            case 'speedPad':
            case 'windZone':
            case 'periodicHazard': {
                const isHazard = el.type === 'periodicHazard';
                const height = isHazard ? num(el.height, 2.5) : 0.06;
                const texture = isHazard ? null : chevronTexture(THREE, el.type === 'windZone' ? 0xcfe8ff : color);
                const material = new THREE.MeshBasicMaterial({
                    color: isHazard ? 0x401010 : (el.type === 'windZone' ? 0x9cc8ff : color),
                    map: texture,
                    transparent: true,
                    opacity: el.type === 'windZone' ? 0.28 : 0.7,
                    depthWrite: false
                });
                item.mesh = this._mesh(new THREE.BoxGeometry(el.halfWidth * 2, height, el.halfDepth * 2), material,
                    el.x, height / 2 + 0.02, el.z);
                // Soft volumes: pads, wind and hazard light never collide.
                item.mesh.userData.passThrough = true;
                if (texture) {
                    const dir = el.type === 'windZone' ? el.push : el.dir;
                    // Chevrons point along the push (texture +v = local -z).
                    item.mesh.rotation.y = Math.atan2(-num(dir?.x, 0), -num(dir?.z, 1));
                    const along = Math.abs(Math.cos(item.mesh.rotation.y)) > 0.5;
                    texture.repeat.set(Math.max(1, Math.round((along ? el.halfWidth : el.halfDepth) / 1.5)),
                        Math.max(1, Math.round((along ? el.halfDepth : el.halfWidth) / 1.5)));
                    item.texture = texture;
                }
                item.height = height;
                break;
            }
        }
        return item;
    }

    // Visual + collider state at time t; returns nothing. Bodies/ball optional.
    _apply(t, dt, ctx) {
        const bodies = ctx?.bodies || [];
        const ball = ctx?.ball || null;
        this.cues.length = 0;
        for (const item of this.items) {
            const el = item.el;
            switch (el.type) {
                case 'movingCover':
                case 'movingPlatform': {
                    const p = pathPosition(el.path, el.period, t, el.offset);
                    const dx = p.x - item.last.x;
                    const dz = p.z - item.last.z;
                    item.last.x = p.x;
                    item.last.z = p.z;
                    const c = item.solids[0];
                    const prev = { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ };
                    c.minX = p.x - el.halfWidth; c.maxX = p.x + el.halfWidth;
                    c.minZ = p.z - el.halfDepth; c.maxZ = p.z + el.halfDepth;
                    c.pos.x = p.x; c.pos.z = p.z;
                    if (item.platform) { item.platform.x = p.x; item.platform.z = p.z; }
                    item.mesh.position.x = p.x;
                    item.mesh.position.z = p.z;
                    for (const body of bodies) this._moverBody(body, item, c, prev, dx, dz);
                    if (ball && dt > 0) this._moverBall(ball, item, c, dx / dt, dz / dt);
                    break;
                }
                case 'rotatingBarrier': {
                    const a = barrierAngle(el, t);
                    item.mesh.rotation.y = -a;
                    const points = barrierPoints(el, t);
                    const r = num(el.radius, 0.6);
                    for (let i = 0; i < item.solids.length; i++) {
                        item.solids[i].pos.x = points[i].x;
                        item.solids[i].pos.z = points[i].z;
                    }
                    for (const body of bodies) {
                        const feet = feetOf(body);
                        if (feet >= item.height || feet + BODY_HEIGHT <= 0) continue;
                        for (const point of points) pushOutOfCircle(body.position, num(body.radius, 0.5), point.x, point.z, r);
                    }
                    if (ball && ball.position.y - num(ball.radius, 0.47) < item.height) {
                        const omega = (el.spin === -1 ? -1 : 1) * TAU / Math.max(1e-3, el.period);
                        for (const point of points) {
                            const n = pushOutOfCircle(ball.position, num(ball.radius, 0.47), point.x, point.z, r);
                            if (!n) continue;
                            // Sweep velocity of the arm at this point (omega x r).
                            const sx = -omega * (point.z - el.z);
                            const sz = omega * (point.x - el.x);
                            const rel = (ball.velocity.x - sx) * n.nx + (ball.velocity.z - sz) * n.nz;
                            if (rel < 0) {
                                ball.velocity.x -= 1.8 * rel * n.nx;
                                ball.velocity.z -= 1.8 * rel * n.nz;
                            }
                            break;
                        }
                    }
                    break;
                }
                case 'jumpPad': {
                    const pulse = 0.75 + 0.25 * Math.sin(t * 5);
                    item.mesh.material.color.copy(item.baseColor).multiplyScalar(pulse);
                    break;
                }
                case 'ballBumper': {
                    item.flash = Math.max(0, item.flash - dt * 3);
                    item.mesh.material.color.copy(item.baseColor).lerp(WHITE(this.THREE), item.flash);
                    item.cooldown = Math.max(0, (item.cooldown || 0) - dt);
                    if (ball && item.cooldown === 0 && ball.position.y - num(ball.radius, 0.47) < item.height) {
                        const r = num(el.radius, 1.2) + num(ball.radius, 0.47) + 0.6;
                        const dx = ball.position.x - el.x;
                        const dz = ball.position.z - el.z;
                        const d = Math.hypot(dx, dz);
                        const out = d > 1e-4 ? (ball.velocity.x * dx + ball.velocity.z * dz) / d : 0;
                        if (d < r && out > 2) {
                            const boost = Math.min(1.6, num(el.boost, 1.3));
                            ball.velocity.x *= boost;
                            ball.velocity.z *= boost;
                            if (Number.isFinite(ball.currentSpeed)) ball.currentSpeed = Math.min(ball.currentSpeed * boost, ball.currentSpeed + 8);
                            item.cooldown = 0.3;
                            item.flash = 1;
                        }
                    }
                    break;
                }
                case 'speedPad': {
                    if (item.texture) item.texture.offset.y = (t * 1.5) % 1;
                    const v = speedPadVelocity(el);
                    for (const body of bodies) {
                        if (feetOf(body) > 0.6 || !insideRect(el, body.position.x, body.position.z)) continue;
                        this._push(body, v.vx, v.vz, num(el.duration, 0.8));
                    }
                    break;
                }
                case 'windZone': {
                    if (item.texture) item.texture.offset.y = (t * 0.8) % 1;
                    const px = num(el.push?.x, 0);
                    const pz = num(el.push?.z, 0);
                    for (const body of bodies) {
                        if (!insideRect(el, body.position.x, body.position.z)) continue;
                        body.position.x += px * dt;
                        body.position.z += pz * dt;
                    }
                    if (ball && el.ball !== false && insideRect(el, ball.position.x, ball.position.z)) {
                        ball.velocity.x += px * dt * 1.5;
                        ball.velocity.z += pz * dt * 1.5;
                    }
                    break;
                }
                case 'periodicHazard': {
                    const phase = hazardPhase(el, t);
                    // Audio cue on entering warn / active (phase = f(host clock), no packet).
                    if (item.phase && item.phase !== phase && phase !== 'idle') this.cues.push({ kind: phase, el });
                    item.phase = phase;
                    const m = item.mesh;
                    if (phase === 'active') {
                        m.scale.y = 1;
                        m.material.color.setHex(num(el.color, 0xff3a1a));
                        m.material.opacity = 0.62;
                    } else {
                        m.scale.y = 0.06;
                        const blink = phase === 'warn' ? 0.5 + 0.5 * Math.sin(t * 18) : 0;
                        m.material.color.setHex(phase === 'warn' ? 0xffb020 : 0x5a2418);
                        m.material.opacity = phase === 'warn' ? 0.35 + 0.5 * blink : 0.4;
                    }
                    m.position.y = (item.height * m.scale.y) / 2 + 0.02;
                    for (const body of bodies) {
                        const inside = insideRect(el, body.position.x, body.position.z, num(body.radius, 0.5));
                        if (phase === 'active' && inside && feetOf(body) < item.height) {
                            const key = hazardCycle(el, t);
                            const state = this._bodyPush.get(body);
                            if (state?.hazard !== `${el.x},${el.z},${key}`) this._knockback(body, el, `${el.x},${el.z},${key}`);
                        } else if (phase !== 'idle' && !Number.isFinite(body.height)) {
                            this._avoid(body, el, dt);
                        }
                    }
                    break;
                }
            }
        }
        for (const body of bodies) this._stepPush(body, dt);
    }

    _moverBody(body, item, c, prev, dx, dz) {
        const pos = body.position;
        const radius = num(body.radius, 0.5);
        const feet = feetOf(body);
        // Riding the top: carried along with the platform.
        if (Math.abs(feet - c.maxY) < 0.35 && rectOverlap(pos.x, pos.z, 0.01, prev.minX, prev.maxX, prev.minZ, prev.maxZ)) {
            pos.x += dx;
            pos.z += dz;
            return;
        }
        if (feet >= c.maxY - 0.05 || feet + BODY_HEIGHT <= c.minY) return;
        if (rectOverlap(pos.x, pos.z, radius, c.minX, c.maxX, c.minZ, c.maxZ)) pushOutOfBox(pos, radius, c);
    }

    _moverBall(ball, item, c, vx, vz) {
        const pos = ball.position;
        const radius = num(ball.radius, 0.47);
        if (pos.y - radius >= c.maxY || pos.y + radius <= c.minY) return;
        if (!rectOverlap(pos.x, pos.z, radius, c.minX, c.maxX, c.minZ, c.maxZ)) return;
        const n = pushOutOfBox(pos, radius, c);
        const rel = (ball.velocity.x - vx) * n.nx + (ball.velocity.z - vz) * n.nz;
        if (rel < 0) {
            ball.velocity.x -= 1.8 * rel * n.nx;
            ball.velocity.z -= 1.8 * rel * n.nz;
        }
    }

    _push(body, vx, vz, time, hazard = null) {
        const state = this._bodyPush.get(body) || {};
        state.vx = vx;
        state.vz = vz;
        state.time = time;
        if (hazard) state.hazard = hazard;
        this._bodyPush.set(body, state);
    }

    _knockback(body, el, key) {
        let nx = body.position.x - el.x;
        let nz = body.position.z - el.z;
        if (Number.isFinite(el.knockDir?.x) || Number.isFinite(el.knockDir?.z)) {
            nx = num(el.knockDir.x, 0);
            nz = num(el.knockDir.z, 0);
        }
        const len = Math.hypot(nx, nz) || 1;
        const force = num(el.knockback, 14);
        this._push(body, (nx / len) * force, (nz / len) * force, 0.35, key);
        if (Number.isFinite(body.verticalVel)) {
            body.verticalVel = Math.max(body.verticalVel, 6);
            body.onGround = false;
        }
    }

    // Bots step out of a telegraphed / active hazard along the shortest side.
    _avoid(body, el, dt) {
        const pad = num(body.radius, 0.5) + 1;
        if (!insideRect(el, body.position.x, body.position.z, pad)) return;
        const speed = num(body.moveSpeed, 8) * 1.2 * dt;
        const ox = el.halfWidth + pad - Math.abs(body.position.x - el.x);
        const oz = el.halfDepth + pad - Math.abs(body.position.z - el.z);
        if (ox < oz) body.position.x += Math.sign(body.position.x - el.x || 1) * Math.min(ox, speed);
        else body.position.z += Math.sign(body.position.z - el.z || 1) * Math.min(oz, speed);
    }

    _stepPush(body, dt) {
        const state = this._bodyPush.get(body);
        if (!state || !(state.time > 0)) return;
        const step = Math.min(dt, state.time);
        body.position.x += state.vx * step;
        body.position.z += state.vz * step;
        state.time -= step;
        const b = this.arena.bounds;
        if (b) {
            body.position.x = Math.max(b.minX + 1, Math.min(b.maxX - 1, body.position.x));
            body.position.z = Math.max(b.minZ + 1, Math.min(b.maxZ - 1, body.position.z));
        }
    }

    // t: authoritative match clock (seconds). ctx.bodies: bodies THIS peer
    // simulates; ctx.ball: the ball when this peer is authoritative.
    update(t, dt, ctx = null) {
        this.time = t;
        this._apply(t, Math.min(Math.max(num(dt, 0), 0), 0.05), ctx);
    }

    // Host-only: damage for a body standing in an active hazard, once per
    // activation per body (0 otherwise). lag: seconds this pose is behind the clock.
    hazardDamage(body, lag = 0) {
        const time = this.time - lag;
        let damage = 0;
        for (const item of this.items) {
            const el = item.el;
            if (el.type !== 'periodicHazard' || hazardPhase(el, time) !== 'active') continue;
            if (feetOf(body) >= item.height) continue;
            if (!insideRect(el, body.position.x, body.position.z, num(body.radius, 0.5))) continue;
            const key = `${el.x},${el.z},${hazardCycle(el, time)}`;
            const hits = this._hazardHits.get(body) || new Set();
            if (hits.has(key)) continue;
            if (hits.size > 32) hits.clear();
            hits.add(key);
            this._hazardHits.set(body, hits);
            damage += Math.min(HAZARD_MAX_DAMAGE, num(el.damage, 20));
        }
        return damage;
    }

    // Host bot planning data, built once per map: jump pads with their landing
    // (any standable top the player could land on, moving platforms excluded),
    // speed pads, hazards.
    botPadPlan() {
        if (this._botPlan) return this._botPlan;
        const moving = new Set(this.items.map(item => item.platform));
        const tops = (this.arena.platforms || []).filter(p => !moving.has(p) && Number.isFinite(p.halfWidth));
        const jumps = [];
        for (const item of this.items) {
            if (item.el.type !== 'jumpPad') continue;
            const landing = jumpPadLanding(item.el.x, item.el.z, item.pad.impulse, tops);
            if (landing) jumps.push({ x: item.el.x, z: item.el.z, landing });
        }
        const of = type => this.items.filter(item => item.el.type === type).map(item => item.el);
        return (this._botPlan = { jumps, speeds: of('speedPad'), hazards: of('periodicHazard') });
    }

    dispose() {
        const pads = this.arena.jumpPads;
        if (Array.isArray(pads)) {
            for (const item of this.items) {
                const i = item.pad ? pads.indexOf(item.pad) : -1;
                if (i !== -1) pads.splice(i, 1);
            }
        }
        this.items = [];
    }
}

let white = null;
function WHITE(THREE) {
    return (white ||= new THREE.Color(0xffffff));
}

export function createMapDynamics(arena, elements, THREE) {
    return elements?.length ? new MapDynamics(arena, elements, THREE) : null;
}
