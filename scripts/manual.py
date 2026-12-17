"""Read printed heading and quantity positions, preserving PDF image references."""

import pymupdf as fitz, sys, json, re, math
from pathlib import Path


def scan(doc, first, last, step_size=26, qty_size=8, images=True):
    for p in range(first, last + 1):
        pg = doc[p - 1]
        imgs = pg.get_image_info(xrefs=True) if images else []
        spans = {}
        for b in pg.get_text("dict", flags=0)["blocks"]:
            for line in b.get("lines", []):
                for sp in line["spans"]:
                    text = sp["text"].strip()
                    x, y, *_ = sp["bbox"]
                    spans[text, round(sp["size"], 1), round(x), round(y)] = sp
        heads = []
        quantities = []
        reps = []
        bag = None
        for text, size, x, y in spans:
            if abs(size - step_size) < 0.4 and text.isdigit():
                heads.append(dict(n=int(text), x=x, y=y, items=[]))
            if size >= 42 and text.isdigit():
                bag = int(text)
            if re.fullmatch(r"\d+x", text):
                if size >= 20:
                    reps.append(int(text[:-1]))
                if abs(size - qty_size) > 0.4:
                    continue

                def cost(im):
                    a, b, c, d = im["bbox"]
                    return abs(a - x) + abs(d - y - 1) + max(0, 6 - (d - b)) * 2

                near = min(imgs, key=cost, default=None)
                quantities.append(
                    dict(
                        q=int(text[:-1]),
                        x=x,
                        y=y,
                        ref=near["xref"] if near else None,
                        dist=round(cost(near), 1) if near else None,
                        box=[round(z, 2) for z in near["bbox"]] if near else None,
                    )
                )
        heads.sort(key=lambda h: h["n"])
        if quantities and not heads:
            heads = [dict(n=0, x=0, y=0, items=[])]
        for q in quantities:

            def cost(h):
                dx = q["x"] - h["x"]
                dy = h["y"] - q["y"]
                return (
                    abs(dx) * 0.52
                    + abs(dy - 20)
                    + max(0, -dx - 1) * 4
                    + max(0, 12 - dy) * 5
                )

            min(heads, key=cost)["items"].append(q)
        yield dict(page=p, bag=bag, reps=reps, heads=heads)


if __name__ == "__main__":
    doc = fitz.open(sys.argv[1])
    out = Path("tmp/scan.json")
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(list(scan(doc, 12, 306))))
