# Zombicide Campaign Builder

A fully client-side webapp for designing Zombicide mission booklets: build a
campaign of missions, place tiles/tokens on a map, write objectives and
special rules, decorate with blood stains, then print or export the whole
booklet as a PDF. Everything runs in the browser — there is no backend and
no database. Work is auto-saved to the browser's IndexedDB, with JSON
export/import for backup or moving between devices.

## Layout

The booklet preview is always visible as the main view. The left sidebar
holds campaign-level settings, the mission list, and every toolbar action
(Export/Import JSON, Print, Export PDF, Load Example Campaign). Editing a
mission opens one of two modals over the preview, each with a black header,
a scrollable body, and every action button in a footer at the bottom:

- **Mission modal** (click a mission row, or "Add Mission") — name,
  difficulty/survivors/duration, legend position, description, then
  objectives and special rules side by side in two columns.
- **Map modal** (🗺 button on a mission row, or click a mission's map
  directly in the preview) — the Fabric.js tile/token editor for that
  mission's map, with the same legend-position control, Clear, and Delete
  Selected in the footer.

Blood stains live directly on the page, not in a form: toggle **Add Stain
Mode** in the small toolbar beside each mission's page, pick a glyph from
the visual picker, and click the page to drop one where you clicked
(centered exactly on the click point). Click an existing stain to select
it — a drag-to-rotate handle and a drag-to-resize handle appear around it,
and it can be deleted with the Delete key or the toolbar's "Delete
Selected" button. **Regenerate** scatters a chosen count of stains at
random positions/rotations/sizes/types, avoiding the mission's own text and
map so nothing gets covered.

Each mission's map also shows a legend box beside (or above/below) the map
diagram, listing the distinct token types actually placed with their count
— no manual upkeep needed. Its position is configurable per mission (Auto,
Top, Right, Bottom, Left, from either modal); Auto puts it below a map
that's wider than it is tall, and to the side otherwise.

Use **Load Example Campaign** (sidebar) to load a complete 3-mission sample
campaign — a good way to see a finished booklet, or a starting point to
copy from.

## Development

```bash
npm install
npm run dev       # start the dev server
npm run test      # run the unit test suite (vitest)
npm run lint      # lint
npm run build     # type-check + production build into dist/
```

## Deploying to classic Apache shared hosting

This app is 100% static files — no PHP, no Node runtime, no database needed
on the server. Deployment is just:

1. `npm run build` — produces a `dist/` folder containing `index.html`, a
   handful of hashed JS/CSS bundles, and the `images/`/`fonts/` assets.
2. Upload the **contents** of `dist/` (not the folder itself) to wherever
   you want the app to live on your host — the root of the site, or any
   subdirectory (e.g. `public_html/campaigns/`). Plain FTP/SFTP or your
   host's file manager both work fine.
3. That's it. No `.htaccess` is required — the app doesn't use client-side
   routing, so there's no server-side rewrite rule to configure.

The build is configured with a relative base path (`base: './'` in
`vite.config.ts`), so it works correctly whether it ends up at your domain
root or several directories deep — the same `dist/` output can be dropped
anywhere without rebuilding.

## Data & persistence

- Campaigns auto-save to the browser's IndexedDB as you work (per-origin,
  so it's tied to whatever domain/subdirectory you deployed to — clearing
  site data/cookies for that site will remove it).
- Use **Export JSON** / **Import JSON** in the toolbar to back up a campaign
  to a file or move it to another browser/device.
- **Export PDF** rasterizes the booklet pages (via html2canvas + jsPDF) into
  a downloadable PDF at print resolution. **Print** uses the browser's
  native print dialog instead, using the same page layout.
- **Load Example Campaign** replaces the currently loaded campaign (with a
  confirmation prompt) with a freshly-generated 3-mission sample.

## Project structure

- `src/data/` — campaign/mission data model, asset manifests, factories,
  shared map-grid geometry constants, `tileMetadata.ts` (which tile edges
  connect to a street, used to build/verify connected maps), and
  `exampleCampaign.ts` (the sample campaign behind "Load Example Campaign")
- `src/store/` — Zustand store, IndexedDB persistence, JSON import/export
- `src/components/map/` — the Fabric.js-based tile/token map editor
  (`MapEditor`, `useFabricCanvas`, `TilePicker`, `tileDiagram.ts`)
- `src/components/mission/` — `MissionEditModal`/`MapEditModal` (the two
  modals), mission settings/objectives/rules forms, `LegendPositionSelect`
  (shared by both modals), `StainTypePicker` (shared visual glyph picker)
- `src/components/booklet/` — the printable page layout: `Page`,
  `MissionPage` (also owns the on-page stain toolbar, click-to-add, and
  stain selection), `StainSelectionHandles` (rotate/resize a selected
  stain), `TokenLegendBox`, `MapDiagramView`, `TileDiagramView`,
  `SideStrip`, `BloodStainOverlay`, `BookletPreview` — shared by the
  always-visible on-screen preview, browser print, and PDF export
- `src/pdf/` — PDF export (lazy-loaded on demand, not part of the main
  bundle)

See `CLAUDE.md` for architecture notes, non-obvious implementation details,
and gotchas worth knowing before making further changes.
