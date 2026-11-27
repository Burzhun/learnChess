# Dependency notices

The offline opening guide includes 43 names/ECO codes/reference PGNs from Lichess chess-openings, revision `48a8c0e733facfdc9a3723fe882e51ec28014074`, under CC0-1.0. See [opening data and scope](openings.md). The original license is served at `/openings/CC0-1.0.txt` and included in generated third-party notices. Opening coaching notes are original to this app.

Stockfish 19.0.1 is GPL-3.0 and distributed as a separate, unmodified worker/WASM asset. Its GPL text, original tagged source and corresponding source with the embedded lite NNUE input are available beside the binary. Attribution remains visible in the Engine tab and privacy page. See [engine.md](engine.md).

The installed production dependency inventory contains the currently installed external package entries. Notices are collected at `apps/web/public/THIRD_PARTY_NOTICES.txt`. Package distributions retain their own license files, including those in the API container. Next subpackages use the Next project MIT license; client-only and react-compiler-runtime use their React upstream MIT license. The shadcn-style button is a local source component built with Radix Slot/CVA.

Regenerate the inventory and notices after dependency changes:

```sh
node scripts/license-notices.mjs
```

One upstream packaging gap is explicitly recorded: `@tokenizer/token@0.3.0` declares MIT but includes no license text, and its official repository tree also has none. It is a type definition package. Its declared license and upstream link are retained in the inventory; resolve upstream notice completeness as part of public-launch review. The source/network archive has been inspected, but its Emscripten build has not been independently reproduced.
