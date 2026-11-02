# Tile annotations (`src/data/tileAnnotations/`, `tools/tile-annotator/`, `scripts/tiles/`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._ Format, commands and the review
workflow are in `scripts/tiles/README.md`; the agent side is `scripts/tiles/AGENT.md`.

Purpose: replace the 3x3 approximations (`tileZones.ts`, `tileDoors.ts`, `edgeStreets`) with real zone polygons,
doorways, walls, typed token anchors and per-edge connector spans for the 70 2E faces (the annotator and the schema also
cover every other tile of the catalog, see "All games" below). Phase 1 (this): data +
tool + validator + build + a **fallback adapter** in the generator. The legacy data is untouched and stays the
default; faces become "annotated" only when a human sets their status to `approved`.

## Pieces

| Piece | Where |
|---|---|
| Types, geometry, validator, rotation helpers, pure build core | `src/data/tileAnnotations/{types,geometry,validate,rotate,build}.ts` (erasable TS with `.ts` import specifiers: Node imports them directly) |
| Generated module (approved faces only; empty until a review is approved) | `src/data/tileAnnotations.generated.ts` (never edit; `npm run tiles:build`) |
| Seed proposals (70) | `scripts/tiles/proposals/*.json` from `seed-proposals.mjs` + `seed-refinements.json` |
| Reviews | `scripts/tiles/reviews/*.json` (written by the annotator's save API, see "Save and next") |
| Generator adapter | `src/generator/annotations.ts` (+ hooks in `connections.ts`, `doorSpots.ts`, `tokenPlacer.ts`) |
| Annotator | `tools/tile-annotator/` (React + plain SVG), `npm run annotator` |

## Decisions and gotchas

- **The annotator is a separate Vite root** (`tools/tile-annotator/vite.config.ts`, publicDir = repo `public/`,
  `fs.allow` = repo). The app's `vite build` only sees the root `index.html`, so nothing of the tool lands in
  `dist/`. `tsc -b` still type-checks it through the root `tsconfig.json` reference. It imports `src/data`
  directly and bundles the repo's proposals/reviews with `import.meta.glob` at dev time. Playwright is never a
  dependency.
- **Plain SVG, not Fabric**: polygon editing needs only vertex handles, hit-testing and zoom/pan; SVG gives
  per-item DOM, `vector-effect: non-scaling-stroke` and resolution-independent hit targets for free, and the
  tile is a 1x1 world, so Fabric's object model (rotation, groups, raster caching) would only be in the way.
  Two panes share one view state (annotated + plain art side by side).
- **Vertices that coincide are linked** while dragging (toggle in the bar) so neighbouring zones stay watertight;
  snapping goes vertex > zone boundary (doorways only) > tile border; toggle with `G`.
- **Seeding** (`seed-proposals.mjs`): rooms = union of the legacy room cells (traced outline), streets/open/blocked
  = one zone per 3x3 cell, walls = room outlines, doorways = legacy `tileDoors` snapped to the nearest room wall of
  the right side (kept on ONE neighbouring zone), edge spans from the cells along each edge, anchors derived
  mechanically. For faces 1R-9V the **grid lines were moved to the real wall positions** read from the hi-res art
  (`seed-refinements.json`: `x`/`y` = the two inner lines); everything else is still thirds and `confidence: low`.
  Where legacy `edgeStreets` declares a thin strip the zones do not represent (16R, 16V, 21R...) the connector is
  forced to street along the whole edge and the notes say so (the validator warns about the disagreement).
- **Rotation**: same clockwise convention as `rotatedCells`: `(x,y) -> (1-y, x)` per quarter turn; edge
  connectors move top->right, right->bottom (reversed), bottom->left, left->top (reversed) (`rotate.ts`).
- **The review file keeps the full annotation** so the build and the agent never need to replay verdicts;
  `before/after` per item are for the agent's diff. A proposal with a higher `revision` than the review's
  `proposalRevision` supersedes the review (`resolveFace`), and the tool discards stale local work the same way.
  Tool work is autosaved in `localStorage` (`tile-annotator/work/v1`). Edge spans are one item per edge
  (`edge:top` ...).

## Zone kinds and `corridor`

`street`, `room`, `open`, `blocked`, `corridor`. `corridor` (added for the sci-fi/dungeon-style tiles) is an indoor non-room zone:
walkable, not searchable (no objective/crate anchors; the validator warns, `tokenPlacer` ignores such anchors), no building id.
For connectivity it counts as indoor: doorways corridor|room, corridor|corridor are kind `room`, corridor|street/open are kind
`street`; edge connectors of kind `corridor` join like `room` (`annotations.ts` `cls`); `doorSpots` only emits doors owned by a
room (a corridor|room doorway belongs to the room). spawn/exit/start anchors may sit in corridors. Annotator colour `#19c4c4`.
Seeds for the 42 `scifi-*` faces live in `scripts/tiles/proposals/scifi-*.json`.

## Save and next (no exporting)

The annotator is a dev tool, so its Vite config carries a small middleware (`tools/tile-annotator/reviewApi.ts`, pure core
`handleReviewRequest` + connect adapter `reviewMiddleware`, registered in `vite.config.ts` next to `mission-work`):

- `GET /api/reviews/tiles` / `/api/reviews/missions` -> `{reviews: {<id>: <review>}}` (everything on disk; the overview marks
  saved items, and a disk review wins over local work unless the local work has unsaved edits: `Work.saved` = the
  `reviewedAt` last written, `Work.dirty` = edited since). Only `dirty` local work wins: an earlier version also kept
  local work when `Work.saved >= reviewedAt`, which hid agent edits made to a review file without changing its
  `reviewedAt` (71 faces approved on disk showed as "reviewed" in the browser). Agents editing reviews may keep
  `reviewedAt`; the annotator still picks the disk version up on reload.
- Agent workflow for review rounds: `node scripts/tiles/fold-reviews.mjs [faces...] [--dry]` makes each review's
  annotation the proposal default (revision + 1, note appended), keeps the review (status, comments, `proposalRevision`
  updated), re-applies automatic migrations to stale reviews, snaps border doorways onto the tile edge. Idempotent.
- `POST /api/reviews/tiles/<face>` writes `scripts/tiles/reviews/<face>.json`, `POST /api/reviews/missions/<id>` writes
  `scripts/missions/review/reviews/<id>.json`: pretty JSON, temp file + rename (atomic), 4 MB body limit, same-origin and
  `application/json` only. **The id is allow-listed, never sanitised**: a tile face must be in `TILE_CATALOG`
  (`src/data/tileAnnotations/catalog.ts`), a mission id must have a `review/proposals/<id>.json`, and the body must carry
  the same id and the right `schema`. Tests: `tools/tile-annotator/reviewApi.test.ts` (traversal, round trip).
- `DELETE /api/reviews/<kind>/<id>` removes one review file, `DELETE /api/reviews/<kind>` every `*.json` directly in that
  folder (never `.gitkeep`/dotfiles/other extensions/subfolders/symlinks; the other mode is untouched). Same-origin check
  plus a required `X-Annotator: reset` header; ids allow-listed like POST. Used by **More > Reset all to defaults...**
  (red, both modes; `ResetAllDialog.tsx`: shows the disk file count + local-work count, type `RESET` to confirm, optional
  checkbox to also forget the overview filter) and by the per-item "Reset face to proposal" / "Reset to proposal", which now
  also delete that item's review file (before, only local state was reset and the next load brought the disk review back).
  The stores' `resetAll` clears the `work/v1` localStorage key (cancelling the pending debounced write), history and the open
  item. **Local work is NOT dropped on its own when a review file disappears** (`loadDisk` only adds/updates, and local work
  is only discarded when the proposal revision is newer), so after deleting review files by hand a browser still shows its old
  edits until Reset all is pressed or the proposal is revised. The store's `setToast` auto-clears after 4.5 s.
- **Keys**: `Space` (not while typing) and `Ctrl+S` (also while typing) save the open item and open the next one **of the
  overview's visible list** (game / expansion / status filters; `store.order`, set by the Overview, and the filters are
  remembered in localStorage). At the end of the list a toast says all done and the item stays open. An untouched
  `proposed` item is saved as `reviewed` (an `unannotated` tile with zones too), so Space through tiles = accepting them.
  An empty `unannotated` tile is saved as such. **Space no longer pans**: pan is Shift+drag, middle/right-drag, or dragging
  empty space with the select tool. Space on a focused toolbar button blurs it first (otherwise it would click it).
