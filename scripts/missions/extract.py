#!/usr/bin/env python3
"""Extract Zombicide mission data from text-layer PDFs.

Usage:  python -I scripts/missions/extract.py [--no-render] <pdf-or-folder>...

Writes scripts/missions/raw/<id>.json and (unless --no-render) the renders
scripts/missions/work/<id>/map.png and page-N.png.  PDFs are treated as
untrusted data: only read through PyMuPDF, never executed.
"""
import glob
import hashlib
import json
import os
import re
import statistics
import sys

import fitz  # PyMuPDF

HERE = os.path.dirname(os.path.abspath(__file__))
RAW_DIR = os.path.join(HERE, "raw")
WORK_DIR = os.path.join(HERE, "work")

TILE_RE = re.compile(r"^(\d+(?:R|V|M|SR|SV)|F\d+)$")
TILE_FIND = re.compile(r"\b(\d+(?:SR|SV|R|V|M)|F\d+)\b", re.I)
TITLE_RE = re.compile(r"^\s*(WM|KVM|DD)\s*(\d+)\s*[-–—\uFFFD:.]*\s*(.*)$", re.I)
DIFFICULTIES = ["very hard", "hard", "medium", "easy", "nightmare", "special", "normal", "extreme"]
SMALL_WORDS = {"a", "an", "the", "of", "in", "on", "at", "to", "for", "and", "but", "or", "by",
               "with", "from", "as", "vs", "nor", "into", "over", "is"}
BULLET_RE = re.compile(r"^\s*(?:[•\uFFFD]\s*|\.\s*(?=[A-Z\"(:\-]))")
HEADING_RE = re.compile(
    r"^[^A-Za-z]*(?:[a-z]\s+)?(OBJECTIVES|SPECIAL\s+RULES|SPECIALES\s+RULES|SETUP|RULES)\s*$", re.I)
NOISE_RE = re.compile(
    r"^(https?://\S+|MISSIONS\s+.*|R|(?:WM|DD|KVM)\s*\d+|ZCD\d.*|\d{2}/\d{2}/\d{4}.*|.)$", re.I)
LEGEND_RE = re.compile(r"^(\d+\s*x|x\s*\d+|\(.*(AP|xp).*\))$", re.I)


# --------------------------------------------------------------------------- text utils

def fix_text(s):
    """Repair mojibake (U+FFFD) heuristically."""
    s = re.sub(r"^\s*\uFFFD\s*", "• ", s)
    s = re.sub(r"(?<=\w)\uFFFD(?=\w)", "’", s)
    s = re.sub(r"(?<=\s)\uFFFD(?=\S)", "“", s)
    s = re.sub(r"(?<=\S)\uFFFD(?=\s|$|[.,;:!?)])", "”", s)
    return s.replace("\uFFFD", "’")


def title_case(t):
    words = t.split()
    out = []
    for i, w in enumerate(words):
        core = re.sub(r"^\W+|\W+$", "", w)
        if not core:
            out.append(w)
            continue
        if core in ACRONYMS or re.match(r"^[IVX]+$", core):
            out.append(w)
        elif any(c.islower() for c in core):
            out.append(w)  # already mixed case (DEADagonal, Ostara's)
        elif any(c.isdigit() for c in core) and re.match(r"^[A-Z]{1,3}\d+[A-Z]?$", core):
            out.append(w[0:1] + w[1:].lower() if re.match(r"^PT\d+$", core) else w)
        elif core.lower() in SMALL_WORDS and 0 < i < len(words) - 1:
            out.append(w.lower())
        else:
            out.append(w[:1] + w[1:].lower() if w.isupper() else w)
    return " ".join(out)


ACRONYMS = {"GPS", "ITS", "HQ", "VIP", "UFO", "TV", "DJ", "AP", "SWAT", "II", "III", "IV", "VI", "VII", "VIII"}


def norm_title(t):
    t = re.sub(r"\s\uFFFD\s", " - ", t)
    t = fix_text(t).strip().strip("•").strip()
    if not any(c.islower() for c in t):
        t = title_case(t)
    elif t[:1].islower():
        t = t[:1].upper() + t[1:]
    t = re.sub(r"\s+", " ", t)
    return t


# --------------------------------------------------------------------------- PDF reading

def page_lines(page, pno):
    """Lines of a page (rotated text dropped, duplicate clipped copies deduped)."""
    out, seen = [], set()
    for b in page.get_text("dict", flags=0)["blocks"]:
        for l in b.get("lines", []):
            if abs(l["dir"][0] - 1) > 0.01:
                continue
            text = "".join(s["text"] for s in l["spans"])
            if not text.strip():
                continue
            x0, y0, x1, y1 = l["bbox"]
            if any(o["text"] == text.rstrip() and abs(o["x0"] - x0) <= 2.5 and abs(o["y0"] - y0) <= 2.5 for o in out):
                continue
            spans = [(s["text"], bool(s["flags"] & 16)) for s in l["spans"]]
            out.append(dict(text=text.rstrip(), x0=x0, y0=y0, x1=x1, y1=y1, spans=spans, page=pno))
    # drop fragments that duplicate part of another line (bold overlays, clipped copies...)
    def norm(t):
        return re.sub(r"\s+", " ", t).strip()
    keep = []
    for i, a in enumerate(out):
        at = norm(a["text"])
        dup = False
        for j, b in enumerate(out):
            if i == j or abs(a["y0"] - b["y0"]) > 3:
                continue
            bt = norm(b["text"])
            ov = min(a["x1"], b["x1"]) - max(a["x0"], b["x0"])
            if ov >= 0.5 * (a["x1"] - a["x0"]) and at in bt and (len(bt) > len(at) or (len(bt) == len(at) and j < i)):
                dup = True
                break
        if not dup:
            keep.append(a)
    return merge_clipped(keep)


