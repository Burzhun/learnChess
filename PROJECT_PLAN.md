Th# Chess Coach — Product Specification and Codex Implementation Plan (v2)

**Status:** implementation-ready product/technical specification  
**Product:** free, browser-first chess-learning website  
**Key decision:** **zero LLM calls are required for core operation**. Stockfish and deterministic explanations always work. Optional, **user-triggered** LLM explanations improve understanding, subject to budgets, limits and caching.  
**Primary developer workflow:** build in VS Code using Codex, milestone by milestone.

**Scope extensions authorized by the user (2026-11-24 and 2026-11-26):** M13 adds browser Stockfish games, position-weakness inspection and an opt-in private move-preview/confirm/cancel coaching mode. M14 adds optional accounts, mutual friendships and Socket.IO friend games with configurable clocks, per-player helper permissions and rematches. These extend the original single-player scope below. Local study and engine games still require no account, backend engine or LLM. NestJS additionally handles accounts and authoritative multiplayer moves/clocks; allowed Stockfish evaluations remain private browser work.

---

## 1. Product vision and differentiator

Chess Coach helps beginners and intermediate players understand **what happens if they play a move and why it is good or bad**. Users move pieces on a board, see plausible opponent responses, navigate a branching tree of alternative continuations, and inspect grounded, beginner-friendly explanations. Unlike a conventional engine board, Chess Coach emphasizes **consequences, concrete tactics, alternatives and learning**.

### Primary use cases

1. Start from the normal chess position, make any legal move, and see Stockfish's strongest responses.
2. Click one response and continue exploring; return to a past move and branch without deleting the other line.
3. Compare two candidate moves, including their evaluations and opponent refutations.
4. Click a move to see an immediate, free rule-based explanation; optionally request a richer AI explanation.
5. Click a cited move in an explanation to replay it on the board.
6. Set up a custom position via FEN or import a PGN; save studies locally and return later.

### Product principles

- **No login and no API key needed** for essential functionality.
- **Stockfish assesses positions**; the rule engine identifies verifiable chess facts; optional LLM turns those facts into prose.
- An LLM must never invent moves, scores, checks, material losses or forced continuations. All concrete claims need legal/engine-verifiable evidence.
- The engine suggests **best moves**, not statistically **most likely human moves**; don't label MultiPV as human probabilities.
- Separate a **game tree** (move history and branches) from **engine candidate lines** (ephemeral until user adds them).
- Explicitly cap engine computation and avoid automatically enumerating the exponential chess tree.
- The UI must remain responsive and useful when LLM API is disabled, rate limited or down.

### Target user and initial constraints

- Primary: casual learners with basic move knowledge; intermediate users are a secondary audience.
- Product is free to end users at launch; LLM and infrastructure must have hard per-user and global cost ceilings.
- Desktop-first analysis workspace, responsive mobile experience.
- Single-player study/analyzer, not multiplayer chess.

---

## 2. MVP scope and exclusions

### MVP (required)

- Home page, analysis workspace and simple settings panel.
- Interactive board: drag/drop, click-to-move, move legality, legal destinations, arrows/highlights where supported, promotion, castling, en passant, check/stalemate/checkmate/draw, orientation switch.
- Study tree with branching, node selection, pan/zoom, collapse, selected path, move history, parent/forward navigation and visible evaluations.
- Stockfish in a browser Web Worker via WASM (chosen build pinned and verified in milestone), bounded search, MultiPV candidates, engine on/off, depth/time controls, cancellation, loading feedback.
- Core **deterministic explanations**, including checks/mates, captures, actual material changes, attacks/defenses, simple hanging pieces when verified, simple forks when verified, castling, piece development, center control and fallback when root cause is unknown.
- Move verdict determined from normalized engine results (e.g. best/good/inaccuracy/mistake/blunder), marked as heuristic; mate-score handling is separate.
- Optional “Explain with AI” button using a backend proxy. Disabled by default in development until API key is supplied; app works without it.
- Cache engine analysis locally and AI explanations on server; avoid re-running identical requests.
- Explicit free-tier limits (configurable); global provider-spend protection and abuse controls.
- Local persistence (IndexedDB), FEN and PGN import/export, session restore and reset.
- Reliable empty/loading/error/offline states; no invented explanation after failures.
- Unit and E2E tests covering core flows, chess invariants, caching and budget limits.

### Later releases

- More tactical detectors: pins, skewers, discovered attacks, back-rank mates, trapped pieces, overloaded defenders, mate threats.
- Deeper positional feedback: king safety, pawn structures, open files, outposts, weak squares, endgame themes.
- Opening explorer with real historical move frequency data (only from a licensed source, distinguish from Stockfish suggestions).
- Structured lessons, training challenges and spaced repetition.
- Accounts, cloud studies, shared analysis links, collaborative annotation.
- Multi-language explanations, accessibility settings, full-game review and game imports from chess platforms.
- Endgame tablebases (with coverage/attribution noted).

### Out of scope

- Multiplayer, matchmaking, ratings and real-money features.
- Training a proprietary chess model.
- Guaranteeing an explanation for every sophisticated positional move.

---

## 3. Technology and deployment decisions

| Area              | Default                                                                            | Why                                       |
| ----------------- | ---------------------------------------------------------------------------------- | ----------------------------------------- |
| Monorepo          | npm workspaces, TypeScript strict                                                 | Single codebase, shared contracts         |
| UI                | Next.js App Router + React                                                         | Website, responsive UI                    |
| Styling           | Tailwind CSS + shadcn/ui                                                           | Consistent components                     |
| Board             | `react-chessboard`                                                                 | Interactive board                         |
| Chess rules       | `chess.js`                                                                         | Legal moves, FEN, SAN, PGN                |
| Tree              | `@xyflow/react` (React Flow)                                                       | Interactive branching visualization       |
| State             | Zustand                                                                            | Study and UI state                        |
| Data fetching     | TanStack Query                                                                     | AI request state, cache/invalidation      |
| Engine            | Stockfish WASM in **Web Worker**                                                   | Local engine, no per-position server CPU  |
| Local persistence | IndexedDB, e.g. `idb`                                                              | Studies/analysis cache in browser         |
| API               | **Thin NestJS backend**, deploy separately if needed                               | AI proxy and usage enforcement only       |
| AI                | Provider adapter; small cost-effective model via server                            | Optional richer explanations              |
| AI result cache   | PostgreSQL persistent store | Share identical explanations across users |
| API rate limits   | NestJS guard/throttler + storage-backed counters in production                     | Cost/abuse protection                     |
| Testing           | Vitest or Jest, RTL, Playwright                                                    | Unit, integration, E2E                    |
| Deployment        | Static/client-rendered capable frontend + small API service                        | Keep hosting costs low                    |

