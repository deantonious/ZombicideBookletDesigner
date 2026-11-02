#!/usr/bin/env python3
"""Locate printed tokens (spawn zones, objectives, start zone, crates, ...) on the official mission maps.

Usage:  python -I scripts/missions/detect-tokens.py [--debug] [--all] [--thresh T] [mission-id ...]

Inputs : raw/<id>.json (tiles with rotation/confidence, mapFile, extraBoards, rotationDetection.inset),
         work/<id>/map.png (+ extra board images), public/images/tokens/*.png (2E token art),
         src/data/missionLibrary.generated.ts (to find the mapReady ids; --all = every raw wm/kvm/dd json
         whose tiles all have confidence >= 0.5).
Outputs: tokens/<id>.json            [{tokenName,x,y,rotation,score,board,tile{..},local{fx,fy,row,col},
                                      onBoardEdge,edge?, sizePx, scaleRel}]
         work/<id>/tokens-debug.png  boxes + labels
         tokens-report.md            detected vs page-legend counts per token type

Method: multi-scale (around the app's default token size relative to the tile), multi-rotation
(15 deg steps) masked colour template matching (TM_CCOEFF_NORMED on BGR), global non-max suppression,
then a colour check on the match. Prefers misses over false positives.

World coords: board px -> cell units via the same grid split detect-rotation.py uses (inset stored in
raw json), x_world = cells * 128 (GRID_SIZE), tile centre = (gridX+0.5)*128. `rotation` = clockwise degrees
of the token art, like PlacedToken.rotation. Tile-local coords are in the tile's UNROTATED frame.
"""
import json
import math
import os
import re
import sys

import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
WORK = os.path.join(HERE, "work")
OUT = os.path.join(HERE, "tokens")
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
TOK = os.path.join(ROOT, "public", "images", "tokens")
LIB = os.path.join(ROOT, "src", "data", "missionLibrary.generated.ts")
GRID = 128

# Templates: scripts/missions/token-templates/<tokenName>.png, cropped from the legend icons printed on the WM
# pages (see harvest-token-templates.py), i.e. the real printed art at ~200 dpi where one tile is ~340 px.
# 'unknown-*' names are markers outside the catalog. value = (file, nominal scale, angle step)
TPL = os.path.join(HERE, "token-templates")
REF_TILE_PX = 340.0
STEP = {"Car": 90, "Noise": 90, "Objective": 15, "Pimweapon": 15, "Door": 15, "Exploration": 90, "Trapdoor": 90, "unknown": 15}
TOKENS = {}
for _f in sorted(os.listdir(TPL)):
    if _f.endswith(".png"):
        _n = _f[:-4]
        TOKENS[_n] = (_f, 1.0, next((v for k, v in STEP.items() if _n.startswith(k)), 90))
SCALE_FACTORS = [0.6, 0.72, 0.85, 1.0, 1.15, 1.35]
# the printed Objective / Pimweapon-crate tokens on the maps are about half the size of their legend icons
SMALL_FACTORS = [0.33, 0.39, 0.46, 0.54, 0.63]
def factors_for(name):
    return SCALE_FACTORS  # (objectives/crates drawn inside tile art in some maps are smaller; not detectable)
# per-type minimum final score (flat-interior templates give spurious high scores)
MIN_SCORE = {"Car": 0.86, "Noise": 0.86, "Door": 0.88, "Door-Open": 0.85, "Objective": 0.82, "Pimweapon": 0.82, "Exploration": 0.85, "Trapdoor": 0.85, "unknown": 0.8}
def min_score(name, thresh):
    # most specific prefix wins (Door-Open is a little lower than Door: the low-res kvm open doors score 0.86-0.90)
    ks = [k for k in MIN_SCORE if name.startswith(k)]
    return max(thresh, MIN_SCORE[max(ks, key=len)] if ks else 0)
DEFAULT_THRESH = 0.72
FAMILY_CAP = int(os.environ.get("ZCB_FAMILY_CAP", "20"))  # candidates kept per token family after stage 1 (more = slower; washed-out maps need more)


def load_token(fname):
    im = Image.open(os.path.join(TPL, fname)).convert("RGBA")
    a = np.array(im)
    bgr = cv2.cvtColor(a[:, :, :3], cv2.COLOR_RGB2BGR)
    mask = (a[:, :, 3] > 128).astype(np.uint8) * 255
    return bgr, mask