def merge_clipped(lines):
    """Merge lines at the same y whose texts overlap (the same run clipped in two different ways)."""
    lines = list(lines)
    changed = True
    while changed:
        changed = False
        for i, a in enumerate(lines):
            for j, b in enumerate(lines):
                if i == j or abs(a["y0"] - b["y0"]) > 3 or not (a["x0"] <= b["x0"] <= a["x1"]):
                    continue
                at, bt = a["text"].rstrip(), b["text"].strip()
                k = min(len(at), len(bt))
                while k >= 5 and not at.endswith(bt[:k]):
                    k -= 1
                if k < 5:
                    continue
                tail = bt[k:]
                merged = dict(a, text=at + tail, x1=max(a["x1"], b["x1"]), y1=max(a["y1"], b["y1"]),
                              spans=list(a["spans"]) + ([(tail, False)] if tail else []))
                lines[i] = merged
                del lines[j]
                changed = True
                break
            if changed:
                break
    return lines


def page_words(page):
    seen, out = set(), []
    for w in page.get_text("words", flags=0):
        if any(o[4] == w[4] and abs(o[0] - w[0]) <= 2.5 and abs(o[1] - w[1]) <= 2.5 for o in out):
            continue
        out.append(w)
    return out


def small_icons(page):
    """Rects of small icon images (legend icons / tokens)."""
    res = []
    for im in page.get_images():
        for r in page.get_image_rects(im[0]):
            if 8 <= r.width <= 140 and 8 <= r.height <= 140:
                res.append(r)
    return res


def order_lines(lines):
    """Column-aware reading order for one page's lines."""
    if not lines:
        return []
    body = sorted(set(round(l["x0"]) for l in lines if len(l["text"]) >= 20))
    edges = []
    for x in body:
        if not edges or x - edges[-1][-1] > 100:
            edges.append([x])
        else:
            edges[-1].append(x)
    col_left = [min(e) for e in edges] or [0]
    for l in lines:
        c = 0
        for i, left in enumerate(col_left):
            if l["x0"] >= left - 30:
                c = i
        l["col"] = c
    for c in range(len(col_left)):
        cl = [l for l in lines if l["col"] == c and len(l["text"]) >= 25]
        right = max((l["x1"] for l in cl), default=0)
        justified = (sum(1 for l in cl if l["x1"] >= right - 4) / len(cl) >= 0.35) if cl else True
        for l in lines:
            if l["col"] == c:
                l["colright"] = right
                l["colleft"] = col_left[c]
                l["justified"] = justified
    return sorted(lines, key=lambda l: (l["col"], l["y0"], l["x0"]))


def is_label_line(text):
    toks = text.split()
    return bool(toks) and all(TILE_RE.match(t) for t in toks)


def heading_of(text):
    t = text.strip()
    m = HEADING_RE.match(t)
    if not m:
        return None
    if sum(1 for c in t if c.islower()) > 2:
        return None
    return re.sub(r"\s+", " ", m.group(1).upper())


def legend_boxes(page):
    out = []
    for dr in page.get_drawings():
        r, fill, col = dr["rect"], dr.get("fill"), dr.get("color")
        if fill and col and min(fill) > 0.97 and 90 < r.width < 430 and 50 < r.height < 330:
            out.append(r)
    return out


def classify_noise(l, icons, boxes=()):
    t = l["text"].strip()
    if heading_of(t):
        return None
    cx, cy = (l["x0"] + l["x1"]) / 2, (l["y0"] + l["y1"]) / 2
    for b in boxes:
        if b.x0 <= cx <= b.x1 and b.y0 <= cy <= b.y1 and not (len(t) > 60):
            return "legend"
    if NOISE_RE.match(t):
        return "noise"
    if LEGEND_RE.match(t):
        return "legend"
    if is_label_line(t):
        return "label"
    words = t.split()
    if len(words) <= 5 and not BULLET_RE.match(l["text"]) and not t.endswith((".", "!", "?", ":", ",")):
        for r in icons:
            if r.x0 - 45 <= l["x0"] and l["x1"] <= r.x1 + 45 and r.y0 - 28 <= l["y0"] <= r.y1 + 30:
                return "legend"
    return None


# --------------------------------------------------------------------------- text parsing

def join_lines(lines, ragged_ok=True):
    """Join soft-wrapped lines into text, preserving paragraph / list breaks with \\n."""
    out = ""
    prev = None
    for l in lines:
        t = fix_text(l["text"]).strip()
        if not t:
            continue
        if prev is None:
            out = t
        else:
            ptxt = out.rstrip()
            lh = max(l["y1"] - l["y0"], 6)
            gap = l["y0"] - prev["y1"]
            newline = False
            if gap > 0.55 * lh or l.get("_para"):
                newline = True
            elif re.match(r"^(\d+\s*[-.)]\s|[-–•]\s)", t):
                newline = True
            elif l.get("justified", True):
                if prev["x1"] < prev.get("colright", prev["x1"]) - 22:
                    newline = True
            else:
                if re.search(r"[.!?:)\"”]$", ptxt) and re.match(r"^[A-Z•(\"“]", t):
                    newline = True
            if newline:
                out += "\n" + t
            elif ptxt.endswith("-") and re.match(r"^[a-z]", t):
                out = ptxt + t  # hyphenated line break
            else:
                out = ptxt + " " + t
        prev = l
    return re.sub(r"[ \t]+", " ", out).strip()


