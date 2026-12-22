#!/usr/bin/env python3
"""
Builds `ZombicideNote.ttf`, an original distressed condensed display font drawn
for this project (Note card back: "NOTE" / "#N").

Every letter shape is defined by the geometry code below (polygons, rounded
rectangles and Bezier paths). No font file is read, traced or measured.

Pipeline per glyph, all with deterministic per-glyph seeds:
  1. rasterise the clean shape (1.5 px per design unit; cap height = 1000 units)
  2. low-frequency warp, so stroke widths, ends and stems are slightly uneven
  3. signed-distance-field noise for irregular edges (some stretches stay clean)
  4. clustered edge bites, horizontal scratches and small holes/specks
  5. trace the mask back to quadratic TrueType outlines

Accented capitals are composites (base letter + accent glyph).

Run with:
    python scripts/cards/build-note-font.py
"""
from __future__ import annotations

import math
import zlib
from pathlib import Path

import cv2
import numpy as np
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_FONT_PATH = REPO_ROOT / "public" / "fonts" / "CardNote" / "ZombicideNote.ttf"

UPM = 1000
CAP_UNITS = 720          # cap height in font units
ASCENT = 920
DESCENT = -220
PX = 1.5                 # raster pixels per design unit
MARGIN = 120             # design units around a glyph on the raster
TOP = 1300               # design units above the baseline on the raster
BOTTOM = 280             # design units below the baseline on the raster
SIDE_BEARING = 35        # design units; letter gap = 2 * this = 0.07 cap height


# ---------------------------------------------------------------- geometry ----
def bez(start, *segs, steps: int = 24):
    """Closed path from line ('L', p) and cubic ('C', c1, c2, p) segments."""
    pts = [start]
    for seg in segs:
        if seg[0] == "L":
            pts.append(seg[1])
            continue
        p0, c1, c2, p3 = pts[-1], seg[1], seg[2], seg[3]
        for i in range(1, steps + 1):
            t = i / steps
            u = 1 - t
            pts.append(tuple(u**3 * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t**3 * p3[k] for k in (0, 1)))
    return pts


def L(x, y):
    return ("L", (x, y))


def C(a, b, c, d, e, f):
    return ("C", (a, b), (c, d), (e, f))


def rr(x0, y0, x1, y1, tl=0, tr=0, br=0, bl=0, power: float = 2.5):
    """Rectangle with squarish (superellipse) corners. A corner is a radius or (rx, ry)."""
    pts = []
    corners = [
        (tr, x1, y1, -1, -1, 90, 0),
        (br, x1, y0, -1, 1, 0, -90),
        (bl, x0, y0, 1, 1, -90, -180),
        (tl, x0, y1, 1, -1, 180, 90),
    ]
    for r, x, y, sx, sy, a0, a1 in corners:
        rx, ry = r if isinstance(r, tuple) else (r, r)
        if rx <= 0 or ry <= 0:
            pts.append((x, y))
            continue
        cx, cy = x + sx * rx, y + sy * ry
        for i in range(19):
            a = math.radians(a0 + (a1 - a0) * i / 18)
            c, s = math.cos(a), math.sin(a)
            pts.append((cx + rx * math.copysign(abs(c) ** (2 / power), c),
                        cy + ry * math.copysign(abs(s) ** (2 / power), s)))
    return pts


def box(x0, y0, x1, y1, r=14):
    return rr(x0, y0, x1, y1, r, r, r, r, power=2.0)


def oval(x0, y0, x1, y1, rx, ry, power=2.5):
    r = (rx, ry)
    return rr(x0, y0, x1, y1, r, r, r, r, power)


def add(*polys):
    return [(True, p) for p in polys]


def sub(*polys):
    return [(False, p) for p in polys]


def round_o(width: float, slot: float):
    cx = width / 2
    return add(oval(0, -6, width, 1006, 235, 300)) + sub(oval(cx - slot / 2, 198, cx + slot / 2, 802, slot * 0.48, 105))