- The review folders are excluded from the Vite watcher and are no longer imported with `import.meta.glob` (a save would
  hot-reload the page and lose the open state); only `proposals/` is still bundled.
- "More" menu = the old manual path (export download / File System Access folder / load files) for use without the dev server.
- The help sheet (`?`) names the two directories so the user can tell an agent "the reviews are in scripts/tiles/reviews".

## All games

`TILE_CATALOG` (`catalog.ts`) lists 290 faces = the 78 2E tiles (`1R..35V` + `1SR..4SV`, expansions base/zc/fh/rio/pariz/cbe2
as in `tileExpansion`) + the 212 `GENERATED_TILES` (classic 68, fantasy 50, scifi 42, aotd 16, western 36). A face id is the
tile image id (`public/images/tiles/<id>.png`, e.g. `classic-base-2C`, `western-base-10R`), art via `tileImageUrl`.
`FACE_ID_RE` (shape, used by the validator) and `isKnownFace` (strict, used by the API) both live there.

- **Faces without a proposal** (everything except the 70 2E seeds) open as `emptyProposal(face)` (store.ts): status
  `unannotated` (a new first `FaceStatus`), revision 0, no zones/edges. The build skips `unannotated` faces; the panel
  does not validate an empty one. Edge connectors can be sampled from the drawn zones with "Derive from zones" (edge editor).
