# Zombicide Campaign Builder

A fully client-side webapp for designing Zombicide mission booklets: build a
campaign of missions, place tiles/tokens on a map, write objectives and
special rules, decorate with blood stains and item artwork, then print the
whole booklet (use your browser's print dialog to save it as a PDF).
Everything runs in the browser — there is no backend and no database. Work
is auto-saved to the browser's IndexedDB, with JSON export/import for backup
or moving between devices.

## Layout

The booklet preview is always visible as the main view. The top of the left
sidebar shows the app version and an autosave notice; below that are
campaign-level settings (title, game edition, ribbon title, page size), the
optional cover page settings, the mission list, and the toolbar actions
(Print, Load Example, Reset Campaign, Export/Import JSON). Editing a mission
opens one of two modals over the preview, each with a black header, a
scrollable body, and every action button in a footer at the bottom:

- **Mission modal** (click a mission row, or "Add Mission") — name,
  difficulty/survivors/duration, legend position, description, then
  objectives and special rules side by side in two columns.
- **Map modal** (🗺 button on a mission row, or click a mission's map
  directly in the preview) — the Fabric.js tile/token editor for that
  mission's map. Drag tiles/tokens from the picker onto the canvas to
  place them; a selected tile or token shows a small rotate icon in one
  corner (inside the art for tiles, just outside for small tokens) — drag
  *that* to rotate, drag anywhere else on the piece to move it. The
  footer holds Clear, Auto (reset layout) and Autosize Legend buttons,
  a Legend on/off toggle, a Tile Diagram on/off toggle, and (only when
  the legend is positioned above the map) a "Fit in column gap" toggle.

Blood stains and item artwork live directly on the page, not in a form: two
floating panels — Artwork and Stains — sit to the left of whichever mission
page is currently scrolled into view, and can be dragged anywhere in the
work panel by their header. Click a glyph/image in either panel, then click
the page to drop one where you clicked (centered exactly on the click
point); clicking the same swatch again cancels without placing anything.
Click an existing stain or artwork to select it — its swatch highlights in
the panel, a drag-to-rotate handle and a drag-to-resize handle appear
around it, and clicking a *different* swatch while it's selected retypes it
instead of placing a new one. A selected item can be deleted with the
Delete key or the panel's **Delete** button. **Randomize** scatters a
chosen count of random stains, avoiding the mission's own text and map so
nothing gets covered. Uploaded artwork is added to a campaign-wide library
(with its own remove button) so it can be reused on any mission page.

Each mission's map also shows a legend box beside (or above/below) the map
diagram, listing the distinct token types actually placed with their count
— no manual upkeep needed. Its position is configurable per mission (Auto,
Top, Right, Bottom, Left, from either modal); Auto puts it below a map
that's wider than it is tall, and to the side otherwise. When the legend
sits above the map and one of the two text columns has unused space below
it, the legend can automatically slot into that empty space instead of its
own row, letting the map grow larger to fill the freed space — a small
handle on the map's top-left corner also lets you drag the map itself
toward whichever side you want the legend to dock against. Both of these
can be turned off from the map modal footer if you'd rather have the
classic fixed layout.

Use **Load Example** (sidebar) to load a complete 3-mission sample campaign
— a good way to see a finished booklet, or a starting point to copy from.
Use **Reset Campaign** to clear everything and start over from a blank
default campaign.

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
- **Print** uses the browser's native print dialog against the same page
  layout as the on-screen preview — use "Save as PDF" in that dialog to get
  a PDF. There is no separate PDF export.
- **Load Example** replaces the currently loaded campaign (with a
  confirmation prompt) with a freshly-generated 3-mission sample.
- **Reset Campaign** replaces the currently loaded campaign (with a
  confirmation prompt) with a blank default campaign.

## Project structure

- `src/data/` — campaign/mission data model, asset manifests, factories,
  shared map-grid geometry constants, `tileMetadata.ts` (which tile edges
  connect to a street, used to build/verify connected maps), and
  `exampleCampaign.ts` (the sample campaign behind "Load Example")
- `src/store/` — Zustand store, IndexedDB persistence, JSON import/export
- `src/components/map/` — the Fabric.js-based tile/token map editor
  (`MapEditor`, `useFabricCanvas`, `TilePicker`, `tileDiagram.ts`)
- `src/components/mission/` — `MissionEditModal`/`MapEditModal` (the two
  modals), mission settings/objectives/rules forms, `LegendPositionSelect`
  (shared by both modals), `StainTypePicker` (shared visual glyph picker)
- `src/components/booklet/` — the printable page layout: `Page`,
  `MissionPage` (click-to-add and selection for stains/artwork on its own
  page), `FloatingToolbars` (the single Artwork/Stains panel pair, floating
  and draggable, targeting whichever mission is scrolled into view),
  `StainSelectionHandles`/`ArtworkSelectionHandles` (rotate/resize a
  selection), `TokenLegendBox`, `MapDiagramView`, `TileDiagramView`,
  `SideStrip`, `BloodStainOverlay`, `ArtworkOverlay`, `BookletPreview` —
  shared by the always-visible on-screen preview and browser print
- `src/pdf/` — `waitForRender.ts` (`waitForImages`), used by the Print
  button to wait for images to finish loading before printing

See `CLAUDE.md` for architecture notes, non-obvious implementation details,
and gotchas worth knowing before making further changes.
