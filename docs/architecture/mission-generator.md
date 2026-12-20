# Mission generator (random campaign wizard)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

"Random campaign..." (sidebar) opens `CampaignGeneratorWizard`, which builds a
whole `Campaign` from two mission sources: **curated** missions from an
offline-imported library of 90 published/fan missions plus 152 Classic fan missions (source `classic`, default off), and **procedural**
(random) missions composed by `src/generator/*`. Curated, procedural and mixed
(a configurable share of each) modes exist. Nothing is sent anywhere; the
library ships as a generated TypeScript file.

Moving parts:

| Area | Files |
|---|---|
| Import pipeline (offline, Python + Node) | `scripts/missions/{extract.py,detect-rotation.py,report.py,render.py,build-library.mjs,overrides.json}`, `scripts/missions/README.md` |
| Library data | `src/data/missionLibrary.generated.ts` (generated, never edit), `src/data/missionLibrary/{types.ts,loadLibrary.ts}`, `scripts/missions/review.md` (generated) |
| Generator core (pure, no DOM) | `src/generator/{rng,mapGenerator,mapAnalysis,tokenPlacer,templates,titles,missionComposer,librarySelector,campaignGenerator,settingsStorage}.ts` (+ `.test.ts`) |
| UI | `src/components/generator/CampaignGeneratorWizard.tsx`, `src/styles/generator.css`, `generator.*` keys in `src/locales/{en,es,fr}.json` |
| Shared placement helpers | `src/data/mapPlacement.ts` |

## Mission library data model

`LibraryMission` (`src/data/missionLibrary/types.ts`): `id`, `source`, `code`
(e.g. `WM12`, `Kvm10`), `title`, `author?`, `difficulty` (+ original label),
`survivors {min,max} | null` (null = any group size), `durationMin/Max`,
`materials` (expansion ids from `tileExpansion()`: `base/zc/fh/rio/pariz/cbe2/sg`),
`intro`, `objectives: string[]`, `objectivesOrdered`, `specialRules[]`,
`tiles[] {tileName, gridX, gridY, rotation, confidence}`, `mapReady`, `tags`,
`arc? {id, part}` (multi-part story arcs), `mapLabel?` + `extraMaps?` (second printed map(s), see "Extra maps" below), `reference? {url, version, note?}` (adapted missions only).

Sources (`LibrarySource`):

- `wm` - official weekly missions (50)
- `kvm` - Kvm fan missions (19)
- `kvmgn` - Kvm Gaming Nights (9; arcs `kvmgn-on-the-road`, `kvmgn-switch-city`)
- `dd` - DD missions (4), by Doug Dinneen (@dumbdiety)
- `udo` - adapted missions: our own rewrites of sheets from Udo's 3D World Zombicide Mission Generator Hall of Fame (8; see "Adapted missions (`udo`)" at the end; wizard default ON)
- `fanmade` - (kept in the type for compatibility, but not offered by the wizard and dropped from stored settings by `migrateSettings`) a compilation that is **all duplicates** of the above. It is never
  emitted into the library (the wizard still lists the source, count 0); it is
  only used by the build script to cross-check/rebuild kvm/kvmgn/dd records.

Arcs currently: `a-new-dawn` (wm-19/20/21/30/31/32), `kvm-haunted-house`
(kvm-11/19), and the two kvmgn arcs. Tags are derived (origin-story, solo, duo,
seasonal, long, short, multi-board, ...).

`libraryMissionToMission` (`librarySelector.ts`) turns a library entry into an
editable `Mission`: description = just `lm.intro` (NO source line is printed in the booklet); provenance is stored on `Mission.source` (`{ libraryId, code, author?, reference? }`, reference = `{ url, version, note? }` for adapted `udo` missions) for future display. `librarySourceLine()` is still exported (compact `Source: UDO-01 v1 - adapted from <author> (Hall of Fame sheet <number>)`) but unused,
survivors clamped to the mission's range, duration = mean of min/max,
tokens empty unless `includeTokens` (the wizard passes `settings.libraryTokens` from `planCampaign`/`rerollSlot`), tiles get fresh nanoid ids.

### Extra maps (`LibraryMission.extraMaps`)

Missions printed with a second map (wm-28, wm-30, wm-47 - the only three; they are the only raw records with `extraBoards`)
store the MAIN map in `tiles`/`tokens` and every further map in `extraMaps: { label, tiles, tokens?, mapReady }[]`
(each map has its own local origin: its tile bounding box starts at gridX/gridY 0, tokens in the same local world px), plus `mapLabel`
(caption of the main map). They become `Mission.extraMaps` (`extra-maps.md`); the app has no floor concept, so a printed second "floor" board is just an
additional map that keeps its printed label (`overrides.json` `extraMapsMeta: [{ label }]`). Decisions (from the printed rules + pictures):

| mission | main caption | map 2 | evidence |
|---|---|---|---|
| wm-28 A Risky Deal | Ground Floor | First Floor (15V rot 270 + 10R rot 0, 1x2) | "Floors" rule: "2 separate boards, representing floors ... highlighted stairs Zones ... considered adjacent" |
| wm-30 A New Dawn IV | Map 1 | Map 2 (7R 90, 8R 270, 3V 180) | "2 separate boards. There is no connection or Line of sight between them"; the page prints "Map 01 / Map 02" |
| wm-47 No Kings, Only the Dead | Bastille | Catacombs (31V rot 0) | Trapdoor/grate on the plaza, "Escape is impossible above ground. Only the Catacombs offer a way out"; the Catacomb board has its own Trapdoor token |

`libraryMissionToMission` (`librarySelector.ts`) turns them into `Mission.extraMaps` (fresh ids, `label`) + `mission.mapLabel`; the wizard's
`libraryTokens` setting places each map's tokens on that map. `filterLibrary`'s forced-excluded tiles look at every map. Missions
without a second map convert exactly as before (no `extraMaps`/`mapLabel` keys).

## Import pipeline (offline; nothing under `src/` runs it)

PDFs are untrusted: always run Python isolated (`-I`). Needs Python 3 with
PyMuPDF, numpy, Pillow, opencv-python. Source PDFs live in the git-ignored
`references/missions/<source>/<id>/mission.pdf` (copied from `D:/MEGAsync/Personal/Juegos/Zombicide Compilation` by
`scripts/references/build-references.py`; see `references/README.md`). When the file is named `mission.pdf`, `extract.py`
takes the filename-derived code from the parent folder (`wm-04`, `kvm-01`...); the id is otherwise still read from the PDF text.

```bash
R=references/missions   # mirror of the source PDFs: python -I scripts/references/build-references.py (see references/README.md)
python -I scripts/missions/extract.py $R/wm/*/mission.pdf $R/kvm/*/mission.pdf $R/dd/dd-04/mission.pdf   # text, tile diagram, map renders (~2 min, --no-render to skip PNGs)
python -I scripts/missions/detect-rotation.py --debug [id ...]   # rotation / R-V face per tile, written into raw/*.json
python -I scripts/missions/report.py                              # -> scripts/missions/report.md (human summary)
npm run missions:build                                            # raw/*.json + overrides.json -> missionLibrary.generated.ts + review.md
npm run missions:credits                                          # missionLibrary.generated.ts -> src/data/missionCredits.generated.ts (designer lists for the License & Credits dialog; rerun after missions:build)
```

`extract.py` overwrites `raw/<id>.json`, so rotations must be re-detected
afterwards. Both Python scripts only touch ids starting `wm-`, `kvm-`, `dd-`;
hand-transcribed records in `raw/` are left alone. `work/` (map crops, page
renders, rotation debug images) is git-ignored. Full details of the raw JSON
schema and extraction quirks: `scripts/missions/README.md`.

`build-library.mjs` (pure Node) is the only thing that writes the generated
file. Its rules:

- **mapReady** = tiles present, every tile name in `TILE_NAMES`, every
  confidence >= 0.5, no R/V face mismatch, no repeated physical tile number per
  board (or across boards), no shared cell, and the tile list equals the PDF's
  "Tiles needed". Anything else is `mapReady: false` and is listed in
  `review.md`. The wizard's "Only missions with complete maps" filter (default off) uses it; partial maps (`!mapReady` or 0 tiles) are included by default and the Preview badges them "Map needs review".
  Currently 71 of 82 are map-ready.
- **overrides.json** (keyed by id): any `LibraryMission` field (replaces; `null`
  deletes), `addTags`/`removeTags`, `raw` (merged into the raw record before
  mapping - used to transcribe image-only wm-09), `textFixes` (`[from, to]`
  replacements on every text field), `why` (printed in `review.md`).
- Text clean-up: lost `ti`/`ft` ligatures, U+FFFD, control-character bullets,
  leaked map-legend lines, spacing before `!`/`?`, typographic apostrophes; a
  single trailing period is stripped from rule titles (the app re-adds it).
- `materials` = expansions of known tiles + expansions named in "Material
  needed"; `['base']` when nothing is known.

- **Extra maps in the build**: the whole pipeline (cross-check, overrides, detected tokens, reviews, proposals) still works on the *flat* layout (boards
  side by side, one-cell gap, `layoutTiles`/`boardFrames`); a last step before sorting splits it into `tiles` + `extraMaps[]` by board x-offset
  and subtracts the offset. Hence the annotator's mission mode (proposals/reviews, flat coordinates, one picture per board) needs no change and
  keeps showing both boards side by side - there is no map-1/map-2 switch; merged reviews are split the same way. Overrides:
  `extraMapsMeta: [{label, kind}]` (default `Map N` / 'map'), `mapLabel`, `tokensAdd: [{tokenName, board, x, y, rotation?, scale?}]` (board-local px, for
  tokens the detector misses; they bypass the reliable/weak filters), `tileConfidence: {tileName: 0..1}` (human-verified tiles whose detector score is
  low because the art is near-symmetric). `mapReady` stays mission-level and is copied to every extra map.
- Detector (`detect-tokens.py`) already ran per board (`tokens/<id>.json` has `board`); a single mission can be re-run with
  `python -I scripts/missions/detect-tokens.py --no-report wm-30` (~2 min per board at the default threshold). Raising sensitivity (`--thresh 0.6`)
  recovers the half-clipped wm-30 spawn cards but also ~20 false Survivor Starting Zones, so wm-30's six spawns are in `tokensAdd` instead.
- wm-47 was text-only (1R conf 0.10, 31V 0.35, tile list != "Tiles needed" because 32V/33V are explorable Catacomb tiles drawn from the deck). After a
  by-eye and correlation check (9V 270, 35V 180, 2R 180, 1R 90, 31V 0) it is map-ready via overrides; 71 of 82 missions are map-ready now.

Gotchas:

- **dd-01..03 and kvmgn-* raw files were rebuilt from the `fanmade-*` copies**:
  those PDFs are image-only and cannot go through `extract.py`; `dd-04`'s text
  comes from `dd-04.json` and its tiles from `fanmade-32`. kvm tiles are
  cross-checked against `fanmade-01..19` (agreement on name+cell+rotation lifts
  confidence to >= 0.9; a disagreement keeps the higher-confidence read and is
  reported in `review.md`).
- **Unknown tiles are dropped** from `tiles` (Into the Shadows `F*`, Mall
  `1M-4M`, `36-39`) and the mission becomes `mapReady: false`; no material ids
  are invented for them, so the mission is still selectable as text-only.
- **Extra boards** (multi-board missions) are placed to the right of the main
  board with a one-cell gap.
- **Image-only PDFs need vision transcription** (read the page PNGs, write the
  record into `raw/` or an override's `raw`); `extract.py` cannot read them.
- If a book's tile diagram was rotated/flipped versus the printed map,
  `detect-rotation.py` rewrites gridX/gridY to the map's orientation (original
  kept in `diagramTiles`).
- Some maps are only approximate (kvm-07 irregular overlaps; kvm-17 has three
  floors laid out with gap rows, floors 2-3 rotations unverified) - see
  overrides + `review.md`.

## Generator core

**Determinism** (`rng.ts`): mulberry32 behind the `Rng` interface. Never call
`Math.random()` in `src/generator` - everything derives from the seed.
`fork(label)` returns an independent child stream derived from the parent seed
+ label and does **not** consume parent state, so adding a new fork never
shifts what other consumers draw. Same seed + settings + library => same
campaign (only nanoid ids differ).

**Map generator** (`mapGenerator.ts`, `shapes.ts`, `connections.ts`,
`data/tileZones.ts`): each procedural mission gets a **board shape**
(`BoardShape`: set of whole/half-cell positions) and `generateMap` fills it with
tile faces.

- *Pool*: every face in `TILE_ZONES` (2E 1R..35V) whose expansion is owned
  (base 1-9, zc 10-15, fh 16-21, rio 22-28, pariz 29-35), minus force-exclude,
  plus force-include (pre-assigned to random cells; both faces of one tile
  number = impossible). Streetless faces (mansion interiors 10R-15V, catacombs)
  are allowed but tried later on average (x0.45 weight in the candidate order).
