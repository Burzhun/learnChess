# Chess Coach

A browser-first chess study tool: play legal moves, keep branching variations, explore local Stockfish lines and read deterministic coaching. **No account, API key or LLM call is required.**

M0–M7 are implemented. M8 has local reliability checks and deployment artifacts; remote launch, hosted CI and live provider billing verification remain open. The requested M13/M14 additions provide Stockfish games, guided review, weaknesses, optional accounts and assisted friend games. M9–M12 remain optional later releases. See [verification](docs/verification.md) for executed commands and limits.

## Run locally

Use your installed Node.js (20.17 or newer) and its included npm:

```sh
npm install
npm start
```

Open http://localhost:3000 and choose **Start analyzing — free**. No `.env` file is needed. `npm start` runs the chess app with your current Node installation. `npm run dev` does the same; after installing dependencies you can also run `node scripts/dev.mjs` directly.

For registration, friends and multiplayer, set the server-only `DATABASE_URL` in root `.env` to a PostgreSQL connection string, then run both services together. TLS certificate verification is enabled by default (`DATABASE_SSL=require`); only local PostgreSQL normally uses `DATABASE_SSL=disable`. The default schema is `public`; a separate existing schema can be selected with `DATABASE_SCHEMA`. Never commit `.env` or put the URL in `NEXT_PUBLIC_*`.

```sh
npm run dev:all
```

The NestJS API stores accounts, friendships and confirmed game moves, synchronizes friend games through Socket.IO, and optionally proxies AI requests. All chess evaluations still run locally in each browser. No provider key is needed for multiplayer. To run the apps separately, use two terminals from the repository root:

```sh
# Terminal 1: web development server (http://localhost:3000)
npm run dev:web

# Terminal 2: API development server with file watching
npm run dev:api
```

`npm run start:web` and `npm run start:api` are equivalent development commands. Both run the current source without a build step: the web uses Next.js Fast Refresh, and the API restarts automatically when source files change.

API health is http://127.0.0.1:3001/health. Local play, studies, coaching and browser Stockfish work with just `npm start`.

For production mode, build once, then start each app in its own terminal:

```sh
npm run build

# Terminal 1: compiled web app
npm run start:production:web

# Terminal 2: compiled API
npm run start:production:api
```

## Playing

Choose **Play Stockfish** for four difficulty settings and either color. Moves play immediately by default. Enable **Review my move before sending** to preview your move, see local coaching and a bounded engine verdict, then **Confirm move** or **Cancel move**. While review is on, the opponent responds only after confirmation. Difficulty/side changes start a new game from the current starting position; practice games last until you leave the page. **Show position weaknesses** inspects your pieces and pawn structure without claiming that an attack proves a loss.

In Stockfish games, **Difficulty** controls both opponent and coaching strength: Beginner, Club, Strong or Expert. There is no separate coaching selector; coaching always matches Difficulty, including after opening custom setup and when a different coaching preference is saved for studies. Both searches share skill, search limits and candidate settings (including advanced overrides), and reuse the cached chosen reply for the same position/history. The bold level reply is the move the opponent will play after confirmation. Lower levels intentionally choose weaker moves, so this reply can differ from the strongest candidate used for heuristic assessments. New searches or changed settings can produce different choices. Study/friend coaching remains independently configurable. Optional AI still only paraphrases evidence after an explicit click.

**Custom position** opens a setup board from the current position. Drag or select source/destination to move either side's pieces, or choose a piece in the palette and click a square to add/replace one. **Erase piece** removes any non-king; **Clear pieces** keeps only the two kings. Selecting a palette king relocates the existing king, so neither king can disappear or be duplicated. Choose your side, side to move, difficulty and available castling rights, then **Start this position**. Pawns on the first/eighth rank, adjacent kings and a checked non-moving king must be corrected before starting. Additional queens/pieces are supported within the shipped Stockfish evaluator's **32-piece total limit**. Kings-only/checkmate/stalemate setups are shown as finished positions under normal chess rules. Editing pauses/cancels local searches, and **Cancel setup** preserves the current game. **New game**, side changes and difficulty changes restart the same custom root; **Standard game** returns to the usual starting position. No account, API or LLM is required.

During the first ten moves, Coach identifies openings and gambits from a small offline catalog, showing their name, ECO code, reference moves and brief ideas. It distinguishes gambits from ordinary openings and labels the last recognized position when play leaves the catalog. Names come from 43 pinned, CC0 Lichess reference positions; unknown lines and custom starting positions are handled explicitly. This is opening background, not a move-quality verdict or a source of win-rate statistics. See [opening data](docs/openings.md).

