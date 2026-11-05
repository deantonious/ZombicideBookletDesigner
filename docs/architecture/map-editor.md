# Map editor (`src/components/map/useFabricCanvas.ts`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

Fully data-driven: the store's `mission.map.{tiles,tokens}` is the source of
truth, Fabric objects are a derived view reconciled via a diff effect (add
new / remove stale / update transforms). Store writes only happen on
`object:modified` (mouse-up), never on every `object:moving` tick, so the
reconciliation effect never fights an in-progress drag.

**Two effects, and their dependency arrays matter more than they look:**
- Effect 1 (`[canvasEl]`): creates/disposes the actual `fabric.Canvas`.
- Effect 2 (`[tiles, tokens, canvasEl]`): reconciles Fabric objects against
  store state. **`canvasEl` must stay in this dependency array even though
  the effect body never reads it directly.** `MapEditor` mounts the
  `<canvas>` via a `useState` + ref-callback (`setCanvasEl`), which means
  `canvasEl` starts `null` and only becomes the real element on a *second*
  render triggered by the ref callback. If a mission already has
  tiles/tokens when the modal opens, `tiles`/`tokens` are referentially
  identical across both renders (nothing in the store changed) — without
  `canvasEl` in the deps, React skips re-running the reconcile effect on
  the render where the canvas actually became valid, and the existing
  map silently fails to render until some unrelated store mutation happens
  to fire the effect again. This was a real bug caught during development
  (fixed in the same session the `MapEditModal` was split out from the
  general mission modal) — don't "clean up" this dependency array without
  re-testing "open the map editor for a mission that already has tiles."

**Auto-select-on-add heuristic:** newly created tiles/tokens are
auto-selected (`canvas.setActiveObject`) so the user can immediately
rotate/move what they just placed, but *not* when opening an existing
mission's already-populated map (that would jump-select an arbitrary
pre-existing item). This is decided by counting how many objects were
newly created in *this* reconcile pass (`createdCount === 1`) — not by a
"has this loaded before" ref flag. A ref-based flag was tried first and
was subtly wrong under React StrictMode's dev-mode double effect
invocation (a cancelled/superseded invocation could flip the flag before
the real one ran). Counting actual objects created this pass is immune to
that because a cancelled invocation's `cancelled` guard prevents it from
creating anything in the first place.

**Auto-bring-to-front:** a `mouse:down` handler brings whatever was clicked
to the front (`canvas.bringObjectToFront`), persisting the new order via
the store's `bringTokenToFront` for tokens (tiles have no persisted
z-order field — matches pre-existing behavior, not something introduced
here).

**Rotation is only reachable through a dedicated icon control**
(`styleRotationControl` in `useFabricCanvas.ts`), not by grabbing the
object's center or an edge — every other corner/edge control stays hidden
(`CONTROL_VISIBILITY`), so this custom `mtr` control is the only one left.
This is the third design tried: Fabric's stock top-center handle (40px
above the object's own top edge) renders off-canvas for a tile/token near
row 0, under the `TilePicker` panel stacked above the canvas in the DOM;
moving it to the object's own center fixed reachability but put the
handle's hit area exactly where a user naturally grabs to *move* the
object, so a center-drag would frequently rotate by accident instead
(the reported bug). Anchoring a small drawn icon (red circle, white ↻
glyph — overriding the control's `render`, not using Fabric's default
square/circle corner marker) to the object's own top-right corner solves
both: it's never near the center, and being corner-anchored rather than a
fixed canvas-space offset, it moves with the object instead of ever
landing off-canvas. The offset direction differs by kind: **tiles** get
an inward offset (`offsetX/Y` pulling the icon inside the art, so it
reads as a button sitting on the tile — `withConnection: false`, no leash
needed); **tokens** get an outward offset (icon sits just outside the
token's small bounds, `withConnection: true` so a leash line still ties
it visually to the token) — an inset icon on a token would either cover
most of it or land past its own center, since tokens render far smaller
than a full tile cell (see `defaultTokenScale`). Verified interactively
via a throwaway Playwright script: reading `object.oCoords.mtr` directly
(not hand-deriving Fabric's control coordinate math, which goes through a
non-obvious viewport-zoom-canceling transform chain) gave ground-truth
screen coordinates to drive real mouse gestures against, confirming a
center-drag still just moves (`_currentTransform.action` never becomes
`'rotate'`) while a drag from the icon does.

