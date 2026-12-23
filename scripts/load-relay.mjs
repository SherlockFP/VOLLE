// load-relay.mjs — load test for the WebSocket lobby relay and the lobby API.
//
//   node scripts/load-relay.mjs [--rooms 50] [--players 8] [--seconds 20] [--port 8661]
//                               [--hz 30] [--pollers 100] [--pid <server pid>]
//
// Starts its own server.js with a throwaway DATA_DIR unless --pid names one that is
// already running on --port. Every player is a guest with its own loopback source
// address (Linux), and every client of a room is relayed: the worst case, real rooms
// relay only the players whose WebRTC failed. Per room the host sends what
// js/network.js sends: ball + own position to each client, and every other player's
// position as JSON; each client sends its position. Reliable JSON messages carry a
// per-link sequence number, so any loss or reordering is counted.
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { parseArgs } from 'node:util';

const require = createRequire(import.meta.url);
const { encodeFrame, WebSocketConnection } = require('../server/ws.js');
const { encodeRelayFrame, decodeRelayFrame } = require('../server/lobby-relay.js');
const { values } = parseArgs({ options: {
    rooms: { type: 'string', default: '50' }, players: { type: 'string', default: '8' },
    seconds: { type: 'string', default: '20' }, port: { type: 'string', default: '8661' },
    hz: { type: 'string', default: '30' }, pollers: { type: 'string', default: '100' }, pid: { type: 'string' }
} });
const [ROOMS, PLAYERS, SECONDS, PORT, HZ, POLLERS] = ['rooms', 'players', 'seconds', 'port', 'hz', 'pollers'].map(key => Number(values[key]));
const root = path.join(import.meta.dirname, '..');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let pid = Number(values.pid) || 0;
let child = null;
let dataDir = '';
if (!pid) {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'volle-load-'));
    child = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir }, stdio: ['ignore', 'ignore', 'inherit'] });
    pid = child.pid;
}

let nextAddress = 0;
const newAddress = () => { nextAddress++; return `127.1.${nextAddress >> 8}.${(nextAddress & 255) || 255}`; };

function api(method, url, { token, body, from } = {}) {
    return new Promise((resolve, reject) => {
        const started = performance.now();
        const req = http.request({ host: '127.0.0.1', port: PORT, path: url, method, localAddress: from, headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' } }, res => {
            let text = '';
            res.on('data', chunk => { text += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, ms: performance.now() - started, body: JSON.parse(text || 'null') }));
        });
        req.on('error', reject);
        req.end(body ? JSON.stringify(body) : undefined);
    });
}

