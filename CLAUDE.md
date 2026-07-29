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
canvas), idb-keyval (IndexedDB autosave), nanoid (ids), vitest (unit tests).
No router — single in-memory "selected mission id". There is no PDF export —
`window.print()` (native browser print/save-as-PDF) is the only output path;
see the Print section below.

## Static asset URLs / subpath deployment

`vite.config.ts` sets `base: './'` specifically so the same `dist/` build
works whether deployed at a domain root or several directories deep (e.g.
`https://example.com/zombicide/`) without rebuilding - see README's
deploy section. This has a real, non-obvious split depending on *how* an
asset is referenced:

- **CSS `url(/images/...)` / `url(/fonts/...)`** (`fonts.css`, `print.css`'s
  page background/side-strip images) - these look like root-absolute paths
  but Vite's CSS pipeline actually resolves them against the `public/`
  directory and rewrites them to be relative to the final bundled CSS file
  (confirmed in a production build: source `url(/fonts/Crackhouse.ttf)`
  became `url(../fonts/Crackhouse.ttf)` in `dist/assets/*.css`) - these
  work correctly under any `base` with zero extra effort.
- **A literal path string in TS/TSX** (e.g. `'/images/foo.png'` used
  directly as a prop or object field) is **not** touched by Vite at all -
  it's just a string, indistinguishable at build time from any other
  string. This is a real bug that shipped once: `exampleCampaign.ts` set
  the sample cover's `illustrationDataUrl` to the literal
  `'/images/default_cover.png'`, which resolves in the browser as
  `https://<domain>/images/default_cover.png` - correct only when the app
  happens to be deployed at the domain root, and broken (404) under any
  subpath deployment (e.g. `.../zombicide/`), because a root-absolute
  path is by definition domain-root-relative, not deploy-path-relative.
  Fixed by routing it through `assetUrl()` (`data/assetManifest.ts`)
  instead, same as every other JS-referenced image
  (`tileImageUrl`/`tokenImageUrl`/`itemImageUrl` already did this
  correctly) - `assetUrl()` prepends `import.meta.env.BASE_URL` (Vite
  replaces this with the configured `base`, `'./'`), producing a
  `./images/...`-relative path the browser resolves against the current
  page URL correctly regardless of deployment depth.
- **Rule of thumb**: any new hardcoded `public/`-asset reference written
  directly in TS/TSX (not inside a `.css` file) must go through
  `assetUrl()` - grep for stray `'/images/` or `'/fonts/'` literals if
  something 404s only when deployed under a subpath but works in local dev
  (dev always serves from root, so this class of bug is invisible until an
  actual subpath deployment).

## Data flow

`Campaign { schemaVersion, id, title, edition, pageSize, missions[] }`.
Each `Mission` owns its own `objectives[]`, `specialRules[]`,
`map: { tiles[], tokens[] }`, `bloodStains[]`, `legendPosition`. The store
(`src/store/campaignStore.ts`) is the single source of truth everywhere —
the map canvas, the booklet preview, and both edit modals all read/write the
same mission objects, so they never drift out of sync with each other.

`schemaVersion` has never been bumped even though fields were added/removed
during development (e.g. `includeBoxInsertPage` was added then later
removed entirely; `legendPosition` was added later still; `Mission.artworks`
and `Campaign.customArtworks` later still) —
`importExport.ts` does a loose cast, not strict schema validation, so
stray/missing keys in an old exported JSON are silently tolerated. Any code
reading a field added after the initial release must treat it as possibly
`undefined` at runtime even though the TS type says otherwise (see
`resolveLegendPosition`'s `position: LegendPosition | undefined` parameter,
and `mission.layout ?? {}`, read defensively everywhere the per-mission
layout overrides are consumed) — a campaign imported from an old export, or
loaded from a browser's IndexedDB autosave predating the field, won't have
it. Bump the version and add a migration branch if a *breaking* shape
change is ever needed.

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
`GRID_SIZE` cell at `EDITOR_ZOOM * canvasScale` — which itself shrinks/
grows with the modal's size — and a token is further scaled per-asset by
`defaultTokenScale`). `handleDragStart` clones the source `<img>`,
resizes it to the real target dimensions, and calls
`dataTransfer.setDragImage` on it (positioned off-screen, removed on the
next tick — the browser snapshots it synchronously at dragstart, so it's
safe to discard right after), centered under the cursor to match
`MapEditor`'s `handleDrop`, which always treats the raw drop point as the
new object's center. Requires `canvasScale` threaded down from
`MapEditor` as a prop, since the picker itself has no reason to otherwise
know the canvas's current fit-to-viewport scale.

## Empty-map placeholder (`MapDiagramView.tsx`)