**Important:** Do not bundle confidential provider keys in browser JavaScript or Next.js `NEXT_PUBLIC_*` variables. LLM calls must go through the server. The application must render and analyze chess without a working API.

**Stockfish licensing:** verify the license for the precise distributed binary/WASM package and fulfill all applicable GPLv3/source and notice obligations. Verify browser worker loading, cross-origin isolation needs, asset sizes and supported platforms for the selected build. Pin exact working versions at implementation time; do not assume old library APIs still work.

### Suggested repository structure

```text
chess-coach/
  AGENTS.md
  PROJECT_PLAN.md
  README.md
  .env.example
  package.json                 # npm workspaces
  apps/
    web/
      app/
        page.tsx
        analysis/page.tsx
      components/
        chess-board/
        variation-tree/
        coach-panel/
        engine-panel/
      features/
        study/
        engine/
        explanations/
      workers/stockfish.worker.ts  # or verified public worker assets
    api/
      src/
        ai/
        limits/
        cache/
        health/
  packages/
    contracts/
    chess-core/
    study-tree/
    stockfish-client/
    chess-analysis/
      tactical/
      positional/
      evidence/
    chess-explanations/
      templates/
      ranking/
      formatter/
```

Each package must have a narrow API; pure functions for position analysis and deterministic explanations; Web Worker details isolated behind an adapter; provider calls only in the API.

---

## 4. User experience and pages

### `/` Homepage

- Headline: **Understand why every move matters.**
- CTA: **Start analyzing — free**.
- Three-step explanation: play a move → explore responses → understand consequences.
- Explain honestly: engine evaluations are free; optional detailed AI explanations may be limited.
- No mandatory account creation.

### `/analysis` main workspace

**Desktop:** board left; variation tree center; tabs for Coach / Engine / Moves right. Allow tree pane resize or compact mode. Board is the dominant visual element, not tiny thumbnails.  
**Mobile:** board at top, Coach panel below, tree accessible in its own tab/full-height overlay. Keep buttons touch-friendly.

**Toolbar:** new study; reset; flip board; enter FEN; import PGN; export PGN or study JSON; engine settings; explain mode settings.

**Coach panel:**

1. Default: “Select a move to see why it matters.”
2. Engine not ready: deterministic board facts where available, clear engine status.
3. Engine ready: verdict, delta, best alternative, best opponent response, 1–3 grounded deterministic explanations.
4. Optional AI: **Explain in more detail** button; loading, completed, cached, unavailable, rate-limited and exhausted-budget states.
5. Explanation should have clickable variation links that replay legal moves in the study.

**Tree node:** move SAN with numbering in context, optional eval, an origin icon (user vs engine), select state and branch count; collapse nodes; show a distinct “suggested moves” region not confused with committed variations.

### Essential behaviors

- Play legal move from selected node → reuse existing same-move child or create sibling node; select it.
- Select parent or any branch → board, move list, eval, Coach and suggested responses sync to selected node.
- “Back” navigates to parent without destroying data; “Forward” walks selected/mainline child when unambiguous; deleting a variation is explicit.
- Expand 1/3/5 engine suggestions on demand; **do not recursively expand children automatically**.
- When user navigates while analysis runs, cancel or ignore stale result; use request IDs and position hash.
- A legal move after an imported checkmate/draw or custom position requires valid game state; terminal positions disable moves as appropriate.
- Never treat an incorrect partial PGN import as a valid complete study. Show detailed error and preserve existing study.

---

## 5. Data models and correctness constraints

### Game tree (persistable)

```ts
type NodeOrigin = 'user' | 'engine' | 'import';
type UciMove = string; // e2e4, a7a8q

interface StudyNode {
  id: string;
  parentId: string | null;
  childIds: string[];
  fen: string;
  ply: number;
  moveUci: UciMove | null;
  moveSan: string | null;
  origin: NodeOrigin;
  comment?: string;
}

interface Study {
  schemaVersion: 2;
  id: string;
  title: string;
  rootNodeId: string;
  selectedNodeId: string;
  initialFen: string;
  nodes: Record<string, StudyNode>;
  createdAt: string;
  updatedAt: string;
}
```

**Invariants**

- Root has no move; every other node has exactly one parent. Tree is acyclic.
- Parent→child UCI move must be legal per `chess.js`; derive SAN and child FEN, never trust imported SAN/FEN without validation.
- Standard FEN stores placement, side, castling, en passant, halfmove/fullmove counters. Repetition requires path history: do not infer from FEN alone.
- Handle promotion piece selection, underpromotion, en passant, castling and draw/adjudication correctly.
- Do not merge transpositions into the same study node; identical FEN may have distinct game histories.
- The selected tree node is the source of truth for all board and move displays.
- Score perspective explicitly **White-centric** throughout frontend contracts; game-specific deltas can convert to the mover's perspective. UCI score parsing must account for the engine-reported perspective and mate.
- Engine PV UCI moves must be replayed and legally validated before displaying SAN or linking to the board.

### Engine output and evaluation

