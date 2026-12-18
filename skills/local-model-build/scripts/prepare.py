"""Collect labelled local evidence for a guided build, without changing the catalog."""

import csv
import gzip
import io
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import pymupdf as fitz
from inference import worker
from PIL import Image, ImageDraw
from run import MODELS

PROJECT = Path(__file__).resolve().parents[3]
GUIDED = PROJECT / "skills/brickplay-import/scripts/guided.py"


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=1))


def read(path):
    return json.loads(path.read_text())


def sheets(root, job, docs):
    editor = []
    for b, (book, doc) in enumerate(zip(job["books"], docs), 1):
        pages = book.get("samples", [1, book["first"], book["last"]])
        for i in range(0, len(pages), 6):
            image = Image.new("RGB", (1440, 960), "white")
            draw = ImageDraw.Draw(image)
            for j, n in enumerate(pages[i : i + 6]):
                page = doc[n - 1]
                scale = min(714 / page.rect.width, 288 / page.rect.height)
                pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale))
                x, y = j % 2 * 720, j // 2 * 320
                image.paste(
                    Image.frombytes("RGB", (pix.width, pix.height), pix.samples),
                    (x, y + 26),
                )
                draw.text(
                    (x + 5, y), f"Book {b} PDF page {n}", fill="black", font_size=21
                )
            path = root / f"book-{b}-{i}.jpg"
            image.save(path, quality=92)
            editor.append(path)
    return editor


def vector(doc, ref):
    image = Image.open(io.BytesIO(doc.extract_image(ref)["image"])).convert("RGB")
    a = np.array(image, float)
    matte = np.median(a[[0, -1, 0, -1], [0, -1, -1, 0]], axis=0)
    mask = np.abs(a - matte).max(2) > 26
    if mask.sum() > 4:
        y, x = np.where(mask)
        a[~mask] = 216
        image = Image.fromarray(
            a[y.min() : y.max() + 1, x.min() : x.max() + 1].astype("uint8")
        )
    return np.array(image.resize((28, 28)), float), np.log(image.width / image.height)


def fragments(page, images, ref, x, y):
    """Compare the original tile and plausible reassemblies of a split part image."""
    im = min(
        (i for i in images if i["xref"] == ref),
        key=lambda i: abs(i["bbox"][0] - x) + abs(i["bbox"][3] - y),
        default=None,
    )
    if not im:
        return []
    a, b, c, d = im["bbox"]
    boxes = [(a, b, c, d)]
    for other in images:
        e, f, g, h = other["bbox"]
        if (abs(e - a) + abs(g - c) < 1.6 and abs(h - b) < 1.1 and f < b - 0.5) or (
            abs(f - b) + abs(h - d) < 1.6 and abs(e - c) < 1.1 and g > c + 0.5
        ):
            boxes.append((a, min(f, b), max(c, g), d))
    result = []
    for box in boxes:
        pix = page.get_pixmap(matrix=fitz.Matrix(4, 4), clip=fitz.Rect(*box))
        if not pix.width or not pix.height:
            continue
        image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        pixels = np.asarray(image.resize((36, 36)), float)
        matte = np.median(pixels[[0, -1, 0, -1], [0, -1, -1, 0]], axis=0)
        mask = np.clip((abs(pixels - matte).max(2) - 9) / 32, 0, 1)
        result.append(
            np.r_[
                ((pixels - 136) * mask[:, :, None]).flatten() / pixels.size,
                mask.flatten() * 72 / mask.size,
                55 * np.log(image.width / image.height),
            ]
        )
    return result


def inventory_rows(page):
    # PDF word extraction can silently truncate element numbers.
    text = {
        (s["text"].strip(), *map(round, s["bbox"][:2]))
        for b in page.get_text("dict", flags=0)["blocks"]
        for line in b.get("lines", [])
        for s in line["spans"]
    }
    amounts = [(x, y, int(t[:-1])) for t, x, y in text if re.fullmatch(r"\d+[x×]", t)]
    for key, x, y in sorted(text):
        if re.fullmatch(r"\d{4,8}", key):
            nearby = [a for a in amounts if abs(a[0] - x) <= 2 and 0 < y - a[1] <= 15]
            if nearby:
                yield key, max(nearby, key=lambda a: a[1])


