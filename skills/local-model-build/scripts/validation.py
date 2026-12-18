"""Trusted geometry, guide and playback checks. No model-generated code runs here."""

import csv
import hashlib
import re
import shutil
import subprocess
import sys
from collections import Counter, defaultdict

from assignment import load_assignment
from inference import worker
from PIL import Image
from placement import pair_parts, rebalance, repair
from prepare import GUIDED, PROJECT, read, save
from reconcile import base, translate


def guide(folder, root, attempt):
    plan = read(folder / "plan.json")
    parts = read(folder / "parts.json")
    assignment = load_assignment(folder, root, attempt)
    scan = read(root / f"scan-{attempt}.json")
    ids = read(folder / "elements.json")
    groups = defaultdict(list)
    excluded = set(plan.get("excludeTools", []))
    neighbors = defaultdict(set)
    edges = read(folder / "contacts.json")
    labels = [p["part"] for p in parts]
    rules = read(root / f"rules-{attempt}.json")
    pairs = pair_parts(labels, edges, rules)
    children = set(pairs.values())
    original = assignment.copy()
    for i, (p, n) in enumerate(original):
        if (
            not n
            and labels[i][0] not in excluded
            and "figurePages" in plan
            and p not in plan["figurePages"]
        ):
            raise ValueError(f"Extra unnumbered instance {i} outside figure openings")
    rebalance(assignment, labels, pairs, read(root / f"work-{attempt}/slots.json"))
    starts = repair(assignment, labels, edges, pairs, excluded, rules)
    for i, j, _ in edges:
        neighbors[i].add(j)
        neighbors[j].add(i)
    for i, (page, n) in enumerate(assignment):
        if parts[i]["part"][0] in excluded:
            if neighbors[i] or n:
                raise ValueError("Cannot exclude a connected or numbered part")
            continue
        groups[page, n].append(i)
    built = set()
    physical = []
    lookup = {}
    changed = {item[0] for item in read(root / f"ledger-{attempt}.json")["changes"]}
    changed.update(plan.get("reviewPages", []))
    for before, after in zip(original, assignment):
        if before != after:
            changed.update([before[0], after[0]])
    review_pages = set()
    work = root / f"guide-{attempt}"
    work.mkdir()
    shutil.copyfile(root / f"placement-key-{attempt}.txt", work / "placement-key.txt")
    save(work / "assignment.json", assignment)
    save(work / "starts.json", starts)
    for name in ("pages", "thumb"):
        (work / name).mkdir()
    for volume in plan["books"]:
        if "lastAssembly" in volume:
            if not volume["first"] <= volume["lastAssembly"] <= volume["last"]:
                raise ValueError("Invalid assembly boundary")
            volume["last"] = volume["lastAssembly"]
    save(work / "plan.json", plan)
    bag = None
    rows = []
    counts = Counter()
    review = []
    section = None
    for r in scan:
        page, book = r["page"], r["sourceBook"]
        if r["sourcePage"] > plan["books"][book - 1]["last"]:
            if r["heads"] or groups[page, 0]:
                raise ValueError("Cannot trim a page containing placements")
            continue
        for name in ("pages", "thumb"):
            (work / name / f"{len(rows) + 1}.webp").symlink_to(
                folder / "guide" / name / f"{page}.webp"
            )
        if r["bag"]:
            bag = r["bag"]
        if (
            not section
            or any(h["n"] == 1 for h in r["heads"])
            or (rows and rows[-1]["sourceBook"] != book)
        ):
            section = plan.get("sections", {}).get(
                str(page), f"Book {book} · Page {r['sourcePage']}"
            )
        row = dict(
            page=len(rows) + 1,
            sourceBook=book,
            sourcePage=r["sourcePage"],
            bag=bag,
            title=section,
            section=section,
            events=[],
        )
        display = 0
        if page in changed or page in plan.get("figurePages", []):
            review_pages.add(row["page"])
        for h in r["heads"] or [dict(n=0, items=[])]:
            n = h["n"]
            # Prefer an already connected brick within each printed step.
            pending = [i for i in groups[page, n] if i not in children]
            linked = []
            selected = []
            while pending:
                i = max(
                    pending,
                    key=lambda k: (
                        len(neighbors[k] & built),
                        len(neighbors[k] & set(pending)),
                    ),
                )
                pending.remove(i)
                selected.append(i)
                built.add(i)
                if i in pairs:
                    linked.append(len(selected))
                    selected.append(pairs[i])
                    built.add(pairs[i])
            pieces = [parts[i]["part"] for i in selected]
            event = dict(n=n, parts=pieces)
            for offset, i in enumerate(selected):
                lookup[f"{row['page']}/{n}/{offset}"] = i
            count = len(selected) - len(linked)
            display += count
            if linked:
                event.update(linked=linked, physicalPieces=count)
                review_pages.add(row["page"])
            if not pieces:
                event["action"] = "Inspect assembly" if not n else "Check placement"
            if not n and pieces:
                event["batch"] = True
                if page < len(scan):
                    event["placeOn"] = len(scan)
            if n:
                expected = Counter()
                for q in h["items"]:
                    best = (q.get("matches") or [["?", 999]])[0]
                    key, c = ids.get(best[0], ["?", -1])
                    expected[translate(base(key), c, rules)] += q["q"]
                    if translate(base(key), c, rules) != (base(key), c):
                        review_pages.add(row["page"])
                actual = Counter(
                    (base(labels[i][0]), labels[i][1])
                    for i in selected
                    if i not in children
                )
                physical.append(
                    [
                        book,
                        r["sourcePage"],
                        row["page"],
                        n,
                        expected.total(),
                        count,
                        len(selected),
                        len(linked),
                    ]
                )
                common = (expected & actual).total()
                event["expected"] = expected.total()
                counts.update(
                    callouts=expected.total(),
                    base_color_matches=common,
                    quantity_differences=int(count != expected.total()),
                    linked=len(linked),
                )
                if expected != actual:
                    review.append(
                        dict(
                            page=len(rows) + 1,
                            n=n,
                            expected=str(expected - actual),
                            actual=str(actual - expected),
                        )
                    )
            row["events"].append(event)
        if any(e.get("linked") for e in row["events"]):
            row["physicalPieces"] = display
        rows.append(row)
    for row in rows:
        for event in row["events"]:
            if "placeOn" in event:
                event["placeOn"] = len(rows)
    if len(built) != sum(label[0] not in excluded for label in labels) or len(
        lookup
    ) != len(built):
        raise ValueError("Source instance coverage differs")
    with (work / "physical-counts.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(
            ["book", "pdf", "page", "step", "printed", "placed", "components", "linked"]
        )
        writer.writerows(physical)
    save(work / "instances.json", lookup)
    save(work / "review-pages.json", sorted(review_pages))
    save(work / "guide.json", rows)
    save(work / "differences.json", review)
    counts.update(
        corrected_callouts=len(read(root / f"ledger-{attempt}.json")["changes"]),
        moved_instances=sum(
            before != after for before, after in zip(original, assignment)
        ),
        independent_starts=len(starts),
        pages=len(rows),
        bags=bag or 0,
        components=len(built),
        numbered=sum(bool(e["n"]) for r in rows for e in r["events"]),
    )
    save(work / "counts.json", counts)
    if review:
        raise ValueError(
            f"{len(review)} step discrepancies. First differences {review[:4]}"
        )
    return work


