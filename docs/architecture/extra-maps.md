# Additional maps (`Mission.extraMaps`)

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

A mission has a main map plus optional additional maps: separate boards with no connection or line of sight to the
others, played at the same time by a split group (like the official WM30 "A New Dawn - Part IV"). There is NO concept
of floors/levels: a building with an upper storey is drawn as two zones with one tile of gap on the main map. (An earlier
version had "floors" linked by Trapdoors, a `kind: 'floor' | 'map'` field and a floor generator; all removed.)

## Data model

```ts
interface ExtraMap {
  id: string; label: string; map: MapState;
  layout?: MissionLayoutOverrides;   // own layout overrides (same semantics as Mission.layout)
  legendPosition?: LegendPosition;   // own legend side (default 'auto')
}
// on Mission:
extraMaps?: ExtraMap[];   // maps after the main one, in print order
mapLabel?: string;        // main map's caption (default: translated "Map 1")
```

`Mission.map` stays the first/main map, so every existing consumer (generator, thumbnails, sidebar, example campaign)
keeps working unchanged. Read with `missionExtraMaps(mission)`; no `schemaVersion` bump; import/export is the loose cast,
so old JSON loads as-is and a mission with no extra maps exports without the keys (`removeMap` of the last extra map
deletes `extraMaps` and `mapLabel`). **Old saves** may carry `kind: 'floor' | 'map'` on an extra map: the field is not in
the type and is simply ignored (it stays in the object until `cloneExtraMaps` drops it).

Helpers in `src/data/extraMaps.ts`: `missionExtraMaps`, `mapById(mission, mapId?)`, `missionMaps` (main first, as
`MapRef { id: string | null, label, map }`), `cloneExtraMaps(extraMaps, newId)` (deep copy with fresh ids, drops legacy
`kind`; for a future "duplicate mission"), `missionPageCount`, and `layoutTarget(mission, mapId?)` -> `{ layout,
legendPosition }` (the mission's for the main map, the extra map's for an extra; unknown id -> empty defaults, read-only
view). Layout is per map: `Mission.layout`/`legendPosition` belong to the main map, each `ExtraMap` has its own
`layout`/`legendPosition` (legend side/size/free position, map scale/offset/position). The map slot (`arrangement.map`, formerly `mapOwnPage`) is main-map-only (extra maps always get their own page). Diagram overrides
(`diagramPlacement`/`diagramPosition`) live in the extra's own `layout`. Both fields are optional, no
`schemaVersion` bump (`data-model.md`).

Labels: a blank label shows the translated default `maps.mapN` ("Map {n}"): main = Map 1, extras = Map 2, Map 3... by
position (so reordering renumbers blank ones). The editor adds maps with a blank label; the generator and the library
store explicit labels ("Map 2", "Catacombs"...).

## Map name captions (`MapCaption`, `mapCaptionVisible`)

One shared look (`src/components/booklet/MapCaption.tsx`), and the caption RIDES ON THE MAP: `MapCaption` is passed to
`MapDiagramView` as its `caption` prop and rendered as an absolutely positioned child of `.map-diagram` (`.map-caption-float`,
left edge = the map's left edge, 4px gap), so it follows the map in every placement (auto, centred, manual flow offset, free
`mapPosition`, beside the text, extra pages, live while dragging in `MissionLayoutEditor`; same DOM for print).
**Side rule** (`mapCaptionBelow(hasLegend, legendPosition, legendPlacement)`): the caption sits on the side of the map OPPOSITE an
attached legend. Attached `top` legend: BELOW the map (`top: calc(100% + 4px)`, via `.map-and-legend.caption-below`, set by
`MapLegendBlock`). Everything else (legend bottom/left/right, no or disabled legend, detached legend `legendPlacement === 'free'`):
ABOVE (`bottom: calc(100% + 4px)`). `variant="inline"` = 18px / 10pt bold (map shares the page with text);
`variant="page"` = 28px / 13pt (map-only pages). Space is reserved by an in-flow `MapCaptionSpacer` on the caption's side of the
block (above: after the 'above' diagram, before `.map-and-legend`; below: after it), `INLINE_CAPTION_HEIGHT` 18px subtracted from the
solver's `availableHeight` (or `OWN_PAGE_HEADER_HEIGHT` 28px on map-only pages), so the height budget is the same either way.
Drag bounds: `LayoutInput.mapCaptionClearance` (`mapCaptionClearance(visible, variant)` = height + 4) is split by the solver: caption
ABOVE = it is added to the map element's `BlockElement.captionClearance` (`blockYMinAt` stops the map rising until its caption clears
the text) and the free `mapPosition.y` min is `marginBox.top + clearance`; caption BELOW = no top clearance (the legend/map elements
carry none) and the free `mapPosition.y` max is `marginBox.bottom - blockHeight - clearance`, so the caption cannot pass the printable
bottom. `mapOffsetYMax` is unchanged (the budget already excludes the caption height). A free-placed map may still be dropped over
text (by design), the caption goes with it. Visibility per map: `Mission.mapLabelVisible?` (main) / `ExtraMap.labelVisible?` (extras):
`undefined` = auto (main shown only when the mission has extra maps; extras always shown), `true` = always (even a
single-map mission, text `mapLabel || "Map 1"`), `false` = hidden (no header, the 28px/18px budget is reclaimed so the map
can grow). `mapCaptionVisible(mission, mapId?)` in `extraMaps.ts` is the single reader. Store:
`setMapLabelVisible(missionId, mapId | null, visible)`; `setLegendEnabled(missionId, mapId | null, enabled)` and `setDiagramEnabled(missionId, mapId | null, enabled)` likewise for the legend and diagram. Editor: an eye button (`data-testid="map-name-toggle"`,
`aria-pressed`, slashed when hidden) on the active tab in `MapTabs`, next to the rename pencil. No schema bump; old saves
read as auto.

