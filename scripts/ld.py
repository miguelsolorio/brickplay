from pathlib import Path
import numpy as np, json, zipfile, os
from collections import Counter
from functools import lru_cache

root = zipfile.Path(os.getenv("LDRAW_ARCHIVE", "data/ldraw.zip"))
source = Path(os.getenv("BRICK_MODEL", "data/10317.mpd"))
custom = "BRICK_MODEL" in os.environ


def key(s):
    if custom:
        return s.lower().replace("\\", "/").strip()
    return (
        s.lower()
        .replace("\\", "/")
        .replace("10317-1 - ", "@")
        .replace("submodel ", "")
        .replace(".ldr", "")
        .strip()
    )


files = {}


def lines(p):
    return [
        l.strip()
        for l in p.read_text(encoding="utf-8-sig", errors="replace").splitlines()
        if l.strip()
    ]


content = lines(source)
cur = None
if not any(l.startswith("0 FILE ") for l in content):
    cur = key(source.name)
    files[cur] = []
for l in content:
    if l.startswith("0 FILE "):
        cur = key(l[7:])
        files[cur] = []
    elif l == "0 NOFILE":
        cur = None
    elif cur is not None:
        files[cur].append(l)
entry = next(iter(files))


def read(k):
    if k not in files:
        for folder in ("parts", "p"):
            p = root / "ldraw" / folder / k
            if p.exists():
                files[k] = lines(p)
                break
    if k not in files:
        raise ValueError(
            "Missing LDraw component " + k + ". Supply a complete library with --ldraw."
        )
    return files[k]


def ref(l):
    x = l.split(None, 14)
    m = np.eye(4)
    m[:3, 3] = list(map(float, x[2:5]))
    m[:3, :3] = np.array(x[5:14], float).reshape(3, 3)
    return key(x[14]), int(x[1]), m


def group(k):
    if custom:
        return k in files and not k.endswith(".dat")
    return (
        k.startswith("@")
        and not k.endswith(".dat")
        and not k.startswith(("@rubber", "@shock", "@rope", "@string"))
    )


def steps(k):
    result = [[]]
    for line in read(k):
        if line.startswith("1 "):
            result[-1].append(ref(line))
        elif line == "0 STEP" or line.startswith("0 ROTSTEP"):
            result.append([])
    return result


def leaves(k, c=16, m=np.eye(4)):
    if not group(k):
        return [(k, c, m)]
    return [
        part
        for st in steps(k)
        for r, d, t in st
        for part in leaves(r, c if d == 16 else d, m @ t)
    ]
