"""Compile a page-indexed timeline from the instruction headings and MPD."""

from ld import *
from copy import deepcopy

pages = json.loads(Path("scripts/pages.json").read_text())[11:306]
I = np.eye(3)
right = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]])
front = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]])
back = np.diag([-1, 1, -1])


def pose(x, y, z, rot=I):
    t = np.eye(4)
    t[:3, 3] = [x, y, z]
    t[:3, :3] = rot
    return t


def brick(k, x, y, z, rot=I, c=378):
    return (str(k) + ".dat", c, pose(x, y, z, rot))


def expand(name):
    return {
        i: [a for r, c, m in s for a in leaves(r, c, m)]
        for i, s in enumerate(steps(name), 1)
    }


main = expand("@defender")
main[279].pop(0)  # already fitted on step 277
main[155].append(brick(6141, 110, -160, -170, I, 71))
main[437].append(("wire.dat", 0, steps("@defender")[436][0][2]))
main[438].pop(2)  # identical white half-pins
main[540].append(brick(26047, 30, -82, -424, [[0, 0, 1], [1, 0, 0], [0, 1, 0]], 71))
# Temporary supports under the front bumper later become the fire extinguisher.
main[91] = leaves("@41", 16, pose(-60, 8, -320)) + leaves("@42", 16, pose(60, 8, -320))
jack = expand("@jack")
# Callout and inset corrections, indexed by the main printed step.
jack[1].reverse()
for n, source, target, color in [
    (60, "3034", "3034", 72),
    (90, "3460", "4510", 0),
    (274, "6141", "85861", 0),
    (412, "66906", "66906", 4),
    (413, "66906", "66906", 4),
]:
    main[n] = [
        (target + ".dat", color, m) if k == source + ".dat" else (k, c, m)
        for k, c, m in main[n]
    ]
# Build the central plate before adding the corner plates.
main[13] = main[13][2:] + main[13][:2]
# Insert the blue pin into the bushing. On page 257 both sockets precede
# the two outer red axles, unlike the paired connectors on page 252.
main[419][0], main[419][1] = main[419][1], main[419][0]
main[481][4], main[481][5] = main[481][5], main[481][4]
# Set the second registration tile aside, as in the lower-right panel on p. 231.
for k, c, t in deepcopy(main[422]):
    t[0, 3] = -290
    main[422].append((k, c, t))
v8 = expand("@v8 engine")
toolbox = expand("@toolbox")
toolbox[8][0], toolbox[8][1] = toolbox[8][1], toolbox[8][0]
# Rest the loose oil can higher in the tray to clear the panel. Apply
# the same local adjustment to the copy on the rack (turned 180 degrees).
for k, c, t in toolbox[10]:
    if k == "604548.dat":
        t[:3, 3] += [-0.65, -5.85, 0]
can = expand("@jerrican")
can[8], can[9] = can[8][:2], can[8][2:]


def alt(bulge):
    # The displayed spare wheel is replaced with a closed bonnet.
    plate = [brick(3710, 0, -62, z, front, 0) for z in [-360, -368]]
    plate += [brick(2431, 0, -62, -376, front, 15)]
    plate += [brick(85984, x, -42, -352, front, 0) for x in (-20, 20)]
    plate += [brick(2431, 206, -62, -376, front, 15)]
    sides = [
        brick(37352, side * 150, -168, z, right if side < 0 else right.T)
        for side in [-1, 1]
        for z in (-120, 120, 360)
    ]
    s = {1: plate if bulge else sides, 2: sides if bulge else plate}
    for i in range(3, 14):
        s[i] = deepcopy(main[444 + i])
    s[3] = (
        deepcopy(main[447])
        if bulge
        else [brick("3068b", x, -192, -140) for x in (-100, 100)]
    )
    if not bulge:
        s[3] += [brick(87079, x, -192, -140) for x in (-40, 40)]
    s[4][0] = brick("3245c", 0, -178, -220, [[-1, 0, 0], [0, 0, 1], [0, 1, 0]])
    s[6].pop()
    if not bulge:
        for n in (6, 9):
            for k, c, t in s[n]:
                if k in ("32952.dat", "87087.dat"):
                    t[:3, :3] = t[:3, :3] @ back
    s[14] = []
    if bulge:
        s[15] = [brick(3032, 0, -196, -240, I, 71), brick(87079, 0, -204, -240)]
        s[16] = [brick(87079, 0, -204, z) for z in (-280, -200)]
        # The wing plates extend past the front and back of the 4 x 6 plate.
        s[17] = [
            brick(24299, -40, -196, -300, right),
            brick(24307, -40, -196, -180, right),
            brick("41769a", 20, -196, -300, right.T),
            brick("41770a", 20, -196, -180, right.T),
        ]
        s[18] = [
            brick(15068, x, -188, z, right if x < 0 else right.T)
            for x in [-60, 60]
            for z in [-280, -240, -200]
        ]
        s[19] = []
    return s


a = alt(True)
b = alt(False)


