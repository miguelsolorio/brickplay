"""Independently match playback instances to the original CAD step and pose."""

import ld
import numpy as np
from collections import defaultdict, Counter


def fingerprint(k, c, t):
    return k, c, tuple(np.round(t[:3].flatten(), 5))


def check(model):
    # Preserve occurrence counts, including symmetric copies and temporary parts.
    pools = defaultdict(Counter)
    for key in [
        "@defender",
        "@jack",
        "@v8 engine",
        "@toolbox",
        "@jerrican",
        "@pickaxe",
        "@shovel",
        "@hammer",
        "@axe",
        "@sand plate",
    ]:
        for idx, step in enumerate(ld.steps(key), 1):
            for r, c, m in step:
                for k, col, t in ld.leaves(r, c, m):
                    pools[key, idx][fingerprint(k, col, t)] += 1
    result = []
    for page in model:
        p = page["page"]
        rows = []
        for i, e in enumerate(page["events"]):
            n = e["n"]
            row = []
            for j, (k, c, *coords) in enumerate(e["parts"]):
                mat = np.array(coords).reshape(3, 4)
                source = "@defender"
                step = n
                if p < 16:
                    source = "@jack"
                elif p < 20:
                    source = "@v8 engine"
                elif p <= 22:
                    source = {
                        20: ["@pickaxe", "@shovel"],
                        21: ["@hammer", "@axe"],
                        22: ["@sand plate"] * 2,
                    }[p][i]
                    mat[0, 3] -= (i - 0.5) * (144 if p == 20 else 96)
                    step = next(
                        (
                            s
                            for (name, s), parts in pools.items()
                            if name == source and parts[fingerprint(k, c, mat)] > 0
                        ),
                        0,
                    )
                elif p <= 25:
                    source = "@jerrican"
                    step = min(8, n)
                    mat[0, 3] -= -44 if j < len(e["parts"]) // 2 else 44
                elif p <= 31:
                    source = "@toolbox"
                if p >= 292:
                    row.append("Reconstructed")
                    continue
                key = fingerprint(k, c, mat)
                candidate = pools[source, step]
                if candidate[key] > 0:
                    row.append("CAD")
                    if not (23 <= p <= 25 or p == 22):
                        candidate[key] -= 1
                elif any(item[2] == key[2] for item in candidate):
                    row.append("Part edit")
                else:
                    row.append("Adapted")
            rows.append(row)
        result.append(rows)
    return result


if __name__ == "__main__":
    import json

    m = json.load(open("public/build.json"))
    items = check(m)
    print(Counter(x for pg in items for ev in pg for x in ev))
    for p, rows in enumerate(items, 12):
        if any(x == "Adapted" for row in rows for x in row):
            print(p, sum(x == "Adapted" for row in rows for x in row))