A mission with no tiles/tokens yet (`getTileBounds` returns `null` and
`map.tokens.length === 0`) doesn't render nothing — `MapDiagramView` renders
a small click-to-open-map-editor button (`.map-diagram-placeholder`, styled
as a black-bordered, `#ffcb05` "Zombicide yellow" comic-sticker button, same
box-shadow/hover-lift language as the sidebar's `.btn`) instead of the usual
tile/token canvas. The outer `.map-diagram-scale` wrapper still reserves the
*full* solver-sized single-cell footprint `getMapPixelSize` returns for an
empty map (so `solveMissionLayout`'s layout budget — and the page — don't
jump when a real map is later added), but a `.map-diagram-scale-empty`
modifier centers a small fixed-size button inside that reserved area rather
than stretching the placeholder to fill it.

**The click handler, `cursor: pointer`, and the `pointer-events: auto`
opt-in all live on the button itself, not the large outer wrapper.** This
was a real bug during development: an earlier version put `onClick` and the
`clickable` class on the outer `.map-diagram` div (matching how a *real*
map's whole canvas is clickable), which made the pointer cursor - and the
click target - cover the entire reserved layout footprint, so hovering
empty space far from the visible button still showed a pointer and could
still open the map editor. Scoping both to `.map-diagram-placeholder`
fixed the cursor, but also surfaced the `<main>` `pointer-events: none`
gotcha (see the Blood stains section below) from a new angle: unlike a real
map, this button no longer sits inside anything carrying the `.clickable`
class, so `.page main .map-diagram-placeholder` needs its own explicit
`pointer-events: auto` rule alongside `.map-diagram.clickable`'s — without
it the button doesn't just look unclickable, it silently *is* unclickable.

## Modals (`MissionEditModal`, `MapEditModal`, `ConfirmModal`)

Every modal shares one header/body/footer chrome: black header bar with the
yellow title, a scrollable `.modal-body` in the middle, and a `.modal-footer`
pinned to the bottom holding every action button (`Done`, plus `Clear`/
`Delete Selected` for the map editor). `.modal-panel` owns the 4px black
border and `overflow: hidden`; only `.modal-body` scrolls — the header and
footer must never scroll out of view. There is now one generic wrapper for
the simplest case, though: `ConfirmModal.tsx` reuses this exact chrome for a
one-off confirm/cancel or OK dialog, clamped narrower via a `.confirm-panel`
modifier (`max-width: 460px`, vs. the base `.modal-panel`'s 1100px, which
suits the map/mission editors, not a one-line prompt) — reach for this
before hand-rolling another bespoke modal for a simple confirm/alert need.

**`window.confirm()`/`window.alert()` are gone from the whole app (5 former
call sites), replaced by `ConfirmModal` + a standalone `src/store/
dialogStore.ts`.** Two constraints drove the design: (a) the documented hard
rule above that a modal overlay must render as a sibling of `.app-shell` —
but both call sites (`Toolbar.tsx`'s import/load-example/reset confirms,
`MissionList.tsx`'s delete confirm) live *inside* `.app-sidebar`, so the
dialog can't be rendered where it's triggered; hence a tiny Zustand store
(mirroring `appSettingsStore.ts`'s precedent for small standalone UI-state
stores) holding the one pending dialog, called imperatively via
`useDialogStore.getState().confirm(...)`/`.alert(...)` rather than prop-
drilled down through Toolbar/MissionList. (b) `Toolbar`'s import flow
`await`s `readCampaignFromFile(file)` **before** confirming (so a bad file
fails fast with an alert instead of bothering the user with a confirm for a
file that wouldn't import anyway) — that ordering only works if `confirm()`
is itself awaitable, so both methods return Promises (`resolve`d by
`respondConfirm`/`respondAlert`, called from `ConfirmModal`'s buttons/
overlay-click/Escape), not fire-and-forget callbacks. The store holds
already-`t()`-resolved strings, not translation keys — callers do their own
`t()` so the store itself stays i18n-agnostic. Opening a second dialog while
one is pending resolves the stale one as cancelled (`cancelPending`) rather
than leaking its promise forever, since `ConfirmModal` can only ever show
one at a time. Overlay click and **Escape** both resolve as cancel — Escape
is new, none of the other modals in this section have a keyboard-dismiss
path. **Outstanding follow-up, not yet done**: the four `CampaignImportError`
messages thrown in `src/store/importExport.ts` are hardcoded English
strings, and now surface verbatim inside this styled modal instead of a raw
`alert()` — they still aren't routed through `t()`.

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

`Mission.legendPosition` is `'auto' | 'top' | 'right' | 'bottom' | 'left'`.
There is no dropdown for it anywhere anymore. The map modal's copy was
replaced by `LegendEnabledToggle` (on/off only, not position) first — see
that component's own doc comment; the mission modal's `LegendPositionSelect`
survived longer but was deleted later still, once dragging the legend
directly in the booklet preview (see "Per-mission manual overrides" below,
the **legend** move grip's four drop zones) made a second, redundant way to
set the same field pointless. `resolveLegendPosition(position, tiles)` in
`tileDiagram.ts` resolves `'auto'`: for a solid rectangular layout (every
cell in the bounding box occupied) it's just aspect ratio — a map wider
than it is tall (in grid cells) puts the legend on `bottom`, everything
else defaults to `right`; for an irregular layout (gaps in the bounding
box — an L-shape, a staircase/pyramid) aspect ratio of the bounding box is
the wrong question, and the choice instead comes from the edge-flush tile
spans described below (see "The legend is now ALWAYS attached to one of
the map's four sides").

**Map/legend/tile-diagram fitting** (`missionLayout.ts` +
`MissionPage.tsx`): all sizing/placement of the map, legend, and
required-tiles diagram is decided by one pure function,
`solveMissionLayout` in `src/components/booklet/missionLayout.ts` — it
replaced the old fixed 320px `MAX_MAP_RENDER_SIZE` cap. Auto mode makes
the map as big as fits: the horizontal budget is `CONTENT_WIDTH` per
`PageSize` (page CSS width minus `main`'s 60+90px side padding minus
`.mission-map-section`'s own 20px side padding — forgetting the section
padding once made the row wider than its container, which silently broke
`margin: 0 auto` centering and put the row 9px from the side ribbon; a
row that fits the true container clears the ribbon by ≥17px for free,
which covers the required 15px minimum with no separate ribbon term), the
vertical budget is *measured* by `useAvailableMapSectionHeight`
(ResizeObserver on `.mission-columns`; loop-safe because that element's
height never depends on the map block below it) and handed to the solver,
which does a **descending 100-step scale scan, not a binary search** — a
side legend's width is a step function of scale (columns drop at discrete
thresholds), so "fits at scale s" is not monotone. The scan may exceed
native 1:1 scale (small maps upscale to fill the space; tile art is far
higher-res than 128px/cell so this stays crisp — the old `min(1, ...)`
cap was deliberately removed). **The map always wins**: `evaluate()`
sizes the legend with the auto formulas only, never `overrides.
legendWidth`, so resizing the legend can never shrink the map — instead
the legend override is clamped post-solve to what fits beside/below the
already-sized map (for top/bottom legends `legendMinWidth` rises so a
narrow-but-tall legend can't overflow the page). The solver also picks
the diagram placement (`'above'`/`'beside'`/`'inline'` in the map's empty
cells, whichever allows the biggest map) and validates inline placement
at the *scaled* size (`MapDiagramView` counter-scales the inline diagram
by `1/displayScale` so chips render at true size). `MapDiagramView` still
CSS-scales the native `GRID_SIZE`-per-cell canvas inside the
`.map-diagram-scale` wrapper, so no tile/token math changes with scale.
Its layout math constants (legend column width, row height, etc.) are
tuned to `print.css` and live only in `missionLayout.ts` — keep them in
sync with the CSS by hand. `TokenLegendBox` itself imports none of this
math any more (see "`TokenLegendBox` no longer derives ANY column math"
below) — it just renders whatever grid the solver already resolved.
`.token-legend` is `box-sizing: border-box` specifically so the inline
width `TokenLegendBox` sets equals the rendered width the solver
budgeted — as `content-box` its 2px borders added 4px the width math
didn't account for.

**The legend is now ALWAYS attached to one of the map's four sides, and its
along-axis extent is bounded by the EDGE-FLUSH TILE SPAN on that side, not
the bounding rectangle.** `getMapEdgeSpans(tiles)` (`tileDiagram.ts`)
returns, per side, the union extent of only the tiles that actually REACH
that side's outer edge — for a `XXX / XX. / X..` staircase map, only row 0
reaches the right edge, so a right legend may not extend down beside rows
1-2 even though the bounding box is 3 rows tall. It's computed on
`getTileSubCells`'s shared sub-cell occupancy grid — the exact same grid
`getMapOutlineSegments` traces the map's own silhouette outline on — so the
drawn outline and the legend's permitted extent can never disagree,
including for a narrow Western "train car" tile (see the Non-square tiles
paragraph further below). `EDGE_FLUSH_SLACK_SUBCELLS` (`= OUTLINE_SUBDIVS -
1`) lets any tile within the same outermost grid cell still count as
edge-flush — a no-op for ordinary square tiles (every shortfall there is
already a multiple of a full sub-cell run), it only exists to stop one
narrow/rotated tile from disqualifying the full-size tiles sharing its row
or column. `resolveLegendPosition`'s irregular-layout branch (the `'auto'`
resolution mentioned above, for a bounding box with gaps in it) was
refounded on these spans instead of raw row/column run-lengths — the side
with the longest span wins, ties broken left/right over top/bottom, then
right over left, then bottom over top — and reproduces every previous
fixture unchanged (`tileDiagram.test.ts`).

**The old hard invariant — "the legend must never render wider or taller
than the map, in any position" — no longer holds in full.** It survives
only on the legend's ALONG axis (parallel to the attached edge), in the
stricter form "legend along-extent ≤ the edge-flush tile span it's
attached to" (not the map's own full width/height any more — see above).
On the AWAY axis (perpendicular to the attached edge) the invariant is
dropped entirely: the legend may now legitimately render wider (side
legend) or taller (top/bottom legend) than the map itself, bounded only by
whatever page/section leftover space actually exists there. Removing the
away-axis ceiling is what makes the along-axis cap enforceable in the
first place — capping away-axis growth is exactly what used to force the
legend to overflow past the map's own ends whenever there wasn't room to
grow the other way. The old documented exception (a legend allowed to
render taller than the map specifically when `legendEntryCount` couldn't
fit within the map-width-bounded column count) is superseded by this
change — there's no longer a special "taller than the map" case, because
"taller than the map" is now just the ordinary away-axis behavior.

**`solveLegendBox(entryCount, alongLimit, isSide)` (`missionLayout.ts`)
replaced both of the old fixed-formula size helpers (`sideLegendSize` and
`horizontalLegendSize`) with one function that sizes both orientations the
same way**: given how much room the legend has ALONG the map's edge
(`alongLimit` — the edge-flush span above, or occasionally the map's full
extent, see `fitLegend` below), it picks the fewest rows (side legend) or
columns (horizontal legend) that keep the along-axis extent within that
limit, growing the AWAY axis as far as it needs to instead. There is
deliberately no away-axis ceiling any more (the old `MAX_AUTO_COLUMNS`) —
capping away-axis growth is exactly what used to force the overflow past
the map's own ends; now the away axis is free, and the along axis is
what's hard-capped by the edge-flush span. This is still "reduced to
minimum content" for the along axis's default sizing, mirroring the old
`sideLegendSize`/`horizontalLegendSize` philosophy — a top/bottom legend
still doesn't stretch to the map's full width by default, it picks just
enough columns for one row, wrapping into more rows only if a single row
would exceed the along-limit (the original motivating bug: a 4x1 map with
only 3 token types used to render a legend stretched across the map's
entire width by CSS `align-items: stretch`, with the 3 items spread far
apart by the grid's leftover `1fr` space, instead of a small box hugging
them). That default-width behavior is also why `.map-and-legend.pos-bottom`
/`.pos-top` switched from `align-items: stretch` to `flex-start` in
`print.css`, retiring the `.token-legend { width: auto }` and `align-self:
center` companion rules that used to be needed to stretch a horizontal
legend to the map's width: `legendAlongOffset` (below) is measured from the
map's own left edge and applied as `marginLeft`, which only means what the
solver says it means if the map sits at the row's own start — `align-items:
stretch` would let a legend wider than the map (now a legitimate outcome)
stretch the row and shift the map itself rightward, decoupling the two.

**The along-axis cap is CONDITIONAL, and now walks a THREE-tier escalation
chain gated by a two-pass search** (`fitLegend`/`resolvedLegendAlongLimit`
in `missionLayout.ts`). `fitLegend` tries candidate along-limits
`[spanAlong, fullAlong, pageAlong]` in ascending order and takes the FIRST
whose resulting away-axis extent fits the away room actually available (or
the last/largest if none do): `spanAlong` is the edge-flush span (tier 1,
described above); `fullAlong` is the map's own full extent on that axis
(tier 2 — the only yield this section used to document); `pageAlong` — the
page's own content budget on that axis, `contentWidth` for a top/bottom
legend or the measured `availableHeight` for a side one — is a third,
last-resort tier that is NOT tried on the first pass at all. Escalating to
tier 3 lets the legend overhang the map's own extent entirely, which the
edge-span rule otherwise forbids, so it's only worth paying for when the
alternative is worse. Two live-reproduced bugs shaped exactly where that
line is drawn:

(a) With only tiers 1-2 (the old two-tier behavior), a bottom legend with
enough entries on a narrow `XXX/XX./X..` map could still overflow tier 2's
own along-limit too — a narrow map's full extent is small on that axis as
well — so the scale scan crushed the map to a 120×120 postage stamp trying
to make room, while the legend itself ran off the bottom of the page as one
endless narrow column. That's what tier 3 exists to fix.

(b) But tier 3 can't simply always be a candidate either: with it
unconditionally in play, a 5-entry `top` legend rendered a full 410px wide
against a much narrower 392px map — escalating past the map's own width
merely because vertical room was a bit tight, not because the map had
nowhere left to shrink. That breaks "legend must not overhang the map" (see
below) for no real gain, and it's the map that's supposed to win the fight
for space, not the legend: a merely smaller map is always the better trade
than an overhanging legend when the map wasn't actually crushed.

Hence the two-pass gate: `solveMissionLayout` runs the WHOLE
placement/scale search (`runPlacementSearch`) once with
`allowPageEscalation` off, and only re-runs it with tier 3 on if that first
pass genuinely bottomed the map out at `sMin` — keeping whichever pass
produces the larger `mapScale` (`usedPageEscalation` records which pass
won). That flag is threaded through every legend geometry computed AFTER
the scan too (`legendAlongCap`, the width/height bounds,
`resolveLegendGrid`'s grid) — not just the scan's own fit checks — so the
scale the scan picked and the legend actually rendered can never disagree
about which tier is in force. `missionLayout.test.ts` has regression tests
for both: `mapScale > minMapScale` (plus a real, non-postage-stamp
`mapHeight`) for (a), and a dedicated "two-pass page-escalation gate" suite
asserting the exact 410px/392px shape from (b) settles at a real scale
using only tier 2, with the legend kept within the map's own width, proving
tier 3 does NOT fire on a merely-tight-not-crushed case.

**`legendAlongOffset` is now measured from the map's own bounding-box
start on that axis, and defaults to the attached side's edge-flush span
start rather than 0** — for an irregular map the span doesn't necessarily
start at the bounding box's own origin, and the legend should default to
sitting flush with the tiles it's actually attached to, not the bounding
box corner. It's cleared, along with `legendWidth`/`legendHeight`, the
moment the legend is dropped onto a different side
(`MissionLayoutEditor.tsx`'s `handleLegendMovePointerDown`) — a size or
offset measured on the old axis is meaningless on the new one, and under
the new hard along-cap a stale value could actively overflow the new
side's span instead of just looking a little off.

**The drag's upper clamp, `legendAlongOffsetMax`, is built from a MEASURED
legend size, not the sizing estimate** (`LayoutInput.measuredLegendAlong`,
fed by the new `useMeasuredLegendAlong` hook —
`src/components/booklet/useMeasuredLegendAlong.ts` — which observes the
real `.map-and-legend > .token-legend` with a `ResizeObserver` plus a
post-commit, no-dependency-array `useLayoutEffect`, mirroring
`useColumnGaps`'s own measure-after-every-render-plus-ResizeObserver-
fallback pattern and its de-duplicating `setState` guard). It is used for
exactly one thing: clamping `legendAlongOffsetMax`. Every SIZING decision
(`ITEM_ROW_HEIGHT`, `solveLegendBox`, `resolveLegendGrid`, all of it) still
runs entirely off the hand-tuned estimates, unchanged — feeding the
measurement into sizing would close a real feedback loop (measure → resize
→ measure → ...), but clamping where an already-sized legend is allowed to
SLIDE along the edge can't: `legendAlongOffset` never feeds back into
`legendHeight`/`legendWidth`/`legendColumns`, which are already fixed by
the time this clamp is computed, so using the real measurement here closes
no loop at all. The bug this fixes: the size estimate deliberately
over-budgets for sizing headroom (a real 316px-tall legend estimates as
`5 × ITEM_ROW_HEIGHT = 380`px), so clamping the drag against the estimate
stopped it 64px short of the map's own bottom/right edge — a drag that
wrote the correct `legendAlongOffset` (100) into the store still rendered
only 36px of that offset once the estimate-based clamp re-clamped the
override on the next solve, so a side legend could never actually be
dragged flush with the map's own bottom edge. `resolvedLegendAlongLimit`'s
result (`layout.legendAlongExtent`, still estimate-based) stays the SIZING
answer; only the drag bound changed. `MissionLayoutEditor.tsx`'s
`handleLegendMovePointerDown` also keeps its own local
`getBoundingClientRect()`-based re-derivation of this bound as a
belt-and-braces fallback for the one render before
`useMeasuredLegendAlong`'s first measurement lands (or the rare case the
legend element can't be found mid-remount) — `layout.legendAlongOffsetMax`
(now solver-computed from `measuredLegendAlong`) is the primary source of
truth, not this local re-derivation. This is a narrower, more targeted use
of DOM measurement than the older, since-deleted `useLegendHeightProbe`
hook (used for the column-gap-docking feature that has also since been
removed from this codebase — see the now-dead `legendColumnGap` field
below): that probe measured a hidden, invisible clone to decide a
placement question; this measures the real, already-placed legend only to
clamp a drag range, deciding nothing about placement or sizing.

**`TokenLegendBox` no longer derives ANY column math itself** —
`resolveLegendGrid` (`missionLayout.ts`) is the one place
`legendColumns`/`legendWidth`/`legendHeight` get resolved (folding a
manual width/height override on top of `solveLegendBox`'s auto grid), and
the component just renders whatever grid the solver handed it via
`LayoutResult`. That duplication (the solver computing one answer, the
component re-deriving its own via CSS `auto-fill`) was a standing source
of solver/render disagreement. One subtlety survives: `legendWidth` stays
`undefined` for an un-overridden SIDE legend, because
`COLUMN_WIDTH`/`LEGEND_CHROME_WIDTH` deliberately over-estimate the real
CSS width by ~12-15px (real ≈ `37 + 75*columns` — the constants budget
conservatively so the map is never sized against an under-estimate), so
forcing that inline width would render visibly too wide; CSS `width:
fit-content` is correct there instead. A top/bottom legend's width stays
always-explicit, as before.

**Dragging the whole map(+legend) block UP into empty text-column space**
(`mapOffsetY` in `layout`, now signed — the map's own move handle in
`MissionLayoutEditor.tsx`) is what replaced column-gap docking as the
mechanism for reclaiming unused text-column space. `mapOffsetY` may now be
NEGATIVE, applied as a negative `margin-top` on `.map-and-legend`;
`mapOffsetYMin` is the drag-range floor, derived from `useColumnGaps`
(`src/components/booklet/useColumnGaps.ts`), which supplies `{ left, right,
columnTextRightOfLeft, columnTextLeftOfRight }` — no docking decision lives
there any more (its own header comment explicitly warns against
reintroducing an in-column legend render without re-adding the
place/measure/un-place oscillation guard that mode used to need).

**The overlap test (`missionLayout.ts`'s `gapAbove`) is against each
column's real TEXT edge, not its box edge.** `columnTextRightOfLeft`/
`columnTextLeftOfRight` are each column's own box edge minus/plus its own
measured `padding` (read via `getComputedStyle`, not a hardcoded 10px, so
this stays correct if `.page .column`'s padding value ever changes) —
`.page .column` has 10px of padding, so the first 10px inside a column's
own box holds no text at all, and a dragged block that only overlaps that
padding overlaps no real content. **This was a real, live-caught
knife-edge bug**: a block landing 5px inside the left column's own box
(well within its 10px padding) was charged the left column's tiny gap
instead of the empty right column's, because an earlier version compared
against the raw box edge — killing the entire upward drag for that
mission. `gapAbove` now tests the block's horizontal span against both
columns' text edges independently: overlapping into the left column's text
returns `gapL`, overlapping into the right column's text returns `gapR`,
overlapping both returns `Math.min(gapL, gapR)` (can't rise past whichever
column's content is nearer), and clearing both text zones returns `0`. Null
`columnTextRightOfLeft`/`columnTextLeftOfRight` (before the first
measurement) conservatively count as overlapping both columns, same
fail-safe stance the old single-split-line version took. `COLUMN_GAP_SAFETY`
(8px) is held back from whatever's measured, so a stale (one-frame-behind)
gap measurement can never put the map on the last line of real text.
**`H`/`blockAvailableH` (the SIZING budget the scale scan runs against) are
deliberately NOT extended by this gap — this is load-bearing, and
unit-tested (`missionLayout.test.ts`)**: dragging the block up can only
reposition the already-solved map/legend sizes into otherwise-empty space,
it can never grow the map or the legend by pulling in the extra room.
Verified live: a 167px-wide block moved -402px up under an emptied right
column, the legend staying attached at its constant 10px gap the whole
time, map size unchanged throughout.

**Upward drag room is now a general PER-ELEMENT top-profile model**
(`upwardRoom` in `missionLayout.ts`), not the `legendPosition === 'top'`-only
special case this section used to describe. The block's own top edge is
made of up to two ELEMENTS — the map (always) and the legend (when present)
— each with its own horizontal span and its own TOP OFFSET within the block
(how far down from the block's own top edge that element's own top edge
sits): dragging the block up by `T` only pulls a given element into the
columns' genuinely-empty area once `T` exceeds that element's own offset, so
the combined room is `upwardRoom = min over elements of (gapAbove(element's
span) + element's topOffset)`. The per-position offsets: `'top'` — map
`legendHeight + MAP_LEGEND_GAP`, legend `0`; `'bottom'` — map `0`, legend
`mapHeight + MAP_LEGEND_GAP`; `'left'`/`'right'` — map `0`, legend
`legendAlongOffset` (a side legend's "along" axis IS vertical, so
`legendAlongOffset` already directly is its own top-within-block offset —
see `TokenLegendBox.tsx`'s `marginTop` vs. `marginLeft` use of the same
prop). `'top'`/`'bottom'` deliberately keep reusing the WHOLE block's span
for the map element rather than deriving an exact map-only one — a
conservative fallback, and exactly what the original `'top'`-only special
case already did, which is why the `'top'` numbers (and
`missionLayout.test.ts`'s existing "bug 2 regression" suite asserting
them) are provably unchanged by this generalization and needed no test
edits. `'left'`/`'right'` DO get exact per-element spans instead, since
`.map-and-legend.pos-left`/`pos-right`'s flex order pins down exactly where
the map and legend each start (row: map then legend; row-reverse: legend
then map) — the same composition `blockWidth` itself is already built from.
In the user's own words, the point of generalizing past the `'top'`-only
case: the empty moving area should be computed so *either* the map or the
legend can be fitted into empty space whenever its own size allows it — not
only the legend, and not only when `legendPosition === 'top'`.

**Known limitation, recorded honestly rather than silently worked around**:
the upward drag is bounded by the empty space directly above each element's
own span (the whole block's, for the map element under `'top'`/`'bottom'` —
see the per-element model above) — an element too wide to clear a text
column simply can't rise, by design (the physics of not being able to
overlap text, not a bug
to fix). In particular, when the required-tiles diagram is placed
`'beside'` the map (see "Map/legend/tile-diagram fitting" above), it widens
the block enough that on an A4 page the block may no longer be able to
clear the left column's text at all — moving the diagram (it's freely
draggable, see "Per-mission manual overrides" below) or turning it off
(`diagramEnabled`, see "Diagram visibility" below) frees that room back up.
Verified live on the same mission: with the diagram `'beside'` the map, the
upward drag stalled at -2px; with the diagram moved out of the way, the
identical block rose -406px, the legend landing fully inside the emptied
column with the map itself unchanged and still attached.

**Manually resizing the map can now claim room a drag-up already freed —
the resize CEILING is widened even though the auto-fit itself never
is.** Bug, reproduced live: legend on `top`, block dragged up into empty
column space (`mapOffsetY: -406`), map rendered 315×315 with its bottom at
y=648 on an 1123px page — 475px of unused space directly below it — and no
corner grip could grow it; forcing `overrides.mapScale: 99` still rendered
315×315. Cause: `H = availableHeight - SECTION_VERTICAL_CHROME` is
measured from the page height minus the text columns and is completely
independent of `mapOffsetY`, so the scale ceiling every resize grip clamps
against kept refusing to use space the drag had already freed. Fix (all in
`solveMissionLayout`): `evaluate`/`fitsAt`/`bestScaleFor` all took a new
`budget` parameter (defaulting to `H`, so every pre-existing call site is
unchanged) so the same fitting routine can be re-run against a widened
budget without a second, parallel routine that could drift from it. The
AUTO scan (`autoCeiling`) still always runs against the un-widened `H` —
an untouched or merely-repositioned mission renders identically, and the
load-bearing "dragging never resizes the map" behavior/tests are
unaffected. A SECOND ceiling, `maxMapScale` (`LayoutResult.maxMapScale`,
what the resize grips actually clamp against and what a manual
`overrides.mapScale` is clamped into), is solved against `H + upwardShift`
instead whenever `upwardShift > 0`. `upwardShift` is derived from the RAW
STORED `overrides.mapOffsetY` (never the solved `mapOffsetY`, which is
itself clamped by `mapOffsetYMin` — a value that depends on legend size,
which depends on the very scale this figure would be feeding, i.e. using
it would be circular), bounded by the larger of the two measured column
gaps so a wildly negative in-flight drag value can't inflate the ceiling
past what a column gap could plausibly free. The easy-to-miss detail: the
inline-placement-invalidated-by-a-manual-shrink fallback branch
(`chosen === 'inline' && !inlineValid(mapScale)`, further down the same
function) recomputes `maxMapScale` too, and has to reuse the same
widened-budget logic, not just re-derive `autoCeiling`'s un-widened one, or
a dragged-up mission would silently lose the extra ceiling the moment an
inline diagram got kicked out to `'beside'`/`'above'`. State this
precisely, because it's easy to over-correct back to the bug: **"moving
never changes the size" still holds. "Moving never changes the size
CEILING" is now deliberately false** — that's the fix, not a regression to
re-close. Verified after the fix, all four resize corners: bottom-right
315→565 with the block's offset unchanged, bottom-left 315→565 with
`mapOffsetX` compensated 308→57. Regression-tested in
`missionLayout.test.ts`'s `'maxMapScale extended ceiling (dragging the
block up frees vertical room a manual resize may claim)'` describe block —
covers the grow-when-dragged case, the larger-of-two-gaps bound on a
wildly negative override, and the no-op case (`mapOffsetY` absent/positive,
or both column gaps 0/null) all rendering `maxMapScale` byte-identical to
before this change.

**Diagram visibility** (`Mission.diagramEnabled`, `DiagramEnabledToggle`,
map editor footer): mirrors `legendEnabled`/`LegendEnabledToggle` exactly —
a manual on/off switch for the required-tiles diagram graphic, read as
`mission.diagramEnabled ?? true`. Off feeds `diagramCols: 0, diagramRows: 0`
into the solver (`MissionPage`'s `effectiveDiagramCols`/
`effectiveDiagramRows`), the same `hasDiagram = false` path a mission with
no tiles already takes, so the map reclaims the space instead of leaving a
diagram-sized gap. Only hides the graphic — the "Tiles needed: ..." text
line is independent mission text and stays either way.

**Per-mission manual overrides** (`Mission.layout: MissionLayoutOverrides`
— post-release field, read as `mission.layout ?? {}` everywhere):
`mapScale`, `legendWidth`, `legendHeight`, `diagramPlacement`,
`diagramPosition`, `mapOffsetX`, `mapOffsetY`, `legendAlongOffset`, all
optional; absent = auto. A `legendColumnGap?: 'off'` field used to live
here too, controlling the now-removed column-gap docking mode (see
above) — `schemaVersion` is deliberately never bumped and
`importExport.ts` does a loose cast (see the Data flow section), so the
key still round-trips harmlessly in older autosaves/exported JSON, it's
simply never read any more; no migration was added, on purpose, and
`types.ts` carries a note warning not to reuse the name for anything with
different semantics. **Overrides are desired values, clamped on read by
the solver every render, never mutated in the store** — that's what keeps
stored layouts valid across page-size switches, map edits, and text
growth (the page can never break; the user's intent survives). Editing UI
is `useMissionLayoutEditor` (`MissionLayoutEditor.tsx`): hover-revealed
`.layout-handle` grips (map resize — all four corners, map move, legend
corner resize — both corners of whichever edge faces away from the map,
legend move, diagram move) following the `StainSelectionHandles` pointer
idiom — including the `onClick` stopPropagation on every handle. The
**legend** move grip combines two behaviors in one center-icon drag: as
long as the pointer stays near the side the legend is already attached
to, dragging live-writes `legendAlongOffset`, sliding the legend along
that edge; dropping near a *different* side's drop zone
(`.layout-drop-zone`, now sized to that side's real edge-flush span
rather than the map's full rect — see the edge-flush spans note above)
instead writes `legendPosition` via `updateMissionMeta` and resets
`legendAlongOffset`/`legendWidth`/`legendHeight` (a value measured on the
old axis is meaningless on the new one) — this drag is still the *only*
way to set legend position anywhere in the app (see the Legend section
above). The **diagram** move grip is unchanged: a free drag (no zones,
`BloodStainOverlay`-style delta drag) writing `layout.diagramPosition`
(page-relative top-left px, clamped on read via `PAGE_PX` so the block
stays on the page), which wins over `diagramPlacement` and switches the
solver to placement `'free'` — the diagram leaves the flow (rendered as
an absolutely-positioned `.tile-diagram-free` child of `<Page>`, real
printed content, NOT `.no-print`) and the map auto-grows into the freed
space.

**The map resizes from all four corners, not just one fixed corner.** Each
of `MAP_RESIZE_CORNERS`' four grips (`corner-tl`/`tr`/`bl`/`br`) anchors the
resize on the corner diagonally OPPOSITE the one grabbed (`OPPOSITE_CORNER`)
— a radial `startScale * (dist / startDist)` from that anchor point — and
compensates `mapOffsetX`/`mapOffsetY` so the anchor corner itself stays
visually fixed while the map grows away from it: `br` needs no
compensation (the map already grows down-and-right from its own top-left in
every `pos-*` layout — `pos-top` is column-reverse so the map's top edge is
pinned below the legend, `pos-left` is row-reverse so its left edge is
pinned right of the legend, see the row/column scheme note below), `tr`
subtracts the height delta from `mapOffsetY`, `bl` subtracts the width
delta from `mapOffsetX`, `tl` subtracts both — where `deltaW`/`deltaH =
mapNativeWidth`/`Height * (newScale − startScale)`. `mapScale` and both
offsets are written as ONE throttled patch, never as separate writes, so a
mid-drag frame's position and size can never be observed out of sync. Known,
accepted drift: offsets are re-clamped every solve, so at a bound the
anchored corner can visibly slide a few px (measured 0-4px normally, more
against a hard bound) instead of the drag hard-stopping; and the
compensation deliberately tracks the MAP's own size delta, not the whole
block's, because the legend may re-column mid-resize (its along limit is
`span × scale`) — the map's own corner is the only thing that actually
needs to stay put. The four corner position/cursor rules (6px outside the
corner, diagonal resize cursor) now live on one shared
`.layout-corner-handle.corner-*` class in `editor.css`, used by both
`.map-resize-handle` and `.legend-corner-resize-handle` below — one set of
four corner rules to maintain, not two near-identical ones.

**The legend resizes from BOTH corners of the edge facing away from the
map** (`legendResizeCorners`: `right` → `tr`/`br`, `left` → `tl`/`bl`,
`top` → `tl`/`tr`, `bottom` → `bl`/`br`) — dragging `legendWidth`+
`legendHeight` together exactly as before, just from either corner of the
pair now. The corner nearer the along-axis START (`legendCompensatingCorner`
— `tr` for `right`, `tl` for `left`/`top`, `bl` for `bottom`) also writes a
compensated `legendAlongOffset` in the same patch: growing the legend from
THAT corner is meant to grow it backward (up for a side legend, left for a
top/bottom one) with its far edge held fixed — without compensation the box
would instead slide forward, since `legendAlongOffset` anchors the box's
start edge, not whichever corner the user happens to be dragging. The other
corner of the pair needs no compensation; its own drag direction already
agrees with which way the start edge stays fixed. **Critically, the
compensation is computed from the legend's re-measured RENDERED size each
frame (a fresh `legendEl.getBoundingClientRect()`), not the requested
override size** — `resolveLegendGrid` quantizes any requested width/height
to whole columns/rows, so a requested size the grid can't actually honor
must shift the anchored far edge by zero, not by the requested delta. Bug
this fixes, reproduced live: a `right` legend, 5 entries in 1 column (real
rendered height 316px), `legendAlongOffset` 120, dragged up 120px from
`tr` — the drag requested `legendHeight` 436 (in bounds, since the along
cap had escalated), but the grid still resolved to the same 1-column/
5-row layout, so the REAL rendered height never left 316px. The old
requested-size compensation computed `120 − (436 − 316) = 0`, sliding the
legend's whole box up 120px for growth that never happened (top 674→554,
bottom 990→870). Now the compensation is computed against the measured
delta (`316 − 316 = 0`), so `legendAlongOffset` correctly stays at 120 and
the legend doesn't move. **Observed, not a defect**: a `top`/`bottom`
legend's corners often have almost no usable width range to drag through —
its width floor already sits at whatever keeps its rows within the
vertical room actually left beside the map, and its ceiling is the map's
own edge span (see the along-axis cap above), and that window can be
narrower than a single column (78px, `H_LEGEND_ITEM`) — so dragging its
corners legitimately changes nothing in that case; it isn't a bug in the
compensation logic above, just a legend with no width left to give.

**Every drag handler in this file reads its clamp bounds LIVE during the
gesture, not once at `pointerdown`.** `layoutRef` (`MissionLayoutEditor.tsx`)
is a ref kept in sync with the latest solved `layout` on every render; each
pointermove closure reads bounds (`mapOffsetXMax`, `mapOffsetYMin`/`Max`,
`minMapScale`/`maxMapScale`, `legendMinWidth`/`legendMaxWidthBound`,
`legendMinHeight`/`legendMaxHeightBound`, `legendAlongOffsetMin`/`Max`) off
`layoutRef.current` instead of a value closed over at pointerdown. Only the
BOUNDS are live this way — every `start*` anchor (`startScale`,
`startOffsetX`/`Y`, `startWidth`/`Height`, `startAlongOffset`) and the raw
pointer delta are still captured once at pointerdown, so the desired value
at any point in the gesture is always `start + fullAccumulatedDelta`; a
widening bound just lets more of that already-computed delta through, it
never feeds back into the anchor itself. That's what keeps this safe rather
than an oscillating feedback loop, even though it's reading the *previous*
frame's solver output back into the *current* frame's drag math: bounds
only ever widen as the dragged block clears a text column, they don't flip
direction mid-gesture. Bug this fixed: the solver recomputes the upward
bound (`mapOffsetYMin`) as the block's X position changes (more of a
column's gap opens up once the block actually clears that column's text),
but a bound captured once at pointerdown never saw that update — starting a
map drag from the left column, the newly-freed right-column space was
unreachable within the same gesture; the drag hit the stale bound and
stopped, and only a second, separate drag (started after the first one's
release let the layout re-solve) could reach it.

**Live-drag store writes are coalesced to one per animation frame**
(`createFrameThrottled` in `MissionLayoutEditor.tsx`), not written on
every raw `pointermove`. All five drag handler functions here (map resize
— any of 4 corners, map move, legend corner resize — either of 2 corners,
legend move, diagram move) write straight to
the store on every move — deliberate, matching the blood-stain/artwork
drag pattern rather than write-on-mouseup — but each write re-runs
`solveMissionLayout`'s 100-step scale scan and re-renders the mission
page, and a mouse/trackpad can fire `pointermove` far faster than the
display repaints (250-1000Hz is common on gaming mice). Running that on
every raw event visibly lagged the drag (reported specifically for the
diagram, the heaviest of the five — its first move flips
`diagramPlacement` to `'free'` and remounts into a new DOM position).
`call()` keeps only the latest pointer position and applies it on the
next `requestAnimationFrame`; `flush()` (used on `pointerup`) drops any
pending frame and applies the final position immediately, so a fast
release can never leave the visible state one frame stale. All editing
chrome carries `.no-print`; `.page main .token-legend`/`.tile-diagram`
opt back into `pointer-events: auto` (see the Blood stains section for
why `main` is `pointer-events: none`). `resetMissionLayout` (store)
clears `layout` and sets `legendPosition` back to `'auto'` — wired to
`ResetLayoutButton` in both the mission modal and map editor. Solver
behavior is unit-tested in `missionLayout.test.ts` (including the
edge-span-cap regression test above); the interactive parts were verified
with a throwaway Playwright script (drag/clamp behavior, map-size
invariance under legend resize, print chrome invisibility, PDF page
count).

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

**`.map-and-legend` also carries `position: relative; z-index: 1`** — it
already painted on top of the mission-text columns by plain DOM order
(this element comes later in `.mission-map-section`, itself after
`.mission-columns` in `main`), but that has to be stated explicitly now
that the block can be dragged UP into genuinely-empty column space via a
negative `margin-top` (see "Dragging the whole map(+legend) block UP"
above) rather than relying on DOM-order painting surviving some future
stacking-context change — `.token-legend`'s own opaque white background is
what actually keeps the overlapped column text legible underneath it.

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

## Multi-game tile/token catalog (`scripts/import-tiles.mjs`, `gameManifest.generated.ts`)

The map editor supports 6 Zombicide game lines: Modern Zombicide (Zombicide
2nd edition, the original, 100% hand-typed in `assetManifest.ts` — see the
Tile road connectivity section above and its
`TOKEN_CATEGORIES`/`TOKEN_EXPANSIONS` tables) plus 5 more (Classic
Zombicide, Fantasy Zombicide, SciFi Zombicide, Army of The Dead, Western
Zombicide) imported in bulk from a sibling `../new_tiles/`
folder (outside the repo, never modified — the import script only reads
from it). At ~789 source files across 5 games, hand-typing arrays the way
2nd-edition's data is authored wasn't practical, so this is the repo's
first (and so far only) generated-data pipeline: `scripts/import-tiles.mjs`
(`npm run import-tiles -- --dry-run`, then for real) is a one-time,
re-runnable plain Node script (no new devDependency — the app is a
client-only SPA, so this can only ever run as an offline tool, never at
runtime) that copies/renames source art into the existing flat
`public/images/{tiles,tokens,objectives,survivors,zombies}/` folders and
emits `src/data/gameManifest.generated.ts` (header comment says don't
hand-edit) plus patches to all three locale files.

**Naming**: `<gameSlug>-<expansionSlug>-<localCode>.png` (e.g.
`western-base-10R.png`, `classic-rue-morgue-1R.png`) — required because
tile/token filenames collide constantly across games (every game has its
own "1R"). `assetManifest.ts` gets three small **additive** patches
(`GENERATED_TOKEN_FOLDER`/`GENERATED_TOKEN_SCALE` fallback lookups in
`tokenImageUrl`/`defaultTokenScale`; `tileImageUrl` needed no change at
all, already a pure string builder) — 2nd edition's hand-typed
`TILE_NAMES`/`TOKEN_CATEGORIES`/`TOKEN_EXPANSIONS`/`TOKEN_SCALE_OVERRIDES`
stay byte-for-byte untouched, since that data was verified against
physical box contents (including hash-collision disambiguation) a
mechanical importer would get wrong. `useFabricCanvas.ts`/
`campaignStore.ts`/`TokenLegendBox.tsx` needed **zero** changes — they only
ever call `tileImageUrl`/`tokenImageUrl`/`defaultTokenScale` generically by
string name, with no game/expansion type flowing through them anywhere.

**Classification gotchas actually hit during the import** (useful context
if re-running the script against new source art):
- **Tile vs. token can't be told apart by a size ceiling** — real token/
  component art (cars, tents, vaults, rubble, helicopters) legitimately
  spans the same wide size range as some junk files, so an early
  `width <= 200 && height <= 200` "token" cutoff wrongly flagged dozens of
  real components as ambiguous. A full pixel-dimension histogram across
  all ~650 source files (this session's investigation, not obvious
  upfront) showed a hard gap between 425px and 550px with *zero* files in
  it, and critically that `width === 550` alone is 100% reliable — it
  correctly includes 6 Western tiles that are a narrower 550×198 shape
  (see tileShapeOverrides below) that a naive "must be square" check would
  have missed entirely.
- **Dedup must hash file *content*, never trust the filename pattern
  alone.** Most `-N`-suffixed duplicate clusters (e.g. 18 byte-identical
  copies of one objective icon) really are identical, but at least one
  real case wasn't (`classic/1 Zombicide`'s "Objective Green-1.png" vs
  "Objective Green.png" hash-*mismatch* despite matching the dedup naming
  pattern) — the script keeps both as distinct entries and flags the
  mismatch in its report rather than guessing.
- **Keyword-based token categorization gets specific names wrong** in
  predictable ways (a word like "wolf" matches both `Zombie Wolfz`, a real
  enemy, and `Familiar Wolf`, an ally token) — fixed via a small
  `CATEGORY_OVERRIDES` map in the script, by full id, same pattern as
  `assetManifest.ts`'s `TOKEN_SCALE_OVERRIDES`. Re-check the script's
  report's "low-confidence category" list after any re-run for new cases
  like this.
- Road-edge connectivity (`TILE_METADATA`) is **not** authored for any of
  the imported tiles and isn't a script goal — same fail-safe-to-`[]`
  tolerance the existing game's tiles 22-35 already rely on (see Tile road
  connectivity above); backfilling it is hand-inspection work for later,
  same as it always has been.

**Non-square tiles** (`src/data/tileShapeOverrides.ts`): every tile render
path forces art to exactly one `GRID_SIZE` cell via *independent* X/Y scale
factors (`useFabricCanvas.ts`'s Fabric `scaleX`/`scaleY`, `MapDiagramView`'s
CSS `width`/`height`) — correct for every tile except Western's 10/11/12
(R and V), real physical "train car" tiles that are 3 board-squares wide
but only 1 tall instead of the usual 3×3, which were getting stretched
into a distorted square. `tileSizeRatio(tileName)` returns a
`{ widthRatio, heightRatio }` override (hand-picked as an exact 1/3 for
these six, not the source scan's raw ~198/550 pixel ratio, which has some
border noise) consumed at both render sites; the smaller box is **centered**
within its full `GRID_SIZE` cell rather than anchored to a corner —
`useFabricCanvas` gets this for free (`originX/Y: 'center'` was already
how every tile is positioned), `MapDiagramView` adds the centering offset
explicitly to its `left`/`top` so the two stay pixel-consistent with each
other, and so `rotate()` (which pivots on the box's own center by default
in both Fabric and CSS) rotates in the same place either way. The
grid/bounds/outline system (`tileDiagram.ts`'s `getTileBounds`/
`getMapOutlineSegments`/etc.) is deliberately **not** touched — a narrow
tile still logically occupies one full cell for adjacency/layout purposes,
only its own rendered art is smaller within that cell.

**Short tile codes** (`src/data/tileDisplay.ts`): the generated ids are far
too long to read as a required-tiles-diagram chip or in the "Tiles needed:
..." mission text (`western-base-10R` vs. `10R`) — `tileDisplayCode(name)`
strips the `<game>-<expansion>-` prefix using each `GeneratedTile`'s own
known `game`/`expansionId` string lengths (reliable even though an
`expansionId` itself can contain hyphens, e.g. `prison-outbreak`, which
rules out splitting on hyphen position). 2nd-edition names aren't in the
generated catalog and pass through unchanged — already short. Used in
`TileDiagramView.tsx`'s chip text, `MissionPage.tsx`'s "Tiles needed:"
line, and `TilePicker.tsx`'s thumbnail tooltips.

**`TilePicker.tsx`'s two-level tab system**: a game-tab row (`GAME_TABS` =
`'zombicide2e'` + every generated `GameId`) sits above the existing
expansion-tab row; selecting a game recomputes which expansion tabs show
(`GAMES.find(...).expansions`, or the original hardcoded `EXPANSION_TABS`
for 2nd edition) and resets `activeExpansion` to that game's first one, so
a stale expansion id is never shown against the wrong game's tab set. The
picker's `sections` computation branches the same way: 2nd edition filters
the original `TILE_NAMES`/`TOKEN_CATEGORIES` exactly as before, every other
game filters `GENERATED_TILES`/`GENERATED_TOKENS` by
`game === activeGame && expansionId === activeExpansion` — both branches
feed the identical `<img>` rendering/`handleDragStart` drag-ghost code, no
duplication. The active game is remembered via
`localStorage['zc-last-game']` as a pure UI preference — **never** written
to `Campaign`/`Mission` data, since tiles/tokens from different games can
be freely mixed on one map (the tabs are a browsing filter, not an
enforcement rule; nothing else in the app enforces expansion consistency
either). The two rows use an intentionally different color scheme (game
row: black background/yellow text, inverted on the active tab; expansion
row: the original white/black) plus small "GAME"/"EXPANSION" labels above
each — an earlier version reused identical styling for both rows and they
were genuinely hard to tell apart at a glance.

