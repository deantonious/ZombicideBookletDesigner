# Testing approach

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

Permanent test suite is `vitest` unit tests only — pure-function/store-logic
coverage, no DOM. 174 tests across 7 files:
- `store/campaignStore.test.ts` — store actions
- `components/map/tileDiagram.test.ts` — tile-bounds/diagram math,
  `resolveLegendPosition`, and the `getMapEdgeSpans`/`getTileSubCells`
  edge-flush span geometry (see `legend-sizing.md`), plus the half-cell
  suite (`tileRect`/`tileOverlaps`, chips, clamp, empty rect, outline)
- `components/booklet/missionLayout.test.ts` — `solveMissionLayout`'s scale
  scan, legend sizing/clamping (`solveLegendBox`/`fitLegend`), the
  edge-span-cap regression test (postage-stamp map bug, see
  `legend-sizing.md`), and the `'legend pinning'` suite (an auto legend still
  recolumns with `mapScale`; a pinned one never does, whether the map is
  moved or resized; a pinned legend's fixed footprint lowers `maxMapScale`;
  moving the map is bounded by a pinned legend's actual width; and
  `mapOffsetYMax` accounts for a pinned legend taller than the map)
- `data/tileMetadata.test.ts` — `rotatedRoadEdges`
- `data/exampleCampaign.test.ts` — regression test asserting every mission's
  tile layout has no mismatched road edges (see `example-campaign.md`)
- `i18n/locales.test.ts` — locale key parity across `en`/`es`/`fr`

There is **no permanent Playwright/e2e suite** in this repo by design (kept out of
`package.json` deps) — during development, UI changes were verified with
disposable Playwright scripts:

1. `npm install -D playwright` (+ `npx playwright install chromium` once,
   binary is cached globally after that)
2. A dev-only debug hook is wired up in `main.tsx`:
   `if (import.meta.env.DEV) window.__campaignStore = useCampaignStore` —
   tree-shaken out of production builds, but lets a Playwright script drive
   the store directly (`page.evaluate(() => window.__campaignStore.getState().addMission())`)
   instead of clicking through forms for setup.
3. Write a throwaway `.mjs` script using `chromium.launch()`, exercise the
   flow, screenshot/assert, `console.log` findings.
4. **Delete the script(s) and `npm uninstall playwright` when done** — don't
   leave these lying around or in `package.json`.

This caught several real bugs during development that type-checking/lint
alone would not have (the `useFabricCanvas` dependency-array bug in `map-editor.md`; a
48MB-vs-1MB size regression from choosing PNG in the since-removed
html2canvas-based PDF export; the side-strip rendering upside-down
specifically under html2canvas; a dragged floating toolbar panel rendering
invisibly behind a page due to a stacking-context z-index gap) — prefer this
over trusting "it type-checks" for any change touching Fabric.js or print
CSS.
