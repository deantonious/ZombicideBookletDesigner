# Print (shared rendering path)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

`BookletPreview` → `MissionPage` (+ `Page`) is the *single* visual source of
truth for both the on-screen preview and `window.print()` — no separate
"print-only" component tree to keep in sync. There is no PDF export path
(the `html2canvas`+`jsPDF`-based `src/pdf/exportPdf.ts` was removed — the
user prints/saves-as-PDF via the browser's native print dialog instead);
`src/pdf/waitForRender.ts` (`waitForImages`) is called through the shared
`src/pdf/printBooklet.ts` helper (used by both `Toolbar.tsx` and
`MobileTopBar.tsx` — see `mobile-layout.md`) for the print flow below.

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
- **`printBooklet()`** (called by `Toolbar.tsx`'s and `MobileTopBar.tsx`'s Print buttons) explicitly awaits every `<img>`'s
  `load`/`error` event (`waitForImages`) plus `document.fonts.ready` before
  calling `window.print()` — don't remove this even though it looks
  redundant with the preview always being mounted; it's the difference
  between working and a race condition if a just-uploaded (or still
  decoding) image hasn't finished loading yet when Print is clicked
  immediately.
- **Screen preview zoom is reset in print**: `.booklet-pages` scales down via
  `zoom: var(--preview-scale, 1)` on screen when the viewport is narrower than
  a page (`mobile-layout.md`); `@media print` sets `.booklet-pages { zoom: 1 !important; }`
  so printed sheets are always full size.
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

- **The extra page** (`ExtraPages.tsx`, `Mission.arrangement.extra`, see "Mission layout" in `objectives-and-rules.md`) prints only when it has a section with content or the map: one `.mission-page-row` per page (`data-cards-page`, ordinary `.page`s, no special print CSS). `MissionPage` owns its measurement (`useTextFlow` on a hidden `.flow-measure` copy inside the first extra page, capacity = page content height - `EXTRA_HEADER_HEIGHT` (38: the `.cards-page-header` row with the "NAME (continued)" title in the mission `h1` font, 80px from the page edge like the first page; one line, ellipsis) - `COLUMN_PADDING` - 1 on EVERY page) and a literal `planFlow` (no balancing): `extra.left` sections start in the left column, `extra.right` sections at the top of the right column (`minColumn`, below), overflow continues in the next column / page. A heading that starts a column has no top margin (`.cards-page .column > .flow-block:first-child h2`). **Map on the extra page** (`extraBelow` / `extraColumn`): the mission pages have no map (the flow plan is built with `hasMap: false`); the map section, free blocks, drop zones and the layout editor's `pageRef` live on the LAST extra page, under its columns (room = `planAvailableHeightWithHeader`) or at the end of its right column (room = column capacity - last page's `rightHeight`, `besideColumnInput` budget). If the solver scale there is below `EXTRA_MAP_MIN_SCALE` (0.35) the map falls back to an own page AFTER the extra pages. **Sheet order** of a mission: mission text page(s) -> own map page ('ownPage' or auto decided) -> extra page(s) -> [own map page when it fell back] -> `Mission.extraMaps` pages. `MissionPage` reports `{ ownPage, textPages, appendixPages }` (appendixPages = extra page count); the counts are order-independent so `ribbonSide.ts` (`missionSheetCount`, `missionFirstPageIndexes`, `bookletPageNumbers`) only sums them, but the per-sheet ribbon side / page index math in `MissionPage` follows the order above. Decorations use page keys `cards-<k>` (`blood-stains.md`; the key kept its name from the old "cards after the map" pages so existing decorations stay put).

- **Ribbon on the left / alternating** (`.page.ribbon-left`, `.side-strip-left` in `print.css`) is plain per-page CSS, so each printed sheet
  stays independent; checked with `emulateMedia({ media: 'print' })`. See `side-strip-ribbon.md`.

## Text flow across columns and pages

Files: `textFlow.ts` (pure planning, unit tested), `useTextFlow.tsx` (DOM measurement), `MissionPage.tsx` (specs + rendering),
`.flow-block` / `.flow-measure` / `.text-cont-header` in `print.css`.

**When.** The classic layout (left column: title, description, materials, objectives; right column: special rules) is
untouched and rendered exactly as before (verified pixel-identical on the example campaign) as long as it fits one page.
`MissionPage` renders a HIDDEN copy of the text inside the first `.page` (`.flow-measure`: `position:absolute; visibility:hidden`,
NOT `display:none`/`.no-print`, because print would otherwise zero it and the plan would change under `window.print()`). Same
page, same `main` padding (incl. `.ribbon-left` swap), same fonts, so the numbers are exact for preview and print alike. It
holds (a) the classic `.mission-columns` (`data-flow-natural`) and (b) a column with one `.flow-block` wrapper per block
(`data-flow-stack`). `useTextFlow` reads (a)'s height and each block's height after every commit, on `ResizeObserver` and on
`document.fonts.ready` (deduplicated by a JSON signature, so no render loop). Flow mode starts iff `naturalHeight >
PAGE_PX.height - margins.top - margins.bottom`.