## Store API (`campaignStore.ts`)

`mapId` is `null`/omitted for the main map, else an `ExtraMap.id`.

- `addMap(missionId, label?: string, map?: MapState): string` - new map id (`''` if no such mission)
- `removeMap(missionId, mapId: string): void`
- `renameMap(missionId, mapId: string | null, label: string): void` (null renames the main map via `mapLabel`; blank = default)
- `reorderMap(missionId, mapId: string, direction: -1 | 1): void` (extras only)
- `moveMap(missionId, mapId: string, toIndex: number): void` (extras only, index among the extras, clamped; used by tab dragging)
- `setExtraMap(missionId, mapId: string | null, map: MapState): void` (replaces a whole MapState; null = main map)
- Every existing map action takes an optional trailing `mapId`: `addTile(missionId, name, gridX?, gridY?, mapId?)`,
  `updateTilePosition(..., subLane?, mapId?)`, `removeTile`, `addToken(missionId, name, x?, y?, mapId?)`,
  `updateTokenTransform(missionId, id, patch, mapId?)`, `bringTokenToFront`, `removeToken`, `clearMap`, `addSector`,
  `renameSector`, `removeSector`, `paintSectorCell`, `setSectorLabelPosition`.

Layout actions take the same optional trailing `mapId`: `updateMissionLayout(missionId, patch, mapId?)`,
`resetMissionLayout(missionId, mapId?)` (clears that map's `layout` and sets its `legendPosition` to `'auto'`) and
`setLegendPosition(missionId, pos, mapId?)`. They route to the extra map when `mapId` is set (no-op for an unknown id)
and to the mission otherwise; the shared `layoutTarget` helper is the read side.

There is no undo history in the store, so nothing extra there; autosave watches the whole campaign.

## Editor (`MapTabs.tsx`, `.map-tabs` in `editor.css`)

A real tab strip between the modal header and the editor body: the active tab is white like the panel below and overlaps
the strip's bottom rule (no bottom border, 4px yellow top accent), inactive tabs are muted grey; Overpass caps like the
tile-picker tabs. `role="tablist"` / `role="tab"` / `aria-selected`, roving `tabIndex`; Left/Right/Home/End move between
tabs, Alt+Left/Right reorders the focused extra map, F2 renames. A trailing dashed "+" button ("Add map") adds a
blank-labelled map and selects it. A mission with only the main map still shows "Map 1" + "+".
- Rename in place: double-click the label, or the small pencil on the active tab; the label becomes an input
  (Enter/blur saves, Esc cancels; typing the default name or nothing stores a blank label). The main map is renamable too.
- Delete: a small x on each EXTRA map's tab -> `ConfirmModal` through `dialogStore.confirm` ("Delete map 'Map 2'?").
- Reorder: extra tabs are `draggable`; dropping on another extra tab calls `moveMap` (yellow inset marker on the drop target).
- Many tabs: `.map-tabs-scroll` scrolls horizontally (thin scrollbar), the "+" stays pinned after it; the active tab is
  scrolled into view. Delete/Backspace on a focused tab `stopPropagation`s so the editor's delete-selected-tile shortcut
  (a window listener) does not fire.
- Footer **Clear**, **Reset layout** and **Autosize legend** act on the selected tab's map (`ResetLayoutButton`/
  `AutosizeLegendButton` take `mapId`). The own-page select is hidden for extra maps (they always get their own page); the
  diagram on/off toggle is per map (`ExtraMap.diagramEnabled`, `mapDiagramEnabled(mission, mapId?)`,
  `setDiagramEnabled(missionId, mapId | null, enabled)`; main = `Mission.diagramEnabled`); the legend on/off toggle is per map
  (`ExtraMap.legendEnabled`, read by `mapLegendEnabled(mission, mapId?)` in `extraMaps.ts`, written by
  `setLegendEnabled(missionId, mapId | null, enabled)`; main map = `Mission.legendEnabled`). Old saves with the mission
  legend disabled now show extra maps' legends (no migration, no schemaVersion bump).
