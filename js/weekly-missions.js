// weekly-missions.js — Weekly Missions + Weekly Chest, guest mirror and shared
// display helpers. Accounts use the server-owned copy
// (server/weekly-mission-service.js) delivered in the profile; this file keeps
// the identical catalog for guests' local progress. Keep both in sync
// (tests/weekly-missions.test.mjs asserts it).
export const WEEKLY_MISSIONS = Object.freeze([
    Object.freeze({ id: 'weekly_games', type: 'games', target: 12 }),
    Object.freeze({ id: 'weekly_days', type: 'days', target: 4 }),
    Object.freeze({ id: 'weekly_dailies', type: 'dailies', target: 5 })
]);
export const WEEKLY_CHEST = Object.freeze({ coins: 300, caseId: 'kickoff' });

export function weekKey(now = Date.now()) {
    const date = new Date(now);
    const day = (date.getUTCDay() + 6) % 7;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day)).toISOString().slice(0, 10);
}

const dayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

export function normalizeWeeklyState(raw, now = Date.now()) {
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
        chestClaimed: same && raw.chestClaimed === true
    };
}

export function advanceWeekly(raw, fact, now = Date.now()) {
    const state = normalizeWeeklyState(raw, now);
    const bump = type => {
        const mission = WEEKLY_MISSIONS.find(item => item.type === type);
        if (mission) state.progress[type] = Math.min(mission.target, state.progress[type] + 1);
    };
    if (fact === 'match') {
        bump('games');
        const today = dayKey(now);
        if (state.lastDay !== today) { bump('days'); state.lastDay = today; }
    } else if (fact === 'daily') bump('dailies');
    return state;
}

export function weeklyComplete(state) {
    return WEEKLY_MISSIONS.every(mission => (state?.progress?.[mission.type] || 0) >= mission.target);
}

// Rows for the UI: [{ id, type, target, progress, done }].
export function weeklyRows(state) {
    return WEEKLY_MISSIONS.map(mission => {
        const progress = Math.min(mission.target, Math.max(0, Math.floor(Number(state?.progress?.[mission.type]) || 0)));
        return { ...mission, progress, done: progress >= mission.target };
    });
}

// Days until the next Monday 00:00 UTC (at least 1), for "resets in Nd".
export function weeklyDaysLeft(now = Date.now()) {
    const next = Date.parse(`${weekKey(now)}T00:00:00Z`) + 7 * 86400000;
    return Math.max(1, Math.ceil((next - now) / 86400000));
}