```ts
type EngineScore = { kind: 'cp'; whiteCp: number } | { kind: 'mate'; whiteMateIn: number }; // positive: White mates, negative: Black mates

interface EngineLine {
  rank: number; // 1 = strongest line
  depth: number;
  score: EngineScore;
  uciMoves: string[];
  sanMoves: string[]; // generated by replaying moves
}

interface EngineAnalysis {
  fen: string;
  engineVersion: string;
  depthReached: number;
  limit: { type: 'time' | 'depth'; value: number };
  lines: EngineLine[];
}
```

Evaluation UI requirements:

- Show `+0.4`, `-1.2`, `M3` etc consistently, and label depth/time.
- Move comparison must analyze **parent position** and **resulting child position**, normalize scores to **the player who moved** before calculating loss; do not confuse the opponent's turn score with mover improvement.
- Mate scores cannot be subtracted as ordinary centipawns; classifying moves with mate scores needs separate policies.
- Numerical engine evaluations are approximate and depth-dependent. Do not claim a heuristic verdict is objective truth.
- `MultiPV` produces top candidates under search settings, not probabilities or guaranteed human replies.

---

## 6. Stockfish implementation (local-first)

### Browser engine lifecycle

- Load Stockfish WASM in Web Worker; lazy-load only on `/analysis` when engine enabled.
- Verify exact package's browser requirements and assets; ensure worker bundling works in production.
- UCI protocol handshake (`uci`, `uciok`, `isready`, `readyok`); configure `Threads`, `Hash`, `MultiPV` within browser/resource limits.
- Support `analyze(fen, { depth|movetime, multipv, signal })` with cancellation, stale-request suppression, timeouts, bounded queue and restart on failure.
- Parse streamed `info` with depth, multipv, score `cp|mate`, PV, and final `bestmove` without mixing separate searches.
- Treat incomplete depth/multiPV output as partial, not an authoritative completed result.
- Start with **one worker, one active search**; queue or cancel when selection changes. Lower-power device presets should be available.
- Analyze **only selected position** and optionally its selected move's parent/child comparison. User-triggered suggestion expansion only. No unbounded BFS of all possible moves.
- Cache by a canonical key including FEN, engine version, search settings, number of lines, and enough context for adjudication when relevant.

### Presets (starting points, tune after profiling)

- Quick navigation: `MultiPV 3`, `movetime 200–500ms`.
- On-demand detailed compare: `MultiPV 3`, `movetime 1000–2000ms` for parent + child.
- Low-power: `MultiPV 1`, short time budget.
- Show progress/depth; avoid presenting a moving evaluation as a final result.

### How to evaluate an actual played move

1. Validate `moveUci` against the parent position.
2. Analyze parent for best alternative(s) and best score.
3. Apply move and analyze child for opponent's strongest reply.
4. Normalize both scores to the same **mover** perspective (or convert from White-centric with a known sign).
5. Compare resulting position score to parent best score; define verdict from a documented and tested heuristic (win probability loss is preferable if calibrated; otherwise configurable centipawn thresholds).
6. Handle forced mates, checkmate, stalemate and draw separately.
7. Replay opponent's PV and send verified evidence to deterministic explanation generator.

---

## 7. Deterministic explanation system — always available

**This is a first-class MVP feature, not merely an AI fallback.**

### Pipeline

```text
parent FEN + played UCI + child FEN
                  |
          Stockfish comparison
                  |
          Verified feature extractors
                  |
         Evidence facts with confidence
                  |
   Relevance / severity / conflict ranking
                  |
    Language and level-specific templates
                  |
       1–3 explanations + PV links
```

### Core evidence shape

```ts
type Concept = 'CHECK' | 'CHECKMATE' | 'CAPTURE' | 'MATERIAL_GAIN' | 'MATERIAL_LOSS' | 'HANGING_PIECE' | 'FORK' | 'DEVELOPMENT' | 'CENTER_CONTROL' | 'CASTLING' | 'KING_SAFETY' | 'GENERAL_EVALUATION';

interface ExplanationEvidence {
  concept: Concept;
  severity: 'positive' | 'informational' | 'warning' | 'critical';
  confidence: 'verified' | 'heuristic';
  priority: number;
  squares: string[];
  referencedUciLine?: string[];
  facts: Record<string, string | number | boolean | string[]>;
  source: 'rules' | 'engine-pv' | 'heuristic';
}

interface LocalExplanation {
  verdict: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'unknown';
  shortSummary: string;
  insights: Array<{ text: string; evidence: ExplanationEvidence }>;
  bestAlternativeUci?: string;
  opponentReplyUci?: string;
  analysisConfidence: 'high' | 'medium' | 'low';
}
```

### MVP detectors: behavior and proof

1. **Check/checkmate/stalemate:** `chess.js` game state after legal move. Exact statements are safe.
2. **Capture and material trade:** direct board delta and legal PV replay; only say _wins a piece_ if the continuation demonstrates a material gain, accounting for recaptures; simple immediate capture doesn't imply material advantage.
3. **Attacked/defended/hanging pieces:** compare attackers/defenders after move; **validate a concrete capture/refutation** with legal PV before saying an undefended piece can be won.
4. **Simple forks:** identify a legal attacker threatening multiple pieces; confirm relevant targets and tactical consequence. Merely attacking two pieces is not automatically a winning fork.
5. **Development:** non-pawn minor piece leaves starting square into active play; descriptive, not proof of advantage.
6. **Center control:** compare influence on d4/e4/d5/e5; note measured influence, do not assert winning cause without corroboration.
7. **Castling:** detect king-side/queen-side castling; describe king/rook relocation. Avoid automatic claims of improved safety in every position.
8. **Fallback:** “The engine prefers X. The precise reason is not established by the verified detectors; explore line Y.” Never fabricate a specific tactical motive.

### Ranking and writing rules

- Rank forced mate and verifiable material loss ahead of soft developmental observations.
- Suppress contradictory or redundant messages (e.g., a move is developing but permits mate).
- Distinguish _descriptive fact_, _verified concrete consequence_ and _general coaching heuristic_.
- Beginner: up to 2 concise sentences; intermediate: 2–4, include square names and optional tactical terms.
- Templates interpolate **validated** square/piece names and variations; no raw user HTML.
- Explanations must be reproducible and tested against known positions.
- Always include `analysisConfidence` and a neutral fallback for uncertain strategic positions.

