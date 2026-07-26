# Zombicide Campaign Builder — design and print your own mission booklets

I built a free web app for creating custom **Zombicide** campaigns: design missions
with a tile/token map editor, write objectives and special rules, decorate the pages
with blood stains and item artwork, and print the whole thing as a booklet that looks
like the official mission pages — straight from your browser, no install, no account.

> **Try it:** _[link to the live app]_ · **Source:** _[link to the repository]_

![App overview — sidebar and cover page](screenshots/01-app-overview.png)

## What it does

Everything runs 100% in your browser. There is no backend, no sign-up, and nothing
is uploaded anywhere — your campaign auto-saves to the browser's local storage as
you work, and you can export/import it as a JSON file for backup or to move it
between devices.

- **Full campaigns, not single missions** — any number of missions, each with its
  own map, objectives, special rules, and metadata (difficulty, survivor count,
  duration), plus an optional illustrated cover page with your own artwork.
- **Visual map editor** — drag, rotate, and arrange the official street tiles, then
  place doors, spawn zones, objectives, survivors, zombies, and other tokens right
  on the map.
- **Auto-generated map legend** — the legend box next to each map lists exactly the
  token types you placed, with counts. No manual upkeep; its position (top, right,
  bottom, left, or auto) is configurable per mission.
- **Authentic page styling** — the yellow mission ribbon, the biohazard page
  background, handwritten-style flavor text, and the tiles-needed summary all
  mirror the look of the official booklets.
- **Blood stains & item artwork** — scatter blood splatter glyphs (randomized or
  hand-placed) and drop item images anywhere on the page. Click to select, then
  drag to move, rotate, and resize with on-page handles. You can also upload your
  own images into a campaign-wide artwork library.
- **Print / save as PDF** — the on-screen preview *is* the print layout. Hit
  Print, choose "Save as PDF" in your browser's dialog, and you get the finished
  booklet. Supports A4 and the original Zombicide booklet page size.
- **Example campaign included** — one click loads a complete 3-mission sample
  campaign to explore or use as a starting point.
- **Available in English, Spanish, and French.**

## The mission pages

Each mission page combines your description, objectives, and special rules with the
map diagram, the tiles-needed summary, and the auto-generated token legend:

![A finished mission page](screenshots/03-mission-page-closeup.png)

## How you work with it

The booklet preview is always on screen — what you see is exactly what prints. The
left sidebar holds the campaign settings (title, game edition, ribbon text, page
size), the cover page options, the mission list, and the Print / Export / Import
actions.

### Editing a mission

Click a mission in the sidebar to edit its name, difficulty, survivors, duration,
description, objectives, and special rules:

![Mission edit modal](screenshots/05-mission-modal.png)

### Building the map

Click a mission's map (or the 🗺 button in the mission list) to open the map
editor. Pick tiles from the full tile gallery, drop them on the canvas, rotate and
arrange them, then switch tabs to place doors, objective cards, spawn zones,
survivors, and zombies:

![Map editor](screenshots/04-map-editor.png)

### Decorating the pages

Two floating panels — **Artwork** and **Stains** — follow whichever mission page
you've scrolled to (and can be dragged anywhere). Click a swatch, then click the
page to place it exactly there; click a placed item to select it and drag its
handles to move, rotate, or resize. **Randomize** scatters a chosen number of blood
stains while automatically avoiding your mission text and map:

![Mission page with floating Artwork and Stains panels](screenshots/02-mission-page.png)

## Good to know

- **Your data stays yours.** Campaigns live in your browser's IndexedDB (per site,
  per browser). Use **Export JSON** to back up or share a campaign — importing it
  on another machine restores everything.
- **No PDF library tricks** — printing uses your browser's native print dialog
  against the same layout you see on screen, so the output is crisp vector text,
  not a blurry screenshot.
- **Tech, for the curious:** React 19 + TypeScript SPA with a Fabric.js map canvas;
  fully static — it can be hosted on any plain file host.

Feedback, bug reports, and mission ideas are very welcome!

---

*Zombicide is a trademark of CMON / Guillotine Games. This is a free fan-made tool
and is not affiliated with or endorsed by them; you need the actual game to play
the missions you create.*
