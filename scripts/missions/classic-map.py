#!/usr/bin/env python3
"""Rebuild the tile layout of the fan-made Classic missions from the printed map (tile-art correlation).

    python -I scripts/missions/classic-map.py [--debug] [--dry] [classic-a09 ...]     # default: every raw/classic-*.json

Per mission (raw/classic-<id>.json, written by extract-classic.py; the PDF is references/missions/classic/<box>/<id>/mission.pdf):
  1. Candidate map blocks = the big raster images of every page (and unions of touching images: some maps are stitched
     from several pieces), clipped to the page. The side strip and full-page backgrounds are skipped.
  2. For each block and each grid hypothesis (cols x rows with square cells, cols*rows >= number of printed tiles, a few
     holes allowed) the block is rendered at 250 px per tile (the size of public/images/tiles/classic-*.png is 550) and every
     cell is correlated (inner 60 percent, grey, 96 px, like scripts/hof/map-from-sheet.py) with every tile face of the
     mission's printed "Tiles needed" list in the 4 clockwise rotations. The Hungarian algorithm assigns each printed tile to
     one cell (a tile printed "(x2)" may go to two cells); the hypothesis with the best mean score wins.
  3. Writes `tiles` [{tileName (full generated id, e.g. classic-base-1B), gridX, gridY, rotation, score, margin, confidence}],
     `mapPage`, `mapRect` (PDF points), `mapGrid` [cols, rows] and `mapDetection` into the raw record.
`--debug` writes scripts/missions/work/classic/<id>/debug.png (blocks, cells, assignment) and map.png (git-ignored work dir).
Rotation is clockwise degrees (Fabric angle / Tile.rotation in the app). PDFs are untrusted data: run with `python -I`.
"""
import glob
import itertools
import json
import os
import re
import sys

import cv2
import fitz
import numpy as np
from scipy.optimize import linear_sum_assignment

sys.stdout.reconfigure(encoding="utf8")
fitz.TOOLS.mupdf_display_errors(False)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
RAW = os.path.join(HERE, "raw")
WORK = os.path.join(HERE, "work", "classic")
TILES = os.path.join(ROOT, "public", "images", "tiles")
CELL = 250

# printed code ("2B") -> generated tile id ("classic-base-2B"); codes are unique across the five classic boxes
FACE_ID = {}
for _f in glob.glob(os.path.join(TILES, "classic-*.png")):
    _m = re.match(r"classic-(.+)-(\d+[A-Z])\.png$", os.path.basename(_f))
    FACE_ID[_m.group(2)] = "classic-%s-%s" % (_m.group(1), _m.group(2))
CODE_EXP = {c: i[len("classic-"):-len(c) - 1] for c, i in FACE_ID.items()}
BOX_EXPS = {"Zombicide": ["base"], "Prison Outbreak": ["prison-outbreak"], "Toxic City Mall": ["toxic-city-mall"],
            "Rue Morgue": ["rue-morgue", "angry-neighbors"], "Angry Neighbors": ["angry-neighbors"]}

_art = {}


