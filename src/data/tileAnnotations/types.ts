/**
 * Tile annotation schema (one JSON document per tile face: 2E 1R..35V or any catalog tile id such as classic-base-1R).
 * Coordinates are fractions 0..1 of the UNROTATED tile art (x right, y down).
 * See `scripts/tiles/README.md` and `docs/architecture/tile-annotations.md`.
 * This file must stay erasable-TS only (no enums, no runtime imports): the
 * Node build script and the annotator tool import it directly.
 */
export type Pt = [number, number];

/**
 * `corridor` = an indoor, non-room zone (station / ship / dungeon passage): walkable, NOT searchable (no objective or
 * crate tokens), needs no building. It behaves like a room for connectivity (doorways, edge joins) but is not a room.
 */
export type ZoneKind = 'street' | 'room' | 'open' | 'blocked' | 'corridor';
export const ZONE_KINDS: ZoneKind[] = ['street', 'room', 'open', 'blocked', 'corridor'];

/** `unannotated` = nothing drawn yet (tiles of the other games start here; the build ignores them). */
export type FaceStatus = 'unannotated' | 'proposed' | 'reviewed' | 'changes-requested' | 'approved';
export const FACE_STATUSES: FaceStatus[] = ['unannotated', 'proposed', 'reviewed', 'changes-requested', 'approved'];

export type EdgeName = 'top' | 'right' | 'bottom' | 'left';
export const EDGE_NAMES: EdgeName[] = ['top', 'right', 'bottom', 'left'];

/** A tile corner: top-left, top-right, bottom-right, bottom-left (clockwise from top-left). */
export type CornerName = 'tl' | 'tr' | 'br' | 'bl';
export const CORNER_NAMES: CornerName[] = ['tl', 'tr', 'br', 'bl'];

/**
 * `closed-round`: a painted round street bend. The street enters through the two edges next to the corner and turns
 * 90 degrees inside a quarter disc (radius `radius`, centred on the tile corner) bounded by the kerb arc; the street does
 * NOT continue diagonally past the kerb (outside it is pavement/bushes up to the buildings).
 * `open`: an ordinary square intersection corner, the street covers the corner and continues (no kerb).
 */
export type CornerKind = 'closed-round' | 'open';
export const CORNER_KINDS: CornerKind[] = ['closed-round', 'open'];

export type AnchorKind = 'spawn' | 'start' | 'exit' | 'objective' | 'crate' | 'car' | 'street-corner' | 'street-mouth';
export const ANCHOR_KINDS: AnchorKind[] = ['spawn', 'start', 'exit', 'objective', 'crate', 'car', 'street-corner', 'street-mouth'];

/** A true Zombicide zone: a polygon of one kind. Rooms carry the id of their building. */
export interface Zone {
  id: string;
  kind: ZoneKind;
  /** Required for rooms: zones of one building share the id. */
  building?: string;
  poly: Pt[];
  /**
   * Optional curved edges: `bulge[i]` curves the edge `poly[i] -> poly[(i+1) % n]` into a circular arc
   * (0 or missing = straight). The bulge is `tan(sweep / 4)`: 0.4142 = quarter circle, 1 = half circle. Positive bulges to
   * the LEFT of the direction of travel as seen on the screen (y down), negative to the right. Rotation does not change
   * it. Two zones sharing a curved boundary carry the opposite bulge on their opposite-direction edges.
   * Absent on every zone of a face without curves (older files stay valid). See `arc.ts`.
   */
  bulge?: number[];
  note?: string;
}

/** See `Doorway.kind`. */
export type DoorwayKind = 'exterior' | 'interior';
export const DOORWAY_KINDS: DoorwayKind[] = ['exterior', 'interior'];

/** A gap in a wall: a segment lying on the boundary between the two zones it connects. */
export interface Doorway {
  id: string;
  a: Pt;
  b: Pt;
  /** Zone ids on both sides; `null` as the second one means the tile border (the neighbouring tile is outside). */
  zones: [string, string | null];
  /**
   * `exterior` = a building door: exactly one side is indoor (room/corridor), the other outside (street/open ground):
   * CLOSED by default, open only when an Open-door token is on it. `interior` = both sides indoor (room|room,
   * room|corridor, corridor|corridor, also across a tile seam): OPEN by default, closed only when a Closed-door token is
   * on it. Derived from the zones (`deriveDoorwayKind`, doorways.ts). Legacy files say `street` (= exterior) and `room`
   * (= interior); they are normalised on load (`normalizeFace`). On the tile border (`zones[1] === null`) the stored kind
   * follows the zone inside (`exterior`), the neighbouring tile decides at placement.
   */
  kind: DoorwayKind;
  note?: string;
}

