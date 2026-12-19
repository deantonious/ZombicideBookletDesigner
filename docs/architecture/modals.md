# Modals (`MissionEditModal`, `MapEditModal`, `ConfirmModal`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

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
rule (see `print.md`) that a modal overlay must render as a sibling of `.app-shell` —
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
mission modal is deliberate, see `map-editor.md`) — but the
modal, not `MapEditor`, decides where those buttons live on screen.
`MapEditor` is wrapped in `forwardRef` and exposes `{ clear, deleteSelected }`
via `useImperativeHandle`; `MapEditModal` holds the ref and renders the
actual `<button>`s in its own footer. Reach for this pattern again if a
future modal needs a child's imperative action available to a button the
*modal* renders, rather than lifting the child's internal state up.

The map footer's **Clear** is `btn-danger`, sits immediately left of
**Done** (not with the editing actions on the left), and goes through
`useDialogStore.getState().confirm(...)` first - it wipes every tile, token
and sector with no undo. `ConfirmModal` renders after `MapEditModal` in
`AppShell` (same `.modal-overlay` z-index), so later DOM order is what
stacks the confirm on top of the open map editor.


Note: App Settings is no longer a modal. Its controls (`AppSettingsFields` in `AppSettingsPanel.tsx`) render under "Layout & display" inside the Campaign Settings sidebar section; all sidebar sections use `CollapsibleSection.tsx` (state in localStorage `zc-sidebar-collapsed`; collapsed bodies stay mounted with `hidden`).

## Sidebar logo and desktop-only screen

- The sidebar header is `Logo` (`components/layout/Logo.tsx`): inline-SVG emblem (`LogoEmblem.tsx`, also copied statically to `public/favicon.svg`) plus live-text wordmark in Interstate; the `h1` is visually hidden. `.sidebar-body` has no top padding so the black header and the first section header form one block.
- `App.tsx` renders `DesktopOnlyScreen` instead of the editor when `useIsPhone()` matches `screen and ((pointer: coarse) and (max-width: 1024px)), screen and (max-width: 600px)`; "Continue anyway" sets a sessionStorage flag. Strings under `desktopOnly.*` in the locale files.

## Shared field and toggle look

The sidebar's field and toggle styling is global, not sidebar-scoped. The
`--sb-*` tokens live on `:root` in `editor.css`, along with the base
input/select/textarea look (2px black border, 30px height, yellow 3px focus
ring, chevron on selects) and the square `.toggle-switch` (36x20 track, black
when checked with a yellow knob; `:has(input:disabled)` dims it). The base
field selector uses `:where()` (specificity 0,0,1) and excludes
checkbox/radio/file/range/color/hidden, so per-context class rules
(`.repeatable-input`, `.gen-number`, `.map-tab-input`, the sector rename
input) can resize or restyle individual fields without fighting it. Compact
inline inputs must set `height: auto` themselves. `sidebar.css` keeps only
sidebar-specific variants (black header-bar toggle, label/toggle row layout).
Boolean settings in modals use `.toggle-switch`; multi-select list items
(generator expansions and sources) stay plain checkboxes.

Two-option switches (`.toggle-switch.page-size-toggle` with a `.toggle-option` span on each side of the track:
Campaign Settings' material grouping Game/Expansion, tile colours Faded/Vivid, page size A4/Zombicide, page
numbers Off/On, and the mission modal's Unordered/Ordered objectives) show the option names in regular case
(`.toggle-option`: 9pt, grey; `.active`: bold black) so they read differently from the bold uppercase field
titles. In the sidebar's two-column `.stacked-toggle` cells the switch is a flex row
(`justify-content: flex-start; gap: 6px`) so short labels (`A4`, `Off`) don't steal half the cell from longer
ones (`Zombicide`, `Expansion`, `Extension`). Campaign Settings order (grouped by `.sidebar-divider` rules):
title (full width), author | edition, —, ribbon title | ribbon edition (+ `↺`), ribbon side | sector grid,
—, page size | page numbers, tile colours | grouping. Cover Page pairs its `Language flags` and `Show author`
switches side by side in `.cover-toggles-row`.

## Edit Mission: collapsible sections

`MissionEditor.tsx` stacks five full-width rows (`.mission-editor-sections`): **Mission layout** (first; `MissionArrangementEditor.tsx`, see `objectives-and-rules.md` "Mission layout (arrangement)": page thumbnails with draggable section/map chips; header = "Mission layout (preset or Custom)" + a Presets select; default closed), Objectives, Special Rules, Objective Cards, Notes. The list rows are each a `RepeatableListEditor` whose `.section-title-row` is a toggle button (`.collapsible-toggle`, chevron, `aria-expanded`/`aria-controls`) titled "Name (count)"; `titleControls` (the Ordered toggle) stay in the header while collapsed, and the body (hint, list, add button) is `hidden` but stays mounted. Open/closed persists per section in localStorage key `zc-mission-sections-collapsed` via `usePersistedCollapse` (`components/layout/usePersistedCollapse.ts`, shared with the sidebar's `CollapsibleSection`); `collapseId`/`defaultCollapsed` props: Objectives and Special Rules default open, Mission layout, Objective Cards and Notes default closed.
