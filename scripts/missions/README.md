# Mission import pipeline (offline)

Extracts Zombicide mission data from text-layer PDFs into `raw/<id>.json`, then detects each
tile's rotation by comparing the printed map with the tile art in `public/images/tiles/`.
Nothing here touches `src/`. PDFs are untrusted data: always run Python isolated (`-I`) and pass
PDF paths as arguments.

Requires Python 3 with `PyMuPDF` (`fitz`), `numpy`, `Pillow`, `opencv-python`.

## Re-running

```bash
R=references/missions   # source PDFs mirrored by scripts/references/build-references.py (see references/README.md)

# 1. text + tile layout + map/page renders  (~2 min; add --no-render to skip PNGs)
python -I scripts/missions/extract.py $R/wm/*/mission.pdf $R/kvm/*/mission.pdf $R/dd/dd-04/mission.pdf

# 2. rotation / face detection, written back into raw/*.json  (add --debug for work/<id>/rotation-debug.png)
python -I scripts/missions/detect-rotation.py --debug [id ...]

# 3. human-readable summary
python -I scripts/missions/report.py        # -> scripts/missions/report.md
```

`extract.py` overwrites `raw/<id>.json` (so rotations must be re-detected afterwards - step 2).
`detect-rotation.py` is idempotent. Both only touch ids starting `wm-`, `kvm-`, `dd-`; other
files in `raw/` / `work/` (hand-transcribed missions etc.) are left alone.
`KvmGN*` and `DD1-3` are image-only and are not handled here.

## Outputs

* `raw/<id>.json` - schema: `id, source, code, title, difficultyLabel, survivors{min,max}|null,
  survivorNames, durationMin/Max, materials, intro, objectives, objectivesOrdered, specialRules
  [{title,description}], tiles[{tileName,gridX,gridY}], pdf, warnings`, plus extras:
  `tilesNeeded` (raw "Tiles needed" list), `credits`, `subtitle`, `startingHour`,
  `objectivesPreamble`/`objectivesNotes` (intro sentence / "Then" separators), `mapPage`,
  `mapRect` (PDF points), `mapFile`, `mapGrid`, `mapCandidates`, `extraBoards` (multi-board
  missions: `[{tiles, mapFile, ...}]`), `duplicateOf`, `imageOnly`.
  After step 2 every tile also has `rotation` (0/90/180/270 **clockwise**, same as Fabric `angle` /
  `Tile.rotation` in the app), `confidence` (0-1 margin to the runner-up), `score` (raw match,
  -1..1), `faceMismatch` (map matches the opposite R/V face better), `unknownTile`.
  `rotationDetection` holds the mean match score and orientation; if the book's tile diagram was
  rotated/flipped versus the map, gridX/gridY are rewritten to the map's orientation and the
  original is kept in `diagramTiles`.
* `work/<id>/map.png` (200 dpi crop of the main map), `page-N.png` (110 dpi), `rotation-debug.png`.
  `work/` is git-ignored (large).
* `report.md` - per-mission header fields, tile counts, low-confidence tiles, face mismatches,
  warnings and missing fields.

## How it works / known quirks

* Text uses `get_text(flags=0)` (no media-box clip): several Kvm PDFs repeat each text run once
  per background strip and clip it, which truncates the default extraction. Duplicates are
  de-duplicated afterwards. Two-column pages are re-ordered by column; legends (inside the white
  legend box or next to small icons), tile labels, URLs and the rotated sidebar are dropped.
* Rule titles come from the leading bold run of a bullet; without bold the first sentence is used
  (warned). Mojibake (U+FFFD) is repaired heuristically (apostrophes, quotes, bullets).
* Tile positions come from the little "required tiles" diagram: label words are clustered, the
  cell pitch is measured and positions are snapped to multiples of 0.5. A gap > 1.3 cells splits
  the diagram into separate boards (WM28/30/47).
* The map is chosen by aspect ratio against the diagram (also accepting a 90 degree rotated
  diagram, e.g. WM46), from images, merged image strips/tiles, and black map frames; detect-rotation
  re-checks the candidates by matching tile art and may switch to a better one.
* Unknown tile names (Kvm09 `F1..`, DD4 `1M-4M`) are kept raw and have no rotation.

## Library build (`build-library.mjs`)