def parse_header(text):
    """Parse 'Very Hard / 1 Survivor (Elle) / 30 minutes' style lines."""
    res = dict(difficultyLabel=None, survivors=None, survivorNames=[], durationMin=None, durationMax=None)
    t = text.replace("\uFFFD", "-")
    for part in [p.strip() for p in t.split("/")]:
        pl = part.lower()
        m = re.search(r"(\d+)\s*-\s*(\d+)\s*(?:min|\))", pl) or re.search(r"(\d+)\s*-\s*(\d+)\s*min", pl)
        if "min" in pl:
            m = re.search(r"(\d+)\s*-\s*(\d+)", pl)
            if m:
                res["durationMin"], res["durationMax"] = int(m.group(1)), int(m.group(2))
            else:
                m = re.search(r"(\d+)", pl)
                if m:
                    res["durationMin"] = res["durationMax"] = int(m.group(1))
            continue
        if re.search(r"survivor|ghostbuster|hero|player", pl):
            m = re.search(r"(\d+)\s*-\s*(\d+)", pl)
            if m:
                res["survivors"] = {"min": int(m.group(1)), "max": int(m.group(2))}
            else:
                m = re.search(r"(\d+)", pl)
                if m:
                    res["survivors"] = {"min": int(m.group(1)), "max": int(m.group(1))}
            m = re.search(r"\(([^)]*)\)", part)
            if m:
                res["survivorNames"] = [n.strip() for n in re.split(r"&|,|\band\b", m.group(1)) if n.strip()]
            continue
        if pl in DIFFICULTIES:
            res["difficultyLabel"] = part.title()
    return res


def is_header_line(text):
    t = text.lower()
    return "/" in t and bool(re.search(r"min", t)) or bool(
        re.match(r"^(very hard|hard|medium|easy|nightmare|special)\b.*/", t))


def lead_bold(l):
    """(title, rest) from the leading bold run of a bullet line, or ('', '')."""
    spans = list(l["spans"])
    if not spans:
        return "", ""
    first = re.sub(r"^\s*(?:[•\uFFFD]|\.(?!\.))\s*", "", spans[0][0])
    spans[0] = (first, spans[0][1])
    spans = [sp for sp in spans if sp[0].strip() != "" or sp[1]]
    lead, i = "", 0
    while i < len(spans) and (spans[i][1] or not spans[i][0].strip()):
        lead += spans[i][0]
        i += 1
    rest = "".join(sp[0] for sp in spans[i:])
    return lead.strip(), rest.strip()


def clean_title(title):
    title = fix_text(title).strip()
    title = re.sub(r"^[.:\s]+", "", title)
    if title.endswith(".") and not title.endswith(".."):
        title = title[:-1]
    if title.endswith(":"):
        title = title[:-1]
    return title.strip()


def split_title(first_line, rest_lines=None):
    """Rule title/description split. first_line is a line dict (bullet line)."""
    lead, rest = lead_bold(first_line)
    warn = None
    if lead and len(lead.split()) <= 10:
        title, restfirst = lead, rest
    else:
        raw = BULLET_RE.sub("", first_line["text"], count=1).strip()
        m = re.match(r"^(.{1,70}?[.!?])(?:\s+|$)(.*)$", raw)
        if m and len(m.group(1).split()) <= 8:
            title, restfirst = m.group(1), m.group(2)
            warn = "rule title guessed by sentence split (no bold lead): %r" % title
        elif 0 < len(raw.split()) <= 3 and not re.search(r"[.!?,;]$", raw):
            title, restfirst = raw, ""  # bare heading-like bullet, e.g. ". Setup" with the text on the next lines
            warn = "rule title taken from a bare bullet: %r" % raw
        else:
            title, restfirst = "", raw
    return clean_title(title), restfirst, warn


ITEM_RE = re.compile(r"^\s*(?:[•\uFFFD]|\.\s*(?=[A-Z\"(])|[-–]\s*|\d+\s*[-–.)]\s*)")


def parse_objectives(lines, warnings):
    pre, items, notes = [], [], []
    cur = None  # list of lines for the current item
    numbered = False
    after_then = False
    start_hour = None
    for l in lines:
        t = l["text"].strip()
        mh = re.match(r"^Starting hour\s*:?\s*(.*)$", t, re.I)
        if mh:
            start_hour = mh.group(1).strip().rstrip(".")
            cur = None
            continue
        if re.match(r"^(then|or|and then)\W*$", t, re.I):
            notes.append(t.rstrip(",:. "))
            cur = None
            after_then = True
            continue
        if ITEM_RE.match(l["text"]) and (l["x0"] - l["colleft"] < 16):
            if re.match(r"^\s*\d+\s*[-–.)]", l["text"]):
                numbered = True
            cur = [dict(l, text=ITEM_RE.sub("", l["text"], count=1))]
            items.append(cur)
            after_then = False
        elif re.match(r"^Then\b.*[:,]$", t) and cur is not None:
            pre.append(l)  # "Then, accomplish these Objectives in order:" - staged group header
            notes.append("Then")
            cur = None
        elif after_then:
            cur = [l]
            items.append(cur)
            after_then = False
        elif cur is not None:
            cur.append(l)
        else:
            pre.append(l)
    ptxt = join_lines(pre)
    objectives = [join_lines(it).replace("\n", " ") for it in items]
    if not objectives and ptxt:
        objectives = [ptxt.replace("\n", " ")]
        ptxt = ""
        warnings.append("objectives section has no list - whole paragraph kept as a single objective")
    low = ptxt.lower()
    has_any = "any order" in low
    stripped = low.replace("any order", "")
    has_ord = bool(re.search(r"\b(in|following|this)\s+(the\s+following\s+)?order\b", stripped))
    if has_any and has_ord:
        ordered = False
        warnings.append("objectives mix 'any order' and ordered groups - objectivesOrdered left false")
    elif has_ord:
        ordered = True
    elif has_any:
        ordered = False
    elif numbered:
        ordered = True
    else:
        ordered = False
    return objectives, ordered, ptxt, notes, start_hour