def rot_template(bgr, mask, ang_cw, scale):
    h, w = bgr.shape[:2]
    big = cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
    bm = cv2.resize(mask, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    h, w = big.shape[:2]
    if ang_cw % 360 == 0:
        return big, bm
    c = (w / 2, h / 2)
    M = cv2.getRotationMatrix2D(c, -ang_cw, 1.0)
    cos, sin = abs(M[0, 0]), abs(M[0, 1])
    nw, nh = int(h * sin + w * cos) + 1, int(h * cos + w * sin) + 1
    M[0, 2] += nw / 2 - c[0]
    M[1, 2] += nh / 2 - c[1]
    r = cv2.warpAffine(big, M, (nw, nh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    rm = cv2.warpAffine(bm, M, (nw, nh), flags=cv2.INTER_NEAREST, borderValue=0)
    rm = (rm > 127).astype(np.uint8) * 255
    return r, rm


def library_ready_ids():
    txt = open(LIB, encoding="utf8").read()
    ids = []
    for m in re.finditer(r'"id": "([^"]+)"', txt):
        pass
    # blocks start at each top-level "id"
    parts = re.split(r'\n  \{\n    "id": "', txt)[1:]
    for p in parts:
        mid = p.split('"', 1)[0]
        if '"mapReady": true' in p:
            ids.append(mid)
    return ids


def nms(cands, key_xy=(2, 3), size_idx=(5, 6)):
    cands = sorted(cands, key=lambda c: -c[0])
    keep = []
    for c in cands:
        ok = True
        for k in keep:
            d = math.hypot(c[2] - k[2], c[3] - k[3])
            if d < 0.5 * max(min(c[5], c[6]), min(k[5], k[6])) + 0.15 * max(c[5], c[6]):
                ok = False
                break
        if ok:
            keep.append(c)
    return keep


_tcache = {}


def get_token(fname):
    if fname not in _tcache:
        _tcache[fname] = load_token(fname)
    return _tcache[fname]


def detect(img, tile_px, thresh):
    """Pads the image (tokens cut by the map edge) and calls detect_core."""
    P = 70
    pad = cv2.copyMakeBorder(img, P, P, P, P, cv2.BORDER_REPLICATE)
    H, W = img.shape[:2]
    out = []
    for c in detect_core(pad, tile_px, thresh):
        cx, cy = c[2] - P, c[3] - P
        if -0.25 * c[5] <= cx <= W + 0.25 * c[5] and -0.25 * c[6] <= cy <= H + 0.25 * c[6]:
            out.append((c[0], c[1], cx, cy) + tuple(c[4:]))
    return out


def detect_core(img, tile_px, thresh):
    """Two stages. 1) half-resolution unmasked matching at 0/90/180/270 over several scales, loose threshold.
    2) per surviving candidate, full-resolution masked matching (fine scale, fine angles) in a small ROI.
    Returns tuples (score, name, cx, cy, ang, w, h, scaleFactor)."""
    H, W = img.shape[:2]
    full = cv2.GaussianBlur(img, (0, 0), 1.0)
    half = cv2.resize(full, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    cands = []
    loose = thresh - 0.2
    for name, (fname, dscale, step) in TOKENS.items():
        bgr, mask = get_token(fname)
        bgr = cv2.GaussianBlur(bgr, (0, 0), 1.0)
        base = tile_px / REF_TILE_PX * dscale
        for f in factors_for(name):
            for ang in (0, 90, 180, 270):
                t, m = rot_template(bgr, mask, ang, base * f * 0.5)
                th, tw = t.shape[:2]
                if th < 6 or tw < 6 or th >= half.shape[0] or tw >= half.shape[1]:
                    continue
                res = cv2.matchTemplate(half, t, cv2.TM_CCOEFF_NORMED)
                res = np.nan_to_num(res, nan=0.0, posinf=0.0, neginf=0.0)
                ys, xs = np.where(res >= loose)
                for y, x in zip(ys, xs):
                    cands.append((float(res[y, x]), name, (x + tw / 2) * 2, (y + th / 2) * 2, ang, tw * 2, th * 2, f))
    # NMS per family so junk-prone families (Door...) cannot suppress real hits of another family
    keep = []
    fams = {}
    for c in cands:
        fams.setdefault(c[1].split("-")[0], []).append(c)
    for fam, lst in fams.items():
        if fam in FRAME_FAMILIES:
            # coloured frames only: drop flat tile-art hits BEFORE the per-family cap, otherwise ~20 grey junk hits
            # (score ~0.85 on a loose threshold) crowd real doors/objectives out (wm-03 lost all 5 doors this way)
            lst = [c for c in nms(lst)[:400] if ring_sat(img, c[2], c[3], c[5], c[6]) >= 0.5 * MIN_RING_SAT]
        keep.extend(nms(lst)[:FAMILY_CAP])
    final = []
    for c in keep:
        score0, name0, cx, cy, ang0, tw, th, f0 = c
        fam = name0.split("-")[0]
        best = None
        # colour variants (Spawn-Red/Blue/Green, Door-...) share a family: try all of them here
        for name in [n for n in TOKENS if n.split("-")[0] == fam and not n.startswith("unknown")] or [name0]:
            fname, dscale, step = TOKENS[name]
            bgr, mask = get_token(fname)
            bgr = cv2.GaussianBlur(bgr, (0, 0), 1.0)
            base = tile_px / REF_TILE_PX * dscale
            R = int(max(tw, th) * 0.8) + 8
            x0, y0 = max(0, int(cx - R)), max(0, int(cy - R))
            x1, y1 = min(W, int(cx + R)), min(H, int(cy + R))
            roi = full[y0:y1, x0:x1]
            angs = list(range(0, 360, step)) if step < 90 else [ang0, (ang0 + 180) % 360]
            for ff in [f0 * k for k in (0.88, 0.94, 1.0, 1.06, 1.12)]:
                for a in angs:
                    t, m = rot_template(bgr, mask, a, base * ff)
                    h2, w2 = t.shape[:2]
                    if h2 >= roi.shape[0] or w2 >= roi.shape[1]:
                        continue
                    res = cv2.matchTemplate(roi, t, cv2.TM_CCOEFF_NORMED, mask=cv2.merge([m, m, m]))
                    res = np.nan_to_num(res, nan=0.0, posinf=0.0, neginf=0.0)
                    _, mx, _, loc = cv2.minMaxLoc(res)
                    if best is None or mx > best[0]:
                        best = (float(mx), name, x0 + loc[0] + w2 / 2, y0 + loc[1] + h2 / 2, a, w2, h2, ff)
        if best and best[0] >= min_score(best[1], thresh):
            final.append(best)
    # cross-family suppression: keep the highest score where boxes overlap
    return nms(final)


def grid_info(board, W, H, inset):
    ex = max(t["gridX"] for t in board["tiles"]) + 1
    ey = max(t["gridY"] for t in board["tiles"]) + 1
    ix, iy = W * inset, H * inset
    return ex, ey, ix, iy, (W - 2 * ix) / ex, (H - 2 * iy) / ey


def to_world(cx, cy, W, H, board, inset):
    ex, ey, ix, iy, cw, ch = grid_info(board, W, H, inset)
    return (cx - ix) / cw * GRID, (cy - iy) / ch * GRID, ex, ey


def local_coords(wx, wy, board, ex, ey):
    """Tile under world point and position in the tile's unrotated frame."""
    gx, gy = wx / GRID, wy / GRID
    best = None
    for t in board["tiles"]:
        if t["gridX"] <= gx < t["gridX"] + 1 and t["gridY"] <= gy < t["gridY"] + 1:
            best = t
            break
    if best is None:
        return None
    u, v = gx - best["gridX"], gy - best["gridY"]  # 0..1 in the placed (rotated) tile
    # invert clockwise rotation by `rotation` about the tile centre
    rot = best.get("rotation", 0) % 360
    du, dv = u - 0.5, v - 0.5
    if rot == 90:
        du, dv = dv, -du
    elif rot == 180:
        du, dv = -du, -dv
    elif rot == 270:
        du, dv = -dv, du
    fx, fy = du + 0.5, dv + 0.5
    col = min(2, max(0, int(fx * 3)))
    row = min(2, max(0, int(fy * 3)))
    return best, {"fx": round(fx, 3), "fy": round(fy, 3), "row": row, "col": col}


def edge_of(wx, wy, ex, ey, margin):
    # board bounds in world px (full grid extent)
    e = []
    if wy < margin:
        e.append("top")
    if wy > ey * GRID - margin:
        e.append("bottom")
    if wx < margin:
        e.append("left")
    if wx > ex * GRID - margin:
        e.append("right")
    return e


def color_ok(img, c):
    """Hue/saturation sanity: the match must be reasonably saturated for coloured tokens."""
    return True


def legend_counts(d):
    """Approximate legend counts from the page text: every `Nx` word plus the caption words below it
    (legend captions sit under the icon that follows the count). Returns {category: total}."""
    pdf = d.get("pdf")
    if not pdf or not os.path.exists(pdf):
        return None
    try:
        import fitz
        pg = fitz.open(pdf)[d.get("mapPage", 0)]
        words = pg.get_text("words")
    except Exception:
        return None
    out = {}
    for w in words:
        m = re.fullmatch(r"(\d+)\s*[xX]", w[4].strip())
        if not m:
            continue
        cyy = (w[1] + w[3]) / 2
        cap = [v for v in words if cyy + 6 <= (v[1] + v[3]) / 2 <= cyy + 36 and w[0] - 10 <= (v[0] + v[2]) / 2 <= w[2] + 80]
        cap.sort(key=lambda v: (round(v[1]), v[0]))
        text = " ".join(v[4] for v in cap).lower()
        cat = None
        for key, name in (("pimp", "Pimweapon Crate"), ("crate", "Pimweapon Crate"), ("objective", "Objective"),
                          ("door", "Door"), ("survivor", "Survivor Starting Zone"), ("exit", "Exit"), ("spawn", "Spawn")):
            if key in text:
                cat = name
                break
        if cat:
            out[cat] = out.get(cat, 0) + int(m.group(1))
    return out


def legend_boxes(b, W, H):
    """Pixel boxes of legend text that overlaps the map crop (white legend panels printed over the map)."""
    pdf, rect = b.get("pdf"), b.get("mapRect")
    if not pdf or not rect or not os.path.exists(pdf):
        return []
    try:
        import fitz
        pg = fitz.open(pdf)[b.get("mapPage", 0)]
        r = fitz.Rect(*rect)
        ws = [w for w in pg.get_text("words") if r.contains(fitz.Point((w[0] + w[2]) / 2, (w[1] + w[3]) / 2))]
    except Exception:
        return []
    kw = re.compile(r"objective|spawn|zones?|doors?|crates?|pimp|closed|survivor|starting|exit|abomination|legend", re.I)
    key = [w for w in ws if kw.search(w[4])]
    if not key:
        return []  # only name tags / counters over the map, not a legend panel
    # counts ("1x") belong to the legend only when they sit near a keyword word
    ws = key + [w for w in ws if re.fullmatch(r"\d+\s*[xX]", w[4].strip())
                and any(abs(w[0] - k2[0]) < 90 and abs(w[1] - k2[1]) < 60 for k2 in key)]
    k = W / (r.x1 - r.x0)
    x0 = min(w[0] for w in ws); x1 = max(w[2] for w in ws)
    y0 = min(w[1] for w in ws); y1 = max(w[3] for w in ws)
    # the icons sit above their captions: extend upwards, and a little around
    return [((x0 - r.x0 - 8) * k, (y0 - r.y0 - 70) * k, (x1 - r.x0 + 8) * k, (y1 - r.y0 + 8) * k)]


_zones = {}


def zone_grid(tile_name):
    """3 strings from the RAW block of src/data/tileZones.ts ('.' asphalt, 'o' open ground, '#' blocked, letter room)."""
    if not _zones:
        txt = open(os.path.join(ROOT, "src", "data", "tileZones.ts"), encoding="utf8").read()
        for m in re.finditer(r"'([0-9]+[RV])':\s*\{\s*g:\s*\['([^']{3})',\s*'([^']{3})',\s*'([^']{3})'", txt):
            _zones[m.group(1)] = [m.group(2), m.group(3), m.group(4)]
    return _zones.get(tile_name)


def cell_kind(tile_name, row, col):
    g = zone_grid(tile_name)
    if not g:
        return None
    ch = g[row][col]
    return "blocked" if ch == "#" else "street" if ch in ".o" else "room"


def add_cellkind():
    """Add local.cellKind (street/room/blocked, from tileZones.ts) to every tokens/*.json in place."""
    for f in sorted(os.listdir(OUT)):
        if f.endswith(".json"):
            r = json.load(open(os.path.join(OUT, f), encoding="utf8"))
            for x in r:
                if x.get("tile") and x.get("local"):
                    k = cell_kind(x["tile"]["tileName"], x["local"]["row"], x["local"]["col"])
                    if k:
                        x["local"]["cellKind"] = k
            json.dump(r, open(os.path.join(OUT, f), "w", encoding="utf8"), indent=1)


def ring_sat(img, cx, cy, w, h):
    """Mean HSV saturation (0..1) of the outer ring of a detection box - coloured token frames are saturated,
    flat grey/white tile art that merely correlates with a door/objective template is not."""
    H, W = img.shape[:2]
    x0, y0, x1, y1 = [int(round(v)) for v in (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)]
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    if x1 - x0 < 6 or y1 - y0 < 6:
        return 1.0
    hsv = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2HSV)
    m = np.ones(hsv.shape[:2], bool)
    bw = max(2, int(0.14 * min(x1 - x0, y1 - y0)))
    m[bw:-bw, bw:-bw] = False
    return float(hsv[:, :, 1][m].mean() / 255.0)


FRAME_FAMILIES = ("Door", "Objective")
MIN_RING_SAT = 0.15


def ring_hue_color(img, cx, cy, w, h):
    """Dominant frame colour (Red/Green/Blue) from the saturated pixels of the box ring."""
    H, W = img.shape[:2]
    x0, y0, x1, y1 = [int(round(v)) for v in (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)]
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    hsv = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2HSV)
    m = np.ones(hsv.shape[:2], bool)
    bw = max(2, int(0.14 * min(x1 - x0, y1 - y0)))
    m[bw:-bw, bw:-bw] = False
    m &= hsv[:, :, 1] > 80
    hh = hsv[:, :, 0][m].astype(int)
    if len(hh) < 5:
        return None
    red = int(((hh < 10) | (hh > 165)).sum()); grn = int(((hh >= 35) & (hh <= 85)).sum()); blu = int(((hh >= 90) & (hh <= 130)).sum())
    return max((red, "Red"), (grn, "Green"), (blu, "Blue"))[1]


def recolor_name(name, col):
    """Frame colour from the ring hue; Door keeps its Open/Closed state (template name) and uses the app's exact
    token names (Door-Closed-<C>, Door-Open-Red, Door-Open-Blue, Door-Open_Green)."""
    if name.startswith("Door"):
        if "-Open" in name:
            return "Door-Open_Green" if col == "Green" else "Door-Open-" + col
        return "Door-Closed-" + col
    return "Objective-" + col


def refilter(ids=None):
    """Post-pass over tokens/*.json using map.png: drop Door/Objective boxes whose ring is not saturated (tile art),
    re-colour them from the ring hue, rewrite JSON + tokens-debug.png. Idempotent."""
    for f in sorted(os.listdir(OUT)):
        if not f.endswith(".json") or (ids and f[:-5] not in ids):
            continue
        mid = f[:-5]
        raw = os.path.join(RAW, mid + ".json")
        if not os.path.exists(raw):
            continue
        d = json.load(open(raw, encoding="utf8"))
        res = json.load(open(os.path.join(OUT, f), encoding="utf8"))
        boards = []
        if d.get("tiles") and d.get("mapFile"):
            boards.append((d, d["mapFile"]))
        for b in d.get("extraBoards", []):
            if b.get("tiles") and b.get("mapFile"):
                boards.append((b, b["mapFile"]))
        imgs = {}
        keep = []
        for x in res:
            bi = x["board"]
            if bi >= len(boards):
                continue
            b, fname = boards[bi]
            if bi not in imgs:
                im = cv2.cvtColor(np.array(Image.open(os.path.join(WORK, mid, fname)).convert("RGB")), cv2.COLOR_RGB2BGR)
                ex, ey, ix, iy, cw, ch = grid_info(b, im.shape[1], im.shape[0], (b.get("rotationDetection") or {}).get("inset", 0.0))
                imgs[bi] = (im, ix, iy, cw, ch)
            im, ix, iy, cw, ch = imgs[bi]
            px, py = x["x"] / GRID * cw + ix, x["y"] / GRID * ch + iy
            x["_px"] = (px, py)
            if x["tokenName"].startswith(FRAME_FAMILIES):
                if ring_sat(im, px, py, *x["sizePx"]) < MIN_RING_SAT:
                    continue
                col = ring_hue_color(im, px, py, *x["sizePx"])
                fam = x["tokenName"].split("-")[0]
                if col and fam in ("Door", "Objective"):
                    x["tokenName"] = recolor_name(x["tokenName"], col)
            keep.append(x)
        for bi, (im, ix, iy, cw, ch) in imgs.items():
            vis = im.copy()
            for x in keep:
                if x["board"] != bi:
                    continue
                px, py = x["_px"]
                w, h = x["sizePx"]
                cv2.rectangle(vis, (int(px - w / 2), int(py - h / 2)), (int(px + w / 2), int(py + h / 2)), (0, 200, 0), 1)
                cv2.putText(vis, "%s %.2f" % (x["tokenName"].replace("Objective", "Obj").replace("Spawn", "Sp")[:12], x["score"]),
                            (int(px - w / 2), max(10, int(py - h / 2) - 2)), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 255), 1, cv2.LINE_AA)
            cv2.imwrite(os.path.join(WORK, mid, "tokens-debug%s.png" % ("" if bi == 0 else "-%d" % bi)), vis)
        for x in keep:
            x.pop("_px", None)
        json.dump(keep, open(os.path.join(OUT, f), "w", encoding="utf8"), indent=1)
        print("refiltered", mid, len(res), "->", len(keep), flush=True)


def process(mid, debug, thresh):
    path = os.path.join(RAW, mid + ".json")
    d = json.load(open(path, encoding="utf8"))
    boards = []
    if d.get("tiles") and d.get("mapFile"):
        boards.append((d, d["mapFile"]))
    for b in d.get("extraBoards", []):
        if b.get("tiles") and b.get("mapFile"):
            boards.append((b, b["mapFile"]))
    results = []
    dbg = []
    for bi, (b, fname) in enumerate(boards):
        mp = os.path.join(WORK, mid, fname)
        if not os.path.exists(mp):
            continue
        img = cv2.cvtColor(np.array(Image.open(mp).convert("RGB")), cv2.COLOR_RGB2BGR)
        H, W = img.shape[:2]
        inset = (b.get("rotationDetection") or {}).get("inset", 0.0)
        ex, ey, ix, iy, cw, ch = grid_info(b, W, H, inset)
        tile_px = (cw + ch) / 2
        lb = legend_boxes(d if bi == 0 else b, W, H)
        for c in detect(img, tile_px, thresh):
            score, name, cx, cy, ang, tw, th, f = c
            if any(l[0] <= cx <= l[2] and l[1] <= cy <= l[3] for l in lb):
                continue
            if name.startswith(FRAME_FAMILIES) and ring_sat(img, cx, cy, tw, th) < MIN_RING_SAT:
                continue
            if name.startswith(FRAME_FAMILIES):
                col = ring_hue_color(img, cx, cy, tw, th)
                if col is None:
                    continue  # no saturated frame pixels at all: tile art
                name = recolor_name(name, col)
            wx, wy, ex, ey = to_world(cx, cy, W, H, b, inset)
            loc = local_coords(wx, wy, b, ex, ey)
            rec = {
                "tokenName": name,
                "x": round(wx, 1),
                "y": round(wy, 1),
                "rotation": ang,
                "score": round(score, 3),
                "board": bi,
                "sizePx": [tw, th],
                "scaleRel": round(f, 2),
            }
            if loc:
                t, lc = loc
                rec["tile"] = {"tileName": t["tileName"], "gridX": t["gridX"], "gridY": t["gridY"], "rotation": t.get("rotation", 0)}
                rec["local"] = lc
            else:
                rec["tile"] = None
            edges = edge_of(wx, wy, ex, ey, margin=0.18 * GRID)
            rec["onBoardEdge"] = bool(edges)
            if edges:
                rec["edge"] = edges[0]
            results.append(rec)
            dbg.append((bi, c))
        if debug:
            vis = img.copy()
            for bi2, c in dbg:
                if bi2 != bi:
                    continue
                score, name, cx, cy, ang, tw, th, f = c
                p0 = (int(cx - tw / 2), int(cy - th / 2))
                p1 = (int(cx + tw / 2), int(cy + th / 2))
                cv2.rectangle(vis, p0, p1, (0, 200, 0), 1)
                cv2.putText(vis, "%s %.2f" % (name.replace("Objective", "Obj").replace("Spawn", "Sp")[:12], score),
                            (p0[0], max(10, p0[1] - 2)), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 255), 1, cv2.LINE_AA)
            outp = os.path.join(WORK, mid, "tokens-debug%s.png" % ("" if bi == 0 else "-%d" % bi))
            cv2.imwrite(outp, vis)
    os.makedirs(OUT, exist_ok=True)
    json.dump(results, open(os.path.join(OUT, mid + ".json"), "w", encoding="utf8"), indent=1)
    return results, d


