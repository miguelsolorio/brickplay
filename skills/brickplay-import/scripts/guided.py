"""Prepare booklet pages, then compile a reviewed Brickplay guide with LDraw."""

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

if not Path("scripts/import_manual.py").is_file():
    raise SystemExit("Run from the Brickplay project root with .venv/bin/python.")
sys.path.insert(0, str(Path("scripts").resolve()))
from import_manual import compile_model
from manual import fitz, scan


def read(path):
    return json.loads(path.read_text())


def write(path, data):
    path.write_text(json.dumps(data, indent=1, allow_nan=False) + "\n")


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def identify(plan):
    key = plan["id"]
    check(
        re.fullmatch(r"[A-Za-z0-9_-]+", key) and key != "10317",
        "Invalid or reserved ID",
    )
    check(plan["title"].strip() and plan["books"], "Missing title or books")
    return key


def prepare(args):
    plan = read(args.plan)
    identify(plan)
    work = args.work
    work.mkdir(parents=True, exist_ok=False)
    for folder in ("pages", "thumb"):
        (work / folder).mkdir()
    guide, scans = [], []
    bag = None
    for number, book in enumerate(plan["books"], 1):
        with fitz.open(args.plan.parent / book["pdf"]) as pdf:
            first, last = book["first"], book["last"]
            check(1 <= first <= last <= len(pdf), f"Bad range for book {number}")
            for row in scan(
                pdf, first, last, book.get("stepSize", 26), book.get("qtySize", 8)
            ):
                page = len(guide) + 1
                source = {"page": page, "sourceBook": number, "sourcePage": row["page"]}
                scans.append({**row, **source})
                bag = row["bag"] or bag
                events = []
                for head in row["heads"]:
                    qty = sum(item["q"] for item in head["items"])
                    events.append(
                        {"n": head["n"], "expected": qty or None, "model": True}
                    )
                guide.append(
                    dict(
                        **source,
                        bag=bag,
                        section=book.get("section", plan["title"]),
                        title=f"Page {page}",
                        events=events
                        or [{"n": 0, "action": "See manual (M)", "manual": True}],
                    )
                )
                sheet = pdf[row["page"] - 1]
                scale = 1800 / max(sheet.rect.width, sheet.rect.height)
                pix = sheet.get_pixmap(
                    matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB
                )
                image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                image.save(work / "pages" / f"{page}.webp", quality=92, method=3)
                image.thumbnail((460, 460))
                image.save(work / "thumb" / f"{page}.webp", quality=84)
    write(work / "scan.json", scans)
    write(work / "plan.json", plan)
    write(work / "guide.json", guide)
    print(f"Review {len(guide)} pages in {work / 'guide.json'} before building.")


def groups(rows):
    for row in rows:
        for event in row["events"]:
            if event.get("model") or event.get("parts"):
                yield row, event


def extract(args):
    # Preserve the original grouping as evidence. It may have no relation to print.
    os.environ["BRICK_MODEL"] = str(args.model)
    if args.ldraw:
        os.environ["LDRAW_ARCHIVE"] = str(args.ldraw)
    import ld

    result = []
    for step in ld.steps(ld.entry):
        parts = []
        for name, color, matrix in step:
            for part, c, transform in ld.leaves(name, color, matrix):
                parts.append([part, c, *transform[:3].round(6).ravel().tolist()])
        if parts:
            result.append(parts)
    check(result, "No placed LDraw parts found")
    with args.output.open("x") as f:
        json.dump(result, f, allow_nan=False)
    print(f"{len(result)} source groups, {sum(map(len, result))} placements")


def author(rows, dest, key):
    lines = [f"0 FILE {key}.ldr", "0 Brickplay booklet reconstruction"]
    for row, event in groups(rows):
        check(
            event.get("parts"),
            f"Missing placements on page {row['page']}, step {event['n']}",
        )
        lines.append(
            f"0 // Book {row['sourceBook']} p. {row['sourcePage']} | Player {row['page']} | Step {event['n']}"
        )
        for name, color, *m in event["parts"]:
            check(
                len(m) == 12
                and type(color) is int
                and re.fullmatch(r"[a-z0-9_+./ -]+\.dat", name),
                f"Bad placement for {name}",
            )
            values = [*m[3::4], *(v for i, v in enumerate(m) if i % 4 != 3)]
            lines.append(
                f"1 {color} " + " ".join(str(float(v)) for v in values) + " " + name
            )
        lines.append("0 STEP")
    dest.write_text("\n".join(lines + ["0 NOFILE", ""]))


