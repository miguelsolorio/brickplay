"""Generate Alpine Lodge's five figure batches in LDraw units (+Y down).

Coordinates are poses for the Brickplay display, relative to each figure's
feet. Use parts' connection points rather than imported mesh origins.
"""
import json

import numpy as np


def rotation(axis, degrees):
    angle = np.deg2rad(degrees)
    c, s = np.cos(angle), np.sin(angle)
    i, j = (axis + 1) % 3, (axis + 2) % 3
    r = np.eye(3)
    r[i, i] = r[j, j] = c
    r[i, j], r[j, i] = -s, s
    return r


def unit(v):
    return v / np.linalg.norm(v)


def shaft(axis, front):
    """Align a tool's Y axis with a grip while orienting its blade along Z."""
    y = unit(axis)
    x = unit(np.cross(y, front))
    return np.column_stack((x, y, np.cross(x, y)))


class Figure:
    def __init__(self, base, facing, shirt, pants, hair, hair_color, *, child=False,
                 sleeves=None, gloves=14, collar=None):
        self.origin = np.array(base)
        self.orientation = rotation(1, facing)
        self.parts = []
        self.shoulder = -56 if child else -72
        self.sleeves = sleeves if sleeves is not None else shirt
        self.gloves = gloves
        if child:
            self.add("41879a", pants, [0, -24, 0])
        else:
            self.add("3815", pants, [0, -40, 0])
            for leg in (3816, 3817):
                self.add(leg, pants, [0, -28, 0])
        self.add(973, shirt, [0, self.shoulder, 0])
        rise = 0
        if collar:
            part, color, rise = collar
            self.add(part, color, [0, self.shoulder, 0])
        head = [0, self.shoulder - 24 - rise, 0]
        self.add("3626cp01", 14, head)
        self.add(hair, hair_color, head)

    def add(self, part, color, offset, orientation=np.eye(3)):
        position = self.origin + self.orientation @ offset
        transform = np.column_stack((self.orientation @ orientation, position))
        self.parts.append([f"{part}.dat", color, *transform.round(6).ravel().tolist()])

    def arm(self, side, elevation, twist=0):
        # 3818/3819 shoulder instructions and the mirrored wrist bore in
        # s/3818s01. The hand pin runs along +Z, into the lower arm.
        r = rotation(2, -side * 9.782) @ rotation(0, elevation)
        pivot = np.array([side * 15.552, self.shoulder + 9, 0])
        self.add(3818 if side < 0 else 3819, self.sleeves, pivot, r)
        wrist = pivot + r @ [side * 5, 18.9, -9.9]
        h = r @ rotation(0, 45) @ rotation(2, twist)
        self.add(3820, self.gloves, wrist, h)
        # 3820.dat documents the grip axis and centre separately from the pin.
        return wrist + h @ [0, -0.8229, -9.8948], h @ [0, 0.968148, 0.25038]

    def event(self, label, page, spares=0):
        event = dict(n=0, batch=True, action=label, parts=self.parts, placeOn=page)
        if spares:
            event["spare"] = len(self.parts) - spares
        return event


def figures():
    # Book 1 pp. 8 and 82. The pilot helmet and goggles are an alternate
    # headpiece. The owner stands next to the snowmobile in the last diagram.
    owner = Figure([-265, 0, -172], -25, 71, 28, 11256, 71)
    owner.arm(-1, -6)
    owner.arm(1, -30)
    owner.add(30171, 70, [51, -20, 0])
    owner.add(30170, 72, [51, -12, 0])

    # Book 1 pp. 37 and 82. The child wears the beanie in the pond display.
    child = Figure([-609, -19.7325, 76], -22.5, 212, 272, 90541, 30,
                   child=True, collar=(25376, 4, 2.5))
    child.arm(-1, -5)
    grip, axis = child.arm(1, -15, -91.13)
    stick = shaft(axis, [0, 0, -1])
    child.add(93559, 15, grip + 10 * stick[:, 1], stick)
    child.add(98138, 1, [-36, -8, -70])
    child.add(3277, 308, [-52, -18.4, 14])

    # Book 2 pp. 5, 38, 55 and 163. Introduce each figure separately from
    # the numbered construction steps sharing its manual page.
    host = Figure([-106, 0, -151], -22, 28, 379, 2514, 70)
    host.arm(-1, 0)
    host.arm(1, -52)

    visitor = Figure([209, 0, -181], 32, 19, 379, 62711, 0, sleeves=15)
    visitor.arm(-1, -12)
    grip, axis = visitor.arm(1, -28, 90)
    normal = unit(np.cross(axis, [0, 1, 0]))
    case = np.column_stack((axis, np.cross(normal, axis), normal))
    visitor.add(4449, 70, grip + 0.8 * case[:, 1], case)

    skier = Figure([370, -3, -119], 36, 321, 4, 21268, 70,
                   sleeves=15, gloves=72, collar=(2524, 70, 2))
    for side in (-1, 1):
        skier.add(90509, 322, [side * 10, 0, 0])
        grip, axis = skier.arm(side, -26, 180)
        pole = shaft(-axis, [0, 0, 1])
        # Both tips stand on the snow, three units below the ski deck.
        distance = (3 - grip[1]) / pole[1, 1]
        skier.add(90540, 15, grip - (60 - distance) * pole[:, 1], pole)

    return {
        1: owner.event("Snowmobile driver and alternate helmet", 75, 2),
        30: child.event("Hockey player and alternate hair", 75, 1),
        76: host.event("Lodge host", 234),
        109: visitor.event("Guest with suitcase", 234),
        126: skier.event("Skier with backpack", 234),
    }


if __name__ == "__main__":
    print(json.dumps(figures(), indent=1))
