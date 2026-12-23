// net-match.mjs — a real host and real clients playing one match in Node.
//
// Every peer runs the shipped Game, Player, Arena, Ball, Bot and Network classes on the
// real vendored three.js, and js/main.js's own publish methods (compiled from source).
// Only presentation (WebGL renderer, DOM, audio, UI) is stubbed. Peers meet over a
// fake PeerJS whose data channels reproduce the default PeerJS channel: reliable but
// UNORDERED, with configurable one-way latency, jitter and loss (a lost packet is
// retransmitted, so it arrives late and out of order).
//
// Time is virtual and Math.random is seeded: a 100 s round takes a few real seconds and
// repeats exactly.
import { registerHooks } from 'node:module';
import { createFakeCanvas } from './fake-canvas.mjs';
import { compileMethod } from '../method-source.mjs';

const VENDOR = new URL('../../vendor/three/', import.meta.url);
const realTimers = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate };

// Callable, infinitely nestable no-op with a few concrete values.
function inert(values = {}) {
    const target = function () {};
    return new Proxy(target, {
        get(_, key) {
            if (key in values) return values[key];
            if (key === Symbol.toPrimitive) return () => 0;
            if (key === Symbol.iterator) return function* () {};
            if (key === 'then') return undefined;
            return values[key] = inert();
        },
        set(_, key, value) { values[key] = value; return true; },
        apply: () => undefined,
        construct: () => inert()
    });
}

class VirtualClock {
    constructor() { this.t = 1000; this.id = 0; this.queue = new Map(); }
    set(fn, ms = 0, args = [], every = 0) {
        const id = ++this.id;
        this.queue.set(id, { at: this.t + Math.max(0, Number(ms) || 0), fn, args, every, id });
        return { id, unref() {}, ref() {}, [Symbol.toPrimitive]: () => id };
    }
    clear(handle) { this.queue.delete(typeof handle === 'object' ? handle?.id : handle); }
    advance(ms) {
        const end = this.t + ms;
        for (;;) {
            let next = null;
            for (const item of this.queue.values()) {
                if (item.at <= end && (!next || item.at < next.at || (item.at === next.at && item.id < next.id))) next = item;
            }
            if (!next) break;
            this.t = Math.max(this.t, next.at);
            if (next.every) next.at = this.t + next.every;
            else this.queue.delete(next.id);
            next.fn(...next.args);
        }
        this.t = end;
    }
}

const clock = new VirtualClock();
let seed = 1;
const seededRandom = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
};
// Link noise has its own stream so a different network does not change the match rolls.
let linkSeed = 7;
const linkRandom = () => {
    const keep = seed; seed = linkSeed;
    const value = seededRandom();
    linkSeed = seed; seed = keep;
    return value;
};

// Identity proofs hash on a real thread. Virtual time must stand still meanwhile, or a
// busy machine would change who joins when.
let hashing = 0;
const settle = async () => {
    for (let i = 0; i < 6 || hashing > 0; i++) await new Promise(r => realTimers.setImmediate(r));
};
function trackHashing() {
    const { subtle } = globalThis.crypto;
    const digest = subtle.digest.bind(subtle);
    subtle.digest = async (...args) => {
        hashing++;
        try { return await digest(...args); } finally { hashing--; }
    };
}

