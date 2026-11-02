/**
 * Mission review schema: an editable reconstruction (tiles + tokens) of one library mission, written by an AI as a
 * *proposal*, corrected by a human in the tile annotator's mission mode (exported as a *review*) and merged into the
 * mission library by `scripts/missions/build-library.mjs` when `approved`.
 * Coordinates are LIBRARY world px (128 px per tile, same space as LibraryMission.tiles[].gridX * 128 and tokens x/y).
 * See `scripts/missions/review/README.md` / `AGENT.md`. Erasable-TS only (no enums, no runtime imports): the Node build
 * script and the annotator import it directly.
 */
export const MISSION_STATUSES = ['proposed', 'reviewed', 'changes-requested', 'approved'] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];

export type Confidence = 'low' | 'medium' | 'high';
export type MissionRotation = 0 | 90 | 180 | 270;

export interface MissionTile {
  id: string;
  tileName: string;
  /** Multiples of 0.5 (half-tile offsets are allowed). */
  gridX: number;
  gridY: number;
  rotation: MissionRotation;
  note?: string;
}

export interface MissionToken {
  id: string;
  /** Catalog token name (`TOKEN_NAMES` in assetManifest.ts). */
  tokenName: string;
  /** Centre, library world px. */
  x: number;
  y: number;
  /** Clockwise degrees (any number; normalised to 0..359 on merge). */
  rotation: number;
  /** Overrides `defaultTokenScale(tokenName)`. */
  scale?: number;
  /** Detector score of an auto-detected token (informational). */
  confidence?: number;
  note?: string;
}

/** Where the official map picture sits in library world px (so it can be overlaid on the reconstruction). */
export interface MapImageFrame {
  /** File inside `scripts/missions/work/<missionId>/` (git-ignored). */
  file: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MissionAnnotation {
  schemaVersion: 1;
  missionId: string;
  title: string;
  status: MissionStatus;
  /** Incremented by the AI each time it revises a proposal after a review. */
  revision: number;
  confidence: Confidence;
  /** Honest provenance of every part (what was seen, what is a guess). */
  notes: string;
  tiles: MissionTile[];
  tokens: MissionToken[];
  images: MapImageFrame[];
  /** Tile names visible on the official map that the catalog does not have (informational). */
  missingTiles?: string[];
}

export type MissionItemType = 'tile' | 'token';
export type MissionVerdict = 'unreviewed' | 'accepted' | 'modified' | 'deleted' | 'added';

export interface MissionReviewItem {
  id: string;
  type: MissionItemType;
  verdict: MissionVerdict;
  comment?: string;
  before?: unknown;
  after?: unknown;
}

export interface MissionReview {
  schema: 'mission-review/1';
  missionId: string;
  /** Revision of the proposal this review started from. */
  proposalRevision: number;
  reviewedAt: string;
  status: MissionStatus;
  /** Mission-level comment. */
  comment: string;
  items: MissionReviewItem[];
  /** The full human-edited reconstruction: the ground truth. */
  annotation: MissionAnnotation;
}