def run(args, cwd):
    print(*args, flush=True)
    result = subprocess.run(
        args,
        cwd=cwd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=1800,
    )
    print(result.stdout, flush=True)
    if result.returncode:
        raise ValueError(result.stdout[-1100:])


def test(folder, root, attempt):
    work = guide(folder, root, attempt)
    plan = read(work / "plan.json")
    key = plan["id"]
    stage = root / "preview"
    if not stage.exists():
        stage.mkdir()
        for name in ("scripts", "src", "tests", "public", "data"):
            run(["cp", "-cR", PROJECT / name, stage / name], PROJECT)
        for name in ("index.html", "package.json", "vite.config.js"):
            shutil.copyfile(PROJECT / name, stage / name)
        (stage / "node_modules").symlink_to(PROJECT / "node_modules")
        if (stage / "public/sets" / key).exists() or any(
            r["id"] == key for r in read(stage / "public/library.json")
        ):
            raise RuntimeError("Installation already exists. Use a separate checkout.")
    run(
        [
            sys.executable,
            GUIDED,
            "build",
            work,
            "--ldraw",
            plan["ldraw"],
            "--credits",
            folder / "credits.txt",
            "--public",
            stage / "public",
            "--check-fits",
            "--replace",
        ],
        stage,
    )
    dest = stage / "public/sets" / key
    fit = read(dest / "fit-review.json")
    counts = read(work / "counts.json")
    counts.update(
        overlap_signals=len(fit["clashes"]), no_prior_contact=len(fit["free"])
    )
    lookup = read(work / "instances.json")

    def identity(p):
        return lookup["/".join(map(str, p[:3]))]

    before = {
        tuple(sorted([a[2], b[2]])) for *_, a, b in read(folder / "overlaps.json")
    }
    after = {tuple(sorted([identity(a), identity(b)])) for *_, a, b in fit["clashes"]}
    counts.update(new_overlap_pairs=len(after - before))
    save(work / "counts.json", counts)
    if after - before:
        raise ValueError(f"New overlaps {sorted(after - before)[:6]}")
    run(["npm", "test"], stage)
    run(["npm", "run", "offline"], stage)
    run(["node", GUIDED.with_name("verify.mjs"), key, work / "captures"], stage)
    run(
        ["node", PROJECT / "skills/local-model-build/scripts/finished.mjs", key, work],
        stage,
    )
    (work / "tested").write_text(
        "guide, fit screen, npm test, offline build, full playback verification"
    )


