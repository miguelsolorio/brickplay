"""Repair unsupported construction order without editing geometry or step quotas."""

import time
from collections import Counter, defaultdict

from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix


def pair_parts(labels, edges, rules):
    pairs = {}
    for first, second, paint in rules.get("pairs", []):
        options = defaultdict(list)
        for x, y, w in edges:
            for i, j in ((x, y), (y, x)):
                if (
                    labels[i][0] == first
                    and labels[j][0] == second
                    and labels[j][1] == (labels[i][1] if paint == "same" else paint)
                ):
                    options[i].append((w, j))
        for i, label in enumerate(labels):
            if label[0] != first:
                continue
            ranked = sorted(options[i], reverse=True)
            if not ranked or (len(ranked) > 1 and ranked[0][0] == ranked[1][0]):
                raise ValueError(f"Ambiguous linked contact for {first} instance {i}")
            j = ranked[0][1]
            if {i, j} & (pairs.keys() | set(pairs.values())):
                raise ValueError(f"Reused linked contact {i},{j}")
            pairs[i] = j
    return pairs


def components(when, net):
    by_event = defaultdict(set)
    for i, t in when.items():
        by_event[t].add(i)
    for t, left in sorted(by_event.items()):
        while left:
            i = left.pop()
            group = {i}
            pending = [i]
            boundary = set()
            while pending:
                adj = net[pending.pop()]
                more = adj & left
                pending.extend(more)
                group.update(more)
                left -= more
                boundary.update(adj)
            boundary -= group
            if not any(when[j] < t for j in boundary):
                yield t, group, boundary


def rebalance(assignment, labels, pairs, slots):
    """Keep correct instances in place and match excess ones to omitted physical slots."""
    from reconcile import base
    from scipy.optimize import linear_sum_assignment

    children = set(pairs.values())
    available = defaultdict(list)
    wanted = defaultdict(list)
    for i, (page, n) in enumerate(assignment):
        if n and i not in children:
            available[base(labels[i][0]), labels[i][1]].append(i)
    for p, n, design, color, _ in slots:
        wanted[base(design), color].append([p, n])
    mismatch = {
        key: len(available[key]) - len(wanted[key])
        for key in available.keys() | wanted.keys()
        if len(available[key]) != len(wanted[key])
    }
    if mismatch:
        raise ValueError(
            f"CAD minus manual design/color balance {list(mismatch.items())[:12]}"
        )
    for key, indices in available.items():
        targets = wanted[key]
        if Counter(tuple(assignment[i]) for i in indices) == Counter(
            map(tuple, targets)
        ):
            continue
        if len({labels[i][0] for i in indices}) > 1:
            raise ValueError(
                f"Ambiguous print variants for {key}. Verify exact part assignments."
            )
        cost = [
            [
                0
                if assignment[i] == event
                else 10000 + abs(assignment[i][0] - event[0])
                for event in targets
            ]
            for i in indices
        ]
        for row, col in zip(*linear_sum_assignment(cost)):
            assignment[indices[row]] = targets[col]


def repair(assignment, labels, edges, pairs, excluded, rules):
    parent = {child: i for i, child in pairs.items()}
    events = sorted(set(map(tuple, assignment)))
    when = {
        i: events.index(tuple(e))
        for i, e in enumerate(assignment)
        if i not in parent and labels[i][0] not in excluded
    }
    net = defaultdict(set)
    for x, y, _ in edges:
        i, j = parent.get(x, x), parent.get(y, y)
        if i != j and i in when and j in when:
            net[i].add(j)
            net[j].add(i)
    allowed = {(p, n): q for p, n, q, reason in rules.get("starts", []) if reason}

    def protected(t):
        return events[t][1] in (0, 1) or events[t] in allowed

    failures = [row for row in components(when, net) if not protected(row[0])]
    if failures:
        solve(when, events, labels, pairs, net, protected, failures)
    starts = []
    totals = Counter()
    for t, group, _ in components(when, net):
        event = events[t]
        totals[event] += 1
        starts.append([*event, sorted(group)])
        if not protected(t):
            raise ValueError(f"Unsupported group {event} instances {sorted(group)[:8]}")
    for event, count in allowed.items():
        if totals[event] != count:
            raise ValueError(
                f"Expected {count} independent starts at {event}, found {totals[event]}"
            )
    for event, count in totals.items():
        if event[1] == 1 and count > allowed.get(event, 1):
            raise ValueError(f"Unexpected disconnected starts at {event}")
    for i, t in when.items():
        assignment[i] = list(events[t])
        if i in pairs:
            assignment[pairs[i]] = assignment[i]
    return starts


