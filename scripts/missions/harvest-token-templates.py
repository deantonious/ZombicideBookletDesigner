#!/usr/bin/env python3
"""Harvest the legend icons printed on the official WM mission pages (same art/scale as the tokens baked
into the maps) into scripts/missions/token-templates/_harvest/ plus a contact sheet, with the nearby
legend label text. Names are assigned by hand in token-templates/names.json (see detect-tokens.py).

Usage: python -I scripts/missions/harvest-token-templates.py
"""
import glob, json, os, re
import cv2, fitz, numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "token-templates", "_harvest")
os.makedirs(OUT, exist_ok=True)
items = []  # (mid, bbox, label, arr)
for p in sorted(glob.glob(os.path.join(HERE, "raw", "wm-*.json"))):
    d = json.load(open(p, encoding="utf8"))
    pdf = d.get("pdf")
    if not pdf or not os.path.exists(pdf) or d.get("duplicateOf") or d["id"].endswith("-dup"):
        continue
    doc = fitz.open(pdf)
    pg = doc[d.get("mapPage", 0)]
    mr = fitz.Rect(*d["mapRect"]) if d.get("mapRect") else fitz.Rect()
    words = pg.get_text("words")
    for im in pg.get_image_info(xrefs=True):
        b = fitz.Rect(im["bbox"])
        if b.width > 80 or b.height > 80 or b.width < 8 or b.height < 8:
            continue
        if mr.contains(b) or b.intersects(mr) and b.get_area() > 0.5 * (b & mr).get_area():
            if mr.intersects(b):
                continue
        pm = pg.get_pixmap(clip=b, dpi=200)
        arr = np.frombuffer(pm.samples, np.uint8).reshape(pm.height, pm.width, pm.n)[:, :, :3]
        # label: words just below the icon, within +-50pt horizontally
        lab = [w for w in words if b.y1 - 2 <= w[1] <= b.y1 + 22 and b.x0 - 25 <= (w[0] + w[2]) / 2 <= b.x1 + 25]
        lab.sort(key=lambda w: (round(w[1]), w[0]))
        items.append((d["id"], [round(v, 1) for v in b], " ".join(w[4] for w in lab), arr.copy()))
# dedupe by 16x16 thumbnail distance
uniq = []
for it in items:
    t = cv2.resize(it[3], (16, 16), interpolation=cv2.INTER_AREA).astype(np.float32)
    ar = it[3].shape[1] / it[3].shape[0]
    for u in uniq:
        if abs(u["ar"] - ar) < 0.15 and np.abs(u["t"] - t).mean() < 12:
            u["n"] += 1
            u["ids"].append(it[0])
            u["labels"].add(it[2])
            break
    else:
        uniq.append({"t": t, "ar": ar, "arr": it[3], "n": 1, "ids": [it[0]], "labels": {it[2]}})
meta = []
for i, u in enumerate(uniq):
    Image.fromarray(u["arr"]).save(os.path.join(OUT, "t%03d.png" % i))
    meta.append({"file": "t%03d.png" % i, "size": list(u["arr"].shape[1::-1]), "count": u["n"], "missions": u["ids"][:4], "labels": sorted(u["labels"])[:3]})
json.dump(meta, open(os.path.join(OUT, "index.json"), "w"), indent=1)
print(len(items), "icons ->", len(uniq), "unique")
# contact sheet
cols = 10
cell = 130
rows = (len(uniq) + cols - 1) // cols
sheet = np.full((rows * cell, cols * cell, 3), 200, np.uint8)
for i, u in enumerate(uniq):
    a = u["arr"]
    s = min(110 / a.shape[0], 110 / a.shape[1], 3)
    a = cv2.resize(a, None, fx=s, fy=s)
    r, c = divmod(i, cols)
    sheet[r * cell + 4:r * cell + 4 + a.shape[0], c * cell + 4:c * cell + 4 + a.shape[1]] = a
    cv2.putText(sheet, str(i), (c * cell + 4, r * cell + cell - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 255), 1)
Image.fromarray(sheet).save(os.path.join(OUT, "sheet.png"))
