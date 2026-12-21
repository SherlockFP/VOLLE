// Progression loop: Level Road, Map Mastery, Weekly Missions (guest mirror +
// server authority) and the account-coin fixes from docs/PROGRESSION_AUDIT.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const memory = new Map();
globalThis.localStorage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key),
    clear: () => memory.clear()
};

const require = createRequire(import.meta.url);
const { Store } = await import('../js/store.js');
const { LEVEL_ROAD, nextRoadReward, roadUnlocksBetween, resolveFlair } = await import('../js/level-road.js');
const { MAX_LEVEL } = await import('../js/prestige.js');
const { masteryStatus, recordMapMastery, normalizeMapMastery } = await import('../js/map-mastery.js');
const weekly = await import('../js/weekly-missions.js');
const serverWeekly = require('../server/weekly-mission-service.js');
const { ProfileStore } = require('../server/profile-store.js');
const { MatchAuthority } = require('../server/match-authority.js');

test('level road has exactly one reward for every level 2..MAX_LEVEL with unique ids', () => {
    assert.deepEqual(LEVEL_ROAD.map(r => r.level), Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 2));
    assert.equal(new Set(LEVEL_ROAD.map(r => r.id)).size, LEVEL_ROAD.length);
    assert.ok(LEVEL_ROAD.every(r => r.kind !== 'frame' || /^#[0-9a-f]{6}$/i.test(r.color)));
});

test('level road next/unlocks/flair follow level and prestige', () => {
    assert.equal(nextRoadReward({ level: 1 }).level, 2);
    assert.equal(nextRoadReward({ level: 4 }).kind, 'frame');
    assert.equal(nextRoadReward({ level: MAX_LEVEL }), null);
    assert.equal(nextRoadReward({ level: 1, prestige: 1 }), null);
    assert.deepEqual(roadUnlocksBetween({ level: 3 }, { level: 5 }).map(r => r.level), [4, 5]);
    assert.equal(roadUnlocksBetween({ level: 54 }, { level: 1, prestige: 1 }).map(r => r.level).join(), '55');
    const frame = LEVEL_ROAD.find(r => r.kind === 'frame');
    assert.equal(resolveFlair({ level: 1 }, { frame: frame.id }).frame, null, 'locked flair is dropped');
    assert.equal(resolveFlair({ level: frame.level }, { frame: frame.id }).frame.id, frame.id);
});

test('Store flair only equips unlocked rewards', () => {
    Store.reset();
    const title = LEVEL_ROAD.find(r => r.kind === 'title' && r.level > 2);
    assert.equal(Store.setFlair('title', title.id), false);
    Store.grant({ xp: 100000 });
    assert.equal(Store.setFlair('title', title.id), true);
    assert.equal(Store.getFlair().title.id, title.id);
    assert.equal(Store.setFlair('title', ''), true);
    assert.equal(Store.getFlair().title, null);
});

test('map mastery tiers and hostile saves', () => {
    let state = {};
    for (let i = 0; i < 10; i++) state = recordMapMastery(state, 'beach', i % 2 === 0);
    const status = masteryStatus(state.beach);
    assert.equal(status.tier.id, 'silver');
    assert.equal(status.next.id, 'gold');
    assert.equal(state.beach.wins, 5);
    assert.deepEqual(normalizeMapMastery({ '../x': { games: 3 }, ok: { games: 2, wins: 9 } }), { ok: { games: 2, wins: 2 } });
    assert.deepEqual(normalizeMapMastery({ minecraft: { games: 3, wins: 1 }, stonecut_quarry: { games: 2, wins: 2 } }),
        { stonecut_quarry: { games: 5, wins: 3 } }, 'renamed map keeps its old mastery');
    Store.reset();
    const result = Store.recordMapMastery('beach', true);
    assert.equal(result.before.games, 0);
    assert.equal(result.after.games, 1);
});

test('client and server weekly catalogs are identical', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(weekly.WEEKLY_MISSIONS)), JSON.parse(JSON.stringify(serverWeekly.WEEKLY_MISSIONS)));
    assert.deepEqual({ ...weekly.WEEKLY_CHEST }, { ...serverWeekly.WEEKLY_CHEST });
    const now = Date.parse('2026-12-20T12:00:00Z'); // Sunday
    assert.equal(weekly.weekKey(now), '2026-12-14');
    assert.equal(serverWeekly.weekKey(now), '2026-12-14');
    assert.equal(weekly.weeklyDaysLeft(now), 1);
});

test('weekly missions: days count once per UTC day and reset each week', () => {
    const mon = Date.parse('2026-12-14T08:00:00Z');
    let state = weekly.advanceWeekly(null, 'match', mon);
    state = weekly.advanceWeekly(state, 'match', mon + 3600000);
    assert.equal(state.progress.games, 2);
    assert.equal(state.progress.days, 1);
    state = weekly.advanceWeekly(state, 'match', mon + 86400000);
    assert.equal(state.progress.days, 2);
    assert.equal(weekly.normalizeWeeklyState(state, mon + 7 * 86400000).progress.games, 0);
});

