// The real Game with real bots, headless (tests/helpers/headless-game.mjs):
// rounds always end, bots spread out and keep moving, seats are filled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startBotMatch, step, DT } from './helpers/headless-game.mjs';

const { Bot, BOT_HABITS, DEFENSE_RETRY_SECONDS } = await import('../js/bot.js');
const flat = (a, b) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);

for (const [map, seed] of [['dojo', 11], ['ice', 12], ['ember_foundry', 13]]) {
    test(`3v3 bots on ${map}: the match ends, nobody freezes, teammates spread out`, () => {
        const game = startBotMatch({ map, red: 3, blue: 3, seed });
        const last = new Map(game.bots.map(bot => [bot, { x: bot.position.x, z: bot.position.z, still: 0 }]));
        let seconds = 0;
        let near = 0;
        let paired = 0;
        while (!['CELEBRATION', 'GAME_OVER'].includes(game.state)) {
            step(game, 60);
            seconds++;
            assert.ok(seconds < 600, 'the match never ended');
            const { minX, maxX, minZ, maxZ } = game.arena.bounds;
            for (const bot of game.bots) {
                const mark = last.get(bot);
                const moved = Math.hypot(bot.position.x - mark.x, bot.position.z - mark.z);
                mark.x = bot.position.x; mark.z = bot.position.z;
                mark.still = game.state === 'PLAYING' && bot.alive && moved < 0.15 ? mark.still + 1 : 0;
                assert.ok(mark.still < 10, `${bot.name} stood still for ${mark.still} s at ${bot.position.x},${bot.position.z}`);
                assert.ok(bot.position.x >= minX && bot.position.x <= maxX
                    && bot.position.z >= minZ && bot.position.z <= maxZ, `${bot.name} left the court`);
                if (game.state !== 'PLAYING' || !bot.alive) continue;
                for (const mate of game.bots) {
                    if (mate === bot || !mate.alive || mate.team !== bot.team) continue;
                    paired++;
                    if (flat(bot, mate) < 2) near++;
                }
            }
        }
        assert.ok(near / Math.max(1, paired) < 0.05, `teammates share a spot ${near}/${paired}`);
    });
}

test('a Ghost ball still hits the player it was sent at (a miss used to circle for ever)', () => {
    const game = startBotMatch({ seed: 3 });
    step(game, 60);
    const [red, blue] = game.bots;
    const { ball } = game;
    ball.active = true;
    ball._affixGhost = true;
    ball._noHitTimer = 0;
    ball.velocity.set(0, 0, 0);
    game.lastDeflector = red;
    game.lastDeflectorTeam = 'red';
    ball.setTarget(blue);
    ball.position.copy(blue.getPosition());
    (ball._prevPosition ??= ball.position.clone()).copy(ball.position);
    assert.equal(game._resolveFrameContacts(DT, false), 'hit');
});

test('a Ghost ball passes through everyone it was not sent at', () => {
    const game = startBotMatch({ red: 1, blue: 2, seed: 3 });
    step(game, 60);
    const [red, blue, other] = game.bots;
    other.position.set(blue.position.x + 12, 0, blue.position.z);
    const { ball } = game;
    ball.active = true;
    ball._affixGhost = true;
    ball._noHitTimer = 0;
    game.lastDeflector = red;
    game.lastDeflectorTeam = 'red';
    ball.setTarget(other);
    ball.position.copy(blue.getPosition());
    (ball._prevPosition ??= ball.position.clone()).copy(ball.position);
    assert.equal(game._resolveFrameContacts(DT, false), null);
});

test('a ball whose target died off the ball moves on to a living teammate', () => {
    const game = startBotMatch({ red: 2, blue: 2, seed: 4 });
    step(game, 60 * 3);
    const [victim, mate] = game.bots.filter(bot => bot.team === 'blue');
    game.ball.active = true;
    game.ball.setTarget(victim);
    game._applyHazardDamage(victim, 1e6);
    step(game, 1);
    assert.equal(victim.alive, false);
    assert.equal(game.ball.targetPlayer, mate);
});

test('a Grow ball gives its size back, so it stays inside deflect range', () => {
    const { ball } = startBotMatch({ seed: 5 });
    for (let life = 0; life < 6; life++) {
        ball._affixGrow = true;
        ball.radius += 0.5;
        if (life % 2) ball.deactivate();
        ball.spawn();
        assert.equal(ball.radius, ball._baseRadius);
        assert.equal(ball._affixGrow, false);
    }
});

