import type { LegendPosition, PlacedTile } from '../../data/types';
import { GRID_SIZE, MAP_GRID_CELLS } from '../../data/mapGeometry';
import { tileSizeRatio, tileLaneOffset } from '../../data/tileShapeOverrides';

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

// Sub-cell grid the outline is actually traced on - 3 so it lines up exactly
// with tileShapeOverrides.ts's LANE_STEP (GRID_SIZE/3), the granularity a
// narrow "train car" tile's own rendered footprint and lane offset are
// already defined in. A normal square tile just occupies all 9 of its
// cell's sub-cells, so tracing at this finer grid reproduces the exact same
// 4-edges-per-cell outline as before for every ordinary map (just as 3
// collinear sub-segments instead of 1 long one - visually identical, only
// slightly more SVG segments); a narrow tile instead only occupies the 1x3
// or 3x1 strip of sub-cells its actual art covers, so the traced outline
// hugs that strip instead of the full cell square.
const OUTLINE_SUBDIVS = 3;

/**
 * Occupied-sub-cell bookkeeping shared by getMapOutlineSegments (the
 * outline trace, below) and getMapEdgeSpans (how far a legend attached to
 * a given page side may extend, further below) - both need the exact same
 * "which OUTLINE_SUBDIVS-per-cell sub-cells does each tile's actual
 * rendered art cover" computation (accounting for tileShapeOverrides.ts's
 * narrow "train car" tiles and their rotation/lane offset), so it's
 * extracted here rather than duplicated. This is a pure, behavior-
 * preserving extraction of what used to be inlined at the top of
 * getMapOutlineSegments - see tileDiagram.test.ts's characterization tests
 * pinning that function's exact output, added specifically to guard this
 * move.
 */
export interface SubCellOccupancy {
  /** "sx,sy" keys of every occupied sub-cell, in absolute sub-grid coords. */
  cells: Set<string>;
  /** Sub-grid coords of the BOUNDING BOX's top-left corner - the origin
   * MapDiagramView positions everything against. NOT the same as
   * minSubX/minSubY: a narrow tile can leave the bounding box's own edge
   * sub-cells unoccupied. */
  originSubX: number;
  originSubY: number;
  /** gridSize / OUTLINE_SUBDIVS. */
  subSize: number;
  /** Inclusive extents of the OCCUPIED sub-cells (absolute coords) - the
   * map's real silhouette edges. */
  minSubX: number;
  maxSubX: number;
  minSubY: number;
  maxSubY: number;
}

/** Returns null iff getTileBounds(tiles) is null (no tiles). */
export function getTileSubCells(tiles: PlacedTile[], gridSize = GRID_SIZE): SubCellOccupancy | null {
  const bounds = getTileBounds(tiles);
  if (!bounds) return null;
  const subSize = gridSize / OUTLINE_SUBDIVS;
  const cells = new Set<string>();
  let minSubX = Infinity;
  let maxSubX = -Infinity;
  let minSubY = Infinity;
  let maxSubY = -Infinity;
  for (const tile of tiles) {
    const { widthRatio, heightRatio } = tileSizeRatio(tile.tileName);
    // CSS rotates each tile's rendered box around its own center, so at
    // 90/270 the on-screen (axis-aligned) width/height are the unrotated
    // ratios swapped - matches MapDiagramView's `transform: rotate(...)`
    // on a box already sized/centered in the tile's own unrotated frame.
    const swapped = tile.rotation === 90 || tile.rotation === 270;
    const subW = Math.round((swapped ? heightRatio : widthRatio) * OUTLINE_SUBDIVS);
    const subH = Math.round((swapped ? widthRatio : heightRatio) * OUTLINE_SUBDIVS);
    const { dx, dy } = tileLaneOffset(tile.tileName, tile.rotation, tile.subLane ?? 0);
    const centerSubX = OUTLINE_SUBDIVS / 2 + dx / subSize;
    const centerSubY = OUTLINE_SUBDIVS / 2 + dy / subSize;
    const startSubX = tile.gridX * OUTLINE_SUBDIVS + Math.round(centerSubX - subW / 2);
    const startSubY = tile.gridY * OUTLINE_SUBDIVS + Math.round(centerSubY - subH / 2);
    for (let iy = 0; iy < subH; iy++) {
      for (let ix = 0; ix < subW; ix++) {
        const sx = startSubX + ix;
        const sy = startSubY + iy;
        cells.add(`${sx},${sy}`);
        if (sx < minSubX) minSubX = sx;
        if (sx > maxSubX) maxSubX = sx;
        if (sy < minSubY) minSubY = sy;
        if (sy > maxSubY) maxSubY = sy;
      }
    }
  }
  return {
    cells,
    originSubX: bounds.minX * OUTLINE_SUBDIVS,
    originSubY: bounds.minY * OUTLINE_SUBDIVS,
    subSize,
    minSubX,
    maxSubX,
    minSubY,
    maxSubY,
  };
}

