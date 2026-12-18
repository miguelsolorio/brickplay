"""Local-first Brickplay controller adapter."""

import os
import sys
from pathlib import Path

from assignment import implement
from prepare import prepare, read, resolve_job


def main():
    phase, job, root = sys.argv[1:]
    root, job = Path(root), Path(job)
    folder = job.parent / "evidence"
    attempt = int(os.environ["BRICKPLAY_ROUND"])
    model = os.environ["BRICKPLAY_MODEL"]
    if phase in ("implement", "repair"):
        plan = resolve_job(job)
        if not folder.exists():
            folder.mkdir()
            prepare(job, folder)
        if read(folder / "plan.json") != plan:
            raise ValueError(
                "Job changed. Use a fresh job directory to avoid stale evidence."
            )
        if not (folder / "inventory.json").is_file():
            raise RuntimeError(
                "Legacy evidence lacks inventory capacities. Prepare in a fresh job directory."
            )
        implement(folder, root, model, attempt)
        return 0
    from validation import validate

    return validate(phase, folder, root, model, attempt)


if __name__ == "__main__":
    sys.exit(main())
