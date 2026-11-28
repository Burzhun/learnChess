# 2026-11-28 — Direct WebSocket routing and socket tickets

Read-only live probes reproduced the reported failure: the frontend wss endpoint returned Engine.IO 400 Bad request, while the API wss endpoint returned HTTP 101 with the same frontend Origin. An unauthenticated 101 confirms transport support, not authorization to join games. The frontend session proxy and direct API health both returned HTTP 200. No live account was created or credentials sent by these probes.

Implemented a validated public socket origin: Vercel builds default to API_ORIGIN, and NEXT_PUBLIC_SOCKET_ORIGIN can override it. Local/Compose defaults keep the same-origin connection. HTTP login/game requests remain proxied through the frontend. The client obtains fresh socket tickets through a CSRF-protected, no-store POST on every connection; tickets are SHA-256 hashes in PostgreSQL, origin/session bound, atomic one-use, limited to 60 seconds, 30 issuances/session/minute and eight outstanding tickets. Indexed expiry/session fields bound lookup/cleanup cost. Session deletion cascades tickets. Gateways revalidate session hashes and clear raw handshake credentials before adapter inspection. Transient auth failures and offline/online transitions explicitly reconnect with fresh tickets; stale auth callbacks are ignored. Existing Redis broadcasts/revocation, game rules and legacy handshakes remain supported.

Changed shared community contracts, API community controller/service/store/gateway/database identifiers, fixture cleanup, web configuration/client/retry handling, contract/security/browser tests and example/plan/deployment/realtime/decision docs. No dependencies changed or install was required. Existing development apps on 3000/3001 were left running.

Actual checks using local Node 20.17.0/npm 10.8.2:

- `npm test`: **115 passed in 26 files**, 185.36s. Includes replay/expiry/origin rejection, concurrent consumption by separate service instances, session revocation and outstanding-ticket limits.
- Final targeted checks after the Redis guard/index/metadata refinements: ticket-security and invalid-Redis tests **2 passed, 6 intentionally unselected**; the real network gateway test **1 passed, 4 unselected** in 42.45s, including no-cookie ticket authentication, CSRF requirement, replay rejection, scrubbed adapter metadata, legal moves, reconnect, logout, clock expiry and resignation.
- `npm run build --workspace=@chess-coach/api`: passed; final bundle 189.7 kB.
- Native Next.js 16.4.6 Turbopack production build of current frontend source in `.cache/socket-web`: passed with direct socket origin `http://localhost:3312`. The ignored fixture copies source/config, resolves the same installed Tailwind plugin explicitly and uses the existing dependencies. It avoids touching the running dev app or its `.next` directory. Fixture-only import/plugin resolution and environment-helper typing issues were corrected before the successful builds.
- `npm run typecheck`: all workspaces passed. Final isolated web builds repeated frontend typechecking after client retry/offline refinements.
- `npm run lint`, `npm run format:check`, `git diff --check`: passed; Git printed only line-ending notices.
- Cross-domain browser checks used `.cache/socket-playwright.config.ts`, API processes on 3311/3312 sharing Redis, frontend 3310 and test-facing origins 3100/3200. Public socket host was localhost, different from the frontend's 127.0.0.1; the test asserts no cookie exists on the socket host. The other browser routes its socket to the other API process, preserving real cross-process messaging. All data/channels use isolated fixture prefixes.
- The helper-restriction/custom-clock multiplayer scenario passed in 58.3s. The final reconnect scenario ran with `E2E_SOCKET_ORIGIN=http://localhost:3312 E2E_SECOND_SOCKET_ORIGIN=http://localhost:3311 npx --no-install playwright test --config .cache/socket-playwright.config.ts -g 'friend games send'`: **1 passed in 1.5m**. It covers direct routing, cookie-free auth, cross-process moves/clocks, private evaluations, offline pause, fresh-ticket reconnect, a deliberately injected ticket HTTP 503, resync, rematches and remote logout. These two scenarios passed on separate runs; initial full runs exposed the routed-socket offline simulation and client auth-recovery problems. Both were corrected before the final reconnect pass. The full two-test command was not repeated after the final client-only offline fix.
- `node .cache/verify-api-deployment.mjs --vercel`: passed with the compiled API outside the workspace, health 200 and ordinary account-disabled 503 under intercepted listen.
- Credential scan of the final API, original web artifacts and isolated web output: zero leaks. No provider calls, data flush or original application-table cleanup was added.

No deployment, Vercel CLI build, Docker run or hosted CI is claimed. Deploy the API first for the additive ticket table/endpoint, then rebuild and deploy the frontend. On the frontend, optionally set NEXT_PUBLIC_SOCKET_ORIGIN=https://learn-chess-server.vercel.app explicitly; Vercel otherwise derives it from API_ORIGIN. Keep the frontend origin allowed on the API. Manual check: the browser opens wss://learn-chess-server.vercel.app/socket.io with status 101, authenticated friends connect, moves synchronize, and reconnect/logout behave correctly. The previous frontend proxy endpoint can remain unsuitable for upgrades; the client now bypasses it. Hosted socket lifetimes and clock scheduling remain separate verification items.

---

# 2026-11-27 — NestJS gateway socket handling

Adapted the user's external ProjectSocketGateway as a structural reference. Replaced the manually constructed community/hub.ts with community/gateway.ts: WebSocketGateway/WebSocketServer decorators, injected service/options, separate SubscribeMessage handlers, init/connect/disconnect/bootstrap/shutdown hooks, and explicit manual acknowledgments. Register it in AppModule and explicitly configure Express/Socket.IO adapters in main.ts. Existing event names, HTTP port/path, exact Origin checks, session/CSRF validation, 16 KiB cap, legal/revision/clock rules, Redis sharing and process-local raw credentials remain. Added matching Nest 11.2.11 gateway packages and pinned the adapter to the existing Socket.IO 4.8.4. Updated gateway/protocol tests, Redis fail-closed checks, plan/operations/decision docs, lockfile and production dependency notices. The external reference file was read only. Existing separate-start-command edits and generated next-env.d.ts changes were preserved.

Actual verification with local Node 20.17.0/npm 10.8.2:

