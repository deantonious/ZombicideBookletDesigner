#!/usr/bin/env python3
"""Kvm17 (Gozer's Return) prints three separate floors; extract.py only kept the first. Crop floors 2 and 3 into
work/kvm-17/map2.png / map3.png at 200 dpi (rects measured from the PDF's image placements: floor 2 = two image strips
joined, floor 3 = one image). `overrides.json` kvm-17.raw.extraBoards references them. PDF dir via ZCB_PDF_DIR.

    python -I scripts/missions/extract-kvm17-floors.py
"""
import os

import fitz  # PyMuPDF

HERE = os.path.dirname(os.path.abspath(__file__))
PDF_DIR = os.environ.get("ZCB_PDF_DIR", "D:/MEGAsync/Personal/Juegos/Zombicide Compilation")
FLOORS = {"map2.png": (294.2, 517.0, 539.5, 641.3), "map3.png": (360.8, 661.2, 482.8, 783.1)}

page = fitz.open(os.path.join(PDF_DIR, "Kvm17 - Gozer's return.pdf"))[0]
out = os.path.join(HERE, "work", "kvm-17")
os.makedirs(out, exist_ok=True)
for name, rect in FLOORS.items():
    page.get_pixmap(clip=fitz.Rect(*rect), dpi=200).save(os.path.join(out, name))
    print(name, rect)