def inventory(job, docs, scan, root):
    from scipy.spatial.distance import cdist

    number, first, last = job["inventory"]
    doc = docs[number - 1]
    vectors, limits = {}, {}
    tiles, owners = [], []
    for page in doc[first - 1 : last]:
        images = page.get_image_info(xrefs=True)
        for key, (x, y, qty) in inventory_rows(page):
            nearest = min(
                images, key=lambda m: abs(m["bbox"][0] - x) + abs(m["bbox"][3] - y)
            )
            ref = nearest["xref"]
            if ref:
                limits[key] = limits.get(key, 0) + qty
                vectors[key] = vector(doc, ref)
                for tile in fragments(page, images, ref, x, y):
                    tiles.append(tile)
                    owners.append(key)
    if not vectors:
        raise ValueError("No inventory tiles. Check PDF range and quantity labels.")
    save(root / "inventory.json", limits)
    with gzip.open(job["elements"], "rt") as f:
        ids = {
            r["element_id"]: [r["part_num"], int(r["color_id"])]
            for r in csv.DictReader(f)
            if r["element_id"] in vectors
        }
    keys = list(vectors)
    rgb = np.array([v[0] for v in vectors.values()])
    aspect = np.array([v[1] for v in vectors.values()])
    owner = np.array([keys.index(k) for k in owners])
    tiles = np.array(tiles)
    cache = {}
    for row in scan:
        b = row["sourceBook"]
        page = docs[b - 1][row["sourcePage"] - 1]
        images = page.get_image_info(xrefs=True)
        for h in row["heads"]:
            for q in h["items"]:
                k = b, q["ref"]
                if not k[1]:
                    continue
                if k not in cache:
                    a, r = vector(docs[b - 1], k[1])
                    err = abs(rgb - a).mean((1, 2, 3)) + abs(aspect - r) * 35
                    original = err.argmin()
                    choices = fragments(page, images, k[1], q["x"], q["y"])
                    if choices and tiles.size:
                        np.minimum.at(
                            err, owner, cdist(choices, tiles, "cityblock").min(axis=0)
                        )
                    best = list(err.argsort()[:9])
                    if err[best[0]] >= job.get("fragmentThreshold", 28):
                        best = [original] + [i for i in best if i != original]
                    cache[k] = (
                        keys[original],
                        [(keys[i], round(float(err[i]), 2)) for i in best],
                    )
                q["original"], q["matches"] = cache[k]
    return ids


def resolve_job(path):
    job = read(path)
    for k in ("elements", "reference", "ldraw"):
        if k in job:
            job[k] = str((path.parent / job[k]).resolve(strict=True))
    for book in job["books"]:
        book["pdf"] = str((path.parent / book["pdf"]).resolve(strict=True))
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", job["id"]) or job["id"] == "10317":
        raise ValueError("Invalid set ID")
    required = {
        "reference",
        "elements",
        "inventory",
        "ldraw",
        "credits",
        "title",
        "books",
    }
    if not required.issubset(job) or not job["books"]:
        raise ValueError("Incomplete CAD sequencing job. See ADAPTER.md")
    return job


def prepare(path, root):
    job = resolve_job(path)
    save(root / "plan.json", job)
    docs = [fitz.open(b["pdf"]) for b in job["books"]]
    images = sheets(root, job, docs)
    notes = []
    with worker(root, MODELS["inspect"], True) as ask:
        for image in images:
            notes.append(
                ask(
                    image.stem,
                    "Inspect each labeled PDF page. Record bag, minifigure identity, assembly, printed step labels, and which pages are inspection, inventory or blank. Distinguish figures and accessories included at bag openings. Be concise, use PDF positions in black labels.",
                    [image],
                    550,
                )
            )
    (root / "manual.txt").write_text("\n".join(notes))
    guide = root / "guide"
    subprocess.run(
        [sys.executable, GUIDED, "prepare", root / "plan.json", guide], check=True
    )
    scan = read(guide / "scan.json")
    # Some manuals paint the same characters twice at identical positions.
    sys.path.insert(0, str(PROJECT / "scripts"))
    import manual

    class Page:
        def __init__(self, page):
            self.page = page
            self.get_image_info = page.get_image_info

        def get_text(self, *args, **kwargs):
            data = self.page.get_text("rawdict", flags=0)
            for block in data["blocks"]:
                for line in block["lines"]:
                    for span in line["spans"]:
                        chars = dict.fromkeys(
                            (c["c"], *c["origin"]) for c in span["chars"]
                        )
                        span["text"] = "".join(c[0] for c in chars)
                        size = round(span["size"], 1)
                        if size > 27 and span["text"].isdigit():
                            span["size"] = 48
                        if size >= 14 and re.fullmatch(r"\d+x", span["text"]):
                            span["size"] = 22
            return data

    for row in scan:
        b, n = row["sourceBook"], row["sourcePage"]
        book = job["books"][b - 1]
        page = Page(docs[b - 1][n - 1])
        data = next(
            manual.scan([page], 1, 1, book.get("stepSize", 26), book.get("qtySize", 8))
        )
        row.update(heads=data["heads"], reps=data["reps"], bag=data["bag"])
    ids = inventory(job, docs, scan, root)
    save(root / "elements.json", ids)
    save(root / "scan.json", scan)
    (root / "credits.txt").write_text(job["credits"])
    if "reference" in job:
        os.environ.update(BRICK_MODEL=job["reference"], LDRAW_ARCHIVE=job["ldraw"])
        import ld

        parts = []

        def walk(name, color, transform, parent):
            if not ld.group(name):
                parts.append(
                    dict(
                        group=parent,
                        part=[name, color, *transform[:3].flatten().tolist()],
                    )
                )
                return
            if name in parent:
                raise ValueError("Cyclic model")
            for step in ld.steps(name):
                for k, c, m in step:
                    walk(k, color if c == 16 else c, transform @ m, parent + [name])

        walk(ld.entry, 16, np.eye(4), [])
        save(root / "parts.json", parts)
    else:
        save(root / "parts.json", [])
    print(
        "Ready",
        len(scan),
        "pages",
        len(ids),
        "elements",
        len(read(root / "parts.json")),
        "placements",
    )


if __name__ == "__main__":
    path, root = map(lambda s: Path(s).resolve(), sys.argv[1:])
    root.mkdir(parents=True)
    prepare(path, root)
