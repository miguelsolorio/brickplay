"""Exercise the frontier skill's CLI without reading real agent sessions."""

import json
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

script = (
    Path(__file__).resolve().parents[1]
    / "skills/brickplay-frontier-build/scripts/usage.py"
)


def run(*args):
    return subprocess.check_output(
        [sys.executable, script, *args], cwd=root, env=env, text=True
    )


def event(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a") as stream:
        print(json.dumps(data), file=stream)


def start(name, agent, *args):
    (root / name).mkdir()
    run("start", name, "example", agent, *args)


def finish(name, *args):
    run("finish", name, *args)
    report = json.loads((root / name / "usage.json").read_text())
    assert (
        json.loads((root / "output/frontier-builds" / f"{name}.json").read_text())
        == report
    )
    return report


def counts(n):
    return {"input_tokens": 10 * n, "output_tokens": n, "total_tokens": 11 * n}


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    env = dict(
        os.environ,
        CODEX_HOME=tmp,
        CLAUDE_CONFIG_DIR=tmp,
        CODEX_THREAD_ID="test",
        CLAUDE_CODE_SESSION_ID="test",
    )
    session = root / "sessions/2026/01/01/rollout-1-test.jsonl"

    def codex(n):
        event(
            session,
            {
                "timestamp": f"2026-01-01T01:0{n}:00Z",
                "payload": {
                    "type": "token_count",
                    "info": {"total_token_usage": counts(n)},
                    "rate_limits": {
                        "primary": {
                            "window_minutes": 10080,
                            "used_percent": n,
                            "resets_at": 4102444800,
                        }
                    },
                },
            },
        )

    codex(1)
    start("first", "codex")
    codex(4)
    report = finish("first", "installed", "--retries", "1")
    assert report["tokens"] == counts(3) and report["retries"] == 1
    assert report["limit_change_points"] == {"default/10080": 3}
    start("second", "codex")
    codex(6)
    assert finish("second", "preview")["tokens"] == counts(2)
    start("stale", "codex")
    assert finish("stale", "blocked")["tokens"] is None

    log = root / "projects/project/test.jsonl"
    event(log, {"type": "assistant", "message": {"id": "one", "usage": counts(1)}})
    start("claude", "claude")
    usage = {
        "input_tokens": 20,
        "output_tokens": 2,
        "cache_read_input_tokens": 5,
        "cache_creation_input_tokens": 3,
    }
    # Multiple transcript blocks from one assistant message share its usage.
    for _ in range(2):
        event(log, {"type": "assistant", "message": {"id": "two", "usage": usage}})
    result = finish("claude", "reviewed")
    assert result["tokens"]["total_tokens"] == 30
    assert result["tokens"]["cached_input_tokens"] == 5

    for name, session_id, n in (
        ("before", "a", 5),
        ("after", "a", 8),
        ("other", "b", 9),
        ("reset", "a", 1),
    ):
        event(
            root / name,
            {"conversation_id": session_id, "usage": counts(n), "response": "private"},
        )
    for end in ("after", "other", "reset"):
        start("run-" + end, "antigravity", "--snapshot", "before")
        result = finish("run-" + end, "preview", "--snapshot", end)
        assert result["tokens"] == (counts(3) if end == "after" else None)
    start("missing", "antigravity")
    assert finish("missing", "blocked")["tokens"] is None
    assert "n/a" in run("history")
    run("attach", "missing", "after")
    report = (root / "missing/usage.json").read_text()
    assert json.loads(report)["tokens"] == counts(8) and "private" not in report
    assert len(run("history").splitlines()) == 9
    print("Frontier usage, history, cache accounting and unavailable counters passed")