## Example campaign (`src/data/exampleCampaign.ts`)

"Load Example" (sidebar) calls `createExampleCampaign()`, which
builds a full 3-mission campaign from the same factories the store uses
(`createMission`/`createObjective`/`createSpecialRule`/`createBloodStain`),
not a frozen JSON blob — every load gets fresh `nanoid()` ids.

Tile layouts are hand-picked combinations of tile name + rotation verified
against `tileMetadata.ts` to pair correctly (see above). Three placement
helpers cover the three kinds of spots a token goes: `roadPoint(gridX,
gridY, edge, along?)` for a point on a tile's own street strip,
`streetMouth(cols, rows, edge, line)` for the spot where a boulevard runs
off the board (Spawn/Exit tokens — `line` is the grid line the boulevard
is centered on), and `roomPoint(gridX, gridY, fx, fy)` for a point inside
a building room at fractional coordinates of the *rotated* art (fractions
were read off the tile PNGs by eye; the rotation mapping is in its doc
comment). `exampleCampaign.test.ts` is a permanent regression test that
walks every mission's tiles and asserts no one-sided street pairs — if you
edit a mission's tile layout, this will catch a mismatched edge.

Car and spawn-zone token art have different native orientations (car PNGs
are portrait/nose-up at rotation 0, spawn-icon PNGs are landscape), so
"rotate to match the street direction" is a different formula for each —
see `spawnRotationForEdge` (cars: vertical streets = 0°/180°, horizontal =
90°/270°, opposite for spawn icons). The full map-design rules the
missions follow (unique physical tile numbers per mission — `R`/`V` are
two faces of the same tile, one Survivor Starting Zone in a room, one Exit
at a street mouth, spawns at street mouths, ≤2 cars and only on ≥3x3
maps, crates/objectives inside rooms, no play-state tokens) are documented
in a comment block in `exampleCampaign.ts` itself — read it before editing
the missions; only the street-pairing rule is machine-checked.