let modules = null;
async function loadModules() {
    if (modules) return modules;
    trackHashing();
    registerHooks({
        resolve(specifier, context, next) {
            if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
            if (specifier.startsWith('three/addons/')) {
                return { url: new URL(specifier.slice('three/'.length), VENDOR).href, shortCircuit: true };
            }
            return next(specifier, context);
        }
    });
    const element = () => inert({ classList: inert({ contains: () => true }), value: '', dataset: {}, style: inert() });
    globalThis.document = inert({
        hidden: true, // main.js then publishes through its self-contained background path
        createElement: tag => (tag === 'canvas' ? Object.assign(createFakeCanvas(), { addEventListener() {} }) : element()),
        createElementNS: () => element(),
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        pointerLockElement: null
    });
    globalThis.window = {
        innerWidth: 844, innerHeight: 390, devicePixelRatio: 1,
        addEventListener() {}, removeEventListener() {},
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        location: { search: '', origin: 'http://localhost' }
    };
    globalThis.requestAnimationFrame ??= () => 0;
    globalThis.fetch = async () => { throw new Error('offline'); };
    globalThis.Image ??= class { set src(_) {} };
    const base = new URL('../../js/', import.meta.url);
    const load = name => import(new URL(name, base).href);
    const THREE = await import(new URL('three.module.js', VENDOR).href);
    modules = {
        THREE,
        ...(await load('game.js')), ...(await load('network.js')), ...(await load('player.js')),
        ...(await load('arena.js')), ...(await load('renderer.js'))
    };
    return modules;
}

// --- transport -------------------------------------------------------------------------
class Emitter {
    handlers = new Map();
    on(type, fn) { (this.handlers.get(type) || this.handlers.set(type, []).get(type)).push(fn); return this; }
    off(type, fn) { this.handlers.set(type, (this.handlers.get(type) || []).filter(f => f !== fn)); return this; }
    removeListener(type, fn) { return this.off(type, fn); }
    emit(type, ...args) { for (const fn of [...(this.handlers.get(type) || [])]) fn(...args); }
}

const wireCopy = data => {
    if (data instanceof Uint8Array) return data.slice().buffer; // BinaryPack delivers ArrayBuffer
    return JSON.parse(JSON.stringify(data));
};

class FakeConn extends Emitter {
    constructor(world, from, to, metadata) {
        super();
        Object.assign(this, { world, from, peer: to, metadata, open: false, closed: false });
    }
    send(data) {
        if (!this.open) throw new Error('Connection is not open');
        const other = this.other;
        const link = this.world.link(this.from, this.peer);
        const payload = wireCopy(data);
        let delay = link.latency + (linkRandom() + linkRandom() - 1) * link.jitter;
        while (linkRandom() < link.loss) delay += Math.max(100, 2 * link.latency); // SCTP retransmit
        this.world.trace?.(this.from, this.peer, payload);
        clock.set(() => { if (other.open) other.emit('data', payload); }, Math.max(0, delay));
    }
    close() {
        if (this.closed) return;
        this.closed = true; this.open = false;
        clock.set(() => { this.other?.closed === false && this.other.close(); }, this.world.link(this.from, this.peer).latency);
        this.emit('close');
    }
}

function installPeer(world) {
    globalThis.Peer = class FakePeer extends Emitter {
        constructor() {
            super();
            this.id = `peer-${++world.peerCount}`;
            world.peers.set(this.id, this);
            this.conns = [];
            clock.set(() => this.emit('open', this.id), 1);
        }
        connect(id, { metadata } = {}) {
            const mine = new FakeConn(world, this.id, id, metadata);
            const remote = world.peers.get(id);
            const relayed = world.relayIds.has(this.id) || world.relayIds.has(id);
            if (!remote || (relayed && metadata?.isMesh)) {
                clock.set(() => this.emit('error', Object.assign(new Error(`Could not connect to peer ${id}`), { type: 'peer-unavailable' })), 10);
                return mine;
            }
            const theirs = new FakeConn(world, id, this.id, metadata);
            mine.other = theirs; theirs.other = mine;
            if (relayed) mine._relay = theirs._relay = true; // js/relay-transport.js
            this.conns.push(mine); remote.conns.push(theirs);
            clock.set(() => {
                if (remote.dead) return;
                remote.emit('connection', theirs);
                mine.open = theirs.open = true;
                theirs.emit('open'); mine.emit('open');
            }, world.link(this.id, id).latency * 2);
            return mine;
        }
        reconnect() {}
        destroy() { this.dead = true; world.peers.delete(this.id); this.conns.forEach(c => c.close()); }
        // Hard crash: no close message; the other side only notices later.
        crash(noticeMs = 500) {
            this.dead = true; world.peers.delete(this.id);
            for (const c of this.conns) {
                c.open = false; c.closed = true;
                clock.set(() => { !c.other || c.other.closed || (c.other.closed = true, c.other.open = false, c.other.emit('close')); }, noticeMs);
            }
        }
    };
}

