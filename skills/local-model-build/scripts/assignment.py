"""Ask a local model to order immutable CAD instances, then check its output."""

import hashlib
import re
import shutil
from collections import Counter
from pathlib import Path

from placement import pair_parts
from prepare import read, save
from reconcile import base, reconcile, translate
from sandbox import execute


def evidence(folder, root=None, attempt=0):
    scans = (
        read(root / f"scan-{attempt}.json")
        if root and (root / f"scan-{attempt}.json").exists()
        else read(folder / "scan.json")
    )
    parts = read(folder / "parts.json")
    elements = read(folder / "elements.json")
    if not parts or not elements:
        raise ValueError(
            "This adapter requires a placement reference and manual inventory with element IDs"
        )
    groups = Counter()
    actual = Counter()
    for obj in parts:
        groups[obj["group"][-1]] += 1
        name, c = obj["part"][:2]
        actual[(re.split(r"\D", name)[0], c)] += 1
    slots = []
    by_key = Counter()
    for row in scans:
        for h in row["heads"]:
            for q in h["items"]:
                matches = q.get("matches") or [["", 999]]
                element, err = matches[0]
                part, col = elements.get(element, ["?", -1])
                by_key[(re.split(r"\D", part)[0], col)] += q["q"]
                slots.extend([[row["page"], h["n"], part, col, err]] * q["q"])

    def differences(delta):
        return " ".join(f"{p}/{c}x{n}" for (p, c), n in delta.most_common(75))

    pages = [
        (r["page"], r["sourceBook"], r["sourcePage"], r["bag"])
        for r in scans
        if r["bag"]
    ]
    resets = [r["page"] for r in scans if any(h["n"] == 1 for h in r["heads"])]
    sparse = [
        (r["page"], [h["n"] for h in r["heads"]])
        for r in scans
        if not any(h["items"] for h in r["heads"])
    ]
    counts = Counter(p for p, n, *_ in slots)
    desc = f"""CAD group counts {dict(groups)}
Bag starts (player,book,PDF,bag) {pages}. Step 1 starts at player pages {resets}.
Pages without callouts (player,steps) {sparse}.
Callout counts by player page: {list(counts.items())}.
Unmatched CAD base design/color x count: {differences(actual - by_key)}
Unmatched manual base design/color x count: {differences(by_key - actual)}
Manual reader observations (may misname figures, trust matching CAD roles and bag order):
{(folder / "manual.txt").read_text()[:6800]}"""
    return parts, slots, desc


def placement_key(folder, root, attempt):
    """Bind a reusable placement to ordered geometry, evidence and active repair rules."""
    digest = hashlib.sha256()
    for path in [
        folder / name
        for name in ("parts.json", "plan.json", "contacts.json", "elements.json")
    ] + [root / f"scan-{attempt}.json", root / f"rules-{attempt}.json"]:
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def checkpoint_for(folder, root, key):
    seed = folder / "assignment.json"
    if seed.is_file():
        return seed
    # Only select tested, passing runs sharing this evidence directory.
    if root.parent != folder.parent:
        return None
    for status in sorted(
        root.parent.glob("*/status.json"),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    ):
        if status.parent == root or status.is_symlink():
            continue
        try:
            state = read(status)
            if state.get("status") != "passed":
                continue
            guide = status.parent / f"guide-{int(state['retries'])}"
            marker = guide / "placement-key.txt"
            if (
                (guide / "tested").is_file()
                and marker.is_file()
                and marker.read_text() == key
            ):
                return guide / "assignment.json"
        except (ValueError, KeyError, AttributeError, OSError, TypeError):
            continue
    return None


def implement(folder, root, model, attempt):
    from contacts import contacts
    from policy import policy

    contacts(folder)
    target = root / f"work-{attempt}"
    target.mkdir()
    try:
        reconcile(folder, root, attempt, model)
        parts, slots, desc = evidence(folder, root, attempt)
        rules = read(root / f"rules-{attempt}.json")
        pairs = pair_parts(
            [p["part"] for p in parts], read(folder / "contacts.json"), rules
        )
        normalized = [
            [p, n, str(d), c, e]
            for p, n, name, color, e in slots
            for d, c in [translate(base(name), color, rules)]
        ]
    except ValueError as error:
        (root / f"failure-{attempt}.txt").write_text(f"Reconciliation failed: {error}")
        return
    save(target / "pairs.json", list(pairs.items()))
    save(target / "tools.json", read(folder / "plan.json").get("excludeTools", []))
    for name in ("scan.json", "parts.json", "contacts.json"):
        shutil.copyfile(folder / name, target / name)
    save(target / "slots.json", normalized)
    # A trusted operator may supply a previous placement list as data only.
    key = placement_key(folder, root, attempt)
    (root / f"placement-key-{attempt}.txt").write_text(key)
    seed = None if attempt else checkpoint_for(folder, root, key)
    if seed:
        if seed.is_symlink() or seed.stat().st_size > 2000000:
            raise ValueError("Invalid assignment checkpoint")
        shutil.copyfile(seed, target / "assignment.json")
        (root / "resumed.txt").write_text(str(seed))
        return
    checkpoint = folder / "policy.py"
    if not attempt and checkpoint.is_file():
        source = checkpoint.read_text()
    else:
        source = policy(folder, root, model, attempt)
    (target / "policy.py").write_text(source)
    code = source + "\n" + Path(__file__).with_name("match.py").read_text()
    status, log = execute(code, target)
    (root / f"solver-{attempt}.txt").write_text(log)
    if status:
        (root / f"failure-{attempt}.txt").write_text("Generated solver failed\n" + log)
    print(log)


def load_assignment(folder, root, attempt):
    parts, slots, _ = evidence(folder, root, attempt)
    scan = read(folder / "scan.json")
    failure = root / f"failure-{attempt}.txt"
    if failure.exists():
        raise ValueError(failure.read_text())
    path = root / f"work-{attempt}/assignment.json"
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 2000000:
        raise ValueError("Missing or invalid assignment.json")
    a = read(path)
    if not isinstance(a, list) or len(a) != len(parts):
        raise ValueError(f"Expected {len(parts)} placements")
    keys = {(r["page"], n) for r in scan for n in ([h["n"] for h in r["heads"]] or [0])}
    for x in a:
        if (
            not isinstance(x, list)
            or len(x) != 2
            or not all(type(i) == int for i in x)
            or tuple(x) not in keys
        ):
            raise ValueError(f"Invalid page/step {x!r}"[:180])
    required = read(folder / "plan.json").get("figurePages")
    if required and sorted({p for p, n in a if n == 0 and p != len(scan)}) != sorted(
        required
    ):
        raise ValueError(
            f"Only these pages have minifigures {required}. Exclude gift groups from fixed."
        )
    used = set(map(tuple, a))
    missing = sorted({(p, n) for p, n, *_ in slots} - used)
    if (missing and not (root / "resumed.txt").exists()) or not any(
        p == 1 for p, n in used
    ):
        raise ValueError(f"Missing first page or callout steps {missing[:25]}")
    return a
