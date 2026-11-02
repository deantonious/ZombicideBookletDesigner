# Agent instructions: revise mission proposals from human reviews

Schema: `src/data/missionReview/types.ts` (`MissionAnnotation`, `MissionReview`). Background: `scripts/missions/README.md`
("Mission review"), `docs/architecture/mission-generator.md`, `docs/architecture/tile-annotations.md` (mission mode).

```
scripts/missions/review/
  proposals/<id>.json   AI-written reconstruction (tiles + tokens + official-map placement), status "proposed". Committed.
  reviews/<id>.json     Human answers, saved by the annotator's mission mode (Space / Ctrl+S, no export step). Committed.
                        The human will say "the reviews are in scripts/missions/review/reviews". A review saved with
                        Space only (no edits, no comments) means "accepted as is" (status reviewed).
```

Coordinates are LIBRARY world px: 128 px per tile, `x = gridX * 128` (same space as `LibraryMission.tiles/tokens`).
Tiles: `{id, tileName, gridX, gridY, rotation}` (grid in multiples of 0.5, rotation 0/90/180/270 clockwise, the same
convention as the app). Tokens: `{id, tokenName, x, y, rotation, scale?}` with a name from the app catalog
(`TOKEN_NAMES`, art in `public/images/tokens`). `images[]` places the official map picture
(`scripts/missions/work/<id>/<file>`, git-ignored) in the same space; keep it unless it is misaligned.

## Reading reviews

1. List `reviews/*.json`. For each, load `proposals/<id>.json`. Skip a review whose `proposalRevision` is lower than the
   proposal's `revision` (already answered).
2. `status` + `comment` are the mission-level verdict; `items[]` carry per-item `verdict` and `comment`. `annotation` is
   the human's final reconstruction: **it is the ground truth**, trust it over your proposal wherever they differ.
   `modified` = they moved/rotated/renamed it (`before` is yours, `after` theirs), `deleted` must not come back,
   `added` must stay, `accepted` is confirmed (do not touch).
3. `approved`: nothing to do (`npm run missions:build` merges it: tiles and tokens replace the library data, the
   mission becomes map-ready, `tokensPartial` false). `reviewed` / `changes-requested`: revise.

## Revising

Start from `review.annotation`, apply every comment, then look at the official map yourself
(`scripts/missions/work/<id>/map.png`; the annotator shows it next to the reconstruction, `O`/`B` overlay or blink).
Things that go wrong in the proposals: wrong tile rotation or R/V face (the importer matches art at low resolution),
tiles of the book's diagram not matching the map, objectives / crates / cars / abominations printed as art (the detector
misses them), tokens under the legend box. Learn from the corrections and apply the same fix to similar missions - say so in `notes`.

Write `proposals/<id>.json`: same schema, `status: "proposed"`, `revision` = old + 1, `notes` = what changed and what is
still a guess (honest; never mark `approved` yourself). Keep ids of untouched items stable, give new items fresh
`tile-N` / `token-N` ids. Tiles must not overlap (they may be offset by half a cell) and tokens must lie on a tile.
If the map needs tiles the catalog lacks (Into the Shadows `F*`, Mall `1M-4M`, `36-39`), keep the tiles we have, list the
missing ones in `missingTiles` and say so in `notes`; do not invent names.

Validate: `npx vitest run src/data/missionReview` (every proposal must validate), then `npm run missions:build` and check
`scripts/missions/review.md` ("Mission reviews applied" lists what was merged; errors there mean a review was NOT applied).
Never edit `reviews/` or `src/data/missionLibrary.generated.ts` by hand. Report which missions you revised and which
comments you could not satisfy and why.

## Regenerating proposals

`node scripts/missions/build-library.mjs --proposals [--force] [id ...]` writes proposals from the importer data
(never overwrites an existing file without `--force`; `--force` also discards your hand-written revision, so only
use it for missions nobody has touched).