/** A polyline that blocks movement and line of sight. */
export interface Wall {
  id: string;
  pts: Pt[];
  /** Optional curved segments: `bulge[i]` curves `pts[i] -> pts[i+1]` (same convention as `Zone.bulge`). */
  bulge?: number[];
  note?: string;
}

/** A round (or explicitly square) street corner, see `CornerKind`. */
export interface Corner {
  id: string;
  corner: CornerName;
  kind: CornerKind;
  /** Quarter-disc radius in tile units (fraction of the tile side), measured to the outer edge of the kerb stones. */
  radius: number;
  /** Width of the kerb-stone band inside `radius` (informational: it is street too, sidewalks are always street). */
  kerb?: number;
  /** The street zone holding the bend (kind `street`; its kerb is the arc). */
  zone: string;
  /** The two tile edges the bend connects: always the two edges next to `corner`, e.g. `bl` -> `['bottom', 'left']`. */
  edges: [EdgeName, EdgeName];
  note?: string;
}

export interface Anchor {
  id: string;
  kind: AnchorKind;
  at: Pt;
  /** Zone containing the point. */
  zone: string;
  /** Car orientation in degrees at tile rotation 0 (0 = north-south street, 90 = east-west). */
  rotation?: number;
  note?: string;
}

/** A stretch of a tile edge, `from`..`to` along it (top/bottom: x; left/right: y, both increasing), of one kind. */
export interface EdgeSpan {
  from: number;
  to: number;
  kind: ZoneKind;
}

export type EdgeConnectors = Record<EdgeName, EdgeSpan[]>;

export type Confidence = 'low' | 'medium' | 'high';

export interface FaceAnnotation {
  schemaVersion: 1;
  face: string;
  status: FaceStatus;
  /** Incremented by the AI each time it revises a proposal after a review. */
  revision: number;
  confidence: Confidence;
  /** Honest provenance / confidence notes (what was derived, what was seen, what is a guess). */
  notes: string;
  /**
   * Relative dimensions of the tile art (only the ratio w/h matters; the annotator stores the natural pixel size).
   * Missing = square. Coordinates stay 0..1 fractions of the width (x) and height (y).
   */
  size?: { w: number; h: number };
  zones: Zone[];
  doorways: Doorway[];
  walls: Wall[];
  anchors: Anchor[];
  /** Round street corners (optional; absent = none). Added after v1: older files stay valid. */
  corners?: Corner[];
  edges: EdgeConnectors;
}

export type ItemType = 'zone' | 'doorway' | 'wall' | 'anchor' | 'span' | 'corner';
export type Verdict = 'unreviewed' | 'accepted' | 'modified' | 'deleted' | 'added';

export interface ReviewItem {
  /** Item id inside the face (`span` items use `<edge>:<index>`). */
  id: string;
  type: ItemType;
  verdict: Verdict;
  comment?: string;
  /** The item as proposed (absent for `added`). */
  before?: unknown;
  /** The item as it stands in the reviewed annotation (absent for `deleted`). */
  after?: unknown;
}

/** `scripts/tiles/reviews/<face>.json`: the human's answer to a proposal. */
export interface FaceReview {
  schema: 'tile-review/1';
  face: string;
  /** Revision of the proposal that was reviewed. */
  proposalRevision: number;
  reviewedAt: string;
  status: FaceStatus;
  /** Per-face comment. */
  comment: string;
  /** Items with a verdict or comment (accepted/modified/deleted/added or commented). Unreviewed untouched items are omitted. */
  items: ReviewItem[];
  /** The full annotation as the human left it. The build uses this when status is `approved`. */
  annotation: FaceAnnotation;
}

export function emptyEdges(): EdgeConnectors {
  return { top: [], right: [], bottom: [], left: [] };
}
