# Card Studio

_Part of the architecture docs indexed in [`AGENTS.md`](../../AGENTS.md)._

Card Studio adds five 1:1 Zombicide 2nd Edition card designers — **Survivor ID** (`character`), **Equipment** (`item`), **Zombie Spawn** (`spawn`), **Objective** (`objective`), and **Note** (`note`) — backed by a global IndexedDB card library independent of the active campaign.

## Entry points & modal stacking

- Rail **Card Studio** panel button (`SidebarRail.tsx`) shows `CardLibraryPanel` inside `#sidebar-panel-cards` (`AppShell.tsx`). Thumbnail rasterization is gated on panel visibility.
- `NumberedCardsEditor.tsx` adds a **Design card** button on each mission Objective Card row (opening the **Objective** designer pre-filled with number, story, effect, and the mission's first map tile) and on each mission Note row (opening the **Note** designer).
- The two card overlays (`CardDesignerModal`, `CardPrintDialog`) render as siblings of `.app-shell` in `AppShell.tsx`, tagged `.no-print`, **before** `<ConfirmModal />` so delete/dirty-state confirms always stack on top (see `modals.md`, `print.md`, `sidebar-rail.md`).
- Narrow viewports (`<=768px`) stack designer form & preview vertically and expand panels full-screen (`mobile.css`).

## Single SVG source of truth & rasterization

Each card type renders one pure React `<svg>` whose `viewBox` is in **mm including a 3 mm bleed**:
- `CharacterCardFace`: `88 × 76 mm` trim (`94 × 82 mm` with bleed). Uses `blank-clean.png` with variable skill bars, dynamic HP track (`characterHpTrack.ts`, 1–6 lives), optional Kid badge, and portrait overlapping the header diagonal. Back supports `skills` (AOTD style), `plain`, and `bio`, plus optional custom back image.
- `ItemCardFace`: `41.3 × 63.5 mm` trim (`47.3 × 69.5 mm` with bleed). Uses the 23 official full front templates from `ZCD -blank item cards - front.pdf` selected via a constrained feature solver (`itemTemplates.ts`), with deck-default or digitized **Military** back (plus optional custom back image).
- `SpawnCardFace`: `41.3 × 63.5 mm` trim (`47.3 × 69.5 mm` with bleed). Uses SubBlast PSD layers (`standard`/`rush`/`extra`/`abomination`, plus `special` named-zombie layout) with automatic Row Style A (1-digit) vs B (2-digit), cleaned top stripes/badges, and digitized zombie/abomination back PNGs (plus optional custom back image).
- `NoteCardFace`: `63 × 88 mm` trim (`69 × 94 mm` with bleed). Was the v1 `ObjectiveCardFace`. Uses BogeyBeep front paper layers with auto-expanding white story (`GorriSans`) and gray effect (`CardCondensed`) boxes via `layoutStoryEffectFront(..., NOTE_LAYOUT)`, rich text formatting & inline game symbols (`cardRichText.ts`), optional custom background image, vector blood stains (`bloodStainPaths.generated.ts`) with interactive drag/resize/rotate handles (`cardSvgParts.tsx`), and a **Note-only** back (`back-note-clean.png` + custom `ZombicideNote.ttf` font + dynamic-width mission tag plate). Decision (D1): no separate `OBJECTIVE` back or tape titles are rendered; cards stay identifiable in the library via `card.name`.
- `ObjectiveCardFace`: `63 × 88 mm` trim (`69 × 94 mm` with bleed). Uses built-in board tile artwork referenced as `tile:<colour>/<tileName>` (`src/data/cards/tileArt.ts`, no uploads; per-card vivid/faded colour; full uncropped cover dimensions via `tileSizeRatio` with `xMidYMid meet` and up to 5× zoom for independent front/back pan, zoom, and rotate), framed by a straight yellow-and-black hazard window (`OBJECTIVE_WINDOW`) from `front-bg.png` (`clipRule="evenodd"`) plus a subtle deterministic black-only stripe overhang (`feColorMatrix`). Front renders narrowed auto-expanding story & effect boxes (`OBJECTIVE_TILE_LAYOUT`) and a `#` badge; back renders toggleable `#` and zero-padded tile-ID corner badges (`CardBadge`, tucked under the frame so black stripe tips overlap outer edges) plus auto-resizing code/name paper labels (`CardTagLabel`, `CardCondensed` 700 and tilted red uppercase `GorriSans`). Shared SVG helpers (`RichSvgLine`, `BloodStainPath`, `CardStainHandles`, `CardBadge`, `CardTagLabel`) live in `src/cards/render/cardSvgParts.tsx`.
- Survivor back watermark: `BiohazardMark` draws `public/images/bio.svg` (via `assetUrl`). On `skills`/`bio` backs it is 60 mm wide, centred at (76, 42) mm, clipped to the white text panel and runs off the right edge; on `plain` backs it is 56 mm wide, centred above the hazard stripe at 0.75 opacity.

The exact same `<CardFace>` drives:
1. Live preview in `CardDesignerModal` (with removable `data-card-guide` trim/safe-area/handle overlay and native non-passive wheel zoom).
2. PNG export (`rasterizeCardSvg` / `rasterizeCardFaceOffscreen` in `src/cards/render/rasterize.ts`).
3. Print PDF embedding (`src/cards/print/buildCardPdf.ts`).

**Rasterization gotchas:**
- An `<svg>` drawn into `<canvas>` via `<img>` cannot load external images or external `@font-face` rules. `rasterizeCardSvg` clones the SVG, strips `[data-card-guide]`, inlines every `<image href>` as a cached `data:` URL, and injects base64 `@font-face` rules for the 4 active families (`CardCondensed`, `CardNoteDisplay`, `GorriSans`, and `Interstate` 400/700/900) into `<defs><style>`. All asset URLs go through `assetUrl()` (`asset-urls.md`).
- Offscreen rasterization pre-warms `resolveCardImageSrc` for all `idb:` references (via cycle-free `src/data/cards/imageRefs.ts`) **before** `root.render` so `useCardImageSrc` hits the synchronous cache on the first render instead of racing a fixed timeout (B1).
- `CardFace` uses a singleton module-level `document.fonts` `loadingdone` listener so mounting many library thumbnails does not thrash the global `fitText` cache.

**Text fitting:** `fitText` (`src/cards/render/fitText.ts`) shrinks `fontSizeMm` to its minimum and then tightens `letterSpacingEm` using a cached hidden SVG `getComputedTextLength()` probe (with a non-DOM estimator fallback for Vitest).

**Fonts:** `CardCondensed` in `src/styles/fonts.css` maps to OFL `public/fonts/CardCondensed/Oswald-Variable.ttf` (with `OFL.txt` shipped alongside it). `CardNoteDisplay` maps to `public/fonts/CardNote/ZombicideNote.ttf` generated by `scripts/cards/build-note-font.py`.

## Template extraction pipeline (offline, dev-only)

Source files live in `../blank_cards/` (override with the `ZC_BLANK_CARDS_DIR` environment variable).
- `scripts/cards/extract-card-templates.py` (PyMuPDF + Pillow + NumPy + `psd-tools`) extracts PNG layers into `public/images/cards/{character,item,spawn,objective}/` and generates `src/data/cards/cardTemplates.generated.ts` with exact mm coordinates. PDFs with bleed beyond their TrimBox expand `MediaBox`/`CropBox` directly on the page xref before rendering; the 16-bit CMYK SubBlast Spawn PSD is converted cleanly to RGBA sRGB while keeping raster title layers, bleed cover, and cut marks hidden.
- `scripts/cards/extract-skills.py` dumps text from Washington ZC, Pariz, and AOTD sheets to assist curating `src/data/cards/skills.ts`.
- `scripts/cards/build-note-font.py` builds `public/fonts/CardNote/ZombicideNote.ttf`, an original design drawn entirely from geometry in the script (no input font; do not trace or derive from commercial fonts), with deterministic weathering, composite accented capitals and GPOS kerning; cap height is 0.72 em, which `NoteCardFace` relies on to centre the text.
- `scripts/cards/extract-blood-stains.py` extracts the 22 `WC_Rhesus_B_Bta` blood stain glyphs as normalized unit-square SVG paths into `src/data/cards/bloodStainPaths.generated.ts`.

## Persistence & JSON import/export

- Library state: `src/store/cardLibraryStore.ts` (Zustand + immer) persisted via `src/store/cardPersistence.ts` under IndexedDB key `zombicide-card-library` (500 ms debounce; `startCardAutosave()` runs only after `loadPersistedCards()` hydrates and normalizes the store via `normalizeStoredCards()`).
- Uploaded images: `src/store/cardImageStore.ts` downscales to max `2200 px` longest side, hashes with SHA-256 for deduplication, and stores Blobs under `zc-card-img:<sha256>` (plus label under `zc-card-img-meta:<sha256>`). Supports deleting individual uploads from `ImageField` and purging orphaned blobs via `cleanupUnusedCardImages()` from the Card Library. Tile-art references (`tile:<colour>/<tileName>`, `src/data/cards/tileArt.ts`) resolve synchronously to `tileImageUrl(name, colour)` and are ignored by `collectCardImageIds()` (`imageRefs.ts`) so `cleanupUnusedCardImages()` never touches them.
- `src/data/cards/importExport.ts` exports single-card (`kind: 'zc-card'`) and library (`kind: 'zc-card-library'`) JSON envelopes (schema v2) with `idb:` images inlined as data URLs. `parseCardJson()` tolerates missing optional fields, clamps `printQty` (1–99) and weapon stats, **migrates v1 `objective` cards (or any card with `back.kind === 'note'`) to `type: 'note'`** (v2 exports opened in older app versions will skip `note` cards), falls back unknown Objective `tileName` values to `'1R'`, strips any non-`tile:` art refs on Objective cards, and regenerates IDs on collision. Downloads use `src/data/cards/downloadBlob.ts` (delayed `URL.revokeObjectURL` so Firefox/Safari never cancel large saves).

## Print PDF (`src/cards/print/`)

- `sheetLayout.ts` (pure, unit-tested) handles A4/Letter/A3/Legal/Custom, Auto/Portrait/Landscape, bleed (0–3 mm), gap (0–10 mm), orientation-aware duplex mirroring (`portrait`: `duplex-long` mirrors columns, `duplex-short` mirrors rows; `landscape`: swapped, A2), uniform auto orientation across mixed-size duplex groups (minimizing total sheets, ties favour portrait), side-by-side fold pairing (shared center seam), and `cutRectForSlot()` returning one combined outer rect in fold mode so no cut mark or crop tick lands on the fold seam (A1).
- `buildCardPdf.ts` lazy-loads `pdf-lib` via dynamic `import()` so the main bundle stays lean. Each unique `(card.id, side)` is rasterized once at 300/600 DPI and embedded once. Side-by-side fold clips each full-bleed face to its own half using PDF clipping operators (`pushGraphicsState`/`rectangle`/`clip`/`endPath`/`popGraphicsState`) so there is zero inner-seam overlap. Optional hairline (0.25 pt) corner crop marks or full cut lines, duplex X/Y offset nudge, and a 50 mm calibration sheet are included. Settings persist in `localStorage` (`zc-card-print-settings`) and are validated/clamped on load.