---

## 8. Optional LLM: low-cost, on-demand, fully protected

### Strict behavior

- **Never** call the LLM on every move, when navigating nodes, or while Stockfish is thinking.
- Call only when the user clicks **Explain in more detail** (or an explicit opt-in setting in a future version).
- Engine + deterministic explanation are shown instantly or progressively without an LLM.
- If the server, provider, cache, limits or user consent are unavailable, keep local analysis fully functional.
- Model is configurable through server environment, not hard-coded to the latest marketing model/pricing.
- Use a provider adapter so you can switch models and benchmark explanation quality.

### Cost assumptions (not vendor quotes)

- Typical input request: **400–1,200 tokens** including shared system instruction, FEN, selected UCI move, engine line(s), normalized scores and deterministic evidence.
- Typical response: **80–200 tokens** for one short explanation.
- Conservative budgeting range: **1,000–3,000 total billed tokens per explanation** depending on verbosity/provider and any reasoning tokens.
- This is an estimate; instrument and measure actual billed input/output/reasoning tokens, retries, and costs per provider/model.
- Never rely on quoted price constants in source code: server configuration should reflect actual provider billing.

### Example sanitized payload

```json
{
  "fenBefore": "<valid FEN>",
  "playedUci": "g1f3",
  "san": "Nf3",
  "perspective": "white",
  "engine": {
    "parentBestScore": { "kind": "cp", "whiteCp": 32 },
    "childScore": { "kind": "cp", "whiteCp": 28 },
    "bestAlternativeUci": "e2e4",
    "opponentBestReplyUci": "g8f6",
    "verifiedVariationUci": ["g1f3", "g8f6"]
  },
  "verifiedFacts": [{ "concept": "DEVELOPMENT", "squares": ["g1", "f3"], "confidence": "verified" }],
  "explanationLevel": "beginner",
  "language": "en"
}
```

This illustrative payload is **not** a verified evaluation of the starting position.

### Prompt contract

- Role: chess tutor translating supplied evidence to accessible language.
- Explain the most relevant proven consequence first, then compare a better move.
- Do not derive tactical truth independently from guessed chess positions. Do not introduce new unverified forced lines, captures, checkmates or scores.
- Distinguish tactical proof from general positional intuition.
- Use 60–120 words max unless user requests detail.
- Return strictly validated JSON (e.g. `summary`, `why`, `opponentPlan`, `betterMoveExplanation`, `referencedLineUci`, `caveat`).
- Backend validate shape and **replay all referenced moves**. Unsupported claims cannot be fully machine-verified from text; show AI-generated provenance and a disclaimer for complex positional reasoning.
- If validation fails, retry at most once if budget allows; otherwise show local explanation. Keep no hallucinated fallback.

### Caching design

- First lookup **server explanation cache**, then provider if missing and within quota.
- Key hash should include canonical parent FEN, selected move UCI, relevant engine evidence fingerprint (including depth/version/settings), prompt/template version, model/provider, language and explanation level.
- For shared public cache: only position/analysis facts, never users' private study titles/comments or identifying data.
- Store result, source model, prompt version, created timestamp, token usage and amount billed if available.
- Serve repeated positions from cache at **zero new provider calls**. Record cache hits/misses.
- Client may also cache successful local/API responses for quick navigation.

### Free-tier and global controls

- Start with configurable default **10 fresh AI generations per anonymous session/day** (not promises; test after observing usage). Cached answers don't count toward fresh-generation quota.
- Abuse-aware anonymous session tokens plus IP-based throttling; no illusion that anonymous limits are impossible to circumvent.
- Max 1 concurrent generation per session and small global max concurrency.
- Per-request input size, output tokens, timeout and retry caps.
- **Daily global spend ceiling** (example: $2/day to start) plus monthly ceiling; fail closed to local explanations if estimated remaining budget is inadequate. Provider-level budgets should also be configured when supported.
- Persist usage counters/spend estimates in shared durable storage for multi-instance production, not process-local memory.
- Avoid duplicate concurrent provider calls for the same cache key (single-flight locking).
- No auto-generation loops, bulk “explain tree” requests or other unbounded pathways.
- Expose admin/ops metrics: explanations served, cache hit %, fresh calls, input/output tokens, p95 latency, provider errors, projected spend, limit rejections.

### API endpoints (NestJS)

`GET /health` -> service status (do not expose secrets)  
`GET /api/ai/status` -> `{ available, remainingToday, globalAvailable }` (coarse anonymous-safe values)  
`POST /api/ai/explain-move` -> on-demand detailed explanation

Example request:

```json
{
  "fenBefore": "<valid FEN>",
  "moveUci": "g1f3",
  "level": "beginner",
  "language": "en",
  "analysisEvidence": { "...": "untrusted hint only" }
}
```

**Security-critical:** browser-supplied scores/evidence are untrusted. To prevent fabricated “verified” facts, the server must either (a) reproduce/validate relevant chess facts and any referenced PVs using shared chess logic and reject inconsistent evidence, or (b) label client-provided engine output as client-asserted and constrain the generated text accordingly. For the MVP, choose a lightweight server-side legal-move/evidence validator, and omit unverifiable claims. It is acceptable for the server to do limited Stockfish verification if needed, but not per-node default engine analysis.

Successful response:

```json
{
  "source": "llm",
  "cached": false,
  "explanation": {
    "summary": "...",
    "why": "...",
    "opponentPlan": "...",
    "betterMoveExplanation": "...",
    "referencedLineUci": []
  }
}
```

HTTP errors: 400 invalid input; 429 per-user limit; 503 provider disabled/unavailable or global budget exhausted; ordinary server errors are retriable once from UI. No API secret or provider stack traces to client.

---

## 9. Local persistence and optional backend storage

### IndexedDB tables (MVP)