- *Constraints*: each tile number once; every adjacent pair (including
  half-offset neighbours from `tileAdjacencies`) passes `edgesCompatible`
  (memoised in a module-level table over all face x rotation candidates); the
  finished layout passes `validateLayout`: `streetGraph` has no dead ends,
  at least `minMouths` board-edge mouths, and no enclosed street component
  (every component must reach the board edge: a mouth, or a street hugging the
  board border like the official ring roads; isolated painted-arc components
  are exempt). 68/70 official maps pass (the 23R alley in wm-38 and one enclosed
  street in kvm-06 do not).
- *Edge terrain* (`edgeTerrain.ts`, generator only; `edgesCompatible` is untouched so library missions and the editor
  are unaffected): `EDGE_TERRAIN` labels tile edges (sea/beach/grass/field/paved, read from the art, rotation 0;
  `rotatedEdgeTerrain` rotates like `rotatedEdgeStreets`). `Cand.terrain` holds the board-space labels. `compat()`
  additionally requires `terrainCompatible` (unlabelled matches anything, else equal), and `domain()` rejects a
  candidate whose 'sea' edge faces any neighbour cell of the shape (assigned or not, half-offset included), so sea
  only ever lands on the board border. 22V/24V are labelled sea although `tileZones` marks their cells 'o'.
- *Search*: backtracking, always expanding the most-constrained cell (smallest
  candidate domain given placed neighbours and used numbers; first cell = most
  neighbours), candidates ordered by a seeded weighted shuffle, `maxNodes` 600
  per attempt (a failed leaf validation costs 4 nodes so thrashing restarts
  early), 16 forked attempts (`map-<n>`). Typical maps need ~tile-count nodes.
- *Composer fallback* (`missionComposer.buildMap`): requested shape, then 3
  other shapes of the same range/kind, then smaller shapes (same kind, then any;
  biggest first), finally 2x1 / 1x2 (never 1x1). Per shape the mouth
  requirement is `[3, 2]` (`[2, 1]` for <= 2 tiles). Forced tiles are dropped
  as a last resort per shape. `GeneratorError` only when < 2 usable numbers or
  everything fails.
- *Shapes* (`pickMapShape` in `campaignGenerator.ts`): setting `irregularShare` (0..1, step 0.1 in the wizard slider,
  default 0.7) = probability that a procedural mission gets an irregular outline. The old `mapShape` radio
  (`rectangular | irregular | any`) is gone; the old `'any'` was **not** 50/50 but 30% rectangles / 70% irregular
  (`rng.fork('kind').chance(0.3)` -> rectangle), so `irregularShare: 0.7` is exactly old 'any' (same coin, same seeds)
  and is the default; the slider centre 0.5 is a true even mix. 0 = old 'rectangular' (no coin drawn), 1 = old
  'irregular' (no coin drawn). `shapeKindOf(share)` maps 0 / 1 / between to `'rectangular' | 'irregular' | 'any'` for the
  composer's fallback shapes (unchanged). `clampShare` clamps to 0..1 (non-finite -> 0.7). Curated library missions are
  not affected (their maps are fixed). Rectangular = uniform over sizes in the range (as before).
  Irregular = family first (weights: L, plus, official 1.5, half-diagonal 1.3,
  others 1) then uniform within the family, from `shapesInRange` limited by the
  wizard's min/max range and by owned tile numbers. If the range has no irregular shape (e.g. 1x2) a rectangle is
  used. `GeneratedSlot.shape` ({family, tileCount}) feeds the preview row.
- *Measured* (all 149 shapes of range 1x2..4x4, 6 seeds each): 100% feasible
  for base+zc+fh, base only, and all five expansions; the whole sweep takes
  0.1-2.5 s, i.e. ~1-6 ms per map; 40 campaigns x 6 procedural missions =
  0.7 s.
- *5x5 boards* (`MAP_AXIS_MAX` 5, `bigBoards.test.ts`): shape enumeration (`shapesInRange`, `MAX_DIM` 8) already covers 5x5; the 5x5 rectangle and sampled irregular shapes generate in ~60 ms on average (max ~0.5 s, all 5 expansions), all seams pass the building rule. A 5x5 board needs 25 distinct tile numbers, so sizes the owned pool cannot fill are skipped by `pickMapSize` (base only gets smaller irregular shapes). Token counts DO scale beyond 9 tiles, see "Big boards" below; duration comes from the tile-count estimate (+3 min per extra spawn) and keeps the max x 1.1 cap. The booklet needs no change: `decideMapOwnPage` already moves a map whose scale falls under `OWN_PAGE_MIN_SCALE` to its own page (a 5x5 board does, checked in the browser).

**Big boards** (`placementStats.ts` `BIG_BOARD`, `bigBoardSpawnBonus/ObjectiveBonus`, `maxCarsFor`). The measured rules come from 4-9 tile
boards, so beyond `calibratedMaxTiles` = 9 the counts grow; at <= 9 tiles every helper returns 0 / the old value and no extra rng draw
happens (annotationFallback fixture and all seeded tests unchanged). Bonuses = round((tiles - 9) x k): spawns k 0.2 (12 t +1, 16 +1, 20 +2,
25 +3 coloured, on top of the Starting Spawn), objective tokens k 0.25 (12 +1, 16 +2, 20 +3, 25 +4). Where they land:
- Spawns: added to `baseSpawns` in the composer attempt (after the difficulty/survivor draw, so no new rng); the placer already spreads them
  over distinct edges (`distinctEdgesWeights`) with its min spacing. Separate maps: `placeSplitTokens` scales the main map's calibrated count
  (`plan.spawns - bonus(main)`) by size and adds that map's own bonus.
- Objectives: `pickObjectives(opts, plan, rng, tileCount)` adds the bonus to the `n` of *count-based coloured* objective templates
  (`color` + variable `n`, not spawn ones), shared out over the chosen ones, each capped at `MAX_OBJECTIVE_N` 7, so the text ("Take all {n}") and
  the placed tokens agree. With a bonus >= 2 (16+ tiles) the last main objective is forced to be such a template when none was drawn (without it
  most missions would have no objective tokens at all: exit / clear / kill templates have none). Colour/door pairs untouched.
- Cars: max 3 from 16 tiles (`maxCarsFor`; composer draws 1..max, placer caps at it). Doors already scale per tile (cap 12, `placeDoors`),
  crates stay template-driven. One Start zone, one Starting Spawn and at most one Exit remain; a second Exit was rejected: the objective/rule
  texts say "the Exit zone" (singular), and a second one would need new wording and split the escape logic.
- `difficultyScore` counts spawns minus half the board bonus (a big board is not harder just for being big; the size term still applies).
- Measured (12 medium missions per size, rectangles, before -> after): 9 t spawns 2.9 -> 2.9, obj 1.2 -> 1.2; 12 t 2.7 -> 3.5, 1.3 -> 2.9; 16 t 2.8 -> 3.2,
  1.4 -> 5.9; 20 t 2.4 -> 4.1, 2.2 -> 6.5; 25 t 2.5 -> 5.2, 1.8 -> 6.6 (cars 1.4 -> 2.1 at 25 t, duration 141 -> 155 min, score ~51 -> 61).
  Tests in `bigBoards.test.ts`.

**Map size range**: settings hold `mapMinCols/mapMinRows/mapMaxCols/mapMaxRows`
(each 1..`MAP_AXIS_MAX` = 5; defaults 2x2 to 3x3 unchanged). `validMapSizes` lists every (cols, rows) in
the range except 1x1; `pickMapSize` picks one uniformly (rectangular kind).
`rerollSlot` uses the same range and shape setting.

**Token placer** (`tokenPlacer.ts`) works on `streetGraph` + `rotatedCells`, so it is shape-agnostic, and follows
`PLACEMENT_RULES` (`placementStats.ts`, measured on 58 official maps; see "Token detection, statistics..." below).
Order: spawns, start, exit, objectives/crates, cars, doors.

- **Spawns**: `plan.spawns` coloured spawns (base count from the difficulty: easy mostly 1-2, medium 2-3, hard 2-4, plus
  template deltas) + exactly one `Spawn-StartingSpawn`. Non-Red entries of `plan.spawnColors` are colours the rule text
  relies on (kept unique on the board); other spawns draw Red/Blue/Green 70/15/15 excluding those. Placed at
  `boardEdgeMouths`, preferring new board edges until a drawn number of distinct edges (`distinctEdgesWeights`) is
  reached; one mouth is reserved for the exit. Fallback: asphalt street cells on the board boundary that are not
  junctions (>= 3 street neighbours); last resort skipped with a `shortfalls` entry. Never open ground, never a junction
  cell (mouths themselves are taken as they are).
- **Start zone**: exactly one; cell kind drawn street 0.9 / room 0.08 / open 0.02 (street candidates avoid junctions),
  on the board boundary 48% of the time, within 5 zone cells of the nearest spawn (weighted toward ~1-4, avg ~2.3;
  never forced far away).
- **Exit** (only when a template asks for it, so text and tokens always agree): a free mouth weighted toward 3-8 zones
  from the start (avg ~5.5-6), never the same spot as a spawn; fallback boundary street cell.
- **Objectives / crates**: room cells, load-balanced over tiles, rooms and one per building where possible.
- **Cars**: <= 2, only on a >= 3x3 board with >= 5 tiles, on straight asphalt cells (never intersections), along the street.
- **Doors** (`plan.doors`, composer decides with `missionWithDoorsProb` 0.59 when the wizard's Include doors is on, and
  only when the map has >= 2 usable doorways, so door/key-door rules only appear when doors exist): count ~
  3.7 x tiles / 5.5 (+-1). Doors are placed **only on doorways printed in the tile art** - between a room and the
  street OR between two rooms (the official maps are 67% room|room) - never on arbitrary zone-cell boundaries. Data:
  `src/data/tileDoors.ts` (GENERATED by `scripts/missions/gen-tile-doors.py`, whose annotation tables `A` (official
  detections) and `B` (read from the art) are the source; `rotatedDoorSpots(tile, rot)` rotates clockwise like
  `rotatedCells`). Each spot is `{fx, fy, wall, room:[r,c], to, edge?}` in the unrotated tile frame: the doorway
  centre on the wall line, the side of the room it is on (= the direction the door faces), the room cell behind it
  (derived from the 3x3 grid, or an explicit 4th tuple element in the script when the grid is off), what is outside
  (`street` incl. open ground / `room`) and `edge` when it sits on the tile border (outside = the neighbouring
  tile). `src/generator/doorSpots.ts` `doorSpots(tiles)` keeps a spot when the cell just past the wall (0.06 tile,
  same tile or across the seam) is a street/open cell or a room cell of a placed tile, and exposes `kind`
  (`street`|`room`); doorways facing the board edge, a hole in an irregular shape or blocked ground are dropped and
  duplicates (same seam doorway listed by two tiles) are merged. The token body sits 11 px inside the room with its
  bar on the wall line: `DOOR_ROTATION` left 0 / top 90 / right 180 / bottom 270 (our art has the bar on the left at
  rotation 0). Every building holding an objective/crate gets >= 1 door when it has a spot (even beyond the target
  count; its first door may be as close as 4 px to another token, otherwise 22 px), then 1-3 more per building follow
  the old mix (objective buildings 50%, others 56%). Within a building spots are drawn weighted by
  `PLACEMENT_RULES.doors.sides` (street 0.29 vs room|room 0.67 per doorway); colour Red, `plan.doorColors` turn the
  first doors (objective buildings) Blue/Green. Doors keep >= 22 px from each other and the lowest `order`.
  Inset buildings (17R-21R, FH) use the declared `room` cell, not the cell under the token body.
  **Data provenance**: ground truth = the 134 official door detections (`tokens/*.json`, bar point = centre + 0.086
  tile toward the bar, snapped to the wall line); everything else was read by eye from **hi-res art**:
  `D:/MEGAsync/Personal/Juegos/Zombicide Compilation/resources/ZOMBICIDE 2.0 Tiles with number.zip` (2240 px PNGs of
  faces 1R-21V only, same orientation and names as `public/images/tiles`, checked by correlation; extract just the
  PNGs into a scratch dir - it is untrusted data - and run Python with `-I`; never copy them into the repo). Rio and
  PariZ (22-35) are not in that zip; their 550 px in-app art has hand-drawn walls with bare openings and no door
  frames, so only the clear openings are listed (25R, 25V, 26V, 27V, 28V, 29V, 30V, 35V); 22R, 23R/V, 24R/V, 26R,
  27R, 28R, 29R, 30R, 31-34 and 35R have none. Also empty: 10V, 11V, 21V (open field / helicopter),
  catacombs. Known zone-grid disagreements (doorway skipped or given an explicit room cell): 16V (the bottom strip
  is a room in the art but `ooo` in the grid, so its doors are skipped), 28R (hut door sits inside the `A` cell),
  14R/14V angled Oval Office doors, 27V/26V/28V (stacked rooms across a street-row cell). Re-run after editing the
  table: `python -I scripts/missions/gen-tile-doors.py`, then `python -I scripts/missions/tile-doors-preview.py` ->
  `scripts/missions/work/tile-doors-sheet.png` (red marker = room|street, blue = room|room, yellow box = room cell,
  small red dot = tile-border doorway) and eyeball it. `tileDoors.test.ts` checks the data (spot inside tile, room
  cell is a room, outside matches `to` or is the tile border, no duplicates) and that every official detection lies
  within 0.12 tile of an annotated doorway. Measured (300 3x3 maps per set): base 6.1 doors/map, Fort Hendrix 3.8,
  Rio 0.8 (69% of maps have one), PariZ 1.2 (71%); all expansions 5.9 doors/map, 100% of maps with doors, ~56% of
  placed doors street / 44% room|room.