| Command/check                                                                                                         | Actual result                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm install --workspace=@chess-coach/api --save-exact @nestjs/websockets@11.2.11 @nestjs/platform-socket.io@11.2.11` | Added 11 packages, removed 4 during dependency reorganization; audit reported zero vulnerabilities.                                                                                                                                         |
| `npm test`                                                                                                            | **113 passed in 26 files**, 191.30s. Covers real socket authorization, malformed input, metadata privacy, legal moves, reconnect, logout, flag fall and resignation; invalid/missing ACKs do not access storage.                            |
| `npm run build --workspace=@chess-coach/api`                                                                          | Passed; 186.6 kB compiled API bundle.                                                                                                                                                                                                       |
| `npm run typecheck`                                                                                                   | All workspaces passed.                                                                                                                                                                                                                      |
| `npm run lint`, `npm run format:check`, `git diff --check`                                                            | Passed; Git printed only line-ending conversion notices.                                                                                                                                                                                    |
| `node .cache/verify-api-deployment.mjs --vercel`                                                                      | Passed with exit 0. Compiled bundle outside the repository, with no internal workspace packages, finishes intercepted startup and returns health 200 / unconfigured accounts 503.                                                           |
| `npx --no-install playwright test --config .cache/gateway-playwright.config.ts`                                       | **2 multiplayer browser tests passed in 2.3m** against two actual API processes sharing Redis. Moves, clocks, private helpers, reconnect, rematches, logout, resignation, independent helper rules, mobile layout and accessibility passed. |
| `node scripts/license-notices.mjs`                                                                                    | Regenerated 214 production dependency notices; new Nest packages have license text. The existing tokenizer metadata-only notice remains.                                                                                                    |
| `npm audit --omit=dev` and built-artifact credential scan                                                             | Zero vulnerabilities and zero credential leaks.                                                                                                                                                                                             |

The default development apps were already listening on 3000/3001 and were left running. Browser verification used ignored copies of the existing test runner/proxy on isolated API ports 3311/3312 and frontend 3310, with test-facing origins 3100/3200. Both origins forwarded account requests to the isolated fixture API, never the running development API. PostgreSQL tables and Redis channels used unique fixture prefixes; no application table or unrelated Redis key was targeted. This runs the existing multiplayer scenarios with the same browser protocol while avoiding the occupied default test ports. The existing compiled frontend was used; no new frontend build was needed for the API refactor.

Initial checks caught Nest's optional HTTP driver lookup changing after npm hoisting; explicit adapters resolved it. An expanded resignation test initially used the old disconnected client and was corrected to use the reconnected socket before the successful full suite. No deployment, Vercel CLI build, Docker run or hosted CI run is claimed. Manual check: connect two accounts to a friend game, exchange moves, reconnect one browser and verify the same position and clocks; then resign and offer a rematch. Hosted function/clock scheduling remains separate verification work.

---

# 2026-11-27 — Start aliases run current source with hot reload

The user clarified that start:web/start:api should run current source rather than compiled artifacts. Updated these root aliases to use the same Next.js development launcher and tsx watch command as dev:web/dev:api. Added explicit start:production:web and start:production:api aliases for compiled startup, retained the existing start:production alias, and corrected README examples. No dependencies, application source or build configuration changed.

Actual checks: both dev aliases and both revised start aliases returned HTTP 200 on temporary ports. A timestamp-only change to the API entrypoint triggered the tsx watcher restart; restored its timestamp afterward. Both explicit production aliases were also checked against existing builds. The temporary smoke runner handles Windows descendants exiting during process-tree cleanup and stops only its own processes. npm run lint and Prettier checks passed. The previous turn's all-workspace typecheck passed; unit/browser suites and builds were not rerun for these npm aliases. The pre-existing next-env.d.ts change was preserved. No install is needed. Run npm run start:web and npm run start:api in separate terminals from the repository root; neither command requires npm run build.

---

# 2026-11-27 — Separate web/API npm commands

Added root dev:web, start:web and start:api scripts alongside the existing dev:api and dev:all. README now shows separate development terminals and build-then-start production usage. No dependencies or application logic changed; no install or new build was needed. The pre-existing generated next-env.d.ts change was preserved.

Actual checks using local Node 20.17.0/npm 10.8.2:

- Started npm run dev:web, dev:api, start:web and start:api independently on temporary ports 3211–3214. Both web modes returned homepage HTTP 200; both API modes returned the validated health contract with HTTP 200. Production startup used the existing compiled artifacts. API checks disabled database/Redis/AI, avoiding application-data changes. Stopped only the process trees created for these checks.
- npm run typecheck: all workspaces passed.
- npm run lint: passed with zero warnings.
- Prettier checks for changed files and git diff --check: passed. Git printed only line-ending conversion notices.

Unit/browser suites were not rerun for these script aliases; actual separate-process startup exercises the changed commands directly. Manual use: run npm run dev:web and npm run dev:api in separate terminals from the repository root. Production: npm run build, then npm run start:web and npm run start:api in separate terminals.

---

# 2026-11-27 — API startup deadlock under Vercel listen interception

Read-only deployment probes found that the frontend homepage, /play and /login returned 200 and rendered in fresh Chromium without page errors or failed asset requests. Local Stockfish coaching loaded. API/session probes timed out with no response after 20 seconds, and the direct /health probe still had no response after 45 seconds. The user reported no runtime logs.

Vercel's public loader captures Server.listen without invoking the supplied callback, awaits module import, then binds the captured server. The API previously awaited Nest's listen promise at module scope; that promise needs the intercepted callback, so module import could not finish. The new bootstrap regression reproduces this failure in an isolated child process without any database credentials. It failed on the previous entrypoint at its import deadline, then passed after explicitly awaiting app.init and issuing the final app.listen without awaiting it.

Changed apps/api/src/main.ts, new apps/api/src/bootstrap.test.ts, the registration navigation wait in e2e/auth.spec.ts, and deployment/decision/verification notes. Preserved the pre-existing generated apps/web/next-env.d.ts change. No dependencies changed and no install was necessary.

Actual results with installed Node 20.17.0/npm 10.8.2:

- `npx --no-install vitest run apps/api/src/bootstrap.test.ts apps/web/config/api-origin.test.ts`: 4 tests passed in 2 files. The bootstrap test verifies successful module import, captured-server binding, health 200 and ordinary unconfigured-account 503.
- `npm run build --workspace=@chess-coach/api`: passed; compiled bundle 184.9 kB.
- `node .cache/verify-api-deployment.mjs` and the same command with `--vercel`: both passed with exit 0. Each copies the compiled API outside the repository without internal workspace packages. Both normal binding and host-intercepted binding returned health 200 and the expected account-storage-disabled 503.
- `npm run typecheck`: all workspaces passed.
- `npm run lint` and `npm run format:check`: passed. `git diff --check` passed with only line-ending conversion notices.
- `npm run test:e2e:production -- e2e/auth.spec.ts`: final run **3 passed in 27.9s**, covering real registration, restored sessions, login/logout, authentication failure handling and theme/mobile accessibility with isolated PostgreSQL tables. Initial registration runs exceeded the old five-second assertion window; the full flow passed under a temporary diagnostic timeout. Set only the registration navigation assertion to 12 seconds to cover the app's existing 10-second API deadline and navigation, then reran the original full command successfully. No production request deadline or security control was relaxed. Playwright printed its existing NO_COLOR/FORCE_COLOR warning.
- Built-artifact credential scan: zero leaks.

No deployment, Vercel CLI build, full unit/browser suite or hosted CI run is claimed. The API must be rebuilt/redeployed with this entrypoint fix; changing dashboard output settings alone cannot correct the startup deadlock. Manual check after deployment: /health returns 200 and /api/community/session returns JSON, then sign in through the frontend. If a specific frontend URL remains blank while / and /play work, collect that URL and its browser error before making frontend changes. Socket/clock scheduling under hosted function lifetimes remains separate verification work.

---

# 2026-11-27 — Vercel API workspace-module packaging

The API's FUNCTION_INVOCATION_FAILED runtime log reported ERR_MODULE_NOT_FOUND under /var/task/node_modules/@chess-coach/.... Added apps/api/vercel.json to build with the installed npm toolchain and select the existing compiled dist/main.js bundle via Output Directory dist. Updated deployment/decision notes with Root Directory apps/api, outside-root build-source access, dashboard overrides, private API environment settings and hosted smoke checks. No dependencies or application logic changed; no install was needed locally.

Actual verification with local Node 20.17.0/npm 10.8.2:

- `npm run build --workspace=@chess-coach/api`: passed; 184.9 kB compiled bundle, with no @chess-coach runtime references.
- `node .cache/verify-api-deployment.mjs`: passed with exit 0. Copied the compiled bundle into a fresh OS temporary runtime outside the repository, linked only installed third-party dependencies and omitted all internal workspace packages. With account storage/Redis/AI deliberately unconfigured, /health returned 200 with the expected contract and /api/community/session returned the normal 503 rather than a function crash. The verification script's initial Windows signal-exit cleanup was corrected before the successful run; temporary test code is ignored.
- `npm run typecheck`: all workspaces passed.
- `npm run lint`: passed with zero warnings.
- `npx --no-install vitest run apps/web/config/api-origin.test.ts`: 3 tests passed.
- `npm run test:e2e:production -- e2e/auth.spec.ts`: 3 production Chromium tests passed in 30.3s with the new API bundle and isolated PostgreSQL tables, covering registration, session restoration, login/logout, authentication failures and theme/mobile accessibility. Playwright printed only its existing NO_COLOR/FORCE_COLOR warning.
- Built-artifact credential scan: zero leaks.

No Vercel CLI build, deployment, full unit/browser suite or hosted CI was run. The isolated runtime proves the compiled API can start without workspace package links; the live deployment must still be rebuilt using the checked-in configuration. Manual check: deploy the API with the documented settings, verify /health returns 200 and the session endpoint returns JSON, then log in through the frontend. Socket/clock scheduling and Vercel function lifetimes remain separate hosted verification work.

---

# 2026-11-27 — API origin redirect-loop fix

The reported frontend session request returned a 308 with Location pointing to itself. Read-only requests confirmed the same redirect from the API URL with a doubled path slash; the normal API URL returned a separate 500. The supplied frontend API_ORIGIN ended in `/`.

Changed apps/web/config/api-origin.ts and its regression tests, apps/web/next.config.ts, .env.example and deployment/decision notes. Normalization trims whitespace/root slashes for all three proxy routes, retains the local fallback and rejects invalid or credential-bearing origins without echoing their values. No dependencies changed; no install was necessary.

Actual results with local Node 20.17.0/npm 10.8.2:

- `npx --no-install vitest run apps/web/config/api-origin.test.ts`: 3 tests passed.
- `npm run build --workspace=@chess-coach/web` with temporary `API_ORIGIN=http://127.0.0.1:3001/`: passed. The production routes manifest contains normalized community, Socket.IO and AI destinations with no doubled path slashes.
- `npm run typecheck`: all workspaces passed.
- `npm run lint`: passed with zero warnings.
- `npm run test:e2e:production -- e2e/auth.spec.ts`: 3 production Chromium tests passed in 29.0s, including real registration, session restoration, login/logout, theme/mobile accessibility and authentication failure handling against isolated test storage.
- `npm run format:check` and `git diff --check`: passed. Git reported only line-ending conversion notices. The built-artifact credential scan found zero leaks. Local web/API development services were restarted successfully after browser tests.

No deployment was performed. Set the frontend project's API_ORIGIN to `https://learn-chess-server.vercel.app` and redeploy. The normal API endpoint's 500 remains undiagnosed pending sanitized Vercel runtime logs. No full unit/browser suite, Docker or hosted CI run is claimed. Manual check after deployment: the frontend session request should stop redirecting to itself; investigate any remaining 500 in the API project's runtime logs.

---

# 2026-11-27 — Redis sharing across API services

Implemented the requested shared socket transport using pinned @socket.io/redis-adapter 8.3.0 and ioredis 6.1.0. Redis forwards game/lobby events and hashed-session-room disconnections between API processes; PostgreSQL remains authoritative. Raw session tokens/CSRF values are held in a local WeakMap rather than adapter-visible socket metadata. The real Redis URL is only in ignored server .env. Remote connections use verified TLS and explicit SNI; no browser credential or local engine/provider dependency was added.

Changed: new community/redis.ts and configuration/recovery tests; hub/service/main integration; browser retry handling for temporary handshake errors; API/root manifests and npm lockfile; example/Compose/CI configuration; two-process E2E runner, test-only frontend proxy and playwright.redis.config.ts; existing multiplayer tests select separate socket origins in cluster mode; README/plan/decision/database/deployment/realtime operations and dependency notices.

Actual results using installed Node 20.17.0/npm 10.8.2:

| Command/check                              | Actual result                                                                                                                                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pinned npm install                         | Added 9 packages; audit clean. ioredis 6.1.0 supports Node >=20.                                                                                                                                                                                                     |
| Supplied Redis TLS/PubSub probe            | Passed with explicit TLS servername and certificate verification. The endpoint initially rejected missing SNI; corrected without disabling verification.                                                                                                             |
| npm test                                   | **108 passed, 23 files**, 201.35 seconds.                                                                                                                                                                                                                            |
| Final focused Redis unit/integration rerun | **5 passed, 2 files**, 7.50 seconds. Includes real cross-node delivery, remote session-room disconnect, prefix isolation, subscriber outage and reconnect.                                                                                                           |
| npm run typecheck; npm run lint            | Passed across workspaces, zero lint warnings.                                                                                                                                                                                                                        |
| npm run build; final API rebuild           | Passed; final bundled API 184.9 KB. Raw socket authentication metadata hardening was covered by the following production browser run.                                                                                                                                |
| npm run test:e2e:redis                     | **2 passed**, 2.8 minutes, using two actual API processes on 3001/3002 and frontend origins 3100/3200. Moves, private engine helpers, clocks, reconnect, rematches, remote logout and per-player helper restrictions passed across services; no automatic LLM calls. |
| npm run format:check                       | Passed.                                                                                                                                                                                                                                                              |
| npm audit --omit=dev                       | Zero vulnerabilities from the live registry.                                                                                                                                                                                                                         |
| node scripts/license-notices.mjs           | Regenerated notices for 207 production packages; only the existing @tokenizer/token metadata-only notice remains.                                                                                                                                                    |
| Built web/public/API credential scan       | Zero occurrences of either database/Redis URL or passwords.                                                                                                                                                                                                          |
| Final PostgreSQL read after isolated tests | **2 accounts, 2 games, 6 commands** preserved. No application tables or unrelated Redis data were deleted/flushed.                                                                                                                                                   |

The initial outage test caught a reconnect after middleware rejection; temporary failures now expose a bounded retryable flag and the client retries with capped delay. Redis readiness verifies real delivery, offline command queues are disabled, async adapter errors are observed, and configured Redis failures pause online writes/close local transports for PostgreSQL resync. No-Redis single-process mode and browser-only study/Stockfish remain supported. CI provisions separate Redis/PostgreSQL services; hosted CI itself was not run here.

