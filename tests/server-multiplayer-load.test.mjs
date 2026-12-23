// Server side of multiplayer under stress: slow peers, floods, shared addresses,
// abandoned lobbies and deploys. Load numbers come from scripts/load-relay.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { RelayHostLink, connectRelayClient, encodeRelayPayload } from '../js/relay-transport.js';
import { encodePositionQ, encodeBallQ, encodeBotSync, encodePositionBatch } from '../js/net-codec.js';

const require = createRequire(import.meta.url);
const root = path.join(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'volle-server-load-'));
process.env.DATA_DIR = dataDir;
const { encodeFrame, WebSocketConnection } = require('../server/ws.js');
const { LobbyRelay, LIMITS, isSuperseded } = require('../server/lobby-relay.js');
const { clientAddress, normalizeAddress } = require('../server/client-address.js');
const { saveLobbyHandoff, takeLobbyHandoff } = require('../server/lobby-handoff.js');
const { server, accounts, lobbies, lobbyRelay, lobbyGuests } = require('../server.js');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let baseUrl;
let relayUrl;

async function api(pathname, { token = '', method = 'GET', body, base = baseUrl } = {}) {
    const response = await fetch(base + pathname, {
        method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json().catch(() => ({})) };
}
async function waitFor(predicate, timeoutMs = 5000) {
    for (const started = Date.now(); Date.now() - started < timeoutMs; await sleep(10)) if (predicate()) return;
    assert.fail('timed out');
}
async function hostLobby(code, token = lobbyGuests.issue().guestToken, urls = { base: baseUrl, url: relayUrl }) {
    const hosted = await api('/api/lobbies', { token, method: 'POST', body: { code }, base: urls.base });
    assert.equal(hosted.status, 200, JSON.stringify(hosted.body));
    const link = new RelayHostLink({ url: urls.url, code, token, admissionToken: hosted.body.admissionToken });
    await link.connect();
    return { link, token, admissionToken: hosted.body.admissionToken };
}

const MOVE = { seq: 7, t: 5000, x: 1, y: 2, z: 3, ry: 1, ax: 0, ay: 0, az: 1, vx: 4, vy: 0, vz: 1 };
const BALL = { seq: 1, t: 5000, x: 1, y: 2, z: 3, vx: 9, vy: 0, vz: 1, speed: 9, active: true, state: 'rally' };

test.before(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    relayUrl = `ws://127.0.0.1:${server.address().port}/api/relay`;
});
test.after(async () => {
    lobbyRelay.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
});

test('only packets the next one replaces count as superseded', () => {
    const bytes = value => Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    const json = value => Buffer.from(JSON.stringify(value));
    assert.equal(isSuperseded(1, bytes(encodePositionQ(MOVE))), true);
    for (const extra of [{ hp: 40 }, { alive: false }, { team: 'red' }, { name: 'A' }, { charId: 'c' }, { knifeId: 'k' }, { playerId: 'p' }]) {
        assert.equal(isSuperseded(1, bytes(encodePositionQ({ ...MOVE, ...extra }))), false, JSON.stringify(extra));
    }
    assert.equal(isSuperseded(1, bytes(encodeBallQ(BALL, { meta: false }))), true);
    assert.equal(isSuperseded(1, bytes(encodeBallQ(BALL))), false, 'target / skin change');
    assert.equal(isSuperseded(1, bytes(encodeBallQ({ ...BALL, active: false }, { meta: false }))), false, 'ball went dead');
    assert.equal(isSuperseded(1, bytes(encodeBotSync([{ name: 'Bot', ...MOVE }], 5000))), true);
    assert.equal(isSuperseded(1, bytes(encodePositionBatch([{ netId: 1, ...MOVE }]))), true);
    assert.equal(isSuperseded(0, json({ type: 'position', playerId: 'p', peerId: 'q', ...MOVE })), true);
    assert.equal(isSuperseded(0, json({ type: 'position', playerId: 'p', hp: 0, ...MOVE })), false);
    assert.equal(isSuperseded(0, json({ type: 'hit', target: 'p' })), false);
    assert.equal(isSuperseded(0, json({ type: 'chat', text: '"type":"position"' })), false);
    assert.equal(isSuperseded(1, Buffer.alloc(0)), false);
});

