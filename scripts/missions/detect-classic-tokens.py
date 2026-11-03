#!/usr/bin/env python3
"""Locate the printed tokens on the Classic (1st edition) fan missions' maps.

    python -I scripts/missions/detect-classic-tokens.py [--debug] [--dry] [--patch] [--only=car,door] [classic-a09 ...]    # default: every map-ready classic mission
    (--only=kind,..: redo just these kinds on top of the existing file;
     --patch: keep the template hits already in tokens/<id>.json, only redo the cheap extras: edge-sliver spawns, small start areas, scales)

Sibling of detect-tokens.py (which is built for the 2E-style WM/kvm maps), but the Classic pages print the SAME art the app ships as
Classic token art (public/images/tokens/classic-*.png, public/images/objectives/classic-*.png), so the templates are those files
themselves (no harvested legend icons) and the rotation of the best match is directly PlacedToken.rotation (clockwise degrees).

Inputs : raw/classic-<id>.json (mapGrid, mapRect, mapPage, mapRectManual for the blank-PDF missions, tiles), the mission PDF
         (references/..., untrusted: python -I) or its page-N.webp for the blank ones; src/data/missionLibrary.generated.ts to find the map-ready ids.
Output : tokens/classic-<id>.json  [{tokenName,x,y,rotation,score,board:0,kind}] in the raw board frame (world px at 128 px/tile, origin = top-left
         corner of the printed map block; build-library.mjs subtracts the min tile like for detect-tokens.py), plus
         work/classic/<id>/tokens-debug.png with --debug (git-ignored).
Method : the map block is rendered at 400 px/tile (PDF) or taken at native resolution (webp), every template is matched (normalised
         correlation, BGR) at the printed size of its type (sizes are the same fraction of a tile on every page: spawn 0.20, start 0.16, exit 0.20,
         door 0.12, objective 0.10, car 0.40) in 4 rotations (cars: 15 degree steps), then a global non-maximum suppression and a colour check.
         Overlapping hits of different templates keep the best.
"""
import glob
import json
import math
import os
import re
import sys

import cv2
import fitz
import numpy as np
from PIL import Image

sys.stdout.reconfigure(encoding="utf8")
fitz.TOOLS.mupdf_display_errors(False)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
RAW = os.path.join(HERE, "raw")
OUT = os.path.join(HERE, "tokens")
WORK = os.path.join(HERE, "work", "classic")
LIB = os.path.join(ROOT, "src", "data", "missionLibrary.generated.ts")
IMG = os.path.join(ROOT, "public", "images")
GRID = 128
PX_PER_TILE = 400

PO = "classic-prison-outbreak-"
# kind -> (printed width as a fraction of a tile, rotation step in degrees, min score, uses alpha mask, templates {token id: folder})
KINDS = {
    "spawn": (0.20, 90, 0.62, False, {
        "classic-base-Spawn-Point-Red": "tokens", "classic-base-Spawn-Point-Blue": "tokens",
        "classic-prison-outbreak-Spawn-Point-Green": "tokens", "classic-prison-outbreak-Spawn-Point-Violet": "tokens",
        "classic-prison-outbreak-Spawn-Point-White": "tokens", "classic-prison-outbreak-Spawn-Point-Yellow": "tokens"}),
    "start": (0.16, 360, 0.70, False, {"classic-extras-Starting-Area": "tokens"}),
    "exit": (0.20, 90, 0.70, False, {"classic-base-Exit": "tokens"}),
    "door": (0.12, 90, 0.76, False, {
        "classic-base-Door-Neutral": "tokens", "classic-base-Door-Neutral-Open": "tokens", "classic-base-Door-Blue": "tokens",
        "classic-base-Door-Blue-Open": "tokens", "classic-base-Door-Green": "tokens", "classic-base-Door-Green-Open": "tokens",
        PO + "Door-Violet": "tokens", PO + "Door-Violet-Open": "tokens", PO + "Door-White": "tokens", PO + "Door-White-Open": "tokens",
        PO + "Door-Yellow": "tokens", PO + "Door-Yellow-Open": "tokens", "classic-rue-morgue-Door-Pink": "tokens", "classic-rue-morgue-Door-Pink-Open": "tokens"}),
    "objective": (0.10, 360, 0.74, False, {
        "classic-base-Objective-Red": "objectives", "classic-base-Objective-Blue": "objectives", "classic-base-Objective-Green": "objectives",
        PO + "Objective-Violet": "objectives", PO + "Objective-White": "objectives", PO + "Objective-Yellow": "objectives",
        "classic-rue-morgue-Objective-Pink": "objectives"}),
    "barricade": (0.20, 90, 0.80, False, {"classic-toxic-city-mall-Barricade-Complete": "tokens"}),
    "malldoor": (0.15, 90, 0.66, False, {"classic-toxic-city-mall-Mall-Door-Closed": "tokens"}),  # (the Open art matches the green striped cell doors, not worth it)
    "switch": (0.125, 90, 0.74, False, {PO + "Switch-Violet": "tokens", PO + "Switch-White": "tokens", PO + "Switch-Yellow": "tokens"}),
    "locator": (0.10, 360, 0.72, False, {"classic-rue-morgue-Spawn-Locator-%d" % i: "tokens" for i in range(1, 7)}),
    "trigger": (0.125, 360, 0.72, False, {"classic-rue-morgue-Event-Trigger-Question": "tokens", "classic-rue-morgue-Event-Triggered-Check": "tokens"}),
    "car": (0.40, 15, 0.61, True, {
        "classic-base-Car-Police": "tokens", "classic-base-Car-Pimpmobile": "tokens", PO + "Car-Taxi": "tokens", PO + "Car-Hippiemobile": "tokens",
        PO + "Car-Muscle-Car": "tokens"}),
}
SPREAD = (0.88, 1.0, 1.12)  # printed size varies a little between pages