- `studies`: versioned study JSON; metadata timestamps.
- `engineAnalyses`: keyed, capped LRU/TTL cache; store exact engine build/settings.
- `localExplanations`: derived rules/template version plus optional prior AI output.
- `preferences`: engine power, board orientation, explanation level, enabled AI UI.

### Server persistent tables (MVP AI only)

- `explanation_cache`: key, JSON, provider, model, evidence hash, language, level, created/expiry, usage metrics.
- `anonymous_quota`: hashed/rotating session identifier, day, count, last updated (and rate limit metadata).
- `provider_usage`: date, calls, input/output/reasoning tokens, cost estimate, errors, ceiling state.
- `inflight_jobs` optional distributed-lock records if needed; start with a single API instance and durable counters.

**Do not store complete user game trees server-side in MVP**. Minimize collected data; publish a simple privacy statement for AI requests and IP abuse controls.

---

## 10. Quality, security and failure policies

### Correctness

- `chess.js` legal moves are authoritative.
- Replay every PV before display/linked navigation; truncate invalid PV with error state.
- Checkmate, draw and promotion edge cases must have tests.
- Legal move and engine score are distinct concerns; engine can suggest a line but cannot override legality.
- Local heuristics must not claim exact causal proof based purely on a score decrease.

### Operational resilience

- Web Worker crash/restart, cancellation, iOS/Safari/browser compatibility and low-memory devices.
- Do not freeze React main thread; budget CPU via worker time and user-adjustable settings.
- Provider errors, 429s, budget trip, timeout, malformed JSON -> safe local fallback.
- Avoid overloading server with anonymous requests: origin checks, schema validation, abuse throttling, request size caps. CORS is not an authentication mechanism.
- Never ship provider secrets to browser or logs.
- Audit external licenses for engine and dependencies.

### Accessibility and UX

- Keyboard navigation for tree, move history and controls, proper labels, contrast and non-color-only verdicts.
- Show explicit engine status/search depth; explanatory text links to actual move sequence.
- Mobile screen reader and board interaction affordances (board alternative via move list if drag/drop inaccessible).

### Performance target (initial, not SLA)

- Board interaction responds immediately.
- Initial engine load is lazy, with progress/status and no blocking UI.
- Local explanation renders as soon as enough evidence is available.
- No background LLM request unless explicitly opted in by user.

---

## 11. Build plan for Codex — one milestone at a time

Each milestone must be shippable and independently testable. Do not implement future milestones when asked to do only the current one.

### M0 — Workspace setup

**Build:** npm monorepo, Next.js web, NestJS lightweight API, shared TS packages, strict TS, formatting/lint/test scaffolding, README, `.env.example`, development scripts and CI baseline. API starts with health only.  
**Acceptance:** `npm install`, `npm start`, `npm run typecheck`, `npm run lint`, `npm test` work; homepage renders; no provider API key necessary.

### M1 — Board and chess-state correctness

**Build:** board, `chess.js` integration, SAN/PGN/FEN conversion, promotion, check/mate/draw indicators, legal highlights, orientation and move history.  
**Acceptance:** tests for castling, en passant, underpromotion, mate/stalemate and invalid FEN; chessboard state matches chess-core state; board handles mobile interactions.

### M2 — Branching study-tree foundation

**Build:** tree data model and pure reducer/functions, select/navigate/back/forward, branch/reuse same move, React Flow visualization, path-derived SAN/move numbers.  
**Acceptance:** branching from move 5 retains other branches; selecting every node restores correct board and path; no duplicate children; persisted data validates and restores.

### M3 — Browser Stockfish integration

**Build:** working browser WASM worker, typed UCI parser, search presets, MultiPV suggestion panel, score normalization, cancel/stale response handling, depth display, local analysis cache.  
**Acceptance:** on real browser two positions produce correctly parsed legal lines; UI stays responsive; rapid navigation cannot show a stale result; worker failure is recoverable. Verify license notices/source obligations.

### M4 — Engine-based move comparison and verdicts

**Build:** parent-vs-child analysis; consistent mover perspective; mate handling; quality classification heuristic with documented thresholds; highlight best alternatives and strongest opponent reply; clickable PV playback.  
**Acceptance:** correct score direction for White and Black; PV legality; checkmate/draw classifications; no “blunder” based only on temporary partial search without quality notice.

### M5 — Deterministic explanation engine

**Build:** feature detectors, evidence schema, templates, severity/relevance ranking, beginner/intermediate levels and factual fallback. Prioritize verified material loss, hanging pieces and simple forks; development/center are noncausal descriptors unless corroborated.  
**Acceptance:** curated position fixtures produce grounded explanations; contradictory findings suppressed; no illegal move citations; no model/API/network connection required.

### M6 — Optional LLM API and budget controls

**Build:** NestJS provider adapter, strict JSON result validation, safe prompt, server evidence check, server persistent cache, session quota, IP throttling, global spend guard, usage telemetry, on-demand UI action and error fallbacks.  
**Acceptance:** one click -> at most one fresh call under normal operation; repeat same evidence -> cache; disabled key/429/global cap -> deterministic explanation; concurrent duplicate requests deduplicated; no secret in frontend build or logs; server rejects invalid moves.

### M7 — Persistence, imports/exports and UI polish

**Build:** IndexedDB migration/versioning, import PGN/FEN, export PGN/study JSON, settings, responsive UI, keyboard shortcuts, loading and offline states, test coverage.  
**Acceptance:** round-trip multiple nested variations, session reload, corrupted import is rejected without data loss, engine unavailable state remains usable, accessibility checks.

### M8 — Reliability and launch

**Build:** Playwright critical paths, performance and memory profiling, deploy web + API, production provider budget settings, notices/privacy/terms, observability, smoke testing.  
**Acceptance:** clean CI, production engine worker loads correctly, quota and spend limit verified in deployed environment, no key leakage, basic errors monitored.

### Later optional milestones

M9 lessons and quizzes; M10 accounts/cloud sync; M11 advanced tactical/positional detectors; M12 opening explorer and shared studies.

### M13 — Local games and guided move review (requested 2026-11-24)

