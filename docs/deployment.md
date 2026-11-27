# Deployment and launch gate

The repository has a Next.js standalone web image and a separate NestJS API image in `Dockerfile`. `compose.yaml` connects them, keeps the API off public ports, persists SQLite and starts with AI disabled. A public hosting target has not yet been supplied; no deployment is claimed.

```sh
docker compose config --quiet
docker compose up --build -d
```

The frontend listens on loopback port 3000. Put a TLS reverse proxy in front and configure the exact public `WEB_ORIGINS`. `API_ORIGIN` is a **web build argument**: rebuild if the API origin changes. Never send provider credentials as build arguments. Only the API receives them at runtime. Keep the API to one process/replica with its durable volume. Do not delete the volume to reset budgets. Container builds have not been executed unless recorded in verification; the local Docker daemon must be running.

The API also serves optional registration, friends and assisted games. The existing data volume holds `community.sqlite` alongside AI storage. Forward WebSocket Upgrade/Connection headers for `/socket.io`; the slash-free Socket.IO path must reach Next's external rewrite without an HTTP redirect. Use HTTPS for production account cookies. Account storage, session limits, direct-peer IP throttling and the single-instance restriction are described in [multiplayer operations](multiplayer.md). Local Stockfish and studies continue without the API.

Production smoke checks before opening access:

- Homepage, analysis and privacy return 200; worker JS and WASM return correct MIME types. GPL license and corresponding source/network download alongside the engine.
- Play, branch, reload, import/export nested variations and retry engine failure. Test physical Safari/iOS and low-memory mobile devices; only Chromium is automated so far.
- With AI disabled, a click gives ordinary unavailable feedback while local coaching works. Confirm zero provider calls during play/navigation.
- In a staging provider project, set real prices and small budgets; test fresh/cache/dedup, 429, timeout and daily/monthly cap. Verify provider invoices agree with recorded tokens/costs before enabling it publicly. Keep provider-side ceilings enabled.
- Run `npm audit --omit=dev`, the CI commands, `npm run test:e2e:production` and read the metrics from `docs/ai.md`.
- Configure infrastructure uptime/error alerts and log retention. Publish the actual hosting/provider privacy policies and contact details before launch.

`npm run test:e2e:production` starts the production web app on port 3100 and runs the real worker, core paths, accessibility and offline reload tests. Development tests intentionally skip the production-only service worker test. CI is defined but remote execution requires pushing to a Git host; this workspace was not initially a Git repository.

Remaining launch work: target-specific deployment, production spend verification, hosted CI, infrastructure monitoring and physical-device testing. Later optional M9–M12 features are not part of this MVP.