test('ws: frames survive any split of the byte stream', async () => {
    const socket = Object.assign(new EventEmitter(), { write: () => true, cork() {}, uncork() {}, end() {}, destroy() {} });
    const ws = new WebSocketConnection(socket, { pingIntervalMs: 0 });
    const got = [];
    ws.on('message', data => got.push(data));
    const big = Buffer.alloc(70000, 7);
    const stream = Buffer.concat([
        encodeFrame(1, Buffer.from('hello'), { mask: true }), encodeFrame(2, Buffer.alloc(300, 1), { mask: true }), encodeFrame(2, big, { mask: true }), encodeFrame(1, Buffer.from('end'), { mask: true })
    ]);
    for (let i = 0; i < stream.length; i++) socket.emit('data', stream.subarray(i, i + 1));
    assert.deepEqual([got.length, got[0], got[1].length, got[2].equals(big), got[3]], [4, 'hello', 300, true, 'end']);
    got.length = 0;
    for (let i = 0; i < stream.length; i += 7) socket.emit('data', stream.subarray(i, i + 7));
    assert.equal(got.length, 4);
    ws.terminate();
});

test('a stalled client gets no stale movement but every reliable message', async () => {
    const { link } = await hostLobby('stalled-room');
    let hostSide;
    link.on('connection', conn => { hostSide = conn; });
    // A raw socket that never answers pings looks exactly like a stalled phone link.
    const socket = net.connect(server.address().port, '127.0.0.1');
    socket.write('GET /api/relay HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\nSec-WebSocket-Version: 13\r\n\r\n');
    let received = Buffer.alloc(0);
    socket.on('data', chunk => { received = Buffer.concat([received, chunk]); });
    await waitFor(() => received.includes('\r\n\r\n'));
    socket.write(encodeFrame(1, Buffer.from(JSON.stringify({ t: 'hello', role: 'client', code: 'stalled-room', token: lobbyGuests.issue().guestToken })), { mask: true }));
    await waitFor(() => hostSide?.open);

    hostSide.send(encodePositionQ(MOVE));
    await sleep(1700);
    received = Buffer.alloc(0);
    const droppedBefore = lobbyRelay.dropped;
    for (let i = 0; i < 20; i++) {
        hostSide.send(encodePositionQ(MOVE));
        hostSide.send({ type: 'hit', n: i });
    }
    await waitFor(() => received.includes('"n":19'));
    assert.equal(lobbyRelay.dropped - droppedBefore, 20);
    assert.equal(received.toString().match(/"type":"hit"/g).length, 20);

    socket.write(encodeFrame(0xA, Buffer.alloc(0), { mask: true })); // the link recovered
    await sleep(50);
    received = Buffer.alloc(0);
    hostSide.send(encodePositionQ(MOVE));
    await waitFor(() => received.length > 20);
    assert.equal(lobbyRelay.dropped - droppedBefore, 20);
    socket.destroy();
    link.close();
});

test('a host over its message budget sheds movement and keeps the room; a reliable flood is refused', () => {
    const relay = new LobbyRelay({ now: () => 1000, resolveAuth: () => ({ account: { id: 'host' } }), getLobby: () => ({ ownerAccountId: 'host', admissionToken: 't' }) });
    const ws = Object.assign(new EventEmitter(), { readyState: 1, sent: [], send(data) { this.sent.push(data); }, close() { this.readyState = 2; } });
    relay.handle(ws, 'ip');
    ws.emit('message', JSON.stringify({ t: 'hello', role: 'host', code: 'c', token: 'x', admissionToken: 't' }), false);
    const move = Buffer.from(encodeRelayPayload('relay-0123456789abcdef', encodePositionQ(MOVE)));
    for (let i = 0; i < LIMITS.host.burstMessages + 50; i++) ws.emit('message', move, true);
    assert.equal(ws.readyState, 1);
    assert.equal(relay.stats().dropped, 50);
    ws.emit('message', Buffer.from(encodeRelayPayload('relay-0123456789abcdef', { type: 'hit' })), true);
    assert.equal(ws.readyState, 2);
    ws.emit('close');
    relay.close();
});

test('one identity cannot pile up relay sockets, and the newest connection wins', async () => {
    const { link } = await hostLobby('pile-room');
    const token = lobbyGuests.issue().guestToken;
    const conns = [];
    for (let i = 0; i < 8; i++) conns.push(await connectRelayClient({ url: relayUrl, code: 'pile-room', token }));
    await waitFor(() => conns.filter(conn => conn.open).length === 6);
    assert.deepEqual(conns.map(conn => conn.open), [false, false, true, true, true, true, true, true]);
    link.close();
});

