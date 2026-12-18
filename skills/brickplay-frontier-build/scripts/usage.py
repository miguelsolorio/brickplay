"""Record one private token report per Brickplay build, including blocked runs."""

import argparse
import json
import os
import re
import sys
from pathlib import Path

# Only the telemetry reader is shared. It does not load any models.
sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "local-model-build/scripts")
)
from metrics import compare, delta, records, snapshot, utc, write

HISTORY = Path("output/frontier-builds")
FIELDS = (
    "input_tokens",
    "cached_input_tokens",
    "cache_creation_input_tokens",
    "output_tokens",
    "reasoning_output_tokens",
    "total_tokens",
)


def tokens(data):
    counts = {k: data[k] for k in FIELDS if k in data}
    for source, key in (
        ("cache_read_tokens", "cached_input_tokens"),
        ("thinking_tokens", "reasoning_output_tokens"),
    ):
        if source in data:
            counts[key] = data[source]
    if any(type(v) is not int or v < 0 for v in counts.values()):
        raise ValueError("Use nonnegative integer token counts")
    if (
        "total_tokens" not in counts
        and {"input_tokens", "output_tokens"} <= counts.keys()
    ):
        counts["total_tokens"] = counts["input_tokens"] + counts["output_tokens"]
    return counts or None


def claude():
    session = os.getenv("CLAUDE_CODE_SESSION_ID", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", session):
        return None
    home = Path(os.getenv("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
    paths = list((home / "projects").glob(f"*/{session}.jsonl"))
    if len(paths) != 1:
        return None
    # Streamed content blocks can repeat a message's usage. Keep its last copy.
    messages = {}
    for row in records(paths[0]):
        if row.get("type") != "assistant" or row.get("isSidechain"):
            continue
        msg = row.get("message") or {}
        usage = msg.get("usage")
        if not usage or not msg.get("id"):
            continue
        # Anthropic reports cache reads and writes outside uncached input.
        read = usage.get("cache_read_input_tokens", 0)
        created = usage.get("cache_creation_input_tokens", 0)
        if not {"input_tokens", "output_tokens"} <= usage.keys():
            return None
        messages[msg["id"]] = tokens(
            {
                "input_tokens": usage["input_tokens"] + read + created,
                "cached_input_tokens": read,
                "cache_creation_input_tokens": created,
                "output_tokens": usage["output_tokens"],
            }
        )
    if not messages:
        return None
    totals = {
        key: sum(m[key] for m in messages.values())
        for key in next(iter(messages.values()))
    }
    return {"thread": session, "counts": totals, "messages": len(messages)}


def sample(agent, file):
    result = {"captured_utc": utc(), "counts": None, "limits": {}}
    try:
        if file:
            data = json.loads(file.read_text())
            session = data.get("conversation_id") or data.get("session_id")
            if not session:
                raise ValueError(
                    "A cumulative snapshot needs a session_id or conversation_id"
                )
            result.update(
                thread=session, counts=tokens(data["usage"]), source="snapshot"
            )
        elif agent == "codex":
            current = snapshot()
            counts = current["codex_session"] or {}
            result.update(
                source="codex",
                thread=current.get("thread"),
                counts=tokens(counts),
                through_utc=counts.get("through_utc"),
                limits=current["limits"],
                available=current["available"],
            )
        elif agent == "claude":
            result.update(claude() or {}, source="claude")
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        result["error"] = type(error).__name__
    return result


def difference(start, end):
    if not start.get("thread") or start["thread"] != end.get("thread"):
        return None
    if start.get("source") != end.get("source"):
        return None
    if start["source"] == "claude" and start["messages"] >= end["messages"]:
        return None
    change = delta(start["counts"], end["counts"])
    # Unchanged session counters may simply be stale.
    return change if change and change.get("total_tokens", 0) > 0 else None


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="action", required=True)
    start = commands.add_parser("start")
    start.add_argument("work", type=Path)
    start.add_argument("id")
    start.add_argument("agent", help="codex, claude, antigravity or another host")
    start.add_argument("--model", default="unknown")
    start.add_argument("--snapshot", type=Path)
    finish = commands.add_parser("finish")
    finish.add_argument("work", type=Path)
    finish.add_argument(
        "status", choices=["installed", "preview", "reviewed", "blocked"]
    )
    finish.add_argument("--retries", type=int, default=0)
    finish.add_argument("--snapshot", type=Path)
    attach = commands.add_parser(
        "attach", help="Import one fresh, dedicated agy JSON result"
    )
    attach.add_argument("work", type=Path)
    attach.add_argument("result", type=Path)
    commands.add_parser("history")
    args = cli.parse_args()
    if args.action == "history":
        reports = [json.loads(p.read_text()) for p in HISTORY.glob("*.json")]
        print("start_utc\tset\tagent\tmodel\tstatus\tretries\ttokens\treport")
        for r in sorted(reports, key=lambda r: r["start"]["captured_utc"]):
            print(
                r["start"]["captured_utc"],
                r["id"],
                r["agent"],
                r["model"],
                r["status"],
                r["retries"],
                (r["tokens"] or {}).get("total_tokens", "n/a"),
                r["run"],
                sep="\t",
            )
        return

    path = args.work / "usage-start.json"
    history = HISTORY / (args.work.resolve().name + ".json")
    if args.action == "start":
        if path.exists() or history.exists():
            cli.error("Use a fresh, uniquely named work directory for each build")
        report = {
            "run": history.stem,
            "id": args.id,
            "agent": args.agent,
            "model": args.model,
            "start": sample(args.agent, args.snapshot),
        }
        write(path, report)
        print(
            path,
            "baseline:",
            "measured" if report["start"]["counts"] else "unavailable",
        )
        return

    if args.action == "finish":
        report = json.loads(path.read_text())
        if history.exists():
            cli.error("Run already finished")
        if args.retries < 0:
            cli.error("Retries cannot be negative")
        start = report["start"]
        end = sample(report["agent"], args.snapshot)
        report.update(
            end=end,
            status=args.status,
            retries=args.retries,
            tokens=difference(start, end),
            scope="session delta",
        )
        if end.get("source") == start.get("source") == "codex":
            points = compare(
                dict(start, codex_session=start["counts"]),
                dict(end, codex_session=end["counts"]),
            )
            report["limit_change_points"] = points["limit_change_points"]
    else:
        report = json.loads(history.read_text())
        if report["agent"] != "antigravity" or report["tokens"] is not None:
            cli.error("Attach only to an unmeasured Antigravity run")
        result = json.loads(args.result.read_text())
        usage = tokens(result["usage"])
        if not usage or not usage.get("total_tokens"):
            cli.error("No measured total in result")
        report.update(tokens=usage, scope="dedicated CLI result")
    HISTORY.mkdir(parents=True, exist_ok=True)
    write(history, report)
    write(args.work / "usage.json", report)
    print(history, report["tokens"] or "tokens unavailable")


if __name__ == "__main__":
    main()