def face_templates(code):
    """Per clockwise rotation: (patches, patch contrast, grey CELL px image) (cached)."""
    if code not in _art:
        img = cv2.imread(os.path.join(TILES, FACE_ID[code] + ".png"))
        out = []
        for k in range(4):
            rot = np.ascontiguousarray(np.rot90(img, -k))
            tp, tsd = prep(rot)
            g = cv2.cvtColor(cv2.resize(rot, (CELL, CELL), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
            out.append((tp, tsd, g))
        _art[code] = out
    return _art[code]


_inner = {}


def inner_template(code, k, scale):
    """Grey inner 60 percent of the tile art at `scale` x CELL px (cached)."""
    key = (code, k, scale)
    if key not in _inner:
        g = face_templates(code)[k][2]
        size = int(round(CELL * scale))
        g = cv2.resize(g, (size, size), interpolation=cv2.INTER_AREA) if scale != 1.0 else g
        lo, hi = int(0.2 * size), int(0.8 * size)
        _inner[key] = np.ascontiguousarray(g[lo:hi, lo:hi])
    return _inner[key]


G = 4          # patches per side
PS = 24        # patch size in px
PMARGIN = 0.08


def prep(img):
    """Cell/tile image -> (G*G, PS*PS) zero-mean unit-norm grey patches of the inner area, plus per-patch contrast."""
    h, w = img.shape[:2]
    m = int(PMARGIN * w)
    c = cv2.resize(img[m:h - m, m:w - m], (G * PS, G * PS), interpolation=cv2.INTER_AREA)
    c = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY).astype(np.float32)
    p = c.reshape(G, PS, G, PS).transpose(0, 2, 1, 3).reshape(G * G, PS * PS)
    p = p - p.mean(axis=1, keepdims=True)
    sd = np.linalg.norm(p, axis=1)
    p = p / np.maximum(sd, 1e-6)[:, None]
    return p, sd


def patch_score(tp, tsd, vp):
    """Trimmed mean of the per-patch correlations (patches with real tile texture only): tokens and cars that hide part of a tile
    spoil a few patches, not the whole score."""
    corr = (tp * vp).sum(axis=1)
    use = tsd >= 0.35 * np.median(tsd)
    corr = np.sort(corr[use])[::-1]
    k = max(4, int(round(0.65 * len(corr))))
    return float(corr[:k].mean())


def candidate_blocks(doc):
    """[(page, rect)] of image blocks that could be the map."""
    out = []
    for pi, page in enumerate(doc):
        pr = page.rect
        ims = []
        for im in page.get_image_info():
            r = fitz.Rect(im["bbox"]) & pr
            if r.is_empty or r.width < 90 or r.height < 90:
                continue
            if r.x0 > pr.width * 0.84 and r.width < 110:
                continue  # side strip
            if r.width > pr.width * 0.97 and r.height > pr.height * 0.9:
                continue  # full-page background
            if any(abs(r.x0 - q.x0) < 1 and abs(r.y0 - q.y0) < 1 and abs(r.x1 - q.x1) < 1 and abs(r.y1 - q.y1) < 1 for q in ims):
                continue
            ims.append(r)
        # unions of touching images (stitched maps)
        groups = [[i] for i in range(len(ims))]
        merged = True
        while merged:
            merged = False
            for a, b in itertools.combinations(range(len(groups)), 2):
                ra = fitz.Rect(ims[groups[a][0]])
                for i in groups[a][1:]:
                    ra |= ims[i]
                rb = fitz.Rect(ims[groups[b][0]])
                for i in groups[b][1:]:
                    rb |= ims[i]
                grow = fitz.Rect(ra.x0 - 3, ra.y0 - 3, ra.x1 + 3, ra.y1 + 3)
                if grow.intersects(rb) and not (rb in ra or ra in rb):
                    groups[a] = groups[a] + groups[b]
                    del groups[b]
                    merged = True
                    break
        for g in groups:
            if len(g) > 1:
                r = fitz.Rect(ims[g[0]])
                for i in g[1:]:
                    r |= ims[i]
                out.append((pi, r))
        for r in ims:
            out.append((pi, r))
    return out


def render(page, rect, cols, rows):
    if isinstance(page, np.ndarray):  # a flat page picture (page-N.webp): crop the pixel rect and resize to 250 px per tile
        crop = page[int(rect.y0):int(rect.y1), int(rect.x0):int(rect.x1)]
        return cv2.resize(crop, (cols * CELL, rows * CELL), interpolation=cv2.INTER_AREA if crop.shape[1] > cols * CELL else cv2.INTER_CUBIC)
    z = cols * CELL / rect.width
    pix = page.get_pixmap(matrix=fitz.Matrix(z, z), clip=rect, alpha=False)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    return cv2.cvtColor(img[:, :, :3], cv2.COLOR_RGB2BGR) if pix.n >= 3 else cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)