**`TilePicker`'s native drag ghost is rebuilt to match the actual
on-canvas render size**, not the browser's default (a snapshot of the
picker thumbnail at its fixed CSS size — 128px tiles / 64px tokens,
unrelated to how big the item renders once dropped: a tile fills one
`GRID_SIZE` cell at the editor's current view zoom (`viewZoom` prop, from
`useMapViewport`, changes as the user zooms), and a token is further scaled per-asset by `defaultTokenScale`). `handleDragStart` clones the source `<img>`,
resizes it to the real target dimensions, and calls
`dataTransfer.setDragImage` on it (positioned off-screen, removed on the
next tick — the browser snapshots it synchronously at dragstart, so it's
safe to discard right after), centered under the cursor to match
`MapEditor`'s `handleDrop`, which always treats the raw drop point as the
new object's center. Requires `viewZoom` threaded down from `MapEditor` as a prop.

**Half-cell snapping and overlap rejection.** Tiles snap to steps of half a
cell on both axes (`SNAP_STEP = 0.5`, `snapGridCoord(px)` in
`src/data/mapGeometry.ts`), so a tile can sit centered over the seam between
two others; `PlacedTile.gridX/gridY` are therefore multiples of 0.5. The same
helper is used by `object:moving`, `object:modified` (both in
`useFabricCanvas.ts`) and `MapEditor.handleDrop`, so a dropped tile lands
exactly where a dragged one would. Exception: a narrow Western "train car"
tile's *lane axis* (y at 0/180, x at 90/270) still snaps to whole cells
(`snapTileCenter`) - its lane offset is a third of a cell, which a half-cell
step would round up to a full half-cell jump and re-snap the tile off its
lane (`object:moving` writes the offset into `left/top`, `object:modified`
snaps that value again). Overlaps are **blocked in the UI only**:
`tileOverlaps(tiles, candidate, ignoreId)` (`tileDiagram.ts`, built on
`tileRect`, which uses the tile's real rendered rect - ratio swap at 90/270
plus lane offset - not its full cell) is checked in `object:moving` (live
feedback: `setOverlapFeedback` dims the tile and thickens a red border),
`object:modified` (on overlap the store is *not* written and the Fabric
object is restored from `tilesRef` incl. lane offset + `setCoords()` +
`requestRenderAll()` - the reconcile effect won't do this because nothing in
the store changed, so it never re-runs) and `handleDrop` (a drop onto an
occupied spot adds nothing). Rotation goes through the same check, since a
narrow tile can start overlapping after rotating. `campaignStore.addTile/
updateTilePosition` deliberately don't enforce it, so imported data with
overlaps still loads. Edge-touching tiles are not overlaps (0.5px epsilon).
Downstream consumers of tile positions (`tileDiagram.ts`'s outline/spans
now trace on a 6-per-cell sub-grid, `TileDiagramView`'s absolutely
positioned chips) are covered in `legend-sizing.md` / `print.md`.

**Sectors mode.** `MapEditor` takes a `sectorMode` prop, toggled by the "Edit sectors" button in `MapEditModal`'s footer;
`useFabricCanvas` takes an `interactive` flag (own small effect toggling
`skipTargetFind`, reconcile deps untouched) and a `SectorOverlay` (names only)
sits above the canvas. The sector shapes are a Fabric image kept between the
tiles and the tokens (`restackSectors`, called at the end of every reconcile
pass) - see `sectors.md`.

## Viewport: pan, zoom, unbounded world (`useMapViewport.ts`)

The world is unbounded: `snapGridCoord` only clamps to +-`MAP_WORLD_LIMIT_CELLS` (100) as a sanity limit, so
tiles can be dropped/dragged to negative grid coords (left of / above the existing map) and tokens to any x/y over a
tile. No migration or normalisation is needed: print, `tileDiagram.ts` bounds/chips and `MapDiagramView` are all
relative to the tiles' bounding-box min corner. The old fixed 5x5 board / CSS shrink-to-fit scale-box
(`canvasScale`, `--zcb-canvas-scale`) is gone.

- The Fabric `<canvas>` fills `.map-canvas-viewport` (`.map-canvas-stage` is a plain `position:absolute; inset:0` div).
  `useMapViewport` sizes it with `canvas.setDimensions` in its own effect (deps `[viewportSize, canvasEl]`) -
  `useFabricCanvas`'s creation/reconcile effects get NO new deps and the canvas is created with Fabric's default size.
- View = Fabric `viewportTransform` `[z,0,0,z,panX,panY]`, always changed via `zoomToPoint` / `setViewportTransform` /
  `relativePan` and mirrored into React state (`view`) for the sector-label wrapper, picker ghost and zoom readout.
  Coordinate math (`clientToWorld` in `MapEditor`, used by `handleDrop` and sector painting) reads the CURRENT view
  straight from Fabric (`getView()`), not the state, so it can't be a frame stale: world = (client - stage rect - pan) / zoom.
