"""Run from the checkout via .venv/bin/python skills/local-model-build/scripts/test_adapter.py."""

import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from assignment import checkpoint_for, load_assignment
from metrics import capture, compare, snapshot, usage
from placement import pair_parts, rebalance, repair
from policy import fragment
from prepare import save
from reconcile import reconcile
from sandbox import execute


class AdapterTests(unittest.TestCase):
    def test_bare_dict_and_invalid_checkpoint(self):
        self.assertEqual(fragment('{"door": (2,10)}', 1), 'ranges = {"door": (2,10)}')
        with self.assertRaises(SyntaxError):
            fragment("def translate(", 2)

    def test_limits_and_run_scope(self):
        with (
            TemporaryDirectory() as name,
            patch.dict(os.environ, CODEX_HOME=name, CODEX_THREAD_ID="current"),
        ):
            job = Path(name)
            sessions = job / "sessions/2026/12/18"
            sessions.mkdir(parents=True)
            path = sessions / "rollout-1-current.jsonl"
            run = job / "r"
            run.mkdir()
            evidence = job / "evidence"
            evidence.mkdir()
            line = '{"model":"local","input":3,"output":5,"images":[]}\n'
            (evidence / "usage.jsonl").write_text(line)

            def append(n, minutes=1440, reset=4102444800):
                with path.open("a") as stream:
                    payload = dict(
                        type="token_count",
                        info=dict(
                            total_token_usage=dict(
                                total_tokens=n * 6,
                                input_tokens=n * 4,
                                cached_input_tokens=n * 2,
                                output_tokens=n * 2,
                            )
                        ),
                        rate_limits=dict(
                            limit_id="codex",
                            primary=dict(
                                used_percent=n, window_minutes=10080, resets_at=reset
                            ),
                            secondary=dict(
                                used_percent=n + 3,
                                window_minutes=minutes,
                                resets_at=4102444800,
                            ),
                        ),
                    )
                    stream.write(
                        json.dumps(
                            dict(timestamp=f"2026-12-18T16:00:0{n}Z", payload=payload)
                        )
                        + "\n"
                    )

            self.assertFalse(snapshot()["available"]["weekly"])
            append(1)
            capture(run, job)
            (evidence / "usage.jsonl").write_text(line * 2)
            (run / "usage.jsonl").write_text(line)
            append(2)
            result = capture(run)
            self.assertEqual(result["local_tokens"], 16)
            self.assertEqual(result["codex_tokens"], 6)
            self.assertEqual(
                result["change_points"], {"codex/10080": 1, "codex/1440": 1}
            )
            append(3, 300, 4102444900)
            self.assertIsNone(capture(run)["change_points"]["codex/10080"])
            path.write_text("")
            append(4, 300)
            with path.open("a") as stream:
                stream.write('{"payload":{"type":"token_count"')
            end = snapshot()
            self.assertTrue(end["available"]["weekly"])
            self.assertFalse(end["available"]["daily"])
            self.assertEqual(end["limits"]["codex/300"]["window"], "rolling")
            self.assertIsNone(compare(end, end)["limit_change_points"]["codex/10080"])

    def test_run_records_blocked_usage(self):
        with TemporaryDirectory() as name:
            job = Path(name)
            save(job / "job.json", {})
            adapter = job / "fake.py"
            adapter.write_text("raise SystemExit(2)")
            run = job / "run"
            result = subprocess.run(
                [
                    sys.executable,
                    Path(__file__).with_name("run.py"),
                    adapter,
                    job / "job.json",
                    run,
                ],
                capture_output=True,
                env=dict(os.environ, CODEX_THREAD_ID=""),
            )
            self.assertEqual(json.loads(result.stdout)["status"], "blocked")
            self.assertIsNone(
                json.loads((run / "usage.json").read_text())["codex_delta"]
            )

    def test_contact_direction_and_reuse(self):
        labels = [["a", 2], ["b", 2], ["b", 2], ["b", 3]]
        rules = {"pairs": [["a", "b", "same"]]}
        self.assertEqual(
            pair_parts(labels, [[2, 0, 5], [0, 1, 2], [0, 3, 7]], rules), {0: 2}
        )
        with self.assertRaises(ValueError):
            pair_parts(labels, [[2, 0, 5], [0, 1, 5]], rules)

    def test_support_swap_preserves_identity_and_sections(self):
        labels = [["1.dat", 4], ["2.dat", 4], ["2.dat", 4]]
        edges = [[0, 2, 1], [2, 1, 1]]
        a = [[1, 1], [2, 2], [3, 3]]
        starts = repair(a, labels, edges, {}, set(), {})
        self.assertEqual(a, [[1, 1], [3, 3], [2, 2]])
        self.assertEqual(len(starts), 1)
        with self.assertRaises(ValueError):
            repair(
                [[1, 1], [2, 2], [3, 3]],
                [*labels[:-1], ["2p01.dat", 4]],
                edges,
                {},
                set(),
                {},
            )
        with self.assertRaises(ValueError):
            repair([[1, 1], [2, 2], [3, 1]], labels, edges, {}, set(), {})

    def test_simultaneous_group_needs_prior_contact(self):
        labels = [["1", 1], ["2", 1], ["3", 1]]
        a = [[1, 1], [2, 2], [2, 2]]
        with self.assertRaises(ValueError):
            repair(a, labels, [[1, 2, 1]], {}, set(), {})
        starts = repair(
            a, labels, [[1, 2, 1]], {}, set(), {"starts": [[2, 2, 1, "gift"]]}
        )
        self.assertEqual(len(starts), 2)

    def test_rebalance_and_resume(self):
        a = [[1, 1], [2, 2], [2, 2]]
        labels = [["1.dat", 4], ["2.dat", 4], ["2.dat", 4]]
        slots = [[1, 1, "1", 4, 0], [2, 2, "2", 4, 0], [3, 3, "2", 4, 0]]
        rebalance(a, labels, {}, slots)
        self.assertEqual(sorted(a), [[1, 1], [2, 2], [3, 3]])
        with TemporaryDirectory() as name:
            job = Path(name)
            guide = job / "old/guide-0"
            guide.mkdir(parents=True)
            save(guide.parent / "status.json", dict(status="passed", retries=0))
            (guide / "tested").touch()
            (guide / "placement-key.txt").write_text("verified")
            save(guide / "assignment.json", a)
            self.assertIsNone(
                checkpoint_for(job / "evidence", job / "run", "different")
            )
            self.assertEqual(
                checkpoint_for(job / "evidence", job / "run", "verified"),
                guide / "assignment.json",
            )

    def test_whole_reference_repair(self):
        with TemporaryDirectory() as name:
            folder = Path(name)
            save(folder / "plan.json", {"id": "example"})
            save(folder / "elements.json", {"1": ["3024", 1], "2": ["3024", 2]})
            save(folder / "inventory.json", {"1": 1, "2": 2})
            save(folder / "parts.json", [{"part": ["3024.dat", 2]}] * 2)
            scan = [
                dict(
                    sourceBook=1,
                    page=n,
                    heads=[dict(n=n, items=[dict(ref=ref, q=1, matches=[["1", 2]])])],
                )
                for n, ref in enumerate([4, 4, 5], 1)
            ]
            save(folder / "scan.json", scan)
            with patch("reconcile.worker") as model:
                ask = model.return_value.__enter__.return_value
                ask.return_value = '{"1-4":"99"}'
                with self.assertRaises(ValueError):
                    reconcile(folder, folder, 0, "mock")
                ask.return_value = '{"1-4":"2"}'
                reconcile(folder, folder, 0, "mock")
                ledger = json.loads((folder / "ledger-0.json").read_text())
                self.assertEqual(len(ledger["changes"]), 2)
                self.assertFalse(ledger["excess"])

    def test_visual_cache_and_changed_pages(self):
        from PIL import Image
        from validation import inspect

        with TemporaryDirectory() as name, patch("validation.worker") as worker:
            root = Path(name)
            ask = worker.return_value.__enter__.return_value
            ask.return_value = "PASS clear"
            rows = [
                dict(page=i, sourceBook=1, sourcePage=i, events=[dict(n=i)], bag=1)
                for i in range(1, 6)
            ]
            for attempt in range(2):
                work = root / f"guide-{attempt}"
                captures = work / "captures"
                captures.mkdir(parents=True)
                save(work / "guide.json", rows)
                save(work / "counts.json", {})
                save(work / "review-pages.json", [4])
                for n in range(1, 6):
                    image = Image.new(
                        "RGB", (10, 10), "white" if attempt and n == 4 else "red"
                    )
                    image.save(captures / f"{n}.png")
                for width in (390, 1440):
                    image.save(work / f"finished-{width}.jpg")
                inspect(root, root, "mock", attempt)
                self.assertEqual(ask.call_count, 6 + attempt)
            self.assertEqual(ask.call_args.args[0], "inspect-1-4")

    def test_local_usage(self):
        with TemporaryDirectory() as name:
            path = Path(name)
            for run in ("evidence", "run1"):
                (path / run).mkdir()
                (path / run / "usage.jsonl").write_text(
                    '{"model":"local","input":3,"output":5,"images":[]}\n'
                )
            self.assertEqual(usage(path)["local_total"]["total"], 16)

    def test_sandboxed_assignment_and_coverage(self):
        with TemporaryDirectory(dir="tmp") as name:
            root = Path(name)
            work = root / "work-0"
            work.mkdir()
            scan = [
                dict(
                    page=i,
                    sourceBook=1,
                    sourcePage=i,
                    bag=1 if i == 1 else None,
                    heads=[dict(n=i, items=[dict(q=1, matches=[[str(i), 0]])])],
                )
                for i in [1, 2]
            ]
            parts = [
                dict(
                    group=["assembly"],
                    part=[f"{i}.dat", 4, 1, 0, 0, 0, 0, 1, 0, -8 * i, 0, 0, 1, 0],
                )
                for i in (2, 1)
            ]
            save(root / "scan.json", scan)
            save(root / "parts.json", parts)
            save(root / "elements.json", {"1": ["1", 4], "2": ["2", 4]})
            save(root / "plan.json", {})
            (root / "manual.txt").write_text("")
            save(work / "pairs.json", [])
            save(work / "tools.json", [])
            save(work / "scan.json", scan)
            save(work / "slots.json", [[1, 1, "1", 4, 0], [2, 2, "2", 4, 0]])
            save(work / "parts.json", parts)
            save(work / "contacts.json", [[0, 1, 10]])
            code = "fixed={}\nranges={}\ndef translate(d,c,e): return [(d,c)]\n"
            status, log = execute(
                code + Path(__file__).with_name("match.py").read_text(), work
            )
            self.assertEqual(status, 0, log)
            self.assertEqual(load_assignment(root, root, 0), [[2, 2], [1, 1]])
            save(work / "assignment.json", [[1, 1], [1, 1]])
            with self.assertRaises(ValueError):
                load_assignment(root, root, 0)
            save(work / "assignment.json", [[2, 2], [1, 1]])
            (work / "assignment.json").rename(work / "other.json")
            (work / "assignment.json").symlink_to("other.json")
            with self.assertRaises(ValueError):
                load_assignment(root, root, 0)


if __name__ == "__main__":
    unittest.main()
