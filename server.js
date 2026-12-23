// server.js — ponytail: zero-dep static file server for local play.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { CATALOG, ProfileStore } = require('./server/profile-store');
const { AccountStore } = require('./server/account-store');
const { SocialStore } = require('./server/social-store');
const { PresenceStore } = require('./server/presence-store');
const { PartyStore } = require('./server/party-store');
const { verifyMatchReceipt } = require('./server/match-receipt');
const { CreatorMapStore } = require('./server/creator-map-store');
const { RequestLimiter } = require('./server/request-limiter');
const { buildRtcConfigWithProviders } = require('./server/rtc-config');
const { LobbyGuestSessions, isGuestToken } = require('./server/lobby-guest');
const { LobbyRelay, CODE_PATTERN } = require('./server/lobby-relay');
const { acceptUpgrade } = require('./server/ws');
const { GEM_PRICES, PaymentLedger, publicPackCatalog, verifyPaymentEvent } = require('./server/payment-ledger');
const { createCheckoutSession, paymentEventFromStripe, readRawBody, stripeConfig, verifyStripeSignature } = require('./server/stripe');
const { TelemetryStore } = require('./server/telemetry');
const { ProductAnalyticsStore } = require('./server/product-analytics');
const { MatchAuthority } = require('./server/match-authority');
const { resolvePublicPath, resolveEntryHtml, cacheControlFor, etagFor } = require('./server/static-policy');
const { CompressionCache } = require('./server/compress');
const { clientAddress } = require('./server/client-address');
const { saveLobbyHandoff, takeLobbyHandoff } = require('./server/lobby-handoff');
const staticCompression = new CompressionCache();
const { createLiveMarket, findLiveOffer } = require('./server/live-market');
const {
    normalizeEquippedCosmetics,
    signCosmeticEntitlement,
    verifyCosmeticEntitlement
} = require('./server/cosmetic-entitlement');

const PORT = process.env.PORT || 8000;
const ROOT = __dirname;
// data/ is gitignored, so fresh clones (e.g. Render deploys) ship without it and
// SQLite hard-fails creating a db inside a missing directory (SQLITE_CANTOPEN 14).
// DATA_DIR env lets hosts point at a persistent disk mount.
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
if (process.env.RENDER && !process.env.DATA_DIR) {
    console.warn('[server] RENDER is set without DATA_DIR; account data will not survive deploys. Mount a persistent disk and set DATA_DIR to its mount path.');
}
const profiles = new ProfileStore(path.join(DATA_DIR, 'profiles.json'));
const accounts = new AccountStore(path.join(DATA_DIR, 'accounts.db'), profiles);
const social = new SocialStore(path.join(DATA_DIR, 'accounts.db'));
const presence = new PresenceStore();
const creatorMaps = new CreatorMapStore(path.join(DATA_DIR, 'creator-maps.json'));
const paymentLedger = new PaymentLedger(path.join(DATA_DIR, 'payment-ledger.json'));
const telemetry = new TelemetryStore(path.join(DATA_DIR, 'telemetry.json'));
// Production should set PRODUCT_ANALYTICS_SECRET. The deterministic local fallback
// keeps pseudonymous keys stable for a development install without storing raw ids.
const PRODUCT_ANALYTICS_SECRET = process.env.PRODUCT_ANALYTICS_SECRET
    || (process.env.MATCH_REWARD_SECRET?.length >= 32 ? process.env.MATCH_REWARD_SECRET : crypto.createHash('sha256').update('warrball-local-product-analytics:' + path.resolve(DATA_DIR)).digest('hex'));
const productAnalytics = new ProductAnalyticsStore(path.join(DATA_DIR, 'product-analytics.json'), {
    secret: PRODUCT_ANALYTICS_SECRET
});
let matchAuthority;
const MATCH_REWARD_SECRET = process.env.MATCH_REWARD_SECRET || '';
const CREATOR_MODERATION_KEY = process.env.CREATOR_MODERATION_KEY || '';
const PAYMENT_WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || '';
// Set in production so entitlements survive restarts and are shared by every instance;
// the random fallback invalidates live lobbies' cosmetic tokens on each deploy.
const COSMETIC_ENTITLEMENT_SECRET = process.env.COSMETIC_ENTITLEMENT_SECRET?.length >= 32
    ? Buffer.from(process.env.COSMETIC_ENTITLEMENT_SECRET)
    : crypto.randomBytes(32);
if (process.env.NODE_ENV === 'production') {
    for (const [name, value] of [['COSMETIC_ENTITLEMENT_SECRET', process.env.COSMETIC_ENTITLEMENT_SECRET],
        ['MATCH_REWARD_SECRET', MATCH_REWARD_SECRET], ['PAYMENT_WEBHOOK_SECRET', PAYMENT_WEBHOOK_SECRET]]) {
        if (!value || value.length < 32) console.warn(`[server] ${name} is unset or shorter than 32 chars; the dependent feature is disabled or non-persistent.`);
    }
}
const requestLimiter = new RequestLimiter({ maxKeys: 20000 });
// Limits are per signed-in account or guest session, and per address without one
// (see allowRequest). One idle menu already spends ~50 `social` requests a minute.
const RATE_LIMITS = {
    session: [10, 60000],
    purchase: [20, 60000],
    reward: [30, 60000],
    matchAuthority: [60, 60000],
    onboarding: [30, 60000],
    dailyChallenge: [20, 60000],
    adReward: [10, 60000],
    streak: [10, 60000],
    mapRead: [90, 60000],
    mapWrite: [10, 60000],
    mapVote: [30, 60000],
    // Every tab of one account shares it. One host alone spends ~5/min on keep-alive plus
    // a write per join/leave/name-edit; at 30 two or three local clients exhausted the
    // bucket, and _lobbyApi swallows the 429 — lobbies then vanished and could not be
    // re-created until the window rolled over.
    lobbyWrite: [120, 60000],
    // Guest lobby identities are cheap and cached ~12 h client-side; its own
    // bucket so a household behind one NAT (or a profile sync burst) cannot
    // starve guests of an online session.
    lobbyGuest: [30, 60000],
    account: [10, 60000],
    accountSession: [30, 60000],
    social: [60, 60000],
    directMessage: [30, 60000],
    lobbyInvite: [20, 60000],
    party: [30, 60000],
    paymentWebhook: [40, 60000],
    // Stripe delivers from a small pool of IPs and retries on 429, so this is a
    // flood guard rather than a per-user limit.
    stripeWebhook: [300, 60000],
    paymentCatalog: [60, 60000],
    checkout: [10, 60000],
    telemetry: [120, 60000],
    productAnalytics: [120, 60000],
    rtcConfig: [60, 60000],
    leaderboard: [60, 60000]
};

// --- Leaderboard cache -----------------------------------------------------
// Ranked/season/wins boards are re-sorted from ProfileStore at most once per
// LEADERBOARD_CACHE_TTL window (O(n log n) once, not per request); every
// request in that window reads the precomputed arrays below. rankIndex lets
// `around=me` locate the caller's row in O(1) instead of a linear scan.
const LEADERBOARD_CACHE_TTL = 30000;
let leaderboardCache = null;

function stripProfileId({ profileId, placed, ...publicEntry }) {
    return publicEntry;
}

function buildLeaderboardCache(now) {
    const eligible = profiles.leaderboardEntries().filter(entry => entry.placed);
    const sorters = {
        ranked: (a, b) => b.elo - a.elo || a.profileId.localeCompare(b.profileId),
        season: (a, b) => (b.seasonDelta - a.seasonDelta) || (b.elo - a.elo) || a.profileId.localeCompare(b.profileId),
        wins: (a, b) => (b.wins - a.wins) || (b.winRate - a.winRate) || (b.elo - a.elo) || a.profileId.localeCompare(b.profileId)
    };
    const boards = {};
    const rankIndex = {};
    for (const [board, sorter] of Object.entries(sorters)) {
        const sorted = [...eligible].sort(sorter).map((entry, index) => ({ ...entry, rank: index + 1 }));
        boards[board] = sorted;
        rankIndex[board] = new Map(sorted.map((entry, index) => [entry.profileId, index]));
    }
    return { builtAt: now, boards, rankIndex, total: eligible.length };
}

