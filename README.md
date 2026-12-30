# Brickplay

Brickplay turns building instructions into an interactive 3D model. Play one brick at a time, rotate the model to see a hidden connection, or open the original diagram in the offline player. Your camera stays where you put it while playback continues.

![Brickplay showing the finished Land Rover Classic Defender 90 and playback controls](docs/screenshots/brickplay.png)

## Get started

With Node.js 22.12 or later and a WebGL 2 browser, run the following from the project folder.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The included Land Rover Classic Defender 90 (10317) opens in its finished Expedition configuration. Press **Play** to start on page 12.

For offline use, run `npm run offline` and open **`output/Brickplay.html`** in a browser. The file includes the player, installed models and diagrams. Rebuild it after changing the library. Bookmarks are stored per set in the browser. The dev server and offline file have separate bookmarks.

For a hosted build, run `npm run build -- --base https://example.com/` using your site's public URL in place of the example. Vite will include the full image URL in social previews. Configure your host to serve `/index.html` for `/set/*` so direct links and refreshes work. Vite's dev and preview servers already do this.

### Publish the portfolio player

[Open Brickplay](https://brickplay.miguelsolorio.com/). Run `npm run build:site` to produce `dist/site/` with the reviewed 3D models, including [Santa’s Visit](https://brickplay.miguelsolorio.com/set/10293/). The public player uses a static page per set, such as [Jeep Wrangler](https://brickplay.miguelsolorio.com/set/77984/). Append `?page=90` or `?view=finished` to link directly to a build page or finished model. Older `#/set/…` links still open in the player. Copy the updated address from the browser to share the set-specific preview. The Manual button opens the original instructions in a new tab. Scanned pages, page thumbnails and additional local imports stay private.

Each published set has a 1200 × 630 Open Graph and Twitter card in `public/social/`. Run `npm run social` with the local dev server running to refresh them from the 3D models. To refresh one card, run `npm run social -- 10293` with its set number. When publishing a new set, add its layout in `scripts/social.mjs` and its ID in `scripts/build-site.mjs`. The site build verifies every preview and deep link.

Cloudflare Pages publishes `dist/site/` from `main` to [Brickplay](https://brickplay.miguelsolorio.com/). Check or retry production deployments in Cloudflare Pages. GitHub Actions separately runs tests, builds the player and checks for private pages. `npm run deploy:site` now runs those checks only.

Never upload the full `dist/` or offline build.

### Send feedback

On [Brickplay](https://brickplay.miguelsolorio.com/), choose **Send feedback** in Playback settings or Help. Only pressing **Send feedback** in the dialog sends the message to the developer. The set number is optional and unchecked by default. Leave out personal information. Feedback is kept for 180 days.

The feedback form is limited to the production site. It sends no cookies or referrer and makes no automatic retries. A failed submission leaves the draft in the open dialog. Closing it clears the draft. Set `VITE_SIGNAL_FEEDBACK=off` during the site build to omit the integration. Run `node tests/feedback.mjs` after the default `npm run build:site` to exercise the form with intercepted requests.

### Link to a build

| Path | Opens |
| --- | --- |
| `/set/77984` | Jeep Wrangler at your saved position |
| `/set/77984/page/90` | Page 90 of the Jeep instructions |
| `/set/77984/finished` | The finished Jeep |
| `/set/77984/page/90/highlights` | Highlight comparison on page 90 |

The offline player uses the same paths after a `#`, as in `Brickplay.html#/set/77984/page/90`. Older links with query parameters still work.

## Follow the build

Use the long orange timeline to jump between pages and the shorter slider to scrub through the current page. Playback runs from **0.25× to 20×**. Settings can pause after each step or page. At 8× or faster, pause to inspect the parts tray.

![Page 291 in Brickplay with the highlighted roof accessory and its original instruction diagram side by side](docs/screenshots/manual.png)

Drag to orbit, right-drag or middle-drag to pan, and scroll to zoom. On touchscreens, pan with two fingers and pinch to zoom. Choose **Reset view** in the toolbar or press **R** to resume automatic framing without changing your place.

Brick sounds are off by default. Use the speaker in the toolbar or the **Sound** switch in playback settings to turn them on. Brickplay remembers your choice for each build.

| Action | Control |
| --- | --- |
| Play or pause | Space |
| Pause immediately | Esc |
| Return to the start and keep your view | Stop button |
| Move one brick backward or forward | ← or → |
| Move one page backward or forward | Shift + ← or → |
| Replay the current page | P |
| Browse pages | G |
| Toggle the original diagram | M |
| Focus on the current placement | C |
| Compare highlight styles | H |
| Switch between the finished model and your build | V |
| Toggle full screen | F |

**Finished model** returns to the opening view. **Back to build** restores your page, camera, progress and diagram. Select the model thumbnail or build name in the header to switch builds. When you have more than 10 builds, you can search the dropdown by name or set number.

### Inspect a connection

Click or tap a brick to lift out its section intact. Click the section again or choose **Separate** to see how it fits together. Open a smaller section the same way. The back arrow takes you up one level. Press **Esc** to return to the paused build with your original camera position.

Play or scrub **Build order** to reassemble the current section. With the scrubber focused, use the left and right arrows to step through placements. You can also adjust the separation from **Assembled** to **Exploded** or select a brick and choose **Isolate part**.

![Part inspection in Brickplay with the tire separated from the wheel rim](docs/screenshots/inspection.png)

Inspection follows the model’s recorded assemblies and placement order. Large sections may be split by build step. Where assembly information is missing, Brickplay estimates groups from the current step and nearby pieces. These groups and the animated paths can differ from the printed instructions.

### Find the current brick

Press **H** to compare eleven highlights on the same part. **Double outline** is the default. **Green glow** keeps the original brick color visible, while **Safety stripes** makes small parts easy to spot. Select **No highlight** to turn the effect off. Brickplay saves your choice and respects reduced motion for **Pulse rings**.

![Brickplay's eleven highlight styles and the unhighlighted part for comparison](docs/screenshots/highlights.png)

## Sticker artwork

The [Millennium Falcon](data/75192.md), [Mercedes W14](data/42171.md), [Jurassic Park Jeep](data/77984.md), [Death Star](data/75419.md) and Defender use local sticker textures. Each model's credits file lists the artwork sources. The Falcon and Mercedes booklet renders are optional and stay local. Without them the Manual button opens the LEGO instructions.

Each `parts.json` has a `stickers` table keyed by placement index in the compiled timeline. Each entry identifies the host part and its prints. A print specifies a pixel rectangle in `stickers.png` from the top left, a local center, right and down vectors, width and height, and projection depth in LDraw units. A second set of prints can be selected for Jeep #18. The player projects these onto the part surface in all views. The decorated packs include custom sticker surfaces. Rebuilding a raw mesh pack alone will discard these additions. Run `npm test` after changing a model or its placement order.

## Add a manual

For a full 3D build, use [Brickplay Frontier Build](skills/brickplay-frontier-build/SKILL.md) in this checkout. Invoke `$brickplay-frontier-build` in Codex or `/brickplay-frontier-build` in Claude Code or Antigravity. The current agent finds or reconstructs the model, reviews the steps, verifies offline playback and adds the set to the local catalog. Ask for a preview only to leave the catalog untouched.

> $brickplay-frontier-build Build this set from the attached manuals, check the model and add it to my catalog.

Run `python3 skills/brickplay-frontier-build/scripts/usage.py history` to compare builds. [Token accounting](skills/brickplay-frontier-build/usage.md) depends on the counters the host provides. For local model workers, use [Brickplay Local First](skills/brickplay-local-first/SKILL.md).

For a manual import without per-build usage tracking, Codex also supports the [Brickplay import skill](skills/brickplay-import/SKILL.md). To install it on another machine, copy `skills/brickplay-import` into `~/.codex/skills/`, open this project in Codex and attach the manual and any matching model.

> $brickplay-import Add this manual to my library and verify playback.

For command-line imports, set up the Python environment once.

```sh
uv venv .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

**PDF only.** This example adds a diagram guide with page playback, zoom and pan. Page positions count from one in the PDF. Omit the range to include all pages.

```sh
npm run import -- "/path/to/manual.pdf" --id model-one --title "Model One" \
  --first 5 --last 52 --diagrams
```

**3D playback.** To upgrade that entry, supply an MPD or LDR with ordered top-level `STEP` or `ROTSTEP` groups. For a new entry, omit `--replace`. The optional fit check requires a C++17 compiler.

```sh
npm run import -- "/path/to/manual.pdf" --id model-one --title "Model One" \
  --first 5 --last 52 --model "/path/to/ordered.mpd" --replace --check-fits
npm run offline
node skills/brickplay-import/scripts/verify.mjs model-one
```

Open `/set/model-one` on the dev server or choose **Model One** in the library. Imports stay local in `public/sets/` and update [the catalog](public/library.json). Review private manuals and model licenses before sharing a checkout or offline build.

- The importer can discover a matching MPD or LDR alongside the PDF or under `data/` using the set ID. For missing parts, pass `--ldraw "/path/to/complete.zip"` with an archive containing an `ldraw/` directory.
- The text scanner expects 26 pt step numbers and 8 pt quantities. Adjust `--step-size` and `--qty-size` to match the manual. The automatic check compares printed quantities with flattened model counts. Placement and order still need visual review.
- For scanned pages or repeat groups, review the sequence before supplying `--map mapping.json`. For example, `{"5":[1,2],"6":[3]}` assigns the first two nonempty model groups to page 5 and the third to page 6. The labels do not reorder the model. A map must cover every selected page and group. Use an empty array for a later inspection page. Manual maps bypass automatic quantity matching.
- Inspect `fit-review.json` for possible overlaps and parts without earlier neighbors. Pins, flexible parts and separate assemblies can raise false alarms. Branches, removals and special attachments may need custom authoring.

## Included build and accuracy

The Defender guide spans **295 pages**, **631 numbered steps** and **2,497 moves**, including alternative finishes. The main assembly starts on page 32 after the separate tools. Pages 240–241 introduce the choices. Expedition ends on page 291. The raised and smooth hood alternatives begin on pages 292 and 300. Each route stops at its own end. Find the parts inventory under **Help**.

Brickplay adapts [Florent Faramond’s LDraw model](https://forums.ldraw.org/t/icons-2023/5186/2) with placement corrections, reconstructed hoods and a flexible engine wire. A previously built assembly can move as a unit. Temporary supports, stickers and multipart components can affect the rendered count. Motion paths and some fittings are approximate. Check the original diagram for orientation, cords and stickers. The viewer does not simulate physical fit.

See [model and part credits](public/credits.txt) and the [LDraw license information](public/CAreadme.txt). This is an unofficial guide. The supplied diagrams are included for personal use.

## Development

The precomputed player assets are included. Run browser checks with Chrome installed and the dev server running, or set `APP_URL` to the offline file URL.

| Command | Result |
| --- | --- |
| `npm test` | Check every Defender page, move, assembly reference and finish |
| `npm run test:render` | Render all 295 build pages |
| `npm run test:controls` and `npm run test:speed` | Check scrubbing, camera persistence and 20× playback |
| `npm run test:finished`, `npm run test:inspect` and `npm run test:highlights` | Check the opening view, part inspection and highlighting |
| `npm run build` | Generate the static site in `dist/` |
| `npm run offline` then `npm run screenshots` | Build the offline library and refresh the four README screenshots |
| `npm run demo` | Record a silent 30-second H.264 demo in `output/Brickplay-30s.mp4` using the Python environment and local player |

For an importer test, run `.venv/bin/python tests/import.py` after building the site. Serve the test library with `npm run preview -- --outDir tmp/import-test --port 5196` and run `node tests/library.mjs` to check direct links and library switching.

### Reproduce the Defender review

Run `npm run review -- "/path/to/the/manual.pdf"` with the original 10317 PDF. The review rebuilds the timeline, checks the meshes, exercises the offline player and captures each event. It writes `output/Brickplay-Audit.html` and `output/Brickplay-Audit.json`. Keep the HTML report beside `Brickplay.html` for its page links to work.

The [page map](scripts/pages.json) and [callout mapping](data/10317-callouts.json) apply to this PDF edition. The report distinguishes original CAD placements, part changes, adapted placements and reconstructed geometry. Unordered groups can have multiple valid sequences.

To regenerate individual assets, run `.venv/bin/python scripts/sequence.py` followed by `.venv/bin/python scripts/mesh.py`. Use `.venv/bin/python scripts/pages.py "/path/to/the/manual.pdf"` to regenerate diagrams. The source MPD and LDraw subset live in `data/`.
