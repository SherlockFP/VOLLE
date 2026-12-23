// lobby-relay.js — WebSocket fallback transport for P2P lobbies whose WebRTC
// connection cannot be established (symmetric / carrier-grade NAT, blocked UDP,
// no TURN configured). The server only forwards opaque messages between ONE
// lobby host and that lobby's relay clients; it never interprets game packets,
// so host authority, the resume-token identity handshake and the lobby
// admission proof all run end-to-end exactly as over WebRTC.
//
// Wire format (both directions):
//   text frame   = JSON control message
//   binary frame = [u8 kind (0 JSON utf-8, 1 raw bytes)][u8 idLength][id][payload]
// Client sockets always use an empty id; the host socket names the relay
// connection id (server-assigned "relay-<hex>") of the client it talks to.
//
// Who may use a room:
//   host   = the authenticated owner of the registered lobby, and it must also
//            present the lobby admission token the server issued at registration;
//   client = any authenticated lobby identity (account or guest session) — the
//            same bar as the lobby /join endpoint; the host then runs its normal
//            identity admission over the relay, and only clients the server
//            admitted (/join with the host-delivered proof) count as members.
'use strict';

const crypto = require('crypto');

const HELLO_TIMEOUT_MS = 5000;
const MAX_ROOMS = 1000;
const MAX_CLIENTS_PER_ROOM = 40;
// Carrier-grade NAT and schools put many players behind one address, and those are
// the players who need the relay. The per-identity cap is the tight one.
const MAX_SOCKETS_PER_IP = 128;
const MAX_SOCKETS_PER_IDENTITY = 6;
const HELLO_MAX_BYTES = 8 * 1024;
const MAX_MESSAGE_BYTES = 1024 * 1024;
const SWEEP_INTERVAL_MS = 30000;
const LIMITS = Object.freeze({
    client: { messagesPerSecond: 240, burstMessages: 480, bytesPerSecond: 1024 * 1024, burstBytes: 2 * 1024 * 1024 },
    // A full lobby on the relay costs its host ~1,700 msg/s, ~3,200 while everyone sprints.
    host: { messagesPerSecond: 6000, burstMessages: 12000, bytesPerSecond: 8 * 1024 * 1024, burstBytes: 16 * 1024 * 1024 }
});
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const RELAY_ID_PATTERN = /^relay-[a-f0-9]{16}$/;

class TokenBucket {
    constructor({ messagesPerSecond, burstMessages, bytesPerSecond, burstBytes }, now = Date.now()) {
        this.rate = messagesPerSecond;
        this.burst = burstMessages;
        this.byteRate = bytesPerSecond;
        this.byteBurst = burstBytes;
        this.messages = burstMessages;
        this.bytes = burstBytes;
        this.at = now;
    }

    take(size, now = Date.now()) {
        const elapsed = Math.max(0, now - this.at) / 1000;
        this.at = now;
        this.messages = Math.min(this.burst, this.messages + elapsed * this.rate);
        this.bytes = Math.min(this.byteBurst, this.bytes + elapsed * this.byteRate);
        if (this.messages < 1 || this.bytes < size) return false;
        this.messages -= 1;
        this.bytes -= size;
        return true;
    }
}

// Continuous state the next packet replaces, so it may be dropped on a congested
// link: movement and ball updates that carry no identity, life or target change.
// Mirrors the wire formats in js/net-codec.js and the JSON movement packet of
// js/network.js _forwardPositionForRelay. Anything unknown counts as reliable.
const POS_IDENTITY_FLAGS = 0x3fe; // HAS_ALIVE .. KNIFE; VEL, TIME and AIM are continuous
const JSON_POSITION = /"type":"position"/;
const JSON_POSITION_STATE = /"(?:name|team|charId|knifeId|alive|hp)":/;
function isSuperseded(kind, payload) {
    if (kind === 0) {
        if (payload.length > 1024) return false;
        const text = payload.toString('latin1');
        return JSON_POSITION.test(text) && !JSON_POSITION_STATE.test(text);
    }
    switch (payload[0]) {
        case 4: return payload.length >= 13 && (payload.readUInt16BE(1) & POS_IDENTITY_FLAGS) === 0;
        case 5: return (payload[1] & ~0x20) === 1; // ACTIVE, TIME: no target/affix/skin block
        case 6: case 7: return true; // spectator batch, bot snapshot
        default: return false;
    }
}

