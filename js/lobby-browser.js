const text = value => String(value || '').trim();
const count = (value, fallback) => Math.max(0, Number.isFinite(Number(value)) ? Number(value) : fallback);
const sportId = lobby => text(lobby?.sportId).toLowerCase() || 'dodgeball';
export const LOBBY_STALE_MS = 90000;

// Room codes: a PeerJS id is the room's real address, so rooms use a short id
// people can read out and type on a phone. The prefix keeps us apart from other
// games on the shared broker and is never shown. No 0/O, 1/I/L lookalikes.
const ROOM_PREFIX = 'volle-';
const ROOM_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const ROOM_CODE = /^[A-Z0-9]{6}$/i;

export function createRoomId() {
    const bytes = globalThis.crypto.getRandomValues(new Uint32Array(6));
    return ROOM_PREFIX + Array.from(bytes, n => ROOM_ALPHABET[n % ROOM_ALPHABET.length]).join('');
}

// Room id -> what players see. Ids without our prefix pass through unchanged.
export function displayRoomCode(roomId) {
    const id = text(roomId);
    return id.startsWith(ROOM_PREFIX) ? id.slice(ROOM_PREFIX.length) : id;
}

// Typed code, pasted invite link or full id -> room id ('' when empty).
export function parseRoomCode(value) {
    let code = text(value);
    const link = /[?&]join=([^&#\s]+)/.exec(code);
    if (link) {
        try { code = decodeURIComponent(link[1]).trim(); } catch { return ''; }
    }
    const short = (code.toLowerCase().startsWith(ROOM_PREFIX) ? code.slice(ROOM_PREFIX.length) : code).replace(/[\s-]/g, '');
    return ROOM_CODE.test(short) ? ROOM_PREFIX + short.toUpperCase() : code;
}

export function inviteUrl(roomId, base = globalThis.location?.href) {
    const url = new URL(base);
    url.search = '';
    url.hash = '';
    url.searchParams.set('join', displayRoomCode(roomId));
    return url.href;
}

export function isLobbyFresh(lobby, now = Date.now(), maxAgeMs = LOBBY_STALE_MS) {
    const seen = Number(lobby?.lastSeen ?? lobby?.updatedAt);
    const current = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    return !Number.isFinite(seen) || current - seen <= maxAgeMs;
}

export function filterLobbies(lobbies, filters = {}) {
    const mode = text(filters.mode || 'all');
    const map = text(filters.map).toLowerCase();
    const queue = text(filters.queue || 'all');
    const sport = text(filters.sportId || 'all').toLowerCase();
    const openOnly = filters.openOnly !== false;
    const minOpenSlots = Math.max(1, Math.floor(Number(filters.minOpenSlots) || 1));
    return (Array.isArray(lobbies) ? lobbies : []).filter(lobby => {
        if (lobby?.locked === true && filters.includeLocked !== true) return false;
        if ((filters.maxAgeMs != null || filters.now != null)
            && !isLobbyFresh(lobby, filters.now, Number(filters.maxAgeMs ?? LOBBY_STALE_MS))) return false;
        const players = count(lobby?.players, 1);
        const maxPlayers = Math.max(2, count(lobby?.maxPlayers, 8));
        if (openOnly && maxPlayers - players < minOpenSlots) return false;
        if (sport !== 'all' && sportId(lobby) !== sport) return false;
        if (mode !== 'all' && text(lobby?.mode) !== mode) return false;
        if (map && !text(lobby?.map).toLowerCase().includes(map)) return false;
        if (queue === 'ranked' && lobby?.ranked !== true) return false;
        if (queue === 'casual' && lobby?.ranked === true) return false;
        return true;
    });
}

// ponytail: shared player/maxPlayers bounding so the card UI and the "open slots"
// filter above never disagree on what counts as full (P2P_HOST_FIXES #4).
export function lobbyCapacity(lobby) {
    return {
        players: count(lobby?.players, 1),
        maxPlayers: Math.max(2, count(lobby?.maxPlayers, 8))
    };
}

export function lobbyOpenSlots(lobby) {
    const { players, maxPlayers } = lobbyCapacity(lobby);
    return Math.max(0, maxPlayers - players);
}

const AGE_EN = { now: () => 'just now', seconds: n => `${n}s ago`, minutes: n => `${n}m ago` };

// Formats a lobby's last-seen timestamp as a short relative age for the browser list.
// label(key, n) supplies the localized text; keys: now, seconds, minutes.
export function formatLobbyAge(timestamp, now = Date.now(), label = (key, n) => AGE_EN[key](n)) {
    const seen = count(timestamp, now);
    const seconds = Math.max(0, Math.floor((now - seen) / 1000));
    if (seconds < 5) return label('now', 0);
    if (seconds < 60) return label('seconds', seconds);
    return label('minutes', Math.floor(seconds / 60));
}

export function pickQuickLobby(lobbies, filters = {}) {
    return [...filterLobbies(lobbies, { ...filters, openOnly: true })]
        .sort((a, b) => count(b.players, 1) - count(a.players, 1)
            || count(b.updatedAt, 0) - count(a.updatedAt, 0))[0] || null;
}
