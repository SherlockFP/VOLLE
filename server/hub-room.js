// hub-room.js — VOLLE City online: one always-open room per 24 players, run by
// the server over WebSocket (/api/hub). There is no player host, so nobody is
// thrown out when somebody leaves and guests can meet without WebRTC.
// The server owns names, presence fan-out (10 Hz), chat/emote limits, the Rally
// Court ball and the city's daily bests. All messages are small JSON texts.
'use strict';

const { TokenBucket } = require('./lobby-relay');

const MAX_PLAYERS = 24;
const MAX_ROOMS = 40;
const HELLO_TIMEOUT_MS = 5000;
const TICK_MS = 100;
const EMOTE_ID_PATTERN = /^[a-z]{1,16}$/;
const CALL_TTL_MS = 120000;
const BOUNDS = Object.freeze({ x: 80, y: 40, z: 72 });
const PACKET_LIMIT = Object.freeze({ messagesPerSecond: 30, burstMessages: 60, bytesPerSecond: 8192, burstBytes: 16384 });
const TALK_LIMIT = Object.freeze({ messagesPerSecond: .8, burstMessages: 4, bytesPerSecond: 4096, burstBytes: 4096 });

// Rally Court: same numbers as RALLY_COURT in js/social-lobby.js (tests compare them).
const RALLY = Object.freeze({ x: 20.5, z: 34, r: 8.5, reach: 3.4, open: .55, graceMs: 350 });
const COACH = 'coach';

const round = value => Math.round(value * 100) / 100;
const cleanText = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f]/g, ' ').trim().slice(0, max);

class HubRoom {
    constructor({ getLobby, now, random }) {
        this.getLobby = getLobby;
        this.now = now;
        this.random = random;
        this.players = new Map(); // id -> { id, name, skin, accountId, ws, p, dirty }
        this.rally = null;
        this.call = null;
        this.bests = {};
        this.bestDay = '';
        this._timers = new Set();
    }

    send(player, message) { player.ws.send(JSON.stringify(message)); }

    broadcast(message, exceptId = '') {
        const text = JSON.stringify(message);
        for (const player of this.players.values()) if (player.id !== exceptId) player.ws.send(text);
    }

    join(player) {
        for (const other of [...this.players.values()]) {
            if (other.accountId === player.accountId) { this.leave(other.id); other.ws.close(1000, 'replaced'); }
        }
        this.broadcast({ t: 'join', id: player.id, name: player.name, skin: player.skin });
        this.players.set(player.id, player);
        this.send(player, {
            t: 'welcome', id: player.id, name: player.name,
            players: [...this.players.values()].filter(p => p !== player).map(({ id, name, skin, p }) => ({ id, name, skin, p })),
            bests: this.dailyBests(),
            call: this.liveCall()
        });
    }

    leave(id) {
        if (!this.players.delete(id)) return;
        this.broadcast({ t: 'leave', id });
        if (!this.players.size) this.dispose();
    }

    tick() {
        const moved = [];
        for (const player of this.players.values()) {
            if (!player.dirty) continue;
            player.dirty = false;
            moved.push([player.id, ...player.p]);
        }
        if (moved.length) this.broadcast({ t: 's', s: moved });
    }

    liveCall() {
        if (this.call && (this.now() - this.call.at > CALL_TTL_MS || !this.getLobby(this.call.code))) this.call = null;
        return this.call && { code: this.call.code, name: this.call.name, by: this.call.by };
    }

    dailyBests() {
        const day = new Date(this.now()).toISOString().slice(0, 10);
        if (day !== this.bestDay) { this.bestDay = day; this.bests = {}; }
        return this.bests;
    }

    recordBest(kind, value, name) {
        const bests = this.dailyBests();
        const old = bests[kind]?.v;
        const record = !Number.isFinite(old) || (kind === 'rooftop' ? value < old : value > old);
        if (record) bests[kind] = { v: value, name };
        this.broadcast({ t: 'best', k: kind, v: value, name, record, bests });
    }