def glyph_six():
    return add(bez((510, 735), L(312, 728), C(312, 795, 302, 822, 272, 822), C(230, 822, 215, 785, 215, 600),
                   C(250, 638, 292, 658, 345, 658), C(478, 658, 545, 560, 545, 345), C(545, 105, 450, -6, 280, -6),
                   C(82, -6, 8, 130, 8, 500), C(8, 850, 90, 1006, 280, 1006), C(430, 1006, 510, 912, 510, 735))) \
        + sub(oval(217, 188, 345, 478, 62, 90))


def rotate180(ops, width):
    return [(flag, [(width - x, 1000 - y) for x, y in p]) for flag, p in ops]


def hash_sign():
    lean = 0.176  # tan(10 deg)

    def upright(cx):
        return [(cx - 52, 32), (cx + 58, 32), (cx + 56 + 838 * lean, 870), (cx - 56 + 838 * lean, 868)]

    def crossbar(x0, x1, yc):
        return [(x0, yc - 70), (x1, yc - 40), (x1 + 6, yc + 70), (x0 + 6, yc + 40)]

    return add(upright(100), upright(285), crossbar(-2, 468, 312), crossbar(45, 515, 592))


def dot(x, y=0, w=215, h=205):
    return oval(x, y - 4, x + w, y + h, 70, 70, 2.6)


