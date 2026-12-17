"""Exercise both guided import paths from the project root with .venv/bin/python."""

import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import pymupdf


def run(*args, fail=False):
    result = subprocess.run(
        [sys.executable, "skills/brickplay-import/scripts/guided.py", *args],
        check=False,
        capture_output=True,
        text=True,
    )
    assert bool(result.returncode) == fail, result.stdout + result.stderr
    return result.stderr


def read(path):
    return json.loads(path.read_text())


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    guide = root / "guide"
    plan = root / "plan.json"
    books = []
    for n in (1, 2):
        pdf = root / f"{n}.pdf"
        with pymupdf.open() as doc:
            doc.new_page()
            page = doc.new_page()
            page.insert_text((30, 50), "1x", fontsize=8)
            page.insert_text((30, 80), str(n), fontsize=26)
            doc.save(pdf)
        books.append({"pdf": pdf.name, "first": 2, "last": 2})
    plan.write_text(json.dumps({"id": "sample", "title": "Sample", "books": books}))
    run("prepare", plan, guide)
    source = guide / "guide.json"
    rows = read(source)
    assert [(p["sourceBook"], p["sourcePage"]) for p in rows] == [(1, 2), (2, 2)]
    assert [p["events"][0]["expected"] for p in rows] == [1, 1]

    base = root / "partial.mpd"
    base.write_text(
        "0 FILE main.ldr\n1 4 20 0 0 0 0 -1 0 1 0 1 0 0 base.ldr\n"
        "0 FILE base.ldr\n1 16 0 0 20 0 0 1 0 1 0 -1 0 0 3001.dat\n0 NOFILE\n"
    )
    run("extract", base, root / "parts.json")
    [parts] = read(root / "parts.json")
    assert parts == [["3001.dat", 4, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]]
    rows[0]["events"][0]["parts"] = parts
    cap = parts[0].copy()
    rows[1]["events"][0]["parts"] = [cap]
    source.write_text(json.dumps(rows))
    credits = root / "credits.txt"
    credits.write_text("Synthetic test")
    args = ["build", guide, "--credits", credits, "--check-fits"]
    dest = guide / "stage/sets/sample"
    run(*args)
    assert read(dest / "fit-review.json")["clashes"]
    assert "ID exists" in run(*args, fail=True)

    # Repair the duplicate placement by stacking the authored brick on the base.
    cap[9] = -24
    source.write_text(json.dumps(rows))
    run(*args, "--replace")
    fit = read(dest / "fit-review.json")
    assert not fit["clashes"] and len(fit["adj"]) == 1
    built = read(dest / "build.json")
    assert [row["pieces"] for row in built] == [1, 1]
    for row in rows:
        del row["events"][0]["parts"]
    source.write_text(json.dumps(rows))
    run(*args, "--replace", "--model", guide / "ordered.mpd")
    assert read(dest / "build.json") == built
    rows[0]["events"][0]["parts"] = parts
    rows[1]["events"][0] = {"n": 2, "join": 99}
    source.write_text(json.dumps(rows))
    assert "step 2" in run(*args, "--replace", fail=True)
    assert read(dest / "build.json") == built
    print("Guided import, mixed placements, fit correction and ordered replay passed")
