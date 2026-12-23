// Room codes, invite links and hosting / joining without the PeerJS broker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRoomId, displayRoomCode, inviteUrl, parseRoomCode } from '../js/lobby-browser.js';
import { Network } from '../js/network.js';

const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');

test('room codes are short, typeable and accepted in every form a friend may paste', () => {
    const id = createRoomId();
    const code = displayRoomCode(id);
    assert.match(code, /^[2-9A-HJKMNP-Z]{6}$/);
    assert.notEqual(createRoomId(), createRoomId());
    const link = inviteUrl(id, 'https://volle.example/play/?debug=1#x');
    assert.equal(link, `https://volle.example/play/?join=${code}`);
    for (const input of [code, code.toLowerCase(), ` ${code}\n`, `${code.slice(0, 3)} ${code.slice(3)}`, id, link, `Come play! ${link} now`]) {
        assert.equal(parseRoomCode(input), id, JSON.stringify(input));
    }
    // Ids without our prefix (self-hosted or older builds) keep working as they are.
    const uuid = '0c24356b-d4c2-4053-bc6a-a353e0b4d731';
    assert.equal(parseRoomCode(uuid), uuid);
    assert.equal(displayRoomCode(uuid), uuid);
    assert.equal(displayRoomCode('LOCAL'), 'LOCAL');
    assert.equal(parseRoomCode(null), '');
    assert.equal(parseRoomCode('https://volle.example/?join=%E0%A4%A'), '');
});

class BlockedPeer {
    constructor() { this.handlers = {}; setTimeout(() => this.emit('error', new Error('broker blocked')), 0); }
    on(type, handler) { (this.handlers[type] ||= []).push(handler); return this; }
    off() {}
    emit(type, value) { for (const handler of this.handlers[type] || []) handler(value); }
    destroy() { this.emit('close'); }
}

function blockedNetwork(t) {
    const saved = { Peer: globalThis.Peer, WebSocket: globalThis.WebSocket, fetch: globalThis.fetch };
    t.after(() => Object.assign(globalThis, saved));
    globalThis.Peer = BlockedPeer;
    globalThis.WebSocket ||= class {};
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ iceServers: [], relay: true }) });
    const network = new Network({});
    network.relayAuthProvider = async () => 'token';
    return network;
}

test('with the broker blocked a lobby host continues on the server relay; other callers still fail', async t => {
    const network = blockedNetwork(t);
    const code = await network.hostGame('Host', { relayFallback: true });
    assert.match(displayRoomCode(code), /^[A-Z0-9]{6}$/);
    assert.equal(network.isHost, true);
    assert.equal(network.connected, true);
    network.disconnect();
    await assert.rejects(network.hostGame('Hub host'), /broker blocked/);
    assert.equal(network.isHost, false);
});

test('with the broker blocked a join goes straight to the relay', async t => {
    const network = blockedNetwork(t);
    const relayed = { _relay: true, peer: 'volle-ABC234', on() {}, close() {}, send() {}, open: true, metadata: {} };
    network._connectHostRelay = async room => { assert.equal(room, 'volle-ABC234'); return relayed; };
    network.setupDataHandlers = () => {};
    const started = Date.now();
    await network.joinGame('volle-ABC234', 'Friend');
    assert.equal(network.hostConn, relayed);
    assert.ok(Date.now() - started < 2000, 'no 8 s direct-connection wait');

    // Neither the failed dial nor a link that was replaced may start a rival session.
    let reconnects = 0;
    network._scheduleReconnect = () => { reconnects++; };
    network._hostConnClosed('volle-ABC234', { stale: true });
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(reconnects, 0);
    assert.equal(network.hostConn, relayed);
    network._hostConnClosed('volle-ABC234', relayed);
    assert.equal(reconnects, 1);
    network.connections.clear();
    network.disconnect();
});

test('disconnect() during a dial settles the join at once instead of holding the next one', async t => {
    const network = blockedNetwork(t);
    globalThis.Peer = class extends BlockedPeer {
        constructor(id) { super(); this.id = id; setTimeout(() => this.emit('open', id), 0); }
        connect() { return { on() {}, close() {} }; }
        emit(type, value) { if (type !== 'error') super.emit(type, value); }
    };
    network.onJoinProgress = stage => { if (stage === 'connecting') setTimeout(() => network.disconnect(), 0); };
    await assert.rejects(network.joinGame('volle-ABC234', 'Friend'), { code: 'cancelled' });
});

test('an invite link joins as a guest without the account wall and never blocks on alert()', () => {
    assert.match(main, /_pendingInviteCode = parseRoomCode\(new URLSearchParams\(location\.search\)\.get\('join'\)\)/);
    assert.match(main, /!restored\.ok && this\._pendingInviteCode && !account\.isLoggedIn\(\)\) \{[\s\S]{0,160}?this\._enterGuestMode\(\)/);
    assert.match(main, /navigator\.share\(\{ title: 'VOLLE'/);
    assert.doesNotMatch(main, /[^.\w]alert\(/);
});

test('joining a running match keeps the lobby screen off the live game', () => {
    assert.match(main, /if \(\[STATES\.MENU, STATES\.LOBBY\]\.includes\(this\.game\.state\)\) this\.ui\.showScreen\('lobby'\);/);
});

test('a closing host does not re-list the lobby it just deleted', () => {
    const host = main.slice(main.indexOf('async _doHostGame('), main.indexOf('_openLocalLobbyFallback(reasonKey)'));
    const leave = host.slice(host.indexOf('this.network.onPlayerLeave ='));
    assert.ok(leave.indexOf('if (!this._lobbyCode) return;') < leave.indexOf('this._registerLobby('));
    assert.ok(leave.indexOf('if (!this._lobbyCode) return;') > 0);
});
