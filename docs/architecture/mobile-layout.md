# Mobile layout (`mobile.css`, `useIsNarrow`, `previewScale.ts`)

_Part of the architecture docs indexed in [`AGENTS.md`](../../AGENTS.md)._

Smartphones and narrow viewports use a responsive shell (after optionally passing the desktop recommendation screen on phones). The desktop layout (`>768px`) and `@media print` output stay unchanged.

## Desktop recommendation screen (`useIsPhone`, `DesktopOnlyScreen`)

- `PHONE_QUERY = 'screen and ((pointer: coarse) and (max-width: 1024px)), screen and (max-width: 600px)'` in `src/hooks/useIsPhone.ts` (`useIsPhone()`). Distinct from `useIsNarrow.ts` (`<=768px` layout breakpoint): a merely narrowed desktop window with a fine pointer above 600px gets no warning, and the `screen` guard prevents print media from ever matching.
- `App.tsx` evaluates `isPhoneViewport()` once on initial mount (rather than reacting to live resizes mid-session) before `MainApp` loads the campaign store/autosave: when `isPhoneViewport() && !readOverride()`, it renders `DesktopOnlyScreen` (`src/components/layout/DesktopOnlyScreen.tsx`), whose continue button (`min-height: 40px`) sets `sessionStorage` key `zcb-allow-small-screen` to `'1'` (`readOverride` / `writeOverride`) so reloads in the same tab skip the notice while a new tab shows it again. `MainApp`'s hydration effect is also guarded by a module-level `appHydrated` flag so remounts cannot reload stale IndexedDB state over in-memory edits.

## Breakpoint and drawer (`<=768px`)

- `NARROW_QUERY = 'screen and (max-width: 768px)'` in `src/hooks/useIsNarrow.ts` (`useIsNarrow()`). The `screen` guard prevents print media from ever matching.
- On narrow screens, `AppShell.tsx` renders `MobileTopBar` (sticky header with menu button, compact `Logo`, and `Print` button) and turns `aside#app-sidebar` into a fixed slide-in drawer (`transform: translateX(-100%)` / `.is-open`), with a backdrop (`.drawer-backdrop`) and a close button inside the drawer header. `SidebarResizer` is hidden. `SidebarRail` renders *inside* `#app-sidebar` in a row beside `.sidebar-drawer-main` (ignoring desktop's `collapsed` flag, with the rail's Print button hidden because `MobileTopBar` already has Print — see `sidebar-rail.md`).
- Both `SidebarRail.tsx` and `MobileTopBar.tsx` print through the shared `usePrintBooklet()` hook (`src/pdf/usePrintBooklet.ts` wrapping `src/pdf/printBooklet.ts`: `document.fonts.ready` + `waitForImages`, then `window.print()`).
- **Focus & close behavior**: opening the drawer moves focus explicitly to `.drawer-close-btn` inside `#app-sidebar` (so rail buttons do not steal initial focus). Closing via backdrop tap, Escape, or the close button restores focus to the menu button. Opening any modal (mission edit, map edit, generator, campaign preview, mission library, card studio, changelog, license), selecting a mission, or triggering a `ConfirmModal` closes the drawer without restoring focus to the menu button.
- Safe areas: `index.html` sets `viewport-fit=cover`, and `src/styles/mobile.css` applies `env(safe-area-inset-*)` to the top bar, drawer, and modal headers/footers. On mobile, `.app-sidebar` uses `bottom: auto; height: 100dvh` (matching `.app-shell`, so the booklet behind never peeks through below the drawer and the footer is never pushed off-screen under a visible URL bar), safe-area bottom padding sits on `.app-sidebar .sidebar-footer` so its `#fff` background fills the inset, `.drawer-backdrop` uses `height: 100lvh`, and `html, body` use `background: #fff`.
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
- Multi-column modal layouts stack vertically: `MissionSettingsForm` metadata row, `MapEditModal` columns (capped `.tile-picker` / `.sector-panel` above `.map-canvas-viewport`, keeping the flex chain intact), `CampaignGeneratorWizard` steps/slots/picker, `CampaignPreviewModal` cover/mission rows, and `MissionLibraryModal` single-column grid.
- Under `@media screen and (hover: none)`, hover-only affordances (`.map-diagram.clickable` dashed outline, `.layout-handle` grips, `.tile-diagram-drag-icon`, `.map-diagram-placeholder` tint, `.cover-illustration-overlay` button contrast) stay visible.

## Known touch limitations

- The map editor and drag/resize handles open and remain usable with pointer/mouse emulation, but no new touch gestures were added: there is no tap-to-place for tiles/tokens and no pinch-zoom on the Fabric canvas.
- `TilePicker` relies on HTML5 drag-and-drop, which does not fire on touch browsers.
