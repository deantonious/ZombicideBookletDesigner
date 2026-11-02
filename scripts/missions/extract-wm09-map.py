#!/usr/bin/env python3
"""Crop WM9's map picture (the PDF is one 2550x3300 raster, so extract.py found no tiles/map) into work/wm-09/map.png.
The tile layout (1R 2R / 7V 9V, 2x2) is transcribed in overrides.json (`wm-09.raw`); this only provides the picture
for token-grid.py / the annotator. PDF dir via ZCB_PDF_DIR. The crop box (300 dpi page pixels) was measured by eye and
refined on the printed tile frame:

    python -I scripts/missions/extract-wm09-map.py [x0 y0 x1 y1]
"""
import os
import sys

import fitz  # PyMuPDF

HERE = os.path.dirname(os.path.abspath(__file__))
PDF_DIR = os.environ.get("ZCB_PDF_DIR", "D:/MEGAsync/Personal/Juegos/Zombicide Compilation")
BOX = [int(v) for v in sys.argv[1:5]] if len(sys.argv) >= 5 else [123, 2045, 1146, 3068]

page = fitz.open(os.path.join(PDF_DIR, "WM", "Mission-WM9-The-Great-Fire.pdf"))[0]
pix = page.get_pixmap(dpi=300)
out = os.path.join(HERE, "work", "wm-09")
os.makedirs(out, exist_ok=True)
x0, y0, x1, y1 = BOX
# PyMuPDF clip is in PDF points
k = 72 / 300
page.get_pixmap(clip=fitz.Rect(x0 * k, y0 * k, x1 * k, y1 * k), dpi=300).save(os.path.join(out, "map.png"))
print("page", pix.width, pix.height, "box", BOX)