function encodeRelayFrame(kind, id, payload) {
    const idBytes = Buffer.from(String(id || ''), 'utf8');
    const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
    const frame = Buffer.alloc(2 + idBytes.length + body.length);
    frame[0] = kind;
    frame[1] = idBytes.length;
    idBytes.copy(frame, 2);
    body.copy(frame, 2 + idBytes.length);
    return frame;
}

function decodeRelayFrame(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 2) return null;
    const kind = buffer[0];
    const idLength = buffer[1];
    if ((kind !== 0 && kind !== 1) || buffer.length < 2 + idLength) return null;
    return {
        kind,
        id: buffer.subarray(2, 2 + idLength).toString('utf8'),
        payload: buffer.subarray(2 + idLength)
    };
}

function sanitizeMeta(meta) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
    const out = {};
    if (typeof meta.name === 'string') out.name = meta.name.slice(0, 32);
    if (typeof meta.playerId === 'string' && CODE_PATTERN.test(meta.playerId)) out.playerId = meta.playerId;
    if (typeof meta.password === 'string') out.password = meta.password.slice(0, 128);
    if (meta.spectator === true) out.spectator = true;
    if (meta.capabilities && typeof meta.capabilities === 'object' && !Array.isArray(meta.capabilities)) {
        out.capabilities = {
            positionV2: meta.capabilities.positionV2 === true,
            migrationVotes: meta.capabilities.migrationVotes === true,
            ...(meta.capabilities.netV3 === true ? { netV3: true } : {})
        };
    }
    return out;
}

class LobbyRelay {
    constructor({ resolveAuth, getLobby, now = () => Date.now(), log = () => {} } = {}) {
        if (typeof resolveAuth !== 'function' || typeof getLobby !== 'function') throw new Error('LobbyRelay needs resolveAuth and getLobby');
        this.resolveAuth = resolveAuth;
        this.getLobby = getLobby;
        this.now = now;
        this.log = log;
        this.rooms = new Map(); // code -> { host, ownerId, clients: Map<id, ws> }
        this.socketsByIp = new Map();
        this.socketsByIdentity = new Map(); // account / guest id -> Set<ws>, oldest first
        this.dropped = 0; // superseded frames not queued for congested peers
        this._sweep = setInterval(() => this.sweep(), SWEEP_INTERVAL_MS);
        this._sweep.unref?.();
    }

    stats() {
        let clients = 0;
        for (const room of this.rooms.values()) clients += room.clients.size;
        return { rooms: this.rooms.size, clients, dropped: this.dropped };
    }

    // Drops rooms whose lobby is gone or changed owner (pruned, closed, expired).
    sweep() {
        for (const [code, room] of this.rooms) {
            const lobby = this.getLobby(code);
            if (!lobby || lobby.ownerAccountId !== room.ownerId) this._closeRoom(code, 'lobby_closed');
        }
    }

    close() {
        clearInterval(this._sweep);
        for (const code of [...this.rooms.keys()]) this._closeRoom(code, 'server_shutdown', 1012);
    }

