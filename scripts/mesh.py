"""Turn the MPD and LDraw references into reusable indexed geometry."""

from ld import *
import gzip
from collections import defaultdict


@lru_cache(None)
def mesh(k):
    faces, colors, edges = [], [], []
    inv = cw = False
    children = []
    for line in read(k):
        if line.startswith("0 BFC"):
            s = line.split()
            if "INVERTNEXT" in s:
                inv = True
            if "CW" in s or "CCW" in s:
                cw = "CW" in s
        elif line.startswith("1 "):
            r, c, m = ref(line)
            children.append((r, c, m, inv))
            inv = False
        elif line[0] in "234" and line[1:2].isspace():
            tok = line.split()
            pts = np.array(tok[2 : 2 + int(tok[0]) * 3], float).reshape(-1, 3)
            if tok[0] == "2":
                edges.append(pts)
                continue
            for ids in [[0, 1, 2], [0, 2, 3]] if tok[0] == "4" else [[0, 1, 2]]:
                faces.append(pts[ids[::-1] if cw else ids])
                colors.append(int(tok[1]))
    f = [np.array(faces).reshape(-1, 3, 3)]
    col = [np.array(colors, dtype=np.int32)]
    e = [np.array(edges).reshape(-1, 2, 3)]
    for r, c, m, inv in children:
        xyz, cl, edge = mesh(r)
        t = m[:3, :3].T
        q = xyz @ t + m[:3, 3]
        if inv != (np.linalg.det(t) < 0):
            q = q[:, ::-1]
        f.append(q)
        col.append(np.where(cl == 16, c, cl))
        e.append(edge @ t + m[:3, 3])
    return np.concatenate(f), np.concatenate(col), np.concatenate(e)


def index(f, c):
    norm = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0])
    size = np.linalg.norm(norm, axis=1)
    ok = size > 0.000001
    norm = norm[ok] / size[ok, None]
    coords = f[ok].reshape(-1, 3).round(3)
    n = norm.repeat(3, axis=0)
    groups = defaultdict(dict)
    ids = np.empty(len(n), dtype="int32")
    i = 0
    for j, (p, v, col) in enumerate(
        zip(
            map(tuple, coords.tolist()),
            map(tuple, n.round(4).tolist()),
            c[ok].repeat(3).tolist(),
        )
    ):
        g = groups[p, col]
        if v not in g:
            g[v] = i
            i += 1
        ids[j] = g[v]
    pos = np.empty((i, 3))
    normal = np.empty((i, 3))
    cols = np.empty(i, dtype="<u2")
    pos[ids] = coords
    normal[ids] = n
    cols[ids] = c[ok].repeat(3)
    for g in groups.values():
        if len(g) < 2:
            continue
        keys = list(g)
        for v, id in g.items():
            near = [w for w in keys if v[0] * w[0] + v[1] * w[1] + v[2] * w[2] > 0.77]
            if len(near) > 1:
                normal[id] = tuple(map(sum, zip(*near)))
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    return (
        pos.astype("<f4"),
        np.rint(normal * 127).astype("i1"),
        cols,
        ids.astype("<u4"),
    )


def bake(dest):
    part_set = {
        k
        for page in json.load(open(dest / "build.json"))
        for event in page["events"]
        for k, *_ in event["parts"]
    }
    if not custom:
        files["wire.dat"] = lines(Path("scripts/wire.dat"))
    palette = {}
    for l in lines(root / "ldraw/LDConfig.ldr"):
        if l.startswith("0 !COLOUR "):
            s = l.split()
            palette[int(s[4])] = [
                s[2].replace("_", " "),
                s[6],
                int(s[s.index("ALPHA") + 1]) if "ALPHA" in s else 255,
            ]
    out = bytearray()
    items = {}
    for k in sorted(part_set):
        if not (k in files or (root / "ldraw/parts" / k).exists()):
            raise ValueError(
                "Missing part " + k + ". Supply --ldraw with the complete library."
            )
        f, c, e = mesh(k)
        pos, n, cols, idx = index(f, c)
        assert len(pos), k
        if len(idx) > 90000:
            print(k, len(idx))
        name = " ".join(read(k)[0][2:].split()).strip("~_=")
        items[k] = [name, len(pos), len(idx), len(e), len(out)]
        for arr in (pos, n, cols, idx, e.astype("<f4")):
            out.extend(arr.tobytes())
            out.extend(bytes(-len(out) % 4))
    (dest / "mesh.pack").write_bytes(gzip.compress(out, compresslevel=5, mtime=0))
    (dest / "parts.json").write_text(json.dumps(dict(items=items, colors=palette)))
    print(len(items), "shapes baked")
    return items


if __name__ == "__main__":
    bake(Path("public"))