test('an unauthenticated socket cannot send a large hello', async () => {
    const ws = new WebSocket(relayUrl);
    await new Promise(resolve => { ws.onopen = resolve; });
    const closed = new Promise(resolve => { ws.onclose = resolve; });
    ws.send('x'.repeat(9000));
    assert.equal((await closed).code, 1009);
});

test('a lobby whose host vanished leaves the public list at once and returns when the host does', async () => {
    const listed = async () => (await api('/api/lobbies')).body.some(lobby => lobby.code === 'ghost-room');
    const { link, token } = await hostLobby('ghost-room');
    assert.equal(await listed(), true);
    link.close();
    await waitFor(() => lobbies.get('ghost-room').hostLost === true);
    assert.equal(await listed(), false);
    await api('/api/lobbies', { token, method: 'POST', body: { code: 'ghost-room' } });
    assert.equal(await listed(), true);
    const [record] = (await api('/api/lobbies')).body;
    assert.equal('hostLost' in record || 'ownerAddress' in record, false);
});

test('lobby records are bounded, typed and cannot be squatted by one owner', async () => {
    const token = lobbyGuests.issue().guestToken;
    const post = body => api('/api/lobbies', { token, method: 'POST', body });
    assert.equal((await post({ code: { evil: 1 } })).status, 400);
    assert.equal((await post({ code: 'x'.repeat(200) })).status, 400);
    await post({ code: 'typed-room', name: `<b>${'n'.repeat(500)}`, players: '<img>', map: { a: 1 }, mode: 7 });
    const record = lobbies.get('typed-room');
    assert.equal(record.name.length, 40);
    assert.deepEqual([record.players, record.map, record.mode], [1, 'Unknown', 'Classic']);
    for (let i = 0; i < 5; i++) await post({ code: `squat-${i}` });
    const mine = [...lobbies.values()].filter(lobby => lobby.ownerAccountId === record.ownerAccountId).map(lobby => lobby.code);
    assert.deepEqual(mine, ['squat-2', 'squat-3', 'squat-4']);
});

test('a social hub cannot be taken over by another account', async () => {
    const [a, b] = await Promise.all(['HubOwner', 'HubThief'].map(name => accounts.register(name, 'hunter22x', `${name}@example.com`)));
    const post = (token, code) => api('/api/social-hubs', { token, method: 'POST', body: { code, mapId: 'plaza' } });
    assert.equal((await post(a.sessionToken, 'hub-1')).status, 200);
    assert.equal((await post(b.sessionToken, 'hub-1')).status, 404);
    assert.equal((await post(a.sessionToken, 'hub-2')).status, 200);
    assert.deepEqual((await api('/api/social-hubs')).body.map(hub => hub.code), ['hub-2']);
});

test('players behind one address do not share a rate limit; guessing passwords stays per address', async () => {
    const [a, b] = await Promise.all(['NatOne', 'NatTwo'].map(name => accounts.register(name, 'hunter22x', `${name}@example.com`)));
    const poll = async token => (await api('/api/social/me', { token })).status;
    for (let i = 0; i < 60; i++) assert.equal(await poll(a.sessionToken), 200);
    assert.equal(await poll(a.sessionToken), 429);
    assert.equal(await poll(b.sessionToken), 200);
    const logins = [];
    for (let i = 0; i < 11; i++) logins.push((await api('/api/account/login', { method: 'POST', token: i % 2 ? a.sessionToken : b.sessionToken, body: { username: 'NatOne', password: `guess-${i}xx` } })).status);
    assert.equal(logins.at(-1), 429);
    assert.equal((await api('/api/account/me', { token: b.sessionToken })).status, 200, 'a failed login does not block signed-in players');
});