## Print (shared rendering path)

`BookletPreview` → `MissionPage` (+ `Page`) is the *single* visual source of
truth for both the on-screen preview and `window.print()` — no separate
"print-only" component tree to keep in sync. There is no PDF export path
(the `html2canvas`+`jsPDF`-based `src/pdf/exportPdf.ts` was removed — the
user prints/saves-as-PDF via the browser's native print dialog instead);
`src/pdf/waitForRender.ts` (`waitForImages`) survives as a `Toolbar.tsx`-only
helper for the print flow below.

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
- **`Toolbar.tsx`'s Print button** explicitly awaits every `<img>`'s
  `load`/`error` event (`waitForImages`) plus `document.fonts.ready` before
  calling `window.print()` — don't remove this even though it looks
  redundant with the preview always being mounted; it's the difference
  between working and a race condition if a just-uploaded (or still
  decoding) image hasn't finished loading yet when Print is clicked
  immediately.
- **Every element rendered before the first `.page` in `.booklet-pages`
  must carry `.no-print`, not just its visible children.** `.floating-
  toolbars-anchor` (see the Floating toolbars section below) is the first
  child of `.booklet-pages`, ahead of the cover's `.mission-page-row` - its
  own box is `height: 0`, and its two visible panels already had
  `.no-print`, but the *anchor* div itself didn't. Under CSS Paged Media,
  an in-flow box with no `page` property that precedes an element whose
  `page` property names a page (`.page[data-page-size]` sets `page: a4-
  page`/`zombicide-page`) still consumes the *default* (unnamed, browser's
  own paper size) page context first - only when the page name actually
  changes does the browser start a new sheet. That produced a genuine
  extra blank leading page, sized to the browser's default paper (Letter),
  printed *before* the cover, verified via `page.pdf()` + page-count/size
  inspection in a throwaway Playwright script (page 1 was 612×792pt/Letter,
  pages 2+ were the correct 594.96×841.92pt/A4). Fixed by adding
  `.no-print` to the anchor div itself, not just its children - confirmed
  fixed (4 pages, all correctly sized) after.

## Side-strip ribbon (`SideStrip.tsx` / `.side-strip` in `print.css`)

The ribbon text is rotated -90° to read bottom-to-top. It's anchored so the
text *starts* near the bottom of the page and extends upward (not vertically
centered), via `transform-origin: 0% 50%` (the box's own left-center) +
`transform: rotate(-90deg)` + `bottom: 60px`. This pivot choice keeps
`left: 50%` centering the column horizontally, across the ribbon's width,
regardless of which inline span (`MISSIONS` / bullet / edition) ends up
tallest. **Treat the `bottom` offset as empirically-tuned, not derived from
a formula that self-adjusts** — it anchors the row a fixed distance from
the ribbon's bottom, so it doesn't itself scale if the row's rendered
length changes; re-measure and retune by hand if the docType/edition text
changes enough to visibly throw off the balance.

Also note: `writing-mode: vertical-rl`/`tb-rl` was tried first for this
ribbon and **rendered upside-down/mirrored specifically under html2canvas**
(back when PDF export via html2canvas still existed — see the removed-code
note in the Print section above) even though it looked correct in native
browser print. The current plain-`rotate()` approach was kept as the
lowest-common-denominator transform since it's proven correct under both
native print and html2canvas-style rasterization — don't assume
`writing-mode` is safe here without re-verifying against a canvas-rasterized
screenshot, not just native browser print, if a rasterizing export path is
ever reintroduced.

**The ribbon's edition text (the half after the " · ") can now be set
manually, independently of the visual theme** — `Campaign.ribbonEdition?:
string` (`data/types.ts`), post-release/optional per this file's usual
convention (`schemaVersion` never bumped, `importExport.ts` does a loose
cast, so absent-means-inherit needs no migration for old exports/autosaves).
Edited via `CampaignSettingsForm.tsx`'s "Ribbon Edition" text input, which
shows the inherited theme label as its value while no override is stored
(`campaign.ribbonEdition ?? t(getEditionTheme(campaign.edition).labelKey)`)
so the field visibly tracks the Game Edition selector above it until the
user actually types something. `BookletPreview.tsx` resolves the prop it
hands `MissionPage` as `campaign.ribbonEdition?.trim() || editionLabel` —
a whitespace-only override falls back to the theme label rather than
rendering a blank ribbon.

**Scope is deliberately ribbon-only — don't unify this with the separate
`edition` prop.** `MissionPage` takes both `edition` (the resolved theme
label, unchanged) and `ribbonEdition` (this override-or-fallback) as
distinct props: `edition` still feeds the "Material needed: ..." fallback
line shown when a mission has no tiles yet, and the per-game "Material
needed" bullets/`TileDiagramView` chip coloring (`gameColors.ts`), all of
which must keep naming the *real* game regardless of what the ribbon
displays — only `SideStrip`'s `edition` prop (confusingly the same word,
different call site) gets `ribbonEdition`. Collapsing the two props back
into one would make a custom ribbon string quietly relabel the actual game
everywhere else on the page.

Carry over the existing caveats to a manually-set ribbon string too:
`SideStrip` uppercases whatever text it's given, and `.strip-title` is
`white-space: nowrap` with the hand-tuned, non-self-adjusting `bottom: 60px`
anchor described above — a long manual override runs up the page rather
than wrapping, same as a long theme label always could.

## Booklet page layout (`.mission-page-row` in `editor.css`)

Every page (cover or mission) is wrapped in its own `.mission-page-row`,
centered via `width: fit-content; margin: 0 auto`. `.page` is that row's
only child - the floating Blood Stains/Artwork toolbars (see next section)
are rendered once elsewhere in the DOM entirely, not as a sibling of any
particular `.page`, so this centering is now simple: every row's
fit-content width is always just `.page`'s own width, and centering it
always centers the page identically for the cover page and every mission
page alike.

## Floating Blood Stains / Artwork toolbars (`FloatingToolbars.tsx`)

Rendered **once** for the whole booklet (inside `BookletPreview`, not
inside `MissionPage`) rather than once per mission page - the toolbars
always act on `activeMissionId`, the mission currently scrolled into view
(see `BookletPreview`'s scrollspy `IntersectionObserver`). If no mission is
active (e.g. the user is still looking at the cover page, which has never
had its own toolbar), `FloatingToolbars` renders nothing - matches the
original per-page-toolbar design, which likewise never appeared on the
cover page.

**Default position is pure CSS, no scroll/resize listeners.** `.floating-
toolbars-anchor` is `position: sticky; top: 100px` and sized/centered
exactly like a `.page` of the campaign's current page size (`width` per
`[data-page-size]` + `margin: 0 auto`) - since horizontal centering doesn't
depend on scroll position, and (per the previous section) is now identical
for every page regardless of mission, measuring or recalculating on scroll
is unnecessary. Both boxes (Artwork above, Stains below) are stacked in a
`.floating-toolbars-left` flex column, `position: absolute; right: 100%`
relative to the anchor, so by default they sit to the left of the page -
`position: sticky` establishes a containing block for absolutely-positioned
descendants same as `relative` does, so no extra wrapper is needed. Each
panel's `width` (`.artwork-toolbar` / `.stains-toolbar` modifier classes on
top of the shared `.stain-toolbar` base) is sized independently to snugly
fit its own picker grid at one more column than the base width would allow
- not shared between the two, since the artwork thumbnails (51px) and stain
glyphs (30px) are different sizes and a single shared width leaves one of
them with wasted trailing space. Recompute by hand (`columns × itemSize +
(columns-1) × gap`) if either thumbnail size, gap, or desired column count
changes. The
anchor also needs an explicit `z-index` (10): `position: sticky` always
opens its own stacking context, so without a positive z-index on the
context root itself, a `.page` later in the DOM (position: relative,
z-index: auto) paints over anything inside that context regardless of any
z-index set on elements *inside* it - this is what caused a dragged panel
to render invisibly behind whichever page it was dropped on before the fix.

