// Host and clients must agree on the match: real peers, real packets, bad links.
// Harness: tests/helpers/net-match.mjs (virtual time, seeded).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNetMatch } from './helpers/net-match.mjs';

const FAIR = { latency: 40, jitter: 10 };
const ROUGH = { latency: 110, jitter: 45, loss: 0.04 };

async function withMatch(options, body) {
    const match = await createNetMatch(options);
    try { await body(match); } finally { match.dispose(); }
}

// Keeps the ball out of the way of scenarios that are not about it.
const ghostBall = match => () => {
    // Only a simulated ball has the timer: a migrated host must have set it up itself.
    for (const peer of match.world.members) if (peer.network.isHost && Number.isFinite(peer.game.ball._noHitTimer)) peer.game.ball._noHitTimer = 1;
};

function assertAgreement(match, label) {
    const host = match.world.members.find(peer => peer.alive && peer.network.isHost);
    for (const peer of match.world.members) {
        if (peer === host || !peer.alive) continue;
        assert.deepEqual(match.diff(peer, host), [], `${label}: ${peer.name} disagrees with the host`);
    }
}

function lookAt(peer, point) {
    const { player } = peer;
    const d = point.clone().sub(player.position).normalize();
    player.euler.set(Math.asin(Math.max(-1, Math.min(1, d.y))), Math.atan2(-d.x, -d.z), 0, 'YXZ');
    player.camera.quaternion.setFromEuler(player.euler);
    player.camera.updateMatrixWorld(true);
}

// A decent player: swings when the ball ON THEIR SCREEN is about to arrive.
function defend(peer) {
    const { game, player } = peer;
    const { ball } = game;
    if (game.state !== 'PLAYING' || !player.alive || !ball.active) return;
    lookAt(peer, ball.position);
    if (ball.targetPlayer === player && player.attackCooldown <= 0
        && ball.position.distanceTo(player.position) < 2.6) player.tryAttack('slash');
}

for (const mode of ['classic', 'tanky', 'instagib']) {
    test(`${mode}: the closing zone hurts and kills the same people on every screen`, () => withMatch({
        mode, bots: 1, clients: [{ name: 'A', ...FAIR }, { name: 'B', ...ROUGH }]
    }, async match => {
        await match.start();
        const host = match.host.game;
        const stand = x => () => {
            ghostBall(match)();
            for (const body of [...match.world.members.map(peer => peer.player), ...host.bots]) body.position.x = x;
        };
        const outside = stand(18);
        await match.run(2, outside);
        assertAgreement(match, 'round start');
        assert.equal(match.view(match.host, 'A').maxHp, match.host.player.maxHp, 'guests play under the mode HP rules');
        if (mode !== 'instagib') { // one tick kills there
            host._roundElapsed = 78;
            await match.run(6, outside); // the circle passes them within ~5 s and is still wider than the spawn rows after
            await match.run(1.1, stand(0));
            assertAgreement(match, 'zone damage');
            assert.ok(match.host.player.hp < match.host.player.maxHp, 'the zone did tick');
        }
        for (const target of host.getAllTargets()) if (target.team === 'blue') target.hp = 1;
        host._roundElapsed = 94;
        await match.run(3, outside);
        assert.equal(host.state, 'ROUND_END');
        assertAgreement(match, 'zone deaths');
        assert.equal(host.getAllTargets().some(target => !target.alive), true);
        await match.run(9, ghostBall(match));
        assertAgreement(match, 'next round');
    }));
}

test('guests see the bots during the countdown', () => withMatch({
    bots: 2, clients: [{ name: 'A', ...FAIR }]
}, async match => {
    match.host.game.startGame();
    match.host.network.broadcastGameStart(match.host.game.snapshotState());
    await match.run(1.5);
    const [a] = match.clients;
    assert.equal(a.game.state, 'COUNTDOWN');
    for (const bot of match.host.game.bots) {
        const seen = match.view(a, bot.name);
        assert.equal(seen?.group.visible, true);
        assert.equal(seen.group.position.y, 0, 'standing on the floor');
    }
    await match.run(3);
    assertAgreement(match, 'round start');
}));

