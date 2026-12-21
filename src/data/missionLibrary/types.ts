import type { Difficulty, TileRotation } from '../types';

/** Where a curated library mission comes from: official weekly, Doug Dinneen's, or written for this app. */
export type LibrarySource = 'wm' | 'dd' | 'fanmade' | 'original';

/** A versioned pointer to an adapted mission's original, not a copy. No current library mission has one. */
export interface LibraryReference {
  /** Public page / image of the original (e.g. the Hall of Fame sheet). */
  url: string;
  /** Version of THIS adaptation relative to the original, e.g. 'v1'. Bumped when the adaptation changes. */
  version: string;
  note?: string;
}

export interface LibraryTile {
  tileName: string;
  gridX: number;
  gridY: number;
  rotation: TileRotation;
  /** 0..1 - how sure the importer is about this tile's position/rotation. */
  confidence: number;
}

export interface LibraryMission {
  id: string;
  source: LibrarySource;
  code: string;
  title: string;
  author?: string;
  difficulty: Difficulty;
  difficultyLabel: string;
  /** null = the mission has no fixed survivor count (any group size). */
  survivors: { min: number; max: number } | null;
  survivorNames?: string[];
  durationMin: number;
  durationMax: number;
  /**
   * Expansion ids as returned by `tileExpansion()`: 'base','zc','fh','rio','pariz','cbe2','sg', plus the
   * `CLASSIC_EXPANSIONS` ids for missions printed with 1st edition tiles (DD4 uses the Toxic City Mall ones).
   */
  materials: string[];
  intro: string;
  objectives: string[];
  objectivesOrdered: boolean;
  specialRules: { title: string; description: string }[];
  /** Optional numbered Objective Cards / Notes (story = handwritten, text = effect). Numbered by position. */
  objectiveCards?: { story: string; text: string }[];
  notes?: { story: string; text: string }[];
  tiles: LibraryTile[];
  mapReady: boolean;
  tags: string[];
  arc?: { id: string; part: number };
  /** Tokens detected on the printed map (map-ready missions only). See `tokensPartial`. */
  tokens?: LibraryToken[];
  /** Always true when `tokens` is present: objectives/crates drawn as art are missing. */
  tokensPartial?: boolean;
  /** Set for adapted missions: where the original came from. No current library mission has one. */
  reference?: LibraryReference;
  /** Caption of the main map when the mission has extra maps (e.g. 'Map 1', 'Bastille'); default is the app's own caption. */
  mapLabel?: string;
  /**
   * Further printed maps of the mission (separate boards, like WM30). `tiles`/`tokens` above are the MAIN map only;
   * each extra map has its own origin (its tile bounding box starts at gridX/gridY 0, tokens in the same local world px).
   */
  extraMaps?: LibraryExtraMap[];
}

/** A second printed map of a library mission. */
export interface LibraryExtraMap {
  label: string;
  tiles: LibraryTile[];
  tokens?: LibraryToken[];
  mapReady: boolean;
}

/** A token detected on the printed map of an official mission (library world px, 128 px per tile). */
export interface LibraryToken {
  /** Catalog token name (e.g. 'Spawn-Red', 'Door-Closed-Red'). */
  tokenName: string;
  /** Centre, in the same world space as `tiles[].gridX * GRID_SIZE`. */
  x: number;
  y: number;
  /** Clockwise degrees, like PlacedToken.rotation. */
  rotation: number;
  /** Overrides `defaultTokenScale(tokenName)` when the printed size differs. */
  scale?: number;
  /** Template-match score 0..1. */
  confidence: number;
}