function connect(from, hello, onFrame, onControl) {
    return new Promise((resolve, reject) => {
        const socket = net.connect({ port: PORT, host: '127.0.0.1', localAddress: from });
        socket.on('error', reject);
        socket.write(`GET /api/relay HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
        socket.once('data', first => {
            const end = first.indexOf('\r\n\r\n') + 4;
            const ws = new WebSocketConnection(socket, { requireMask: false, pingIntervalMs: 0 });
            ws._write = (opcode, payload) => socket.write(encodeFrame(opcode, payload, { mask: true }));
            ws.on('message', (data, binary) => {
                if (binary) { onFrame(decodeRelayFrame(data)); return; }
                const message = JSON.parse(data);
                if (message.t === 'ready') resolve(ws);
                else if (message.t === 'error') reject(new Error(`relay refused: ${message.reason}`));
                else onControl?.(message);
            });
            ws.once('close', () => { ws.closedAt = performance.now(); });
            ws.send(JSON.stringify(hello));
            if (first.length > end) ws._onData(first.subarray(end));
        });
    });
}

const latency = [];
const counts = { hotSent: 0, hotReceived: 0, reliableSent: 0, reliableReceived: 0, outOfOrder: 0, closed: 0 };
const stamp = () => Math.round(performance.now() * 100) >>> 0; // 10 us units

function positionPacket() { // POS_Q (js/net-codec.js): flags VEL|TIME|AIM, 27 bytes
    const packet = Buffer.alloc(27);
    packet[0] = 4;
    packet.writeUInt16BE(1 | 1024 | 2048, 1);
    packet.writeUInt32BE(stamp(), 5);
    return packet;
}
function ballPacket() { // BALL_Q: flags ACTIVE|TIME, 31 bytes
    const packet = Buffer.alloc(31);
    packet[0] = 5;
    packet[1] = 1 | 32;
    packet.writeUInt32BE(stamp(), 4);
    return packet;
}
const forwardedPacket = () => Buffer.from(JSON.stringify({
    type: 'position', seq: 1234, x: 1.2345, y: 1.7031, z: -8.2031, ry: 1.23456789, ax: 0.123456789, ay: 0.01234567, az: 0.98765432,
    vx: 5.234375, vy: 0, vz: -3.140625, playerId: 'player-0123456789abcdef0123', peerId: 'relay-0123456789abcdef', at: stamp()
}));

function receive(link) {
    return frame => {
        const { kind, payload } = frame;
        if (kind === 1) {
            counts.hotReceived++;
            latency.push((stamp() - payload.readUInt32BE(payload[0] === 5 ? 4 : 5)) / 100);
            return;
        }
        const message = JSON.parse(payload);
        if (message.type === 'position') {
            counts.hotReceived++;
            latency.push((stamp() - message.at) / 100);
            return;
        }
        counts.reliableReceived++;
        const key = link || frame.id;
        if (message.n !== (receive.expected.get(key) || 0)) counts.outOfOrder++;
        receive.expected.set(key, message.n + 1);
    };
}
receive.expected = new Map();

async function openRoom(index) {
    const from = newAddress();
    const code = `load-room-${index}`;
    const { body: { guestToken } } = await api('POST', '/api/lobbies/guest-session', { from, body: {} });
    const register = () => api('POST', '/api/lobbies', { from, token: guestToken, body: { code, name: `Load ${index}`, players: PLAYERS } });
    const { status, body } = await register();
    if (status !== 200) throw new Error(`lobby register failed: ${status}`);
    const ids = [];
    const room = { code, ids, clients: [], timers: [], clientClosed: 0, seq: 0 };
    room.host = await connect(from, { t: 'hello', role: 'host', code, token: guestToken, admissionToken: body.admissionToken }, receive(null), message => {
        if (message.t === 'open') ids.push(message.id);
        if (message.t === 'close') { room.clientClosed++; ids.splice(ids.indexOf(message.id), 1); }
    });
    for (let i = 1; i < PLAYERS; i++) {
        const address = newAddress();
        const { body: session } = await api('POST', '/api/lobbies/guest-session', { from: address, body: {} });
        room.clients.push(await connect(address, { t: 'hello', role: 'client', code, token: session.guestToken, meta: { name: 'Guest1000', playerId: `p-${index}-${i}` } }, receive(`${code}/${i}`)));
    }
    room.play = () => {
        const hot = (ws, id, kind, packet) => { counts.hotSent++; ws.send(encodeRelayFrame(kind, id, packet)); };
        const tick = () => {
            for (const id of ids) {
                hot(room.host, id, 1, ballPacket());
                hot(room.host, id, 1, positionPacket());
                for (let other = 0; other < PLAYERS - 2; other++) hot(room.host, id, 0, forwardedPacket());
            }
            for (const client of room.clients) hot(client, '', 1, positionPacket());
        };
        const reliable = () => {
            const n = room.seq++;
            const packet = Buffer.from(JSON.stringify({ type: 'scores', n, pad: 'x'.repeat(300) }));
            for (const ws of [...ids.map(id => [room.host, id]), ...room.clients.map(client => [client, ''])]) {
                counts.reliableSent++;
                ws[0].send(encodeRelayFrame(0, ws[1], packet));
            }
        };
        // Random phases: real rooms do not tick in lockstep.
        setTimeout(() => room.timers.push(setInterval(tick, 1000 / HZ)), Math.random() * 1000 / HZ);
        setTimeout(() => room.timers.push(setInterval(reliable, 500)), Math.random() * 500);
        room.timers.push(setInterval(register, 12000));
    };
    room.stop = () => room.timers.forEach(clearInterval);
    return room;
}

const cpuTicks = () => { const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); return Number(f[11]) + Number(f[12]); };
const rssMb = () => Math.round(Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) / 1024);
const quantile = (list, q) => (list.length ? Number(list[Math.min(list.length - 1, Math.floor(list.length * q))].toFixed(2)) : null);
const summary = list => { const sorted = Float64Array.from(list).sort(); return { p50: quantile(sorted, 0.5), p95: quantile(sorted, 0.95), p99: quantile(sorted, 0.99), max: quantile(sorted, 1) }; };
const relayStats = async () => (await api('GET', '/healthz')).body.relay ?? 'not reported';

try {
    for (let i = 0; ; i++) {
        try { await api('GET', '/healthz'); break; } catch (error) { if (i > 100) throw error; await sleep(100); }
    }
    const rssIdle = rssMb();
    const rooms = [];
    for (let i = 0; i < ROOMS; i++) rooms.push(await openRoom(i));
    for (const room of rooms) room.play();
    const listMs = [];
    const statuses = {};
    const pollTimer = setInterval(async () => {
        const result = await api('GET', '/api/lobbies').catch(() => null);
        statuses[result?.status ?? 'error'] = (statuses[result?.status ?? 'error'] || 0) + 1;
        if (result) listMs.push(result.ms);
    }, 5000 / Math.max(1, POLLERS)); // each menu client refreshes the list every 5 s
    await sleep(3000);
    latency.length = 0;
    const before = { ...counts };
    const ticks = cpuTicks();
    const started = performance.now();
    const ownDelay = monitorEventLoopDelay({ resolution: 5 });
    ownDelay.enable();
    await sleep(SECONDS * 1000);
    const elapsed = (performance.now() - started) / 1000;
    const result = {
        rooms: ROOMS, players: ROOMS * PLAYERS, hz: HZ,
        messagesPerSecond: Math.round((counts.hotReceived - before.hotReceived + counts.reliableReceived - before.reliableReceived) / elapsed),
        serverCpuPercent: Math.round((cpuTicks() - ticks) / elapsed), // 100 ticks per second
        rssIdleMb: rssIdle, rssLoadedMb: rssMb(),
        relayLatencyMs: summary(latency), loadGeneratorLoopDelayP99Ms: Number((ownDelay.percentile(99) / 1e6).toFixed(1)),
        lobbyListMs: summary(listMs), lobbyListStatuses: statuses
    };
    for (const room of rooms) room.stop();
    await sleep(1500);
    result.closedDuringLoad = rooms.reduce((n, room) => n + [room.host, ...room.clients].filter(ws => ws.readyState !== 1).length, 0);
    result.hotDropped = counts.hotSent - counts.hotReceived;
    result.reliableLost = counts.reliableSent - counts.reliableReceived;
    result.reliableOutOfOrder = counts.outOfOrder;

    // Abrupt disconnects: a third of the rooms lose the host, a third lose every client.
    const dead = performance.now();
    rooms.forEach((room, i) => {
        if (i % 3 === 0) room.host.socket.destroy();
        if (i % 3 === 1) room.clients.forEach(client => client.socket.destroy());
    });
    await sleep(1000);
    result.afterAbruptDisconnect = {
        relay: await relayStats(),
        clientsToldHostLeftMs: summary(rooms.filter((_, i) => i % 3 === 0).flatMap(room => room.clients.map(client => (client.closedAt || Infinity) - dead))),
        hostsToldClientLeft: `${rooms.filter((_, i) => i % 3 === 1).reduce((n, room) => n + room.clientClosed, 0)}/${rooms.filter((_, i) => i % 3 === 1).length * (PLAYERS - 1)}`,
        publicLobbies: (await api('GET', '/api/lobbies')).body.length
    };
    rooms.forEach(room => [room.host, ...room.clients].forEach(ws => ws.terminate()));
    clearInterval(pollTimer);
    await sleep(1000);
    result.afterAllLeft = { relay: await relayStats(), rssMb: rssMb() };
    console.log(JSON.stringify(result, null, 2));
} finally {
    child?.kill('SIGTERM');
    if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
}
process.exit(0);
