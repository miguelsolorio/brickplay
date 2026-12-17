"""Reconcile a fresh manual scan with playback, before making the review gallery."""

from collections import Counter
from pathlib import Path
import json, sys
from manual import scan, fitz
import numpy as np


def read(path):
    return json.loads(Path(path).read_text())


def normalize(k, c):
    if k.startswith("@shock"):
        k = "shock"
    if k.startswith("@string"):
        k = "string"
    if k == "3665a.dat" and c == 378:
        k = "3665b.dat"
    return k + ":" + str(c)


def count(m, n):
    p = m["page"]
    events = [e for e in m["events"] if not n or e["n"] == n]
    if p in (40, 42):
        events += model[p - 11]["events"]
    parts = [
        (k, c)
        for e in events
        if not e.get("batch")
        for k, c, *_ in e["parts"]
        if not k.startswith("@6422772")
    ]
    if p == 227:
        parts = parts[:10]  # the two prebuilt supports are reused here
    if p == 27 and n == 6:
        return Counter({"toolkit:179": 1})
    if p == 31:
        return Counter()  # rest of the same pack
    result = Counter(normalize(k, c) for k, c in parts)
    for pair, name in [
        (["2429.dat:378", "2430.dat:378"], "hinge:378"),
        (["62520.dat:71", "62519.dat:71", "62520.dat:71"], "joint:71"),
    ]:
        while result[pair[0]] > 0:
            result.subtract(pair)
            result[name] += 1
    return result


if __name__ == "__main__":
    model = read("public/build.json")
    lookup = read("data/10317-callouts.json")
    Path("tmp").mkdir(exist_ok=True)
    if len(sys.argv) > 1:
        manual = list(scan(fitz.open(sys.argv[1]), 12, 306))
        Path("tmp/scan.json").write_text(json.dumps(manual))
    else:
        manual = read("tmp/scan.json")
    assert len(manual) == len(model) == 295
    report = []
    errors = []
    for pg, m in zip(manual, model):
        p = m["page"]
        assert p == pg["page"] == len(report) + 12
        order = [h["n"] for h in pg["heads"] if h["n"]]
        assert (
            order
            == m["steps"]
            == list(dict.fromkeys(e["n"] for e in m["events"] if e["n"] in order))
        ), p
        row = dict(
            page=p,
            title=m["title"],
            steps=order,
            labels=0,
            inventory=[],
            poses=0,
            flags=[],
        )
        for e in m["events"]:
            for k, c, *pose in e["parts"]:
                t = np.array(pose).reshape(3, 4)
                assert np.isfinite(t).all() and abs(np.linalg.det(t[:, :3])) > 1e-6, (
                    p,
                    k,
                )
                row["poses"] += 1
        for h in pg["heads"]:
            n = h["n"]
            reps = 2 if p in [23, 24, 25, 174, 175, 254, 255, 256, 276, 277] else 1
            exp = Counter()
            for q in h["items"]:
                row["labels"] += 1
                if p in (206, 231) and q["ref"] == 6455 and 180 < q["x"] < 365:
                    continue
                exp[lookup[str(q["ref"])]] += q["q"] * reps
            actual = count(m, n)
            row["inventory"].append([n, dict(exp)])
            if exp != actual:
                errors.append((p, n, exp - actual, actual - exp))
        report.append(row)
    for err in errors:
        print(err)
    print(
        len(report),
        "pages",
        sum(len(r["steps"]) for r in report),
        "steps",
        sum(r["labels"] for r in report),
        "labels",
        sum(r["poses"] for r in report),
        "mesh placements",
        len(errors),
        "mismatches",
    )
    if errors:
        sys.exit(1)
    Path("tmp/audit.json").write_text(json.dumps(report))
