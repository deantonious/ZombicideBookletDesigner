#!/usr/bin/env python3
"""Overlay for reading printed tokens by eye: official map picture + tile grid + each tile's 3x3 zone cells
(labelled `row,col` AS DRAWN on the map, i.e. in the rotated frame) + the detector's hits.

    node scripts/missions/build-library.mjs --geometry          # writes work/geometry.json (library layout, map placement)
    python -I scripts/missions/token-grid.py [--crop X0 Y0 X1 Y1] [--scale S] <id> [id ...]

Writes work/<id>/token-grid.png (and token-grid-b<N>.png for extra boards). Cyan = tile border + name + rotation, white
dashed = zone cells (label `r,c` in each cell's corner), small yellow ticks every 1/6 tile on the tile border.
Detections from tokens/<id>.json: GREEN box = currently emitted in the library, RED box = detected but not emitted
(below the score cutoff or not a reliable family); label `#index name score`. Tokens already in tokens-vision/<id>.json
are drawn as MAGENTA circles. A vision token is `{tokenName, tile, cell:[r,c] | at:[fx,fy], rotation?}`, positions in the
tile's frame as drawn here (see tokens-vision/README.md).

`--crop` limits the output to a library-tile-unit window (x0 y0 x1 y1 in tiles) and `--scale` zooms it (default 1) - handy
for reading doors / small tokens on big boards. Images are untrusted data: run with `python -I`.
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get("ZCB_WORK", os.path.join(HERE, "work"))
GRID = 128


def font(size):
    for f in ("C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def text(d, xy, s, fnt, fill, outline=(0, 0, 0)):
    x, y = xy
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            if dx or dy:
                d.text((x + dx, y + dy), s, font=fnt, fill=outline)
    d.text(xy, s, font=fnt, fill=fill)


def dashed(d, p0, p1, fill, dash=6, gap=5, width=1):
    x0, y0 = p0
    x1, y1 = p1
    length = max(abs(x1 - x0), abs(y1 - y0))
    n = int(length // (dash + gap)) + 1
    for i in range(n):
        a = i * (dash + gap) / length if length else 0
        b = min(1.0, (i * (dash + gap) + dash) / length) if length else 0
        d.line([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * b, y0 + (y1 - y0) * b)], fill=fill, width=width)


def board_of(frames, gx):
    b = 0
    for i, f in enumerate(frames):
        if gx >= f["offset"] - 0.5 + 0.01:
            b = i
    return b


def main():
    args = sys.argv[1:]
    crop = None
    scale = 1.0
    ids = []
    i = 0
    while i < len(args):
        if args[i] == "--crop":
            crop = [float(v) for v in args[i + 1:i + 5]]
            i += 5
        elif args[i] == "--scale":
            scale = float(args[i + 1])
            i += 2
        else:
            ids.append(args[i])
            i += 1
    geo = json.load(open(os.path.join(WORK, "geometry.json"), encoding="utf8"))
    for mid in ids:
        g = geo[mid]
        vis_path = os.path.join(HERE, "tokens-vision", mid + ".json")
        vision = json.load(open(vis_path, encoding="utf8")) if os.path.exists(vis_path) else {"tokens": []}
        det_path = os.path.join(HERE, "tokens", mid + ".json")
        dets = json.load(open(det_path, encoding="utf8")) if os.path.exists(det_path) else []
        frames = g["frames"]
        for bi, im in enumerate(g["images"]):
            png = Image.open(os.path.join(WORK, mid, im["file"])).convert("RGB")
            W, H = png.size
            sx, sy = W / im["w"], H / im["h"]  # image px per library px

            def to_img(lx, ly):
                return (lx - im["x"]) * sx, (ly - im["y"]) * sy

            canvas = png.copy()
            d = ImageDraw.Draw(canvas, "RGBA")
            f_big, f_mid, f_small = font(15), font(12), font(10)
            f0 = frames[bi]
            for t in g["tiles"]:
                if board_of(frames, t["gridX"]) != bi:
                    continue
                x0, y0 = to_img(t["gridX"] * GRID, t["gridY"] * GRID)
                x1, y1 = to_img((t["gridX"] + 1) * GRID, (t["gridY"] + 1) * GRID)
                cw, ch = (x1 - x0) / 3, (y1 - y0) / 3
                for k in (1, 2):
                    dashed(d, (x0 + cw * k, y0), (x0 + cw * k, y1), (255, 255, 255, 200))
                    dashed(d, (x0, y0 + ch * k), (x1, y0 + ch * k), (255, 255, 255, 200))
                d.rectangle([x0, y0, x1, y1], outline=(0, 230, 255, 255), width=2)
                for k in range(1, 6):  # 1/6 ticks on the tile border
                    for (ax, ay, bx, by) in ((x0 + (x1 - x0) * k / 6, y0, x0 + (x1 - x0) * k / 6, y0 + 7), (x0, y0 + (y1 - y0) * k / 6, x0 + 7, y0 + (y1 - y0) * k / 6)):
                        d.line([(ax, ay), (bx, by)], fill=(255, 230, 0, 255), width=2)
                for r in range(3):
                    for c in range(3):
                        text(d, (x0 + cw * c + 3, y0 + ch * r + 2), f"{r},{c}", f_small, (255, 255, 255))
                text(d, (x0 + cw * 1.0 - 14, y0 + ch * 1.5 - 8), f"{t['tileName']} r{t['rotation']}", f_big, (0, 230, 255))
            emitted = g["tokens"]
            for idx, t in enumerate(dets):
                if t.get("board", 0) != bi:
                    continue
                f = frames[t["board"]]
                lx = t["x"] - f["minX"] * GRID + f["offset"] * GRID
                ly = t["y"] - f["minY"] * GRID
                px, py = to_img(lx, ly)
                on = any(e["tokenName"].split("-")[0] == t["tokenName"].split("-")[0] and abs(e["x"] - lx) < 4 and abs(e["y"] - ly) < 4 for e in emitted)
                col = (0, 220, 0, 255) if on else (255, 40, 40, 255)
                rr = 15
                d.rectangle([px - rr, py - rr, px + rr, py + rr], outline=col, width=2)
                text(d, (px + rr + 2, py - rr), f"#{idx} {t['tokenName'].replace('Spawn-', 'Sp-').replace('Objective-', 'Ob-').replace('Door-', 'D-').replace('Survivor Starting Zone', 'START').replace('Pimweapon Crate', 'CRATE')} {t['score']:.2f}", f_mid, col)
            for v in vision["tokens"]:
                if v.get("board", 0) != bi:
                    continue
                tile = next((t for t in g["tiles"] if t["tileName"] == v["tile"]), None)
                if not tile:
                    continue
                fx, fy = v.get("at") or [((v["cell"][1] + 0.5) / 3), ((v["cell"][0] + 0.5) / 3)]
                px, py = to_img((tile["gridX"] + fx) * GRID, (tile["gridY"] + fy) * GRID)
                d.ellipse([px - 10, py - 10, px + 10, py + 10], outline=(255, 0, 255, 255), width=3)
                text(d, (px + 12, py + 2), v["tokenName"].replace("Spawn-", "Sp-").replace("Objective-", "Ob-").replace("Door-", "D-"), f_mid, (255, 120, 255))
            if crop:
                cx0, cy0 = to_img(crop[0] * GRID, crop[1] * GRID)
                cx1, cy1 = to_img(crop[2] * GRID, crop[3] * GRID)
                canvas = canvas.crop((max(0, int(cx0)), max(0, int(cy0)), min(W, int(cx1)), min(H, int(cy1))))
            if scale != 1.0:
                canvas = canvas.resize((int(canvas.width * scale), int(canvas.height * scale)), Image.LANCZOS)
            out = os.path.join(WORK, mid, "token-grid.png" if bi == 0 else f"token-grid-b{bi}.png")
            if crop:
                out = out.replace(".png", "-crop.png")
            canvas.save(out)
            print(out, canvas.size)


if __name__ == "__main__":
    main()