    message(player, m) {
        switch (m?.t) {
            case 's': {
                const p = Array.isArray(m.p) && m.p.length === 4 ? m.p.map(Number) : null;
                if (!p || !p.every(Number.isFinite) || Math.abs(p[0]) > BOUNDS.x || Math.abs(p[1]) > BOUNDS.y || Math.abs(p[2]) > BOUNDS.z) return;
                player.p = p.map(round);
                player.dirty = true;
                return;
            }
            case 'c': {
                const text = cleanText(m.m, 120);
                if (text && player.talk.take(1, this.now())) this.broadcast({ t: 'c', id: player.id, name: player.name, m: text }, player.id);
                return;
            }
            case 'e':
                if (typeof m.e === 'string' && EMOTE_ID_PATTERN.test(m.e) && player.talk.take(1, this.now())) this.broadcast({ t: 'e', id: player.id, e: m.e }, player.id);
                return;
            case 'best': {
                const v = Number(m.v);
                if (m.k === 'gallery' && Number.isInteger(v) && v > 0 && v <= 30000) this.recordBest('gallery', v, player.name);
                else if (m.k === 'rooftop' && v >= 5 && v <= 150) this.recordBest('rooftop', round(v), player.name);
                return;
            }
            case 'call': {
                const code = String(m.code || '');
                const lobby = this.getLobby(code);
                if (!lobby || lobby.ownerAccountId !== player.accountId) return;
                this.call = { code, name: player.name, by: player.id, at: this.now() };
                this.broadcast({ t: 'call', call: this.liveCall() }, player.id);
                return;
            }
            case 'hit': this.hit(player, Number(m.ry) || 0);
        }
    }

    // --- Rally Court: keep the ball in the air together. The receiver is the
    // other player closest to the hitter's aim; a player alone rallies with the
    // coach. Longer rallies fly faster and wider.
    onCourt(player) {
        return Boolean(player.p) && player.p[1] < 5 && Math.hypot(player.p[0] - RALLY.x, player.p[2] - RALLY.z) <= RALLY.r + 1;
    }

    hit(player, ry) {
        if (!this.onCourt(player)) return;
        const ball = this.rally;
        if (ball) {
            const k = (this.now() - ball.at) / ball.ms;
            if (k < RALLY.open || ball.by === player.id || Math.hypot(player.p[0] - ball.to[0], player.p[2] - ball.to[1]) > RALLY.reach) return;
            ball.names.add(player.name);
        }
        const others = [...this.players.values()].filter(p => p !== player && this.onCourt(p));
        const aim = p => Math.cos(Math.atan2(player.p[0] - p.p[0], player.p[2] - p.p[2]) - ry);
        const receiver = others.sort((a, b) => aim(b) - aim(a))[0] || null;
        this.launch(player.id, [player.p[0], player.p[2]], receiver, ball ? ball.n + 1 : 0, ball?.names || new Set([player.name]));
    }

    launch(by, from, receiver, n, names) {
        const ms = Math.round(Math.max(1150, 2300 - n * 35));
        const spread = Math.min(4.5, 1 + n * .12);
        const angle = this.random() * Math.PI * 2;
        const base = receiver ? [receiver.p[0], receiver.p[2]] : [2 * RALLY.x - from[0], 2 * RALLY.z - from[1]];
        let dx = base[0] + Math.cos(angle) * spread - RALLY.x;
        let dz = base[1] + Math.sin(angle) * spread - RALLY.z;
        const out = Math.max(1, Math.hypot(dx, dz) / (RALLY.r - 1));
        dx /= out; dz /= out;
        this._clearTimers();
        this.rally = { n, by, from, to: [round(RALLY.x + dx), round(RALLY.z + dz)], ms, at: this.now(), names };
        const rally = this.rally;
        this.broadcast({ t: 'r', n, by, f: from.map(round), to: rally.to, ms, w: receiver ? receiver.id : COACH });
        if (receiver) this._later(ms + RALLY.graceMs, () => this.drop());
        else this._later(ms * .92, () => {
            const next = [...this.players.values()].filter(p => this.onCourt(p));
            if (next.length) this.launch(COACH, rally.to, next[Math.floor(this.random() * next.length)], n + 1, names);
            else this.drop();
        });
    }

