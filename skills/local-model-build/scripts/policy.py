"""Request bounded per-set implementation and tests from the local coder."""

import ast
import re
from collections import Counter

from assignment import evidence
from inference import worker
from prepare import read


def policy(folder, root, model, attempt):
    parts, slots, desc = evidence(folder, root, attempt)
    scans = read(folder / "scan.json")
    groups = Counter(x["group"][-1] for x in parts)
    openings = [r["page"] for r in scans if r["bag"] and not r["heads"]]
    openings = read(folder / "plan.json").get("figurePages", openings)
    focused = [
        (p, (folder / f"requests/focus-{p}/answer.txt").read_text())
        for p in openings
        if (folder / f"requests/focus-{p}/answer.txt").exists()
    ]
    overview = str(focused) if focused else (folder / "manual.txt").read_text()[:4300]
    starts = [r["page"] for r in scans if any(h["n"] == 1 for h in r["heads"])]
    if not starts:
        raise ValueError("No step 1 found. Check the manual range and font size.")
    spans = list(zip(starts, [n - 1 for n in starts[1:]] + [len(scans)]))
    hist = []
    for group, count in groups.items():
        names = Counter(
            (re.split(r"\D", x["part"][0])[0], x["part"][1])
            for x in parts
            if x["group"][-1] == group
        )
        hits = []
        for a, b in spans:
            bank = Counter(
                (re.split(r"\D", k)[0], c) for p, n, k, c, e in slots if a <= p <= b
            )
            hits.append((names & bank).total())
        hist.append((group, count, hits))
    context = read(folder / "plan.json").get("matchingNotes", "")
    if attempt:
        context += (
            "\nPrevious error diagnosis: " + (root / "diagnosis.txt").read_text()[:850]
        )
    instructions = [
        f"""Write only Python code defining fixed, a dict mapping exact minifigure group filenames to integer bag opening pages. Available CAD groups {list(groups)}. Bag opening pages {openings}. Leave all bag openings without a figure empty. Only use minifigure groups with a human role. Never assign a gift or household object to a figure opening. Vision notes {overview}. Include one assertion that set(fixed.values()) <= set({openings}). No other code.""",
        f"""Return only Python defining ranges, a dict mapping non-figure group filename to ONE exact tuple from {spans}. These are the ONLY permitted page ranges. Choose the assembly matching its name. The first section is {sum(1 for p, *_ in slots if p <= spans[0][1])} parts. Sections in order (start,end,printed parts) {[(a, b, sum(a <= p <= b for p, *_ in slots)) for a, b in spans]}. Each group below has its name, number of parts and number of matching callouts in EACH section. Match by highest hits, keeping related subassemblies together and respecting section capacities. Skip figures. No assertions.\n{hist}""",
    ]
    code = []
    with worker(root, model) as ask:
        for i, prompt in enumerate(instructions):
            if (
                attempt
                and i == 0
                and not re.search("figure|fixed|opening", context, re.I)
            ):
                previous = root / f"requests/policy-{attempt - 1}-{i}/answer.txt"
                if previous.exists():
                    try:
                        code.append(fragment(previous.read_text(), i))
                        continue
                    except SyntaxError:
                        pass
            answer = ask(
                f"policy-{attempt}-{i}",
                context + "\n" + prompt + "\nNo markdown or explanations.",
                cap=[650, 1150, 1250][i],
            )
            # Use the latest parseable response for each independent task.
            for r in range(attempt, -1, -1):
                file = root / f"requests/policy-{r}-{i}/answer.txt"
                if not file.exists():
                    continue
                try:
                    code.append(fragment(file.read_text(), i))
                    break
                except SyntaxError:
                    continue
            else:
                code.append(answer)
    return "\n\n".join(code)


def fragment(answer, i):
    block = re.search(r"```(?:python|py)?\s*\n(.*?)```", answer, re.S)
    part = (block[1] if block else answer).strip()
    if i < 2 and part.startswith("{"):
        part = ("fixed = " if i == 0 else "ranges = ") + part
    ast.parse(part)
    return part
