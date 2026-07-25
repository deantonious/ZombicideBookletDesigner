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
  legendPosition: LegendPosition;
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
  // Freeform text/emoji (e.g. "🇬🇧🇺🇸") rather than a fixed country-code
  // list - simplest way to let the user show whatever language flags are
  // relevant without building a picker for every locale.
  flags: string;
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
  pageSize: PageSize;
  missions: Mission[];
}