def read_png(token_id, folder):
    a = np.array(Image.open(os.path.join(IMG, folder, token_id + ".png")).convert("RGBA"))
    return cv2.cvtColor(a[:, :, :3], cv2.COLOR_RGB2BGR), (a[:, :, 3] > 128).astype(np.uint8) * 255


def rotated(bgr, mask, ang):
    """Rotate clockwise by `ang` degrees (multiples of 90 exactly, otherwise a padded warp)."""
    k = ang % 360
    if k % 90 == 0:
        n = k // 90
        return np.ascontiguousarray(np.rot90(bgr, -n)), np.ascontiguousarray(np.rot90(mask, -n))
    h, w = bgr.shape[:2]
    c = (w / 2, h / 2)
    M = cv2.getRotationMatrix2D(c, -ang, 1.0)
    cos, sin = abs(M[0, 0]), abs(M[0, 1])
    nw, nh = int(h * sin + w * cos) + 1, int(h * cos + w * sin) + 1
    M[0, 2] += nw / 2 - c[0]
    M[1, 2] += nh / 2 - c[1]
    r = cv2.warpAffine(bgr, M, (nw, nh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    rm = cv2.warpAffine(mask, M, (nw, nh), flags=cv2.INTER_NEAREST, borderValue=0)
    return r, (rm > 127).astype(np.uint8) * 255


_cache = {}


def template(token_id, folder, width_px, ang):
    key = (token_id, int(round(width_px)), ang)
    if key not in _cache:
        bgr, mask = read_png(token_id, folder)
        sc = width_px / bgr.shape[1]
        b = cv2.resize(bgr, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
        m = cv2.resize(mask, None, fx=sc, fy=sc, interpolation=cv2.INTER_NEAREST)
        _cache[key] = rotated(b, m, ang)
    return _cache[key]


MARGIN = 0.25  # tiles of page rendered around the map block: tokens printed on the border (start areas, spawns) stick out of the picture


def map_image(rec):
    """-> (BGR image of the map block plus a MARGIN border, pixels per tile, (ox, oy) = pixel offset of the map block's corner in that image)."""
    cols, rows = rec["mapGrid"]
    if rec.get("verifiedMap"):  # hand-verified layout (possibly several boards): classic-map.py stitches them
        import importlib.util
        spec = importlib.util.spec_from_file_location("classic_map", os.path.join(HERE, "classic-map.py"))
        cm = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cm)
        return cm.stitch(rec, PX_PER_TILE, MARGIN, native_webp=True)
    if rec.get("mapRectManual"):
        pg, x0, y0, x1, y1 = rec["mapRectManual"]
        ref = os.path.dirname(os.path.join(ROOT, rec["pdf"]))
        page = cv2.imread(os.path.join(ref, "page-%d.webp" % (pg + 1)))
        m = MARGIN * (x1 - x0) / cols
        ex0, ey0 = max(0, int(x0 - m)), max(0, int(y0 - m))
        crop = page[ey0:int(y1 + m), ex0:int(x1 + m)]
        return crop, (x1 - x0) / cols, (int(x0) - ex0, int(y0) - ey0)
    doc = fitz.open(os.path.join(ROOT, rec["pdf"]))
    page = doc[rec["mapPage"]]
    rect = fitz.Rect(rec["mapRect"])
    z = cols * PX_PER_TILE / rect.width
    m = MARGIN * rect.width / cols
    ext = fitz.Rect(rect.x0 - m, rect.y0 - m, rect.x1 + m, rect.y1 + m) & page.rect
    pix = page.get_pixmap(matrix=fitz.Matrix(z, z), clip=ext, alpha=False)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    img = cv2.cvtColor(img[:, :, :3], cv2.COLOR_RGB2BGR)
    return img, rect.width * z / cols, (int(round((rect.x0 - ext.x0) * z)), int(round((rect.y0 - ext.y0) * z)))


def allowed(tid, exps):
    """Expansion art only on missions whose tiles come from that box (a numbered circle must not match a Rue Morgue spawn locator)."""
    if tid == "classic-prison-outbreak-Spawn-Point-Green":
        return True  # the only green zombie spawn art of the Classic catalog
    for prefix, boxes in (("classic-prison-outbreak-", {"prison-outbreak"}), ("classic-rue-morgue-", {"rue-morgue", "angry-neighbors"}),
                          ("classic-toxic-city-mall-", {"toxic-city-mall"})):
        if tid.startswith(prefix):
            return bool(boxes & exps)
    return True


def candidates(img, pitch, g=1.0, exps=frozenset()):
    """All raw hits [(score, cx, cy, kind, token id, rotation, size px)] above the per-kind minimum."""
    out = []
    # tokens sit on the map border with their centre line on the edge (spawn zones, exits...): half of them is cropped away. Mirroring
    # the border pixels completes such a half token (they are nearly symmetric) so the match is found; `pad` is subtracted again below.
    pad = int(0.16 * pitch)
    full = cv2.copyMakeBorder(img, pad, pad, pad, pad, cv2.BORDER_REFLECT)
    for kind, (frac, step, minscore, use_mask, tpls) in KINDS.items():
        # cars are big: matched on a half-resolution copy (4x faster), result coordinates scaled back
        zoom = 0.5 if kind == "car" and pitch > 330 else 1.0
        img = cv2.resize(full, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_AREA) if zoom != 1.0 else full
        H, W = img.shape[:2]
        for tid, folder in tpls.items():
            if not allowed(tid, exps):
                continue
            # cars do not follow the token-size factor g of small tokens as closely: try three sizes (g only matters on pages with big tokens)
            for spread in ((0.9, 1.0, 1.1) if kind == "car" else SPREAD):
                wpx = frac * pitch * (g if kind != "car" or g >= 1.2 else 1.0) * spread * zoom
                for ang in range(0, 360, step):
                    t, m = template(tid, folder, wpx, ang)
                    if t.shape[0] >= H or t.shape[1] >= W:
                        continue
                    if use_mask:
                        r = cv2.matchTemplate(img, t, cv2.TM_CCOEFF_NORMED, mask=m)
                    else:
                        r = cv2.matchTemplate(img, t, cv2.TM_CCOEFF_NORMED)
                    r = np.nan_to_num(r, nan=0.0, posinf=0.0, neginf=0.0)
                    # open doors print a little less crisply (0.75-0.78 on the dark c07 maps): floor 0.04 lower
                    ys, xs = np.where(r >= minscore - (0.04 if tid.endswith('-Open') and kind == 'door' else 0.0))
                    if len(ys) > 400:  # keep the strongest only
                        top = np.argsort(r[ys, xs])[::-1][:400]
                        ys, xs = ys[top], xs[top]
                    for y, x in zip(ys, xs):
                        out.append((float(r[y, x]), (x + t.shape[1] / 2) / zoom - pad, (y + t.shape[0] / 2) / zoom - pad, kind, tid, ang, wpx / zoom, t.shape[1] / zoom, t.shape[0] / zoom))
    return out


GS = (0.8, 0.87, 0.94, 1.0, 1.08, 1.17, 1.26, 1.36, 1.47, 1.59, 1.72)  # printed token size relative to the usual one (it follows the page layout, not the tile)


def calibrate(img, pitch):
    """Pick the page's token-size factor g: the one at which reference templates (door, spawn, objective) match best."""
    refs = [("door", "classic-base-Door-Neutral", "tokens", (0, 90, 180, 270)), ("spawn", "classic-base-Spawn-Point-Red", "tokens", (0, 90)),
            ("objective", "classic-base-Objective-Red", "objectives", (0,))]
    H, W = img.shape[:2]
    best, bestg = -1, 1.0
    for g in GS:
        tot = []
        for kind, tid, folder, rots in refs:
            sc = 0.0
            for ang in rots:
                t, _ = template(tid, folder, KINDS[kind][0] * pitch * g, ang)
                if t.shape[0] >= H or t.shape[1] >= W:
                    continue
                r = np.nan_to_num(cv2.matchTemplate(img, t, cv2.TM_CCOEFF_NORMED))
                sc = max(sc, float(r.max()))
            tot.append(sc)
        tot.sort(reverse=True)
        score = tot[0] + tot[1]  # the two best reference types (a page may lack one of them)
        if score > best + 0.01:  # ties keep the smaller factor
            best, bestg = score, g
    return bestg


def colour_ok(img, c, tid, folder):
    """The mean colour inside the matched box must be close to the template's (guards against grey tile art that merely correlates)."""
    score, cx, cy, kind, _, ang, wpx, tw, th = c
    bgr, mask = read_png(tid, folder)
    tw, th = int(tw), int(th)
    x0, y0 = int(cx - tw / 2), int(cy - th / 2)
    patch = img[max(0, y0):y0 + th, max(0, x0):x0 + tw]
    if patch.size == 0:
        return False
    tm = cv2.resize(bgr, (patch.shape[1], patch.shape[0]), interpolation=cv2.INTER_AREA) if patch.shape[:2] != bgr.shape[:2] else bgr
    d = np.abs(patch.reshape(-1, 3).astype(float).mean(axis=0) - tm.reshape(-1, 3).astype(float).mean(axis=0)).max()
    if d >= 55:
        return False
    if "Door-White" in tid:  # a white frame is the only cue: demand a bright ring (grey road art merely correlates with the grey interior)
        ring = np.ones(patch.shape[:2], bool)
        m = max(2, int(0.14 * min(patch.shape[:2])))
        ring[m:-m, m:-m] = False
        return float((patch[ring].min(axis=1) >= 238).mean()) >= 0.6
    return True


def nms(cands):
    cands = sorted(cands, key=lambda c: -c[0])
    keep = []
    for c in cands:
        near = False
        for k in keep:
            # the two boxes' centres closer than ~0.45 of the smaller box side -> same object (a token printed ON a car is not the car)
            la, lb = max(c[7], c[8]), max(k[7], k[8])
            if max(la, lb) > 2 * min(la, lb):
                continue
            if math.hypot(c[1] - k[1], c[2] - k[2]) < 0.45 * min(min(c[7], c[8]), min(k[7], k[8])):
                near = True
                break
        if not near:
            keep.append(c)
    return keep


def map_ready_ids():
    txt = open(LIB, encoding="utf8").read()
    ids = []
    for p in re.split(r'\n  \{\n    "id": "', txt)[1:]:
        mid = p.split('"', 1)[0]
        if mid.startswith("classic-") and '"mapReady": true' in p:
            ids.append(mid)
    return ids


FOLDER = {tid: f for (_, _, _, _, tp) in KINDS.values() for tid, f in tp.items()}


# Spawn zones are printed centred on the board edge and the map picture ends exactly there, so some are only a thin cropped sliver
# (the template matcher cannot see those). A run of saturated spawn colour hugging a border is a spawn zone centred on that border.
SLIVER = {"red": ("classic-base-Spawn-Point-Red", lambda h, sat, v: ((h <= 6) | (h >= 174)) & (sat >= 170) & (v >= 70)),
          "blue": ("classic-base-Spawn-Point-Blue", lambda h, sat, v: (h >= 98) & (h <= 112) & (sat >= 170) & (v >= 100)),
          "green": ("classic-prison-outbreak-Spawn-Point-Green", lambda h, sat, v: (h >= 55) & (h <= 85) & (sat >= 120) & (v >= 100))}


def sliver_spawns(img, pitch, have, objectives=()):
    H, W = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    h, sat, v = hsv[:, :, 0].astype(int), hsv[:, :, 1].astype(int), hsv[:, :, 2].astype(int)
    depth = max(3, int(0.05 * pitch))
    out = []
    for side in ("top", "bottom", "left", "right"):
        # band[i, j]: j runs along the border
        o = 3  # the render has a 1-3 px white margin
        sl = {"top": (slice(o, o + depth), slice(None)), "bottom": (slice(H - o - depth, H - o), slice(None)),
              "left": (slice(None), slice(o, o + depth)), "right": (slice(None), slice(W - o - depth, W - o))}[side]
        for colour, (tid, fn) in SLIVER.items():
            m = fn(h[sl], sat[sl], v[sl])
            ax = 0 if side in ("top", "bottom") else 1
            # the art is the colour plus black zombie silhouettes
            col = m.mean(axis=ax)
            on = (m | (v[sl] < 70)).mean(axis=ax) >= 0.8
            gap = max(2, int(0.02 * pitch))  # close small gaps (silhouette holes)
            on = np.convolve(on.astype(float), np.ones(2 * gap + 1), mode="same") > gap
            j = 0
            while j < len(on):
                if not on[j]:
                    j += 1
                    continue
                k = j
                while k < len(on) and on[k]:
                    k += 1
                length = (k - j) / pitch
                if 0.12 <= length <= 0.34 and col[j:k].mean() >= 0.25:
                    mid = (j + k) / 2
                    cx, cy = {"top": (mid, 0), "bottom": (mid, H), "left": (0, mid), "right": (W, mid)}[side]
                    # a pile of objective tokens (black squares with red X) on the border looks like a red/black sliver too
                    if all(math.hypot(cx - hx, cy - hy) > 0.25 * pitch for hx, hy in have) and all(math.hypot(cx - ox_, cy - oy_) > 0.085 * pitch for ox_, oy_ in objectives):
                        out.append((tid, cx, cy, 0 if side in ("top", "bottom") else 90, colour))
                j = k
    return out


def start_multiscale(img, pitch):
    """Some pages print the Starting Area smaller than 0.16 tile: retry smaller sizes when nothing was found."""
    best = None
    for frac in (0.09, 0.11, 0.13, 0.15, 0.18, 0.22):
        t, _ = template("classic-extras-Starting-Area", "tokens", frac * pitch, 0)
        if t.shape[0] >= img.shape[0] or t.shape[1] >= img.shape[1]:
            continue
        r = np.nan_to_num(cv2.matchTemplate(img, t, cv2.TM_CCOEFF_NORMED))
        y, x = np.unravel_index(np.argmax(r), r.shape)
        if best is None or r[y, x] > best[0]:
            best = (float(r[y, x]), x + t.shape[1] / 2, y + t.shape[0] / 2, frac)
    return best


def process(mid, debug, dry, patch=False, only=()):
    rec = json.load(open(os.path.join(RAW, mid + ".json"), encoding="utf8"))
    full, pitch, (ox, oy) = map_image(rec)
    img = full[oy:oy + int(round(rec['mapGrid'][1] * pitch)), ox:ox + int(round(rec['mapGrid'][0] * pitch))]  # the map block itself
    exps = {re.match(r"classic-(.+)-\d+[A-Z]$", t["tileName"]).group(1) for t in rec["tiles"]}
    if patch:  # re-run only the cheap extras on a previous template run
        toks = [t for t in json.load(open(os.path.join(OUT, mid + ".json"), encoding="utf8")) if t["kind"] not in ("sliver",) and not t.get("extra")]
        keep = []
    elif only:  # redo the template matching of some kinds only, keep the other hits of the previous run
        old = json.load(open(os.path.join(OUT, mid + ".json"), encoding="utf8"))
        toks = [t for t in old if t["kind"] not in only and not t.get("extra")]
        g = calibrate(full, pitch)
        all_kinds = dict(KINDS)
        KINDS.clear()
        KINDS.update({k: v for k, v in all_kinds.items() if k in only})
        keep = nms([c for c in candidates(full, pitch, g, exps) if colour_ok(full, c, c[4], FOLDER[c[4]])])
        KINDS.clear()
        KINDS.update(all_kinds)
        for score, cx, cy, kind, tid, ang, wpx, tw, th in keep:
            cx, cy = cx - ox, cy - oy
            if not (-MARGIN * pitch <= cx <= img.shape[1] + MARGIN * pitch and -MARGIN * pitch <= cy <= img.shape[0] + MARGIN * pitch):
                continue
            cx, cy = min(max(cx, 0.0), img.shape[1]), min(max(cy, 0.0), img.shape[0])
            toks.append({"tokenName": tid, "x": round(cx / pitch * GRID, 1), "y": round(cy / pitch * GRID, 1), "rotation": ang % 360,
                         "score": round(score, 3), "board": 0, "kind": kind, "sizeFrac": round(wpx / pitch, 3)})
    else:
        g = calibrate(full, pitch)
        cands = [c for c in candidates(full, pitch, g, exps) if colour_ok(full, c, c[4], FOLDER[c[4]])]
        keep = nms(cands)
        toks = []
        for score, cx, cy, kind, tid, ang, wpx, tw, th in keep:
            cx, cy = cx - ox, cy - oy
            if not (-MARGIN * pitch <= cx <= img.shape[1] + MARGIN * pitch and -MARGIN * pitch <= cy <= img.shape[0] + MARGIN * pitch):
                continue
            cx, cy = min(max(cx, 0.0), img.shape[1]), min(max(cy, 0.0), img.shape[0])  # centres a little outside the picture sit on its border
            toks.append({"tokenName": tid, "x": round(cx / pitch * GRID, 1), "y": round(cy / pitch * GRID, 1), "rotation": ang % 360,
                         "score": round(score, 3), "board": 0, "kind": kind, "sizeFrac": round(wpx / pitch, 3)})
    have = [(t["x"] / GRID * pitch, t["y"] / GRID * pitch) for t in toks if t["kind"] in ("spawn", "locator")]
    objs = [(t["x"] / GRID * pitch, t["y"] / GRID * pitch) for t in toks if t["kind"] == "objective"]
    for tid, cx, cy, rot, colour in sliver_spawns(img, pitch, have, objs):
        toks.append({"tokenName": tid, "x": round(cx / pitch * GRID, 1), "y": round(cy / pitch * GRID, 1), "rotation": rot, "score": 0.6,
                     "board": 0, "kind": "spawn", "sizeFrac": 0.2, "extra": "sliver"})
    if not any(t["kind"] == "start" for t in toks):
        b = start_multiscale(full, pitch)
        if b and b[0] >= 0.72:
            bx, by = min(max(b[1] - ox, 0.0), img.shape[1]), min(max(b[2] - oy, 0.0), img.shape[0])
            toks.append({"tokenName": "classic-extras-Starting-Area", "x": round(bx / pitch * GRID, 1), "y": round(by / pitch * GRID, 1), "rotation": 0,
                         "score": round(b[0], 3), "board": 0, "kind": "start", "sizeFrac": b[3], "extra": "small"})
    for t in toks:  # PlacedToken.scale = printed width (tiles, 128 px each) / art width
        t["scale"] = round(t["sizeFrac"] * GRID / read_png(t["tokenName"], FOLDER[t["tokenName"]])[0].shape[1], 3)
    toks.sort(key=lambda t: (t["kind"], t["y"], t["x"]))
    if debug:
        d = img.copy()
        for t in toks:
            cx, cy = t["x"] / GRID * pitch, t["y"] / GRID * pitch
            w = t["sizeFrac"] * pitch
            cv2.rectangle(d, (int(cx - w / 2), int(cy - w / 4)), (int(cx + w / 2), int(cy + w / 4)), (0, 255, 255), 2)
            cv2.putText(d, "%s %.2f r%d" % (t["tokenName"].split("-", 2)[-1][:14], t["score"], t["rotation"]), (int(cx - w / 2), int(cy - w / 4) - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 0, 255), 2)
        os.makedirs(os.path.join(WORK, mid), exist_ok=True)
        cv2.imwrite(os.path.join(WORK, mid, "tokens-debug.png"), d)
    if not dry:
        with open(os.path.join(OUT, mid + ".json"), "w", encoding="utf8") as f:
            json.dump(toks, f, indent=1, ensure_ascii=False)
            f.write(chr(10))
    return toks


def _job(a):
    return a[0], process(*a)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    ids = args or map_ready_ids()
    import multiprocessing as mp
    only = tuple(k for a in sys.argv if a.startswith("--only=") for k in a[7:].split(","))
    jobs = [(mid, "--debug" in sys.argv, "--dry" in sys.argv, "--patch" in sys.argv, only) for mid in ids]
    with mp.Pool(min(10, len(jobs))) as pool:
        for mid, toks in pool.imap(_job, jobs):
            cnt = {}
            for t in toks:
                cnt[t["kind"]] = cnt.get(t["kind"], 0) + 1
            print(mid, len(toks), " ".join("%s:%d" % kv for kv in sorted(cnt.items())), flush=True)


if __name__ == "__main__":
    main()
