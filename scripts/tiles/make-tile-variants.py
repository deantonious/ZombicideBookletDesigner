#!/usr/bin/env python
"""Generate the alternate tile colour variants for the "Tile colours" app setting.

Re-runnable (`python -I scripts/tiles/make-tile-variants.py`, from the webapp root; needs Pillow + numpy).
Reads public/images/tiles/*.png (never modified) and writes:

  public/images/tiles-vivid/<name>.webp   for every tile whose original art is FADED  (restored contrast/colour)
  public/images/tiles-faded/<name>.webp   for every tile whose original art is FULL COLOUR (a fade matching the 2E look)
  src/data/tileVariants.generated.ts      VIVID_ORIGINAL_TILES = the full-colour originals

See docs/architecture/multi-game-tile-catalog.md ("Tile colour variants") for the rationale and the measured stats.

Options: --only <substring>   process only matching tile names (does not rewrite the manifest)
         --sheet <out.png>    also write an original|variant contact sheet of representative tiles
"""
import argparse, glob, os, re
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'public', 'images', 'tiles')
OUT_VIVID = os.path.join(ROOT, 'public', 'images', 'tiles-vivid')
OUT_FADED = os.path.join(ROOT, 'public', 'images', 'tiles-faded')
MANIFEST = os.path.join(ROOT, 'src', 'data', 'tileVariants.generated.ts')
WEBP_QUALITY = 85

# ---- Classification + parameters, per set (measured on the shipped PNGs) -------------------------------------------
# Measured interior stats (outer 7% border and 20% corners excluded, pixels < 20 luma excluded as label ink):
#   set                    sat   dark point (p1 luma)   verdict
#   1-21 (2E/WZC/FH)       14    138                    FADED  (c' ~ 128 + c/2: the WM print wash, baked in)
#   22-35 (Rio/PariZ)      30    118                    FADED
#   36-39 (Squid Game)     72    27                     FULL COLOUR
#   aotd-*                 62    33                     FULL COLOUR (16 tiles, some semi-transparent edges)
#   classic-*              8-18  128-137                FADED
#   fantasy-*              12-17 p1 58 (frame line), p3 80-120 FADED (frame/outline pixels sit lower than the wash floor)
#   scifi-*                25    p1 116 (spread 95-122) FADED (dark art, but its floor is lifted)
#   western-*              15    120                    FADED
# Vivid restoration (faded sets): model the wash as c' = d + c*(255-d)/255 (blend with white, d = the lifted black
# point), invert it: c = (c'-d)*255/(255-d), clamped, then
#   * sat: saturation multiplier about the luma (the wash also greyed the colours slightly)
#   * contrast: gentle S-curve (0 = off) so the mid-tones don't stay flat
# `per_tile`: nudge d towards each tile's own interior p1 (clamped to d_set -10 / +8); sets whose p1 is not reliable
# (frame lines / dark art) use the set value only.
# Fade (full-colour sets): the forward model with d = FADE_D and a saturation factor FADE_SAT to land on the 2E look
# (mean sat ~ 19, dark point ~ 130, median ~ 190).
FADE_D = 130
FADE_SAT = 0.90


class P:
    def __init__(self, d, sat, contrast=0.0, per_tile=True):
        self.d, self.sat, self.contrast, self.per_tile = d, sat, contrast, per_tile


FADED_SETS = {
    'n1-21': P(136, 1.45, 0.15),
    'n22-35': P(118, 1.15, 0.15),
    'classic': P(130, 1.65, 0.20),
    'fantasy': P(112, 1.70, 0.30, per_tile=False),
    'scifi': P(108, 1.35, 0.20, per_tile=False),
    'western': P(112, 1.60, 0.25),
}
VIVID_SETS = {'n36+', 'aotd'}


def tile_set(name):
    m = re.match(r'(aotd|classic|fantasy|scifi|western)-', name)
    if m:
        return m.group(1)
    n = int(re.match(r'(\d+)', name).group(1))
    return 'n1-21' if n <= 21 else 'n22-35' if n <= 35 else 'n36+'


