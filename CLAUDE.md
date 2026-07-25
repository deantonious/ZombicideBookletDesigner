# CLAUDE.md

Architecture notes and gotchas for working in this repo. See `README.md` for
user-facing docs (features, deployment, dev commands).

## Origin

This app replaced an old static-HTML single-mission prototype (Fabric.js map
editor + hardcoded print CSS, no persistence, no multi-mission support). It
was rebuilt from scratch as a React 19 + TypeScript + Vite client-only SPA —
see git history / prior conversation for the full original build plan if
needed. The old prototype's assets (tile/token/font images) were ported into
`public/`; two huge unused zip archives from the original `images/tiles/`
folder were deliberately excluded (251MB + 4.7MB, never referenced by code).

## Stack

React 19 + TypeScript + Vite, Zustand + immer (store), Fabric.js v7 (map
canvas), idb-keyval (IndexedDB autosave), html2canvas + jsPDF (PDF export,
lazy-loaded), nanoid (ids), vitest (unit tests). No router — single in-memory
"selected mission id".

## Data flow

`Campaign { schemaVersion, id, title, edition, pageSize, missions[] }`.
Each `Mission` owns its own `objectives[]`, `specialRules[]`,
`map: { tiles[], tokens[] }`, `bloodStains[]`, `legendPosition`. The store
(`src/store/campaignStore.ts`) is the single source of truth everywhere —
the map canvas, the booklet preview, and both edit modals all read/write the
same mission objects, so they never drift out of sync with each other.

`schemaVersion` has never been bumped even though fields were added/removed
during development (e.g. `includeBoxInsertPage` was added then later
removed entirely; `legendPosition` was added later still) —
`importExport.ts` does a loose cast, not strict schema validation, so
stray/missing keys in an old exported JSON are silently tolerated. Any code
reading a field added after the initial release must treat it as possibly
`undefined` at runtime even though the TS type says otherwise (see
`LegendPositionSelect`'s `mission.legendPosition ?? 'auto'` and
`resolveLegendPosition`'s `position: LegendPosition | undefined` parameter) —
a campaign imported from an old export, or loaded from a browser's
IndexedDB autosave predating the field, won't have it. Bump the version and
add a migration branch if a *breaking* shape change is ever needed.

## Map editor (`src/components/map/useFabricCanvas.ts`)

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

## Modals (`MissionEditModal`, `MapEditModal`)

Both modals share one header/body/footer chrome: black header bar with the
yellow title, a scrollable `.modal-body` in the middle, and a `.modal-footer`
pinned to the bottom holding every action button (`Done`, plus `Clear`/
`Delete Selected` for the map editor). `.modal-panel` owns the 4px black
border and `overflow: hidden`; only `.modal-body` scrolls — the header and
footer must never scroll out of view.

`MapEditor` still owns the Fabric canvas/`useFabricCanvas` hook and its
clear/delete-selected logic directly (this split from the old combined
mission modal is deliberate, see the Map editor section above) — but the
modal, not `MapEditor`, decides where those buttons live on screen.
`MapEditor` is wrapped in `forwardRef` and exposes `{ clear, deleteSelected }`
via `useImperativeHandle`; `MapEditModal` holds the ref and renders the
actual `<button>`s in its own footer. Reach for this pattern again if a
future modal needs a child's imperative action available to a button the
*modal* renders, rather than lifting the child's internal state up.

## Legend (`TokenLegendBox.tsx`, `.token-legend*` in `print.css`)

`Mission.legendPosition` is `'auto' | 'top' | 'right' | 'bottom' | 'left'`,
editable from both the mission modal (`MissionSettingsForm`) and the map
modal (`LegendPositionSelect`, a single component shared by both).
`resolveLegendPosition(position, tiles)` in `tileDiagram.ts` resolves
`'auto'`: a map wider than it is tall (in grid cells) puts the legend on
`bottom`, everything else defaults to `right`.

**The row/column scheme is symmetric on purpose.** Both `.map-and-legend`
(map + legend) and `.token-legend` (strip + item grid, *inside* the legend)
use the exact same four `pos-*` rules:

```
pos-right:  flex-direction: row
pos-left:   flex-direction: row-reverse
pos-bottom: flex-direction: column
pos-top:    flex-direction: column-reverse
```

Applied to `.map-and-legend`, this puts the legend on the correct side of
the map without ever reordering the JSX (`<MapDiagramView>` then
`<TokenLegendBox>` always, in that order). Applied to `.token-legend`, the
exact same four rules put the black/yellow strip on whichever edge of the
legend box faces the map — because "faces the map" and "row vs.
row-reverse" happen to be the same question both times. If you ever add a
fifth position, work out its row/column + reverse value the same way rather
than special-casing it.

**`pos-top`/`pos-bottom` also need `.token-legend { width: auto }`** — the
parent's `align-items: stretch` (which makes the legend span the map's full
width when stacked above/below it) does nothing on a child whose own
`width` is already a specific value (`fit-content`, the default for
`pos-right`/`pos-left`) rather than `auto`. Forgetting this override is a
silent no-op, not an error — the legend just quietly stays narrow.