def inspect(folder, root, model, attempt):
    work = root / f"guide-{attempt}"
    rows = read(work / "guide.json")
    counts = read(work / "counts.json")
    pages = {1, len(rows), max(1, len(rows) // 2), *read(work / "review-pages.json")}
    previous = root / f"guide-{attempt - 1}"
    if (previous / "guide.json").is_file():
        for r, old in zip(rows, read(previous / "guide.json")):
            if r != old:
                pages.add(r["page"])
    if (previous / "visual.json").is_file():
        pages.update(
            p
            for p, s in read(previous / "visual.json")
            if isinstance(p, int) and not s.upper().startswith("PASS")
        )
    for i, r in enumerate(rows):
        if i and r["bag"] != rows[i - 1]["bag"]:
            pages.update([i, i + 1])
        if any(e["n"] == 1 for e in r["events"]):
            pages.add(i + 1)
    reports = []
    cache = root / "visual-cache"
    cache.mkdir(exist_ok=True)
    with worker(root, model, True) as request:

        def ask(name, prompt, images, cap):
            key = hashlib.sha256(
                repr((model, prompt, cap)).encode() + images[0].read_bytes()
            ).hexdigest()
            path = cache / key
            if path.is_file():
                return path.read_text()
            answer = request(name, prompt, images, cap)
            if answer.upper().startswith("PASS"):
                path.write_text(answer)
            return answer

        for p in sorted(pages):
            img = work / f"{p}.jpg"
            Image.open(work / f"captures/{p}.png").convert("RGB").save(img, quality=91)
            r = rows[p - 1]
            answer = ask(
                f"inspect-{attempt}-{p}",
                f"Brickplay player page {p}, book {r['sourceBook']} PDF {r['sourcePage']}. Compare visible 3D with inset diagram. The 3D camera can differ, attached earlier sections may remain, figures may be staged separately, stickers may be missing. Look for blank render, grossly misplaced or disconnected groups, wrong figure, obvious accessory faults. Do not infer hidden faces. Respond PASS, UNCERTAIN, or FAIL then one short specific reason. FAIL only on clear visible defect.",
                [img],
                130,
            )
            reports.append([p, answer])
            save(work / "visual.json", reports)
        for width in (1440, 390):
            img = work / f"finished-{width}.jpg"
            answer = ask(
                f"finished-{attempt}-{width}",
                f"Check the complete model and player layout at {width}px. Report obvious clipped controls, major cropping, grossly disconnected groups or accessory faults. Do not infer occluded parts. Start with PASS, UNCERTAIN or FAIL and give one short reason.",
                [img],
                145,
            )
            reports.append([f"finished-{width}", answer])
            save(work / "visual.json", reports)
    fails = [(p, s) for p, s in reports if s.upper().startswith("FAIL")]
    uncertain = sum(not s.upper().startswith(("PASS", "FAIL")) for _, s in reports)
    summary = f"{counts}. {len(reports)} visual samples, {len(fails)} flagged, {uncertain} uncertain. Review differences.json, visual.json and fit-review.json. {root}/preview"
    (root / "summary.txt").write_text(summary)
    if fails:
        raise ValueError("Visual flags " + str(fails)[:1100])


def validate(phase, folder, root, model, attempt):
    if phase == "diagnose":
        with worker(root, model) as ask:
            file = root / f"work-{attempt - 1}/worker.py"
            if file.is_symlink():
                raise RuntimeError("Invalid worker checkpoint")
            code = (
                file.read_text()
                if file.is_file()
                else "Pre-solver inventory or linking failure"
            )
            answer = ask(
                f"diagnose-{attempt}",
                "Diagnose the solver or review failure and recommend specific corrections. Preserve all part instances.\n"
                + (root / "detail.txt").read_text()[:1400]
                + "\n"
                + code[:16000],
                cap=1400,
            )
            (root / "diagnosis.txt").write_text(answer)
        return 0
    try:
        if phase == "test":
            test(folder, root, attempt)
        elif phase == "inspect":
            inspect(folder, root, model, attempt)
        else:
            raise RuntimeError(phase)
    except ValueError as error:
        message = str(error).strip()
        print(message)
        (root / "detail.txt").write_text(message)
        signature = re.sub(r"work-\d+|guide-\d+", "stage", message)
        (root / "issue.txt").write_text(signature[-230:] or "Validation failure")
        return 10
    return 0