test('a missed ball that keeps circling becomes a new opportunity', () => {
    const game = startBotMatch({ seed: 6, skills: false });
    const [bot] = game.bots;
    const ball = { active: true, targetPlayer: bot, currentSpeed: 17, baseSpeed: 17, attackRange: 2,
        position: bot.getPosition().clone(), velocity: bot.velocity.clone().set(0, 0, 17) };
    ball.position.z -= 4;
    bot._resetDefenseIntent();
    bot._defenseSeenOutside = true;
    assert.match(bot.observeDefenseIntent(ball, () => 0.999), /^dodge/);
    let rolls = 0;
    const count = () => { rolls++; return 0; };
    let seconds = 0;
    while (!rolls && seconds < 5) {
        bot.update(DT, ball);
        ball.position.set(bot.position.x, 1.2, bot.position.z - 4);
        bot.observeDefenseIntent(ball, count);
        seconds += DT;
    }
    assert.ok(Math.abs(seconds - DEFENSE_RETRY_SECONDS) < 0.1, `re-decided after ${seconds.toFixed(2)} s`);
    assert.equal(bot._defenseIntent, 'deflect');
});

test('an early swing is a miss the player can see, never a deflect', () => {
    const game = startBotMatch({ seed: 7, skills: false, difficulty: 'easy' });
    const [bot] = game.bots;
    bot.habits = { ...BOT_HABITS.easy, whiffChance: 1 };
    const ball = { active: true, targetPlayer: bot, currentSpeed: 17, baseSpeed: 17, attackRange: 2,
        position: bot.getPosition().clone(), velocity: bot.velocity.clone().set(0, 0, 17) };
    ball.position.z -= 15;
    bot._resetDefenseIntent();
    bot._defenseSeenOutside = true;
    bot.observeDefenseIntent(ball, () => 0.999);
    const { x, z } = bot.position;
    let swungAt = null;
    for (let i = 0; i < 50; i++) {
        ball.position.z += 17 * DT;
        bot.observeDefenseIntent(ball, () => { throw new Error('one ball, one decision'); });
        bot.update(DT, ball);
        assert.equal(bot.advanceDeflectReady(ball, DT), Infinity);
        if (bot.attacking && swungAt === null) swungAt = bot._defenseDistance;
    }
    assert.ok(swungAt > ball.attackRange + 1, `swung at ${swungAt}`);
    assert.equal(bot.position.x, x);
    assert.equal(bot.position.z, z);
});

test('bots turn toward the ball at a human rate, the short way round', () => {
    const bot = Object.assign(Object.create(Bot.prototype), { habits: BOT_HABITS.easy, group: { rotation: { y: 3 } } });
    bot._turnToward(-3, DT);
    assert.ok(Math.abs(bot.group.rotation.y - (3 + BOT_HABITS.easy.turnRate * DT)) < 1e-9);
    for (let i = 0; i < 60; i++) bot._turnToward(-3, DT);
    assert.ok(Math.abs(bot.group.rotation.y - (Math.PI * 2 - 3)) < 1e-9);
});

test('returns go round the enemy team instead of picking on the nearest player', () => {
    const game = startBotMatch({ red: 1, blue: 3, seed: 8 });
    const [red, near, ...rest] = [...game.bots].sort((a, b) => (a.team === 'red' ? -1 : b.team === 'red' ? 1 : 0));
    near.position.set(red.position.x, 0, 3);
    rest.forEach((bot, i) => bot.position.set(i ? 15 : -15, 0, 25));
    const share = difficulty => {
        red.difficulty = difficulty;
        const hits = new Map();
        for (let i = 0; i < 3000; i++) {
            const target = game.pickBotTarget(red, red.getPosition());
            hits.set(target, (hits.get(target) || 0) + 1);
        }
        return (hits.get(near) || 0) / 3000;
    };
    assert.ok(Math.abs(share('easy') - 1 / 3) < 0.04);
    const medium = share('medium');
    assert.ok(medium > 0.35 && medium < 0.55, `nearest gets ${medium}`);
    rest[0].hp = rest[0].maxHp * 0.1;
    assert.ok(share('hard') < medium, 'hard bots press the wounded one');
});

