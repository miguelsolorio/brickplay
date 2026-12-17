"""Screen the assembled model for interpenetration and isolated placements."""

from mesh import mesh
from ld import files, lines, np, json, Path, custom
from ctypes import CDLL, c_void_p, c_int
from itertools import product
from scipy.ndimage import maximum_filter, minimum_filter
import subprocess, sys

if not custom:
    files["wire.dat"] = lines(Path("scripts/wire.dat"))
Path("tmp").mkdir(exist_ok=True)
subprocess.run(
    [
        "c++",
        "-std=c++17",
        "-O3",
        "-shared",
        "-fPIC",
        "scripts/raster.cpp",
        "-o",
        "tmp/raster.so",
    ],
    check=True,
)
raster = CDLL("tmp/raster.so").raster
raster.argtypes = [c_void_p, c_int, c_void_p, c_void_p]
raster.restype = None
scale = 1.55


def solid(part):
    k, c, *a = part
    t = np.array(a).reshape(3, 4)
    f = (mesh(k)[0] @ t[:, :3].T + t[:, 3]) / scale - [0.261, 0.392, 0.684]
    low = np.floor(f.min((0, 1))).astype(int) - 2
    high = np.ceil(f.max((0, 1))).astype(int) + 3
    shape = (high - low).astype("i")
    samples = np.zeros(shape[::-1], "B")
    faces = np.ascontiguousarray(f - low, "f")
    raster(faces.ctypes.data, len(f), shape.ctypes.data, samples.ctypes.data)
    mask = samples.transpose() >= 2
    return (
        low,
        high,
        mask,
        maximum_filter(mask, size=3),
        minimum_filter(mask, size=3),
        int(mask.sum()),
    )


def slices(low, high, origin):
    return tuple(map(slice, low - origin, high - origin))


def audit(pages):
    bricks = []
    cells = {}
    results = []
    intersections = []
    adj = []
    for pg in pages:
        p = pg["page"]
        route = pg.get("route") or next(
            r
            for end, r in [
                (15, 1),
                (19, 2),
                (20, 3),
                (21, 4),
                (22, 5),
                (25, 6),
                (31, 7),
                (239, 8),
                (291, 9),
                (299, 10),
                (306, 11),
            ]
            if p <= end
        )
        for ev in pg["events"]:
            n = ev["n"]
            if route == 8 and n == 417 and p == 226:
                bricks = [b for b in bricks if b[0][1] != 91]
            for i, part in enumerate(ev["parts"]):
                k, c, *a = part
                item = [p, n, i, k]
                if route != "import" and (
                    k.startswith("@642") or i >= ev.get("spare", len(ev["parts"]))
                ):
                    continue
                s = solid(part)
                lo, hi, m, d, e, vol = s
                candidates = []
                # Only test earlier parts sharing a voxel grid cell. Preserve their
                # input order so the review stays comparable across revisions.
                nearby = set()
                for cell in product(*(range(a // 44, (b - 1) // 44 + 1) for a, b in zip(lo, hi))):
                    entries = cells.setdefault(cell, [])
                    nearby.update(entries)
                    entries.append(len(bricks))
                for idx in sorted(nearby):
                    name, r, b = bricks[idx]
                    if r != route and not (r == 8 and route in (9, 10, 11)):
                        continue
                    l = np.maximum(lo, b[0])
                    h = np.minimum(hi, b[1])
                    if np.any(l >= h):
                        continue
                    x = slices(l, h, lo)
                    y = slices(l, h, b[0])
                    near = np.count_nonzero(d[x] & b[3][y])
                    if not near:
                        continue
                    candidates.append(name)
                    adj.append([item, name, int(near)])
                    clash = np.count_nonzero(m[x] & b[2][y])
                    if clash > 6:
                        deep = np.count_nonzero(e[x] & b[2][y]) + np.count_nonzero(
                            m[x] & b[4][y]
                        )
                        score = clash / max(1, min(vol, b[5]))
                        if deep >= 4 or score > 0.015:
                            intersections.append(
                                [float(round(score, 3)), int(clash), int(deep), item, name]
                            )
                if not candidates:
                    results.append(item)
                bricks.append((item, route, s))
    return dict(clashes=sorted(intersections, reverse=True), free=results, adj=adj)


if __name__ == "__main__":
    data = audit(json.load(open("public/build.json")))
    Path("tmp/solid.json").write_text(json.dumps(data, default=int))
    print(len(data["free"]), len(data["clashes"]), len(data["adj"]))