- **Overview**: Game tabs (2E + the 5 games), an Expansion row for the chosen game, then the status filter; every button has a
  count (`n (k saved)`). Cards show `saved` / an unsaved dot and the aspect ratio when it is not square.
- **Non-square tiles** (only the 6 western train-car tiles, 550x198, are today): `FaceAnnotation.size?: {w, h}` (only the
  ratio matters; the annotator stores the natural pixel size, recorded when the face opens, only if the ratio differs from 1
  by more than 1%). Missing = square, so the 70 2E faces and every old review are unchanged. Coordinates stay 0..1 of the
  width (x) and height (y); `aspectOf(a)` (geometry.ts) gives w/h; the validator only checks that `size` is positive.
  The canvas applies `scale(sc*A, sc)` to the tile group and compensates handles (ellipses), labels and hit radii; the
  tolerances in the validator stay in normalised units. Rotation helpers (`rotate.ts`) assume a square: rotating a non-square
  face by 90 degrees would also need the size swapped, which nothing consumes yet (the generator only reads 2E faces).
- Non-2E approved faces are written to `tileAnnotations.generated.ts` under their ids (test: `catalogAndSize.test.ts`); the
  generator ignores them.

## Generator adapter (fallback by construction)

`src/generator/annotations.ts` reads `TILE_ANNOTATIONS` (approved faces). A hook activates only when **every tile it
involves has an approved annotation**; with an empty annotation set every hook is inert and the
output is byte-identical to the 3x3 behaviour. Faces are approved now, so the legacy path is tested by FORCING it with
`setAnnotationSource({})` (`annotationFallback.test.ts` compares 20+ fixed-seed boards and token sets with
`__fixtures__/annotation-fallback.json`; `edgeBuildingRule.test.ts` legacy block likewise), and the door/car/objective invariants
of `tokenPlacer.test.ts` / `phase5.test.ts` run on BOTH paths with a zone-aware oracle (`src/generator/testSupport.ts` `zoneAt`:
the real zone for approved faces, the 3x3 cell otherwise; the 3x3 cell is wrong ground truth on an annotated face).
`setAnnotationSource` bumps `annotationEpoch()`, which `mapGenerator` uses to drop its edge-join memo (it used to go stale when the set was swapped).

- `edgesCompatible` (`connections.ts`): both tiles annotated -> `connectorsJoin` on the rotated edge spans:
  sample the overlap (offset-aware), street~street, room~room, ground~ground; up to 15% mismatching samples,
  street-vs-room tolerated at the ends of the overlap, and a full-street edge may run on into an edge that is
  >= 60% street. Otherwise the 3x3 rule.