def parse_rules(lines, warnings):
    rules = []
    cur = None
    implicit = []
    plain = any(re.match(r"^\s*(?:[•\uFFFD]|\.\s*(?=[A-Z]))", l["text"]) for l in lines)
    for l in lines:
        is_bullet = bool(BULLET_RE.match(l["text"])) and (l["x0"] - l["colleft"] < 16)
        if is_bullet and re.match(r"^\s*(?:[•\uFFFD]|\.\s)\s*(?:[•\uFFFD]\s*)?[:\-–]", l["text"]):
            # sub-item such as "bullet - bullet : The Survivor gets ..." - not a new rule
            l = dict(l, text="- " + re.sub(
                r"^\s*(?:[•\uFFFD]|\.\s)\s*(?:[•\uFFFD]\s*)?[-–]?\s*[•\uFFFD]?\s*:?\s*", "", l["text"]))
            is_bullet = False
        elif not plain and not is_bullet and re.match(r"^\s*[-–]\s", l["text"]) and l["x0"] - l["colleft"] < 8 \
                and len(l["spans"]) > 1 and any(sp[1] for sp in l["spans"][1:3]):
            l = dict(l, spans=[(re.sub(r"^\s*[-–]\s*", "• ", l["spans"][0][0]), l["spans"][0][1])] + list(l["spans"][1:]),
                     text=re.sub(r"^\s*[-–]\s*", "• ", l["text"]))
            is_bullet = True
        if is_bullet:
            title, rest, w = split_title(l)
            if w:
                warnings.append(w)
            ln = dict(l, text=rest, spans=[(rest, False)])
            if not title and cur is not None:
                # untitled bullet: keep it as a new paragraph of the previous rule
                warnings.append("untitled bullet appended to rule %r: %r" % (cur["title"], rest[:40]))
                ln["_para"] = True
                cur["lines"].append(ln)
                continue
            cur = dict(title=title, lines=[ln] if rest else [])
            rules.append(cur)
        elif cur is not None:
            cur["lines"].append(l)
        else:
            implicit.append(l)
    if implicit:
        warnings.append("special-rules lines before the first bullet kept as an implicit 'Setup' rule")
        rules.insert(0, dict(title="Setup", lines=implicit))
    out = []
    for r in rules:
        out.append({"title": r["title"], "description": join_lines(r["lines"])})
    return out


# --------------------------------------------------------------------------- tiles / map

def label_components(words):
    from collections import defaultdict
    byline = defaultdict(list)
    for w in words:
        byline[(w[5], w[6])].append(w)
    labs = []
    for ws in byline.values():
        if all(TILE_RE.match(w[4]) for w in ws):
            labs += ws
    comps = []
    for w in labs:
        cx, cy = (w[0] + w[2]) / 2, (w[1] + w[3]) / 2
        hit = []
        for c in comps:
            if any(abs(cx - (o[0] + o[2]) / 2) < 70 and abs(cy - (o[1] + o[3]) / 2) < 70 for o in c):
                hit.append(c)
        new = [w]
        for c in hit:
            new += c
            comps.remove(c)
        comps.append(new)
    return comps


def estimate_pitch(comp):
    pts = [((w[0] + w[2]) / 2, (w[1] + w[3]) / 2) for w in comp]
    xs, ys = [], []
    for i, a in enumerate(pts):
        for b in pts[i + 1:]:
            if abs(a[1] - b[1]) < 10:
                xs.append(abs(a[0] - b[0]))
            if abs(a[0] - b[0]) < 20:
                ys.append(abs(a[1] - b[1]))

    def adj(v):
        v = sorted(x for x in v if x > 14)
        if not v:
            return None
        m = v[0]
        return statistics.median([x for x in v if x < m * 1.4])
    px, py = adj(xs), adj(ys)
    px = px or py
    py = py or px
    return px, py


def split_boards(comp, px, py):
    """Split a label cluster into separate boards (gap larger than ~1.3 cells)."""
    if not px:
        return [comp]
    groups = []
    for w in comp:
        cx, cy = (w[0] + w[2]) / 2, (w[1] + w[3]) / 2
        hit = [g for g in groups if any(
            abs(cx - (o[0] + o[2]) / 2) <= 1.3 * px and abs(cy - (o[1] + o[3]) / 2) <= 1.3 * py for o in g)]
        new = [w]
        for g in hit:
            new += g
            groups.remove(g)
        groups.append(new)
    return groups


def layout_tiles(comp, px, py):
    pts = [(w[4].strip(".,&").upper(), (w[0] + w[2]) / 2, (w[1] + w[3]) / 2) for w in comp]
    minx = min(p[1] for p in pts)
    miny = min(p[2] for p in pts)
    tiles = []
    for name, cx, cy in pts:
        gx = round((cx - minx) / px * 2) / 2 if px else 0
        gy = round((cy - miny) / py * 2) / 2 if py else 0
        tiles.append({"tileName": name, "gridX": gx, "gridY": gy})
    tiles.sort(key=lambda t: (t["gridY"], t["gridX"]))
    for t in tiles:
        for k in ("gridX", "gridY"):
            if t[k] == int(t[k]):
                t[k] = int(t[k])
    return tiles