test('a free-for-all bot never serves the ball to itself', () => {
    const game = startBotMatch({ red: 2, blue: 2, seed: 9, mode: 'ffa' });
    for (let i = 0; i < 300; i++) assert.notEqual(game.pickBotTarget(game.bots[0], game.bots[0].getPosition()), game.bots[0]);
});

test('a mid-court core is contested by the nearest bot of each team, and is reachable', () => {
    const game = startBotMatch({ red: 2, blue: 2, seed: 10 });
    step(game, 60);
    game.powerUps = [{ pos: { x: 0, y: 1.5, z: 0 }, type: { id: 'none', label: '' }, timer: 30, mesh: { position: {}, rotation: {} } }];
    game._updateBotSeek();
    const seekers = game.bots.filter(bot => bot.seekTarget);
    assert.deepEqual(seekers.map(bot => bot.team).sort(), ['blue', 'red']);
    const [bot] = seekers;
    bot._tendencyDepthBias = 1;
    for (let i = 0; i < 60 * 25; i++) bot.update(DT, null);
    assert.ok(Math.hypot(bot.position.x, bot.position.z) < 2, `stopped at ${bot.position.x},${bot.position.z}`);
    // Losing the goal walks it back behind its line; it is not teleported there.
    bot.seekTarget = null;
    const z = bot.position.z;
    bot.update(DT, null);
    assert.ok(Math.abs(bot.position.z - z) <= 1, `snapped ${Math.abs(bot.position.z - z)} m`);
});

function hostNetwork() {
    const base = { connected: true, isHost: true, playerId: 'host', hostNow: undefined };
    return new Proxy(base, { get: (target, key) => (key in target ? target[key] : typeof key === 'string' && key !== 'then' ? () => undefined : undefined) });
}
const sides = game => ['red', 'blue'].map(team => game.getAllTargets()
    .filter(p => p.team === team && !(p === game.player && game.localSpectator)).length);

test('host: a joining player takes a bot seat next round, a leaver is replaced by a bot', () => {
    const game = startBotMatch({ red: 2, blue: 2, seed: 14, network: hostNetwork() });
    step(game, 60);
    assert.deepEqual(sides(game), [2, 2]);

    game.addRemotePlayer('p1', 'Ada', 'red');
    game.queueRemoteForNextRound('p1');
    assert.deepEqual(sides(game), [2, 2], 'queued until the round ends');
    game.startRound();
    assert.deepEqual(sides(game), [2, 2]);
    assert.equal(game.bots.length, 3);
    assert.equal(game.remotePlayers.get('p1').alive, true);

    step(game, 120);
    game.ball.active = true;
    game.ball.setTarget(game.remotePlayers.get('p1'));
    game.removeRemotePlayer('p1');
    step(game, 1);
    assert.equal(game.ball.targetPlayer?.team, 'red');
    assert.ok(game.bots.includes(game.ball.targetPlayer), 'the ball left with the player');
    game.startRound();
    assert.deepEqual(sides(game), [2, 2]);
    assert.equal(game.bots.length, 4);
    assert.ok(game.bots.at(-1).alive);
});

test('host: when the last player of a side leaves mid-round the round ends at once', () => {
    const game = startBotMatch({ red: 1, blue: 0, seed: 15, network: hostNetwork() });
    game.addRemotePlayer('p1', 'Ada', 'blue');
    step(game, 60);
    assert.equal(game.state, 'PLAYING');
    game.removeRemotePlayer('p1');
    step(game, 1);
    assert.equal(game.state, 'ROUND_END');
    game.startRound();
    assert.deepEqual(sides(game), [1, 1]);
});

test('host: a seat left in the last round is not filled in the next match', () => {
    const game = startBotMatch({ red: 1, blue: 1, seed: 16, network: hostNetwork() });
    game.addRemotePlayer('p1', 'Ada', 'blue');
    game.removeRemotePlayer('p1');
    game.removeBotByName(game.bots.find(bot => bot.team === 'blue').name);
    game.addBot('red'); // the host now sets up an uneven line-up on purpose
    const before = sides(game);
    game.startGame(true);
    game.startRound();
    assert.deepEqual(sides(game), before);
});