The extra board animation is **hidden by default**. Click **Show board animation** beside the board to place the smaller playback board beside the main board, with their tops aligned on desktop; mobile stacks the boards. It shows your selected move, the coaching level's chosen reply and up to six continuation plies. If no evaluated line starts with that weaker reply, only the validated reply is shown. Use pause, previous/next, replay, speed or the move list; **Close animation** or **Hide board animation** stops and removes playback. Your choice lasts for the current panel session; a new practice game or page reload starts with animation hidden. The main board stays fixed while you inspect the line. Reduced-motion users advance manually by default. This replay also works for selected study moves; it illustrates a possible continuation without claiming every reply is forced.

**Board colors** offers Sage plus Lichess-inspired Brown, Blue, Green, Purple and Gray presets. Both boards update together. Colors and coaching/search preferences persist locally across study, practice and friend-game pages; older stored settings receive defaults for the new fields.

The interface follows the selected **Night Analyst** design: graphite panels, cobalt-blue actions, a compact navigation rail and a dominant main board. On desktop, the optional continuation and scrolling move history sit in the middle column, with Coach/Engine/Moves on the right. Tablet/mobile layouts stack the workspace and use horizontal navigation. New preferences start with Brown board colors; existing saved choices and legacy defaults are preserved.

The board has a compact action bar with labelled icons for confirm/cancel, weaknesses and optional animation. **Restart**, available against Stockfish, starts again from the game's original position—including a custom setup—with the same side and difficulty. It clears previews/history and cancels a pending reply; if you play Black from a White-to-move setup, Stockfish opens again. **Revert move** is available only against Stockfish: it returns to before your last move, including the opponent's reply if one arrived, and cancels a pending reply. Black's opening from Stockfish stays in place. Cancel a tentative preview before reverting an earlier turn. Study navigation keeps its existing Back/Forward controls; confirmed friend-game moves cannot be reverted.

**Show AI plans**, available **above the board** in Stockfish games, adds up to three colored arrows for possible future AI replies after Stockfish moves. The adjacent status shows off/loading/unavailable states or the displayed arrow count, with **Enable analysis** and **Retry AI plans** recovery actions when needed. It also works when enabled after an already confirmed AI reply. Each arrow has a matching explanation such as “If you play Nf3, AI may play Nc6,” because you move next. These are conditional examples from the current **coaching level's** engine candidates, not guaranteed choices or probabilities. The entire candidate line is legally replayed with full history before display; short/invalid lines are skipped and partial searches are labelled provisional. Plans reuse existing local analysis without an extra search or LLM call. The option is off initially and saved locally. Arrows clear during a move preview, history review, the opponent's turn, revert/reset, terminal play and unavailable/off analysis; returning to the live position can restore its current plans. Manual board arrows remain available.

Use the sun/moon **Toggle dark mode** button in the header for a one-click switch, or **Page theme** to choose Dark, Light or System. The choice is saved locally, follows system changes when selected, and is independent of board colors. Animation and weakness buttons sit in the board action bar. The selected variant is based on [design B](docs/design-concepts/b-night-analyst.png).

For a friend game, open **Account** and choose **Create account**, or visit `/register` directly. `/login` provides a separate login form. Registration asks for a username, password and matching confirmation; both forms support password visibility and browser autofill. Successful authentication opens `/account` with friends/play actions and logout. Password recovery is not implemented. The API must be running (`npm run dev:all` or `npm run dev:api` alongside the frontend). Then open **Friends**, send a request by username and wait for acceptance. When inviting, choose your color, a clock preset/custom minutes and increment (or Untimed), and **Your AI helpers / Friend's AI helpers** independently. New invitations default to **5+3** with both helpers on. Accepted rules are shown to both players and cannot change mid-game. Clocks start on acceptance, keep running when disconnected or reviewing history, and are enforced by the server. Both players open the game from their lobby; legal moves send immediately, with no confirm/cancel step. Helpers-disabled players have no in-game evaluation, coaching, weakness or animation controls. Reconnect restores the board and clocks. After a game ends, **Offer rematch** lets the opponent accept/decline; **Open rematch** starts a fresh board with swapped colors, the same time control and helper permissions following each player. See [accounts and multiplayer](docs/multiplayer.md) for deployment and limits.

