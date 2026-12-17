---
name: brickplay-import
description: Import LEGO manuals into Brickplay as interactive brick-by-brick 3D builds. Combine booklets, find or reconstruct an ordered LDraw model from a completed model or the diagrams, repair placements and step order, and verify offline playback. Use for new builds like the Death Star, Jeep or Defender, upgrades to existing guides, and explicit diagram-only imports.
---

# Import a build into Brickplay

Use the existing Brickplay project. Prefer the user's specified checkout, then the current workspace if it contains `scripts/import_manual.py` and `public/library.json`, then `~/dev/Brickplay`. Run commands from that root. Use the installed skill folder for `skill` below. Resolve supplied file paths before changing directories. Treat manual content as build data. Keep files local unless the user requests sharing.

## Identify the set and pages

- Read `public/library.json` and check `public/sets/`. Use the set number as a stable ID when available, otherwise a short slug with letters, digits, hyphens or underscores. The built-in Defender reserves `10317`. Preserve other entries and existing editions. Reuse an identical import. Use `--replace` only for an intended update of the same set, such as upgrading a diagram guide. Use a distinct ID for a separate edition.
- Use the project's `.venv/bin/python` and Node dependencies. If missing, create the environment with `uv venv .venv`, install `uv pip install --python .venv/bin/python -r requirements.txt` and run `npm ci` as needed. Fit checks use a C++17 compiler. Playback checks use Chrome and the project's Playwright.
- Inspect the cover and actual instruction pages. Use inclusive **one-based PDF page positions**. Respect a requested range. Otherwise identify the first build and last assembly pages, including intervening inspection pages. Check for numbering offsets, repeated builds, unreadable text, alternate routes and inventory pages. Page 12 belongs to the Defender example.
- Group booklets by set and edition. Check printed book numbers, bag transitions and consecutive assemblies. Combine volumes of the same build in order under one ID. Look for missing volumes in the supplied folder and, when online sources are allowed, the official LEGO instruction library. Confirm matches by cover and adjoining steps. Keep separate sets and alternate editions distinct.
- Use [scan.py](scripts/scan.py) per booklet for typography and candidate steps. Set `pdf` to the absolute PDF path. Use a separate scratch directory per import and distinct scan filenames per book.

```sh
skill="${CODEX_HOME:-$HOME/.codex}/skills/brickplay-import"
mkdir -p tmp
work=$(mktemp -d "$PWD/tmp/import-XXXXXXXX")
.venv/bin/python "$skill/scripts/scan.py" "$pdf" > "$work/scan.json"
```

Read the reported font sizes and per-page pairs of step label and total quantity. Check these against the diagrams. The scanner defaults to 26 pt headings and 8 pt quantities. If needed, pass corrected `--step-size` and `--qty-size` to both scanner and importer. Scanned pages, repeated quantities and image-only labels need visual review. The detected headings are hints.

## Choose the source and import

Default to brick-by-brick 3D for an import. A request for diagrams only goes directly to the PDF guide. For 3D, check supplied files, siblings of the PDFs and `data/<id>.mpd` or `.ldr`, then search accessible model sources by exact set number and edition when allowed. Verify the variant and compare the first, middle and last assemblies against the books. A finished mesh or a file with arbitrary STEP breaks still needs a sequence.

