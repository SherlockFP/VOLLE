# Server reliability

How the Node server keeps persisted player data safe, and the known remaining risks.
Regression tests: `tests/server-reliability.test.cjs`.

## What the server guarantees

**Damaged files are never treated as empty.** All JSON stores (`profiles.json`,
`payment-ledger.json`, `creator-maps.json`, `telemetry.json`,
`product-analytics.json`) load through `server/json-file.js`:

- A missing file (ENOENT) starts an empty store.
- Any other read error is thrown.
- If the file can't be parsed, or its root has the wrong shape, it is renamed to
  `<file>.corrupt-<timestamp>` and the server tries `<file>.bak`. If the backup
  works, it is copied back into place and loaded. If not, the constructor throws
  and the server refuses to start.
- Profile normalization is no longer inside a `catch`. One bad record stops
  startup instead of discarding every profile.

**Writes are atomic and keep one backup.** Each save writes `<file>.<pid>.tmp`
and renames it over the file. Before that, the previous version is hard-linked
(or copied) to `<file>.bak`.

**A failed save leaves memory as it was on disk.** If a save throws, `saveRecords`
restores the id → record map from the file on disk. It restores record objects in
place, because callers keep references to them. Every mutate-then-save path
(purchase, case, premium grant, claims, rewards, ledger, creator maps) is covered
through this one helper. A later unrelated save therefore can't commit a change
whose own save failed. The XP-boost path also keeps its own 503 handling.

**Match settlement is one write.** `ProfileStore.transaction(fn)` batches the
saves made inside `fn` into a single write, and rolls everything back if `fn` or
that write throws. `MatchAuthority.complete` uses it for:

- solo: the daily allowance and the reward
- ranked: both ratings and both rewards
- casual: all participants' rewards

**One bad request can't take the server down.** Each HTTP request runs inside an
exception boundary. An unexpected error is logged and answered with a 500 if no
headers have been sent; otherwise the socket is destroyed. Static file serving
now uses `await`, so it is inside that boundary too. When run as the main
process, the server logs `unhandledRejection` instead of crashing.

**Lifecycle and retry fixes:**

- Retrying `start` for a match that is already finalized replays the finalized
  result and doesn't make the player active again.
- `status` returns a previous finalized match even while another match is active.
- A live-market purchase retried after the market rotates at UTC midnight replays
  from its purchase receipt.
- Daily-challenge claim receipts carry their day. The previous day's receipts
  survive the rollover, so a claim retried just after midnight replays its result.
  Yesterday's receipt never blocks today's claim.
- Party invite cooldown entries are evicted once the cooldown has passed.

## Known risks, not fixed (with recommended design)

### Payment fulfillment spans two files (review finding #4)
`PaymentLedger.apply` saves the profile grant first and the ledger entry second.
If the process dies between the two writes, the profile is credited but the ledger
has no record. A webhook retry still can't double-credit:
`grantPremium` dedupes on `transactionId` through `premiumTransactions`. That
receipt list is capped at the last 100 per profile, so the gap only matters after
more than 100 later premium purchases on the same profile.

*Recommended:* move the ledger and premium balance into one SQLite transaction
in `accounts.db` (it already uses `node:sqlite`). Or write a `pending` ledger
entry first and reconcile pending entries against `premiumTransactions` at
startup.

### Multiple server processes on one data directory (#7)
Each process holds the whole store in memory. Two writers on the same
`DATA_DIR` lose each other's updates. Atomic rename and per-pid temp names only
prevent torn files. Render disables zero-downtime deploys for services that have
a persistent disk, so the normal deploy is single-writer.

*Recommended:* if this ever scales out, move profiles into SQLite, which has its
own locking. An exclusive lock file per `DATA_DIR` was considered and rejected.
Its stale-lock detection (pid liveness) doesn't work across containers, so a
crashed instance could block every later deploy.

### Payment ledger growth (#11)
The ledger is a permanent dedupe and audit record. It is kept entirely in memory
and rewritten as a whole on each payment. Each entry is about 250 bytes, and only
paid events are written, so 100k purchases is roughly 25 MB. It hasn't been
bounded, because dropping old entries would weaken event-id dedupe and lose the
financial history.

*Recommended:* the same SQLite move as #4: an indexed `payments(event_id PRIMARY KEY, ...)`
table with O(1) inserts and nothing held in memory.
