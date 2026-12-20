# 2026-12-20 — Progression loop pass

- Audit: `docs/PROGRESSION_AUDIT.md`.
- Fixed: account phantom coins (achievements / season contracts / movement trials now pay account XP for accounts), solo settlements 3→6/day so daily play tasks are reachable, 4th+ solo match no longer hangs on "settling".
- Added: Level Road (`js/level-road.js`, title/frame every level 2–55), Weekly Missions + Weekly Chest (server `server/weekly-mission-service.js`, `/api/profile/weekly/claim`; guest mirror `js/weekly-missions.js`), Map Mastery (`js/map-mastery.js`), menu next-unlock chip + Progress overlay + post-match Progress block (`js/progress-panel.js`, `css/progress.css`).
- Tests: `tests/progression-loop.test.mjs`; full suite 2574 pass / 0 fail / 1 skipped.
- Not verified: real multi-day play, real account weekly claim in a browser, phone menu chip height (44px touch target rule makes it tall).
