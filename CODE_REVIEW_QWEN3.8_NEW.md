# Code Review — Qwen3.8 (full project)

Independent full-project code review. Existing review files (CODE_REVIEW_QWEN3.8.md,
CODE_REVIEW_GEMMA4.md) were intentionally NOT read to keep this review independent.

Status: **complete** — all sections written, verification run.

## Progress log

- [x] Surveyed project structure and config
- [x] Data model, store, persistence
- [x] Map editor (Fabric canvas)
- [x] Legend layout / sizing / print (missionLayout.ts read in full)
- [x] Components (modals, toolbars, overlays)
- [x] Scripts, tests, docs consistency
- [x] Lint / typecheck / tests (`npm run verify` all green; 17 lint warnings assessed in §6)
- [x] Final write-up (§7)

## 0. Project overview

| | |
|---|---|
| Stack | React 19 + TypeScript (strict) + Vite 8, Zustand 5 + immer, Fabric.js 7, idb-keyval, nanoid |
| Source size | ~22k lines total; largest files: `gameManifest.generated.ts` (3205, generated), `missionLayout.test.ts` (2179), `missionLayout.ts` (1917), `editor.css` (1519), `print.css` (1085), `MissionLayoutEditor.tsx` (1072) |
| Testing | vitest unit tests (7 test files, no component-test framework), disposable Playwright script workflow for browser checks |
| Lint | oxlint (`.oxlintrc.json`) |
| Output | `window.print()` only (no PDF lib) |

## 1. Data model, store, persistence

Reviewed: `src/data/types.ts`, `src/data/factories.ts`, `src/store/campaignStore.ts`,
`src/store/persistence.ts`, `src/store/importExport.ts`, `src/store/dialogStore.ts`,
`src/store/appSettingsStore.ts`, `src/main.tsx`, `src/App.tsx`.

Findings:

- **[Low] `parseCampaignJson` validation is shallow** (`src/store/importExport.ts`).
  It checks `schemaVersion` and that `missions` is an array, then hands the raw
  object to the store with no per-mission normalization. A corrupt or hand-crafted
  export (e.g. a mission missing `objectives`, `tiles`, or `map`) can crash the
  app later on a plain `mission.objectives.push` / `mission.tiles.map` once the
  store or a component acts on it. Recommended: a `sanitizeCampaign` pass that
  fills missing collections with `[]` and drops malformed entries (with a
  console warning) before `setCampaign`.
- **[Low] Autosave subscribes to the whole store** (`src/store/persistence.ts`).
  `useCampaignStore.subscribe(...)` without a selector re-persists (debounced
  500 ms → `idbSet` of the full campaign) after *any* state change, including
  ephemeral UI state (selection, add-mode, dialog state) if it lives in the
  same store slice. Wasteful writes to IndexedDB. If the campaign and UI state
  share one store, consider a selector/`subscribeWithSelector` on just the
  campaign data.
- **[Nit] `stopAutosave` doesn't clear the pending debounce timer.** Mostly
  harmless (the final save still lands), but a change made just before stop can
  be written after the caller believes autosave is off.
- **[Info] `updateTilePosition` `subLane?: -1 | 0 | 1`** — `undefined` means
  "keep the existing lane"; there is no explicit "clear lane" path. 0 is the
  default so this is semantically fine, but worth a comment.
- **[Info] `addTile` performs no duplicate check** — the same tile type can be
  dropped on the same grid cell, producing an overlap with the second tile
  unselectable. The Fabric editor makes this easy to trigger; consider a
  same-cell+type guard or a dedupe on drop.
- **[Info] `TILE_METADATA` / `rotatedRoadEdges`** (`src/data/tileMetadata.ts`)
  are only consumed by tests and `exampleCampaign.test.ts` validation — there is
  no UI feedback about road connectivity when placing tiles. This is a
  documented design choice (see `docs/architecture/tile-road-connectivity.md`);
  flagging only so the intent is visible to future readers.

## 2. Map editor (Fabric canvas)