def glyphs_def() -> dict[str, tuple[float, list]]:
    """char -> (advance body width, ops). Design units, cap height 1000, y up."""
    g: dict[str, tuple[float, list]] = {}

    g["A"] = (570, add([(0, 0), (130, 975), (165, 1000), (405, 1000), (440, 975), (570, 0), (356, 0), (340, 205),
                        (232, 205), (215, 0)]) + sub([(245, 385), (327, 385), (300, 760), (274, 760)]))
    g["B"] = (535, add(rr(0, 0, 505, 1000, 24, (190, 200), 60, 24), rr(0, 0, 535, 565, 0, (170, 130), (200, 230), 24))
              + sub(oval(215, 598, 318, 805, 48, 55), oval(215, 195, 325, 405, 50, 60), [(560, 585), (470, 540), (560, 500)]))
    g["C"] = (530, add(oval(0, -6, 530, 1006, 235, 290)) + sub(oval(212, 198, 345, 802, 68, 110),
              [(290, 345), (570, 325), (570, 672), (290, 655)]))
    g["D"] = (545, add(rr(0, 0, 545, 1000, 24, (250, 300), (250, 300), 24))
              + sub(rr(215, 198, 342, 802, 14, (80, 140), (80, 140), 14)))
    g["E"] = (460, add(box(0, 0, 218, 1000, 20), box(0, 802, 450, 1000, 18), box(150, 405, 412, 600),
                       box(0, 0, 462, 202, 18)))
    g["F"] = (440, add(box(0, 0, 218, 1000, 20), box(0, 802, 440, 1000, 18), box(150, 395, 405, 592)))
    g["G"] = (555, add(oval(0, -6, 555, 1006, 235, 290))
              + sub(oval(215, 198, 350, 802, 68, 110), [(290, 470), (590, 470), (590, 668), (290, 652)])
              + add(box(285, 355, 553, 535), box(345, 30, 553, 500, 40)))
    g["H"] = (560, add(box(0, 0, 217, 1000, 18), box(345, 0, 560, 1000, 18), box(180, 402, 380, 600)))
    g["I"] = (232, add([(6, 0), (14, 500), (0, 1000), (232, 1000), (220, 500), (228, 0)]))
    g["J"] = (445, add(rr(0, -4, 445, 500, 0, 0, (215, 250), (215, 250)), box(230, 250, 445, 1000, 18))
              + sub([(-40, 340), (230, 325), (230, 600), (-40, 600)], oval(198, 190, 232, 420, 16, 40),
                    box(196, 320, 231, 600, 2)))
    g["K"] = (560, add(box(0, 0, 215, 1000, 18), [(160, 370), (325, 1000), (550, 1000), (245, 330)],
                       [(170, 520), (330, 660), (565, 0), (335, 0)]))
    g["L"] = (435, add(box(0, 0, 218, 1000, 20), box(0, 0, 438, 204, 18)))
    g["M"] = (700, add([(0, 0), (6, 1000), (265, 1000), (350, 575), (435, 1000), (694, 1000), (700, 0), (505, 0),
                        (505, 575), (415, 215), (285, 215), (195, 575), (195, 0)]))
    g["N"] = (580, add([(0, 0), (4, 1000), (232, 1000), (372, 525), (368, 1000), (578, 1000), (580, 0), (355, 0),
                        (212, 480), (214, 0)]))
    g["O"] = (560, round_o(560, 162))
    g["P"] = (510, add(box(0, 0, 217, 1000, 18), rr(0, 405, 510, 1000, 20, (200, 240), (200, 240), 10))
              + sub(oval(216, 598, 314, 808, 46, 60)))
    g["Q"] = (570, round_o(560, 162) + add([(280, 300), (420, 350), (590, -45), (440, -75)]))
    g["R"] = (545, add(box(0, 0, 217, 1000, 18), rr(0, 415, 525, 1000, 20, (210, 230), (180, 210), 10),
                       [(200, 500), (475, 520), (550, 0), (325, 0), (300, 330)])
              + sub(oval(216, 605, 318, 808, 46, 60)))
    g["S"] = (510, add(bez((495, 712), L(300, 700), C(300, 785, 290, 815, 252, 815), C(218, 815, 208, 792, 208, 745),
                           C(208, 685, 245, 655, 342, 595), C(470, 515, 512, 440, 512, 285), C(512, 95, 420, -6, 258, -6),
                           C(92, -6, 5, 92, 5, 308), L(205, 318), C(205, 220, 216, 186, 258, 186),
                           C(298, 186, 310, 216, 310, 272), C(310, 336, 285, 368, 188, 428), C(55, 512, 10, 590, 10, 735),
                           C(10, 912, 95, 1006, 258, 1006), C(422, 1006, 495, 905, 495, 712))))
    g["T"] = (500, add(box(0, 797, 500, 1000, 18), [(128, 0), (124, 850), (376, 850), (372, 0)]))
    g["U"] = (548, add(rr(0, -6, 548, 1000, 18, 18, (245, 290), (245, 290)))
              + sub(rr(214, 198, 336, 1100, 0, 0, (58, 90), (58, 90))))
    g["V"] = (545, add([(0, 1000), (218, 1000), (273, 340), (327, 1000), (545, 1000), (408, 0), (140, 0)]))
    g["W"] = (770, add([(0, 1000), (200, 1000), (235, 385), (300, 1000), (470, 1000), (535, 385), (570, 1000),
                        (770, 1000), (665, 0), (465, 0), (385, 600), (305, 0), (105, 0)]))
    g["X"] = (545, add([(0, 1000), (228, 1000), (273, 710), (318, 1000), (545, 1000), (394, 515), (550, 0),
                        (322, 0), (273, 320), (224, 0), (-4, 0), (151, 515)]))
    g["Y"] = (545, add([(0, 1000), (226, 1000), (274, 715), (320, 1000), (545, 1000), (382, 420), (380, 0),
                        (165, 0), (164, 420)]))
    g["Z"] = (480, add([(12, 1000), (475, 1000), (475, 815), (248, 202), (482, 202), (482, 0), (0, 0), (0, 188),
                        (228, 798), (12, 798)]))

    g["0"] = (562, round_o(562, 172))
    g["1"] = (375, add([(128, 0), (126, 725), (0, 690), (0, 855), (150, 1000), (350, 1000), (346, 0)]))
    g["2"] = (530, add(bez((10, 695), C(10, 900, 100, 1006, 270, 1006), C(432, 1006, 522, 905, 522, 725),
                           C(522, 580, 450, 495, 355, 355), L(268, 202), L(530, 202), L(530, 0), L(10, 0), L(10, 175),
                           C(100, 360, 305, 590, 305, 722), C(305, 790, 295, 815, 262, 815),
                           C(228, 815, 216, 785, 216, 690))))
    g["3"] = (532, add(bez((18, 715), C(22, 910, 110, 1006, 265, 1006), C(430, 1006, 512, 910, 512, 750),
                           C(512, 630, 475, 558, 402, 520), C(495, 478, 532, 398, 532, 270),
                           C(532, 92, 432, -6, 267, -6), C(100, -6, 12, 90, 8, 292), L(215, 298),
                           C(215, 218, 227, 186, 264, 186), C(304, 186, 314, 218, 314, 300),
                           C(314, 390, 292, 416, 178, 418), L(180, 606), C(280, 610, 304, 640, 304, 718),
                           C(304, 788, 294, 815, 262, 815), C(230, 815, 220, 790, 220, 712))))
    g["4"] = (565, add([(285, 1000), (500, 1000), (500, 385), (568, 385), (568, 195), (500, 195), (500, 0),
                        (290, 0), (290, 195), (0, 195), (0, 375)]) + sub([(292, 378), (292, 695), (168, 378)]))
    g["5"] = (527, add(bez((48, 1000), L(498, 1000), L(498, 802), L(250, 802), L(240, 622),
                           C(275, 650, 310, 662, 347, 662), C(472, 662, 527, 560, 527, 350),
                           C(527, 100, 430, -6, 267, -6), C(100, -6, 12, 90, 8, 292), L(215, 302),
                           C(215, 218, 229, 186, 266, 186), C(306, 186, 316, 226, 316, 340),
                           C(316, 450, 302, 478, 272, 478), C(242, 478, 228, 460, 222, 422), L(28, 432))))
    g["6"] = (545, glyph_six())
    g["7"] = (500, add([(6, 1000), (505, 1000), (505, 825), (305, 0), (80, 0), (275, 802), (6, 802)]))
    g["8"] = (545, add(oval(22, 455, 522, 1006, 200, 220), oval(2, -6, 545, 560, 215, 240), box(90, 420, 455, 600, 30))
              + sub(oval(217, 602, 327, 815, 52, 75), oval(214, 188, 334, 415, 58, 80)))
    g["9"] = (545, rotate180(glyph_six(), 545))

    g["#"] = (515, hash_sign())
    g["-"] = (320, add(box(0, 385, 320, 582, 22)))
    g["+"] = (470, add(box(0, 400, 470, 590, 18), box(140, 260, 330, 730, 18)))
    g["!"] = (232, add([(48, 290), (0, 1000), (232, 1000), (186, 290)], dot(10)))
    g["?"] = (500, add(bez((5, 710), C(10, 910, 100, 1006, 260, 1006), C(415, 1006, 500, 905, 500, 735),
                           C(500, 545, 355, 505, 350, 385), L(352, 290), L(150, 290), L(150, 410),
                           C(155, 570, 295, 620, 295, 725), C(295, 790, 285, 818, 252, 818),
                           C(218, 818, 208, 785, 208, 700)), dot(143)))
    g["."] = (215, add(dot(0)))
    g[":"] = (215, add(dot(0, 90), dot(0, 540)))
    g["/"] = (440, add([(0, 0), (195, 0), (440, 1000), (245, 1000)]))
    return g


