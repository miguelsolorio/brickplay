"""Resolve whole PDF references against inventory capacities before assigning instances."""

import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from inference import worker
from prepare import read, save


def fingerprint(job):
    digest = hashlib.sha256()
    for path in [job["reference"], *[b["pdf"] for b in job["books"]]]:
        with open(path, "rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
    digest.update(
        json.dumps(
            [job["inventory"], [[b["first"], b["last"]] for b in job["books"]]]
        ).encode()
    )
    return digest.hexdigest()


def rules_for(job):
    profile = Path(__file__).resolve().parents[1] / "profiles" / (job["id"] + ".json")
    if profile.exists():
        data = read(profile)
        if data.get("fingerprint") == fingerprint(job):
            return {**data, **job.get("repairs", {})}
    return job.get("repairs", {})


def base(name):
    digits = re.match(r"\d+", name)
    if not digits:
        raise ValueError("Unknown numeric design " + name)
    return int(digits[0])


def translate(key, color, rules):
    substitution = rules.get("substitutions", {}).get(f"{key}/{color}")
    substitution = substitution or rules.get("substitutions", {}).get(f"{key}/*")
    if substitution:
        return substitution[0], color if substitution[1] == "same" else substitution[1]
    return rules.get("aliases", {}).get(str(key), key), color


def grouped(scan):
    groups = defaultdict(list)
    for row in scan:
        for h in row["heads"]:
            for q in h["items"]:
                groups[f"{row['sourceBook']}-{q['ref']}"].append(
                    (row["page"], h["n"], q)
                )
    return groups


def reconcile(folder, root, attempt, model):
    plan = read(folder / "plan.json")
    rules = rules_for(plan)
    scan = read(folder / "scan.json")
    ids = read(folder / "elements.json")
    limits = Counter(read(folder / "inventory.json"))
    groups = grouped(scan)
    amounts = {ref: sum(q["q"] for _, _, q in rows) for ref, rows in groups.items()}
    if any(not q.get("matches") for rows in groups.values() for _, _, q in rows):
        raise ValueError("Missing PDF tile. Check the callout bounding boxes.")
    chosen = {ref: rows[0][2]["matches"][0][0] for ref, rows in groups.items()}
    chosen.update(rules.get("references", {}))
    if set(chosen) != set(groups) or not set(chosen.values()) <= ids.keys():
        raise ValueError(
            "Inventory reference or element missing. Check the source scan."
        )

    def tally():
        counts = Counter()
        for ref, k in chosen.items():
            counts[k] += amounts[ref]
        return counts

    excess = tally() - limits
    spare = limits - tally()
    if excess:
        cad = Counter(
            (base(p["part"][0]), p["part"][1])
            for p in read(folder / "parts.json")
            if re.match(r"\d+", p["part"][0])
        )
        candidates = {}
        for ref, k in chosen.items():
            if k not in excess or amounts[ref] > excess[k]:
                continue
            page, n, q = groups[ref][0]
            options = [
                j
                for j, v in spare.items()
                if j in ids
                and v >= amounts[ref]
                and cad[translate(base(ids[j][0]), ids[j][1], rules)] >= amounts[ref]
            ]
            same = [j for j in options if ids[j][0] == ids[k][0]]
            allowed = same or [
                j
                for j in options
                if j in dict(q["matches"]) and spare[j] == amounts[ref]
            ]
            if allowed:
                candidates[ref] = dict(
                    current=k,
                    quantity=amounts[ref],
                    page=page,
                    step=n,
                    error=q["matches"][0][1],
                    allowed={j: ids[j] for j in allowed},
                )
        if candidates:
            prompt = (
                "Return a single JSON object mapping PDF reference keys to allowed element ID strings. "
                "Move whole references to remove exactly each excess. Prefer keeping low error images, preserve designs, "
                "respect capacity. Omit unchanged keys. Return {} if insufficient evidence. "
                + json.dumps(
                    dict(
                        excess=excess,
                        candidates=candidates,
                        capacities={
                            j: spare[j]
                            for c in candidates.values()
                            for j in c["allowed"]
                        },
                    )
                )
            )
            if attempt:
                prompt += (root / "diagnosis.txt").read_text()[:600]
            with worker(root, model) as ask:
                answer = ask(f"ledger-{attempt}", prompt, cap=1000)
            match = re.search(r"\{.*\}", answer, re.S)
            proposal = json.loads(match[0] if match else "{}")
            if not isinstance(proposal, dict) or any(
                ref not in candidates
                or not isinstance(j, str)
                or j not in candidates[ref]["allowed"]
                for ref, j in proposal.items()
            ):
                raise ValueError("Unverified inventory substitution")
            chosen.update(proposal)
    used = tally()
    changes = []
    for ref, rows in groups.items():
        for page, n, q in rows:
            k = chosen[ref]
            old = q.get("original", q["matches"][0][0])
            if old != k:
                changes.append([page, n, ref, q["q"], old, k])
            q["matches"] = [[k, dict(q["matches"]).get(k, 999)]]
    save(
        root / f"ledger-{attempt}.json",
        dict(changes=changes, excess=used - limits, remaining=limits - used),
    )
    if used - limits:
        raise ValueError(f"Inventory excess by element {dict(used - limits)}")
    if "unnumbered" in rules and dict(limits - used) != rules["unnumbered"]:
        raise ValueError(
            "Figure/tool inventory differs from verified unnumbered ledger"
        )
    save(root / f"scan-{attempt}.json", scan)
    save(root / f"rules-{attempt}.json", rules)