    // Takes an accepted WebSocketConnection (server/ws.js) and the peer address.
    handle(ws, ip = 'unknown') {
        const count = this.socketsByIp.get(ip) || 0;
        if (count >= MAX_SOCKETS_PER_IP) {
            this._reject(ws, 'rate');
            return;
        }
        this.socketsByIp.set(ip, count + 1);
        ws.once('close', () => {
            const next = (this.socketsByIp.get(ip) || 1) - 1;
            if (next <= 0) this.socketsByIp.delete(ip);
            else this.socketsByIp.set(ip, next);
        });
        const state = { role: null, code: '', id: '', bucket: null };
        ws.maxMessageBytes = HELLO_MAX_BYTES; // raised once the socket is authenticated
        const helloTimer = setTimeout(() => {
            if (!state.role) this._reject(ws, 'hello_timeout');
        }, HELLO_TIMEOUT_MS);
        helloTimer.unref?.();
        ws.on('message', (data, isBinary) => {
            if (!state.role) {
                if (isBinary) { this._reject(ws, 'hello_required'); return; }
                clearTimeout(helloTimer);
                this._hello(ws, state, data);
                return;
            }
            const size = isBinary ? data.length : Buffer.byteLength(data);
            const within = state.bucket.take(size, this.now());
            const frame = isBinary ? decodeRelayFrame(data) : null;
            if (!within) {
                // Over budget: movement is shed; only a reliable flood ends the session,
                // because closing a host's socket ends the match for the whole room.
                if (state.bucket.bytes >= size && frame && isSuperseded(frame.kind, frame.payload)) {
                    state.bucket.bytes -= size;
                    this.dropped++;
                } else this._reject(ws, 'rate');
                return;
            }
            if (state.role === 'host') this._fromHost(state, data, frame);
            else this._fromClient(state, data, frame);
        });
        ws.once('close', () => {
            clearTimeout(helloTimer);
            if (state.role === 'host') {
                const room = this.rooms.get(state.code);
                if (room?.host === ws) {
                    this._closeRoom(state.code, 'host_left');
                    // Most likely a closed tab: the public list hides the lobby until the
                    // host re-registers or re-attaches (its keep-alive runs every 12 s).
                    const lobby = this.getLobby(state.code);
                    if (lobby) lobby.hostLost = true;
                }
            } else if (state.role === 'client') {
                const room = this.rooms.get(state.code);
                if (room?.clients.get(state.id) === ws) {
                    room.clients.delete(state.id);
                    this._sendControl(room.host, { t: 'close', id: state.id });
                }
            }
        });
    }

    _hello(ws, state, text) {
        let hello;
        try { hello = JSON.parse(String(text)); } catch { this._reject(ws, 'bad_hello'); return; }
        const code = String(hello?.code || '');
        if (hello?.t !== 'hello' || !CODE_PATTERN.test(code)) { this._reject(ws, 'bad_hello'); return; }
        const auth = this.resolveAuth(String(hello.token || ''));
        if (!auth) { this._reject(ws, 'unauthorized'); return; }
        const lobby = this.getLobby(code);
        if (!lobby) { this._reject(ws, 'lobby_unavailable'); return; }
        if (hello.role === 'host') {
            const proof = Buffer.from(String(hello.admissionToken || ''));
            const expected = Buffer.from(String(lobby.admissionToken || ''));
            if (lobby.ownerAccountId !== auth.account.id || !expected.length || expected.length !== proof.length
                || !crypto.timingSafeEqual(expected, proof)) {
                this._reject(ws, 'not_owner');
                return;
            }
            let room = this.rooms.get(code);
            if (!room && this.rooms.size >= MAX_ROOMS) { this._reject(ws, 'rate'); return; }
            if (room && room.host && room.host !== ws) {
                // Same owner re-attached (page reload / reconnect): the old host
                // socket and every client bound to it are stale.
                this._closeRoom(code, 'host_replaced');
                room = null;
            }
            room = { host: ws, ownerId: auth.account.id, clients: new Map() };
            this.rooms.set(code, room);
            lobby.hostLost = false;
            this._admit(ws, auth.account.id);
            Object.assign(state, { role: 'host', code, bucket: new TokenBucket(LIMITS.host, this.now()) });
            this._sendControl(ws, { t: 'ready', role: 'host', code });
            return;
        }
        if (hello.role !== 'client') { this._reject(ws, 'bad_hello'); return; }
        if (lobby.ranked === true && auth.guest === true) { this._reject(ws, 'account_required'); return; }
        const room = this.rooms.get(code);
        if (!room?.host || room.host.readyState !== 1) { this._reject(ws, 'no_host'); return; }
        if (room.clients.size >= MAX_CLIENTS_PER_ROOM) { this._reject(ws, 'full'); return; }
        const id = `relay-${crypto.randomBytes(8).toString('hex')}`;
        room.clients.set(id, ws);
        this._admit(ws, auth.account.id);
        Object.assign(state, { role: 'client', code, id, bucket: new TokenBucket(LIMITS.client, this.now()) });
        this._sendControl(ws, { t: 'ready', role: 'client', id, host: code });
        this._sendControl(room.host, { t: 'open', id, meta: sanitizeMeta(hello.meta) });
    }

