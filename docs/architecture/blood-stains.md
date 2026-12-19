# Blood stains

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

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
page-size-agnostic in the store — it atomically replaces the **first-page**
stains (`page === undefined`) with the array it's given and keeps stains
placed on other pages (see "Per-page decorations" below). The *caller*
(`StainsSection` in `DecorationSections.tsx`, acting on `activeMissionId`) computes random positions from the live `.page` element's
own `getBoundingClientRect()` (via a ref), not a hardcoded pixel-size table
per `PageSize` — more robust if the page's CSS dimensions/padding ever
change. It also reject-and-resamples (up to 20 attempts) against a second
ref on `<main>` so random stains land outside the actual mission
text/map content, not just anywhere on the page.

**Selecting a stain** (click, tracked as `selectedStain` in the store - see
the sidebar-sections doc, `floating-toolbars.md`, for why this moved out of `MissionPage`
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
map-editor handler — see `empty-map-placeholder.md`) opt back
into `pointer-events: auto` explicitly; add the same override for any
future interactive element placed inside `main`.


## Per-page decorations (`page`)

`BloodStain.page` / `PlacedArtwork.page` (optional string) say which booklet
page of the mission the item is on. `undefined` = the mission's first page, so
every older save is unchanged (no `schemaVersion` bump). Other keys, built by
`src/data/decorationPages.ts`: `'text-<k>'` (continuation text page k,
1-based, as `data-text-page`), `'map'` (the main map's own page),
`'extra-<ExtraMap.id>'`, `'cards-<k>'` (0-based page k of the mission's extra page(s), `Mission.arrangement.extra`, printed between the own map page and the extra maps). **Resolver fallback:** `resolveDecorationPage(page,
existingKeys)` maps a key whose page does not currently exist (the map is no
longer on its own page, the text no longer flows to page k, ...) to the first
page, so items are never lost or invisible; the stored `page` is left as is, so
the item returns to its page if the layout flips back. `removeMap` deletes the
stains/artwork of `'extra-<mapId>'`. Randomize only replaces first-page stains.

Rendering and click handling are shared: `PageDecorations.tsx` exports
`PageDecorations` (renders one page's items after resolving, plus the selection
handles, which receive the ref of the page the item is ON, and the page's
`artworkAspects` state) and `usePageDecorationClick(missionId, pageKey)` /
`usePageDecorationClickFor(missionId)` (places the armed item with that page
key, else deselects). `MissionPage` uses it for the first page, each
continuation page (each has its own ref), and the own map page; `ExtraMapPage`
uses it too (its `<Page>` gets `stain-add-mode`; its map click ignores clicks
while `addMode` is armed, like `MissionPage`'s).

A free-placed map+legend (`.map-and-legend-free`, z-index 4) is
`pointer-events: none` with interactive descendants opting back in, because its
bounding box (e.g. the empty area under a short side legend) used to swallow
clicks on stains/artwork showing through. Stains truly under the visible
map/legend stay unclickable by design.

The same goes for the map itself, flow or free: `.map-diagram` takes no pointer events, only its `.placed-tile`,
`.placed-token` and `.layout-handle` children do (a click on one still bubbles to the map's `onClick`). So the empty
cells of an L-shaped map let stains and artwork underneath be selected and dragged.
