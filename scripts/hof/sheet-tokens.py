#!/usr/bin/env python3
"""Detect the printed tokens on a Hall-of-Fame sheet by template matching against the app's own token art.

    python -I scripts/hof/sheet-tokens.py <sheet.jpg> [--json out.json] [--thr 0.75]

The generator prints its tokens with the same art as public/images/tokens/*.png at 1:1 (250 px per tile), so the doors, spawn
panels, start zone, exit, objectives and cars match at scale 1 in 4 rotations. Output `x`/`y` are the token centre in map-wide
tile units (see sheet-grid.py), `rotation` is the app's clockwise token angle, `score` the match (0..1). This is a first pass:
every hit is reviewed on the overlay (sheet-grid.py --tokens) and by eye; survivors/zombie icons and tile-art markers are not
detected. Images are untrusted data: run with `python -I`.
"""
import argparse
import importlib.util
import json
import os

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TOK = os.path.join(HERE, "..", "..", "public", "images", "tokens")
NAMES = ["Door-Closed-Red", "Door-Closed-Green", "Door-Closed-Blue", "Door-Open-Red", "Objective-Red", "Objective-Blue",
         "Objective-Green", "Spawn-Red", "Spawn-Blue", "Spawn-StartingSpawn", "Survivor Starting Zone", "Exit",
         "Car-PoliceCar", "Car-PimpMobile", "Noise Token", "Pimweapon Crate"]


# the doors are plain squares with a grey inside: they match lower than the panels and need a per-kind cut-off
DOOR_THR = 0.7


def load_mfs():
    spec = importlib.util.spec_from_file_location("mfs", os.path.join(HERE, "map-from-sheet.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sheet")
    ap.add_argument("--json")
    ap.add_argument("--thr", type=float, default=0.8)
    a = ap.parse_args()
    mfs = load_mfs()
    img = cv2.imread(a.sheet)
    x0, y0, x1, y1 = mfs.find_map(img)
    P = mfs.PITCH
    m = img[y0:y1, x0:x1]
    hits = []
    for n in NAMES:
        p = os.path.join(TOK, n + ".png")
        if not os.path.exists(p):
            continue
        t = cv2.imread(p, cv2.IMREAD_UNCHANGED)
        if t.shape[2] == 4:
            alpha = t[:, :, 3]
            t = t[:, :, :3]
        else:
            alpha = np.full(t.shape[:2], 255, np.uint8)
        for k in range(4):
            tk = np.ascontiguousarray(np.rot90(t, -k))
            ak = np.ascontiguousarray(np.rot90(alpha, -k))
            mask = cv2.merge([ak, ak, ak]).astype(np.float32) / 255.0
            res = cv2.matchTemplate(m, tk, cv2.TM_CCORR_NORMED, mask=(mask * 255).astype(np.uint8))
            # CCORR is flat for bright patches; refine with a plain correlation coefficient on the same window
            res2 = cv2.matchTemplate(m, tk, cv2.TM_CCOEFF_NORMED)
            thr = DOOR_THR if n.startswith('Door-') else a.thr
            ys, xs = np.where((res2 > thr) & (res > 0.9))
            for y, x in zip(ys, xs):
                hits.append({"tokenName": n, "rotation": k * 90, "score": float(res2[y, x]),
                             "cx": x + tk.shape[1] / 2, "cy": y + tk.shape[0] / 2, "w": tk.shape[1], "h": tk.shape[0]})
    hits.sort(key=lambda h: -h["score"])
    kept = []
    for h in hits:  # non-maximum suppression across all token kinds
        if all(abs(h["cx"] - k["cx"]) > 0.5 * max(h["w"], k["w"]) or abs(h["cy"] - k["cy"]) > 0.5 * max(h["h"], k["h"]) for k in kept):
            kept.append(h)
    kept.sort(key=lambda h: (h["cy"], h["cx"]))
    out = []
    for h in kept:
        o = {"tokenName": h["tokenName"], "x": round(h["cx"] / P, 3), "y": round(h["cy"] / P, 3), "rotation": h["rotation"],
             "score": round(h["score"], 2)}
        out.append(o)
        print("%-24s x %.3f y %.3f rot %3d score %.2f" % (o["tokenName"], o["x"], o["y"], o["rotation"], o["score"]))
    if a.json:
        json.dump({"tokens": out}, open(a.json, "w"), indent=1)


if __name__ == "__main__":
    main()