No Vercel deployment, Docker image run, full production browser-suite rerun, live provider billing or physical-device verification is claimed. Redis addresses cross-instance broadcasts/revocation; function-only hosting still needs compatible clock scheduling/deployment verification. The local development services are restored after the isolated tests. Manual check: log in on two clients against different API instances using the same Redis prefix, exchange moves/rematch, and log out from a different HTTP instance; the corresponding socket must disconnect.

---

# 2026-11-27 — PostgreSQL-only cleanup

The user requested removal of all obsolete local database components after the completed PostgreSQL transfer. Removed the one-time importer, CLI and importer test, both npm migration commands, the former native driver/types and 33 unused installed packages, 18 old database/sidecar/owner files, migration scratch scripts/source backups, and empty data directories. Updated the plan, README, operations/decision docs and historical descriptions; current instructions describe PostgreSQL and provider backups. Regenerated dependency notices. No backend behavior or browser persistence code changed.

Actual verification:

- Dependency uninstall with npm in offline mode passed; the removed drivers are absent from the installed tree and lockfile. App-owned source/configuration/documentation scans found no obsolete technology references or database filenames.
- PostgreSQL reads before deletion confirmed **2 accounts, 2 games and 6 commands**; cleanup never writes/deletes application records there. Browser IndexedDB was untouched.
- **npm test: 103 passed in 21 files, 198.67 seconds.** One retired importer test was removed; existing persistence, budgets, independent-connection moves/rematches, clocks, HTTP/Socket.IO, reconnect and session security checks remain.
- **npm run typecheck**, **npm run lint**, **npm run build** (web and API), and **npm run format:check** passed.
- **npm audit --omit=dev** queried the live registry and reported zero vulnerabilities. Notices regenerated for 198 production packages; the existing metadata-only notice for @tokenizer/token remains.
- Built web/public/API credential scan reported zero database URL/password occurrences.

**Final browser check:** `npx --no-install playwright test --config playwright.production.config.ts e2e/auth.spec.ts` — **3 passed**, 30.7 seconds: real registration/login/logout/session restore, mobile/theme accessibility and API failure fallback. The local dev services were restored afterward. No cloud deployment or full production browser suite is claimed for this removal-only change.

---

# 2026-11-27 — PostgreSQL migration

Requested scope: move backend persistence to the supplied PostgreSQL database. No cloud deployment or complete Vercel multiplayer redesign was requested. Core browser Stockfish, deterministic coaching and IndexedDB studies remain account-free and unchanged.

Changed files:

- API database adapter, app/config wiring and metrics: pinned pg client, verified TLS, bounded async pools, parameterized PostgreSQL SQL, BIGINT timestamps, safe integer conversion, sanitized failures and checked-out-client error handling.
- Community and AI stores/services, HTTP controller and Socket.IO hub: async operations, shared advisory transaction guards, mutable game re-read under the lock, atomic spend/job reservations, notifications after commit, and non-overlapping clock polling. Session/player joins reduce remote command round trips.
- Database fixtures, persistence/concurrency tests, API E2E runner, multiplayer waits and CI PostgreSQL service. Test cleanup explicitly lists exact randomly prefixed table names; it never drops application tables.
- npm manifests/lockfile, Docker/Compose environment, example configuration, README, plan/decisions/operations docs, regenerated dependency notices/inventory and README license fallbacks for pg-types/pgpass. The real connection URL is only in ignored local .env.

Actual commands/results (installed Node 20.17.0/npm 10.8.2):

| Command                                                                              | Actual result                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm installs of pg@8.23.1 and @types/pg@8.23.1                                       | Passed, exact versions pinned; install audit reported zero vulnerabilities. No Node runtime/pnpm/Corepack download.                                                                           |
| TLS connection probe                                                                 | Connected to PostgreSQL 18.3 with certificate verification. Role can create public tables but cannot create schemas; initialization uses public.                                              |
| npx --no-install vitest run apps/api --reporter=verbose                              | 21 passed in 6 files, 220.09s, before the additional race test and final command-path optimization.                                                                                           |
| npm test                                                                             | 104 passed in 22 files, 262.02s. This full run preceded the final command-query/connection-hardening changes; those are covered by the focused rerun below.                                   |
| npx --no-install vitest run apps/api/src/community --reporter=verbose --maxWorkers=1 | Final code: 11 passed in 2 files, 347.64s, including independent-connection move/rematch races, clocks, restart, sessions, Origin/CSRF, actual HTTP/Socket.IO delivery, reconnect and logout. |
| npm run typecheck                                                                    | Passed across all workspaces; final API build also rechecked TypeScript.                                                                                                                      |
| npm run lint                                                                         | Passed, zero warnings, including final source/test changes.                                                                                                                                   |
| npm run build; final npm run build --workspace=@chess-coach/api                      | Standalone web and bundled API passed; final API bundle 176.9 KB.                                                                                                                             |
| npm run format:check                                                                 | Passed.                                                                                                                                                                                       |
| npm audit --omit=dev                                                                 | Passed against the live registry, zero vulnerabilities.                                                                                                                                       |
| node scripts/license-notices.mjs                                                     | 198 production packages; new pg-types/pgpass MIT texts included from installed READMEs. Existing @tokenizer/token metadata-only notice remains unchanged.                                     |
| Credential scan of built static/prerendered web, public assets and API bundle        | Zero occurrences of the database URL/password. Values were never printed by the scan.                                                                                                         |

Initial checks exposed CREATE SCHEMA permission denial and old local-database test timeouts. Public-table initialization, isolated test prefixes and remote-aware waits corrected those. Automatic approval review rejected a cleanup expression that appeared to use unprefixed names; it was changed to explicitly qualified, randomly prefixed exact table names and the safer test run was approved. No application table was deleted. A later overlapping DB/browser stress run produced lock/idle-transaction timeouts and unchecked client error events; checked-out clients now handle errors, idle transactions have a 60s ceiling, and statement/lock waits remain bounded. The final focused backend rerun passed without competing browser load. Initial browser runs had 3 auth passes and 2 multiplayer timing failures. After reducing session/game queries and allowing the existing bounded online network wait, the final production rerun passed all five checks.

**Final browser command:** `npx --no-install playwright test --config playwright.production.config.ts e2e/multiplayer.spec.ts e2e/auth.spec.ts` — **5 passed**, 2.2 minutes. Includes actual registration/login/logout/session restore, dark/light/mobile accessibility, API failure fallback, two-browser moves/clocks/reconnect/rematches, helper permissions, disabled-player zero engine requests and zero automatic LLM calls. The complete production browser suite was not rerun for this backend-focused change.

No hosted Vercel deployment, Docker image execution, hosted CI run, live LLM billing or physical Safari/iOS check is claimed. The API still uses one realtime process until shared Socket.IO delivery/revocation and function-compatible clock scheduling are implemented. Production PostgreSQL should use provider backups and a nearby API region. Recommended manual check: log in with an existing account, open a migrated friend game, then make moves/reconnect and confirm both boards/clocks agree; local Stockfish/studies should remain usable without the API.

Final local smoke: `npm run dev:all` is running on web port 3000/API port 3001. `/play` returned 200, `/health` returned ok, the same-origin account session returned a valid guest state, and AI status remained disabled. A final PostgreSQL read confirmed 2 accounts, 2 games and 6 commands after test cleanup.

---

# Verification

## Restart from the original Stockfish position — 2026-11-27

Added a reset-icon **Restart** action below the local Stockfish board. It shares New game's handler, recreating a fresh study from the current game's complete `initialFen`; custom placement, initial turn and rights survive, while player side and difficulty stay selected. The new-study remount clears move previews, reviewed history and animation; existing cancellation/node guards discard old opponent work. When the player is Black and White moves first, Stockfish opens again. Shared friend games and study mode have no local Restart control.

Changed `apps/web/components/engine-game.tsx`, `play-surface.tsx`, existing custom-position/board-controls/multiplayer browser checks, README, PROJECT_PLAN, decision log and this report. No dependencies changed, so no install was needed. Typecheck, lint and build passed. `npm test`: **100 passed**, 21 files, 4.62 s. `npm run test:e2e -- e2e/custom-position.spec.ts e2e/board-controls.spec.ts e2e/multiplayer.spec.ts`: **10 passed**, 26.3 s. Browser coverage verifies custom-root/difficulty preservation, restarting as Black, preview cleanup, old-worker cancellation, proximity to the board and absence from friend/study modes. The full production browser suite was not rerun for this focused addition.

Manual check: make moves from a custom setup, click Restart below the board, and confirm the original arrangement returns with the same side/difficulty.

## Remove redundant Stockfish coaching selector — 2026-11-27

Removed the coaching-level selector and matching hint from local Stockfish games. Difficulty continues to control both searches. Independent study/friend coaching controls remain available. Changed `apps/web/components/engine-panel.tsx`, the existing settings/custom-position/board-controls/history/design browser assertions, README, PROJECT_PLAN and the decision/multiplayer/verification documentation. No dependency or engine-behavior changes; no install was needed.

Actual checks: `npm run typecheck`, `npm run lint`, `npm run build` and `npm run format:check` passed. `npm test`: **100 passed**, 21 files, 7.27 s. `npm run test:e2e -- e2e/settings.spec.ts e2e/custom-position.spec.ts e2e/board-controls.spec.ts e2e/move-history.spec.ts e2e/night-design.spec.ts`: **16 passed**, 1.0 min. The existing all-four-levels test verifies the selector is absent, the coaching reply names the chosen difficulty and the opponent reuses that reply. No new unit tests were added for this display-only change. The full production browser suite was not rerun for this follow-up.

Manual check: open Play Stockfish, confirm Difficulty is the only strength selector, change it and optionally preview a move to see coaching at that difficulty.

## Linked AI/coaching difficulty and custom Stockfish positions — 2026-11-27

In local Stockfish games, Difficulty now controls both opponent and coaching strength. The coaching selector is read-only and always displays the same level. Both searches use the same skill, advanced search settings and full-history cache key, preserving reuse of the chosen `bestmove` when a preview is confirmed. Saved study/friend coaching preferences remain independent. The local opponent still defaults to Beginner and review remains opt-in.

Custom position opens a separate draft from the current board. It supports native drag/drop, source/destination clicks, arrow-key navigation, palettes for both sides, erasure of non-kings and clear-to-kings. Exactly one king per side remains throughout editing; choosing a palette king relocates it. Player side, side to move, difficulty and available castling rights are configurable. All setups pass strict schemas and chess.js FEN validation plus non-moving-king attack checks before starting. Edits invalidate stale en-passant/counters and unavailable castling rights. Full FEN becomes the explicit new study root. Cancel leaves the current game/history intact. Opening setup cancels opponent/coaching work; late results cannot affect the applied custom game. New game/color/difficulty changes restart the same root; Standard game restores normal chess.

