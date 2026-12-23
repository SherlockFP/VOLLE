// lobby-handoff.js — carries the in-memory lobby registry across a planned restart
// (deploy). Without it every lobby gets a new admission token and loses its admitted
// members, so a match that outlives the deploy is no longer rewarded.
'use strict';

const fs = require('fs');

const MAX_AGE_MS = 5 * 60 * 1000;
const MEMBER_SETS = ['memberProfileIds', 'guestMemberIds', 'spectatorProfileIds'];

function saveLobbyHandoff(file, lobbies, now = Date.now()) {
    try {
        const records = [...lobbies].map(lobby => ({
            ...lobby, ...Object.fromEntries(MEMBER_SETS.map(key => [key, [...(lobby[key] || [])]]))
        }));
        // Holds admission tokens: owner-only.
        fs.writeFileSync(file, JSON.stringify({ savedAt: now, lobbies: records }), { mode: 0o600 });
    } catch (error) {
        console.error('[server] lobby handoff not saved:', error.message);
    }
}

// Reads the file once and removes it. Lobbies stay out of the public list
// (hostLost) until their host registers again.
function takeLobbyHandoff(file, now = Date.now()) {
    let saved;
    try {
        saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') console.error('[server] lobby handoff ignored:', error.message);
    }
    fs.rmSync(file, { force: true });
    if (!saved || !Array.isArray(saved.lobbies) || !(Math.abs(now - saved.savedAt) <= MAX_AGE_MS)) return [];
    return saved.lobbies.map(lobby => ({
        ...lobby, ...Object.fromEntries(MEMBER_SETS.map(key => [key, new Set(lobby[key])])),
        updatedAt: now, lastSeen: now, hostLost: true
    }));
}

module.exports = { saveLobbyHandoff, takeLobbyHandoff };
