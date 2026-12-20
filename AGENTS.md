# CLAUDE.md

Architecture notes and gotchas for working in this repo. See `README.md` for
user-facing docs (features, deployment, dev commands).

**This file is intentionally short — it's an index, not the documentation.**
The detailed architecture notes, gotchas, and "why is it built this way"
history used to all live here as one file; it grew past 1,500 lines and was
being loaded into every session whether or not any of it was relevant to the
task at hand. It's now split into one file per subsystem under
`docs/architecture/`, listed in the table below. **Read the specific doc(s)
for whatever you're about to touch before you touch it** — they contain
hard-won bug history (real regressions, rejected designs, exact line-level
gotchas) that isn't derivable from the code alone, and re-learning it the
hard way is expensive. Don't guess from the code or the doc title; open the
doc.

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
see `docs/architecture/print.md`.

## Architecture docs (read on demand)

| Doc | Read before touching... |
|---|---|
| [`docs/architecture/asset-urls.md`](docs/architecture/asset-urls.md) | any hardcoded `public/`-asset reference, a CSS `url(...)`, or anything that only 404s under a subpath deployment |
| [`docs/architecture/campaign-library.md`](docs/architecture/campaign-library.md) | `src/store/campaignLibrary.ts`, `persistence.ts`, `campaignSwitch.ts`, `coverThumb.ts`, `CampaignLibraryPanel`, `CampaignPreviewModal` — multi-campaign IndexedDB storage, migration, flush-before-switch, backups |
| [`docs/architecture/data-model.md`](docs/architecture/data-model.md) | the `Campaign`/`Mission` shape, `schemaVersion`, import/export tolerance |
| [`docs/architecture/map-editor.md`](docs/architecture/map-editor.md) | `src/components/map/useFabricCanvas.ts` — tile/token placement, rotation control, drag-ghost sizing |
| [`docs/architecture/empty-map-placeholder.md`](docs/architecture/empty-map-placeholder.md) | `MapDiagramView.tsx`'s no-tiles-yet click-to-create button |
| [`docs/architecture/modals.md`](docs/architecture/modals.md) | `MissionEditModal`, `MapEditModal`, `ConfirmModal`, `dialogStore.ts` |
| [`docs/architecture/legend-sizing.md`](docs/architecture/legend-sizing.md) | `missionLayout.ts`'s `solveMissionLayout` — legend/map/diagram auto-sizing and position math, `legendSize`/free legend, content fit |
| [`docs/architecture/legend-layout-editor.md`](docs/architecture/legend-layout-editor.md) | `MissionLayoutEditor.tsx` — drag handles, legend move/unsnap/free placement, 4-corner legend resize (`legendSize`), legend pinning, manual overrides |
| [`docs/architecture/tile-road-connectivity.md`](docs/architecture/tile-road-connectivity.md) | `tileMetadata.ts`, `rotatedRoadEdges`, street/boulevard tile pairing |
| [`docs/architecture/multi-game-tile-catalog.md`](docs/architecture/multi-game-tile-catalog.md) | `scripts/import-tiles.mjs`, `gameManifest.generated.ts`, adding/re-running the multi-game import |
| [`docs/architecture/example-campaign.md`](docs/architecture/example-campaign.md) | `exampleCampaign.ts` / "Load Example" |
| [`docs/architecture/print.md`](docs/architecture/print.md) | the `window.print()` flow, print CSS, `BookletPreview`/`MissionPage` as shared render path |
| [`docs/architecture/mobile-layout.md`](docs/architecture/mobile-layout.md) | `src/styles/mobile.css`, `useIsNarrow`, `useIsPhone`, `DesktopOnlyScreen`, `MobileTopBar`, `previewScale.ts`/`usePreviewScale.ts`, drawer, full-screen modals, touch limitations |
| [`docs/architecture/side-strip-ribbon.md`](docs/architecture/side-strip-ribbon.md) | `SideStrip.tsx`, `Campaign.ribbonEdition`, `RibbonColorField`, `ribbonColor.ts` |
| [`docs/architecture/booklet-page-layout.md`](docs/architecture/booklet-page-layout.md) | `.mission-page-row` page centering |
| [`docs/architecture/floating-toolbars.md`](docs/architecture/floating-toolbars.md) | `DecorationSections.tsx` (Artwork panel Artwork / Blood Stains sections), implicit add-mode arming, Escape/Delete keys |
| [`docs/architecture/sidebar-rail.md`](docs/architecture/sidebar-rail.md) | `SidebarRail.tsx`, `PanelSection.tsx`, `sidebarPanels.ts`, `usePrintBooklet.ts`, `--rail-width` resizer offset, `REPO_URL` |
| [`docs/architecture/blood-stains.md`](docs/architecture/blood-stains.md) | `BloodStainOverlay`, `StainSelectionHandles`, the `<main>` `pointer-events` gotcha |
| [`docs/architecture/artwork-items.md`](docs/architecture/artwork-items.md) | `ArtworkOverlay`, `ArtworkSelectionHandles`, `ArtworkPicker`, `Campaign.customArtworks` |
| [`docs/architecture/testing-approach.md`](docs/architecture/testing-approach.md) | writing/running tests, the disposable-Playwright-script workflow |
| [`docs/architecture/objectives-and-rules.md`](docs/architecture/objectives-and-rules.md) | `ObjectivesEditor`/`SpecialRulesEditor`/`RepeatableListEditor`, the Ordered/Unordered flag, objective drag-reordering, rule-title punctuation |
| [`docs/architecture/sectors.md`](docs/architecture/sectors.md) | `SectorOverlay`, `sectorGeometry.ts`, `SectorPanel`, `MapState.sectors`, the editor's Sectors mode, sector legend chips |
| [`docs/architecture/extra-maps.md`](docs/architecture/extra-maps.md) | `Mission.extraMaps`/`mapLabel`, `data/extraMaps.ts`, map store actions, `MapTabs` (editor tab strip), `ExtraMapPage` (extra maps as own booklet pages with their own layout/legend + `mapId`-routed layout editing) |
| [`docs/architecture/mission-generator.md`](docs/architecture/mission-generator.md) | `src/generator/*`, `scripts/missions/*`, `missionLibrary*`, `CampaignGeneratorWizard` - the random-campaign wizard, the imported mission library and its offline pipeline |
| [`docs/architecture/tile-annotations.md`](docs/architecture/tile-annotations.md) | `src/data/tileAnnotations/*`, `tools/tile-annotator/`, `scripts/tiles/*` (proposals, reviews, build), `src/generator/annotations.ts` - the AI-proposed / human-reviewed per-face zone, doorway and anchor data |
| [`docs/architecture/card-studio.md`](docs/architecture/card-studio.md) | Card Studio designers (`src/cards/*`, `src/components/cards/*`, `src/data/cards/*`, `src/store/card*`), template extraction (`scripts/cards/*`), PDF sheet layout/export |
| [`references/README.md`](references/README.md) | any source mission PDF/image, the `references/` layout (`references/missions/<source>/<id>/`, git-ignored), `scripts/references/build-references.py` |

If a task spans multiple areas (e.g. anything touching both the map editor
and the legend solver), read all the relevant docs before starting — the
docs cross-reference each other, and the interaction between subsystems is
often exactly where bugs live. The docs also cross-reference each other by
filename (e.g. "see `legend-sizing.md`") — follow those links rather than
assuming a topic is self-contained in the doc you started in.