**Each panel is independently free-draggable** via `useDraggablePanel` (a
small hook local to `FloatingToolbars.tsx`): dragging its `.stain-toolbar-
label` header switches that one panel from the anchored flex-column flow to
`position: fixed` at an explicit `left`/`top`, clamped every pointermove to
`.app-main`'s (the work panel, right of the sidebar) bounding rect so it
can't be dropped behind the sidebar or off-screen. `position: fixed` (not
`absolute`) is deliberate - it's what makes a dragged panel keep "floating"
in the same screen position as `.app-main` scrolls, matching the behavior
the sticky anchor gives every panel before it's ever been dragged. Drag
position is local component state, not persisted to the store or
per-mission - it resets to the default left-side stack on reload.

**Add-mode/selection state moved from `MissionPage` local state into the
store** (`addMode`, `stainType`, `artworkSource`, `selectedStain`,
`selectedArtwork` + their setters in `campaignStore.ts`) - it has to be
shared across "whichever page is currently focused," which local state
inside one `MissionPage` instance can't express. `selectedStain`/
`selectedArtwork` each carry their own `missionId` (not just an id) because
selection isn't restricted to the active mission - every visible page still
renders its own placed stains/artworks and any of them can be clicked
regardless of scroll position, so `MissionPage` only renders
`StainSelectionHandles`/`ArtworkSelectionHandles` when the selection's
`missionId` matches its own. **Placing a new item still happens through
each `MissionPage`'s own click handler**, not through `FloatingToolbars` -
only the clicked page's DOM knows the click's page-relative coordinates;
`FloatingToolbars` only owns the actions that don't need a click position
(the type/source pickers, Randomize, Delete Selected, the artwork upload
library). `Regenerate`/`Randomize` in particular looks up the active
mission's `.page`/`main` elements via
`document.querySelector('[data-mission-id="..."] .page')` instead of a
component ref, since there's no longer a single "this page" `MissionPage`
instance to hold that ref.