**Blocks** (`specs` in `MissionPage`): title+features, description, materials, "Objectives" heading + intro (keep-with-next),
one block per objective (`<ol start={i+1}>` so numbering continues, `<ul>` otherwise), "Special rules" heading (keep-with-next),
one block per rule. Each sits in a `display:flow-root` wrapper so its own margins are inside the measured height (the classic
markup collapses sibling margins, flow-root cannot; `.flow-block .rules .rule` therefore only has a top margin to keep the
same 10px gap). Block heights are measured; nothing is estimated.

**Planning** (`planFlow`): fill column 0 (left of page 0) until the next block does not fit, continue in the right column,
then the left column of the next page, etc. A trailing heading moves with the block that did not fit. Column capacity =
printable page height - `COLUMN_PADDING` (20) - 1px slack; continuation pages also lose `CONT_HEADER_HEIGHT` (28px caption
row "NAME (continued)", `missionPage.continued`). Blocks are never cut unless one block is taller than a whole column
(`splitText`: greedy word-boundary cut by binary search against clones of the block with shorter text, fragments
become extra blocks; continuation fragments hide the rule title/list marker via `.flow-cont`, so the first fragment keeps it).
`balanceLast` redistributes only the LAST page's blocks over its two columns (same order, different cut, not between a heading
and its block) to leave room for the map.

