// level-road.js — Account Level Road: one visible reward for every level 2..55.
//
// Rewards are local player flair (titles + avatar frames), never currency: the
// account level/XP is client-side (js/prestige.js) and the server never accepts
// client-authored coins, so a level reward that paid coins would either be
// revoked on the next sync (accounts) or be an exploit. Unlocks are derived from
// level + prestige, so nothing to persist except the equipped choice
// (js/store.js `flair`). Prestige keeps every unlock it already passed.
import { MAX_LEVEL } from './prestige.js';

// Frames land every 5 levels; ring color is the reward you can see.
const FRAMES = Object.freeze([
    ['bronze', 'Bronze Frame', '#c98a52'], ['silver', 'Silver Frame', '#cfd6df'],
    ['gold', 'Gold Frame', '#f2c14e'], ['jade', 'Jade Frame', '#3fcf8e'],
    ['sapphire', 'Sapphire Frame', '#3f8cff'], ['amethyst', 'Amethyst Frame', '#a46bff'],
    ['ruby', 'Ruby Frame', '#ff4d6d'], ['obsidian', 'Obsidian Frame', '#5b5f7a'],
    ['aurora', 'Aurora Frame', '#36d8ca'], ['solar', 'Solar Frame', '#ff9f1c'],
    ['prism', 'Prism Frame', '#ffffff']
]);

// Titles fill every other level, roughly ordered from rookie to legend.
const TITLES = Object.freeze([
    'Rookie', 'Warm-Up', 'Ball Watcher', 'Quick Hands', 'Side Stepper', 'Court Rat', 'Deflector',
    'Rally Starter', 'Hot Hands', 'Dodge Artist', 'Wall Runner', 'Curve Caller', 'Net Hawk',
    'Spin Doctor', 'Rebound King', 'Iron Wrist', 'Clutch Catcher', 'Long Shot', 'Speed Demon',
    'Bank Shot', 'Court General', 'Showstopper', 'Ricochet Ace', 'Untouchable', 'Overdrive',
    'Rally Master', 'Perfect Timing', 'Last Stand', 'Headliner', 'Volley Virtuoso', 'Phantom',
    'Storm Bringer', 'Arena Star', 'Crowd Favorite', 'Juggernaut', 'Hall of Famer', 'Mythic Arm',
    'Titan', 'Untamed', 'Grandmaster', 'Immortal', 'Living Legend', 'The GOAT'
]);

function buildRoad() {
    const road = [];
    let title = 0;
    let frame = 0;
    for (let level = 2; level <= MAX_LEVEL; level++) {
        if (level % 5 === 0) {
            const [id, name, color] = FRAMES[frame++];
            road.push(Object.freeze({ level, kind: 'frame', id: `frame_${id}`, name, color }));
        } else {
            const name = TITLES[title++];
            road.push(Object.freeze({ level, kind: 'title', id: `title_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, name }));
        }
    }
    if (frame !== FRAMES.length || title !== TITLES.length) throw new Error('level road tables out of sync with MAX_LEVEL');
    return Object.freeze(road);
}

export const LEVEL_ROAD = buildRoad();
const BY_ID = new Map(LEVEL_ROAD.map(reward => [reward.id, reward]));

export function levelRoadReward(id) {
    return BY_ID.get(id) || null;
}

function norm(account) {
    const level = Math.max(1, Math.floor(Number(account?.level) || 1));
    const prestige = Math.max(0, Math.floor(Number(account?.prestige) || 0));
    return { level, prestige };
}

export function isRoadUnlocked(account, reward) {
    const { level, prestige } = norm(account);
    return !!reward && (prestige > 0 || level >= reward.level);
}

// The next reward on the road for this account, or null once all are owned.
export function nextRoadReward(account) {
    const { level, prestige } = norm(account);
    if (prestige > 0) return null;
    return LEVEL_ROAD.find(reward => reward.level > level) || null;
}

// Rewards crossed by a level-up from `before` to `after` (same prestige only:
// a prestige roll never unlocks road entries that were not already owned).
export function roadUnlocksBetween(before, after) {
    const a = norm(before);
    const b = norm(after);
    if (a.prestige > 0) return [];
    const top = b.prestige > a.prestige ? MAX_LEVEL : b.level;
    return LEVEL_ROAD.filter(reward => reward.level > a.level && reward.level <= top);
}

// Equipped flair, dropping anything the account has not unlocked (hand-edited saves).
export function resolveFlair(account, flair = {}) {
    const title = levelRoadReward(flair?.title);
    const frame = levelRoadReward(flair?.frame);
    return {
        title: title?.kind === 'title' && isRoadUnlocked(account, title) ? title : null,
        frame: frame?.kind === 'frame' && isRoadUnlocked(account, frame) ? frame : null
    };
}
