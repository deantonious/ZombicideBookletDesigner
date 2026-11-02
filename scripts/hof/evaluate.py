"""Quality evaluation of the extracted Hall of Fame missions.
Dedupes by title+objectives, adds heuristic checks, then asks the local LLM (text only) for a rubric
score. Output: scripts/hof/extracted/_eval.json (git-ignored). Resumable.
Usage: python -I scripts/hof/evaluate.py [--workers 4]"""
import argparse, json, os, re, time, urllib.request, concurrent.futures as cf
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, "extracted")
OUT = os.path.join(D, "_eval.json")
URL = os.environ.get("DINOTRON_URL", "http://192.168.20.10/v1/chat/completions")
SUPPORTED = {"Second Edition", "Fort Hendrix", "Washington ZC", "Rio Z Janeiro", "Pariz"}
RUBRIC = """You are reviewing a fan-made Zombicide mission (text only). Score it and reply ONLY with JSON:
{"clarity":1-5,"coherence":1-5,"originality":1-5,"playability":1-5,"fun":1-5,
 "issues":[short strings],"themes":[1-4 short tags like rescue, supply-run, escape, barricade, hunt, stealth, exploration, survival],
 "summary":"one sentence"}
clarity = unambiguous wording; coherence = objectives and rules reference consistent tokens/steps and the mission can actually be won;
originality = beyond generic 'collect objectives then exit'; playability = setup and win condition are complete; fun = varied tension.
Mission:
"""
def games_of(m):
    g = set()
    for r in m.get("specialRules") or []:
        if r.startswith(("Needed Tiles", "Required Games")):
            body = r.split(":", 1)[1]
            g |= {x.strip() for x in re.findall(r"([A-Z][A-Za-z' ]+?)\s*\(", body)} or {x.strip(" .") for x in re.split(r",| and ", body)}
    return sorted(x for x in g if x)
def tiles_of(m):
    for r in m.get("specialRules") or []:
        if r.startswith("Needed Tiles"):
            return re.findall(r"\b(?:2e-)?\d{1,2}[RV]\b", r)
    return []
def heur(m):
    issues = []
    if not m.get("title"): issues.append("no title")
    if not m.get("objectives"): issues.append("no objectives")
    txt = " ".join((m.get("objectives") or []) + (m.get("specialRules") or []))
    if re.search(r"\bpimmobile|incuding\b", txt): issues.append("typos")
    if "patreon.com" in txt: issues.append("needs external custom rules")
    if len(m.get("objectives") or []) == 1 and re.match(r"(Collect all|Find the)", (m.get("objectives") or [""])[0]): issues.append("thin objective")
    return issues
def call(text):
    body = {"model": "qwen3.8-27b", "temperature": 0.2, "max_tokens": 3000, "chat_template_kwargs": {"reasoning_effort": "low"},
            "messages": [{"role": "user", "content": RUBRIC + text}]}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "Authorization": "Bearer " + os.environ["DINOTRON_TOKEN"]})
    t = json.load(urllib.request.urlopen(req, timeout=600))["choices"][0]["message"]["content"].strip()
    return json.loads(t[t.find("{"): t.rfind("}") + 1])
if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--workers", type=int, default=4); a = ap.parse_args()
    ms = [json.load(open(os.path.join(D, f), encoding="utf-8")) for f in sorted(os.listdir(D)) if f.endswith(".json") and not f.startswith("_")]
    groups = {}
    for m in ms:
        if m.get("kind") != "mission" or not m.get("objectives"): continue
        groups.setdefault((m.get("title", "").strip().lower(), tuple(m["objectives"])), []).append(m)
    ev = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    todo = []
    for ms_ in groups.values():
        m = max(ms_, key=lambda x: len(json.dumps(x)))  # richest copy
        key = m["image"]
        rec = ev.get(key) or {"image": key, "copies": [x["image"] for x in ms_], "title": m.get("title", ""), "games": games_of(m),
               "tiles": tiles_of(m), "heuristicIssues": heur(m)}
        rec["supported"] = bool(rec["games"]) and set(rec["games"]) <= SUPPORTED
        ev[key] = rec
        if "llm" not in rec: todo.append((key, m))
    def work(item):
        key, m = item
        text = json.dumps({k: m.get(k) for k in ("title", "objectives", "specialRules", "houseRules", "mapNotes")}, ensure_ascii=False)
        for i in range(3):
            try: return key, call(text)
            except Exception as ex: err = repr(ex); time.sleep(5)
        return key, {"error": err}
    t0 = time.time()
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for i, (key, r) in enumerate(ex.map(work, todo), 1):
            ev[key]["llm"] = r
            if i % 10 == 0 or i == len(todo):
                json.dump(ev, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1); print(i, len(todo), round(time.time() - t0), "s", flush=True)
    for r in ev.values():
        l = r.get("llm") or {}
        s = sum(l.get(k, 0) for k in ("clarity", "coherence", "originality", "playability", "fun")) if "error" not in l else 0
        r["score"] = round(s - 1.5 * len(r["heuristicIssues"]) + 0.5 * min(len(r["copies"]) - 1, 4), 2)
    json.dump(ev, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("done", len(ev), "missions evaluated")
