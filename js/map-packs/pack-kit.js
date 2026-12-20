// pack-kit.js — tiny pure helpers for map packs (no imports: packs must load
// in node tests and through the server's map allowlist chain).

// Mirror a cover entry on both axes (x -> -x, z -> -z): fair for both teams
// and both wings. An axis at 0 is not duplicated. Same as arena.js mirrorXZ.
export function mirrorXZ(x, z, entry) {
    const out = [];
    for (const sx of x === 0 ? [1] : [-1, 1]) {
        for (const sz of z === 0 ? [1] : [-1, 1]) {
            out.push(Object.freeze({ ...entry, x: sx * x, z: sz * z }));
        }
    }
    return out;
}

// The other team's copy of a dynamic element: reflected across the midline
// (z -> -z), so its state at every t mirrors the original's.
export function mirrorZ(el) {
    const flip = p => (p ? { ...p, z: -p.z } : p);
    const out = { ...el };
    if (Number.isFinite(el.z)) out.z = -el.z;
    if (el.path) out.path = el.path.map(flip);
    if (el.dir) out.dir = flip(el.dir);
    if (el.push) out.push = flip(el.push);
    if (el.knockDir) out.knockDir = flip(el.knockDir);
    if (el.type === 'rotatingBarrier') out.spin = el.spin === -1 ? 1 : -1;
    return Object.freeze(out);
}

// [element, its mirror] — the usual way to place a team-fair dynamic.
export function pairZ(el) {
    return [Object.freeze({ ...el }), mirrorZ(el)];
}