The shipped source archive was inspected locally: `stockfish.js-19.0.1/src/nnue/features/half_ka_v2_hm.h` defines `MaxActiveDimensions = 32`. The editor enforces that real 32-piece capacity, while allowing extra queens or other individual types within the total. Kings-only, checkmate and stalemate positions show their ordinary terminal state rather than an engine failure. No new dependency, account, API, provider key or LLM request is needed.

Changed files:

- New `apps/web/features/position-setup.ts`, `position-setup.test.ts`, `components/position-editor.tsx` and `e2e/custom-position.spec.ts`.
- Updated `components/engine-game.tsx`, `play-surface.tsx`, `engine-panel.tsx`, `features/strengths.ts`, `strengths.test.ts` and global CSS.
- Updated strength, board-control, history and design browser tests to assert read-only matched coaching; README, PROJECT_PLAN, decision log, multiplayer documentation and this report.

Actual checks using installed Node.js/npm:

- `npm run typecheck`: passed all workspaces.
- `npm run lint`: passed, zero warnings.
- `npm test`: **100 passed**, 21 files, 8.00 s.
- `npm run test:e2e -- e2e/custom-position.spec.ts e2e/settings.spec.ts`: **7 passed**, 21.9 s.
- `npm run test:e2e:production`: **49 passed**, 1.5 min, including all prior friend-game/account/study cases and both offline tests.
- `npm run build`: passed standalone web and bundled API.
- `npm run format:check`: passed. No dependency changes or install command was needed.

Unit fixtures cover full FEN metadata, castling/en-passant, immutable edits, permanent kings, king relocation, extra pieces of either color, actual custom-root move replay, lost castling rights, adjacent kings, checked non-moving king, checked side to move, back-rank pawns, terminal boards, malformed input and engine capacity. Browser checks cover real drag/drop, keyboard navigation, add/erase/clear, invalid-start blocking, both player colors, AI opening from custom roots, cancel, old-search cancellation, real Stockfish replies, revert/restart/standard reset, all four automatically matched levels, zero automatic AI requests and mobile dark/light accessibility. Desktop and mobile editor screenshots in `.cache/qa/custom-position-*.png` were visually inspected.

The draft editor permits temporarily unsafe arrangements so pieces can be rearranged; Start this position stays disabled until the position is playable or a valid terminal board. Custom games remain local and session-only, like existing Stockfish games. Physical Safari/iOS and hosted deployment were not tested.

No check failed in this follow-up. The live `/play` preview on port 3000 returned HTTP **200** and includes Custom position and the matched-coaching indicator. Manual check: choose a Difficulty and confirm coaching follows it, open Custom position, clear to kings, place pieces for both sides, choose the side to move and start. Cancel should preserve the existing game; New game should restart the custom root and Standard game should restore normal chess.

## Friend clocks, per-player helpers, rematches and review defaults — 2026-11-26

New friend invitations default to **5+3** and let the host choose presets, custom 1–180 minutes with 0–60 seconds increment, or untimed play. Separate host/friend helper choices are mapped to White/Black, displayed before acceptance, and stored as immutable game rules. Existing games migrate additively to their original untimed/both-assisted behavior. Above/below-board player clocks show active side and low time, using server snapshots and browser monotonic elapsed time. The server stores remaining times/deadlines, awards increments once, settles overdue games on reads/commands and broadcasts idle flag falls through Socket.IO. Clocks start on acceptance and continue through disconnect, history review and API downtime. All game endings stop clocks.

Online moves now send immediately with no tentative review/confirm controls. A helpers-disabled player sees no engine/coaching/weakness/animation/optional-AI controls and starts no in-game search; the other player's allowance is independent. Local Stockfish review starts unchecked for each new game and remains available by explicit opt-in. After game over, Offer/Cancel/Accept/Decline rematch actions create one linked new game on consent, with swapped colors, unchanged time control and helper permissions following the same people. Existing results/history remain intact.

Changed files:

- `packages/contracts/src/community.ts`: validated settings, clocks, snapshot ordering and rematch actions.
- `apps/api/src/community/{store,service,hub,controller}.ts`, new `clocks.ts` and `games.test.ts`, extended `community.test.ts`: additive migration, authoritative clock lifecycle, persisted rematches and HTTP/Socket.IO authorization.
- `apps/web/components/{friends,play-surface,ui/icon}.tsx`, new `game-settings.tsx` and `player-clock.tsx`, `features/community.ts`, global CSS and privacy page: configuration, clock display, helper gating, immediate online moves and local review defaults.
- Updated multiplayer, Stockfish review, continuation, strength/theme/arrow browser tests and README/PROJECT_PLAN/decision/multiplayer documentation. No dependency or installation changes.

Actual checks:

- `npm run typecheck`: passed all workspaces.
- `npm run lint`: passed, zero warnings.
- `npm test`: **90 passed**, 20 files, 6.08 s.
- `npm run build`: passed standalone web and bundled API.
- The initial focused development browser run had **16 passed, 2 failed**. Both friend-game tests were rerun after fixing the time-control label and helpers-off accessibility: `npm run test:e2e -- e2e/multiplayer.spec.ts` **2 passed**, 33.5 s.
- `npm run test:e2e:production`: **45 passed**, 1.3 min, final complete run, including production offline cases and both new two-browser game flows.
- `npm run format:check`: passed.

New service fixtures cover server elapsed time, exact increment accounting, illegal/stale/duplicate commands, late-move timeout persistence, idle expiry once, clock stopping on resignation/checkmate, bare-king timeout draw, settings validation, stranger/self-accept denial, rematch decline/reoffer/idempotency, color/permission preservation, legacy migration and clock persistence through storage reopening. The HTTP/Socket.IO integration test advances the server time source and requires an unsolicited timer-driven timeout update. Two-browser E2E covers both-assisted and asymmetric-helper games, invitation rules, custom controls, immediate moves, synchronized clock displays, history, reconnect, rematch consent and logout socket revocation. The disabled participant records zero engine/AI requests. Mobile dark/light axe checks run without exclusions.

Initial browser failures exposed an exact-label lookup that included nested select options, plus an unnamed-role control group and a nested complementary landmark in the helpers-off layout. Explicit labels and appropriate group/region semantics fixed these; no accessibility rules were disabled. Tests that exercise optional Stockfish preview now explicitly opt in rather than depending on the old default.

The first full production run had **44 passed, 1 failed**: the opening-animation test depended on the former default-on review behavior and observed the legitimate automatic opponent reply. That preview test now explicitly enables review; the final complete production rerun passes all 45 tests. Desktop dark and mobile light clock screenshots (`.cache/qa/friend-clocks-desktop.png` and `friend-clocks-mobile.png`) were visually inspected.

Limitations: helper permissions govern this app's game UI, not external tools or other study tabs. No client lag compensation is trusted. Timeout material handling covers a bare-king opponent and chess.js insufficient material; it does not solve all composed impossible-mate positions. Physical Safari/iOS, hosted deployment and multi-replica operation were not tested. The single-process API requirement remains.

The updated local API was restarted against the existing persistent database. Friends on port 3000, the proxied account-session endpoint and API health on 3001 each returned HTTP **200**; temporary production port 3100 is stopped. Manual check: invite a friend with a clock and different helper allowances, check both boards' clocks and immediate moves, resign and accept a rematch, then verify swapped colors and retained player permissions. In local Stockfish play, verify review starts unchecked and explicitly enabling it restores confirm/cancel.

## Conventional registration/login and arrow visibility — 2026-11-26

Added dedicated `/login` and `/register` pages with a shared centered form, dark/light styling, mobile layout, clear navigation, full-width submit actions, password autofill and a show/hide control. Registration confirms the password locally; only username/password pass through the shared strict credential contract to the existing API. Mismatches focus the confirmation field without making a request. Submissions show loading states and real server/connection errors. Successful authentication opens `/account`, restored sessions show friends/play actions, and logout returns to `/login`. Guest study and local Stockfish links remain available. Password recovery and third-party login are not implemented.

The earlier arrow report was also addressed: a real guided/confirmed-move reproduction produced visible arrows but found the switch below the desktop viewport. The switch now sits above the board, with off/loading/unavailable/arrow-count feedback and explicit Enable analysis / Retry AI plans actions. Existing conditional legal replay, persistence and clearing behavior remain intact.

Changed files: `apps/web/components/account.tsx`, `app/login/page.tsx`, `app/register/page.tsx`, `components/app-shell.tsx`, `components/play-surface.tsx`, `app/globals.css`, `e2e/auth.spec.ts`, `e2e/multiplayer.spec.ts`, `e2e/play.spec.ts`, `e2e/ai-plans.spec.ts`, README, PROJECT_PLAN and the decision/multiplayer/verification documentation. No dependencies or backend authentication contracts changed; no install was needed.

Actual checks using installed Node.js/npm:

- `npm run typecheck`: passed all workspaces.
- `npm run lint`: passed with zero warnings after escaping JSX apostrophes.
- `npm test`: **84 passed**, 19 files, 7.46 s.
- `npm run build`: passed standalone Next.js web (including `/login` and `/register`) and bundled NestJS API.
- `npm run test:e2e -- e2e/auth.spec.ts e2e/multiplayer.spec.ts e2e/play.spec.ts e2e/ai-plans.spec.ts`: **10 passed**, 43.8 s, final development run.
- `npm run test:e2e:production -- e2e/auth.spec.ts e2e/multiplayer.spec.ts e2e/play.spec.ts e2e/ai-plans.spec.ts`: **10 passed**, 37.2 s, against the compiled app and isolated local test API used at that stage.
- `npm run format:check`: passed.

Browser coverage includes real signup, matching-password validation with zero premature requests, password visibility, safe request shape, HttpOnly cookie, reload/session restoration, logout, incorrect-password error, successful keyboard login, mocked rate limiting, API-offline guest play, both themes and desktop/mobile accessibility/overflow. Existing two-browser friendship/invitation/move/reconnect/session-revocation flow passes with the new account routes. Arrow checks validate actual SVG markers, both colors, guided confirmation, settings persistence, off/error recovery and clearing on navigation/reset. Desktop dark login, light registration and mobile dark registration screenshots in `.cache/qa/auth-*.png` were visually inspected.

Initial focused checks exposed unescaped JSX apostrophes, an unstyled inline link and test selectors that also matched Next.js's route announcer. These were corrected. Route-navigation waits were added to the multiplayer test to avoid filling the outgoing form before a login/register navigation completed. A repeated accessibility failure was traced to the development server serving the prior CSS; refreshing the verified workspace preview served the corrected underline and the final focused development run passed. No assertions were removed or accessibility rules disabled. Physical Safari/iOS and hosted deployment were not tested.