**Restart follow-up (2026-11-27):** add a labelled reset-icon Restart action immediately below the local Stockfish board. Recreate the game from its complete original FEN, including a custom setup, retaining player side and difficulty. Clear pending review/history/animation and cancel old engine work. A Black player still receives the engine's opening when White moves first. Do not expose local restart in shared friend games.

**Selector simplification (2026-11-27):** remove the redundant coaching selector and matched-level hint from local Stockfish games. Difficulty remains the only visible strength control and still governs both searches. Independent study/friend coaching settings remain available.

**Linked difficulty/custom setup follow-up (2026-11-27):** in local Stockfish play, Difficulty is the single authority for opponent and coaching skill/search settings, including advanced overrides and cached chosen replies. Show coaching as read-only and always matched; keep independent study/friend preferences intact. Add a visual position editor with move-by-drag or source/destination, piece palettes for both sides, non-king erasure and clear-to-kings. Exactly one king per color must remain through all edits; palette kings relocate the existing king. Choose player color, side to move and structurally available castling rights. Legally validate FEN with chess.js plus non-moving-king safety before play; reject edge-rank pawns/adjacent kings and respect the distributed Stockfish NNUE capacity of 32 total pieces while allowing extra individual piece types. Show terminal positions honestly. Pause/cancel opponent/coaching work during setup, preserve the game on cancel, and create a fresh full-FEN root only on explicit start. Restart the same root on New game/color/difficulty changes and offer Standard game to return to normal. Include keyboard/touch/mobile/theme support and no required API/LLM.

**Review-default follow-up (2026-11-26):** Review my move before sending starts unchecked in each local Stockfish game. Players may explicitly enable it to preview/confirm/cancel; online games do not offer the mode and send legal moves immediately.

**AI-arrow visibility fix (2026-11-26):** place the saved opt-in switch above the board, with adjacent off/loading/unavailable/arrow-count feedback and explicit enable-analysis/retry recovery. Verify enabling arrows after an already confirmed AI reply in default guided mode. Preserve conditional-arrow validation and saved choices.

**Requested AI-plan arrows follow-up (2026-11-25):** add a persisted opt-in Show/Hide AI plans action for local Stockfish games. After a confirmed AI move, overlay up to three distinct AI follow-up arrows on the main board using current coaching analysis. The human moves next, so show each arrow's legally replayed prerequisite human move and label it as conditional, not a forced plan or probability. Reuse existing selected-position analysis; add no extra engine search, provider call or server requirement. Validate entire bounded PVs with complete history, support either color and special moves, reject stale/illegal/terminal lines, clear arrows outside the live post-AI position, retain manual arrows and support analysis loading/off/failure states. Expose matching textual descriptions for accessibility and keep arrows off initially.

**Approved design follow-up (2026-11-25):** implement concept B, Night Analyst, from `docs/design-concepts/b-night-analyst.png`. Use a graphite/cobalt interface, compact icon-and-text navigation rail with active route, dominant main board, top-aligned smaller optional continuation board and vertically scrolling move history in a middle column, and Coach/Engine/Moves inspector on the right. Keep controls beside the board, preserve the study tree below, and adapt the layout for tablet/mobile without horizontal overflow. Provide an obvious one-click dark-mode toggle plus saved Dark/Light/System selection; page themes remain independent of board colors. New preferences start with the Brown board; restore previously saved choices and legacy defaults. Keep actual coaching/evaluations and existing game behavior, not illustrative mockup claims.

**Requested move-history follow-up (2026-11-25):** replace committed-move button rows with a compact vertical scrolling selection list under the board and in the Moves tab. Selecting a historical position synchronizes the board and coaching for review; an explicit Play from here action resumes study/local Stockfish play while preserving the full ancestor history and sibling branches. Keep later moves in the reviewed line selectable, cancel stale opponent searches when resuming and let Stockfish play only its own color. Terminal positions cannot resume. Friend-game history stays private review and never rewinds the shared game. Preserve accessible native keyboard selection, mobile sizing and both page themes.

**Requested interface follow-up (2026-11-25):** add Revert move exclusively to local Stockfish games. Select the position before the player's most recent move, retaining the tree and full history, undoing an arrived opponent reply and canceling an outstanding search. Preserve Stockfish's first White move when the player is Black. Keep pending preview cancellation separate and leave friend-game synchronization unchanged. Group labelled icon actions immediately below the main board and settings nearby, independent of the secondary animation height. Add locally persisted Dark/Light/System page themes, independent of board colors, including responsive and accessible light-theme styles.

**Build:** play browser Stockfish as White or Black with named, bounded skill presets; position-weakness button with board evidence and highlighted squares; optional move preview that shows local/engine coaching before confirm or cancel. Confirmed moves alone advance the game, trigger the opponent, or become multiplayer commands. No automatic LLM access.

**Acceptance:** legal engine replies use UCI bestmove at the selected skill, not an assumed top PV; one active browser worker; abort/new-game races cannot apply stale moves; promotion and terminal states work; cancel preserves confirmed history; detector fixtures distinguish attacks from proven losses; study mode remains usable.

**Requested follow-up (2026-11-24):** after selecting/previewing a move, show a separate board that animates the selected move and up to six plies from the current Stockfish principal variation. Include pause/play, previous/next, replay, speed and direct-step controls; respect reduced motion. Legally replay from the complete study history, label partial searches/illustrative continuations, and discard stale lines on selection/engine changes. Playback never commits moves, sends multiplayer commands or starts additional engine/LLM searches.

**Requested follow-up (2026-11-25):** animation is optional and hidden when a game/study starts; explicit Show/Hide controls mount/unmount the player. In the first ten moves, show a locally recognized opening/gambit, ECO code, reference moves and concise background/ideas from a small licensed catalog. Recognize legally replayed positions along the selected path, including transpositions, and distinguish an exact position from the last recognized ancestor. Unknown/custom positions remain neutral. Opening names do not establish move quality; checks, mates and concrete material consequences retain priority. This is a limited offline opening guide, not the later statistical opening explorer; no live game-history upload, win-rate claims or LLM call is required.

