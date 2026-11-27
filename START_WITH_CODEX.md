# How to use this kit in VS Code with Codex

1. Extract the ZIP contents into a new empty project directory.
2. Open that folder in VS Code.
3. Start Codex with this exact prompt:

```text
Read AGENTS.md and PROJECT_PLAN.md completely.
Implement Milestone M0 only.
Follow the updated v2 architecture: local browser Stockfish,
first-class deterministic explanations, optional on-demand LLM via
NestJS with hard cost limits, no API key required for core functionality.
First inspect the workspace and summarize the intended file changes.
Implement M0, run relevant commands and tests, and report actual results.
Do not start M1 until I ask.
```

4. Test the resulting project yourself, then ask Codex to implement M1, M2, etc. individually.
5. Use the milestone acceptance criteria in `PROJECT_PLAN.md` to check each deliverable.

**Do not put your LLM provider API key into frontend files or any `NEXT_PUBLIC_` variable.**
