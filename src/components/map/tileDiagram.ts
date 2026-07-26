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

export interface OutlineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Traces the outer boundary of the placed tiles' own footprint (the union
 * of their grid cells), not the bounding rectangle around them - each
 * segment is one edge of one occupied cell that faces an unoccupied (or
 * off-map) neighbor. An L-shaped or staircase layout gets a border that
 * follows its actual silhouette instead of a rectangle that also encloses
 * the empty cells around it. Coordinates are pixel offsets relative to the
 * bounds' top-left corner, matching how MapDiagramView positions tiles
 * (`tile.gridX * gridSize - originX`).
 */
export function getMapOutlineSegments(tiles: PlacedTile[], gridSize = GRID_SIZE): OutlineSegment[] {
  const bounds = getTileBounds(tiles);
  if (!bounds) return [];
  const cells = new Set(tiles.map((t) => `${t.gridX},${t.gridY}`));
  const segments: OutlineSegment[] = [];
  for (const cellKey of cells) {
    const [gx, gy] = cellKey.split(',').map(Number);
    const left = (gx - bounds.minX) * gridSize;
    const top = (gy - bounds.minY) * gridSize;
    const right = left + gridSize;
    const bottom = top + gridSize;
    if (!cells.has(`${gx},${gy - 1}`)) segments.push({ x1: left, y1: top, x2: right, y2: top });
    if (!cells.has(`${gx},${gy + 1}`)) segments.push({ x1: left, y1: bottom, x2: right, y2: bottom });
    if (!cells.has(`${gx - 1},${gy}`)) segments.push({ x1: left, y1: top, x2: left, y2: bottom });
    if (!cells.has(`${gx + 1},${gy}`)) segments.push({ x1: right, y1: top, x2: right, y2: bottom });
  }
  return segments;
}

/**
 * Resolves 'auto' down to a concrete side. Explicit (non-auto) choices
 * pass through unchanged. `position` accepts undefined defensively -
 * older exported campaigns predate this field and importExport.ts does a
 * loose cast rather than strict schema validation (see CLAUDE.md), so it
 * can be missing on data loaded from disk.
 *
 * For a solid rectangular layout (every cell in the bounds is occupied),
 * this is just aspect ratio: wider-than-tall puts the legend below it
 * rather than squeezing a narrow column next to a wide map, everything
 * else defaults to the right.
 *
 * For an irregular layout (gaps in the bounding rectangle - an L-shape, a
 * staircase/pyramid, etc.), aspect ratio of the *bounding box* is the
 * wrong question - a map with rows of 3/2/1 tiles is a 3x3 bounding box
 * (a "square", favoring neither side) but has a full 3-long row across
 * the top and a full 3-long column down the left, so the legend belongs
 * flush against whichever of those actually has tiles the whole way
 * along it. Find the longest contiguous run of occupied cells in any
 * single row and in any single column: left/right (whichever edge column
 * touches the longest column run) is preferred whenever it's at least as
 * long as the longest row run, and top/bottom is only used when the row
 * run is strictly longer - this also settles the "3x3 pyramid" tie in
 * favor of left/right, matching the preference for a solid rectangle.
 */
export function resolveLegendPosition(
  position: LegendPosition | undefined,
  tiles: PlacedTile[],
): Exclude<LegendPosition, 'auto'> {
  if (position && position !== 'auto') return position;
  const bounds = getTileBounds(tiles);
  if (!bounds) return 'right';
  const { minX, minY, maxX, maxY } = bounds;
  const widthCells = maxX - minX + 1;
  const heightCells = maxY - minY + 1;

  const cells = new Set(tiles.map((t) => `${t.gridX},${t.gridY}`));
  if (cells.size === widthCells * heightCells) {
    return widthCells > heightCells ? 'bottom' : 'right';
  }

  const longestRun = (length: number, hasCell: (i: number) => boolean): number => {
    let run = 0;
    let max = 0;
    for (let i = 0; i < length; i++) {
      run = hasCell(i) ? run + 1 : 0;
      if (run > max) max = run;
    }
    return max;
  };

  const rowRun: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    rowRun.push(longestRun(widthCells, (i) => cells.has(`${minX + i},${y}`)));
  }
  const colRun: number[] = [];
  for (let x = minX; x <= maxX; x++) {
    colRun.push(longestRun(heightCells, (i) => cells.has(`${x},${minY + i}`)));
  }

  const maxRowRun = Math.max(...rowRun);
  const maxColRun = Math.max(...colRun);

  if (maxColRun >= maxRowRun) return colRun[0] === maxColRun ? 'left' : 'right';
  return rowRun[0] === maxRowRun ? 'top' : 'bottom';
}

