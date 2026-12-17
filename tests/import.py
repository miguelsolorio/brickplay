"""Run against a disposable copy of the built web app."""

from pathlib import Path
import subprocess, json, sys, shutil, pymupdf as fitz

dest = Path("tmp/import-test")
if dest.exists():
    shutil.rmtree(dest)
shutil.copytree("dist", dest)
pdf = Path("tmp/fixture.pdf")
doc = fitz.open()
pages = json.load(open("public/build.json"))[:2]
source = ["0 FILE fixture.ldr"]
for p in pages:
    pg = doc.new_page(width=750, height=490)
    from PIL import Image

    Image.open("public/pages/" + str(p["page"]) + ".webp").save("tmp/page.png")
    pg.insert_image(pg.rect, filename="tmp/page.png")
    for i, e in enumerate(p["events"]):
        x = i * 160 + 10
        pg.insert_text((x, 84), str(e["n"]), fontsize=26, render_mode=3)
        for j, (k, c, *t) in enumerate(e["parts"]):
            pg.insert_text((x + j * 20, 65), "1x", fontsize=8, render_mode=3)
            source.append(
                " ".join(
                    map(
                        str,
                        [
                            1,
                            c,
                            *t[3::4],
                            *[v for idx, v in enumerate(t) if idx % 4 != 3],
                            k,
                        ],
                    )
                )
            )
        source.append("0 STEP")
doc.save(pdf)
model = Path("tmp/matched.mpd")
model.write_text("\n".join(source))
base = [sys.executable, "scripts/import_manual.py", str(pdf), "--public", str(dest)]
subprocess.run(base + ["--id", "paper", "--diagrams"], check=True)
subprocess.run(
    base + ["--id", "model", "--model", str(model), "--check-fits"], check=True
)
assert (
    json.load(open(dest / "sets/model/build.json"))[0]["events"] == pages[0]["events"]
)
wrong = Path("tmp/wrong.mpd")
wrong.write_text("\n".join(source[:1] + source[2:]))
failed = subprocess.run(
    base + ["--model", str(wrong), "--id", "wrong"], capture_output=True
)
assert failed.returncode and b"printed vs" in failed.stderr
assert not (dest / "sets/wrong").exists()
print("Rejected mismatched pairing")
