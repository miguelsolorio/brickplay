# Reconstruct a guided Brickplay build

Use one timeline for the requested set. Inspect the manuals before choosing sources. Classify **each assembly** by what is actually reliable. Keep a short record of page range, source, verified anchors, unresolved placements and review results. A good chassis can coexist with an incorrect roof or an entirely missing accessory.

| Available evidence | How to proceed | Review focus |
| --- | --- | --- |
| Correct geometry and printed order | Retain the verified groups. Use the standard importer for a simple linear manual, or map groups to the guided pages below. | Check order, variants, callouts and boundaries. |
| Finished model, incorrect order or partial CAD | Use the Death Star method. Recover placements, match them to illustrated steps, and separately build absent or incorrect sections. | Check reference alignment and sequence, then apply the scratch reviews to rebuilt sections. |
| Only diagrams or an unusable model | Use the Jeep method. Construct from known connectors outward and verify each assembly before combining it. | Run all scratch passes below, including independent visual review and retesting. |

Examples in the project are `data/75419.md`, `data/77984.md`, their MPDs, `public/sets/<id>/build.json`, `tests/death-star*.mjs`, `tests/jeep*.mjs` and `scripts/jeep_fit.py`. The last script is specific to the Jeep. Use these as examples of evidence and tests. Never substitute their coordinates, bag ranges or edition logic for the new set.

## Prepare the books

Use the scratch directory and skill path from SKILL.md. Create `$work/plan.json` with the actual ordered volumes and inclusive PDF positions. Paths are absolute or relative to the plan. Each book can override `stepSize`, `qtySize` and the initial `section`. Keep inventories available outside the player range.

```json
{
  "id": "sample",
  "title": "Sample",
  "books": [
    {"pdf": "book-1.pdf", "first": 9, "last": 87},
    {"pdf": "book-2.pdf", "first": 3, "last": 92, "stepSize": 24, "qtySize": 8}
  ]
}
```

```sh
guide="$work/guide"
.venv/bin/python "$skill/scripts/guided.py" prepare "$work/plan.json" "$guide"
```

Use a new destination for preparation. It renders original pages and thumbnails, writes `scan.json` with heading positions and nearby part images, and creates an editable `guide.json`. Subsequent builds reuse those files. No PDF upload is needed.

1. Check the first and last diagrams in each book, every bag transition, and each reset in printed numbering. Keep source book and PDF positions intact. Set page titles, carry forward verified bag numbers or use `null` for unbagged pages. The current guided player expects consecutive bags and main steps starting at 1 within each section. Give separate sequences separate section names. For irregular or partial numbering, adapt the jump control and validator to the printed labels before publishing.
2. Compare the detected events with each page. Split merged headings, restore unnumbered builds and correct reading order where panels run across columns. Use `n: 0` for unnumbered events, `action: "Detail"` for inset numbering and normalized `panel: [left,top,width,height]` for diagram regions. Keep bag openings, attachment steps and final inspections. Add meaningful titles.
3. Match parts-box images to the inventory by element ID, image digest and color. When images are rescaled, compare crops and proportions and inspect ambiguous matches. A PDF image reference is local to its book. Map element IDs to design, LDraw filename and LDraw color explicitly. Check mirrored parts, decorated variants, composite assemblies, spares and alternates.
4. Set `expected` on each event to the reviewed callout total. Apply repeat multipliers at the right scope, once. Keep raw evidence where a physical part expands into several components. Leave unknown quantities unset. Never adjust an estimate just to match the rendered count.

## Recover existing placements

Check the exact set number, edition, author and source terms. Prefer an authorized local file or downloadable LDraw model. When only a completed public reference is available, use accessible measurements and inventory, retain attribution, and document what was inferred. A single visual mesh can help with proportions but cannot provide individual brick placements.

For an already ordered MPD or LDR, leave `model: true` on each event consuming a nonempty top-level group and use `--model` at build time. For a partial or unordered file, flatten it to a **working copy** first.

```sh
.venv/bin/python "$skill/scripts/guided.py" extract "$reference" "$work/placements.json"
```

