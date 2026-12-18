"""Numerical backend appended to the local model's policy inside the sandbox."""

import json
import re
from collections import Counter, defaultdict

import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist


def load(name):
    with open(name + ".json") as f:
        return json.load(f)


def base(name):
    digits = re.match(r"\d+", name)
    return int(digits[0]) if digits else -1


parts = load("parts")
slots = load("slots")
links = load("contacts")
groups = [o["group"][-1] for o in parts]
# The sandbox executes the generated policy in this namespace first.
pairs = dict(load("pairs"))
tools = set(load("tools"))
fixed = {g.lower(): p for g, p in globals()["fixed"].items()}
ranges = {g.lower(): pair for g, pair in globals()["ranges"].items()}
scan = load("scan")
starts = [r["page"] for r in scan if any(h["n"] == 1 for h in r["heads"])]
spans = list(zip(starts, [n - 1 for n in starts[1:]] + [len(scan)]))
# A group with unique, overwhelming callout evidence belongs to that section.
for group in set(groups) - set(fixed):
    source = Counter(
        (base(o["part"][0]), o["part"][1]) for o in parts if o["group"][-1] == group
    )
    evidence = [
        (
            source & Counter((base(d), c) for p, n, d, c, e in slots if a <= p <= b)
        ).total()
        for a, b in spans
    ]
    if (
        evidence
        and max(evidence) > source.total() * 0.55
        and evidence.count(max(evidence)) == 1
    ):
        ranges[group] = spans[evidence.index(max(evidence))]

unknown = set(fixed) - set(groups)
assert not unknown, ("unknown groups", unknown)
labels = [o["part"] for o in parts]
positions = np.array([p[5::4] for p in labels])
assignment = [None] * len(parts)
adj = defaultdict(list)
for a, b, w in links:
    adj[a].append(b)
    adj[b].append(a)
for i, g in enumerate(groups):
    if g in fixed:
        assignment[i] = [fixed[g], 0]
for i, j in pairs.items():
    adj[i].extend(adj[j])
    for k in adj[j]:
        adj[k].append(i)
for i, label in enumerate(labels):
    if label[0] in tools:
        assert not adj[i] and assignment[i] is None
        assignment[i] = [scan[-1]["page"], 0]
remaining = [
    i for i, x in enumerate(assignment) if x is None and i not in pairs.values()
]
manual = [(p, n, base(d), color) for p, n, d, color, e in slots]
assert len(manual) == len(remaining), (
    "Printed vs physical slots",
    len(manual),
    len(remaining),
)
ids = np.array(remaining)
page, step, design, color = np.array(manual).T
designs = np.array([base(labels[i][0]) for i in ids])
colors = np.array([labels[i][1] for i in ids])
lo, hi = np.array([ranges.get(groups[i], (1, max(page))) for i in ids]).T
span = np.maximum(hi - lo, 1)
height = -positions[ids, 1]
rank = np.empty(len(ids))
for group in set(groups[i] for i in ids):
    mask = np.array([groups[i] == group for i in ids])
    rank[mask] = np.argsort(np.argsort(height[mask], kind="stable")) / sum(mask)
where = np.clip((page[None, :] - lo[:, None]) / span[:, None], 0, 1)
outside = (page[None, :] < lo[:, None]) | (page[None, :] > hi[:, None])
wrong = designs[:, None] != design
paint = colors[:, None] != color
cost = wrong * 1e7 + paint * 1e7 + outside * 170.0 + np.abs(where - rank[:, None]) * 7.0
cost += np.array([0 if adj[i] else 12 for i in ids])[:, None]
ri, ci = linear_sum_assignment(cost)
ordered = {remaining[i]: int(j) for i, j in zip(ri, ci)}
buckets = defaultdict(list)
for i in ordered:
    buckets[labels[i][0], labels[i][1]].append(i)
print(
    "reference",
    len(parts),
    "figures",
    len(parts) - len(ids),
    "manual",
    len(manual),
    "exact after aliases",
    int(sum(~(wrong[ri, ci] | paint[ri, ci]))),
    "out of range",
    int(sum(outside[ri, ci])),
)
# Alternate within identical CAD parts only. Earlier neighbors must support the placement.
distance = cdist(positions, positions)
index = {int(x): i for i, x in enumerate(ids)}
rng = np.random.default_rng(0)
for iteration in range(8):
    keys = list(buckets)
    rng.shuffle(keys)
    changes = 0
    for key in keys:
        block = buckets[key]
        if len(block) < 2:
            continue
        choices = sorted(ordered[i] for i in block)
        grid = np.ix_([index[i] for i in block], choices)
        score = (
            outside[grid] * 180.0
            + abs(where[grid] - rank[[index[i] for i in block], None]) * 3
        )
        anchors = [i for i in ordered if i not in block]
        anchor_order = np.array([ordered[i] for i in anchors])
        for j, candidate in enumerate(choices):
            delta = np.abs(anchor_order - candidate)
            near = np.array(anchors)[delta <= 9]
            if len(near):
                score[:, j] += (
                    np.minimum(200, distance[np.ix_(block, near)].min(axis=1)) / 22
                )
        for k, i in enumerate(block):
            neighbors = [ordered[t] for t in adj[i] if t in ordered]
            if not neighbors:
                continue
            diff = np.array(choices)[:, None] - neighbors
            score[k] += np.minimum(np.abs(diff).min(axis=1), 100) / 15
            score[k] += (diff.max(axis=1) < 0) * min(12, iteration * 2)
            # Keep supports below their neighbors where the connection is vertical.
            lower = [
                ordered[t]
                for t in adj[i]
                if t in ordered and positions[t, 1] > positions[i, 1] + 4
            ]
            if lower:
                score[k] += (np.array(choices) < min(lower)) * 3
        for k, j in zip(*linear_sum_assignment(score)):
            i = block[k]
            changes += ordered[i] != choices[j]
            ordered[i] = choices[j]
    if not changes:
        break
for i, j in ordered.items():
    assignment[i] = list(manual[j][:2])
for i, j in pairs.items():
    assignment[j] = assignment[i]
assert all(assignment) and len(assignment) == len(parts)
assert set((p, n) for p, n, *_ in slots) <= set(map(tuple, assignment))
with open("assignment.json", "w") as f:
    json.dump(assignment, f)
