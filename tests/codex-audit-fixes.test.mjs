// Regressions for the Codex gameplay/netcode audit (2026-12). Each test names its finding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Network } from '../js/network.js';
import { compileGameMethod, extractGameMethod } from './game-source.mjs';
import {
    acceptRemoteStep, clampAttackOrigin, claimMatchSkill, REMOTE_RELOCATE_SAMPLES
} from '../js/net-authority.js';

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

// --- host authority over remote reports (#3 #4 #5 #6) ---

test('#5 legit sprint/long-jump steps pass, a speed hack is rejected and does not drag the anchor', () => {
    const anchor = {};
    let t = 0, x = 0;
    for (let i = 0; i < 30; i++) {
        x += 16 / 30; t += 1000 / 30; // long-jump speed at 30 Hz
        assert.equal(acceptRemoteStep(anchor, x, 0, t), true);
    }
    // Jittered bunching: two samples 1 ms apart still pass.
    assert.equal(acceptRemoteStep(anchor, x + 0.5, 0, t + 1), true);
    const before = anchor.x;
    t += 33;
    assert.equal(acceptRemoteStep(anchor, before + 20, 0, t), false); // 600 m/s
    assert.equal(anchor.x, before);
});

test('#5 a far relocation (respawn/teleporter) is adopted once samples agree there', () => {
    const anchor = {};
    acceptRemoteStep(anchor, 0, 0, 0);
    let accepted = false;
    for (let i = 1; i <= REMOTE_RELOCATE_SAMPLES; i++) accepted = acceptRemoteStep(anchor, 40, 40, i * 33);
    assert.equal(accepted, true);
    assert.equal(anchor.x, 40);
    // A hacker oscillating between far points never settles.
    const hack = {};
    acceptRemoteStep(hack, 0, 0, 0);
    for (let i = 1; i < 10; i++) assert.equal(acceptRemoteStep(hack, i % 2 ? 40 : -40, 0, i * 33), false);
});

test('#3 attack origin is pulled to the host-tracked pose within a latency allowance', () => {
    const out = {};
    clampAttackOrigin({ x: 1, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 0 }, 50, out);
    assert.deepEqual(out, { x: 1, y: 1.6, z: 0 }); // consistent report kept as-is
    clampAttackOrigin({ x: 50, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 0 }, 0, out);
    assert.ok(out.x > 0 && out.x <= 3.2, `clamped origin ${out.x}`);
    clampAttackOrigin({ x: 50, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 0 }, 9999, out);
    assert.ok(out.x <= 7.2, 'ping allowance is capped');
    assert.match(extractGameMethod('remoteAttack'), /clampAttackOrigin\(data, hostPose, reportedPing, attackPos\)/);
});

