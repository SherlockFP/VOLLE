# Progression Audit — 2026-12-20

How a new player experiences the meta loop on day 1, week 1 and month 1, what
was broken, and what changed. Line numbers are from this commit.

## Loop as shipped (before this pass)

| Track | Owner | Per match | Notes |
|---|---|---|---|
| Account level (1–55, prestige 0–10) | client `js/prestige.js` | ~120–200 XP (`matchXp`) | Curve `100 + 50·(lv-1)`; Lv 55 = 76,950 XP ≈ 480 matches. **Unlocked nothing.** |
| Coins (guest) | client `js/store.js:520` | 40 loss / 120 win + ≤60 perf + 80 first-of-day | |
| Coins (account) | server `server/profile-store.js:916` | 40 loss / 120 verified MP win + 80 first-of-day | Solo always settles as loss (`server/match-authority.js:80`). |
| Battle Pass (50 tiers, 8 weeks) | server | 80/100 BP XP | 29,500 BP XP/season ≈ 330 matches; locked for guests. |
| Daily challenges (3/day) | server (accounts), `js/daily.js` (guests) | | |
| Login streak | server | — | +20/day, +150 every 7th. |
| Season contracts, achievements, movement trials | client only | | Pay coins locally. |
| Arena cards / earned cases | server | 1-in-3 case drop, drought guarantee | |

Pacing: an account playing 6 matches/day earns ≈ 240 match + 80 first + 20 streak
+ ~200 dailies ≈ 540 coins/day; shop items cost 150–500. Day 1 ≈ Lv 5, week 1
≈ Lv 14, month 1 ≈ Lv 30. Pacing is sensible; the gaps were missing goals and
broken grants, not numbers.

## Findings

1. **Phantom coins for accounts (bug).** Achievements (`js/achievements.js:165`),
   season contracts (`js/store.js` `claimSeasonContract`) and movement trials
   (`saveMovementTrialResult`) added coins to the local balance even for signed-in
   accounts. The server owns account currency, so the next profile sync
   (`_applyRemoteProfile`) silently erased them: the toast said "+700 coins", the
   balance dropped back. Up to 3,350 coins of season contracts alone never existed.
2. **Daily "Play 4/6 matches" unreachable solo (bug).** `pickChallenges`
   (`server/daily-challenge-service.js:35`) promises two play tasks completable in
   solo, but solo settlements were capped at 3/day (`canRewardSolo`), and match 4+
   was refused at start, so it never counted.
3. **4th+ solo match hung on "Settling your match rewards…" (bug).** The 429 from
   `/api/matches/start` became `started = false`, the client then waited on a
   settlement that could never exist and looped 12 retries (`js/main.js`
   `_startDeferredMatchRewardRetry`).
4. **Performance bonus is dead for accounts (verified, by design).**
   MatchAuthority always passes `score: 0, deflections: 0`
   (`server/match-authority.js:80,95-96`) because kills/deflects are browser
   claims; the bonus formula at `server/profile-store.js:916-919` therefore always
   pays 0. Guests still get it locally. Not "fixed" by trusting the client — that
   would be a coin exploit. The post-match card already drops 0-value rows, so no
   false "+0 performance" is shown. A real fix needs server-side stat authority
   (host-signed match stats), noted as follow-up.
5. **Account level unlocks nothing** (`js/prestige.js` comment above
   `applyAccountXp`): the main progress bar had no reward at the end of it.
6. **No weekly goal.** Dailies reset every 24 h, the battle pass spans 8 weeks;
   nothing in between gives a "come back 4 days this week" reason.
7. **Next goal not on screen.** Menu header shows only `Lv N`; the post-match
   daily ticks render inside the collapsed "Match details" disclosure
   (`js/ui.js:1654` inserts into `.pg-detail-body`).
8. **Dead state:** `cosmeticInventory` (`js/store.js:183`) is written into every
   save but never read or granted anywhere.
9. **Season contracts are local-only** and track client-reported deflects /
   longjumps, so they can never pay real account coins safely (now pay XP, see fix).
10. Phone menu (844×390): the Play panel and retention strip sit below the social
    sheet; the top bar is the only always-visible surface (mobile layout is owned
    elsewhere — the new progress chip lives in the top bar for this reason).

## Fixed

- (1, 9) `Store#grantLocalReward` — accounts receive browser-decided rewards as
  account XP (no exploit, never revoked); guests keep coins. Toasts, achievement
  grid and contract cards show the real unit.
- (2) Solo settlements raised to `SOLO_DAILY_REWARD_LIMIT = 6`
  (`server/profile-store.js:87`), matching the largest daily play task. Bounded:
  6 × 40 coins/day.
- (3) A refused start is remembered (`Store#lastMatchStartRefusal`); the
  post-match screen shows XP + "Daily solo rewards used (6/day)…" and no fake coins.

## Added

- **Level Road** (`js/level-road.js`): a reward at every level 2–55 — 43 titles,
  11 avatar frames. Derived from level + prestige (nothing to persist but the
  equipped choice), local flair only, no currency.
- **Weekly Missions + Weekly Chest**: play 12 matches, play on 4 days, claim 5
  dailies → chest of 300 coins + 1 earned Kickoff case. Server-authoritative for
  accounts (`server/weekly-mission-service.js`, advanced only by settled matches
  and server daily claims, idempotent claim `/api/profile/weekly/claim`); guest
  mirror `js/weekly-missions.js`.
- **Map Mastery** (`js/map-mastery.js`): Bronze/Silver/Gold/Diamond per map at
  3/10/25/50 matches, local flair.
- **Surfaces** (`js/progress-panel.js`, `css/progress.css`): menu top-bar chip
  "Next: <reward> · Lv N" with XP bar (turns gold when the chest is ready),
  equipped title + frame ring on the menu avatar, Progress overlay (road with
  equip, weekly missions + chest, mastery grid), and a visible post-match
  Progress block (road unlocks, next unlock bar, weekly ticks, mastery tick).

## Still open

- Server-verifiable performance stats (finding 4).
- Battle Pass locked for guests while the menu card still shows its tier.
- `cosmeticInventory` dead field (finding 8) — remove or grant.
- Multi-day progression and real-account claims were exercised in unit tests
  with a fake clock, not over real days.
