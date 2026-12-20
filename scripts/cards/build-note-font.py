#!/usr/bin/env python3
"""
Builds a custom distressed chunky display TrueType font (`ZombicideNote.ttf`)
modeled on the Zombicide 2nd Edition Note card back typography (`NOTA #6`).

Supports multi-language uppercase Latin headers (NOTE, NOTA, NOTIZ, NOTATKA,
ANMERKUNG, OBSERVAÇÃO, etc.), maps lowercase codepoints to uppercase glyphs,
and includes digits 0-9 plus `#`, `-`, `+`, `!`, `?`, `.`, `:`, `/`, and space.

Run with:
    python scripts/cards/build-note-font.py
"""
from __future__ import annotations

import math
from pathlib import Path

import cv2
import numpy as np
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[2]
BASE_FONT_PATH = REPO_ROOT / "public" / "fonts" / "Interstate" / "InterstateUltraBlackCompr.otf"
OUT_FONT_PATH = REPO_ROOT / "public" / "fonts" / "CardNote" / "ZombicideNote.ttf"

UPM = 1000
ASCENT = 820
DESCENT = -180
BASELINE_Y = 840  # pixel Y inside raster canvas corresponding to font Y = 0
CANVAS_H = 1120
CANVAS_W = 1050
FONT_PX = 960
SCALE_X = 0.93  # tall chunky condensed proportions matching Zombicide 2E Note cards

UPPER_ASCII = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
UPPER_ACCENTED = "ÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇ"
DIGITS = "0123456789"
PUNCT = "#-+!?.:/"
ALL_VISIBLE = UPPER_ASCII + UPPER_ACCENTED + DIGITS + PUNCT


def signed_area(pts: list[tuple[int, int]]) -> float:
    n = len(pts)
    s = 0.0
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return 0.5 * s


def ensure_winding(pts: list[tuple[int, int]], clockwise: bool) -> list[tuple[int, int]]:
    area = signed_area(pts)
    if clockwise and area > 0:
        return list(reversed(pts))
    if not clockwise and area < 0:
        return list(reversed(pts))
    return pts


