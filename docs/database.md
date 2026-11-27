# PostgreSQL operations

The running API uses PostgreSQL for accounts, sessions, friendships, invitations, games, clocks, idempotent commands, AI cache, quotas, spend reservations and telemetry. Browser Stockfish, deterministic explanations and IndexedDB studies need no database or account.

Put these values in root `.env` locally or the API host's private environment:

```dotenv
DATABASE_URL=postgresql://username:password@host:5432/database
DATABASE_SCHEMA=public
DATABASE_SSL=require
AI_ENABLED=false
```

Never commit `.env`, log the URL, put it in web build arguments, or expose it through `NEXT_PUBLIC_*`. The supplied database works with certificate-verified TLS. `DATABASE_SSL=disable` is only for a trusted local database without TLS; verification is never silently disabled after a connection error. An existing schema can be selected; creating a new schema requires database CREATE permission. Tables and additive columns are initialized automatically. The supplied database role supports public tables but cannot create schemas.

Run `npm run dev:api` or `npm run dev:all`. Without a reachable database, health remains available, account routes return 503, AI is unavailable, and local chess works normally. The API never substitutes an in-memory budget or account store. Normal operation requires no persistent API disk. A pool allows at most four connections per store (eight per API instance), with bounded connection, statement and lock timeouts. Use the provider's backups; remote latency affects online commands, so place the API near the database.

Community writes use shared PostgreSQL advisory transaction locks. Mutable game state is re-read under the lock before checking revision/turn, and notifications are sent after commit. AI reservations check quota, global concurrency and daily/monthly integer budgets atomically. Live jobs survive startup, stale locks expire after sixty seconds, and reserved spend is never refunded by restarting the process.

## Data and backups

The existing accounts, sessions, friendship, invitations, two games and six game commands have already been transferred to PostgreSQL. The old local files and one-time import tooling have been removed at the user's request. Use the PostgreSQL provider's backup and restore facilities for future backups.

## Verification and hosting

`npm test` uses `TEST_DATABASE_URL` when set, otherwise root `.env`'s `DATABASE_URL`. Every database fixture generates a unique prefix and cleanup lists only its exact prefixed table names. No application table is deleted. Without a URL, integration tests are explicitly skipped. Playwright requires a URL, gives its API a separate random prefix and cleans those tables on normal shutdown. Interrupted runners may leave prefixed test tables; do not delete other tables to clean up. CI provisions its own PostgreSQL service with TLS disabled only for the local container.

No Vercel deployment is claimed. Shared Redis now distributes Socket.IO broadcasts and session revocation across API processes. PostgreSQL remains authoritative for game histories, sessions and limits. Clock timers require at least one continuously running process; function-only hosting still needs compatible deadline scheduling and deployment verification. See [realtime operations](realtime.md). The database URL belongs only on the API host; the frontend uses `API_ORIGIN`.
