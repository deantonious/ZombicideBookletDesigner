"""Contact sheet of every 2E tile face with the src/data/tileDoors.ts doorway spots drawn on it.

  python -I scripts/missions/tile-doors-preview.py [--cell 360] [--cols 6] [names ...]

Writes scripts/missions/work/tile-doors-sheet.png. Marker = doorway centre on the
wall line (red = leads to the street, blue = room to room), arrow =
direction the door faces outward, small yellow square = the room cell behind it,
dotted-style red tick = tile-border doorway (small red dot) (the other side is the next tile).
"""
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parents[2]
TS = ROOT / "src" / "data" / "tileDoors.ts"
ZONES = ROOT / "src" / "data" / "tileZones.ts"
TILES = ROOT / "public" / "images" / "tiles"
OUT = ROOT / "scripts" / "missions" / "work" / "tile-doors-sheet.png"
DIRS = {"top": (0, -1), "right": (1, 0), "bottom": (0, 1), "left": (-1, 0)}


def parse_doors():
    src = TS.read_text(encoding="utf-8")
    out = {}
    cur = None
    for line in src.splitlines():
        m = re.match(r"\s*'(\w+)': \[$", line)
        if m:
            cur = m.group(1)
            out[cur] = []
            continue
        m = re.match(
            r"\s*\{ fx: ([\d.]+), fy: ([\d.]+), wall: '(\w+)', room: \[(\d), (\d)\], to: '(\w+)'", line
        )
        if m and cur:
            fx, fy, wall, r, c, to = m.groups()
            out[cur].append((float(fx), float(fy), wall, int(r), int(c), to))
    return out


def all_names():
    src = ZONES.read_text(encoding="utf-8").split("// RAW-BEGIN")[1].split("// RAW-END")[0]
    return re.findall(r"^\s*'(\w+)':\s*\{", src, re.M)


def sort_key(n):
    return (int(re.match(r"\d+", n).group()), n[-1])


def main():
    args = sys.argv[1:]
    cell, cols = 360, 6
    names = []
    i = 0
    while i < len(args):
        if args[i] == "--cell":
            cell = int(args[i + 1]); i += 2
        elif args[i] == "--cols":
            cols = int(args[i + 1]); i += 2
        else:
            names.append(args[i]); i += 1
    doors = parse_doors()
    names = names or sorted(all_names(), key=sort_key)
    rows = (len(names) + cols - 1) // cols
    pad = 18
    sheet = Image.new("RGB", (cols * cell, rows * (cell + pad)), "white")
    sd = ImageDraw.Draw(sheet)
    for idx, name in enumerate(names):
        base = Image.open(TILES / f"{name}.png").convert("RGB")
        base = ImageOps.autocontrast(base, cutoff=1)
        base = ImageEnhance.Contrast(base).enhance(1.5).resize((cell, cell), Image.LANCZOS).convert("RGBA")
        ov = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        for fx, fy, wall, r, c, to in doors.get(name, []):
            x, y = fx * cell, fy * cell
            dx, dy = DIRS[wall]
            d.rectangle([c * cell / 3 + 2, r * cell / 3 + 2, (c + 1) * cell / 3 - 2, (r + 1) * cell / 3 - 2], outline=(255, 220, 0, 200), width=2)
            col = (255, 0, 0, 255) if to == "street" else (0, 90, 255, 255)
            d.line([(x, y), (x + dx * 34, y + dy * 34)], fill=col, width=4)
            d.ellipse([x - 8, y - 8, x + 8, y + 8], outline=col, width=4)
            if fx in (0.0, 1.0) or fy in (0.0, 1.0):
                d.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(255, 0, 0, 255))
        img = Image.alpha_composite(base, ov).convert("RGB")
        x0 = (idx % cols) * cell
        y0 = (idx // cols) * (cell + pad)
        sheet.paste(img, (x0, y0 + pad))
        sd.text((x0 + 4, y0 + 3), f"{name} ({len(doors.get(name, []))})", fill="black")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT)
    print(f"wrote {OUT} ({len(names)} faces)")


main()
