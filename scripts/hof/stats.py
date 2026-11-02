import json, os, re, collections as C
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "extracted")
ms = [json.load(open(os.path.join(D, f), encoding="utf-8")) for f in sorted(os.listdir(D)) if f.endswith(".json")]
print("total", len(ms), C.Counter(m.get("kind") for m in ms))
print("with title", sum(1 for m in ms if m.get("title")))
sig = C.Counter((m.get("title","").lower(), tuple(m.get("objectives") or [])) for m in ms)
print("distinct title+objectives", len(sig))
obj = C.Counter(o for m in ms for o in (m.get("objectives") or []))
rul = C.Counter(r for m in ms for r in (m.get("specialRules") or []) if not re.match(r"(Needed Tiles|Required Games|You need a table)", r))
hr = C.Counter(r for m in ms for r in (m.get("houseRules") or []))
print("distinct objectives", len(obj), "rules", len(rul), "house", len(hr))
print("\nTOP OBJECTIVES"); [print(n, o[:160]) for o, n in obj.most_common(30)]
print("\nTOP RULES"); [print(n, o[:160]) for o, n in rul.most_common(40)]
print("\nTOP HOUSE"); [print(n, o[:120]) for o, n in hr.most_common(15)]
games = C.Counter()
for m in ms:
    for r in m.get("specialRules") or []:
        if r.startswith(("Needed Tiles", "Required Games")):
            for g in re.findall(r"([A-Z][A-Za-z' ]+?)\s*\(", r.split(":",1)[1]) or [x.strip() for x in r.split(":",1)[1].split(" and ")]:
                games[g.strip()] += 1
print("\nGAMES", games.most_common(30))