**There is no explicit Add-mode toggle in the UI** - `addMode` is driven
implicitly by clicking a picker swatch, via `handleStainTypeChange`/
`handleArtworkSourceChange` in `FloatingToolbars.tsx`:
- If a placed item is currently selected (`selectedStain`/`selectedArtwork`),
  clicking a *different* swatch **retypes that selected item** instead of
  arming anything (`updateBloodStain`/`updateArtwork`), matching the picker
  acting as an inline "change this item's type" control while something's
  selected.
- Otherwise, clicking a swatch **arms** `addMode` for that type/source -
  the *next* plain click on any page places one instance, then
  `MissionPage`'s `handlePageClick` immediately calls `setAddMode(null)`
  itself, so picking a swatch places exactly one item, not a continuous
  stream (no "turn add mode back off" step needed). Clicking the
  *already-armed* swatch again disarms without placing anything - the only
  way to back out of "armed" short of actually placing one.
- `selectStain`/`selectArtwork` (in `campaignStore.ts`) both clear `addMode`
  as part of selecting - clicking an *existing* placed item always means
  "I want to edit this," never "I'm also mid-placing something," so any
  armed state is stale the moment a selection happens.
- The picker's highlighted swatch is **not** simply `stainType`/
  `artworkSource` - `FloatingToolbars` computes `stainPickerValue`/
  `artworkPickerValue` as that value *only* when `addMode` is armed for that
  type or a matching item is selected, else `''` (which can't match any real
  glyph/source). Without this, the last-placed/last-edited type would stay
  highlighted forever even with nothing armed or selected.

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