```bash
npm run missions:build     # raw/*.json + overrides.json -> src/data/missionLibrary.generated.ts + review.md
```

Pure Node. Sources: `wm-*` (minus the `duplicateOf` record; `wm-09` is image-only and transcribed in
`overrides.json` under `raw`), `kvm-*` (tiles cross-checked against `fanmade-01..19`: agreement on
name+cell+rotation lifts confidence to >= 0.9, a disagreement keeps the higher-confidence read and is
listed in `review.md`), `kvmgn-2a..2c/3a..3f` and `dd-01..03` (rebuilt from `fanmade-20..31`), `dd-04`
(text from `dd-04.json`, tiles from `fanmade-32`). `fanmade-*` records are never emitted themselves.

* `mapReady` = tiles present, all in `TILE_NAMES`, all confidence >= 0.5, no R/V face mismatch, no
  repeated physical tile number per board (or across boards), no shared cell, tile list equal to the
  PDF's "Tiles needed". Tiles outside the catalog (Into the Shadows `F*`, Mall `1M-4M`, `36-39`) are
  dropped from `tiles` and the mission is `mapReady: false`; no extra material ids are invented for
  them, so the mission stays selectable as text-only.
* `materials` = expansions of the known tiles (`tileExpansion`) plus any expansion named in the PDF's
  "Material needed" line (2E/Fort Hendrix/Washington/Rio/Pariz); `['base']` when nothing is known.
* Extra boards are placed to the right of the main board with a one-cell gap.
* `overrides.json` (keyed by id): any `LibraryMission` field (replaces; `null` deletes), `addTags` /
  `removeTags`, `raw` (merged into the raw record before mapping), `textFixes` (`[from, to]` string
  replacements on every text field), `why` (reason, shown in `review.md`).
* `shortened.json` (keyed by id: `intro`, `objectives`, `specialRules`): hand-condensed texts so a mission fits one booklet page; applied after the clean-up and
  `overrides.json`, listed in `review.md` ("Shortened texts"); `raw/*.json` stays verbatim. Re-measure page counts with `measure-pages.mjs` (dev server + temporary
  playwright): see `docs/architecture/mission-generator.md`, "Shortened texts".
* `text-review.json` (keyed by id: `why`, `intro`, `objectives`, `objectivesOrdered`, `specialRules`; plus a `_comment`): text corrections found by comparing every mission with its
  source sheet. Each present field is the FULL final value; applied last (after `shortened.json`), listed in `review.md` ("Text review"). See `docs/architecture/mission-generator.md`, "Text review".
* Text clean-up: lost `ti`/`ft` ligatures (`Edi’on`), U+FFFD, control-character bullets, leaked map
  legend lines, spacing before `!`/`?`, straight -> typographic apostrophes; rule titles lose a single
  trailing period (the app re-adds it at render time).

## Tokens

* `detect-tokens.py` -> `tokens/<id>.json`, `tokens-report.md` (run `--cellkind-only` after editing `tileZones.ts`).
* Community missions rebuilt from the fan-made transcriptions (`dd-01..03`, `kvmgn-2a..3f`) have no `extract.py` record: run
  `python -I scripts/missions/extract-community-maps.py` first (crops `work/<id>/map.png` from the DD / KvmGN PDFs, writes
  `raw/<id>.json` with the fan-made tiles + map geometry; PDF dir via `ZCB_PDF_DIR`), then
  `ZCB_FAMILY_CAP=80 python -I scripts/missions/detect-tokens.py --no-report dd-01 ... kvmgn-3f` (a higher per-family candidate cap
  for the faded DD maps; default 20). Never run `extract.py` on DD1-3 (it overwrites `raw/dd-0N.json`).
* `ZCB_ANALYSIS=1 npx vitest run src/generator/__analysis__` -> `analysis-tokens.md` (placement statistics).
* `build-library.mjs` merges reliable tokens into `LibraryMission.tokens` (map-ready only; `tokensPartial: true`):
  coordinates are shifted by the board's tile min and extra-board offset, doors rotated +270, objectives/crates only
  at score >= 0.9. Overrides: `tokens` (replace, library coordinates), `tokensDrop` (`true` or detection indexes).

## Mission review (proposals + human review, highest-priority source)

