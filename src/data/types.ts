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

export const CAMPAIGN_SCHEMA_VERSION = 1 as const;

export interface Campaign {
  schemaVersion: typeof CAMPAIGN_SCHEMA_VERSION;
  id: string;
  title: string;
  edition: string;
  pageSize: PageSize;
  missions: Mission[];
}
