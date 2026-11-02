"""Download every mission sheet listed on Udo's Zombicide Mission Generator Hall of Fame.
Usage: python -I scripts/hof/download.py  -> scripts/hof/images/*.jpg (git-ignored)"""
import os, re, sys, urllib.request, concurrent.futures as cf
BASE = "https://udos3dworld.com/ZombicideMissionGenerator/HallOfFame/"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")
os.makedirs(OUT, exist_ok=True)
html = urllib.request.urlopen(BASE, timeout=60).read().decode("utf-8", "replace")
names = sorted(set(re.findall(r'ZombicideMapRequest_[A-Za-z0-9_]+\.jpg', html)))
print(len(names), "sheets listed")
def get(n):
    p = os.path.join(OUT, n)
    if os.path.exists(p) and os.path.getsize(p) > 0: return 0
    data = urllib.request.urlopen(BASE + n, timeout=120).read()
    open(p, "wb").write(data); return 1
with cf.ThreadPoolExecutor(6) as ex:
    print(sum(ex.map(get, names)), "downloaded")
