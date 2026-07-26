import type { LegendPosition, PlacedTile } from '../../data/types';
import { GRID_SIZE, MAP_GRID_CELLS } from '../../data/mapGeometry';

export const MAP_GRID_SIZE = MAP_GRID_CELLS;

export interface TileBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function getTileBounds(tiles: PlacedTile[]): TileBounds | null {
  if (tiles.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const tile of tiles) {
    minX = Math.min(minX, tile.gridX);
    minY = Math.min(minY, tile.gridY);
    maxX = Math.max(maxX, tile.gridX);
    maxY = Math.max(maxY, tile.gridY);
  }
  return { minX, minY, maxX, maxY };
}

/** Map's rendered pixel size, matching the same bounds->pixels conversion MapDiagramView draws with. */
export function getMapPixelSize(tiles: PlacedTile[]): { width: number; height: number } {
  const bounds = getTileBounds(tiles);
  if (!bounds) return { width: GRID_SIZE, height: GRID_SIZE };
  return {
    width: (bounds.maxX - bounds.minX + 1) * GRID_SIZE,
    height: (bounds.maxY - bounds.minY + 1) * GRID_SIZE,
  };
}

/**
 * Builds a trimmed grid of tile names for the "required tiles" diagram,
 * dropping fully-empty rows/columns around the placed tiles. Mirrors the
 * old prototype's test()/removeEmpty() behavior but operates on plain data
 * instead of scanning Fabric canvas objects.
 */
export function buildTileDiagram(tiles: PlacedTile[], gridSize = MAP_GRID_SIZE): (string | null)[][] {
  const bounds = getTileBounds(tiles);
  if (!bounds) return [];

  const matrix: (string | null)[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(null));
  for (const tile of tiles) {
    if (tile.gridX >= 0 && tile.gridX < gridSize && tile.gridY >= 0 && tile.gridY < gridSize) {
      matrix[tile.gridY][tile.gridX] = tile.tileName;
    }
  }

  const { minX, minY, maxX, maxY } = bounds;
  const trimmed: (string | null)[][] = [];
  for (let y = minY; y <= maxY; y++) {
    const row: (string | null)[] = [];
    for (let x = minX; x <= maxX; x++) {
      row.push(matrix[y]?.[x] ?? null);
    }
    trimmed.push(row);
  }
  return trimmed;
}

export function requiredTileNames(tiles: PlacedTile[]): string[] {
  return buildTileDiagram(tiles)
    .flat()
    .filter((name): name is string => name !== null);
}

/**
 * Resolves 'auto' down to a concrete side: a map that's wider than it is
 * tall puts the legend below it rather than squeezing a narrow legend
 * column next to a wide map. Explicit (non-auto) choices pass through
 * unchanged. `position` accepts undefined defensively - older exported
 * campaigns predate this field and importExport.ts does a loose cast
 * rather than strict schema validation (see CLAUDE.md), so it can be
 * missing on data loaded from disk.
 */
export function resolveLegendPosition(
  position: LegendPosition | undefined,
  tiles: PlacedTile[],
): Exclude<LegendPosition, 'auto'> {
  if (position && position !== 'auto') return position;
  const bounds = getTileBounds(tiles);
  if (!bounds) return 'right';
  const widthCells = bounds.maxX - bounds.minX + 1;
  const heightCells = bounds.maxY - bounds.minY + 1;
  return widthCells > heightCells ? 'bottom' : 'right';
}
