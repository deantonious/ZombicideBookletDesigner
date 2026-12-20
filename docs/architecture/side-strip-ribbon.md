# Side-strip ribbon (`SideStrip.tsx` / `.side-strip` in `print.css`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

The ribbon text is rotated -90° to read bottom-to-top. It's anchored so the
text *starts* near the bottom of the page and extends upward (not vertically
centered), via `transform-origin: 0% 50%` (the box's own left-center) +
`transform: rotate(-90deg)` + `bottom: 60px`. This pivot choice keeps
`left: 50%` centering the column horizontally, across the ribbon's width,
regardless of which inline span (`MISSIONS` / bullet / edition) ends up
tallest. **Treat the `bottom` offset as empirically-tuned, not derived from
a formula that self-adjusts** — it anchors the row a fixed distance from
the ribbon's bottom, so it doesn't itself scale if the row's rendered
length changes; re-measure and retune by hand if the docType/edition text
changes enough to visibly throw off the balance.

Also note: `writing-mode: vertical-rl`/`tb-rl` was tried first for this
ribbon and **rendered upside-down/mirrored specifically under html2canvas**
(back when PDF export via html2canvas still existed — see the removed-code
note in `print.md`) even though it looked correct in native
browser print. The current plain-`rotate()` approach was kept as the
lowest-common-denominator transform since it's proven correct under both
native print and html2canvas-style rasterization — don't assume
`writing-mode` is safe here without re-verifying against a canvas-rasterized
screenshot, not just native browser print, if a rasterizing export path is
ever reintroduced.

**The ribbon's edition text (the half after the " · ") can now be set
manually, independently of the visual theme** — `Campaign.ribbonEdition?:
string` (`data/types.ts`), post-release/optional per this file's usual
convention (`schemaVersion` never bumped, `importExport.ts` does a loose
cast, so absent-means-inherit needs no migration for old exports/autosaves).
`CampaignSettingsForm.tsx` shows the inherited theme label as its value while no override is stored
(`campaign.ribbonEdition ?? t(getEditionTheme(campaign.edition).labelKey)`)
so the field visibly tracks the Game Edition selector above it until the
user actually types something. `BookletPreview.tsx` resolves the prop it
hands `MissionPage` as `campaign.ribbonEdition ?? editionLabel`:
`undefined` inherits the theme label, while `''` or whitespace intentionally
leaves the edition half empty. A small `↺` button next to the input (shown
when `campaign.ribbonEdition !== undefined`) calls
`updateCampaignMeta({ ribbonEdition: undefined })`, which deletes the key so
inheritance resumes. `SideStrip.tsx` renders `.doc-type` only when
`docType.trim()` is non-empty, `.doc-edition` only when `edition.trim()` is
non-empty, and the blood-stain bullet separator (`.stain.bullet`) only when
both halves are present.

**Scope is deliberately ribbon-only — don't unify this with the separate
`edition` prop.** `MissionPage` takes both `edition` (the resolved theme
label, unchanged) and `ribbonEdition` (this override-or-fallback) as
distinct props: `edition` still feeds the "Material needed: ..." fallback
line shown when a mission has no tiles yet, and the per-game "Material
needed" bullets/`TileDiagramView` chip coloring (`gameColors.ts`), all of
which must keep naming the *real* game regardless of what the ribbon
displays — only `SideStrip`'s `edition` prop (confusingly the same word,
different call site) gets `ribbonEdition`. Collapsing the two props back
into one would make a custom ribbon string quietly relabel the actual game
everywhere else on the page.

Carry over the existing caveats to a manually-set ribbon string too:
`SideStrip` uppercases whatever text it's given, and `.strip-title` is
`white-space: nowrap` with the hand-tuned, non-self-adjusting `bottom: 60px`
anchor described above — a long manual override runs up the page rather
than wrapping, same as a long theme label always could.