**Additional requested follow-up (2026-11-25):** coaching and Stockfish opponent use the same four strength options. Equal levels share skill/search settings and the legally validated cached `bestmove` for the same full history, so the previewed first reply is reused on confirmation. Lower skill choices may differ from the strongest candidate and must be labelled separately from heuristic move-quality evidence. Optional animation sits beside the main board with aligned tops and a smaller board on desktop, stacking on mobile. Add persisted board color presets inspired by Lichess and apply them to both boards. Preserve old preferences with defaults; no automatic AI generation.

### M14 — Accounts and assisted friend games (requested 2026-11-24)

**Vercel socket proxy follow-up (2026-11-28):** bypass the frontend's failing WebSocket upgrade proxy and connect to the public API origin directly in Vercel builds, with an explicit public-origin override and unchanged local same-origin defaults. Authenticate cross-domain sockets with bounded, hashed, one-use, origin/session-bound PostgreSQL tickets issued through the existing CSRF-protected HTTP session. Keep HttpOnly/SameSite cookies, session revocation, Redis sharing, legal/revision/clock checks and local account-free play. Verify expiry, replay, concurrent consumption, origin binding, issuance caps, logout and real cookie-free cross-origin browser connections.

**NestJS gateway follow-up (2026-11-27):** organize socket handling like the supplied Nest gateway reference: a registered WebSocketGateway provider, WebSocketServer property, lifecycle hooks and separate SubscribeMessage handlers. Preserve the current chess event/acknowledgment protocol, same HTTP server/path, Origin/session/CSRF/rate controls, bounded payloads, Redis sharing and legal/revision/clock enforcement. Use explicit HTTP/Socket.IO adapters and pinned matching Nest dependencies; do not import the reference's unrelated table/microservice logic. Keep the Vercel startup deadlock regression covered and test real socket clients and cross-process delivery.

**Redis sharing follow-up (2026-11-27):** use the supplied private Redis service and the official Socket.IO adapter to share game/lobby broadcasts and hashed-session-room revocation across API processes. Keep PostgreSQL authoritative for games/sessions/budgets; Redis Pub/Sub contains no durable game store or raw account tokens. Require authenticated certificate-verified TLS for remote Redis, explicit SNI and scoped channels. If configured Redis is unavailable, reject online mutations, close local transports, reconnect and resync from PostgreSQL after recovery; do not silently become an isolated server. No Redis is required for local Stockfish/studies or one-process development. Verify separate API processes, actual browser synchronization, remote logout, prefix isolation and subscriber outage recovery. Update configuration/docs/CI. Vercel deadline scheduling/deployment is separate from this requested socket-sharing work.

**PostgreSQL follow-up (2026-11-27):** use the supplied PostgreSQL database for accounts, sessions, friendships, invitations, games/commands/clocks, AI cache, quotas, reservations and telemetry. Keep credentials in server-only configuration. Use bounded async connection pools, verified TLS, parameterized SQL, additive initialization and shared transactional guards. Existing accounts and games have been transferred. Browser studies/Stockfish remain local and account-free. Test persistence and concurrent moves/spend against isolated PostgreSQL tables. This does not imply a complete Vercel multiplayer redesign.

**PostgreSQL-only cleanup (2026-11-27):** remove the old local database driver and types, importer/CLI/test, source database files and sidecars, migration scratch artifacts, and obsolete documentation/configuration. Retain existing PostgreSQL data and IndexedDB studies.

**Clocks/helpers/rematches follow-up (2026-11-26):** the inviter chooses a time control (preset or custom 1–180 minutes plus 0–60 seconds increment, or untimed) and independent helper permissions for each player. Show these rules before acceptance; freeze them in the accepted game. Default new invitations use 5+3 and allow helpers for both players. Existing games migrate to their original untimed/both-assisted behavior. Show opponent/player clocks above/below the main board, active turn and low-time indication. Server timestamps, persistent remaining times and deadlines govern elapsed time, increments and automatic timeout; no client clock values are accepted. Clocks start on acceptance and continue during disconnect, review and API downtime; reconnect/restart restores and settles them. Timeout stops play; a bare-king opponent/insufficient material yields a draw. Stop clocks on all game endings. Online legal moves send immediately with no review/confirm controls. A player with helpers disabled gets no in-game Stockfish search, coaching, weakness inspector, continuation animation or optional AI action. After a finished game either player may offer/cancel a rematch; the opponent may accept/decline. Accept creates one new game with colors swapped, the same clock and helper permission following each player. Preserve source game/history, authorization, CSRF, limits, idempotency and stale-update guards. No ratings or claim to prevent external assistance.

**Registration/login interface follow-up (2026-11-26):** add conventional `/login` and `/register` pages with a centered responsive form, clear route links, full-width primary actions, username/password autofill, password visibility and registration password confirmation. Reuse the existing authentication API and strict contracts; send only username/password, disable duplicate submissions and show real server/connection errors. Successful authentication opens `/account`; logout returns to login. Support both page themes, keyboard use and guest study/play links. Password recovery and third-party authentication are not implemented.

**Build:** username/password registration, login/logout with hashed credentials and revocable HttpOnly sessions; mutual friend requests; accepted game invitations; authenticated Socket.IO rooms and server-authoritative game histories/clocks. All moves are legally replayed with turn ownership, revision checks and idempotent command IDs. Reconnect retrieves authoritative state. Players may browse their game history and use private browser helpers when allowed by the accepted rules. No ratings, matchmaking, spectator access, email collection or cloud study sync.

**Acceptance:** strangers cannot observe/mutate private games; wrong-turn/illegal/stale moves rejected; duplicate delivery never duplicates a ply; reconnect restores both boards; concurrent tabs serialize through revisions; expired/logged-out sessions cannot keep receiving games; origin/CSRF, input, rate and password-hash workload limits enforced; real two-browser E2E covers friendship, invitation, moves, cancellation, reconnection and local evaluations. Account-free local play is unaffected when the API is offline.

---