test('#6 a remote player is locked to one skill per match round', () => {
    const p = {};
    assert.equal(claimMatchSkill(p, 'slow', 'm1:1'), true);
    assert.equal(claimMatchSkill(p, 'slow', 'm1:1'), true);
    assert.equal(claimMatchSkill(p, 'freeze', 'm1:1'), false);
    assert.equal(claimMatchSkill(p, 'freeze', 'm1:2'), true);
    assert.match(extractGameMethod('handleSkillUse'), /if \(!claimMatchSkill\(p, skillId,/);
});

test('#4 host ignores movement-supplied team; class change limited to once per round', () => {
    const accept = compileGameMethod('_acceptRemoteCharChange', { STATES: { PLAYING: 'PLAYING' } });
    const game = { network: { isHost: true }, state: 'PLAYING', scoreboard: { roundNum: 2 } };
    const p = { _charIdKnown: true };
    assert.equal(accept.call(game, p), true);
    assert.equal(accept.call(game, p), false);
    game.scoreboard.roundNum = 3;
    assert.equal(accept.call(game, p), true);
    assert.equal(accept.call(game, { _charIdKnown: false }), true, 'first identity report is always learned');
    assert.equal(accept.call({ ...game, state: 'LOBBY' }, p), true);
    assert.match(extractGameMethod('updateRemotePlayer'), /if \(!this\.network\?\.isHost\) p\.team = data\.team \|\| p\.team;/);
});

function compilePlayerUpdate() {
    const source = readFileSync(new URL('../js/player.js', import.meta.url), 'utf8');
    const start = source.indexOf('    update(dt) {');
    assert.ok(start >= 0);
    // Only the dead-player prologue matters; cut at its early return.
    const end = source.indexOf('return;', start);
    assert.ok(end > start);
    const body = source.slice(start, end) + 'return;\n        }\n    }';
    return runInNewContext(`({ ${body} }).update`, {});
}

test('#7 local player auto-respawns mid-round only in Goal Rush, not in elimination rounds', () => {
    const update = compilePlayerUpdate();
    for (const [game, expected] of [
        [{ state: 'PLAYING' }, 0],
        [{ state: 'PLAYING', _ffa: true }, 0],
        [{ state: 'PLAYING', _goalRush: true }, 1],
        [{ state: 'PLAYING', _goalRush: true, network: { connected: true, isHost: false } }, 0], // the host decides
        [{ state: 'PAUSED', _goalRush: true }, 0]
    ]) {
        let respawns = 0;
        update.call({ alive: false, deathTimer: 0.01, game, respawn: () => respawns++ }, 0.1);
        assert.equal(respawns, expected, JSON.stringify(game));
    }
});

test('#8 pausing during the ball-return countdown holds it instead of dropping it', () => {
    const timers = [];
    const respawn = compileGameMethod('_respawnBall', {
        STATES: { PLAYING: 'PLAYING', PAUSED: 'PAUSED' },
        t: key => key,
        setTimeout: fn => { timers.push(fn); return timers.length; },
        clearTimeout() {}
    });
    let spawns = 0;
    const game = {
        state: 'PLAYING',
        ui: { showMessage() {} },
        ball: { active: false, spawn() { spawns++; this.active = true; }, setTarget() {} },
        _applyBallAffix() {},
        getAllTargets: () => []
    };
    respawn.call(game);
    const run = () => timers.shift()();
    run(); // 3 -> 2
    game.state = 'PAUSED';
    run(); run(); run(); // paused ticks keep re-arming
    assert.equal(timers.length, 1, 'countdown still armed while paused');
    assert.equal(spawns, 0);
    game.state = 'PLAYING';
    while (timers.length) run();
    assert.equal(spawns, 1);
});

function extractIndentedMethod(path, signature) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const start = source.indexOf(signature);
    assert.ok(start >= 0, `${signature} not found in ${path}`);
    let depth = 0;
    for (let index = source.indexOf('{', start); index < source.length; index++) {
        if (source[index] === '{') depth++;
        if (source[index] === '}' && --depth === 0) return source.slice(start, index + 1).trim();
    }
    assert.fail('unterminated method');
}

const remoteTakeDamage = runInNewContext(
    `({ ${extractIndentedMethod('../js/game.js', '            takeDamage(amount) {')} }).takeDamage`, {});
const botTakeDamage = runInNewContext(
    `({ ${extractIndentedMethod('../js/bot.js', '    takeDamage(amount) {')} }).takeDamage`, {});

test('#10 host-side remote players absorb damage with their shield like bots do', () => {
    const remote = { hp: 100, shield: 30, runeBonuses: {}, passive: 'none' };
    assert.equal(remoteTakeDamage.call(remote, 25), false);
    assert.deepEqual([remote.hp, remote.shield], [100, 5]);
    remoteTakeDamage.call(remote, 25);
    assert.deepEqual([remote.hp, remote.shield], [80, 0]);
    const bot = { hp: 100, shield: 30, runeBonuses: {}, passive: 'none', totalDamageTaken: 0, drawHpBar() {} };
    botTakeDamage.call(bot, 25); botTakeDamage.call(bot, 25);
    assert.deepEqual([bot.hp, bot.shield], [remote.hp, remote.shield]);
});

test('#15 Tank resistance applies once: 100 incoming -> 80 HP lost', async () => {
    const { calcDamage } = await import('../js/characters.js');
    const tank = { hp: 200, shield: 0, runeBonuses: {}, passive: 'damage_reduc', totalDamageTaken: 0, drawHpBar() {} };
    const dmg = calcDamage(100, null, tank);
    assert.equal(dmg, 100);
    botTakeDamage.call(tank, dmg);
    assert.equal(tank.hp, 120);
});

test('#9 FFA overtime compares the top two individual scores, not the unused team totals', async () => {
    const { shouldStartOvertime } = await import('../js/competitive-service.js');
    const overtimeScore = compileGameMethod('_overtimeScore');
    const players = new Map([['A', { score: 5 }], ['B', { score: 2 }], ['C', { score: 1 }]]);
    const game = { _ffa: true, scoreboard: { redScore: 0, blueScore: 0, players } };
    assert.deepEqual({ ...overtimeScore.call(game) }, { redScore: 5, blueScore: 2 });
    assert.equal(shouldStartOvertime({ ...overtimeScore.call(game), maxRounds: true }), false, 'clear leader: no overtime');
    players.get('B').score = 5;
    assert.equal(shouldStartOvertime({ ...overtimeScore.call(game), maxRounds: true }), true, 'tied leaders: overtime');
    assert.deepEqual({ ...overtimeScore.call({ _ffa: false, scoreboard: { redScore: 3, blueScore: 1, players } }) },
        { redScore: 3, blueScore: 1 });
});

test('#11 Hot Potato resets every round and re-arms on the previous (exploded) holder', async () => {
    const hp = await import('../js/hot-potato.js');
    assert.match(extractGameMethod('startRound'), /this\._resetHotPotato\(\);/);
    const updateHotPotato = compileGameMethod('_updateHotPotato', { STATES: { PLAYING: 'PLAYING' }, ...hp });
    const holder = { playerId: 'p1', name: 'P1', team: 'red', alive: true };
    const game = {
        mode: { id: 'hotpotato' }, state: 'PLAYING', _ballExplodeTimer: 5,
        ball: { active: true, targetPlayer: holder },
        _hotPotato: hp.createHotPotatoState(5),
        _hotPotatoEntityId: compileGameMethod('_hotPotatoEntityId')
    };
    game._hotPotato.enabled = true;
    // Previous round's fuse expired on p1 (inactive, holderId still p1).
    game._hotPotato.holderId = 'p1';
    game._hotPotato.active = false;
    assert.equal(updateHotPotato.call(game, 0.016), false);
    assert.equal(game._hotPotato.active, true, 'countdown re-armed on the same target');
    assert.ok(game._hotPotato.remaining > 4.9);
});

test('#14 beginner first offline match: serve goes to a bot, first incoming ball is slowed once', () => {
    const pick = compileGameMethod('_pickOpeningTarget', { Math });
    const player = { name: 'You', position: { x: 0, y: 1.7, z: 0 } };
    const bot = { name: 'Bot-1' };
    for (let i = 0; i < 20; i++) {
        assert.equal(pick.call({ _beginnerServeAssist: true, player }, [player, bot]), bot);
    }
    assert.equal(pick.call({ _beginnerServeAssist: true, player }, [player]), player, 'falls back when no bot');
    const seen = new Set();
    for (let i = 0; i < 200; i++) seen.add(pick.call({ _beginnerServeAssist: false, player }, [player, bot]));
    assert.equal(seen.size, 2, 'normal matches keep the random opening');

    const assist = compileGameMethod('_applyBeginnerIncomingAssist', {
        openingServeSpeed: (d, s, eta) => Math.min(s, d / eta), BEGINNER_FIRST_INCOMING_ETA_SECONDS: 2.2
    });
    let length = 40;
    const game = {
        _beginnerServeAssist: true, player, network: null,
        ball: { currentSpeed: 40, position: { distanceTo: () => 22 }, velocity: { setLength(v) { length = v; } } }
    };
    assert.equal(assist.call(game, bot), false, 'only the player\'s incoming ball');
    assert.equal(assist.call(game, player), true);
    assert.equal(game.ball.currentSpeed, 10);
    assert.equal(length, 10);
    assert.equal(game._beginnerServeAssist, false, 'one-shot');
    assert.equal(assist.call({ ...game, _beginnerServeAssist: true, network: { connected: true } }, player), false);
});

test('#20 an entity left alive at 0 HP by burn/thorns is eliminated by the host sweep', () => {
    const sweep = compileGameMethod('updateMapHazards', {
        isFallDeathPosition: () => false, STATES: { ROUND_END: 'ROUND_END' }, t: key => key
    });
    const burnt = { name: 'Bot-1', team: 'blue', alive: true, hp: 0, getPosition: () => ({ x: 0, y: 0, z: 0 }), die() { this.died = true; } };
    const healthy = { name: 'Bot-2', team: 'blue', alive: true, hp: 40, getPosition: () => ({ x: 0, y: 0, z: 0 }) };
    const deaths = [];
    let checked = 0;
    sweep.call({
        network: null, player: {}, arena: { config: {}, getHazardAt: () => null },
        getAllTargets: () => [burnt, healthy],
        scoreboard: { recordDeath: name => deaths.push(name) },
        spawnDeathExplosion() {},
        _killByEnvironment: compileGameMethod('_killByEnvironment'),
        _zoneTick: () => false,
        _checkTeamElimination: () => { checked++; return false; }
    }, 0.016);
    assert.equal(burnt.alive, false);
    assert.equal(burnt.died, true);
    assert.deepEqual(deaths, ['Bot-1']);
    assert.equal(healthy.alive, true);
    assert.equal(checked, 1);
});

async function hitDamageHarness(overrides = {}) {
    const { calcDamage, missRampDamage } = await import('../js/characters.js');
    const hitDamage = compileGameMethod('_hitDamage', { calcDamage, missRampDamage, BASE_HIT_DAMAGE: 25, Math });
    const game = {
        player: { name: 'You' }, juice: { getComboMultiplier: () => 1 },
        _damageMul: 1, _oneHitKill: false,
        _consumeKillConfirm: compileGameMethod('_consumeKillConfirm', { KILL_CONFIRM_DAMAGE_MULTIPLIER: 1.25, window: {} }),
        _killConfirm: new Map(), playerName: 'You',
        getBodyZone: compileGameMethod('getBodyZone'), getDamageFalloff: () => 1,
        ball: { position: { y: 1.0 } },
        ...overrides
    };
    return { game, hitDamage: (...args) => hitDamage.apply(game, args) };
}
const at = y => ({ x: 0, y, z: 0 });
const victimAt = (extra = {}) => ({ consecutiveMisses: 0, maxHp: 100, hp: 100, getPosition: () => at(1.7), ...extra });

test('#16 Tank Mode multiplier applies to every attacker; the pickup stacks and expires cleanly', async () => {
    const { game, hitDamage } = await hitDamageHarness({ _damageMul: 0.5 });
    const bot = { name: 'Bot', deflectPower: 1, getPosition: () => ({ distanceTo: () => 3 }) };
    const body = at(0.85); // BODY zone, multiplier 1
    assert.equal(hitDamage(victimAt(), bot, 'Bot', 'flat', body).dmg, 13);
    game.player.getPosition = bot.getPosition;
    assert.equal(hitDamage(victimAt(), game.player, 'You', 'flat', body).dmg, 13);
    bot._powerUpDamageMul = 1.5;
    assert.equal(hitDamage(victimAt(), bot, 'Bot', 'flat', body).dmg, 19);
    for (const method of ['_clearBuff', '_clearAllPowerUps', '_applyBuff']) {
        assert.doesNotMatch(extractGameMethod(method), /this\._damageMul =/, `${method} must not touch the mode multiplier`);
    }
});

test('#18 body zone comes from the captured contact point, not the ball\'s later position', async () => {
    const { game, hitDamage } = await hitDamageHarness();
    game.ball.position = at(1.65); // ball has since risen to head height
    const result = hitDamage(victimAt(), null, null, 'flat', at(0.85));
    assert.equal(result.hitZone.zone, 'body');
    assert.match(extractGameMethod('handleHit'), /const contactPos = contactPoint \? \{ x: contactPoint\.x, y: contactPoint\.y, z: contactPoint\.z \} : null;/);
    assert.match(extractGameMethod('handleHit'), /this\._doApplyHit\(hitTarget, name, scorerName, attacker, shot, contactPos, !!splitBall\);\s*\}\s*\}, graceMs\)/);
});

