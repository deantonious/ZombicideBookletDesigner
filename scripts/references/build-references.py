#!/usr/bin/env python3
"""Gather every source mission used as reference into references/missions/ (git-ignored) and write
references/index.json (committed).

Usage:
  python -I scripts/references/build-references.py \
      --classic ../community_campaigns/zombicide \
      --compilation "D:/MEGAsync/Personal/Juegos/Zombicide Compilation" \
      --hof scripts/hof/images [--out references] [--download-pdfs]

Any input may be omitted; only the given sources are (re)built, the index is rebuilt from what is on disk.
Source files are only COPIED, never moved or deleted; unchanged files (same size + sha1) are skipped.
All inputs are untrusted data (PDFs/images are copied byte-for-byte, never opened or executed).
See references/README.md.
"""
import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
RAW_DIR = os.path.join(ROOT, "scripts", "missions", "raw")
ADAPTED_DIR = os.path.join(ROOT, "scripts", "missions", "adapted")
UA = "ZombicideCampaignBuilder-references/1.0 (personal reference mirror; scripts/references/build-references.py)"
HOF_BASE = "https://udos3dworld.com/ZombicideMissionGenerator/HallOfFame/"
# Files whose number in the filename is not their id. Mission-WM6-All-Systems-Online-2.pdf is a re-upload of WM4
# (extract.py derives the id from the text and calls it wm-04-dup); it must not collide with the real WM6.
ID_ALIASES = {"mission-wm6-all-systems-online-2.pdf": "wm-04-dup"}
SOURCE_ORDER = ["classic", "wm", "kvm", "kvmgn", "dd", "fanmade", "udo"]

stats = {}


def count(source, what, n=1):
    stats.setdefault(source, {}).setdefault(what, 0)
    stats[source][what] += n


