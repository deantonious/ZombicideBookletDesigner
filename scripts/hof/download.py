"""Download every mission sheet listed on Udo's Zombicide Mission Generator Hall of Fame.
Usage: python -I scripts/hof/download.py  -> references/missions/udo/hof-<sheet>/sheet.jpg (git-ignored, see references/README.md)
Run scripts/references/build-references.py afterwards to refresh references/index.json."""
import os, re, sys, urllib.request, concurrent.futures as cf
BASE = "https://udos3dworld.com/ZombicideMissionGenerator/HallOfFame/"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "references", "missions", "udo")
os.makedirs(OUT, exist_ok=True)
html = urllib.request.urlopen(BASE, timeout=60).read().decode("utf-8", "replace")
names = sorted(set(re.findall(r'ZombicideMapRequest_[A-Za-z0-9_]+\.jpg', html)))
print(len(names), "sheets listed")
def get(n):
    d = os.path.join(OUT, "hof-" + n[:-4]); os.makedirs(d, exist_ok=True)
    p = os.path.join(d, "sheet.jpg")
    if os.path.exists(p) and os.path.getsize(p) > 0: return 0
    data = urllib.request.urlopen(BASE + n, timeout=120).read()
    open(p, "wb").write(data); return 1
with cf.ThreadPoolExecutor(6) as ex:
    print(sum(ex.map(get, names)), "downloaded")
