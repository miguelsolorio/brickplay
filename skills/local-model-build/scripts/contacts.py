"""Screen original geometry once and pass only its contact graph to the solver."""

import os
import sys
from pathlib import Path

from prepare import PROJECT, read, save


def contacts(folder):
    if (folder / "contacts.json").is_file() and (folder / "overlaps.json").is_file():
        return
    plan = read(folder / "plan.json")
    parts = read(folder / "parts.json")
    os.environ.update(BRICK_MODEL=plan["reference"], LDRAW_ARCHIVE=plan["ldraw"])
    sys.path.insert(0, str(PROJECT / "scripts"))
    from solid import audit

    result = audit(
        [
            dict(
                page=1,
                route="import",
                events=[dict(n=1, parts=[o["part"] for o in parts])],
            )
        ]
    )
    save(
        folder / "contacts.json", [[a[2], b[2], count] for a, b, count in result["adj"]]
    )
    save(folder / "overlaps.json", result["clashes"])


if __name__ == "__main__":
    contacts(Path(sys.argv[1]))
