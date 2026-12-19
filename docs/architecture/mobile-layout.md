# Mobile layout (`mobile.css`, `useIsNarrow`, `previewScale.ts`)

_Part of the architecture docs indexed in [`AGENTS.md`](../../AGENTS.md)._

Smartphones and narrow viewports use a responsive shell instead of the old desktop-only gate. The desktop layout (`>768px`) and `@media print` output stay unchanged.

## Breakpoint and drawer (`<=768px`)

- `NARROW_QUERY = 'screen and (max-width: 768px)'` in `src/hooks/useIsNarrow.ts` (`useIsNarrow()`). The `screen` guard prevents print media from ever matching.
- On narrow screens, `AppShell.tsx` renders `MobileTopBar` (sticky header with menu button, compact `Logo`, and `Print` button) and turns `aside#app-sidebar` into a fixed slide-in drawer (`transform: translateX(-100%)` / `.is-open`), with a backdrop (`.drawer-backdrop`) and a close button inside the drawer header. `SidebarResizer` is hidden.
- Both `Toolbar.tsx` and `MobileTopBar.tsx` print through the shared `src/pdf/printBooklet.ts` helper (`document.fonts.ready` + `waitForImages`, then `window.print()`).
- **Focus & close behavior**: opening the drawer moves focus to the first interactive element inside `#app-sidebar` (the close button). Closing via backdrop tap, Escape, or the close button restores focus to the menu button. Opening any modal (mission edit, map edit, generator, library, changelog, license), selecting a mission, or triggering a `ConfirmModal` closes the drawer without restoring focus to the menu button.
- Safe areas: `index.html` sets `viewport-fit=cover`, and `src/styles/mobile.css` applies `env(safe-area-inset-*)` to the top bar, drawer, and modal headers/footers.
- Form controls (`input`, `select`, `textarea`) use `font-size: 16px` on `<=768px` to prevent iOS focus zoom, and interactive controls target `>=40px` height/width.

## Booklet preview scaling (`--preview-scale`)

- `usePreviewScale` (`src/components/booklet/usePreviewScale.ts`) observes `.app-main` via `ResizeObserver` and computes `scale = Math.floor(Math.min(1, availableContentWidth / pageWidth) * 10000) / 10000` (using `.page.offsetWidth`, falling back to `PAGE_PX[pageSize].width`). Flooring avoids sub-pixel overshoot causing a horizontal scrollbar.
- `BookletPreview` writes `--preview-scale` onto `.booklet-pages`, and `editor.css` applies `zoom: var(--preview-scale, 1)` under `@media screen`. Using CSS `zoom` (not `transform`) shrinks the layout box along with the visuals.
- `print.css` resets `.booklet-pages { zoom: 1 !important; }` inside `@media print` so printed sheets are always 1:1.

## Rule for booklet measurements and pointer math

> **Any new `getBoundingClientRect()` or `clientX`/`clientY` calculation inside `.booklet-pages` must go through `scaleOf` / `unscaledRect` (`src/components/booklet/previewScale.ts`).**

- `getBoundingClientRect()` and pointer `clientX`/`clientY` are in scaled viewport pixels under CSS `zoom`, while `missionLayout`, stored overrides (legend size/position, map/diagram positions, stains, artwork, cover title offset), and `useTextFlow` all work in unscaled layout px.
- `getComputedStyle()` values (such as padding in `useColumnGaps.ts`) are already in unscaled CSS px, so always unscale rects before adding or subtracting them.
- `scaleOf(el)` skips elements whose computed `transform` is not `'none'` (rotated stains/artwork, translated cover title, scaled map canvas) because their bounding rect includes the transform as well as zoom; it falls back to the enclosing `.page` element.
- Elements outside `.booklet-pages` (modals such as `MapEditor`, `MissionArrangementEditor`, `SymbolPicker`, `SidebarResizer`) and layout-px properties (`clientHeight`, `offsetWidth`, `offsetHeight`) are unaffected by zoom and do not need conversion.

## Full-screen modals and touch affordances

- At `<=768px`, `.modal-panel:not(.confirm-panel)` expands to `100vw` × `100dvh` with no border or overlay padding; `.modal-footer` wraps and keeps controls `>=40px`. `ConfirmModal` (`.confirm-panel`) stays a centered card (`max-width: 92vw`).
- Multi-column modal layouts stack vertically: `MissionSettingsForm` metadata row, `MapEditModal` columns (capped `.tile-picker` / `.sector-panel` above `.map-canvas-viewport`, keeping the flex chain intact), `CampaignGeneratorWizard` steps/slots/picker, and `MissionLibraryModal` single-column grid.
- Under `@media screen and (hover: none)`, hover-only affordances (`.map-diagram.clickable` dashed outline, `.layout-handle` grips, `.tile-diagram-drag-icon`, `.map-diagram-placeholder` tint, `.cover-illustration-overlay` button contrast) stay visible.

## Known touch limitations

- The map editor and drag/resize handles open and remain usable with pointer/mouse emulation, but no new touch gestures were added: there is no tap-to-place for tiles/tokens and no pinch-zoom on the Fabric canvas.
- `TilePicker` relies on HTML5 drag-and-drop, which does not fire on touch browsers.
