#!/usr/bin/env python3
"""Map pictures + token-detector input for the community missions the library rebuilds from the fan-made
transcriptions: dd-01..03 (DD1-3).

Why a separate script: `extract.py` cannot read these (DD1-3 are image-only), so their tiles come from `raw/fanmade-NN.json` and, before
this script, they had NO map picture, so `detect-tokens.py` never ran on them and the library had no tokens for
them. Here each mission's map is cropped from its PDF page (same candidate search as extract.py) and written to
`work/<id>/map.png`; `raw/<id>.json` gets the fan-made tiles (the very tiles the library uses) plus
`mapFile/mapGrid/mapRect`, which is all `detect-tokens.py` needs. `build-library.mjs` never reads these raw files
for tiles (it reads fanmade-NN), only `boardFrames` for the token coordinates.

    python -I scripts/missions/extract-community-maps.py [id ...]     # PDFs: "D:/MEGAsync/Personal/Juegos/Zombicide Compilation"
    python -I scripts/missions/detect-rotation.py dd-01 ...            # optional: verify the transcribed rotations
    python -I scripts/missions/detect-tokens.py --no-report dd-01 ... # then npm run missions:build

Do NOT run `extract.py` on DD1-3: it would overwrite raw/dd-01..03.json with an empty-tile record.
"""
import json
import os
import sys

import fitz  # PyMuPDF

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import extract as E  # noqa: E402  (map_candidates / aspect_err / grid_dims; importing runs nothing)

RAW = os.path.join(HERE, "raw")
WORK = os.path.join(HERE, "work")
PDF_DIR = os.environ.get("ZCB_PDF_DIR", "D:/MEGAsync/Personal/Juegos/Zombicide Compilation")

# library id -> (pdf, 0-based page holding the mission's map, fanmade record with the library tiles)
MISSIONS = {
    "dd-01": ("DD1_-_All_Your_Base.pdf", 0, "fanmade-29"),
    "dd-02": ("DD2_-_Survive_the_Night.pdf", 0, "fanmade-30"),
    "dd-03": ("DD3_-_Military_Research.pdf", 0, "fanmade-31"),
}


def main():
    ids = [a for a in sys.argv[1:] if not a.startswith("--")] or list(MISSIONS)
    for mid in ids:
        pdf, pno, fan = MISSIONS[mid]
        fr = json.load(open(os.path.join(RAW, fan + ".json"), encoding="utf8"))
        tiles = fr["tiles"]
        cols, rows = E.grid_dims(tiles)
        page = fitz.open(os.path.join(PDF_DIR, pdf))[pno]
        cands = []
        for r, frame in E.map_candidates(page):
            err = E.aspect_err(r, cols, rows)
            if err <= 0.12:
                cands.append(((-round(err, 1), frame, r.get_area()), r))
        if not cands:
            print("%-9s NO map candidate on page %d (grid %dx%d)" % (mid, pno, cols, rows))
            continue
        r = max(cands, key=lambda c: c[0])[1]
        os.makedirs(os.path.join(WORK, mid), exist_ok=True)
        page.get_pixmap(clip=r, dpi=200).save(os.path.join(WORK, mid, "map.png"))
        rec = {
            "id": mid,
            "source": "community-map",
            "title": fr.get("title"),
            "tiles": tiles,
            "tilesFrom": fan,
            "pdf": os.path.join(PDF_DIR, pdf),
            "mapPage": pno,
            "mapRect": [round(r.x0, 1), round(r.y0, 1), round(r.x1, 1), round(r.y1, 1)],
            "mapFile": "map.png",
            "mapGrid": {"cols": cols, "rows": rows},
            "rotationDetection": {"orientation": "none", "meanScore": 0.0, "inset": 0.0},
        }
        with open(os.path.join(RAW, mid + ".json"), "w", encoding="utf8") as f:
            json.dump(rec, f, indent=2, ensure_ascii=False)
            f.write("\n")
        print("%-9s page %d map %s grid %dx%d" % (mid, pno, rec["mapRect"], cols, rows))


if __name__ == "__main__":
    main()
