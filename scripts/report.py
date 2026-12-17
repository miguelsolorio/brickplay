"""Package the PDF thumbnails, WebGL step views and placement evidence for local review."""

from provenance import check
from collections import Counter
from pathlib import Path
from base64 import b64encode
import json


def read(name):
    return json.loads(Path(name).read_text())


def picture(name):
    return "data:image/webp;base64," + b64encode(Path(name).read_bytes()).decode()


model = read("public/build.json")
proof = check(model)
summary = Counter(x for page in proof for r in page for x in r)
audit = read("tmp/audit.json")
solid = read("tmp/solid.json")
notes = {
    12: "Reversed the first pair so the yellow slope is under the approaching plate.",
    27: "One tool pack supplies loose tools on pages 27 and 31.",
    29: "Placed the base plate before its first Technic brick.",
    31: "These tools come from the pack on page 27. Raised the loose oil can to clear the tray wall.",
    36: "Moved the corner plates after the central plate assembly.",
    40: "Step 21 continues onto page 41.",
    41: "Finish and attach the assembly started on page 40.",
    42: "Step 22 continues onto page 43.",
    43: "Finish and attach the assembly started on page 42.",
    65: "Changed the dark gray 2 × 8 plate to color 72.",
    77: "Used a second 1 × 8 rail plate above the badge, matching the two rail callouts.",
    78: "Temporary supports are positioned under the bumper and removed on page 226.",
    86: "The assembled universal joint moves as one item.",
    111: "Added the missing round plate.",
    157: "Used the open stud shown in the printed callout.",
    159: "Removed an element already placed in step 277.",
    206: "Excluded five tires pictured with the bag from the step count.",
    221: "Recolored the towball pin red.",
    222: "Recolored the towball pin red.",
    226: "Remove both temporary supports.",
    227: "Reuse the supports as two units in the extinguisher.",
    228: "Place the bushing before inserting the blue pin.",
    231: "Excluded the bag illustration from the quantity. The second registration tile is set aside. Refer to the diagram for its sticker.",
    235: "Flexible wire path reconstructed.",
    236: "Removed a duplicate half pin.",
    240: "Version comparison.",
    241: "Version comparison.",
    257: "Place both connectors before the outside red axles.",
    285: "Added a missing clip. Check the flexible line against the illustration.",
    286: "Pin-to-socket fits generate strong overlap signals. Check the orientation in the diagram.",
    290: "Previously built accessories attach as units.",
    291: "Previously built accessories attach as units. Adjusted the oil can in the mounted toolbox. Check loose tools, straps and cables.",
    292: "Two wide black slopes under the number plate. The alternate tile is set aside.",
    298: "Moved the four wedge plates outside the center plate, clearing the interpenetration.",
    301: "Two wide black slopes under the number plate. The alternate tile is set aside.",
}
for p in (61, 124, 129, 142, 155, 197):
    notes[p] = "Both halves of the preassembled hinge move together."
for r, pg, rows in zip(audit, model, proof):
    p = r["page"]
    assert pg["page"] == p
    r["note"] = notes.get(p, "")
    r["flags"] = [x for x in solid["clashes"] if x[3][0] == p]
    r["starts"] = [x for x in solid["free"] if x[0] == p]
    r["events"] = []
    for i, (ev, origin) in enumerate(zip(pg["events"], rows)):
        r["events"].append(
            dict(
                n=ev["n"],
                title=ev.get("label")
                or ev.get("action")
                or ("Attach" if ev.get("join") else ""),
                parts=ev["parts"],
                origin=origin,
            )
        )
    if any(e["n"] and e["n"] not in r["steps"] for e in r["events"]):
        assert p in [41, 43, 79, 100]
out = Path("output")
out.mkdir(exist_ok=True)
(out / "Brickplay-Audit.json").write_text(
    json.dumps(dict(summary=summary, pages=audit), indent=1)
)
for r in audit:
    r["diagram"] = picture(f"public/thumb/{r['page']}.webp")
    for i, e in enumerate(r["events"]):
        e["image"] = picture(f"tmp/poses/{r['page']}-{i}.webp")
template = Path("scripts/report.html").read_text()
(out / "Brickplay-Audit.html").write_text(
    template.replace("/*RECORDS*/", json.dumps(audit))
    .replace("CAD_TOTAL", str(summary["CAD"]))
    .replace("PLACEMENTS", str(sum(summary.values())))
    .replace("SIGNALS", str(len(solid["clashes"])))
)
print(summary)
