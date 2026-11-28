# Redis-backed realtime operations

Multiple API processes share game/lobby events and session disconnection through the official Socket.IO Redis adapter. PostgreSQL stores accounts, sessions, games, clocks, revisions, commands and AI budgets. Redis Pub/Sub stores no durable game records, cache keys or player evaluations. Each process keeps only its connected sockets and room membership locally; Redis forwards matching broadcasts and room-management commands to its peers.

## NestJS gateway

`apps/api/src/community/gateway.ts` uses `@WebSocketGateway`, `@WebSocketServer` and separate `@SubscribeMessage` methods for `game:join`, `game:move` and `game:resign`. Nest injects the existing community service and Redis settings. `afterInit` installs authentication, notifications and bounded timers; `onApplicationBootstrap` waits for the bounded Redis startup check. Connection/disconnection hooks manage user/session rooms and process-local credentials. Shutdown is idempotent and closes sockets, timers and Redis through Nest's lifecycle.

The gateway shares the API's HTTP server and existing `/socket.io` path; no additional public port or client protocol change is needed. Messages still require a real acknowledgment callback, return the existing `GameAck` contract, revalidate the session and delegate legal-move/revision/clock rules to the community service. Socket metadata contains only user ID/session hash. Exact allowed origins, the 16 KiB payload cap, WebSocket-only transport and server-side rate limits remain enforced. The HTTP and Socket.IO adapters are imported explicitly so runtime resolution does not depend on npm hoisting optional Nest drivers. Pinned gateway packages match Nest 11.2.11, with the Socket.IO adapter using the existing 4.8.4 server version.

The entrypoint keeps `await app.init()` followed by a non-awaited `app.listen()` so Vercel's captured-listen bootstrap does not deadlock. Using a Nest gateway does not itself change the hosted function/clock scheduling limitations below.

Use server-only environment variables on **every** API instance:

```dotenv
REDIS_URL=rediss://username:password@redis-host:6379
REDIS_CHANNEL_PREFIX=chess-coach:production
```

The supplied managed URL is configured only in ignored local `.env`. Never expose it through `NEXT_PUBLIC_*`, web build arguments, committed files or logs. Remote Redis requires `rediss`, trusted certificate verification and TLS `servername` set to the host. Plain `redis` is accepted only for localhost development/CI. Optional client metadata, maintenance negotiation and INFO ready checks are disabled for managed-proxy compatibility; readiness uses real authenticated publish/subscribe delivery instead.

All instances must use the same PostgreSQL database/schema and Redis channel prefix. If the prefix is empty/unset, the API derives it from the database host/name, schema and table prefix, excluding credentials. Separate environments/tests must use different prefixes even when sharing Redis. Test channels are random and no test runs FLUSHDB or deletes unrelated Redis data. Treat Redis as private server infrastructure: only API servers should receive its credentials.

The app uses WebSocket-only Socket.IO transport, so a connection stays with one backend for its lifetime and does not require the sticky routing needed by HTTP long-polling. HTTP requests and the two players' sockets can reach different API instances. Keep the existing same-origin `/socket.io` path and forward Upgrade/Connection headers. Membership/session/CSRF checks remain mandatory for every join, move and resignation.

Each authenticated connection joins its user room and a room named by its **session hash**. Logging out or exceeding the account session cap uses cluster-wide room disconnection. No raw account token or CSRF secret is published by those commands, and connection-state recovery that could bypass authentication is not enabled. Sessions remain revocable in PostgreSQL; every command checks them and periodic local checks also close expired sessions.

## Direct sockets for separately hosted frontend/API

On 2026-11-28, public probes of the reported Vercel deployment returned Engine.IO HTTP 400 through the frontend `/socket.io` rewrite but HTTP 101 directly from the API with the same frontend Origin header. The HTTP API proxy and health endpoint both returned 200. Use the API directly for WebSockets when the frontend proxy does not forward upgrades.