def render_hash_mask(rng: np.random.Generator) -> np.ndarray:
    """Custom slightly slanted chunky `#` matching the Zombicide 2E Note card back."""
    canvas = Image.new("L", (CANVAS_W, CANVAS_H), 0)
    d = ImageDraw.Draw(canvas)
    # Tall bold bars leaning right ~5.5 deg (x shifts +65 from bottom to top)
    lean = 72
    bar_w = 86
    y_top = BASELINE_Y - 680
    y_bot = BASELINE_Y + 8
    cx = 440

    for dx_mid in (-104, 104):
        # Slightly varied ends for organic hand-cut stamp feel
        top_x = cx + dx_mid + lean // 2 + int(rng.integers(-5, 6))
        bot_x = cx + dx_mid - lean // 2 + int(rng.integers(-5, 6))
        poly = [
            (top_x - bar_w // 2, y_top + int(rng.integers(-10, 10))),
            (top_x + bar_w // 2, y_top + int(rng.integers(-10, 10))),
            (bot_x + bar_w // 2, y_bot + int(rng.integers(-8, 10))),
            (bot_x - bar_w // 2, y_bot + int(rng.integers(-8, 10))),
        ]
        d.polygon(poly, fill=255)

    # Chunky horizontal crossbars slightly slanted (-2.5 deg) with uneven stubby ends
    cross_h = 74
    for yc in (BASELINE_Y - 460, BASELINE_Y - 210):
        xl = cx - 250 + int(rng.integers(-10, 10))
        xr = cx + 250 + int(rng.integers(-10, 10))
        tilt = 14
        poly = [
            (xl, yc - cross_h // 2 + tilt),
            (xr, yc - cross_h // 2 - tilt),
            (xr, yc + cross_h // 2 - tilt),
            (xl, yc + cross_h // 2 + tilt),
        ]
        d.polygon(poly, fill=255)

    return np.asarray(canvas).copy()


def render_base_glyph_mask(ch: str, base_font: ImageFont.FreeTypeFont, rng: np.random.Generator) -> np.ndarray:
    if ch == "#":
        mask = render_hash_mask(rng)
    else:
        tmp = Image.new("L", (CANVAS_W, CANVAS_H), 0)
        d = ImageDraw.Draw(tmp)
        bbox = base_font.getbbox(ch)
        gw = max(1, bbox[2] - bbox[0])
        tx = (CANVAS_W - gw) // 2 - bbox[0]
        d.text((tx, BASELINE_Y), ch, fill=255, font=base_font, anchor="ls")
        arr = np.asarray(tmp)
        if SCALE_X != 1.0:
            new_w = int(round(CANVAS_W * SCALE_X))
            scaled = Image.fromarray(arr).resize((new_w, CANVAS_H), Image.BILINEAR)
            sx0 = (new_w - CANVAS_W) // 2
            arr = np.asarray(scaled.crop((sx0, 0, sx0 + CANVAS_W, CANVAS_H)))
        mask = arr.copy()

    # Subtle per-glyph "jumbled caps" rotation + vertical jitter
    is_letter = ch in UPPER_ASCII or ch in UPPER_ACCENTED
    is_digit = ch in DIGITS
    if is_letter:
        angle = float(rng.uniform(-1.35, 1.35))
        jy = int(rng.integers(-14, 15))
    elif is_digit:
        angle = float(rng.uniform(-0.85, 0.85))
        jy = int(rng.integers(-8, 9))
    else:
        angle = float(rng.uniform(-0.8, 0.8))
        jy = 0

    im = Image.fromarray(mask)
    im = im.rotate(angle, center=(CANVAS_W // 2, BASELINE_Y - 340), resample=Image.BILINEAR)
    if jy != 0:
        shifted = Image.new("L", (CANVAS_W, CANVAS_H), 0)
        shifted.paste(im, (0, jy))
        im = shifted

    bin_mask = (np.asarray(im) > 127).astype(np.uint8) * 255
    return bin_mask


def apply_organic_wobble(mask: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Gentle low-frequency perimeter displacement so strokes feel hand-stamped."""
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    p1 = float(rng.uniform(0, 2 * math.pi))
    p2 = float(rng.uniform(0, 2 * math.pi))
    p3 = float(rng.uniform(0, 2 * math.pi))
    dx = 3.2 * np.sin(yy / 42.0 + p1) + 1.8 * np.sin(yy / 17.0 + p2)
    dy = 2.4 * np.sin(xx / 48.0 + p3)
    remapped = cv2.remap(mask, xx + dx, yy + dy, interpolation=cv2.INTER_LINEAR, borderValue=0)
    return (remapped > 127).astype(np.uint8) * 255


def apply_reference_weathering(mask: np.ndarray, ch: str, rng: np.random.Generator) -> np.ndarray:
    """
    Applies authentic Zombicide 2E edge weathering keeping 93-97% solid white body:
    - Small organic edge chips strictly along stroke borders (never interior Swiss cheese).
    - 2-4 crisp thin horizontal dry-ink edge scuffs per uppercase letter.
    - Digits are kept extra solid with just 3-5 tiny edge nicks (matching `6` in reference).
    """
    ys, xs = np.where(mask > 0)
    if len(xs) == 0:
        return mask

    dist = cv2.distanceTransform((mask > 0).astype(np.uint8), cv2.DIST_L2, 5)
    # Extract exact edge points where strokes meet background
    edge_ys, edge_xs = np.where((dist >= 1.0) & (dist <= 6.5))
    if len(edge_xs) == 0:
        return mask

    out = mask.copy()
    is_digit = ch in DIGITS
    is_letter = ch in UPPER_ASCII or ch in UPPER_ACCENTED
    canvas = Image.fromarray(out)
    d = ImageDraw.Draw(canvas)

    # 1. Small edge chips/bites right on the outer boundary
    n_chips = int(rng.integers(5, 9)) if is_digit else int(rng.integers(10, 17)) if is_letter else int(rng.integers(6, 11))
    for _ in range(n_chips):
        idx = int(rng.integers(0, len(edge_xs)))
        ex, ey = int(edge_xs[idx]), int(edge_ys[idx])
        rw = int(rng.integers(6, 16)) if is_digit else int(rng.integers(7, 22))
        rh = int(rng.integers(4, 11)) if is_digit else int(rng.integers(4, 13))
        # Tiny jagged polygon bite
        pts = [
            (ex - rw, ey + int(rng.integers(-rh, rh + 1))),
            (ex + int(rng.integers(-3, 4)), ey - rh),
            (ex + rw, ey + int(rng.integers(-rh, rh + 1))),
            (ex + int(rng.integers(-3, 4)), ey + rh),
        ]
        d.polygon(pts, fill=0)

    # 2. Thin horizontal dry-ink scuffs entering from stroke edges (iconic on N, O, T, A)
    n_scuffs = int(rng.integers(1, 3)) if is_digit else int(rng.integers(3, 6)) if is_letter else int(rng.integers(1, 3))
    for _ in range(n_scuffs):
        idx = int(rng.integers(0, len(edge_xs)))
        ex, ey = int(edge_xs[idx]), int(edge_ys[idx])
        # Bias direction inward toward glyph mass
        step_check_r = int(np.clip(ex + 22, 0, CANVAS_W - 1))
        step_check_l = int(np.clip(ex - 22, 0, CANVAS_W - 1))
        direction = 1 if dist[ey, step_check_r] > dist[ey, step_check_l] else -1
        length = int(rng.integers(18, 42)) if is_digit else int(rng.integers(24, 78))
        thick = int(rng.integers(4, 9))
        tilt = int(rng.integers(-4, 5))
        x_end = ex + direction * length
        poly = [
            (ex - direction * 8, ey - thick),
            (x_end, ey - max(2, thick - 2) + tilt),
            (x_end, ey + max(2, thick - 2) + tilt),
            (ex - direction * 8, ey + thick),
        ]
        d.polygon(poly, fill=0)

    # 3. A couple of tiny pinprick print flecks inside the stroke (barely visible)
    n_specks = int(rng.integers(2, 5)) if is_digit else int(rng.integers(3, 7))
    inner_ys, inner_xs = np.where(dist > 14.0)
    if len(inner_xs) > 0:
        for _ in range(n_specks):
            idx = int(rng.integers(0, len(inner_xs)))
            sx, sy = int(inner_xs[idx]), int(inner_ys[idx])
            r = int(rng.integers(2, 5))
            d.ellipse((sx - r, sy - r, sx + r, sy + r), fill=0)

    return np.asarray(canvas).copy()


def mask_to_tt_glyph(mask: np.ndarray, pad_left: int = 24, pad_right: int = 24) -> tuple[object, int, int]:
    """Converts a binary glyph mask to a TrueType glyph with exact clockwise/CCW winding."""
    ys, xs = np.where(mask > 0)
    if len(xs) == 0:
        pen = TTGlyphPen(None)
        return pen.glyph(), 300, 0

    min_x = int(xs.min())
    max_x = int(xs.max())
    glyph_w = max_x - min_x
    shift_x = pad_left - min_x
    adv_w = glyph_w + pad_left + pad_right

    contours, hierarchy = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_TC89_KCOS)
    pen = TTGlyphPen(None)

    if hierarchy is not None and len(contours) > 0:
        hier = hierarchy[0]
        for idx, contour in enumerate(contours):
            area = abs(cv2.contourArea(contour))
            if area < 55:
                continue
            approx = cv2.approxPolyDP(contour, epsilon=1.8, closed=True)
            if len(approx) < 3:
                continue
            is_outer = hier[idx][3] == -1
            pts_tt = [(int(p[0][0]) + shift_x, BASELINE_Y - int(p[0][1])) for p in approx]
            pts_tt = ensure_winding(pts_tt, clockwise=is_outer)
            pen.moveTo(pts_tt[0])
            for pt in pts_tt[1:]:
                pen.lineTo(pt)
            pen.closePath()

    return pen.glyph(), adv_w, pad_left


def build_font() -> None:
    if not BASE_FONT_PATH.exists():
        raise FileNotFoundError(f"Base font missing: {BASE_FONT_PATH}")

    base_font = ImageFont.truetype(str(BASE_FONT_PATH), FONT_PX)
    glyph_order = [".notdef", "space"]
    glyphs: dict[str, object] = {}
    metrics: dict[str, tuple[int, int]] = {}
    cmap: dict[int, str] = {0x20: "space"}

    # Empty .notdef and space
    glyphs[".notdef"] = TTGlyphPen(None).glyph()
    metrics[".notdef"] = (420, 0)
    glyphs["space"] = TTGlyphPen(None).glyph()
    metrics["space"] = (240, 0)

    seen_glyph_names: set[str] = set()
    solid_ratios: list[float] = []

    for ch in ALL_VISIBLE:
        gname = f"uni{ord(ch):04X}"
        if gname in seen_glyph_names:
            continue
        seen_glyph_names.add(gname)
        glyph_order.append(gname)

        rng = np.random.default_rng(202600 + ord(ch))
        raw = render_base_glyph_mask(ch, base_font, rng)
        wobbled = apply_organic_wobble(raw, rng)
        weathered = apply_reference_weathering(wobbled, ch, rng)

        raw_px = max(1, int((raw > 0).sum()))
        kept_px = int((weathered > 0).sum())
        solid_ratios.append(kept_px / raw_px)

        pad = 16 if ch in "IT1" else 22
        glyph, adv_w, lsb = mask_to_tt_glyph(weathered, pad_left=pad, pad_right=pad)
        glyphs[gname] = glyph
        metrics[gname] = (adv_w, lsb)
        cmap[ord(ch)] = gname

        # Map lowercase directly to the same uppercase glyph (all-caps display font)
        low = ch.lower()
        if low != ch and len(low) == 1:
            cmap[ord(low)] = gname

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(glyph_order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT, lineGap=0)
    fb.setupNameTable(
        {
            "familyName": "ZombicideNote",
            "styleName": "Regular",
            "uniqueFontIdentifier": "1.0;ZCB;ZombicideNote-Regular",
            "fullName": "ZombicideNote Regular",
            "psName": "ZombicideNote-Regular",
            "version": "Version 1.0",
        }
    )
    fb.setupOS2(
        sTypoAscender=ASCENT,
        sTypoDescender=DESCENT,
        usWinAscent=ASCENT,
        usWinDescent=abs(DESCENT),
        sCapHeight=720,
        sxHeight=720,
        usWeightClass=900,
    )
    fb.setupPost()

    OUT_FONT_PATH.parent.mkdir(parents=True, exist_ok=True)
    fb.save(str(OUT_FONT_PATH))
    avg_solid = sum(solid_ratios) / len(solid_ratios) * 100
    print(f"Built {OUT_FONT_PATH} ({OUT_FONT_PATH.stat().st_size:,} bytes, {len(glyph_order)} glyphs, avg solid={avg_solid:.1f}%)")


if __name__ == "__main__":
    build_font()
