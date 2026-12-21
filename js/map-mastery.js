// map-mastery.js — per-map mastery tiers from completed matches. Local flair
// only (badges on the post-match screen and the Progress panel); it grants no
// currency, so it can trust local match counts.
export const MASTERY_TIERS = Object.freeze([
    Object.freeze({ id: 'bronze', name: 'Bronze', games: 3 }),
    Object.freeze({ id: 'silver', name: 'Silver', games: 10 }),
    Object.freeze({ id: 'gold', name: 'Gold', games: 25 }),
    Object.freeze({ id: 'diamond', name: 'Diamond', games: 50 })
]);

const MAP_ID = /^[a-z0-9_-]{1,40}$/i;

export function normalizeMapMastery(value) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    for (const [id, entry] of Object.entries(value)) {
        if (!MAP_ID.test(id)) continue;
        const games = Math.max(0, Math.floor(Number(entry?.games) || 0));
        const wins = Math.min(games, Math.max(0, Math.floor(Number(entry?.wins) || 0)));
        if (!games) continue;
        const key = id === 'minecraft' ? 'stonecut_quarry' : id; // renamed map (js/arena.js MAP_ID_ALIASES)
        const prev = out[key];
        out[key] = prev ? { games: prev.games + games, wins: prev.wins + wins } : { games, wins };
    }
    return out;
}

export function recordMapMastery(state, mapId, won) {
    const next = normalizeMapMastery(state);
    if (!MAP_ID.test(String(mapId || ''))) return next;
    const entry = next[mapId] || { games: 0, wins: 0 };
    next[mapId] = { games: entry.games + 1, wins: entry.wins + (won === true ? 1 : 0) };
    return next;
}

// { tier (or null), next (or null), games, wins } for one map.
export function masteryStatus(entry) {
    const games = Math.max(0, Math.floor(Number(entry?.games) || 0));
    const wins = Math.max(0, Math.floor(Number(entry?.wins) || 0));
    let tier = null;
    for (const item of MASTERY_TIERS) if (games >= item.games) tier = item;
    const next = MASTERY_TIERS.find(item => games < item.games) || null;
    return { tier, next, games, wins };
}