**Triangles are a tiled SVG `background-image`, not discrete DOM elements**,
so they repeat to fill however long the strip renders (more triangles on a
longer strip, never bigger ones) with no JS measuring anything. The SVG's
`viewBox` is sized in real pixels (1 unit = 1px), not an abstract 0-100
scale, so the gap/margin numbers baked into the polygon points are exact —
read the current values directly from `print.css` rather than assuming
they match anything written here, they've been retuned more than once.
Each of the four `pos-*` variants needs its own polygon (tip direction) and
`background-size`/`background-repeat` axis (`repeat-y` for the vertical
`pos-right`/`pos-left` strips, `repeat-x` for the horizontal
`pos-top`/`pos-bottom` ones).

## Tile road connectivity (`src/data/tileMetadata.ts`)

`TILE_METADATA` records which edges (`top`/`right`/`bottom`/`left`, in the
tile art's own unrotated orientation) have a connecting street, **derived by
visually inspecting each tile's PNG** in `public/images/tiles` — this is not
guessable from the tile name. It's deliberately not exhaustive: only tiles
1-9 and 16-21 are covered (the "street" tiles actually used so far).
Tiles 10-15 are non-street Rue Morgue art (helipads, an open field, mansion
rooms, a hedge maze) and correctly have no entry/an empty array — don't
assume every tile name has street edges just because it's missing from the
map. Extend this table by looking at the art, not by pattern-matching tile
numbers.

`rotatedRoadEdges(tileName, rotation)` rotates the base edges by the tile's
*placed* rotation to get which edges are streets *as rendered on the
board*. CSS `rotate(deg)` is clockwise, so a positive rotation shifts each
base edge forward through `['top','right','bottom','left']` — rotating 90°
moves whatever was the top edge to where the right edge now is. Two
adjacent placed tiles are correctly connected only if one's `right`/`bottom`
edge and the other's matching `left`/`top` edge are *both* present or
*both* absent — a mismatch (one has a street stub, the other a solid wall)
is the bug to avoid, not "every adjacent pair must have a street."

## Example campaign (`src/data/exampleCampaign.ts`)

"Load Example Campaign" (sidebar) calls `createExampleCampaign()`, which
builds a full 3-mission campaign from the same factories the store uses
(`createMission`/`createObjective`/`createSpecialRule`/`createBloodStain`),
not a frozen JSON blob — every load gets fresh `nanoid()` ids.

Tile layouts are hand-picked combinations of tile name + rotation verified
against `tileMetadata.ts` to actually connect (see above) — `roadPoint(gridX,
gridY, edge, along?)` returns the canvas-pixel point near the middle of a
placed tile's named road edge, for placing a token *on* that street rather
than guessing coordinates. `exampleCampaign.test.ts` is a permanent
regression test that walks every mission's tiles and asserts no adjacent
pair mismatches — if you edit a mission's tile layout, this will catch a
disconnected/mismatched street.

Car and spawn-zone token art have different native orientations (car PNGs
are portrait/nose-up at rotation 0, spawn-icon PNGs are landscape), so
"rotate to match the street direction" is a different formula for each —
see `spawnRotationForEdge` (and keep the same logic in mind if cars are
reintroduced: vertical streets = 0°/180°, horizontal = 90°/270°, opposite
for spawn icons). Current example-campaign token rules, enforced by hand
when editing this file (not by a validator): exactly one Survivor Starting
Zone and one Exit per mission, no cars on a map smaller than 3x3 tiles, no
Door or Light Beam tokens.

## Print / PDF (shared rendering path)

`BookletPreview` → `MissionPage` (+ `Page`) is the *single* visual source of
truth for the on-screen preview, `window.print()`, and PDF export — no
separate "print-only" component tree to keep in sync.

- **Print CSS** (`@media print` in `print.css`) hides `.app-sidebar` (which
  now contains the campaign settings, mission list, *and* the toolbar
  actions — `Toolbar.tsx` renders into the sidebar as `.sidebar-actions`,
  there's no separate top toolbar bar anymore), `.modal-overlay` (and
  anything else tagged `.no-print`), and forces `.app-shell`/`.app-main` to
  `height:auto; overflow:visible` — necessary because the preview lives
  inside the normal (height-constrained, scrollable) app layout now, not a
  dedicated full-viewport overlay.
- **Modal overlays must render as a sibling of `.app-shell`**, not nested
  inside it — full-viewport `position:fixed`, high z-index, blocks all
  clicks to the sidebar while open (verified: this is what actually
  prevents "delete the mission currently open in its own modal" from being
  reachable through the UI at all, rather than needing to handle that case
  gracefully).
- **PDF export** (`src/pdf/exportPdf.ts`) rasterizes each `.page` via
  html2canvas at `scale: 2`, encoded as **JPEG at 0.85 quality, not PNG** —
  the page backgrounds are photographic/noisy dust textures that barely
  compress under PNG's lossless DEFLATE (one page came out ~48MB as PNG vs.
  under 1MB as JPEG). Also explicitly awaits every `<img>`'s `load`/`error`
  event (`waitForImages`) before capturing, in addition to
  `document.fonts.ready` — don't remove this even though it looks
  redundant now that the preview is always mounted; it's the difference
  between working and a race condition if a mission's images haven't
  finished loading yet when Export PDF is clicked immediately.