// Test-only escape hatch so a test can force a fresh build right after
// seeding profile data, instead of waiting out LEADERBOARD_CACHE_TTL.
function __resetLeaderboardCacheForTests() { leaderboardCache = null; }

function getLeaderboardCache() {
    const now = Date.now();
    if (!leaderboardCache || now - leaderboardCache.builtAt >= LEADERBOARD_CACHE_TTL) {
        leaderboardCache = buildLeaderboardCache(now);
    }
    return leaderboardCache;
}

function validModerationKey(req) {
    if (CREATOR_MODERATION_KEY.length < 32) return false;
    const expected = Buffer.from(CREATOR_MODERATION_KEY);
    const provided = Buffer.from(String(req.headers['x-moderation-key'] || ''));
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.glb': 'model/gltf-binary',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.m4a': 'audio/mp4',
    '.mp3': 'audio/mpeg'
};

// --- In-memory lobby registry for the lobby browser (no external deps) ---
// Hosts register their room code + metadata; clients list + quick-join.
const lobbies = new Map(); // code -> { code, name, players, spectators, map, mode, hostName, updatedAt }
// Mirrors MAX_LOBBY_SPECTATORS in js/network.js (host-side P2P cap).
const MAX_LOBBY_SPECTATORS = 16;
// Map packs are one file per map, named after the id (js/map-packs/<id>.js,
// docs/MAP_PACKS.md); the client pool is js/sports.js.
function mapPackIds() {
    const infra = new Set(['index.js', 'pack-kit.js', 'validate.js']);
    try {
        return fs.readdirSync(path.join(__dirname, 'js', 'map-packs'))
            .filter(file => /^[a-z][a-z0-9_]+\.js$/.test(file) && !infra.has(file))
            .map(file => file.slice(0, -3));
    } catch {
        return [];
    }
}
const LOBBY_SPORTS = Object.freeze({
    dodgeball: Object.freeze({
        rulesets: new Set(['classic', 'speedball', 'lowgrav', 'instagib', 'tanky', 'multiball', 'tiny', 'giant', 'freeze', 'hotpotato', 'ffa', 'competitive', 'rally_duel', 'pinball', 'goal_rush']),
        maps: new Set(['beach', 'beach_open', 'industrial', 'space', 'neon', 'circuit_dome', 'dojo', 'colosseum', 'volcano', 'ice', 'cloud', 'jungle', 'cyber', 'canyon', 'pillar', 'lava', 'crystal', 'mecha', 'atlantis', 'stonecut_quarry', 'esport_arena', 'dropworks', 'grand_stadium', 'mega_pinball', 'temple_sym', 'aquarium', 'museum', 'casino', 'subway',
            'neon_rooftop', 'sunken_temple', 'orbital_station', 'sunbaked_bazaar', 'harbor_nightworks', 'alpine_research', 'jade_garden',
            ...mapPackIds()]),
        defaultRulesetId: 'classic', defaultMapId: 'beach_open', maxPlayers: 8
    }),
    volleyball: Object.freeze({
        rulesets: new Set(['volleyball_rally_v1']), maps: new Set(['beach_open']),
        defaultRulesetId: 'volleyball_rally_v1', defaultMapId: 'beach_open', maxPlayers: 8
    })
});
const HOSTABLE_LOBBY_SPORTS = new Set(['dodgeball']);
const MAX_LOBBIES = 1000;
const MAX_LOBBIES_PER_OWNER = 3;
const MAX_LOBBIES_PER_ADDRESS = 40;
const socialHubs = new Map(); // code -> { code, mapId, mapName, hostName, players, updatedAt }
const SOCIAL_HUB_MAP_NAMES = Object.freeze({
    plaza: 'VOLLE City'
});
matchAuthority = new MatchAuthority(profiles, { getLobby: code => lobbies.get(code) || null });
const partyStore = new PartyStore({
    isAccountAvailable: accountId => presence.isAccountAvailable(accountId),
    isAccountActive: accountId => {
        const profileId = presence.getAccount(accountId)?.profileId;
        return !!profileId && matchAuthority.isProfileActive(profileId);
    }
});
// 90s stale prune. The host keep-alive is a 12s setInterval, but Chrome's intensive
// throttling clamps timers in a hidden tab to ONE tick per minute — the previous 45s
// TTL sat below that floor, so a host's lobby silently expired off the browser the
// moment they tabbed away to a second tab/browser to look for it. 90s survives a full
// throttled minute plus margin.
const LOBBY_TTL = 90000;

function pruneLobbies() {
    const now = Date.now();
    for (const [code, l] of lobbies) {
        if (now - (l.lastSeen ?? l.updatedAt) > LOBBY_TTL) {
            lobbies.delete(code);
            partyStore.clearLobbyTargetByCode(code);
        }
    }
    for (const [code, hub] of socialHubs) {
        if (now - (hub.lastSeen ?? hub.updatedAt) > LOBBY_TTL) socialHubs.delete(code);
    }
}

// Room for one more lobby? A host that opens a new one has left the lobbies it stopped
// refreshing (crashed tab), so those go at once; past the cap its oldest goes.
function makeRoomForLobby(ownerAccountId, ownerAddress) {
    const now = Date.now();
    const own = [...lobbies.values()].filter(lobby => lobby.ownerAccountId === ownerAccountId)
        .sort((a, b) => b.lastSeen - a.lastSeen);
    own.forEach((lobby, index) => {
        if (index < MAX_LOBBIES_PER_OWNER - 1 && lobby.hostLost !== true && now - lobby.lastSeen <= 30000) return;
        lobbies.delete(lobby.code);
        partyStore.clearLobbyTargetByCode(lobby.code);
    });
    if (lobbies.size >= MAX_LOBBIES) return false;
    let sameAddress = 0;
    for (const lobby of lobbies.values()) if (lobby.ownerAddress === ownerAddress) sameAddress++;
    return sameAddress < MAX_LOBBIES_PER_ADDRESS;
}

// Host-supplied text shown to every player who opens the lobby list.
function lobbyText(value, fallback, max = 40) {
    const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
    return text || fallback;
}

function normalizeLobbyRecord(record, timestamp) {
    return Object.assign({}, record, { updatedAt: timestamp, lastSeen: timestamp });
}

function normalizeLobbySportPayload(body = {}) {
    const explicitSport = body.sportId !== undefined && body.sportId !== null && String(body.sportId).trim() !== '';
    const sportId = explicitSport ? String(body.sportId).trim().toLowerCase() : 'dodgeball';
    const sport = LOBBY_SPORTS[sportId];
    if (!sport) return null;
    const requestedRuleset = String(body.rulesetId || '').trim();
    const rawMap = String(body.mapId || '').trim();
    const requestedMap = rawMap === 'minecraft' ? 'stonecut_quarry' : rawMap; // renamed map (js/arena.js MAP_ID_ALIASES)
    if (explicitSport && requestedRuleset && !sport.rulesets.has(requestedRuleset)) return null;
    if (explicitSport && requestedMap && !sport.maps.has(requestedMap)) return null;
    return {
        sportId,
        rulesetId: sport.rulesets.has(requestedRuleset) ? requestedRuleset : sport.defaultRulesetId,
        mapId: sport.maps.has(requestedMap) ? requestedMap : sport.defaultMapId,
        maxPlayers: sport.maxPlayers
    };
}

function readBody(req, maxLength = 1e4) {
    return new Promise((resolve) => {
        let body = '';
        let tooLarge = false;
        req.on('data', c => {
            if (tooLarge) return;
            body += c;
            if (body.length > maxLength) {
                tooLarge = true;
                body = '';
            }
        });
        req.on('end', () => {
            if (tooLarge) { resolve({ __bodyTooLarge: true }); return; }
            try { resolve(body ? JSON.parse(body) : {}); }
            catch { resolve({ __invalidJson: true }); }
        });
    });
}

function sendJson(res, obj, status = 200) {
    const data = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(data);
}

function bearer(req) {
    const value = req.headers.authorization || '';
    return value.startsWith('Bearer ') ? value.slice(7) : '';
}

function presenceInstanceId(req, body = null) {
    const supplied = typeof body?.instanceId === 'string' ? body.instanceId : '';
    if (supplied) return supplied;
    const token = bearer(req) || String(body?.sessionToken || body?.token || '');
    return token ? `session-${crypto.createHash('sha256').update(token).digest('hex').slice(0, 32)}` : '';
}