    drop() {
        const ball = this.rally;
        this._clearTimers();
        this.rally = null;
        if (!ball) return;
        this.broadcast({ t: 'r', over: true, n: ball.n });
        if (ball.n >= 5) this.recordBest('rally', ball.n, cleanText([...ball.names].join(' + '), 60));
    }

    _later(ms, fn) {
        const timer = setTimeout(() => { this._timers.delete(timer); fn(); }, ms);
        timer.unref?.();
        this._timers.add(timer);
    }

    _clearTimers() {
        for (const timer of this._timers) clearTimeout(timer);
        this._timers.clear();
    }

    dispose() { this._clearTimers(); this.rally = null; }
}

class HubServer {
    constructor({ resolveAuth, getLobby, addFriend = () => 'unavailable', now = () => Date.now(), random = Math.random }) {
        Object.assign(this, { resolveAuth, getLobby, addFriend, now, random });
        this.rooms = [];
        this._nextId = 1;
        this._tick = setInterval(() => { for (const room of this.rooms) room.tick(); }, TICK_MS);
        this._tick.unref?.();
    }

    playerCount() { return this.rooms.reduce((sum, room) => sum + room.players.size, 0); }

    close() {
        clearInterval(this._tick);
        for (const room of this.rooms) {
            room.dispose();
            for (const player of room.players.values()) player.ws.close(1001, 'server_shutdown');
        }
    }

    handle(ws) {
        let player = null;
        let room = null;
        const bucket = new TokenBucket(PACKET_LIMIT, this.now());
        const timer = setTimeout(() => { if (!player) ws.close(1008, 'hello_timeout'); }, HELLO_TIMEOUT_MS);
        timer.unref?.();
        ws.on('message', (data, isBinary) => {
            if (isBinary || !bucket.take(Buffer.byteLength(data), this.now())) { ws.close(1008, isBinary ? 'text_only' : 'rate'); return; }
            let m;
            try { m = JSON.parse(data); } catch { ws.close(1008, 'bad_json'); return; }
            if (player) {
                if (m?.t === 'friend') this._friend(room, player, String(m.id || ''));
                else room.message(player, m);
                return;
            }
            const auth = m?.t === 'hello' ? this.resolveAuth(String(m.token || '')) : null;
            if (!auth) { ws.close(1008, 'unauthorized'); return; }
            // An account's old socket (dead phone connection) is replaced in its own room.
            room = this.rooms.find(r => [...r.players.values()].some(p => p.accountId === auth.account.id))
                || this.rooms.find(r => r.players.size < MAX_PLAYERS);
            if (!room) {
                if (this.rooms.length >= MAX_ROOMS) { ws.close(1013, 'full'); return; }
                this.rooms.push(room = new HubRoom(this));
            }
            clearTimeout(timer);
            player = {
                id: `h${this._nextId++}`, name: auth.account.username, accountId: auth.account.id, guest: auth.guest === true,
                skin: Math.max(0, Math.min(3, Math.floor(Number(m.skin) || 0))), ws, p: null, dirty: false,
                talk: new TokenBucket(TALK_LIMIT, this.now())
            };
            room.join(player);
        });
        ws.once('close', () => { clearTimeout(timer); if (player) room.leave(player.id); });
    }

    _friend(room, player, id) {
        const target = room.players.get(id);
        if (!target || target === player || !player.talk.take(1, this.now())) return;
        const state = player.guest || target.guest ? 'guest' : this.addFriend(player.accountId, target.accountId);
        room.send(player, { t: 'friend', name: target.name, state });
    }
}

module.exports = { HubServer, RALLY, MAX_PLAYERS, CALL_TTL_MS };