## Side-strip ribbon (`SideStrip.tsx` / `.side-strip` in `print.css`)

The ribbon text is rotated -90° to read bottom-to-top. It's anchored so the
text *starts* near the bottom of the page and extends upward (not vertically
centered), via `transform-origin: 0% 100%` (the box's own bottom-left
corner) + `transform: rotate(-90deg)`. This pivot choice requires a
horizontal correction (`left: calc(50% + Npt)`) sized to roughly half the
tallest inline content's line-height (`.doc-type`, with `line-height: 1`).
**Treat this offset as empirically-tuned, not derived from a formula that
self-adjusts** — read the current `Npt` value straight from `print.css`
rather than recomputing it from `.doc-type`'s current font-size; the two
have drifted apart before (the offset was retuned by hand without the
comment's stated math being updated to match) and re-deriving "half of X"
from a stale assumption will just reintroduce the same drift. If the
tallest glyph's size changes, re-measure the rendered bounding box and
retune the offset empirically again.

Also note: `writing-mode: vertical-rl`/`tb-rl` was tried first for this
ribbon and **rendered upside-down/mirrored specifically under html2canvas**
even though it looked correct in native browser print — html2canvas's
support for CSS writing-mode is incomplete. The current plain-`rotate()`
approach was chosen specifically because it's a lowest-common-denominator
transform that both rendering engines handle identically. Don't switch back
to `writing-mode` for this element without re-checking the PDF export path.

## Blood stains

`BloodStain.offsetX/offsetY` represent the glyph's **center**, not its
top-left corner — `BloodStainOverlay` applies
`transform: translate(-50%, -50%) rotate(...)` to center the element on its
`left`/`top` CSS position. This matters for anything that computes a new
stain position (click-to-add, drag, Regenerate): the coordinate you compute
*is* the desired center, no further adjustment needed.

`BloodStainOverlay`'s pointerdown handler calls both `preventDefault()` and
`stopPropagation()`, plus a same-effect `onClick` stopPropagation — this is
deliberate belt-and-suspenders to stop a drag/click on an *existing* stain
from bubbling up to the page's click-to-add handler and creating a
duplicate stain underneath it. `preventDefault()` on `pointerdown` already
suppresses the synthetic `click` in most modern browsers, but that
behavior isn't universal, hence the explicit `stopPropagation` too.

`regenerateRandomBloodStains(missionId, stains)` is deliberately
page-size-agnostic in the store — it just atomically replaces
`mission.bloodStains` with whatever array it's given. The *caller*
(`MissionPage`) computes random positions from the live `.page` element's
own `getBoundingClientRect()` (via a ref), not a hardcoded pixel-size table
per `PageSize` — more robust if the page's CSS dimensions/padding ever
change. It also reject-and-resamples (up to 20 attempts) against a second
ref on `<main>` so random stains land outside the actual mission
text/map content, not just anywhere on the page.

**Selecting a stain** (click, tracked as local `selectedStainId` state in
`MissionPage`, not in the store — purely a view concern) shows
`StainSelectionHandles`: a dashed bounding box with a drag-to-rotate handle
and a drag-to-resize handle, both writing straight to the store. There is
no separate numeric-offset/rotation/size form anymore — this replaced one
(`BloodStainEditor`, since deleted) entirely; don't recreate it.

**`<main>` sits *above* stains in paint order but must stay transparent to
clicks.** `.page main` has `position: relative; z-index: 2` so mission text
is never visually hidden behind a stain that happens to land under it, but
also `pointer-events: none` — without that, `<main>`'s bounding box (which
often covers most or all of the page once a mission has a few objectives/
rules) would intercept clicks meant for any stain underneath it, and
"select a stain to move/resize/rotate it" would silently stop working for
any stain in that area. `.map-diagram.clickable` (inside `main`, needs its
own click-to-open-map-editor handler) opts back into
`pointer-events: auto` explicitly; add the same override for any future
interactive element placed inside `main`.

