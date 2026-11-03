#!/usr/bin/env python3
"""Text of the community-made (fan) Classic (1st edition) missions -> scripts/missions/raw/classic-<id>.json.

    python -I scripts/missions/extract-classic.py [classic-a09 ...]      # default: all of references/missions/classic/*/*

Inputs (git-ignored, third-party, treated as untrusted data): references/missions/classic/<box>/classic-<id>/{mission.pdf,meta.json}.
Output: the existing raw schema (see scripts/missions/README.md) with source 'classic'. Title, difficulty label, designer,
campaign flag and "required boxes" come from meta.json; survivors/duration come from the printed header line when present.
The page layout is: big code + title, difficulty line, "A Mission by", italic intro, "Tiles needed: ...", then OBJECTIVES and
SPECIAL RULES in the right column (continuing on page 2 when long). Fonts tell the roles apart (legend text is condensed black).
`tiles` (positions) are NOT written here: classic-map.py adds them to the same record.
Missions whose PDF has no text layer (a01..a08, a16, c06, c07, c18) are taken from scripts/missions/classic-manual.json
(transcribed by hand from the page images) and flagged `imageOnly` + `transcribed`.
Re-running keeps the `tiles`/`map*` fields a previous classic-map.py run wrote.
"""
import glob
import json
import os
import re
import sys

import fitz

sys.stdout.reconfigure(encoding="utf8")
fitz.TOOLS.mupdf_display_errors(False)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CLASSIC = os.path.join(ROOT, "references", "missions", "classic")
RAW = os.path.join(HERE, "raw")
MANUAL = os.path.join(HERE, "classic-manual.json")

