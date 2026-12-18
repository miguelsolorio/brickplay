# Per-build usage

The tracker writes private start and finish reports in the work directory. `output/frontier-builds/<run>.json` preserves the completed report for `history` after scratch cleanup. Use a fresh work directory for each build. Do not run unrelated tasks in the same session during measurement.

- **Codex** reads the current `CODEX_THREAD_ID` via the project's existing metrics helper. Keep daily, weekly and shorter rolling windows separate. Report each available window's used and remaining percentages, observation and reset times. Compare only fresh observations in the same reset period. A quota change cannot measure token use.
- **Claude Code** uses `CLAUDE_CODE_SESSION_ID` to select the current main transcript when available. It counts each assistant message once and includes cache reads and writes in input. Separate review sessions are outside the measurement.
- **Antigravity and other agents** can supply cumulative session readings. Add `--snapshot "$work/before.json"` to start and `--snapshot "$work/after.json"` to finish. Use actual host counters with the same session ID. The shape below illustrates one reading. Only total is required when the host does not expose a breakdown. Use the provider's inclusive input count.

```json
{"session_id":"example","usage":{"input_tokens":900,"output_tokens":100,"total_tokens":1000,"cache_read_tokens":200,"thinking_tokens":30}}
```

Antigravity JSON results with `conversation_id` and `usage` work directly. When an existing automation runs a **fresh, single-build** `agy` command with `--output-format json`, it can attach the completed result to an unmeasured report after the command exits. Keep the result private. Never use a resumed session's full total for one build or start a second agent to measure the first.

```sh
python3 "$frontier/usage.py" attach "$work" "$result_json"
```

If the host has no counters, run start and finish normally. Missing, stale, reset or mismatched readings yield unavailable usage. Session deltas cover only events logged between snapshots and can exclude initial planning, the final reply and other agents. Report any separately measured review usage with its scope. Never sum overlapping measurements, add reasoning or cached tokens twice, or convert context size or quota percentages to token spend. Compare similar build sizes, source routes and review coverage.