**Selecting a stain** (click, tracked as `selectedStain` in the store - see
the floating toolbars section above for why this moved out of `MissionPage`
local state) shows `StainSelectionHandles`: a dashed bounding box with a
drag-to-rotate handle and a drag-to-resize handle, both writing straight to
the store. There is no separate numeric-offset/rotation/size form anymore —
this replaced one (`BloodStainEditor`, since deleted) entirely; don't
recreate it.

**`<main>` sits *above* stains in paint order but must stay transparent to
clicks.** `.page main` has `position: relative; z-index: 2` so mission text
is never visually hidden behind a stain that happens to land under it, but
also `pointer-events: none` — without that, `<main>`'s bounding box (which
often covers most or all of the page once a mission has a few objectives/
rules) would intercept clicks meant for any stain underneath it, and
"select a stain to move/resize/rotate it" would silently stop working for
any stain in that area. `.map-diagram.clickable` and `.map-diagram-
placeholder` (both inside `main`, both needing their own click-to-open-
map-editor handler — see the Empty-map placeholder section above) opt back
into `pointer-events: auto` explicitly; add the same override for any
future interactive element placed inside `main`.

## Artwork items (`ArtworkOverlay.tsx` / `ArtworkSelectionHandles.tsx` / `ArtworkPicker.tsx`)