# Accents are centred on x = 0; capitals carry them above the cap height.
def accents_def() -> dict[str, list]:
    acute = [(-105, 1045), (25, 1240), (180, 1215), (35, 1045)]
    return {
        "acute": add(acute),
        "grave": add([(-x, y) for x, y in acute]),
        "circumflex": add([(-190, 1045), (-70, 1225), (70, 1225), (190, 1045), (55, 1045), (0, 1110), (-55, 1045)]),
        "dieresis": add(box(-175, 1055, -35, 1205, 35), box(35, 1055, 175, 1205, 35)),
        "tilde": add(bez((-195, 1055), C(-180, 1190, -110, 1235, -40, 1205), C(20, 1180, 55, 1150, 80, 1155),
                         C(105, 1160, 115, 1180, 118, 1215), L(195, 1205), C(185, 1085, 130, 1045, 65, 1050),
                         C(5, 1055, -35, 1100, -75, 1100), C(-100, 1100, -110, 1085, -112, 1055))),
        "cedilla": add(bez((-55, 20), L(75, 20), L(55, -55), C(140, -60, 160, -100, 150, -160),
                           C(140, -235, 30, -265, -105, -230), L(-85, -150), C(-25, -165, 25, -160, 22, -130),
                           C(20, -105, -15, -100, -60, -105))),
    }