// Session bearer is the only public profile credential. The legacy profile token
// stays inside AccountStore/ProfileStore, never accepted as a production API key.
function resolveAuth(req, body = null) {
    const sessionToken = bearer(req) || String(body?.sessionToken || body?.token || '');
    return accounts.resolveSession(sessionToken);
}

function requireAuth(req, res, body = null) {
    const auth = resolveAuth(req, body);
    if (!auth) sendJson(res, { error: 'unauthorized' }, 401);
    return auth;
}

// Online lobbies (host / join / leave / close / relay) also accept an anonymous
// guest lobby session (server/lobby-guest.js). Guest tokens are accepted HERE
// ONLY: every account, economy, reward and ranked endpoint keeps requireAuth.
// LOBBY_GUEST_SESSIONS=0 turns guest online play off.
const LOBBY_GUESTS_ENABLED = process.env.LOBBY_GUEST_SESSIONS !== '0';
const lobbyGuests = new LobbyGuestSessions({
    secret: process.env.LOBBY_GUEST_SECRET?.length >= 32 ? process.env.LOBBY_GUEST_SECRET : crypto.randomBytes(32)
});

function resolveLobbyToken(token) {
    if (!token) return null;
    if (isGuestToken(token)) return LOBBY_GUESTS_ENABLED ? lobbyGuests.resolve(token) : null;
    return accounts.resolveSession(token);
}

function requireLobbyAuth(req, res, body = null) {
    const auth = resolveLobbyToken(bearer(req) || String(body?.sessionToken || body?.token || ''));
    if (!auth) sendJson(res, { error: 'unauthorized', code: 'sign_in_required' }, 401);
    return auth;
}

function lobbyOccupancy(lobby) {
    const members = lobby?.memberProfileIds instanceof Set ? lobby.memberProfileIds.size : 0;
    const guests = lobby?.guestMemberIds instanceof Set ? lobby.guestMemberIds.size : 0;
    return members + guests;
}

function publicLobby(record) {
    if (!record) return null;
    const { ownerAccountId, memberProfileIds, admissionToken, ...visible } = record;
    delete visible.spectatorProfileIds; // private, like memberProfileIds
    delete visible.guestMemberIds;
    delete visible.ownerAddress;
    delete visible.hostLost;
    return visible;
}

// Render terminates TLS in front of this process, so the socket address there is a
// proxy shared by every player. TRUST_PROXY=1 for any other reverse proxy.
const PROXY_MODE = process.env.RENDER ? 'render' : process.env.TRUST_PROXY === '1' ? 'forwarded' : 'direct';
function requestIdentity(req) {
    return clientAddress(req, PROXY_MODE);
}

// Password guessing and anonymous endpoints stay limited per address, whatever
// session the caller presents.
const ADDRESS_ONLY_LIMITS = new Set(['account', 'lobbyGuest', 'paymentWebhook', 'stripeWebhook']);
// Players behind one NAT each get their own limit; this caps what one address can
// spend in total by rotating sessions.
const SHARED_ADDRESS_FACTOR = 20;

function allowRequest(req, res, bucketName) {
    const [limit, windowMs] = RATE_LIMITS[bucketName] || [30, 60000];
    const address = requestIdentity(req);
    const identity = ADDRESS_ONLY_LIMITS.has(bucketName) ? null : resolveLobbyToken(bearer(req))?.account.id;
    let result = requestLimiter.consume(`${bucketName}:${identity || address}`, limit, windowMs);
    if (identity && result.allowed) {
        const shared = requestLimiter.consume(`${bucketName}:shared:${address}`, limit * SHARED_ADDRESS_FACTOR, windowMs);
        if (!shared.allowed) result = shared;
    }
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (result.allowed) return true;
    const retryAfter = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    sendJson(res, { error: 'rate limit exceeded', retryAfter }, 429);
    return false;
}

