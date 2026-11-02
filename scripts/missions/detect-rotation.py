#!/usr/bin/env python3
"""Detect tile rotations (and R/V face) by comparing map.png cells with the tile art.

Usage:  python -I scripts/missions/detect-rotation.py [--debug] [mission-id ...]

For every scripts/missions/raw/{wm,kvm,dd}-*.json that has tiles and a rendered
work/<id>/map.png (written by extract.py) the board image is split into grid cells and each
cell is compared (grayscale + edge-map normalised cross-correlation) with
public/images/tiles/<tileName>.png rotated 0/90/180/270 degrees CLOCKWISE (the app's
Fabric `angle` semantic) and with the opposite face (R<->V).

Results are written IN PLACE into the raw JSON (idempotent, re-runnable):
  tiles[i].rotation       0|90|180|270  (clockwise, as in the app's Tile.rotation)
  tiles[i].confidence     0..1   (best score minus runner-up, relative to best score)
  tiles[i].score          best raw score (-1..1)
  tiles[i].faceMismatch   true if the opposite face (R<->V) matches the map better
  tiles[i].unknownTile    true if there is no tile image for tileName (skipped)
  rotationDetection       {orientation, meanScore, ...} summary
If the tile diagram in the book is rotated/flipped relative to the map, gridX/gridY are
rewritten to the map's orientation (original kept in `diagramTiles`).
--debug additionally writes work/<id>/rotation-debug.png (map cell | matched tile per tile).
"""
import glob
import json
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
WORK = os.path.join(HERE, "work")
TILES = os.path.normpath(os.path.join(HERE, "..", "..", "public", "images", "tiles"))
SZ = 96
_cache = {}


def opposite(name):
    if name.endswith("SR"):
        return name[:-2] + "SV"
    if name.endswith("SV"):
        return name[:-2] + "SR"
    if name.endswith("R"):
        return name[:-1] + "V"
    if name.endswith("V"):
        return name[:-1] + "R"
    return None


def load_tile(name):
    if name in _cache:
        return _cache[name]
    p = os.path.join(TILES, name + ".png")
    if not os.path.exists(p):
        _cache[name] = None
        return None
    im = Image.open(p)
    if im.mode == "RGBA":
        bg = Image.new("RGB", im.size, (128, 128, 128))
        bg.paste(im, mask=im.split()[3])
        im = bg
    im = im.convert("RGB")
    _cache[name] = np.array(im)
    return _cache[name]


def feats(rgb):
    """Feature vectors (gray, edge) for a square-ish RGB crop."""
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    g = cv2.resize(g, (SZ, SZ), interpolation=cv2.INTER_AREA).astype(np.float32)
    # inner crop (ignore the outer 6 % where borders/tokens/overlaps live)
    m = int(SZ * 0.06)
    gb = cv2.GaussianBlur(g, (0, 0), 1.2)
    gx = cv2.Sobel(gb, cv2.CV_32F, 1, 0)
    gy = cv2.Sobel(gb, cv2.CV_32F, 0, 1)
    e = np.sqrt(gx * gx + gy * gy)
    out = []
    for a in (gb, e):
        a = a[m:-m, m:-m]
        a = a - a.mean()
        n = np.linalg.norm(a)
        out.append((a / n) if n > 1e-6 else a)
    return out


def score(fa, fb):
    return 0.5 * float((fa[0] * fb[0]).sum()) + 0.5 * float((fa[1] * fb[1]).sum())


