export type Difficulty = 'easy' | 'medium' | 'hard';
export type PageSize = 'A4' | 'Zombicide';
export type TileRotation = 0 | 90 | 180 | 270;
export type LegendPosition = 'auto' | 'top' | 'right' | 'bottom' | 'left';

export interface Objective {
  id: string;
  text: string;
}

export interface SpecialRule {
  id: string;
  title: string;
  // Optional author name shown on the cover as a taped black tag. No schemaVersion bump.
  author?: string;
  description: string;
}

// A numbered card or note (Mission.objectiveCards / Mission.notes). The number
// is NOT stored: it is the 1-based position in the list. `story` is printed in
// the handwritten description font, `text` (the effect) in the normal font;
// either may be empty. See docs/architecture/objectives-and-rules.md.
export interface NumberedCard {
  id: string;
  story: string;
  text: string;
}

export type NumberedCardList = 'objectiveCards' | 'notes';

export interface PlacedTile {
  id: string;
  tileName: string;
  gridX: number;
  gridY: number;
  rotation: TileRotation;
  // Sub-cell lane offset for a narrow, non-square tile (currently only the
  // 6 western-base-{10,11,12}{R,V} "train car" tiles - see
  // tileShapeOverrides.ts's TILE_SIZE_OVERRIDES) - meaningless/ignored for
  // any square tile. -1/0/1 = one of the 3 lanes the tile can sit in along
  // the axis perpendicular to its own rendered long axis, 0 = centered
  // (today's only behavior). Added after the initial release, same
  // undefined-at-runtime caveat as every other field in this file (read as
  // `tile.subLane ?? 0`) - absent means centered, so an old/imported
  // campaign renders identically to before this field existed.
  subLane?: -1 | 0 | 1;
}

export interface PlacedToken {
  id: string;
  tokenName: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  order: number;
}

// World-px rectangle (the same unzoomed space as PlacedToken.x/y and
// tile.gridX * GRID_SIZE) - sectors store these, not grid indices, so the
// App Settings brush-division count can change without reinterpreting
// existing sectors. See docs/architecture/sectors.md.
export interface SectorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapSector {
  id: string;
  name: string;
  // Normalized union of the painted brush cells (non-overlapping).
  rects: SectorRect[];
  // World px; absent = auto-centered in the sector's largest rect.
  labelX?: number;
  labelY?: number;
}

export interface MapState {
  tiles: PlacedTile[];
  tokens: PlacedToken[];
  // Optional because it was added after the first saved campaigns - always
  // read as `map.sectors ?? []`; no schemaVersion bump.
  sectors?: MapSector[];
}

/**
 * An additional map of a mission: a separate board with no connection or line
 * of sight to the others, played at the same time by a split group (e.g. WM30
 * "A New Dawn - Part IV"). Added after the initial release: always read
 * through `missionExtraMaps(mission)` (`mission.extraMaps ?? []`), no
 * schemaVersion bump. Old saves may carry a `kind: 'floor' | 'map'` field from
 * a removed feature; it is ignored. See docs/architecture/extra-maps.md.
 */
/** LEGACY (read only by `resolveArrangement`): 'nextColumn' = rules start the right column (default);
 * 'followObjectivesMapBeside' = rules follow the objectives, the map sits in the right column. Superseded by
 * `Mission.arrangement`; `setMissionArrangement` deletes it. */
export type RulesLayout = 'nextColumn' | 'followObjectivesMapBeside';

/** LEGACY (read only by `resolveArrangement`): 'afterMap' put Objective Cards + Notes on their own page(s).
 * Superseded by `Mission.arrangement`. */
export type CardsLayout = 'withRules' | 'afterMap';

/** The four text sections of a mission that the Mission layout arranger moves around. */
export type MissionSectionId = 'objectives' | 'rules' | 'cards' | 'notes';

export type InfoBoxIcon = 'none' | 'alert' | 'info' | 'question' | 'skull' | 'objective';

export interface InfoBoxImage {
  dataUrl: string;
  placement: 'left' | 'right' | 'below';
  widthPct: number; // 15..70
}

export interface InfoBox {
  id: string;
  title: string;
  color: string; // hex, default '#ffcb05'
  icon: InfoBoxIcon;
  content: string; // markdown-lite, see blockText.tsx
  width: 1 | 2;
  image?: InfoBoxImage;
}

export type InfoBoxRef = `info:${string}`;
export type ArrangementEntry = MissionSectionId | InfoBoxRef;

