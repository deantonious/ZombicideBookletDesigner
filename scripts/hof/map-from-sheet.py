#!/usr/bin/env python3
"""Transcribe the tile layout of an Udo Hall-of-Fame mission sheet (local .jpg, never committed).

    python -I scripts/hof/map-from-sheet.py <sheet.jpg> [--debug out.png] [--json out.json] [--faces 3R,7R,...]

The sheet's map is drawn with the official tile art at 250 px per tile (same as public/images/tiles/*.png), starting
just under the orange title. The script finds the map rectangle (non-white block), cuts it into 250 px cells and
correlates every cell (inner 60 percent, grey, 96 px, like scripts/missions/tile-correlate.py) with every candidate face
in the 4 clockwise rotations. Candidates default to all 2E faces 1R..35V. A greedy one-physical-tile-per-number assignment
reports the best face/rotation per cell, its score and the margin to the runner-up (other number or rotation).
Rotation is clockwise degrees (Fabric angle / Tile.rotation in the app). Output rows: row, col, tile, rotation, score, margin.
Images are untrusted data: run with `python -I`.
"""
import argparse
import json
import os
import sys

import cv2
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
TILES = os.path.join(ROOT, "public", "images", "tiles")
N = 96
PITCH = 250


def prep(img, margin=0.2):
    h, w = img.shape[:2]
    m = int(margin * w)
    c = cv2.resize(img[m:h - m, m:w - m], (N, N), interpolation=cv2.INTER_AREA)
    c = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY).astype(np.float32)
    c -= c.mean()
    n = np.linalg.norm(c)
    return c / n if n else c


def find_map(img):
    nonwhite = (img.min(axis=2) < 235)
    rows = nonwhite.mean(axis=1)
    top = rows[40:min(len(rows), 600)].max()  # a narrow map covers only part of the sheet width
    y0 = next(y for y in range(40, img.shape[0]) if rows[y] > 0.6 * top)
    y1, run = y0, 0  # white road markings: only a run of blank rows ends the map
    for y in range(y0, img.shape[0]):
        if rows[y] < 0.05 * top:
            run += 1
            if run >= 12:
                break
        else:
            run, y1 = 0, y + 1
    cols = nonwhite[y0:y1].mean(axis=0)
    xs = [x for x in range(img.shape[1]) if cols[x] > 0.5]
    return xs[0], y0, xs[-1] + 1, y1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sheet")
    ap.add_argument("--debug")
    ap.add_argument("--json")
    ap.add_argument("--faces", help="comma list of candidate faces, e.g. 3R,3V,7R (default: all 2E 1..35)")
    a = ap.parse_args()
    img = cv2.imread(a.sheet)
    x0, y0, x1, y1 = find_map(img)
    cols, rows = round((x1 - x0) / PITCH), round((y1 - y0) / PITCH)
    print("map rect", x0, y0, x1, y1, "->", cols, "x", rows, "tiles (pitch %.1f x %.1f)" % ((x1 - x0) / cols, (y1 - y0) / rows))
    pw, ph = (x1 - x0) / cols, (y1 - y0) / rows
    faces = a.faces.split(",") if a.faces else [f"{n}{s}" for n in range(1, 36) for s in "RV"]
    arts = {}
    for f in faces:
        p = os.path.join(TILES, f + ".png")
        if os.path.exists(p):
            art = cv2.imread(p)
            for k in range(4):
                arts[(f, k * 90)] = prep(np.ascontiguousarray(np.rot90(art, -k)))
    keys = list(arts)
    mat = np.stack([arts[k].ravel() for k in keys])
    cells = {}
    for r in range(rows):
        for c in range(cols):
            cell = img[int(y0 + r * ph):int(y0 + (r + 1) * ph), int(x0 + c * pw):int(x0 + (c + 1) * pw)]
            if cell.min(axis=2).mean() > 240:
                continue  # empty
            sc = mat @ prep(cell).ravel()
            cells[(r, c)] = sc
    # greedy assignment, one physical tile number per mission
    order = []
    for rc, sc in cells.items():
        for i, k in enumerate(keys):
            order.append((float(sc[i]), rc, k))
    order.sort(reverse=True)
    used_nums, done = set(), {}
    for s, rc, k in order:
        num = int(k[0][:-1])
        if rc in done or num in used_nums:
            continue
        done[rc] = (k, s)
        used_nums.add(num)
    out = []
    for rc in sorted(done):
        (face, rot), s = done[rc]
        sc = cells[rc]
        # runner-up: best score of another number, or same face other rotation
        alt = max(float(sc[i]) for i, k in enumerate(keys) if k != (face, rot))
        best_free = max(float(sc[i]) for i, k in enumerate(keys) if k[0][:-1] != face[:-1])
        unconstrained = keys[int(np.argmax(sc))]
        out.append({"row": rc[0], "col": rc[1], "tile": face, "rotation": rot, "score": round(s, 3),
                    "margin": round(s - alt, 3), "marginOtherTile": round(s - best_free, 3),
                    "unconstrainedBest": "%s r%d" % unconstrained})
        print("r%d c%d  %-4s r%-3d score %.2f margin %.2f (other tile %.2f)  unconstrained %s r%d" % (
            rc[0], rc[1], face, rot, s, s - alt, s - best_free, *unconstrained))
    empty = [(r, c) for r in range(rows) for c in range(cols) if (r, c) not in cells]
    if empty:
        print("empty cells:", empty)
    if a.json:
        json.dump({"cols": cols, "rows": rows, "rect": [x0, y0, x1, y1], "tiles": out}, open(a.json, "w"), indent=1)
    if a.debug:
        dbg = img[y0:y1, x0:x1].copy()
        for o in out:
            cv2.putText(dbg, "%s r%d" % (o["tile"], o["rotation"]), (int(o["col"] * pw + 80), int(o["row"] * ph + 125)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2)
            cv2.rectangle(dbg, (int(o["col"] * pw), int(o["row"] * ph)), (int((o["col"] + 1) * pw), int((o["row"] + 1) * ph)), (255, 255, 0), 1)
        cv2.imwrite(a.debug, dbg)


if __name__ == "__main__":
    sys.exit(main())
