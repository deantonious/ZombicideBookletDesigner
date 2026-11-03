#!/usr/bin/env python3
"""Review sheet for the tokens of Classic missions: original page map (left) next to the app render with the CURRENT tokens (right).

    python -I scripts/missions/token-review.py [--out DIR] [--pitch 220] classic-a03 classic-a40 ...
    (no ids: every classic mission; default out = scripts/missions/work/token-review, git-ignored)

Per mission writes DIR/<id>.png and prints the token list of the final library (detected + token-fixes, read from
src/data/missionLibrary.generated.ts, i.e. run `npm run missions:build` first after editing a fix file).

Coordinates (the same ones token-fixes/<id>.json uses): library world units, 128 per tile, origin = top-left corner of tile (0,0)
of the mission map (gridX 0 / gridY 0). x grows right, y down; rotation = clockwise degrees. The grid is drawn on both halves:
thin line every 0.25 tile (32 units), bold line every tile (128), labels in units at every 0.5 tile on the top/left edges
(tile index + units on the bold lines). Right half: numbers next to each token = the index of the printed list.
Third-party page art: always run with `python -I`.
"""
import importlib.util
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

sys.stdout.reconfigure(encoding="utf8")
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
LIB = os.path.join(ROOT, "src", "data", "missionLibrary.generated.ts")
IMG = os.path.join(ROOT, "public", "images")
GRID = 128
MARGIN = 0.25


def load_module(name, fname):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, fname))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def library_record(text, mid):
    i = text.index('\n  {\n    "id": "%s"' % mid)
    obj, _ = json.JSONDecoder().raw_decode(text, i + 1 + 2)
    return obj