def solve(when, events, labels, pairs, net, protected, failures):
    # Only exchange identical (including suffix, paint and child) instances in one section.
    sections = []
    for p, n in events:
        sections.append((sections[-1] if sections else 0) + (n == 1))
    buckets = defaultdict(list)
    for i, t in when.items():
        if not protected(t):
            key = (
                sections[t],
                *labels[i][:2],
                *(labels[pairs[i]][:2] if i in pairs else ()),
            )
            buckets[key].append(i)
    domains = {i: {t} for i, t in when.items()}
    for row in buckets.values():
        times = {when[i] for i in row}
        for i in row:
            domains[i] = times.copy()
    # Prune slots unreachable even with all duplicates available.
    for _ in range(12):
        earliest = {i: t if protected(t) else len(events) for i, t in when.items()}
        pending = {i for i, t in when.items() if protected(t)}
        while pending:
            i = pending.pop()
            for j in net[i]:
                value = min(
                    (t for t in domains[j] if t >= earliest[i]), default=len(events)
                )
                if value < earliest[j]:
                    earliest[j] = value
                    pending.add(j)
        changed = False
        for i in when:
            possible = {t for t in domains[i] if t >= earliest[i]}
            if not possible:
                raise ValueError(
                    f"No support path at {events[when[i]]} for {labels[i][0]} ({i}). Verify subassembly starts."
                )
            changed |= possible != domains[i]
            domains[i] = possible
        if not changed:
            break
    costs = []
    choices = {}
    rows, cols, values, lower, upper = [], [], [], [], []

    def constraint(terms, lo, hi):
        for col in terms:
            rows.append(len(lower))
            cols.append(col)
            values.append(1)
        lower.append(lo)
        upper.append(hi)

    for i, domain in domains.items():
        choices[i] = {}
        for t in sorted(domain):
            choices[i][t] = len(costs)
            costs.append(0 if when[i] == t else 1 + 0.002 * abs(when[i] - t))
        constraint(choices[i].values(), 1, 1)
    for row in buckets.values():
        for t, q in Counter(when[i] for i in row).items():
            constraint([choices[i][t] for i in row if t in choices[i]], q, q)
    # A component must have an outside contact by its first step, or move later.
    deadline = time.monotonic() + 60
    for _ in range(75):
        for t, group, boundary in failures:
            for i in group:
                terms = [v for u, v in choices[i].items() if u > t] + [
                    v for j in boundary for u, v in choices[j].items() if u <= t
                ]
                constraint(terms, 1, len(terms))
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        matrix = coo_matrix(
            (values, (rows, cols)), shape=(len(lower), len(costs))
        ).tocsr()
        result = milp(
            costs,
            integrality=1,
            bounds=Bounds(0, 1),
            constraints=LinearConstraint(matrix, lower, upper),
            options={"time_limit": min(remaining, 3), "mip_rel_gap": 0.2},
        )
        if result.x is None:
            break
        candidate = {
            i: next(t for t, v in options.items() if result.x[v] > 0.5)
            for i, options in choices.items()
        }
        failures = [row for row in components(candidate, net) if not protected(row[0])]
        if not failures:
            when.update(candidate)
            return
    t, g, _ = failures[0]
    raise ValueError(
        f"Unsupported group at {events[t]} instances {sorted(g)[:8]}. Review section, duplicates or separate start."
    )
