// Regression tests for server persistence and lifecycle reliability
// (docs/SERVER_RELIABILITY.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ProfileStore } = require('../server/profile-store');
const { PaymentLedger } = require('../server/payment-ledger');
const { CreatorMapStore } = require('../server/creator-map-store');
const { MatchAuthority } = require('../server/match-authority');
const { PartyStore, PARTY_INVITE_COOLDOWN_MS } = require('../server/party-store');

function tempDir(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volle-reliability-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}
// Makes the next write fail: the atomic writer cannot create its temp file over a directory.
function breakWrites(file) { fs.mkdirSync(`${file}.${process.pid}.tmp`); }
function fixWrites(file) { fs.rmSync(`${file}.${process.pid}.tmp`, { recursive: true, force: true }); }
const quiet = t => { const error = console.error; console.error = () => {}; t.after(() => { console.error = error; }); };

test('missing store file starts empty', t => {
    const dir = tempDir(t);
    assert.deepEqual(new ProfileStore(path.join(dir, 'profiles.json')).records, {});
    assert.deepEqual(new PaymentLedger(path.join(dir, 'ledger.json')).records, {});
});

test('corrupt store without a backup refuses to load and keeps the damaged file', t => {
    quiet(t);
    const dir = tempDir(t);
    for (const [name, Store] of [['profiles.json', ProfileStore], ['ledger.json', PaymentLedger], ['maps.json', CreatorMapStore]]) {
        const file = path.join(dir, name);
        fs.writeFileSync(file, '{"truncated": ');
        assert.throws(() => new Store(file), /refusing to start with empty data/);
        const kept = fs.readdirSync(dir).filter(entry => entry.startsWith(`${name}.corrupt-`));
        assert.equal(kept.length, 1, `${name} damaged copy kept`);
        assert.equal(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), '{"truncated": ');
    }
    const wrongRoot = path.join(dir, 'array.json');
    fs.writeFileSync(wrongRoot, '[]');
    assert.throws(() => new ProfileStore(wrongRoot), /refusing/);
});

test('corrupt store recovers from the rolling .bak and puts it back in place', t => {
    quiet(t);
    const dir = tempDir(t);
    const file = path.join(dir, 'profiles.json');
    const store = new ProfileStore(file);
    const first = store.session('', 'First');
    store.session('', 'Second'); // second save rotates the first version into .bak
    assert.ok(fs.existsSync(`${file}.bak`));
    fs.writeFileSync(file, 'garbage');
    const recovered = new ProfileStore(file);
    assert.ok(recovered.authenticate(first.token), 'backup data loaded');
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(file, 'utf8')), 'main file restored from backup');
});

test('a failed save rolls back the purchase in memory and a later save cannot commit it', t => {
    quiet(t);
    const dir = tempDir(t);
    const file = path.join(dir, 'profiles.json');
    const store = new ProfileStore(file);
    const profile = store.authenticate(store.session('', 'Buyer').token);
    profile.currency = 5000;
    store._save();
    const before = JSON.parse(JSON.stringify(profile));
    breakWrites(file);
    const ballId = Object.keys(require('../server/case-catalog').BALL_PRICES)[0];
    assert.throws(() => store.purchase(profile, 'ball', ballId, 'purchase-fail-001'));
    assert.equal(profile.currency, 5000, 'currency restored');
    assert.equal(profile.purchaseReceipts.length, 0, 'no receipt kept');
    assert.deepEqual(JSON.parse(JSON.stringify(profile)), before);
    fixWrites(file);
    store.session('', 'Other'); // unrelated successful save
    assert.equal(new ProfileStore(file).getById(profile.id).currency, 5000);
});

test('match settlement is all-or-nothing when the save fails', t => {
    quiet(t);
    const dir = tempDir(t);
    const file = path.join(dir, 'profiles.json');
    const profiles = new ProfileStore(file);
    const profile = profiles.authenticate(profiles.session('', 'Solo').token);
    let now = 1_000_000;
    const authority = new MatchAuthority(profiles, { now: () => now, minDurationMs: 0 });
    const matchId = 'solo-settle-fail-0000001';
    assert.equal(authority.start(profile, { matchId, mode: 'solo' }).httpStatus, 200);
    const before = JSON.parse(JSON.stringify(profile));
    breakWrites(file);
    assert.throws(() => authority.complete(profile, { matchId, mode: 'solo' }));
    assert.deepEqual(JSON.parse(JSON.stringify(profile)), before, 'solo allowance and reward both rolled back');
    fixWrites(file);
    const done = authority.complete(profile, { matchId, mode: 'solo' });
    assert.equal(done.httpStatus, 200);
    assert.equal(done.status, 'finalized');
});