def sha1(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def copy_if_changed(src, dst, source):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.exists(dst) and os.path.getsize(dst) == os.path.getsize(src) and sha1(dst) == sha1(src):
        count(source, "files unchanged")
        return False
    shutil.copyfile(src, dst)
    count(source, "files copied")
    return True


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if os.path.exists(path):
        with open(path, encoding="utf8") as f:
            if f.read() == text:
                return
    with open(path, "w", encoding="utf8", newline="\n") as f:
        f.write(text)


def fix_mojibake(s):
    s = re.sub(r"(?<=\w)\ufffd(?=\w)", "'", s)
    return s.replace("\ufffd", "'")


def norm_ws(s):
    return re.sub(r"\s+", " ", s).strip()


def rel(path, base):
    return os.path.relpath(path, base).replace(os.sep, "/")


# --------------------------------------------------------------------------- library ids

def load_raw():
    """(basename(lower) of the source pdf -> [raw ids], raw id -> title) from scripts/missions/raw/*.json."""
    by_pdf, titles = {}, {}
    for p in sorted(glob.glob(os.path.join(RAW_DIR, "*.json"))):
        try:
            with open(p, encoding="utf8") as f:
                d = json.load(f)
        except Exception:
            continue
        rid = os.path.splitext(os.path.basename(p))[0]
        titles[rid] = d.get("title")
        pdf = d.get("pdf")
        if pdf:
            by_pdf.setdefault(os.path.basename(pdf.replace("\\", "/")).lower(), []).append(rid)
    return by_pdf, titles


# --------------------------------------------------------------------------- classic

def build_classic(src_dir, out_dir, download):
    with open(os.path.join(src_dir, "missions.json"), encoding="utf8") as f:
        data = json.load(f)
    site = data.get("source", {}).get("site", "boardgamecompendium.com")
    entries = []
    for m in data["missions"]:
        imgs = m.get("local_images") or []
        slug_src = imgs[0] if imgs else (m.get("local_pdf") or "pdf/00-uncategorized/x")
        box_slug = re.sub(r"^\d+-", "", slug_src.replace("\\", "/").split("/")[1])
        mid = "classic-" + m["id"]
        mdir = os.path.join(out_dir, "classic", box_slug, mid)
        for i, im in enumerate(imgs, 1):
            src = os.path.join(src_dir, im)
            if not os.path.isfile(src):
                count("classic", "missing source images")
                continue
            ext = os.path.splitext(im)[1].lower() or ".webp"
            copy_if_changed(src, os.path.join(mdir, "page-%d%s" % (i, ext)), "classic")
        t = fix_mojibake(norm_ws(m.get("title", "")))
        mm = re.match(r"^([A-Za-z0-9]+)\s*[-\u2013:]\s*(.*)$", t)
        code, title = (mm.group(1), mm.group(2).strip()) if mm else (m["id"].upper(), t)
        boxes = [norm_ws(b) for b in ",".join(m.get("required_boxes") or []).split(",") if norm_ws(b)]
        meta = dict(m)
        # The site's own flags are not authoritative: every classic mission is a community (fan) mission.
        meta["site"] = {k: meta.pop(k) for k in ("is_official", "is_fanmade") if k in meta}
        meta["fanMade"] = True
        meta["required_boxes"] = boxes
        meta.update({"id": mid, "source": "classic", "code": code, "title": title,
                     "box": box_slug, "mission_id": m["id"],
                     "origin": {"site": site, "url": m.get("pdf_url"), "file": imgs[0] if imgs else None}})
        write_json(os.path.join(mdir, "meta.json"), meta)
        entries.append({"dir": mdir, "id": mid, "pdf_url": m.get("pdf_url")})
        count("classic", "missions")
    if download:
        download_pdfs(entries)


def download_pdfs(entries):
    failures = []
    for e in entries:
        url = e.get("pdf_url")
        dst = os.path.join(e["dir"], "mission.pdf")
        if os.path.exists(dst):
            with open(dst, "rb") as f:
                if f.read(4) == b"%PDF":
                    count("classic", "pdfs present")
                    continue
            os.remove(dst)
        if not url:
            failures.append((e["id"], "no pdf_url"))
            continue
        ok, err = False, None
        for attempt in range(2):
            try:
                q = urllib.parse.quote(url, safe=":/%?&=#+~@!$'()*,;")
                req = urllib.request.Request(q, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=60) as r:
                    body = r.read()
                if not body.startswith(b"%PDF"):
                    raise ValueError("not a PDF (starts with %r)" % body[:12])
                tmp = dst + ".part"
                with open(tmp, "wb") as f:
                    f.write(body)
                os.replace(tmp, dst)
                ok = True
                break
            except Exception as ex:  # noqa: BLE001
                err = repr(ex)
                if os.path.exists(dst + ".part"):
                    os.remove(dst + ".part")
                time.sleep(2)
        time.sleep(1.0)
        if ok:
            count("classic", "pdfs downloaded")
            print("  downloaded %s" % e["id"], flush=True)
        else:
            count("classic", "pdf failures")
            failures.append((e["id"], err))
            print("  FAILED %s: %s" % (e["id"], err), flush=True)
    if failures:
        print("PDF download failures (%d):" % len(failures))
        for i, err in failures:
            print("  %s: %s" % (i, err))


# --------------------------------------------------------------------------- compilation

def compilation_items(comp_dir):
    """(path, source, filename-rule id, fallback title) for each mission pdf of the compilation."""
    items = []
    for p in sorted(glob.glob(os.path.join(comp_dir, "WM", "*.pdf"))):
        b = os.path.basename(p)
        m = re.match(r"^(?:Mission[-_])?WM\s*[_-]?(\d+)", b, re.I)
        if m:
            stem = re.sub(r"^(?:Mission[-_])?WM\d+[-_]*", "", os.path.splitext(b)[0], flags=re.I)
            items.append((p, "wm", "wm-%02d" % int(m.group(1)), stem.replace("-", " ").replace("_", " ").strip()))
    for p in sorted(glob.glob(os.path.join(comp_dir, "*.pdf"))):
        b = os.path.basename(p)
        stem = os.path.splitext(b)[0]
        m = re.match(r"^KvmGN#(\d+)\s*[-_]*\s*(.*)$", b, re.I)
        if m:
            items.append((p, "kvmgn", "kvmgn-%02d" % int(m.group(1)), norm_ws(os.path.splitext(m.group(2))[0])))
            continue
        m = re.match(r"^Kvm(\d+)\s*[-_]*\s*(.*)$", b, re.I)
        if m:
            items.append((p, "kvm", "kvm-%02d" % int(m.group(1)), norm_ws(os.path.splitext(m.group(2))[0])))
            continue
        m = re.match(r"^DD(\d+)[_ -]*(.*)$", b, re.I)
        if m:
            items.append((p, "dd", "dd-%02d" % int(m.group(1)),
                          norm_ws(os.path.splitext(m.group(2))[0].replace("_", " ").lstrip("- "))))
            continue
        if re.match(r"^FanMadeMissions", b, re.I):
            v = re.search(r"(\d+\.\d+)", stem)
            items.append((p, "fanmade", "compilation-%s" % (v.group(1) if v else "unversioned"),
                          "Fan Made Missions" + (" " + v.group(1) if v else "")))
    return items


def build_compilation(comp_dir, out_dir):
    by_pdf, raw_titles = load_raw()
    for path, source, rule_id, fb_title in compilation_items(comp_dir):
        rids = by_pdf.get(os.path.basename(path).lower(), [])
        mid = ID_ALIASES.get(os.path.basename(path).lower(), rule_id)
        lib_ids = None
        if source in ("wm", "kvm", "dd") and mid == rule_id:
            own = [r for r in rids if r.startswith(source + "-")]
            if len(own) == 1:
                mid = own[0]  # same id extract.py produced, incl. the "-dup" of a re-uploaded WM4
                if not mid.endswith("-dup"):
                    lib_ids = [mid]
            elif os.path.exists(os.path.join(RAW_DIR, rule_id + ".json")):
                lib_ids = [rule_id]
        elif source == "kvmgn":
            lib_ids = [r for r in rids if r.startswith("kvmgn-")] or None
        title = (raw_titles.get(mid) if source in ("wm", "kvm", "dd") else None) or fb_title
        mdir = os.path.join(out_dir, source, mid)
        copy_if_changed(path, os.path.join(mdir, "mission.pdf"), source)
        code = mid
        if source != "fanmade":
            code = source.upper() + str(int(mid.split("-")[1])) if re.match(r"^\w+-\d+$", mid) else mid
        meta = {"id": mid, "source": source, "code": code, "title": title,
                "origin": {"site": "Zombicide Compilation (personal collection)", "url": None,
                           "file": os.path.basename(path)}}
        if lib_ids:
            meta["libraryIds"] = lib_ids
        write_json(os.path.join(mdir, "meta.json"), meta)
        count(source, "missions")


# --------------------------------------------------------------------------- udo

def build_udo(hof_dir, out_dir):
    adapted = {}
    for p in sorted(glob.glob(os.path.join(ADAPTED_DIR, "udo-*.json"))):
        try:
            with open(p, encoding="utf8") as f:
                d = json.load(f)
            url = (d.get("reference") or {}).get("url", "")
            adapted[os.path.basename(url)] = d.get("id") or os.path.splitext(os.path.basename(p))[0]
        except Exception:
            pass
    titles_dir = os.path.join(os.path.dirname(hof_dir), "extracted")
    for p in sorted(glob.glob(os.path.join(hof_dir, "*.jpg"))):
        name = os.path.basename(p)
        stem = os.path.splitext(name)[0]
        mid = "hof-" + stem
        mdir = os.path.join(out_dir, "udo", mid)
        copy_if_changed(p, os.path.join(mdir, "sheet.jpg"), "udo")
        title = stem
        ex = os.path.join(titles_dir, stem + ".json")
        if os.path.exists(ex):
            try:
                with open(ex, encoding="utf8") as f:
                    title = json.load(f).get("title") or stem
            except Exception:
                pass
        meta = {"id": mid, "source": "udo", "code": stem.replace("ZombicideMapRequest_", ""), "title": title,
                "origin": {"site": "udos3dworld.com", "url": HOF_BASE + name, "file": name}}
        if name in adapted:
            meta["libraryId"] = adapted[name]
        write_json(os.path.join(mdir, "meta.json"), meta)
        count("udo", "missions")


# --------------------------------------------------------------------------- index

def build_index(out_dir):
    """Rebuild index.json from the meta.json files on disk (so a partial run keeps the other sources)."""
    entries = []
    for meta_path in glob.glob(os.path.join(out_dir, "missions", "**", "meta.json"), recursive=True):
        mdir = os.path.dirname(meta_path)
        with open(meta_path, encoding="utf8") as f:
            m = json.load(f)
        names = [n for n in os.listdir(mdir) if not n.endswith(".part")]
        names.sort(key=lambda n: (n == "meta.json", n.startswith("mission.pdf"), len(n), n))
        e = {"id": m["id"], "source": m["source"], "code": m["code"], "title": m["title"]}
        if m.get("box"):
            e["box"] = m["box"]
        if m.get("fanMade"):
            e["fanMade"] = True
        e["origin"] = m.get("origin")
        e["files"] = [rel(os.path.join(mdir, n), out_dir) for n in names]
        if m.get("libraryId"):
            e["libraryId"] = m["libraryId"]
        elif m.get("libraryIds"):
            if len(m["libraryIds"]) == 1:
                e["libraryId"] = m["libraryIds"][0]
            else:
                e["libraryIds"] = m["libraryIds"]
        entries.append(e)
    entries.sort(key=lambda e: (SOURCE_ORDER.index(e["source"]) if e["source"] in SOURCE_ORDER else 99, e["id"]))
    write_json(os.path.join(out_dir, "index.json"), entries)
    return entries


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--classic")
    ap.add_argument("--compilation")
    ap.add_argument("--hof")
    ap.add_argument("--out", default=os.path.join(ROOT, "references"))
    ap.add_argument("--download-pdfs", action="store_true")
    a = ap.parse_args()
    if a.download_pdfs and not a.classic:
        print("--download-pdfs needs --classic", file=sys.stderr)
        return 2
    out = os.path.abspath(a.out)
    missions = os.path.join(out, "missions")
    if a.classic:
        print("classic ...", flush=True)
        build_classic(os.path.abspath(a.classic), missions, a.download_pdfs)
    if a.compilation:
        print("compilation ...", flush=True)
        build_compilation(os.path.abspath(a.compilation), missions)
    if a.hof:
        print("udo ...", flush=True)
        build_udo(os.path.abspath(a.hof), missions)
    entries = build_index(out)
    print("\nindex.json: %d entries" % len(entries))
    per = {}
    for e in entries:
        per[e["source"]] = per.get(e["source"], 0) + 1
    for s in SOURCE_ORDER:
        if s in per:
            print("  %-8s %4d   %s" % (s, per[s], ", ".join("%s=%d" % kv for kv in sorted(stats.get(s, {}).items()))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