def tile_variants(name):
    """{rotation: feats} for the tile rotated clockwise."""
    img = load_tile(name)
    if img is None:
        return None
    res = {}
    for rot in (0, 90, 180, 270):
        k = (-rot // 90) % 4  # np.rot90 is counter-clockwise
        res[rot] = feats(np.ascontiguousarray(np.rot90(img, k)))
    return res


def grid_extent(tiles):
    return (max(t["gridX"] for t in tiles) + 1, max(t["gridY"] for t in tiles) + 1)


def transform_tiles(tiles, mode):
    ex, ey = grid_extent(tiles)
    out = []
    for t in tiles:
        x, y = t["gridX"], t["gridY"]
        if mode == "none":
            nx, ny = x, y
        elif mode == "cw":
            nx, ny = (ey - 1) - y, x
        elif mode == "ccw":
            nx, ny = y, (ex - 1) - x
        elif mode == "rot180":
            nx, ny = (ex - 1) - x, (ey - 1) - y
        elif mode == "flipH":
            nx, ny = (ex - 1) - x, y
        elif mode == "flipV":
            nx, ny = x, (ey - 1) - y
        else:
            raise ValueError(mode)
        d = dict(t)
        d["gridX"], d["gridY"] = nx, ny
        out.append(d)
    return out


def crop_cells(map_rgb, tiles, inset):
    H, W = map_rgb.shape[:2]
    ex, ey = grid_extent(tiles)
    ix, iy = int(W * inset), int(H * inset)
    w, h = (W - 2 * ix) / ex, (H - 2 * iy) / ey
    cells = []
    for t in tiles:
        x0 = int(round(ix + t["gridX"] * w))
        y0 = int(round(iy + t["gridY"] * h))
        x1 = int(round(ix + (t["gridX"] + 1) * w))
        y1 = int(round(iy + (t["gridY"] + 1) * h))
        cells.append(map_rgb[max(y0, 0):max(y1, 1), max(x0, 0):max(x1, 1)])
    return cells


def match_board(map_rgb, tiles, inset):
    """Returns per-tile result dicts and the mean best score."""
    cells = crop_cells(map_rgb, tiles, inset)
    results = []
    for t, cell in zip(tiles, cells):
        name = t["tileName"]
        nominal = tile_variants(name)
        if nominal is None or cell.size == 0:
            results.append({"unknownTile": True})
            continue
        cf = feats(cell)
        cands = []  # (score, face, rot)
        for rot, f in nominal.items():
            cands.append((score(cf, f), "same", rot))
        opp = opposite(name)
        ov = tile_variants(opp) if opp else None
        if ov:
            for rot, f in ov.items():
                cands.append((score(cf, f), "opp", rot))
        cands.sort(key=lambda c: -c[0])
        best = cands[0]
        # runner-up: best candidate that is a different (face, rotation) hypothesis
        second = cands[1][0] if len(cands) > 1 else -1.0
        conf = max(0.0, min(1.0, (best[0] - second) / max(abs(best[0]), 0.05)))
        same_best = max(c[0] for c in cands if c[1] == "same")
        rot_of_nominal = [c for c in cands if c[1] == "same"][0][2]
        r = {
            "rotation": best[2] if best[1] == "same" else None,
            "score": round(best[0], 3),
            "confidence": round(conf, 3),
            "faceMismatch": best[1] == "opp",
        }
        if best[1] == "opp":
            r["rotation"] = rot_of_nominal  # best rotation for the nominal face
            r["oppositeRotation"] = best[2]
            r["nominalScore"] = round(same_best, 3)
        results.append(r)
    scores = [r["score"] if not r.get("faceMismatch") else r["nominalScore"] for r in results if "score" in r]
    return results, (float(np.mean(scores)) if scores else -1.0)


def reassign(map_rgb, tiles, inset):
    """Hungarian re-assignment of the listed tiles to the listed cell positions (optional, needs scipy).
    Returns (tiles with new positions, mean) or None."""
    try:
        from scipy.optimize import linear_sum_assignment
    except Exception:
        return None
    known = [t for t in tiles if load_tile(t["tileName"]) is not None]
    if len(known) != len(tiles) or len(tiles) < 2:
        return None
    cells = crop_cells(map_rgb, tiles, inset)
    cf = [feats(c) for c in cells]
    n = len(tiles)
    S = np.full((n, n), -1.0)
    for i, t in enumerate(tiles):
        variants = [tile_variants(t["tileName"])]
        opp = opposite(t["tileName"])
        if opp and load_tile(opp) is not None:
            variants.append(tile_variants(opp))
        for j in range(n):
            S[i, j] = max(score(cf[j], f) for v in variants for f in v.values())
    ri, ci = linear_sum_assignment(-S)
    new = []
    for i, j in zip(ri, ci):
        nt = dict(tiles[i])
        nt["gridX"], nt["gridY"] = tiles[j]["gridX"], tiles[j]["gridY"]
        new.append(nt)
    return new, float(S[ri, ci].mean())


def detect_board(map_rgb, tiles):
    """Best (meanScore, orientation, inset, transformed tiles, per-tile results) for one map image."""
    ex, ey = grid_extent(tiles)
    ex, ey = math.ceil(ex), math.ceil(ey)
    H, W = map_rgb.shape[:2]
    ar = W / H
    transposed = ex != ey and abs(math.log(ar / (ey / ex))) < abs(math.log(ar / (ex / ey)))
    modes = ["cw", "ccw"] if transposed else ["none"]
    best = None
    for mode in modes:
        tt = transform_tiles(tiles, mode)
        for inset in (0.0, 0.007, 0.015, 0.025):
            res, mean = match_board(map_rgb, tt, inset)
            if best is None or mean > best[0]:
                best = (mean, mode, inset, tt, res)
    if not transposed and best[0] < 0.30:
        for mode in ("rot180", "flipH", "flipV"):
            tt = transform_tiles(tiles, mode)
            for inset in (0.0, 0.007, 0.015, 0.025):
                res, mean = match_board(map_rgb, tt, inset)
                if mean > best[0] + 0.08:
                    best = (mean, mode, inset, tt, res)
    if best[0] < 0.45:  # map image may carry a wide decorative border (e.g. WM47 hazard stripes)
        for mode in modes:
            tt = transform_tiles(tiles, mode)
            for inset in (0.04, 0.06, 0.08, 0.10, 0.12):
                res, mean = match_board(map_rgb, tt, inset)
                if mean > best[0] + 0.05:
                    best = (mean, mode, inset, tt, res)
    if best[0] < 0.45:
        ra = reassign(map_rgb, best[3], best[2])
        if ra is not None and ra[1] > best[0] + 0.12:
            res, mean = match_board(map_rgb, ra[0], best[2])
            if mean > best[0] + 0.12:
                best = (mean, best[1] + "+reassigned", best[2], ra[0], res)
    return best


def render_rect(pdf, page, rect, dpi):
    import fitz
    doc = fitz.open(pdf)
    pix = doc[page].get_pixmap(clip=fitz.Rect(*rect), dpi=dpi)
    arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    return arr[:, :, :3].copy()


def debug_image(path, map_rgb, tiles, results, inset):
    cells = crop_cells(map_rgb, tiles, inset)
    S = 160
    rows = []
    for t, cell, r in zip(tiles, cells, results):
        a = cv2.resize(cell, (S, S))
        img = load_tile(t["tileName"])
        if img is None:
            b = np.zeros((S, S, 3), np.uint8)
        else:
            rot = r.get("oppositeRotation") if r.get("faceMismatch") else r.get("rotation")
            name = opposite(t["tileName"]) if r.get("faceMismatch") else t["tileName"]
            im2 = load_tile(name) if name else img
            b = cv2.resize(np.ascontiguousarray(np.rot90(im2, (-(rot or 0) // 90) % 4)), (S, S))
        pair = np.concatenate([a, b], axis=1)
        pair = np.ascontiguousarray(pair)
        cv2.putText(pair, "%s r%s c%.2f%s" % (t["tileName"], r.get("rotation"), r.get("confidence", 0),
                                              " FACE" if r.get("faceMismatch") else ""),
                    (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 0, 0), 1)
        rows.append(pair)
    per = 3
    while len(rows) % per:
        rows.append(np.zeros_like(rows[0]))
    grid = np.concatenate([np.concatenate(rows[i:i + per], axis=1) for i in range(0, len(rows), per)], axis=0)
    Image.fromarray(grid).save(path)


def process(path, debug):
    d = json.load(open(path, encoding="utf8"))
    mid = d["id"]
    boards = []
    if d.get("tiles") and d.get("mapFile"):
        boards.append((d, "map.png"))
    for b in d.get("extraBoards", []):
        if b.get("tiles") and b.get("mapFile"):
            boards.append((b, b["mapFile"]))
    if not boards:
        return None
    summary = []
    for bi, (entry, fname) in enumerate(boards):
        mp = os.path.join(WORK, mid, fname)
        if not os.path.exists(mp):
            continue
        orig = entry.get("diagramTiles") or entry["tiles"]
        tiles = [{k: t[k] for k in ("tileName", "gridX", "gridY")} for t in orig]
        map_rgb = np.array(Image.open(mp).convert("RGB"))
        best = detect_board(map_rgb, tiles)
        # main board: re-check the other aspect-compatible map candidates by actually matching tile art
        if bi == 0 and d.get("mapCandidates") and os.path.exists(d.get("pdf", "")):
            cur = (d.get("mapPage"), tuple(d["mapRect"]))
            pool = [{"page": d["mapPage"], "rect": d["mapRect"]}] + d["mapCandidates"]
            seen, picked = set(), None
            for c in pool:
                key = (c["page"], tuple(c["rect"]))
                if key in seen:
                    continue
                seen.add(key)
                img = render_rect(d["pdf"], c["page"], c["rect"], 150)
                b2 = detect_board(img, tiles)
                if picked is None or b2[0] > picked[0][0]:
                    picked = (b2, c)
            cur_score = best[0]
            if picked and picked[1] != pool[0] and picked[0][0] > cur_score + 0.05:
                c = picked[1]
                import fitz
                doc = fitz.open(d["pdf"])
                doc[c["page"]].get_pixmap(clip=fitz.Rect(*c["rect"]), dpi=200).save(mp)
                d["mapPage"], d["mapRect"] = c["page"], c["rect"]
                d.setdefault("warnings", [])
                msg = "map image re-selected by tile-art matching (score %.2f -> %.2f)" % (cur_score, picked[0][0][0])
                if msg not in d["warnings"]:
                    d["warnings"] = [w for w in d["warnings"] if not w.startswith("map image re-selected")] + [msg]
                map_rgb = np.array(Image.open(mp).convert("RGB"))
                best = detect_board(map_rgb, tiles)
        mean, mode, inset, tt, res = best
        if mode != "none" and not entry.get("diagramTiles"):
            entry["diagramTiles"] = orig
        elif mode == "none" and entry.get("diagramTiles"):
            del entry["diagramTiles"]
        new_tiles = []
        for t, r in zip(tt, res):
            nt = {"tileName": t["tileName"], "gridX": t["gridX"], "gridY": t["gridY"]}
            nt.update(r)
            new_tiles.append(nt)
        new_tiles.sort(key=lambda t: (t["gridY"], t["gridX"]))
        entry["tiles"] = new_tiles
        entry["rotationDetection"] = {"orientation": mode, "meanScore": round(mean, 3), "inset": inset}
        if mode != "none":
            entry["rotationDetection"]["note"] = "diagram grid transformed (%s) to match the map image" % mode
        summary.append((fname, mean, mode))
        if debug:
            debug_image(os.path.join(WORK, mid, "rotation-debug%s.png" % ("" if fname == "map.png" else "-" + fname[4:-4])),
                        map_rgb, tt, res, inset)
    json.dump(d, open(path, "w", encoding="utf8"), ensure_ascii=False, indent=2)
    return summary


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    debug = "--debug" in sys.argv
    files = sorted(glob.glob(os.path.join(RAW, "*.json")))
    for f in files:
        base = os.path.basename(f)[:-5]
        if not base.split("-")[0] in ("wm", "kvm", "kvmgn", "dd"):
            continue  # hand-made / other sources are not ours
        if args and base not in args:
            continue
        s = process(f, debug)
        if s is None:
            print("%-10s skipped (no tiles/map)" % base)
        else:
            print("%-10s %s" % (base, "  ".join("%s mean=%.2f %s" % x for x in s)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