test('Goal Rush: a guest who dies comes back for everyone', () => withMatch({
    mode: 'goal_rush', clients: [{ name: 'A', ...FAIR }, { name: 'B', ...FAIR }]
}, async match => {
    await match.start();
    match.view(match.host, 'B').hp = 0;
    await match.run(1, ghostBall(match));
    assert.equal(match.clients[1].player.alive, false);
    assertAgreement(match, 'dead');
    await match.run(2, ghostBall(match));
    assert.equal(match.clients[1].player.alive, true);
    assertAgreement(match, 'back');
}));

test('late joiner sees the running round: clock, zone, dead and alive players', () => withMatch({
    clients: [{ name: 'A', ...FAIR }, { name: 'B', ...FAIR }]
}, async match => {
    await match.start();
    const host = match.host.game;
    match.view(match.host, 'B').hp = 0; // the host is still up on that side
    host._roundElapsed = 78;
    const idle = () => { ghostBall(match)(); for (const peer of match.world.members) peer.player.position.set(0, 1.7, 0); };
    await match.run(1, idle);
    const late = await match.join({ name: 'Late', ...ROUGH });
    await match.run(1.5, idle);
    assert.equal(late.game.state, 'PLAYING');
    assert.ok(Math.abs(late.game._roundElapsed - host._roundElapsed) < 0.75, 'round clock');
    assert.ok(Math.abs(late.game._zoneInfo.radius - host._zoneInfo.radius) < 1.5, 'same circle');
    assert.equal(match.view(late, 'B').alive, false);
    assert.equal(match.view(late, 'A').alive, true);
}));

test('a late joiner is seated at round start even if the roster overtakes the round packet', () => withMatch({
    clients: [{ name: 'A', ...FAIR }]
}, async match => {
    await match.start();
    const host = match.host.game;
    const late = await match.join({ name: 'Late', ...FAIR });
    let seated = 0;
    late.game.onLateJoinActivated = () => { seated++; };
    assert.equal(late.player.queuedForNextRound, true);
    const send = match.host.network.broadcastRoundStart.bind(match.host.network);
    match.host.network.broadcastRoundStart = snapshot => {
        match.host.app.broadcastLobbyState();
        match.clock.set(() => send(snapshot), 200);
    };
    for (const target of host.getAllTargets()) if (target.team === 'blue') target.hp = 0;
    await match.run(8, ghostBall(match));
    assert.equal(seated, 1, 'the team menu closes and the player is let in');
    assert.equal(late.player.alive, true);
}));

test('shields, pickups and the mega ball are the same for everyone, counted once', () => withMatch({
    clients: [{ name: 'A', ...FAIR }, { name: 'B', ...ROUGH }]
}, async match => {
    await match.start();
    const host = match.host.game;
    const [a, b] = match.clients;
    const spot = { x: 6, z: -6 };
    for (const [type, taker] of [['shield', b], ['recovery', a], ['megaball', a]]) {
        host._clearAllPowerUps();
        match.view(match.host, taker.name).hp = 40;
        host.spawnPowerUp();
        Object.assign(host.powerUps[0], { type: { ...host.powerUps[0].type, id: type, duration: 0 } });
        host.powerUps[0].pos.set(spot.x, 1.5, spot.z);
        let distance = 12;
        await match.run(2.5, () => {
            ghostBall(match)();
            host._powerUpTimer = 99;
            match.host.player.position.set(-20, 1.7, -20);
            for (const peer of match.clients) if (peer !== taker) peer.player.position.set(-20, 1.7, 20);
            distance = Math.max(1.9, distance - 10 / 60); // runs up at 10 m/s and stops at the edge
            taker.player.position.set(spot.x, 1.7, spot.z + distance);
        });
        assert.equal(host.powerUps.length, 0, `${type}: the host let ${taker.name} have it`);
        assertAgreement(match, type);
        if (type === 'recovery') assert.equal(taker.player.hp, 75);
        if (type === 'megaball') for (const peer of match.world.members) assert.equal(peer.game._megaballActive, true, `${peer.name} sees the mega ball`);
    }
    assert.equal(b.player.shield, 50);
    // A team two rounds down starts the next one shielded, on every screen.
    host.scoreboard.redScore = 3;
    for (const target of host.getAllTargets()) if (target.team === 'blue') { target.hp = 0; target.shield = 0; }
    await match.run(8, ghostBall(match));
    assert.ok(host.getAllTargets().filter(target => target.team === 'blue').every(target => target.shield === 50));
    assertAgreement(match, 'underdog shield');
}));

