// Regressions for the Codex gameplay/netcode audit (2026-12). Each test names its finding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Network } from '../js/network.js';
import { compileGameMethod } from './game-source.mjs';

const playerHitPacket = compileGameMethod('_playerHitPacket');
const isPerfectHit = compileGameMethod('_isPerfectHit');
const authoritativeHitState = compileGameMethod('_authoritativeHitState');

function hostGame() {
    const player = { name: 'Host', team: 'red' };
    return {
        player,
        network: { peer: { id: 'peer-host' }, playerId: 'player-host' },
        ball: { lastPerfectBy: null },
        juice: { combo: 0 },
        killStreak: 0,
        rallyCount: 3,
        _isPerfectHit: isPerfectHit,
        _authoritativeHitState: authoritativeHitState
    };
}

function victim(extra) {
    return { team: 'blue', hp: 0, consecutiveMisses: 0, getPosition: () => ({ x: 1, y: 2, z: 3 }), ...extra };
}

function deliver(packet) {
    const hits = [];
    const network = new Network({ applyPlayerHit: hit => hits.push(hit) });
    network.hostConn = { peer: 'host-peer' };
    network.handleMessage(JSON.parse(JSON.stringify(packet)), 'host-peer');
    return hits;
}

const zone = { label: 'CHEST', zone: 'chest' };

test('#1 host playerHit packet for a remote human survives the receiver validator', () => {
    const game = hostGame();
    const packet = playerHitPacket.call(game, victim({ playerId: 'player-guest', peerId: 'peer-guest' }),
        'Guest', 'Host', game.player, 25, true, zone);
    const hits = deliver(packet);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].victimPlayerId, 'player-guest');
    assert.equal(hits[0].victimName, 'Guest');
    assert.equal(hits[0].lethal, true);
});

test('#1 host playerHit packet for a bot victim (no peer/player id) survives the validator', () => {
    const game = hostGame();
    const packet = playerHitPacket.call(game, victim({}), 'Bot-2', 'Host', game.player, 25, false, zone);
    assert.equal(packet.victimPlayerId, null);
    assert.equal(packet.victimPeerId, null);
    const hits = deliver(packet);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].victimName, 'Bot-2');
});

test('#1 playerHit without any victim identity is still rejected', () => {
    assert.equal(deliver({ type: 'playerHit', dmg: 25 }).length, 0);
    assert.equal(deliver({ type: 'playerHit', dmg: 25, victimName: '' }).length, 0);
});

test('#2 lobbyClosed is only honoured from the host connection, never on the host', () => {
    let left = 0;
    const network = new Network({});
    network.hostConn = { peer: 'host-peer' };
    network.onHostLeft = () => left++;
    let disconnects = 0;
    network.disconnect = () => disconnects++;
    network.handleMessage({ type: 'lobbyClosed' }, 'mesh-peer');
    assert.equal(disconnects, 0);
    network.handleMessage({ type: 'lobbyClosed' }, 'host-peer');
    assert.equal(disconnects, 1);
    assert.equal(left, 1);

    const host = new Network({});
    host.isHost = true;
    host.disconnect = () => assert.fail('host must ignore lobbyClosed');
    host.connections.set('guest', { _admitted: true });
    host.handleMessage({ type: 'lobbyClosed' }, 'guest');
});

test('#13 an untouched serve (no attacker) is never tagged PERFECT', () => {
    const game = hostGame();
    assert.equal(isPerfectHit.call(game, null), false);
    assert.equal(isPerfectHit.call(game, undefined), false);
    game.ball.lastPerfectBy = game.player;
    assert.equal(isPerfectHit.call(game, game.player), true);
    const packet = playerHitPacket.call({ ...game, ball: { lastPerfectBy: null } },
        victim({}), 'Bot-2', 'Environment', null, 100, true, zone);
    assert.equal(packet.perfectTag, '');
});