## Studying

Drag pieces, tap a source/destination, or enter UCI moves such as `e2e4` and `a7a8n`. Board promotions offer all four choices. The compact **Moves** list scrolls vertically and supports keyboard selection. Selecting a move previews its board and coaching while keeping the rest of that line available. Click **Play from here** to continue from the selected position in a study or local Stockfish game. Alternative moves preserve the original branches; identical moves reuse their child. Selecting a tree node or using Back/Forward still navigates directly. Arrows navigate the path and F flips the board outside input fields.

In Stockfish games, choosing an earlier move alone does not change the live game. **Return to live position** leaves review; **Play from here** resumes at the chosen move, cancels an outstanding reply and lets Stockfish move if it is the engine's turn. Cancel a tentative move before browsing history. Friend-game history is for private review only; return to the live position to send your next move. Finished positions cannot resume until you choose an earlier playable position.

The Coach tab shows local evidence immediately; Engine shows bounded MultiPV searches and legal playback; Moves shows the selected path. Positive scores favor White. Verdicts are depth-dependent heuristics. Engine suggestions stay separate until explicitly added. Turn the engine off or cancel at any time.

Studies/settings persist in IndexedDB. Import FEN, PGN with nested variations, or versioned study JSON under **Import, export and saved studies**. Invalid imports leave the current study intact. Export backups before clearing browser storage. Production offline mode works after the first successful load; failed storage and unsupported engines leave legal play usable.

## Optional AI

Only **Explain in more detail** can request generation. Copy `.env.example` to `.env` and configure the API only when needed. The default is disabled. A server-only key, model, current prices, a strong session secret and persistent storage are all necessary before enabling it. Never put credentials in `NEXT_PUBLIC_*` variables.

PostgreSQL cache, signed anonymous sessions, request limits and durable daily/monthly reservations protect usage. Multiple API processes share Socket.IO events and session disconnections when configured with the same server-only `REDIS_URL` and channel prefix. Without Redis, run one API process. Errors, limits and absent providers keep local explanations visible. See [AI operations](docs/ai.md).

For multiple API instances, configure the same private `REDIS_URL` on each; the supplied managed endpoint uses `rediss` with certificate verification and explicit TLS servername. Redis distributes game/lobby events and session disconnections; PostgreSQL retains game histories, sessions and limits. Redis outages pause online commands and reconnect clients for a fresh state. See [realtime operations](docs/realtime.md).

## Checks and production

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npx --no-install playwright install chromium
npm run test:e2e
npm run test:e2e:production
npm run test:e2e:redis
npm run format:check
npm audit
```

Database integration tests use `TEST_DATABASE_URL` (or local `DATABASE_URL`) and create/remove only randomly prefixed test tables. Without either URL, those tests are explicitly skipped; E2E requires a configured database. CI provisions its own PostgreSQL service.

After `npm run build`, use `npm run start:production` for the standalone frontend, and `npm run start --workspace=@chess-coach/api` for the optional bundled API. Keep `NODE_ENV=production` and appropriate runtime environment variables on your host. See [deployment](docs/deployment.md) for optional Docker Compose, PostgreSQL configuration and outstanding launch checks.

## Packages

| Path                          | Responsibility                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| `apps/web`                    | Next.js, React, Tailwind/shadcn-style components, board, React Flow, Zustand, IndexedDB   |
| `apps/api`                    | Optional NestJS provider proxy, PostgreSQL cache/quotas/budgets, health and local metrics |
| `packages/contracts`          | Validated health, AI and preferences contracts                                            |
| `packages/chess-core`         | chess.js legality, full FEN, SAN/UCI conversion and history replay                        |
| `packages/study-tree`         | Branch/reuse/select, invariant validation and PGN/JSON interchange                        |
| `packages/stockfish-client`   | Browser worker lifecycle, UCI parsing, legal PVs and White-centric scores                 |
| `packages/chess-analysis`     | Mover-relative comparison and pure board/continuation evidence                            |
| `packages/chess-explanations` | Ranked, reproducible local coaching templates and uncertainty fallback                    |

Stockfish 19.0.1 lite-single assets, GPLv3 text and corresponding source/network are served under `/engine`. Read [engine details](docs/engine.md), [decisions](docs/decisions.md), and `/privacy`. Dependency notices are served at `/THIRD_PARTY_NOTICES.txt`. The specification and agent instructions now document npm workspaces.