- Positions are cell centres (doors: 11 px inside the room from the printed doorway), always inside occupied tiles. `shortfalls` are reported instead of
  failing. Measured on 300 3x3/2x2 maps: start on street 90%, start->nearest spawn avg ~2.5, start->exit avg ~6, ~4.2
  doors/map, ~3 spawns incl. the starting one.

Text-vs-token rules: `bring-home` now requests an Exit; spawn objectives (`seal-spawn`, `destroy-nest`) only take a
non-Red colour; rule templates `keyed-door`, `alarmed-door`, `sealed-wing` need doors plus a non-Red objective colour and
add a matching `Door-Closed-<colour>`.

**Templates** (`templates.ts`): original-wording objective and special-rule
templates with per-difficulty weights, tags/`excludes`, `needs` (colors,
crates, cars, doors, exit, spawns) and a `delta` that contributes to the
`TokenPlan`, plus intro/campaign-title builders (mission titles live in `titles.ts`, see "Titles and campaign text variety"). `missionComposer.ts` picks objectives and
rules to fit the difficulty/survivor count, derives the token plan from the
chosen templates, places tokens, and blends the duration target 50/50 with a
size-based estimate.

**Campaign planner** (`campaignGenerator.ts`):

- `planCampaign(settings, library)` - 'missions' mode makes exactly
  `missionCount` slots; 'hours' mode keeps adding slots until the remaining time
  is below `minMinutes`, and summed durations never exceed `totalHours`
  (procedural durations are clamped, a curated mission that does not fit is
  skipped). `difficultyCurve` easy/medium/hard/ramp/random gives a target per
  slot; curated picks are weighted by closeness in difficulty and duration and
  never repeat.
- **mixed** mode pre-computes which slot indexes are procedural from
  `mixedProceduralRatio` (shuffled with a fork).
- **Arcs** (`keepArcs`): picking an arc mission pulls the arc's remaining
  filtered, unused parts in right behind it, ordered by part, as many as fit the
  remaining slots/time (longest fitting prefix, so parts are always contiguous
  and in order). `rerollSlot` avoids arc missions when `keepArcs` is on so it
  can't break an arc.
- **Fallbacks**: if the curated pool is dry the slot becomes procedural with a
  `note`; if procedural is impossible (too few owned tiles) it falls back to any
  fitting library mission; only when both fail does `GeneratorError` propagate.
- `rerollSlot(slots, i, settings, library, rerollSeed, forceKind?)` swaps one slot for a
  fresh mission of the same kind (or `forceKind`, the wizard's Swap, which also
  bypasses `mode`), using rng `seed/reroll/<rerollSeed>/<i>`,
  excluding library ids used elsewhere and respecting the hours budget.
  `pickLibrarySlot` puts a chosen library mission in a slot.
- `slotsToMissions(slots, firstNumber)` names missions `M<n> - <title>`
  (`firstNumber` = existing count + 1 when appending); `slotsToCampaign` wraps it
  in `createCampaign`.
- **Plan state / reproducibility** (`planState.ts`, pure). The Preview's draft is
  the base plan (`planCampaign`) plus an ordered **op log**:
  `reroll i | rerollAll | swap i kind | pick i id | lock i | unlock i`. `applyPlanOp`
  applies one op to a `PlanSnapshot {ops, slots, locked}`; `replayPlan(settings,
  library, ops)` rebuilds it. Reroll seeds are the op's **position in the log**
  (`String(ops.length)`), never `randomSeed()`, so `settings + ops` always
  reproduce the same campaign (ids aside) - this is the thing a future share
  code would serialize. Locks make `reroll/rerollAll/swap/pick` skip a slot, so
  locked slots stay put even though a reroll depends on the other slots. Why a
  log and not per-slot counters: a reroll's result depends on the other slots
  (used ids, hours budget), so order matters.
  `planKey(settings)` (all settings but `title`) tags a plan; the wizard keeps
  the plan across Back/Next when the key is unchanged, otherwise
  `carryOverOps` keeps **picks (if still playable with owned expansions) and
  locks** only and replays them over the fresh base. New seed (dice/previous)
  starts clean; "Reroll all" with an edited seed re-plans keeping carry-over.
  `pickCandidates` backs the Pick dialog (`filterLibrary` unless "show all";
  title/code/tag search).
- `filterLibrary` (`librarySelector.ts`): all `materials` owned, source allowed,
  include tags = any-of (when non-empty), exclude tags = none-of, survivor count
  inside the mission's range, duration range overlaps [min, max], optional
  mapReady-only, and `forceExcludeTiles` drops missions using those tiles.
  Note the default 30-60 min window filters out many long missions - widen it in
  the wizard to see more of the library.

## Separate maps (WM30 style)

`splitShare` (0..1, default 0) and `splitMaps` (2 | 3 total) in `GeneratorSettings` (`SETTINGS_VERSION` 6; v6 removed the former `floorsShare` / `maxFloors` keys - an old stored blob has them dropped by the known-keys filter). Code:
`src/generator/splitMaps.ts` + `buildSplitMapTiles` in `missionComposer.ts`; own forks `rng.fork('splitmaps')`, so share 0
is byte-identical. Main `mapLabel` "Map 1", extras "Map 2/3".
- Needs survivors > maps (count is clamped).
- Boards: full boards from the normal `buildMap` (shape within the wizard range, <= the main map, at least half of it when
  possible), tiles disjoint across all maps; fewer maps when the pool runs out.
- Tokens (`placeSplitTokens`): each extra map is placed by the normal placer with its own Survivor Starting Zone and
  Starting Spawn, coloured spawns scaled by size (>= 1; retries drop a spawn so Exit/start fit), an Exit if the plan has
  one, Closed doors, a car (none with car-drive / car-keys rules). The main map's Objective tokens are dealt round-robin
  (main first) over the maps; a map left without one gets a Supply Crate (only when the mission has any loot). Reserved
  coloured spawns become generic Red on the extras. Pariz sewer-hatch is skipped.
- Text: "Split Up" rule (survivors per map = floor(S / maps), remainder chosen by the players, Exit sentence only when the
  mission has an Exit); objective texts get a clause (`splitObjectiveText`: exit / clear / kill / collect).
- Duration +15 min per extra map (dropped last-first over max x 1.1); `difficultyScore` `maps` +0.04 raw each.
- Editor/booklet: `MapTabs` (`extra-maps.md`); default label "Map N", main default caption "Map 1". Preview badge "N maps". Tests: `splitMaps.test.ts`.

## Wizard (`CampaignGeneratorWizard.tsx`)

**"How it works" modal** (`HowItWorksModal.tsx`, content structure in `howItWorks.ts`, text under `generator.howto.*` in all
three locales): a player-facing explainer opened by the "? How it works" button in the wizard header (every step) and by a
small "How it works" link under the sidebar's "Random campaign..." button (`Toolbar` -> `AppShell` `howToOpen`). In the wizard it is
rendered as a sibling fragment after the wizard overlay (z-index 120, above the 110 lightbox), so opening it never touches wizard
state. It has its own window-level capture `keydown` handler: Esc closes only it, Tab is trapped inside the panel, focus returns
to the opener. Sections are `HOW_IT_WORKS_SECTIONS` (title, optional intro, `b1..bN` bullets); when changing the generator's
behaviour update the matching bullets in en/es/fr and the bullet count (`howItWorks.test.ts` checks all three locales).

Five steps: Collection (owned expansions, force include/exclude tiles with a
hover preview), Players & length, Difficulty & style (curve, mode, ratio,
sources, tag chips cycling none -> include -> exclude, keep arcs, map-ready
only, **Place detected tokens on library missions** (`libraryTokens`, default on), live match count), Map options (size range, Map shape slider Rectangular <-> Irregular (`irregularShare`, tick at the centre, readout "70% rectangular · 30% irregular" / "Mix (50/50)"), cars, doors; only for procedural/mixed; skipped
otherwise), Preview (rows with library code badge or "Random", difficulty, shape family + tile count,
minutes, tiles; per-row thumbnail, Lock, Reroll, Swap, Pick; "Reroll all" = `rerollAll` op,
the dice button picks a new seed; totals). The footer has **Create as new
campaign** (saves to the Campaign Library via `createAndSwitchCampaign` with no
confirmation — existing campaigns stay intact) and **Append to current campaign** (`appendMissions`
store action: pushes the missions, selects the first one, leaves title/settings
and existing missions alone; names via `slotsToMissions(slots, existing + 1)`;
disabled with no existing missions; no confirmation and no undo - the store has
no undo history for any action).

- **Map thumbnails** (`MapThumbnail.tsx`, `thumbnailOps.ts`): `buildThumbnailOps(map)`
  is the pure geometry (same maths as `MapDiagramView`: tile cell + narrow-tile
  lane offset, rotation, tokens by `order`, bounds = tile bounds). The component
  draws it on a plain `<canvas>` (not Fabric): images come from `tileImageUrl` /
  `tokenImageUrl` through a session-wide URL -> `Image` promise cache, drawing is
  deferred until an `IntersectionObserver` reports the canvas visible, and the
  component is `memo`'d on the mission's `map` object. Click opens a lightbox
  (`.gen-lightbox`, same component at a larger size). The builder file is
  `thumbnailOps.ts`, not `mapThumbnail.ts`: Windows is case-insensitive and
  `MapThumbnail.tsx` would clash.
- `PickDialog.tsx` is the searchable Pick list (also uses `.gen-lightbox` as its backdrop).

**Map options layout:** one horizontal row `Smallest map [W+-] x [H+-]  -  Largest map [W+-] x [H+-]` (`.gen-size-row`, wraps on narrow widths; steppers 1..5), then Map shape and Separate maps in two equal columns (`.gen-map-cols`, one column under 640px), then a final full-width `Options` grid (`.gen-options-grid`) with all checkboxes (cars, doors, open doors, abominations, special tokens, campaign arc, house rules) and the doors note.

- **The library is lazy-loaded and must stay that way.** `loadMissionLibrary()`
  uses a dynamic `import('../missionLibrary.generated')` so the large data file
  is its own chunk. Never import `missionLibrary.generated` statically from
  anything reachable from `main.tsx`. The wizard shows "loading mission
  library..." until it resolves and generates the first preview on arrival.
- Settings persist in `localStorage` key **`zcb.generatorSettings`**
  (`settingsStorage.ts`: `migrateSettings` accepts only known keys with the same
  primitive/array type as `DEFAULT_GENERATOR_SETTINGS`; corrupt JSON falls back
  to defaults; the seed is random per open unless saved). Legacy `mapCols` /
  `mapRows` are migrated to both min and max of the size range and dropped, and
  the range is re-normalised (`normalizeMapRange`). The Map options step has
  Minimum / Maximum rows of width+height steppers (1..5); moving one end pushes
  the other so min <= max per axis, and a decrement that would make 1x1 is
  disabled.
- The modal follows the conventions in `modals.md` (rendered as a sibling of
  `.app-shell`, `.no-print`, confirmation through `dialogStore`).

## Token detection, statistics and library tokens

Offline pipeline (see `scripts/missions/README.md`): `detect-tokens.py` template-matches the printed spawn /
start / exit / door / objective art on each map-ready mission's `work/<id>/map.png` and writes
`scripts/missions/tokens/<id>.json` (world x,y at 128 px/tile in the raw board frame, clockwise rotation, score,
tile + local cell, `cellKind`, `onBoardEdge`/`edge`). `tileZones.ts` was edited after the first run, so re-run
`python -I scripts/missions/detect-tokens.py --cellkind-only` after any zone change. Precision ~97-100%; recall
~90-100% for spawns/start/exit/doors; objectives, crates and abominations are often art, not tokens (low
confidence, `tokens-report.md`).