def merge_rects(rects, tol=2.5):
    rects = [fitz.Rect(r) for r in rects]
    changed = True
    while changed:
        changed = False
        for i in range(len(rects)):
            for j in range(i + 1, len(rects)):
                a, b = rects[i], rects[j]
                vert = abs(a.x0 - b.x0) <= tol and abs(a.x1 - b.x1) <= tol and \
                    b.y0 <= a.y1 + tol and a.y0 <= b.y1 + tol
                horiz = abs(a.y0 - b.y0) <= tol and abs(a.y1 - b.y1) <= tol and \
                    b.x0 <= a.x1 + tol and a.x0 <= b.x1 + tol
                if vert or horiz:
                    rects[i] = a | b
                    del rects[j]
                    changed = True
                    break
            if changed:
                break
    return rects


def map_candidates(page):
    pr = page.rect
    raw = []
    for im in page.get_images():
        for r in page.get_image_rects(im[0]):
            if r.width >= 60 or r.height >= 60:
                raw.append(r)
    out = []
    for r in merge_rects(raw):
        inside = r & pr
        if inside.is_empty or inside.get_area() < 0.8 * r.get_area():
            continue
        if r.width >= 0.9 * pr.width or r.height >= 0.93 * pr.height:
            continue
        if min(r.width, r.height) < 90:
            continue
        out.append((r, False))
    # black-stroked frames drawn around maps (also covers maps assembled from many image slices)
    for dr in page.get_drawings():
        r = dr["rect"]
        if dr.get("fill") is None and dr.get("color") and min(r.width, r.height) >= 120                 and r.width < 0.9 * pr.width and r.height < 0.93 * pr.height and (r & pr).get_area() >= 0.95 * r.get_area():
            out.append((fitz.Rect(r), True))
    # clusters of touching image / white backing rects (maps assembled from separate tile images)
    parts = []
    for im in page.get_images():
        if im[1]:  # soft-masked image = cut-out illustration, never part of a map
            continue
        for r in page.get_image_rects(im[0]):
            if r.width >= 20 and r.height >= 20:
                parts.append(r)
    for dr in page.get_drawings():
        r = dr["rect"]
        f = dr.get("fill")
        if f and min(f) > 0.97 and not dr.get("color") and 80 < r.width < 420 and 80 < r.height < 420 \
                and r.x0 > 2 and r.y0 > 2 and r.x1 < pr.width - 2 and r.y1 < pr.height - 2:
            parts.append(fitz.Rect(r))
    wparts = [r for r in parts if r not in raw and not any(abs(r.x0 - q.x0) < 0.5 and abs(r.y1 - q.y1) < 0.5 for q in [])]
    wgroups = []
    for r in [fitz.Rect(dr["rect"]) for dr in page.get_drawings() if dr.get("fill") and min(dr["fill"]) > 0.97
              and not dr.get("color") and 80 < dr["rect"].width < 420 and 80 < dr["rect"].height < 420
              and dr["rect"].x0 > 2 and dr["rect"].y0 > 2 and dr["rect"].x1 < pr.width - 2 and dr["rect"].y1 < pr.height - 2]:
        hit = [g for g in wgroups if any(
            r.x0 <= o.x1 + 3 and o.x0 <= r.x1 + 3 and r.y0 <= o.y1 + 3 and o.y0 <= r.y1 + 3 for o in g)]
        new = [r]
        for g in hit:
            new += g
            wgroups.remove(g)
        wgroups.append(new)
    for g in wgroups:
        u = fitz.Rect(g[0])
        for o in g[1:]:
            u |= o
        if min(u.width, u.height) >= 100:
            out.append((u, True))  # a white backing box exactly under the map: treat like a frame
    groups = []
    for r in parts:
        if r.width >= 0.6 * pr.width or r.height >= 0.6 * pr.height:
            continue
        hit = [g for g in groups if any(
            r.x0 <= o.x1 + 3 and o.x0 <= r.x1 + 3 and r.y0 <= o.y1 + 3 and o.y0 <= r.y1 + 3 for o in g)]
        new = [r]
        for g in hit:
            new += g
            groups.remove(g)
        groups.append(new)
    for g in groups:
        if len(g) < 2:
            continue
        u = fitz.Rect(g[0])
        for o in g[1:]:
            u |= o
        if min(u.width, u.height) >= 110 and u.width < 0.95 * pr.width and u.height < 0.93 * pr.height \
                and (u & pr).get_area() >= 0.9 * u.get_area():
            out.append((u, False))
    return out


def grid_dims(tiles):
    import math
    return (math.ceil(max(t["gridX"] for t in tiles) + 1), math.ceil(max(t["gridY"] for t in tiles) + 1))


def aspect_err(r, cols, rows):
    import math
    ar = r.width / r.height
    e1 = abs(math.log(ar / (cols / rows)))
    e2 = abs(math.log(ar / (rows / cols))) + 0.05 if cols != rows else 9
    return min(e1, e2)


