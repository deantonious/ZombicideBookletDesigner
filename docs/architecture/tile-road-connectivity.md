# Tile road connectivity (`src/data/tileMetadata.ts`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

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
