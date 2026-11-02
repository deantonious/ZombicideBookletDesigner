# Tile annotations (zones, doorways, walls, anchors, edge connectors)

Per-face metadata for the 70 2E tile faces (1R..35V; the annotator also opens every tile of the other games, see below), richer than the legacy 3x3 `tileZones.ts` /
`tileDoors.ts`. Produced as AI proposals, corrected by a human in the annotator, consumed by the mission
generator behind a fallback. Architecture and gotchas: `docs/architecture/tile-annotations.md`.

```
scripts/tiles/
  proposals/<face>.json   AI-written (seed-proposals.mjs or an agent). status "proposed". Committed.
  reviews/<face>.json     Human answers, saved by the annotator (Space / Ctrl+S, no export). Committed.
  seed-refinements.json   per-face grid-line positions read from the art (input of the seeder)
  seed-proposals.mjs      3x3 legacy data (+ refinements) -> proposals/
  build-annotations.mjs   proposals + reviews -> src/data/tileAnnotations.generated.ts
  AGENT.md                what an AI agent does with a review
```

## Commands

```bash
npm run annotator                      # the review tool, http://localhost:5180 (own Vite config, never in the app build)
npm run tiles:build                    # approved faces -> src/data/tileAnnotations.generated.ts
npm run tiles:build -- --include-proposed   # testing only: also unapproved faces (do not commit that output)
npm run tiles:build -- --check --warnings   # validate every face, write nothing
node scripts/tiles/seed-proposals.mjs [--force] [faces...]   # re-seed (never overwrites unless --force)
node scripts/tiles/seed-corners.mjs [faces...]               # add the round street corners (table inside; idempotent)
```

## The round trip

1. An agent (or `seed-proposals.mjs`) writes `proposals/<face>.json` with `status: "proposed"`.
2. The human opens `npm run annotator`. The proposals are bundled at dev time, the saved reviews are read from disk
   through the dev server's API. **Reviews are written straight into `scripts/tiles/reviews/<face>.json` (tiles) and
   `scripts/missions/review/reviews/<id>.json` (missions) when the human presses Space or Ctrl+S**, which also opens the
   next item of the overview list: tell the agent "the reviews are in scripts/tiles/reviews". ("More" menu: manual export
   / load files for use without the dev server.)
3. Per face: accept (`Y`) / move / delete / add items, comment on items and on the face, set the status
   (`unannotated`, `proposed`, `reviewed`, `changes-requested`, `approved`), then `Space` / `Ctrl+S` = save + next (a face
   still `proposed` is saved as `reviewed`, i.e. accepted as is). Pan is Shift+drag / middle-drag (Space is save).
   `More > Reset all to defaults...` (red, type RESET) deletes every review file of the mode and the browser's local work, so
   every face shows its proposal again; "Reset face to proposal" deletes that face's review file too. Deleting files by hand
   leaves old edits in the browser's localStorage until Reset all is pressed.
4. The agent reads `reviews/<face>.json` (see `AGENT.md`), revises `proposals/<face>.json` (`revision` + 1,
   status `proposed`) and the loop repeats. The tool starts a face over from the new proposal when its revision is
   higher than the one your work was based on.
5. `approved` faces are built into `src/data/tileAnnotations.generated.ts`; the generator uses them
   automatically (faces without approved data keep the 3x3 behaviour).

## All games (not only 2E)

