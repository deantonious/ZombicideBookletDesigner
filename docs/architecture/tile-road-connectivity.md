# Tile road connectivity (`src/data/tileMetadata.ts`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

> **For the procedural generator the source of truth is now the zone data**
> (`src/data/tileZones.ts`, 3x3 zone grids for every 2E face 1R..35V) and the
> data-derived rule `edgesCompatible` in `src/generator/connections.ts`
> (accepts 458/458 official joins, half-offset neighbours included; analysis
> in `scripts/missions/analysis-connections.md`). `TILE_METADATA.roadEdges`
> below is still used by the editor/example data and `exampleCampaign.test.ts`
> but the generator no longer reads it. Known stale entries here: the old
> `19V` "no street edge" note is wrong (its right column is a paved street
> strip, official wm-27 runs a street along it) and the 8 tiles 7R, 8R, 16R,
> 17R, 18R, 20R, 20V, 21R were mis-annotated (the old rule rejected 52/456
> official joins, all involving them). See `mission-generator.md`.

`TILE_METADATA` records which edges (`top`/`right`/`bottom`/`left`, in the
tile art's own unrotated orientation) have a street strip **running along
them**, derived by visually inspecting each tile's PNG in
`public/images/tiles` — this is not guessable from the tile name. The
semantic matters: Zombicide street tiles paint a one-lane strip *hugging*
an edge, two facing strips combine into a full two-lane boulevard, and a
strip's *ends* run off the perpendicular edges (or off the board). "Edge
has a road" therefore means "street surface along the inside of this
edge", **not** "a road crosses the middle of this edge". Several entries
were wrong until the art was re-inspected at high resolution during the
2026-07 example-campaign redesign (8V claimed a phantom `left` road,
16V/18V were each missing an edge, 17V listed `bottom` for what is
actually interior rooms, 5R listed a `bottom` strip its center building
blocks) — the corrected entries are flagged in the `TileMeta` doc comment;
tiles not listed there still date from the original low-res pass, so
re-verify against the art (render the PNG at 500px+, the 250px thumbnails
are genuinely misleading) before building anything new on them. Tiles
10-15 are non-street Rue Morgue art (helipads, an open field, mansion
rooms, a hedge maze) and correctly have no entry/an empty array.

`rotatedRoadEdges(tileName, rotation)` rotates the base edges by the tile's
*placed* rotation to get which edges carry strips *as rendered on the
board*. CSS `rotate(deg)` is clockwise, so a positive rotation shifts each
base edge forward through `['top','right','bottom','left']` — rotating 90°
moves whatever was the top edge to where the right edge now is. Two
adjacent placed tiles are correctly paired only if their facing edges
*both* carry a strip (a boulevard) or *neither* does (wall meets wall) —
one-sided pairs are the bug the test guards against. Beyond that
machine-checked rule, keep the hand rule: every street segment must end at
another street (T-junction) or run off the board, so full-width strips
need the whole row/column to carry the street to a board edge.

Some tiles additionally paint a small **quarter-turn street arc in one
corner** that `roadEdges` does not capture (it's corner art, not an
edge-long strip): verified at high resolution, 1R/2R/9V have one in their
unrotated bottom-left corner, 7V in its bottom-right, 5R in its top-right;
2V, 3R, 5V, 6V, 8V, 16V, 17V, 18V, 19V, 10V have none. An arc's two ends
dead-end into a neighbor's building wall unless the tile is rotated/placed
so the arc sits on a *board corner* (both ends run off the map) or meets
matching street art — this constraint is hand-enforced (no test), and it's
why each arc tile in the example campaign occupies a specific map corner.

Note: `rotatedRoadEdges` pairing (and `exampleCampaign.test.ts`'s whole-cell
key check) assumes whole-cell neighbours. The editor now allows half-cell
tile positions (`map-editor.md`), where "facing edges" aren't defined;
nothing enforces road matching in the UI, so this only matters for the
hand-authored example data, which stays on whole cells.

## Rule history: the building rule (exterior/interior update)

User rule: a street side can never touch a building room wall; building sides (room/corridor) must face another building side
or nothing (board edge, hole), outside faces outside. Implemented in both paths:

- annotated faces: `connectorsJoin` (`annotations.ts`), see `tile-annotations.md` ("Exterior / interior doorways"); the
  flush-wall strip exception is limited to 26R/22R, and seams between an annotated and a 3x3 face use `mixedEdgesCompatible`.
- 3x3 fallback (`connections.ts` `edgesCompatible`): the old "street vs room at a corner cell" tolerance is replaced by a much
  narrower one (3x3 artefact of an inset building such as Fort Hendrix 19R/21R: corner cells only, with room-room in the middle
  of the same edge); strip edges are street along the whole edge, and a strip beside a non-strip edge still needs >= 2 asphalt
  cells (so at most one building cell flush against it = the wm-38 26R/22R case). 458/458 official joins still accepted
  (both data sets).
- Cost: acceptance of right-left tile pairings (rotations included, 2E faces without 10-15) at offset 0 / 0.5: fallback
  42.4% / 44.0% -> 42.1% / 31.4%, annotated 31.5% / 36.5% -> 26.5% / 36.1%. Generation success (6 seeds x 5 rectangles + 1/7 of
  the irregular 2x2..4x4 shapes per tile set) is unchanged: base 126/150, base+zc 144/150, fh 102/150, rio 120/150, pariz
  120/150, all 150/150 (the failures are tile-count limits, not the rule).
