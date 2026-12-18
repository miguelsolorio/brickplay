---
name: brickplay-local-first
description: Build, repair, or review a LEGO set in this Brickplay checkout using local models. Use for manual sequencing, inventory or placement discrepancies, linked pieces, minifigures, playback and visual QA. Track local and Codex tokens and available daily and weekly usage limits.
---

# Brickplay Local First

Use the checkout's `skills/` directory even when invoked through `.agents/skills/`. Keep Codex work to setup, one dispatch, genuine blockers and a concise report. Honor explicit overrides. Keep private sources, model outputs and previews in an isolated job under `tmp/`. Never publish, commit, or upload as part of this workflow.

## Dispatch once

1. Confirm the set, authorized manuals in order, CAD reference, inventory, credits, staging path and requested fixes. Use [Brickplay import](../brickplay-import/SKILL.md) for conventions. For a completed MPD/LDR with printed inventory use the bundled [job recipe](../local-model-build/ADAPTER.md). Use the checkout adapter even if a global copy is stale. Never use a manual-only evaluator as the builder.
2. Follow [Local Model Build](../local-model-build/SKILL.md) for worker roles. Check the local model keys, idle server and sandbox. Run one worker at a time. Local vision reads manuals and reviews playback, local coders implement and repair, the local reasoning model diagnoses. Trusted scripts check the results. Execute generated code only inside the sandbox.
3. From the repository root, set `job` to the job directory and `run` to a fresh output directory. For repairs, reuse matching evidence and seed from the best assignment as described in the recipe. Preserve earlier runs.

```sh
s=skills/local-model-build/scripts
.venv/bin/python "$s/sandbox.py" &&
.venv/bin/python "$s/test_adapter.py" &&
.venv/bin/python "$s/run.py" "$s/adapter.py" "$job/job.json" "$run"
```

Wait for completion. Read the compact result or `status.json`. Keep screenshots, full logs, model answers and part lists on disk. Let the controller diagnose and retry twice, stopping on a repeated failure. Avoid frequent polling or directing individual swaps in Codex. If blocked, inspect one short diagnostic, preserve the best checked stage and report the missing evidence or capability.

## Require evidence for repairs

- Preserve PDF positions through page trimming, bag changes and step resets. Reassemble fragmented inventory images, reconcile whole book/image references against printed capacities and verify each numbered step after placement. Keep tools, figure components, physical pieces and linked CAD children separate.
- Preserve transforms. Pair linked instances by verified contact and color. Repair unsupported groups by exchanging identical instances within a section. Check simultaneous groups, approved independent starts, exact step counts, design/color differences and new overlap pairs. Never silence a discrepancy by editing printed quantities or broadening exceptions. Keep uncertain builds in staging.
- Require npm tests, offline playback on every page and sampled visual review including corrected or flagged pages, section changes, figures and finished desktop/mobile views. For figure issues include the reported view, section inspection and final scene. Check wrists, accessories, alternate headwear and visibility. Record sample coverage, uncertainties and source substitutions separately.

## Always account for usage

Capture local calls and input/output tokens per model, Codex input, cached input, output, reasoning and total tokens, and **daily and weekly usage limits wherever available** at the start and end, including blocked runs. Use the controller's `usage-start.json` and `usage.json`. After any further Codex checks refresh once with `.venv/bin/python "$s/metrics.py" "$run" --refresh`. For planning or verification outside the run use the active turn counters separately. Never add overlapping totals.

Report each available window's used and remaining percentages, reset and observation time. Identify windows by duration. Keep rolling five-hour limits separate. Only compare observations for the same limit and reset period. State unavailable, stale or reset windows explicitly. Rounded account changes in percentage points cannot establish exact task consumption. Include the preview path, verified checks, outstanding risks, retries, actual workers and any Codex intervention. Claim savings only against comparable measurements.
