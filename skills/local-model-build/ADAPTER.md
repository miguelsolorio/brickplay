# Local CAD sequencing

The adapter orders a completed LDraw model using one or more manuals. It requires a printed element inventory, a Rebrickable elements CSV gzip, and a complete LDraw archive. It preserves the source transforms. Unsupported work includes authoring missing geometry, stickers and variants, arbitrary scratch reconstruction, and changing an installed set. Use a new staging directory for every distinct input or page range.

Run from the Brickplay checkout on macOS with the project virtual environment and npm dependencies installed. Check the LM Studio loopback server on port 1234, available models and an idle instance with `lms ps --json`. Coder Next runs from its downloaded MLX weights through the offline uv cache. The other three model keys are in `scripts/run.py`. Chrome, Playwright and a C++ compiler are needed for verification.

Create a fresh `tmp/<job>/job.json`. Resolve input paths relative to that file. Confirm numeric heading and quantity sizes, ranges, figure pages and inventory against the supplied manuals. All positions are one-based. Use a distinct set ID and keep source attribution. This example shows the shape of a job.

```json
{
  "id": "example",
  "title": "Sample",
  "books": [
    {"pdf":"input/book.pdf","first":3,"last":54,"samples":[1,3,4,53,54,55]}
  ],
  "inventory": [1,55,57],
  "figurePages": [1],
  "sections": {"1":"Gate","2":"Gate","16":"House"},
  "reference":"input/reference.mpd",
  "elements":"input/elements.csv.gz",
  "ldraw":"input/complete.zip",
  "credits":"Model author, source URL, terms, manual IDs and substitutions"
}
```

- `inventory` gives the book number, first and last inventory PDF pages. `samples` are PDF positions for the local visual reader. Include bag openings, covers, section changes and end pages.
- `figurePages` gives the player pages of unnumbered figure-only openings. Omit it when unknown. The model may stage those figures separately until the final page. `sections` gives titles keyed by player page at the start of each numbering sequence. Use distinct names for repeated sequences.
- If a boundary check identifies trailing non-build pages, set that book's `lastAssembly` within its scanned range. Page keys above refer to the untrimmed scan. The builder renumbers player pages and keeps the original PDF positions.
- Use optional `excludeTools` for detached, unnumbered implements such as a brick separator. The adapter rejects exclusions involving connected or numbered pieces. Use `matchingNotes` for context and structured `repairs` for verified equivalences.
- Keep input directories private. Only reuse an evidence folder from the same job. A saved local policy from an earlier attempt can be copied into `evidence/policy.py` to rerun the first pass in the sandbox. Never execute a generated program directly.

```sh
skill=skills/local-model-build
job=tmp/example
.venv/bin/python "$skill/scripts/sandbox.py" &&
.venv/bin/python "$skill/scripts/test_adapter.py" &&
.venv/bin/python "$skill/scripts/run.py" "$skill/scripts/adapter.py" "$job/job.json" "$job/run-01"
.venv/bin/python "$skill/scripts/metrics.py" "$job/run-01" --refresh
```

## First pass and repair

The controller prepares evidence automatically. To prepare separately run `.venv/bin/python "$skill/scripts/prepare.py" "$job/job.json" "$job/evidence"` once. Keep a job immutable. For changed sources, ranges or legacy evidence lacking `inventory.json`, prepare a fresh job. Never change the original scan to force a pass.

For placement repairs the controller reuses the newest passing sibling run whose placement fingerprint matches the plan, ordered geometry, contacts, elements, corrected scan and rules. To explicitly choose a seed, copy a prior `guide-N/assignment.json` (or pre-repair `work-N/assignment.json`) into the matching `evidence/assignment.json` before dispatch. Verify identical ordered source parts, transforms and untrimmed page/step keys first. The adapter checks the data and attempts deterministic repairs before asking the coder to regenerate. Without a seed, the local coder supplies figure and section rules. A saved sandbox policy can be reused in `evidence/policy.py`. Never run generated Python directly. Include the reported raw page numbers in `reviewPages`.

1. The reader deduplicates overprinted glyphs at the same coordinates, preserves numbering resets and reads full inventory spans including four-digit IDs. It compares original image vectors and rendered variants joined along shared edges. `fragmentThreshold` defaults to 28. High-distance matches keep the original candidate. Verify book boundaries and bag openings with local vision.
2. Resolve whole references keyed by book and PDF xref. The local model may choose from capacity-limited candidates backed by CAD and matching design or image evidence. The controller rejects invalid proposals and remaining excess. Check `ledger-N.json` for corrected references and remaining elements. Account for unnumbered figure retail pieces, excluded tools and any documented exceptions. Unclassified leftovers need review.
3. Use an optional `repairs` object in the job for verified mappings. The [10293 profile](profiles/10293.json) applies only to the matching source fingerprint including both manuals, CAD and page ranges. Never copy its mappings to another set without evidence. Job fields override whole profile fields.
   - `references` maps a book-xref key to a printed element ID string. `unnumbered` maps expected leftover IDs to counts.
   - `aliases` maps numeric design strings to integer CAD bases, preserving color. `substitutions` maps a design/color key to a CAD base and color pair. A wildcard color and "same" are available for verified assemblies. Document substitutions in credits. Require manual and CAD evidence beyond matching totals.
   - `pairs` lists parent filename, child filename and child color or "same". Pair the strongest unambiguous contact in either direction, never reuse a child. The parent consumes one slot, the child follows it in the same tick. Keep raw geometry counts for playback and report physical counts separately.
   - `starts` lists raw page, printed step, expected number of independent groups and verified reason. Use local vision to distinguish genuinely separate gifts or subassemblies from floating parts. Restrict exceptions to confirmed steps. Figure openings and one start per step 1 are handled separately.
4. The solver preserves transforms and repairs unsupported simultaneous groups using bounded optimization over identical filename/color instances in one numbering section. Check `starts.json`, `physical-counts.csv`, `differences.json` and `counts.json` after repair. Base design checks cannot certify individual prints. New overlap pairs, unverified starts, quantity or base/color mismatches block acceptance. Compare source instance pairs, since equal overlap totals can hide a new collision.
5. The private preview runs fit checks, npm tests, offline compilation, all-page Chrome playback and desktop/mobile finished captures. Local vision reviews selected pages including changes and previous flags. Cache only exact passing image/prompt/model matches within the run. Keep uncertain samples explicit. Escalate ambiguous evidence to focused local visual review. Preserve staged drafts if anything remains unresolved.

For 10293 the regression baseline is 202 player pages and 299 numbered steps. The 1,444 printed items include 1,421 numbered pieces, 22 retail figure parts and one excluded separator. The rendered 1,480 components include the 1,421 pieces, 15 linked children and 44 figure components. The source had 319 overlap pairs. Treat these numbers as fixture checks only.

## Accounting

The controller automatically writes start and terminal snapshots on pass or block, subtracting reused evidence calls. Refresh the run once after additional checks. For whole-job reporting use `metrics.py JOB_DIRECTORY --codex` and its `usage-summary.json` instead of summing overlapping reports. Use the latest available event cutoff. Only the active Codex thread is sampled. Cached input and reasoning are already included. LM Studio may omit image tokens. Capture account daily (1,440 minute) and weekly (10,080 minute) limits wherever present, including used, remaining, observation time and reset. Keep shorter rolling windows separate. Missing counters mean unavailable. A missing comparable observation or a reset means no percentage-point attribution.