async function handleRequest(req, res) {
    const urlPath = req.url.split('?')[0];

    if (urlPath === '/healthz' && req.method === 'GET') {
        sendJson(res, { ok: true, storage: process.env.DATA_DIR ? 'configured' : 'local-default', relay: lobbyRelay?.stats() ?? null });
        return;
    }

    // --- WebRTC ICE config (STUN/TURN + optional self-hosted PeerJS broker) ---
    // Env-driven only; zero env vars set => STUN-only, identical to prior behavior.
    if ((urlPath === '/api/rtc-config' || urlPath === '/api/ice-servers') && req.method === 'GET') {
        if (!allowRequest(req, res, 'rtcConfig')) return;
        // TURN relays cost bandwidth: only signed-in or guest lobby sessions get them.
        const lobbyAuth = resolveLobbyToken(bearer(req));
        const config = await buildRtcConfigWithProviders(process.env, {
            userId: lobbyAuth?.profile.id,
            includeTurn: Boolean(lobbyAuth)
        });
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, { ...config, relay: LOBBY_RELAY_ENABLED });
        return;
    }

    // --- Persistent guest profile/economy API ---
    if (urlPath === '/api/profile/session' && req.method === 'POST') {
        if (!allowRequest(req, res, 'session')) return;
        const b = await readBody(req);
        const auth = resolveAuth(req, b);
        if (auth) sendJson(res, { sessionToken: bearer(req) || b.sessionToken || b.token, profile: profiles._public(auth.profile), account: auth.account });
        else if (process.env.ALLOW_GUEST_SESSIONS === '1') sendJson(res, profiles.session(b.legacyToken, b.playerName, b.legacy));
        else sendJson(res, { error: 'unauthorized' }, 401);
        return;
    }

    // --- Account management: register, login ---
    if (urlPath === '/api/account/register' && req.method === 'POST') {
        if (!allowRequest(req, res, 'account')) return;
        const b = await readBody(req, 2048);
        const result = await accounts.register(b.username, b.password, b.email, b.avatar);
        sendJson(res, result, result.status);
        return;
    }
    if (urlPath === '/api/account/login' && req.method === 'POST') {
        if (!allowRequest(req, res, 'account')) return;
        const b = await readBody(req, 2048);
        const result = await accounts.login(b.username ?? b.email, b.password);
        sendJson(res, result, result.status);
        return;
    }

    if (urlPath === '/api/account/me' && req.method === 'GET') {
        if (!allowRequest(req, res, 'accountSession')) return;
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, { account: auth.account, profile: profiles._public(auth.profile), expiresAt: auth.expiresAt });
        return;
    }
    if (urlPath === '/api/account/logout' && req.method === 'POST') {
        if (!allowRequest(req, res, 'accountSession')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const ok = accounts.logout(bearer(req) || b.sessionToken || b.token, auth.account.id);
            if (ok) presence.removeAccount(auth.account.id);
            sendJson(res, { ok });
        }
        return;
    }

    // --- Social presence: heartbeat, friend status ---
    if (urlPath === '/api/social/heartbeat' && req.method === 'POST') {
        if (!allowRequest(req, res, 'social')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const result = presence.heartbeatAccount({
                accountId: auth.account.id,
                profileId: auth.profile.id,
                username: auth.account.username,
                avatar: auth.account.avatar
            }, { ...b, instanceId: presenceInstanceId(req, b) });
            sendJson(res, result.error ? { error: result.error } : { ok: true, presence: result.presence }, result.status);
        }
        return;
    }
    if (urlPath === '/api/social/status' && req.method === 'POST') {
        if (!allowRequest(req, res, 'social')) return;
        const b = await readBody(req, 2048);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const friends = social.listFriends(auth.account.id);
            const accepted = new Map(friends.map(friend => [friend.username.toLowerCase(), friend.username]));
            const requested = Array.isArray(b.usernames) ? b.usernames.slice(0, 200) : [];
            const usernames = requested.map(name => accepted.get(String(name || '').toLowerCase())).filter(Boolean);
            sendJson(res, { statuses: presence.status(usernames) });
        }
        return;
    }
    if (urlPath === '/api/social/available' && req.method === 'GET') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) {
            const params = new URLSearchParams(req.url.split('?')[1] || '');
            const players = presence.available({
                requesterAccountId: auth.account.id,
                requesterRegion: params.get('region') || '',
                isProfileActive: profileId => matchAuthority.isProfileActive(profileId),
                limit: 20
            });
            sendJson(res, { players });
        }
        return;
    }

    // --- Ephemeral parties. Membership mutations are synchronous in PartyStore. ---
    if (urlPath === '/api/party' && req.method === 'GET') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, partyStore.snapshot(auth.account.id));
        return;
    }
    // Casual party follow is deliberately a server-side, short-lived intent. It
    // never enters the P2P protocol and only party members can read its room code.
    if (urlPath === '/api/party/lobby-target' && req.method === 'GET') {
        if (!allowRequest(req, res, 'party')) return;
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, partyStore.lobbyIntent(auth.account.id));
        return;
    }
    if (urlPath === '/api/party/queue-state' && req.method === 'POST') {
        if (!allowRequest(req, res, 'party')) return;
        const b = await readBody(req, 256);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const result = partyStore.beginCasualQueue(auth.account.id, b.partyRevision);
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath === '/api/party/lobby-target' && req.method === 'POST') {
        if (!allowRequest(req, res, 'party')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (!auth) return;
        pruneLobbies();
        const party = partyStore.snapshot(auth.account.id).party;
        const code = String(b.lobbyCode || '').trim();
        const lobby = lobbies.get(code);
        const admitted = !!lobby?.memberProfileIds?.has(auth.profile.id);
        const ownsLobby = lobby?.ownerAccountId === auth.account.id;
        const partySize = party?.memberAccountIds?.length || 0;
        const occupied = lobbyOccupancy(lobby);
        if (!party || party.leaderAccountId !== auth.account.id || !lobby || lobby.ranked === true
            || (!ownsLobby && !admitted)
            || occupied + Math.max(0, partySize - 1) > lobby.maxPlayers) {
            sendJson(res, { error: 'party lobby unavailable' }, 409);
            return;
        }
        const result = partyStore.setLobbyTarget(auth.account.id, b.partyRevision, code);
        sendJson(res, result, result.status);
        return;
    }
    if (urlPath === '/api/party/invites' && req.method === 'POST') {
        if (!allowRequest(req, res, 'party')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const result = partyStore.invite(auth.account.id, String(b.recipientAccountId || ''));
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath.startsWith('/api/party/invites/') && req.method === 'POST') {
        if (!allowRequest(req, res, 'party')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const inviteId = decodeURIComponent(urlPath.slice('/api/party/invites/'.length));
            const result = partyStore.act(auth.account.id, inviteId, b.action);
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath === '/api/party/leave' && req.method === 'POST') {
        if (!allowRequest(req, res, 'party')) return;
        const b = await readBody(req, 256);
        const auth = requireAuth(req, res, b);
        if (auth) { const result = partyStore.leave(auth.account.id); sendJson(res, result, result.status); }
        return;
    }

    // --- Persistent social graph. Identity always comes from the account session. ---
    if (urlPath === '/api/social/me' && req.method === 'GET') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, social.getMe(auth.account.id));
        return;
    }
    if (urlPath === '/api/social/friend-requests' && req.method === 'GET') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, { requests: social.listRequests(auth.account.id) });
        return;
    }
    if (urlPath === '/api/social/friend-requests' && req.method === 'POST') {
        if (!allowRequest(req, res, 'social')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (auth) { const result = social.createFriendRequest(auth.account.id, b.friendTag); sendJson(res, result, result.status); }
        return;
    }
    if (urlPath.startsWith('/api/social/friend-requests/') && req.method === 'POST') {
        if (!allowRequest(req, res, 'social')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const requestId = decodeURIComponent(urlPath.slice('/api/social/friend-requests/'.length));
            const result = social.actOnFriendRequest(auth.account.id, requestId, b.action);
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath === '/api/social/friends' && req.method === 'GET') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, { friends: social.listFriends(auth.account.id) });
        return;
    }
    if (urlPath.startsWith('/api/social/friends/') && req.method === 'DELETE') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) {
            const result = social.removeFriend(auth.account.id, decodeURIComponent(urlPath.slice('/api/social/friends/'.length)));
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath.startsWith('/api/social/conversations/') && req.method === 'GET') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) {
            const params = new URLSearchParams(req.url.split('?')[1] || '');
            const result = social.listMessages(auth.account.id, decodeURIComponent(urlPath.slice('/api/social/conversations/'.length)), { beforeId: params.get('beforeId'), limit: params.get('limit') });
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath.startsWith('/api/social/conversations/') && req.method === 'POST') {
        if (!allowRequest(req, res, 'directMessage')) return;
        const b = await readBody(req, 1024);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const result = social.sendMessage(auth.account.id, decodeURIComponent(urlPath.slice('/api/social/conversations/'.length)), b.body);
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath === '/api/social/lobby-invites' && req.method === 'GET') {
        if (!allowRequest(req, res, 'social')) return;
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, { invites: social.listInvites(auth.account.id) });
        return;
    }
    if (urlPath === '/api/social/lobby-invites' && req.method === 'POST') {
        if (!allowRequest(req, res, 'lobbyInvite')) return;
        const b = await readBody(req, 1024);
        const auth = requireAuth(req, res, b);
        if (auth) {
            pruneLobbies();
            const lobby = lobbies.get(String(b.lobbyCode || ''));
            if (!lobby || lobby.ownerAccountId !== auth.account.id) { sendJson(res, { error: 'lobby unavailable' }, 404); return; }
            const result = social.createLobbyInvite(auth.account.id, String(b.friendAccountId || ''), lobby.code);
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath.startsWith('/api/social/lobby-invites/') && req.method === 'POST') {
        if (!allowRequest(req, res, 'lobbyInvite')) return;
        const b = await readBody(req, 512);
        const auth = requireAuth(req, res, b);
        if (auth) {
            const result = social.actOnLobbyInvite(auth.account.id, decodeURIComponent(urlPath.slice('/api/social/lobby-invites/'.length)), b.action);
            sendJson(res, result, result.status);
        }
        return;
    }
    if (urlPath === '/api/profile' && req.method === 'GET') {
        const auth = requireAuth(req, res);
        if (auth) sendJson(res, { profile: profiles._public(auth.profile), account: auth.account });
        return;
    }
    // Public ranked/season/wins ladder. Auth is optional — guests see the
    // board, only `around=me` needs a session — and every entry is a
    // publicCode + display name, never the internal profile id.
    if (urlPath === '/api/leaderboard' && req.method === 'GET') {
        if (!allowRequest(req, res, 'leaderboard')) return;
        const params = new URLSearchParams(req.url.split('?')[1] || '');
        const boardParam = params.get('board') || 'ranked';
        if (!['ranked', 'season', 'wins'].includes(boardParam)) {
            sendJson(res, { error: 'unsupported board' }, 400);
            return;
        }
        const seasonParam = params.get('season') || 'current';
        if (seasonParam !== 'current') {
            sendJson(res, { error: 'unsupported season' }, 400);
            return;
        }
        const requestedLimit = Math.floor(Number(params.get('limit')));
        const limit = Number.isFinite(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 50;
        const cache = getLeaderboardCache();
        const list = cache.boards[boardParam];
        const response = {
            board: boardParam,
            season: seasonParam,
            generatedAt: cache.builtAt,
            total: cache.total,
            entries: list.slice(0, limit).map(stripProfileId)
        };
        if (params.get('around') === 'me') {
            const profileId = resolveAuth(req)?.profile?.id;
            const index = profileId ? cache.rankIndex[boardParam].get(profileId) : undefined;
            if (index === undefined) {
                response.me = null;
            } else {
                const windowStart = Math.max(0, index - 2);
                const windowEnd = Math.min(list.length, index + 3);
                response.me = {
                    entry: stripProfileId(list[index]),
                    neighbours: list.slice(windowStart, windowEnd).map(stripProfileId)
                };
            }
        }
        sendJson(res, response);
        return;
    }
    if (urlPath === '/api/profile/onboarding' && req.method === 'POST') {
        if (!allowRequest(req, res, 'onboarding')) return;
        const body = await readBody(req, 512);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const result = profiles.advanceOnboarding(profile, body.onboarding);
        sendJson(res, result.error ? { error: result.error } : {
            onboarding: result.onboarding,
            profile: result.profile,
            updated: result.updated
        }, result.status);
        return;
    }
    if (urlPath === '/api/live-market' && req.method === 'GET') {
        sendJson(res, createLiveMarket(CATALOG));
        return;
    }
    if (urlPath === '/api/profile/live-market/purchase' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const requestId = req.headers['idempotency-key'] || body.requestId;
        // A retry whose original purchase succeeded replays from its receipt even
        // after the market rotated at UTC midnight (offer ids embed the day).
        const receipt = typeof requestId === 'string' && profile.purchaseReceipts?.find(item => item.requestId === requestId);
        const offer = findLiveOffer(CATALOG, body.offerId)
            || (receipt && String(body.offerId || '').endsWith(`:${receipt.kind}:${receipt.id}`)
                ? { kind: receipt.kind, itemId: receipt.id, price: receipt.price } : null);
        if (!offer) { sendJson(res, { error: 'offer unavailable' }, 404); return; }
        const result = profiles.purchase(profile, offer.kind, offer.itemId, requestId, offer.price);
        sendJson(res, result.error ? { error: result.error } : {
            profile: result.profile,
            replayed: result.replayed
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/purchase' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const b = await readBody(req);
        const profile = requireAuth(req, res, b)?.profile;
        if (!profile) return;
        const requestId = req.headers['idempotency-key'] || b.requestId;
        const result = profiles.purchase(profile, b.kind, b.id, requestId);
        sendJson(res, result.error ? { error: result.error } : {
            profile: result.profile,
            replayed: result.replayed
        }, result.status);
        return;
    }
    if (urlPath === '/api/matches/start' && req.method === 'POST') {
        if (!allowRequest(req, res, 'matchAuthority')) return;
        const b = await readBody(req, 2048);
        const profile = requireAuth(req, res, b)?.profile;
        if (!profile) return;
        const result = matchAuthority.start(profile, { matchId: b.matchId, mode: b.mode, lobbyCode: b.lobbyCode });
        sendJson(res, result.error ? { error: result.error } : result, result.httpStatus);
        return;
    }
    if (urlPath === '/api/profile/battlepass/claim' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 1024);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const result = profiles.claimBattlepass(profile, body.tier, body.track);
        sendJson(res, result.error ? { error: result.error } : {
            reward: result.reward,
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/battlepass/premium' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 512);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const result = profiles.unlockPremiumBattlepass(profile);
        sendJson(res, result.error ? { error: result.error } : {
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/battlepass/boost/activate' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 1024);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const requestId = req.headers['idempotency-key'] || body.requestId;
        const result = profiles.activateBattlepassBoost(profile, body.boostId, requestId);
        sendJson(res, result.error ? { error: result.error } : {
            activeBoost: result.activeBoost,
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/daily-challenges/claim' && req.method === 'POST') {
        if (!allowRequest(req, res, 'dailyChallenge')) return;
        const body = await readBody(req, 1024);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const requestId = req.headers['idempotency-key'] || body.requestId;
        const result = profiles.claimDailyChallenge(profile, body.challengeId, requestId);
        sendJson(res, result.error ? { error: result.error } : {
            coins: result.coins,
            xpGranted: result.xpGranted,
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/weekly/claim' && req.method === 'POST') {
        if (!allowRequest(req, res, 'dailyChallenge')) return;
        const body = await readBody(req, 1024);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const result = profiles.claimWeeklyChest(profile, req.headers['idempotency-key'] || body.requestId);
        sendJson(res, result.error ? { error: result.error } : {
            coins: result.coins,
            caseId: result.caseId,
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/matches/complete' && req.method === 'POST') {
        if (!allowRequest(req, res, 'matchAuthority')) return;
        const b = await readBody(req, 4096);
        const profile = requireAuth(req, res, b)?.profile;
        if (!profile) return;
        const result = matchAuthority.complete(profile, {
            matchId: b.matchId, mode: b.mode, result: b.result, lobbyCode: b.lobbyCode
        });
        sendJson(res, result.error ? { error: result.error } : result, result.httpStatus);
        return;
    }
    if (urlPath.startsWith('/api/matches/') && req.method === 'GET') {
        if (!allowRequest(req, res, 'matchAuthority')) return;
        const profile = requireAuth(req, res)?.profile;
        if (!profile) return;
        const result = matchAuthority.status(profile, decodeURIComponent(urlPath.slice('/api/matches/'.length)));
        sendJson(res, result.error ? { error: result.error } : result, result.httpStatus);
        return;
    }
    if (urlPath === '/api/profile/reward' && req.method === 'POST') {
        if (!allowRequest(req, res, 'reward')) return;
        const b = await readBody(req);
        const profile = requireAuth(req, res, b)?.profile;
        if (!profile) return;
        const signature = req.headers['x-match-signature'] || b.signature;
        // Browser rewards use MatchAuthority. This legacy endpoint accepts
        // only a pre-signed receipt from a server-held secret.
        if (!signature || MATCH_REWARD_SECRET.length < 32) {
            sendJson(res, { error: 'signed legacy receipt required' }, 403);
            return;
        }
        const receipt = verifyMatchReceipt(MATCH_REWARD_SECRET, b.receipt, signature);
        if (!receipt || receipt.profileId !== profile.id) {
            sendJson(res, { error: 'invalid match receipt' }, 403);
            return;
        }
        const result = profiles.reward(profile, {
            matchId: receipt.matchId,
            won: receipt.won,
            score: 0,
            deflections: 0
        });
        sendJson(res, result.error ? { error: result.error } : {
            coins: result.coins,
            base: result.base,
            bonus: result.bonus,
            firstOfDay: result.firstOfDay,
            cardReward: result.cardReward,
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/cards/equip' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 4096);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const result = profiles.equipCard(profile, body.cardId, body.slot);
        sendJson(res, result.error ? { error: result.error } : {
            loadout: result.loadout,
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/cards/trade-up' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 4096);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const requestId = req.headers['idempotency-key'] || body.requestId;
        const result = profiles.tradeUpCards(profile, body.cardIds, requestId);
        sendJson(res, result.error ? { error: result.error } : {
            result: result.result,
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/ad-reward' && req.method === 'POST') {
        if (!allowRequest(req, res, 'adReward')) return;
        const b = await readBody(req);
        const profile = requireAuth(req, res, b)?.profile;
        if (!profile) return;
        const result = profiles.adReward(profile, b.requestId || req.headers['idempotency-key'] || '');
        sendJson(res, result.error ? { error: result.error, retryAfterMs: result.retryAfterMs } : {
            coins: result.coins,
            remaining: result.remaining,
            cap: result.cap,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/streak-claim' && req.method === 'POST') {
        if (!allowRequest(req, res, 'streak')) return;
        const b = await readBody(req);
        const profile = requireAuth(req, res, b)?.profile;
        if (!profile) return;
        const result = profiles.streakClaim(profile, b.requestId || req.headers['idempotency-key'] || '');
        sendJson(res, result.error ? { error: result.error } : {
            day: result.day,
            reward: result.reward,
            profile: result.profile
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/cosmetics/equip' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 4096);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const loadout = normalizeEquippedCosmetics(body.loadout, profile.ownedCosmetics, CATALOG.cosmetic);
        const entitlement = signCosmeticEntitlement(
            COSMETIC_ENTITLEMENT_SECRET,
            profile,
            body.playerId,
            loadout
        );
        if (!entitlement) { sendJson(res, { error: 'invalid player identity' }, 400); return; }
        const result = profiles.equipCosmetics(profile, loadout);
        sendJson(res, { profile: result.profile, entitlement, loadout: result.loadout });
        return;
    }
    if (urlPath === '/api/cosmetics/verify' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 4096);
        const verified = verifyCosmeticEntitlement(COSMETIC_ENTITLEMENT_SECRET, body.entitlement);
        if (!verified) { sendJson(res, { error: 'invalid entitlement' }, 403); return; }
        sendJson(res, { playerId: verified.playerId, loadout: verified.loadout });
        return;
    }
    if (urlPath === '/api/profile/cases/open' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 4096);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const requestId = req.headers['idempotency-key'] || body.requestId;
        const result = profiles.openCase(profile, body.caseId, requestId, null, { dailyFree: body.daily === true });
        sendJson(res, result.error ? { error: result.error } : {
            profile: result.profile,
            result: result.result,
            replayed: result.replayed
        }, result.status);
        return;
    }

    if (urlPath === '/api/payments/webhook' && req.method === 'POST') {
        if (!allowRequest(req, res, 'paymentWebhook')) return;
        if (PAYMENT_WEBHOOK_SECRET.length < 32) {
            sendJson(res, { error: 'payment service unavailable' }, 503);
            return;
        }
        const body = await readBody(req, 12000);
        if (body.__bodyTooLarge) { sendJson(res, { error: 'payload too large' }, 413); return; }
        if (body.__invalidJson) { sendJson(res, { error: 'invalid json' }, 400); return; }
        const event = verifyPaymentEvent(
            PAYMENT_WEBHOOK_SECRET,
            body,
            req.headers['x-payment-signature']
        );
        if (!event) { sendJson(res, { error: 'invalid payment signature' }, 403); return; }
        const result = paymentLedger.apply(profiles, event);
        // Only a newly applied, signed paid receipt is revenue evidence. Replays,
        // refunds, rejected prices and browser requests never reach this sink.
        if (event.status === 'paid' && (result.applied === true || result.replayed === true)) productAnalytics.recordPaymentCompleted(event.profileId, event);
        sendJson(res, result.error ? { error: result.error } : result, result.status);
        return;
    }

    // --- Stripe Checkout for gem packs (docs/PAYMENTS.md). Off unless env is set. ---
    if (urlPath === '/api/payments/catalog' && req.method === 'GET') {
        if (!allowRequest(req, res, 'paymentCatalog')) return;
        sendJson(res, {
            enabled: stripeConfig().checkoutEnabled,
            packs: publicPackCatalog(),
            gemPrices: { ...GEM_PRICES }
        });
        return;
    }
    if (urlPath === '/api/payments/checkout' && req.method === 'POST') {
        if (!allowRequest(req, res, 'checkout')) return;
        const body = await readBody(req, 1024);
        const auth = resolveAuth(req, body);
        if (!auth) { sendJson(res, { error: 'account required', message: 'Create a free account to buy gems.' }, 401); return; }
        const config = stripeConfig();
        if (!config.checkoutEnabled) { sendJson(res, { error: 'payments unavailable' }, 503); return; }
        const result = await createCheckoutSession({
            config,
            packId: String(body.packId || ''),
            profileId: auth.profile.id,
            accountId: auth.account?.id,
            requestId: String(req.headers['idempotency-key'] || body.requestId || '')
        });
        sendJson(res, result.error ? { error: result.error } : { url: result.url, sessionId: result.sessionId }, result.status);
        return;
    }
    if (urlPath === '/api/payments/stripe/webhook' && req.method === 'POST') {
        if (!allowRequest(req, res, 'stripeWebhook')) return;
        const config = stripeConfig();
        if (!config.webhookEnabled) { sendJson(res, { error: 'payments unavailable' }, 503); return; }
        const raw = await readRawBody(req, 64 * 1024);
        if (!raw) { sendJson(res, { error: 'payload too large' }, 413); return; }
        const verified = verifyStripeSignature(raw, req.headers['stripe-signature'], config.webhookSecret);
        if (!verified.ok) { sendJson(res, { error: 'invalid signature' }, 400); return; }
        let stripeEvent;
        try { stripeEvent = JSON.parse(raw.toString('utf8')); }
        catch { sendJson(res, { error: 'invalid json' }, 400); return; }
        const payment = paymentEventFromStripe(stripeEvent);
        // Unrelated/unpaid events are acknowledged so Stripe stops retrying them.
        if (!payment) { sendJson(res, { received: true, ignored: true }); return; }
        const result = paymentLedger.apply(profiles, payment);
        if (result.applied === true) productAnalytics.recordPaymentCompleted(payment.profileId, payment);
        if (result.error) console.warn('[payments] Stripe session not credited:', payment.transactionId, result.error);
        sendJson(res, result.error ? { error: result.error } : {
            received: true, applied: result.applied === true, replayed: result.replayed === true
        }, result.status);
        return;
    }
    if (urlPath === '/api/profile/battlepass/premium-gems' && req.method === 'POST') {
        if (!allowRequest(req, res, 'purchase')) return;
        const body = await readBody(req, 512);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        const requestId = String(req.headers['idempotency-key'] || body.requestId || '');
        const result = profiles.spendGems(profile, 'battlepass_premium', requestId);
        sendJson(res, result.error ? { error: result.error } : {
            replayed: result.replayed === true,
            profile: result.profile
        }, result.status);
        return;
    }

    if (urlPath === '/api/telemetry' && req.method === 'POST') {
        if (!allowRequest(req, res, 'telemetry')) return;
        const body = await readBody(req, 4096);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        if (body.__bodyTooLarge) { sendJson(res, { error: 'payload too large' }, 413); return; }
        if (body.__invalidJson) { sendJson(res, { error: 'invalid json' }, 400); return; }
        const result = telemetry.ingest(profile.id, body);
        sendJson(res, result.error ? { error: result.error } : {
            accepted: result.accepted,
            replayed: result.replayed,
            flagged: result.flagged
        }, result.status);
        return;
    }

    if (urlPath === '/api/product-events' && req.method === 'POST') {
        if (!allowRequest(req, res, 'productAnalytics')) return;
        const body = await readBody(req, 20000);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        if (body.__bodyTooLarge) { sendJson(res, { error: 'payload too large' }, 413); return; }
        if (body.__invalidJson) { sendJson(res, { error: 'invalid json' }, 400); return; }
        const result = productAnalytics.ingest(profile.id, body);
        sendJson(res, result.error ? { error: result.error } : {
            accepted: result.accepted,
            replayed: result.replayed,
            rejected: result.rejected
        }, result.status);
        return;
    }

    // --- Authenticated creator map publishing and public workshop reads. ---
    if (urlPath === '/api/maps' && req.method === 'POST') {
        if (!allowRequest(req, res, 'mapWrite')) return;
        const body = await readBody(req, 100000);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        if (body.__bodyTooLarge) { sendJson(res, { error: 'payload too large' }, 413); return; }
        if (body.__invalidJson) { sendJson(res, { error: 'invalid json' }, 400); return; }
        const result = creatorMaps.publish(profile, body);
        sendJson(res, result.error ? { error: result.error } : {
            map: result.map,
            replayed: result.replayed
        }, result.status);
        return;
    }
    if (urlPath === '/api/maps' && req.method === 'GET') {
        if (!allowRequest(req, res, 'mapRead')) return;
        const params = new URLSearchParams(req.url.split('?')[1] || '');
        const mine = params.get('mine') === '1';
        const profile = resolveAuth(req)?.profile;
        if (mine && !profile) { sendJson(res, { error: 'unauthorized' }, 401); return; }
        sendJson(res, creatorMaps.list({
            creatorId: profile?.id || '',
            viewerId: profile?.id || '',
            cursor: params.get('cursor'),
            limit: params.get('limit'),
            query: params.get('q'),
            sort: params.get('sort')
        }));
        return;
    }
    if (urlPath.startsWith('/api/maps/') && urlPath.endsWith('/vote') && req.method === 'POST') {
        if (!allowRequest(req, res, 'mapVote')) return;
        const encodedId = urlPath.slice('/api/maps/'.length, -'/vote'.length);
        if (!encodedId) { sendJson(res, { error: 'map not found' }, 404); return; }
        const body = await readBody(req, 1024);
        const profile = requireAuth(req, res, body)?.profile;
        if (!profile) return;
        if (body.__bodyTooLarge) { sendJson(res, { error: 'payload too large' }, 413); return; }
        if (body.__invalidJson) { sendJson(res, { error: 'invalid json' }, 400); return; }
        const result = creatorMaps.vote(profile, decodeURIComponent(encodedId), Number(body.value));
        sendJson(res, result.error ? { error: result.error } : { map: result.map }, result.status);
        return;
    }
    if (urlPath.startsWith('/api/maps/') && urlPath.endsWith('/moderate') && req.method === 'POST') {
        if (CREATOR_MODERATION_KEY.length < 32) {
            sendJson(res, { error: 'moderation unavailable' }, 503);
            return;
        }
        if (!validModerationKey(req)) {
            sendJson(res, { error: 'forbidden' }, 403);
            return;
        }
        const encodedId = urlPath.slice('/api/maps/'.length, -'/moderate'.length);
        if (!encodedId) { sendJson(res, { error: 'map not found' }, 404); return; }
        const body = await readBody(req, 4096);
        if (body.__bodyTooLarge) { sendJson(res, { error: 'payload too large' }, 413); return; }
        if (body.__invalidJson) { sendJson(res, { error: 'invalid json' }, 400); return; }
        const result = creatorMaps.moderate(
            decodeURIComponent(encodedId),
            body.status,
            body.note
        );
        sendJson(res, result.error ? { error: result.error } : { map: result.map }, result.status);
        return;
    }
    if (urlPath.startsWith('/api/maps/') && req.method === 'GET') {
        const id = decodeURIComponent(urlPath.slice('/api/maps/'.length));
        const profile = resolveAuth(req)?.profile;
        const result = creatorMaps.get(id, profile?.id || '');
        sendJson(res, result.error ? { error: result.error } : { map: result.map }, result.status);
        return;
    }

    // --- Lobby API ---
    if (urlPath === '/api/lobbies' && req.method === 'GET') {
        pruneLobbies();
        sendJson(res, [...lobbies.values()].filter(lobby => lobby.hostLost !== true).map(publicLobby));
        return;
    }
    // Anonymous guest identity for online lobbies only (see requireLobbyAuth).
    if (urlPath === '/api/lobbies/guest-session' && req.method === 'POST') {
        if (!allowRequest(req, res, 'lobbyGuest')) return;
        if (!LOBBY_GUESTS_ENABLED) { sendJson(res, { error: 'guest online play disabled', code: 'sign_in_required' }, 403); return; }
        const b = await readBody(req, 512);
        sendJson(res, lobbyGuests.issue(b?.name));
        return;
    }
    if (urlPath === '/api/lobbies' && req.method === 'POST') {
        if (!allowRequest(req, res, 'lobbyWrite')) return;
        const b = await readBody(req);
        const auth = requireLobbyAuth(req, res, b);
        if (!auth) return;
        if (!b.code) { sendJson(res, { error: 'code required' }, 400); return; }
        if (typeof b.code !== 'string' || !CODE_PATTERN.test(b.code)) { sendJson(res, { error: 'invalid code' }, 400); return; }
        if (auth.guest === true && b.ranked === true) {
            sendJson(res, { error: 'ranked lobbies need an account', code: 'account_required' }, 403);
            return;
        }
        const prior = lobbies.get(b.code);
        if (prior && prior.ownerAccountId !== auth.account.id) { sendJson(res, { error: 'lobby unavailable' }, 404); return; }
        const sportRoute = normalizeLobbySportPayload(b);
        if (!sportRoute) { sendJson(res, { error: 'invalid sport route' }, 400); return; }
        if (!HOSTABLE_LOBBY_SPORTS.has(sportRoute.sportId)) {
            sendJson(res, { error: 'sport core rally is in development' }, 409);
            return;
        }
        if (prior && (prior.sportId || 'dodgeball') !== sportRoute.sportId) {
            sendJson(res, { error: 'lobby sport is locked' }, 409);
            return;
        }
        const ownerAddress = requestIdentity(req);
        if (!prior && !makeRoomForLobby(auth.account.id, ownerAddress)) {
            res.setHeader('Retry-After', '30');
            sendJson(res, { error: 'too many lobbies', code: 'rate' }, 429);
            return;
        }
        // Account members feed match authority (rewards); guests are counted for
        // capacity only and never become reward-eligible match members.
        const memberProfileIds = prior?.memberProfileIds instanceof Set ? new Set(prior.memberProfileIds) : new Set();
        const guestMemberIds = prior?.guestMemberIds instanceof Set ? new Set(prior.guestMemberIds) : new Set();
        if (auth.guest === true) guestMemberIds.add(auth.profile.id);
        else memberProfileIds.add(auth.profile.id);
        const admissionToken = typeof prior?.admissionToken === 'string' ? prior.admissionToken : crypto.randomBytes(32).toString('base64url');
        lobbies.set(b.code, normalizeLobbyRecord({
            code: b.code,
            name: lobbyText(b.name, 'Lobby'),
            hostName: auth.account.username,
            ownerAccountId: auth.account.id,
            ownerAddress,
            memberProfileIds,
            guestMemberIds,
            guestHost: auth.guest === true,
            admissionToken,
            players: Math.max(1, Math.min(sportRoute.maxPlayers, Math.floor(Number(b.players)) || 1)),
            spectators: Math.max(0, Math.min(MAX_LOBBY_SPECTATORS, Math.floor(Number(b.spectators) || 0))),
            spectatorProfileIds: prior?.spectatorProfileIds instanceof Set ? new Set(prior.spectatorProfileIds) : new Set(),
            map: lobbyText(b.map, 'Unknown'),
            mode: lobbyText(b.mode, 'Classic'),
            ranked: b.ranked === true,
            averageElo: Math.max(0, Math.min(5000, Number(b.averageElo) || 1000)),
            sportId: sportRoute.sportId,
            rulesetId: sportRoute.rulesetId,
            mapId: sportRoute.mapId,
            maxPlayers: sportRoute.maxPlayers,
            locked: b.locked === true
        }, Date.now()));
        sendJson(res, { ok: true, admissionToken });
        return;
    }
    if (urlPath.startsWith('/api/lobbies/') && urlPath.endsWith('/join') && req.method === 'POST') {
        if (!allowRequest(req, res, 'lobbyWrite')) return;
        const b = await readBody(req, 1024);
        const auth = requireLobbyAuth(req, res, b);
        if (!auth) return;
        const code = decodeURIComponent(urlPath.slice('/api/lobbies/'.length, -'/join'.length));
        const lobby = lobbies.get(code);
        if (!lobby) { sendJson(res, { error: 'lobby unavailable', code: 'lobby_unavailable' }, 404); return; }
        const proof = Buffer.from(String(b.admissionToken || ''));
        const expected = Buffer.from(String(lobby.admissionToken || ''));
        if (!expected.length || expected.length !== proof.length || !crypto.timingSafeEqual(expected, proof)) { sendJson(res, { error: 'invalid lobby admission proof', code: 'invalid_proof' }, 403); return; }
        if (auth.guest === true && lobby.ranked === true) { sendJson(res, { error: 'ranked lobbies need an account', code: 'account_required' }, 403); return; }
        lobby.memberProfileIds = lobby.memberProfileIds instanceof Set ? lobby.memberProfileIds : new Set([lobby.ownerProfileId].filter(Boolean));
        lobby.guestMemberIds = lobby.guestMemberIds instanceof Set ? lobby.guestMemberIds : new Set();
        if (b.spectator === true) {
            // Spectators never take a player slot (and are not match members); they
            // have their own small cap so a full lobby can still be watched.
            lobby.spectatorProfileIds = lobby.spectatorProfileIds instanceof Set ? lobby.spectatorProfileIds : new Set();
            if (!lobby.spectatorProfileIds.has(auth.profile.id) && lobby.spectatorProfileIds.size >= MAX_LOBBY_SPECTATORS) { sendJson(res, { error: 'spectator seats full', code: 'spectators_full' }, 409); return; }
            lobby.spectatorProfileIds.add(auth.profile.id);
        } else {
            const memberSet = auth.guest === true ? lobby.guestMemberIds : lobby.memberProfileIds;
            if (!memberSet.has(auth.profile.id) && lobbyOccupancy(lobby) >= lobby.maxPlayers) { sendJson(res, { error: 'lobby full', code: 'lobby_full' }, 409); return; }
            memberSet.add(auth.profile.id);
        }
        lobby.lastSeen = Date.now();
        sendJson(res, {
            ok: true,
            sportId: lobby.sportId || 'dodgeball',
            rulesetId: lobby.rulesetId || 'classic',
            mapId: lobby.mapId || 'beach_open'
        });
        return;
    }
    if (urlPath.startsWith('/api/lobbies/') && urlPath.endsWith('/leave') && req.method === 'POST') {
        if (!allowRequest(req, res, 'lobbyWrite')) return;
        const b = await readBody(req, 1024); const auth = requireLobbyAuth(req, res, b); if (!auth) return;
        const code = decodeURIComponent(urlPath.slice('/api/lobbies/'.length, -'/leave'.length)); const lobby = lobbies.get(code);
        if (!lobby) { sendJson(res, { error: 'lobby unavailable' }, 404); return; }
        if (lobby.ownerAccountId === auth.account.id) { sendJson(res, { error: 'host must close lobby' }, 403); return; }
        lobby.memberProfileIds?.delete(auth.profile.id); lobby.guestMemberIds?.delete(auth.profile.id); lobby.spectatorProfileIds?.delete(auth.profile.id); lobby.lastSeen = Date.now(); sendJson(res, { ok: true }); return;
    }
    if (urlPath.startsWith('/api/lobbies/') && (req.method === 'DELETE' || req.method === 'POST')) {
        if (!allowRequest(req, res, 'lobbyWrite')) return;
        const b = req.method === 'POST' ? await readBody(req, 1024) : null;
        const auth = requireLobbyAuth(req, res, b);
        if (!auth) return;
        const code = urlPath === '/api/lobbies/close' ? String(b?.code || '') : decodeURIComponent(urlPath.split('/').pop());
        const lobby = lobbies.get(code);
        if (!lobby || lobby.ownerAccountId !== auth.account.id) { sendJson(res, { error: 'lobby unavailable' }, 404); return; }
        lobbies.delete(code);
        partyStore.clearLobbyTargetByCode(code);
        lobbyRelay?.sweep();
        sendJson(res, { ok: true });
        return;
    }
    if (urlPath === '/api/lobbies' && req.method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE', 'Access-Control-Allow-Headers': 'Content-Type' });
        res.end();
        return;
    }

    // --- Social Hub registry: separate from competitive lobbies. ---
    if (urlPath === '/api/social-hubs' && req.method === 'GET') {
        pruneLobbies();
        sendJson(res, [...socialHubs.values()].map(publicLobby));
        return;
    }
    if (urlPath === '/api/social-hubs' && req.method === 'POST') {
        if (!allowRequest(req, res, 'lobbyWrite')) return;
        const b = await readBody(req);
        const auth = requireAuth(req, res, b);
        if (!auth) return;
        const mapId = String(b.mapId || '').toLowerCase();
        const mapName = Object.hasOwn(SOCIAL_HUB_MAP_NAMES, mapId) ? SOCIAL_HUB_MAP_NAMES[mapId] : '';
        if (typeof b.code !== 'string' || !CODE_PATTERN.test(b.code) || !mapName) {
            sendJson(res, { error: 'valid code and mapId required' }, 400);
            return;
        }
        const priorHub = socialHubs.get(b.code);
        if (priorHub && priorHub.ownerAccountId !== auth.account.id) { sendJson(res, { error: 'hub unavailable' }, 404); return; }
        // One player hosts one hub: a new code replaces the room of a crashed tab.
        for (const [code, hub] of socialHubs) if (hub.ownerAccountId === auth.account.id && code !== b.code) socialHubs.delete(code);
        socialHubs.set(b.code, normalizeLobbyRecord({
            code: b.code,
            mapId,
            mapName,
            hostName: auth.account.username,
            ownerAccountId: auth.account.id,
            players: Math.max(1, Math.min(32, Number(b.players) || 1))
        }, Date.now()));
        sendJson(res, { ok: true });
        return;
    }
    if (urlPath.startsWith('/api/social-hubs/') && (req.method === 'DELETE' || req.method === 'POST')) {
        if (!allowRequest(req, res, 'lobbyWrite')) return;
        const b = req.method === 'POST' ? await readBody(req, 1024) : null;
        const auth = requireAuth(req, res, b);
        if (!auth) return;
        const code = decodeURIComponent(urlPath.split('/').pop());
        const hub = socialHubs.get(code);
        if (!hub || hub.ownerAccountId !== auth.account.id) { sendJson(res, { error: 'hub unavailable' }, 404); return; }
        socialHubs.delete(code);
        sendJson(res, { ok: true });
        return;
    }
    // sendBeacon can only POST — used by the client's beforeunload to close a lobby.
    // --- Static files ---
    const filePath = urlPath === '/' ? '/index.html' : urlPath;
    // Allowlist: data/ (accounts.db), server/, .git and docs live under ROOT too.
    const fullPath = urlPath === '/' || urlPath === '/index.html'
        ? resolveEntryHtml(ROOT)
        : resolvePublicPath(ROOT, urlPath);
    if (!fullPath) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 Not Found'); return;
    }
    let stats;
    try { stats = await fs.promises.stat(fullPath); } catch { stats = null; }
    if (!stats || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found: ' + filePath);
        console.log('404', filePath);
        return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const etag = etagFor(stats);
    const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': cacheControlFor(urlPath),
        'ETag': etag,
        'Vary': 'Accept-Encoding'
    };
    if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, headers);
        res.end();
        return;
    }
    let data;
    try { data = await fs.promises.readFile(fullPath); }
    catch {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found: ' + filePath);
        return;
    }
    const { body, encoding } = await staticCompression.encode(data, ext, req.headers['accept-encoding']);
    if (encoding) headers['Content-Encoding'] = encoding;
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(body);
}

// Request-level exception boundary: one failing request gets a 500 and is
// logged; the process keeps serving everyone else.
function failRequest(req, res, error) {
    console.error(`[server] ${req.method} ${String(req.url).split('?')[0]} failed:`, error);
    if (res.writableEnded) return;
    if (res.headersSent) { res.destroy(); return; }
    try { sendJson(res, { error: 'internal server error' }, 500); } catch { res.destroy(); }
}

const server = http.createServer((req, res) => {
    handleRequest(req, res).catch(error => failRequest(req, res, error));
});

// --- WebSocket lobby relay (fallback when WebRTC cannot connect) ---
// Same origin and port as the page (Render supports WebSocket upgrades), so it
// works wherever the site itself loads. LOBBY_RELAY=0 turns it off.
const LOBBY_RELAY_ENABLED = process.env.LOBBY_RELAY !== '0';
const lobbyRelay = LOBBY_RELAY_ENABLED ? new LobbyRelay({
    resolveAuth: resolveLobbyToken,
    getLobby: code => {
        pruneLobbies();
        return lobbies.get(code) || null;
    }
}) : null;
server.on('upgrade', (req, socket, head) => {
    const urlPath = String(req.url || '').split('?')[0];
    if (urlPath !== '/api/relay' || !lobbyRelay) {
        try { socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); } catch {}
        return;
    }
    socket.on('error', () => {});
    const ws = acceptUpgrade(req, socket, head);
    if (ws) lobbyRelay.handle(ws, requestIdentity(req));
});

let storesClosed = false;
server.on('close', () => {
    if (storesClosed) return;
    storesClosed = true;
    try { lobbyRelay?.close(); } catch {}
    try { if (productAnalytics.savePending) productAnalytics.flush(); } catch (error) { console.error('[server] analytics not saved:', error.message); }
    try { social.close(); } catch {}
    try { accounts.close(); } catch {}
});

const LOBBY_HANDOFF_FILE = path.join(DATA_DIR, 'lobby-handoff.json');
let shuttingDown = false;
function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] ${signal}: closing connections and embedded stores`);
    const forceExit = setTimeout(() => process.exit(1), 5000);
    forceExit.unref();
    // Without a fixed secret guest identities end with this process, and a restored
    // lobby would lock its own guest host out.
    const guestsPersist = process.env.LOBBY_GUEST_SECRET?.length >= 32;
    saveLobbyHandoff(LOBBY_HANDOFF_FILE, [...lobbies.values()].filter(lobby => guestsPersist || lobby.guestHost !== true));
    // Relay sockets never end by themselves, so server.close() would wait for them
    // until the forced exit. Players are told why and reconnect.
    lobbyRelay?.close();
    setTimeout(() => server.closeAllConnections(), 3000).unref();
    server.close(() => {
        clearTimeout(forceExit);
        process.exit(0);
    });
}

if (require.main === module) {
    for (const lobby of takeLobbyHandoff(LOBBY_HANDOFF_FILE)) lobbies.set(lobby.code, lobby);
    process.on('unhandledRejection', error => console.error('[server] unhandled promise rejection:', error));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
    server.listen(PORT, () => {
        console.log(`\n  WARRBALL running on port ${server.address().port}\n  Local: http://localhost:${server.address().port}\n`);
    });
}

module.exports = { normalizeLobbyRecord, normalizeLobbySportPayload, pruneLobbies, lobbies, LOBBY_TTL, server, accounts, social, presence, partyStore, matchAuthority, lobbyRelay, lobbyGuests, __resetLeaderboardCacheForTests };