/**
 * Traces the outer boundary of the placed tiles' own rendered footprint
 * (the union of the sub-cell area each tile's actual art covers - see
 * OUTLINE_SUBDIVS above), not the bounding rectangle around them - each
 * segment is one edge of one occupied sub-cell that faces an unoccupied (or
 * off-map) neighbor. An L-shaped or staircase layout gets a border that
 * follows its actual silhouette instead of a rectangle that also encloses
 * the empty cells around it; a narrow non-square tile (tileShapeOverrides.ts)
 * gets a border hugging its own smaller rendered rectangle rather than the
 * full GRID_SIZE cell it logically occupies for adjacency purposes.
 * Coordinates are pixel offsets relative to the bounds' top-left corner,
 * matching how MapDiagramView positions tiles (`tile.gridX * gridSize -
 * originX`).
 */
export function getMapOutlineSegments(tiles: PlacedTile[], gridSize = GRID_SIZE): OutlineSegment[] {
  const occ = getTileSubCells(tiles, gridSize);
  if (!occ) return [];
  const { cells: subCells, originSubX, originSubY, subSize } = occ;
  // Collected in sub-cell integer coordinates first, then merged (below)
  // before ever multiplying by subSize - a run of several unit edges along
  // an ordinary square tile's side (or several square tiles in a row) is
  // combined back into one long segment exactly like the old whole-cell
  // version produced, rather than leaving it as visually-identical but
  // needlessly numerous 1-sub-cell-long pieces.
  const hEdges: { y: number; x1: number; x2: number }[] = [];
  const vEdges: { x: number; y1: number; y2: number }[] = [];
  for (const cellKey of subCells) {
    const [gx, gy] = cellKey.split(',').map(Number);
    if (!subCells.has(`${gx},${gy - 1}`)) hEdges.push({ y: gy, x1: gx, x2: gx + 1 });
    if (!subCells.has(`${gx},${gy + 1}`)) hEdges.push({ y: gy + 1, x1: gx, x2: gx + 1 });
    if (!subCells.has(`${gx - 1},${gy}`)) vEdges.push({ x: gx, y1: gy, y2: gy + 1 });
    if (!subCells.has(`${gx + 1},${gy}`)) vEdges.push({ x: gx + 1, y1: gy, y2: gy + 1 });
  }

  const segments: OutlineSegment[] = [];
  const byY = new Map<number, { x1: number; x2: number }[]>();
  for (const e of hEdges) {
    (byY.get(e.y) ?? byY.set(e.y, []).get(e.y)!).push({ x1: e.x1, x2: e.x2 });
  }
  for (const [y, runs] of byY) {
    runs.sort((a, b) => a.x1 - b.x1);
    for (const run of runs) {
      const last = segments[segments.length - 1];
      if (last && last.y1 === (y - originSubY) * subSize && last.x2 === (run.x1 - originSubX) * subSize) {
        last.x2 = (run.x2 - originSubX) * subSize;
      } else {
        const py = (y - originSubY) * subSize;
        segments.push({ x1: (run.x1 - originSubX) * subSize, y1: py, x2: (run.x2 - originSubX) * subSize, y2: py });
      }
    }
  }
  const vSegments: OutlineSegment[] = [];
  const byX = new Map<number, { y1: number; y2: number }[]>();
  for (const e of vEdges) {
    (byX.get(e.x) ?? byX.set(e.x, []).get(e.x)!).push({ y1: e.y1, y2: e.y2 });
  }
  for (const [x, runs] of byX) {
    runs.sort((a, b) => a.y1 - b.y1);
    for (const run of runs) {
      const last = vSegments[vSegments.length - 1];
      if (last && last.x1 === (x - originSubX) * subSize && last.y2 === (run.y1 - originSubY) * subSize) {
        last.y2 = (run.y2 - originSubY) * subSize;
      } else {
        const px = (x - originSubX) * subSize;
        vSegments.push({ x1: px, y1: (run.y1 - originSubY) * subSize, x2: px, y2: (run.y2 - originSubY) * subSize });
      }
    }
  }
  return [...segments, ...vSegments];
}