/**
 * Clamps a point to the union of placed tiles' own grid cells, not just
 * their rectangular bounding box - so a token can't rest in an unoccupied
 * notch of an irregular (L-shaped/staircase) layout, which the old
 * bounding-box-only clamp allowed (see useFabricCanvas.ts). If the point
 * already falls within an occupied cell it's returned unchanged; otherwise
 * it's pulled into whichever occupied cell is nearest (by grid distance)
 * and clamped to that cell's own pixel bounds.
 */
export function clampPointToTiles(tiles: PlacedTile[], x: number, y: number, gridSize = GRID_SIZE): { x: number; y: number } {
  if (tiles.length === 0) return { x, y };
  const gx = Math.floor(x / gridSize);
  const gy = Math.floor(y / gridSize);
  const cells = new Set(tiles.map((t) => `${t.gridX},${t.gridY}`));
  if (cells.has(`${gx},${gy}`)) return { x, y };

  let nearest = tiles[0];
  let bestDist = Infinity;
  for (const tile of tiles) {
    const dx = tile.gridX - gx;
    const dy = tile.gridY - gy;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      nearest = tile;
    }
  }
  const minX = nearest.gridX * gridSize;
  const minY = nearest.gridY * gridSize;
  return {
    x: Math.min(Math.max(x, minX), minX + gridSize),
    y: Math.min(Math.max(y, minY), minY + gridSize),
  };
}

export interface EmptyRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Largest axis-aligned rectangle of unoccupied cells within the tile
 * bounding box, in the same pixel coordinate space MapDiagramView uses
 * for placed tiles (origin at the bounds' top-left corner). Returns null
 * when there are no tiles, or the bounding box is fully occupied (a solid
 * rectangle has no empty space to reclaim). Classic "largest rectangle in
 * a binary matrix" via a per-row largest-rectangle-in-histogram scan.
 */
export function getLargestEmptyRect(tiles: PlacedTile[], gridSize = GRID_SIZE): EmptyRect | null {
  const bounds = getTileBounds(tiles);
  if (!bounds) return null;
  const { minX, minY, maxX, maxY } = bounds;
  const widthCells = maxX - minX + 1;
  const heightCells = maxY - minY + 1;
  const cells = new Set(tiles.map((t) => `${t.gridX},${t.gridY}`));

  const heights = new Array(widthCells).fill(0);
  let best: { x: number; y: number; width: number; height: number } | null = null;
  let bestArea = 0;

  for (let y = 0; y < heightCells; y++) {
    for (let x = 0; x < widthCells; x++) {
      heights[x] = cells.has(`${minX + x},${minY + y}`) ? 0 : heights[x] + 1;
    }
    const stack: number[] = [];
    for (let x = 0; x <= widthCells; x++) {
      const barHeight = x === widthCells ? 0 : heights[x];
      while (stack.length > 0 && heights[stack[stack.length - 1]] >= barHeight) {
        const top = stack.pop()!;
        const poppedHeight = heights[top];
        const left = stack.length === 0 ? 0 : stack[stack.length - 1] + 1;
        const width = x - left;
        const area = poppedHeight * width;
        if (area > bestArea) {
          bestArea = area;
          best = { x: left, y: y - poppedHeight + 1, width, height: poppedHeight };
        }
      }
      stack.push(x);
    }
  }

  if (!best) return null;
  return {
    left: best.x * gridSize,
    top: best.y * gridSize,
    width: best.width * gridSize,
    height: best.height * gridSize,
  };
}

/**
 * Pixel-space size of one required-tiles diagram chip, incl. its margin
 * (`.tile` in print.css: 26pt square + 1px margin on every side) - kept
 * as a rounded-up constant rather than measured from the DOM since
 * print.css is the only source of truth for it and this needs to run
 * before anything is rendered (see getInlineTileDiagramRect).
 */
export const TILE_DIAGRAM_CHIP_PX = 40;

/**
 * Where to render the "required tiles" diagram *inside* the map's own
 * empty space instead of as a separate block above it - the diagram is
 * the same shape as the map (see buildTileDiagram) but at a much smaller
 * scale (~40px/cell vs. the map's own GRID_SIZE), so it often fits inside
 * a single empty region of an irregular (non-rectangular) layout. Returns
 * null - meaning "render the diagram above the map as usual" - when the
 * map is a solid rectangle (no empty space to use) or the diagram doesn't
 * actually fit inside the largest empty rectangle available.
 */
export function getInlineTileDiagramRect(tiles: PlacedTile[]): EmptyRect | null {
  const bounds = getTileBounds(tiles);
  if (!bounds) return null;
  const widthCells = bounds.maxX - bounds.minX + 1;
  const heightCells = bounds.maxY - bounds.minY + 1;
  const rect = getLargestEmptyRect(tiles);
  if (!rect) return null;
  if (widthCells * TILE_DIAGRAM_CHIP_PX > rect.width || heightCells * TILE_DIAGRAM_CHIP_PX > rect.height) return null;
  return rect;
}
