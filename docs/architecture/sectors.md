# Map sectors (`SectorOverlay`, `sectorGeometry.ts`, `SectorPanel`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

Sectors are the named, yellow/black dashed regions of official Zombicide
boards ("SECTOR A"...), painted in the map editor, rendered in the
booklet/print map, and listed in the legend (one chip entry per non-empty
sector).

**Stored as world-px rects, not grid indices.** `MapSector.rects` is a
normalized union of `{x,y,w,h}` in the same unzoomed world space as
`PlacedToken.x/y`. The Campaign Settings (Layout & display) brush resolution (`sectorGridDivisions`,
2-10, default 5) therefore only changes the *brush*; existing sectors never
get reinterpreted. Sectors live in world space like tokens: moving a tile
later does not move a sector. `MapState.sectors` is optional (always read as
`map.sectors ?? []`), no `schemaVersion` bump.

**Tile-relative brush grid.** `brushCellAt` finds the tile under the pointer
via `tileRect` (the real rendered rect: narrow "train car" strips, 90/270
swap, lane offsets) and splits *that* rect N x N. A grid anchored to the map
origin would cut half-cell-offset tiles into ragged cells. Edges are rounded
to 0.01px (128/5 = 25.6, 128/3 = 42.666...) so abutting cells compare equal.

**Geometry (`sectorGeometry.ts`).** `applyCell` builds a compressed grid over
all distinct edges, flips the cell, and re-emits row-runs merged vertically.
`traceSectorLoops` keeps only occupied/empty boundary edges (same idea as
`getMapOutlineSegments`), chains them into closed loops (holes become extra
loops) and drops collinear vertices, so one SVG `<path>` dash pattern flows
around corners.

**Exclusivity.** `paintSectorCell(..., 'add')` also removes the cell from
every other sector. Emptied sectors are kept (renameable) but render nothing
and are skipped in the legend (`nonEmptySectors`).

**Z-order: tiles -> sector shapes -> tokens -> sector names.** Tokens must
cover the dashed borders but never the names, so sectors render as two
layers (`SectorOverlay`'s `layer="shapes" | "labels"`):
- **Booklet/print** (`MapDiagramView`): shapes svg after the tiles, then the
  tokens, then the labels svg.
- **Map editor**: tiles and tokens share ONE Fabric canvas, so an HTML layer
  can't go between them. The shapes are instead rasterized into a single
  non-interactive Fabric image (`sectorImageRef` in `useFabricCanvas`, own
  `[sectors, canvasEl]` effect, swapped only once the new image has loaded so
  painting doesn't flicker; fixed 3 px per world px, capped for huge extents, over the sectors' own `worldExtent` (rect bounds + 1 cell, whole cells) with the image placed at left/top = the extent origin - sector coords may be negative, see `map-editor.md` "Viewport"). `restackSectors`
  runs after every reconcile pass and every image swap and sinks every tile
  to the bottom, then puts the image right above them: reconcile's token
  stacking (`tiles.length + token.order`) doesn't know the image exists, and
  tiles load async and `canvas.add` appends at the TOP, so a late-loading
  tile landed above the sectors before this (caught in browser
  verification). The image is not in `objectsRef`, so reconcile never touches
  it. The names stay in the HTML `SectorOverlay layer="labels"` above the
  whole canvas (inside a world-space transform wrapper covering tiles + sectors + 1 cell), which is also the sector-mode pointer-capture layer.

**Shapes are inline-styled markup** (`sectorMarkup.ts`: `sectorShapesMarkup`,
`sectorShapesSvgDocument`, `dashesMarkup`), not React + CSS classes: an SVG
loaded as an image (the editor's Fabric layer) can't see the page's
stylesheets, so one string builder with presentation attributes serves both
the editor image and the booklet (injected via `dangerouslySetInnerHTML`).
Ids inside are index-based (`<prefix>-clip<i>`), never sector ids, so imported
data can't inject markup; the booklet prefix comes from `useId`. Outline =
dashes drawn at *double* width inside a `<clipPath>` of the sector's rects:
only the inner half shows, so the line sits inset and two neighbouring
sectors show two parallel lines. Only the labels layer has CSS
(`.map-sector-label` in `print.css`); editor chrome is in `editor.css`.

**Editor interplay.** Sector mode is toggled by an "Edit sectors" button in
`MapEditModal`'s footer (state lives there, passed to `MapEditor` as the
`sectorMode` prop) - not a tab strip above the canvas.
In tile mode the overlay is `pointer-events: none` (sectors visible, Fabric
and drag-drop work as before). In sector mode it gets `.editing`
(`pointer-events: auto`) and `useFabricCanvas`'s `interactive` flag goes
false: a *separate small effect* sets `canvas.skipTargetFind` and discards the
active object - the creation/reconcile effects and their dep arrays are
untouched (see `map-editor.md`). Delete/Backspace is a no-op in sector mode.
Painting: pointerdown picks `remove` if the brush cell is already fully in
the active sector else `add`, continues in that mode while dragging (deduped
per cell, `setPointerCapture`); the first paint with no sectors auto-creates
one. Dragging the *active* sector's label **grip** (small red ✥ circle just
above the label, editor-only) shows a local override and writes
`setSectorLabelPosition` only on pointerup (one store write per gesture).
The label text itself is deliberately *not* a drag target: a freshly painted
one-row sector is narrower than its label, so a draggable text swallowed
paint/erase clicks on every cell under it (caught in browser verification).

**Label look/placement.** Font is Interstate 900 condensed, 16 world px
(about a third of a tile wide for "SECTOR A", like the printed boards). Not
`WC_Rhesus_B_Bta`: that's a splatter display face and renders the label as
blobs. Auto-placement (`sectorLabelPoint`) centers on the largest rect
*penalized by tall/thin aspect* - plain largest-area picked the one-cell
column of an L-shaped sector and pushed the word off the map edge.

**Legend.** `TokenLegendBox` takes `sectors` and appends a 70px-column item
per non-empty sector (CSS dashed chip + name); `MissionPage` adds the
non-empty sector count to `entryCount`. The layout solver is unchanged - it
only consumes the count.

**Border/fill style** (matches the printed boards): sector fill is 50% black,
drawn from the traced outline path with `fill-rule: evenodd` rather than
per-rect (abutting translucent rects leave darker anti-aliased seams).

The border is **individual dash polylines** (`sectorDashes` in
`sectorGeometry.ts`), not a `stroke-dasharray`: gaps between dashes must be
fully transparent, and every corner must be an L-shaped dash. Dashes are laid
out per edge, corner to corner: each edge gets a whole number of periods
(target `DASH_PERIOD = GRID_SIZE / 10`, i.e. exactly 2 per brush cell on the
default 5x5 grid) with a half dash at each end, so the two halves at every
corner join into one L. A single dasharray around the loop only does that
by luck - any edge that isn't an exact multiple of the period shifts the
phase. `dashesMarkup` (in `sectorMarkup.ts`) strokes them in three layers,
each at double width inside the sector clip so only the inner half shows:
black frame (3.5px, dashes extended 0.75px at both ends via `extendDash` for
black end caps), yellow (2.75px), thin black outer edge (0.75px, extended
dashes again) - yellow framed in black on all sides. The drop shadow (an
`feDropShadow` filter) sits on a wrapper `<g>` around the clipped group,
because SVG applies `filter` before `clip-path` on the same element and
would clip the shadow off. The legend's `SectorChip` reuses `dashesMarkup`
inside a small svg (its own viewport does the clipping), exaggerated - 1.3x
strokes, 16px period - so the dashes read at legend size.