test('guest weekly chest pays once after all missions', async () => {
    Store.reset();
    const coins = Store.get('currency');
    assert.equal((await Store.claimWeeklyChest()).ok, false);
    Store.data.weeklyMissions = { week: weekly.weekKey(), progress: { games: 12, days: 4, dailies: 5 } };
    const first = await Store.claimWeeklyChest();
    assert.equal(first.ok, true);
    assert.equal(Store.get('currency'), coins + weekly.WEEKLY_CHEST.coins);
    assert.equal(Store.get('earnedCases').kickoff, 1);
    assert.equal((await Store.claimWeeklyChest()).ok, false);
});

test('account-side local rewards become XP, never phantom coins', () => {
    Store.reset();
    Store.remoteReady = true;
    try {
        const coins = Store.get('currency');
        const granted = Store.grantLocalReward(250);
        assert.equal(granted.coins, 0);
        assert.equal(granted.xp, 250);
        assert.equal(Store.get('currency'), coins);
        assert.equal(Store.localRewardUnit(), 'xp');
    } finally {
        Store.remoteReady = false;
    }
    const coins = Store.get('currency');
    assert.equal(Store.grantLocalReward(40).coins, 40);
    assert.equal(Store.get('currency'), coins + 40);
});

function serverFixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volle-progress-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    // Real clock: MatchAuthority#_public reads profiles without a clock override.
    let now = Date.now();
    const profiles = new ProfileStore(path.join(dir, 'p.json'));
    const session = profiles.session('', 'Weekly');
    const record = profiles.authenticate(session.token);
    const authority = new MatchAuthority(profiles, { now: () => now, minDurationMs: 10 });
    return { profiles, record, authority, advance: ms => { now += ms; }, now: () => now };
}

const matchId = n => `progression_loop_match_${String(n).padStart(4, '0')}_abcdef`;

test('server: six solo matches settle per day so every daily play task is reachable', t => {
    const f = serverFixture(t);
    for (let n = 0; n < 6; n++) {
        assert.equal(f.authority.start(f.record, { matchId: matchId(n), mode: 'solo' }).httpStatus, 200);
        f.advance(20);
        assert.equal(f.authority.complete(f.record, { matchId: matchId(n), mode: 'solo' }).httpStatus, 200);
    }
    assert.equal(f.authority.start(f.record, { matchId: matchId(99), mode: 'solo' }).httpStatus, 429);
    const pub = f.profiles._public(f.record, f.now());
    assert.equal(pub.soloRewardsLeft, 0);
    assert.ok(pub.dailyChallenges.challenges.filter(c => c.type === 'games').every(c => c.progress >= c.target));
    assert.equal(pub.weeklyMissions.progress.games, 6);
    assert.equal(pub.weeklyMissions.progress.days, 1);
    assert.equal(pub.weeklyMissions.receipts, undefined, 'receipts stay private');
});

test('server: weekly chest requires completion, pays once, idempotent per request', t => {
    const f = serverFixture(t);
    assert.equal(f.profiles.claimWeeklyChest(f.record, 'weekly:early:1', f.now()).status, 409);
    f.record.weeklyMissions = { week: serverWeekly.weekKey(f.now()), progress: { games: 12, days: 4, dailies: 5 }, lastDay: '', chestClaimed: false, receipts: [] };
    const coins = f.record.currency;
    const first = f.profiles.claimWeeklyChest(f.record, 'weekly:req:1', f.now());
    assert.equal(first.status, 200);
    assert.equal(f.record.currency, coins + serverWeekly.WEEKLY_CHEST.coins);
    assert.equal(f.record.earnedCases.kickoff, 1);
    assert.equal(f.profiles.claimWeeklyChest(f.record, 'weekly:req:1', f.now()).replayed, true);
    assert.equal(f.profiles.claimWeeklyChest(f.record, 'weekly:req:2', f.now()).status, 409);
    assert.equal(f.record.currency, coins + serverWeekly.WEEKLY_CHEST.coins);
    assert.equal(f.profiles.claimWeeklyChest(f.record, 'bad', f.now()).status, 400);
});

test('server: claimed daily challenges advance the weekly dailies mission', t => {
    const f = serverFixture(t);
    const state = f.profiles._public(f.record, f.now()).dailyChallenges;
    const target = state.challenges.find(c => c.type === 'games');
    for (let n = 0; n < target.target; n++) {
        f.authority.start(f.record, { matchId: matchId(n), mode: 'solo' });
        f.advance(20);
        f.authority.complete(f.record, { matchId: matchId(n), mode: 'solo' });
    }
    assert.equal(f.profiles.claimDailyChallenge(f.record, target.id, 'daily:req:1', f.now()).status, 200);
    assert.equal(f.profiles._public(f.record, f.now()).weeklyMissions.progress.dailies, 1);
});