## 12. Test matrix

### Chess engine and state tests

- FEN roundtrip from normal and custom positions, half/full counters.
- Every generated SAN corresponds to legal UCI move and new FEN.
- Special moves: promotion incl. knight, castling rights lost after king/rook moves, en passant and en passant expiration.
- Checkmate, stalemate, insufficient material, repetition history and move-count draws under supported rules.
- Different histories sharing piece placement remain separate nodes.
- Black-turn engine score conversion, mate sign and score comparison.
- Malformed/partial UCI lines and PV illegal-move rejection.

### Explanations

- Mate-in-one, hanging queen, pinned piece (later), material exchange with recapture, simple fork, development, central control.
- A threat to a defended piece does not necessarily become “wins a piece.”
- Contradictory detector findings are ranked/suppressed correctly.
- Generic fallback for difficult positional move with no verified causal evidence.
- Every referenced explanation line is a validated legal sequence.
- 100–200 curated positions for human quality audit; failures documented as fixtures.

### API / finance safeguards

- Client-provided fake `analysisEvidence` cannot become verified chess facts automatically.
- Prompt/schema, size/time limits, provider error and malformed response.
- Cached hit does not call provider or spend fresh quota.
- Missing API key returns clear unavailable status; local app keeps working.
- Rate limits per session, IP abuse, global budget cap and race/dedup handling.
- Token and actual-cost logging; verify server config not leaked to web assets.

### E2E

- Start, play, branch, select older variation, expand engine candidate, move through PV, request local explanation.
- Optional explain click under a mock provider and cached repeat.
- Reload study; PGN import/export; mobile layout; disabled engine/provider states.

---

## 13. Measuring costs and success

### LLM usage formula

`estimated_monthly_cost_usd = fresh_calls * ((avg_input_tokens * input_usd_per_1m) + (avg_output_tokens * output_usd_per_1m) + (other_billable_tokens * applicable_rate)) / 1_000_000`

Where `fresh_calls = user_explanation_requests - cached_responses - locally_served_responses - blocked_requests`.

**Example only:** 1,000 monthly users × 15 explanation clicks = 15,000 displayed AI requests. With 50% cache hits -> 7,500 fresh calls. At 800 input + 150 output tokens, that's 6 million input + 1.125 million output tokens. Apply _current_ provider rates to estimate actual billing. This is a planning scenario, not a guarantee of real usage.

### Instrumentation

- Per explanation: cache hit, provider/model, prompt version, billable token counts, elapsed time, error reason, estimated/actual cost.
- Daily: users (privacy-preserving estimate), sessions, moves, average tree branches, local explanation clicks, AI opt-in %, cache hit %, fresh generations, total cost, hard-limit rejections.
- Quality: tactical explanation correctness, engine line validity, users expanding PV after reading a reason, thumbs up/down.

### Cost tuning knobs

- Disable AI by default until real provider credentials configured.
- Keep prompts compact; send verified positions and **only relevant short PVs**, not full study history.
- Hard output length limit; prefer concise structured JSON.
- Cache across users for same position + move + analysis settings + model/prompt/level.
- Rate limits, monthly quota and kill switch.
- Precompute selected common positions only when proven useful; no bulk pre-generation without measured demand.

---

## 14. Codex working procedure

1. Create/open repo in VS Code; put `PROJECT_PLAN.md` and `AGENTS.md` in root.
2. Read both fully; implement **M0 only**.
3. After Codex reports files, commands and tests, run local website and manually verify acceptance criteria.
4. Ask for M1, M2, etc. separately. Never accept a “completed” milestone without working commands and tests.
5. If Codex discovers a library incompatibility, adjust implementation and document why; preserve product invariants.
6. Record decisions as short entries in `docs/decisions.md`.

### Initial Codex prompt

```text
Read AGENTS.md and PROJECT_PLAN.md completely.
Implement Milestone M0 only.
Follow the decisions in the updated v2 plan: browser Stockfish,
first-class deterministic explanations, optional on-demand LLM through
NestJS, no API key required for core functionality.

Before editing, show a short file-level plan. Implement the minimum
scaffolding needed for M0, without prematurely adding future modules.
Run install, typecheck, lint, unit tests and the development environment.
Document exact commands, results, unverified items and manual checks.
Do not start M1 until I request it.
```

### Next milestone prompt template

```text
Read AGENTS.md and PROJECT_PLAN.md.
Implement Milestone M[N] only, honoring its acceptance criteria.
Inspect existing code first; do not rewrite working previous milestones.
Add/update tests for the feature and edge cases.
Run typecheck, lint, relevant unit and E2E tests; report true results.
Summarize changes, commands, verification and any caveats.
```

---

## 15. Known risks / decisions to confirm during implementation

1. **Browser WASM availability and bundle size:** validate Stockfish build in real production-like browser, particularly mobile. Fallback is “engine unavailable” plus board/legal move functionality; optional server engine can be revisited later.
2. **Stockfish licensing:** shipping a GPL-covered engine binary creates compliance obligations; confirm distribution method and notices.
3. **AI evidence trust:** server cannot blindly treat browser-generated assertions as verified. Start with independent legal replay and only claim grounded facts, extend to server validation if quality demands it.
4. **Explanation quality:** deterministic detectors are narrower than full chess understanding; accurate uncertainty/fallback is an intentional product feature.
5. **Anonymous free-tier abuse:** session quotas alone are easily bypassed; use layered throttling and enforce global budget ceilings.
6. **Pricing variability:** provider prices/limits change; maintain configuration and usage instrumentation rather than baking rates into business logic.
7. **Chess rules and history:** FEN is not full game history; do not conflate legal movement with draw claims or transpositions.
8. **AI unavailable:** site must remain a complete chess exploration tool, not merely a dead-end panel.

**Definition of product MVP success:** A new visitor can explore a move tree, inspect a concrete Stockfish continuation, and learn at least a verified tactical/positional fact about a move without an account, server chess computation, or any LLM. Optional AI can then offer extra prose at a tightly limited and measurable cost.