def bake(args, rows, dest, key):
    work = args.work
    if args.model is None:
        args.model = work / "ordered.mpd"
        author(rows, args.model, key)
    # Only events which consume an MPD group go into compile_model's map.
    mapping = {str(row["page"]): [] for row in rows}
    for row, event in groups(rows):
        mapping[str(row["page"])].append(event["n"])
    args.map = work / "mapping.json"
    write(args.map, mapping)
    trial = [{"page": r["page"], "route": "import", "steps": []} for r in rows]
    compile_model(args, trial, dest)
    mismatches = []
    compared = 0
    for row, baked in zip(rows, trial, strict=True):
        row.update(route="import", pieces=baked["pieces"], steps=[])
        compiled = iter(e for e in baked["events"] if e["parts"])
        for event in row["events"]:
            n = event["n"]
            if n:
                row["steps"].append(n)
            if event.pop("model", False) or event.get("parts"):
                group = next(compiled)
                if event.get("parts"):
                    supplied = event["parts"]
                    actual = group["parts"]
                    check(
                        len(supplied) == len(actual)
                        and all(
                            a[:2] == b[:2]
                            and np.allclose(a[2:], b[2:], rtol=0, atol=1e-6)
                            for a, b in zip(supplied, actual)
                        ),
                        f"Model differs from guide on page {row['page']}, step {n}",
                    )
                event["parts"] = group["parts"]
            else:
                event["parts"] = []
            expected = event.pop("expected", None)
            if expected is not None:
                check(
                    type(expected) is int and expected >= 0,
                    "Expected a nonnegative quantity",
                )
                compared += 1
            quantity=len(event["parts"])
            if "physicalPieces" in event:
                linked=event.get("linked",[])
                check(all(type(i) is int and 0<i<quantity for i in linked) and len(set(linked))==len(linked) and
                      event["physicalPieces"]==quantity-len(linked), "Invalid linked physical count")
                quantity=event["physicalPieces"]
            if expected is not None and expected != quantity:
                mismatches.append(
                    [
                        row["sourceBook"],
                        row["sourcePage"],
                        row["page"],
                        row["bag"],
                        row["section"],
                        n,
                        expected,
                        quantity,
                    ]
                )
    with (work / "review.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(
            [
                "book",
                "pdf_page",
                "player_page",
                "bag",
                "section",
                "step",
                "estimated_callout_count",
                "rendered_components",
            ]
        )
        writer.writerows(mismatches)
    print(
        f"Compared {compared} callouts. {len(mismatches)} differences. See {work / 'review.csv'}"
    )
    if not compared:
        print("No expected quantities supplied. The CSV does not establish agreement.")
    (dest / "build.json").write_text(
        json.dumps(rows, separators=(",", ":"), allow_nan=False)
    )
    import ld

    credits = args.credits.read_text().strip()
    check(credits, "Provide the model source and attribution")
    notes = [
        credits,
        "",
        "LDraw geometry adapted for Brickplay. https://library.ldraw.org",
        "https://creativecommons.org/licenses/by/4.0/ and https://creativecommons.org/licenses/by/2.0/ as marked.",
    ]
    for name, lines in sorted(ld.files.items()):
        if name.endswith(".dat"):
            notes.append(
                " | ".join(
                    [name]
                    + [
                        s[2:]
                        for s in lines
                        if s.startswith(("0 Author:", "0 !LICENSE"))
                    ]
                )
            )
    (dest / "credits.txt").write_text("\n".join(notes) + "\n")
    subprocess.run(
        ["node", Path(__file__).with_name("check-guide.mjs"), dest], check=True
    )


def build(args):
    work = args.work
    plan = read(work / "plan.json")
    key = identify(plan)
    rows = read(work / "guide.json")
    expected = [
        (i, p)
        for i, book in enumerate(plan["books"], 1)
        for p in range(book["first"], book["last"] + 1)
    ]
    check(
        rows and [(r["sourceBook"], r["sourcePage"]) for r in rows] == expected,
        "Booklet coverage or order changed",
    )
    check(
        [r["page"] for r in rows] == list(range(1, len(rows) + 1)),
        "Invalid player pages",
    )
    root = args.public or work / "stage"
    catalog = root / "library.json"
    library = read(catalog) if catalog.exists() else []
    target = root / "sets" / key
    exists = target.exists() or any(b["id"] == key for b in library)
    check(
        not exists or args.replace, "ID exists. Use --replace only for the same build."
    )
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as tmp:
        temp = Path(tmp)
        dest = temp / "book"
        dest.mkdir()
        bake(args, rows, dest, key)
        digest = hashlib.sha256()
        for folder in ("pages", "thumb"):
            (dest / folder).mkdir()
            for row in rows:
                path = work / folder / f"{row['page']}.webp"
                shutil.copyfile(path, dest / folder / path.name)
                digest.update(path.read_bytes())
        for name in ("build.json", "parts.json", "mesh.pack", "credits.txt"):
            digest.update((dest / name).read_bytes())
        record = {
            "id": key,
            "title": plan["title"],
            "first": 1,
            "last": len(rows),
            "end": len(rows),
            "mode": "3d",
            "guided": True,
            "cover": len(rows),
            "books": len(plan["books"]),
            "bags": max(r["bag"] or 0 for r in rows),
            "revision": digest.hexdigest()[:16],
        }
        write(temp / "catalog.json", [b for b in library if b["id"] != key] + [record])
        backup = temp / "old"
        if target.exists():
            target.rename(backup)
        try:
            dest.rename(target)
            (temp / "catalog.json").replace(catalog)
        except BaseException:
            if not dest.exists():
                target.rename(dest)
            if backup.exists():
                backup.rename(target)
            raise
    print(f"Built {target} from {args.model}")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(required=True)
    source = commands.add_parser(
        "extract", help="Flatten reference MPD or LDR placements for reuse"
    )
    source.add_argument("model", type=Path)
    source.add_argument("output", type=Path)
    source.add_argument("--ldraw", type=Path)
    source.set_defaults(run=extract)
    prep = commands.add_parser(
        "prepare", help="Scan and render selected pages into a new directory"
    )
    prep.add_argument("plan", type=Path)
    prep.add_argument("work", type=Path)
    prep.set_defaults(run=prepare)
    make = commands.add_parser(
        "build", help="Bake a reviewed guide into WORK/stage or --public"
    )
    make.add_argument("work", type=Path)
    make.add_argument("--credits", type=Path, required=True)
    make.add_argument("--model", type=Path)
    make.add_argument("--ldraw", type=Path)
    make.add_argument("--public", type=Path)
    make.add_argument("--check-fits", action="store_true")
    make.add_argument("--replace", action="store_true")
    make.set_defaults(run=build)
    args = cli.parse_args()
    args.run(args)