The web build sets the public socket origin from `API_ORIGIN` when `VERCEL=1`. An explicit `NEXT_PUBLIC_SOCKET_ORIGIN=https://your-api.example` overrides that choice on any host. Only a validated HTTP(S) origin is exposed; no credential, path, query or provider configuration is included. Local/Compose builds keep same-origin sockets unless explicitly configured. Changing the public origin requires rebuilding the frontend.

HTTP login/session/game requests remain relative to the frontend. The HttpOnly, SameSite=Strict account cookie is never returned to JavaScript or copied to another domain. On every socket connection/reconnection, the browser POSTs to `/api/community/socket-ticket` with its existing CSRF header and same-origin cookie. The API issues a random ticket, storing only its hash in PostgreSQL, bound to the authenticated session and exact frontend Origin. It expires after at most 60 seconds, is consumed atomically once across API processes, and is invalidated by session deletion. Issuance is limited to 30 per session/minute and eight outstanding tickets. Tickets travel only in Socket.IO authentication packets, never URLs or logs. No ticket request is made by account-free local study/play.

The gateway retains only the session hash after authentication and checks that session on every command/periodic validation. It removes consumed tickets and legacy cookie/CSRF fields from adapter-visible handshake metadata. Redis session-room revocation still applies. Transient ticket-request failures explicitly retry with capped delay even if the previous transport has already closed. Browser offline events pause the socket and cancel retries; online events open a fresh authenticated connection. The legacy cookie/CSRF socket handshake remains accepted for compatibility. Deploy the API first (ticket endpoint and additive storage table), then rebuild/redeploy the frontend. Keep the exact frontend URL in API `WEB_ORIGINS`. This direct route does not remove hosted connection lifetime or clock scheduling checks.

## Failures and recovery

Without `REDIS_URL`, one-process development works as before. When Redis is configured but invalid/unreachable, the API keeps health/accounts/local study available while online social/game mutations return 503 and socket connections are refused. It never silently falls back to isolated broadcasts. Login/logout still update PostgreSQL; if a revocation cannot be delivered during a network partition, the other process's per-command/periodic session checks remain the fallback.

On a Redis connection/probe failure, the affected process closes local socket transports. Clients pause moves, reconnect and reload lobby/game state from PostgreSQL. Temporary middleware failures are explicitly retryable, with delays capped at five seconds; invalid credentials require login. Publish/subscribe connection attempts have five-second timeouts, commands three seconds, and the delivery probe two seconds. Startup waits at most six seconds; reconnection continues with capped backoff and no unbounded offline message queue. Because Pub/Sub is transient, reconnect fetches current state rather than replaying missed packets. Revision/state-version checks and command IDs still reject stale/conflicting commands and deduplicate retries.

Every live process retains the existing 250ms deadline scan, without overlapping scans within that process. PostgreSQL locks serialize timeout settlement across replicas, and the resulting state is broadcast through Redis. Clocks remain based on persisted server deadlines through disconnect or restart. If **all** instances stop, expiry settles on the next read/command/restart; a Vercel-only deployment still needs function-compatible scheduling to broadcast flag fall without a subsequent request. This change does not deploy or certify Vercel hosting.

## Verification

```sh
npm test
npm run build
npm run test:e2e:redis
```

Redis integration tests use the configured `REDIS_URL` and isolated channel prefixes. They exercise cross-node game/lobby delivery, session-room disconnection, application-prefix isolation and subscriber disconnect/recovery. They are explicitly skipped if Redis is not configured. CI supplies its own local Redis and PostgreSQL services.

The cluster browser command starts **two actual API processes**, both using isolated PostgreSQL tables and one random Redis channel prefix. A test-only second frontend origin proxies one player's WebSocket to API B while HTTP requests go to API A; the opponent connects to API A. Existing multiplayer checks exercise moves, private browser evaluations, clocks, reconnect, rematches, helper restrictions and logout across those separate services. The proxy is a test fixture, not production application routing.

References: [Socket.IO Redis adapter](https://socket.io/docs/v4/redis-adapter/), [multiple-node transport requirements](https://socket.io/docs/v4/using-multiple-nodes/).