- Zoom 0.15-3 (`MIN/MAX_EDITOR_ZOOM`); `DEFAULT_EDITOR_ZOOM` 1.5 is the cap used by fit and counts as "100%" in the
  readout. Wheel (DOM-level, `passive:false`, `0.999 ** deltaY`) zooms around the cursor; `+`/`=`/`-`/`0` keys (same
  INPUT/TEXTAREA/SELECT guard as Delete, no Ctrl/Meta/Alt) and the bottom-right `.map-zoom-controls` cluster zoom about the
  viewport centre / fit.
- Pan: left-drag on EMPTY canvas (Fabric `mouse:down` with no target; `selection` is false) and middle-drag anywhere
  (DOM capture-phase pointer handler, plus a `mousedown` preventDefault to kill browser autoscroll). Cursor `grab`/`grabbing`
  via `canvas.defaultCursor`. In sector mode the label overlay captures left-drags inside its box (tiles + sectors + 1 cell
  padding); dragging outside it still pans (`skipTargetFind` => no target).
- Fit: the first viewport measurement fits tiles' rects + tokens (+0.5 cell padding, capped at 1.5, centred; empty map =
  the 0..640 area). Tiles changing never refits; a later viewport resize keeps the world point at the viewport centre
  fixed (pan shifts by half the size delta). The "Fit" button / `0` re-run it. Extra-map tabs remount `MapEditor`
  (`key`), so each map is fitted fresh.
- Background: filled `#f2f0ea` on the lower canvas in a `before:render` handler (Fabric fires it after `clearContext`,
  before objects, ctx still untransformed). There is deliberately **no grid** - cell grid lines were tried and removed
  at the user's request.
- Gotcha: the HTML `SectorOverlay layer="labels"` sits in `.map-sector-overlay-wrap`, an absolutely positioned div with
  `transform: translate(panX + originX*zoom, panY + originY*zoom) scale(zoom)` (`transform-origin: 0 0`), width/height =
  the extent. The translate must include the extent origin * zoom (the svg viewBox starts at the origin).

**Extra maps.** `MapEditModal` shows a `MapTabs` strip above the canvas and passes `mapId` (null = main map) to `MapEditor`, which passes it to `useFabricCanvas` and to every store map action (optional trailing `mapId` arg). `MapEditor` is rendered with `key={mapId ?? 'main'}` so each map gets a fresh Fabric canvas; the reconcile effect's dependency arrays are unchanged (it just selects the map's tiles/tokens/sectors). `mapIdRef` mirrors `missionIdRef` for the `object:modified`/`mouse:down` handlers created once in effect 1. See `extra-maps.md`.

**Rotate map.** The `.map-zoom-controls` cluster has a ↻ button (`mapView.rotate`, disabled when the map has no tiles, tokens or sectors) that rotates the whole map being edited 90 degrees clockwise as a rigid body: `rotateMapClockwise` (`src/data/mapRotation.ts`, pure) via the store's `rotateMap(missionId, mapId?)`. The pivot is the tiles' CELL bounds (items' px bounding box when there are no tiles), so grid values stay multiples of 0.5 and the map's top-left stays put: `gridX' = minX + maxY - gridY`, `gridY' = minY + (gridX - minX)`, tile `rotation + 90`; tokens/sector rects/labels use the same quarter turn in px (`x' = ox + (bottom - y)`, `y' = oy + (x - ox)`; rect `w`/`h` swap; labels only when both set). A narrow tile's `subLane` is unchanged because `tileLaneOffset`'s table is itself a clockwise quarter turn. Four rotations return the original data. Known quirk: a narrow tile's lane axis is expected to be a whole cell (`snapTileCenter`) but swaps axis on rotation, so when the map's bounds are half-cell the rotated narrow tile can sit on a half-cell lane axis and snaps a half cell on its next drag. `MapEditor` discards the Fabric selection first, then refits through a flag consumed by an effect on `map` (`fit` reads the map through a ref updated in render, so fitting inside the click handler would use the old bounds); other tile edits still never refit. The reconcile effect calls `setCoords()` for existing tiles AND tokens so hit-testing works right after. `Mission.layout` is not touched (stale manual overrides are clamped by the solver; Reset exists).

## Tile colour setting (live swap)

`useFabricCanvas` has an effect keyed on `useTileColourMode()` that walks `objectsRef` and calls `FabricImage.setSrc(tileImageUrl(name, mode))` on each
tile, then `requestRenderAll()`. Variants have the same pixel size as the originals, so scale/position/selection are untouched (verified: selected tile
keeps its outline). Newly created tiles read the current mode via `tileImageUrl`'s default. See `multi-game-tile-catalog.md` ("Tile colour variants").