- `doorSpots`: an approved tile contributes its `doorways` (rotated; the room side from the zones; `kind` from the
  other zone, border doorways probe the neighbour as before) instead of `tileDoors`.
- `tokenPlacer`: an approved tile contributes its `objective`/`crate` anchors as room spots (instead of the room cell
  centres) and its `start` anchors as start-zone candidates.
- **Not yet annotation-aware**: `streetGraph` / `validateLayout` / spawn-exit mouths / cars / open-ground spots still
  use the 3x3 cells (spawn, exit and car anchors are accepted by the schema but not consumed). Mixed boards are
  fine because each hook decides per tile (join checks fall back to 3x3 unless both faces are annotated).
- Test hook: `setAnnotationSource(map | null)`.

## Tests

`src/data/tileAnnotations/catalogAndSize.test.ts` (catalog, non-square size, non-2E build), `tools/tile-annotator/reviewApi.test.ts`,
`src/data/tileAnnotations/tileAnnotations.test.ts` (validator defects, all 70 proposals valid, build/resolve logic,
adapter with an injected approved face), `src/generator/annotationFallback.test.ts` (byte-identical fallback),
`src/generator/annotationJoins.test.ts` (connector join rule on the `--include-proposed` data vs the official
joins; logs the rejected ones - they are review feedback).

Join result with the current seeds (`--include-proposed`, arc rule active): **458/458** official joins accepted (the test now
asserts zero rejections). The tolerance stays strict on purpose.

## Curved edges and round street corners

Added after v1 (both optional, so every older proposal/review stays valid; `schemaVersion` is still 1).

- **Curved edges** (`arc.ts`): `Zone.bulge?: number[]` (and `Wall.bulge`): `bulge[i]` curves the edge `poly[i] -> poly[i+1]` into a
  circular arc, DXF-style `bulge = tan(sweep/4)` (0.4142 = quarter circle, 1 = half). Positive bows to the left of the direction of
  travel on screen (y down). It was chosen over a centre/radius form because it is one number per edge, survives vertex dragging
  (the arc just re-fits), needs no rotation maths (a rotation keeps the bulge) and splits exactly (`halfBulge`). A boundary shared by
  two zones carries opposite bulges on the opposite-direction edges (the annotator syncs them while "link shared vertices" is on).
  Every geometry consumer works on the flattened ring (`flatPoly`, 16 segments per quarter): validator area / self-intersection /
  coverage+overlap sampling / doorway-on-boundary / anchor-inside / edge-span sampling, the annotator's hit tests and snapping.
  Arcs assume square art (like `rotate.ts`). `rotatedZones` keeps `bulge`; `rotatedWalls` added.