**Where the map goes** (`chooseFlowPlan`, reuses `decideMapOwnPage`'s `OWN_PAGE_MIN_SCALE`/`OWN_PAGE_MIN_GAIN` logic through
the `mapWantsOwnPage(availableHeight)` callback): in 'auto', literal left-first fill if the map fits under the last page's
text at an acceptable scale; else the balanced last page if it fits then; else the existing own-map-page (literal fill).
The room under the text comes from the plan (`planAvailableHeight`), not from the live-DOM hook (that one still serves the
classic layout). The map section, free blocks and layout-editor overlay go on the LAST text page (`lastTextPageRef` is the
editor's `pageRef`; `lastColumnsRef` feeds `useColumnGaps`); blood stains/artwork stay on page 1.
Map slot `ownPage` (formerly `mapOwnPage: 'on'`) = own page; `missionBelow` (`'off'`) = map under the text with the balanced last page (may not fit; the user asked for it);
no tiles = balanced, never an own page. (The slot comes from `resolveArrangement(mission).map`, see `objectives-and-rules.md` "Mission layout".)

**Manual overrides (fallback).** In 'auto' a mission with hand-tuned map/legend/diagram layout (`hasManualMapLayout`)
that needs the flow gets its map on its OWN page (those page-relative offsets cannot be validated against reflowed text; the
own-page sheet applies them as authored, like 'on'). The layout editor binds to whichever page holds the map. Free-placed
blocks may still overlap text on the host page, as before.

**Pagination.** `MissionPage` reports `{ ownPage, textPages, appendixPages }` (`onPagination`) so `BookletPreview`/`ribbonSide.ts`
(`missionSheetCount`, `missionFirstPageIndexes`) count continuation pages for the ribbon parity.

**Limits.** Measurement happens after the first commit, so a mission renders in classic layout for one pre-paint pass before
switching to flow (a layout effect: no visible flash). Fragments of a split block are cut at words, not hyphenated. The hidden
copy doubles the text DOM per mission page. Browser-verified (preview and `page.pdf()` under print media): 2-, 3- and 4-sheet
missions, a 700-word rule split over a column and a page, alternate ribbon across continuation pages.

### Sections per column (`minColumn`) and the map at the end of the right column (`missionColumn`)

**`minColumn`.** The flow blocks are built from the arrangement: title/description/materials, then the sections of `mission.left` (start anywhere), then those of
`mission.right`, whose FIRST block carries `minColumn: 1` (`TextBlockSpec.minColumn` -> `FlowBlock.minColumn`, global column index: 0 = left of page 0, 1 = its right
column). `planFlow` jumps to that column when it reaches such a block while still in an earlier one (leaving the rest of the earlier column empty); overflow keeps
flowing into the next column / page, pushing later sections down - a section never starts EARLIER than its column and nothing is cut. A column already past it
(text overflowed from the left) just continues. `balanceLast` never moves a `minColumn` block into page 0's left column. The extra page uses the same rule
(`extra.right` -> `minColumn 1`). `specKeysOf(specs)` includes `@minColumn`, so a stale measurement is detected.

**Forced flow.** The measured flow also runs when the classic layout fits if the map slot is `missionColumn` or the arrangement is ONE STREAM (two or more
sections with content in `mission.left`, none in `mission.right`): the text then continues in the right column instead of leaving it empty. Otherwise
(`flowNeeded`) it runs only when the classic height overflows the page. NOTE: with the section-per-column rule, a classic mission that overflows now starts its rules
in the right column instead of under the objectives (the pre-arranger flow filled left-first).

`missionColumn` (the old "rules follow the objectives, map beside") goes through `chooseFollowPlan` (same file), the beside-mode counterpart and does not change `chooseFlowPlan`; `ChosenFlow.mapBeside` says the map is in the last text page's right column. `MissionPage` always passes mode 'off' for it (the user placed the map explicitly: never an own page).

- **Plan**: always the literal `planFlow` fill, map in the right column, room `planBesideHeight` = `capacityOf(k) - last.rightHeight` (inside the
  column's content box, so column padding is already out).
- **Map decision** (first match wins): `'on'` = own page; no tiles or `'off'` = beside, no own page; hand-tuned layout = beside
  if it is one page, else own page; auto = beside unless `mapWantsOwnPage(room)`, then own page. `MissionPage` passes `'off'` for the `missionColumn` slot (explicit placement), so only the first two branches run there today; the others stay for other callers/tests. `mapBeside` is never true with an own page.
- **Rendering**: `MissionPage` renders `mapSection` (class `mission-map-section beside`) at the end of the right column via `renderFlowColumns(page, withMap)`
  and skips the under-text sites; `mapPageExtras` (free blocks, drop zones) stay page-level on the same page. `activeLayoutInput` applies
  `besideColumnInput` (see `legend-sizing.md`); `layoutInput` stays full width for the own-page path. `.mission-map-section.beside` has no side padding
  (the column's 10px is the inset) and `overflow-wrap: normal` (the column's `anywhere` must not reach legend labels); it keeps its 10px vertical padding.
- **Caption**: the floating `MapCaption` works beside the text too; it goes below the map with an attached `top` legend and above otherwise (`extra-maps.md` "Map name captions").
- **Gotchas**: a mission with a hand-tuned layout keeps its page-relative offsets, which may land over text (same caveat as the classic flow).

## Inline symbols and the text-flow probe

`useTextFlow.tsx`'s `probe()` measures candidate text fragments in a cloned
block. It must populate `[data-flow-text]` with `fillRichText(el, text)` (from
`richText.tsx`), not `textContent`, otherwise heights are measured with raw
`[d6]` text instead of the rendered symbol. Symbol tokens never contain
whitespace and `splitText` splits on whitespace, so a token is never cut
across fragments/pages. See `objectives-and-rules.md`.

**Gotcha - rasterized backgrounds in print:** Chrome rasterizes repeated CSS background images (and transformed backgrounds) at screen resolution when printing, so they come out pixelated. The legend triangles are therefore inline `<svg>` elements (`TokenLegendBox`) laid out with a flex-wrap overflow trick (`.token-legend-triangles`), not a tiled background. Don't use `background-image` for print-critical vector art.

## Info boxes and the full-width band in text flow

- **1-column info boxes** (`info:<id>` in `left`/`right`) become one unsplittable flow block (`key: info-<id>`, no `text`) rendered identically via `<InfoBoxView>` in `naturalLeft`/`Right`, flow columns, the hidden `.flow-measure` copy, and `ExtraPages`.
- **2-column info boxes** (`mission.below`/`extra.below`) render in a full-width `.info-band` under both columns (and above a `missionBelow`/`extraBelow` map) on the **last** page of the mission text group or extra page group.
- **Measurement and room math**: the band is mirrored inside `.flow-measure > main` wrapped in `.flow-band-wrap[data-flow-band]` (`display: flow-root` so margins count); `useTextFlow` reports `bandHeight` (`0` when absent). `planFlow(..., bandHeight)` appends an empty continuation page if `Math.max(last.leftHeight, last.rightHeight) + bandHeight > capacityOf(k)` so the band never overlaps text. `planAvailableHeight`, `planAvailableHeightWithHeader`, `planBesideHeight`, `chooseFlowPlan`, `chooseFollowPlan`, and classic single-page `availableHeight` all subtract `bandHeight` before passing room to `solveMissionLayout` / `decideMapOwnPage`. When a host page has a below band, `columnGapLeft`/`columnGapRight`/text edges are nulled so the map cannot be dragged upward over the band. Without wide boxes (`bandHeight === 0`), planning is identical to before.
- **Cover author tag & language flags**: `.cover-author-tag` uses plain CSS fills/pseudo-elements (no `background-image`); `.cover-flags` uses inline SVGs (`CoverFlags.tsx`) outside `.cover-hazard-stripe`'s `clip-path`, with `box-shadow` (not `filter: drop-shadow`) so Chrome PDF output keeps them vector-sharp.