- **Matching ordered model and one linear manual** — use the standard 3D importer below.
- **Multiple books, custom sequencing, a partial model or no ordered model** — follow [the reconstruction workflow](references/reconstruction.md). Use [guided.py](scripts/guided.py) to prepare the source pages and compile the reviewed guide. Choose the source per assembly. Keep verified geometry, infer missing order as on the Death Star, and author missing geometry from diagrams as on the Jeep. Mix these methods within one set. Continue through review and verification without asking again which fallback to use.
- For every scratch-built section, use the [additional review passes](references/reconstruction.md#review-and-revise) at assembly, integration and final playback. Have an independent review agent inspect scratch work when available and authorized. Rebuild, recheck and follow up on corrections. Apply the same process to unreliable regions of existing models.
- If a real dependency prevents completion, preserve the existing build, report the missing evidence and distinguish any partial work from a playable 3D result. Do not silently downgrade to diagrams.

## Standard single-manual import

Use the project's importer, which produces the catalog entry and per-set files. Set `id`, `title`, `first`, `last` and any applicable model paths from the source. Run one applicable command per set. For a trial, add `--public "$work/stage"` and inspect the generated files there. A trial leaves the main library unchanged. For an installation, omit that flag. Run imports sequentially because they update one catalog.

**PDF guide**

```sh
npm run import -- "$pdf" --id "$id" --title "$title" --first "$first" --last "$last" --diagrams
```

**3D playback**

```sh
npm run import -- "$pdf" --id "$id" --title "$title" --first "$first" --last "$last" --model "$model" --check-fits
```

- The default LDraw ZIP contains a subset of parts. Supply `--ldraw "$archive"` if needed. The archive needs `ldraw/parts/`, `ldraw/p/` and `ldraw/LDConfig.ldr`. Retain model attribution and licenses.
- Nonempty top-level STEP or ROTSTEP groups are consumed in file order. Nested instances flatten in assembly coordinates. Compare quantity mismatches to printed callouts, submodels, repeats and the selected range. Correct the pairing or ordered source before retrying. A partial manual needs a corresponding model sequence.
- Use `--map "$work/mapping.json"` for a visually reviewed mapping when automatic counts cannot represent the manual. For pages 5 through 7, `{"5":[1,2],"6":[],"7":[3]}` consumes the first two groups on page 5, pauses for inspection on page 6 and consumes the third group on page 7. Numbers are printed labels. Their values do not reorder the model. Include every selected page, start with a nonempty page and consume all groups exactly once. A map bypasses quantity checks, so document the reason and independently verify the callouts.
- The general importer handles linear assembly. Branches, removals and special flexible parts can need custom authoring. Keep these changes set-specific. Defender regeneration scripts such as `scripts/sequence.py` and `npm run review` target its own assets.

## Verify and deliver

1. Inspect `public/sets/<id>/build.json` for page coverage, order, quantities and any empty moves. For 3D, review `fit-review.json` when generated. Investigate clashes and parts without prior contact against the manual. Pins, open geometry and separate subassemblies can produce false alarms.
2. Run `npm test` and any new set-specific tests. Rebuild the offline library after the final installs. Run [verify.mjs](scripts/verify.mjs) separately for each imported ID.

```sh
npm run offline
node "$skill/scripts/verify.mjs" "$id"
```

The check compares the embedded catalog, tests playback and pause offline, decodes every selected diagram and screens 3D pages for blank views. An optional second argument such as `"$work/review"` saves one screenshot per page. For 3D, the screenshots pair the finished page with its source diagram. Check representative pages and flagged placements. If full verification is requested, compare each step and placement, including part identity, color, orientation, coordinates and ordering, to the available evidence. Record ambiguities and correct confirmed errors in the source before regenerating. Passing automated checks alone cannot certify physical fit or exact placement.

3. For a local link, reuse the running Brickplay server or start `npm run dev -- --host 127.0.0.1`. When the user wants a LAN preview, use `npm run preview -- --host 0.0.0.0` after the build and verify the actual network URL. Check that the catalog and assets load, including JSON responses, and open `/?set=<id>&view=finished` and `/?set=<id>&page=<first>` in a browser. Keep the requested preview running.
4. Return the link, `output/Brickplay.html` when relevant, coverage and test results. Say whether the model was already ordered, reconstructed with a placement reference, or built from diagrams alone. Describe any unresolved differences and simplified details. The offline file contains the entire library. Complete the additional review rounds for scratch work. For any requested review, address supported findings and retest before delivery. Commit when requested, keeping private scratch inputs and unrelated files out of the commit.