// --- one peer --------------------------------------------------------------------------
const mainMethod = (name, m) => compileMethod('js/main.js', name, {
    get document() { return globalThis.document; }, get performance() { return globalThis.performance; },
    STATES: m.STATES, console, Map, THREE: m.THREE, Math, Object, Number, JSON, Array,
    HOST_CHECKPOINT_SIGNATURE_MAX_CHARS: Infinity
});

function createPeer(world, m, name, { mapId, mode, charId }) {
    const { THREE } = m;
    const scene = new THREE.Scene();
    const renderer = Object.assign(Object.create(m.Renderer.prototype), {
        scene, sun: new THREE.DirectionalLight(), _quality: 'low', _hubPerformanceMode: true,
        renderer: inert(), setClearColor() {}, setBloomProfile() {}, setShadowFocus() {}, setViewmodel() {},
        bloomStrength() {}, setVignette() {}
    });
    const camera = new THREE.PerspectiveCamera(75, 844 / 390, 0.1, 500);
    const arena = new m.Arena(renderer, mapId, { portalsEnabled: false, weatherSeed: 1 });
    const player = new m.Player(renderer, camera, arena);
    const log = [];
    const ui = inert({
        showCountdown: (seconds, done) => { clock.set(done, seconds * 1000); },
        showMessage: text => { log.push({ t: clock.t, text }); },
        isTeamPopupOpen: () => false
    });
    const network = new m.Network(null);
    network.playerId = `player-${name}`;
    network.resumeToken = `token-${name}-0123456789abcdef`;
    const game = new m.Game(renderer, player, arena, inert(), ui, network);
    network.game = game;
    player.game = game; // main.js: Player reads game.state for respawn/confinement
    game.playerName = name;
    game.state = m.STATES.LOBBY;
    if (charId) player.applyLoadout(charId, []);
    game.selectMode(mode);
    game.bots.length = 0;

    // js/main.js publishing (the hidden-tab path is the self-contained one).
    const app = {
        network, game, player, arena, ui, _bgBallTimer: 0, _bgBotTimer: 0, _bgScoreTimer: 0, _bgPowerUpTimer: 0,
        _bgPosSent: new Map(),
        _publish: mainMethod('_hostBgSlowBroadcast', m), _sendPos: mainMethod('_bgSendPosition', m),
        _publishHostCheckpointIfChanged: mainMethod('_publishHostCheckpointIfChanged', m),
        broadcastLobbyState: mainMethod('broadcastLobbyState', m)
    };
    const peer = { name, game, player, network, arena, app, log, scene, bot: null, alive: true, sendTimer: 0, checkpointTimer: 0, pingTimer: 0 };

    // The handlers js/main.js installs around the network (roster part only).
    network.onPlayerJoin = (pName, playerId, avatar, peerId, avatarModel) => {
        const existing = game.remotePlayers.has(playerId);
        game.addRemotePlayer(playerId, pName, null, avatar, peerId, avatarModel);
        if (!existing && game.shouldQueueLateJoin()) game.queueRemoteForNextRound(playerId);
        network.broadcast({ type: 'newPeer', playerId, peerId, name: pName });
        app.broadcastLobbyState();
    };
    network.onPlayerLeave = (playerId, peerId) => {
        game.removeRemotePlayer(playerId);
        network.broadcast({ type: 'peerLeft', playerId, peerId });
        app.broadcastLobbyState();
    };
    network.onGameState = data => {
        if (network.isHost) return;
        game.applyLobbyState(data);
        if (data.type !== 'welcome') return;
        const state = data.state || data.snapshot?.state;
        if (state) game.handleLateJoin(data);
        else { game.applyModeChange({ modeId: data.mode }); game.applyMapChange({ mapId: data.map }); }
    };
    network.onHostLeft = () => { peer.hostLeft = true; };
    network.onHostMigrated = ({ isHost }) => {
        peer.migrated = isHost ? 'host' : 'client';
        if (isHost) app.broadcastLobbyState();
    };
    return peer;
}