test('retrying start of a finalized match does not leave the player active', t => {
    const dir = tempDir(t);
    const profiles = new ProfileStore(path.join(dir, 'p.json'));
    const profile = profiles.authenticate(profiles.session('', 'Retry').token);
    const authority = new MatchAuthority(profiles, { now: () => 1_000_000, minDurationMs: 0 });
    const matchId = 'solo-retry-start-000001';
    authority.start(profile, { matchId, mode: 'solo' });
    assert.equal(authority.complete(profile, { matchId, mode: 'solo' }).status, 'finalized');
    const retry = authority.start(profile, { matchId, mode: 'solo' });
    assert.equal(retry.status, 'finalized');
    assert.equal(retry.replayed, true);
    assert.equal(authority.isProfileActive(profile.id), false);
    assert.equal(authority.start(profile, { matchId: 'solo-retry-start-000002', mode: 'solo' }).httpStatus, 200);
    // #12: the previous match's status stays visible while the new one is active.
    const previous = authority.status(profile, matchId);
    assert.equal(previous.httpStatus, 200);
    assert.equal(previous.status, 'finalized');
});

test('daily challenge claim retried after UTC rollover replays its original result', t => {
    const dir = tempDir(t);
    const store = new ProfileStore(path.join(dir, 'p.json'));
    const profile = store.authenticate(store.session('', 'Daily').token);
    // _public() normalizes against the real clock, so claim "yesterday" and retry "now".
    const nextDay = Date.now();
    const day = nextDay - 86400000;
    store._ensureDailyChallenges(profile, day);
    const challenge = profile.dailyChallenges.challenges[0];
    challenge.progress = challenge.target;
    const claimed = store.claimDailyChallenge(profile, challenge.id, 'daily-claim-req-1', day);
    assert.equal(claimed.status, 200);
    assert.equal(claimed.replayed, false);
    const retry = store.claimDailyChallenge(profile, challenge.id, 'daily-claim-req-1', nextDay);
    assert.equal(retry.status, 200);
    assert.equal(retry.replayed, true);
    assert.equal(retry.coins, claimed.coins);
    assert.equal(retry.xpGranted, claimed.xpGranted);
    // Yesterday's receipt must not block a fresh claim of a same-id challenge today.
    const today = profile.dailyChallenges.challenges.find(item => item.id === challenge.id);
    if (today) {
        today.progress = today.target;
        const second = store.claimDailyChallenge(profile, challenge.id, 'daily-claim-req-2', nextDay);
        assert.equal(second.replayed, false, JSON.stringify(second.error));
    }
});

test('invite cooldown entries are evicted once the cooldown passes', () => {
    let now = 1000;
    const parties = new PartyStore({ now: () => now, isAccountAvailable: () => true, isAccountActive: () => false });
    assert.equal(parties.invite('a', 'b').status, 201);
    assert.equal(parties.lastInviteByPair.size, 1);
    now += PARTY_INVITE_COOLDOWN_MS;
    parties._expire();
    assert.equal(parties.lastInviteByPair.size, 0);
});

test('HTTP: handler exceptions return 500 and live-market retries survive the daily rotation', async t => {
    quiet(t);
    const dataDir = tempDir(t);
    process.env.DATA_DIR = dataDir;
    const { server, accounts } = require('../server.js');
    const profiles = accounts.profiles;
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const registered = await accounts.register('reliable_1', 'hunter22', 'reliable@example.com');
    const auth = { Authorization: `Bearer ${registered.sessionToken}`, 'Content-Type': 'application/json' };
    const post = (url, body) => fetch(base + url, { method: 'POST', headers: auth, body: JSON.stringify(body) });

    const purchase = profiles.purchase;
    profiles.purchase = () => { throw new Error('boom'); };
    const failed = await post('/api/profile/purchase', { kind: 'ball', id: 'x', requestId: 'boom-request-1' });
    profiles.purchase = purchase;
    assert.equal(failed.status, 500);
    assert.deepEqual(await failed.json(), { error: 'internal server error' });
    assert.equal((await fetch(base + '/healthz')).status, 200, 'process keeps serving');

    const profile = profiles.getById(registered.profile.id);
    profile.currency = 1_000_000;
    const market = await (await fetch(base + '/api/live-market')).json();
    const offer = market.offers[0];
    const bought = await post('/api/profile/live-market/purchase', { offerId: offer.id, requestId: 'market-retry-01' });
    assert.equal(bought.status, 200);
    const staleId = offer.id.replace(/^[^:]+/, '2000-01-01');
    const retried = await post('/api/profile/live-market/purchase', { offerId: staleId, requestId: 'market-retry-01' });
    assert.equal(retried.status, 200);
    assert.equal((await retried.json()).replayed, true);
    const fresh = await post('/api/profile/live-market/purchase', { offerId: staleId, requestId: 'market-retry-02' });
    assert.equal(fresh.status, 404, 'a new purchase of a rotated-out offer is still refused');
});
