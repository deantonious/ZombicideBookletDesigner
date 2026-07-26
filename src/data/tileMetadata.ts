import type { TileRotation } from './types';

export type TileEdge = 'top' | 'right' | 'bottom' | 'left';

export interface TileMeta {
  /**
   * Edges (in the tile artwork's own unrotated orientation) that have a
   * street strip running *along* them, derived from visually inspecting
   * each tile's art in `public/images/tiles`. Zombicide street tiles paint
   * a street lane hugging an edge; two adjacent placed tiles whose facing
   * edges both carry a strip form a full two-lane boulevard, and a strip's
   * *ends* run off the perpendicular edges (or off the board). So "edge
   * has a road" here means "street surface runs along the inside of this
   * edge", not "a road crosses the middle of this edge". Tiles with no
   * entry (or an empty array) are interior-only / special-scene art
   * (mansion rooms, hedge maze, helipad, open field) with no street on
   * any edge.
   *
   * This is deliberately not exhaustive - it covers tiles 1-9, 16-21 (the
   * "street" family used by the example campaign and generally useful for
   * building connected maps). Extend it here as more tiles get used
   * elsewhere; don't guess a tile's edges without looking at its art.
   * Entries for 1R, 2R, 2V, 3R, 5R, 5V, 7V, 8V, 9V, 10V, 16V, 17V, 18V,
   * 19V were re-verified against the art rendered at high resolution
   * (several were wrong before that pass - 8V had a phantom left road,
   * 16V/18V were missing an edge, 17V listed bottom instead of left, 5R
   * listed a bottom strip its center building actually blocks); the rest
   * still date from the original lower-resolution inspection.
   */
  roadEdges: TileEdge[];
}

export const TILE_METADATA: Record<string, TileMeta> = {
  '1R': { roadEdges: ['top', 'right'] },
  '1V': { roadEdges: ['top', 'right'] },
  '2R': { roadEdges: ['top', 'right'] },
  '2V': { roadEdges: ['top', 'right'] },
  '3R': { roadEdges: ['top', 'bottom'] },
  '3V': { roadEdges: ['right', 'bottom'] },
  '4R': { roadEdges: ['top', 'bottom'] },
  '4V': { roadEdges: ['left', 'bottom'] },
  '5R': { roadEdges: ['top', 'right', 'left'] },
  '5V': { roadEdges: ['left'] },
  '6R': { roadEdges: ['left', 'right', 'bottom'] },
  '6V': { roadEdges: ['left'] },
  '7R': { roadEdges: ['top', 'right'] },
  '7V': { roadEdges: ['top'] },
  '8R': { roadEdges: ['top', 'bottom'] },
  '8V': { roadEdges: ['right'] },
  '9R': { roadEdges: ['top', 'right', 'bottom', 'left'] },
  '9V': { roadEdges: ['top'] },
  // 10R/11R/12R: helipad tiles. 10V/11V: open field with military vehicles.
  // 12V/13R/13V/14R/14V/15R/15V: Rue Morgue mansion rooms + hedge maze.
  // None of these have a street edge.
  '10R': { roadEdges: [] },
  '10V': { roadEdges: [] },
  '11R': { roadEdges: [] },
  '11V': { roadEdges: [] },
  '12R': { roadEdges: [] },
  '12V': { roadEdges: [] },
  '13R': { roadEdges: [] },
  '13V': { roadEdges: [] },
  '14R': { roadEdges: [] },
  '14V': { roadEdges: [] },
  '15R': { roadEdges: [] },
  '15V': { roadEdges: [] },
  '16R': { roadEdges: ['top', 'bottom'] },
  '16V': { roadEdges: ['top', 'left'] },
  '17R': { roadEdges: ['top'] },
  '17V': { roadEdges: ['top', 'left'] },
  '18R': { roadEdges: ['top', 'bottom'] },
  '18V': { roadEdges: ['top', 'right'] },
  '19R': { roadEdges: ['top', 'bottom'] },
  '19V': { roadEdges: [] },
  '20R': { roadEdges: ['top', 'bottom'] },
  '20V': { roadEdges: ['top', 'bottom'] },
  '21R': { roadEdges: ['top', 'bottom'] },
  '21V': { roadEdges: ['top', 'right', 'bottom', 'left'] },
};

const EDGE_ORDER: TileEdge[] = ['top', 'right', 'bottom', 'left'];

/**
 * Rotates a tile's base `roadEdges` by its placed rotation, returning which
 * *physical* edges (top/right/bottom/left as actually rendered on the
 * board) are streets. CSS `rotate(deg)` is clockwise, and rotating a tile
 * clockwise moves its top edge to where the right edge was, so a positive
 * rotation step shifts each entry forward through `EDGE_ORDER`.
 */
export function rotatedRoadEdges(tileName: string, rotation: TileRotation): TileEdge[] {
  const base = TILE_METADATA[tileName]?.roadEdges ?? [];
  const steps = (rotation / 90) % 4;
  return base.map((edge) => EDGE_ORDER[(EDGE_ORDER.indexOf(edge) + steps) % 4]);
}
