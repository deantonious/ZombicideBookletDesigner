/**
 * Shared map-placement helpers for building mission maps in code (the example
 * campaign today, a procedural mission generator later).
 *
 * Map rules, enforced by hand when editing example layouts (the road-strip
 * pairing is regression-tested in `exampleCampaign.test.ts`, the rest is not
 * machine-checked):
 * - `R`/`V` are the two faces of the same physical tile, so a mission may
 *   use each tile *number* at most once (`5R` and `5V` together is a map
 *   you cannot physically build with one core box).
 * - Streets form full boulevards: every shared edge either has strips on
 *   *both* sides or on neither, and every street segment ends at another
 *   street (T-junction) or runs off the board (a "mouth").
 * - Exactly one Survivor Starting Zone (inside a building room) and
 *   exactly one Exit (at a street mouth) per mission.
 * - Zombie Spawn tokens sit at board-edge street mouths, rotated to lie
 *   across the street via `spawnRotationForEdge`.
 * - Cars only on maps at least 3x3 tiles, at most 2 per mission, parked
 *   on streets and rotated to the street direction. Car art is
 *   portrait/nose-up at rotation 0, the opposite of spawn icons: 0/180
 *   parks it on a north-south street, 90/270 on an east-west one.
 * - Loot crates and Objective tokens go inside building rooms
 *   (`roomPoint`), never in the street.
 * - No Door, Noise, Light Beam, objective-card, survivor or zombie
 *   standee tokens - the printed map only shows setup, not play state.
 * - Some tiles paint a small quarter-turn street arc in one corner, NOT
 *   captured by `roadEdges` (verified at high resolution: 1R, 2R and 9V
 *   have one in their unrotated bottom-left corner, 7V in its
 *   bottom-right, 5R in its top-right; 2V, 3R, 5V, 6V, 8V, 16V, 17V,
 *   18V, 19V and 10V have none). An arc's two ends must not dead-end
 *   into a neighbor's building wall, so place/rotate arc tiles so the
 *   arc lands on a *board corner* (both ends run off the map) or meets
 *   matching street art - this is what decides which corner of the map
 *   each arc tile goes in.
 */
import { nanoid } from 'nanoid';
import { GRID_SIZE } from './mapGeometry';
import { defaultTokenScale } from './assetManifest';
import type { TileEdge } from './tileMetadata';
import type { PlacedTile, PlacedToken, TileRotation } from './types';

/** Distance (px) from a tile's center to its road strip along the named edge. */
export const ROAD_INSET = 44;

/** Edges whose streets run north-south (vertical lanes). */
export const VERTICAL_EDGES: TileEdge[] = ['left', 'right'];

/** Create a placed tile with a fresh id. */
export function makeTile(tileName: string, gridX: number, gridY: number, rotation: TileRotation = 0): PlacedTile {
  return { id: nanoid(), tileName, gridX, gridY, rotation };
}

/** Signature of a token factory produced by `createTokenFactory`. */
export type MakeToken = (tokenName: string, x: number, y: number, overrides?: Partial<PlacedToken>) => PlacedToken;

/**
 * Create a token factory that owns its own `order` counter (starting at 0),
 * so each mission gets stable, increasing z-order values. Make a fresh
 * factory per mission.
 */
export function createTokenFactory(): MakeToken {
  let tokenOrder = 0;
  return (tokenName, x, y, overrides = {}) => ({
    id: nanoid(),
    tokenName,
    x,
    y,
    rotation: 0,
    scale: defaultTokenScale(tokenName),
    order: tokenOrder++,
    ...overrides,
  });
}

/**
 * Create a single placed token with an explicit `order` (default 0) and a
 * fresh id. Prefer `createTokenFactory` when placing many tokens.
 */
export function makeToken(
  tokenName: string,
  x: number,
  y: number,
  overrides: Partial<PlacedToken> = {},
  order = 0,
): PlacedToken {
  return { id: nanoid(), tokenName, x, y, rotation: 0, scale: defaultTokenScale(tokenName), order, ...overrides };
}

/**
 * A point near the middle of a placed tile's road edge, `along` px further
 * along that edge (tangentially) to spread multiple tokens across the same
 * street without stacking them. `gridX`/`gridY` are grid cells, matching
 * `PlacedTile`; the returned x/y are absolute canvas pixels like
 * `PlacedToken.x/y`. Callers are responsible for only naming an edge that
 * `rotatedRoadEdges(tileName, rotation)` actually returns for that tile.
 *
 * Because street strips hug tile edges (see `tileMetadata.ts`), a paired
 * boulevard's centerline is the shared edge itself - so a "street mouth"
 * token at the board edge sits at the *shared* grid line between the two
 * tiles carrying the strips, e.g. `roadPoint(0, 0, 'right')` for a mouth
 * on the boulevard between columns 0 and 1.
 */
export function roadPoint(gridX: number, gridY: number, edge: TileEdge, along = 0): { x: number; y: number } {
  const cx = gridX * GRID_SIZE + GRID_SIZE / 2;
  const cy = gridY * GRID_SIZE + GRID_SIZE / 2;
  switch (edge) {
    case 'top':
      return { x: cx + along, y: cy - ROAD_INSET };
    case 'bottom':
      return { x: cx + along, y: cy + ROAD_INSET };
    case 'left':
      return { x: cx - ROAD_INSET, y: cy + along };
    case 'right':
      return { x: cx + ROAD_INSET, y: cy + along };
  }
}

/**
 * A point where a street runs off the board - the spot for a Spawn or
 * Exit token "at the mouth" of a boulevard. `line` is the grid line the
 * boulevard is centered on (e.g. `1` for the boulevard between rows/
 * columns 0 and 1, since paired street strips hug their shared edge), and
 * `cols`/`rows` are the map's size in cells. The point sits 20px inside
 * the named board edge, matching the inset `roadPoint` produces.
 */
export function streetMouth(cols: number, rows: number, edge: TileEdge, line: number): { x: number; y: number } {
  const inset = GRID_SIZE / 2 - ROAD_INSET;
  const c = line * GRID_SIZE;
  switch (edge) {
    case 'top':
      return { x: c, y: inset };
    case 'bottom':
      return { x: c, y: rows * GRID_SIZE - inset };
    case 'left':
      return { x: inset, y: c };
    case 'right':
      return { x: cols * GRID_SIZE - inset, y: c };
  }
}

/**
 * A point inside a placed tile at fractional coordinates of the tile's
 * *rendered* (already-rotated) art - `fx`/`fy` in [0,1] across the cell.
 * Used to drop tokens inside specific building rooms; the fractions were
 * read off the rotated tile art by eye (rotating the unrotated-art
 * fraction (x,y) by 90deg cw maps it to (1-y,x), 180 to (1-x,1-y), 270 to
 * (y,1-x)).
 */
export function roomPoint(gridX: number, gridY: number, fx: number, fy: number): { x: number; y: number } {
  return { x: (gridX + fx) * GRID_SIZE, y: (gridY + fy) * GRID_SIZE };
}

/**
 * Rotation (degrees) for a Spawn token at the named street edge. Spawn icon
 * art is landscape at rotation 0, so it lies across a north-south street
 * as-is and needs a 90deg turn to lie across an east-west one.
 */
export function spawnRotationForEdge(edge: TileEdge): number {
  return VERTICAL_EDGES.includes(edge) ? 90 : 0;
}
