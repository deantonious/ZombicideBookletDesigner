<div align="center">

# 🧟 Zombicide Campaign Builder

**Design, illustrate and print your own Zombicide mission booklets, right in your browser.**

<img src="public/social-preview.jpg" alt="Zombicide Campaign Builder" width="720">

*A free, unofficial, fan-made tool. No account, no backend: your work stays in your browser.*

[![Support on Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20the%20project-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/deantonious)

</div>

Zombicide Campaign Builder lets you lay out whole campaigns of missions that look like the official booklets: a tile and token map editor, objectives and special rules, blood stains and item artwork, an auto-generated token legend and a printable page layout. There is also a random campaign generator and a library of 240+ published and fan-made missions to start from.

## Table of contents

- [Features](#-features)
- [Screenshots](#-screenshots)
- [Quick start](#-quick-start)
- [How to use it](#-how-to-use-it)
- [Inline symbols reference](#-inline-symbols-reference)
- [Mission sources and credits](#-mission-sources-and-credits)
- [Data and persistence](#-data-and-persistence)
- [Development](#-development)
- [Deploying to Apache shared hosting](#-deploying-to-classic-apache-shared-hosting)
- [Project structure](#-project-structure)
- [Contributing](#-contributing)
- [Support](#-support)
- [License and disclaimer](#-license-and-disclaimer)

## ✨ Features

### Booklet and printing
- The always-visible preview **is** the print layout. Press **Print** and choose "Save as PDF" in your browser's dialog (crisp vector text, no separate PDF export).
- Per-campaign visual theme (fonts, colours, background art) driven by the Game Edition, with a customizable **ribbon & cover colour** (expansion presets or any hex colour, with automatic separator contrast), side **ribbon** placement (always right, always left, or alternating like a printed book), and optional **page numbers**.
- Optional illustrated **cover page** with a draggable title, edition, illustration, caption, optional taped author tag and language flags.
- Page sizes: A4 and the original Zombicide booklet size.
- Long mission text flows from the left column into the right column, then onto extra pages marked "(continued)". A map that would print too small moves to its own page (Auto / Own page / Same page).
- A **required-tiles diagram** and a "Material needed" list, grouped by game (or by game and expansion), with a fixed colour per game line.
- Map, legend and diagram can be dragged and resized on the page; the Autoadjust Layout button resets to the automatic layout.

### Map editor
- **Multi-game tile catalog**: Classic, Modern, Fantasy, Western and SciFi Zombicide, Army of The Dead, plus the Squid Game expansion tiles and tokens.
- Drag tiles and tokens from the picker, rotate with a corner handle, place tiles in half-tile steps (tiles cannot overlap). The ↻ button turns the whole map 90° clockwise.
- Zoom with the mouse wheel or the corner buttons, pan by dragging empty space, and build outward in any direction: the map opens centered and has no fixed edge.
- **Tokens** such as doors, spawn zones, objectives, survivors, zombies, noise, start and exit. The legend lists the token types you actually placed, with counts.
- **Sectors**: paint named sector areas (Sector A, B, C...) with the official yellow-and-black dashed border, with their own legend chips.
- **Multiple maps per mission** (tabs to add, rename, reorder, delete), each with an optional caption and its own page, legend and required-tiles diagram (each switchable per map).
- Faded (printed look) or Vivid tile colours.
- The printed map outline follows the real shape of the placed tiles.

### Mission text
- Name, difficulty, survivors, duration and description.
- **Objectives** (Ordered or Unordered, drag to reorder) and **special rules**.
- Optional numbered **Objective Cards** (a handwritten story line plus an effect, printed with the matching Objective Card token) and **Notes** ("Note #1 - ..."), both drag-to-reorder.
- Optional rulebook-style **Info boxes** (1 or 2 columns wide) with custom title, colour, vector icon, formatting, inline symbols and an optional image.
- **Mission layout**: drag Objectives, Special Rules, Objective Cards, Notes and the map onto small page thumbnails (mission page, map page, extra page, two columns each) or pick a preset; the booklet follows it, and text that does not fit continues in the next column.
- **Inline symbols**: dice faces and game icons typed as `[d3]` or `[noise]` and shown as small pictures. A symbol bar pops up while you type ([reference](#-inline-symbols-reference)).

### Decoration
- **Blood stains**: click to place, drag to rotate and resize, or **Randomize** a scatter that avoids your text and map.
- **Item artwork**: 80+ built-in item illustrations plus your own uploads in a campaign-wide library.
- **Artwork** and **Blood Stains** sections in the sidebar: pick an item or stain, then click any page of a mission (including extra map pages) to place it. Randomize applies to the first page of the mission you are looking at.

### Campaigns
- **Campaign Library**: browse all saved campaigns right inside the sidebar panel (search, sort, switch instantly, rename inline, duplicate, export individually or back up all of them in a single JSON file, and delete with confirmation). Every card shows its cover thumbnail (or edition emblem fallback), author, edition, mission count, last-edited time, and a **Preview** button that opens the full campaign (cover, missions, and zoomable map thumbnails) in a modal.
- Any number of missions; drag to reorder in the sidebar.
- Settings (grouping, sector grid, tile colours, ribbon side, ribbon colour, page numbers) are **saved with the campaign**.
- **Autosave** to the browser plus **JSON export / import** (single campaigns, multiple files at once, or full library backups).
- **New Campaign** and **Load Example** create new entries in the library without overwriting your current campaign.

### Mission Library and Campaign Generator
- **Mission Library**: browse and search 240+ missions with map previews and add any of them to your campaign.
- **Campaign Generator**: a five-step wizard that builds a whole campaign from the expansions you own, survivors, length, difficulty curve and style (library missions, random maps, or a mix), with presets, house rules, seeds and per-mission rerolls. See the [generator user guide](docs/random-campaign-generator.md).

### Card Studio
- Five Zombicide 2nd Edition card designers: **Survivor ID** (toggleable Kid badge, 1–6 lives, Skills/Plain/Bio backs), **Equipment** (23 official grey/red/blue front templates, feature-constrained editor, weapon stats, Military back), **Zombie Spawn** (Standard, Rush, Extra Activation, Abomination, Special Zombie, automatic row styles A/B), **Objective** (board tile art from any game/expansion with vivid/faded toggle and independent front/back crop, hazard-stripe window, auto-expanding story & effect boxes, toggleable corner `#`/tile-ID badges, and auto-resizing back code/name labels), and **Note** (auto-expanding story & effect boxes, rich text with inline symbols, custom background, interactive blood stains, Note back with custom display font).
- **Global Card Library** stored in IndexedDB (separate from campaigns) with search, type filter, print quantities, duplicate, single/bulk delete, unused-image cleanup, and JSON import/export with inlined images.
- Export individual faces as 300/600 DPI **PNG** (with or without 3 mm bleed) or build multi-card print-ready **PDFs** (A4, Letter, A3, Legal, Custom; bleed, gap, hairline crop marks, duplex long/short-edge flip with X/Y alignment offset, side-by-side fold, and an optional 50 mm calibration sheet).
- Open any mission Objective Card or Note directly into the matching card designer via **Design card** (Objective cards pre-fill the mission's first map tile).

### Everything else
- **Icon rail sidebar**: switch between Campaign Library (saved campaigns, New Campaign / Load Example / Import / Export All, and a Preview modal for each campaign), Campaign (settings and cover page), Missions (prominent Add Mission and Mission Library icon tiles above the mission list), Artwork (Blood Stains on top, Artwork filling the rest of the panel height), and Card Studio (card library panel; individual builders and print dialog open as modals) from the left rail, collapse the panel to give the booklet more room, and launch the Campaign Generator, Print, and GitHub repo straight from the rail. Panel choice and collapse state persist in the browser.
- Available in **English, Spanish and French**.
- Resizable sidebar: drag its right edge (double-click to reset); the width is remembered.
- Works on smartphones and tablets (sidebar drawer, scaled page preview, full-screen modals); the map editor's drag-and-drop tile picker still requires a mouse or trackpad.
- In-app changelog (click the version number in the sidebar) and a License & Credits dialog.

## 📸 Screenshots

| | |
|---|---|
| ![App overview](docs/screenshots/01-app-overview.png) | ![A finished mission page](docs/screenshots/03-mission-page-closeup.png) |
| The app: sidebar and cover page | A finished mission page |
| ![Map editor](docs/screenshots/04-map-editor.png) | ![Mission editor](docs/screenshots/05-mission-modal.png) |
| The tile and token map editor | Mission editor & Mission layout arranger |
| ![Objective Cards, Notes and Info box](docs/screenshots/18-cards-notes-infobox.png) | ![Artwork and Blood Stains](docs/screenshots/02-mission-page.png) |
| Objective Cards, Notes & Info box | Artwork and Blood Stains sidebar |
| ![Mission Library](docs/screenshots/19-mission-library.png) | ![Generator](docs/screenshots/10-generator-step1.png) |
| Mission Library (240+ missions) | Campaign Generator, step 1 |
| ![Generator preview](docs/screenshots/13-generator-preview.png) | ![Generated mission](docs/screenshots/14-generated-mission.png) |
| Generator preview | A generated mission |
| ![Extra map page](docs/screenshots/17-extra-map-page.png) | ![License and credits](docs/screenshots/16-license-credits.png) |
| An extra map on its own booklet page | License & Credits dialog |

## 🚀 Quick start

Run it locally with Node.js 20.19 or newer:

```bash
git clone https://github.com/deantonious/ZombicideBookletDesigner.git
cd ZombicideBookletDesigner
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). To host your own copy, see [Deploying](#-deploying-to-classic-apache-shared-hosting).

## 🧭 How to use it

1. **Start a campaign.** Click **Load Example** to see a finished booklet, or set the title, game edition and page size in the sidebar. Optionally enable the cover page.
2. **Add a mission.** Click the **Add Mission** icon tile in the Missions panel, then fill in the name, difficulty, survivors and duration. Alternatively use the **Mission Library** icon tile to add an existing mission, or the **Campaign Generator** to create a whole new campaign in your library.
3. **Build the map.** Click the mission's map in the preview (or its map button) to open the map editor. Pick a game line, drag tiles onto the canvas, then add tokens and sectors. Use the tabs for extra maps.
4. **Write the text.** Add objectives and special rules (and optionally objective cards and notes). Type symbols such as `[d6]` or `[spawn]`, or use the symbol bar.
5. **Decorate.** Use the Artwork and Blood Stains sections in the sidebar, then drag the map, legend and diagram into place on the page.
6. **Print.** Click **Print** and pick "Save as PDF" in your browser's print dialog. Use **Export** to back up your campaign as a JSON file.

## 🎲 Inline symbols reference

Type these tokens in descriptions, objectives and special rules (lowercase, in square brackets). Unknown brackets stay as plain text.

| Token | Shows |
|---|---|
| `[d1]` to `[d6]` | Die face 1 to 6 |
| `[noise]` | Noise token |
| `[door]` | Door |
| `[objective]` | Objective (white) |
| `[objective-red]`, `[objective-blue]`, `[objective-green]` | Coloured objectives |
| `[spawn]` | Spawn zone |
| `[exit]` | Exit |

## 📚 Mission sources and credits

Every mission in the Mission Library and the Campaign Generator was designed by someone else. Thank you to all of them. The same list is in the app under **License & Credits**.

| Source | Missions | Notes |
|---|---|---|
| Official weekly missions | 50 | Published by CMON / Guillotine Games (Zombicide 2nd edition). Missions without a named designer are credited to the publisher. |
| KristovM fan missions | 19 | Fan missions by KristovM, shared with the community. |
| KristovM Gaming Nights | 9 | Gaming-night mission arcs by KristovM. |
| Doug Dinneen DD missions | 4 | Fan missions by Doug Dinneen (@dumbdiety). |
| [Udo's Hall of Fame (adapted)](https://udos3dworld.com/ZombicideMissionGenerator/HallOfFame/) | 8 | Maps and ideas from Udo's 3D World Zombicide Mission Generator Hall of Fame; the text was rewritten for this tool. |
| Classic fan missions (1st edition) | 152 | Collected on [Board Game Compendium](https://boardgamecompendium.com/). Rights belong to their designers (and to Guillotine Games / Edge Entertainment for their published missions). |

<details>
<summary>Official weekly mission designers</summary>

Henrique Garrigós, Keli L. Cruz, Ken Kelvin Oliveira, Rodrigo Sonnesso, Toi Von Glehn, and the publisher.

</details>

<details>
<summary>Classic fan mission designers (67)</summary>

Aaron Lococo, Adam Decker, Alvaro Royo Andreu, Andrea Marcone, Arnd Felten, Artur Rymanowski, Billy Hayes, Bryan Sharkey, Caroline and Gareth Brough, Céline Egel, Céline Mathieu, Charlène Chacha, Charlène Daubelcour, Christophe Müller de Schongor, Claudiu Gîlmeanu, Clay Marcum, Daniel Winterhalter, Dorian Daubet-Lajus, Duncan Callander, Erik Yaple, Fábio M. Roncaratti, Geoffrey Fosseux, Hervé Fortin, Ian Summerfield, James Cachia-Garrett, Jason Mac Dougall, Jason Wilkins, Jean-Philippe Guillemain & Jean Le, Jeffrey Alley, Jerry Biolchini, John Holt, Julien Le Jeune, Justin Graves, Kevin Fisher, Lachlan Abrahams, Lucas McDaniel, Marc Declais, Marc Raps, Marcelo 'Groo', Marcus Polhmann, Mark Broadbridge, MarsEye, Mathieu Hanquer, Matt Hibbard, Matt Turnbull, Michael Baxter, Nicolas Raoult, Paul Cooper, Paul Murray, Rafael Roca, Regis Lutter, Ron Price, Samuel Udd, Scott Hill, Scott LeBlanc, Sean McDonald, Sergio Bac, Simone Burgio, Stanislas Gayot, Stéphane Blanc-Santelli, Stephen D. Forchielli, Sven Christian Plangger, Tim Thorson, Tim White, Toma LaLiada, Troy Mackaway, Xavier Hernandez.

</details>

## 💾 Data and persistence

- Campaigns **auto-save to the browser's IndexedDB** in a multi-campaign library (`zc-campaign:<id>` + `zc-campaign-index` + `zc-active-campaign`). This is per site and per browser, so it is tied to the domain or subdirectory you deployed to, and clearing site data removes it.
- **Export / Import** backs up one campaign or the whole library (`Export All`) to JSON, or moves campaigns to another browser or device. Importing accepts multiple files at once and preserves existing campaigns.
- **Print** uses the browser's native print dialog on the same layout as the preview. There is no separate PDF export.
- **New Campaign**, **Load Example**, **Import**, and the **Campaign Generator** all add new entries to the Campaign Library instead of overwriting your current campaign. Delete campaigns from inside the **Campaign Library** modal (with confirmation).
- Nothing is uploaded anywhere; there is no backend or database.

## 🛠 Development

Stack: React 19, TypeScript, Vite, Zustand + immer, Fabric.js v7, idb-keyval, nanoid, vitest.

```bash
npm install
npm run dev       # start the dev server
npm run test      # unit tests (vitest)
npm run lint      # lint (oxlint)
npm run build     # type-check + production build into dist/
npm run verify    # type-check + lint + tests in one go
npm run preview   # serve the production build locally
```

Data pipelines (rarely needed, see the architecture docs):

```bash
npm run import-tiles       # multi-game tile catalog import
npm run missions:build     # rebuild the mission library
npm run missions:credits   # regenerate the mission designer credits
npm run tiles:seed         # seed tile annotation proposals
npm run tiles:build        # build reviewed tile annotations
npm run annotator          # tile annotator tool
python scripts/cards/extract-card-templates.py   # dev-only: requires pymupdf, pillow, numpy, psd-tools
python scripts/cards/extract-skills.py           # dev-only: dumps 2E skill text from rulebooks
python scripts/cards/build-note-font.py          # dev-only: builds ZombicideNote.ttf from Interstate
python scripts/cards/extract-blood-stains.py     # dev-only: extracts blood stain SVG paths
```

## 🌐 Deploying to classic Apache shared hosting

This app is 100% static files: no PHP, no Node runtime, no database needed on the server.

1. `npm run build` produces a `dist/` folder with `index.html`, a handful of hashed JS/CSS bundles, and the `images/` and `fonts/` assets.
2. Upload the **contents** of `dist/` (not the folder itself) to the root of your site or any subdirectory (for example `public_html/campaigns/`), using FTP/SFTP or your host's file manager.
3. That's it. No `.htaccess` is required: there is no client-side routing, so no rewrite rule is needed.

The build uses a relative base path (`base: './'` in `vite.config.ts`), so the same `dist/` works at a domain root or several directories deep without rebuilding.

## 🗂 Project structure

- `src/data/` - data model, asset manifests, tile metadata, edition themes, example campaign
- `src/store/` - Zustand store, IndexedDB persistence, JSON import/export, dialog and app-settings stores
- `src/components/layout/` - app shell: sidebar, toolbar, changelog, license, settings
- `src/components/map/` - Fabric.js tile and token map editor
- `src/components/mission/` - mission and map edit modals, forms, pickers
- `src/components/booklet/` - printable page layout shared by the preview and print
- `src/cards/` - Card Studio SVG renderers, text fitter, rasterizer, and PDF sheet builder
- `src/components/cards/` - Card Library, Card Designer, per-type forms, and Print PDF dialog
- `src/generator/` - random campaign generator
- `src/locales/` - English, Spanish and French strings
- `scripts/`, `tools/` - offline pipelines for tiles, the mission library and tile annotation
- `docs/` - generator user guide, screenshots and per-subsystem architecture notes
- `public/` - images, fonts and other static assets

## 🤝 Contributing

Architecture notes, gotchas and design history live in [`AGENTS.md`](AGENTS.md) (an index) and one file per subsystem under [`docs/architecture/`](docs/architecture/). Read the relevant doc before touching a subsystem.

## ☕ Support

This tool is free and always will be. If it helped you build a great campaign, you can support its development on Ko-fi. Thank you!

[![Support on Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20the%20project-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/deantonious)

## ⚖️ License and disclaimer

This tool is free, non-commercial, and made by fans for Zombicide players. It exists purely to help players design, print and share their own custom Zombicide campaigns; nothing here is sold.

All Zombicide artwork, tiles, tokens, illustrations and trademarks belong to their original rights holders (CMON / Guillotine Games and the respective illustrators). The author does not own or claim rights to that material; it is used only to let existing Zombicide owners lay out and print materials for their own personal, non-commercial use.

This project is unofficial and fan-made. It is not affiliated with, endorsed by, or sponsored by CMON, Guillotine Games, or any Zombicide rights holder. If a rights holder would like any material removed, please reach out and it will be taken down promptly.

This repository does not currently include a `LICENSE` file, so no open-source license is granted for the code. Mission texts remain the property of their designers (see credits above).