Deliberately mirrors the blood-stain pattern above rather than sharing a
generic component with it — same click-to-add / drag / rotate-handle /
resize-handle mechanics, same `translate(-50%, -50%) rotate(...)` centering
on `offsetX/offsetY`. The one structural difference: `PlacedArtwork`
renders an `<img>` with its own aspect ratio instead of a square glyph, so
`ArtworkSelectionHandles`'s bounding box can't just reuse `size` for both
dimensions like `StainSelectionHandles` does. `ArtworkOverlay` reports the
image's natural aspect ratio up to `MissionPage` via `onLoad` (into a
per-`MissionPage` local `artworkAspects` map keyed by artwork id, since
it's purely a rendering concern for whichever page owns that artwork) once
the browser has actually decoded it; the handles box's height is
`size / aspectRatio`, defaulting to `1` (square) for the one render before
that first `onLoad` fires.

The store has a single `addMode: 'stain' | 'artwork' | null` (not two
independent booleans) so turning one add mode on always turns the other
off. `selectStain`/`selectArtwork` each clear the other's selection, so
`FloatingToolbars`'s single shared Delete-key effect only ever has one
candidate to act on regardless of which page it came from.

**Custom-uploaded artwork is a campaign-wide library, not per-mission or
per-toolbar-instance.** `Campaign.customArtworks: CustomArtwork[]` (added
after the initial release - same undefined-at-runtime caveat as
`docType`/`coverPage`) holds `{ id, source }` entries, managed via the
store's `addCustomArtwork`/`removeCustomArtwork`. `ArtworkPicker` renders
these alongside the built-in `public/images/items` thumbnails
(`ITEM_NAMES`/`itemImageUrl` in `assetManifest.ts`), each with its own
small remove ("×") button - removing one only deletes it from the library,
it doesn't touch any `PlacedArtwork` instance already placed on a page
using that image (those keep their own `source` data URL independently).
Uploading (`readFileAsDataUrl` in `src/utils/`, shared with `CoverPageForm` -
no backend) adds a new library entry and routes it through the same
`handleArtworkSourceChange` a picker click uses (arms `addMode`, or retypes
the selected artwork if one's selected - see the Add-mode note above), so
an upload behaves exactly like clicking its own thumbnail immediately
after it appears.

## Testing approach

Permanent test suite is `vitest` unit tests only — pure-function/store-logic
coverage, no DOM. 116 tests across 6 files:
- `store/campaignStore.test.ts` — store actions
- `components/map/tileDiagram.test.ts` — tile-bounds/diagram math,
  `resolveLegendPosition`, and the `getMapEdgeSpans`/`getTileSubCells`
  edge-flush span geometry (see the Legend section above)
- `components/booklet/missionLayout.test.ts` — `solveMissionLayout`'s scale
  scan, legend sizing/clamping (`solveLegendBox`/`fitLegend`), and the
  edge-span-cap regression test (postage-stamp map bug, see the Legend
  section above)
- `data/tileMetadata.test.ts` — `rotatedRoadEdges`
- `data/exampleCampaign.test.ts` — regression test asserting every mission's
  tile layout has no mismatched road edges (see Example campaign above)
- `i18n/locales.test.ts` — locale key parity across `en`/`es`/`fr`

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
48MB-vs-1MB size regression from choosing PNG in the since-removed
html2canvas-based PDF export; the side-strip rendering upside-down
specifically under html2canvas; a dragged floating toolbar panel rendering
invisibly behind a page due to a stacking-context z-index gap) — prefer this
over trusting "it type-checks" for any change touching Fabric.js or print
CSS.