def assign_maps(doc, boards):
    """Pair each tile board with a map rect (biggest boards first, best aspect fit).

    Returns (chosen, ranked): chosen = [(page, rect) or None] per board, ranked = candidate list for
    the largest board ordered by aspect fit (detect-rotation re-checks them by matching tile art)."""
    cands = [(pi, r, fr) for pi, p in enumerate(doc) for r, fr in map_candidates(p)]
    used = set()
    order = sorted(range(len(boards)), key=lambda i: -len(boards[i]))
    chosen = {}
    ranked = []
    for bi in order:
        cols, rows = grid_dims(boards[bi])
        best = None
        scored = []
        for ci, (pi, r, fr) in enumerate(cands):
            if ci in used:
                continue
            err = aspect_err(r, cols, rows)
            score = (-round(err, 1), fr, r.get_area())
            scored.append((score, ci))
            if best is None or score > best[0]:
                best = (score, ci)
        if bi == order[0]:
            ranked, seen_r = [], set()
            for sc, ci in sorted(scored, reverse=True):
                pi, r, fr = cands[ci]
                key = (pi, round(r.x0 / 3), round(r.y0 / 3), round(r.x1 / 3), round(r.y1 / 3))
                if -sc[0] <= 0.4 and key not in seen_r:
                    seen_r.add(key)
                    ranked.append(cands[ci])
            ranked = ranked[:10]
        if best:
            used.add(best[1])
            chosen[bi] = cands[best[1]][:2]
    return [chosen.get(i) for i in range(len(boards))], ranked


# --------------------------------------------------------------------------- main per-PDF

