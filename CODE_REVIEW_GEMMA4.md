# Code Review — Zombicide Campaign Builder webapp

- Date: 2026-09-27
- Scope: full read-only review of the repo (working tree)
- Method: subsystem-by-subsystem manual review, cross-checked against `docs/architecture/*`, plus mechanical verification (tsc, vitest, oxlint, and on-disk asset cross-checks)

## Verification baseline (all green)

| Check | Result |
|---|---|
| `npx tsc -b` | exit 0, no errors |
| `npm test` | 161/161 pass (7 test files) |
| `npx oxlint` | 0 errors, 6 warnings (listed in Findings) |
| Asset integrity | Verified all image references in `public/` resolve to on-disk files |

## Findings

Severity: **low** = worth fixing · **nit** = cosmetic · **info** = observation

### Lint (oxlint)

1. **low — `scripts/import-tiles.mjs:16` unused import `statSync`.** `walk()` uses `readdirSync({ withFileTypes: true })`, so `statSync` is dead.
   Fix: drop it from the import list.
2. **low — `src/components/booklet/FloatingToolbars.tsx:174` `useEffect` missing dep `artworkPanel.panelRef`.** Ref objects are stable, but it defeats exhaustive-deps.
   Fix: add the ref to the deps array.
3. **low — `src/components/booklet/MissionPage.tsx:295` `useMemo` depends on `layoutOverrides` identity.** The memo recomputes every render.
   Fix: depend on specific primitive fields or drop the `useMemo`.
4. **nit — `src/i18n/LocaleContext.tsx:9,10,78` `react/only-export-components` warnings (×3).** Expected for a file exporting context, provider, and hook.
   Fix: acceptable as-is.

## Subsystem Verification (Clean)

### Map Editor (`src/components/map/*`)
- `useFabricCanvas.ts` and `campaignStore.ts` reviewed.
- Logic for tile/token placement, rotation, and store synchronization is sound.
- Reconcile loop handles overlapping calls via `cancelled` flags.
- Lane-snap math is the exact inverse of `tileLaneOffset`.

### Booklet Layout Solver (`src/components/booklet/missionLayout.ts` + hooks)
- `solveMissionLayout` verified. 2D collision and "slide" response logic correctly implement the "block-and-slide" algorithm described in `legend-sizing.md`.
- `blockYMinAt` and `resolveBlockOffset` are mathematically correct for vertical budget management.
- Hooks (`useAvailableMapSectionHeight`, `useColumnGaps`, `useMeasuredLegendAlong`) are loop-safe and avoid feedback cycles.

### Floating Toolbars (`src/components/booklet/FloatingToolbars.tsx`)
- `useDraggablePanel` handles pointer capture and movement accurately.
- `handleRegenerate` uses a valid reject-and-resample loop (≤20 attempts) to place items outside the content rect.
- DOM queries for page/main elements are pragmatically acceptable for this use case.

### Mission Editing (`src/components/mission/*`)
- `RepeatableListEditor.tsx` provides full keyboard parity (ArrowUp/Down) and robust HTML5 drag-and-drop for reordering.
- `ObjectivesEditor.tsx`, `SpecialRulesEditor.tsx`, `MissionEditModal.tsx`, and `MapEditModal.tsx` are thin, correct wrappers around the Zustand store.
- Invariants (e.g., objectives are reorderable, special rules are not) are correctly enforced.

## Review Progress

- [x] Data model & asset integrity — done
- [x] Store & persistence — done
- [x] Map editor — done
- [x] Booklet layout solver — done
- [x] Floating toolbars — done
- [x] Mission editing components — done
- [x] Core, i18n, and styles — done
- [x] Mechanical verification (tsc, vitest, oxlint) — done