The annotator lists all 290 tile images of the catalog: 2E (78 incl. the 1S..4S promo tiles) and the multi-game import
(classic 68, fantasy 50, scifi 42, aotd 16, western 36); the overview has Game / Expansion / status filters with counts.
Face id = the tile image id (`public/images/tiles/<id>.png`), e.g. `9R`, `classic-base-2C`, `western-base-10R`
(`src/data/tileAnnotations/catalog.ts`). Only the 70 2E faces have proposals; every other face opens empty with status
`unannotated` and is drawn from scratch (review file with `proposalRevision: 0`; the agent has no proposal to compare with:
the review's `annotation` is simply the data). Non-square art (the western train-car tiles, 550x198) carries
`size: {w, h}` (only the ratio matters, missing = square); coordinates stay 0..1 of the width / height.
`tiles:build` writes approved non-2E faces into the generated file under their ids and skips `unannotated` ones; the
generator only consumes 2E faces.

## Proposal format (`FaceAnnotation`, `src/data/tileAnnotations/types.ts`)

All coordinates are fractions 0..1 of the **unrotated** tile art (x right, y down).

| Field | Meaning |
|---|---|
| `schemaVersion` 1, `face`, `status`, `revision`, `confidence` (`low/medium/high`), `notes` | metadata; `notes` = honest provenance of every part |
| `size?` | `{w, h}` ratio of non-square art (missing = square) |
| `zones[]` | `{id, kind: street/room/open/blocked, building?, poly: [[x,y]...], note?}` true Zombicide zones. Rooms need a `building` (zones of one building share it). `street` = asphalt, `open` = lawn/beach/plaza |
| `doorways[]` | `{id, a, b, zones: [zoneA, zoneB or null], kind: exterior/interior}` a segment on the shared boundary of the two zones; `null` = tile border (neighbouring tile beyond). `interior` = indoor|indoor, `exterior` = indoor|outside (legacy `street`/`room` are read as exterior/interior) |
| `walls[]` | `{id, pts}` polylines blocking movement / LOS (doorways are gaps, not drawn into them) |
| `anchors[]` | `{id, kind, at, zone, rotation?}` kinds: `spawn start exit objective crate car street-corner street-mouth`. `street-mouth` lies on the tile border; `car.rotation` 0 = N-S street, 90 = E-W |
| `edges` | `{top,right,bottom,left: [{from,to,kind}]}` spans along each edge (top/bottom: x, left/right: y, increasing), covering 0..1 exactly once; used to check joins |
| `zones[].bulge?`, `walls[].bulge?` | curved edges: `bulge[i]` = `tan(sweep/4)` of the arc replacing the edge `poly[i] -> poly[i+1]` (0 = straight, 0.4142 = quarter circle, 1 = half; positive bows to the left of travel on screen). A boundary shared by two zones carries opposite bulges on the opposite-direction edges |
| `corners?` | `{id, corner: tl/tr/br/bl, kind: closed-round/open, radius, kerb?, zone, edges}`: a painted round street bend. `closed-round` = the `zone` (a `street` zone) is the quarter disc of `radius` (to the outer edge of the kerb stones, sidewalk included) centred on the tile corner, its kerb is a quarter-circle edge, the street enters through the two adjacent `edges` and does not continue diagonally; outside the kerb is another zone (usually `open`). `open` = plain square corner |

Review file (`FaceReview`, `schema: "tile-review/1"`): `face`, `proposalRevision`, `status`, `comment`, `items[]`
(`{id, type, verdict: accepted/modified/deleted/added, comment?, before?, after?}`; untouched uncommented items
are omitted; edge spans are item `edge:<name>`) and the full human-edited `annotation`.

## Validation (`src/data/tileAnnotations/validate.ts`, used by tool, build and tests)

Corners: valid name/kind, radius 0.03..0.6, `edges` = the two edges next to `corner`, `zone` is a street zone containing the
bend, the two edges are street along >= 85% of the bend, and for `closed-round` no street zone just outside the kerb. Curved edges:
`bulge` entries finite (|b| <= 1.5), arcs inside the tile.

Errors: polygons inside [0,1], >= 3 points, not self-intersecting, area > 0.04%; rooms have a building; zones
leave < 5% of the tile uncovered and overlap on < 4% (100x100 sampling); doorway ends and midpoint lie within 0.006
of the boundary of both named zones (or on the tile border for `null`), length 0.015..0.4; anchors inside their
zone and not in a blocked one, `street-mouth` on the border; edge spans contiguous, covering 0..1 exactly once,
unique ids. Warnings: sampling gaps/overlaps > 1%, doorway kind vs zone kinds, anchor kind vs zone kind, connector
kinds disagreeing with the zones along > 30% of an edge.

## Doorway kind: exterior / interior

`doorways[].kind` is `exterior` (building <-> outside: closed by default) or `interior` (building zone <-> building zone,
open by default), derived from the two zones (room and corridor are indoor; `interior` = indoor|indoor or a border doorway on an indoor zone, `exterior` = indoor|outside/blocked outside). Outside|outside is an
error; an internal doorway whose kind disagrees with its zones is an error. A tile-border doorway (`zones[1]` = null) on a
room/corridor is `interior` (a building side on a tile edge only faces another building, so it leads into the neighbouring
tile's room); setting it `exterior` by hand is only a warning, and on a street/open zone it is an error. The annotator's Kind
picker is the manual override (overridden doorways get a white dotted marker). Older files with `street` / `room` are read as exterior / interior
(`src/data/tileAnnotations/doorways.ts`); the 290 proposals were migrated, reviews on disk are left untouched. Edge joins:
indoor spans must face indoor spans (or nothing), outside spans outside spans (`docs/architecture/tile-annotations.md`).
In the annotator exterior doorways are solid magenta and interior ones dashed lime.