LEGEND_FONTS = ("BlkCn", "XBlk", "HvCn", "BlackCond", "Cracked", "ExtBlack", "Impact")
LIG = {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st"}
BULLETS = "•●▪■‣·\u0007"


def is_bold(span):
    f = span["font"]
    if any(k in f for k in LEGEND_FONTS):
        return False
    return bool(span["flags"] & 16) or any(k in f for k in ("Bd", "Bold", "Heavy", "Black", "Blk", "Hv"))


def clean_chars(s):
    for k, v in LIG.items():
        s = s.replace(k, v)
    s = s.replace(" ", "").replace("​", "").replace(" ", " ").replace(" ", " ").replace(" ", " ")
    return s


def fix_fffd(s):
    """U+FFFD = a glyph the PDF font could not map: guess apostrophe / quote / dash from the context."""
    out = []
    for i, ch in enumerate(s):
        if ch != "�":
            out.append(ch)
            continue
        prev = s[i - 1] if i else " "
        nxt = s[i + 1] if i + 1 < len(s) else " "
        if prev.isdigit() and (nxt == " " or nxt.isalpha()):
            out.append("–")  # "1- Take all ..."
        elif prev.isalpha() and nxt.isalpha():
            out.append("’")
        elif prev in " (\n" or i == 0:
            out.append("“" if nxt.isalnum() else "•")
        elif nxt in " .,;:!?)\n" or i + 1 == len(s):
            out.append("”")
        else:
            out.append("’")
    return "".join(out)


def line_text(parts):
    return "".join(t for t, _ in parts)


def join_lines(texts):
    out = ""
    for t in texts:
        t = t.rstrip()
        if out.endswith("\xad"):
            out = out[:-1] + t.lstrip()
        elif out.endswith("-") and re.search(r"[A-Za-z]-$", out) and t[:1].islower():
            out += t.lstrip()  # "multi-\nfloor" keeps the hyphen, "trig-\ngers" is rare with a real hyphen
        elif out:
            out += " " + t.lstrip()
        else:
            out = t.lstrip()
    return re.sub(r"\xad", "", re.sub(r"[ \t]{2,}", " ", out)).strip()


def starts_bullet(s):
    s = s.lstrip()
    return bool(s) and (s[0] in BULLETS or s[0] == "�")


def collect_lines(doc):
    """Flat list of text lines in reading order: per page, left column (x0 < 330) then right column, top to bottom."""
    res = []
    for pi, page in enumerate(doc):
        for bi, b in enumerate(page.get_text("dict")["blocks"]):
            if b["type"] != 0:
                continue
            for l in b["lines"]:
                parts, fonts, size = [], set(), 0
                for sp in l["spans"]:
                    t = clean_chars(sp["text"])
                    if not t:
                        continue
                    fonts.add(sp["font"])
                    size = max(size, sp["size"])
                    parts.append((t, is_bold(sp)))
                if not parts or not line_text(parts).strip():
                    continue
                x0, y0, x1, y1 = l["bbox"]
                res.append({"page": pi, "blk": bi, "col": 0 if b["bbox"][0] < 200 else 1, "y": y0, "y1": y1, "x": x0,
                            "by": b["bbox"][1], "parts": parts, "fonts": fonts, "size": size})
    res.sort(key=lambda r: (r["page"], r["col"], r["by"], r["blk"], r["y"]))
    return res


HEAD_RE = re.compile(r"(?i)(easy|medium|hard|very hard|special|nightmare)\s*/\s*([\d\-+ ]+?|[a-z ]+?)\s*survivors?\s*/\s*([\d\-+ ]+)\s*minutes?")


def parse_header(s):
    """'MEDIUM / 6+ SURVIVORS / 120 MINUTES' -> (label, survivors{min,max}|None, (dmin,dmax)|None)."""
    m = HEAD_RE.search(s.replace("\n", " "))
    if not m:
        return None
    label = m.group(1).strip().capitalize()
    sv = m.group(2).strip()
    surv = None
    x = re.match(r"^(\d+)\s*\+$", sv)
    if x:
        surv = {"min": int(x.group(1)), "max": max(int(x.group(1)), 6)}
    else:
        x = re.match(r"^(\d+)\s*-\s*(\d+)$", sv)
        if x:
            surv = {"min": int(x.group(1)), "max": int(x.group(2))}
        elif sv.isdigit():
            surv = {"min": int(sv), "max": int(sv)}
    dm = m.group(3).strip().rstrip("+").strip()
    dur = None
    x = re.match(r"^(\d+)\s*-\s*(\d+)$", dm)
    if x:
        dur = (int(x.group(1)), int(x.group(2)))
    elif dm.isdigit():
        dur = (int(dm), int(dm))
    return label, surv, dur


NUM_RE = re.compile(r"^\s*(\d+)\s*[–—\-�.)]\s*\S")


def split_items(lines, mode, para_split):
    """Group the body lines (dicts) of the objectives / rules section into items; item = list of lines."""
    items, cur, prev = [], None, None
    for ln in lines:
        text = line_text(ln["parts"])
        if mode == "rules":
            new = starts_bullet(text)
        else:
            new = bool(NUM_RE.match(text)) or starts_bullet(text)
        if para_split and prev is not None and not new:
            same = prev["page"] == ln["page"] and prev["col"] == ln["col"]
            if not same or ln["y"] - prev["y"] > ln["size"] * 1.5:
                new = True
        if new or cur is None:
            cur = [ln]
            items.append(cur)
        else:
            cur.append(ln)
        prev = ln
    return items


def item_text(item):
    return join_lines([line_text(p["parts"]) for p in item])


def strip_bullet(s):
    return re.sub(r"^[\s" + BULLETS + r"�]+", "", s)


def rule_from(item):
    """Leading bold run (after the bullet) is the rule title; it may carry on in bold over the next line(s)."""
    title, body = "", []
    state = "bullet"
    for t, b in item[0]["parts"]:
        if state == "bullet":
            t2 = strip_bullet(t)
            if not t2.strip():
                continue
            t = t2
            state = "title" if b else "body"
        if state == "title":
            if b:
                title += t
                continue
            state = "body"
        body.append(t)
    li = 1
    if state == "title" and not body:
        while li < len(item) and all(b for _, b in item[li]["parts"]):
            title += " " + line_text(item[li]["parts"])
            li += 1
        if li < len(item) and item[li]["parts"][0][1]:
            for t, b in item[li]["parts"]:
                if b and not body:
                    title += " " + t
                else:
                    body.append(t)
            li += 1
    body_lines = ["".join(body)] if body else []
    for ln in item[li:]:
        body_lines.append(line_text(ln["parts"]))
    return join_lines([title]), join_lines(body_lines)


def objective_from(item):
    s = strip_bullet(item_text(item))
    return re.sub(r"^\d+\s*[–—\-�.)]\s*", "", s)


def parse_tiles_needed(s):
    """'1B, 2C, 5M (x2) & 4D' -> (['1B','2C','5M','4D'], {'5M': 2}); the codes are tile faces printed on the maps."""
    codes, counts = [], {}
    for code, n in re.findall(r"\b(\d{1,2}[A-Z])\b(?:\s*\(\s*x\s*(\d)\s*\))?", s):
        if code not in codes:
            codes.append(code)
        if n:
            counts[code] = int(n)
    return codes, counts


HEADINGS = {"OBJECTIVES": "obj", "OBJECTIVE": "obj", "SPECIAL RULES": "rules", "SPECIAL RULE": "rules"}


def extract(pdf, meta):
    doc = fitz.open(pdf)
    lines = collect_lines(doc)
    mode = "pre"
    intro, obj_lines, rule_lines, warnings = [], [], [], []
    header, author, subtitle = None, None, None
    tiles_raw, materials_text, tail = None, None, None  # tail = bold continuation target
    prev_intro = None
    for ln in lines:
        text = line_text(ln["parts"]).strip()
        fonts = " ".join(ln["fonts"])
        up = re.sub(r"\s+", " ", text.upper())
        if up in HEADINGS:
            mode = HEADINGS[up]
            tail = None
            continue
        h = parse_header(text)
        if h and header is None:
            header = h
            continue
        if re.search(r"ZOMBICIDE\s*-\s*MISSIONS", text, re.I) or (ln["y"] > 715 and len(text) < 30):
            continue
        mt = re.search(r"(?i)(tiles?\s+needed|need the following tiles[^:]*)\s*:\s*(.*)$", text)
        if mt:
            tiles_raw = mt.group(2)
            tail = "tiles"
            continue
        mm = re.match(r"(?i)^material needed\s*:?\s*(.*)$", text)
        if mm:
            materials_text = mm.group(1)
            tail = "mat"
            continue
        if tail and all(b for _, b in ln["parts"]) and ln["size"] < 11:
            if tail == "tiles":
                tiles_raw += " " + text
            else:
                materials_text += " " + text
            continue
        tail = None
        if re.match(r"(?i)^an? .*mission( by .*)?$", text) and "GorriSans" in fonts and len(text) < 70:
            author = re.sub(r"(?i)^an? mission by\s*", "", text).strip()
            continue
        if mode == "pre":
            if re.match(r"^\(.*\)$", text) and ln["size"] >= 10:
                subtitle = text.strip("() ")
                continue
            if "GorriSans" in fonts:
                if prev_intro is not None and ln["page"] == prev_intro["page"] and ln["col"] == prev_intro["col"] and ln["y"] - prev_intro["y"] <= ln["size"] * 1.5:
                    intro[-1].append(text)
                else:
                    intro.append([text])
                prev_intro = ln
            continue
        if all(any(k in f for k in LEGEND_FONTS) for f in ln["fonts"]) or ln["size"] > 12.5 or ln["size"] < 7:
            continue
        (obj_lines if mode == "obj" else rule_lines).append(ln)
    if mode == "pre":
        warnings.append("no OBJECTIVES heading found")
    # ---- objectives
    objectives, preamble, ordered = [], None, False
    has_num = any(NUM_RE.match(line_text(l["parts"])) for l in obj_lines)
    items = split_items(obj_lines, "obj", para_split=not has_num)
    if has_num:
        ordered = True
        first = next(i for i, it in enumerate(items) if NUM_RE.match(line_text(it[0]["parts"])))
        if first:
            preamble = " ".join(item_text(p) for p in items[:first])
        for it in items[first:]:
            if NUM_RE.match(line_text(it[0]["parts"])):
                objectives.append(objective_from(it))
            else:
                objectives[-1] += " " + item_text(it)
    else:
        for it in items:
            objectives.append(objective_from(it))
    blob = ((preamble or "") + " " + " ".join(objectives)).lower()
    if re.search(r"in this order|in the following order|in order|follow this plan|follow the plan", blob):
        ordered = True
    # ---- special rules
    rules, untitled = [], 0
    rb = any(starts_bullet(line_text(l["parts"])) for l in rule_lines)
    for it in split_items(rule_lines, "rules", para_split=not rb):
        t, d = rule_from(it)
        if not t and not d:
            continue
        if not t:
            untitled += 1  # the book prints these rules without a bold name: an empty title is fine in the app
        rules.append({"title": fix_fffd(t), "description": fix_fffd(d)})
    label, surv, dur = header or (None, None, None)
    if not surv and meta.get("survivors"):
        n = meta["survivors"]
        surv = {"min": n, "max": max(n, 6)} if n else None
    if not dur and meta.get("length_minutes"):
        dur = (meta["length_minutes"], meta["length_minutes"])
    tiles_codes, tiles_counts = parse_tiles_needed(fix_fffd(tiles_raw)) if tiles_raw else ([], {})
    rec = {
        "id": meta["id"],
        "source": "classic",
        "code": meta["code"],
        "title": meta["title"],
        "difficultyLabel": meta.get("difficulty_label") or (label or "Medium"),
        "survivors": surv,
        "durationMin": dur[0] if dur else None,
        "durationMax": dur[1] if dur else None,
        "materials": meta.get("required_boxes", []),
        "intro": fix_fffd("\n".join(join_lines(p) for p in intro)),
        "objectives": [fix_fffd(o) for o in objectives],
        "objectivesOrdered": ordered,
        "specialRules": rules,
        "tilesNeeded": tiles_codes,
        "tilesNeededRaw": (tiles_raw or "").strip(),
        "credits": [author or meta.get("designer") or ""] if (author or meta.get("designer")) else [],
        "isCampaign": bool(meta.get("is_campaign")),
        "box": meta.get("box"),
        "requiredBoxes": meta.get("required_boxes", []),
        "pdf": os.path.relpath(pdf, ROOT).replace("\\", "/"),
        "pages": len(doc),
        "warnings": warnings,
    }
    if tiles_counts:
        rec["tilesCounts"] = tiles_counts
    if untitled:
        rec["untitledRules"] = untitled
    if subtitle:
        rec["subtitle"] = subtitle
    if materials_text:
        rec["materialNeeded"] = fix_fffd(materials_text)
    if preamble:
        rec["objectivesPreamble"] = fix_fffd(preamble)
    if not rec["objectives"]:
        rec["warnings"].append("no objectives parsed")
    if not rec["intro"]:
        rec["warnings"].append("no intro parsed")
    if not tiles_raw:
        rec["warnings"].append("no 'Tiles needed' line")
    return rec


def main():
    only = set(a for a in sys.argv[1:] if not a.startswith("-"))
    manual = json.load(open(MANUAL, encoding="utf8")) if os.path.exists(MANUAL) else {}
    os.makedirs(RAW, exist_ok=True)
    n = bad = 0
    for mf in sorted(glob.glob(os.path.join(CLASSIC, "*", "*", "meta.json"))):
        meta = json.load(open(mf, encoding="utf8"))
        if only and meta["id"] not in only:
            continue
        pdf = os.path.join(os.path.dirname(mf), "mission.pdf")
        doc = fitz.open(pdf)
        has_text = sum(len(p.get_text().strip()) for p in doc) >= 200
        if has_text:
            rec = extract(pdf, meta)
        else:
            m = manual.get(meta["id"])
            if not m:
                print("NO TEXT and no manual transcription:", meta["id"])
                bad += 1
                continue
            rec = {
                "id": meta["id"], "source": "classic", "code": meta["code"], "title": meta["title"],
                "difficultyLabel": meta.get("difficulty_label") or "Medium",
                "survivors": m.get("survivors") or ({"min": meta["survivors"], "max": max(meta["survivors"], 6)} if meta.get("survivors") else None),
                "durationMin": m.get("durationMin") or meta.get("length_minutes"), "durationMax": m.get("durationMax") or meta.get("length_minutes"),
                "materials": meta.get("required_boxes", []), "intro": m.get("intro", ""), "objectives": m.get("objectives", []),
                "objectivesOrdered": bool(m.get("objectivesOrdered")), "specialRules": m.get("specialRules", []),
                "tilesNeeded": m.get("tilesNeeded", []),
                "credits": [meta.get("designer")] if meta.get("designer") else [],
                "isCampaign": bool(meta.get("is_campaign")), "box": meta.get("box"), "requiredBoxes": meta.get("required_boxes", []),
                "pdf": os.path.relpath(pdf, ROOT).replace("\\", "/"), "pages": len(doc),
                "imageOnly": True, "transcribed": "by hand from the page images (the PDF has no text layer)", "warnings": [],
            }
            if m.get("mapRect"):
                rec["mapRectManual"] = m["mapRect"]
            if m.get("objectivesPreamble"):
                rec["objectivesPreamble"] = m["objectivesPreamble"]
            if m.get("credits"):
                rec["credits"] = m["credits"]
        if has_text and meta["id"] in manual:  # hand corrections for PDFs whose layout the parser cannot read
            rec.update({k: v for k, v in manual[meta["id"]].items() if not k.startswith("_") and k != "mapRect"})
            rec["transcribed"] = "text patched by hand from the page images"
        if rec.get("tilesNeeded") and "tilesCounts" not in rec:
            pass
        out = os.path.join(RAW, meta["id"] + ".json")
        if os.path.exists(out):  # keep the map fields written by classic-map.py
            old = json.load(open(out, encoding="utf8"))
            for k in ("tiles", "mapFile", "mapGrid", "mapRect", "mapPage", "mapDetection", "extraBoards"):
                if k in old:
                    rec[k] = old[k]
        json.dump(rec, open(out, "w", encoding="utf8"), indent=2, ensure_ascii=False)
        open(out, "a").write("\n")
        n += 1
        if rec["warnings"]:
            print(rec["id"], rec["warnings"])
    print("wrote", n, "records;", bad, "without text")


if __name__ == "__main__":
    main()