test('#17 lethal grace follows predicted damage: low-HP victims get it, healthy ones do not', async () => {
    const { game } = await hitDamageHarness();
    let timers = 0;
    const handleHit = compileGameMethod('handleHit', {
        resolveKillerName: () => 'Bot', scaleLethalGraceMs: ms => ms,
        setTimeout: () => ++timers, clearTimeout() {}, performance: { now: () => 0 }
    });
    const applied = [];
    Object.assign(game, {
        network: null, lastDeflector: null,
        ball: { position: at(0.85), velocity: { x: 0, z: 1 }, lastShotBy: 'Bot', lastShot: 'flat' },
        _hitDamage: compileGameMethod('_hitDamage', {
            calcDamage: (await import('../js/characters.js')).calcDamage,
            missRampDamage: (await import('../js/characters.js')).missRampDamage, BASE_HIT_DAMAGE: 25, Math
        }),
        _doApplyHit: (...args) => applied.push(args),
        _remoteRttMs: () => 0
    });
    handleHit.call(game, victimAt({ hp: 100, shield: 0, name: 'V' }));
    assert.equal(timers, 0, 'non-lethal hit on a healthy victim applies now');
    assert.equal(applied.length, 1);
    handleHit.call(game, victimAt({ hp: 20, shield: 0, name: 'V2' }));
    assert.equal(timers, 1, '25 damage vs 20 HP gets the grace window');
    assert.equal(applied.length, 1);
    handleHit.call(game, victimAt({ hp: 100, shield: 0, name: 'V2b' }));
    assert.equal(applied.length, 1, 'the same ball cannot hit a second body while the first is being settled');
    game._pendingLethalHit = null;
    handleHit.call(game, victimAt({ hp: 20, shield: 30, name: 'V3' }));
    assert.equal(applied.length, 2, 'shield makes it survivable: no grace');
});