The local frontend remains available on `http://127.0.0.1:3000`. The existing account API was started with installed Node.js and the built `apps/api/dist/main.js` on loopback port 3001, using its normal persistent database. `/login`, `/register` and the proxied anonymous `/api/community/session` each returned HTTP **200**. Temporary production port 3100 is stopped. Manual check: open Create account, confirm a password, sign up, log out, then log in again; check the same forms with the page-theme selector and a narrow window.

## Optional main-board AI-plan arrows — 2026-11-25

Added a saved **Show AI plans / Hide AI plans** action beside the main board in local Stockfish games. After a confirmed engine move, it draws up to three distinct possible AI follow-ups from current coaching analysis. The human moves next, so every arrow is accompanied by its prerequisite human move and the AI SAN/source/destination, for example, “If you play Nf3, AI may play Nc6 (b8 → c6).” These are conditional engine examples at the labelled coaching strength, not guaranteed reduced-skill choices, forced plans or human probabilities. Duplicate arrow geometry is suppressed. Whole bounded candidate lines are replayed with chess.js and full study history, and SAN is regenerated rather than trusted.

The option starts off and persists through local preferences. Arrows are suppressed during human move previews, history review, AI turns, terminal positions and stale/off/unavailable analysis; valid plans can reappear at the restored live post-AI position. Loading and unavailable messages are supported. The display reuses existing analysis, launches no additional search and makes no LLM call. It uses the installed react-chessboard controlled Arrow API, which combines supplied and manually drawn arrows. The board has a matching accessible textual description. Study/friend routes do not expose the AI-opponent option.

Changed files:

- New `apps/web/features/ai-plans.ts`, `ai-plans.test.ts`, `components/ai-plans.tsx` and `e2e/ai-plans.spec.ts`.
- Updated `components/chess-board.tsx`, `engine-game.tsx`, `play-surface.tsx`, preference store and `packages/contracts/src/preferences.ts` for the opt-in boolean, arrows and explanations.
- Updated global CSS, legacy/malformed preference tests, multiplayer absence checks and the settings browser test's initialization check.
- Updated README, M13 follow-up specification, decision log and this report. No dependency, backend endpoint, API credential or installation change was needed.

Actual commands on installed **Node 20.17.0 / npm 10.8.2**:

| Command                                                     | Final result                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `npm run typecheck`                                         | Passed all workspaces.                                                                           |
| `npm run lint`                                              | Passed, zero warnings.                                                                           |
| `npm test`                                                  | **84 passed**, 19 files; 3.51 s.                                                                 |
| `npm run test:e2e -- e2e/ai-plans.spec.ts e2e/play.spec.ts` | **5 passed**, 15.4 s, after the hover fix.                                                       |
| `npm run test:e2e`                                          | **38 passed, 2 intentionally skipped** production-only offline cases; 1.0 min, on the final run. |
| `npm run build`                                             | Passed standalone web and bundled API.                                                           |
| `npm run test:e2e:production`                               | **40 passed**, 51.0 s, including both offline cases.                                             |
| `npm run format:check`                                      | Passed.                                                                                          |
| `npm audit`                                                 | Zero vulnerabilities.                                                                            |

Unit fixtures cover both AI colors, conditional replies, untrusted SAN, illegal suffixes, stale results, short/duplicate lines, the three-arrow cap, castling, human and AI en passant, underpromotion, repetition and terminal positions. Real-browser checks replay each displayed human/AI pair, compare its squares with the actual board SVG markers, verify zero extra Worker creation when toggling existing analysis, and record zero automatic AI requests. They exercise hide/show, pending previews, cancel, history/live navigation, revert/new game, persisted preferences, Black orientation, mobile overflow, both themes and analysis-off/failed-worker states. Multiplayer checks confirm the option is absent. The mobile screenshot `.cache/qa/ai-plans-mobile.png` was inspected. Physical Safari/iOS and hosted deployment were not tested.

Initial targeted validation found one light-theme contrast failure on a pressed button while hovered; the active hover style now retains its contrasting action background. An initial full development run had **37 passed, 1 failed, 2 skipped**, with the existing coaching-setting persistence assertion failing. Its setup now waits for the client board to be ready and asserts the selected coaching value immediately; the complete development and production reruns pass. No failures remain in the final checks.

The preview at **http://127.0.0.1:3000/play** returned HTTP **200** and remains running; temporary API/production test services on 3001/3100 are stopped. Manual check: click Show AI plans, make a move and let Stockfish reply, then inspect the main-board arrows and their conditional explanations. Preview another move to clear them, cancel to restore the live plans, and switch to Black to check the opposite orientation.

## Night Analyst implementation and dark mode — 2026-11-25

Implemented the user's selected second option, **B / Night Analyst**, using real components and CSS rather than a background mockup image. The app now has a graphite/cobalt theme, a compact icon-and-text navigation rail with active-route state, a dominant main board and nearby action dock, a middle column containing the optional smaller continuation board and scrolling move history, and a right-hand Coach/Engine/Moves inspector. The study variation tree remains available below. Tablet layouts stack the inspector; mobile uses horizontal navigation and a single-column workspace. The existing game, preview, revert, branching, account and Socket.IO flows remain functional.

The header adds an accessible one-click **Toggle dark mode** button alongside saved **Dark / Light / System** selection. Theme changes preserve the current board position and remain independent of board colors. New preference stores start with Brown boards; existing saved colors and legacy Sage defaults are restored as before. Continuation controls have shorter visual labels while preserving their original accessible names, reduced-motion support and cancellation. Additional line context is available under About this line, and the technical FEN is available under Position FEN.

Changed files:

- New `apps/web/components/app-shell.tsx`; updated `app/layout.tsx`, the global stylesheet, theme selector, shared icon set and initial preferences.
- Updated study workspace, play surface, engine game/panel, move-history button styling and continuation player.
- New `e2e/night-design.spec.ts`; updated the light background expectation in `e2e/board-controls.spec.ts`.
- Updated README, approved M13 design follow-up, decision log and concept-selection note. No new dependency, external font, API protocol or service requirement was introduced; existing dependencies were used without a new install.

Actual commands with installed **Node 20.17.0 / npm 10.8.2**:

| Command                                                                                        | Result                                                                        |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `npm run typecheck`                                                                            | Passed all workspaces.                                                        |
| `npm run lint`                                                                                 | Passed with zero warnings.                                                    |
| `npm test`                                                                                     | **73 passed**, 18 files; 3.44 s.                                              |
| `npm run test:e2e -- e2e/night-design.spec.ts e2e/settings.spec.ts e2e/board-controls.spec.ts` | **8 passed**, 23.2 s.                                                         |
| `npm run test:e2e`                                                                             | **36 passed, 2 intentionally skipped** production-only offline cases; 56.6 s. |
| `npm run build`                                                                                | Passed standalone web and bundled API.                                        |
| `npm run test:e2e:production`                                                                  | **38 passed**, 47.4 s, including both offline cases.                          |
| `npm run format:check`                                                                         | Passed.                                                                       |
| `npm audit`                                                                                    | Zero vulnerabilities.                                                         |

New browser checks verify active-route navigation, fresh dark/Brown defaults, main/continuation/inspector top alignment within 3 px, a smaller continuation board, history beneath it, and a one-click theme change without altering the preview FEN. They test overflow and board usability at widths **390, 768, 1024 and 1280**, theme reload persistence and axe accessibility in both themes. Existing suites cover confirmed-move synchronization, private friend review, engine failure, stale-reply cancellation, opening guides, move history/branches, explicit optional AI and offline play. No test failures remain.

Desktop and mobile screenshots under `.cache/qa/night-analyst-desktop.png`, `.cache/qa/night-analyst-mobile-dark.png` and `.cache/qa/night-analyst-mobile-light.png` were inspected. The screenshot checks clear axe's temporary focus and reset scroll before capture so sticky navigation is shown in its ordinary position. Physical Safari/iOS and hosted deployment were not tested.

The loopback preview at **http://127.0.0.1:3000/play** returned HTTP **200** and remains running. Temporary API/production test services on 3001/3100 are stopped. Manual check: open Play Stockfish, preview a move and enable board animation; inspect the three desktop columns and the adjacent action dock. Use the sun/moon button to switch themes, reload to check persistence, and repeat on a narrow viewport. On Study, the existing branches and tree should remain available below the board area.

## Compact move history and Play from here — 2026-11-25

Replaced committed-move button rows beneath the main board and in the Moves tab with a shared, native single-select list. It is at most 320 px wide and 160 px high, scrolls vertically and supports keyboard selection. Study history keeps the remainder of the reviewed line available when selecting an ancestor. Selecting a move synchronizes its board/coaching and gates board input; **Play from here** enables continuation. Existing tree and Back/Forward navigation stays direct.

In local Stockfish games, selection remains a private review of the live path until Play from here selects that existing node as the live position. The full ancestor history and sibling branches remain intact, pending opponent work is canceled and Stockfish takes its own color's turn. **Return to live position** exits review without resuming an older position. Pending move previews disable history selection. Terminal positions cannot resume; an earlier playable position can. Friend-game history exposes private review and return-to-live without a rewind action or network move.

Changed files:

- New `apps/web/components/move-history.tsx` and `features/history-path.ts` / `history-path.test.ts`.
- Updated `components/workspace.tsx`, `play-surface.tsx`, `engine-game.tsx`, `engine-panel.tsx` and `app/globals.css`.
- New `e2e/move-history.spec.ts`; updated continuation history assertions and friend-game review checks in `e2e/continuation.spec.ts` / `multiplayer.spec.ts`.
- Updated README, M13 follow-up specification, decision log and this verification report. No dependency or API protocol changes; existing installed dependencies were used without a new install.

Actual commands with installed **Node 20.17.0 / npm 10.8.2**:

| Command                                                                                         | Final result                                                                              |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run typecheck`                                                                             | Passed all workspaces.                                                                    |
| `npm run lint`                                                                                  | Passed, zero warnings.                                                                    |
| `npm test`                                                                                      | **73 passed**, 18 files; 3.62 s.                                                          |
| `npm run test:e2e -- e2e/move-history.spec.ts e2e/continuation.spec.ts e2e/multiplayer.spec.ts` | **7 passed**, 25.3 s, after the option-value fix.                                         |
| `npm run test:e2e -- e2e/move-history.spec.ts e2e/settings.spec.ts`                             | **7 passed**, 25.6 s, against the refreshed development server.                           |
| `npm run test:e2e`                                                                              | Final run: **34 passed, 2 intentionally skipped** production-only offline cases; 1.2 min. |
| `npm run build`                                                                                 | Passed standalone web and bundled API.                                                    |
| `npm run test:e2e:production`                                                                   | **36 passed**, 57.3 s, including offline study and Stockfish play.                        |
| `npm run format:check`                                                                          | Passed.                                                                                   |
| `npm audit`                                                                                     | Zero vulnerabilities.                                                                     |

Initial targeted browser validation had two failures when choosing Start: a generated server-side root UUID remained in an HTML option while the browser study used a different UUID. Option values now use stable path indices and map back to the current validated nodes; the rerun passes and explicitly checks for hydration errors. The first full development run had one existing coaching-setting persistence assertion fail (**33 passed, 1 failed, 2 skipped**). Screenshot inspection also found stale CSS in the long-running preview server. After restarting only our verified preview processes, the history/settings checks and complete development suite pass. Added layout assertions verify the grid arrangement and 150–170 px list height, so an unstyled native list cannot silently satisfy the test.

Unit fixtures cover retained future rows, selected ancestor paths, branch preservation and replacement studies with matching FENs. Browser checks cover a 20-ply scrolling list, native keyboard selection, explicit study branching with the old line intact, Moves-tab synchronization, restarting from both sides' turns, cancellation during worker loading, terminal positions, light-theme mobile overflow and axe accessibility. Multiplayer review leaves the other board unchanged and exposes no Play from here action. Existing real-worker, optional AI, animation, persistence and offline suites pass. Desktop and mobile screenshots `.cache/qa/move-history-desktop.png` and `.cache/qa/move-history-mobile.png` were inspected. Physical Safari/iOS and hosted deployment remain untested.

Manual check: open **http://127.0.0.1:3000/play**, play a few moves, select an earlier entry in Moves and click **Play from here**. In `/analysis`, choose an older entry and continue with an alternative; the original line remains in the variation tree. The loopback development preview remains running; temporary test API/production services are stopped.

## AI turn reverts, board controls and page themes — 2026-11-25

Implemented the requested interface follow-up. **Revert move** appears only in local Stockfish games. It returns to before the player's last move, including an arrived AI reply, cancels outstanding opponent work and preserves all move-tree branches. Black cannot revert Stockfish's opening before making a move. During a tentative preview, use Cancel first. Confirm/cancel, revert, weaknesses and animation controls have labelled SVG icons and sit directly beneath the primary board, independent of the secondary player's height. Game, color and coaching settings sit above the board. Study Back/Forward remains available, and friend-game moves have no revert action.

The header adds saved **Dark / Light / System** page themes, independent of board colors. System follows browser media-query changes. Theme tokens cover inputs, buttons, panels and tree nodes; existing settings receive a default. No dependencies, account requirement, server engine or automatic AI calls were added.

Changed files/areas:

- New `apps/web/features/revert-turn.ts` and tests; updated local engine-game integration.
- New `components/ui/icon.tsx` and `components/page-theme.tsx`; updated shared Button, board, workspace, play surface, weakness panel, engine panel, continuation controls, AI button and variation tree.
- Updated `app/layout.tsx`, `app/globals.css`, preference store and `packages/contracts/src/preferences.ts`; extended legacy/malformed preference tests.
- New `e2e/board-controls.spec.ts`; multiplayer tests assert the absence of Revert for both players. Updated README, M13 follow-up specification and decision log.

Actual results on installed **Node 20.17.0 / npm 10.8.2** (existing dependencies used; no install needed):

| Command                                                                                | Result                                                                         |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `npm run typecheck`                                                                    | Passed all workspaces.                                                         |
| `npm run lint`                                                                         | Passed, zero warnings.                                                         |
| `npm test`                                                                             | **70 passed**, 17 files; 3.79 s.                                               |
| `npm run test:e2e -- e2e/board-controls.spec.ts e2e/settings.spec.ts e2e/play.spec.ts` | **9 passed**, 41.7 s.                                                          |
| `npm run test:e2e`                                                                     | **30 passed, 2 intentionally skipped** production-only offline cases; 1.3 min. |
| `npm run build`                                                                        | Passed standalone web and bundled API.                                         |
| `npm run test:e2e:production`                                                          | **32 passed**, 53.1 s, including both offline cases.                           |
| `npm run format:check`                                                                 | Passed.                                                                        |
| `npm audit`                                                                            | Zero vulnerabilities.                                                          |

Unit fixtures cover unanswered/answered moves, repeated reverts for Black, preservation/reuse of branches, reopening checkmate and restoration after castling, en passant and promotion. Real browser tests hold an opponent worker request, revert while thinking and then complete a different turn without the stale reply. They check both colors, tentative-preview disabling, control geometry with animation open, saved themes, system changes, mobile overflow and axe accessibility in light mode. Existing dark accessibility, real-worker, optional AI, study and two-account Socket.IO checks also pass. Desktop and mobile screenshots under `.cache/qa/light-study-controls.png`, `.cache/qa/light-play-mobile.png` and `.cache/qa/matching-levels-desktop.png` were inspected. Physical Safari/iOS and hosted deployment were not tested.

Temporary API/production test services on 3001/3100 are stopped. A local frontend preview was started with installed Node at **http://127.0.0.1:3000/play** and returned HTTP **200**; only loopback port 3000 is listening among these ports. Preview logs are `.cache/dev-interface.stdout.log` and `.cache/dev-interface.stderr.log`.

Manual check: open `/play`, make/confirm a move, let Stockfish reply, then click **Revert move** beneath the board. Repeat while it is thinking. Open animation and confirm the dock stays under the main board. Choose Light, change board colors and reload; both preferences should remain independent. Friend games should have no Revert button.

The earlier milestone entries below are a historical record. Current startup uses the locally installed Node.js and npm as requested; the old pnpm/Corepack/Node 24 setup is superseded. Current migration checks are recorded at the end.

## M0 — 2026-11-23

Host initially had Node 20.17 and no pnpm. Installed Node 24.22.3 and pnpm 12.23.0 into ignored `.tools/` without changing system tooling. For this session, commands use `$env:Path = "$pwd\.tools\node_modules\node\bin;$pwd\.tools\node_modules\.bin;$env:Path"` first.

- `pnpm install`: passed, 4 workspace projects, 449 packages; lockfile generated.
- `pnpm typecheck`: passed, web, API and contracts.
- `pnpm lint`: passed after fixing overlapping plugin definitions and Windows script quoting.
- `pnpm test`: passed, 2 tests (health schema and real Nest HTTP endpoint).
- `pnpm build`: passed, Next static prerendered routes and bundled Nest API.
- `pnpm dev`: web and API started; homepage and `/health` returned 200, no credentials supplied.
- `pnpm exec playwright install chromium`: passed.
- `pnpm test:e2e`: 1 Chromium test passed (homepage and navigation).
- `pnpm exec prettier --write .`: passed; original instruction files excluded.

Sandboxed test execution initially failed with `spawn EPERM`; reran with approved process permissions. The first lint and dev attempts exposed configuration issues; fixes are included. No remote CI or deployment was run for M0. Manual check: visit localhost:3000 and follow “Start analyzing — free”.

## M1 and M2 — 2026-11-23

- Dependency installation completed with pinned chess.js 1.4.0, react-chessboard 5.12.4, React Flow 13.0.3 and Zustand 5.1.0. pnpm 12 uses `allowBuilds`; explicitly approved esbuild, Sharp and the resolver.
- `pnpm typecheck`, `pnpm lint`: passed.
- M1 `pnpm test`: 9 tests passed; M2: 12 tests passed.
- M1 `pnpm test:e2e`: 3 tests passed; M2: 4 tests passed, desktop/mobile move entry and retained sibling branches.
- `pnpm build`: passed after each milestone.
- Initial browser runs found pre-hydration submission and blocked dev asset origin. Controls now wait for hydration; dev permits the exact Playwright loopback hostname. Selectors were scoped away from library live regions. React Flow 13 removed `colorMode`; use CSS theming.

Manual checks: tap or drag pieces, promote using each piece choice, flip the board, navigate Back and branch, pan/zoom and collapse the tree. Automated mobile coverage uses Chromium emulation; physical iOS/Safari not verified.

## M3–M7 — local implementation

- M3: real Stockfish 19.0.1 lite-single worker tested in Chromium on two positions; legal PV parsing, cache reuse, cancellation/stale selection and failed-load retry passed. 15 unit/integration tests and 6 E2E tests at that stage.
- M4: parent/child comparison, White/Black mover perspective, mate policy and completed-search gating; 17 unit tests at that stage, production build passed.
- M5: deterministic board/continuation evidence, rankings, levels and neutral fallback; 23 unit/integration tests and 8 E2E tests at that stage. Later fixtures cover equal recapture, stale comparison and PV horizon safety.
- M6: strict optional AI boundary, independently regenerated evidence, durable budgets/cache/quota in the local store used at that stage, signed session cookie, IP/session throttling, single-flight and safe failures; 30 unit/integration tests and 10 E2E tests at that stage. No live provider request was made.
- M7: IndexedDB v2 migration, restore/settings, nested PGN and JSON/FEN interchange, keyboard controls and responsive tabs; 33 unit/integration tests and 12 E2E tests at that stage.

All relevant installs, typechecks, lint and production builds were executed during these milestones. Some initial runs failed: missing workspace links until full install; unsupported React Flow prop; ESLint 10 peer mismatch; a fork fixture used an attacked king square. These were corrected and rerun. Current pins have no peer conflicts. No prior user application code existed to overwrite.

## M8 — reliability and production preparation

- Frozen-lockfile install: passed for all 9 workspace projects.
- `pnpm typecheck`, `pnpm lint`: passed.
- `pnpm test`: 36 tests passed across 10 files.
- `pnpm build`: passed for standalone Next.js and bundled NestJS. One attempted rebuild hit Windows `EBUSY` because the standalone server was running; stopping that owned server resolved it. Build-time canary `CHESS_COACH_SERVER_ONLY_BUILD_CANARY` and server key variable names were absent from browser static JavaScript (`rg` scan).
- Full production Chromium suite: 14 tests passed before adding three direct board interaction cases. The direct drag, knight-promotion dialog and emulated touch cases subsequently passed in development. Final combined suite results are appended below.
- Automated axe WCAG A/AA checks pass for homepage and study controls after adding accessible names to draggable pieces.
- `pnpm peers check`: no peer issues. `pnpm audit --prod`: no known vulnerabilities.
- Production API smoke: `/health` 200; `/api/ai/status` available false; legal explanation POST 503 with sanitized ordinary unavailable response, no key supplied.
- `docker compose config --quiet`: passed. Docker daemon unavailable (`dockerDesktopLinuxEngine` pipe missing); container images were not built or run.
- Browser profile on standalone output: first analysis ~1,263 ms; 20 back/forward cycles; one document; DOM nodes 1,073 to 1,077; sampled JS heap 7,701,024 to 9,053,840 bytes after garbage collection; zero active workers and no page errors at the end. This is a short smoke profile, not a long-session memory guarantee.
- Desktop/mobile PNGs inspected. Found and fixed out-of-view added tree nodes and conservative material handling at truncated PV horizons. Screenshots/profile outputs are ignored under `.cache/qa/`.
- Distributed engine source/network and GPL text checked; network SHA matches the embedded lite name. Production notices cover 181 external package entries. One upstream MIT text packaging gap for the type-only tokenizer package is documented in `docs/notices.md`.

**Launch remains incomplete:** no hosting target was supplied, no remote CI run or deployment occurred, live provider billing/deployed spend guards are unverified, infrastructure alerts are not configured, physical Safari/iOS and the planned 100–200-position human coaching audit remain outstanding. M9–M12 were not implemented because they are explicitly later optional releases.

## Changed areas and manual acceptance

Root workspace/lockfile/tooling and CI; Next pages/components/features/public assets; Nest health/AI/storage/metrics; six shared packages; unit and E2E suites; Docker/Compose and supporting scripts; README/environment example and decision/verification/operations documents. Original root `AGENTS.md`, `PROJECT_PLAN.md` and `START_WITH_CODEX.md` are preserved. Next generated `apps/web/AGENTS.md` with its installed-version instructions.

Manual check: `pnpm dev`, open localhost:3000, play e4, Back then d4, select both branches, inspect Coach/Engine tabs, add a suggested line, reload, export/import a nested PGN, and click optional AI with no credentials. Local study should remain usable throughout.

## Final combined checks

- `pnpm typecheck` and `pnpm lint`: passed after all feature changes.
- `pnpm test`: **36 passed**, 10 files.
- `pnpm test:e2e`: **16 passed, 1 intentionally skipped** (production-only service worker).
- `pnpm test:e2e:production`: **17 passed**, including actual standalone serving, WASM loading, worker retry, offline reload, drag/touch and promotion.
- Direct board dragging, knight promotion dialog and emulated mobile tap interactions pass. The drag test initially moved outside its viewport; scrolling the source square into view fixed the test setup.
- Formatting initially flagged Next's generated `next-env.d.ts`. It is now excluded from formatting, like other generated artifacts; final `pnpm format:check` passed.
- Test/preview servers owned by this task are stopped at handoff; start with `pnpm dev` using the README instructions.

## npm and installed Node.js migration — 2026-11-23

Current setup supersedes the earlier tooling instructions: **system Node v20.17.0 and npm 10.8.2**, without `.tools` in PATH. Use `npm install` then `npm start`, or `node scripts/dev.mjs` after dependency installation. The frontend starts independently; `npm run dev:api` is optional. Production uses `npm run build` then `npm run start:production`.

Changed root/workspace manifests, npm lockfile/config, Node startup helper, Playwright launch commands, CI/Docker and documentation. Replaced the earlier Node 24-only database integration with a compatible driver and typed opener, retaining data and budget transactions at that stage. Removed the pnpm lockfile/workspace configuration. Updated the plan and agent instructions to reflect the explicit npm requirement.

Verification on system Node:

- Exact `npm install` and a fresh `npm ci`: passed. No Node engine warnings with the final pins.
- `npm run typecheck`, `npm run lint`, `npm test`: passed; 36 unit/integration tests, including persistent spend/cache/quota behavior.
- `npm run build`: passed for web and API after clearing the generated Next cache that referenced old dependencies.
- `npm audit`: zero vulnerabilities after a scoped patch for the lint dependency.
- `npm run test:e2e`: 16 passed, one intentionally skipped production-only offline test.
- `npm run test:e2e:production`: all 17 passed, including real WASM, persistence, drag/touch, promotion, accessibility and offline reload.
- Exact `npm start`: started with system Node and served the homepage with HTTP 200. `npm run dev:api`: started on the same runtime and `/health` returned `ok`. Both were stopped after verification.
- `npm run format:check` and `docker compose config --quiet`: passed. Docker image builds and hosted deployment remain unverified as before.

Migration issues resolved: npm initially encountered old pnpm links; identified project dev processes were stopped and only generated dependency/build directories were cleared after verifying workspace bounds. Source files, browser studies and API data were preserved. A Node-compatible accessibility runner exposed low contrast in the React Flow attribution; explicit accessible colors retain the attribution and fix the finding. Initial Vitest/modern Tailwind selections required newer Node behavior, so compatible patched releases were pinned rather than installing another runtime.

## Requested M13/M14 features — 2026-11-24

Implemented four local Stockfish opponent levels, either player color, weakness reports, private tentative moves with confirm/cancel, username/password registration and login/logout, mutual friends, game invitations and Socket.IO assisted multiplayer. The server validates turns and legally replays full histories, including repetition; browser Workers continue to provide each player's private evaluations. No provider call is triggered by these flows. The existing optional AI cache/cost policy remains unchanged.

Changed files/areas:

- `packages/contracts/src/community.ts` and index: strict session/user/friend/invitation/game/command/ack contracts.
- `packages/chess-analysis/src/weaknesses.ts`, its tests and index; `packages/stockfish-client/src/index.ts` and tests: grounded weakness observations, UCI skill/bestmove, shared worker arbitration and stale-search cancellation.
- `apps/api/src/community/{store,security,service,controller,hub,community.test}.ts`, `app.ts`, `main.ts`, `app.test.ts`, package manifest: persistent accounts/games/limits, scrypt/opaque sessions, Origin/CSRF, legal authoritative commands, sockets and lifecycle. Health tests use isolated storage.
- `apps/web/app/{play,account,friends}/page.tsx`; new `engine-game`, `play-surface`, `weakness-panel`, `account`, `friends` components and `features/community.ts`; updated board/engine-panel/workspace, layout/styles/privacy, rewrites and service worker. Practice and existing study data stay separate.
- Root/web/API manifests and lockfile, `scripts/{dev-all,test-api}.mjs`, both Playwright configs, `e2e/{play,multiplayer,offline}.spec.ts`, environment/Compose configuration, plan/agent scope extension, README and operations/decision/engine/verification docs. Third-party inventory/notices regenerated for Socket.IO.

Actual checks, using system **Node 20.17.0 / npm 10.8.2** without Corepack/pnpm/PATH changes:

| Command                                   | Result                                                                                                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm install`                             | Passed; pinned Socket.IO/server and client 4.8.4, 599 installed package audit entries, zero vulnerabilities.                                              |
| `npm run typecheck`                       | Passed in all eight workspace packages/apps.                                                                                                              |
| `npm run lint`                            | Passed, zero warnings.                                                                                                                                    |
| `npm test`                                | **44 passed**, 12 files. Includes real HTTP/Socket.IO and local-store persistence tests at that stage.                                                    |
| `npm run build`                           | Passed: Next standalone with `/play`, `/account`, `/friends`; bundled Nest API with Socket.IO externalized.                                               |
| `npm run test:e2e`                        | **20 passed, 2 intentionally skipped** production-only offline cases; 25.8 s.                                                                             |
| `npm run test:e2e:production`             | **22 passed**; 22.8 s; standalone web plus **bundled** API, the isolated temporary local store used at that stage, no provider.                           |
| `npm run format:check`                    | Passed.                                                                                                                                                   |
| `npm audit`                               | Zero vulnerabilities.                                                                                                                                     |
| `node scripts/license-notices.mjs`        | 217 production dependency entries; existing tokenizer license-text packaging gap remains documented.                                                      |
| `npm run dev:all -- --hostname 127.0.0.1` | Started both services; `/play`, API `/health` and proxied `/api/community/session` returned **200**. Smoke used in-memory API storage; stopped afterward. |

