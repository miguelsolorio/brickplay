"""Check the finished Jeep with the same triangle sampler used by Brickplay.

Run from the repository root with the full LDraw library archive as argument.
The canvas, graphics and open custom surfaces must not bridge unrelated parts.
The hook hangs from the cord, which is included only in the contact graph.
"""

import json
import os
import sys
from collections import defaultdict
from pathlib import Path


def measure(pages, version):
    from solid import audit

    vehicle = []
    for page in pages:
        if page["page"] > 351 or page.get("edition", version) != version:
            continue
        events = [
            e for e in page["events"]
            if not (version == "10" and page["page"] < 284 and 410 <= e["n"] <= 419)
        ]
        vehicle.append(dict(page, events=events))

    report = audit(vehicle)
    graph = defaultdict(set)
    for node in report["free"]:
        graph[tuple(node)]
    for a, b, samples in report["adj"]:
        a, b = tuple(a), tuple(b)
        graph[a]
        if samples > 1:
            graph[a].add(b)
            graph[b].add(a)

    standard = {node for node in graph if not node[-1].startswith("jp")}
    vertices = standard | {node for node in graph if node[-1] == "jpline.dat"}
    reached = set()
    todo = [min(standard)]
    while todo:
        node = todo.pop()
        if node not in reached:
            reached.add(node)
            todo.extend((graph[node] & vertices) - reached)

    flags = [
        row for row in report["clashes"]
        if tuple(row[-2]) in standard and tuple(row[-1]) in standard
    ]
    return {
        "standardParts": len(standard),
        "outsideChassisComponent": sorted(standard - reached),
        "flaggedPairs": len(flags),
        "allPairsIncludingCustomSurfaces": len(report["clashes"]),
        "flags": flags,
    }


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python scripts/jeep_fit.py path/to/complete.zip")
    os.environ["LDRAW_ARCHIVE"] = sys.argv[1]
    os.environ["BRICK_MODEL"] = "data/77984.mpd"
    pages = json.loads(Path("public/sets/77984/build.json").read_text())
    results = {}
    for version in ("12", "10", "29"):
        row = results[version] = measure(pages, version)
        print(version, {k: v for k, v in row.items() if k != "flags"}, flush=True)
    out = Path("output/Jeep-77984-fit.json")
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({
        "scope": "Finished vehicle. #18 shares #29 geometry. The hook uses the winch line.",
        "flagFields": ["fractionOfSmallerPart", "samples", "interiorSamples", "partA", "partB"],
        "partFields": ["playerPage", "step", "zeroBasedIndex", "LDrawFile"],
        "versions": results,
    }, indent=2, default=int) + "\n")
    if any(r["outsideChassisComponent"] for r in results.values()):
        raise SystemExit("Review detached parts in " + str(out))