test('#19 split balls hit the owner\'s enemies and do not consume the main ball', () => {
    const update = compileGameMethod('updateSplitBalls', { Math });
    const red = { team: 'red', alive: true, getPosition: () => at(1.7) };
    const blue = { team: 'blue', alive: true, getPosition: () => at(1.7) };
    const hits = [];
    const sb = {
        owner: red, shotBy: 'Red', life: 5, age: 0,
        pos: { x: 0, y: 1, z: 0, addScaledVector() { return this; } }, vel: { y: 0 },
        mesh: { position: { copy() {} }, material: {}, scale: { setScalar() {} } }
    };
    const game = {
        network: null, _ffa: false, _splitBalls: [sb],
        lastDeflector: blue, lastDeflectorTeam: 'blue', // main ball since touched by blue
        getAllTargets: () => [red, blue],
        handleHit: (...args) => hits.push(args), _disposeSplitBall() {}
    };
    update.call(game, 0.016);
    assert.equal(hits.length, 1);
    assert.equal(hits[0][0], blue, 'red owner\'s split ball hits blue, not its own team');
    assert.equal(hits[0][2], sb, 'hit carries the projectile (owner credit, main ball untouched)');
    const apply = extractGameMethod('_doApplyHit');
    assert.match(apply, /if \(!splitBall\) this\.ball\.deactivate\(\);/);
    assert.match(apply, /if \(!splitBall\) this\._respawnBall\(\);/);
    // Early return: no target scan when there are no split balls.
    let scans = 0;
    update.call({ _splitBalls: [], getAllTargets: () => { scans++; return []; } }, 0.016);
    assert.equal(scans, 0);
});