Unit/integration cases cover credential/session hashing, invalid login, Origin/CSRF, logout/expiry, friendship roles, participant authorization, illegal/out-of-turn/stale commands, idempotent retries/conflicting IDs, resign, full-history repetition, restart persistence and durable limits, socket authentication/updates/rejoin/logout, worker skills/actual bestmove and cross-client cancellation. Browser tests use two independent contexts for registration → friends → invitation → synchronized game, private/cancelled previews, local evaluations, offline reconnect, resignation, logout and re-login. Stockfish practice tests exercise multiple skills/colors, preview/cancel/confirm, weakness inspection, opponent failure/retry and mobile accessibility. Production tests also verify that Stockfish can respond after an offline reload with no reachable API. Existing study/AI boundary tests continue to pass.

Initial failures were corrected and rerun: sandboxed esbuild could not spawn (`EPERM`, approved test execution resolved it); Next's trailing-slash redirect interrupted Socket.IO upgrades (slash-free client/server path fixed it); select/alert test selectors needed explicit roles/scoping; session effect lint, JSX apostrophe escaping and formatting were corrected. No test failure remains in the final runs. Browser tests confirmed zero automatic AI explanation requests in new play flows. A production static-JS scan found none of the server-only key/session/database/hash marker names; Stockfish JS/WASM SHA-256 still matches the engine contract.

Desktop practice and mobile account screenshots were inspected under ignored `.cache/qa/`; automated axe checks pass on those flows. Online games are assisted and untimed, on a single API process with the persistent local store used at that stage. Production E2E uses `NODE_ENV=test` for the API's local HTTP cookie transport; hosted TLS, production HTTPS cookies/reverse-proxy deployment, physical mobile browsers and public-load behavior were not exercised. No hosting deployment, live provider billing test or Docker image rebuild is claimed. Password recovery/change/deletion UI, clocks, ratings and matchmaking are outside this addition. Practice games last until page exit; online games persist on the API.

Recommended manual check: run `npm run dev:all`, open `/play`, preview and cancel a move, confirm another and watch Stockfish respond; inspect weaknesses. In two browser profiles, register different users, send/accept a friendship, invite/accept a game, open it in both, confirm moves, disconnect/reconnect one profile and verify the board catches up. Test servers are stopped at handoff.

## Separate animated continuation board — 2026-11-24

The Coach panel now animates the selected move followed by up to six plies from the current Stockfish principal variation. It works for study moves and private guided previews in local or friend games. Playback is finite, with pause/play, previous/next, replay, speed and direct-step controls. The main board/history stays fixed; reduced motion defaults to manual advancement. The separate board is read-only, matches the player's orientation and highlights the move's source/destination. Captures, checks and mate captions come from legally replayed positions. Partial output is labelled provisional, and the continuation is explicitly illustrative rather than a claim of forced play.

Changed files: new `apps/web/components/continuation-player.tsx`, `apps/web/features/continuation.ts` and its unit tests, `e2e/continuation.spec.ts`; updated `engine-panel.tsx`, `play-surface.tsx`, `chess-board.tsx`, global styles and multiplayer E2E; README, M13 follow-up criteria, decisions and this report. The tactical browser fixture also exposed an existing `setTurn` crash at a checked PV horizon in `packages/chess-analysis/src/evidence.ts`. The check guard now precedes the hypothetical turn switch; regression cases in `packages/chess-explanations/src/index.test.ts` cover check and mate without unsupported material conclusions.