ACCENTED = {
    "acute": "ÁÉÍÓÚ", "grave": "ÀÈÌÒÙ", "circumflex": "ÂÊÎÔÛ",
    "dieresis": "ÄËÏÖÜ", "tilde": "ÃÕÑ", "cedilla": "Ç",
}
ACCENT_BASE = dict(zip("ÁÉÍÓÚÀÈÌÒÙÂÊÎÔÛÄËÏÖÜÃÕÑÇ", "AEIOUAEIOUAEIOUAEIOUAONC"))


# ----------------------------------------------------------------- raster -----
def noise(shape, cell_du: float, rng) -> np.ndarray:
    """Smooth value noise in [-1, 1] with features about `cell_du` design units wide."""
    h, w = shape
    cell = cell_du * PX
    small = rng.uniform(-1, 1, (int(h / cell) + 4, int(w / cell) + 4)).astype(np.float32)
    big = cv2.resize(small, None, fx=cell, fy=cell, interpolation=cv2.INTER_CUBIC)
    return np.clip(big[:h, :w], -1, 1)


def rasterize(ops, width: float) -> np.ndarray:
    w = int((width + 2 * MARGIN) * PX)
    h = int((TOP + BOTTOM) * PX)
    mask = np.zeros((h, w), np.uint8)
    for flag, poly in ops:
        pts = np.array([[(x + MARGIN) * PX * 16, (TOP - y) * PX * 16] for x, y in poly], np.int32)
        cv2.fillPoly(mask, [pts], 255 if flag else 0, cv2.LINE_8, shift=4)
    return mask


def warp(mask: np.ndarray, rng, amp: float, cell: float) -> np.ndarray:
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = noise(mask.shape, cell, rng) * amp * PX
    dy = noise(mask.shape, cell, rng) * amp * PX * 0.6
    return cv2.remap(mask, xx + dx.astype(np.float32), yy + dy.astype(np.float32), cv2.INTER_LINEAR, borderValue=0)


def rough_edges(mask: np.ndarray, rng, strength: float) -> np.ndarray:
    binary = (mask > 127).astype(np.uint8)
    sdf = cv2.distanceTransform(binary, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - binary, cv2.DIST_L2, 5)
    # Where `worn` is near zero the edge stays clean.
    worn = np.clip(noise(mask.shape, 190, rng) * 1.6 + 0.45, 0.05, 1.0)
    n = noise(mask.shape, 62, rng) * 9 + noise(mask.shape, 24, rng) * 9 + noise(mask.shape, 11, rng) * 4.5
    return ((sdf + n * worn * PX * strength) > 0).astype(np.uint8) * 255


def blob(mask, cx, cy, rx, ry, rng, angle=0.0):
    """Irregular erased patch (pixel coordinates)."""
    n = int(rng.integers(6, 11))
    pts = []
    for i in range(n):
        a = 2 * math.pi * (i + rng.uniform(-0.3, 0.3)) / n
        k = rng.uniform(0.45, 1.35)
        x, y = math.cos(a) * rx * k, math.sin(a) * ry * k
        ca, sa = math.cos(angle), math.sin(angle)
        pts.append((cx + x * ca - y * sa, cy + x * sa + y * ca))
    cv2.fillPoly(mask, [np.array(pts, np.int32)], 0)