**`EditionTheme.pageMargins` (`editionThemes.ts`) is the page's own
printable margin box, in px — `{ top, right, bottom, left }`, matching
`.page main`'s CSS padding (print.css) exactly.** `right` (90px for the
one shipped theme, `zombicide2e`) is specifically this ribbon's own
clearance: the ribbon sits inside that reserved right-margin strip, so a
theme with a differently-sized ribbon graphic can widen or narrow it here
without touching print.css at all. This is now the ONE source of truth
for that padding, not two numbers that could drift apart:
`editionThemeCssVars` emits it as `--theme-page-margin-top/right/bottom/
left` custom properties, which `.page main`'s own `padding` rule consumes
(with today's literal `120px 90px 40px 60px` as the CSS fallback, so an
old build or a theme that never set `pageMargins` renders identically),
and `MissionPage.tsx` reads the SAME `pageMargins` object (via
`getEditionTheme(campaignGame).pageMargins` — `campaignGame` already IS
the resolved theme id, see that prop's own doc comment) to feed
`missionLayout.ts`'s `solveMissionLayout` (`LayoutInput.pageMargins`).
Every existing theme is seeded with exactly today's hardcoded values, so
introducing this field changed nothing visually on its own.

Two things this same field now drives, both documented in
`legend-layout-editor.md`'s "Map free placement" section:

- **`CONTENT_WIDTH`** (`MissionPage.tsx`, the map/legend row's own
  horizontal budget) is derived from `pageMargins.left`/`right` instead of
  a hardcoded per-`PageSize` literal table, so auto-mode sizing and the
  margin box below can never disagree about where the printable area
  actually is.
- **The margin box** (`missionLayout.ts`'s `marginBox`, built from
  `pageMargins` + `pageWidth`/`pageHeight`) is the sole constraint on a
  freely-dragged map(+legend) block or required-tiles diagram
  (`mapPosition`/`diagramPosition`) — a free block may overlap the
  mission text/columns freely, but must stay inside this box, which is
  what actually keeps it clear of the ribbon.


## Ribbon side (`Campaign.ribbonSide`)

`Campaign.ribbonSide?: 'alternate' | 'right' | 'left'` (types.ts `RibbonSide`). Edited under **Campaign Settings > Layout & display**
(`AppSettingsPanel.tsx` `AppSettingsFields`, select "Side ribbon position", id `app-settings-ribbon-side`, en/es/fr `appSettings.ribbonSide*`),
not the sidebar form: the select reads/writes the CURRENT campaign through `updateCampaignMeta({ ribbonSide })`, so it is
exported with the campaign (unlike the other app settings, which are global and not campaign data).

- `'right'` (default; absent = right): every ribbon on the right, byte-identical to before.
- `'left'`: every sheet has the ribbon on the left with mirrored margins (the cover has no ribbon).
- `'alternate'`: by physical page order, page index 0 keeps the right side, index 1 is on the left, etc.

**Migration (data-model.md tolerance rules).** The previous boolean `ribbonAlternate` is still READ but never written:
`resolveRibbonSide(campaign)` (`ribbonSide.ts`) = valid `ribbonSide`, else `ribbonAlternate === true` ? `'alternate'` :
`'right'` (junk values fall through). `migrateRibbonSide` fills `ribbonSide` from it (leaving the old field in place) and is
applied by `parseCampaignJson` (import) and `loadCampaign` (IndexedDB autosave); `BookletPreview` also resolves through
`resolveRibbonSide`, so a campaign that never went through either path (generator output, example campaign) is still right.

**Page parity** (`ribbonSide.ts`): every printed sheet is counted in booklet order - cover (if enabled, index 0, it has
no ribbon itself), then per mission: its text page(s) (1 + continuation pages when the text flows, see `print.md` "Text
flow"), the own-page main map (if any), one sheet per extra map. `BookletPreview` holds `paginationByMission`
(`{ ownPage, textPages }` reported by each `MissionPage` through `onPagination`, since those decisions live there),
derives each mission's `firstPageIndex` with `missionFirstPageIndexes(campaign, ownPage, textPages)`, and passes it plus
`ribbonSide` down. `MissionPage` gives continuation page `k` index `firstPageIndex + k`, the own-page map
`firstPageIndex + textPages`, and extra map `i` `firstPageIndex + textPages + (ownPage ? 1 : 0) + i`.
`ribbonOnLeft(index, side)`: `'left'` always, `'alternate'` when `index % 2 === 1`, else false. The first render after a
pagination change re-numbers one pass later (one extra render).

**What mirrors on a left-ribbon page**: `Page` gets `ribbonLeft` (class `.ribbon-left`, which swaps `.page main`'s
left/right padding from the same `--theme-page-margin-*` vars); `SideStrip left` adds `.side-strip-left`
(`left: 16pt; right: auto`; text rotation unchanged, still reads bottom-to-top); the solver input uses
`ribbonPageMargins(pageMargins, true)` (left/right swapped; `contentWidth` is unchanged since only the sum matters), so
the margin box behind free map/legend/diagram clamps is mirrored automatically. Stored free positions are page-relative
and not mirrored: clamp-on-read puts them inside the mirrored box on the flipped page (verified by a solver test).
Blood stains and artwork keep their stored coordinates and may sit under the ribbon on a flipped page; that is not
prevented. Print: each page is independent (`break-after: page`), the class/CSS is the same under `@media print`.
Verified in a browser for left / right / alternate (cover + 3 missions, and a 4-sheet flowed mission with `page.pdf()`).

## Page numbers (`Campaign.settings.pageNumbers`)

Optional campaign app setting (stored on the campaign, see `data-model.md`; default ON for new campaigns, OFF-equivalent never assumed: legacy campaigns adopt the last-used value; read via `useCampaignSetting('pageNumbers')`), two-option Off/On toggle switch (the shared `.toggle-switch page-size-toggle` markup, `role="switch"`, `appSettings.pageNumbersOff/On`) in `AppSettingsPanel`,
`appSettings.pageNumbers` en/es/fr). Every `SideStrip` call site now also gets `pageIndex` (the same 0-based booklet index
used for `ribbonOnLeft`: `firstPageIndex`, `+ k` for continuation pages, `+ textPages` for the own-page map,
`+ textPages + (ownPage ? 1 : 0) + i` for extra maps - `ExtraMapPage` takes it as a prop). `SideStrip` reads the setting
itself and, when on, renders `<div class="page-number">{pageIndex + 1}</div>` inside the strip; off = no extra DOM. The cover
counts as page 1 when enabled (it has no ribbon, so no number). `bookletPageNumbers` (`ribbonSide.ts`) is the pure,
unit-tested statement of the sequence (consecutive, no gaps/duplicates).

Placement: `.side-strip` is `top: -100px; height: 100%`, so its ragged end is always 100px above the page bottom - that
free band is where the number lives. `.page-number` is `position: absolute; top: 100%` of the strip (so it follows the
ribbon on left or right pages), full strip width, centred, Interstate 900 condensed, black, `z-index: 2` (above
placed blood stains/artwork). The same CSS applies on screen and in `@media print` (verified with print emulation). It
sits in the margin column, never over page content.

Size rule (matches the user's reference): the ribbon is 46pt (~61px) wide; digit cap height ~= 0.6x that width and the
gap below the ribbon's ragged end ~= 0.4x. Interstate 900 condensed has ~0.72 cap-height, so `font-size: 29pt` (~27.6pt
caps) with `margin-top: 6pt` (line-height 1 adds the rest of the gap). Measured in the browser: cap/ribbon = 0.60, gap
0.36; two digits ("11") span ~half the ribbon width, so they fit comfortably. Rescale font-size if the ribbon width changes. Not browser-verified on a flowed continuation page (same code path).

## Ribbon colour (`Campaign.ribbonColor`)

Optional uppercase `#RRGGBB` string on `Campaign` (`data/types.ts`, no `schemaVersion` bump, loose import). Edited via
`RibbonColorField` (`src/components/campaign/RibbonColorField.tsx`) in `CampaignSettingsForm`: expansion palette swatches
(`RIBBON_PALETTE` in `src/data/ribbonColor.ts`), native `<input type="color">`, validated hex text input (`normalizeHex`),
and a `↺` reset button when set. `undefined` (or an invalid stored value, via `resolveRibbonColor`) means the theme
default with **no SVG recolouring and no extra custom properties**, so default/legacy campaigns stay byte-identical.

- **Data-URL SVG recolouring** (`src/data/recolorSvg.ts`, `src/components/booklet/useRibbonColorVars.ts`): keeps the
  vector CSS-background pipeline by fetching `side_strip.svg` and `cover_warning_strip.svg` via `cssAssetUrl()`, replacing
  their single declared `fill:<value>` (`EditionTheme.ribbonSourceFills`), and injecting `data:image/svg+xml;charset=utf-8,…`
  URLs into `--theme-side-strip-image` and `--theme-cover-warning-image` (spread after `editionThemeCssVars` in
  `BookletPreview.tsx`). `recolorSvgText` returns `null` unless the source fill matches **exactly once**, falling back to
  the original URL with a warning; `recolorSvg.test.ts` guards every theme's SVGs against re-export drift.
- **Stain contrast rule** (`ribbonStainColor` in `ribbonColor.ts`): keeps the theme accent (`#CD3E20`) when unset or when
  WCAG contrast against the ribbon colour is `>= 2.5` (default yellow `#FFCC01` is ~3.2); otherwise switches
  `--theme-ribbon-stain-color` (consumed by `.side-strip .bullet`) to `#FFFFFF`. `--theme-cover-accent` drives
  `.cover-author-tag .by`.
- **Print wait**: `src/pdf/printBooklet.ts` awaits `whenRecolorsSettled()` plus two `requestAnimationFrame`s before
  `document.fonts.ready`/`waitForImages`, because `waitForImages` only covers `<img>` elements, not CSS backgrounds.
- **Out of scope**: ribbon text and page numbers stay black; legend triangles (`legend_triangle.svg`), the map placeholder
  button, and app chrome (`--sb-yellow`) stay yellow.