**Door detection (frame families)**: Door and Objective templates are matched on colour; a printed token has a
saturated coloured frame, tile art that merely correlates with the flat grey interior does not. Three guards, all
in `detect-tokens.py`: (1) in `detect_core`, stage-1 hits of the `FRAME_FAMILIES` are filtered on ring saturation
*before* the per-family `[:20]` cap - without this, ~20 grey `Door-Closed-Green` junk hits at ~0.85 crowded the
real doors out (this was why wm-03 had zero doors and why wm-14/wm-24 lost doors); (2) the final ring-saturation
gate is `MIN_RING_SAT = 0.15` (real frames measure 0.19-0.5 - thin frames on small maps sit just under the old
0.20, wm-14's green/blue doors were at 0.199/0.194 - junk is <= 0.08); (3) the frame colour comes from the ring hue
(`ring_hue_color`; no saturated pixel = rejected) and `recolor_name` keeps the Open/Closed state of the winning
template. Templates `Door-Closed-{Red,Green,Blue}`, `Door-Open-Red`, `Door-Open-Blue` (harvested from the wm-18/wm-32
legends, `_harvest/t015`, `t134`) and `Door-Open_Green` (the blue one hue-shifted; no green open door was found on any
map) all have the bar at the bottom; emitted names are the app's exact `Door-Open-Red`/`Door-Open-Blue`/
`Door-Open_Green` (underscore). kvm maps carry open doors only (their closed doors print as unframed tile art,
undetected). No neutral/grey door token exists on these maps (grey door hits were unframed tile art, dropped by
the saturation gate); the 2E catalog has no neutral door either (only other games' `*-Door-Neutral`).

**Statistics**: `src/generator/__analysis__/tokenStats.analysis.test.ts` (skipped unless `ZCB_ANALYSIS=1`; run
`ZCB_ANALYSIS=1 npx vitest run src/generator/__analysis__`) uses the real `tileZones`/`streetGraph`/
`boardEdgeMouths` and writes `scripts/missions/analysis-tokens.md`. The numbers are hand-copied into
`src/generator/placementStats.ts` (`PLACEMENT_RULES`, comments cite the analysis sections). Headline findings:
spawns ~2.3 Red/Blue/Green per board (flat in board size) plus one StartingSpawn, 93% on the board edge, 65%
at a street mouth, spread over 2-4 edges; starts are 89% on street and 48% on an edge and officially sit close to
spawns (avg 2.3 zones), so do not force a far start; exit 92% on the edge, avg 5.5 zones from the start; doors
sit on room walls (67% room|room, 29% room|street; the placer uses both), 56% of buildings have one (avg 2), rotation follows the wall axis.

**Library tokens**: `LibraryMission.tokens?` (`{tokenName,x,y,rotation,scale?,confidence}`) and `tokensPartial`
(always true) are merged by `build-library.mjs` for map-ready missions: spawns, StartingSpawn, start zone, exit,
closed and open doors, plus objectives/crates only with score >= 0.9. Coordinates are converted from the raw board frame
to library space (subtract the board's tile min, add the extra-board x offset); tokens outside every tile are
dropped with a review warning. Door art is rotated by +270 degrees (our Door-Closed art has its bar on the left at
rotation 0, the templates at the bottom). Printed sizes match `defaultTokenScale` closely (checked by overlay for
wm-05, wm-20, kvm-08), so no `scale` is set. `overrides.json` may carry `tokens` (replace, library coords),
`tokensDrop: true` (no tokens) or `tokensDrop: [indexes into tokens/<id>.json]`.
`libraryMissionToMission(lm, survivors, { includeTokens })` creates the PlacedTokens (default off; the wizard
toggle `libraryTokens` is default ON, persisted in settings - old saved settings get the default; Preview rows of curated
missions with tokens show a "partial tokens" hint).

### Token clamping and the dd-04 mall map

**Token clamping (final pass of `build-library.mjs`, `clampTokens`).** After every token source (detector, vision, `tokensAdd`, Classic fixes, reviews) and the
extra-map split, each map-ready mission's tokens are checked per map (main + every `extraMaps` entry, local coordinates). Footprint
(`scripts/missions/token-footprint.mjs`, mirrors `useFabricCanvas.ts` and `MapDiagramView.tsx`): the art's natural PNG size (header of the file in
`public/images/{tokens,objectives,survivors,zombies}`) x `token.scale ?? defaultTokenScale(name)` (assetManifest.ts overrides / generated scale / Car 0.35 /
Zombie 0.55 / 0.7, re-read by regex because plain Node cannot import the TS), centred on x/y, rotated clockwise, so the half extents are the rotated AABB
`(w|cos|+h|sin|)/2`, `(w|sin|+h|cos|)/2`; library world = 128 per tile. The footprint must lie inside the bounding box of the map's tiles AND the centre
must be on a tile (L shapes / holes: the nearest covered cell, clamped to the allowed range, is used). A token that sticks out is shifted by the minimum
amount; tokens already inside are untouched. Every move is a line in review.md "Token clamping". First run: 450 tokens moved, max 50.7 px (classic-a49's
Observation Tower / Extra Zone, which the detector placed outside the left edge), the rest 0.1-16 px; no systematic offset (overflow on all four sides in every
source - printed spawns/exits are centred on a board edge, so about half of them hang a few px over). Spawns on a board edge now sit exactly flush. A re-run
reports zero overflow; if you change the detector or add fixes, the pass keeps the guarantee. `librarySelector.test.ts`'s detection round-trip allows 6 px for this.

**dd-04 "A Shopping Experience" is map-ready.** `aliasTileName` (build-library.mjs) maps the printed Toxic City Mall codes `1M`..`8M` of 2E-box missions to the catalog
names `classic-toxic-city-mall-<n>M` (used for the raw tiles and for the "Tiles needed" comparison); the mission then lists materials `base` + `classic-toxic-city-mall`. The
transcription (`fanmade-32`) had the mall row in numeric order with no rotation; the printed map has 1M r270, 3M r270, 4M r270, 2M r0 left to right
(`overrides.json` `dd-04.tileFixes`, which rename 2M/3M/4M and set rotations; checked by rendering the tiles next to the sheet). Mall tiles are square like every other tile
(550 px art), no geometry change was needed. Tokens (no map picture was extracted, so no detector file) are hand-placed in `overrides.json` `dd-04.tokens`: start zone, exit,
5 spawns, 2 objectives + 2 crates (the legend says 8 + 8 but only these are drawn). Mall tiles have no zone/annotation data, so the generator tests exclude any mission with
`classic-` tiles (`connections`, `annotationJoins`, `edgeBuildingRule`, `mapGenerator`, `shapes`).

**Community missions had no tokens (fixed)**: the converter and the wizard were fine - the *data* was missing. `detect-tokens.py`
only runs on `raw/<id>.json` records that have `tiles` + `mapFile` (a cropped `work/<id>/map.png`), and only wm-* / kvm-*
had one. The 12 community missions rebuilt from the fan-made transcriptions (`dd-01..03`, `kvmgn-2a..2c`, `kvmgn-3a..3f`:
`extract.py` cannot read DD1-3 and handles one mission per PDF) had no map picture, so no `tokens/<id>.json`, so
`build-library.mjs` emitted no `tokens` for them: with `libraryTokens` on, kvm (16 missions) got tokens, kvmgn (9) and
dd (3 of 4 map-ready) did not. Fix: `scripts/missions/extract-community-maps.py` crops each mission's map from its PDF page (same
candidate search as `extract.py`) into `work/<id>/map.png` and writes `raw/<id>.json` = the *fan-made tiles the library
uses* + `mapFile/mapGrid/mapRect` (build-library never reads those raw files for tiles, only `boardFrames` for the
coordinate shift; `detect-rotation.py` now also accepts `kvmgn-*` and agreed with all 61 transcribed rotations), then
`ZCB_FAMILY_CAP=80 python -I scripts/missions/detect-tokens.py --no-report <ids>` and `npm run missions:build`.
**Do not run `extract.py` on DD1-3**: it would overwrite `raw/dd-01..03.json` with an empty-tile record.
`ZCB_FAMILY_CAP` (default 20): the number of stage-1 candidates kept per token family before the expensive full-resolution
pass. The faded DD maps lost half their doors at 20 (junk hits outranked the real, washed-out doors in the top 20), so the
community runs use 80; the committed wm/kvm detections were produced at 20 and left alone. Still without tokens: kvm-09 /
kvm-09 / wm-09 style `mapReady: false` missions (text-only, no placeable map). Tests: `librarySelector.test.ts`
("community library missions carry tokens") fails if any map-ready kvm/kvmgn/dd mission loses its tokens.

**Tile annotations**: faces with *approved* polygon annotations (`tile-annotations.md`) override the 3x3 data in
`edgesCompatible`, `doorSpots` and the token placer's objective/crate/start spots, via `src/generator/annotations.ts`;
without approved faces the generator is byte-identical to the 3x3 behaviour.

## Phase 5: richer procedural missions, balance, score, arc

- **New tokens** (`tokenPlacer.ts`, plan fields `openDoors/noise/trapdoors/explorations/abominations`, all optional):
  `Door-Open-Red` (same printed doorways and `DOOR_ROTATION` as closed doors, street-side weight 0.9 vs 0.1,
  placed after the closed doors and colouring, `BALANCE.openDoors.max` 3), `Noise Token`, `Zombie-Abomination`
  (street, >= 4 zones from the start, >= 2 from spawns), `Trapdoor` (street) and `Exploration` (room cell) - the last
  two are Pariz-box art, so the composer only offers them when a Pariz tile is in `allowedTiles`. Cars: Police Car
  then Pimpmobile (named by successfully placed index), allowed with >= 5 tiles and a 3x3 bbox OR >= 8 straight
  asphalt cells; doors keep 30 px from cars. All the "extras" use their own `rng.fork('extras')` stream and run
  after doors, so they never shift the older placements. Anchors: `anchorsOf(kinds)` uses approved annotation
  anchors (`car` with its rotation for cars; `street-corner`/`street-mouth` for noise, `street-corner` for
  abomination/trapdoor), replacing the 3x3 street cells of that tile only (fallback contract unchanged).
  Spawn/exit anchors are not used by the placer yet (spawns still come from `boardEdgeMouths`).
- **Rules** (`templates.ts`): `car-drive`, `car-keys`, `pimp-search`, `open-wide`, `forced-entry`, `decoy-lure`,
  `alarm-blare`, `sewer-hatch`, `dig-deeper`, `early-visitor`, `surprise-guest`. `RuleNeeds` gained `openDoors`,
  `noOpenDoors` (Boarded Up), `pimpCar`, `special`, `pariz`, `abominations`. `pickRules` now also checks the
  *reverse* exclusion (a chosen rule's `excludes` against the candidate's tags), needed for the car-state tags.
  Wizard toggles (settings `openDoors`, `abominations`, `specialTokens`, `campaignArc`, default on; old stored
  settings get defaults through `migrateSettings`).
- **Composer loop** (`composeProceduralMissionDetailed`): the map is built once; `attempt()` draws plan, objectives, rules
  and tokens up to `scoreAttempts` (6) times (attempt 0 uses the composer's own rng streams, later ones fork
  `retry-i`). An attempt is *invalid* when the placer reported a shortfall a rule depends on (`REQUIRED_SHORTFALLS`:
  car, open door, noise, abomination, trapdoor, exploration, doors, exit); the first valid attempt within
  `SCORE_TOLERANCE` of the target wins, else the closest valid one, else a "safe" attempt with every token-dependent
  option off. It returns `score`; `GeneratedSlot.score` carries it to the Preview.
- **Balance** (`placementStats.ts` `BALANCE`, numbers from `__analysis__/balance-stats.md`, regenerate with
  `ZCB_ANALYSIS=1 npx vitest run src/generator/__analysis__`). Measured (58 map-ready missions; only 2 library
  missions are easy so easy is extrapolated):

  | group | n | tiles | spawns | closed doors | open doors | objectives | rules | text: abom / car / noise |
  |---|---|---|---|---|---|---|---|---|
  | easy | 1 | 4 | 1 | 2 | 0 | 2 | 4 | 0 / 0 / 0 % |
  | medium | 24 | 5.6 | 2.3 | 2.7 | 0.3 | 2.5 | 6.3 | 21 / 63 / 25 % |
  | hard | 33 | 5.7 | 2.3 | 2.2 | 0.6 | 2.4 | 5.4 | 21 / 27 / 18 % |
  | 1-2 survivors | 8 | 4.3 | 2.0 | 2.9 | 0.3 | 2.4 | 5.8 | |
  | 3-4 survivors | 5 | 4.8 | 2.0 | 0.8 | 0 | 2.4 | 6.6 | |
  | 5+ survivors | 19 | 5.5 | 2.3 | 3.6 | 0 | 2.8 | 6.1 | |

  Spawns are flat between medium and hard in the data (official hardness rides on rules/abominations), so the
  designed `target` slope (1.9 / 2.4 / 3.0 spawns, abomination probability 0 / .1 / .3, open doors .2 / .3 / .6) is a
  deliberate extrapolation kept monotonic and tested. Survivor scaling: +-0.15 spawns per survivor from 4 (clamped
  +-0.6, stochastic rounding on its own fork, none at 4 so default-group output is unchanged), +1 objective with prob
  .35 at 5+ (medium/hard), 3->2 objectives with prob .4 at <= 2, `preferredTiles(s) = 5.0 + 0.27 (s - 4)` as a Gaussian
  weight (sigma 1.6) in `pickMapSize`/`pickMapShape` (only when `survivors` is passed).
- **`difficultyScore`** (`difficulty.ts`, pure): raw = 0.5 objective tendency + 0.5 rule tendency (tendency =
  `(medium + 2 hard) / (easy + medium + hard)` of the template's own weights) + 0.35 spawn pressure
  (`spawns * sqrt(4/survivors)`) + 0.3 per abomination (0.18 per surprise one) + exit distance + doors + board size;
  `score = 50 + (raw - 1.6) * 90`, clamped. Calibration by simulation (150 3x3 missions per cell, no re-roll,
  `difficulty.calibration.test.ts`, `ZCB_ANALYSIS=1`): 4 survivors easy 30.5 / medium 49.9 / hard 68.1 (sd ~25), 2 survivors
  32.6 / 55.0 / 73.5, 6 survivors 22.8 / 44.6 / 63.5, so the same mission scores lower for a bigger group. Targets
  30 / 50 / 70, tolerance 12; with the re-roll the means hug the targets (tests: ordering, |mean - target| < 14,
  re-roll beats no re-roll). Only random slots have a score (curated missions have partial tokens and no template ids).
- **Campaign arc** (`campaignArc.ts`, word lists in `templates.ts`): applied at *conversion* time in
  `slotsToMissions(slots, firstNumber, { seed })` / `slotsToCampaign` (not in the plan), so rerolls and the op log need
  no change; wording is seeded by `seed/arc/<index>/<mission name>`. The campaign opening is prepended to the first
  mission's intro (only when `firstNumber === 1`): `Campaign` has no free-text intro, the cover caption is a one-line stamp,
  and a new field would need booklet/UI work; the intro already travels with export and is editable. Random missions get
  a bridge ("Behind them lies <the Noun>, <outcome by previous difficulty>. <contact/horde lead>."); curated
  missions are never rewritten (official text; they can be the "previous" mission, named by title).
- **Fixture**: `annotation-fallback.json` was re-recorded on purpose (`ZCB_RECORD=1 npx vitest run
  src/generator/annotationFallback.test.ts`): cars now also appear on non-3x3 boards with >= 5 tiles and plenty of
  straight street, doors keep 30 px from cars (shifts a few door picks), and the test PLAN now exercises the new tokens.

## Titles and campaign text variety

`src/generator/titles.ts` builds procedural mission titles; one `TitleState` (`newTitleState(reservedTitles)`) is shared
by every procedural mission of a campaign (`planCampaign` creates it, `proceduralMission` passes it as
`ComposeOptions.titleState`, the composer calls `buildTitle(rng.fork('title'), state, {tags, tileExpansions})` after the
winning attempt, so the title fork never shifts maps/tokens and `annotation-fallback.json` stays byte-identical).

- **State**: lowercase content `words` used, `patterns` in order, `avoid` (patterns of the neighbours of a rerolled
  slot), full `titles` (curated library titles are pre-reserved, so a procedural title never equals a curated one) and
  `sentences` (intro/bridge sentences already used). `TITLE_FUNCTION_WORDS` (the, of, at, Job, Blues, Way, Out, Falls,
  Nothing, Left, ...) are structure and may repeat; every other word of a title is a content word and is never reused
  in a campaign while a fresh candidate exists (`pickWord` prefers candidates whose words are all unused; only when a
  pool is exhausted does it fall back to the whole pool, and a duplicate full title gets a Roman numeral as a last
  resort). Pools are sized so 15 missions never exhaust them (~120 nouns, 80 adjectives, 20 suffixes, 16 times, ~60
  openers, ~40 phrases).
- **Patterns** (12, `PATTERNS`): The Adj Noun, Adj Noun, `<Verb> the Noun`, Noun of the Suffix, Noun at Time,
  `Noun: Phrase`, No Way Through the Noun, Way Out of the Noun, Nothing Left in the Noun, Before the Noun Falls, Adj Noun
  Blues, The Noun Job. The least-used patterns are the only candidates (so each is used once before any repeats), never
  the previous title's pattern; objective tags boost matching patterns x4 (exit -> Way Out / Run for, hold -> Before the
  .. Falls, collect -> Nothing Left / The .. Job).
- **Relating to the mission**: place nouns are weighted by the share of tiles from each expansion (`THEMED_NOUNS`: fh
  barracks/motor pool, rio favela/boardwalk, pariz catacombs/bistro, zc rotunda/monument) and by the objective tags
  (`TAGGED_NOUNS`: fuel -> Fuel Stop, radio -> Radio Mast, rescue -> Shelter ...); leading verbs are themed by tag
  (`VERBS`), phrases too (`PHRASES`).
- **Reroll**: `rerollSlot` rebuilds the state with `titleStateFrom` from the other slots (names -> words, `patternOf`
  regexes -> patterns, descriptions -> used intro sentences) and forbids the neighbours' patterns. `patternOf` regexes
  must be kept in sync with the pattern builders.
- `titleNounOf(name)` (longest matching noun; used by `campaignArc.placeOf` -> "the Favela") now scans all noun pools.
  Noun words must not appear in the adjective/suffix/time pools and `ARC_HAVENS` must not contain a title noun
  (tested).
- **Intros and arc text**: `buildIntro(rng, tags, state.sentences)` and `missionBridge(..., used)` use `pickFresh`, so
  openers (24), situations (18), stakes (16), per-tag extras (2-3 each), outcomes (6 per difficulty), first-lead (3) and
  next-lead (9) lines do not repeat within a campaign. The arc's contact/haven/horde/goal are one per campaign by
  design (a recurring cast), not rerolled per mission.
- Tests: `titles.test.ts` (pools, patterns, 300 seeds x default / 8 procedural with all expansions / 15 procedural:
  no duplicate titles, no shared content word, no consecutive pattern; reroll; no repeated intro/bridge sentence).

## Community-inspired motifs, house rules, focus and presets

Motifs observed in Udo's 3D World Zombicide Mission Generator Hall of Fame (542 community missions), rewritten in original wording; nothing is copied.

**Objective templates** (`templates.ts`, all with consistent token deltas; tests in `motifs.test.ts`):

| id | kind | tokens | notes |
|---|---|---|---|
| `rescue-survivors` | main | n (2-4) Objectives of one colour = trapped survivors | free one with 1 Action in a Zombie-free zone, 5 Adrenaline; tags `rescue reward fixed-tokens` |
| `rescue-bluff` | main | n-1 of `{color}` + exactly 1 of `{color2}` | "shuffle them facedown in place"; the odd one means too late (Walker + extra Spawn step at the nearest Spawn zone); tag `bluff` |
| `stash-to-hideout` | main | 1 cache + 1 hideout Objective (two colours) | `{n}` (3-5) is a CARD count, so `fixedN` keeps big-board scaling off it; first card taken triggers an extra Spawn step (no coloured-spawn dependency) |
| `store-supplies` | main | 1 storeroom Objective | `{n}` cards to deposit, `fixedN`; shares tag `stash` (mutually exclusive with the previous) |
| `close-all-spawns` | finale | none (uses the spawns that exist: Starting Spawn always + coloured ones) | 'every other goal done, then 1 Action in a Zombie-free Spawn zone removes it; win when no spawn and no Zombie'. Tags `seal clear`, excludes `spawn` (seal-spawn/destroy-nest) and `kill`. Deliberately NOT tagged `spawn`, so the "non-Red colour" selection logic does not apply |
| `last-prize` | finale | 1 Objective | "after everything else take the X Objective (5 Adrenaline)" |
| `barricade-shelter` | finale | n (2-4) planks (Objectives) | the group names a shelter (the placer cannot guarantee the start zone is inside a building: only 8% of starts are rooms, so the wording does not depend on it); 3 Actions per entrance, shelter must have <= n entrances; excludes `exit` |

Machinery: `ObjectiveTemplate.colors: 2` consumes two colours (`TemplateParams.color2`, `{color2}` in `fillTemplate`); `fixedN` marks `{n}` as not-a-token-count (skipped by the big-board bonus). Tag `fixed-tokens` (rescue, bluff, stash, store, barricade) means the Objectives are not plain collectibles, so the rules that talk about *taking/holding* a coloured Objective (`keyed-door`, `alarmed-door`, `sealed-wing`, `heavy-load`, `trade-objectives`, `hidden-objectives`, `noisy-loot`, `exit-locked`, `car-keys`) exclude it. Not added (out of scope): fuel-a-marked-car, and "no spawning in the start building" is the generic rule below.

**Rules**: `spawn-budget` "Endless Tide" (needs >= 2 coloured spawns; closing/removing a spawn re-places a Red one on the farthest board-edge street zone, so the count stays; excludes `spawn`/`seal`) and `no-spawn-near-start` "Quiet Quarters" (non-Spawn-zone effects never add Zombies to the start zone or next to it; excludes `start`). `difficultyScore` needed no change: tendencies come from the template weights automatically.

**Determinism impact**: adding templates changes the weighted pools, so seeded procedural missions differ from before (unavoidable). `annotation-fallback.json` was NOT affected (fixed plan). Only `bigBoards.test.ts` needed a change: its 16-vs-9-tile spawn comparison used 8 missions per size and an expected gap of ~0.3 spawns, which went the wrong way by chance; N raised to 40. Empty `focus` / `houseRules` off are byte-identical to before (tested).

**Optional house rules** (`houseRules.ts`, setting `houseRules`, default off, checkbox in Map options): 12 templates (free search for a dead Fatty, spent re-roll items, pushing a crowd after >5 kills, replacement Abomination, search limit per round / per room (mutually exclusive), welcome spawn, free move after an Abomination, signature weapon +1, loot one card from the dead, no trading, stick together). 1-3 are drawn (0.35/0.4/0.25) from `rng.fork('house-rules')` after everything else and appended as separate special rules titled `Optional: <name>` (separate rules render well; a bullet list would run together because descriptions are single paragraphs). Everything else in the mission is identical with the option on or off.

**Focus and presets**: `GeneratorSettings.focus: string[]` (default `[]`) multiplies by `FOCUS_BOOST` 3 the weight of objective and rule templates carrying any focus tag (`focus.ts`, applied in `pickObjectives`/`pickRules`; a draw with an empty focus is unchanged). `presets.ts`: every preset = `BASE` (the Classic values of the fields it may touch) + its patch, so presets never leave leftovers; they never touch collection, survivors, length, seed, sources or tag filters. Themed presets set `mode: 'procedural'` because curated missions ignore the focus. Table: classic {} ; rescue (focus rescue, medium, doors); supply (collect/stash/fuel/supplies, cars); fort (barricade/hold/seal, ramp, abominations); escape (exit/timed); siege (4x4..5x5, hard, budget/spawn, abominations); houseRules (houseRules on, random curve). The preset row is at the top of wizard step 1; `activePreset` highlights the matching one. Settings migration: `houseRules` / `focus` need no version bump (older blobs lack the keys -> defaults; `focus` filtered to unique strings). Text keys `generator.presets.*`, `generator.map.houseRules` (en/es/fr); generated mission text stays English.

## Known gaps

- **Curated tokens are partial**: detected tokens are placed by default (wizard toggle); objectives drawn as art are
  missing, so legend/objective markers may be absent; the user finishes them in the map editor.
- Procedural maps use the 2E faces 1R..35V that have zone data. Zone grids are 3x3 approximations, and thin-strip streets blur room|street boundaries (doors are unaffected: they use the printed-doorway table); always
  eyeball the map.
- **Long-text curated missions get a tiny map.** The layout solver fits the map
  into whatever vertical space the text leaves; 9-tile missions with long
  intros/rules (wm-24, wm-34, wm-40) end up ~120-180 px tall on an A4 page
  (wm-24's map ends within a few px of the page edge). Not clipped, but cramped;
  fix by hand with the layout editor (`legend-layout-editor.md`) or by trimming
  text. Generated 2x2/3x2/3x3/4x2 procedural missions fit the page fine (checked
  on screen and with `emulateMedia('print')`).
- Rule descriptions render as one paragraph (`.rules .rule .description` has no
  `white-space: pre-line`), so imported "- item" lists run together inline.
- Remaining text-only / approximate missions and cross-check disagreements are
  enumerated in `scripts/missions/review.md` (regenerated by
  `npm run missions:build`): wm-17/18/32/45/46/47/50/52, kvm-09, dd-04 are not
  map-ready; kvm-07 and kvm-17 are approximate.
- Library tests live in `src/data/missionLibrary.test.ts`; generator tests are
  the `src/generator/*.test.ts` files.


## Wizard behaviour notes (seed, durations, group size, expansions)

- **Seed**: `saveStoredSettings` never persists `seed`; `loadInitialSettings`
  always starts with a fresh `randomSeed()`. `settingsStorage` also keeps the
  last *generated* seed under `zcb.generatorLastSeed` (`saveLastSeed`, written
  on each `generate()`); the wizard reads it at open as `previousSeed` and the
  dice/"Previous seed" buttons swap it with the current seed.
- **Settings versioning**: the stored blob carries `settingsVersion`
  (`SETTINGS_VERSION`, now 3). Below 3 a stored `mapShape` becomes `irregularShare` (`rectangular` 0, `irregular` 1, `any`/missing/invalid the 0.7 default). Below 2, a window still exactly 30-60 becomes
  the new default 30-120 (custom values untouched) and `'fanmade'` is filtered
  out of `sources`. `mapReadyOnly` already defaulted to off, so no migration.
- **Durations**: `composeProceduralMissionDetailed` takes `minMinutes`/
  `maxMinutes` and clamps its estimate to `[min, round(max*1.1)]` in every
  mode (hours mode additionally caps to the remaining budget in
  `campaignGenerator`). Library missions keep their real mean duration; the
  Preview flags `duration > maxMinutes`.
- **Group size**: `filterLibrary` no longer filters on survivors.
  `pickCurated` keeps only the candidates with the smallest
  `groupSizeDistance` (0 = fits or any size), so mismatching missions are used
  only once nearer tiers run out (then nearest first). Preview badge "Designed
  for N".
- **Expansion visibility**: `generator/expansions.ts` `contributingExpansions`
  = expansions with tiles in `TILE_ZONES` or a library mission needing them;
  computed in the wizard once the lazy library has loaded (library stays its
  own chunk).
- **Slot notes** are `{code, params?}` (`SlotNote`), translated via
  `generator.notes.*`; generated mission text stays English.

## Library mission review (phase 4: detector v2 + proposals/reviews)

- **Detector v2** (`detect-tokens.py`, `token-templates/`): new templates `Car-PoliceCar`, `Car-PimpMobile`, `Noise Token`
  (harvested from the legend icons, `_harvest/t022,t023,t244`); `Trapdoor`/`Exploration`/`unknown-Abomination` already existed. Car/Noise: 90 deg steps,
  min score 0.86. Detection was re-run on all 57 map-ready missions plus the 11 non-map-ready ones that have a picture + tiles.
  Result in the library (map-ready only): objectives 20 -> 53, crates 6 -> 29, cars 0 -> 22; doors/spawns/start/exit unchanged
  (all 57 existing files changed only by the added cars - the new run is a superset). Precision: all 24 car hits and all 102 objective/crate hits in the
  0.82-0.90 band were eyeballed on contact sheets (0 false positives), hence `TOKEN_WEAK_MIN_SCORE` 0.9 -> 0.82 in `build-library.mjs`
  (the detector's own floor, plus the ring-saturation filter). `Trapdoor` is kept from 0.85 (one hit, the wm-47 plaza grate).
  Cars: app art is nose-up 52x100 at 0.35 default, the printed card is ~0.39 tile long -> `TOKEN_SCALE` 0.48; rotation offsets
  `CAR_ROT_OFFSET` police +90 (templates face right), pimp mobile +270 (faces left). **Not imported**: `unknown-Abomination` (the
  app has only a standee art, no chit), Noise (none found on maps), Humvee (no template: no legend icon was found; the Opala car of wm-39 has no app token).
  The legend counts in `tokens-report.md` are only a rough yardstick: most `MISSING(...)` lines are counts quoted in the rules text
  (e.g. wm-01 "4 objectives", but its map prints none), so recall was judged on the debug images instead. Known misses: an objective
  or crate hidden under a sector overlay or another token (e.g. one crate bottom-left on wm-45), tokens printed as tile art.
  A tile-level read of the detector cost: ~70 s per mission single-threaded; 12 in parallel for the whole set ~45 min.
- **Proposals/reviews**: `scripts/missions/review/` + `src/data/missionReview/*` + annotator mission mode (see
  `tile-annotations.md`, "Mission mode") + `review/AGENT.md`. `build-library.mjs` order: raw -> cross-check -> overrides ->
  detected tokens (`libraryTokens`) -> **approved mission reviews** (`applyMissionReviews`, highest priority; `--include-reviewed`
  also takes `reviewed`) -> proposals writer (`--proposals`). An applied reconstruction sets `mapReady`, `tokensPartial: false`, confidence 1,
  re-derives `materials`; invalid or stale ones are only reported (`review.md`, "Mission reviews applied" section appears only when
  something was applied; the old "mapReady = false" lines for a now-approved mission stay in `review.md` because they are written from the raw data).
  Half-cell tile offsets are allowed in reconstructions (`LibraryTile.gridX` is already a plain number) but the generator's
  grid code has only been exercised with whole cells for library missions - check a half-offset mission in the wizard when the first one is approved.
- **AI pass on the 12 text-only missions** (all proposals `proposed`, nothing approved): wm-17 mislabelled tile fixed (3R -> 4V rot 0),
  wm-52 1R -> 1V, wm-47 1R rot 90 -> 270 (unsure), wm-18/32/45/46 and kvm-07 confirmed as they are (kvm-07 now a full 9-tile pyramid),
  kvm-17 floors 2/3 unverified, wm-50 (map-ready since the Squid Game tiles were added), kvm-09 (Into the Shadows F tiles) and dd-04 (Mall 1M-4M exist only
  in the multi-game manifest as `classic-toxic-city-mall-*`) cannot be reconstructed with the 2E tile names. Details are in each proposal's `notes`.

## Exterior / interior doors (token placement)

`doorSpots.ts` classifies every printed doorway: **exterior** (room <-> street/open ground; closed by default) or **interior**
(room <-> room/corridor, seam doorways included; open by default). Border doorways probe the zone behind the wall
(annotated neighbour polygons first, 3x3 cell otherwise); the old code treated open ground behind a border door as "room" -
fixed. `tokenPlacer.ts placeDoors`:

- neutral `Door-Closed-Red` only on **interior** doorways (an exterior one is closed already: a token would be redundant);
- `Door-Open-*` only on **exterior** doorways (never on an interior one, which is open already);
- coloured key doors (Blue/Green closed) go on any doorway of an objective-holding building, weighted exterior 0.79 /
  interior 0.21 (official: 26 of 33 coloured doors are building entrances) - a key lock on an entrance is meaningful even
  though it is closed anyway, so they stay allowed there;
- the old "every objective building gets an entrance door" requirement is gone (entrances are closed by default).
- `tryPlace` enforces the invariants itself (tested over 150 seeds: `tokenPlacer.test.ts`), the composer only requires
  >= 2 doorways for door rules; `doors` is a shortfall only when interior doorways exist and nothing could be placed.
  Exploration tokens now also keep the usual 46 px from cars (latent bug exposed by the new seeds).

Official split (`analysis-tokens.md`, "Doors"): CLOSED 93 interior / 42 exterior / 3 outside|outside; OPEN 29 exterior / 0
interior (matches the rule exactly); Red closed 86 interior / 16 exterior, Blue+Green closed 26 exterior / 7 interior.
`PLACEMENT_RULES.doors.split` / `.colouredSides` hold them. Generated (300 mixed-difficulty 3x3 missions): 58% have door
tokens, 2.8 Red interior + 0.36 Open exterior per mission, coloured doors 10 exterior / 5 interior, doorway spots per map
13.0 exterior / 10.9 interior, 0 invariant violations. Door-token availability on Fort Hendrix / Rio / PariZ maps dropped
(55 / 18 / 17 of 100 maps get a Closed token, was 100 / 69 / 71) because their art has few interior doorways; door rules
still appear there (exterior doors are closed by default).

Rule texts (`templates.ts`): "Doors Left Open", "Boarded Up" ("Every closed door ... building entrances included ... Open
doorways stay open"), Colour-Coded Lock / Alarmed Door / Sealed Wing ("Other closed doors open normally"), Barricade, Left
Wide Open and Broken In now talk about *closed doors* and *open-door tokens*, never "all doors start closed". The difficulty
score's door terms are unchanged (comment explains the new meaning); recalibration table: easy 28.8 / medium 50.1 / hard 70.0
(was 30.5 / 49.9 / 68.1). Wizard door note reworded (en/es/fr). `annotationFallback.json` was re-recorded on purpose.

## Vision-read tokens and the text-only missions (token completeness pass)

Complaint: curated missions (Kvm07, WM9...) lacked tokens printed on the official map. Causes: the detector only knows its
templates (no free-angle cars, ringed zombie markers, faded DD prints) and build-library keeps objectives/crates only at score
>= 0.82; wm-09's PDF is one raster (no map crop, detector never ran); kvm-07 and others were `mapReady:false`.

Fix = reviewable data, not hand-edited output: `scripts/missions/tokens-vision/<id>.json` (tokens read by eye from `token-grid.py`
overlays; format and merge rule in `tokens-vision/README.md`, merge = `mergeVision` in `build-library.mjs`, dedupe within 0.3 tile
of a same-kind token). New overrides: `tileFixes` (per-tile name/rotation/confidence/faceMismatch + `why`, applied to raw tiles before
the map-ready checks, used after `tile-correlate.py`/overlay verification) and `skipFanmade` (kvm-17). `build-library.mjs --geometry`
writes work/geometry.json for the overlay tools; `extract-wm09-map.py`, `extract-kvm17-floors.py` crop the missing maps. Library tokens
now also include `Zombie-*` markers and `Surprise Spawns`.

Outcome: only kvm-09 (F tiles) stays text-only (dd-04 became map-ready later, see "Token clamping and the dd-04 mall map"). wm-17
(3R was really 4V r0), wm-18, wm-32, wm-45, wm-46, wm-52, kvm-07 (AI-verified, user-approved) and kvm-17 (3 boards, floors 2-3 as
`extraMaps`) are now map-ready. `missionLibrary.tokens.test.ts` asserts start + spawn and coloured objectives per map-ready mission
(documented art-only exception lists). Caveats: zombie-marker types guessed from ring colour (noted per file); wm-46's open-field joins
fail the connector/building rules (listed as known in those tests); shapes.ts gained wm-17/18/52.

### wm-50 The Squid Trials and the `sg` expansion

wm-50 is map-ready (tiles 8V r180, 5V, 36V, 37R, 38V, 39R; `overrides.json` `tileFixes` fix the unknown/misread names, confidences from
`tile-correlate.py`; materials `['base','sg']` via `expansionsFromMaterials` matching "Squid Game"). Its 30 tokens are in
`tokens-vision/wm-50.json` with every detector hit dropped: each printed token is an image object on PDF page 2, so
`page.get_image_rects(xref, transform=True)` gives the exact centre and clockwise angle (map rect 44.68,321.32 510.13x340.09 pt =
3x2 tiles of 170.04 pt; door art +270; the vector Survivor Starting Zone comes from the detector). The 6 red objectives include the facedown White one.
`sg` appears in the wizard's expansion list because a library mission needs it; WM50 is only selectable when `sg` is owned. The sg
tile faces are `LIBRARY_ONLY_TILES` (not in the procedural pool).

## Adapted missions (`udo`)

Source `udo` holds missions adapted from the 542 sheets of Udo's 3D World Zombicide Mission Generator Hall of Fame
(https://udos3dworld.com/ZombicideMissionGenerator/HallOfFame/). The app is open source and non-commercial; each adapted mission keeps the
original's map and idea and credits the sheet, but the text is our own rewrite (setup the sheet left implicit, explicit counts, car rules, ordered
objectives, survivors, difficulty, duration). Nothing of Udo's is committed: no sheet images and no raw extracted text (those stay in the
git-ignored `scripts/hof/`, see its README); the committed data are our transcription of the map (tile cell + rotation, token positions) and our text.

* Data: `scripts/missions/adapted/udo-NN.json` (`id`, `code` `UDO-NN vN`, `title`, `author` "Udo's 3D World Zombicide Mission Generator", difficulty,
  survivors, duration, intro, objectives, specialRules, `tags`, `reference {url (original sheet jpg), version, note}`, `map.tiles[] {tileName, col, row,
  rotation, score}` (score = correlation with the sheet, provenance only) and `tokens[] {tokenName, x, y, rotation, scale?}` where x/y are in tile units of the
  whole map, 0,0 = top-left corner, so library px = unit x 128 and rotation is the app's own clockwise token angle - no door/car offsets).
* `build-library.mjs` (block "adapted missions", after the extra-map split) validates (catalog tiles, one box per physical tile number, no shared cell,
  tokens on a tile, known token names; a failure is a `review.md` warning and the mission is skipped) and emits `source: 'udo'`, `mapReady: true`,
  `tokensPartial: true`, materials from `tileExpansion`, tags `adapted` + motif and the `reference`. They have no review proposals
  (`missionReview.test.ts` counts the non-udo missions) and are skipped by the "official joins" statistics.
* Versioning: `code` carries the adaptation version (`UDO-01 v1`) and `reference.version` the same; bump both when the rules or map of an adapted mission
  change. The sheet URL is the only link to the original.
* Map transcription (`scripts/hof/map-from-sheet.py`): sheets draw the official tile art at 250 px per tile starting under the title, so the map rect is
  found as the non-white block, cut into 250 px cells and each cell correlated (inner 60 %, grey, 96 px, like `tile-correlate.py`) against all 2E faces
  (1R-35V) in 4 clockwise rotations with a one-box-per-tile-number assignment. Scores are 0.75-1.00 (0.38-0.67 on a few dark or faded cells), margins to the
  runner-up 0.22-0.74; cross-checked against the sheet by eye and its "Needed Tiles" list.
* Tokens (`scripts/hof/sheet-tokens.py`, `sheet-grid.py`): the sheet prints the app's own token art 1:1, so template matching at scale 1 in 4 rotations
  finds spawns/start/exit/objectives/cars (0.9-0.99) and doors (0.72-0.74, per-kind cut-off); every sheet was checked on a coordinate overlay and doors hidden
  under cars or panels were added by hand. Survivor/zombie icons and items drawn only as tile art are not placed.
* Interpretation: red-dashed black tokens = Objective-Red (survivor spots / building materials), coloured dashes = Objective-Blue/Green, red squares =
  Door-Closed-Red, the numbered red skull = Spawn-StartingSpawn, cyan skulls = Spawn-Blue (inactive until a rule activates it). The sheets' "hidden spawn
  cards on unrevealed tiles" mechanic is dropped: all printed tiles are on the table, every red spawn is active, only blue ones wait for a trigger.
* Known caveats: the generator that made the sheets does not check street/building seams, so udo-02 (23V|2R, 24R|3V) and udo-07 (17R|16R) have joins the
  connector rule rejects (listed in `connections.test.ts` `KNOWN_BAD`; `annotationJoins.test.ts` / `edgeBuildingRule.test.ts` skip `udo`). The barricade
  missions (udo-03, udo-08) define the entrances as the doors / open doorways of the building with the green marker (udo-08: the 5 door tokens of the two joined
  buildings); for udo-03 the doorway list was not derivable from the tokens alone. udo-05 has no start token on the sheet where a portrait sits half hidden
  under the blue spawn panel; a Survivor Starting Zone was placed there. The map of udo-05 and udo-08 comes from faded sheet renders.
* Wizard: 5th entry in `SOURCES`, default ON (`DEFAULT_GENERATOR_SETTINGS.sources`); `SETTINGS_VERSION` 7 appends `udo` to a stored `sources` list from an
  older blob (version < 7); a later untick persists because the blob is then saved as v7. Labels `generator.source.udo` (en/es/fr).
* Skipped candidates: "Last Family" (20260814065156163997) lists 2e-7R twice (impossible with one box); near-duplicate "A new / Our last Family" rescue
  sheets; "The end of our Journey" (dogs as survivors: no dog tokens); no "food" motif exists among the supported-tile sheets.

## Classic missions (`classic`)

152 community-made (fan) missions for Zombicide 1st edition ("Classic"), collected on boardgamecompendium.com and credited to their designers (the site's own "Official" tag / `is_official` flag is not authoritative and is ignored), are
imported as source `classic`. Third-party files: they live in the git-ignored `references/missions/classic/<box>/classic-<id>/{mission.pdf,page-N.webp,meta.json}`
(see `references/README.md`) and are only read by the offline scripts (always `python -I`). Nothing of them is committed except the derived `raw/classic-*.json`
and the generated library. Wizard source `classic`: **default OFF**; its missions are only admitted when the Classic boxes are owned (see "App side").

### Pipeline

```bash
python -I scripts/missions/extract-classic.py            # text -> scripts/missions/raw/classic-<id>.json (+ classic-manual.json)
python -I scripts/missions/classic-map.py [--debug] [--dry] [classic-a09 ...]   # tiles -> same raw record; --debug writes scripts/missions/work/classic/<id>/{debug,map}.png
npm run missions:build                                    # raw + overrides -> missionLibrary.generated.ts + review.md
```

* `extract-classic.py` (PyMuPDF): reads text lines with font information. Roles: heading fonts (`OBJECTIVES` / `SPECIAL RULES`), `GorriSans` = intro, bold
  run after a bullet = rule title, `1–` numbered lines = ordered objectives, `Tiles needed: 1B, 2C & 5C (x2)` (also the "You will need the following tiles..." form) ->
  `tilesNeeded` (+ `tilesCounts` for `(xN)`), legend/condensed fonts ignored. Survivors/duration come from the printed header line (`6+ SURVIVORS` ->
  min 6, max 6; `4+` -> 4..6), the title/difficulty label/designer from `meta.json`. U+FFFD, ligatures and soft hyphens are repaired. Some rules are printed without a
  bold name: they get an empty title (the booklet prints only the description).
* `classic-manual.json` holds hand transcriptions: the 12 PDFs without a text layer (a01-a08, a16, c06, c07, c18) are **blank** (only `page-N.webp`
  carries the mission), so text was transcribed from the page images and the map rectangle (`mapRect` = `[page, x0, y0, x1, y1]` in webp pixels) was measured by
  hand; e08, e12 and ce05 are text-layer PDFs whose layout the parser cannot read (patched, `transcribed` note in the raw record).
  **`verifiedMap`** (29 missions: a23 a24 a32 a38 a39 a40 a43 a44 a46 a49 a52 c04 c36 c40 c45 c46 c47 c54 c61 ce01 ce04 ce05 cp-sc cp-tlw e03 e08 e11 xh01 zf07) is the
  hand-verified map override: `{page, rect:[x0,y0,x1,y1] (page-N.webp px), grid:[cols,rows], cells:[[code,col,row(,rotation)]], render:'pdf'|'webp', boards:[{page,rect,grid,at}]}`.
  The human reads the map block, the grid and the tile of every cell from the page picture + the printed tile-id diagram (the map may sit on ANY page - ce05 p2, ce01 p2,
  cp-sc p8 - and the diagram may be rotated/flipped against the map, a44 = 180 degrees, zf07 left board = 90 degrees); `classic-map.py` then only measures the rotation per
  cell (4 clockwise rotations, optional 4th cell element forces one) and writes the tiles with `confidence: 1`, `verified: true` (real score kept in `score`). `build-library.mjs`
  exempts such a record from the 0.6 floor and from the printed-list equality / no-list checks (the physical-tile, shared-cell and catalog checks still apply). Several
  `boards` (c04 two floors on two pages, ce04 two floors on one page) are cropped separately and pasted side by side with one empty column between them (`at`), exactly like the
  library's extra-board convention; the token detector reads the same stitched picture (`classic-map.py stitch()`), so token coordinates equal tile coordinates. Corrections
  found this way (the printed list was wrong or incomplete): ce01 prints 1P but the map has 11P; e03 prints 2B but the map has 6B; e08 prints 4D but the map has 4B; c36 adds 18P,
  c40 adds 16P, cp-sc adds 7B, cp-tlw adds 5C/5E/7B; ce05's diagram "5P" is the base tile 5F; a46 (5R/7V separate board) and zf07 (two missions joined) are laid out as one grid (gap < 0.1 tile).
  To fix a Classic map: edit its `verifiedMap`, then `extract-classic.py classic-<id>`, `classic-map.py --debug classic-<id>`, `detect-classic-tokens.py --debug classic-<id>`, `npm run missions:build`.
* `classic-map.py`: map blocks = the page's big raster images (and unions of touching images: some maps are stitched from pieces), clipped to the page. For each
  block and each grid hypothesis (cols x rows, square cells, `cols*rows` = number of printed tiles .. +4 holes) the block is rendered at 250 px per tile and
  every cell is scored against every printed face in 4 clockwise rotations. The score is a **patch-wise trimmed correlation** (4x4 grey patches of the inner area,
  mean of the best 65 % of the textured patches) after a small offset search (`matchTemplate`, +-28 % of a tile): a plain whole-tile correlation drops to 0.2-0.3 as soon as a car, door
  or objective token covers part of a tile, the trimmed one stays at 0.85-0.99. A second pass (only when the best fit is < 0.8 or a tile < 0.6) re-scores the three best-looking blocks with
  the art allowed 0.87/1.15/1.3 x the cell pitch (a few maps draw the tiles larger than the grid). The Hungarian algorithm assigns every printed tile to one cell; a grid cell left over
  is checked against all other faces of the mission's boxes (accepted at >= 0.75, flagged `tilesNotPrinted`, so the library tile-list check fails). Output tiles carry
  `score` (raw), `margin` (to the runner-up rotation / face) and `confidence` = score; `mapDetection` the mean.
* `build-library.mjs`: `TILE_NAMES` also takes the generated `classic-<expansion>-<code>` ids, read as text from `src/data/gameManifest.generated.ts` (codes are unique
  across the five boxes, so printed `2B` -> `classic-base-2B` is never ambiguous; an ambiguity throws). `materials` = `classic-base | classic-prison-outbreak |
  classic-toxic-city-mall | classic-rue-morgue | classic-angry-neighbors` (`tileExpansion()`), derived from the printed tile list (also for text-only missions), else from
  the "required boxes", else `classic-base`. mapReady = the usual rules, **confidence >= 0.6** (raw correlation: wrong faces score <= ~0.4), the physical-tile rule below and the tile list equal to
  "Tiles needed" (a mission without a printed list is never map-ready). Verbatim text is kept like the kvm fan missions. Tag `classic`. Arcs: Bob's Campaign (a42-a44,
  `classic-bobs-campaign`) and A Taxi Saga (a49-a51, `classic-taxi-saga`); the other `is_campaign` pages (Gaming Nights, Arson, Boomtown, Switch City...) are stand-alone single missions.

### Tokens (`detect-classic-tokens.py`)

All 152 Classic missions are map-ready and carry tokens (none is text-only). Sibling of `detect-tokens.py`, but the Classic pages print the **same art the app ships**
as Classic token art, so the templates are `public/images/{tokens,objectives}/classic-*.png` themselves (no legend harvesting) and the best match's rotation is directly
`PlacedToken.rotation` (no door/car offsets as for 2E).

* **Names (decision)**: Classic missions use the **Classic token names** (`classic-base-Spawn-Point-Red/Blue`, `classic-extras-Starting-Area`, `classic-base-Exit`,
  `classic-base-Door-{Neutral,Blue,Green}[-Open]`, `classic-base-Objective-{Red,Blue,Green}`, `classic-base-Car-{Police,Pimpmobile}`; prison/rue-morgue/toxic art for their
  expansion tokens: Spawn-Point-{Green,Violet,White,Yellow}, Door-{Violet,White,Yellow}[-Open], Objective-{Violet,White,Yellow}, Switch-*, Car-{Taxi,Hippiemobile,Muscle-Car},
  `Spawn-Locator-1..6`, `Event-Trigger-Question`, `Door-Pink`, `Objective-Pink`, `Barricade-Complete`, `Mall-Door-Closed`). Reason: the booklet legend (`TokenLegendBox`) shows the token's
  own image + its `tokens.names.*` label, so the legend icons are exactly the ones printed on the Classic page (a 2E `Spawn-Red` or `Survivor Starting Zone` would show different art on a
  Classic map); all these ids exist in `GENERATED_TOKENS` / `tokens.names` (en/es/fr) and `tokenImageUrl` resolves their folders. The only 2E-free gap is the green zombie spawn: the sole
  Classic green art is the prison one, used on every box. Expansion art is only matched on missions whose tiles come from that box (`allowed()`).
* Matching: map block rendered at 400 px/tile (PDF) or native (blank-PDF webp missions) **plus a 0.25 tile margin** (start areas / spawns print on the border); per-page token-size factor `g`
  (`calibrate()`: printed tokens are not the same fraction of a tile on every page, a41 is 1.25x) then multi-scale / 4-rotation (cars 15 degree) normalised correlation per kind with floors
  (spawn .62, start/exit .70, door .76 / open .72, objective .74, car .61, mall door .66, switch .74, locator/trigger .72, barricade .80), a mean-colour guard, a bright-ring guard for white
  doors, and NMS where a token printed ON a car or pile does not suppress the car. Border slivers (spawn zones cut in half by the picture edge) are found by a colour-run pass
  (`sliver_spawns`, score 0.6, rejected next to objective piles) and small start areas by a second scale search.
* Output `tokens/classic-<id>.json` (board frame, 128 px/tile, `score`, `kind`, `sizeFrac`, `scale`); `build-library.mjs` reads it through the normal `libraryTokens` path (`classic-` names are always kept, no
  rotation offsets, edge tokens get a 0.12 tile slack in the on-a-tile check). **Scale = the printed size** (`scale` in the file; spawn ~0.18, door ~0.15, objective ~0.18, start ~0.135, car ~0.2)
  rather than the manifest default, which is ~1.5-2.3x larger than the printed tokens; change `scale` in the detector if the map looks too fine. Rotation of spawns/doors follows the print (0/90/180/270).
* Full run ~30 min (`--debug` overlays in `work/classic/<id>/tokens-debug.png`); `--patch` re-does only the cheap extras, `--only=car,door` re-does kinds.
* Result: door 906 (Neutral 660 + Open 115, Blue 38, Green 35, ...), objective 667 (Red 555, Blue 45, Green 37, prison/pink 30), spawn 515 (Red 416, Blue 59, prison colours 40) + 66 locators, start 124, exit 78, car 104,
  mall door 53, event trigger 31, switch 32, barricade 12. Every map-ready mission has tokens; start area missing only on a17, a23 (rule: no starting area on the map), c23, c35, ce03 (none printed on the map, checked by eye) and no spawn on a02, a40 (numbered
  spawn markers only); 46 missions print no exit. Tests (`classicMissions.test.ts`): tokens present, start + spawn (with those exception lists), names in the Classic manifest, inside the map +-0.2 tile.
* Accuracy: all 104 car hits and the 48 lowest-scoring spawn/exit/start and 64 lowest-scoring objective/door/switch hits were viewed on contact sheets (no false positive left after the fixes below);
  full overlays viewed on a03 a09 a12 a15 a21 a28 a41 c02 c07 c14 c20 c23 c35 c37 c41 c42 c43 c52 ce03 cp-gn3 e04 r01 xh02. Fixed during review: spawn slivers on objective piles (cp-gn3), white-door junk on grey
  road (ring guard), Mall-Door-Open matching cell doors (template dropped), cars hidden by NMS under objectives.

* **Hand fixes (`scripts/missions/token-fixes/classic-<id>.json`)**: the detector is never edited by hand; corrections are `add` / `remove` / `replace` lists applied by `build-library.mjs`
  (`applyClassicFixes`, end of `libraryTokens`, after tokens/vision/overrides) so they survive detector re-runs. Units = library world units (128 per tile, origin = top-left of tile (0,0),
  the `x`/`y` of `tokens` in the generated library; multi-board `verifiedMap` missions use the same stitched frame). `remove`/`replace.from` match the nearest token of that name within 0.3 tile
  and the **build throws if nothing matches** (stale fix), as it does for unknown token names or an add outside the tiles; missing `scale` = median detector scale of that token name. Fixed tokens have
  confidence 1. Format, valid names and what they look like: `scripts/missions/token-fixes/README.md`. Review tool: `python -I scripts/missions/token-review.py classic-a03 ...` writes
  `work/token-review/<id>.png` (page map left, app tile-art render with the current final tokens right, grid in tiles/units) and prints the token list; rebuild with `npm run missions:build` first. Test:
  `classicMissions.test.ts` (fix files reference known missions / token names). Reviewed so far: a03 (second car added), a40 (note only).

### Physical-tile rule (derived from the data)

Printed lists show which faces never share a mission; as a perfect matching it gives:

* **Zombicide (base)**: nine double-sided boards `1B/3B`, `1C/3C`, `2B/6B`, `2C/6C`, `4B/5B`, `4C/5C`, `4D/5D`, `4E/5E`, `5F/7B`. B/C are *not* faces of one board (A1 prints 1B and 1C together).
* **Rue Morgue / Angry Neighbors**: double-sided by number like 2E (`3R`/`3V` = one board).
* **Prison Outbreak (1P-18P) and Toxic City Mall (1M-8M)**: single-sided, every code is its own board (no co-occurrence matching exists).
* A tile printed `(x2)` (E6: 2M, 8M; XH2: 6P, 11P) really appears twice and is allowed to repeat. Tiles listed twice in a malformed list (A38 "8V 7V") are deduplicated.

### App side

* `LibrarySource` has `'classic'`; `src/generator/expansions.ts` `CLASSIC_EXPANSIONS` (ids above, labels reuse `games.classic.expansions.*`). The Collection step lists a
  separate "Zombicide 1st edition (Classic) boxes" group (only when the library has missions for them), not owned by default and untouched by the Core/All presets; `filterLibrary` needs
  every material owned, so Classic missions need the right boxes ticked. `SOURCES` has `classic`; `DEFAULT_GENERATOR_SETTINGS.sources` is unchanged and `migrateSettings` keeps it when stored.
  Locale keys `generator.source.classic`, `generator.collection.classic(Help)` (en/es/fr).
* The procedural generator stays 2E only (`TILE_ZONES` has no Classic data; `eligibleProceduralTiles` ignores the Classic ids). `libraryMissionToMission` works unchanged: Classic ids render in the editor through `tileImageUrl`.
* Tests: `src/data/classicMissions.test.ts` (also the printed tokens).

### Result

152 raw records (140 text-layer PDFs, 12 transcribed from page images). **All 152 map-ready, 0 text-only**: 123 by tile-art correlation (102 with every tile >= 0.8, 25 in 0.6-0.8 - checked by eye on a05, c03, a18, e10: layouts right, low scores come from police cars / doors covering the tile) and 29 hand-verified (`verifiedMap`, see above; they were rejected by the automatic read because of wrong map blocks on multi-page / multi-board / rotated-diagram pages, tiles under tokens or rubble scoring < 0.6, or a printed list that does not match the map). Verified tiles under big tokens still score low (a40 9V, a46 9R, c47/c54 8M, e11 3C, xh01 4D, zf07 5P ~ 0.2-0.5): their rotation was checked against the other three rotations and the street edges. Six missions print no
duration ("Special") and default to 60/60 min with a review warning. `review.md` lists every reason.

### Known gaps

* Printed tokens that have no Classic art or no detector yet: prison cell doors (neutral/green striped strips), Toxic City Mall double doors / rubble / toxic zombie standees, tents, helicopters, noise, observation tower, the faded striped "zone" areas, and the orange numbered circles (spawn order, custom rules). Cars sitting under an objective token can score below the car floor (a03 finds 1 of 2).
* Classic maps that do not fit a regular grid would be marked `mapReady: false`; none is left (multi-board pages are stitched via `verifiedMap.boards`).

## Shortened texts (`scripts/missions/shortened.json`)

Library missions whose text did not fit ONE booklet page (the text flow of `print.md` then adds "NAME (continued)" pages) have a
hand-condensed `intro` / `objectives` / `specialRules` in `scripts/missions/shortened.json` (keyed by id, same shapes as
`LibraryMission`; any of the three may be omitted). `build-library.mjs` applies it after the text clean-up and the `overrides.json`
fields and lists every shortened mission with its before/after character count in `review.md` ("Shortened texts"). `raw/*.json`
stays verbatim, so a re-extract never loses or silently reverts the shortening; rule titles are written without the final period
(the app re-adds it). Shortening keeps every rule, number, token colour and objective order, drops flavour first, merges duplicated
rules (the campaign-chapter PDFs repeat "Each Objective gives 5 experience points" and the car rules per stage) and removes parser
debris (truncated rules, stray tile lists). Edit this file, not the generated TS.

Measured on the Classic source (the only one that overflowed at the default settings, A4, 1 column pair): `classic-a06`, `c50`, and the
campaign chapters `cp-ars`, `cp-bt`, `cp-gn1..5`, `cp-sc`, `cp-tlw` and the tank supplement `zf07` (12 missions, 1-3 continuation pages
each). All wm/kvm/kvmgn/dd/udo/fanmade missions already fit. After shortening no mission has a continuation page; they all keep
their map on its own page (the page is full of text), a handful of the biggest ones (`zf07`, `cp-bt`, `cp-tlw`) sit within a few
percent of the limit, so adding text to them brings the continuation page back.

**Re-measuring** (`scripts/missions/measure-pages.mjs`, needs the dev server and a temporary `npm i --no-save playwright`): it loads
every library mission into campaigns of 25 via `window.__campaignStore`, waits for the text flow and prints the ids whose
`.mission-page-row` list contains `data-text-page` rows (`cont > 0`). The JSON also holds `sum`, the total measured block height:
a mission fits when its blocks pack into two columns of `297mm-margins-20px` each (~942 px per column on A4, ~1880 px in total, and
block-by-block packing wastes some, so aim for `sum <= ~1800`). Char counts are a poor proxy (heights are not linear in characters:
many short rules cost more than one long one), always re-measure.

## Text review (`scripts/missions/text-review.json`)

Corrections found by comparing every library mission's text with its source sheet (70 missions). Keyed by mission id:
`{ why, intro?, objectives?, objectivesOrdered?, specialRules? }` plus a top-level `_comment`. Every present field is the **full
final value** for that mission (not a patch): `intro` / `objectives` / `objectivesOrdered` are replaced, `specialRules` is replaced
wholesale (titles pass through `tidyRuleTitle`, so no final period). Apply order in `build-library.mjs`: raw -> text clean-up ->
`overrides.json` -> `shortened.json` -> `text-review.json`, so a review entry wins over both of the others for the fields it names (and
`missionLibrary.shortened.test.ts` skips fields a review entry overrides). Unknown ids only warn on the console; each applied entry is
listed in `review.md` ("Text review") with its `why`. `raw/*.json` stays verbatim; edit this file, not the generated TS.

Text-review runs after `cleanText` (which repairs U+FFFD), so it can reintroduce replacement characters: `build-library.mjs` now throws (naming mission id and field) if any U+FFFD survives in title/intro/objectives/rule text after this block, and `missionLibrary.test.ts` asserts the same. Campaigns already saved/imported with U+FFFD are repaired on load by `src/data/textRepair.ts` (`repairCampaignText`, called from `loadCampaign` and `parseCampaignJson`).

Bug classes it fixed: bold objective lead-ins and whole rules dropped by the PDF text layer; `objectivesPreamble` text that the app never
shows; rules parsed as objectives (and objectives as rules); truncated sentences; lost dice / stat icons (die-face and range/dice/damage
icons vanish from the text layer, so the numbers were rewritten in words); and "do these in any order, then exit" objectives, which are
expressed in the objective wording because `objectivesOrdered` is per mission, not per objective.

Entries must still fit ONE booklet page (see "Shortened texts" for re-measuring). After this pass `classic-zf07` overflowed and was
condensed in the review entry itself (the `Targeting` rule was merged into `Tank Shells`); all 76 measured missions (the 70 reviewed plus
the 12 condensed ones) have no continuation page, the tightest sitting at `sum` ~1760-1810 (`cp-bt`, `cp-gn1`, `zf07`, `c54`, `cp-tlw`, `cp-gn5`).

## De-hyphenation (final text pass)

PDF line-break hyphens ("Objec-tive", "Zom-bies") and ligature gaps ("fi rst", "seri ous") survive in `raw/*.json`. The last text step in
`build-library.mjs` (apply order: raw -> text clean-up -> `overrides.json` -> `shortened.json` -> `text-review.json` -> de-hyphenation, over
intro, objectives and rule title + description of every mission incl. adapted ones) joins `word-frag` / `word- frag` when the joined word occurs as
a standalone word elsewhere in the corpus or in `DEHYPHEN_ALLOW`, unless the hyphenated form is in `DEHYPHEN_DENY` (real compounds such as `re-roll`,
`ka-boom`); `SPLIT_PAIRS` lists known ligature gaps. Every change is listed in `review.md` ("De-hyphenation"); audit it after adding missions
and extend the deny/allow lists instead of hand-editing generated text. Joining only shortens text, so page-fit is unaffected.

## Mission Library modal

`src/components/library/MissionLibraryModal.tsx`, opened from the sidebar's **Mission Library** button (`AppShell` -> `Toolbar.onOpenLibrary`, second button after Campaign Generator). It loads the lazy chunk via `loadMissionLibrary()` (never import `missionLibrary.generated` statically) and lists only `OFFERED_SOURCES` (exported from `generator/librarySelector.ts`, shared with the wizard's source checkboxes; `fanmade` is never shown). Filters: text (title/code/tags), source, difficulty, and an "Include map tokens" checkbox (default on) that is passed to `libraryMissionToMission(lm, undefined, { includeTokens })`. Cards mount `MapThumbnail` only after an `IntersectionObserver` (rootMargin 200px; renders immediately if IO is missing) reports them near the viewport, because there are ~240 missions; the thumbnail click opens the wizard's `.gen-lightbox` (560px; Escape closes the lightbox first, then the modal). **Add to campaign** appends a fresh `libraryMissionToMission` result named `M<count+1> - <title>` (same convention as `slotsToMissions`), keeps the modal open, flashes "Added" for 1.5s, and cards whose `lm.id` equals any campaign mission's `source.libraryId` show an "In campaign" badge. Adding the same mission twice is allowed. CSS is the `.library-*` block at the end of `styles/generator.css`.

## Credits (License dialog)

`scripts/missions/build-credits.mjs` derives `src/data/missionCredits.generated.ts` from the library `author` fields. Corrections made: the DD missions (dd-01..04) are by Doug Dinneen (`authorDefault` in build-library.mjs and the `author` of raw fanmade-29..32), not KristovM; classic authors come from the sheet text (`cleanClassicAuthor(raw.credits)`) and are fixed per mission via `overrides.json` `"author"` (classic-e11 was truncated to "Jean Le", now "Jean-Philippe Guillemain & Jean Le Bail"); `split()` now also splits non-wm authors on " & " (but never " and ", which is a couple in classic-c50). Spellings printed on the sheets win over meta.json designers (c14 Le Jeune, c22/c23 Alley, c59 Fisher, a08 Raoult). dd-04 raw text had stray mid-sentence newlines, removed in raw/dd-04.json.
