"""Contact sheet of every 2E tile face with the src/data/tileZones.ts annotation overlaid.

  python -I scripts/missions/tile-zones-preview.py [--cell 300] [--cols 7] [names ...]

Writes scripts/missions/work/tile-zones-sheet.png (all faces, or just the
named ones). Legend: blue = asphalt street, green = open outdoor ground,
black = blocked, other colours = rooms (hue per building, label = room
letter, thick white line between different rooms), yellow bar on an edge =
edgeStreets, magenta dot in a corner = street arc.
"""
import colorsys
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
TS = ROOT / "src" / "data" / "tileZones.ts"
TILES = ROOT / "public" / "images" / "tiles"
OUT = ROOT / "scripts" / "missions" / "work" / "tile-zones-sheet.png"


def parse():
    src = TS.read_text(encoding="utf-8")
    block = src.split("// RAW-BEGIN")[1].split("// RAW-END")[0]
    tiles = {}
    for line in block.splitlines():
        m = re.match(r"\s*'(\w+)':\s*\{(.*)\},\s*$", line)
        if not m:
            continue
        name, body = m.groups()

        def arr(key):
            mm = re.search(key + r":\s*\[([^\]]*)\]", body)
            return re.findall(r"'([^']*)'", mm.group(1)) if mm else None

        g = arr("g")
        b = arr("b")
        letters = sorted({ch for row in g for ch in row if ch.isupper()})
        if b is None:
            b = ["".join(letters)]
        edges = arr("e")
        if edges is None:
            edges = [e for e, s in (
                ("top", g[0]), ("bottom", g[2]),
                ("left", "".join(r[0] for r in g)), ("right", "".join(r[2] for r in g)),
            ) if s == "..."]
        tiles[name] = dict(g=g, b=b, e=edges, arcs=arr("arcs") or [])
    return tiles


def sort_key(n):
    return (int(re.match(r"\d+", n).group()), n[-1])


def main():
    args = sys.argv[1:]
    cell, cols = 300, 7
    names = []
    i = 0
    while i < len(args):
        if args[i] == "--cell":
            cell = int(args[i + 1]); i += 2
        elif args[i] == "--cols":
            cols = int(args[i + 1]); i += 2
        else:
            names.append(args[i]); i += 1
    tiles = parse()
    names = names or sorted(tiles, key=sort_key)
    rows = (len(names) + cols - 1) // cols
    pad = 18
    sheet = Image.new("RGB", (cols * cell, rows * (cell + pad)), "white")
    sd = ImageDraw.Draw(sheet)
    for idx, name in enumerate(names):
        t = tiles[name]
        base = Image.open(TILES / f"{name}.png").convert("RGBA").resize((cell, cell), Image.LANCZOS)
        ov = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        cs = cell / 3
        bidx = {}
        for gi, grp in enumerate(t["b"]):
            for ch in grp:
                bidx[ch] = gi
        for r in range(3):
            for c in range(3):
                ch = t["g"][r][c]
                box = [c * cs, r * cs, (c + 1) * cs, (r + 1) * cs]
                if ch == ".":
                    d.rectangle(box, fill=(40, 90, 255, 85))
                elif ch == "o":
                    d.rectangle(box, fill=(60, 200, 60, 80))
                elif ch == "#":
                    d.rectangle(box, fill=(0, 0, 0, 150))
                else:
                    h = (bidx.get(ch, 0) * 0.21 + 0.02) % 1.0
                    rr, gg, bb = colorsys.hsv_to_rgb(h, 0.85, 1.0)
                    d.rectangle(box, fill=(int(rr * 255), int(gg * 255), int(bb * 255), 70))
                    d.text((box[0] + 6, box[1] + 4), ch, fill=(255, 255, 255, 255))
        # thick white wall between different rooms
        for r in range(3):
            for c in range(3):
                ch = t["g"][r][c]
                if c < 2:
                    n = t["g"][r][c + 1]
                    if ch != n and (ch.isupper() or n.isupper()):
                        x = (c + 1) * cs
                        d.line([(x, r * cs), (x, (r + 1) * cs)], fill=(255, 255, 255, 255), width=3)
                if r < 2:
                    n = t["g"][r + 1][c]
                    if ch != n and (ch.isupper() or n.isupper()):
                        y = (r + 1) * cs
                        d.line([(c * cs, y), ((c + 1) * cs, y)], fill=(255, 255, 255, 255), width=3)
        for e in t["e"]:
            w = 7
            if e == "top": d.rectangle([0, 0, cell, w], fill=(255, 230, 0, 255))
            if e == "bottom": d.rectangle([0, cell - w, cell, cell], fill=(255, 230, 0, 255))
            if e == "left": d.rectangle([0, 0, w, cell], fill=(255, 230, 0, 255))
            if e == "right": d.rectangle([cell - w, 0, cell, cell], fill=(255, 230, 0, 255))
        for a in t["arcs"]:
            x = cs * 0.5 if "left" in a else cell - cs * 0.5
            y = cs * 0.5 if "top" in a else cell - cs * 0.5
            d.ellipse([x - 10, y - 10, x + 10, y + 10], fill=(255, 0, 255, 255))
        img = Image.alpha_composite(base, ov).convert("RGB")
        x0 = (idx % cols) * cell
        y0 = (idx // cols) * (cell + pad)
        sheet.paste(img, (x0, y0 + pad))
        sd.text((x0 + 4, y0 + 3), name, fill="black")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT)
    print(f"wrote {OUT} ({len(names)} faces)")


if __name__ == "__main__":
    main()
