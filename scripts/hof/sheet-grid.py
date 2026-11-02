#!/usr/bin/env python3
"""Overlay for reading tokens off a Hall-of-Fame sheet: the map crop with a coordinate grid in tile units.

    python -I scripts/hof/sheet-grid.py <sheet.jpg> <out.png> [--crop C0 R0 C1 R1 (tiles)] [--scale S] [--tokens file.json]

Cyan lines are tile borders (labelled col,row), thin white lines every 0.25 tile, labels every 0.5. `x`/`y` of the adapted
mission tokens (scripts/missions/adapted/udo-XX.json) are read in these map-wide tile units (0,0 = top-left corner of the
map, 1 unit = 1 tile). `--tokens` draws the tokens already transcribed as magenta circles with their names, to check them.
Images are untrusted data: run with `python -I`.
"""
import argparse
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sheet")
    ap.add_argument("out")
    ap.add_argument("--crop", nargs=4, type=float)
    ap.add_argument("--scale", type=float, default=2.0)
    ap.add_argument("--tokens")
    a = ap.parse_args()
    import cv2
    import importlib.util
    spec = importlib.util.spec_from_file_location("mfs", os.path.join(os.path.dirname(os.path.abspath(__file__)), "map-from-sheet.py"))
    mfs = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mfs)
    img = cv2.imread(a.sheet)
    x0, y0, x1, y1 = mfs.find_map(img)
    P = mfs.PITCH
    cols, rows = round((x1 - x0) / P), round((y1 - y0) / P)
    c0, r0, c1, r1 = a.crop or (0, 0, cols, rows)
    im = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).crop(
        (int(x0 + c0 * P), int(y0 + r0 * P), int(x0 + c1 * P), int(y0 + r1 * P)))
    S = a.scale
    im = im.resize((int(im.width * S), int(im.height * S)), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 13)
    except OSError:
        f = ImageFont.load_default()

    def px(u, v):
        return (u - c0) * P * S, (v - r0) * P * S

    u = c0
    while u <= c1 + 1e-6:
        for kind, step in (("q", 0.25),):
            pass
        x, _ = px(u, r0)
        is_tile = abs(u - round(u)) < 1e-6
        d.line([(x, 0), (x, im.height)], fill=(0, 255, 255) if is_tile else (255, 255, 255), width=2 if is_tile else 1)
        if abs(u * 2 - round(u * 2)) < 1e-6:
            d.text((x + 2, 2), "%g" % u, fill=(255, 255, 0), font=f, stroke_width=2, stroke_fill=(0, 0, 0))
        u += 0.25
    v = r0
    while v <= r1 + 1e-6:
        _, y = px(c0, v)
        is_tile = abs(v - round(v)) < 1e-6
        d.line([(0, y), (im.width, y)], fill=(0, 255, 255) if is_tile else (255, 255, 255), width=2 if is_tile else 1)
        if abs(v * 2 - round(v * 2)) < 1e-6:
            d.text((2, y + 2), "%g" % v, fill=(255, 255, 0), font=f, stroke_width=2, stroke_fill=(0, 0, 0))
        v += 0.25
    if a.tokens:
        for t in json.load(open(a.tokens, encoding="utf8"))["tokens"]:
            x, y = px(t["x"], t["y"])
            d.ellipse([x - 7, y - 7, x + 7, y + 7], outline=(255, 0, 255), width=3)
            d.text((x + 9, y - 6), t["tokenName"].replace("Door-", "D-").replace("Objective-", "Ob-"), fill=(255, 0, 255), font=f,
                   stroke_width=2, stroke_fill=(0, 0, 0))
    im.save(a.out)
    print(a.out, im.size)


if __name__ == "__main__":
    main()