export type MapSide = 'top' | 'right' | 'bottom' | 'left';

export interface EdgeSpan {
  /** Native px offset of the span's start along the edge's own axis,
   * measured from the map's BOUNDING BOX origin (from the top for
   * left/right, from the left for top/bottom). */
  start: number;
  /** Native px length of the span. 0 only for an empty map. */
  length: number;
}

/**
 * OUTLINE_SUBDIVS - 1. Lets any tile within the same outermost GRID cell
 * count as edge-flush: for ordinary square tiles every shortfall is a
 * multiple of 3 sub-cells, so this is a no-op there; it only stops a single
 * narrow/rotated 1/3-size tile from disqualifying the full-size tiles
 * sharing its row or column.
 */
const EDGE_FLUSH_SLACK_SUBCELLS = OUTLINE_SUBDIVS - 1;

/**
 * How far a legend attached to a given page side may extend alongside the
 * map - the union extent of the tiles that actually REACH that side's
 * outer edge (within EDGE_FLUSH_SLACK_SUBCELLS slack), not the full
 * bounding rectangle (see getTileBounds/getMapPixelSize, which describe
 * the rectangle instead). An irregular (L-shaped/staircase) map has sides
 * a legend can't run the map's full length alongside without overhanging
 * empty space, and resolveLegendPosition (below) uses this instead of raw
 * row/column run-lengths to decide where the legend goes. Internal gaps
 * within a span are deliberately NOT excluded - only the min/max extent of
 * the edge-flush tiles matters, matching how a single rectangular legend
 * box would actually sit alongside them (it can't route around a gap
 * anyway). Returns all-zero spans for an empty map, matching
 * getMapOutlineSegments' empty-array convention.
 */
export function getMapEdgeSpans(tiles: PlacedTile[], gridSize = GRID_SIZE): Record<MapSide, EdgeSpan> {
  const occ = getTileSubCells(tiles, gridSize);
  if (!occ) {
    const empty: EdgeSpan = { start: 0, length: 0 };
    return { top: empty, right: empty, bottom: empty, left: empty };
  }
  const { cells, originSubX, originSubY, minSubX, maxSubX, minSubY, maxSubY } = occ;

  // Folds every occupied sub-cell matching `include` down to the min/max of
  // `pick` (the perpendicular axis) - e.g. for the right edge, `include`
  // keeps only cells near the map's max sx, and `pick` reads their sy so
  // the span covers every one of those cells' vertical extent.
  const fold = (include: (sx: number, sy: number) => boolean, pick: (sx: number, sy: number) => number) => {
    let min = Infinity;
    let max = -Infinity;
    for (const key of cells) {
      const [sx, sy] = key.split(',').map(Number);
      if (!include(sx, sy)) continue;
      const v = pick(sx, sy);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min, max };
  };

  // Integer-first: (subUnits * gridSize) / OUTLINE_SUBDIVS, NOT
  // subUnits * occ.subSize - the latter drifts under floating point
  // (3 * (128/3) === 127.99999999999999, while (3 * 128) / 3 === 128
  // exactly), and callers (e.g. resolveLegendPosition's tie-breaking)
  // depend on exact equality between spans that should be identical.
  const toSpan = (minS: number, maxS: number, origin: number): EdgeSpan => ({
    start: ((minS - origin) * gridSize) / OUTLINE_SUBDIVS,
    length: ((maxS + 1 - minS) * gridSize) / OUTLINE_SUBDIVS,
  });

  const rightRun = fold((sx) => sx >= maxSubX - EDGE_FLUSH_SLACK_SUBCELLS, (_sx, sy) => sy);
  const leftRun = fold((sx) => sx <= minSubX + EDGE_FLUSH_SLACK_SUBCELLS, (_sx, sy) => sy);
  const bottomRun = fold((_sx, sy) => sy >= maxSubY - EDGE_FLUSH_SLACK_SUBCELLS, (sx) => sx);
  const topRun = fold((_sx, sy) => sy <= minSubY + EDGE_FLUSH_SLACK_SUBCELLS, (sx) => sx);

  return {
    right: toSpan(rightRun.min, rightRun.max, originSubY),
    left: toSpan(leftRun.min, leftRun.max, originSubY),
    bottom: toSpan(bottomRun.min, bottomRun.max, originSubX),
    top: toSpan(topRun.min, topRun.max, originSubX),
  };
}

