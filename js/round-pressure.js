// round-pressure.js — stall breaker + comeback rules for casual matches.
//
// A round that drags escalates on a fixed schedule from the round's own clock:
//   calm -> PRESSURE (ball speed floor ramps up) -> ZONE (safe circle shrinks,
//   outside it chips HP). Every value is a pure function of the round's elapsed
// seconds, so host and clients draw the same circle without extra packets; only
// the host applies the damage and the ball floor (game.js). Ranked/competitive
// rulesets, hot potato, goal rush, rally duel and FFA never run it.

export const ROUND_PRESSURE = Object.freeze({
    pressureAt: 45,   // s into the round: ball starts heating
    zoneAt: 65,       // s: safe circle starts shrinking
    zoneFullAt: 95,   // s: circle reaches its minimum
    minRadius: 9,     // m, final safe circle
    maxBallMul: 1.6,  // ball speed floor at zoneFullAt, x base speed
    tickSeconds: 0.5,
    tickDamage: 4     // per tick outside the circle (8 HP/s)
});

export const PRESSURE_EXCLUDED_MODES = Object.freeze(['competitive', 'hotpotato', 'goal_rush', 'rally_duel', 'ffa']);

const clamp01 = v => Math.min(1, Math.max(0, v));

export function pressurePhase(elapsed, cfg = ROUND_PRESSURE) {
    if (!(elapsed >= cfg.pressureAt)) return 'calm';
    return elapsed >= cfg.zoneAt ? 'zone' : 'pressure';
}

// Ball speed floor multiplier: 1 until pressureAt, then linear to maxBallMul at zoneFullAt.
export function pressureBallMul(elapsed, cfg = ROUND_PRESSURE) {
    const k = clamp01((elapsed - cfg.pressureAt) / (cfg.zoneFullAt - cfg.pressureAt));
    return 1 + (cfg.maxBallMul - 1) * (Number.isFinite(k) ? k : 0);
}

// Safe-circle radius; fullRadius (covers the whole court) until zoneAt.
export function zoneRadius(elapsed, fullRadius, cfg = ROUND_PRESSURE) {
    const min = Math.min(cfg.minRadius, fullRadius);
    const k = clamp01((elapsed - cfg.zoneAt) / (cfg.zoneFullAt - cfg.zoneAt));
    return fullRadius + (min - fullRadius) * (Number.isFinite(k) ? k : 0);
}

export function isOutsideZone(x, z, cx, cz, radius) {
    return Math.hypot(x - cx, z - cz) > radius;
}

// Team that gets the round-start underdog shield: trailing by >= gap rounds.
export function underdogTeam(redScore, blueScore, gap = 2) {
    if (redScore - blueScore >= gap) return 'blue';
    if (blueScore - redScore >= gap) return 'red';
    return null;
}
