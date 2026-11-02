# Print (shared rendering path)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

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
  toolbars-anchor` (see `floating-toolbars.md`) is the first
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

- **The required-tiles diagram (`TileDiagramView`) positions chips
  absolutely**, not in flex rows: `getTileDiagramChips(tiles)` returns
  `{ chips: {name, x, y}[], widthCells, heightCells }` with `x/y` in cells
  from the bounding box's top-left (fractional for half-cell tiles), and
  `print.css` places each `.tile` at `calc(var(--chip-x) * var(--tile-pitch))`
  inside a `.tile-diagram` sized `--diagram-w/h` pitches (pitch = 26pt chip +
  1px margin each side, same as the old rows, so whole-cell maps look
  identical). The old empty-cell placeholders were transparent and are gone.
  `TILE_DIAGRAM_CHIP_PX` in `tileDiagram.ts` is the rounded-up px estimate of
  the same pitch.

- **A mission can print as two sheets** (`MissionPage` renders a second
  `.mission-page-row` when the map goes on its own page - see the "Map on its
  own page" section of `legend-sizing.md`). Both are ordinary `.page`s, so the
  existing `break-after: page` rule gives one sheet each with no special
  print CSS; verified with `page.pdf()` (3 own-page missions + 1 normal = 7
  A4 sheets). Nothing in the app numbers or counts pages (no TOC/page
  numbers), so no other counter needed to change.

- **Extra maps print as one more `.mission-page-row` each** (`ExtraMapPage`, after the mission's text page and optional own-page map), with the same side strip; all are ordinary `.page`s, so `break-after: page` needs no change (verified with `page.pdf()`: text page + 1 extra map = 2 sheets). See `extra-maps.md`.

- **Alternating ribbon** (`.page.ribbon-left`, `.side-strip-left` in `print.css`) is plain per-page CSS, so each printed sheet
  stays independent; checked with `emulateMedia({ media: 'print' })`. See `side-strip-ribbon.md`.