## Testing approach

Permanent test suite is `vitest` unit tests only — pure-function/store-logic
coverage, no DOM:
- `store/campaignStore.test.ts` — store actions
- `components/map/tileDiagram.test.ts` — tile-bounds/diagram math and
  `resolveLegendPosition`
- `data/tileMetadata.test.ts` — `rotatedRoadEdges`
- `data/exampleCampaign.test.ts` — regression test asserting every mission's
  tile layout has no mismatched road edges (see Example campaign above)

There is **no permanent Playwright/e2e suite** in this repo by design (kept out of
`package.json` deps) — during development, UI changes were verified with
disposable Playwright scripts:

1. `npm install -D playwright` (+ `npx playwright install chromium` once,
   binary is cached globally after that)
2. A dev-only debug hook is wired up in `main.tsx`:
   `if (import.meta.env.DEV) window.__campaignStore = useCampaignStore` —
   tree-shaken out of production builds, but lets a Playwright script drive
   the store directly (`page.evaluate(() => window.__campaignStore.getState().addMission())`)
   instead of clicking through forms for setup.
3. Write a throwaway `.mjs` script using `chromium.launch()`, exercise the
   flow, screenshot/assert, `console.log` findings.
4. **Delete the script(s) and `npm uninstall playwright` when done** — don't
   leave these lying around or in `package.json`.

This caught several real bugs during development that type-checking/lint
alone would not have (the `useFabricCanvas` dependency-array bug above; a
48MB-vs-1MB PDF size regression from choosing PNG; the side-strip rendering
upside-down specifically under html2canvas) — prefer this over trusting
"it type-checks" for any change touching Fabric.js, print CSS, or PDF
export.