def scratch(mask, x, y, direction, length, thick, rng):
    """Jagged, tapering, roughly horizontal dry-ink streak entering from an edge."""
    tilt = rng.uniform(-0.12, 0.12)
    n = 6
    top, bottom = [], []
    for i in range(n + 1):
        t = i / n
        px = x + direction * (t * length - 12 * PX)
        py = y + tilt * t * length + rng.uniform(-0.3, 0.3) * thick
        half = thick * (1 - t * 0.85) * rng.uniform(0.55, 1.25) / 2
        top.append((px, py - half))
        bottom.append((px, py + half))
    cv2.fillPoly(mask, [np.array(top + bottom[::-1], np.int32)], 0)


def distress(mask: np.ndarray, rng, amount: float) -> np.ndarray:
    out = mask.copy()
    contours, _ = cv2.findContours(out, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    edge = np.concatenate([c[:, 0, :] for c in contours])
    dist = cv2.distanceTransform(out, cv2.DIST_L2, 5)
    height, width = out.shape

    def inside(x, y):
        return 0 <= x < width and 0 <= y < height and mask[int(y), int(x)] > 0

    # clustered bites of very different sizes
    for _ in range(max(1, round(rng.integers(4, 7) * amount))):
        ax, ay = edge[rng.integers(len(edge))]
        for _ in range(int(rng.integers(1, 5))):
            near = edge[np.hypot(edge[:, 0] - ax, edge[:, 1] - ay) < 75 * PX]
            x, y = near[rng.integers(len(near))]
            r = (5 + 17 * rng.random() ** 2) * PX
            blob(out, x, y, r * rng.uniform(1.0, 2.0), r * rng.uniform(0.5, 1.0), rng, rng.uniform(-0.6, 0.6))

    # horizontal scratches from the left or right edges
    wanted = max(1, round(rng.integers(3, 7) * amount))
    done = 0
    for _ in range(80):
        if done >= wanted:
            break
        x, y = edge[rng.integers(len(edge))]
        direction = 1 if inside(x + 14, y) and not inside(x - 14, y) else -1 if inside(x - 14, y) and not inside(x + 14, y) else 0
        if not direction:
            continue
        scratch(out, x, y, direction, rng.uniform(40, 135) * PX, rng.uniform(10, 24) * PX, rng)
        done += 1

    # small holes and specks, in loose clusters inside the strokes
    iy, ix = np.where(dist > 20 * PX)
    if len(ix):
        for _ in range(max(1, round(rng.integers(6, 11) * amount))):
            i = rng.integers(len(ix))
            for k in range(int(rng.integers(1, 5))):
                x = ix[i] + (rng.normal(0, 30 * PX) if k else 0)
                y = iy[i] + (rng.normal(0, 42 * PX) if k else 0)
                r = (5 + 12 * rng.random() ** 1.7) * PX
                blob(out, x, y, r * rng.uniform(0.8, 1.7), r * rng.uniform(0.6, 1.1), rng)
    return out


# --------------------------------------------------------------- outlines -----
def trace(mask: np.ndarray) -> TTGlyphPen:
    """Binary mask -> quadratic TrueType contours (outer clockwise, holes CCW)."""
    soft = cv2.GaussianBlur(mask, (0, 0), 2.2)
    binary = (soft > 127).astype(np.uint8) * 255
    contours, hierarchy = cv2.findContours(binary, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    pen = TTGlyphPen(None)
    if hierarchy is None:
        return pen
    unit = CAP_UNITS / 1000
    for idx, contour in enumerate(contours):
        outer = hierarchy[0][idx][3] == -1
        # Stray crumbs outside a letter are dropped; small holes inside are kept.
        if abs(cv2.contourArea(contour)) < ((26 if outer else 11) * PX) ** 2:
            continue
        approx = cv2.approxPolyDP(contour, 2.4 * PX, True)[:, 0, :]
        pts = []
        for x, y in approx:
            p = (round((x / PX - MARGIN) * unit), round((TOP - y / PX) * unit))
            if not pts or p != pts[-1]:
                pts.append(p)
        if len(pts) > 1 and pts[0] == pts[-1]:
            pts.pop()
        if len(pts) < 3:
            continue
        area = sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(len(pts)))
        if (outer and area > 0) or (not outer and area < 0):
            pts.reverse()

        # A vertex is smooth (off-curve) when both sides are short and the turn is gentle.
        smooth = []
        for i, p in enumerate(pts):
            a, b = pts[i - 1], pts[(i + 1) % len(pts)]
            v1, v2 = (p[0] - a[0], p[1] - a[1]), (b[0] - p[0], b[1] - p[1])
            l1, l2 = math.hypot(*v1), math.hypot(*v2)
            turn = abs(math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]))
            smooth.append(l1 < 75 and l2 < 75 and turn < math.radians(62))
        if all(smooth):
            smooth[0] = False
        start = smooth.index(False)
        pts = pts[start:] + pts[:start]
        smooth = smooth[start:] + smooth[:start]
        pen.moveTo(pts[0])
        off: list = []
        for p, s in zip(pts[1:], smooth[1:]):
            if s:
                off.append(p)
            elif off:
                pen.qCurveTo(*off, p)
                off = []
            else:
                pen.lineTo(p)
        if off:
            pen.qCurveTo(*off, pts[0])
        pen.closePath()
    return pen


