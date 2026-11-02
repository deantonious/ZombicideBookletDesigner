# Vision-read tokens (`tokens-vision/<id>.json`)

The template detector (`detect-tokens.py`) only finds tokens whose art it has a template for and which are crisp enough
(faded DD maps, free-angle cars, ringed zombie markers, image-only PDFs and doors drawn as plain frames all slip through).
This folder holds the tokens **read by eye** from each mission's official map picture, as reviewable data that
`build-library.mjs` merges with the detector output. Never edit `src/data/missionLibrary.generated.ts` by hand.

## Workflow

```bash
node scripts/missions/build-library.mjs --geometry     # work/geometry.json: library layout + where map.png sits (git-ignored)
python -I scripts/missions/token-grid.py <id> [--crop X0 Y0 X1 Y1 (tiles)] [--scale S]   # work/<id>/token-grid.png
node scripts/missions/token-brief.mjs <id>             # tiles, current tokens by kind, objective + rule text
python -I scripts/missions/tile-correlate.py <id> <tile> [candidates]   # which tile/rotation is printed in that cell
npm run missions:build                                  # merge -> src/data/missionLibrary.generated.ts
node scripts/missions/token-check.mjs                   # invariant violations (the vitest asserts the same)
```

`token-grid.py` draws the tile borders (cyan, tile name + rotation), each tile's 3x3 zone cells labelled `row,col`
**as drawn on the map**, yellow ticks every 1/6 tile on the tile border, the detector hits (green = emitted in the library,
red = detected but not emitted, with `#index name score`) and the vision tokens already transcribed (magenta). The
`work/<id>/map.png` pictures come from `extract.py` / `extract-community-maps.py` / `extract-wm09-map.py` /
`extract-kvm17-floors.py` (PDFs are outside the repo; `work/` is git-ignored).

## File format

```json
{
  "id": "kvm-07", "source": "vision", "note": "what was read, what is a guess",
  "confirm": [5, {"i": 7, "tokenName": "Zombie-Abomination"}],   // detections (index in tokens/<id>.json) to keep whatever their score / rename
  "drop": [3],                                                   // detections that are wrong (same as overrides.tokensDrop: [3])
  "tokens": [
    {"tokenName": "Door-Closed-Red", "tile": "9V", "at": [0.057, 0.481], "rotation": 0},
    {"tokenName": "Zombie-Walker",   "tile": "6R", "cell": [2, 0]},
    {"tokenName": "Objective-Green", "board": 2, "tile": "9R", "at": [0.5, 0.5]}
  ]
}
```

* `tile` + `cell: [row, col]` (3x3 zone cell centre) or `at: [fx, fy]` (fraction 0..1 of the tile) are in the tile's frame **as drawn on
  the map** (already rotated), so what you read off `token-grid.png` is used as is. `board` (default 0) selects the board of a
  multi-board mission (kvm-17 floors, wm-28/30/47). A position exactly on a tile seam belongs to the tile on the right / below.
* `rotation` is the app's clockwise token angle. Doors: the art has its bar on the **left** at 0, so bar left 0 / top 90 / right 180 /
  bottom 270 (the bar sits on the wall). Cars: nose up at 0. Spawn/Exit/StartingSpawn panels: horizontal at 0, vertical 90 or 270.
  `scale` overrides the default (cars 0.48 via `TOKEN_SCALE`).
* Merge rule (`mergeVision` in `build-library.mjs`): a vision token within 0.3 tile of an emitted token of the same kind (colour-less
  family: Spawn, Door, Objective, ...) **confirms** it (the detector's pixel-accurate position/rotation is kept, the vision name wins,
  confidence 1); otherwise it is added (confidence 1). `overrides.json` `tokens` / `tokensDrop` / `tokensAdd` still apply first.
  Detections below the cutoff are not emitted unless listed in `confirm`.

## What is (not) transcribed

