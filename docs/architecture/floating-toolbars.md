# Artwork / Blood Stains sidebar sections (`DecorationSections.tsx`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md). The
file keeps its old name (`floating-toolbars.md`) because other docs link to it._

**History / why:** until v1.15.x these were two draggable floating panels
(`FloatingToolbars.tsx`) in a sticky anchor beside the booklet page, with
CSS-computed gutter width reserved in `.app-main`'s padding, a
`useDraggablePanel` hook, a `ResizeObserver` for stacking, and a `z-index: 10`
fix for the sticky stacking context. That was a lot of machinery (and a
Windows classic-scrollbar column-width gotcha) for what is just a picker, so
in v1.16.0 they became two sections in the sidebar, and in v1.25.0 they moved
into the **Artwork** rail panel using static `PanelSection`s (always open, no
collapse persistence): `StainsSection` (`id="stains"`) first, then
`ArtworkSection` (`id="artwork"`) expanding to fill the remaining sidebar height,
both in `src/components/layout/DecorationSections.tsx`. Don't
reintroduce floating/draggable panels; none of the drag state, panel
positions or gutter padding exists anymore (`.app-main` is plain `padding: 2em`).
Switching away from the Artwork panel (or collapsing it) disarms `addMode` and
clears selection (see `sidebar-rail.md`).

**Target page.** Randomize acts on `activeMissionId`, the mission scrolled into
view (BookletPreview scrollspy). The Stains section shows an
"Applies to: M2 - Name" hint (`AppliesTo`), or "No mission in view" (Randomize
disabled) while the cover is in view. Selection/Delete act on the mission the
selected item belongs to (`selectedStain`/`selectedArtwork` carry `missionId`).
Randomize looks up the page via `document.querySelector('[data-mission-id=...] .page')`.

**Placement still happens in the page's click handler** (`usePageDecorationClick` in `PageDecorations.tsx`, attached to every booklet page of a mission - first, continuation, own map page and each extra map page - and storing that page's key in `page`; only the page
knows page-relative coordinates); the sections only own the pickers, Randomize,
Delete and the artwork upload. Because the sections are in the sidebar, no
overlay sits over the page, so the `<main>` `pointer-events: none` rule in
`blood-stains.md` is unaffected.

**Add-mode / selection state** lives in the store (`addMode`, `stainType`,
`artworkSource`, `selectedStain`, `selectedArtwork`). There is no explicit
Add toggle - clicking a swatch (`handleStainTypeChange` /
`handleArtworkSourceChange`):
- With a placed item selected, retypes that item instead of arming.
- Otherwise arms `addMode`; the next plain page click places one and
  `MissionPage` disarms itself, so one pick = one placement. Clicking the
  already-armed swatch disarms.
- `selectStain`/`selectArtwork` clear `addMode`.
- The highlighted swatch is `stainType`/`artworkSource` only while armed or
  matching a selected item, else `''`.

**Keys.** `useDecorationKeys()` (called once from `AppShell`) handles `Delete`
(removes the selected stain/artwork, ignored inside inputs) and `Escape`
(disarms `addMode`; added in v1.16.0 - the old panels had no Escape handling).

**Sizing.** The sidebar width is user-adjustable (see below; default 440px).
Both grids are CSS grids that fill the section width:
`.artwork-picker-grid` is `repeat(auto-fill, minmax(64px, 1fr))` with square
(`aspect-ratio: 1`) tiles, max-height 300px with its own scroll; the stain
glyph grid (`.stain-type-picker`) is the same with a 34px minimum. Columns
stretch to the edge at any sidebar width - no hand-computed widths.

**Resizable sidebar.** `SidebarResizer.tsx` renders a
`role="separator"` handle as a sibling of `.app-sidebar` inside `.app-shell`
(so it does not scroll with the sidebar; unmounted when the panel is collapsed).
The panel width is the `--sidebar-width` CSS variable on `<html>`; `.app-sidebar`
uses `clamp(320px, var(--sidebar-width, 440px), max(320px, min(720px, 50vw)))`,
and the handle's `left` adds `var(--rail-width, 56px)` (drag subtracts `railWidth`
from `e.clientX`). Drag (pointer capture, rAF-throttled, writes the variable
directly and only commits React state/localStorage `zc-sidebar-width` on release),
ArrowLeft/Right = 16px, Home/End = min/max, double-click = reset. The booklet
pages have fixed size, so `useTextFlow`'s ResizeObserver (on the page root) does
not fire while resizing. The handle is `no-print`/hidden in print.

**Scrollbars.** Global, in `editor.css` under `@media screen`: `::-webkit-scrollbar*`
(10px, yellow thumb with black border) for Chromium/Safari, and
`scrollbar-width/color` only inside `@supports not selector(::-webkit-scrollbar)`
(Firefox), because Chromium 121+ ignores the webkit rules when the standard
properties are set.
