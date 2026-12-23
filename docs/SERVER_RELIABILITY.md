# Server reliability

How the Node server keeps persisted player data safe, and the known remaining risks.
Regression tests: `tests/server-reliability.test.cjs` (storage) and
`tests/server-multiplayer-load.test.mjs` (relay, lobbies, limits, deploys).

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

## Multiplayer under load

`node scripts/load-relay.mjs --rooms 50 --players 8` starts a throwaway server and
plays the worst case (every client relayed) at real packet rates. It reports CPU,
memory, added latency, dropped and lost messages, and what is left after abrupt
disconnects. When `loadGeneratorLoopDelayP99Ms` is close to the latency, the
generator is the bottleneck and the latency is an upper bound.

**Who a rate limit counts.** On Render the socket address is the platform's proxy, so
it is the same for all players. `server/client-address.js` uses `CF-Connecting-IP`
when `RENDER` is set, the last `X-Forwarded-For` entry when `TRUST_PROXY=1` (set it
behind any other reverse proxy), and the socket address otherwise. IPv6 counts per /64.
Limits apply per account or guest session. One address may spend 20 times the limit
in total, so players behind one NAT do not block each other. Login, registration,
guest sessions and payment webhooks stay limited per address only.

**Slow clients.** The server pings each relay socket while it sends. If a ping is
unanswered for 1.5 s, or 64 KiB are queued, superseded packets (movement, ball and bot
updates without identity, life or target changes) are skipped until the peer catches
up. Everything else is delivered in order. A peer with 4 MiB queued is disconnected.
A host over its message budget loses movement packets, not the room.

**Dead sockets and stale lobbies.** Idle relay sockets are pinged every 15 s, so a vanished
phone is noticed within 30 s. When a host's relay socket closes, its lobby leaves the public
list at once; it returns when the host re-registers (12 s keep-alive) or re-attaches.

**Abuse limits.** An unauthenticated relay socket may send 8 KiB and has 5 s. One identity
holds 6 relay sockets (a seventh closes the oldest) and one address 128. One owner
holds 3 lobbies (the oldest goes) and one address 40. Lobby codes, names, map and mode texts
are type-checked and bounded. A social hub code belongs to the account that registered it.

**Deploys.** On SIGTERM the server saves the lobby registry to
`DATA_DIR/lobby-handoff.json`, closes relay sockets with code 1012 and reason
`server_shutdown`, finishes running requests and exits. The next process reads the file
once if it is under 5 minutes old. Hosts keep their admission token and admitted
members, so the lobby can still start rewarded matches. Guest-hosted lobbies are only
carried over when `LOBBY_GUEST_SECRET` is set. Start the server with `node server.js`:
`npm start` does not pass SIGTERM on.

**Event-loop stalls.** Relayed games freeze whenever the process does synchronous
work. Static files are compressed on the thread pool. Product analytics are saved in
the background every 30 s (payments at once), so a crash can lose up to 30 s of
non-payment analytics events.

## Known risks, not fixed (with recommended design)

### Match state is lost on restart
`MatchAuthority` keeps running matches in memory. A match that started before a deploy
is not rewarded; the next one is.

### Profile saves block the event loop
`profiles.json` is rewritten as a whole, synchronously, on each economy change, so the
stall grows with the number of accounts. The SQLite move below also solves this.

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