def seed_for(name: str) -> np.random.Generator:
    return np.random.default_rng(zlib.crc32(f"zcb-note-6:{name}".encode()))


def worn_glyph(name: str, ops, width: float, amount: float = 1.0, jitter: bool = True):
    rng = seed_for(name)
    mask = rasterize(ops, width)
    if jitter:
        angle = rng.uniform(-0.9, 0.9)
        m = cv2.getRotationMatrix2D(((MARGIN + width / 2) * PX, (TOP - 500) * PX), angle, 1.0)
        m[1, 2] += rng.uniform(-7, 7) * PX
        mask = cv2.warpAffine(mask, m, (mask.shape[1], mask.shape[0]), flags=cv2.INTER_LINEAR)
    mask = warp(mask, rng, 11, 260)
    mask = rough_edges(mask, rng, 0.9 if amount >= 0.6 else 0.6)
    before = int((mask > 0).sum())
    mask = distress(mask, rng, amount)
    solidity = (mask > 0).sum() / max(1, before)
    return trace(mask).glyph(), solidity


# ------------------------------------------------------------------ build -----
def glyph_name(ch: str) -> str:
    return f"uni{ord(ch):04X}"


KERNING = [  # (left chars, right chars, design units)
    ("T", "A", -65), ("A", "T", -60), ("A", "V", -75), ("V", "A", -75), ("A", "Y", -70), ("Y", "A", -70),
    ("A", "W", -45), ("W", "A", -45), ("L", "T", -90), ("L", "V", -80), ("L", "Y", -85), ("L", "W", -55),
    ("L", "O", -15), ("T", "O", -15), ("O", "T", -15), ("T", ".", -80), ("V", ".", -80), ("Y", ".", -90),
    ("F", "A", -55), ("F", ".", -90), ("P", "A", -55), ("P", ".", -90), ("T", "J", -60), ("A", "O", -10),
    ("#", "4", -55), ("#", "A", -25), ("#", "1", 10), ("7", ".", -80), ("7", "4", -40),
]