SEARCH = 0.28  # a cell may be offset by up to this fraction of a tile inside its block (pieces cropped slightly off-grid)
SCALES_WIDE = (1.0, 1.15, 1.3, 0.87)  # second pass: some maps draw the tile art larger than the cell pitch (tiles overlap)


def score_grid(img, cols, rows, codes, scales=(1.0,), force=None):
    """-> res[(row, col, code)] = (best_score, best_rot, best_score_of_another_rotation, (dx, dy, scale)).
    `force` = {(row, col, code): k} restricts that cell/face to one clockwise rotation (k * 90 degrees)."""
    h, w = img.shape[:2]
    pw, ph = w / cols, h / rows
    m = int(SEARCH * max(pw, ph))
    pad = cv2.copyMakeBorder(img, m, m, m, m, cv2.BORDER_REPLICATE)
    gray = cv2.cvtColor(pad, cv2.COLOR_BGR2GRAY)
    res = {}
    for r in range(rows):
        for c in range(cols):
            x0, y0 = int(c * pw), int(r * ph)
            x1, y1 = int((c + 1) * pw), int((r + 1) * ph)
            win = gray[y0:y1 + 2 * m, x0:x1 + 2 * m]  # the cell plus m px on every side (pad coordinates)
            for code in codes:
                scs, offs = [-1.0] * 4, [(0.0, 0.0, 1.0)] * 4
                for k in ([force[(r, c, code)]] if force and (r, c, code) in force else range(4)):
                    tp, tsd, _ = face_templates(code)[k]
                    best_sc, best_off = -1.0, (0.0, 0.0, 1.0)
                    for sc_ in scales:
                        tg = inner_template(code, k, sc_)
                        if not (win.shape[0] > tg.shape[0] and win.shape[1] > tg.shape[1]):
                            continue
                        lo = int(0.2 * CELL * sc_)
                        side = int(round(CELL * sc_))
                        mt = cv2.matchTemplate(win, tg, cv2.TM_CCOEFF_NORMED)
                        _, _, _, loc = cv2.minMaxLoc(mt)
                        for lx, ly in {loc, (m + lo, m + lo)} if sc_ == 1.0 else {loc}:
                            tx, ty = x0 + lx - lo, y0 + ly - lo  # tile origin in pad coordinates
                            crop = pad[max(ty, 0):ty + side, max(tx, 0):tx + side]
                            if crop.shape[0] < 8 or crop.shape[1] < 8:
                                continue
                            v, _ = prep(crop)
                            sc = patch_score(tp, tsd, v)
                            if sc > best_sc:
                                best_sc, best_off = sc, ((lx - lo - m) / pw, (ly - lo - m) / ph, sc_)
                    scs[k] = best_sc
                    offs[k] = best_off
                k = int(np.argmax(scs))
                other = max(scs[j] for j in range(4) if j != k)
                res[(r, c, code)] = (float(scs[k]), k * 90, float(other), offs[k])
    return res


