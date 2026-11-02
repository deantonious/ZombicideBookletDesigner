import { GRID_SIZE } from '../../data/mapGeometry';
import { tileLaneOffset, tileSizeRatio } from '../../data/tileShapeOverrides';
import type { MapState } from '../../data/types';
import { getTileBounds } from '../map/tileDiagram';

/** One tile to draw: centre and unrotated size in map pixels (origin = top-left of the tile bounds), clockwise rotation in degrees. */
export interface ThumbTileOp {
  tileName: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
}

/** One token to draw: centre in map pixels; drawn at the image's natural size times `scale`. */
export interface ThumbTokenOp {
  tokenName: string;
  cx: number;
  cy: number;
  scale: number;
  rotation: number;
}

export interface ThumbnailOps {
  /** Size of the whole map in map pixels (the same box the booklet diagram draws). */
  width: number;
  height: number;
  tiles: ThumbTileOp[];
  tokens: ThumbTokenOp[];
}

/**
 * Pure description of a static map render for the generator preview: the
 * same geometry as `MapDiagramView` (tile cell + narrow-tile lane offsets,
 * token centres, tokens by `order`) with no DOM or image access, so it can
 * be unit-tested and memoized. Returns null for a map with no tiles.
 */
export function buildThumbnailOps(map: Pick<MapState, 'tiles' | 'tokens'>): ThumbnailOps | null {
  const bounds = getTileBounds(map.tiles);
  if (!bounds) return null;
  const originX = bounds.minX * GRID_SIZE;
  const originY = bounds.minY * GRID_SIZE;
  return {
    width: (bounds.maxX - bounds.minX + 1) * GRID_SIZE,
    height: (bounds.maxY - bounds.minY + 1) * GRID_SIZE,
    tiles: map.tiles.map((t) => {
      const { widthRatio, heightRatio } = tileSizeRatio(t.tileName);
      const w = GRID_SIZE * widthRatio;
      const h = GRID_SIZE * heightRatio;
      const { dx, dy } = tileLaneOffset(t.tileName, t.rotation, t.subLane ?? 0);
      return {
        tileName: t.tileName,
        cx: t.gridX * GRID_SIZE - originX + GRID_SIZE / 2 + dx,
        cy: t.gridY * GRID_SIZE - originY + GRID_SIZE / 2 + dy,
        w,
        h,
        rotation: t.rotation,
      };
    }),
    tokens: [...map.tokens]
      .sort((a, b) => a.order - b.order)
      .map((t) => ({ tokenName: t.tokenName, cx: t.x - originX, cy: t.y - originY, scale: t.scale, rotation: t.rotation })),
  };
}
