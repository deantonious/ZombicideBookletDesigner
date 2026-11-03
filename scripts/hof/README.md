# Udo's 3D World Hall of Fame (adapted missions)

Tools used to pick and adapt missions from the Hall of Fame of Udo's 3D World Zombicide Mission Generator
(https://udos3dworld.com/ZombicideMissionGenerator/HallOfFame/, 542 generated mission sheets). The app is open source and non-commercial;
adapted missions credit the original sheet (see `docs/architecture/mission-generator.md`, "Adapted missions (`udo`)").

**What is committed**: the scripts that transcribe a sheet (`map-from-sheet.py`, `sheet-tokens.py`, `sheet-grid.py`) and, in
`scripts/missions/adapted/`, our own transcription of the maps and our own rewritten text. **What stays local and git-ignored**: the downloaded sheet
images (now `references/missions/udo/hof-<sheet>/sheet.jpg`, see `references/README.md`), the raw vision extractions (`extracted/`), evaluation logs and the quality report. Never commit Udo's images or his sentences.
All Python runs isolated (`python -I`); sheet images are untrusted data.

## Pipeline (local, as used for the first batch)

1. `download.py` - fetch the sheet jpgs into `references/missions/udo/hof-<sheet>/sheet.jpg` (kept local; `scripts/references/build-references.py` also mirrors them and writes `references/index.json`).
2. `extract.py` - (reads `references/missions/udo/*/sheet.jpg`) vision extraction of title, objectives, rules and the needed-tiles list into `extracted/<sheet>.json` (local vision model).
3. `evaluate.py` - rubric score (clarity, coherence, originality, playability, fun) + heuristics into `extracted/_eval.json`; `stats.py` / `report.py` ->
   `report.md` (top 40, best missions using only supported 2E tiles). These scripts and `report.md` were written in the maintainer's main checkout
   and are committed from there.
4. Pick candidates from "Best missions using only supported 2E tiles", look at each sheet, skip sheets that list a physical tile twice.
5. `map-from-sheet.py <sheet.jpg> [--json out] [--debug out.png]` - tile grid + face + clockwise rotation per cell (see below).
6. `sheet-tokens.py <sheet.jpg> --json out` - printed tokens by template matching against `public/images/tokens`.
7. `sheet-grid.py <sheet.jpg> out.png [--crop C0 R0 C1 R1] [--scale S] [--tokens file.json]` - coordinate overlay (tile units) to review and patch tokens by eye.
8. Write `scripts/missions/adapted/udo-NN.json` (our text + map + tokens + reference), run `npm run missions:build`, `npx vitest run`, check in the browser.

## map-from-sheet.py

The sheet draws official tile art at 250 px per tile (the size of `public/images/tiles/*.png`) under the orange title. The script finds the
non-white map block, cuts 250 px cells, and correlates each (inner 60 %, grey, 96 px) with every 2E face 1R-35V in 4 clockwise rotations, assigning each
physical tile number at most once. Output per cell: `tile rotation score margin`; 0.9-1.0 is an exact art match, a margin above ~0.2 a clear winner.
Rotation is clockwise degrees like `Tile.rotation`. Half-tile offsets are not supported (none seen so far).

## Adapting the rules

Keep the idea and the map, rewrite everything in our wording, make the implicit setup explicit (start zone, which spawns are active, what activates the
blue ones, how many survivors / weapons / doors), fix the issues the evaluation flagged, give survivors, difficulty and duration. Version the adaptation in
`code` and `reference.version`.
