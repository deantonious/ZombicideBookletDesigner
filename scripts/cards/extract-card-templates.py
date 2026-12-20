"""Offline pipeline: extract official card blanks and fan PSD templates into
public/images/cards/** and generate src/data/cards/cardTemplates.generated.ts.

Dev-only requirements:
  pip install pymupdf pillow numpy psd-tools

Source files live outside the repo at ../blank_cards/ (relative to webapp/).
Run from webapp/:
  python scripts/cards/extract-card-templates.py
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import fitz  # PyMuPDF
import numpy as np
from PIL import Image
from psd_tools import PSDImage

REPO_ROOT = Path(__file__).resolve().parents[2]
BLANK_DIR = Path(os.environ.get("ZC_BLANK_CARDS_DIR", str(REPO_ROOT.parent / "blank_cards")))
OUT_IMG_DIR = REPO_ROOT / "public" / "images" / "cards"
OUT_TS = REPO_ROOT / "src" / "data" / "cards" / "cardTemplates.generated.ts"

DPI = 300
PT_PER_MM = 72.0 / 25.4
MM_TO_PX = DPI / 25.4


def ensure_dir(p: Path) -> Path:
    p.mkdir(parents=True, exist_ok=True)
    return p


def pix_to_pil(pix: fitz.Pixmap) -> Image.Image:
    if pix.colorspace and pix.colorspace.n > 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    mode = "RGBA" if pix.alpha else "RGB"
    return Image.frombytes(mode, [pix.width, pix.height], pix.samples)


def extract_xref_rgba(doc: fitz.Document, xref: int, smask: int = 0) -> Image.Image:
    pix = fitz.Pixmap(doc, xref)
    if smask > 0:
        mask = fitz.Pixmap(doc, smask)
        if pix.n - pix.alpha > 3:
            pix = fitz.Pixmap(fitz.csRGB, pix)
        pix = fitz.Pixmap(pix, mask)
    elif pix.colorspace and pix.colorspace.n > 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    return pix_to_pil(pix).convert("RGBA")


def crop_pdf_image_to_bleed(
    im: Image.Image,
    img_rect_pt: tuple[float, float, float, float],
    trim_w_mm: float,
    trim_h_mm: float,
    bleed_mm: float,
    target_w: int,
    target_h: int,
) -> Image.Image:
    """Crop an unclipped PDF raster image to [-bleed, -bleed, trimW+bleed, trimH+bleed] mm."""
    rx0, ry0, rx1, ry1 = img_rect_pt
    rw, rh = rx1 - rx0, ry1 - ry0
    b_pt = bleed_mm * PT_PER_MM
    bx0 = -b_pt
    by0 = -b_pt
    bx1 = trim_w_mm * PT_PER_MM + b_pt
    by1 = trim_h_mm * PT_PER_MM + b_pt

    w, h = im.size
    # Map target bleed box into image pixel space
    sx0 = (bx0 - rx0) / rw * w
    sy0 = (by0 - ry0) / rh * h
    sx1 = (bx1 - rx0) / rw * w
    sy1 = (by1 - ry0) / rh * h

    arr = np.asarray(im.convert("RGB"))
    # Compute overlap & padding if raster is slightly shy of full 3mm bleed on any edge
    cl_x0 = max(0, int(round(sx0)))
    cl_y0 = max(0, int(round(sy0)))
    cl_x1 = min(w, int(round(sx1)))
    cl_y1 = min(h, int(round(sy1)))

    crop = arr[cl_y0:cl_y1, cl_x0:cl_x1]
    pad_l = max(0, int(round(-sx0)))
    pad_t = max(0, int(round(-sy0)))
    pad_r = max(0, int(round(sx1 - w)))
    pad_b = max(0, int(round(sy1 - h)))
    if pad_l or pad_t or pad_r or pad_b:
        crop = np.pad(crop, ((pad_t, pad_b), (pad_l, pad_r), (0, 0)), mode="edge")
    return Image.fromarray(crop, mode="RGB").resize((target_w, target_h), Image.LANCZOS)


def make_clean_id_background(arr: np.ndarray, skill_bars: list[dict], hp_boxes: list[dict], full_w: float, full_h: float) -> np.ndarray:
    """Remove baked 7 skill bars and 4 health track boxes from blank-normal.png cleanly."""
    out = arr.copy().astype(np.float32)
    h, w, _ = out.shape
    px_per_mm_x = w / full_w
    px_per_mm_y = h / full_h

    # 1. Remove 7 skill bars on the left by mirroring/blending adjacent clean smoky background
    # Sample clean region to the right of the bars (x = 46.8 .. 80.5 mm)
    bar_right_x = int(round((skill_bars[0]["x"] + skill_bars[0]["w"] + 0.9) * px_per_mm_x))
    y_top = int(round((skill_bars[0]["y"] - 1.1) * px_per_mm_y))
    y_bot = min(h, int(round((skill_bars[-1]["y"] + skill_bars[-1]["h"] + 1.8) * px_per_mm_y)))
    sample_w = min(bar_right_x, int(round(33.5 * px_per_mm_x)))
    src_slice = out[y_top:y_bot, bar_right_x : bar_right_x + sample_w]
    # Build mirrored strip wide enough to cover [0..bar_right_x] with no seam
    mirrored = src_slice[:, ::-1, :]
    patch = np.concatenate([src_slice, mirrored], axis=1)
    left_fill = patch[:, -bar_right_x:, :]
    # Subtle horizontal feather at bar_right_x
    feather = min(22, bar_right_x)
    alpha = np.ones((1, bar_right_x, 1), dtype=np.float32)
    alpha[0, -feather:, 0] = np.linspace(1.0, 0.0, feather)
    out[y_top:y_bot, :bar_right_x] = left_fill * alpha + out[y_top:y_bot, :bar_right_x] * (1.0 - alpha)

    # 2. Remove 4 health track boxes + white right tick notches (x = 80.5 .. fullW, y = 44 .. fullH)
    hp_left_x = int(round((hp_boxes[0]["x"] - 1.0) * px_per_mm_x))
    hp_top_y = int(round((hp_boxes[0]["y"] - 1.0) * px_per_mm_y))
    hp_w = w - hp_left_x
    # Clone clean dark cracked concrete immediately left of the health track
    src_hp = out[hp_top_y:h, hp_left_x - hp_w : hp_left_x]
    hp_fill = src_hp[:, ::-1, :]
    f_hp = min(18, hp_w)
    a_hp = np.ones((1, hp_w, 1), dtype=np.float32)
    a_hp[0, :f_hp, 0] = np.linspace(0.0, 1.0, f_hp)
    out[hp_top_y:h, hp_left_x:w] = hp_fill * a_hp + out[hp_top_y:h, hp_left_x:w] * (1.0 - a_hp)

    return np.clip(out, 0, 255).astype(np.uint8)


def extract_skill_bar_sprite(arr: np.ndarray, bar_rect: dict, full_w: float, full_h: float) -> tuple[Image.Image, dict]:
    """Crop one full-bleed skill bar (coloured arrow + white bar + drop shadow) with clean alpha."""
    h, w, _ = arr.shape
    px_x = w / full_w
    px_y = h / full_h

    x0 = 0
    x1 = min(w, int(round((bar_rect["x"] + bar_rect["w"] + 0.9) * px_x)))
    y0 = max(0, int(round((bar_rect["y"] - 0.5) * px_y)))
    y1 = min(h, int(round((bar_rect["y"] + bar_rect["h"] + 1.15) * px_y)))

    crop = arr[y0:y1, x0:x1].copy()
    ch, cw, _ = crop.shape
    # Detect exact bar body top & bottom from bright white strip rows
    gray = crop.mean(axis=2)
    white_cols = slice(int(cw * 0.25), int(cw * 0.92))
    row_white = (gray[:, white_cols] > 215).mean(axis=1) > 0.65
    ys = np.where(row_white)[0]
    top_bar = int(ys[0]) if len(ys) else 4
    bot_bar = int(ys[-1]) if len(ys) else ch - 8
    # Drop shadow sits strictly underneath the bar body (bot_bar .. bot_bar+shadow_px)
    shadow_px = min(ch - bot_bar - 1, int(round(0.75 * px_y)))
    right_white_xs = np.where((gray[top_bar:bot_bar, :] > 215).mean(axis=0) > 0.5)[0]
    right_edge = int(right_white_xs[-1]) if len(right_white_xs) else cw - 8

    alpha = np.zeros((ch, cw), dtype=np.uint8)
    # Full bar body
    alpha[top_bar : bot_bar + 1, : right_edge + 1] = 255
    # Bottom black drop shadow (shifted right slightly, matching official print)
    shadow_left = int(round(1.5 * px_x))
    shadow_right = min(cw, right_edge + int(round(0.55 * px_x)) + 1)
    alpha[bot_bar + 1 : bot_bar + 1 + shadow_px, shadow_left:shadow_right] = 255
    # Clean crisp dark pixels in the shadow region
    crop[bot_bar + 1 : bot_bar + 1 + shadow_px, shadow_left:shadow_right] = np.minimum(
        crop[bot_bar + 1 : bot_bar + 1 + shadow_px, shadow_left:shadow_right], 25
    )

    rgba = np.dstack([crop, alpha])
    # Trim excess transparent rows at top/bottom while preserving bar rect metadata
    meta = {
        "x": 0.0,
        "w": round(cw / px_x, 2),
        "h": round(ch / px_y, 2),
        "barOffsetY": round(top_bar / px_y, 2),
        "barHeightMm": round((bot_bar - top_bar + 1) / px_y, 2),
    }
    return Image.fromarray(rgba, mode="RGBA"), meta


def extract_hp_sprites(arr: np.ndarray, hp_box: dict, skull_box: dict, full_w: float, full_h: float) -> tuple[Image.Image, Image.Image]:
    """Extract clean red grunge HP box (digit removed) and black skull box."""
    h, w, _ = arr.shape
    px_x = w / full_w
    px_y = h / full_h

    def crop_box(box: dict) -> np.ndarray:
        x0 = max(0, int(round((box["x"] - 0.65) * px_x)))
        y0 = max(0, int(round((box["y"] - 0.1) * px_y)))
        x1 = min(w, int(round((box["x"] + box["w"] + 0.35) * px_x)))
        y1 = min(h, int(round((box["y"] + box["h"] + 0.55) * px_y)))
        return arr[y0:y1, x0:x1].copy()

    # Red HP box: erase white digit AND its anti-aliased fringe completely using dilated mask + clean grunge
    red = crop_box(hp_box)
    rh, rw, _ = red.shape
    r_c = red[:, :, 0].astype(int)
    g_c = red[:, :, 1].astype(int)
    is_bright = (g_c > 75) | ((r_c - g_c) < 120)
    # Restrict strictly to the inner red square (keep outer dark shadow/edge intact)
    square = np.zeros((rh, rw), dtype=bool)
    square[int(rh * 0.08) : int(rh * 0.86), int(rw * 0.16) : int(rw * 0.90)] = True
    # Also detect pure-red grunge pixels for authentic tone sampling
    pure_red = square & (r_c > 195) & (g_c < 55)
    median_red = np.median(red[pure_red], axis=0).astype(np.uint8) if pure_red.any() else np.array([228, 30, 36], dtype=np.uint8)
    # Dilate digit mask by 3px to eat every white anti-alias pixel
    digit_core = square & is_bright
    # Simple numpy dilation (3px radius)
    from PIL import ImageFilter
    dil_im = Image.fromarray(np.where(digit_core, 255, 0).astype(np.uint8), mode="L").filter(ImageFilter.MaxFilter(7))
    to_fill = (np.asarray(dil_im) > 0) & square
    rng = np.random.default_rng(42)
    jitter = rng.integers(-5, 6, size=(int(to_fill.sum()), 3))
    red[to_fill] = np.clip(median_red.astype(int) + jitter, 0, 255).astype(np.uint8)
    red_alpha = np.full((rh, rw), 255, dtype=np.uint8)
    red_rgba = np.dstack([red, red_alpha])

    skull = crop_box(skull_box)
    sh, sw, _ = skull.shape
    skull_rgba = np.dstack([skull, np.full((sh, sw), 255, dtype=np.uint8)])

    return Image.fromarray(red_rgba, mode="RGBA"), Image.fromarray(skull_rgba, mode="RGBA")


def extract_kid_badge(doc: fitz.Document, normal_arr: np.ndarray, trim_w: float, trim_h: float, bleed_mm: float, target_w: int, target_h: int) -> tuple[Image.Image, dict]:
    """Extract standalone transparent Kid emoji badge from page 2 vs page 1."""
    p2 = doc[1]
    img_info = p2.get_images(full=True)[0]
    im2_raw = extract_xref_rgba(doc, img_info[0], img_info[1])
    rects2 = p2.get_image_rects(img_info[0])
    r2 = (rects2[0].x0, rects2[0].y0, rects2[0].x1, rects2[0].y1)
    kid_full = np.asarray(crop_pdf_image_to_bleed(im2_raw, r2, trim_w, trim_h, bleed_mm, target_w, target_h))

    full_w = trim_w + 2 * bleed_mm
    full_h = trim_h + 2 * bleed_mm
    px_x = target_w / full_w
    px_y = target_h / full_h

    # Restrict search strictly to top-right badge region (x=73..90mm, y=4..20mm)
    x0 = int(round(73.0 * px_x))
    x1 = int(round(90.5 * px_x))
    y0 = int(round(4.0 * px_y))
    y1 = int(round(20.5 * px_y))

    sub_k = kid_full[y0:y1, x0:x1].astype(np.int16)
    sub_n = normal_arr[y0:y1, x0:x1].astype(np.int16)
    diff = np.abs(sub_k - sub_n).max(axis=2)
    mask = (diff > 35).astype(np.uint8)

    # Keep only the main connected component (emoji + cap + black outline) via flood/bbox fill
    ys, xs = np.where(mask > 0)
    if len(xs) == 0:
        return Image.new("RGBA", (10, 10), (0, 0, 0, 0)), {"x": 76.0, "y": 5.5, "w": 12.0, "h": 11.5}

    # Crop tightly around badge
    by0, by1 = max(0, int(ys.min()) - 2), min(mask.shape[0], int(ys.max()) + 3)
    bx0, bx1 = max(0, int(xs.min()) - 2), min(mask.shape[1], int(xs.max()) + 3)
    badge_rgb = kid_full[y0 + by0 : y0 + by1, x0 + bx0 : x0 + bx1]
    badge_mask = mask[by0:by1, bx0:bx1]

    # Close tiny interior holes (white eyes/teeth/highlights that match white header!) using row/col scanline fill
    filled = badge_mask.copy()
    for r in range(filled.shape[0]):
        row_xs = np.where(filled[r] > 0)[0]
        if len(row_xs) >= 2:
            filled[r, row_xs[0] : row_xs[-1] + 1] = 1
    # Also intersect with column fill so any stray concave corner stays transparent
    col_fill = np.zeros_like(filled)
    for c in range(filled.shape[1]):
        col_ys = np.where(badge_mask[:, c] > 0)[0]
        if len(col_ys) >= 2:
            col_fill[col_ys[0] : col_ys[-1] + 1, c] = 1
    clean_alpha = np.where((filled & col_fill) | (badge_mask > 0), 255, 0).astype(np.uint8)

    # Soften 1px jagged edge gently by 3x3 average on boundary pixels only
    from PIL import ImageFilter
    alpha_im = Image.fromarray(clean_alpha, mode="L").filter(ImageFilter.GaussianBlur(radius=0.6))
    rgba = np.dstack([badge_rgb, np.asarray(alpha_im)])

    rect_mm = {
        "x": round((x0 + bx0) / px_x, 2),
        "y": round((y0 + by0) / px_y, 2),
        "w": round((bx1 - bx0) / px_x, 2),
        "h": round((by1 - by0) / px_y, 2),
    }
    return Image.fromarray(rgba, mode="RGBA"), rect_mm


def extract_character_templates() -> dict:
    print("Extracting Character (ID) card templates (true full bleed + modular)...")
    out_dir = ensure_dir(OUT_IMG_DIR / "character")
    pdf_path = BLANK_DIR / "ZCD - blank ID cards - front.pdf"
    doc = fitz.open(str(pdf_path))

    trim_w, trim_h, bleed_mm = 88.0, 76.0, 3.0
    full_w, full_h = trim_w + 2 * bleed_mm, trim_h + 2 * bleed_mm
    target_w, target_h = round(full_w * MM_TO_PX), round(full_h * MM_TO_PX)  # 1110 x 969

    # Extract UNCLIPPED barless/healthless raster xref=133 directly from page 1!
    p1 = doc[0]
    img_info = p1.get_images(full=True)[0]
    xref1, smask1 = img_info[0], img_info[1]
    r1_obj = p1.get_image_rects(xref1)[0]
    im1_raw = extract_xref_rgba(doc, xref1, smask1)
    # Full-bleed clean background (zero bars, zero HP boxes, zero white border!)
    im_clean = crop_pdf_image_to_bleed(
        im1_raw,
        (r1_obj.x0, r1_obj.y0, r1_obj.x1, r1_obj.y1),
        trim_w,
        trim_h,
        bleed_mm,
        target_w,
        target_h,
    )
    im_clean.save(out_dir / "blank-clean.png", optimize=True)

    # Render trimmed page 1 (has crisp vector header, 7 skill bars, 4 HP boxes) and composite onto full bleed
    trim_pw, trim_ph = round(trim_w * MM_TO_PX), round(trim_h * MM_TO_PX)
    bx_px, by_px = round(bleed_mm * MM_TO_PX), round(bleed_mm * MM_TO_PX)
    p1_trim_im = pix_to_pil(p1.get_pixmap(dpi=DPI, alpha=False)).resize((trim_pw, trim_ph), Image.LANCZOS)
    p2_trim_im = pix_to_pil(doc[1].get_pixmap(dpi=DPI, alpha=False)).resize((trim_pw, trim_ph), Image.LANCZOS)

    # Full-bleed normal blank = clean bleed bg + trimmed page 1 composite
    im1_comp = im_clean.copy()
    im1_comp.paste(p1_trim_im, (bx_px, by_px))
    # Extend header white edge into top/left/right bleed cleanly
    comp_arr = np.asarray(im1_comp).copy()
    comp_arr[:by_px, bx_px : bx_px + trim_pw] = comp_arr[by_px : by_px + 1, bx_px : bx_px + trim_pw]
    comp_arr[: int(16.5 * MM_TO_PX), :bx_px] = comp_arr[: int(16.5 * MM_TO_PX), bx_px : bx_px + 1]
    comp_arr[: int(10.0 * MM_TO_PX), bx_px + trim_pw :] = comp_arr[: int(10.0 * MM_TO_PX), bx_px + trim_pw - 1 : bx_px + trim_pw]
    im1 = Image.fromarray(comp_arr, mode="RGB")
    im1.save(out_dir / "blank-normal.png", optimize=True)

    # Also full-bleed kid reference blank
    im2_comp = im1.copy()
    im2_comp.paste(p2_trim_im, (bx_px, by_px))
    im2_comp.save(out_dir / "blank-kid.png", optimize=True)

    # Also extract clean header-only transparent overlay (top white grunge banner + dark diagonal line)
    clean_arr = np.asarray(im_clean)
    diff_hdr = np.abs(comp_arr[: int(23 * MM_TO_PX), :].astype(np.int16) - clean_arr[: int(23 * MM_TO_PX), :].astype(np.int16)).max(axis=2)
    hdr_canvas = np.zeros((target_h, target_w, 4), dtype=np.uint8)
    # Detect diagonal line bottom across full width for a razor-sharp header clip
    gray_c = comp_arr.mean(axis=2)
    pts_d = []
    for xf in (0.08, 0.25, 0.45, 0.65, 0.85):
        col = gray_c[: int(target_h * 0.30), int(target_w * xf)]
        dark = np.where(col < 135)[0]
        if len(dark):
            pts_d.append((target_w * xf * (full_w / target_w), int(dark[0]) * (full_h / target_h)))
    m_d, b_d = np.polyfit([p[0] for p in pts_d], [p[1] for p in pts_d], 1)
    # Include the dark diagonal border line (~0.9 mm thick)
    for x_px in range(target_w):
        x_mm = x_px * (full_w / target_w)
        y_line_end = min(target_h, int(round((m_d * x_mm + b_d + 0.95) * MM_TO_PX)))
        hdr_canvas[:y_line_end, x_px, :3] = comp_arr[:y_line_end, x_px]
        hdr_canvas[:y_line_end, x_px, 3] = 255
    _ = diff_hdr
    Image.fromarray(hdr_canvas, mode="RGBA").save(out_dir / "header-overlay.png", optimize=True)

    # Extract Zombicide logo from item back PDF (xref=166)
    back_pdf = fitz.open(str(BLANK_DIR / "ZCD -blank item cards - back.pdf"))
    for img in back_pdf[0].get_images(full=True):
        if img[2] == 437 and img[3] == 237:
            logo_im = extract_xref_rgba(back_pdf, img[0], img[1])
            logo_im.save(out_dir / "zombicide-logo.png", optimize=True)
            break
    back_pdf.close()

    # Measure exact bar / diagonal / health coordinates from full-bleed blank-normal.png
    arr = comp_arr
    gray = arr.mean(axis=2)
    px_to_mm = full_w / target_w
    py_to_mm = full_h / target_h

    # Detect 7 white skill bars
    x_probe = slice(int(target_w * 0.16), int(target_w * 0.44))
    row_white = (gray[:, x_probe] > 232).mean(axis=1) > 0.72
    skill_bars = []
    in_bar = False
    start = 0
    for y in range(int(target_h * 0.23), int(target_h * 0.96)):
        if row_white[y] and not in_bar:
            in_bar = True
            start = y
        elif not row_white[y] and in_bar:
            in_bar = False
            if y - start > 35:
                band = arr[start:y, :]
                band_gray = band.mean(axis=2)
                band_sat = band.max(axis=2) - band.min(axis=2)
                start_search = int(target_w * 0.09)
                col_white = ((band_gray > 225) & (band_sat < 20)).mean(axis=0) > 0.65
                xs = np.where(col_white[start_search : int(target_w * 0.55)])[0] + start_search
                x0, x1 = int(xs[0]), int(xs[-1])
                skill_bars.append({
                    "x": round(x0 * px_to_mm, 2),
                    "y": round(start * py_to_mm, 2),
                    "w": round((x1 - x0) * px_to_mm, 2),
                    "h": round((y - start) * py_to_mm, 2),
                })

    header_diag_left_y = round(float(b_d), 2)
    header_diag_right_y = round(float(m_d * full_w + b_d), 2)
    header_diag_angle_deg = round(float(np.degrees(np.arctan(m_d))), 2)

    # Measure health track boxes (normal: 3,2,1,skull)
    x_hp = slice(int(target_w * 0.84), int(target_w * 0.96))
    r_c = arr[:, x_hp, 0].astype(int)
    g_c = arr[:, x_hp, 1].astype(int)
    b_c = arr[:, x_hp, 2].astype(int)
    is_red = ((r_c - g_c) > 100) & ((r_c - b_c) > 100)
    hp_rows = is_red.mean(axis=1) > 0.35
    hp_boxes = []
    in_b = False
    for y in range(int(target_h * 0.48), int(target_h * 0.90)):
        if hp_rows[y] and not in_b:
            in_b = True
            start = y
        elif not hp_rows[y] and in_b:
            in_b = False
            if y - start > 40:
                xs = np.where(is_red[start:y].mean(axis=0) > 0.35)[0] + int(target_w * 0.84)
                hp_boxes.append({
                    "x": round(int(xs[0]) * px_to_mm, 2),
                    "y": round(start * py_to_mm, 2),
                    "w": round((int(xs[-1]) - int(xs[0])) * px_to_mm, 2),
                    "h": round((y - start) * py_to_mm, 2),
                })

    step = (hp_boxes[-1]["y"] - hp_boxes[-2]["y"]) if len(hp_boxes) >= 2 else 7.7
    skull_box = {
        "x": hp_boxes[-1]["x"],
        "y": round(hp_boxes[-1]["y"] + step, 2),
        "w": hp_boxes[-1]["w"],
        "h": hp_boxes[-1]["h"],
    }

    # Extend skill bar coloured left arrows cleanly into left 3mm bleed!
    arr_bars = arr.copy()
    arr_bars[:, :bx_px] = arr_bars[:, bx_px : bx_px + 1]
    # Also extend clean red/yellow/blue/orange flat bar body across 0..bx_px
    bar_meta = {}
    for lvl, idx in [("blue", 0), ("yellow", 1), ("orange", 2), ("red", 4)]:
        spr, meta = extract_skill_bar_sprite(arr_bars, skill_bars[idx], full_w, full_h)
        spr.save(out_dir / f"bar-{lvl}.png", optimize=True)
        bar_meta[lvl] = meta

    # Extract red HP box (digit erased) & skull box
    red_hp_im, skull_im = extract_hp_sprites(arr, hp_boxes[0], skull_box, full_w, full_h)
    red_hp_im.save(out_dir / "hp-box-red.png", optimize=True)
    skull_im.save(out_dir / "hp-skull.png", optimize=True)

    # Extract standalone transparent Kid emoji badge by diffing full-bleed p2 vs p1
    kid_arr = np.asarray(im2_comp)
    x0_k, x1_k = int(round(73.0 * MM_TO_PX)), int(round(91.5 * MM_TO_PX))
    y0_k, y1_k = int(round(3.5 * MM_TO_PX)), int(round(20.5 * MM_TO_PX))
    diff_k = np.abs(kid_arr[y0_k:y1_k, x0_k:x1_k].astype(np.int16) - arr[y0_k:y1_k, x0_k:x1_k].astype(np.int16)).max(axis=2)
    mask_k = (diff_k > 35).astype(np.uint8)
    ys_k, xs_k = np.where(mask_k > 0)
    by0, by1 = max(0, int(ys_k.min()) - 2), min(mask_k.shape[0], int(ys_k.max()) + 3)
    bx0, bx1 = max(0, int(xs_k.min()) - 2), min(mask_k.shape[1], int(xs_k.max()) + 3)
    b_rgb = kid_arr[y0_k + by0 : y0_k + by1, x0_k + bx0 : x0_k + bx1]
    b_mask = mask_k[by0:by1, bx0:bx1]
    filled_r = b_mask.copy()
    for r in range(filled_r.shape[0]):
        rxs = np.where(filled_r[r] > 0)[0]
        if len(rxs) >= 2:
            filled_r[r, rxs[0] : rxs[-1] + 1] = 1
    filled_c = np.zeros_like(filled_r)
    for c in range(filled_r.shape[1]):
        cys = np.where(b_mask[:, c] > 0)[0]
        if len(cys) >= 2:
            filled_c[cys[0] : cys[-1] + 1, c] = 1
    from PIL import ImageFilter
    alpha_k = Image.fromarray(np.where((filled_r & filled_c) | (b_mask > 0), 255, 0).astype(np.uint8), mode="L").filter(
        ImageFilter.GaussianBlur(radius=0.5)
    )
    Image.fromarray(np.dstack([b_rgb, np.asarray(alpha_k)]), mode="RGBA").save(out_dir / "kid-badge.png", optimize=True)
    kid_badge_rect = {
        "x": round((x0_k + bx0) * px_to_mm, 2),
        "y": round((y0_k + by0) * py_to_mm, 2),
        "w": round((bx1 - bx0) * px_to_mm, 2),
        "h": round((by1 - by0) * py_to_mm, 2),
    }

    doc.close()
    print(f"  7 bars measured, header diag ({header_diag_left_y}->{header_diag_right_y}mm, {header_diag_angle_deg}°), kidBadge={kid_badge_rect}")
    return {
        "trimWidthMm": trim_w,
        "trimHeightMm": trim_h,
        "bleedMm": bleed_mm,
        "fullWidthMm": full_w,
        "fullHeightMm": full_h,
        "images": {
            "clean": "images/cards/character/blank-clean.png",
            "header": "images/cards/character/header-overlay.png",
            "normal": "images/cards/character/blank-normal.png",
            "kid": "images/cards/character/blank-kid.png",
            "kidBadge": "images/cards/character/kid-badge.png",
            "logo": "images/cards/character/zombicide-logo.png",
            "barBlue": "images/cards/character/bar-blue.png",
            "barYellow": "images/cards/character/bar-yellow.png",
            "barOrange": "images/cards/character/bar-orange.png",
            "barRed": "images/cards/character/bar-red.png",
            "hpBoxRed": "images/cards/character/hp-box-red.png",
            "hpSkull": "images/cards/character/hp-skull.png",
        },
        "headerDiag": {
            "leftY": header_diag_left_y,
            "rightY": header_diag_right_y,
            "angleDeg": header_diag_angle_deg,
        },
        "nameSlot": {
            "x": 9.5,
            "y": 5.8,
            "maxW": 74.0,
            "maxWKid": 62.0,
            "fontSizeMm": 6.4,
            "baselineY": 13.0,
            "angleDeg": header_diag_angle_deg,
        },
        "skillBars": skill_bars,
        "skillBarMeta": bar_meta,
        "skillBarTextLeftMm": round(skill_bars[0]["x"], 2),
        "skillBarTextWidthMm": round(skill_bars[0]["w"] - 1.6, 2),
        "hpTrack": {
            "x": hp_boxes[0]["x"],
            "boxW": hp_boxes[0]["w"],
            "boxH": hp_boxes[0]["h"],
            "skullY": skull_box["y"],
            "stepY": round(step, 2),
        },
        "kidBadgeRect": kid_badge_rect,
    }


def extract_item_templates() -> dict:
    print("Extracting all 23 unique official Item templates (true full bleed)...")
    out_dir = ensure_dir(OUT_IMG_DIR / "item")
    front_doc = fitz.open(str(BLANK_DIR / "ZCD -blank item cards - front.pdf"))
    back_doc = fitz.open(str(BLANK_DIR / "ZCD -blank item cards - back.pdf"))

    # Remove old cut-out composable icon/stripe/bg files if present
    for old_png in out_dir.glob("*.png"):
        if not old_png.name.startswith("back-"):
            old_png.unlink()

    trim_w, trim_h, bleed_mm = 41.3, 63.5, 3.0
    full_w, full_h = trim_w + 2 * bleed_mm, trim_h + 2 * bleed_mm
    target_w, target_h = round(full_w * MM_TO_PX), round(full_h * MM_TO_PX)  # 559 x 821
    trim_pw, trim_ph = round(trim_w * MM_TO_PX), round(trim_h * MM_TO_PX)
    bx_px, by_px = round(bleed_mm * MM_TO_PX), round(bleed_mm * MM_TO_PX)

    # 1. Extract 3 UNCLIPPED item backs directly from xrefs + composite Zombicide logo
    logo_im = None
    logo_rect_pt = None
    for img in back_doc[0].get_images(full=True):
        if img[2] == 437 and img[3] == 237:
            logo_im = extract_xref_rgba(back_doc, img[0], img[1])
            logo_rect_pt = back_doc[0].get_image_rects(img[0])[0]
            break

    for color, pidx in [("grey", 0), ("red", 1), ("blue", 2)]:
        page = back_doc[pidx]
        bg_info = max(page.get_images(full=True), key=lambda x: x[2] * x[3])
        bg_raw = extract_xref_rgba(back_doc, bg_info[0], bg_info[1])
        bg_rect = page.get_image_rects(bg_info[0])[0]
        im = crop_pdf_image_to_bleed(
            bg_raw,
            (bg_rect.x0, bg_rect.y0, bg_rect.x1, bg_rect.y1),
            trim_w,
            trim_h,
            bleed_mm,
            target_w,
            target_h,
        ).convert("RGBA")
        if logo_im is not None and logo_rect_pt is not None:
            lx0 = round((logo_rect_pt.x0 / PT_PER_MM + bleed_mm) * MM_TO_PX)
            ly0 = round((logo_rect_pt.y0 / PT_PER_MM + bleed_mm) * MM_TO_PX)
            lw = round(((logo_rect_pt.x1 - logo_rect_pt.x0) / PT_PER_MM) * MM_TO_PX)
            lh = round(((logo_rect_pt.y1 - logo_rect_pt.y0) / PT_PER_MM) * MM_TO_PX)
            im.alpha_composite(logo_im.resize((lw, lh), Image.LANCZOS), (lx0, ly0))
        im.convert("RGB").save(out_dir / f"back-{color}.png", optimize=True)

    # Pre-extract the 3 unclipped full-bleed front background rasters
    bg_full = {}
    bg_specs = {"grey": (1130, 0), "red": (281, 5), "blue": (331, 11)}
    for color, (xref, pidx) in bg_specs.items():
        bg_raw = extract_xref_rgba(front_doc, xref)
        bg_rect = front_doc[pidx].get_image_rects(xref)[0]
        bg_full[color] = crop_pdf_image_to_bleed(
            bg_raw,
            (bg_rect.x0, bg_rect.y0, bg_rect.x1, bg_rect.y1),
            trim_w,
            trim_h,
            bleed_mm,
            target_w,
            target_h,
        )

    # 2. All 23 unique official front templates (p05 == p04, p18 == p16 skipped)
    panel_colors = {"grey": "#b2b4b6", "red": "#ee3124", "blue": "#2ebcee"}
    panel_rgb = {
        "grey": np.array([0xB2, 0xB4, 0xB6], dtype=np.uint8),
        "red": np.array([0xEE, 0x31, 0x24], dtype=np.uint8),
        "blue": np.array([0x2E, 0xBC, 0xEE], dtype=np.uint8),
    }

    # (page_1idx, color, label, panel_top_mm_approx, has_text_box, text_top_override_mm)
    template_specs = [
        # Grey (4)
        (1, "grey", "Quiet", 55.6, False, None),
        (2, "grey", "Door Quiet + Quiet", 55.6, False, None),
        (3, "grey", "Door Noisy + Quiet", 55.6, False, None),
        (4, "grey", "Dual + Bullets + Noisy", 55.6, False, None),
        # Red (6)
        (6, "red", "Plain Item", 54.8, True, 56.4),
        (7, "red", "Bullets + Noisy + Rules", 51.0, True, 58.6),
        (8, "red", "Shells + Noisy", 55.6, False, None),
        (9, "red", "2-Row + Bullets + Quiet", 49.4, False, None),
        (10, "red", "2-Row + Shells + Rules", 45.2, True, 58.6),
        (11, "red", "Quiet", 55.6, False, None),
        # Blue (13)
        (12, "blue", "Plain Item Short", 54.8, True, 56.4),
        (13, "blue", "Door Noisy + Noisy", 55.6, False, None),
        (14, "blue", "Door Quiet + Quiet", 55.6, False, None),
        (15, "blue", "Door Noisy + Quiet", 55.6, False, None),
        (16, "blue", "Dual + Quiet", 55.6, False, None),
        (17, "blue", "Quiet", 55.6, False, None),
        (19, "blue", "Noisy + Rules", 47.4, True, 55.2),
        (20, "blue", "Dual + Bullets + Noisy", 55.6, False, None),
        (21, "blue", "Plain Item Tall", 44.4, True, 46.2),
        (22, "blue", "Dual + Shells + Rules", 51.0, True, 58.6),
        (23, "blue", "Shells + Noisy", 55.6, False, None),
        (24, "blue", "Bullets + Noisy + Rules", 51.0, True, 58.6),
        (25, "blue", "Quiet + Large Rules", 29.8, True, 37.8),
    ]

    templates_out = []
    # Fixed official X centers measured from x1105/x1112/x1118/x1127 on 47.3mm bleed canvas
    # (trim x pt -> mm + 3.0mm bleed; accounts for overlapping card edges & bottom white strip)
    stat_x_centers = {
        "range": 14.3,
        "dice": 20.4,
        "accuracy": 26.8,
        "damage": 33.2,
    }

    for pnum, color, label, panel_top_mm, has_text, text_top_mm in template_specs:
        tid = f"p{pnum:02d}"
        page = front_doc[pnum - 1]
        pix = page.get_pixmap(dpi=DPI, alpha=False)
        trim_im = pix_to_pil(pix).resize((trim_pw, trim_ph), Image.LANCZOS)

        # Start with unclipped full-bleed background and composite exact PDF trim page
        if pnum == 25:
            # p25 uses x221 (higher horizon matching its high stats strip)
            bg25_raw = extract_xref_rgba(front_doc, 221)
            bg25_rect = page.get_image_rects(221)[0]
            comp = crop_pdf_image_to_bleed(
                bg25_raw,
                (bg25_rect.x0, bg25_rect.y0, bg25_rect.x1, bg25_rect.y1),
                trim_w,
                trim_h,
                bleed_mm,
                target_w,
                target_h,
            )
        else:
            comp = bg_full[color].copy()
        comp.paste(trim_im, (bx_px, by_px))
        arr = np.asarray(comp).copy()

        # Extend bottom colour panel cleanly into left/right/bottom 3mm bleed with solid colour
        # (prevents horizontal stripe smearing on pages without bleed stripe xrefs)
        p_top_px = max(0, int(round(panel_top_mm * MM_TO_PX)))
        ring = np.zeros((target_h, target_w), dtype=bool)
        ring[p_top_px:, :bx_px] = True
        ring[p_top_px:, bx_px + trim_pw :] = True
        ring[by_px + trim_ph :, :] = True
        arr[ring] = panel_rgb[color]

        # For pages with a full-bleed stripe xref (1124/311/96), overlay its real black diagonal
        # stripes in the outer 3mm bleed ring so they continue authentically edge-to-edge!
        stripe_xrefs = {1124: 1123, 311: 310, 96: 95}
        stripe_overlay = None
        for im_info in page.get_images(full=True):
            if im_info[0] in stripe_xrefs:
                s_im = extract_xref_rgba(front_doc, im_info[0], stripe_xrefs[im_info[0]])
                s_rect = page.get_image_rects(im_info[0])[0]
                sx0 = round((s_rect.x0 / PT_PER_MM + bleed_mm) * MM_TO_PX)
                sy0 = round((s_rect.y0 / PT_PER_MM + bleed_mm) * MM_TO_PX)
                sw = round(((s_rect.x1 - s_rect.x0) / PT_PER_MM) * MM_TO_PX)
                sh = round(((s_rect.y1 - s_rect.y0) / PT_PER_MM) * MM_TO_PX)
                stripe_overlay = (s_im.resize((sw, sh), Image.LANCZOS), sx0, sy0)
                break

        final_im = Image.fromarray(arr, mode="RGB").convert("RGBA")
        if stripe_overlay is not None:
            s_resized, sx0, sy0 = stripe_overlay
            s_canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
            s_canvas.paste(s_resized, (sx0, sy0), s_resized)
            sc = np.asarray(s_canvas).copy()
            sc[by_px : by_px + trim_ph, bx_px : bx_px + trim_pw, 3] = 0
            final_im.alpha_composite(Image.fromarray(sc, mode="RGBA"))

        out_path = out_dir / f"tpl-{tid}.png"
        final_im.convert("RGB").save(out_path, optimize=True)

        # Measure exact stat card rows (sorted top-to-bottom) from x1105 rects on this page
        row_rects = sorted(
            set(
                (round(r.x0, 2), round(r.y0, 2), round(r.x1, 2), round(r.y1, 2))
                for r in page.get_image_rects(1105)
            ),
            key=lambda rc: rc[1],
        )
        stat_rows = []
        for idx, (_rx0, ry0_pt, _rx1, ry1_pt) in enumerate(row_rects):
            y0_mm = ry0_pt / PT_PER_MM + bleed_mm
            y1_mm = ry1_pt / PT_PER_MM + bleed_mm
            # Number sits cleanly in the lower white strip of each stat card
            # (or middle-right visible band for top row of 2-row cards)
            is_upper_dual_row = len(row_rects) == 2 and idx == 0
            baseline_y = round(y0_mm + (5.2 if is_upper_dual_row else 8.8), 2)
            # Detect exact horizontal centers from this page's actual 4 stat cards if present
            stat_rows.append({
                "range": {"x": stat_x_centers["range"], "y": baseline_y},
                "dice": {"x": stat_x_centers["dice"], "y": baseline_y},
                "accuracy": {"x": stat_x_centers["accuracy"], "y": baseline_y},
                "damage": {"x": stat_x_centers["damage"], "y": baseline_y},
                "topY": round(y0_mm, 2),
                "bottomY": round(y1_mm, 2),
            })

        # Compute clean artBox between title (y=11.5mm) and topmost stat row or panel top
        art_top = 12.0
        art_bottom = (stat_rows[0]["topY"] - 1.5) if stat_rows else (panel_top_mm - 2.0)
        art_box = {
            "centerY": round((art_top + art_bottom) / 2, 2),
            "maxH": round(max(12.0, art_bottom - art_top), 2),
        }

        text_box = None
        if has_text and text_top_mm is not None:
            tb_bottom = 64.5
            text_box = {
                "x": 6.0,
                "y": text_top_mm,
                "w": round(full_w - 12.0, 2),
                "h": round(max(4.0, tb_bottom - text_top_mm), 2),
            }

        templates_out.append({
            "id": tid,
            "color": color,
            "label": label,
            "image": f"images/cards/item/tpl-{tid}.png",
            "statRows": stat_rows,
            "textBox": text_box,
            "artBox": art_box,
        })

    front_doc.close()
    back_doc.close()
    print(f"  Exported {len(templates_out)} official item templates + 3 backs")

    return {
        "trimWidthMm": trim_w,
        "trimHeightMm": trim_h,
        "bleedMm": bleed_mm,
        "fullWidthMm": full_w,
        "fullHeightMm": full_h,
        "panelColors": panel_colors,
        "backs": {
            "grey": "images/cards/item/back-grey.png",
            "red": "images/cards/item/back-red.png",
            "blue": "images/cards/item/back-blue.png",
        },
        "templates": templates_out,
    }


def psd_layer_to_rgba_canvas(layer, canvas_w: int, canvas_h: int) -> Image.Image:
    im = layer.topil()
    canvas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    if im is None:
        return canvas
    if im.mode == "CMYKA":
        c, m, y, k, a = im.split()
        rgba = Image.merge("CMYK", (c, m, y, k)).convert("RGB").convert("RGBA")
        rgba.putalpha(a)
    elif im.mode == "CMYK":
        rgba = im.convert("RGB").convert("RGBA")
    else:
        rgba = im.convert("RGBA")
    canvas.paste(rgba, (layer.left, layer.top), rgba)
    return canvas


def extract_spawn_templates() -> dict:
    print("Extracting Spawn card templates (SubBlast PSD)...")
    out_dir = ensure_dir(OUT_IMG_DIR / "spawn")
    psd_path = BLANK_DIR / "SBZC2E-ST13-SPAWN-TEMPLATE-V1.3.psd"
    psd = PSDImage.open(str(psd_path))
    cw, ch = psd.size  # 555 x 816

    def find_child(parent, name):
        for l in parent:
            if l.name == name:
                return l
        raise KeyError(f"Layer not found: {name}")

    std_grp = find_child(psd, "STANDARD LAYOUT")
    rush_grp = find_child(psd, "RUSH LAYOUT")
    extra_grp = find_child(psd, "EXTRA LAYOUT")
    abom_grp = find_child(psd, "ABOMINATION")
    icons_grp = find_child(psd, "EXTRA ICONS")

    exports = {
        "bg-standard.png": find_child(std_grp, "BG Standard"),
        "bg-rush.png": find_child(rush_grp, "BG Rush"),
        "bg-extra.png": find_child(extra_grp, "BG Extra"),
        "bg-abomination.png": find_child(abom_grp, "BG Abomination"),
        "stripe-top-standard.png": find_child(std_grp, "SPAWN TOP STRIPE"),
        "stripe-top-rush.png": find_child(rush_grp, "RUSH TOP STRIPE"),
        "stripe-top-extra.png": find_child(extra_grp, "EXTRA TOP STRIPE"),
        "stripe-top-abomination.png": find_child(abom_grp, "TOP STRIPE"),
        "stripe-bottom-rush.png": find_child(rush_grp, "RUSH BOTTOM STRIPE"),
        "stripe-bottom-extra.png": find_child(extra_grp, "EXTRA BOTTOM STRIPE"),
        "stripe-bottom-abomination.png": find_child(abom_grp, "BOTTOM STRIPE (Cut to fit)"),
        "icon-zombie.png": find_child(icons_grp, "ZOMBIE ICON"),
        "icon-shooter.png": find_child(icons_grp, "SHOOTER ICON"),
    }

    rows_a = find_child(std_grp, "DANGER LVL A")
    rows_b = find_child(std_grp, "DANGER LVL B")
    exports.update({
        "row-a-red.png": find_child(rows_a, "RED A"),
        "row-a-orange.png": find_child(rows_a, "ORANGE A"),
        "row-a-yellow.png": find_child(rows_a, "YELLOW A"),
        "row-a-blue.png": find_child(rows_a, "BLUE B"),
        "row-b-red.png": find_child(rows_b, "RED B"),
        "row-b-orange.png": find_child(rows_b, "ORANGE B"),
        "row-b-yellow.png": find_child(rows_b, "YELLOW B"),
        "row-b-blue.png": find_child(rows_b, "BLUE B"),
    })

    for fname, layer in exports.items():
        im = psd_layer_to_rgba_canvas(layer, cw, ch)
        if fname in ("stripe-top-standard.png", "stripe-top-abomination.png"):
            arr = np.asarray(im).copy()
            xs = np.arange(cw)[None, :]
            ys = np.arange(ch)[:, None]
            line_y = -0.076428 * xs + 167.12
            alpha_mult = np.clip((line_y - ys) / 1.5 + 0.5, 0.0, 1.0)
            arr[:, :, 3] = np.round(arr[:, :, 3].astype(float) * alpha_mult).astype(np.uint8)
            im = Image.fromarray(arr, mode="RGBA")
        elif fname in ("stripe-top-rush.png", "stripe-top-extra.png"):
            arr = np.asarray(im).copy()
            xs = np.arange(cw)[None, :]
            ys = np.arange(ch)[:, None]
            line_y = -0.085188 * xs + 240.17
            alpha_mult = np.clip((line_y - ys) / 1.5 + 0.5, 0.0, 1.0)
            arr[:, :, 3] = np.round(arr[:, :, 3].astype(float) * alpha_mult).astype(np.uint8)
            im = Image.fromarray(arr, mode="RGBA")
        elif fname in ("bg-rush.png", "bg-extra.png"):
            arr = np.asarray(im).copy()
            ys_op = np.where(arr[:, :, 3].mean(axis=1) > 200)[0]
            if len(ys_op) and ys_op.min() > 0:
                first_row = int(ys_op.min())
                arr[:first_row, :, :] = arr[first_row : first_row + 1, :, :]
                im = Image.fromarray(arr, mode="RGBA")
        elif fname == "icon-zombie.png":
            import cv2  # noqa: PLC0415
            za = np.asarray(im).copy()
            maroon = (za[:, :, 3] > 200) & (za[:, :, 0] > 70) & (za[:, :, 0] < 160) & (za[:, :, 1] < 40) & (za[:, :, 2] < 40)
            my, mx = np.where(maroon)
            if len(mx):
                zcx, zcy = (mx.min() + mx.max()) / 2.0, (my.min() + my.max()) / 2.0
                zrad_in = max(mx.max() - mx.min(), my.max() - my.min()) / 2.0
                yy, xx = np.mgrid[0:ch, 0:cw]
                dist_z = np.sqrt((xx - zcx) ** 2 + (yy - zcy) ** 2)
                za[:, :, 3] = np.round(np.clip((zrad_in + 4.5 - dist_z) / 1.5, 0, 1) * 255).astype(np.uint8)
                im = Image.fromarray(za, mode="RGBA")
        elif fname == "icon-shooter.png":
            import cv2  # noqa: PLC0415
            sa = np.asarray(im).copy()
            sr, sg, sb, salpha = sa[:, :, 0].astype(int), sa[:, :, 1].astype(int), sa[:, :, 2].astype(int), sa[:, :, 3]
            ys, xs = np.where(salpha > 20)
            if len(xs):
                sx0, sx1, sy0, sy1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
                yy, xx = np.mgrid[0:ch, 0:cw]
                chroma = np.maximum(np.maximum(sr, sg), sb) - np.minimum(np.minimum(sr, sg), sb)
                is_bg = (salpha > 20) & (((sr > 232) & (sg > 232) & (sb > 232) & (chroma < 24)) | ((sr < 45) & (sg < 45) & (sb < 45) & (chroma < 20)))
                work = is_bg.astype(np.uint8) * 255
                ff_mask = np.zeros((ch + 2, cw + 2), dtype=np.uint8)
                for x in range(sx0, sx1 + 1):
                    for y in (sy0, sy0 + 1, sy1, sy1 - 1):
                        if work[y, x] == 255:
                            cv2.floodFill(work, ff_mask, (x, y), 128)
                for y in range(sy0, sy1 + 1):
                    for x in (sx0, sx0 + 1, sx1, sx1 - 1):
                        if work[y, x] == 255:
                            cv2.floodFill(work, ff_mask, (x, y), 128)
                red_ring = (salpha > 200) & (sr > 180) & (sg < 60) & (sb < 60)
                ry, rx = np.where(red_ring)
                rcx, rcy = (rx.min() + rx.max()) / 2.0, (ry.min() + ry.max()) / 2.0
                rrad = max(rx.max() - rx.min(), ry.max() - ry.min()) / 2.0
                dist_s = np.sqrt((xx - rcx) ** 2 + (yy - rcy) ** 2)
                ext_bg = work == 128
                white_in = (dist_s < rrad - 7) & (sr > 230) & (sg > 230) & (sb > 230) & (chroma < 22)
                num_l, lbl, stats, _ = cv2.connectedComponentsWithStats(white_in.astype(np.uint8))
                for i in range(1, num_l):
                    if stats[i, cv2.CC_STAT_AREA] >= 80:
                        ext_bg[lbl == i] = True
                ext_bg |= (xx < sx0 + 60) & (sr > 210) & (sg > 210) & (sb > 210) & (chroma < 30)
                ext_bg |= ((yy <= sy0 + 2) | (xx >= sx1 - 2) | (yy >= sy1 - 2)) & (sr > 200) & (sg > 200) & (sb > 200)
                new_a = salpha.astype(np.float32)
                new_a[ext_bg] = 0.0
                edge = cv2.dilate(ext_bg.astype(np.uint8), np.ones((3, 3), np.uint8)) & (~ext_bg)
                new_a[edge & (sr > 170) & (sg > 170) & (sb > 170) & (chroma < 40)] *= 0.25
                sa[:, :, 3] = np.clip(new_a, 0, 255).astype(np.uint8)
                im = Image.fromarray(sa, mode="RGBA")
        im.save(out_dir / fname, optimize=True)

    trim_w, trim_h, bleed_mm = 41.3, 63.5, 3.0
    full_w, full_h = trim_w + 2 * bleed_mm, trim_h + 2 * bleed_mm
    sx = full_w / cw
    sy = full_h / ch

    def box_mm(x0, y0, x1, y1):
        return {
            "x": round(x0 * sx, 2),
            "y": round(y0 * sy, 2),
            "w": round((x1 - x0) * sx, 2),
            "h": round((y1 - y0) * sy, 2),
        }

    return {
        "trimWidthMm": trim_w,
        "trimHeightMm": trim_h,
        "bleedMm": bleed_mm,
        "fullWidthMm": full_w,
        "fullHeightMm": full_h,
        "sourcePx": {"w": cw, "h": ch},
        "images": {k.replace(".png", ""): f"images/cards/spawn/{k}" for k in exports},
        "titleSlot": {"x": 6.0, "y": 5.8, "maxW": 27.0, "baselineY": 10.6},
        "numberSlot": {"x": 41.0, "y": 7.8},
        "rows": {
            "red": box_mm(356, 245, 555, 341),
            "orange": box_mm(356, 344, 555, 440),
            "yellow": box_mm(356, 443, 555, 539),
            "blue": box_mm(356, 542, 555, 638),
        },
        "extraRowsX": round(258 * sx, 2),
        "footerY": round(756 * sy, 2),
    }


def make_bottom_anchored_expandable(layer, canvas_w: int, canvas_h: int) -> Image.Image:
    """Place a PSD box layer so its textured bottom edge rests at y=canvas_h and its top
    seamlessly extends up to y=0 (trimming slanted/transparent top edge before mirroring)."""
    raw = layer.topil().convert("RGBA")
    arr = np.asarray(raw)
    rh, rw, _ = arr.shape
    canvas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    dest_x = layer.left
    dest_y = canvas_h - rh
    canvas.paste(raw, (dest_x, dest_y), raw)
    # Find a solid interior row safely below any slanted/transparent top edge
    interior_start = 0
    for r in range(min(rh - 1, 280)):
        row_a = arr[r, :, 3]
        # Consider the box body cols where bottom half is opaque
        body_cols = arr[rh // 2, :, 3] > 250
        if body_cols.any() and (row_a[body_cols] > 250).all():
            interior_start = r + 4
            break
    # Also overwrite the slanted gap above interior_start so there is ZERO seam
    seam_y = max(0, dest_y + interior_start)
    if seam_y > 0:
        avail_src = arr[interior_start : rh - 90, :, :]
        top_patch = avail_src[::-1, :, :]
        while top_patch.shape[0] < seam_y:
            top_patch = np.concatenate([top_patch, avail_src], axis=0)
        # Paste directly over [0..seam_y] with NO alpha blending gap
        top_im = Image.fromarray(top_patch[-seam_y:, :, :], mode="RGBA")
        # Keep original x right-torn edge mask by intersecting with the interior body alpha
        canvas.paste(top_im, (dest_x, 0))
    return canvas


def extract_objective_templates() -> dict:
    print("Extracting Objective card templates (BogeyBeep PSD, full-bleed expandable boxes)...")
    out_dir = ensure_dir(OUT_IMG_DIR / "objective")
    psd_path = BLANK_DIR / "BogeyBeep_2E_OBJECTIVES.psd"
    psd = PSDImage.open(str(psd_path))
    cw, ch = psd.size  # 816 x 1110

    def find_child(parent, name):
        for l in parent:
            if l.name == name:
                return l
        raise KeyError(f"Layer not found: {name}")

    front_grp = find_child(psd, "FRONT")
    obj_back_grp = find_child(psd, "OBJECTIVE BACK")
    note_back_grp = find_child(psd, "NOTE BACK")

    tape_grp = find_child(find_child(find_child(obj_back_grp, "CARD"), "TITLE"), "TAPE")
    obj_tag_grp = find_child(find_child(obj_back_grp, "CARD"), "TAG")
    note_tag_grp = find_child(note_back_grp, "TAG")
    note_bg_grp = find_child(note_back_grp, "BACKGROUND")

    # 1. Fix front-bg.png left 8px transparent gap by pasting at left=0
    bg_raw = find_child(front_grp, "BACKGROUND").topil().convert("RGBA")
    bg_canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 255))
    bg_canvas.paste(bg_raw.resize((cw, ch), Image.LANCZOS), (0, 0))
    bg_canvas.save(out_dir / "front-bg.png", optimize=True)

    # 2. Full-height expandable bottom-anchored story & effect boxes
    story_layer = find_child(find_child(front_grp, "STORY"), "BOX")
    story_im = make_bottom_anchored_expandable(story_layer, cw, ch)
    story_im.save(out_dir / "front-story-box.png", optimize=True)

    effect_layer = find_child(find_child(front_grp, "EFFECT"), "BOX")
    effect_im = make_bottom_anchored_expandable(effect_layer, cw, ch)
    effect_im.save(out_dir / "front-effect-box.png", optimize=True)

    # 3. Edge-extend back-note-stripes.png cleanly to top/bottom bleed
    stripes_im = psd_layer_to_rgba_canvas(find_child(note_bg_grp, "STRIPES"), cw, ch)
    st_arr = np.asarray(stripes_im).copy()
    if st_arr[0, :, 3].mean() < 200:
        st_arr[:6, :, :] = st_arr[6:7, :, :]
    if st_arr[-1, :, 3].mean() < 200:
        st_arr[-18:, :, :] = st_arr[-19:-18, :, :]
    Image.fromarray(st_arr, mode="RGBA").save(out_dir / "back-note-stripes.png", optimize=True)

    standard_exports = {
        "back-obj-border.png": find_child(find_child(obj_back_grp, "BORDER"), "BORDER"),
        "back-obj-door.png": find_child(find_child(obj_back_grp, "COMPONENTS"), "DOOR"),
        "back-obj-tag-box.png": find_child(obj_tag_grp, "BOX"),
        "back-obj-tag-underline.png": find_child(obj_tag_grp, "UNDERLINE"),
        "tape-small-1.png": find_child(find_child(tape_grp, "Small"), "1 line"),
        "tape-small-2.png": find_child(find_child(tape_grp, "Small"), "2 lines"),
        "tape-mid-1.png": find_child(find_child(tape_grp, "Mid"), "1 line"),
        "tape-mid-2.png": find_child(find_child(tape_grp, "Mid"), "2 lines"),
        "tape-large-1.png": find_child(find_child(tape_grp, "Large"), "1 line"),
        "tape-large-2.png": find_child(find_child(tape_grp, "Large"), "2 lines"),
        "back-note-zombies.png": find_child(note_bg_grp, "ZOMBIES"),
        "back-note-tag-box.png": find_child(note_tag_grp, "BOX"),
        "back-note-tag-underline.png": find_child(note_tag_grp, "UNDERLINE"),
    }
    for fname, layer in standard_exports.items():
        psd_layer_to_rgba_canvas(layer, cw, ch).save(out_dir / fname, optimize=True)

    trim_w, trim_h, bleed_mm = 63.0, 88.0, 3.0
    full_w, full_h = trim_w + 2 * bleed_mm, trim_h + 2 * bleed_mm
    sx = full_w / cw
    sy = full_h / ch

    def box_mm(x0, y0, x1, y1):
        return {
            "x": round(x0 * sx, 2),
            "y": round(y0 * sy, 2),
            "w": round((x1 - x0) * sx, 2),
            "h": round((y1 - y0) * sy, 2),
        }

    all_images = {
        "front-bg": "images/cards/objective/front-bg.png",
        "front-effect-box": "images/cards/objective/front-effect-box.png",
        "front-story-box": "images/cards/objective/front-story-box.png",
        "back-note-stripes": "images/cards/objective/back-note-stripes.png",
    }
    for k in standard_exports:
        all_images[k.replace(".png", "")] = f"images/cards/objective/{k}"

    return {
        "trimWidthMm": trim_w,
        "trimHeightMm": trim_h,
        "bleedMm": bleed_mm,
        "fullWidthMm": full_w,
        "fullHeightMm": full_h,
        "sourcePx": {"w": cw, "h": ch},
        "images": all_images,
        "storyBox": box_mm(72, 79, 694, 351),
        "effectBox": box_mm(101, 393, 677, 579),
        "effectBoxLeftMm": round(69 * sx, 2),
        "storyBoxRightMm": round(752 * sx, 2),
        "backTitleBox": box_mm(225, 291, 588, 406),
        "backTagBox": box_mm(328, 235, 484, 308),
        "backNumberBox": box_mm(653, 77, 730, 129),
        "backTileBox": box_mm(81, 983, 161, 1035),
        "noteTagBox": box_mm(312, 104, 507, 172),
        "noteTitleBox": box_mm(79, 221, 726, 591),
        "noteNumberBox": box_mm(237, 538, 633, 873),
    }


def write_generated_ts(data: dict) -> None:
    ensure_dir(OUT_TS.parent)
    content = (
        "// AUTO-GENERATED by scripts/cards/extract-card-templates.py\n"
        "// Do not hand-edit — re-run the script instead.\n\n"
        f"export const CARD_TEMPLATES = {json.dumps(data, indent=2)} as const;\n"
    )
    OUT_TS.write_text(content, encoding="utf-8")
    print(f"Wrote {OUT_TS.relative_to(REPO_ROOT)}")


def main() -> int:
    if not BLANK_DIR.exists():
        print(f"ERROR: blank_cards directory not found at {BLANK_DIR}", file=sys.stderr)
        return 1
    data = {
        "character": extract_character_templates(),
        "item": extract_item_templates(),
        "spawn": extract_spawn_templates(),
        "objective": extract_objective_templates(),
    }
    write_generated_ts(data)
    print("Done!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