function stepPeer(peer, m, dt) {
    const { game, player, network, app } = peer;
    const live = [m.STATES.PLAYING, m.STATES.ROUND_END, m.STATES.COUNTDOWN, m.STATES.CELEBRATION].includes(game.state);
    peer.bot?.(peer, dt);
    if (network.connected) {
        game.invokeRemoteSnapshots(dt);
        game.invokeBallSmoothing(dt);
    }
    if (live) {
        player.update(dt);
        game.update(dt);
    }
    if (!network.connected) return;
    if (game.state === m.STATES.PLAYING || game.state === m.STATES.COUNTDOWN) {
        peer.sendTimer -= dt;
        if (peer.sendTimer <= 0) { peer.sendTimer = 0.032; app._sendPos(dt); }
    }
    if (network.isHost && game.state === m.STATES.PLAYING) app._publish(dt);
    peer.pingTimer -= dt;
    if (peer.pingTimer <= 0) { peer.pingTimer = 2; network.sendPing(); }
    peer.checkpointTimer -= dt;
    if (network.isHost && peer.checkpointTimer <= 0) { peer.checkpointTimer = 1; app._publishHostCheckpointIfChanged(); }
}

/**
 * Creates a lobby of real peers. `clients` is a list of { name, latency, jitter, loss }
 * (one-way ms, ±ms, probability) describing that client's links; `relay: true` joins
 * through the server relay instead (no peer mesh, the host forwards movement).
 */