Placed: spawns (all colours, starting spawn), start zone, exit, doors, coloured objectives and crates printed as tokens, cars, the
ringed zombie markers of the setup (`Zombie-Walker/Runner/Fatty/Abomination`; the type follows the setup text where it names it and
otherwise the ring colour, which is a **guess** and is said so in the file's note), the round red skull `!` markers (`Surprise Spawns`).
Not placed: red objectives and crates that are only tile art (no frame), companions / survivors portraits (no matching catalog token),
the orange / teal numbered badges (stair and start-exit links), zone-order squares, highlighted-zone dashes.

Two cases where the printed start is a Survivor portrait instead of the blue panel (wm-01 Amy, wm-03 Doug): a `Survivor Starting Zone`
is placed under the portrait.

## Missions without a printed start / spawn / coloured objective (documented exceptions in `missionLibrary.tokens.test.ts`)

* no start panel: wm-04. No spawn panel: kvm-11 (haunted house), kvm-19.
* Coloured objectives named in the objective text but not printed (shuffled facedown among the red ones, or tile art only):
  wm-02/06/18/29/30/31/38 Red; wm-04/05/10/17/21/33/38/40 Green; wm-04/19/20/37/40/46 Blue; kvm-02 Green+Blue; kvm-11 Green+Blue; kvm-18
  Green; kvmgn-3f Blue.

## Not map-ready (unresolved)

* (resolved) **wm-50** The Squid Trials is map-ready: Squid Game tiles 36V/37R/38V/39R (the PDF diagram misread 39R as 39V) were added to the catalog, tokens read exactly from the PDF image objects (see `tokens-vision/wm-50.json` and `multi-game-tile-catalog.md`, "Squid Game").
* **kvm-09** The Scouts: Into the Shadows tiles F1..F13 have no art in any catalog.
* **dd-04** A Shopping Experience: Mall tiles 1M-4M exist only as `classic-toxic-city-mall-*` (1st edition, a different game in the
  multi-game manifest); the library's tile model (2E names, `tileExpansion`, wizard materials) cannot carry them, and `work/dd-04/map.png`
  is a bad crop (the PDF page packs several boards). Not invented.

## Before / after (library tokens per mission)

Only missions whose count or map-ready state changed (everything else reviewed on the overlay and left as is, see the list below the table).

| mission | map-ready before -> after | tokens before | tokens after | by kind after (SS starting spawn, Sp spawns, St start, Dr doors, Ob/Cr objectives/crates, Z zombies) |
|---|---|---|---|---|
| wm-01 | ready -> ready | 4 | 9 | Exit1 SS1 Sp2 St1 Z4 |
| wm-02 | ready -> ready | 5 | 6 | St1 SS1 Sp3 Z1 |
| wm-03 | ready -> ready | 8 | 11 | SS1 Exit1 Sp2 Dr4 St1 Z2 |
| wm-08 (spot check) | ready -> ready | 11 | 14 | St1 Exit1 SS1 Sp4 Ob2 Dr2 Car3 |
| wm-09 | ready (0 tokens) -> ready | 0 | 10 | Sp2 SS1 Exit1 St1 Dr5 |
| wm-17 | no-map -> ready | 0 | 4 | St1 SS1 Sp2 |
| wm-18 | no-map -> ready | 0 | 14 | Car1 SS1 Exit1 Dr3 Sp2 St1 Z5 |
| wm-29 | ready -> ready | 9 | 10 | Car1 Dr4 SS1 Sp3 St1 |
| wm-32 | no-map -> ready | 0 | 28 | SS1 Sp7 St1 Dr4 Z15 |
| wm-35 | ready -> ready | 6 | 9 | St1 SS1 Sp2 Dr2 Z3 |
| wm-38 | ready -> ready | 4 | 9 | St1 SS1 Sp2 Dr1 Surprise3 Z1 |
| wm-45 | no-map -> ready | 0 | 20 | SS1 St1 Dr4 Sp2 Ob7 Cr5 |
| wm-46 | no-map -> ready | 0 | 22 | SS1 Exit1 St1 Sp3 Ob7 Cr6 Surprise3 |
| wm-52 | no-map -> ready | 0 | 26 | Exit1 SS1 St1 Sp4 Dr6 Ob7 Cr5 Z1 |
| kvm-01 | ready -> ready | 6 | 7 | Car1 Exit1 SS1 St1 Sp2 Z1 |
| kvm-05 | ready -> ready | 7 | 8 | Car1 Exit1 SS1 Sp3 St1 Ob1 |
| kvm-07 | no-map -> ready | 0 | 17 | Car1 Dr6 SS1 Exit1 Sp3 St1 Z4 |
| kvm-16 | ready -> ready | 7 | 8 | Car2 SS1 Exit2 Sp2 St1 |
| kvm-17 | no-map -> ready | 0 | 6 | St1 SS1 Sp2 Dr2 (3 boards) |
| kvmgn-2b | ready -> ready | 6 | 10 | SS1 Exit2 St2 Sp2 Car3 |
| kvmgn-2c | ready -> ready | 6 | 8 | SS1 St2 Sp3 Car2 |
| kvmgn-3a (spot check) | ready -> ready | 10 | 11 | Car3 Exit2 SS1 Cr1 Sp3 St1 |
| kvmgn-3d | ready -> ready | 9 | 14 | SS1 Dr3 Sp3 Exit1 St1 Z5 |
| kvmgn-3e | ready -> ready | 12 | 15 | Car2 Dr5 Sp3 SS1 Exit1 St1 Z1 Ob1 |
| kvmgn-3f | ready -> ready | 15 | 20 | Car1 Dr7 SS1 Sp2 St3 Ob1 Z5 |
| dd-01 (spot check) | ready -> ready | 12 | 13 | Dr8 SS1 Sp3 St1 |
| dd-02 | ready -> ready | 4 | 10 | Dr2 St1 SS1 Sp3 Ob3 |
| dd-03 | ready -> ready | 4 | 12 | St1 SS1 Exit1 Sp3 Dr6 |

Viewed on the overlay and complete as detected (no change): wm-04, 05, 06, 07, 10, 11, 15, 19, 20, 21, 25, 26, 31, 33, 40, wm-23 (spot
check), kvm-06 (spot check), kvm-10, 11, 12, 13, 15, 19. Their "zero objective / crate tokens" were art-only (red objectives and crates
printed as tile art, coloured ones shuffled facedown). Not individually viewed this pass: wm-12, 13, 14, 16, 24, 27, 28, 34, 36, 37, 39,
41-44, 47, 48, 51, kvm-02, 03, 04, 08, 14, 18 (already carried 5+ tokens each from the detector).

Regenerate the table: `node scripts/missions/tokens-vision/before-after.mjs <before.tsv>`.
