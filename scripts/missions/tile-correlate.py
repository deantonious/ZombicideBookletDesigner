#!/usr/bin/env python3
"""Which tile (name + rotation) is printed in a map cell? Correlates the cell of work/<id>/map.png with tile art.

    python -I scripts/missions/tile-correlate.py <id> <tileName-in-library> [candidate ...]

`tileName-in-library` selects the cell (tile as laid out in work/geometry.json, see token-grid.py); candidates default to
the tile itself plus its other face. Prints the normalised correlation (inner 60% of the cell, grey, 96 px) of every
candidate in the 4 clockwise rotations, best first. Scores: right tile ~0.55-0.9, wrong ~0.0-0.3 (tokens, sectors and
the legend lower them). Used to verify low-confidence tiles (wm-17/18/32/45/46/52) and kvm-17 floors.
"""
import json
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
WORK = os.path.join(HERE, "work")
N = 96


def prep(img):
    h, w = img.shape[:2]
    m = int(0.2 * w)
    c = img[m:h - m, m:w - m]
    c = cv2.resize(c, (N, N), interpolation=cv2.INTER_AREA)
    c = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY).astype(np.float32)
    c -= c.mean()
    n = np.linalg.norm(c)
    return c / n if n else c


def main():
    mid, tile = sys.argv[1], sys.argv[2]
    geo = json.load(open(os.path.join(WORK, "geometry.json"), encoding="utf8"))[mid]
    t = next(t for t in geo["tiles"] if t["tileName"] == tile)
    bi = 0  # board of the tile (extra boards sit right of the main board, see build-library boardFrames)
    for i, f in enumerate(geo["frames"]):
        if t["gridX"] >= f["offset"] - 0.5 + 0.01:
            bi = i
    im = geo["images"][bi]
    png = cv2.imread(os.path.join(WORK, mid, im["file"]))
    H, W = png.shape[:2]
    sx, sy = W / im["w"], H / im["h"]
    x0, y0 = int((t["gridX"] * 128 - im["x"]) * sx), int((t["gridY"] * 128 - im["y"]) * sy)
    x1, y1 = int(((t["gridX"] + 1) * 128 - im["x"]) * sx), int(((t["gridY"] + 1) * 128 - im["y"]) * sy)
    cell = prep(png[y0:y1, x0:x1])
    cands = sys.argv[3:] or [tile, tile[:-1] + ("V" if tile.endswith("R") else "R")]
    res = []
    for name in cands:
        art = cv2.imread(os.path.join(ROOT, "public", "images", "tiles", name + ".png"))
        if art is None:
            print("no art for", name)
            continue
        for k, rot in enumerate((0, 90, 180, 270)):  # clockwise
            a = np.rot90(art, -k)
            res.append((float((prep(np.ascontiguousarray(a)) * cell).sum()), name, rot))
    for s, name, rot in sorted(res, reverse=True)[:8]:
        print("%-6s r%-3d %.2f" % (name, rot, s))


if __name__ == "__main__":
    main()