def paste_rgba(canvas, rgba, cx, cy):
    """Alpha-composite `rgba` (H,W,4 uint8) centred on (cx, cy) of the BGR canvas."""
    h, w = rgba.shape[:2]
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(canvas.shape[1], x0 + w), min(canvas.shape[0], y0 + h)
    if X0 >= X1 or Y0 >= Y1:
        return
    src = rgba[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
    a = src[:, :, 3:4].astype(np.float32) / 255
    dst = canvas[Y0:Y1, X0:X1].astype(np.float32)
    canvas[Y0:Y1, X0:X1] = (src[:, :, :3] * a + dst * (1 - a)).astype(np.uint8)


def rot_cw(rgba, deg):
    """Clockwise rotation of an RGBA image by `deg` degrees (enlarged canvas)."""
    deg %= 360
    if deg % 90 == 0:
        return np.ascontiguousarray(np.rot90(rgba, -(deg // 90)))
    h, w = rgba.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), -deg, 1.0)
    c, s = abs(M[0, 0]), abs(M[0, 1])
    nw, nh = int(h * s + w * c) + 1, int(h * c + w * s) + 1
    M[0, 2] += nw / 2 - w / 2
    M[1, 2] += nh / 2 - h / 2
    return cv2.warpAffine(rgba, M, (nw, nh), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))


_img_cache = {}


def png(folder_names, name):
    if name not in _img_cache:
        for d in folder_names:
            f = os.path.join(IMG, d, name + ".png")
            if os.path.exists(f):
                a = np.array(Image.open(f).convert("RGBA"))
                a[:, :, :3] = a[:, :, [2, 1, 0]]  # RGB -> BGR
                _img_cache[name] = a
                break
        else:
            _img_cache[name] = None
    return _img_cache[name]


def draw_grid(img, pitch, M, cols, rows, minx_off=0.0):
    """Grid in library coordinates: origin (0,0) at pixel (M, M)."""
    H, W = img.shape[:2]
    font = cv2.FONT_HERSHEY_SIMPLEX
    for q in range(int(-MARGIN * 4), int(cols * 4 + MARGIN * 4) + 1):
        t = q / 4
        px = int(round(M + t * pitch))
        if not 0 <= px < W:
            continue
        whole = q % 4 == 0
        col = (0, 0, 255) if whole else (200, 160, 0)
        ov = img.copy()
        cv2.line(ov, (px, 0), (px, H - 1), col, 2 if whole else 1)
        cv2.addWeighted(ov, 0.5 if whole else 0.3, img, 0.5 if whole else 0.7, 0, img)
        if q % 2 == 0:
            lab = "%d" % round(t * GRID) if not whole else "t%d:%d" % (int(t), round(t * GRID))
            cv2.putText(img, lab, (px + 2, 11), font, 0.36, (0, 0, 0), 2)
            cv2.putText(img, lab, (px + 2, 11), font, 0.36, (255, 255, 255) if not whole else (0, 0, 200), 1)
    for q in range(int(-MARGIN * 4), int(rows * 4 + MARGIN * 4) + 1):
        t = q / 4
        py = int(round(M + t * pitch))
        if not 0 <= py < H:
            continue
        whole = q % 4 == 0
        col = (0, 0, 255) if whole else (200, 160, 0)
        ov = img.copy()
        cv2.line(ov, (0, py), (W - 1, py), col, 2 if whole else 1)
        cv2.addWeighted(ov, 0.5 if whole else 0.3, img, 0.5 if whole else 0.7, 0, img)
        if q % 2 == 0:
            lab = "%d" % round(t * GRID) if not whole else "t%d:%d" % (int(t), round(t * GRID))
            cv2.putText(img, lab, (2, py - 2), font, 0.36, (0, 0, 0), 2)
            cv2.putText(img, lab, (2, py - 2), font, 0.36, (255, 255, 255) if not whole else (0, 0, 200), 1)


def review(mid, lib_text, det, outdir, pitch):
    m = library_record(lib_text, mid)
    rec = json.load(open(os.path.join(HERE, "raw", mid + ".json"), encoding="utf8"))
    cols, rows = rec["mapGrid"]
    minx = min(t["gridX"] for t in rec["tiles"])
    miny = min(t["gridY"] for t in rec["tiles"])
    M = int(round(MARGIN * pitch))
    W, H = int(round(cols * pitch)) + 2 * M, int(round(rows * pitch)) + 2 * M

    # LEFT: page picture in library coordinates (block corner = tile (minx, miny))
    full, p0, (ox, oy) = det.map_image(rec)
    f = pitch / p0
    full = cv2.resize(full, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
    ox, oy = int(round(ox * f)), int(round(oy * f))
    left = np.full((H, W, 3), 255, np.uint8)
    px, py = M - ox - int(round(minx * pitch)), M - oy - int(round(miny * pitch))
    X0, Y0 = max(0, px), max(0, py)
    X1, Y1 = min(W, px + full.shape[1]), min(H, py + full.shape[0])
    if X1 > X0 and Y1 > Y0:
        left[Y0:Y1, X0:X1] = full[Y0 - py:Y1 - py, X0 - px:X1 - px]

    # RIGHT: app tile art + tokens
    right = np.full((H, W, 3), 255, np.uint8)
    for t in m["tiles"]:
        a = png(["tiles"], t["tileName"])
        if a is None:
            continue
        a = cv2.resize(a, (int(round(pitch)), int(round(pitch))), interpolation=cv2.INTER_AREA)
        a = rot_cw(a, t.get("rotation", 0))
        paste_rgba(right, a, M + (t["gridX"] + 0.5) * pitch, M + (t["gridY"] + 0.5) * pitch)
    toks = m.get("tokens", [])
    for i, t in enumerate(toks):
        a = png(["tokens", "objectives"], t["tokenName"])
        cx, cy = M + t["x"] / GRID * pitch, M + t["y"] / GRID * pitch
        if a is None:
            cv2.circle(right, (int(cx), int(cy)), 6, (255, 0, 255), -1)
            continue
        k = t.get("scale", 0.2) * a.shape[1] / GRID * pitch / a.shape[1]
        b = cv2.resize(a, (max(1, int(round(a.shape[1] * k))), max(1, int(round(a.shape[0] * k)))), interpolation=cv2.INTER_AREA)
        paste_rgba(right, rot_cw(b, t.get("rotation", 0)), cx, cy)
    draw_grid(left, pitch, M, cols, rows)
    draw_grid(right, pitch, M, cols, rows)
    for i, t in enumerate(toks):
        cx, cy = int(M + t["x"] / GRID * pitch), int(M + t["y"] / GRID * pitch)
        cv2.circle(right, (cx, cy), 2, (0, 0, 255), -1)
        s = str(i)
        cv2.putText(right, s, (cx + 4, cy - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 3)
        cv2.putText(right, s, (cx + 4, cy - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (200, 0, 160), 1)
    bar = np.full((22, 2 * W + 6, 3), 255, np.uint8)
    cv2.putText(bar, "%s  %s   LEFT: original page   RIGHT: app render, %d tokens (units: 128/tile, origin = tile (0,0) corner)" % (mid, m.get("title", "").encode("ascii", "replace").decode(), len(toks)),
                (4, 15), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1)
    sheet = np.vstack([bar, np.hstack([left, np.full((H, 6, 3), 90, np.uint8), right])])
    os.makedirs(outdir, exist_ok=True)
    out = os.path.join(outdir, mid + ".png")
    cv2.imwrite(out, sheet)
    print("== %s  %s  (grid %dx%d, %d tokens) -> %s" % (mid, m.get("title", ""), cols, rows, len(toks), out))
    for i, t in enumerate(toks):
        print("  %2d %-52s x=%7.1f y=%7.1f rot=%3d scale=%s" % (i, t["tokenName"], t["x"], t["y"], t.get("rotation", 0), t.get("scale")))
    return out


def main():
    args = sys.argv[1:]
    outdir = os.path.join(HERE, "work", "token-review")
    pitch = 220
    ids = []
    i = 0
    while i < len(args):
        if args[i] == "--out":
            outdir = args[i + 1]
            i += 2
        elif args[i] == "--pitch":
            pitch = int(args[i + 1])
            i += 2
        else:
            ids.append(args[i])
            i += 1
    det = load_module("detect_classic", "detect-classic-tokens.py")
    text = open(LIB, encoding="utf8").read()
    if not ids:
        ids = sorted(os.path.basename(f)[:-5] for f in os.listdir(os.path.join(HERE, "raw")) if f.startswith("classic-") and f.endswith(".json") and f != "classic-manual.json")
    for mid in ids:
        review(mid, text, det, outdir, pitch)


if __name__ == "__main__":
    main()