Reviewed: `src/components/map/useFabricCanvas.ts`, `MapEditor.tsx`,
`tileDiagram.ts`, `TilePicker.tsx`, `useGameSelector.ts`,
`src/data/mapGeometry.ts` (GRID_SIZE=128, MAP_GRID_CELLS=5),
`src/data/tileShapeOverrides.ts` (western-base-10R..12V 1:3), `assetManifest.ts`,
`tileDisplay.ts`, `gameManifest.generated.ts` (head).

Findings:

- **[Info] Asset manifest integrity verified clean.** Cross-checked
  `assetManifest.ts` / `gameManifest.generated.ts` against `public/images`:
  all 84 `ITEM_NAMES` files present; all 78 2e tiles present; all 212
  generated tile ids resolve to files; all 287 generated token entries
  resolve; 2e token-name spot check (39 names) passes (4 apparent misses
  were `%20`-encoded vs literal-space false positives — browser URLs are
  fine). "Duplicate ids" in the generated file are repeated expansion-tab ids
  ("base"/"extras") across games, not real collisions.
- **[Info] StrictMode double-mount is handled** — `startAutosave` guards
  against duplicate subscription (see `persistence.ts`), so the dev-mode
  double effect run is safe.
- **[Info] Tile diagram (`tileDiagram.ts`) is a pure pixel math module**
  (chip grids, bounding boxes, inline-rect probing) with no DOM access; its
  invariants are pinned by `missionLayout.test.ts`-adjacent tests.

## 3. Legend layout / sizing / print — `missionLayout.ts` (read in full, 1917 lines)

Reviewed: `src/components/booklet/missionLayout.ts` end to end (constants,
`resolveLegendGrid`, `fitLegend`/`resolvedLegendAlongLimit`, the scale scan,
pinning, two-pass page-escalation search, BlockFreeSpace 2D model, free
placement).

Findings:

- **[Info] Exceptionally well-documented.** Nearly every non-obvious branch
  carries a "bug this prevents" history comment (feedback loops, the
  "postage stamp" MIN_MAP_RENDER_SIZE collapse class, the all-or-nothing
  legend-floor rule, the X/Y joint `resolveBlockOffset` resolution). This is
  the highest-quality documentation in the repo and makes the module safe to
  change only by reading it first. No issues found on a first pass; the
  algorithm's invariants (auto legend never shrinks the map; pinned legend is a
  fixed box; scan vs render split for the pinned box; two-pass page
  escalation gated on the map bottoming at `sMin`) are all consistently
  implemented.
- **[Low/Watch] Two-pass escalation compares against `sMin + EPS`.**
  `runPlacementSearch(false).scale <= sMin + EPS` triggers the opt-in
  pass-2. If a pass-1 solve lands *just* above the floor (e.g. `sMin + EPS/2`),
  pass-2 is skipped even though the map is effectively at the floor. The EPS
  choice makes this a corner case, but it is the kind of knife-edge the
  rest of the file goes out of its way to avoid. Consider `<= sMin + 2 * EPS`
  or comparing against `sMin * (1 + smallRel)`.
- **[Nit] `bestScaleFor`'s 101-point linear scan** re-runs `evaluate` (which
  calls `fitLegend` → `resolveLegendGrid`) up to 101 × 4 placements × 2 passes
  per solve. It's pure math on small ints and the file documents why binary
  search is unsound (step-function non-monotonicity), so this is a conscious
  cost; noting it because `solveMissionLayout` runs on every render of an
  open mission page.