def section(p):
    return next(
        name
        for limit, name in [
            (15, "High-lift jack"),
            (19, "V8 engine"),
            (20, "Pickaxe & shovel"),
            (21, "Hammer & axe"),
            (22, "Sand plates"),
            (25, "Jerry cans"),
            (31, "Toolbox"),
            (39, "Chassis"),
            (55, "Suspension"),
            (64, "Side rails"),
            (72, "Rear bumper"),
            (81, "Front bumper"),
            (94, "Steering"),
            (104, "Cabin & seats"),
            (116, "Front fenders"),
            (120, "Dashboard"),
            (130, "Doors"),
            (137, "Windshield"),
            (173, "Rear body"),
            (175, "Rear seats"),
            (193, "Roof"),
            (205, "Windows & roof"),
            (223, "Axles & steering"),
            (226, "Wheels"),
            (231, "Body details"),
            (239, "Turbo diesel engine"),
            (241, "Choose a version"),
            (248, "Expedition hood"),
            (264, "Roof rack"),
            (274, "Roof platform"),
            (278, "Ladder & side steps"),
            (281, "Snorkel"),
            (289, "Front winch"),
            (291, "Expedition gear"),
            (299, "Bulge hood · A"),
            (306, "Sleek hood · B"),
        ]
        if p <= limit
    )


def encode(pieces):
    return [[k, c, *t[:3, :].round(6).ravel().tolist()] for k, c, t in pieces]


for pg in pages:
    p = pg["page"]
    pg["title"] = section(p)
    pg["events"] = []

    def step(n, pieces, **options):
        # Indices that travel with the previous item as one preassembled element.
        linked = []
        for i in range(1, len(pieces)):
            if i - 1 not in linked and {pieces[i - 1][0], pieces[i][0]} == {
                "2429.dat",
                "2430.dat",
            }:
                linked.append(i)
        if n == 109 and p == 86:
            linked = [2, 3]
        if n == 418 and p == 227:
            linked = [11, 13]
        if linked:
            options["linked"] = linked
        if p == 231:
            options["spare"] = 2
        if p in [292, 301]:
            options["spare"] = len(pieces) - 1
        pg["events"].append(dict(n=n, parts=encode(pieces), **options))

    if p in (20, 21, 22):
        names = {
            20: ["@pickaxe", "@shovel"],
            21: ["@hammer", "@axe"],
            22: ["@sand plate"] * 2,
        }[p]
        for i, name in enumerate(names):
            step(0, leaves(name, 16, pose((i - 0.5) * (144 if p == 20 else 96), 0, 0)))
    if p in (240, 241):
        step(
            0,
            [],
            action="Compare versions",
            check=[423, 444] if p == 240 else [421, 444],
        )
    if p in (41, 43):
        n = 21 if p == 41 else 22
        step(n, main[n][7:])
        step(n, [], join=n)
    if p == 79:
        step(92, [], action="Check alignment", check=[77, 91])
    if p == 100:
        step(124, [], join=124)
    for n in pg["steps"]:
        if p < 32:
            if 23 <= p <= 25:
                pieces = [
                    (k, c, pose(x, 0, 0) @ m) for x in (-44, 44) for k, c, m in can[n]
                ]
            else:
                pieces = (jack if p < 16 else v8 if p < 20 else toolbox)[n]
            step(
                n,
                pieces,
                **(
                    {"join": 5}
                    if p == 14 and n == 11
                    else {"action": "Check engine", "check": [1, 13]}
                    if n == 14
                    else {}
                ),
            )
        elif p >= 292:
            pieces = (a if p < 300 else b)[n]
            step(n, pieces, **({"join": 4 if n == 14 else 15} if n in [14, 19] else {}))
        elif n in (21, 22):
            step(n, main[n][:7])
        elif n == 417:
            step(n, [], action="Remove supports", remove=91)
        elif n in [552, 553]:
            for r, c, t in steps("@defender")[n - 1]:
                group_parts = leaves(r, c, t)
                if r == "@toolbox":
                    for k, _, m in group_parts:
                        if k == "604548.dat":
                            m[:3, 3] += t[:3, :3] @ [-0.65, -5.85, 0]
                step(
                    n,
                    group_parts,
                    batch=group(r),
                    label=r[1:].title() if group(r) else "",
                )
        else:
            joins = {
                12: 7,
                36: 27,
                47: 38,
                76: 58,
                92: 77,
                114: 95,
                140: 129,
                148: 141,
                160: 149,
                168: 161,
                176: 171,
                190: 186,
                194: 178,
                207: 203,
                211: 195,
                218: 212,
                225: 220,
                246: 242,
                250: 228,
                257: 251,
                272: 264,
                291: 287,
                293: 275,
                300: 294,
                316: 309,
                334: 330,
                345: 339,
                375: 368,
                377: 351,
                378: 317,
                389: 379,
                411: 392,
                443: 423,
                459: 448,
                480: 471,
                487: 483,
                494: 489,
                514: 496,
                515: 460,
                522: 517,
                528: 523,
                549: 544,
                551: 530,
            }
            if n == 386:
                step(n, [], action="Check axle", check=[379, 385])
            else:
                step(n, main[n], **({"join": joins[n]} if n in joins else {}))
    assert pg["events"], pg
    assert all(e["parts"] or "join" in e or "action" in e for e in pg["events"]), pg
    del pg["section"]
    # Use the supplied callout count, including sets of tools sold as one item.
    for e in pg["events"]:
        for k, c, *m in e["parts"]:
            assert (
                k in files or k == "wire.dat" or (root / "ldraw/parts" / k).exists()
            ), k
Path("public/build.json").write_text(json.dumps(pages, separators=(",", ":")))
print(len(pages), sum(len(p["steps"]) for p in pages))