- **Round corners** (`corners.ts`): `FaceAnnotation.corners?: Corner[]` = `{id, corner: tl|tr|br|bl, kind, radius, kerb?, zone, edges}`.
  `closed-round` = a painted street bend: a **quarter disc of `radius` centred on the tile corner** (radius to the outer edge of the
  kerb stones, sidewalk band included: sidewalks are always street) that is ONE street zone whose round side is the kerb arc; the
  street enters through the two edges next to the corner (`edges`, always the two adjacent ones) and turns 90 degrees; it does NOT
  continue diagonally. Outside the kerb (between the arc and the buildings) is pavement/sidewalk, and sidewalks are always street: it is a **street** zone
  too (named `<street>-out`) sharing the arc, but NEVER the same zone as the bend (the street does not continue diagonally; the arc separates two street
  zones). If it shares an edge run with another street zone of the tile it is MERGED into that zone (`mergeCornerOutside`: T-junctions split,
  shared edges cancel, the rest must chain into one ring; other corners' bend zones are never merge targets), otherwise it stays its own street
  zone on the tile edge ("connected to one or left alone"). Merging re-points doorways/anchors and drops doorways that would connect a zone to itself. `open` = a plain square intersection corner (no kerb, street continues). The two edges' connectors
  stay `street` along the bend and are left as they were beyond it: the pavement strip meets the neighbour's sidewalk, which is street
  (marking it `open` made 7 official joins fail by itself).
- **Validation** (`validate.ts`): bulges are finite, |b| <= 1.5, arcs stay in the tile; per corner: valid name/kind, radius 0.03..0.6,
  `edges` = the two adjacent edges, `zone` exists and is `street`, the corner area is inside that zone, both edges are street along
  >= 85% of the bend; closed-round additionally: the point diagonally outside the kerb (1.12 r) must not lie in the corner's own bend zone (error "street continues
  past the kerb as one zone"); lying in another street zone is the expected state, in a non-street zone it warns ("outside the kerb should be
  street"); warning when the zone has no quarter-circle edge; open warns when the street does not extend past the radius.
- **Generator** (`annotations.ts` `cornerArcsJoin`, used by `edgesCompatibleAnnotated`): the annotated version of the legacy arc rule
  ("a painted corner arc facing a neighbour needs asphalt on the neighbour's facing corner", 112/112 official joins): for each
  closed-round corner (rotated) on the joined edge, >= 75% of the part of the bend that overlaps the neighbour must face `street` in the
  neighbour's rotated connectors (offset-aware), checked in both directions, on top of `connectorsJoin`. Faces without corners behave as
  before; the fallback path is untouched (`annotationFallback.test.ts` is byte-identical).
- **Annotator**: tool **Corner** (`C`; title "Round corner"): click near a tile corner = create the corner (radius 0.21) in the street
  zone covering it (`shapeCorner`: the zone must be a rectangle with the tile corner as a vertex; it becomes the disc with a curved kerb
  edge and the rest becomes a `street` zone (merged into an adjacent street zone when they share an edge); doorways/anchors that fell outside move to it) or select the existing one; drag the pink handle
  on the arc to change the radius (`setCornerRadius` slides the shared vertices; clamped to the next vertex along the edge); the
  inspector has kind / radius / "Shape street zone". Corners are items (`corner`) with verdicts and comments, a legend entry and a
  `corners` layer. **Curving an edge**: select a zone, drag the square on an edge (it sits on the arc) to curve it (snaps to a quarter
  circle, half circle and back to straight); click it without moving to insert a vertex (splits an arc into two exact halves);
  double-click a vertex deletes it (its two edges merge straight); inspector "Straighten all".
- **Seeds**: `scripts/tiles/seed-corners.mjs` (table of face/corner/radius; idempotent) added the corner to 1R (bl), 2R (bl), 7V (br),
  9V (bl), 25R (tl), 35V (tr), read from the art. The legacy `arcs` entry of **5R** (top-right) was rejected: the art only has tyre skid
  marks there, no kerb. 25R was missing from the legacy data. 34V and 29V have rounded plaza corners that are convex block corners
  (the street is the L around them), not street bends: left to ordinary curved edges (not seeded). Where a face had a human review
  (1R) the seeder starts from the review's annotation (user anchor moves kept) and bumps the revision.
  **Outside-the-kerb migration** (`scripts/tiles/migrate-corner-outside-street.mjs`, idempotent, proposals only): the former `open` outside zones of all 24 `closed-round`
  corners (6 2E faces + 18 classic faces) became street, revision + 1 and a note. Merged into an adjacent street zone: classic-prison-outbreak-11P (s-rest),
  12P (s-rest-2), 16P (both corners, s-street), classic-rue-morgue-3V (s-rest); every other corner left its own street zone on the tile edge. Doorway kinds are
  unchanged (building|street is still exterior). `seed-corners.mjs` now writes street outside zones.

## Mission mode (library mission review)

The annotator has a second mode (`npm run annotator`, button "Missions" or `http://localhost:5180/#missions`) for the 82
library missions. Code: `tools/tile-annotator/src/{MissionApp,MissionCanvas,MissionPanel,missionStore,missionIo}.ts(x)`;
schema/validation/merge are pure and shared with the build: `src/data/missionReview/{types,review,validate,merge}.ts`
(erasable TS, imported by `scripts/missions/build-library.mjs`). Files: `scripts/missions/review/{proposals,reviews}/<id>.json`,
agent instructions `scripts/missions/review/AGENT.md`; pipeline side in `mission-generator.md` ("Library mission review").

- **Layout**: overview of mosaics (status colour, text-only badge, edit/comment counts), then per mission left = the
  official map picture (read only, with the reconstruction's tile cells as dashed outlines), right = the editable
  reconstruction drawn with the app's tile/token art. Both panes share one view (pan/zoom). Compare: side by side,
  overlay (opacity slider) or blink (`B`/`O`), plus a tile-opacity slider.
- **Coordinates are library world px** (128 per tile), so the picture is placed by an `images[]` frame (x, y, w, h in the same
  space, computed by `build-library.mjs` with the same maths as `detect-tokens.py` `grid_info`: inset + cell pitch of
  the raw board, shifted by the board's tile min and extra-board offset). The panel's "Map picture placement" fields
  edit the frame when a picture is misaligned.
- **Editing**: drag tiles (snap to half cells, no overlap allowed by the validator) and tokens (free); `R`/`T` rotate,
  `Del`, `Y` accept, Add tile / Add token (placed at the view centre, tile name from `TILE_NAMES`, token from
  `TOKEN_CATEGORIES`), per-item and per-mission comments, status buttons, live validation (unknown names, off-grid,
  overlap, duplicate physical tile, token off the board), undo/redo, localStorage autosave (`mission-annotator/work/v1`), Space / Ctrl+S
  saves the review to `scripts/missions/review/reviews/<id>.json` and opens the next mission of the overview list ("Save and next"
  above; the status filter lives in the store); the old Export / folder picker are in the "More" menu.
- **Map pictures** live in the git-ignored `scripts/missions/work/<id>/`. The annotator's Vite config serves that folder at
  `/mission-work/<id>/<file>` (a small dev middleware, nothing is bundled); "Map images..." (folder picker or
  `webkitdirectory` input) is the fallback.
- **Reviews are not `reviews/<face>.json`**: files are told apart by `schema: "mission-review/1"` vs `"tile-review/1"`; the
  face-mode loader reports mission files as "not a tile annotation or review" and vice versa. Stale logic is the same
  (proposal `revision` higher than the review's `proposalRevision` supersedes it; the tool then restarts from the proposal).
- **Gotcha**: tile mode and mission mode are two separate React trees (`App` picks one), each with its own global
  key handler - never mount both. The mission canvas fit box is computed once per mission (`useMemo` on the id), otherwise
  dragging a tile would rescale the view.

## Exterior / interior doorways (door kind) and the join rule

Rules (as the user plays Zombicide; on EVERY map type, Fort Hendrix, Rio and PariZ included, an exterior doorway with no token IS a closed door, and neutral
Closed tokens are never placed on exterior doorways: `tokenPlacer.ts` `tryPlace` refuses `Door-Closed-Red` on `exterior` spots, with no per-map-type exception): an **exterior** doorway (building zone <-> outside: street, sidewalk, open ground) is
**closed by default** and starts open only with an Open-door token; an **interior** doorway (two building zones: room|room,
room|corridor, corridor|corridor, also across a tile seam) is **open by default** and closed only with a Closed-door token.

- `Doorway.kind` is `'exterior' | 'interior'` (`types.ts`). Legacy files say `street` (= exterior) and `room` (= interior): they
  are read transparently (`normalizeFace` / `normalizeReview` in `doorways.ts`, applied by `resolveFace`, the validator, the
  annotator's loaders and its localStorage work). **Reviews on disk are never rewritten** by the migration; they are re-saved
  with the new names the next time the user saves them. The 290 proposals were migrated in place (1201 doorways, `revision`
  NOT bumped so no review became stale; the later border-doorway migration below did bump it on 23 faces).
- `deriveDoorwayKind(zoneA, zoneB|null)`: exactly one indoor side (room/corridor) = exterior, both = interior, none = invalid.
  **A tile-border doorway (`zones[1] === null`, a "seam" doorway) with an indoor zone inside is INTERIOR** (`seam: true` in the
  result, no longer provisional). Reason, under the join rule below: a building side on a tile edge only faces another
  building (or nothing at the board edge) and a street side never touches a building wall, so a door in a room/corridor wall on
  the tile border can only lead into a building room of the neighbouring tile: open by default, closable with a Closed-door
  token (the generator may place one on a seam doorway, never an Open-door token). A border doorway on a street/open/blocked zone
  has no kind (it is meaningless: a street-to-tile-edge "door") and is a validator **error**.
- Validator, final behaviour: an INTERNAL doorway (two zones) whose kind contradicts its zones = **error** (no override),
  outside|outside = error, unknown kind = error. On the tile border the stored kind may be set by hand: `exterior` there
  disagrees with the derivation and is only a **warning** ("overrides the derived interior"); `interior` is the derived kind.
  The override is not carried to the generator: `doorSpots.ts` ignores the stored kind of a seam doorway and applies the rule
  itself (neighbour has a room right behind the wall -> interior door spot; board edge, blocked ground or an outside zone there
  = no door spot, so no token ever goes on it).
- The 2026-11 migration: all proposals' border doorways on indoor zones became `interior` (61 doorways on 23 faces: 56 on 21
  faces of 2E, 5 on 2 faces of aotd-base; `revision` bumped and a note appended on those faces only; the other games had none).
  Scan for the reverse problems (border doorway on a street/open zone, doorway inside a street zone lying on the tile border):
  none found. Reviews on disk were left untouched, so older reviews may still carry `exterior` on border doorways: they show the
  "overridden" marker and a warning in the annotator; "Use derived kind" in the inspector fixes one.
- Annotator: doorways are drawn magenta/solid (exterior, "closed") or dashed lime (interior, "open"), legend entries say so, the
  kind is auto-derived when drawing and when an end is moved, and the inspector shows "Closed by default" / "Open by default"
  plus the derived kind. The Kind picker sets it by hand; where it differs from the derivation the doorway gets a white dotted
  overlay ("kind overridden" in the legend), the inspector shows an "Overridden" note with a "Use derived kind" button, and the
  validation list shows the warning (border) or error (internal). A hand-set kind on a border doorway survives moving the
  doorway (`rederiveDoor` in `tools/tile-annotator/src/ui.ts`; before, the re-derivation after any drag silently undid the
  picker); an internal doorway always follows its zones.
- **Edge join rule** (`connectorsJoin`, `annotations.ts`): indoor spans (room/corridor) must face indoor spans and outside spans
  (street/open/blocked) outside spans; a building side facing nothing (board edge, hole of an irregular shape, half-offset
  overhang) is fine. Tolerance `BUILDING_CLASH_TOL` = 3% of the overlap (art slop) plus ONE measured exception: a full-edge
  street strip (>= 97%) beside an edge that is >= 60% street may flush against a building over <= `FLUSH_WALL_MAX` (45%) of
  the edge. Street-vs-open mismatches keep the old 15% tolerance. The old "street meets a building corner within 20% of the
  overlap ends" tolerance is gone. Official joins (458): 347 clash-free, 110 clash on <= 2.5% (building walls 0.005-0.01 apart
  on the two tiles = annotation precision, left as is), 1 real: wm-38 26R/22R (40%; verified on the printed map: the bed room
  of 26R is flush against 22R's street strip), which the strip exception covers. The suspected 5R bottom / 16R-19V cases are
  within slop. Report test: `edgeBuildingRule.test.ts`. **The strip exception applies ONLY to the 26R/22R pair**
  (`isFlushWallPair`, either order; `connectorsJoin` takes it as an explicit flag): applied generically it let the generator
  put 3R@180's shop band against 7R@180's all-street edge (user bug report, staggered 7R/3R/2V board).
  **Mixed seams** (one face approved, the other on the 3x3 fallback): `mixedEdgesCompatible` reads the annotated side's real
  spans and the other side's 3x3 cells as spans, and applies the same building rule and corner-arc check (previously such seams
  used the 3x3 rule alone, trusting the annotated tile's coarse cells). Pure 3x3 pairs are unchanged. Regression and coverage:
  `seamRule.test.ts` (every seam, aligned and offset, of generated boards; real zones via `testSupport.ts` `zoneAt`).
