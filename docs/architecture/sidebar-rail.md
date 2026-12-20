# Icon rail sidebar (`SidebarRail`, `PanelSection`, `sidebarPanels.ts`)

_Part of the architecture docs indexed in [`AGENTS.md`](../../AGENTS.md)._

The left edge of the app uses a fixed `56px` (`--rail-width`) vertical icon rail paired with a single active, resizable panel column (`#app-sidebar`).

## Rail & panel model

- **Panel icons** (`campaigns`, `campaign`, `missions`, `artwork`, `cards`): toggle which panel is shown inside `.sidebar-body`. Exactly one panel is visible at a time (`campaign` is the default). On desktop, clicking the active panel icon collapses the panel column so only the rail remains (`#app-sidebar[hidden]`), giving the booklet preview full room.
- **Campaign Library panel** (`campaigns`, `#sidebar-panel-campaigns`): renders `CampaignLibraryPanel` directly inside the sidebar with search, sort, New/Load Example/Import/Export All, and per-card actions (Preview, Open, Rename, Duplicate, Export, Delete). Clicking **Preview** loads the full campaign inside `CampaignPreviewModal`.
- **Missions panel**: holds two prominent stacked icon tile buttons inside the panel body (**Add Mission** and **Mission Library**) above the mission list (`MissionList.tsx`).
- **Artwork panel**: shows **Blood Stains** compactly on top and **Artwork** below filling the remaining sidebar height with an internal scroll grid.
- **Card Studio panel**: renders `CardLibraryPanel` directly inside the sidebar (`#sidebar-panel-cards`); thumbnail rasterization is lazy-gated on panel visibility. Each card designer (`CardDesignerModal`) and the print dialog (`CardPrintDialog`) remain modals.
- **Action icons**: Campaign Generator and Print (`usePrintBooklet()`). Actions never change the active panel.
- **Repository link**: a GitHub icon pinned to the bottom of the rail (`margin-top: auto`) linking to `REPO_URL` (`src/data/appLinks.ts`) in a new tab (`rel="noopener noreferrer"`). Because it lives on the rail, it remains visible when collapsed and inside the mobile drawer.
- **Persistence**: `{ panel, collapsed }` is stored under `localStorage` key `zc-sidebar-panel` (`src/components/layout/sidebarPanels.ts`). Corrupt JSON or invalid panel IDs fall back defensively to `{ panel: 'campaign', collapsed: false }`.
- **Hover & focus tooltips**: `SidebarRail` renders a single custom `RailTooltip` into `document.body` via `createPortal` (`position: fixed`, `z-index: 1000`, so the rail's `overflow-y: auto` never clips it). Hover opens after 250 ms and switches instantly between rail items while the pointer stays on the rail; `:focus-visible` opens immediately; touch pointers are ignored; click, Escape, scroll, and window blur dismiss it. Rail items omit the native `title` attribute so duplicate tooltips never appear.

## Mounted-hidden panels & add-mode disarm

- All five panel containers (`#sidebar-panel-campaigns`, `#sidebar-panel-campaign`, `#sidebar-panel-missions`, `#sidebar-panel-artwork`, `#sidebar-panel-cards`) stay mounted with the `hidden` attribute so hidden `<input type="file">` controls (campaign JSON import, library import, card JSON import, cover upload, artwork upload) and scroll state survive panel switches.
- Switching away from the `artwork` panel (or collapsing while on `artwork`) calls `setAddMode(null)` and `clearSelection()` so a subsequent booklet page click cannot place an item or stain the user can no longer see armed.

## `PanelSection` (no sidebar collapse)

- Sidebar sections use `PanelSection.tsx` with static, always-open `<h2 className="section-title">` headers, an optional `subtitle` (used by Campaign Settings to display the active campaign title), and optional header `actions` (cover include toggle).
- The old `CollapsibleSection.tsx` and `zc-sidebar-collapsed` key are gone (`AppShell.tsx` removes any stale `zc-sidebar-collapsed` entry once on mount).
- `usePersistedCollapse.ts` remains solely for Edit Mission modal sections (`MODAL_STORAGE_KEY`), with `key` now required.
- Campaign actions (New Campaign, Load Example, Import JSON, Export All) live solely inside the **Campaign Library** panel (`CampaignLibraryPanel.tsx`); the redundant `CampaignActions.tsx` section in the Campaign panel has been removed. All of them are non-destructive: New Campaign, Load Example, and Import add new entries to the Campaign Library and switch to them (see `campaign-library.md`).

## Resizer offset (`--rail-width`)

- `SidebarResizer.tsx` sits as a sibling of `#app-sidebar` and is hidden while the panel is collapsed.
- CSS positions the handle at `calc(var(--rail-width, 56px) + clamp(...) - 1px)` and pointer dragging subtracts `railWidth` from `e.clientX` so the handle tracks the pointer 1:1.

## Mobile drawer (`<=768px`)

- On narrow viewports, `SidebarRail` renders *inside* `aside#app-sidebar` so the drawer remains one component opened by `MobileTopBar`.
- The drawer is laid out as a flex row (rail + `.sidebar-drawer-main`), ignores desktop's `collapsed` flag (`collapsed={false}`), and hides the rail's Print icon (redundant with `MobileTopBar`).
- Opening the drawer explicitly focuses `.drawer-close-btn` first so rail buttons do not steal initial focus.