/** All four MapSide values, in the same top/right/bottom/left order every
 * other per-side loop in this file already uses. */
const ALL_SIDES: MapSide[] = ['top', 'right', 'bottom', 'left'];

// Float tolerance for legalLegendSides' `length >= gridSize` check - toSpan
// (getMapEdgeSpans, above) is integer-first specifically so exact equality
// holds for an ordinary tile grid ((3 * 128) / 3 === 128 exactly, not
// 127.99999999999999), but this guards against float drift rather than
// depending on that holding for every possible caller-supplied gridSize.
const LEGAL_SIDE_EPS = 0.01;

/**
 * Which of the map's four sides are legal legend-ATTACHMENT sides at all - a
 * side whose edge-flush span (getMapEdgeSpans, above) is shorter than one
 * full grid cell is not a legal side for the legend to sit against, full
 * stop, regardless of what resolveLegendPosition's aspect-ratio/longest-span
 * logic would otherwise pick. `EDGE_FLUSH_SLACK_SUBCELLS` already lets a
 * side reached by one narrow/rotated tile alongside full-size neighbors
 * still count as a full GRID_SIZE-long run (see that constant's own doc
 * comment), so a side that still fails this check is one reached ONLY by
 * narrow/rotated tiles with no full-size neighbor at all to rescue it - the
 * Western "train car" tile sitting by itself is the motivating case (see
 * multi-game-tile-catalog.md) - genuinely too short a run to hang a legend
 * box alongside.
 *
 * Two deliberate fallbacks, both returning ALL four sides so the legend is
 * never left with nowhere legal to attach: an EMPTY map (all-zero spans,
 * matching solveMissionLayout's own full-extent fallback for that same
 * case - see missionLayout.ts's `spanFallbackNative`), and the case where
 * the filter would otherwise leave NOTHING legal (every side reached solely
 * by narrow tiles) - a legend has to render somewhere even then, and "no
 * legal side" would leave resolveLegendPosition with no candidate to fall
 * back to at all.
 */
export function legalLegendSides(tiles: PlacedTile[], gridSize = GRID_SIZE): MapSide[] {
  const spans = getMapEdgeSpans(tiles, gridSize);
  const isEmptyMap = ALL_SIDES.every((side) => spans[side].length === 0);
  if (isEmptyMap) return ALL_SIDES;
  const legal = ALL_SIDES.filter((side) => spans[side].length >= gridSize - LEGAL_SIDE_EPS);
  return legal.length > 0 ? legal : ALL_SIDES;
}

