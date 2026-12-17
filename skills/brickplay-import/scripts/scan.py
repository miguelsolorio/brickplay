"""Inspect a PDF using the current Brickplay scanner, without changing the library."""

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

if not Path("scripts/import_manual.py").is_file():
    raise SystemExit("Run from the Brickplay project root with .venv/bin/python.")
sys.path.insert(0, str(Path("scripts").resolve()))
from manual import fitz, scan

cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument("pdf", type=Path)
cli.add_argument("--first", type=int, default=1)
cli.add_argument("--last", type=int)
cli.add_argument("--step-size", type=float, default=26)
cli.add_argument("--qty-size", type=float, default=8)
args = cli.parse_args()

with fitz.open(args.pdf) as pdf:
    last = args.last if args.last is not None else len(pdf)
    if not 1 <= args.first <= last <= len(pdf):
        cli.error(f"Choose pages within 1 through {len(pdf)}")
    font_sizes = {"digits": Counter(), "quantities": Counter()}
    pages = []
    for row in scan(pdf, args.first, last, args.step_size, args.qty_size, images=False):
        page = row["page"]
        for block in pdf[page - 1].get_text("dict", flags=0)["blocks"]:
            for line in block.get("lines", []):
                for span in line["spans"]:
                    text = span["text"].strip()
                    size = round(span["size"], 1)
                    if text.isdigit():
                        font_sizes["digits"][size] += 1
                    elif re.fullmatch(r"\d+[x×]", text):
                        font_sizes["quantities"][size] += 1
        steps = [
            [head["n"], sum(item["q"] for item in head["items"])]
            for head in row["heads"]
        ]
        pages.append(dict(page=page, step_and_quantity=steps, repeats=row["reps"]))
    matches = [p["page"] for p in pages if any(n for n, q in p["step_and_quantity"])]
    print(json.dumps(dict(
        pdf_pages=len(pdf),
        frequent_font_sizes_pt={k: dict(v.most_common(8)) for k, v in font_sizes.items()},
        first_detected_heading_page=matches[0] if matches else None,
        last_detected_heading_page=matches[-1] if matches else None,
        pages=pages,
    ), ensure_ascii=False))
