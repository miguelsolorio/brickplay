"""Count local calls and sample token/limit metadata from this Codex thread only."""

import argparse
import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

SCOPE = (
    "Completed local calls with backend counts. Image tokens may be omitted. "
    "Cached input and reasoning are subsets. Limits are rounded account snapshots, "
    "not an attribution of spend. A rolling five-hour window is not daily."
)


def utc(seconds=None):
    stamp = (
        datetime.now(timezone.utc)
        if seconds is None
        else datetime.fromtimestamp(seconds, timezone.utc)
    )
    return stamp.isoformat(timespec="seconds")


def records(file, metadata=False):
    if file.is_symlink() or not file.is_file():
        return
    with file.open(errors="replace") as stream:
        for line in stream:
            if (
                metadata
                and '"token_count"' not in line
                and '"task_complete"' not in line
            ):
                continue
            try:
                row = json.loads(line)
            except ValueError:  # The last event can still be in flight.
                continue
            if isinstance(row, dict):
                yield row


def local(files):
    models = defaultdict(Counter)
    for file in files:
        for row in records(file):
            if not all(type(row.get(k)) is int for k in ("input", "output")):
                continue
            models[row["model"]].update(
                calls=1,
                input=row["input"],
                output=row["output"],
                total=row["input"] + row["output"],
                images=len(row.get("images", [])),
            )
    return dict(models)


def snapshot():
    result = dict(
        captured_utc=utc(),
        codex_session=None,
        limits={},
        available={"daily": False, "weekly": False},
    )
    thread = os.getenv("CODEX_THREAD_ID", "")
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", thread):
        return result
    home = Path(os.getenv("CODEX_HOME") or Path.home() / ".codex")
    files = list((home / "sessions").glob(f"*/*/*/rollout-*-{thread}.jsonl"))
    if len(files) != 1:
        return result
    result["thread"] = thread
    for event in records(files[0], True):
        data = event.get("payload") or {}
        if data.get("type") == "task_complete" and result["codex_session"]:
            result["prior_completed"] = result["codex_session"]
            result["prior_limits"] = {
                key: dict(value, expired=False)
                for key, value in result["limits"].items()
            }
        if data.get("type") != "token_count":
            continue
        stamp = event.get("timestamp")
        tokens = (data.get("info") or {}).get("total_token_usage") or {}
        counts = {
            k: v for k, v in tokens.items() if k.endswith("_tokens") and type(v) is int
        }
        if counts:
            result["codex_session"] = dict(through_utc=stamp, **counts)
        limits = data.get("rate_limits") or {}
        for slot in ("primary", "secondary"):
            entry = limits.get(slot) or {}
            minutes, used = entry.get("window_minutes"), entry.get("used_percent")
            if (
                not isinstance(minutes, (int, float))
                or not isinstance(used, (int, float))
                or not 0 <= used <= 100
            ):
                continue
            kind = {1440: "daily", 10080: "weekly"}.get(minutes, "rolling")
            reset = entry.get("resets_at")
            name = limits.get("limit_id") or "default"
            try:
                when = utc(reset) if isinstance(reset, (float, int)) else None
            except (OSError, ValueError, OverflowError):
                when = None
            result["limits"][f"{name}/{minutes}"] = dict(
                limit_id=name,
                window=kind,
                window_minutes=minutes,
                used_percent=used,
                remaining_percent=round(100 - used, 4),
                observed_utc=stamp,
                reset_utc=when,
            )
    for entry in result["limits"].values():
        entry["expired"] = bool(
            entry["reset_utc"] and entry["reset_utc"] <= result["captured_utc"]
        )
        if not entry["expired"]:
            result["available"][entry["window"]] = True
    if "prior_completed" in result:
        result["since_last_completed_turn"] = compare(
            dict(
                thread=thread,
                codex_session=result["prior_completed"],
                limits=result["prior_limits"],
            ),
            result,
        )
    return result


def delta(before, after):
    if not before or not after:
        return None
    values = {
        k: v - before[k] for k, v in after.items() if type(v) is int and k in before
    }
    return values if values and min(values.values()) >= 0 else None


def compare(start, end):
    same = start.get("thread") and start.get("thread") == end.get("thread")
    points = {}
    for key, last in end["limits"].items():
        first = start["limits"].get(key)
        comparable = (
            same
            and first
            and not first["expired"]
            and not last["expired"]
            and first["reset_utc"]
            and first["reset_utc"] == last["reset_utc"]
            and first["observed_utc"]
            and last["observed_utc"]
            and first["observed_utc"] < last["observed_utc"]
            and first["used_percent"] <= last["used_percent"]
        )
        points[key] = (
            round(last["used_percent"] - first["used_percent"], 4)
            if comparable
            else None
        )
    return dict(
        codex_delta=delta(start["codex_session"], end["codex_session"])
        if same
        else None,
        limit_change_points=points,
    )


def usage(folder, codex=False):
    models = local(sorted(folder.glob("*/usage.jsonl")))
    report = dict(
        local=models, local_total=sum(models.values(), Counter()), scope=SCOPE
    )
    if codex:
        report.update(snapshot())
        report["codex_since_last_completed_turn"] = delta(
            report.get("prior_completed"), report["codex_session"]
        )
    return report


def write(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, indent=2) + "\n")
    temp.replace(path)


def capture(root, job=None):
    path = root / "usage-start.json"
    now = snapshot()
    if job is not None:
        evidence = job / "evidence/usage.jsonl"
        write(path, dict(start=now, evidence=str(evidence), baseline=local([evidence])))
        return
    baseline = json.loads(path.read_text())
    start = baseline["start"]
    if (
        job is None
        and (root / "usage.json").exists()
        and start.get("thread")
        and now.get("thread") != start["thread"]
    ):
        raise ValueError(
            "Refresh from the original Codex thread to preserve its usage snapshot"
        )
    models = local([root / "usage.jsonl", Path(baseline["evidence"])])
    for name, counts in baseline["baseline"].items():
        if name in models:
            models[name] -= Counter(counts)
            if not models[name]:
                del models[name]
    report = dict(
        start=start,
        end=now,
        local=models,
        local_total=sum(models.values(), Counter()),
        scope=SCOPE,
        **compare(start, now),
    )
    write(root / "usage.json", report)
    return dict(
        local_tokens=report["local_total"].get("total", 0),
        codex_tokens=(report["codex_delta"] or {}).get("total_tokens"),
        available=now["available"],
        limits=now["limits"],
        change_points=report["limit_change_points"],
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--codex", action="store_true")
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="Refresh a single run through the latest event",
    )
    args = parser.parse_args()
    if args.refresh:
        result = capture(args.folder)
    else:
        result = usage(args.folder, args.codex)
        write(args.folder / "usage-summary.json", result)
    print(json.dumps(result))