/**
 * Resolves 'auto' down to a concrete side, restricted to `legalLegendSides`
 * (above) - a side whose edge-flush span is shorter than one tile is never a
 * candidate, explicit or auto. `position` accepts undefined defensively -
 * older exported campaigns predate this field and importExport.ts does a
 * loose cast rather than strict schema validation (see CLAUDE.md), so it
 * can be missing on data loaded from disk.
 *
 * An EXPLICIT (non-auto) position that is still legal passes through
 * unchanged, as always. An explicit position that is NOT (or no longer)
 * legal - a map edited after the legend was already placed against a side
 * that's since lost its edge-flush tiles - falls through to the auto
 * resolution below instead of passing straight through: a REVERSAL of this
 * function's earlier behavior, where an explicit choice was never
 * second-guessed regardless of what the map actually looked like.
 *
 * For a solid rectangular layout (every cell in the bounds is occupied),
 * this is just aspect ratio: wider-than-tall puts the legend below it
 * rather than squeezing a narrow column next to a wide map, everything
 * else defaults to the right. (In practice every side of a genuinely solid
 * rectangle is always legal - a bounding box at least 1 cell deep already
 * gives every side a full GRID_SIZE run - but the preferred side is still
 * checked against the legal set before being returned, for the same
 * degenerate all-narrow-tiles reason legalLegendSides' own fallback exists;
 * if it somehow isn't legal, this falls through to the longest-span search
 * below rather than forcing an illegal side.)
 *
 * For an irregular layout (gaps in the bounding rectangle - an L-shape, a
 * staircase/pyramid, etc.), aspect ratio of the *bounding box* is the
 * wrong question - a map with rows of 3/2/1 tiles is a 3x3 bounding box
 * (a "square", favoring neither side) but has a full 3-long row across
 * the top and a full 3-long column down the left, so the legend belongs
 * flush against whichever of those actually has tiles the whole way
 * along it. This is decided from getMapEdgeSpans (above): the side whose
 * span is longest wins, among LEGAL sides only - a longer span means a
 * legend attached there can run alongside more of the map's own silhouette
 * without overhanging empty space. Ties are broken left/right over
 * top/bottom first (matching the preference for a solid rectangle, and
 * settling the "3x3 pyramid" tie the same way the old row/column-run
 * implementation did), then right over left, then bottom over top - an
 * arbitrary but fixed choice, since a true 4-way tie has no principled
 * winner.
 */
export function resolveLegendPosition(
  position: LegendPosition | undefined,
  tiles: PlacedTile[],
): Exclude<LegendPosition, 'auto'> {
  const legalSides = legalLegendSides(tiles);
  if (position && position !== 'auto' && legalSides.includes(position)) return position;
  const bounds = getTileBounds(tiles);
  if (!bounds) return 'right';
  const { minX, minY, maxX, maxY } = bounds;
  const widthCells = maxX - minX + 1;
  const heightCells = maxY - minY + 1;

  const cells = new Set(tiles.map((t) => `${t.gridX},${t.gridY}`));
  if (cells.size === widthCells * heightCells) {
    const preferred: MapSide = widthCells > heightCells ? 'bottom' : 'right';
    if (legalSides.includes(preferred)) return preferred;
    // Degenerate case (see this function's own doc comment): a "solid"
    // layout whose preferred side is nonetheless illegal - fall through to
    // the general longest-span search below rather than returning it anyway.
  }

  // Ascending tie-break preference: top loses to everything, bottom beats
  // top, left beats top/bottom, right beats everything else.
  const TIE_BREAK_PRIORITY: Record<MapSide, number> = { top: 0, bottom: 1, left: 2, right: 3 };
  const spans = getMapEdgeSpans(tiles);
  let best: MapSide | null = null;
  let bestLength = -Infinity;
  for (const side of legalSides) {
    const { length } = spans[side];
    if (best === null || length > bestLength || (length === bestLength && TIE_BREAK_PRIORITY[side] > TIE_BREAK_PRIORITY[best])) {
      bestLength = length;
      best = side;
    }
  }
  // legalSides is never empty (legalLegendSides' own fallback guarantees at
  // least one side), so best is never actually null here - the ?? is a type
  // narrowing formality, not a reachable runtime fallback.
  return best ?? 'right';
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