`scripts/missions/review/{proposals,reviews}/<id>.json` (schema `src/data/missionReview/types.ts`, agent side
`review/AGENT.md`). A proposal is the editable reconstruction of one mission (tiles incl. half-cell offsets + rotation,
tokens, and where the official map picture sits in library px); the annotator's **mission mode** shows it next to the
official map (`work/<id>/map.png`), lets a human move/rotate/replace tiles and add/move/rotate/delete tokens, comment,
set the status (`proposed`/`reviewed`/`changes-requested`/`approved`) and export `reviews/<id>.json`.

```bash
node scripts/missions/build-library.mjs --proposals [--force] [id ...]   # (re)generate proposals from raw + overrides + detected tokens; never overwrites without --force
npm run annotator                                                        # http://localhost:5180/#missions (work/ is served at /mission-work in dev; "Map images..." picks the folder otherwise)
npm run missions:build [-- --include-reviewed]                           # merges approved (and with the flag reviewed) reviews
```

Precedence in `build-library.mjs`: an effective approved reconstruction (the review, unless the proposal has a higher
`revision` than the review was based on; or an approved proposal) replaces `tiles` (confidence 1) and `tokens`
(`tokensPartial: false`, tokens outside every tile dropped), re-derives `materials` and sets `mapReady: true`, beating
`overrides.json` and the detector. Invalid reconstructions (unknown tile/token, overlap, off-grid) are reported in
`review.md` and not applied. With no approved review the generated library is byte-identical.

Detector v2 additions: car templates (`Car-PoliceCar`, `Car-PimpMobile`), `Noise Token`; build-library keeps cars as reliable tokens
(scale 0.48, rotation offsets), objectives/crates from score 0.82. Run the detector for non-map-ready missions too by naming them:
`python -I scripts/missions/detect-tokens.py --debug wm-17 wm-18 ...` (takes ~70 s per mission; split the ids over several processes).

## Vision tokens, overlays and tile fixes

See `tokens-vision/README.md`. Tools: `token-grid.py` (overlay), `token-brief.mjs`, `token-check.mjs`, `tile-correlate.py`,
`extract-wm09-map.py`, `extract-kvm17-floors.py`; `build-library.mjs --geometry`. Overrides added: `tileFixes`, `skipFanmade`.

## Classic (1st edition) missions

`extract-classic.py` (text from `references/missions/classic/**/mission.pdf` + hand transcriptions in `classic-manual.json`) and `classic-map.py` (tile-art
correlation, `--debug` overlays in `work/classic/`) write `raw/classic-<id>.json`; `npm run missions:build` turns them into source `classic`. Details, the
physical-tile rule and results: `docs/architecture/mission-generator.md` ("Classic missions").

All 152 Classic missions are map-ready. 29 of them use the hand-verified `verifiedMap` in `classic-manual.json` (map page/rect/grid/cells, optional `boards` for
separate floors, rotation measured by `classic-map.py`, confidence 1, exempt from the 0.6 floor and the printed-list check; the map can be on any page): see the doc above.

Tokens: `python -I scripts/missions/detect-classic-tokens.py [--debug] [--patch] [--only=car,door] [classic-a09 ...]` template-matches the printed spawns, start /
exit areas, doors, objectives, cars and the expansion tokens (prison switches / doors, Rue Morgue spawn locators / event triggers, Toxic City Mall barricades / doors)
with the app's own Classic token art, writes `tokens/classic-<id>.json` and `work/classic/<id>/tokens-debug.png`; `build-library.mjs` reads them like the other
`tokens/*.json` (names already final, `scale` = printed size). A full run takes ~30 min (10 processes); `--patch` redoes only the cheap edge-sliver / small-start
pass, `--only=` redoes some kinds. See the "Tokens" part of the Classic section in `docs/architecture/mission-generator.md`.

Hand fixes: `token-fixes/classic-<id>.json` (`add` / `remove` / `replace`, library units 128/tile) are applied by `build-library.mjs` on top of the detected tokens and survive detector
re-runs (a remove/replace that matches nothing fails the build). Review a mission with `python -I scripts/missions/token-review.py classic-a03` (page map vs app render with the current
tokens and a labelled grid, `work/token-review/`), edit the fix file, `npm run missions:build`, re-render. Format, units and the Classic token-name list: `token-fixes/README.md`.