test('a 200 ms player can deflect what they see', () => withMatch({
    clients: [{ name: 'A', latency: 100, jitter: 20, loss: 0.02 }]
}, async match => {
    await match.start();
    const host = match.host.game;
    const [a] = match.clients;
    let accepted = 0;
    const remoteAttack = host.remoteAttack.bind(host);
    host.remoteAttack = (...args) => { const before = host.rallyCount; remoteAttack(...args); if (host.rallyCount > before) accepted++; };
    await match.run(45, () => { host._roundElapsed = 0; defend(match.host); defend(a); });
    const swings = a.game._attackSeq || 0;
    assert.ok(swings >= 10, `rallies happened (${swings})`);
    assert.ok(accepted / swings >= 0.85, `host accepted ${accepted} of ${swings} deflects`);
}));

test('a 200 ms player who left the ball\'s path on their own screen is not hit', () => withMatch({
    clients: [{ name: 'A', latency: 100, jitter: 20, loss: 0.02 }]
}, async match => {
    await match.start();
    const host = match.host.game;
    const [a] = match.clients;
    const gaps = [];
    const hits = [];
    const apply = host._doApplyHit.bind(host);
    host._doApplyHit = (target, ...rest) => {
        if (target !== match.host.player) hits.push(match.world.time);
        apply(target, ...rest);
        Object.assign(target, { hp: 100, alive: true });
    };
    await match.run(60, () => {
        host._roundElapsed = 0;
        defend(match.host);
        a.player.position.x = 8 * Math.sin(match.world.time * 1.25);
        const { ball } = a.game;
        gaps.push([match.world.time, ball.active ? Math.hypot(ball.position.x - a.player.position.x, ball.position.z - a.player.position.z) : Infinity]);
    });
    const phantom = hits.filter(at => Math.min(...gaps.filter(([t]) => t > at - 0.8 && t < at + 0.5).map(([, gap]) => gap)) > 1.4);
    assert.ok(hits.length >= 5, `the ball still lands (${hits.length})`);
    assert.ok(phantom.length <= hits.length * 0.2, `${phantom.length} of ${hits.length} hits came from a ball that missed on the victim's screen`);
}));

test('guests drop a dead ball at once and keep the live one, however long the match', () => withMatch({
    clients: [{ name: 'A', ...FAIR }]
}, async match => {
    const host = match.host.game;
    const [a] = match.clients;
    match.host.app._ballSeq = 33000; // ~9 minutes of ball packets
    await match.start();
    await match.run(1, ghostBall(match));
    host.ball.deactivate();
    host._respawnBall();
    await match.run(0.4);
    assert.equal(a.game.ball.active, false, 'no phantom ball hangs in the air');
    assert.equal(a.game.ball.mesh.visible, false);
    await match.run(3.5, ghostBall(match));
    for (const target of host.getAllTargets()) if (target.team === 'blue') target.hp = 0;
    await match.run(7, ghostBall(match));
    assert.equal(host.scoreboard.roundNum, 2);
    assert.ok(host.ball.active && a.game.ball.active);
    assert.ok(a.game.ball.position.distanceTo(host.ball.position) < 3, 'round 2 ball follows the host');
}));

