"""Render PDF pages to PNG. Usage: python -I render.py <pdf> <outdir> [dpi] [page:x0,y0,x1,y1 (fractions) ...]"""
import sys, os
import fitz

def main():
    pdf, out = sys.argv[1], sys.argv[2]
    dpi = int(sys.argv[3]) if len(sys.argv) > 3 else 150
    os.makedirs(out, exist_ok=True)
    doc = fitz.open(pdf)
    crops = {}
    for a in sys.argv[4:]:
        p, c = a.split(":")
        crops[int(p)] = [float(x) for x in c.split(",")]
    for i, page in enumerate(doc, 1):
        r = page.rect
        if i in crops:
            f = crops[i]
            clip = fitz.Rect(r.x0 + f[0]*r.width, r.y0 + f[1]*r.height, r.x0 + f[2]*r.width, r.y0 + f[3]*r.height)
            page.get_pixmap(dpi=dpi, clip=clip).save(os.path.join(out, f"page-{i}-crop.png"))
        elif not crops:
            page.get_pixmap(dpi=dpi).save(os.path.join(out, f"page-{i}.png"))
    print(len(doc), "pages", doc[0].rect)

if __name__ == "__main__":
    main()
