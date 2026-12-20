# Card Studio

_Part of the architecture docs indexed in [`AGENTS.md`](../../AGENTS.md)._

Card Studio adds four 1:1 Zombicide 2nd Edition card designers — **Survivor ID** (`character`), **Equipment** (`item`), **Zombie Spawn** (`spawn`), and **Objective** (`objective`) — backed by a global IndexedDB card library independent of the active campaign.

## Entry points & modal stacking

- Toolbar button (`Toolbar.tsx`) opens `CardLibraryModal` via `useCardModalStore` (`src/store/cardModalStore.ts`).
- `NumberedCardsEditor.tsx` adds a **Design card** button on each mission Objective Card row, opening `CardDesignerModal` pre-filled with the card number, story, and effect.
- All three overlays (`CardLibraryModal`, `CardDesignerModal`, `CardPrintDialog`) render as siblings of `.app-shell` in `AppShell.tsx`, tagged `.no-print`, **before** `<ConfirmModal />` so delete/dirty-state confirms always stack on top (see `modals.md`, `print.md`).
- Narrow viewports (`<=768px`) stack designer form & preview vertically and expand panels full-screen (`mobile.css`).

## Single SVG source of truth & rasterization

Each card type renders one pure React `<svg>` whose `viewBox` is in **mm including a 3 mm bleed**:
- `CharacterCardFace`: `88 × 76 mm` trim (`94 × 82 mm` with bleed). Uses a double-layer `<clipPath>` trick so the survivor portrait sits **behind** the 7 baked skill bars, health track, and (for Kids) emoji badge while overlapping the header diagonal. Back supports `skills` (AOTD style), `plain`, and `bio`, plus optional custom back image.
- `ItemCardFace`: `41.3 × 63.5 mm` trim (`47.3 × 69.5 mm` with bleed). Composes extracted colour backgrounds (`grey`/`red`/`blue`), diagonal bottom hazard stripes, 4-card stats strip, door-open, attack-noise, dual-wield, and ammo icons.
- `SpawnCardFace`: `41.3 × 63.5 mm` trim (`47.3 × 69.5 mm` with bleed). Uses SubBlast PSD layers (`standard`/`rush`/`extra`/`abomination`, row styles `A`/`B`) with live text for titles, counts, and localized footers; SVG recreation for the default back.
- `ObjectiveCardFace`: `63 × 88 mm` trim (`69 × 94 mm` with bleed). Uses BogeyBeep PSD layers with live handwritten story (`GorriSans`), effect text, and `OBJECTIVE`/`NOTE` backs.

The exact same `<CardFace>` drives:
1. Live preview in `CardDesignerModal` (with removable `data-card-guide` trim/safe-area overlay).
2. PNG export (`rasterizeCardSvg` / `rasterizeCardFaceOffscreen` in `src/cards/render/rasterize.ts`).
3. Print PDF embedding (`src/cards/print/buildCardPdf.ts`).

**Rasterization gotcha:** an `<svg>` drawn into `<canvas>` via `<img>` cannot load external images or external `@font-face` rules. `rasterizeCardSvg` clones the SVG, strips `[data-card-guide]`, inlines every `<image href>` as a cached `data:` URL, and injects base64 `@font-face` rules for `CardCondensed`, `GorriSans`, and `Interstate` into `<defs><style>`. All asset URLs go through `assetUrl()` (`asset-urls.md`).

**Text fitting:** `fitText` (`src/cards/render/fitText.ts`) shrinks `fontSizeMm` to its minimum and then tightens `letterSpacingEm` using a cached hidden SVG `getComputedTextLength()` probe (with a non-DOM estimator fallback for Vitest).

**Font:** `CardCondensed` in `src/styles/fonts.css` maps to OFL `public/fonts/CardCondensed/Oswald-Variable.ttf` (lookalike for Titling Gothic FB Condensed). Swapping the single `@font-face` file updates all card headings.

## Template extraction pipeline (offline, dev-only)

`scripts/cards/extract-card-templates.py` (PyMuPDF + Pillow + NumPy + `psd-tools`) extracts PNG layers from `../blank_cards/` into `public/images/cards/{character,item,spawn,objective}/` and generates `src/data/cards/cardTemplates.generated.ts` with exact mm coordinates.
- PDFs with bleed beyond their TrimBox (`ZCD - blank ID cards - front.pdf`, item PDFs) expand `MediaBox` and `CropBox` directly on the page xref before rendering (PyMuPDF clips `get_pixmap(clip=...)` to `CropBox`).
- The SubBlast Spawn PSD is 16-bit CMYK; `psd-tools` + Pillow convert layers cleanly to RGBA sRGB while keeping raster title layers, bleed cover, and cut marks hidden.
- `scripts/cards/extract-skills.py` dumps text from Washington ZC, Pariz, and AOTD sheets to assist curating `src/data/cards/skills.ts`.

## Persistence & JSON import/export

- Library state: `src/store/cardLibraryStore.ts` (Zustand + immer) persisted via `src/store/cardPersistence.ts` under IndexedDB key `zombicide-card-library` (500 ms debounce; `startCardAutosave()` runs only after `loadPersistedCards()` hydrates the store).
- Uploaded images: `src/store/cardImageStore.ts` downscales to max `2200 px` longest side, hashes with SHA-256 for deduplication, and stores Blobs under `zc-card-img:<sha256>`.
- `src/data/cards/importExport.ts` exports single-card (`kind: 'zc-card'`) and library (`kind: 'zc-card-library'`) JSON envelopes with `idb:` images inlined as data URLs. `parseCardJson()` tolerates missing optional fields and regenerates IDs on collision.

## Print PDF (`src/cards/print/`)

- `sheetLayout.ts` (pure, unit-tested) handles A4/Letter/A3/Legal/Custom, Auto/Portrait/Landscape, bleed (0–3 mm), gap (0–10 mm), duplex mirroring (`duplex-long` mirrors columns, `duplex-short` mirrors rows), side-by-side fold pairing (shared center seam), and mixed-size grouping ordered by card type.
- `buildCardPdf.ts` lazy-loads `pdf-lib` via dynamic `import()` so the main bundle stays lean. Each unique `(card.id, side)` is rasterized once at 300/600 DPI and embedded once. Side-by-side fold clips each full-bleed face to its own half using PDF clipping operators (`pushGraphicsState`/`rectangle`/`clip`/`endPath`/`popGraphicsState`) so there is zero inner-seam overlap. Optional hairline (0.25 pt) corner crop marks or full cut lines, duplex X/Y offset nudge, and a 50 mm calibration sheet are included. Settings persist in `localStorage` (`zc-card-print-settings`).