The output is an array of groups, each containing Brickplay part arrays. The helper resolves nested transforms and inherited colors. Retain source group and part indices while assigning each physical instance once. Copy selected placements into `event.parts`, mix them with authored placements, and build **without** the original `--model`. If the reference embeds custom DAT definitions, preserve the needed definitions in the final ordered MPD. Extraction retains the part names and transforms only.

For measurements from another editor, calibrate its axes, units, rotation convention and per-design origin against asymmetric pieces. In the Death Star reference, millimetres mapped to LDraw as `2.5 * [x, -y, -z]` with rotations conjugated by `diag(1,-1,-1)`. Confirm independently for any new source. Infer local pivot offsets from known studs, holes and mounting planes. Check several copies and their reverse sides before applying a correction to a whole design.

Match distinct anchors first. For repeated part and color pairs, restrict candidates by bag, room or side and the position of already placed neighbors. A minimum-cost assignment within each part/color group can use distance to the assembly, contact with earlier supports and proximity to locked anchors. Recompute after corrections. Keep uncertain and missing parts visible in the review list. A neighboring assembly can contain identical pieces. Check printed order visually before moving any.

## Author missing geometry

Work from the first stable base or axle in each subassembly. Use a small set-specific generator in scratch for repeated sections and named transforms. For large sets keep a reproducible source or reviewed placement data alongside the final MPD.

- In LDraw units, stud pitch is 20, plate height 8 and brick height 24. Positive Y points down. Measure stud offsets against known spans in several views. A rotated diagram often changes the camera only.
- Use `[filename,color,r00,r01,r02,x,r10,r11,r12,y,r20,r21,r22,z]` for each part. A red brick at the origin is `["3001.dat",4,1,0,0,0,0,1,0,0,0,0,1,0]`. The same brick stacked above it has Y = −24. Validate rigid rotations, colors and actual library origins. The helper converts this layout to MPD type 1 lines.
- Compose child transforms in local coordinates. For a shared mount, solve `t = target - R @ local_mount`. Rotate about hinge pins and align both ends of links. Test axle insertion, wheel clearance, hinge axes, gaps and left/right counterparts. Use handed parts where applicable. Lock verified mounts before adjusting neighbors.
- For repeated assemblies, build one, check it, then transform copies and recheck the mating surfaces. Place each brick in final assembly coordinates. Preserve the intermediate build order using the event controls below.
- Model curved hoses, strings and fabric from endpoints, attachment points and clearances. Use supplied artwork for prints when available and check outward orientation. Embed custom geometry as named DAT subfiles in the ordered MPD. Keep it separate from the structural contact test when it could falsely connect loose pieces.
- For a mixed build, transform the reconstructed section into the reference frame using shared connectors. Remove placeholders and duplicate copies only after identifying the matching physical instances. Verify the joint from both sides and recheck earlier steps affected by the change.

## Encode playback and build

Replace the scaffold's event flags deliberately. Each nonempty group represents one ordered event, with loose parts animated individually. Keep one or more events per page. The first player page must contain a placement.

| Situation | Guide fields |
| --- | --- |
| Newly authored or rearranged parts | Supply `parts` in build order. Omit `model`. |
| Existing ordered group | Use `model: true` with `--model`. Supplied `parts` are cross-checked if present. |
| Attach a completed subassembly | On the attachment event use `{"n":18,"join":12}` to attach the group starting at printed step 12. Check nested joins and repeated numbers against the compiled timeline. |
| Build a loose figure and place it later | Set `placeOn` to the destination player page on the earlier event. At the destination use `placeFrom` with the earlier player page or array of pages and a clear action. |
| Diagram inspection | Use a short `action` and `manual: true` for manual access. Remove `model` on events without new parts. Investigate every positive callout with no assigned component. |
| Large or obscured assembly | On the page, set `viewDirection` in viewer coordinates, `context` in LDraw units around the active area or `detailFrom` to the first visible player page. Check that earlier supports and attachment points remain visible. |

For a reproducible mixed example, run `.venv/bin/python tests/guided-import.py` from a checkout containing the test. It imports a nested base, adds a brick, detects a deliberate overlap, repairs it and replays the resulting MPD.

