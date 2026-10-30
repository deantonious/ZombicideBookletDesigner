# Floating Blood Stains / Artwork toolbars (`FloatingToolbars.tsx`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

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
depend on scroll position, and (per `booklet-page-layout.md`) is now identical
for every page regardless of mission, measuring or recalculating on scroll
is unnecessary. Both boxes (Artwork above, Stains below) are stacked in a
`.floating-toolbars-left` flex column, `position: absolute; right: 100%`
relative to the anchor, so by default they sit to the left of the page -
`position: sticky` establishes a containing block for absolutely-positioned
descendants same as `relative` does, so no extra wrapper is needed. Each
panel's `width` (`.artwork-toolbar` / `.stains-toolbar` modifier classes on
top of the shared `.stain-toolbar` base) is sized independently to snugly
fit its own picker grid at one more column than the base width would allow
- not shared between the two, since the artwork thumbnails (84px) and stain
glyphs (30px) are different sizes and a single shared width leaves one of
them with wasted trailing space. Recompute by hand (`columns × itemSize +
(columns-1) × gap`) if either thumbnail size, gap, or desired column count
changes - also recheck `.app-main`'s horizontal `padding` (editor.css),
which reserves gutter space sized off this same width. The artwork grid
itself (`.artwork-picker-grid`) is capped to 4 visible rows via
`max-height` + `overflow-y: auto` rather than growing unbounded, since the
built-in library (`ITEM_NAMES` - see `artwork-items.md`) plus any
user-uploaded custom artworks can run well past what fits on screen. **The
grid's own scrollbar has to be budgeted into `--artwork-toolbar-width`
separately from the column math** (`+24px` in the calc) - the grid always
overflows (80+ built-in items alone exceed 4 rows), and on a "classic"
(space-reserving, not overlay) scrollbar - the default on Windows
Chrome/Edge - that scrollbar eats straight into the row width `flex-wrap`
uses to decide when to wrap, silently dropping 3 columns to 2 with dead
space on the right. Headless Chromium (e.g. a disposable Playwright
verification script - see `testing-approach.md`) defaults to overlay
scrollbars and won't reproduce this; it has to be checked in a real
desktop browser. The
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

