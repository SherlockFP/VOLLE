import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const { HubServer, RALLY, MAX_PLAYERS } = createRequire(import.meta.url)('../server/hub-room.js');

class Socket extends EventEmitter {
    constructor() { super(); this.sent = []; this.closed = null; }
    send(text) { this.sent.push(JSON.parse(text)); return true; }
    close(code, reason) { if (this.closed) return; this.closed = { code, reason }; this.emit('close'); }
    say(message) { this.emit('message', typeof message === 'string' ? message : JSON.stringify(message), false); }
    of(type) { return this.sent.filter(m => m.t === type); }
    last(type) { return this.of(type).at(-1); }
}

function setup(t, options = {}) {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
    const lobbies = new Map();
    const hub = new HubServer({
        resolveAuth: token => (token.startsWith('ok-') ? { guest: token.includes('guest'), account: { id: token, username: token.slice(3) } } : null),
        getLobby: code => lobbies.get(code) || null,
        random: () => 0,
        ...options
    });
    t.after(() => hub.close());
    const enter = name => {
        const ws = new Socket();
        hub.handle(ws);
        ws.say({ t: 'hello', token: `ok-${name}`, name: 'Spoofed', skin: 2 });
        ws.id = ws.last('welcome')?.id;
        return ws;
    };
    return { hub, lobbies, enter, tick: ms => t.mock.timers.tick(ms) };
}

test('city room: server-owned names, presence batches, chat and leave reach everyone', t => {
    const { hub, enter, tick } = setup(t);
    const ada = enter('Ada');
    const bob = enter('Bob');
    assert.equal(hub.playerCount(), 2);
    assert.deepEqual(ada.last('join'), { t: 'join', id: bob.id, name: 'Bob', skin: 2 });
    assert.deepEqual(bob.last('welcome').players, [{ id: ada.id, name: 'Ada', skin: 2, p: null }]);
    ada.say({ t: 's', p: [1.234, 1.7, 5, .5] });
    ada.say({ t: 's', p: [2, 1.7, 5, .5] });
    ada.say({ t: 's', p: [9999, 0, 0, 0] });
    ada.say({ t: 's', p: [1, null, 'x', 0] });
    tick(100);
    assert.deepEqual(bob.of('s'), [{ t: 's', s: [[ada.id, 2, 1.7, 5, .5]] }], 'one batch with the latest valid position');
    tick(500);
    assert.equal(bob.of('s').length, 1, 'a standing player costs nothing');
    ada.say({ t: 'c', m: ` hi\u202E\n${'x'.repeat(300)}` });
    assert.equal(bob.last('c').name, 'Ada');
    assert.equal(bob.last('c').m.length, 120);
    assert.doesNotMatch(bob.last('c').m, /[\u202E\n]/);
    assert.equal(ada.of('c').length, 0, 'no echo to the sender');
    ada.say({ t: 'e', e: 'heart' });
    ada.say({ t: 'e', e: '<b>' });
    assert.deepEqual(bob.of('e'), [{ t: 'e', id: ada.id, e: 'heart' }]);
    ada.emit('close');
    assert.deepEqual(bob.last('leave'), { t: 'leave', id: ada.id });
    assert.equal(hub.playerCount(), 1);
});

test('city room: rejects strangers and floods, limits chat, splits full rooms, replaces a dead socket', t => {
    const { hub, enter, tick } = setup(t);
    const stranger = new Socket();
    hub.handle(stranger);
    stranger.say({ t: 'hello', token: 'nope' });
    assert.equal(stranger.closed.reason, 'unauthorized');
    const silent = new Socket();
    hub.handle(silent);
    tick(5000);
    assert.equal(silent.closed.reason, 'hello_timeout');

    const ada = enter('Ada');
    const bob = enter('Bob');
    for (let i = 0; i < 12; i++) ada.say({ t: 'c', m: `spam ${i}` });
    assert.equal(bob.of('c').length, 4);
    const again = enter('Ada');
    assert.equal(ada.closed.reason, 'replaced');
    assert.equal(hub.playerCount(), 2);
    for (let i = 0; i < 80; i++) again.say({ t: 's', p: [0, 1, 0, 0] });
    assert.equal(again.closed.reason, 'rate');

    for (let i = hub.playerCount(); i < MAX_PLAYERS; i++) enter(`P${i}`);
    const extra = enter('Extra');
    assert.deepEqual(extra.last('welcome').players, []);
    assert.equal(hub.rooms.length, 2);
});

test('match call: only the lobby owner can call the city, and it dies with the lobby', t => {
    const { enter, lobbies, tick } = setup(t);
    const ada = enter('Ada');
    const bob = enter('Bob');
    ada.say({ t: 'call', code: 'ROOM' });
    lobbies.set('ROOM', { ownerAccountId: 'ok-Ada' });
    bob.say({ t: 'call', code: 'ROOM' });
    assert.equal(bob.of('call').length + ada.of('call').length, 0);
    ada.say({ t: 'call', code: 'ROOM' });
    assert.deepEqual(bob.last('call').call, { code: 'ROOM', name: 'Ada', by: ada.id });
    assert.equal(enter('Cat').last('welcome').call.code, 'ROOM');
    lobbies.clear();
    assert.equal(enter('Dan').last('welcome').call, null);
    lobbies.set('ROOM', { ownerAccountId: 'ok-Ada' });
    ada.say({ t: 'call', code: 'ROOM' });
    tick(121000);
    assert.equal(enter('Eve').last('welcome').call, null);
});