def extract_pdf(path, render=True, used_ids=None, hashes=None):
    used_ids = used_ids if used_ids is not None else {}
    hashes = hashes if hashes is not None else {}
    base = os.path.basename(path)
    if base.lower() == "mission.pdf":
        # references/missions/<source>/<id>/mission.pdf: the parent folder (wm-04, kvm-01, dd-04...) carries the id
        base = os.path.basename(os.path.dirname(os.path.abspath(path))) + ".pdf"
    warnings = []
    doc = fitz.open(path)
    all_lines, icons_by_page, boxes_by_page = [], {}, {}
    words_by_page = {}
    for pi, p in enumerate(doc):
        ls = order_lines(page_lines(p, pi))
        icons = small_icons(p)
        all_lines += ls
        icons_by_page[pi] = icons
        boxes_by_page[pi] = legend_boxes(p)
        words_by_page[pi] = page_words(p)
    nchars = sum(len(l["text"]) for l in all_lines)

    fm = re.match(r"^(?:Mission[-_])?(WM|Kvm|DD)\s*[_-]?(\d+)", base, re.I)
    fname_code = (fm.group(1).upper() if fm else "") + (str(int(fm.group(2))) if fm else "")

    # title / code
    code = title = subtitle = None
    for l in all_lines[:40]:
        m = TITLE_RE.match(l["text"])
        if m and m.group(3).strip():
            code = m.group(1).upper() + str(int(m.group(2)))
            ttxt = m.group(3)
            l["_title"] = True
            k = all_lines.index(l) + 1
            while k < len(all_lines):
                n = all_lines[k]
                if n["page"] == l["page"] and n["col"] == l["col"] and 0 <= n["y0"] - l["y1"] < 6 and                         not is_header_line(n["text"]) and abs((n["y1"] - n["y0"]) - (l["y1"] - l["y0"])) < 3                         and not TITLE_RE.match(n["text"]) and len(n["text"].split()) <= 6                         and not re.match(r"^A SIDE MISSION", n["text"]):
                    ttxt += " " + n["text"].strip()
                    n["_title"] = True
                    l = n
                    k += 1
                else:
                    break
            title = norm_title(ttxt)
            if k < len(all_lines) and re.match(r"^A SIDE MISSION", all_lines[k]["text"]):
                subtitle = norm_title(all_lines[k]["text"])
                all_lines[k]["_title"] = True
            break
    if not code:
        code = fname_code
        warnings.append("no title line found in text layer; code and title taken from filename")
        stem0 = re.sub(r"^(Mission[-_])?(WM|Kvm|DD)\d+[-_ ]*", "", os.path.splitext(base)[0], flags=re.I)
        title = norm_title(re.sub(r"^[-_ ]+", "", stem0.replace("-", " ").replace("_", " ")))
    src = {"WM": "wm", "KVM": "kvm", "DD": "dd"}.get(re.match(r"[A-Za-z]+", code).group(0).upper() if code else "", "wm")
    num = int(re.search(r"\d+", code).group(0)) if code and re.search(r"\d+", code) else 0
    if fname_code and fname_code.upper() != code.upper():
        warnings.append("filename code %s differs from code in text %s" % (fname_code, code))
    mid = "%s-%02d" % (src, num)
    if mid in used_ids:
        mid = mid + "-dup"
        warnings.append("duplicate id: another file already produced %s" % mid[:-4])
    used_ids[mid] = path

    res = {
        "id": mid, "source": src, "code": code, "title": title,
        "difficultyLabel": None, "survivors": None, "survivorNames": [],
        "durationMin": None, "durationMax": None, "materials": [], "intro": "",
        "objectives": [], "objectivesOrdered": False, "specialRules": [], "tiles": [],
        "pdf": os.path.abspath(path), "warnings": warnings,
    }

    if nchars < 150:
        warnings.append("PDF has (almost) no text layer - image only; nothing extracted")
        stem = re.sub(r"^(Mission[-_])?(WM|Kvm|DD)\d+[-_]*", "", os.path.splitext(base)[0], flags=re.I)
        res["title"] = res["title"] or stem.replace("-", " ").replace("_", " ").title()
        res["imageOnly"] = True
        finish_render(doc, res, None, None)
        return res

    # tiles-needed line + continuation, materials
    needed = []
    mat_text = None
    consumed = set()
    for i, l in enumerate(all_lines):
        t = l["text"].strip()
        m = re.match(r"^\s*Tiles?\s*needed\s*:?\s*(.*)$", t, re.I)
        if m and not needed:
            txt = m.group(1)
            consumed.add(i)
            j = i + 1
            while j < len(all_lines) and re.search(r"[,&]\s*$", txt) and \
                    re.match(r"^[\w,&.\s/\-]+$", all_lines[j]["text"].strip()) and \
                    TILE_FIND.search(all_lines[j]["text"]):
                txt += " " + all_lines[j]["text"].strip()
                consumed.add(j)
                j += 1
            needed = [x.upper() for x in TILE_FIND.findall(txt)]
            if not needed:
                warnings.append("'Tiles needed' line has no recognisable tiles: %r" % txt)
            continue
        m = re.match(r"^\s*Materials?\s*needed\s*:?\s*(.*)$", t, re.I)
        if m and mat_text is None:
            mat_text = m.group(1)
            consumed.add(i)
            j = i + 1
            while j < len(all_lines) and not re.match(r"^\s*Tiles?\s*needed", all_lines[j]["text"], re.I) and \
                    not heading_of(all_lines[j]["text"]) and not mat_text.rstrip().endswith(".") \
                    and j - i < 3 and all_lines[j]["x0"] - all_lines[j]["colleft"] < 20:
                mat_text += " " + all_lines[j]["text"].strip()
                consumed.add(j)
                j += 1
    if mat_text:
        mt = fix_text(mat_text).rstrip(". ")
        res["materials"] = [x.strip().rstrip(".") for x in re.split(r"\s+and\s+|,|&", mt) if x.strip()]
    elif src == "wm":
        warnings.append("no 'Materials needed' line")

    # header
    hdr_idx = None
    for i, l in enumerate(all_lines):
        if is_header_line(l["text"]) and i not in consumed:
            hdr_idx = i
            break
    if hdr_idx is not None:
        res.update(parse_header(all_lines[hdr_idx]["text"]))
        consumed.add(hdr_idx)
    else:
        warnings.append("header line (difficulty/survivors/duration) not found")
    for k in ("difficultyLabel", "durationMin"):
        if res[k] is None:
            warnings.append("missing %s" % k)

    # clean lines
    clean = []
    credits = []
    credit_prev = None
    for i, l in enumerate(all_lines):
        if i in consumed or l.get("_title"):
            continue
        kind = classify_noise(l, icons_by_page[l["page"]], boxes_by_page[l["page"]])
        if kind:
            continue
        if re.match(r"^\s*(By\s+[A-Z]|Design(ed)?\b|Written\b|Created\b|Art\b)", l["text"]) and len(l["text"]) < 120 \
                and not clean_has_heading(clean):
            credits.append(fix_text(l["text"]).strip())
            credit_prev = l
            continue
        if credit_prev is not None and re.match(r"^(and\b|[a-z])", l["text"].strip()) and len(l["text"]) < 80 \
                and l["page"] == credit_prev["page"] and l["col"] == credit_prev["col"] \
                and 0 <= l["y0"] - credit_prev["y1"] < 6:
            credits[-1] += " " + fix_text(l["text"]).strip()
            credit_prev = l
            continue
        credit_prev = None
        clean.append(l)
    if credits:
        res["credits"] = credits
    if subtitle:
        res["subtitle"] = subtitle

    # sections
    heads = []
    for i, l in enumerate(clean):
        h = heading_of(l["text"])
        if h:
            heads.append((i, h))
    sec = {}
    order = []
    first = heads[0][0] if heads else len(clean)
    sec["INTRO"] = clean[:first]
    for k, (i, name) in enumerate(heads):
        end = heads[k + 1][0] if k + 1 < len(heads) else len(clean)
        name = "SPECIAL RULES" if name.startswith("SPECIAL") else name
        sec.setdefault(name, [])
        sec[name] += clean[i + 1:end]
        order.append(name)
        if name == "SETUP" and clean[i + 1:end]:
            clean[i + 1]["_setup_heading"] = True
    if "OBJECTIVES" not in sec:
        warnings.append("OBJECTIVES heading not found")
    if "SPECIAL RULES" not in sec and "SETUP" not in sec:
        warnings.append("SPECIAL RULES heading not found")

    res["intro"] = join_lines(sec["INTRO"])
    if "OBJECTIVES" in sec:
        objs, ordered, pre, notes, shour = parse_objectives(sec["OBJECTIVES"], warnings)
        if shour:
            res["startingHour"] = shour
        res["objectives"] = objs
        res["objectivesOrdered"] = ordered
        if pre:
            res["objectivesPreamble"] = pre
        if notes:
            res["objectivesNotes"] = notes
        if not objs:
            warnings.append("no objective items parsed")
    rules = []
    # SETUP section (WM46 style) goes in as a rule titled Setup, ahead of special rules
    if "SETUP" in sec and sec["SETUP"]:
        setup_lines = [dict(l) for l in sec["SETUP"]]
        rules.append({"title": "Setup", "description": join_lines(setup_lines)})
    if "SPECIAL RULES" in sec:
        rules += parse_rules(sec["SPECIAL RULES"], warnings)
    res["specialRules"] = rules
    if not rules:
        warnings.append("no special rules parsed")
    for r in rules:
        if not r["title"]:
            warnings.append("a special rule has an empty title")
    if res["intro"] == "":
        warnings.append("no intro text")

    # tiles
    best = None
    for pi, words in words_by_page.items():
        for comp in label_components(words):
            names = [w[4].strip(".,&").upper() for w in comp]
            sc = len(set(names) & set(needed)) / max(len(set(names) | set(needed)), 1) if needed else 0
            key = (sc, len(comp))
            if best is None or key > best[0]:
                best = (key, pi, comp)
    boards, maps = [], []
    if best:
        px, py = estimate_pitch(best[2])
        groups = split_boards(best[2], px, py)
        boards = [layout_tiles(g, px, py) for g in groups]
        boards.sort(key=lambda b: -len(b))
        names = sorted(t["tileName"] for b in boards for t in b)
        if needed and sorted(set(names)) != sorted(set(needed)):
            warnings.append("diagram tiles %s differ from 'Tiles needed' %s (diagram is used)" % (
                sorted(set(names)), sorted(set(needed))))
        for b in boards:
            if any(t["gridX"] != int(t["gridX"]) or t["gridY"] != int(t["gridY"]) for t in b):
                warnings.append("half-cell offsets in tile diagram")
                break
        for b in boards:
            if len({(t["gridX"], t["gridY"]) for t in b}) != len(b):
                warnings.append("two diagram labels map to the same grid cell")
                break
        maps, ranked = assign_maps(doc, boards)
        if ranked:
            res["mapCandidates"] = [{"page": pi, "rect": [round(r.x0, 1), round(r.y0, 1), round(r.x1, 1), round(r.y1, 1)]} for pi, r, fr in ranked]
        if len(boards) > 1:
            warnings.append("multi-board mission: %d separate boards in the tile diagram (tiles = largest board, "
                            "others in 'extraBoards')" % len(boards))
    else:
        warnings.append("no tile diagram labels found")
    res["tiles"] = boards[0] if boards else []
    if len(boards) > 1:
        res["extraBoards"] = [{"tiles": b} for b in boards[1:]]
    if needed:
        res["tilesNeeded"] = needed
    if not boards:
        cands = [(pi, r) for pi, p in enumerate(doc) for r, fr in map_candidates(p)]
        cands.sort(key=lambda c: -c[1].get_area())
        maps = cands[:1]
        warnings.append("no tile layout; map = largest image")
    finish_render(doc, res, boards, maps)

    h = hashlib.sha1(("|".join(l["text"] for l in all_lines)).encode("utf8")).hexdigest()
    if h in hashes:
        res["duplicateOf"] = hashes[h]
        warnings.append("identical text to %s (duplicate file)" % hashes[h])
    else:
        hashes[h] = mid
    return res