def main():
    args = sys.argv[1:]
    debug = "--debug" in args
    thresh = DEFAULT_THRESH
    if "--thresh" in args:
        i = args.index("--thresh")
        thresh = float(args[i + 1])
        del args[i:i + 2]
    if "--refilter" in args:
        refilter([a for a in args if not a.startswith("--")])
        add_cellkind()
        write_report()
        return
    if "--cellkind-only" in args:
        add_cellkind()
        write_report()
        return
    allm = "--all" in args
    ids = [a for a in args if not a.startswith("--")]
    if not ids:
        ids = library_ready_ids()
    for mid in ids:
        if not os.path.exists(os.path.join(RAW, mid + ".json")):
            continue
        r, d = process(mid, debug, thresh)
        cnt = {}
        for x in r:
            cnt[x["tokenName"]] = cnt.get(x["tokenName"], 0) + 1
        print(mid, cnt, flush=True)
    if "--no-report" not in args:
        add_cellkind()
        write_report()


def family(n):
    return "Door" if n.startswith("Door") else "Spawn" if n.startswith("Spawn") else "Objective" if n.startswith("Objective") else n


def write_report():
    """Built from tokens/*.json so it covers every processed mission, whichever run produced it."""
    lines = ["# Token detection report", "",
             "Detected counts per mission vs approximate legend counts parsed from the page text (`Nx caption`).",
             "Legend counts are heuristic (some pages have no legend); `legend` lists only categories with a count.", ""]
    tot = {}
    rows = []
    for f in sorted(os.listdir(OUT)):
        if not f.endswith(".json"):
            continue
        mid = f[:-5]
        r = json.load(open(os.path.join(OUT, f), encoding="utf8"))
        cnt = {}
        for x in r:
            cnt[x["tokenName"]] = cnt.get(x["tokenName"], 0) + 1
            tot[x["tokenName"]] = tot.get(x["tokenName"], 0) + 1
        leg = None
        rp = os.path.join(RAW, mid + ".json")
        if os.path.exists(rp):
            leg = legend_counts(json.load(open(rp, encoding="utf8")))
        fam = {}
        for k, v in cnt.items():
            fam[family(k)] = fam.get(family(k), 0) + v
        flag = ""
        if leg:
            for k, v in leg.items():
                if k in fam and fam[k] != v:
                    flag += " MISMATCH(%s: detected %d vs legend %d)" % (k, fam[k], v)
                elif k not in fam and k in ("Objective", "Pimweapon Crate", "Door", "Exit", "Survivor Starting Zone"):
                    flag += " MISSING(%s: legend %d)" % (k, v)
        rows.append("- **%s**: %s | legend: %s%s" % (mid, ", ".join("%s x%d" % kv for kv in sorted(cnt.items())) or "none",
                    ", ".join("%s %d" % kv for kv in leg.items()) if leg else "-", flag))
    lines.append("Totals: " + ", ".join("%s %d" % kv for kv in sorted(tot.items())))
    lines.append("")
    lines.extend(rows)
    open(os.path.join(HERE, "tokens-report.md"), "w", encoding="utf8").write(os.linesep.join(lines) + os.linesep)


if __name__ == "__main__":
    main()
