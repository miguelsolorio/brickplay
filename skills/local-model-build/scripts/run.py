"""Run a trusted Brickplay adapter sequentially. Keep verbose output local."""

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from metrics import capture

MODELS = {
    "implement": "qwen/qwen3-coder-next",
    "test": "",
    "inspect": "qwen/qwen4-35b-a3b",
    "diagnose": "openai/gpt-oss-20b",
    "repair": "qwen/qwen3-coder-30b",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("adapter", "job", "run"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--retries", type=int, choices=range(4), default=2)
    args = parser.parse_args()
    adapter, job, root = (p.resolve() for p in (args.adapter, args.job, args.run))
    if not adapter.is_file() or not job.is_file():
        parser.error("Supply a trusted Python adapter and job JSON")
    with job.open() as f:
        if not isinstance(json.load(f), dict):
            parser.error("Job must be a JSON object")
    if root.exists():
        parser.error("Use a fresh run directory to preserve earlier evidence")
    root.mkdir(parents=True)
    start = time.monotonic()
    try:
        capture(root, job.parent)
    except (OSError, ValueError, TypeError, KeyError):
        pass
    history = []
    seen = set()
    issue = root / "issue.txt"

    def read(path, limit):
        if path.is_symlink() or not path.is_file():
            return ""
        with path.open(errors="replace") as f:
            return " ".join(f.read(limit).split())

    def status(state, reason=""):
        data = dict(
            status=state,
            phase=phase,
            retries=attempt,
            reason=reason,
            seconds=round(time.monotonic() - start, 1),
            run=str(root),
        )
        if state != "running":
            try:
                data["usage"] = capture(root)
            except (OSError, ValueError, TypeError, KeyError):
                data["usage"] = "unavailable"
            data["summary"] = read(root / "summary.txt", 900)
        temp = root / ".status.tmp"
        temp.write_text(json.dumps(dict(data, stages=history)))
        temp.replace(root / "status.json")
        if state != "running":
            print(json.dumps(data))
            return 0 if state == "passed" else 1

    for attempt in range(args.retries + 1):
        stages = ["implement"] if attempt == 0 else ["diagnose", "repair"]
        for phase in stages + ["test", "inspect"]:
            if phase in ("test", "inspect"):
                issue.unlink(missing_ok=True)
            status("running")
            log = root / f"{attempt}-{phase}.log"
            env = dict(
                os.environ, BRICKPLAY_MODEL=MODELS[phase], BRICKPLAY_ROUND=str(attempt)
            )
            with log.open("xb") as stream:
                result = subprocess.run(
                    [sys.executable, str(adapter), phase, str(job), str(root)],
                    stdin=subprocess.DEVNULL,
                    stdout=stream,
                    stderr=subprocess.STDOUT,
                    env=env,
                )
            history.append(
                dict(
                    phase=phase,
                    requested_model=MODELS[phase],
                    code=result.returncode,
                    log=log.name,
                )
            )
            if result.returncode == 0:
                continue
            if result.returncode != 10 or phase not in ("test", "inspect"):
                return status(
                    "blocked", f"{phase} exited {result.returncode}. See {log.name}"
                )
            reason = read(issue, 240)
            if not reason:
                return status("blocked", "Missing failure signature")
            if (phase, reason) in seen or attempt == args.retries:
                return status("blocked", reason)
            seen.add((phase, reason))
            break
        else:
            if not read(root / "summary.txt", 900):
                return status("blocked", "No review summary")
            return status("passed")


if __name__ == "__main__":
    sys.exit(main())