for (const [label, leave] of [
    ['leaves', peer => peer.network.closeLobby()],
    ['crashes', peer => peer.network.peer.crash(700)]
]) {
    test(`host ${label} mid-round: everyone follows one new host and the match plays on`, () => withMatch({
        bots: 2, randomSeed: 2,
        clients: [{ name: 'A', ...FAIR }, { name: 'B', latency: 60, jitter: 25 }, { name: 'C', ...FAIR }]
    }, async match => {
        await match.start();
        const quiet = ghostBall(match);
        match.view(match.host, 'C').hp = 0;
        match.host.game._roundElapsed = 30;
        await match.run(2, quiet);
        assert.equal(match.clients[2].player.alive, false);
        leave(match.host);
        match.host.alive = false;
        await match.run(10, quiet);
        const hosts = match.clients.filter(peer => peer.network.isHost);
        assert.equal(hosts.length, 1, 'exactly one new host');
        assert.ok(match.clients.every(peer => peer.migrated), 'nobody was left behind');
        const { game } = hosts[0];
        assert.ok(game._roundElapsed > 30, 'the round clock carried over');
        assert.equal(match.view(hosts[0], 'Host'), null, 'the old host is not a standing target');
        assert.equal(game.bots.length, 2, 'bots are simulated again, not left as statues');
        assert.equal(match.view(hosts[0], 'C').alive, false, 'the dead stay dead');
        assert.ok(game.ball.active && Number.isFinite(game.ball._noHitTimer), 'the ball is simulated and can hit');
        assertAgreement(match, 'after migration');
        const round = game.scoreboard.roundNum;
        for (const target of game.getAllTargets()) if (target.team === 'blue') target.hp = 0;
        await match.run(8, quiet);
        assert.equal(game.scoreboard.roundNum, round + 1, 'the next round starts');
        assertAgreement(match, 'round after migration');
    }));
}

test('relayed players move as smoothly as directly connected ones', () => withMatch({
    clients: [{ name: 'A', latency: 80, jitter: 40, loss: 0.03, relay: true }, { name: 'B', latency: 80, jitter: 40, loss: 0.03, relay: true }]
}, async match => {
    await match.start();
    const [a, b] = match.clients;
    const strafe = () => {
        ghostBall(match)();
        const t = match.world.time * 1.5;
        b.player.position.x = 6 * Math.sin(t);
        b.player._frameVel?.set(9 * Math.cos(t), 0, 0);
    };
    await match.run(3, strafe);
    const seen = match.view(a, 'B');
    let last = seen.position.x;
    let speed = null;
    let worst = 0;
    await match.run(15, () => {
        strafe();
        const next = (seen.position.x - last) * 60;
        if (speed !== null) worst = Math.max(worst, Math.abs(next - speed));
        speed = next;
        last = seen.position.x;
    });
    assert.ok(worst < 40, `largest one-frame speed jump ${worst.toFixed(0)} m/s`);
}));

test('a guest is slowed by the hazard under their own feet', () => withMatch({
    clients: [{ name: 'A', ...FAIR }]
}, async match => {
    await match.start();
    const [a] = match.clients;
    a.arena.getHazardAt = () => ({ kind: 'mud', slow: 0.5 });
    await match.run(0.1, ghostBall(match));
    assert.equal(a.player._hazardMoveMul, 0.5);
}));

test('an aimed ball exactly on its target does not throw', () => withMatch({ clients: [] }, async match => {
    const { ball } = match.host.game;
    ball.setTarget(match.host.player);
    ball._steeringAge = 5;
    ball._steeringPhase = 'torso';
    ball._steeringTargetVelocity = { x: 0, y: 0, z: 0 };
    ball._steeringTargetSample = ball.position.clone();
    ball._steeringInitialDir ??= ball.velocity.clone();
    assert.doesNotThrow(() => ball._updatePlayerSteering(1 / 60, ball.position.clone()));
}));