    // One identity needs one socket, or two while an old connection times out. Closing
    // the oldest instead of refusing the newest never locks out a reconnecting player.
    _admit(ws, identity) {
        ws.maxMessageBytes = MAX_MESSAGE_BYTES;
        let sockets = this.socketsByIdentity.get(identity);
        if (!sockets) this.socketsByIdentity.set(identity, sockets = new Set());
        sockets.add(ws);
        ws.once('close', () => {
            sockets.delete(ws);
            if (!sockets.size && this.socketsByIdentity.get(identity) === sockets) this.socketsByIdentity.delete(identity);
        });
        if (sockets.size > MAX_SOCKETS_PER_IDENTITY) this._reject(sockets.values().next().value, 'replaced');
    }

    _forward(ws, id, frame) {
        if (!ws) return;
        if (ws.congested && isSuperseded(frame.kind, frame.payload)) { this.dropped++; return; }
        ws.send(encodeRelayFrame(frame.kind, id, frame.payload));
    }

    _fromClient(state, data, frame) {
        const room = this.rooms.get(state.code);
        if (!room) return;
        if (typeof data === 'string') {
            let message;
            try { message = JSON.parse(data); } catch { return; }
            if (message?.t === 'bye') room.clients.get(state.id)?.close(1000, 'bye');
            return;
        }
        if (!frame || frame.id) return;
        this._forward(room.host, state.id, frame);
    }

    _fromHost(state, data, frame) {
        const room = this.rooms.get(state.code);
        if (!room) return;
        if (typeof data === 'string') {
            let message;
            try { message = JSON.parse(data); } catch { return; }
            if (message?.t === 'close' && RELAY_ID_PATTERN.test(String(message.id || ''))) {
                const client = room.clients.get(message.id);
                if (client) {
                    room.clients.delete(message.id);
                    this._sendControl(client, { t: 'closed', reason: 'host_closed' });
                    client.close(1000, 'host_closed');
                }
            }
            return;
        }
        if (frame) this._forward(room.clients.get(frame.id), '', frame); // ids are server-issued map keys
    }

    _closeRoom(code, reason, closeCode = 1000) {
        const room = this.rooms.get(code);
        if (!room) return;
        this.rooms.delete(code);
        for (const client of room.clients.values()) {
            this._sendControl(client, { t: 'closed', reason });
            client.close(closeCode, reason);
        }
        room.clients.clear();
        if (room.host?.readyState === 1) {
            this._sendControl(room.host, { t: 'closed', reason });
            room.host.close(closeCode, reason);
        }
    }

    _sendControl(ws, message) {
        if (ws?.readyState === 1) ws.send(JSON.stringify(message));
    }

    _reject(ws, reason) {
        this._sendControl(ws, { t: 'error', reason });
        ws.close(1008, reason);
    }
}

module.exports = { LobbyRelay, TokenBucket, encodeRelayFrame, decodeRelayFrame, sanitizeMeta, isSuperseded, CODE_PATTERN, LIMITS, MAX_CLIENTS_PER_ROOM };