- Footer **Clear** clears only the selected map. Clicking an extra map's page in the booklet opens the editor on it
  (`onEditMap(missionId, mapId?)`, `AppShell.mapModalMapId`). `MapEditor` is keyed by map so each gets a fresh Fabric
  canvas. See `map-editor.md`, `modals.md`.

## Booklet / print

`MissionPage` renders its normal page(s) (text page, plus the main map's own page if `decideMapOwnPage` says so), then one
`ExtraMapPage` per extra map. An extra page is a `.mission-page-row` (same `data-mission-id`, plus `data-map-page`,
`data-map-id`) with a `.map-page-header` ("Mission name - Map label"), the map and its own `TokenLegendBox` (that map's
tokens/sectors, honouring the extra's own `legendEnabled`). Its size comes from `solveMissionLayout` with the own-page budget
(page height - margins - `OWN_PAGE_HEADER_HEIGHT`), with the map's own required-tiles diagram (computed from the extra's tiles like
`MissionPage`: `diagramCols/Rows` gated on `mapDiagramEnabled`, `inlineRectNative`; placed 'above'/'beside'/'inline'/'free' by the
solver, dragged via the layout editor with `mapId`), with the extra map's own `layout` overrides and
`legendPosition` (auto when unset). Extra maps always get their own page. `ExtraMapPage` runs the full layout editor
(`useMissionLayoutEditor({ mapId: extra.id, ... })`: map resize/move, legend resize/move/unsnap, free legend) and renders
through the shared `MapLegendBlock`/`FreeLegend`, with its own `useMeasuredLegendAlong` measurement; see
`legend-layout-editor.md`. The map in flow is now centred like the main map (`marginLeft: layout.mapOffsetX`, auto right
margin) instead of being left-aligned. The main map's caption follows "Map name captions" above. "Material needed"
lists every map's tiles (main first); each extra map has its own diagram on its page. Each sheet has the side strip;
nothing numbers pages, so no counter changed. `contentWidthFor` lives in `missionLayout.ts`. A 2x1 map fills the content
width and a 1x2 map the page height (the scale is not capped at native size).

## Generator

The random generator makes separate maps ("Split Up" missions): see "Separate maps" in `mission-generator.md`
(`src/generator/splitMaps.ts`, settings `splitShare` / `splitMaps`).

## Library missions with a second map

wm-28 (main "Ground Floor", second "First Floor"), wm-30 (main "Map 1", second "Map 2") and wm-47 (main "Bastille", second
"Catacombs") are imported from the curated library with `extraMaps` (printed labels kept, no `kind`) and their per-map
tokens when the wizard's library-tokens setting is on. See "Extra maps" in `mission-generator.md`. Checked in the browser:
WM30 prints a text page + "Map 1" page + "Map 2" page, each with its own legend.

## Not done / limits

- Thumbnails (sidebar, generator `MapThumbnail`) and the generator's analysis show the main map only.
- Blood stains/artwork can be placed on extra map pages too (`BloodStain.page`/`PlacedArtwork.page` = `'extra-<id>'`, see `blood-stains.md`); `removeMap` deletes them with the map.
- Example campaign: M3 has a second map, "Radio Tower" (see `example-campaign.md`).

Update: the extra map page header is now just the map label (no mission name); the budget is still
`OWN_PAGE_HEADER_HEIGHT` (28px) since an extra map always has a caption. The main map's own page shows `mapLabel || "Map 1"` as
caption when extra maps exist, otherwise no header. Ribbon side per sheet: `ExtraMapPage` takes `ribbonLeft`.

Ribbon index of an extra map page: `firstPageIndex + textPages + (ownPage ? 1 : 0) + extraPageCount + i` (continuation text pages and the mission's extra page(s) come BEFORE the extra maps, see `print.md` "Sheet order"); ribbon side from `Campaign.ribbonSide`.
