# Zombicide Campaign Builder

A fully client-side webapp for designing Zombicide mission booklets: build a
campaign of missions, place tiles/tokens from any of six supported
Zombicide game lines (Classic, Modern, Fantasy, Western, SciFi Zombicide,
and Army of The Dead) on a map, write objectives and special rules,
decorate with blood stains and item artwork, then print the whole booklet
(use your browser's print dialog to save it as a PDF).
Everything runs in the browser — there is no backend and no database. Work
is auto-saved to the browser's IndexedDB, with JSON export/import for backup
or moving between devices.

## Layout

The booklet preview is always visible as the main view. The top of the left
sidebar shows the app logo; its foot shows the autosave notice, the app version (click for the changelog), a License & Credits
button (the tool's non-commercial/fan-made disclaimer — this project doesn't
own the Zombicide artwork it uses — plus credits for every mission source in the library) and the language selector. In between are collapsible sections (state remembered in the browser; App Settings starts collapsed, holding material grouping, sector grid, tile colours, ribbon side and optional booklet page numbers - all saved with the campaign, so loading a campaign restores them). On a phone the app shows a "use a desktop" screen instead. Sections:
campaign-level settings (title, game
edition, ribbon title, ribbon edition, page size; the ribbon side - right, left or alternating - is in the app settings), the optional cover page
settings, the mission list, and the toolbar actions (Print, Load Example,
Reset Campaign, Export/Import JSON). Editing a mission opens one of two
modals over the preview, each with a black header, a scrollable body, and
every action button in a footer at the bottom:

- **Mission modal** (click a mission row, or "Add Mission") — name,
  difficulty/survivors/duration, description, then objectives and special
  rules side by side in two columns.
- **Tile colours** (App Settings section) — Faded (the printed-mission-map look, default) or Vivid (restored contrast and colour). Applies to the editor, booklet, print and thumbnails; Squid Game / Army of the Dead tiles, which ship in full colour, are faded to match in Faded mode.
- **Additional maps** — a mission can have more than one map (separate boards played at the same time, like the official "A New Dawn - Part IV"). Tabs above the map editor add (+), rename (double-click), reorder (drag) and delete maps; each extra map prints on its own page with its own legend. For a building with several storeys, draw two zones with one tile of gap on a single map.
- **Big maps get their own page** — when a mission's map would print too small beside the text, it moves to a second page (title + the map as large as fits, with its legend). A "Map page" selector in the map modal's footer overrides it (Auto / Own page / Same page).
- **Map modal** (🗺 button on a mission row, or click a mission's map
  directly in the preview) — the Fabric.js tile/token editor for that
  mission's map. A game-selector row at the top picks which of the six
  supported game lines' tiles/tokens the picker below shows. Drag tiles/
  tokens from the picker onto the canvas to place them; a selected tile or
  token shows a small rotate icon in one corner (inside the art for tiles,
  just outside for small tokens) — drag *that* to rotate, drag anywhere
  else on the piece to move it. The footer holds Clear, Auto (reset
  layout) and Autosize Legend buttons, a Legend on/off toggle, and a Tile
  Diagram on/off toggle.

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

Each mission's map also shows a legend box listing the distinct token
types actually placed with their count — no manual upkeep needed. Hovering
the map in the booklet preview reveals drag handles. The legend's move
handle snaps it to whichever side of the map you drag it to (a dashed
outline follows the cursor and it lands where you drop it); drag it well
away from the map to unsnap it and place it anywhere on the page, and back
next to an edge to snap it on again (left alone, it defaults to below a map
that's wider than it is tall, and to the side otherwise). The legend can be
resized freely from any of its four corners, even past the map's own edge,
and its icons rearrange and scale to fill the box with minimal gaps. The
map can be resized from any of its four corners and dragged anywhere on
the page. Extra maps (Map 2, Map 3...) get the same controls on their own
pages. All of this manual positioning/sizing can be undone per map with the
map modal's Auto (reset layout) button, which acts on the selected map tab,
if you'd rather have the automatic layout.

Use **Load Example** (sidebar) to load a complete 3-mission sample campaign
— a good way to see a finished booklet, or a starting point to copy from.
Use **Reset Campaign** to clear everything and start over from a blank
default campaign.

## Random campaign generator

The sidebar's **Campaign Generator** button opens a five-step wizard that
builds a whole campaign for you: pick the expansions you own, the number of
survivors, the campaign length (a number of missions or total play time), the
difficulty curve and the mission style (owned expansions include Squid Game: its tiles and tokens are in the map editor and WM50 is in the library, but the random map generator does not use them). Missions can come from a bundled
library of 82 published and fan-made missions (original text, tiles and
rotations; plus 8 missions adapted from Udo's 3D World Zombicide Mission Generator Hall of Fame, rewritten with a credit and a link to the original sheet; plus 152 Classic Zombicide (1st edition) fan missions with rebuilt maps and printed tokens, used only when you tick the Classic boxes you own; story arcs such as *A New Dawn* stay together in order), from
randomly generated maps with composed objectives, special rules and tokens
(spawns, start zone, exit, crates, doors, cars), or from a mix of both. The
preview lets you reroll single missions or re-plan from the same seed before
creating the campaign, which then replaces the current one (export first if you
want to keep it) and can be edited like any other. Tokens imported from library
missions are partial - add any missing objectives in the map editor.

The first step also offers **quick presets** (Classic run, Rescue mission, Supply run, Hold the fort, Escape, Big board siege, House rules night): one click sets the difficulty curve, map size and options and a theme that makes matching objectives and rules (rescuing trapped survivors, stashes, barricades, closing spawn zones, ...) three times as likely; everything can still be tweaked afterwards. The Map options step has an **optional house rules** switch that appends 1-3 clearly marked "Optional:" rules to each random mission.

An in-app **How it works** guide (button in the wizard header; English, Spanish and French) explains the generator for players.

The sidebar's **Mission Library** button (just under Campaign Generator) opens a browsable, searchable catalogue of every library mission the wizard offers, with map previews; **Add to campaign** appends a single mission without running the generator.

See the **[user guide](docs/random-campaign-generator.md)** for every option,
how random missions are built, and known limitations. (Maintainer docs:
`docs/architecture/mission-generator.md`.)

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
- **Load Example** replaces the currently loaded campaign (with an in-app
  confirmation dialog) with a freshly-generated 3-mission sample.
- **Reset Campaign** replaces the currently loaded campaign (with an
  in-app confirmation dialog) with a blank default campaign.

## Project structure

- `src/data/` — campaign/mission data model, asset manifests, factories,
  shared map-grid geometry constants, `tileMetadata.ts` (which tile edges
  connect to a street, used to build/verify connected maps),
  `editionThemes.ts` (the booklet's per-campaign visual theme system —
  fonts/colors/background art per Game Edition), `gameColors.ts` (fixed
  accent color per Zombicide game line), and `exampleCampaign.ts` (the
  sample campaign behind "Load Example")
- `src/store/` — Zustand store, IndexedDB persistence, JSON import/export,
  plus a couple of small standalone stores for app-wide UI state that
  isn't tied to any one campaign: `dialogStore.ts` (in-app confirm/alert
  dialogs, replacing `window.confirm`/`alert`) and `appSettingsStore.ts`
  (persisted app preferences, e.g. the App Settings sidebar section's grouping mode)
- `src/components/layout/` — the app shell chrome: `AppShell`, `Toolbar`,
  `ChangelogModal`, `AppSettingsPanel`, `CollapsibleSection`, `ConfirmModal`, `LanguageSelect`
- `src/components/map/` — the Fabric.js-based tile/token map editor
  (`MapEditor`, `useFabricCanvas`, `TilePicker`, `GameSelectorRow` (the
  game-line picker above `TilePicker`), `tileDiagram.ts`)
- `src/components/mission/` — `MissionEditModal`/`MapEditModal` (the two
  modals), mission settings/objectives/rules forms, `StainTypePicker`
  (shared visual glyph picker)
- `src/components/booklet/` — the printable page layout: `Page`,
  `MissionPage` (click-to-add and selection for stains/artwork on its own
  page), `MissionLayoutEditor` (the map/legend/diagram drag-and-resize
  handles), `FloatingToolbars` (the single Artwork/Stains panel pair,
  floating and draggable, targeting whichever mission is scrolled into
  view), `StainSelectionHandles`/`ArtworkSelectionHandles` (rotate/resize a
  selection), `TokenLegendBox`, `MapDiagramView`, `TileDiagramView`,
  `SideStrip`, `BloodStainOverlay`, `ArtworkOverlay`, `BookletPreview` —
  shared by the always-visible on-screen preview and browser print
- `src/pdf/` — `waitForRender.ts` (`waitForImages`), used by the Print
  button to wait for images to finish loading before printing

See `CLAUDE.md` for architecture notes, non-obvious implementation details,
and gotchas worth knowing before making further changes.