def build_font() -> None:
    defs = glyphs_def()
    accents = accents_def()
    unit = CAP_UNITS / 1000

    order = [".notdef", "space"]
    glyphs = {".notdef": TTGlyphPen(None).glyph(), "space": TTGlyphPen(None).glyph()}
    advances = {".notdef": round(420 * unit), "space": round(260 * unit)}
    cmap = {0x20: "space", 0xA0: "space"}
    solid: list[float] = []

    def map_char(ch, name):
        cmap[ord(ch)] = name
        cmap[ord(ch.lower())] = name

    for ch, (width, ops) in defs.items():
        name = glyph_name(ch)
        amount = 0.8 if ch.isdigit() else 0.45 if ch in "#.:-" else 1.0
        glyphs[name], ratio = worn_glyph(ch, ops, width, amount)
        solid.append(ratio)
        order.append(name)
        advances[name] = round((width + 2 * SIDE_BEARING) * unit)
        map_char(ch, name)

    for accent, ops in accents.items():
        name = f"accent.{accent}"
        shifted = [(flag, [(x + 200, y) for x, y in p]) for flag, p in ops]
        glyphs[name], _ = worn_glyph(name, shifted, 400, 0.15, jitter=False)
        order.append(name)
        advances[name] = 0

    for accent, chars in ACCENTED.items():
        for ch in chars:
            base = ACCENT_BASE[ch]
            width = defs[base][0]
            name = glyph_name(ch)
            pen = TTGlyphPen(dict.fromkeys(order))
            pen.addComponent(glyph_name(base), (1, 0, 0, 1, 0, 0))
            # Accent glyphs were drawn around x = 200.
            dx = round((width / 2 - 200) * unit)
            pen.addComponent(f"accent.{accent}", (1, 0, 0, 1, dx, 0))
            glyphs[name] = pen.glyph()
            order.append(name)
            advances[name] = advances[glyph_name(base)]
            map_char(ch, name)

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    glyf = fb.font["glyf"]
    # Traced outlines start at x = 0 (the design origin); add the side bearing.
    shift = round(SIDE_BEARING * unit)
    for name in order:
        glyph = glyf[name]
        if not glyph.isComposite() and glyph.numberOfContours and not name.startswith("accent."):
            glyph.coordinates.translate((shift, 0))
        elif glyph.isComposite():
            glyph.components[1].x += shift
    for name in order:
        glyf[name].recalcBounds(glyf)
    fb.setupHorizontalMetrics({n: (advances[n], getattr(glyf[n], "xMin", 0)) for n in order})
    fb.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT, lineGap=0)
    notice = "Original design drawn for the Zombicide Campaign Builder project."
    fb.setupNameTable(
        {
            "copyright": notice,
            "familyName": "ZombicideNote",
            "styleName": "Regular",
            "uniqueFontIdentifier": "2.0;ZCB;ZombicideNote-Regular",
            "fullName": "ZombicideNote Regular",
            "psName": "ZombicideNote-Regular",
            "version": "Version 2.0",
            "description": notice,
        }
    )
    fb.setupOS2(
        sTypoAscender=ASCENT, sTypoDescender=DESCENT, usWinAscent=ASCENT, usWinDescent=-DESCENT,
        sCapHeight=CAP_UNITS, sxHeight=CAP_UNITS, usWeightClass=900,
    )
    fb.setupPost()
    # Fixed timestamps keep rebuilds byte-identical.
    fb.font["head"].created = fb.font["head"].modified = 3_850_000_000
    fb.font.recalcTimestamp = False

    def names(chars):
        out = []
        for ch in chars:
            out.append(glyph_name(ch))
            out += [glyph_name(a) for a, b in ACCENT_BASE.items() if b == ch and a != "Ç"]
            if ch == "C":
                out.append(glyph_name("Ç"))
        return "[" + " ".join(out) + "]"

    rules = "".join(f"  pos {names(l)} {names(r)} {round(v * unit)};\n" for l, r, v in KERNING)
    addOpenTypeFeaturesFromString(fb.font, "languagesystem DFLT dflt;\nlanguagesystem latn dflt;\n"
                                  f"feature kern {{\n{rules}}} kern;\n")

    OUT_FONT_PATH.parent.mkdir(parents=True, exist_ok=True)
    fb.save(str(OUT_FONT_PATH))
    print(f"Built {OUT_FONT_PATH} ({OUT_FONT_PATH.stat().st_size:,} bytes, {len(order)} glyphs, "
          f"avg solid={100 * sum(solid) / len(solid):.1f}%)")


if __name__ == "__main__":
    build_font()
