export interface ChangelogEntry {
  version: string;
  date: string;
  changes: string[];
}

// Hand-maintained release history, newest first - shown in the changelog
// modal (see ChangelogModal.tsx) opened by clicking the version number in
// the sidebar. Bump APP_VERSION (version.ts) and package.json's "version"
// together with adding a new entry here.
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.30.0',
    date: '2026-12-22',
    changes: [
      'Card Studio Survivor card backs now carry the large, pale biohazard watermark from the page background: behind the text on **skills** and **bio** backs, and centred over the name wall on **plain** backs. Custom-image backs are unchanged.',
      'Card Studio Note card backs use a newly drawn worn-stamp lettering for "NOTE #N" that is closer to the official card, with sizes and spacing adjusted to match.',
    ],
  },
  {
    version: '1.29.0',
    date: '2026-12-22',
    changes: [
      'The Mission Library now holds 104 missions: the 50 official weekly missions, the 4 missions by Doug Dinneen and 50 new **original missions** written for this app, on maps from its generator and inspired by community missions.',
      'Removed the KristovM, Udo Hall of Fame (adapted) and Classic fan mission sources. Campaigns you already created keep their missions.',
      'Random maps are unchanged, and Classic tiles, tokens and boxes remain available in the map editor and Card Studio.',
      'Updated the License & Credits dialog.',
    ],
  },
  {
    version: '1.28.0',
    date: '2026-12-21',
    changes: [
      'Split the Note and Objective card designers into two separate Card Studio types: **Note** (`note`, unchanged look and behaviour) and a new **Objective** (`objective`) card framed by a straight yellow-and-black hazard border with overlapping black stripe tips, built-in board tile artwork (any game/expansion, vivid or faded, independent uncropped pan/zoom/rotate for front and back up to 5× zoom), auto-expanding story & effect boxes, toggleable corner `#` / tile-ID badges, and auto-resizing back code/name labels.',
      'Bumped Card Studio schema to v2 with automatic migration of existing v1 Objective cards to Note cards on IndexedDB load and JSON import (note: v2 exports opened in older app versions will skip `note` cards).',
      'Mission Objective Cards "Design card" now opens the Objective designer pre-filled with the mission\'s first map tile, and mission Notes gained a "Design card" button opening the Note designer.',
      'Compacted image transform controls across all card editors into two tight rows (`X`/`Y`/`Rotate` and inline `Scale` + `Flip X`/`Reset`).',
    ],
  },
  {
    version: '1.27.0',
    date: '2026-12-21',
    changes: [
      'Added an "Author on 1st mission" toggle in Campaign Settings to print "Design and Development: <author>" directly under the difficulty line of the first mission (localized in English, Spanish, and French).',
      'Updated the Campaign Author input placeholder to reflect that the author name can appear on both the cover and the first mission.',
    ],
  },
  {
    version: '1.26.0',
    date: '2026-12-21',
    changes: [
      'New Campaign Library sidebar panel: save, search, sort, switch between, rename inline, duplicate, export, and delete multiple campaigns directly in the browser (first panel icon on the left rail). Each card includes a Preview button that loads the full campaign (cover, mission list, and zoomable map thumbnails) in a modal.',
      'Non-destructive campaign actions: New Campaign (replacing Reset), Load Example, Import JSON (now accepts multiple files and full library backup envelopes), and the Campaign Generator ("Create as new campaign") all add new library entries instead of overwriting the current campaign. Existing single-campaign saves migrate automatically (keeping the legacy key as a read-only backup).',
      'Added cover thumbnails (240 px JPEG cached by sampled hash), browser storage usage readout, per-session quota-full alert, and guaranteed autosave flushing before every campaign switch or delete.',
      'The Campaign Settings header now shows the active campaign title as a subtitle, the redundant Campaign file buttons were removed from Campaign Settings (they live in Campaign Library), the cover illustration preview is taller, the Artwork rail icon is now an image icon, and the Missions panel features prominent Add Mission and Mission Library icon tiles inside the panel body.',
    ],
  },
  {
    version: '1.25.0',
    date: '2026-12-21',
    changes: [
      'New vertical icon rail sidebar: switch between Campaign (settings, cover page, and Load Example/Reset/Export/Import), Missions (with the Mission Library button), Artwork (Blood Stains on top, Artwork filling the rest of the panel height), and Card Studio (Card Library embedded right in the panel; each card designer and print dialog stays a modal), with one-click action icons for Campaign Generator, Print, and the GitHub repository.',
      'Clicking the active panel icon on desktop collapses the panel so only the rail stays visible; the selected panel and collapsed state persist across reloads, and switching away from Artwork disarms add-mode safely.',
      'Sidebar sections now stay always open under static headers (no collapse toggles or chevrons), and the sidebar resizer tracks cleanly alongside the rail. On phones, the rail sits inside the slide-in drawer.',
      'New zombie skull app icon, sidebar logo emblem, and matching favicons/touch icon.',
    ],
  },
  {
    version: '1.24.1',
    date: '2026-12-21',
    changes: [
      'Fixed Card Studio PDF fold-mode cut marks so crop marks and cut lines wrap the outer pair instead of cutting on the center fold seam.',
      'Fixed duplex back mirroring on landscape pages and kept auto-oriented mixed-size duplex jobs on a single shared orientation.',
      'Pre-warmed IndexedDB images before offscreen PNG/PDF rasterization, normalized persisted card libraries on load, validated print settings in localStorage, and delayed object URL revocation for reliable downloads in Firefox/Safari.',
      'Added individual uploaded-image deletion (with in-use confirmation), a "Clean up unused images" action, and bulk "Delete selected" in the Card Library.',
      'Fixed wheel zoom on card previews to prevent page scrolling, ensured Done always saves a newly created card, guarded Delete/Backspace when dialogs are open or editing text, and finished localizing Card Studio controls.',
      'Removed unused Objective card fields (tape title sizes and unused Objective back), dead template PNGs, and unused embedded fonts; added the Oswald OFL license file and credit; clamped imported print quantities and weapon stats.',
    ],
  },
  {
    version: '1.24.0',
    date: '2026-12-20',
    changes: [
      'New Card Studio: design 1:1 Zombicide 2nd Edition Survivor ID (toggleable Kid badge, 1–6 lives, Skills/Plain/Bio backs), Equipment (23 official Grey, Red and Blue templates with feature-constrained editor and Military back), Zombie Spawn (Standard, Rush, Extra Activation, Abomination, Special Zombie, automatic row styles A and B), and Objective/Note cards (auto-expanding rich text boxes, custom background, interactive blood stains, Note back with custom display font).',
      'New global Card Library stored in IndexedDB (separate from campaigns) with live thumbnail previews, search, type filter, per-card print quantities, duplicate, delete, and single-card or full-library JSON import/export (images inlined and deduplicated).',
      'Export any card face as 300/600 DPI PNG (trim or with 3 mm bleed) or generate multi-card print-ready PDFs with selectable paper size (A4, Letter, A3, Legal, Custom), orientation, bleed, gap, hairline corner crop marks or full cut lines, duplex long/short-edge flip with X/Y offset nudge, side-by-side fold pairing, and an optional 50 mm calibration sheet.',
      'Added a "Design card" button on each mission Objective Card row in Edit Mission to open the Objective designer pre-filled with its number, story and effect.',
      'Added Card Studio template credits to License & Credits (CMON / Guillotine Games, SubBlast, and BogeyBeep).',
    ],
  },
  {
    version: '1.23.0',
    date: '2026-12-20',
    changes: [
      'Campaign Settings now includes a compact, full-width Ribbon & cover colour row with expansion presets, a custom eyedropper colour picker, a validated hex input, and a reset button. It recolours the vector side ribbon, cover hazard stripe, and cover author "BY" label, and automatically turns the ribbon blood-stain separator white on low-contrast colours.',
      'Phones now show the full-screen "Best on a desktop browser" recommendation notice again before entering the responsive mobile layout (dismissing it is remembered for the current tab).',
      'Fixed a transparent gap below the slide-in sidebar drawer on phones.',
    ],
  },
  {
    version: '1.22.0',
    date: '2026-12-19',
    changes: [
      'The app now works on smartphones and narrow screens instead of showing a desktop-only message: a compact top bar with a Print button opens the sidebar as a slide-in drawer, with larger touch targets and 16px form inputs.',
      'Booklet pages automatically scale down to fit narrow screens and narrow desktop windows without changing pagination, legend sizing, drag positions, or printed output.',
      'All editors and dialogs expand full-screen with stacked layouts on phones (confirmation dialogs stay centered cards). The map editor tile picker still requires a mouse or trackpad to drag.',
    ],
  },
  {
    version: '1.21.0',
    date: '2026-12-19',
    changes: [
      'Missions can now include rulebook-style Info boxes (1 or 2 columns wide) with a custom title, colour, icon, bold/italic/bullet formatting, inline symbols, and an optional image (left, right, or below), placed via the Mission layout panel.',
      'Covers can now show a taped black author tag and language flags (UK+US for English, Spain for Spanish, France for French), each with its own toggle in the Cover Page section.',
      'The side ribbon hides empty title or edition halves and the blood-stain separator between them, and Ribbon Edition has a reset button (↺) to go back to the game edition label.',
      'Game and expansion family names are now translated into Spanish and French (official English product titles are kept), and the tile importer preserves existing non-English translations.',
      'Campaign Settings and Cover Page toggles are reorganized into cleaner grouped rows with unclipped labels.',
      'The example campaign’s fourth mission (Paper Trail) now includes a 1-column info box ("THE DOSSIER") above the Notes block.',
    ],
  },
  {
    version: '1.20.0',
    date: '2026-12-19',
    changes: [
      'Missions can have numbered Objective Cards (a handwritten story line and an effect, printed with the matching Objective Card token) and Notes, printed as "Note #1".',
      'New Mission layout panel in Edit Mission: drag Objectives, Special Rules, Objective Cards, Notes and the map onto small page thumbnails, or pick a preset. Sections can go on an extra page after the map, each in its own column, and the map can sit under the text, beside it, on its own page or on the extra page. It replaces the old rules placement switch.',
      'Text that does not fit in its column now continues in the next column, then on the next page.',
      'The Edit Mission window is tidier: Mission layout, Objectives, Special Rules, Objective Cards and Notes are rows you can show or hide, with an item count.',
      'Page content starts closer to the top edge of the page, leaving more room for the map.',
      'Credits fixed: the DD missions are by Doug Dinneen (@dumbdiety), a truncated classic designer name is complete, and Switch City is credited as an adaptation of the Edge / Guillotine Games campaign.',
      'The example campaign has a new fourth mission, Paper Trail, showing objective cards and notes on their own page.',
    ],
  },
  {
    version: '1.19.0',
    date: '2026-11-05',
    changes: [
      'Special rules have a new per-mission toggle: Next column, or After objectives, which puts the rules under the objectives and the map beside the text.',
      'The map name now sits on the opposite side of the map from an attached legend: below the map when the legend is on top, above it otherwise.',
      'The map editor has a new button that rotates the whole map 90 degrees clockwise, including its tiles, tokens and sectors.',
      'The Legend and Tile diagram labels in the map editor now come before their switches.',
      'Stains and artwork showing through the empty parts of a map can be selected and dragged again. Clicking an empty part of a map no longer opens the map editor.',
      'The example campaign has been updated with new layouts and a larger Radio Tower map.',
    ],
  },
  {
    version: '1.18.1',
    date: '2026-11-05',
    changes: [
      'The yellow triangles on map legends now print sharp instead of pixelated.',
    ],
  },
  {
    version: '1.18.0',
    date: '2026-11-04',
    changes: [
      "The Legend and Tile diagram switches in the map editor now apply only to the selected map, so hiding the legend on an extra map no longer hides it on the others.",
      "Extra maps now get their own required-tiles diagram, placed automatically or dragged anywhere on their page, just like the main map.",
      "Blood stains and artwork can be placed on every page of a mission, including continued text pages, the map's own page and extra map pages. Randomize only replaces the stains on the mission's first page.",
      "Stains and artwork next to a moved map and legend can be selected again (the empty space beside the legend no longer blocks clicks).",
      "The map editor's Auto button is now called Autoadjust Layout.",
      "Toggle switches and input fields share the sidebar's black-and-yellow style everywhere, including the map editor, Campaign Generator and Mission Library.",
      "Material grouping (Game / Expansion), tile colours (Faded / Vivid) and page numbers (Off / On) are now aligned switches in Campaign Settings.",
      "The example campaign has updated layouts, stains and artwork, including decorations on the Radio Tower map page.",
    ],
  },
  {
    version: '1.17.0',
    date: '2026-11-04',
    changes: [
      "The map editor can now zoom: scroll the mouse wheel, use the + / - buttons in the canvas corner, or press + / - (0 fits the whole map).",
      "Pan around the map by dragging empty space or with the middle mouse button.",
      "The map opens centered and has no fixed edge any more: you can add tiles to the left of or above the existing map without moving everything.",
      "The Import and Export buttons are now simply labelled Import and Export.",
    ],
  },
  {
    version: '1.16.0',
    date: '2026-11-04',
    changes: [
      "The Artwork and Blood Stains panels are now collapsible sections in the sidebar (under Missions) instead of floating over the booklet. Pick an item or stain, then click a page to place it; Escape cancels.",
      "Randomize shows which mission it applies to (the one in view). The booklet area no longer reserves side gutters for the old panels.",
      "The sidebar width is adjustable: drag its right edge (double-click to reset, or focus it and use the arrow keys). The Artwork and Blood Stains grids now fill the full sidebar width.",
      "Scrollbars throughout the app are restyled in black and yellow.",
      "App Settings now live inside Campaign Settings, laid out in compact two-column rows (page size sits next to page numbers), and Campaign Settings moved above the Cover Page.",
    ],
  },
  {
    version: '1.15.2',
    date: '2026-11-04',
    changes: [
      "The first time you open the app it loads the example campaign, so there is something to look at right away.",
      "Added a Ko-fi link (sidebar footer and License & Credits) to support the project.",
    ],
  },
  {
    version: '1.15.1',
    date: '2026-11-04',
    changes: [
      "The map name now sits on the top-left corner of the map and moves with it, including when you drag the map in the layout editor.",
      "Fixed the map name not showing when the tile list sits beside the map.",
    ],
  },
  {
    version: '1.15.0',
    date: '2026-11-04',
    changes: [
      "Inline symbols in mission text: dice faces ([d1] to [d6]) and game icons (noise, door, objectives, spawn, exit) show as small pictures in the booklet. A symbol bar pops up under the description, objective and special-rule fields while you type.",
      "Fixed broken characters (�) in some library missions; campaigns saved earlier are repaired automatically when loaded.",
      "App settings (material grouping, sector grid, tile colours, page numbers) are now saved with each campaign, so loading or importing a campaign brings its settings back. New campaigns start with an alternating ribbon, page numbers, faded tiles and materials grouped by game.",
      "Map names use one caption style on every map, and each map has a show/hide name toggle (the eye on its tab in the map editor).",
      "The example campaign now shows off symbols and a mission with two maps, with every map named and the artwork moved clear of the text.",
      "New zombie-hand logo at the top of the sidebar; the version, License & Credits and autosave notice moved to the sidebar foot.",
      "License & Credits now credits every mission source and designer in the Mission Library.",
      "Phones get a screen asking to open the app on a desktop or laptop.",
    ],
  },
  {
    version: '1.14.1',
    date: '2026-11-04',
    changes: [
      "The sidebar has a new, more compact Zombicide look: black section bars with hazard stripes, matching fields and buttons.",
      "Reorder missions by dragging them in the sidebar (or with the arrow keys on the grip); the up/down buttons were removed.",
      "Fixed App Settings and Campaign Settings not collapsing in the sidebar.",
    ],
  },
  {
    version: '1.14.0',
    date: '2026-11-04',
    changes: [
      "New Tile colours setting: keep the faded print-style tiles or switch to vivid, restored colours. In faded mode the Squid Game and Army of the Dead tiles are faded too, so every tile matches.",
      "Optional page numbers, shown under the bottom of the yellow ribbon on every booklet page.",
      "The app settings now live in the sidebar, and every sidebar section (App Settings, Cover Page, Campaign Settings, Missions, Actions) can be collapsed.",
      "Library map tokens no longer stick out past the edge of the map.",
      "The library mission A Shopping Experience (DD4) now has its map, using the Toxic City Mall tiles.",
    ],
  },
  {
    version: '1.13.0',
    date: '2026-11-03',
    changes: [
      'New Mission Library: browse every library mission with a map preview, search and filter them, and add any of them to your campaign.',
      'The sidebar now starts with the Campaign Generator (renamed from Random Campaign) and the Mission Library buttons; the "How it works" link was removed.',
      'When a map is moved to its own page automatically, the map editor\'s Map page option now shows "Own page".',
      'Every library mission was checked against its original sheet: lost objectives and rules, cut-off sentences, missing dice results and weapon stats, and rules shown as objectives were fixed in 70 missions.',
      'Words broken by line-end hyphens in the mission texts (like "Objec-tive") are joined again.',
    ],
  },
  {
    version: '1.12.0',
    date: '2026-11-03',
    changes: [
      'New mission library source: 152 Classic Zombicide (1st edition) fan missions, each with its rebuilt map and the tokens printed on it. Tick the Classic boxes you own in the wizard to use them.',
      'The wizard\'s collection step now shows one expansions list, grouped into Modern Zombicide and Classic Zombicide.',
      'A few very long Classic missions have a shortened text so they fit on one page.',
      'Random maps keep sea, beach, grass, field and paved edges matched to each other, and sea edges always face the board edge.',
      'Long mission texts now continue from the left column into the right column, then onto extra pages marked "(continued)", with the map placed under the text when it fits.',
      'The yellow side ribbon can now be always on the right, always on the left or alternating, chosen in the app settings.',
    ],
  },
  {
    version: '1.11.0',
    date: '2026-11-02',
    changes: [
      'Random campaigns: new mission types (rescue trapped survivors - one may be a bluff, carry a weapon stash to a hideout, barricade your shelter, shut down every spawn zone, a final prize) and new rules (a fixed spawn budget, quiet start area), inspired by community-made missions.',
      'Optional house rules: tick a box in the wizard to add 1-3 opt-in variant rules to each random mission.',
      'Wizard presets: one click sets up a Rescue mission, Supply run, Hold the fort, Escape, Big board siege or House rules night campaign.',
      'The wizard\'s map options are easier to read: the map size range is one row with + / - buttons, map shape and separate maps sit side by side, and all options are grouped at the bottom.',
      'Curated library missions now come with the tokens printed on their maps (spawns, start, exit, doors, objectives...), including community missions and image-only ones; several missions that were text-only now have their map.',
      'New Squid Game expansion: its tiles and tokens are available in the map editor, and the weekly mission "The Squid Trials" is in the library.',
      'Eight missions adapted from the community "Hall of Fame" of Udo\'s 3D World Zombicide Mission Generator, rewritten and completed, are now in the library.',
      'Library missions no longer print a "Source" line in their description.',
      'A map printed on its own page no longer repeats the mission title (only the map name when a mission has several maps), leaving more room for the map.',
      'New option to alternate the yellow side ribbon between the left and right side of the pages, like a printed book.',
      'Long words or links in mission texts no longer push the text column across the page.',
    ],
  },
  {
    version: '1.10.0',
    date: '2026-11-02',
    changes: [
      'Moving the legend is much more reliable: a dashed outline follows the cursor, it snaps to the side of the map you drag it to, lands where you drop it, and a simple click no longer flips it to another side.',
      'The legend can be unsnapped from the map: drag it away to place it anywhere on the page, and back next to the map to snap it on again.',
      'The legend can be resized freely from any of its four corners, even beyond the map\'s edge; its icons rearrange and scale to fill the box with minimal gaps.',
      'Extra maps (Map 2, Map 3...) can now be moved and resized on their pages, with their own movable and resizable legend, just like the main map.',
      'The map editor\'s Auto (reset layout) and legend autosize buttons now act on the selected map tab.',
    ],
  },
  {
    version: '1.9.0',
    date: '2026-11-02',
    changes: [
      'New Random campaign generator: builds a whole campaign from your collection, mixing official missions from a built-in library of 82 missions with randomly generated ones, from a shareable seed.',
      'Random missions are built from real tiles with checked zones, doorways and street connections: streets always connect, rooms never touch a street across a tile join, doors sit on printed doorways, spawns on board edges and objectives inside buildings.',
      'Wizard options: owned expansions, players, number of missions or total time, minutes per mission, difficulty curve, map size up to 5x5, a rectangular/irregular shape slider, cars, doors, abominations, noise tokens, a light campaign story and missions played on separate maps.',
      'The preview shows a map thumbnail, difficulty score and badges for each mission; you can lock, reroll, switch between library and random, or pick a specific library mission, then replace your campaign or append to it.',
      'A "How it works" window explains the generator, from the wizard header or the link under "Random campaign...".',
      'Missions can now have several maps: add, rename, reorder and delete maps with the tabs at the top of the map editor. Each extra map prints on its own page with its own legend.',
      'A big map can move to its own booklet page (automatic, or forced on/off in the map editor footer).',
      'Generated mission titles never repeat a word within a campaign and fit the mission and the expansions on the map.',
    ],
  },
  {
    version: '1.8.0',
    date: '2026-10-31',
    changes: [
      'Added map sectors: an "Edit sectors" button in the map editor\'s footer switches to painting named sector areas (Sector A, B, C...) onto the tiles, drawn with the official yellow-and-black dashed border, a darkened fill and a big sector name, like the printed mission maps.',
      'Sectors are painted cell by cell over a grid on each tile (5x5 by default, adjustable from 2x2 to 10x10 in Settings) - drag to paint, start a drag on a painted cell to erase, and painting over another sector takes those cells from it, so sectors never overlap.',
      'Each sector can be renamed or deleted from a compact list in the map editor, and its name can be moved by dragging the small red handle above it.',
      'Sector borders always have L-shaped dashes on their corners, and two neighbouring sectors show two parallel borders.',
      'Tokens are drawn on top of the sector borders but behind the sector names, both in the map editor and in the printed booklet.',
      'Each sector gets its own entry in the map legend, shown as a small dashed sector chip with its name.',
      'The map editor\'s Clear button is now red, sits next to Done, and asks for confirmation before wiping the map.',
    ],
  },
  {
    version: '1.7.0',
    date: '2026-10-30',
    changes: [
      'Map tiles can now be placed in half-tile steps in the map editor, so a tile can sit centered across the seam between two others.',
      'Tiles can no longer be placed overlapping each other - a tile dragged over another one fades out and jumps back when released, and dropping a new tile onto an occupied spot does nothing.',
      'The printed required-tiles diagram now mirrors half-tile offsets, and the map outline and legend placement follow the new half-offset shapes.',
      'The required-tiles diagram now always sits on top of the map, so the map\'s empty space around its tiles can no longer cover it and block dragging it.',
    ],
  },
  {
    version: '1.6.0',
    date: '2026-09-06',
    changes: [
      'Added ~75 new placeable item illustrations (weapons, ammo, supplies) to the Artwork picker.',
      'The Artwork picker now shows larger 3-per-row thumbnails in a scrollable panel instead of a small 5-per-row grid, to stay usable with the larger library.',
      'Added a License button next to Settings in the sidebar, opening a disclaimer that this tool is a free, non-commercial fan project and does not own the Zombicide artwork it uses.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-09-06',
    changes: [
      'Objectives can now be marked Ordered or Unordered from a toggle next to the Objectives heading - Ordered numbers the list and introduces it as "in the following order", Unordered keeps the classic bulleted "in any order" wording.',
      'Objectives can now be dragged into a new order in the mission editor using a handle on each row (also usable with the keyboard\'s up/down arrows).',
      'A special rule\'s name no longer gets an extra period appended when the author already ended it with a "." "!" or "?".',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-07-29',
    changes: [
      'Renamed the game lines app-wide to Classic/Modern/Fantasy/Western/SciFi Zombicide and Army of The Dead, and gave each its own fixed color used for the tile codes in the "Material needed" list and the required-tiles diagram.',
      'Added a Settings dialog (sidebar) with a Material Needed Grouping preference - grouping by game is now the default, nesting each game\'s expansions as sub-bullets under one game bullet instead of repeating the game name per expansion.',
      'Added a game-selector row to the map editor for choosing which of the six supported Zombicide game lines\' tiles/tokens to browse.',
      'The printed map outline now hugs the actual art of narrow non-square tiles (Western\'s "train car" tiles) instead of drawing a full square around them.',
      'The token legend can no longer detach into empty mission-text space on its own - it\'s now always attached to one side of the map, sized to the tiles that actually reach that edge, and grows away from the map instead of past its ends.',
      'The map and legend block can now be dragged up into genuinely empty text-column space, the map can be resized from any of its four corners, and the legend can be resized from the two corners on the side facing away from the map.',
      'Fixed the map not being able to grow into the space freed by dragging the map/legend block upward.',
      'Confirmation and error prompts (deleting a mission, loading the example campaign, resetting the campaign, import errors) are now in-app modal dialogs instead of the browser\'s native popups.',
      'The side ribbon\'s edition text can now be set manually from Campaign Settings, separately from the Game Edition selector that drives the booklet\'s visual theme.',
      'Added a per-campaign visual "edition theme" system that drives the printed booklet\'s fonts, colors, and background art based on the selected Game Edition.',
    ],
  },
  {
    version: '1.3.3',
    date: '2026-07-28',
    changes: [
      'The token legend\'s yellow triangle strip now uses a real triangle graphic instead of an approximated shape, and its size/spacing can be tuned from CSS.',
      'Fixed the legend\'s triangle strip sometimes showing a triangle cut off at its edge - it now shows one fewer triangle and centers the row/column with a small margin instead.',
    ],
  },
  {
    version: '1.3.2',
    date: '2026-07-28',
    changes: [
      'Switched the printed booklet to a proper Interstate font family (mission titles, body text, section titles, and the required-tiles diagram), replacing the old Overpass/GorriSans mix.',
      'Fixed the required-tiles diagram numbers rendering in a different weight depending on whether the diagram was in its default position or dragged free.',
      'Fixed special rules text rendering visibly heavier than objectives text.',
    ],
  },
  {
    version: '1.3.1',
    date: '2026-07-27',
    changes: [
      'Selected map tiles/tokens now rotate only by dragging a small rotate icon on their corner, instead of the whole piece being rotatable from its center - fixes accidentally rotating a tile/token while trying to move it.',
      'Dragging a tile/token from the picker onto the map now shows a preview at its actual placed size, instead of a fixed-size thumbnail that didn\'t match.',
      'Fixed the map editor\'s footer buttons overlapping/misaligned; reordered them to Clear, Auto, Autosize Legend, and Legend (renamed from "Show legend").',
      'Fixed dragging the required-tiles diagram (and resizing the map/legend) feeling laggy.',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-07-26',
    changes: [
      'The mission map, its legend, and the required-tiles diagram can now be resized and dragged into place, instead of always using a fixed automatic layout.',
      'The required-tiles diagram can now be dragged completely freely anywhere on the page, instead of only snapping to a few fixed spots.',
      'The map now auto-maximizes to fill the available page space by default (including upscaling a small map beyond its native resolution), instead of being capped at a fixed size.',
      'Resizing the legend never shrinks the map anymore - the map is always sized first, and the legend fits around it.',
      'The token legend never renders larger than the map itself, in every position.',
      'Made the printed token legend more compact (tighter spacing).',
      'Fixed the map and legend being able to render too close to the side ribbon.',
      'Added a "Reset layout to auto" button (Mission Settings and the map editor) to undo any manual resizing/dragging for a mission.',
      'Added an "Autosize legend" button (Mission Settings and the map editor) to snap just the legend back to its automatic size after resizing or moving it.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-07-26',
    changes: [
      'Added a proper app favicon and browser tab/home-screen icon, replacing the placeholder icon.',
      'Added a social sharing preview: links to the app now show a title, description, and preview image when shared (Open Graph / Twitter Card).',
    ],
  },
  {
    version: '1.1.2',
    date: '2026-07-26',
    changes: [
      "The map's printed border now traces the actual outline of the placed tiles instead of a bounding rectangle.",
      'Improved automatic legend placement for irregularly shaped maps.',
      'The map editor\'s tile/token picker and the printed token legend are now fully localized (English/Spanish/French).',
    ],
  },
  {
    version: '1.1.1',
    date: '2026-07-26',
    changes: [
      'Fixed the floating Artwork/Stains panels sometimes overlapping each other when dragged.',
      'Fixed the panels staying stuck over the cover page instead of following whichever mission is actually in view.',
      'Widened the artwork panel to fit a 5th column with no leftover empty space.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-07-26',
    changes: [
      'The cover title can now be dragged into place; its position is saved with the campaign and reflected in print and JSON export.',
      'New hazard-stripe artwork for the cover page warning strip, replacing the plain CSS stripe.',
      'The cover caption box is now tilted and has a drop shadow.',
      'Added this changelog, opened by clicking the version number in the sidebar.',
    ],
  },
  {
    version: '1.0.6',
    date: '2026-07-26',
    changes: [
      'Added English/Spanish/French language support, selectable from the sidebar.',
      "The token legend beside the map now sizes itself to the map's height instead of sometimes rendering taller than it.",
      "Clicking a mission in the sidebar list now scrolls the preview to that mission's page.",
      'Sidebar layout improvements: cleaner cover image controls, inline special rules, and consistent form styling.',
    ],
  },
  {
    version: '1.0.5',
    date: '2026-07-26',
    changes: [
      'Added placeable item artwork (built-in illustrations and custom uploads) alongside blood stains, with the same rotate/resize/delete controls.',
      'Blood stains and artwork now use floating panels that follow whichever mission page is in view, instead of a separate toolbar on every page.',
      "Replaced the PDF export feature with the browser's native print dialog - use \"Save as PDF\" there to get a PDF.",
      'Added an optional cover page with a custom title, edition, illustration, and caption.',
      "Fixed the sample campaign's cover image not loading when the app is deployed in a subfolder.",
    ],
  },
  {
    version: '1.0.4',
    date: '2026-07-26',
    changes: [
      "Fixed the side ribbon's title text still not being perfectly centered.",
    ],
  },
  {
    version: '1.0.3',
    date: '2026-07-26',
    changes: [
      "Simplified the cover page's design and enlarged its title.",
      'Fixed printed pages being shifted out of position and occasionally splitting a mission across two sheets.',
    ],
  },
  {
    version: '1.0.2',
    date: '2026-07-26',
    changes: [
      'Added an optional cover page with a custom title, edition, caption, and uploaded illustration.',
      "The side ribbon's title text is now editable from Campaign Settings instead of always reading \"MISSIONS\".",
      "Fixed misaligned text on the side ribbon.",
    ],
  },
  {
    version: '1.0.1',
    date: '2026-07-26',
    changes: [
      "Added Objective Cards, Survivors, and Zombie tokens to the map editor's picker, organized into tabs by category.",
      'Fixed tokens rendering visibly offset from where they were actually placed on the printed map.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-07-26',
    changes: [
      'Initial release: multi-mission campaign builder with map editor, blood stains, artwork placement, cover page, and print/booklet export.',
    ],
  },
];