The guided helper handles one continuous route. For mutually exclusive finishes, part removals or branching instructions, keep shared steps once and author route-specific events and tests using the Jeep as a reference. Never stack every finish on one model. Verify the finished preview and each valid route separately.

Write `$work/credits.txt` with model provenance, any external artwork, permissions or licenses and modifications. The helper adds loaded LDraw part metadata. Use the complete LDraw ZIP when necessary. Set up the build command once for repeated trials.

```sh
build_guide() {
  .venv/bin/python "$skill/scripts/guided.py" build "$guide" --credits "$work/credits.txt" "$@"
}
build_guide --check-fits
```

Add `--model "$model"` for the ordered-file route and `--ldraw "$archive"` as applicable to each call. With authored placements the helper generates `$guide/ordered.mpd` on each build. Keep manual changes in the source. For custom geometry, generate an MPD including the definitions and pass it with `--model`. The helper generates a page map, uses the project's model compiler, restores non-placement events, and runs `check-guide.mjs` with the real timeline before publishing. The default output is `$guide/stage/sets/<id>`. Use `--replace` on subsequent trials of the same staged set.

## Review and revise

For all sources, inspect the emitted `review.csv` in the guide directory, `fit-review.json` in the staged set and the rendered sequence. Save a baseline before overwriting reports. Check free parts against subassembly starts. Use adjacency to find final contact groups, allowing intentional stand-alone models. Investigate high overlap scores and deep intersections first. Stud engagement and open meshes can trigger false positives. Determine correct geometry from the manual and connectors. Inspect side, rear and underside views, including small-screen framing.

To review a trial without changing the live library, use a running Brickplay development server. Set `APP_URL` to its root if it differs from `http://127.0.0.1:5173/`. Pass the plan's ID as `$id`. The optional final argument captures every page alongside its original illustration. Use a fresh capture directory per revision or omit it for a quick check. This browser test intercepts the catalog and set files in one browser tab. Run the separate offline test after installation.

```sh
node "$skill/scripts/verify.mjs" --stage "$guide/stage" "$id" "$work/review-1"
```

**Scratch and repaired geometry need additional rounds.** Repeat these checks per rebuilt region even when the rest came from CAD. Record the specific diagrams inspected, corrections made, and remaining concerns after each round. A first render is a draft.

1. **Assembly pass.** Compare each authored step to the printed additions, first in isolation and then on its supports. Check part identity, quantity, color, orientation and placement. Record issues by book, page, step and instance. Correct the source and rerender the affected sequence before joining it.
2. **Integration pass.** Rebuild and run fit checks again. Check contact groups, mounting points, collisions, symmetry and movement at joins. Test the frame before, during and after each attachment. Compare the revised evidence with the baseline. Correct confirmed issues and add regression checks for critical connections.
3. **Independent review.** When available and authorized, use a review agent for a fresh comparison of rebuilt sections with the original manuals and renders. Request specific evidence for floating, doubled, overlapping, reversed, prematurely shown or obscured pieces. For extensive scratch work, review major assemblies during construction and the integrated result afterward. If delegation is unavailable, perform a separate comparison pass and disclose the limitation.
4. **Regression pass.** Resolve supported findings in the source. Rebuild, inspect changed and neighboring steps, and repeat the review of affected areas until no further supported fixes remain. Track unresolved uncertainties and false positives explicitly. A smaller mismatch count or a passing browser test alone is insufficient.

Install by repeating the reviewed build command with `--public public`. Add `--replace` only for an intended update to an existing live ID. Preserve the ordered MPD, reviewed mapping or reproducible generator, credits, source ranges, discrepancy report and tests. Keep scratch PDFs and temporary downloads out of the repository. Do not overwrite a custom guide with a plain PDF import.

Run the verification steps in SKILL.md. Include browser checks at book boundaries, bag filters, section step resets, manual access, mobile framing, the completed preview and return to build. Compare flagged steps and the final silhouette with the source. Report which assemblies relied on existing placements, which were authored, which checks ran and what remains approximate.
