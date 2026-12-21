# Data flow

_Part of the architecture docs indexed in [`CLAUDE.md`](../../CLAUDE.md)._

`Campaign { schemaVersion, id, title, edition, pageSize, missions[] }`.
Each `Mission` owns its own `objectives[]`, `specialRules[]`,
`map: { tiles[], tokens[] }`, `bloodStains[]`, `legendPosition`. The store
(`src/store/campaignStore.ts`) is the single source of truth everywhere —
the map canvas, the booklet preview, and both edit modals all read/write the
same mission objects, so they never drift out of sync with each other.

Multiple campaigns are stored in IndexedDB (`zc-campaign:<id>`, `zc-campaign-index`,
and `zc-active-campaign`). The `Campaign` shape and `schemaVersion` are unchanged —
library metadata (`createdAt`, `updatedAt`, `missionCount`, `coverThumb`) lives
only in the index. See [`campaign-library.md`](campaign-library.md).

`schemaVersion` has never been bumped even though fields were added/removed
during development (e.g. `includeBoxInsertPage` was added then later
removed entirely; `legendPosition` was added later still; `Mission.artworks`
and `Campaign.customArtworks` later still; `Mission.layout.mapPosition`
later still, mirroring `diagramPosition`'s existing tolerance — see
`legend-layout-editor.md`'s "Map free placement" section) —
`importExport.ts` does a loose cast, not strict schema validation, so
stray/missing keys in an old exported JSON are silently tolerated. Any code
reading a field added after the initial release must treat it as possibly
`undefined` at runtime even though the TS type says otherwise (see
`resolveLegendPosition`'s `position: LegendPosition | undefined` parameter,
and `mission.layout ?? {}`, read defensively everywhere the per-mission
layout overrides are consumed) — a campaign imported from an old export, or
loaded from a browser's IndexedDB autosave predating the field, won't have
it. Bump the version and add a migration branch if a *breaking* shape
change is ever needed.

`PlacedTile.gridX/gridY` are in cell units but may be **multiples of 0.5**
(half-cell snapping, see `map-editor.md`); older saves with whole numbers are
still valid, so there was no schema bump. Never key anything on
`${gridX},${gridY}` as if it were an integer cell (road-connectivity checks
in `exampleCampaign.test.ts` do, but only over whole-cell example data).

`MapState.sectors?` (painted sector regions, world-px rects) was added later
and is optional - always read as `map.sectors ?? []`, no schema bump, old
imports without it still load. See `sectors.md`.

`Mission.layout.mapOwnPage?` (`'auto'|'on'|'off'`) is LEGACY (superseded by `arrangement.map`, see below); `hasManualMapLayout` ignores it. See `legend-sizing.md`.

`Mission.objectiveCards?: NumberedCard[]` and `Mission.notes?: NumberedCard[]` (`{ id, story, text }`; the number is the list position, never stored) were added later - read as `?? []`, the key is absent when the list is empty (`removeNumberedCard` deletes it), no schema bump, `repairCampaignText` covers story/text. See `objectives-and-rules.md` "Objective cards and notes".

`Mission.arrangement?: MissionArrangement` (`{ mission: {left,right}, extra: {left,right}, map }`, section ids `'objectives'|'rules'|'cards'|'notes'`, map slot `'auto'|'missionBelow'|'missionColumn'|'ownPage'|'extraBelow'|'extraColumn'`) was added later - always read via `resolveArrangement(mission)` (`src/data/missionArrangement.ts`), no schema bump. It supersedes `Mission.rulesLayout?`, `Mission.cardsLayout?` and `layout.mapOwnPage`: those are only READ by `resolveArrangement` when `arrangement` is absent (so older saves render the same), and `setMissionArrangement` deletes them when writing. See `objectives-and-rules.md` "Mission layout (arrangement)".

`Mission.extraMaps?: ExtraMap[]` (further maps, each `{ id, label, map: MapState }`) and `Mission.mapLabel?` (the main map's caption) plus the optional caption-visibility flags `Mission.mapLabelVisible?` / `ExtraMap.labelVisible?` (undefined = auto, true = show, false = hide; `mapCaptionVisible()`) were added later - read via `missionExtraMaps(mission)` (`src/data/extraMaps.ts`), no schema bump, absent in single-map missions and old imports. Old saves may carry a legacy `kind` on extra maps; it is ignored. See `extra-maps.md`.

`Mission.source?: MissionSource` (`{ libraryId, code, author?, reference?: { url, version, note? } }`) records which curated library mission a mission was created from (`libraryMissionToMission`). Stored only - nothing renders it yet (the description is just the library intro); no schema bump, absent on hand-made missions and old imports, round-trips through export/import as a plain field.

`MissionLayoutOverrides.legendSize?: { w, h }` (explicit legend box px, from the 2-D corner resize) and `legendFreePosition?: { x, y }` (page-relative top-left of an unsnapped legend) were added later, as were `ExtraMap.layout?: MissionLayoutOverrides` and `ExtraMap.legendPosition?: LegendPosition` (per-map layout for extra maps). All optional, read defensively (`layout ?? {}`, `layoutTarget()`), no `schemaVersion` bump; old saves/imports without them load unchanged. See `legend-sizing.md`, `legend-layout-editor.md`, `extra-maps.md`.

- `Campaign.ribbonSide?: 'alternate' | 'right' | 'left'` - side of the yellow ribbon (default right). Optional, no `schemaVersion`
  bump, loose import. It REPLACES the older boolean `Campaign.ribbonAlternate?` (true = alternate): the old field is still read
  when `ribbonSide` is absent (`resolveRibbonSide`) and `parseCampaignJson`/`loadCampaign` fill `ribbonSide` from it
  (`migrateRibbonSide`, old field left in place, never written again). See `side-strip-ribbon.md`.

- `Campaign.ribbonColor?: string` - optional uppercase `#RRGGBB` colour override for the side ribbon, cover hazard stripe, and cover author tag "BY". Absent = theme default (no SVG recolouring); invalid values fall back to `undefined` via `resolveRibbonColor`. No `schemaVersion` bump, loose import. See `side-strip-ribbon.md`.

- `Campaign.settings?: CampaignSettings` - the "Layout & display" fields of Campaign Settings (formerly the App Settings panel) - `materialsGrouping` ('game'|'expansion'), `tileColourMode`
  ('faded'|'vivid'), `pageNumbers` (bool), `sectorGridDivisions` (2..10). Optional, NO `schemaVersion` bump; exported JSON includes it.
  The campaign is the source of truth (`useCampaignSetting(key)` in `campaignSettingsHooks.ts`, edits via `updateCampaignSettings`).
  `normalizeCampaignSettings` (`data/campaignSettings.ts`) is the single validator (bad enum/non-boolean -> fallback, grid clamped),
  used by `loadCampaign` and `parseCampaignJson`. Rules: a campaign WITH settings wins (and is copied into `appSettingsStore`, localStorage
  `zc-app-settings`, which is now just the "last used" mirror); a legacy campaign WITHOUT settings is filled from those last-used values
  (so existing users' look is unchanged). NEW campaigns (`createCampaign`, `resetCampaign`, first launch with no autosave, and the example
  campaign, which just inherits the factory) get FIXED defaults: `ribbonSide: 'alternate'`, pageNumbers on, faded tiles, materials by game,
  grid 5. `resolveRibbonSide` is unchanged: a legacy campaign lacking `ribbonSide` still resolves to 'right'.

## Load-time text repair

`loadCampaign` and `parseCampaignJson` run `repairCampaignText` (`src/data/textRepair.ts`) after `migrateRibbonSide`: it turns stray U+FFFD characters in mission name/description/objective/rule text into curly apostrophes or quotes, returning the same object when nothing needed fixing.

`BloodStain.page` / `PlacedArtwork.page` (optional): the booklet page the item is on; `undefined` = the mission's first page. Keys `'text-<k>'`, `'map'`, `'extra-<id>'`; see `blood-stains.md` (per-page decorations) and `src/data/decorationPages.ts`.

- `Campaign.author?: string` — optional campaign author printed on the cover warning-stripe area as a taped black tag (`.cover-author-tag`) and optionally under the first mission's difficulty line. Read as `campaign.author ?? ''`; no `schemaVersion` bump.
- `Campaign.showAuthorOnFirstMission?: boolean` — optional toggle in Campaign Settings to print `"Design and Development: <author>"` (`.mission-author`) under the difficulty line of the first mission. Absent means `false`; no `schemaVersion` bump.
- `CoverPage.showFlags?: boolean` — optional toggle for the cover language-flag badges (`CoverFlags.tsx`). Absent means `true` (`cover.showFlags ?? true`); seeded `true` in `createCoverPage`.
- `CoverPage.showAuthor?: boolean` — optional toggle for the cover taped author tag (`.cover-author-tag`). Absent means `true` (`cover.showAuthor ?? true`); seeded `true` in `createCoverPage`.
- `Mission.infoBoxes?: InfoBox[]` — optional rulebook-style callout boxes (`{ id, title, color, icon, content, width: 1 | 2, image? }`). Absent when empty (`removeInfoBox` deletes the key); read as `mission.infoBoxes ?? []`, no `schemaVersion` bump. Placed via `info:<id>` entries in `Mission.arrangement` (columns for `width: 1`, `mission.below`/`extra.below` for `width: 2`). `repairCampaignText` covers `title`/`content`. See `objectives-and-rules.md` "Info boxes".