/** Where the main map goes (see docs/architecture/objectives-and-rules.md "Mission layout"). */
export type MapSlot =
  | 'auto' // under the mission text if it fits at an acceptable scale, else its own page
  | 'missionBelow' // mission page, under both columns
  | 'missionColumn' // mission page, at the END of the right column
  | 'ownPage' // a page of its own
  | 'extraBelow' // the extra page, under its columns
  | 'extraColumn'; // the extra page, at the end of its right column

/** Per-mission arrangement of the text sections over the mission page and the optional extra page (two columns each),
 * plus the map slot. Order inside a list = print order. Optional, no schemaVersion bump: read via `resolveArrangement`. */
export interface MissionArrangement {
  mission: { left: ArrangementEntry[]; right: ArrangementEntry[]; below?: InfoBoxRef[] };
  extra: { left: ArrangementEntry[]; right: ArrangementEntry[]; below?: InfoBoxRef[] };
  map: MapSlot;
}

export interface ExtraMap {
  id: string;
  label: string;
  map: MapState;
  // Per-map layout overrides and legend side - same semantics as
  // Mission.layout / Mission.legendPosition (read via layoutTarget()).
  layout?: MissionLayoutOverrides;
  legendPosition?: LegendPosition;
  // Caption visibility: undefined = auto (shown), true = shown, false = hidden
  // (the page then has no header and the map may use that height).
  labelVisible?: boolean;
  // Legend on/off for this map: undefined = shown. Independent of the mission's
  // (main map's) `legendEnabled`.
  legendEnabled?: boolean;
  // Required-tiles diagram on/off for this map: undefined = shown. Independent of the
  // mission's (main map's) `diagramEnabled`. Its placement/position overrides live in `layout`.
  diagramEnabled?: boolean;
}

export interface BloodStain {
  id: string;
  type: string;
  offsetX: number;
  offsetY: number;
  rotation: number;
  size: number;
  // Which booklet page of the mission this sits on: undefined = the first
  // page (all older saves); 'text-<k>' continuation text page k, 'map' the
  // main map's own page, 'extra-<ExtraMap.id>'. See decorationPages.ts.
  page?: string;
}

export interface PlacedArtwork {
  id: string;
  // A ready-to-use <img src> - either an item asset URL (see itemImageUrl
  // in assetManifest.ts) or a user-uploaded data URL (same inline-JSON
  // reasoning as CoverPage.illustrationDataUrl - no backend to upload to).
  source: string;
  offsetX: number;
  offsetY: number;
  rotation: number;
  // Rendered width in px; height follows the image's own natural aspect
  // ratio (see ArtworkOverlay) rather than being stored separately.
  size: number;
  // Which booklet page of the mission this sits on: undefined = the first
  // page (all older saves); 'text-<k>' continuation text page k, 'map' the
  // main map's own page, 'extra-<ExtraMap.id>'. See decorationPages.ts.
  page?: string;
}

