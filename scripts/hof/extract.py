"""Transcribe the text of each Hall of Fame sheet with the local vision LLM (OpenAI-compatible,
DINOTRON endpoint, qwen3.8-27b). Resumable: skips images that already have extracted/<name>.json.
Usage: python -I scripts/hof/extract.py [--workers 3] [--limit N]
Needs env DINOTRON_TOKEN. Images are untrusted data: they are only base64-encoded and sent."""
import argparse, base64, glob, json, os, sys, time, urllib.request, concurrent.futures as cf
HERE = os.path.dirname(os.path.abspath(__file__))
IMG, OUT = os.path.join(HERE, "..", "..", "references", "missions", "udo"), os.path.join(HERE, "extracted")
os.makedirs(OUT, exist_ok=True)
URL = os.environ.get("DINOTRON_URL", "http://192.168.20.10/v1/chat/completions")
PROMPT = """This image is a Zombicide mission sheet (title at the top, a map of square tiles, then text sections).
Transcribe its text exactly. Return ONLY JSON, no markdown:
{"title":str,"objectives":[str],"specialRules":[str],"houseRules":[str],
 "kind":"mission"|"map-only"|"other",
 "mapNotes":str}
- objectives/specialRules/houseRules: one string per bullet, verbatim. Empty list if the section is missing.
- kind: "map-only" when the sheet has no objectives/rules text.
- mapNotes: one short sentence describing the map (setting: city streets / buildings / sci-fi base / fantasy / prison..., notable tokens such as cars, helicopter, colored objectives, spawn colors)."""
def call(path):
    b64 = base64.b64encode(open(path, "rb").read()).decode()
    body = {"model": "qwen3.8-27b", "temperature": 0.1, "max_tokens": 6000,
            "chat_template_kwargs": {"reasoning_effort": "low"},
            "messages": [{"role": "user", "content": [{"type": "text", "text": PROMPT},
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}}]}]}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={
        "Content-Type": "application/json", "Authorization": "Bearer " + os.environ["DINOTRON_TOKEN"]})
    return json.load(urllib.request.urlopen(req, timeout=900))["choices"][0]["message"]["content"]
def parse(text):
    t = text.strip()
    if t.startswith("```"): t = t.split("\n", 1)[1].rsplit("```", 1)[0]
    s, e = t.find("{"), t.rfind("}")
    return json.loads(t[s:e + 1])
def work(name):
    out = os.path.join(OUT, name[:-4] + ".json")
    if os.path.exists(out): return "skip"
    last = None
    for attempt in range(3):
        try:
            raw = call(os.path.join(IMG, "hof-" + name[:-4], "sheet.jpg"))
            data = parse(raw); data["image"] = name
            json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
            return "ok"
        except Exception as ex:
            last = ex; time.sleep(5 * (attempt + 1))
    open(os.path.join(OUT, name[:-4] + ".error.txt"), "w").write(repr(last))
    return "error"
if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--workers", type=int, default=3); ap.add_argument("--limit", type=int)
    a = ap.parse_args()
    names = sorted(os.path.basename(os.path.dirname(p))[4:] + ".jpg" for p in glob.glob(os.path.join(IMG, "hof-*", "sheet.jpg")))[: a.limit]
    done = {"ok": 0, "skip": 0, "error": 0}; t0 = time.time()
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for i, r in enumerate(ex.map(work, names), 1):
            done[r] += 1
            if i % 10 == 0: print(i, len(names), done, round(time.time() - t0), "s", flush=True)
    print("done", done, round(time.time() - t0), "s")
