"""Add a private manual, optionally paired with a step-ordered MPD, to Brickplay."""

from pathlib import Path
from tempfile import TemporaryDirectory
import argparse, os, json, re, hashlib, shutil
from manual import scan, fitz
from PIL import Image


def write(p, obj):
    p.write_text(json.dumps(obj, indent=1))


def compile_model(args, rows, dest):
    os.environ["BRICK_MODEL"] = str(args.model)
    if args.ldraw:
        os.environ["LDRAW_ARCHIVE"] = str(args.ldraw)
    import ld
    from mesh import bake

    # Resolve nested MPD instances in assembly coordinates and preserve file order.
    steps = [s for s in ld.steps(ld.entry) if s]
    groups = []
    for st in steps:
        parts = []
        for k, c, m in st:
            for part, color, t in ld.leaves(k, c, m):
                if (
                    color == 16
                    or not ld.np.isfinite(t).all()
                    or abs(ld.np.linalg.det(t[:3, :3])) < 1e-6
                ):
                    raise ValueError(
                        f"Invalid transform or unresolved colour for {part}"
                    )
                if not re.fullmatch(r"[a-z0-9_+./ -]+", part):
                    raise ValueError("Unexpected part name " + part)
                parts.append([part, color, *t[:3].round(6).ravel().tolist()])
        groups.append(parts)
    # A hand-authored map lists printed step numbers in order, one array per PDF page.
    mapping = json.loads(args.map.read_text()) if args.map else {}
    if args.map and set(mapping) != {str(row["page"]) for row in rows}:
        raise ValueError("The map must contain all selected PDF page numbers")
    offset = 0
    for row in rows:
        numbers = mapping.get(str(row["page"]), row["steps"])
        if not all(type(n) == int and n >= 0 for n in numbers):
            raise ValueError("Use integer step labels")
        events = []
        for i, n in enumerate(numbers):
            if offset >= len(groups):
                raise ValueError(
                    f"Missing model step for page {row['page']}, label {n}"
                )
            parts = groups[offset]
            offset += 1
            if not parts:
                raise ValueError("Empty submodel")
            if not args.map:
                qty = sum(q["q"] for q in row["heads"][i]["items"])
                if qty != len(parts):
                    raise ValueError(
                        f"Page {row['page']}, step {n}: {qty} printed vs {len(parts)} CAD parts. Review the pairing and supply --map."
                    )
            events.append(dict(n=n, parts=parts))
        if args.map:
            row["title"] = (
                (
                    "Step "
                    + str(numbers[0])
                    + ("–" + str(numbers[-1]) if len(numbers) > 1 else "")
                )
                if numbers
                else "Page " + str(row["page"])
            )
        row.update(
            steps=numbers,
            events=events or [dict(n=0, parts=[], action="Inspect diagram")],
            pieces=sum(len(e["parts"]) for e in events),
        )
    if offset != len(groups) or offset == 0:
        raise ValueError(
            f"Matched {offset} of {len(groups)} model steps. Supply a page-to-step --map."
        )
    if not rows[0]["pieces"]:
        raise ValueError("Set --first to the page with the first model step")
    write(dest / "build.json", rows)
    bake(dest)
    if args.check_fits:
        from solid import audit

        screen = audit(rows)
        write(dest / "fit-review.json", screen)
        print(len(screen["clashes"]), "overlap signals. See fit-review.json")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("pdf", type=Path)
    for field in ["model", "ldraw", "map"]:
        cli.add_argument("--" + field, type=Path)
    cli.add_argument("--id")
    cli.add_argument("--title")
    cli.add_argument("--first", type=int, default=1)
    cli.add_argument("--last", type=int)
    cli.add_argument("--step-size", type=float, default=26)
    cli.add_argument("--qty-size", type=float, default=8)
    cli.add_argument("--replace", action="store_true")
    cli.add_argument("--diagrams", action="store_true")
    cli.add_argument(
        "--check-fits",
        action="store_true",
        help="Screen imported meshes for possible intersections",
    )
    cli.add_argument("--public", type=Path, default=Path("public"))
    a = cli.parse_args()
    number = re.search(r"(?<!\d)\d{4,7}(?!\d)", a.pdf.stem)
    digest = hashlib.sha256(a.pdf.read_bytes()).hexdigest()
    ident = a.id or (number[0] if number else digest[:10])
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", ident) or ident == "10317":
        cli.error(
            "Choose a unique --id using letters, digits, hyphen or underscore. The built-in Defender is reserved."
        )
    if not a.model and not a.diagrams:
        a.model = next(
            (
                p
                for base in [a.pdf, Path("data") / ident]
                for ext in [".mpd", ".ldr"]
                if (p := base.with_suffix(ext)).is_file()
            ),
            None,
        )
    if a.diagrams:
        a.model = None
    doc = fitz.open(a.pdf)
    last = a.last or len(doc)
    if not 1 <= a.first <= last <= len(doc):
        cli.error("Page range outside PDF")
    catalog = a.public / "library.json"
    lib = json.loads(catalog.read_text()) if catalog.exists() else []
    target = a.public / "sets" / ident
    if (target.exists() or any(e["id"] == ident for e in lib)) and not a.replace:
        cli.error("ID exists. Use --replace to update this set.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as tmp:
        dest = Path(tmp) / "book"
        dest.mkdir()
        rows = list(
            scan(doc, a.first, last, a.step_size, a.qty_size, images=bool(a.model))
        )
        for r in rows:
            r.update(
                steps=[h["n"] for h in r["heads"] if h["n"]],
                route="import",
                title="Page " + str(r["page"]),
                pieces=0,
                events=[dict(n=0, parts=[], action="Read diagram")],
            )
            if r["steps"]:
                r["title"] = (
                    "Step "
                    + str(r["steps"][0])
                    + ("–" + str(r["steps"][-1]) if len(r["steps"]) > 1 else "")
                )
        if a.model:
            compile_model(a, rows, dest)
        else:
            write(dest / "build.json", rows)
        for folder in ["thumb", "pages"]:
            (dest / folder).mkdir()
        for r in rows:
            pg = doc[r["page"] - 1]
            s = 1800 / max(pg.rect.width, pg.rect.height)
            pix = pg.get_pixmap(matrix=fitz.Matrix(s, s), colorspace=fitz.csRGB)
            im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            name = str(r["page"]) + ".webp"
            im.save(dest / "pages" / name, quality=92, method=3)
            im.thumbnail((460, 460))
            im.save(dest / "thumb" / name, quality=84)
        record = dict(
            id=ident,
            title=a.title or a.pdf.stem,
            mode="3d" if a.model else "diagram",
            first=a.first,
            last=last,
            end=last,
            revision=digest[:12]
            + (hashlib.sha256(a.model.read_bytes()).hexdigest()[:12] if a.model else "")
            + f"-{a.first}-{last}",
        )
        lib = [e for e in lib if e["id"] != ident] + [record]
        write(Path(tmp) / "index.json", lib)
        backup = Path(tmp) / "old"
        if target.exists():
            target.rename(backup)
        try:
            dest.rename(target)
            (Path(tmp) / "index.json").replace(catalog)
        except Exception:
            if target.exists():
                shutil.rmtree(target)
            if backup.exists():
                backup.rename(target)
            raise
    print(f"Installed {record['mode']} guide at /?set={ident} ({len(rows)} pages).")
    if a.model:
        print(
            "Verify the CAD coordinates and order against the diagrams before using for construction."
        )
    else:
        print(
            "Diagrams only. Add a step-ordered MPD or LDR using --model and --replace to enable 3D."
        )


if __name__ == "__main__":
    main()