// User-adjustable overrides for the mission page's map/legend/diagram
// layout (see missionLayout.ts) - absent keys mean "auto", solved from the
// available page space every render. Added after the initial release, same
// undefined-at-runtime caveat as everywhere else in this file: every read
// must go through `mission.layout ?? {}`, not `mission.layout` directly.
export interface MissionLayoutOverrides {
  mapScale?: number; // rendered px per native px (MapDiagramView displayScale semantics)
  // Px width the legend's corner-resize handle (MissionLayoutEditor) was
  // dragged to - picks a COLUMN count (missionLayout.ts's resolveLegendGrid),
  // not a raw rendered size: the legend box always hugs that grid's own
  // content exactly on BOTH axes ("always hug" - see TokenLegendBox.tsx/
  // legend-sizing.md), so this is the only size override left. Absent means
  // auto (the along-axis span decides the column count instead).
  legendWidth?: number;
  // NOTE: no longer read anywhere. Used to be a px height budget for the
  // legend box, set together with legendWidth by the corner-resize handle -
  // superseded by the "always hug" rewrite (see legendWidth's own comment
  // above and legend-sizing.md/legend-layout-editor.md): a corner drag now
  // only ever picks a column count, and the row count/height falls out of
  // that alone, so there is no second axis left to independently size.
  // KEPT (not deleted) for the same reason `legendColumnGap` below is kept -
  // schemaVersion is deliberately never bumped and importExport.ts does a
  // loose cast (see data-model.md), so the key still round-trips harmlessly
  // in older autosaves/exports; it is simply never read. Don't reuse the
  // name for anything with different semantics.
  legendHeight?: number;
  // The legend box's rendered px size, set by the free 2-D corner resize.
  // Wins over legendWidth when present; bounded only by the page margin box
  // (not the map's edge span). See missionLayout.ts / legend-sizing.md.
  legendSize?: { w: number; h: number };
  // Page-relative px top-left of the legend once unsnapped from the map
  // (free placement; mirrors diagramPosition). Clamped on read to the page
  // margin box. The legend then reserves no space next to the map.
  legendFreePosition?: { x: number; y: number };
  diagramPlacement?: 'above' | 'beside' | 'inline';
  // Page-relative px of the required-tiles diagram's top-left corner, once
  // dragged free of the map/legend flow entirely - set together with (and
  // takes priority over) diagramPlacement; see missionLayout.ts.
  diagramPosition?: { x: number; y: number };
  // Page-relative px of the map(+legend) block's own top-left corner, once
  // dragged free of .mission-map-section's flow entirely - mirrors
  // diagramPosition exactly (same free-drag model, same clamp-on-read
  // semantics), including winning over mapOffsetX/mapOffsetY the same way
  // diagramPosition wins over diagramPlacement. Clamped by
  // missionLayout.ts's solveMissionLayout against the page's own printable
  // MARGIN BOX (EditionTheme.pageMargins, see editionThemes.ts/side-strip-
  // ribbon.md) - NOT CONTENT_WIDTH/availableHeight and not raw PAGE_PX -
  // so a freely-placed block may overlap the mission text/columns freely
  // (that's the point of dragging it free) but may never overlap the side
  // ribbon or the page's own physical margins. Absent means 'flow'
  // placement (today's only behavior, governed by mapOffsetX/mapOffsetY
  // instead - see missionLayout.ts's BlockFreeSpace model).
  mapPosition?: { x: number; y: number };
  // NOTE: a `legendColumnGap?: 'off'` field used to live here, controlling
  // an opportunistic "dock a top legend into a mission-text column's
  // leftover space" placement that has since been removed entirely (the
  // legend is now always attached to one of the map's four sides - see
  // missionLayout.ts). schemaVersion is deliberately never bumped and
  // importExport.ts does a loose cast, so the key still round-trips
  // harmlessly in older autosaves/exports; it is simply never read. Don't
  // reuse the name for anything with different semantics.
  // Px distance of the map(+legend) block's left/top edge from its own
  // leftover bound within .mission-map-section, dragged via the map's
  // move handle (MissionLayoutEditor) - absent/undefined means the
  // existing default position (horizontally centered, vertically flush at
  // the top - see missionLayout.ts's blockWidth/blockHeight/leftoverW/
  // leftoverH). Meaningful for every legendPosition (not just 'top'):
  // moving the map is purely a repositioning of the whole solved block
  // within its own unused space - the block's own size (map scale, legend
  // size) never depends on these two values.
  mapOffsetX?: number;
  // mapOffsetY may now be NEGATIVE: dragging the map(+legend) block UP into
  // genuinely-empty mission-text-column space above it (see
  // missionLayout.ts's mapOffsetYMin, bounded by the measured column gaps
  // minus a safety inset). Absent/undefined still means flush at the top
  // (today's default flow, 0).
  mapOffsetY?: number;
  // Px distance the legend has been slid along the edge of the map it's
  // attached to, measured from the map's own BOUNDING-BOX start on that
  // axis (a side legend slides vertically from the map's own top, a
  // top/bottom legend slides horizontally from the map's own left) - see
  // missionLayout.ts's legendAlongOffset/legendAlongOffsetMax. Absent/
  // undefined defaults to the attached side's edge-flush span start (NOT
  // 0) - for an irregular map the tiles that actually reach that edge
  // don't necessarily start at the bounding box's own origin, and the
  // legend should default to sitting flush with those tiles, not the
  // bounding box. Cleared (reset to undefined) whenever the legend is
  // dropped onto a different side (the axis this value moves along
  // changes meaning), so a stale offset from the old side never
  // misapplies to the new one.
  legendAlongOffset?: number;
  // Whether the map(+legend, +tile diagram) moves onto its own second booklet
  // page, as large as that page allows. Absent = 'auto': the solver decides
  // (missionLayout.ts decideMapOwnPage) from how small the map would
  // otherwise render beside the text. Added after the initial release - read
  // as `layout.mapOwnPage ?? 'auto'`, no schema bump (see data-model.md). LEGACY on a mission's own layout:
  // `Mission.arrangement.map` supersedes it (resolveArrangement reads it only when `arrangement` is absent).
  mapOwnPage?: 'auto' | 'on' | 'off';
}

export interface MissionSource {
  libraryId: string;
  code: string;
  author?: string;
  reference?: { url: string; version: string; note?: string };
}