test('rally court: players must reach the landing point in time; a lone player gets the coach', t => {
    const { enter, tick } = setup(t);
    const ada = enter('Ada');
    const stand = (ws, x, z) => ws.say({ t: 's', p: [x, 1.7, z, 0] });
    stand(ada, 0, 56);
    ada.say({ t: 'hit', ry: 0 });
    assert.equal(ada.of('r').length, 0, 'no serve from outside the court');
    stand(ada, RALLY.x, RALLY.z + 5);
    ada.say({ t: 'hit', ry: 0 });
    const serve = ada.last('r');
    assert.deepEqual([serve.n, serve.by, serve.w], [0, ada.id, 'coach']);
    tick(serve.ms);
    const back = ada.last('r');
    assert.deepEqual([back.n, back.by, back.w], [1, 'coach', ada.id]);
    assert.ok(Math.hypot(back.to[0] - RALLY.x, back.to[1] - RALLY.z) <= RALLY.r);
    ada.say({ t: 'hit', ry: 0 });
    assert.equal(ada.last('r'), back, 'too early');
    stand(ada, ...back.to);
    tick(back.ms * .8);
    ada.say({ t: 'hit', ry: 0 });
    assert.equal(ada.last('r').n, 2);

    // A second human takes over from the coach and must be the one to hit next.
    const bob = enter('Bob');
    stand(bob, RALLY.x - 4, RALLY.z);
    tick(ada.last('r').ms * .92);
    let ball = bob.last('r');
    while (ball.w !== 'coach' && ball.n < 6) {
        const receiver = ball.w === ada.id ? ada : bob;
        const other = receiver === ada ? bob : ada;
        stand(receiver, ...ball.to);
        tick(ball.ms * .8);
        if (ball.by === other.id) {
            other.say({ t: 'hit', ry: 0 });
            assert.equal(bob.last('r').n, ball.n, 'no double touch');
        }
        receiver.say({ t: 'hit', ry: 0 });
        ball = bob.last('r');
        assert.equal(ball.w, other.id);
    }
    assert.equal(ball.n, 6);
    tick(ball.ms + RALLY.graceMs);
    assert.deepEqual(bob.last('r'), { t: 'r', over: true, n: 6 });
    assert.deepEqual([bob.last('best').k, bob.last('best').v, bob.last('best').name, bob.last('best').record], ['rally', 6, 'Ada + Bob', true]);
});

test('daily bests keep the right record, reject nonsense and reset at midnight UTC', t => {
    const { enter, tick } = setup(t);
    const ada = enter('Ada');
    ada.say({ t: 'best', k: 'gallery', v: 900 });
    ada.say({ t: 'best', k: 'gallery', v: 400 });
    ada.say({ t: 'best', k: 'gallery', v: 1e9 });
    ada.say({ t: 'best', k: 'rooftop', v: 40 });
    ada.say({ t: 'best', k: 'rooftop', v: 30 });
    ada.say({ t: 'best', k: 'rooftop', v: 1 });
    ada.say({ t: 'best', k: '__proto__', v: 5 });
    assert.deepEqual(ada.last('best').bests, { gallery: { v: 900, name: 'Ada' }, rooftop: { v: 30, name: 'Ada' } });
    assert.deepEqual(ada.of('best').map(m => m.record), [true, false, true, true]);
    tick(86_400_000);
    assert.deepEqual(enter('Bob').last('welcome').bests, {});
});

test('friend requests go through the server without exposing friend tags', t => {
    const asked = [];
    const { enter } = setup(t, { addFriend: (from, to) => { asked.push([from, to]); return 'pending'; } });
    const ada = enter('Ada');
    const bob = enter('Bob');
    const visitor = enter('guest');
    ada.say({ t: 'friend', id: bob.id });
    ada.say({ t: 'friend', id: visitor.id });
    assert.deepEqual(asked, [['ok-Ada', 'ok-Bob']]);
    assert.deepEqual(ada.of('friend').map(m => [m.name, m.state]), [['Bob', 'pending'], ['guest', 'guest']]);
    assert.doesNotMatch(JSON.stringify([...ada.sent, ...bob.sent]), /ok-/, 'account ids stay on the server');
});

test('server and client agree on the court', async () => {
    const client = await readFile(new URL('../js/social-lobby.js', import.meta.url), 'utf8');
    const numbers = client.match(/RALLY_COURT = Object\.freeze\(\{ x: ([\d.]+), z: ([\d.]+), r: ([\d.]+), reach: ([\d.]+), open: ([\d.]+) \}\)/)?.slice(1).map(Number);
    assert.deepEqual(numbers, [RALLY.x, RALLY.z, RALLY.r, RALLY.reach, RALLY.open]);
});
