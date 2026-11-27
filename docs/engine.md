# Browser engine contract

Stockfish npm 19.0.1, unmodified `stockfish-19-lite-single.js` (28,230 bytes) and `.wasm` (1,845,971 bytes). The single-threaded build requires Worker, WASM and modern browser SIMD support; no SharedArrayBuffer, COOP or COEP is needed. Failure leaves legal play available and exposes retry/off controls. Physical Safari/iOS compatibility is not yet verified.

The precise build's GPLv3 license is served at `/engine/COPYING.txt`. Original source for tag `v19.0.1` is at `/engine/stockfish-source.tar.gz`. The distribution linked by the UI is `/engine/stockfish-source-with-network.tar.gz`, which includes C++/Emscripten sources, build scripts and the exact lite NNUE network. Upstream: https://github.com/nmrugg/stockfish.js/tree/v19.0.1. Build instructions are in its README (`build.js --single-threaded --lite` with Emscripten 6.0.9). Keep these source downloads and notices alongside binaries when deploying. Source compilation has not been independently reproduced here.

Verified SHA-256:

- Worker JS: `ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a`
- WASM: `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de`
- Lite NNUE `nn-61e7af4bb97d.nnue`: `61e7af4bb97d51eeeb25d322916f86513b5cd3a827ce189c98c6e31946f99e5b`
- Source with network: `c8ab91fbcc0d87c66546a6bcee0b215c667a52fae5c9a17323c111c81fc5bf95`

UCI cp scores are relative to side to move; multiply by +1 for White, -1 for Black. Contracts always expose White-centric centipawns. Mate distance is signed White-centric; `winner` disambiguates mate-zero. Never subtract mate and centipawn values. Bounds are ignored. PVs are legally replayed with chess.js before rendering. Invalid lines are rejected. Incomplete MultiPV/depth results are explicitly provisional.

One active worker, 16 MB hash, MultiPV 1/3/5, 200–2000 ms or depth 6–18 (20 maximum). There is a 12-second startup allowance and a 20-second hard cap for depth searches. Navigation cancels by terminating the worker, which prevents late output crossing search boundaries; restart uses browser-cached assets. The full initial FEN and legal path are sent with UCI `position`, preserving repetition context. No recursive analysis. A fresh worker per search prioritizes isolation; measure startup cost before optimizing reuse.

IndexedDB cache keys include exact build, initial full FEN, history, limit and MultiPV. Cache is optional, capped at 100 entries with seven-day TTL. Values and PVs are revalidated on reads; storage failure never blocks study.

Practice play uses `Skill Level` 0/8/16/20, bounded at 250/400/800/1200 ms. `bestmove` is separately validated by legal replay and may differ from the strongest PV at a reduced skill; always use it for the opponent's move. These settings are not rated Elo levels. The global client arbiter cancels the prior worker before a different analysis/opponent client starts. Opponent search pauses coaching analysis; confirming a preview schedules the opponent only after the analysis cleanup. See [play and multiplayer](multiplayer.md).

The 2026-11-25 alignment follow-up gives coaching the same four strengths. Presets request five candidates so a weakened bestmove usually has a matching evaluated PV. When strengths match, the opponent uses the coach's current search settings, including advanced time/depth/MultiPV overrides. Both use a canonical cache key and share a bounded 100-entry memory cache plus validated IndexedDB results. Memory retains the chosen reply even when durable browser storage is unavailable. Candidate SAN/PVs, full history, build/settings and the actual bestmove are validated before reuse. Confirming a move with an available matching analysis reuses that exact first reply. A fresh randomized search can differ; no claim of universal deterministic Stockfish behavior is made. See [Stockfish's explanation of reduced skill selection](https://official-stockfish.github.io/docs/stockfish-wiki/Stockfish-FAQ.html).

The Coach panel identifies the chosen level reply separately from strongest-candidate move-quality evidence. The optional raised continuation starts with that selected reply and a matching legal PV when available; otherwise it shows only the validated single reply. It never fabricates a continuation for an unreported weak move. The main/continuation boards share saved colors, while playback remains ephemeral and independent of the game tree. Optional AI prose still uses the existing beginner/intermediate wording contract, derived from the coaching strength; it never selects opponent moves.