export interface Mission {
  id: string;
  name: string;
  difficulty: Difficulty;
  survivors: number;
  duration: number;
  description: string;
  objectives: Objective[];
  specialRules: SpecialRule[];
  // Arrangement of the text sections + map slot ("Mission layout", objectives-and-rules.md). Possibly undefined at
  // runtime: always read through `resolveArrangement(mission)`, which derives it from the LEGACY fields below
  // (rulesLayout, cardsLayout, layout.mapOwnPage) when absent. `setMissionArrangement` writes it and deletes them.
  arrangement?: MissionArrangement;
  // LEGACY placement fields (superseded by `arrangement`, only read by resolveArrangement).
  rulesLayout?: RulesLayout;
  cardsLayout?: CardsLayout;
  // Optional numbered "Objective Cards" and "Notes" printed after the rules.
  // Added after the initial release - possibly undefined at runtime, always
  // read as `mission.objectiveCards ?? []` / `mission.notes ?? []`; the key is
  // absent when empty; no schemaVersion bump.
  objectiveCards?: NumberedCard[];
  notes?: NumberedCard[];
  // Optional rulebook-style info boxes (1 or 2 columns wide). Absent when
  // empty; no schemaVersion bump. Always read as `mission.infoBoxes ?? []`.
  infoBoxes?: InfoBox[];
  map: MapState;
  // Further maps, in print order, after `map` (the main/first map).
  // Optional and possibly undefined at runtime - read via
  // `missionExtraMaps()`. `mapLabel` is the main map's caption, shown only
  // when extra maps exist (default: the translated "Map 1").
  extraMaps?: ExtraMap[];
  mapLabel?: string;
  // Caption visibility of the main map: undefined = auto (shown only when the
  // mission has extra maps), true = always, false = hidden. See extraMaps.ts.
  mapLabelVisible?: boolean;
  // Provenance of a mission created from the curated library. Stored only -
  // nothing renders it yet (the printed description carries no source line).
  source?: MissionSource;
  bloodStains: BloodStain[];
  // Added after the initial release - same undefined-at-runtime caveat as
  // Campaign.docType/coverPage applies to a mission imported/autosaved
  // before this field existed.
  artworks: PlacedArtwork[];
  legendPosition: LegendPosition;
  // Manual override to force-hide the legend entirely even when there are
  // token entries that would otherwise generate one - added after the
  // initial release, same undefined-at-runtime caveat as legendPosition
  // (read as `mission.legendEnabled ?? true` everywhere, so a campaign
  // imported/autosaved before this field existed still shows its legend).
  legendEnabled?: boolean;
  // Manual override to force-hide the required-tiles diagram entirely, even
  // when the mission's tiles would otherwise need one - added after the
  // initial release, same undefined-at-runtime caveat as legendEnabled
  // (read as `mission.diagramEnabled ?? true` everywhere).
  diagramEnabled?: boolean;
  // Whether the printed objectives list is numbered and introduced as a
  // sequence ("in the following order") rather than bulleted and introduced
  // as "in any order". Added after the initial release - same
  // undefined-at-runtime caveat as legendEnabled/diagramEnabled, read as
  // `mission.objectivesOrdered ?? false` everywhere, so a campaign
  // imported/autosaved before this field existed keeps today's unordered
  // rendering.
  objectivesOrdered?: boolean;
  // Added after the initial release - same undefined-at-runtime caveat.
  layout: MissionLayoutOverrides;
}

export interface CoverPage {
  enabled: boolean;
  // A user-supplied image, persisted inline as a data URL (this app has no
  // backend to upload to - same reasoning as everything else being one
  // client-side JSON blob). Deliberately not a redrawing of any specific
  // copyrighted box-art illustration or logo treatment - just a full-bleed
  // image slot the user fills with their own art.
  illustrationDataUrl: string | null;
  caption: string;
  // Manual drag offset (in px) from the title's default centered position
  // (see .cover-title-block in print.css) - added after the initial
  // release, same undefined-at-runtime caveat as everywhere else in this
  // file applies to a campaign imported/autosaved before this existed.
  // Persisted with the rest of the campaign, so a dragged title stays put
  // across reloads and is reflected in JSON export/import and print alike -
  // CoverPage.tsx applies it as a plain inline-style offset on top of the
  // CSS default, no separate print-only handling needed.
  titleOffsetX: number;
  titleOffsetY: number;
  // Optional language-flag badges above the cover caption. Absent means true.
  showFlags?: boolean;
  // Optional toggle to show/hide the taped author tag on the cover. Absent means true.
  showAuthor?: boolean;
}

// A user-uploaded artwork image, kept campaign-wide (not per-mission) so it
// can be placed on any page without re-uploading - see ArtworkPicker.
export interface CustomArtwork {
  id: string;
  source: string;
}