test('#22 remote deflects record the Goal Rush shot origin; a respawned ball clears it', () => {
    assert.match(extractGameMethod('remoteAttack'), /this\.ball\.lastShotBy = p\.name;\s*this\._recordShotOrigin\(\);/);
    const timers = [];
    const respawn = compileGameMethod('_respawnBall', {
        STATES: { PLAYING: 'PLAYING', PAUSED: 'PAUSED' }, t: key => key,
        setTimeout: fn => { timers.push(fn); return 1; }, clearTimeout() {}
    });
    const game = {
        state: 'PLAYING', _hasShotOrigin: true, ui: { showMessage() {} },
        ball: { active: false, spawn() { this.active = true; }, setTarget() {} },
        _applyBallAffix() {}, getAllTargets: () => []
    };
    respawn.call(game);
    while (timers.length) timers.shift()();
    assert.equal(game._hasShotOrigin, false);
});

test('#21 ultimate effects end on simulation time and on death/respawn, never via a stray timeout', () => {
    const compile = sig => runInNewContext(`({ ${extractIndentedMethod('../js/player.js', sig)} })`, {});
    const player = {
        ...compile('    startUltimateEffect(duration, end = null) {'),
        ...compile('    endUltimateEffect() {'),
        _damageReduction: 0
    };
    player.startUltimateEffect(4, () => { player._damageReduction = 0; });
    player._damageReduction = 0.3;
    assert.equal(player.ultimateActive, true);
    player.endUltimateEffect(); // what die()/respawn() now do
    assert.equal(player._damageReduction, 0);
    assert.equal(player.ultimateActive, false);
    const source = readFileSync(new URL('../js/player.js', import.meta.url), 'utf8');
    assert.match(source, /die\(\) \{\s*this\.endUltimateEffect\(\);/);
    assert.match(source, /respawn\(\) \{\s*this\.endUltimateEffect\(\);/);
    assert.match(source, /if \(this\._ultimateEnd && \(this\._ultimateRemaining -= dt\) <= 0\) this\.endUltimateEffect\(\);/);
    assert.doesNotMatch(extractGameMethod('activateUltimate'), /setTimeout/);
});

test('#12 modes with no implemented effect are not selectable', async () => {
    const { resolveSportRoute } = await import('../js/sports.js');
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    for (const id of ['multiball', 'tiny', 'giant', 'freeze']) {
        assert.doesNotMatch(html, new RegExp(`data-mode="${id}"`));
        assert.equal(resolveSportRoute({ sportId: 'dodgeball', rulesetId: id }).rulesetId, 'classic');
    }
    assert.equal(resolveSportRoute({ sportId: 'dodgeball', rulesetId: 'hotpotato' }).rulesetId, 'hotpotato');
});