export async function createNetMatch({
    clients = [{ name: 'Client' }], mapId = 'beach_open', mode = 'classic', bots = 0, randomSeed = 1,
    chars = {}, crossCourt = true
} = {}) {
    const m = await loadModules();
    const saved = {
        setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout,
        setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval,
        performance: globalThis.performance, random: Math.random, now: Date.now, warn: console.warn
    };
    globalThis.setTimeout = (fn, ms, ...args) => clock.set(fn, ms, args);
    globalThis.clearTimeout = h => clock.clear(h);
    globalThis.setInterval = (fn, ms, ...args) => clock.set(fn, ms, args, Math.max(1, ms));
    globalThis.clearInterval = h => clock.clear(h);
    Object.defineProperty(globalThis, 'performance', { configurable: true, writable: true, value: { now: () => clock.t } });
    Math.random = seededRandom;
    Date.now = () => 1.7e12 + clock.t; // rate limits and uptimes, too
    console.warn = () => {};
    seed = randomSeed; linkSeed = randomSeed * 31 + 7;
    clock.queue.clear();

    const world = {
        m, peers: new Map(), peerCount: 0, links: new Map(), relayIds: new Set(), members: [], time: 0, trace: null,
        link(a, b) { return this.links.get(a) || this.links.get(b) || { latency: 5, jitter: 0, loss: 0 }; }
    };
    installPeer(world);
    const FRAME = 1000 / 60;
    const run = async (seconds, onFrame = null) => {
        const frames = Math.round(seconds * 60);
        for (let i = 0; i < frames; i++) {
            clock.advance(FRAME);
            for (const peer of world.members) if (peer.alive) stepPeer(peer, m, FRAME / 1000);
            world.time += FRAME / 1000;
            if (onFrame && onFrame() === true) return true;
            if (hashing > 0 || i % 30 === 0) await settle();
        }
        await settle();
        return false;
    };
    const waitFor = async (promise, seconds = 30) => {
        let done = false, error = null, value;
        promise.then(v => { done = true; value = v; }, e => { done = true; error = e; });
        for (let i = 0; i < seconds * 20 && !done; i++) { await settle(); await run(0.05); }
        if (error) throw error;
        if (!done) throw new Error('net-match: timed out');
        return value;
    };

    const host = createPeer(world, m, 'Host', { mapId, mode, charId: chars.Host });
    world.members.push(host);
    const code = await waitFor(host.network.hostGame('Host'));
    host.game.allowCrossCourt = crossCourt;

    const join = async ({ name, latency = 5, jitter = 0, loss = 0, relay = false, playerId, resumeToken }) => {
        const peer = createPeer(world, m, name, { mapId: 'beach_open', mode: 'classic', charId: chars[name] });
        if (playerId) Object.assign(peer.network, { playerId, resumeToken });
        // The client's id is known once its Peer exists: register its link then.
        const id = `peer-${world.peerCount + 1}`;
        world.links.set(id, { latency, jitter, loss });
        if (relay) world.relayIds.add(id);
        world.members.push(peer);
        peer.linkId = id;
        await waitFor(peer.network.joinGame(code, name));
        for (let i = 0; i < 200 && !host.game.remotePlayers.has(peer.network.playerId); i++) await run(0.05);
        await run(0.5 + latency / 50);
        return peer;
    };
    const joined = [];
    for (const spec of clients) joined.push(await join(spec));
    // After the joins: a joining player takes a bot's seat in the lobby.
    for (let i = 0; i < bots; i++) host.game.addBot(i % 2 ? 'red' : 'blue');
    if (bots) { host.app.broadcastLobbyState(); await run(0.5); }

    const match = {
        world, m, host, clients: joined, code, run, join, clock,
        start: async () => {
            host.game.startGame();
            host.network.broadcastGameStart(host.game.snapshotState());
            await run(host.game.preGameDuration + 0.5);
        },
        // Entity for player `name` as `peer` sees it.
        view(peer, name) {
            if (peer.name === name) return peer.player;
            return [...peer.game.remotePlayers.values(), ...peer.game.bots].find(p => p.name === name) || null;
        },
        // Everything `peer` disagrees with the current host about.
        diff(peer, authority = world.members.find(x => x.alive && x.network.isHost)) {
            const out = [];
            const check = (label, a, b, tolerance = 0) => {
                const same = typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= tolerance : a === b;
                if (!same) out.push(`${label}: host=${a} ${peer.name}=${b}`);
            };
            const h = authority.game, c = peer.game;
            check('state', h.state, c.state);
            check('round', h.scoreboard.roundNum, c.scoreboard.roundNum);
            check('red', h.scoreboard.redScore, c.scoreboard.redScore);
            check('blue', h.scoreboard.blueScore, c.scoreboard.blueScore);
            check('time', h.scoreboard.timeRemaining, c.scoreboard.timeRemaining, 1);
            check('roundElapsed', h._roundElapsed, c._roundElapsed, 0.75);
            for (const other of [...world.members.filter(x => x.alive).map(x => x.name), ...h.bots.map(b => b.name)]) {
                const a = match.view(authority, other), b = match.view(peer, other);
                if (!a || !b) { check(`${other} present`, Boolean(a), Boolean(b)); continue; }
                check(`${other}.alive`, a.alive, b.alive);
                check(`${other}.hp`, a.hp, b.hp);
                check(`${other}.maxHp`, a.maxHp, b.maxHp);
                check(`${other}.shield`, a.shield || 0, b.shield || 0);
            }
            return out;
        },
        dispose() {
            for (const peer of world.members) { try { peer.network.disconnect(); } catch (_) {} }
            clock.queue.clear();
            Object.assign(globalThis, {
                setTimeout: saved.setTimeout, clearTimeout: saved.clearTimeout,
                setInterval: saved.setInterval, clearInterval: saved.clearInterval
            });
            Object.defineProperty(globalThis, 'performance', { configurable: true, writable: true, value: saved.performance });
            Math.random = saved.random; Date.now = saved.now; console.warn = saved.warn;
        }
    };
    return match;
}