export const CAMPAIGN_SCHEMA_VERSION = 1 as const;

export type RibbonSide = 'alternate' | 'right' | 'left';

export type MaterialsGroupingMode = 'game' | 'expansion';
// 'faded' = the printed-mission-map look of the original art; 'vivid' = restored contrast/colour
// (see docs/architecture/multi-game-tile-catalog.md, "Tile colour variants").
export type TileColourMode = 'faded' | 'vivid';

// App Settings that travel with the campaign (Campaign.settings). See
// data/campaignSettings.ts for defaults + normalization, data-model.md for the rules.
export interface CampaignSettings {
  materialsGrouping: MaterialsGroupingMode;
  tileColourMode: TileColourMode;
  // Print the booklet page number under the side ribbon.
  pageNumbers: boolean;
  // Sector brush resolution (N x N cells per tile), 2..10. Editor-only.
  sectorGridDivisions: number;
}

export interface Campaign {
  schemaVersion: typeof CAMPAIGN_SCHEMA_VERSION;
  id: string;
  title: string;
  // Optional author name shown on the cover as a taped black tag. No schemaVersion bump.
  author?: string;
  // Optional toggle to print "Design and Development: <author>" under the difficulty
  // line of the first mission. Absent means false; no schemaVersion bump.
  showAuthorOnFirstMission?: boolean;
  // An EditionTheme id (see data/editionThemes.ts), selected via Campaign
  // Settings' "Game Edition" <select> - drives the printed booklet's visual
  // theme (page background, side ribbon, cover art, fonts, a few accent
  // colors) plus the display text shown on the mission page's "Materials
  // needed: ..." line (resolved from the matched theme's own name, not
  // stored here directly). It also seeds the side ribbon's edition text by
  // default, but that half is now overridable independently - see
  // `ribbonEdition` below. Kept as a plain `string`, not the theme id
  // union, for the same loose-cast-tolerance reason as every other field in
  // this file: this field predates the theme system, when it was free text
  // the user typed directly - an old campaign's stored value won't match
  // any known theme id, so `getEditionTheme` falls back to the default
  // theme rather than requiring a migration.
  edition: string;
  // The big word on the side-strip ribbon (default "MISSIONS") - see
  // SideStrip.tsx. Added after the initial release, so - like
  // legendPosition - treat as possibly undefined at runtime for a
  // campaign imported/autosaved before this field existed.
  docType: string;
  // Optional override for the side ribbon's edition text (the half after
  // the " · " - see SideStrip.tsx). Absent means "inherit": fall back to
  // whatever `getEditionTheme(edition)` resolves its own `labelKey` to, so
  // an old campaign (or one that's never touched this field) keeps
  // following the Game Edition selector exactly as before. This affects
  // the side ribbon ONLY - it deliberately does not touch the mission
  // page's "Materials needed: ..." line, which still always resolves from
  // `edition`/the matched theme. Optional (not required-with-empty-string)
  // for the same reason as every post-release field in this file:
  // `schemaVersion` is never bumped and `importExport.ts` does a loose
  // cast, so an old exported campaign or a pre-existing IndexedDB autosave
  // simply won't have this key, and absent-means-inherit needs no
  // migration to handle that.
  ribbonEdition?: string;
  // Side of the yellow vertical ribbon: 'right' (default), 'left', or
  // 'alternate' (right on the first sheet, then left/right like a printed
  // book). Optional, no schemaVersion bump (see data-model.md). Read through
  // resolveRibbonSide (ribbonSide.ts), which also honours the legacy boolean.
  ribbonSide?: RibbonSide;
  // Optional colour override for the side ribbon and cover yellow warning
  // elements (uppercase #RRGGBB). Absent means the theme default (no SVG
  // recolouring). No schemaVersion bump. See side-strip-ribbon.md.
  ribbonColor?: string;
  // LEGACY (pre ribbonSide): true meant 'alternate', false/absent 'right'.
  // Still read when ribbonSide is absent; never written any more.
  ribbonAlternate?: boolean;
  // App Settings stored with the campaign. Optional, no schemaVersion bump:
  // load/import fills it from the last-used values when absent (see
  // normalizeCampaignSettings in data/campaignSettings.ts).
  settings?: CampaignSettings;
  // Added after the initial release - same undefined-at-runtime caveat as
  // docType above applies to campaigns predating this field.
  coverPage: CoverPage;
  // Added after the initial release - same undefined-at-runtime caveat.
  customArtworks: CustomArtwork[];
  pageSize: PageSize;
  missions: Mission[];
}
