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
  description: string;
}

export interface PlacedTile {
  id: string;
  tileName: string;
  gridX: number;
  gridY: number;
  rotation: TileRotation;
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

export interface MapState {
  tiles: PlacedTile[];
  tokens: PlacedToken[];
}

export interface BloodStain {
  id: string;
  type: string;
  offsetX: number;
  offsetY: number;
  rotation: number;
  size: number;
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
}

// User-adjustable overrides for the mission page's map/legend/diagram
// layout (see missionLayout.ts) - absent keys mean "auto", solved from the
// available page space every render. Added after the initial release, same
// undefined-at-runtime caveat as everywhere else in this file: every read
// must go through `mission.layout ?? {}`, not `mission.layout` directly.
export interface MissionLayoutOverrides {
  mapScale?: number; // rendered px per native px (MapDiagramView displayScale semantics)
  legendWidth?: number; // px width budget for the legend box
  diagramPlacement?: 'above' | 'beside' | 'inline';
  // Page-relative px of the required-tiles diagram's top-left corner, once
  // dragged free of the map/legend flow entirely - set together with (and
  // takes priority over) diagramPlacement; see missionLayout.ts.
  diagramPosition?: { x: number; y: number };
  // Force-disables the opportunistic 'top'-legend-in-column-gap placement
  // (see missionLayout.ts's legendColumnGapSide) even when a text column
  // has enough leftover space to fit it - absent/undefined means "auto",
  // i.e. use the gap whenever one fits. Only meaningful when legendPosition
  // is 'top'; harmless no-op for every other position.
  legendColumnGap?: 'off';
  // Px distance of the map+legend row's left edge from the row's own left
  // bound, dragged via the map's move handle (see MissionLayoutEditor) -
  // absent/undefined means centered (today's default). Only meaningful
  // when legendPosition is 'top': missionLayout.ts's legendColumnGapSide
  // uses how close the dragged map sits to either bound to decide whether
  // a 'top' legend docks into that side's column gap (close enough) or
  // falls back to the classic stacked-above layout (not close to either) -
  // see that file's header comment for the full rationale. Harmless no-op
  // for every other legendPosition.
  mapOffsetX?: number;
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
  map: MapState;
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
}

// A user-uploaded artwork image, kept campaign-wide (not per-mission) so it
// can be placed on any page without re-uploading - see ArtworkPicker.
export interface CustomArtwork {
  id: string;
  source: string;
}

export const CAMPAIGN_SCHEMA_VERSION = 1 as const;

export interface Campaign {
  schemaVersion: typeof CAMPAIGN_SCHEMA_VERSION;
  id: string;
  title: string;
  edition: string;
  // The big word on the side-strip ribbon (default "MISSIONS") - see
  // SideStrip.tsx. Added after the initial release, so - like
  // legendPosition - treat as possibly undefined at runtime for a
  // campaign imported/autosaved before this field existed.
  docType: string;
  // Added after the initial release - same undefined-at-runtime caveat as
  // docType above applies to campaigns predating this field.
  coverPage: CoverPage;
  // Added after the initial release - same undefined-at-runtime caveat.
  customArtworks: CustomArtwork[];
  pageSize: PageSize;
  missions: Mission[];
}
