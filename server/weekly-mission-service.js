// Server-owned Weekly Missions + Weekly Chest. Only facts the server already
// settles advance them: MatchAuthority-settled matches (games, distinct days)
// and server-claimed daily challenges. The guest mirror is js/weekly-missions.js;
// tests/weekly-missions.test.mjs keeps the two catalogs identical.
const WEEKLY_MISSIONS = Object.freeze([
    Object.freeze({ id: 'weekly_games', type: 'games', target: 12 }),
    Object.freeze({ id: 'weekly_days', type: 'days', target: 4 }),
    Object.freeze({ id: 'weekly_dailies', type: 'dailies', target: 5 })
]);
const WEEKLY_CHEST = Object.freeze({ coins: 300, caseId: 'kickoff' });

// Monday (UTC) of the week containing `now`, as YYYY-MM-DD.
function weekKey(now = Date.now()) {
    const date = new Date(now);
    const day = (date.getUTCDay() + 6) % 7;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day)).toISOString().slice(0, 10);
}

function dayKey(now = Date.now()) { return new Date(now).toISOString().slice(0, 10); }

function normalizeWeeklyState(raw, now = Date.now()) {
    const week = weekKey(now);
    const same = raw && typeof raw === 'object' && raw.week === week;
    const progress = {};
    for (const mission of WEEKLY_MISSIONS) {
        progress[mission.type] = Math.min(mission.target, Math.max(0, Math.floor(Number(same ? raw.progress?.[mission.type] : 0) || 0)));
    }
    return {
        week,
        progress,
        lastDay: same && typeof raw.lastDay === 'string' ? raw.lastDay : '',
        chestClaimed: same && raw.chestClaimed === true,
        receipts: same && Array.isArray(raw.receipts) ? raw.receipts.filter(id => typeof id === 'string').slice(-8) : []
    };
}

function advanceWeekly(raw, fact, now = Date.now()) {
    const state = normalizeWeeklyState(raw, now);
    const bump = (type, amount = 1) => {
        const mission = WEEKLY_MISSIONS.find(item => item.type === type);
        if (mission) state.progress[type] = Math.min(mission.target, state.progress[type] + amount);
    };
    if (fact === 'match') {
        bump('games');
        const today = dayKey(now);
        if (state.lastDay !== today) { bump('days'); state.lastDay = today; }
    } else if (fact === 'daily') bump('dailies');
    return state;
}

function weeklyComplete(state) {
    return WEEKLY_MISSIONS.every(mission => state.progress[mission.type] >= mission.target);
}

function publicWeeklyState(raw, now = Date.now()) {
    const { receipts, ...state } = normalizeWeeklyState(raw, now);
    return state;
}

module.exports = { WEEKLY_MISSIONS, WEEKLY_CHEST, weekKey, normalizeWeeklyState, advanceWeekly, weeklyComplete, publicWeeklyState };