test('client address: proxy headers count only behind a proxy, and cannot be forged', () => {
    const req = { socket: { remoteAddress: '::ffff:10.0.0.7' }, headers: { 'x-forwarded-for': '6.6.6.6, 203.0.113.9', 'cf-connecting-ip': '198.51.100.4' } };
    assert.equal(clientAddress(req, 'direct'), '10.0.0.7');
    assert.equal(clientAddress(req, 'render'), '198.51.100.4');
    assert.equal(clientAddress(req, 'forwarded'), '203.0.113.9', 'the entry the proxy itself appended');
    assert.equal(clientAddress({ socket: req.socket, headers: {} }, 'forwarded'), '10.0.0.7');
    assert.equal(normalizeAddress('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64');
    assert.equal(normalizeAddress('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee'), '2001:db8:1:2::/64');
    assert.equal(normalizeAddress('2001:db8::5'), '2001:db8:0:0::/64');
    assert.equal(normalizeAddress('::1'), '0:0:0:0::/64');
    assert.equal(normalizeAddress(undefined), 'unknown');
});

test('lobby handoff: single use, short-lived, damage-tolerant', t => {
    const file = path.join(dataDir, 'handoff-unit.json');
    const lobby = { code: 'x', memberProfileIds: new Set(['a', 'b']), lastSeen: 1 };
    saveLobbyHandoff(file, [lobby], 1000);
    const [restored] = takeLobbyHandoff(file, 2000);
    assert.deepEqual([[...restored.memberProfileIds], restored.guestMemberIds.size, restored.lastSeen, restored.hostLost], [['a', 'b'], 0, 2000, true]);
    assert.deepEqual(takeLobbyHandoff(file, 2000), []);
    saveLobbyHandoff(file, [lobby], 1000);
    assert.deepEqual(takeLobbyHandoff(file, 1000 + 6 * 60 * 1000), []);
    t.mock.method(console, 'error', () => {});
    fs.writeFileSync(file, '{broken');
    assert.deepEqual(takeLobbyHandoff(file), []);
    assert.equal(fs.existsSync(file), false);
});

test('deploy: relay players are told, the process exits cleanly, and the lobby survives the restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volle-deploy-'));
    const start = async () => {
        const child = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: '0', DATA_DIR: dir, LOBBY_GUEST_SECRET: 's'.repeat(32) }, stdio: ['ignore', 'pipe', 'ignore'] });
        let out = '';
        child.stdout.on('data', chunk => { out += chunk; });
        await waitFor(() => /port \d+/.test(out), 15000);
        const port = /port (\d+)/.exec(out)[1];
        return { child, base: `http://127.0.0.1:${port}`, url: `ws://127.0.0.1:${port}/api/relay` };
    };
    let live = await start();
    try {
        const [hostGuest, joiner] = [0, 1].map(() => fetch(`${live.base}/api/lobbies/guest-session`, { method: 'POST', body: '{}' }).then(r => r.json()));
        const { link, token, admissionToken } = await hostLobby('deploy-room', (await hostGuest).guestToken, live);
        const joinToken = (await joiner).guestToken;
        assert.equal((await api('/api/lobbies/deploy-room/join', { base: live.base, token: joinToken, method: 'POST', body: { admissionToken } })).status, 200);
        const client = new WebSocket(live.url);
        const messages = [];
        client.onmessage = event => messages.push(JSON.parse(event.data));
        await new Promise(resolve => { client.onopen = resolve; });
        client.send(JSON.stringify({ t: 'hello', role: 'client', code: 'deploy-room', token: joinToken }));
        await waitFor(() => messages.length === 1);
        const closed = new Promise(resolve => { client.onclose = resolve; });
        const exited = new Promise(resolve => live.child.once('exit', resolve));
        const stopping = Date.now();
        live.child.kill('SIGTERM');
        assert.equal((await closed).code, 1012);
        assert.deepEqual(messages.at(-1), { t: 'closed', reason: 'server_shutdown' });
        assert.equal(await exited, 0);
        assert.ok(Date.now() - stopping < 4500, 'does not wait for the forced exit');
        link.close();

        live = await start();
        assert.deepEqual((await api('/api/lobbies', { base: live.base })).body, [], 'hidden until the host is back');
        const again = new RelayHostLink({ url: live.url, code: 'deploy-room', token, admissionToken });
        await again.connect(); // same admission token: no re-registration needed first
        const back = (await api('/api/lobbies', { base: live.base })).body;
        assert.deepEqual(back.map(lobby => lobby.code), ['deploy-room']);
        const repeated = await api('/api/lobbies', { base: live.base, token, method: 'POST', body: { code: 'deploy-room' } });
        assert.equal(repeated.body.admissionToken, admissionToken);
        again.close();
    } finally {
        live.child.kill('SIGKILL');
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
