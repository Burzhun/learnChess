# AGENTS.md — Chess Coach v2 (Codex instructions)

Read `PROJECT_PLAN.md` completely before implementation. It is the authoritative product specification. These instructions take precedence over generic assumptions.

## Non-negotiable product requirements
- The product **must work without LLM calls**. Local rule-based explanations are a first-class feature.
- **Never** automatically call an LLM on move, selection, tree expansion or engine evaluation. Calls occur only after explicit user click on “Explain in more detail.”
- Never expose the provider API key to the frontend, logs or public config.
- Browser Stockfish WASM runs in a **Web Worker**; no required backend chess engine for core play/analysis.
- NestJS is a small optional AI proxy with persistent cache and hard usage/budget controls.
- No account is required for studying chess in MVP; local IndexedDB persistence.
- AI unavailable, quota exceeded and provider failure are ordinary supported states, not app-breaking exceptions.

## How to work
1. Implement **only the milestone requested** from `PROJECT_PLAN.md`.
2. First inspect repository and existing code. Summarize a small file-level plan before edits.
3. Prefer cohesive, minimal, testable TypeScript. Do not prebuild entire future architecture prematurely.
4. Use strict TypeScript; define validated contracts for all external/untrusted boundaries.
5. Pin working dependency versions; consult installed package types/docs rather than assuming legacy APIs.
6. Update tests and documentation alongside features. No unverified “all tests pass” claims.
7. After implementation run the relevant install, typecheck, lint, unit and E2E commands. Report exact results and caveats.
8. Do not wipe a user's work, perform unrelated refactors or skip legal/security checks.

## Chess correctness
- Use `chess.js` as the authority for move legality, SAN, FEN, promotions, castling, en passant and game termination.
- Maintain a genuine **move tree**; moving from an ancestor creates/reuses a child branch, never deletes siblings.
- Selecting a node synchronizes board, path-based move history, evaluation and explanation.
- Keep complete FEN and study path; repetition depends on position history and is not captured by a single FEN.
- Recompute child FEN/SAN from parent and UCI; validate all imported or engine-provided lines by replay.
- Stockfish UCI evaluations must use a documented White-centric score contract. Convert to mover perspective for losses; treat mate scores separately.
- MultiPV reports engine top candidates, **not human move probabilities**.
- Searches must be bounded, cancellable and race-safe; worker failures are recoverable, stale requests cannot overwrite current selection.
- No automatic recursive analysis of the entire chess tree.

## Deterministic explanation rules
- Every displayed tactical assertion must have supporting board evidence or a **replayed legal** engine continuation.
- Detecting attack != proving piece is lost; detecting two attacks != proving a winning fork.
- A good development/center feature does not prove the move is best, and must not obscure a forced mate or material loss.
- Prioritize checks/mates, proven material consequences and tactical refutations before softer position observations.
- Distinguish verified consequences, heuristic coaching observations and unproven explanations.
- Never invent causal reasoning when the detector cannot establish it. Use a transparent neutral fallback with engine continuation.
- Keep the detectors pure and independently testable with curated FEN/line fixtures.

## Optional AI policy
- LLM provider is abstracted; not a required dependency for core web runtime.
- LLM request only via explicit click, with concise evidence and strict structured JSON.
- Client scores/claims are untrusted. Backend must validate legal move and referenced lines and limit unsupported factual claims.
- Validate response schema and referenced UCI moves; no invented PV, checkmate or numeric claims.
- Cache by canonical position, move, evidence fingerprint, language, level, engine/prompt/model versions.
- A cache hit must NOT consume a fresh generation quota or trigger provider call.
- Enforce per-session and IP rate limits, output/input caps, one-flight deduplication, durable daily/monthly global cost guards and a kill switch.
- Timeouts/retries bounded. On error show local explanation. Collect token/cost metadata without logging secrets.
- No fake or asserted success for an API action that failed.

## Architecture
- npm workspaces: `apps/web`, `apps/api`, and packages for contracts, chess core, study tree, Stockfish client, chess analysis and deterministic explanations. Use the locally installed Node.js and npm; do not require pnpm, Corepack, PATH changes or a downloaded Node runtime.
- Next.js App Router, React, Tailwind, shadcn/ui, react-chessboard, React Flow, Zustand, chess.js.
- Browser Worker for local Stockfish. IndexedDB for studies/local caches.
- NestJS handles optional provider access, server cache and enforcement, plus the explicitly requested M14 accounts/friend-game synchronization. Core study and local Stockfish games remain browser-only and account-free.
- UI has real loading, cancellation, offline, unsupported browser, engine unavailable, AI unavailable and rate-limited states.
- Prevent unsafe rendering of generated content (render text, not raw HTML). Apply schema validation and appropriate size/time limits.

## Milestone definition of done
- Meets exact current milestone acceptance criteria from `PROJECT_PLAN.md`.
- Covers applicable edge cases with tests and does not regress prior functionality.
- Build/lint/typecheck relevant tests pass, or outstanding failures are listed accurately.
- README/config example and decision log updated when needed.
- Report changed files, executed commands, test status, user-visible behavior and recommended manual check.