def luma(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def interior_p1(a):
    lum = a.mean(2)
    H, W = lum.shape
    i, j, m = int(.07 * W), int(.07 * H), int(.2 * min(W, H))
    mask = np.zeros_like(lum, bool)
    mask[j:-j, i:-i] = 1
    mask[:m, :m] = 0
    mask[:m, -m:] = 0
    mask[-m:, :m] = 0
    mask[-m:, -m:] = 0
    mask &= lum > 20
    return float(np.percentile(lum[mask], 1)) if mask.any() else 128.0


def sat_adjust(a, s):
    L = luma(a)[..., None]
    return L + (a - L) * s


def s_curve(x01, k):
    return x01 + k * (x01 * x01 * (3 - 2 * x01) - x01)


def make_vivid(rgb, p):
    a = rgb.astype(np.float32)
    d = p.d
    if p.per_tile:
        d = float(np.clip(interior_p1(a) - 3, p.d - 10, p.d + 8))
    out = np.clip((a - d) * (255.0 / (255.0 - d)), 0, 255)
    out = np.clip(sat_adjust(out, p.sat), 0, 255) / 255.0
    out = s_curve(out, p.contrast) * 255.0
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def make_faded(rgb):
    a = np.clip(sat_adjust(rgb.astype(np.float32), FADE_SAT), 0, 255)
    out = FADE_D + a * ((255.0 - FADE_D) / 255.0)
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def save(rgb, alpha, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if alpha.min() < 255:
        im = Image.fromarray(np.dstack([rgb, alpha]), 'RGBA')
    else:
        im = Image.fromarray(rgb, 'RGB')
    im.save(path, 'WEBP', quality=WEBP_QUALITY, method=6)


def sheet(path):
    reps = ['1R', '5V', '11R', '21R', '31R', '25V', '36V', '37R', 'aotd-base-1R', 'classic-base-1B',
            'classic-rue-morgue-1R', 'fantasy-green-horde-12R', 'scifi-base-10R', 'western-base-10R', '38V']
    S = 300
    rows = []
    for n in reps:
        o = Image.open(os.path.join(SRC, n + '.png')).convert('RGBA')
        vv = os.path.join(OUT_VIVID, n + '.webp')
        ff = os.path.join(OUT_FADED, n + '.webp')
        v = Image.open(vv if os.path.exists(vv) else ff).convert('RGBA')
        row = Image.new('RGB', (S * 2 + 10, S), 'white')
        for k, im in enumerate((o, v)):
            bg = Image.new('RGBA', im.size, 'white')
            bg.alpha_composite(im)
            im = bg.convert('RGB')
            im = im.resize((S, max(1, int(S * im.height / im.width))))
            row.paste(im, (k * (S + 10), 0))
        rows.append(row)
    cols = 3
    per = (len(rows) + cols - 1) // cols
    W = rows[0].width
    out = Image.new('RGB', (cols * (W + 20), per * (S + 10)), (60, 60, 60))
    for i, r in enumerate(rows):
        out.paste(r, ((i // per) * (W + 20), (i % per) * (S + 10)))
    out.save(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--sheet', default='')
    args = ap.parse_args()
    files = sorted(glob.glob(os.path.join(SRC, '*.png')))
    vivid_originals, added = [], 0
    for f in files:
        name = os.path.basename(f)[:-4]
        s = tile_set(name)
        if s in VIVID_SETS:
            vivid_originals.append(name)
        if args.only and args.only not in name:
            continue
        arr = np.asarray(Image.open(f).convert('RGBA'))
        rgb, alpha = arr[..., :3], arr[..., 3]
        if s in VIVID_SETS:
            out_path, out = os.path.join(OUT_FADED, name + '.webp'), make_faded(rgb)
        else:
            out_path, out = os.path.join(OUT_VIVID, name + '.webp'), make_vivid(rgb, FADED_SETS[s])
        save(out, alpha, out_path)
        added += os.path.getsize(out_path)
    print('wrote %.1f MB' % (added / 1e6))
    if not args.only:
        names = ',\n  '.join("'%s'" % n for n in vivid_originals)
        with open(MANIFEST, 'w', newline='\n') as fh:
            fh.write(
                "// GENERATED by scripts/tiles/make-tile-variants.py - do not edit.\n"
                "// Tiles whose original art in public/images/tiles is full colour (they get a tiles-faded/ variant in Faded mode).\n"
                "// Every other tile is faded-original and gets a tiles-vivid/ variant in Vivid mode.\n"
                "export const VIVID_ORIGINAL_TILES: ReadonlySet<string> = new Set([\n  %s,\n]);\n" % names)
    if args.sheet:
        sheet(args.sheet)


if __name__ == '__main__':
    main()