def clean_has_heading(clean):
    return any(heading_of(l["text"]) for l in clean)


RENDER = True


def finish_render(doc, res, boards, maps):
    import math
    wd = os.path.join(WORK_DIR, res["id"])
    for bi, mp in enumerate(maps or []):
        if mp is None:
            res["warnings"].append("no map image found for board %d" % (bi + 1))
            continue
        pi, r = mp
        entry = res if bi == 0 else res["extraBoards"][bi - 1]
        entry["mapPage"] = pi
        entry["mapRect"] = [round(r.x0, 1), round(r.y0, 1), round(r.x1, 1), round(r.y1, 1)]
        fname = "map.png" if bi == 0 else "map-%d.png" % (bi + 1)
        entry["mapFile"] = fname
        if boards:
            cols, rows = grid_dims(boards[bi])
            entry["mapGrid"] = {"cols": cols, "rows": rows}
            ar = r.width / r.height
            if abs(math.log(ar / (cols / rows))) > 0.12:
                if cols != rows and abs(math.log(ar / (rows / cols))) <= 0.12:
                    entry["diagramTransposed"] = True
                    res["warnings"].append("board %d: map is %dx%d but diagram is %dx%d - diagram is rotated "
                                           "90 deg relative to the map (detect-rotation resolves cw/ccw)" % (
                                               bi + 1, rows, cols, cols, rows))
                else:
                    res["warnings"].append("board %d: map aspect %.2f does not match tile grid %dx%d (%.2f)" % (
                        bi + 1, ar, cols, rows, cols / rows))
        if RENDER:
            os.makedirs(wd, exist_ok=True)
            doc[pi].get_pixmap(clip=r, dpi=200).save(os.path.join(wd, fname))
    if not maps and not res.get("imageOnly"):
        res["warnings"].append("main map image not found")
    if RENDER:
        os.makedirs(wd, exist_ok=True)
        for i, p in enumerate(doc):
            p.get_pixmap(dpi=110).save(os.path.join(wd, "page-%d.png" % (i + 1)))


def collect(args):
    files = []
    for a in args:
        if os.path.isdir(a):
            files += sorted(glob.glob(os.path.join(a, "*.pdf")))
        else:
            files.append(a)
    return files


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    global RENDER
    RENDER = "--no-render" not in sys.argv
    render = RENDER
    files = collect(args)
    if not files:
        print(__doc__)
        return 1
    os.makedirs(RAW_DIR, exist_ok=True)
    used, hashes = {}, {}
    n = 0
    for f in files:
        try:
            res = extract_pdf(f, render, used, hashes)
        except Exception as e:  # keep going, report
            print("FAILED %s: %r" % (f, e))
            continue
        with open(os.path.join(RAW_DIR, res["id"] + ".json"), "w", encoding="utf8") as fh:
            json.dump(res, fh, ensure_ascii=False, indent=2)
        n += 1
        print("%-10s %-34s tiles=%d warnings=%d" % (res["id"], (res["title"] or "")[:34], len(res["tiles"]), len(res["warnings"])))
    print("extracted %d" % n)
    return 0


if __name__ == "__main__":
    sys.exit(main())
