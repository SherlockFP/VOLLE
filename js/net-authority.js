// Host-side plausibility checks for remote player reports (movement, attack origin,
// skill use). Pure helpers so the rules are unit-tested without a Game instance.

// Horizontal speed a legit client can report: sprint 13 m/s, long jump 16 m/s, plus
// knockback/jump-pad headroom. Deliberately ~2x real so legit players never rubber-band.
export const REMOTE_MAX_SPEED = 30;
export const REMOTE_STEP_SLACK = 1.5;
// Jitter floor: two packets bunched by the network still get this much time budget.
const MIN_STEP_SECONDS = 0.1;
// A far jump (respawn, map teleporter) is adopted once this many consecutive
// samples agree with each other at the new location.
export const REMOTE_RELOCATE_SAMPLES = 3;

function stepAllowed(fromX, fromZ, fromT, x, z, t) {
    const seconds = Math.max(MIN_STEP_SECONDS, (t - fromT) / 1000);
    return Math.hypot(x - fromX, z - fromZ) <= REMOTE_MAX_SPEED * seconds + REMOTE_STEP_SLACK;
}

/**
 * Returns true when a remote movement sample at (x, z, timeMs) is physically reachable
 * from the last accepted one; mutates `anchor` (a per-player plain object). Rejected
 * samples are not adopted, so a speed hack cannot drag the host's view of the player.
 */
export function acceptRemoteStep(anchor, x, z, timeMs) {
    if (!anchor.init || stepAllowed(anchor.x, anchor.z, anchor.t, x, z, timeMs)) {
        anchor.init = true;
        anchor.x = x; anchor.z = z; anchor.t = timeMs;
        anchor.pending = 0;
        return true;
    }
    if (anchor.pending && stepAllowed(anchor.px, anchor.pz, anchor.pt, x, z, timeMs)) anchor.pending++;
    else anchor.pending = 1;
    anchor.px = x; anchor.pz = z; anchor.pt = timeMs;
    if (anchor.pending < REMOTE_RELOCATE_SAMPLES) return false;
    anchor.x = x; anchor.z = z; anchor.t = timeMs;
    anchor.pending = 0;
    return true;
}

/**
 * The attack origin a client reports is only a hint: it is pulled to within a latency
 * allowance of the host-tracked pose. Writes into `out` ({x,y,z}) and returns it.
 */
export function clampAttackOrigin(reported, hostPose, pingMs, out) {
    const ping = Math.min(250, Math.max(0, Number(pingMs) || 0));
    const tolerance = REMOTE_STEP_SLACK + 16 * (0.1 + ping / 1000);
    const dx = reported.x - hostPose.x, dy = reported.y - hostPose.y, dz = reported.z - hostPose.z;
    const dist = Math.hypot(dx, dy, dz);
    const scale = dist > tolerance ? tolerance / dist : 1;
    out.x = hostPose.x + dx * scale;
    out.y = hostPose.y + dy * scale;
    out.z = hostPose.z + dz * scale;
    return out;
}

// Latency a player is compensated for; past it the lag is theirs, not everyone else's.
export const REMOTE_RTT_CAP_MS = 300;

/**
 * How long the host holds a hit on a remote human before applying it: the round trip in
 * which their answer to the ball (a deflect, a dodge) can still arrive, plus jitter room.
 */
export function remoteHitGraceMs(rttMs) {
    return Math.min(REMOTE_RTT_CAP_MS, Math.max(0, rttMs || 0)) + 50;
}

/**
 * Gameplay loadouts are not synced, so the host locks each remote player to the first
 * skill they use in a match. A declared loadout would be just as client-chosen, so this
 * gives the same guarantee: one equipped skill per match, not the whole catalog.
 */
export function claimMatchSkill(entity, skillId, matchId) {
    if (entity._skillMatchId !== matchId) {
        entity._skillMatchId = matchId;
        entity._matchSkill = skillId;
    }
    return entity._matchSkill === skillId;
}