- **[Info] `maxMapScale` intentionally diverges from `autoCeiling`** in the
  free-placement and upward-shift cases (widened budget / margin box). This is
  documented as deliberate and test-pinned ("moving never changes the size
  ceiling" is the *intended* fix). Not a bug.

## 4. Components (booklet, modals, toolbars, overlays, forms)

Reviewed in full: `MissionPage.tsx` (606), `MissionLayoutEditor.tsx` (1072),
`BookletPreview.tsx`, `CoverPage.tsx`, `Page.tsx`, `SideStrip.tsx`,
`MapDiagramView.tsx`, `TileDiagramView.tsx`, `TokenLegendBox.tsx`,
`FloatingToolbars.tsx`, `BloodStainOverlay.tsx`, `StainSelectionHandles.tsx`,
`ArtworkOverlay.tsx`, `ArtworkSelectionHandles.tsx`, the layout hooks
(`useAvailableMapSectionHeight`, `useColumnGaps`, `useMeasuredLegendAlong`),
all modals (`MissionEditModal`, `MapEditModal`, `ConfirmModal`,
`ChangelogModal`, `AppSettingsModal`, `LicenseModal`), mission/campaign forms
(`MissionEditor`, `MissionSettingsForm`, `ObjectivesEditor`,
`SpecialRulesEditor`, `RepeatableListEditor`, the three toggles,
`ResetLayoutButton`, `AutosizeLegendButton`, `ArtworkPicker`,
`StainTypePicker`, `CampaignSettingsForm`, `CoverPageForm`, `MissionList`),
and layout (`AppShell`, `Toolbar`, `LanguageSelect`, `GameSelectorRow`).

Findings:

- **[Info] Very high overall quality.** The pointer-drag implementations
  (stain/artwork move, rotate, resize, legend/map drag, draggable toolbars,
  title drag) all follow one correct pattern: `setPointerCapture` on the
  element, listeners attached to that same element (so unmount mid-drag
  garbage-collects them with no window-level leak), `e.preventDefault()` +
  `onClick` stopPropagation to kill the synthetic post-drag click, and
  documented reasons for each. `BookletPreview`'s scrollspy correctly writes
  `null` (not "skip") when nothing intersects. `RepeatableListEditor`'s
  keyboard reorder can pass `onReorder(0, -1)`, but `reorderObjective`
  no-ops out-of-range safely (`campaignStore.ts:324-325`, test-pinned).
- **[Nit] Magic `10` in `MissionPage.tsx:532`** — the flow branch renders
  `marginTop: 10 + layout.mapOffsetY`. `MAP_LEGEND_GAP = 10` is exported from
  `missionLayout.ts:11` and used everywhere else for this exact gap; this site
  should import it so the two can't drift.
- **[Nit] `AutosizeLegendButton` still keys off the dead `legendHeight`
  override** (`AutosizeLegendButton.tsx:22-25`). The solver no longer reads
  `overrides.legendHeight` (test-pinned at `missionLayout.test.ts:1561`:
  "the field is no longer read"), yet the button's disabled check treats a
  stale `legendHeight` (only possible from pre-rewrite saves/imports) as
  something to autosize away; clicking then deletes an inert key with no
  visible effect. `MissionLayoutEditor.tsx:899` likewise writes
  `legendHeight: undefined` (harmless — `updateMissionLayout` deletes
  undefined-valued keys — but dead).
- **[Watch] No size limit on uploaded images** — `readFileAsDataUrl`
  (`src/utils/readFileAsDataUrl.ts`) is a bare FileReader with no cap, and both
  upload paths (cover illustration in `CoverPageForm`, custom artwork in
  `FloatingToolbars`) store the result as a data URL *inside the campaign*
  (IndexedDB autosave + JSON export). A multi-MB image bloats every autosave
  write and the export file, and can push the IndexedDB quota. Consider a
  max-bytes check (or downscale) before accepting.
- **[Info] `MissionSettingsForm` numeric fields store `NaN`/`0` when cleared.**
  `Number(e.target.value)` on an emptied input yields `0` (survivors) — the
  `min`/`max` attributes only constrain the spinner, not direct typing.
  Stored `0` survives to print ("0 Survivors"). Clamp or ignore empty input.
- **[Info] `FloatingToolbars.handleRegenerate` can place a stain on top of the
  mission text.** `pickOffset` makes up to 20 random attempts to land outside
  the content rect and, if all fail, silently accepts the last (inside)
  position. Best-effort by design; noted because a busy page can consistently
  produce text-overlapping stains.
- **[Info] `ribbonEdition` has no "revert to inherited" affordance.**
  `CampaignSettingsForm.tsx:58` shows the inherited theme label as the input
  value until an override exists; once set, the only way back to
  theme-following is typing whitespace (which `BookletPreview` trims away —
  documented at `BookletPreview.tsx:82-84`). The first keystroke also stores
  `inheritedLabel + char`, not just `char`. Workable but easy to miss.
- **[Info] Stale html2canvas reference** — `src/pdf/waitForRender.ts:3`
  mentions "html2canvas (PDF export)" although that path was removed
  (`docs/architecture/print.md:8`; no such dependency). The wait itself is
  correct and still needed for native print; only the comment is stale.
- **[Verified] Legend solver constants match the CSS exactly.**
  `COLUMN_WIDTH = 75` = 70px item (`TokenLegendBox.tsx:61`,
  `.token-legend-item { width: 70px }`) + 5px column gap (`print.css:826`
  `gap: 2px 5px`); `LEGEND_CHROME_WIDTH = 37` = 2×2px border + 30px strip +
  2×4px grid padding − one over-counted trailing gap, all re-derived in the
   comment from `print.css`; `ITEM_ROW_HEIGHT = 90` is a measured worst-case
  (4-line wrapped Spanish label) plus conservative slack, documented as an
  estimate by intent. `contentWidthFor` derives its budget from the theme's
  `pageMargins` (single source of truth) rather than a second hardcoded
  table. No drift found.

## 5. Scripts, tests, docs consistency

Reviewed: `scripts/import-tiles.mjs` (563), all 7 test files
(`campaignStore.test.ts`, `missionLayout.test.ts`, `tileDiagram.test.ts`,
`tileMetadata.test.ts`, `exampleCampaign.test.ts`, `text.test.ts`,
`locales.test.ts`), `README.md`, and spot-checked `docs/architecture/`
(18 docs) + `CLAUDE.md`/`AGENTS.md` against the code.

Scripts (`scripts/import-tiles.mjs`):

- **[Info] Well-built one-off pipeline, fully matches its doc.** Every claim
  in `multi-game-tile-catalog.md` verified against the script: the
  `width === 550` tile-vs-token rule (with the histogram rationale and the
  550×198 Western tiles it must not miss), md5 *content*-based dedup with a
  keep-both-and-report path for hash mismatches, `CATEGORY_OVERRIDES` for
  keyword misclassification, AOTD's reversed `R3`→`3R` id normalization, the
  junk/manual-review skip lists (incl. the U+202F narrow-nbsp screenshot
  matched by regex, not literal filename), `--dry-run` that writes nothing,
  and the fail-loud id-collision check before any file is copied. Re-run
  behavior is sane: `data.games` is replaced wholesale (generated),
  `data.tokens.names` is merged (hand-typed 2e names survive).
- **[Nit] No friendly error when `../new_tiles` is missing.** `walk()` →
  `readdirSync` throws a raw ENOENT stack. Documented as machine-specific
  one-off, so low priority; a `fs.existsSync` guard + exit message would be
  kinder on any other machine.
- **[Nit] A corrupt/truncated source PNG silently imports at scale 1.**
  `pngSize()` reads fewer than 24 bytes for a truncated file → 0×0 →
  classified as token → `computeScale` divides by `Math.max(0, 0)` = 0 →
  `Infinity`, clamped to 1 by `Math.min(1, ...)`. The collision check won't
  catch it; the file just lands in `public/images`. Only matters on a
  future re-run.
- **[Info] MD5 is used for dedup only** (not security) — fine.

Tests:

- **[Info] The suite is excellent for what it covers.** 94 tests in
  `missionLayout.test.ts` alone, organized into named regression suites
  (postage-stamp map collapse, two-pass escalation gate, bug 1/2/3
  regressions, legend pinning, 2D BlockFreeSpace, free placement) with
  full-output characterization guards (e.g. exact `getMapOutlineSegments`
  arrays pinning the `getTileSubCells` refactor byte-for-byte).
  `tileDiagram.test.ts` even includes "sanity" assertions that prove a
  fallback case can't start passing for the wrong reason if a constant
  changes. `campaignStore.test.ts` pins cross-mission isolation, atomic
  stain regeneration, selection invariants, and the undefined-deletes-key
  layout semantics. `exampleCampaign.test.ts` checks a real data invariant
  (adjacent tiles agree on road edges). `text.test.ts` is complete for its
  one function.
- **[Info] `locales.test.ts` only checks es/fr key parity against en.** A
  `t('...')` key that exists in *no* locale file renders as the raw key
  (`LocaleContext.resolve` falls back to the key) and no test catches it —
  parity only guards against a translation missing in es/fr. Suggested: a
  test that scans `src/` for `t('a.b.c')` literals and asserts each exists
  in `en.json`.
- **[Info] No component-level tests** (no testing-library in
  `package.json`). Intentional per `testing-approach.md` (logic is unit
  tested; UI verified via disposable Playwright scripts) — acceptable, but
  it means there's no automated guard on e.g. `RepeatableListEditor`'s
  keyboard handlers or `FloatingToolbars`' panel drag math.

Docs consistency:

- **[Verified] Very high consistency.** Spot-checked against code:
  `asset-urls.md`'s rule of thumb holds (zero stray `'/images/` or
  `'/fonts/'` string literals in TS/TSX; `assetUrl()` in
  `assetManifest.ts:3` and `cssAssetUrl()` in `editionThemes.ts:134` exist
  as described); `print.md` matches the implementation exactly
  (single render path, `waitForImages` + `document.fonts.ready` before
  `window.print()` in `Toolbar`, `.no-print` on the toolbars anchor,
  sidebar layout); `multi-game-tile-catalog.md` matches the script,
  `tileShapeOverrides.ts` (exact 1/3, six Western tiles), `tileDisplay.ts`
  (prefix-strip by known slug lengths), and `TilePicker`'s two-level tabs +
  `localStorage['zc-last-game']`; `data-model.md`'s loose-cast tolerance
  matches `importExport.ts` (this is the documented rationale behind the
  §1 shallow-validation finding); `README.md` commands match
  `package.json` (`dev`/`test`/`lint`/`build`/`verify`/`import-tiles`).
  `CLAUDE.md` is a one-line `@AGENTS.md` import stub — the docs'
  `../../CLAUDE.md` links land on it deliberately; not a defect.
- **[Nit] README slightly overstates Randomize.** It says Randomize scatters
  stains "avoiding the mission's own text and map so nothing gets covered",
  but `FloatingToolbars.pickOffset` (lines 283–300) is best-effort: up to 20
  random attempts, testing only the stain's *center* (not its 48–80px box)
  against the `main` content rect, and accepting the last inside-content
  position if all 20 fail. Fine in practice on normal pages; on a dense
  page a stain can still cover text. Wording or a couple of extra attempts
  would close the gap.

## 6. Verification (lint / typecheck / tests)

`npm run verify` (`tsc -b && oxlint --quiet -f agent && vitest run`):
**all green** — TypeScript strict build clean, oxlint quiet-pass,
**161/161 tests passing in 7 files, ~3.7 s**.

`npm run lint` (no `--quiet`, surfaces warnings): **0 errors, 17 warnings**,
all assessed individually:

- **[Nit] `scripts/import-tiles.mjs:16` — `statSync` imported but never
  used.** The only concrete dead code found in the entire review.
- **[Nit] `MissionPage.tsx:204` — `react-hooks(exhaustive-deps)`: the
  `layoutInput` useMemo depends on `layoutOverrides`
  (`mission.layout ?? {}`), which is a fresh object every render for any
  mission without manual overrides (the common case). Both the `layoutInput`
  and `layout` memos are therefore defeated and `solveMissionLayout` runs on
  every `MissionPage` render — including unrelated re-renders (stain
  selection, add-mode). Perf-only; the solver is fast enough that nothing is
  visibly slow, but the memo is dead weight in the common case. One-line fix:
  `useMemo(() => mission.layout ?? {}, [mission.layout])`.
- **[Info] `FloatingToolbars.tsx:317–357` — `react(refs)` "cannot access refs
  during render" ×10: false positives.** The flagged accesses are
  `ref={panel.panelRef}` (standard ref-object prop passing) and
  `.className` / `.style` / `.onDragHandlePointerDown` (plain values from the
  hook's return). No `.current` is read during render — only inside event
  handlers and the ResizeObserver effect (lines 51, 62, 71, 174). Safe to
  ignore.
- **[Info] `FloatingToolbars.tsx:174` — `exhaustive-deps` missing
  `artworkPanel.panelRef` in the ResizeObserver effect.** The ref is stable
  (the parent's `useRef` passed through `useDraggablePanel` and returned
  unchanged), so omitting it is safe; `[activeMissionId]` exists to re-run on
  the null→non-null panel-mount transition (early return at line 311).
  Intentional, commented.
- **[Info] `MissionLayoutEditor.tsx:329` — `layoutRef.current = layout`
  writes a ref during render.** This is the deliberate "latest value" ref
  pattern, exhaustively justified at lines 313–327 (drag handlers read live
  clamp bounds every frame; anchors stay captured at pointerdown). A
  documented anti-pattern choice, not a defect.
- **[Info] `LocaleContext.tsx:9,10,78` — `react(only-export-components)`.**
  Fast-refresh style warning for the i18n module exporting constants + hook +
  provider. Standard pattern; no runtime effect.

Net: zero type errors, zero test failures, zero lint errors; every warning is
a false positive, a documented deliberate pattern, or one of the two trivial
concrete items above (dead import, defeated memo).

## 7. Final summary

### Severity roll-up

| Severity | Count | Items |
|---|---|---|
| Critical / High | 0 | — |
| Low | 2 | shallow `parseCampaignJson` validation (§1); whole-store autosave subscription (§1) |
| Low/Watch | 1 | two-pass escalation `sMin + EPS` knife-edge (§3) |
| Watch | 1 | no size limit on uploaded images (§4) |
| Nit | 9 | `stopAutosave` debounce timer (§1); `bestScaleFor` 101-pt scan cost (§3); magic `10` vs `MAP_LEGEND_GAP` (§4); dead `legendHeight` in `AutosizeLegendButton` (§4); `import-tiles` ENOENT (§5); `import-tiles` corrupt-PNG scale (§5); README "Randomize" overstatement (§5); unused `statSync` import (§6); defeated `layoutInput`/`layout` memos (§6) |
| Info | 22 | design-choice / behavior notes (verified safe or intended) |
| Verified clean | 3 | asset manifest ↔ `public/` integrity (§2); legend constants ↔ CSS (§4); docs ↔ code consistency (§5) |

### Overall assessment

This is an unusually high-quality codebase for its size (~22k lines). The
most striking property is documentation: hard-won bug histories are written
at the exact code sites they protect (the legend solver is the standout —
1917 lines, nearly every branch annotated with the regression it prevents,
and all constants re-derived from the CSS they model). The pointer-drag
pattern is uniform and leak-free across every interactive surface; the test
suite (161 tests) pins real invariants, not coverage theater; and the
architecture docs match the code on every spot check.

No correctness defects were found. Everything that does warrant attention is
robustness/perf hardening on edge inputs, listed below in order of value:

1. **`sanitizeCampaign` on import** (Low) — the only plausible crash path in
   the app: a hand-edited/corrupt export with a missing `objectives`/`tiles`/
   `map` array. Fill missing collections with `[]`, drop malformed entries
   with a console warning.
2. **Cap or downscale uploaded images** (Watch) — data URLs live inside the
   campaign, so one 5 MB screenshot bloats every IndexedDB autosave and the
   export JSON, and can exhaust quota.
3. **Selector-scoped autosave** (Low) — subscribe to the campaign slice only,
   not the whole store, so selection/add-mode churn doesn't rewrite IndexedDB.
4. **One-line hygiene** — remove `statSync` (`import-tiles.mjs:16`); memoize
   `mission.layout ?? {}` (`MissionPage.tsx:204`); import `MAP_LEGEND_GAP`
   (`MissionPage.tsx:532`).
5. **Optional hardening** — a test collecting `t('...')` literals from
   `src/` and asserting each key exists in `en.json` (closes the only real
   test gap); a friendly error in `import-tiles.mjs` when `../new_tiles` is
   missing; `sMin + 2 * EPS` for the escalation gate; a "revert to inherited"
   affordance for `ribbonEdition`.