Actual final commands/results on installed Node.js/npm:

- `npm run typecheck`: passed, all workspaces.
- `npm run lint`: passed, zero warnings.
- `npm test`: **50 passed**, 13 files, including full-history playback, illegal/stale lines, six-ply cap, capture captions, castling, en passant, underpromotion, mate/repetition and the coaching crash regression.
- `npm run build`: passed, standalone web and bundled API.
- `npm run test:e2e`: **22 passed, 2 intentionally skipped** production-only offline cases; 29.5 s.
- `npm run test:e2e:production`: **24 passed**, 28.8 s; includes real WASM, tactical capture animation, pause/replay/step controls, reduced motion, cancellation/reset, multiplayer preview privacy and offline behavior.
- `npm run format:check`: passed. `npm audit`: zero vulnerabilities. No new dependencies were required.

Initial browser validation exposed and then verified the checked-horizon fix. Axe also detected focusable library drag wrappers inside the preview image; the graphical subtree is now inert and hidden from assistive technology, with the board label/captions and move controls providing the accessible alternative. The final real-browser tactical and mobile axe checks pass. The mobile continuation screenshot in `.cache/qa/continuation-mobile.png` was inspected. New playback generated zero automatic AI explanation requests; it reuses the existing analysis and starts no additional worker/search. Browser/device limitations from earlier reports still apply; physical Safari/iOS were not tested.

Manual check: `npm start`, open `/play`, make a move with review enabled and inspect **See what could happen next** in Coach before confirming/cancelling. Pause at a capture, replay at a slower speed, and verify the game board does not advance during playback. In `/analysis`, selecting another move resets the separate line. Test servers are stopped at handoff.

## Optional animation and opening/gambit guide — 2026-11-25

Animation is now hidden when the Coach panel starts. **Show board animation** explicitly mounts the continuation player; **Hide board animation** removes it and cancels playback. A new practice game or page reload starts hidden. During the first 20 plies, the Coach panel instead provides a local opening guide: name, ECO code, reference moves and short ideas. It recognizes gambits separately from ordinary openings, follows only the selected branch/preview, supports matching transposed positions and labels the last recognized ancestor. Unknown/custom starting histories are handled neutrally. Opening information stays below concrete coaching and does not assert move quality, statistical popularity or a win rate.

Changed files:

- New `apps/web/features/opening-book.json`, `openings.ts`, `openings.test.ts` and `components/opening-guide.tsx`: 43 reference positions, deterministic legal matching and rendering.
- Updated `components/engine-panel.tsx`, `app/globals.css`: opening card and explicit optional-animation disclosure.
- New `e2e/openings.spec.ts`; updated continuation/multiplayer tests to explicitly enable animation and verify private previews.
- Bundled original `apps/web/public/openings/CC0-1.0.txt`; updated `scripts/license-notices.mjs`, generated third-party notices, privacy attribution, README, M13 follow-up specification and opening/decision/notice/verification documentation.

The reference names, ECO codes and PGNs were selected from the Lichess CC0 chess-openings catalog, pinned to `48a8c0e733facfdc9a3723fe882e51ec28014074`. Original short coaching notes are included locally. Every bundled PGN is legally replayed and recognized in the unit suite. The license copy SHA-256 matches the downloaded original: `a2010f343487d3f7618affe54f789f5487602331c0a8d03f49e9a7c547cf0499`. See [opening source and scope](openings.md). No new npm dependency or install was needed.

Actual commands on system Node **20.17.0 / npm 10.8.2**:

| Command                                                       | Final result                                                                                                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                           | Passed in all workspaces.                                                                                                                       |
| `npm run lint`                                                | Passed with zero warnings.                                                                                                                      |
| `npm test`                                                    | **57 passed**, 14 files.                                                                                                                        |
| `npm run build`                                               | Passed for standalone web and bundled API.                                                                                                      |
| `npm run test:e2e`                                            | **24 passed, 2 intentionally skipped** production-only offline cases; 46.3 s.                                                                   |
| `npm run test:e2e:production`                                 | **26 passed**, 37.6 s.                                                                                                                          |
| `npm run format:check`                                        | Passed.                                                                                                                                         |
| `npm audit`                                                   | Zero vulnerabilities.                                                                                                                           |
| `node scripts/license-notices.mjs`                            | Regenerated 217 production dependency entries plus the pinned opening source/CC0 notice; existing tokenizer packaging caveat remains unchanged. |
| `node scripts/start-web.mjs --hostname 127.0.0.1 --port 3100` | Started the built frontend; `/openings/CC0-1.0.txt` returned **200** with the CC0 text. Stopped after the smoke check.                          |

New tests cover all 43 legal reference lines, offered/accepted gambits, ordinary openings, transpositions, selected branches, cancellation, unknown/custom roots, late-game/check/mate suppression, corrupted FEN rejection and last-known labels. Real browser checks identify King's Gambit with the network offline and engine off, restore the selected branch on reload, verify default-hidden/show/hide/new-game reset, retain private multiplayer playback and pass mobile axe checks. The mobile opening-guide screenshot under `.cache/qa/opening-guide-mobile.png` was inspected. No automatic AI request was made in the opening test. Full development and production browser suites passed on their first final runs. A supplementary HTTP probe after production teardown received `ECONNREFUSED`; the separate startup smoke above subsequently verified the license asset successfully.

This is a limited offline reference guide, not full opening coverage or historical statistics. Physical Safari/iOS and hosted deployment remain unverified. Owned API/production test/preview servers are stopped; development tests reused the existing port-3000 server, which was left running. The listener's command/creation time and its all-interface binding distinguish it from the test launcher's loopback-only servers. Manual check: open `/analysis` on the running app (or use `npm start` if it is stopped), play `e2e4`, `e7e5`, `f2f4`, inspect King's Gambit / C30 and its notes, then open/close the optional animation. Go Back and play `g1f3` to see the name follow the new branch.

## Aligned strengths, raised playback and board colors — 2026-11-25

Coach and opponent now offer the same Beginner/Club/Strong/Expert presets. Coach strength controls Stockfish skill, not just wording. Equal strengths use identical search settings (including advanced overrides) and share the full-history cached `bestmove`. The displayed level reply and the first animated reply use that actual selection. Confirming the preview reuses it for the local opponent; a different fresh randomized search is not promised to match. Strongest-candidate move-quality evidence remains distinct, with its existing legal/heuristic confidence rules. Optional AI prose retains the existing two-level wording contract derived from coaching strength and never chooses opponent moves or runs automatically.

The optional player is now mounted through a client portal into a board stage, beside and top-aligned with the primary board on desktop. Its maximum width is 360 px versus a 600 px main board. Mobile stacks the smaller player, keeping Coach ahead of the variation tree. Both boards share Sage plus Lichess-inspired flat Brown, Blue, Green, Purple and Gray presets; no Lichess images, textures or source code were imported. Settings synchronize from the app shell on study, practice and friend routes, with legacy defaults and visible storage-failure feedback. Study storage remains separate. Memory decision reuse still works when IndexedDB is unavailable.

Changed files/areas:

- `packages/contracts/src/{preferences,index}.ts`: validated strength/theme preferences and defaults for older stored data.
- New `apps/web/features/{strengths,board-themes}.ts`, strength/cache unit tests and updated `engine-cache.ts`, `continuation.ts`/tests, preferences and study persistence.
- New `components/{board-colors,preference-sync}.tsx`; updated engine game/panel, main/continuation boards, play surface, study workspace, variation-tree score matching, layout and CSS.
- New `e2e/settings.spec.ts` and updated difficulty selector in `e2e/play.spec.ts`; README, M13 follow-up, engine/decision docs and this report.

Actual verification with system **Node 20.17.0 / npm 10.8.2** (no dependency changes/install required):

| Command                                                                        | Result                                                                                                                                                                                     |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`                                                            | Passed in all workspaces.                                                                                                                                                                  |
| `npm run lint`                                                                 | Passed, zero warnings.                                                                                                                                                                     |
| `npm test`                                                                     | **63 passed**, 16 files.                                                                                                                                                                   |
| `npm run build`                                                                | Passed for standalone web and bundled API, including the final mobile ordering adjustment.                                                                                                 |
| `npm run test:e2e`                                                             | **27 passed, 2 intentionally skipped** production-only offline cases; 45.8 s.                                                                                                              |
| `npm run test:e2e:production`                                                  | **29 passed**, 38.1 s. Final layout-only ordering was rebuilt and checked separately below.                                                                                                |
| `npm run test:e2e:production -- e2e/settings.spec.ts e2e/continuation.spec.ts` | **5 passed**, 21.2 s, after the final mobile ordering adjustment; includes all four matched strengths, top alignment, colors, tree scores, mobile Coach-before-tree ordering and playback. |
| `npm run format:check`                                                         | Passed.                                                                                                                                                                                    |
| `npm audit`                                                                    | Zero vulnerabilities.                                                                                                                                                                      |

New tests validate equal/unequal presets and advanced overrides, legacy preference migration, rejected theme/strength values, memory cache reuse without IndexedDB, wrong-setting/history/illegal-bestmove cache rejection, and actual chosen-move continuation selection/fallback. Browser tests compare both option lists and confirm that **all four** matching presets play exactly the first reply displayed by Coach for the same preview history. They assert top alignment within 3 px, a smaller preview, synchronized square colors, reload persistence, tree evaluations, mobile layout and axe accessibility. Existing real-worker, offline, study, optional AI and two-account Socket.IO suites continue to pass. Desktop/mobile screenshots were inspected under `.cache/qa/matching-levels-desktop.png` and `.cache/qa/board-colors-mobile.png`.

Initial browser checks exposed a 16 px inherited figure margin and heading-order issue after moving the player outside Coach. An explicit raised-player margin rule and context-appropriate heading corrected them; reruns pass. New preferences preserve changes made while asynchronous restoration is pending. The variation tree now compares the full coaching search settings, including skill, so its scores remain visible after the strength change.

For background on why separate reduced-skill searches can disagree, consult [the official Stockfish FAQ](https://official-stockfish.github.io/docs/stockfish-wiki/Stockfish-FAQ.html); the implementation reuses an actual validated decision rather than claiming the strongest PV is the skill-selected move. Physical Safari/iOS and hosted deployment remain outside this local verification. Owned API/production test servers are stopped, and the pre-existing development server on port 3000 remains running. Manual check: on `/play`, set Coaching level and Difficulty to the same value, preview a move and compare the bold reply with the opponent's move after confirmation. Open the animation, change Board colors and reload to verify the saved preset.