def assign(res, rows, cols, copies):
    """Hungarian: tile copies -> cells. copies = list of codes (a code twice when printed (x2))."""
    cost = np.full((len(copies), rows * cols), 0.0)
    for i, code in enumerate(copies):
        for r in range(rows):
            for c in range(cols):
                cost[i, r * cols + c] = -res[(r, c, code)][0]
    ri, ci = linear_sum_assignment(cost)
    out = {}
    for i, j in zip(ri, ci):
        out[(j // cols, j % cols)] = (copies[i],) + res[(j // cols, j % cols, copies[i])]
    return out


def hypotheses(rect, n):
    """(cols, rows) with ~square cells whose count fits n tiles (a few holes allowed)."""
    out = []
    for cols in range(1, 8):
        for rows in range(1, 8):
            cells = cols * rows
            if cells < n or cells > n + 4:
                continue
            ar = (rect.width / cols) / (rect.height / rows)
            if abs(ar - 1) > 0.07:
                continue
            out.append((cols, rows))
    return out


def verified_boards(vm):
    """The boards of a `verifiedMap`: [{page, rect, grid, at}] (a single `rect`/`grid` is one board at [0, 0])."""
    if vm.get("boards"):
        return [{"page": b.get("page", vm.get("page", 0)), "rect": b["rect"], "grid": b["grid"], "at": b.get("at", [0, 0])} for b in vm["boards"]]
    return [{"page": vm.get("page", 0), "rect": vm["rect"], "grid": vm["grid"], "at": [0, 0]}]


def stitch(rec, pitch, margin=0.0, native_webp=False):
    """Picture of a `verifiedMap` mission: every board is rendered at `pitch` px per tile (PDF render, or the page-N.webp itself for
    `render: "webp"`; `native_webp` keeps the webp's own pitch) and pasted at its `at` cell of the total grid (boards of one mission,
    e.g. the two floors of ce04, sit side by side with an empty column between them). `margin` tiles of the page around every board
    are kept (tokens printed on the border stick out of the picture).
    -> (BGR image of (cols, rows) tiles plus the margin border, pixels per tile, (ox, oy) = offset of the grid's corner in the image)."""
    vm = rec["verifiedMap"]
    pdf = os.path.join(ROOT, rec["pdf"])
    cols, rows = vm["grid"]
    boards = verified_boards(vm)
    webp_mode = vm.get("render", "pdf") == "webp"
    doc = None if webp_mode else fitz.open(pdf)
    crops = []
    for b in boards:
        webp = cv2.imread(os.path.join(os.path.dirname(pdf), "page-%d.webp" % (b["page"] + 1)))
        x0, y0, x1, y1 = b["rect"]
        bc, br = b["grid"]
        if webp_mode:
            bp = pitch if not native_webp else (x1 - x0) / bc
            m = margin * (x1 - x0) / bc
            ex0, ey0, ex1, ey1 = max(0, int(x0 - m)), max(0, int(y0 - m)), min(webp.shape[1], int(x1 + m)), min(webp.shape[0], int(y1 + m))
            crop = webp[ey0:ey1, ex0:ex1]
            f = bp / ((x1 - x0) / bc)
            crop = cv2.resize(crop, (max(1, int(round(crop.shape[1] * f))), max(1, int(round(crop.shape[0] * f)))), interpolation=cv2.INTER_AREA if f < 1 else cv2.INTER_CUBIC)
            org = (int(round((x0 - ex0) * f)), int(round((y0 - ey0) * f)))
        else:
            page = doc[b["page"]]
            k = page.rect.width / webp.shape[1]
            rect = fitz.Rect(x0 * k, y0 * k, x1 * k, y1 * k)
            z = bc * pitch / rect.width
            m = margin * rect.width / bc
            ext = fitz.Rect(rect.x0 - m, rect.y0 - m, rect.x1 + m, rect.y1 + m) & page.rect
            pix = page.get_pixmap(matrix=fitz.Matrix(z, z), clip=ext, alpha=False)
            arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
            crop = cv2.cvtColor(arr[:, :, :3], cv2.COLOR_RGB2BGR)
            org = (int(round((rect.x0 - ext.x0) * z)), int(round((rect.y0 - ext.y0) * z)))
            bp = rect.width * z / bc
        crops.append((b, crop, org, bp))
    pitch = crops[0][3]
    M = int(round(margin * pitch))
    canvas = np.full((int(round(rows * pitch)) + 2 * M, int(round(cols * pitch)) + 2 * M, 3), 255, np.uint8)
    for b, crop, (ox, oy), bp in crops:
        px, py = M + int(round(b["at"][0] * pitch)) - ox, M + int(round(b["at"][1] * pitch)) - oy
        cx0, cy0 = max(0, -px), max(0, -py)
        x0c, y0c = px + cx0, py + cy0
        w, h = min(crop.shape[1] - cx0, canvas.shape[1] - x0c), min(crop.shape[0] - cy0, canvas.shape[0] - y0c)
        if w > 0 and h > 0:
            canvas[y0c:y0c + h, x0c:x0c + w] = crop[cy0:cy0 + h, cx0:cx0 + w]
    return canvas, pitch, (M, M)


def process_verified(rec, debug):
    """Hand-verified layout (classic-manual.json `verifiedMap`): the map block(s), the grid and the tile in every cell were read from the
    page image by a human (the printed tile-id diagram next to the legend and the picture itself). Only the rotation (and the real
    correlation score, for the record) is measured here unless the cell gives it. Tiles are written with confidence 1 and `verified: true`.

        "verifiedMap": {"page": 0, "rect": [x0, y0, x1, y1],        # map block, page-<page+1>.webp pixels
                        "grid": [cols, rows],                        # of the whole layout
                        "cells": [["5F", 0, 0], ["5C", 1, 0, 90]],   # printed code, column, row[, clockwise rotation override]
                        "render": "pdf" | "webp",                    # pdf (default): rect converted to PDF points, rendered from the PDF
                        "boards": [{"page", "rect", "grid", "at": [col, row]}]}   # optional: several separate boards (floors, etc.), each
                                                                      # cropped from its page and placed at `at` of the total grid
    """
    vm = rec["verifiedMap"]
    cols, rows = vm["grid"]
    img, _, _ = stitch(rec, CELL)
    pdf = os.path.join(ROOT, rec["pdf"])
    first = verified_boards(vm)[0]
    cells = vm["cells"]
    codes = sorted({c[0] for c in cells})
    force = {(c[2], c[1], c[0]): c[3] // 90 % 4 for c in cells if len(c) > 3}
    res = score_grid(img, cols, rows, codes, (1.0,), force)
    asg, tiles = {}, []
    for c in cells:
        code, col, row = c[0], c[1], c[2]
        s, rot, other, off = res[(row, col, code)]
        asg[(row, col)] = (code, s, rot, other, off)
        alt = max((res[(row, col, x)][0] for x in codes if x != code), default=-1)
        tiles.append({"tileName": FACE_ID[code], "gridX": col, "gridY": row, "rotation": rot, "score": round(s, 3),
                      "margin": round(s - max(other, alt), 3), "confidence": 1.0, "verified": True, "code": code})
    if vm.get("render", "pdf") == "webp":
        rect = fitz.Rect(first["rect"])
    else:
        k = fitz.open(pdf)[first["page"]].rect.width / cv2.imread(os.path.join(os.path.dirname(pdf), "page-%d.webp" % (first["page"] + 1))).shape[1]
        rect = fitz.Rect([v * k for v in first["rect"]])
    best = {"img": img, "cols": cols, "rows": rows, "page": first["page"], "rect": rect, "mean": float(np.mean([a[1] for a in asg.values()])),
            "holes": cols * rows - len(cells), "asg": asg}
    return finish(rec, best, codes, 1, [], False, debug, verified=tiles)


def process(rec, debug, dry):
    if rec.get("verifiedMap"):
        return process_verified(rec, debug)
    pdf = os.path.join(ROOT, rec["pdf"])
    doc = fitz.open(pdf)
    codes = [c for c in rec.get("tilesNeeded", []) if c in FACE_ID]
    unknown = [c for c in rec.get("tilesNeeded", []) if c not in FACE_ID]
    counts = rec.get("tilesCounts", {})
    copies = []
    for c in codes:
        copies.extend([c] * counts.get(c, 1))
    guessed = False
    if not codes:
        # no printed list: every face of the mission's boxes is a candidate
        exps = sorted({e for b in rec.get("requiredBoxes", []) for e in BOX_EXPS.get(b, [])})
        codes = sorted(c for c, e in CODE_EXP.items() if e in exps)
        guessed = True
    n = len(copies) if not guessed else None
    ranked = []  # (total, page, rect, cols, rows) of every hypothesis tried at the normal scale
    blocks = candidate_blocks(doc)
    if rec.get("mapRectManual"):
        # The PDF of these missions is blank: the only picture is page-N.webp. The map block was measured by hand
        # (classic-manual.json mapRect = [page, x0, y0, x1, y1] in webp pixels).
        pg, x0, y0, x1, y1 = rec["mapRectManual"]
        doc = [cv2.imread(os.path.join(os.path.dirname(pdf), "page-%d.webp" % (pg + 1)))]
        blocks = [(0, fitz.Rect(x0, y0, x1, y1))]
    best, tried = search(doc, blocks, copies, codes, n, guessed, (1.0,), None, 0, ranked)
    if best is None or best["total"] < 0.8 or min(a[1] for a in best["asg"].values()) < 0.6:
        # second pass: the few best-looking blocks again with the tile art allowed to be larger / smaller than the cell pitch
        top = sorted(ranked, key=lambda r: -r[0])[:3]
        wide = [(pi, rect, [(cols, rows)]) for _, pi, rect, cols, rows in top]
        best, tried = search_hyps(doc, wide, copies, codes, guessed, SCALES_WIDE, best, tried)
    if best is None:
        return None, "no map block / grid hypothesis fits %s tiles" % (n or "?")
    return finish(rec, best, codes, tried, unknown, guessed, debug)


def evaluate(doc, pi, rect, cols, rows, copies, codes, guessed, scales):
    img = render(doc[pi], rect, cols, rows)
    res = score_grid(img, cols, rows, codes, scales)
    if guessed:
        # no printed list: the best face per cell, physical tiles not enforced here
        asg = {}
        for r in range(rows):
            for c in range(cols):
                code = max(codes, key=lambda x: res[(r, c, x)][0])
                asg[(r, c)] = (code,) + res[(r, c, code)]
    else:
        asg = assign(res, rows, cols, copies)
    mean = float(np.mean([a[1] for a in asg.values()]))
    holes = rows * cols - len(asg)
    return {"total": mean - 0.02 * holes, "mean": mean, "page": pi, "rect": rect, "cols": cols, "rows": rows, "asg": asg, "res": res,
            "holes": holes, "img": img}


def search(doc, blocks, copies, codes, n, guessed, scales, best, tried, ranked):
    items = []
    for pi, rect in blocks:
        ns = [n] if n else range(2, 10)
        items.append((pi, rect, sorted({h for k in ns for h in hypotheses(rect, k)})))
    return search_hyps(doc, items, copies, codes, guessed, scales, best, tried, ranked)


def search_hyps(doc, items, copies, codes, guessed, scales, best, tried, ranked=None):
    for pi, rect, hyps in items:
        for cols, rows in hyps:
            cand = evaluate(doc, pi, rect, cols, rows, copies, codes, guessed, scales)
            tried += 1
            if ranked is not None:
                ranked.append((cand["total"], pi, rect, cols, rows))
            if best is None or cand["total"] > best["total"]:
                best = cand
    return best, tried


def fill_holes(rec, best, codes):
    """A grid cell left without a printed tile may still hold one (the printed list can omit a tile): accept the best face of the
    mission's boxes there when it matches well; such tiles are flagged `extra` and make the library tile-list check fail."""
    exps = sorted({e for b in rec.get("requiredBoxes", []) for e in BOX_EXPS.get(b, [])})
    pool = sorted(c for c, e in CODE_EXP.items() if e in exps and c not in codes)
    extra = {}
    if not pool:
        return extra
    holes = [(r, c) for r in range(best["rows"]) for c in range(best["cols"]) if (r, c) not in best["asg"]]
    if not holes:
        return extra
    res = score_grid(best["img"], best["cols"], best["rows"], pool, (1.0,))
    for (r, c) in holes:
        code = max(pool, key=lambda x: res[(r, c, x)][0])
        sc = res[(r, c, code)]
        if sc[0] >= 0.75:
            extra[(r, c)] = (code,) + sc
    return extra


def finish(rec, best, codes, tried, unknown, guessed, debug, verified=None):
    tiles = []
    extra = {} if (guessed or verified) else fill_holes(rec, best, codes)
    best["asg"].update(extra)
    best["holes"] -= len(extra)
    for (r, c), (code, s, rot, other, off) in ([] if verified else sorted(best["asg"].items())):
        # runner-up among OTHER faces of the same cell (a different tile) and other rotations of this one
        alt_face = max((best["res"][(r, c, x)][0] for x in codes if x != code), default=-1)
        margin = s - max(other, alt_face)
        tiles.append({"tileName": FACE_ID[code], "gridX": c, "gridY": r, "rotation": rot, "score": round(s, 3),
                      "margin": round(margin, 3), "confidence": round(max(0.0, min(1.0, s)), 3), "code": code,
                      **({"extra": True} if (r, c) in extra else {})})
    tiles = verified if verified else tiles
    info = {"page": best["page"], "rect": [round(v, 1) for v in best["rect"]], "grid": [best["cols"], best["rows"]],
            "meanScore": round(best["mean"], 3), "holes": best["holes"], "tried": tried, "guessedFaces": guessed,
            "unknownPrinted": unknown}
    if debug:
        d = best["img"].copy()
        pw, ph = d.shape[1] / best["cols"], d.shape[0] / best["rows"]
        for t in tiles:
            x, y = int(t["gridX"] * pw), int(t["gridY"] * ph)
            cv2.rectangle(d, (x, y), (int(x + pw), int(y + ph)), (255, 255, 0), 2)
            cv2.putText(d, "%s r%d" % (t["code"], t["rotation"]), (x + 10, y + 40), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (0, 0, 255), 3)
            cv2.putText(d, "%.2f/%.2f" % (t["score"], t["margin"]), (x + 10, y + 85), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 200, 0), 3)
        od = os.path.join(WORK, rec["id"])
        os.makedirs(od, exist_ok=True)
        cv2.imwrite(os.path.join(od, "debug.png"), d)
        cv2.imwrite(os.path.join(od, "map.png"), best["img"])
    return (tiles, info), None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    debug = "--debug" in sys.argv
    dry = "--dry" in sys.argv
    files = sorted(glob.glob(os.path.join(RAW, "classic-*.json")))
    for f in files:
        rec = json.load(open(f, encoding="utf8"))
        if args and rec["id"] not in args:
            continue
        if rec.get("noMap"):
            continue
        out, err = process(rec, debug, dry)
        if err:
            print(rec["code"], "FAILED:", err)
            continue
        tiles, info = out
        scores = [t["score"] for t in tiles]
        print("%-5s grid %dx%d mean %.2f min %.2f  holes %d  %s" % (rec["code"], info["grid"][0], info["grid"][1], info["meanScore"], min(scores), info["holes"],
                                                                 " ".join("%s:%d" % (t["code"], t["rotation"]) for t in tiles)))
        if not dry:
            rec["tiles"] = [{k: v for k, v in t.items() if k != "code"} for t in tiles]
            rec["tilesNotPrinted"] = [t["code"] for t in tiles if t.get("extra")]
            rec["mapPage"] = info["page"]
            rec["mapRect"] = info["rect"]
            vm = rec.get("verifiedMap")
            if vm:  # the detector reads the picture through stitch(); mapGrid is the whole layout
                rec.pop("mapRectManual", None)
                info["grid"] = vm["grid"]
            if rec.get("mapRectManual"):
                rec["mapRect"] = rec["mapRectManual"][1:]
                rec["mapPage"] = rec["mapRectManual"][0]
            rec["mapGrid"] = info["grid"]
            rec["mapDetection"] = {k: info[k] for k in ("meanScore", "holes", "guessedFaces", "unknownPrinted")}
            json.dump(rec, open(f, "w", encoding="utf8"), indent=2, ensure_ascii=False, default=lambda o: o.item() if hasattr(o, "item") else str(o))
            open(f, "a").write("\n")


if __name__ == "__main__":
    main()
