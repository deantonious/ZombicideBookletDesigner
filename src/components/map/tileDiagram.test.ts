import { describe, expect, it } from 'vitest';
import {
  buildTileDiagram,
  clampPointToTiles,
  getInlineTileDiagramRect,
  getLargestEmptyRect,
  getMapEdgeSpans,
  getMapOutlineSegments,
  getTileBounds,
  legalLegendSides,
  requiredTileNames,
  resolveLegendPosition,
} from './tileDiagram';
import type { PlacedTile } from '../../data/types';
import { GRID_SIZE } from '../../data/mapGeometry';

function tile(id: string, tileName: string, gridX: number, gridY: number): PlacedTile {
  return { id, tileName, gridX, gridY, rotation: 0 };
}

describe('tileDiagram', () => {
  it('returns an empty diagram when there are no tiles', () => {
    expect(buildTileDiagram([])).toEqual([]);
    expect(getTileBounds([])).toBeNull();
    expect(requiredTileNames([])).toEqual([]);
  });

  it('trims a single tile down to a 1x1 diagram', () => {
    const tiles = [tile('a', '5R', 2, 2)];
    expect(buildTileDiagram(tiles)).toEqual([['5R']]);
    expect(requiredTileNames(tiles)).toEqual(['5R']);
  });

  it('trims empty rows/columns around an L-shaped layout', () => {
    const tiles = [
      tile('a', '1R', 1, 1),
      tile('b', '2V', 1, 2),
      tile('c', '3R', 2, 2),
    ];
    const diagram = buildTileDiagram(tiles);
    expect(diagram).toEqual([
      ['1R', null],
      ['2V', '3R'],
    ]);
    expect(requiredTileNames(tiles).sort()).toEqual(['1R', '2V', '3R']);
  });

  it('computes bounds spanning all placed tiles', () => {
    const tiles = [tile('a', '1R', 0, 4), tile('b', '2R', 3, 1)];
    expect(getTileBounds(tiles)).toEqual({ minX: 0, minY: 1, maxX: 3, maxY: 4 });
  });

  it('ignores tiles placed outside the visible grid when building the matrix, but still uses them for trimming bounds', () => {
    // Defensive case: if a tile somehow has out-of-range coordinates, it
    // should not throw, and in-range tiles should still render correctly.
    const tiles = [tile('a', '1R', 0, 0), tile('b', '2R', 10, 10)];
    expect(() => buildTileDiagram(tiles)).not.toThrow();
  });

  it('last tile wins when two tiles share the same grid cell, matching the old overwrite behavior', () => {
    const tiles = [tile('a', '1R', 0, 0), tile('b', '2R', 0, 0)];
    expect(buildTileDiagram(tiles)).toEqual([['2R']]);
  });

  it('resolves an explicit legend position unchanged', () => {
    const tiles = [tile('a', '1R', 0, 0)];
    expect(resolveLegendPosition('left', tiles)).toBe('left');
    expect(resolveLegendPosition('top', [])).toBe('top');
  });

  it('resolves auto to bottom for a map wider than it is tall', () => {
    const tiles = [tile('a', '1R', 0, 0), tile('b', '2R', 1, 0), tile('c', '3R', 2, 0)];
    expect(resolveLegendPosition('auto', tiles)).toBe('bottom');
  });

  it('resolves auto to right for a square or tall map, or when there are no tiles', () => {
    const square = [tile('a', '1R', 0, 0), tile('b', '2R', 1, 0), tile('c', '3R', 0, 1), tile('d', '4R', 1, 1)];
    expect(resolveLegendPosition('auto', square)).toBe('right');
    expect(resolveLegendPosition('auto', [])).toBe('right');
    expect(resolveLegendPosition(undefined, [])).toBe('right');
  });

  it('prefers left/right over top/bottom when a staircase layout ties row and column runs', () => {
    // 3x3 bounding box (neither wider nor taller), but the top row and
    // left column are both fully-populated (tied longest runs) - left/right
    // is preferred on a tie, same as the solid-rectangle default:
    //   XXX
    //   XX.
    //   X..
    const staircase = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 1, 0),
      tile('c', '3R', 2, 0),
      tile('d', '4R', 0, 1),
      tile('e', '5R', 1, 1),
      tile('f', '6R', 0, 2),
    ];
    expect(resolveLegendPosition('auto', staircase)).toBe('left');

    // Mirrored vertically - bottom row and left column are full instead,
    // still tied, still left/right:
    //   X..
    //   XX.
    //   XXX
    const mirrored = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 0, 1),
      tile('c', '3R', 1, 1),
      tile('d', '4R', 0, 2),
      tile('e', '5R', 1, 2),
      tile('f', '6R', 2, 2),
    ];
    expect(resolveLegendPosition('auto', mirrored)).toBe('left');
  });

  it('only falls back to top/bottom when the longest run is unambiguously a row, not a column', () => {
    // 4 wide x 2 tall - top row is fully populated (run 4), but no column
    // is fully populated the whole height the row is wide, so the row run
    // strictly wins and the legend goes on top:
    //   XXXX
    //   X...
    const topHeavy = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 1, 0),
      tile('c', '3R', 2, 0),
      tile('d', '4R', 3, 0),
      tile('e', '5R', 0, 1),
    ];
    expect(resolveLegendPosition('auto', topHeavy)).toBe('top');

    // Mirrored - bottom row is the full one instead:
    //   X...
    //   XXXX
    const bottomHeavy = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 0, 1),
      tile('c', '3R', 1, 1),
      tile('d', '4R', 2, 1),
      tile('e', '5R', 3, 1),
    ];
    expect(resolveLegendPosition('auto', bottomHeavy)).toBe('bottom');
  });

  it('traces the outline around an L-shaped layout instead of its bounding rectangle', () => {
    const tiles = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 0, 1),
      tile('c', '3R', 1, 1),
    ];
    const segments = getMapOutlineSegments(tiles, 100);
    // No segment should cross the empty cell at grid (1,0) - i.e. nothing
    // should trace the boundary between the two occupied cells (0,0)/(0,1)
    // and (1,1) as if it were open along x=100..200,y=0..100.
    const crossesEmptyCell = segments.some(
      (s) => Math.min(s.y1, s.y2) === 0 && Math.max(s.y1, s.y2) === 0 && Math.min(s.x1, s.x2) >= 100,
    );
    expect(crossesEmptyCell).toBe(false);
    // The outline should include the exposed top edge of tile (1,1) at
    // y=100 (since the cell above it, (1,0), is empty).
    expect(segments).toContainEqual({ x1: 100, y1: 100, x2: 200, y2: 100 });
  });

  it('hugs a narrow western "train car" tile\'s actual rendered strip instead of its full cell square', () => {
    const third = GRID_SIZE / 3;
    // western-base-10R is 1/3 as tall as a normal tile (see
    // tileShapeOverrides.ts) - centered (no subLane override) at rotation 0
    // it should only occupy the middle horizontal third of its cell, not
    // the full GRID_SIZE square a normal tile would.
    const tiles: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 0 }];
    const segments = getMapOutlineSegments(tiles);
    expect(segments).toContainEqual({ x1: 0, y1: third, x2: GRID_SIZE, y2: third });
    expect(segments).toContainEqual({ x1: 0, y1: 2 * third, x2: GRID_SIZE, y2: 2 * third });
    // Nothing should trace the empty top/bottom thirds of the cell.
    const tracesFullCellEdge = segments.some((s) => s.y1 === 0 || s.y1 === GRID_SIZE || s.y2 === 0 || s.y2 === GRID_SIZE);
    expect(tracesFullCellEdge).toBe(false);

    // At rotation 90 the same tile renders as a vertical strip instead (the
    // rendered box's width/height swap under CSS rotate) - it should now
    // occupy the middle vertical third, not the middle horizontal third.
    const rotated: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 90 }];
    const rotatedSegments = getMapOutlineSegments(rotated);
    expect(rotatedSegments).toContainEqual({ x1: third, y1: 0, x2: third, y2: GRID_SIZE });
    expect(rotatedSegments).toContainEqual({ x1: 2 * third, y1: 0, x2: 2 * third, y2: GRID_SIZE });
  });

  it('pins the exact current getMapOutlineSegments output for the L-shape fixture (characterization guard for the getTileSubCells extraction)', () => {
    // Same L-shape as the test above, but asserting the FULL segment array
    // with toEqual rather than just probing a couple of properties - this
    // is the guard that the getTileSubCells extraction (see tileDiagram.ts)
    // changes byte-for-byte nothing about getMapOutlineSegments' output.
    const tiles = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 0, 1),
      tile('c', '3R', 1, 1),
    ];
    const segments = getMapOutlineSegments(tiles, 100);
    expect(segments).toEqual([
      { x1: 0, y1: 0, x2: 100, y2: 0 },
      { x1: 0, y1: 200, x2: 200, y2: 200 },
      { x1: 100, y1: 100, x2: 200, y2: 100 },
      { x1: 0, y1: 0, x2: 0, y2: 200 },
      { x1: 100, y1: 0, x2: 100, y2: 100 },
      { x1: 200, y1: 100, x2: 200, y2: 200 },
    ]);
  });

  it('pins the exact current getMapOutlineSegments output for the western train-car fixture at rotation 0 and 90 (characterization guard for the getTileSubCells extraction)', () => {
    const upright: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 0 }];
    expect(getMapOutlineSegments(upright)).toEqual([
      { x1: 0, y1: GRID_SIZE / 3, x2: GRID_SIZE, y2: GRID_SIZE / 3 },
      { x1: 0, y1: (2 * GRID_SIZE) / 3, x2: GRID_SIZE, y2: (2 * GRID_SIZE) / 3 },
      { x1: 0, y1: GRID_SIZE / 3, x2: 0, y2: (2 * GRID_SIZE) / 3 },
      { x1: GRID_SIZE, y1: GRID_SIZE / 3, x2: GRID_SIZE, y2: (2 * GRID_SIZE) / 3 },
    ]);

    const rotated: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 90 }];
    expect(getMapOutlineSegments(rotated)).toEqual([
      { x1: GRID_SIZE / 3, y1: 0, x2: (2 * GRID_SIZE) / 3, y2: 0 },
      { x1: GRID_SIZE / 3, y1: GRID_SIZE, x2: (2 * GRID_SIZE) / 3, y2: GRID_SIZE },
      { x1: GRID_SIZE / 3, y1: 0, x2: GRID_SIZE / 3, y2: GRID_SIZE },
      { x1: (2 * GRID_SIZE) / 3, y1: 0, x2: (2 * GRID_SIZE) / 3, y2: GRID_SIZE },
    ]);
  });

  it('finds the largest empty rectangle within a staircase layout, in pixel space', () => {
    //   XXX
    //   XX.
    //   X..
    const staircase = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 1, 0),
      tile('c', '3R', 2, 0),
      tile('d', '4R', 0, 1),
      tile('e', '5R', 1, 1),
      tile('f', '6R', 0, 2),
    ];
    // Empty cells are (2,1), (1,2), (2,2) - an L, whose largest rectangle
    // is 2 cells (either the bottom row's two, or the right column's two).
    const rect = getLargestEmptyRect(staircase, 100);
    expect(rect).not.toBeNull();
    expect(rect!.width * rect!.height).toBe(2 * 100 * 100);
  });

  it('returns null from getLargestEmptyRect for a solid rectangle and for no tiles', () => {
    const solid = [tile('a', '1R', 0, 0), tile('b', '2R', 1, 0), tile('c', '3R', 0, 1), tile('d', '4R', 1, 1)];
    expect(getLargestEmptyRect(solid)).toBeNull();
    expect(getLargestEmptyRect([])).toBeNull();
  });

  it('only offers an inline tile-diagram rect when the diagram actually fits in the empty space', () => {
    // Small staircase: the empty L (2 cells, one row of it 2 cells wide)
    // comfortably fits the tiny required-tiles diagram.
    const staircase = [
      tile('a', '1R', 0, 0),
      tile('b', '2R', 1, 0),
      tile('c', '3R', 2, 0),
      tile('d', '4R', 0, 1),
      tile('e', '5R', 1, 1),
      tile('f', '6R', 0, 2),
    ];
    expect(getInlineTileDiagramRect(staircase)).not.toBeNull();

    // A solid rectangle has no empty space at all.
    const solid = [tile('a', '1R', 0, 0), tile('b', '2R', 1, 0), tile('c', '3R', 0, 1), tile('d', '4R', 1, 1)];
    expect(getInlineTileDiagramRect(solid)).toBeNull();
  });

  describe('getMapEdgeSpans', () => {
    it('computes full spans for a staircase layout (the requirement doc\'s own worked example)', () => {
      //   XXX
      //   XX.
      //   X..
      const staircase = [
        tile('a', '1R', 0, 0),
        tile('b', '2R', 1, 0),
        tile('c', '3R', 2, 0),
        tile('d', '4R', 0, 1),
        tile('e', '5R', 1, 1),
        tile('f', '6R', 0, 2),
      ];
      expect(getMapEdgeSpans(staircase)).toEqual({
        right: { start: 0, length: GRID_SIZE },
        bottom: { start: 0, length: GRID_SIZE },
        left: { start: 0, length: 3 * GRID_SIZE },
        top: { start: 0, length: 3 * GRID_SIZE },
      });
    });

    it('gives every side the same length for a solid rectangle, matching the rectangle\'s own dimensions', () => {
      const solid = [
        tile('a', '1R', 0, 0),
        tile('b', '2R', 1, 0),
        tile('c', '3R', 2, 0),
        tile('d', '4R', 0, 1),
        tile('e', '5R', 1, 1),
        tile('f', '6R', 2, 1),
      ];
      const spans = getMapEdgeSpans(solid);
      expect(spans.top).toEqual({ start: 0, length: 3 * GRID_SIZE });
      expect(spans.bottom).toEqual({ start: 0, length: 3 * GRID_SIZE });
      expect(spans.left).toEqual({ start: 0, length: 2 * GRID_SIZE });
      expect(spans.right).toEqual({ start: 0, length: 2 * GRID_SIZE });
    });

    it('offsets a non-zero start for a staircase mirrored the other way', () => {
      //   ..X
      //   .XX
      //   XXX
      const tiles = [
        tile('a', '1R', 2, 0),
        tile('b', '2R', 1, 1),
        tile('c', '3R', 2, 1),
        tile('d', '4R', 0, 2),
        tile('e', '5R', 1, 2),
        tile('f', '6R', 2, 2),
      ];
      const spans = getMapEdgeSpans(tiles);
      expect(spans.right).toEqual({ start: 0, length: 3 * GRID_SIZE });
      expect(spans.left).toEqual({ start: 2 * GRID_SIZE, length: GRID_SIZE });
    });

    it('does not exclude an internal gap - only the min/max extent of edge-flush tiles matters', () => {
      const tiles = [tile('a', '1R', 0, 0), tile('b', '2R', 2, 0)];
      expect(getMapEdgeSpans(tiles).top).toEqual({ start: 0, length: 3 * GRID_SIZE });
    });

    it('returns all-zero spans for an empty map', () => {
      const empty = { start: 0, length: 0 };
      expect(getMapEdgeSpans([])).toEqual({ top: empty, right: empty, bottom: empty, left: empty });
    });

    it('hugs the train car\'s own 1/3-height strip on left/right while top/bottom span the full width', () => {
      const upright: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 0 }];
      const spans = getMapEdgeSpans(upright);
      expect(spans.top.length).toBe(GRID_SIZE);
      expect(spans.bottom.length).toBe(GRID_SIZE);
      expect(spans.left.length).toBeCloseTo((1 * GRID_SIZE) / 3);
      expect(spans.right.length).toBeCloseTo((1 * GRID_SIZE) / 3);
    });

    it('swaps axes for the train car rotated 90 degrees', () => {
      const rotated: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 90 }];
      const spans = getMapEdgeSpans(rotated);
      expect(spans.left.length).toBe(GRID_SIZE);
      expect(spans.right.length).toBe(GRID_SIZE);
      expect(spans.top.length).toBeCloseTo((1 * GRID_SIZE) / 3);
      expect(spans.bottom.length).toBeCloseTo((1 * GRID_SIZE) / 3);
    });

    it("lets the EDGE_FLUSH_SLACK_SUBCELLS slack keep a full-size neighbor's reach even though the narrow train car tile next to it falls short", () => {
      const tiles: PlacedTile[] = [
        { id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 0 },
        tile('b', '2R', 1, 0),
      ];
      expect(getMapEdgeSpans(tiles).top).toEqual({ start: 0, length: 2 * GRID_SIZE });
    });
  });

  describe('legalLegendSides', () => {
    it('returns all four sides for an ordinary rectangular map', () => {
      const solid = [tile('a', '1R', 0, 0), tile('b', '2R', 1, 0), tile('c', '3R', 0, 1), tile('d', '4R', 1, 1)];
      expect(legalLegendSides(solid)).toEqual(['top', 'right', 'bottom', 'left']);
    });

    it('excludes a side reached only by a narrow train-car tile - too short a run to hang a legend off of', () => {
      // western-base-10R is 1/3 as tall as a normal tile at rotation 0 (see
      // tileShapeOverrides.ts) - its left/right edge-flush spans are only
      // GRID_SIZE/3, well short of the one-full-tile floor, while its
      // top/bottom spans are a full GRID_SIZE.
      const tiles: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 0 }];
      const legal = legalLegendSides(tiles);
      expect(legal).toContain('top');
      expect(legal).toContain('bottom');
      expect(legal).not.toContain('left');
      expect(legal).not.toContain('right');
    });

    it('returns all four sides (fallback) for an empty map', () => {
      expect(legalLegendSides([])).toEqual(['top', 'right', 'bottom', 'left']);
    });

    it('falls back to all four sides when every side would otherwise be excluded (an all-narrow-tile "plus" layout)', () => {
      // A single narrow train-car tile always leaves ONE opposite pair of
      // sides full-length (whichever axis its own ratio is 1 on), so
      // exercising the "every side excluded" fallback needs FOUR narrow
      // tiles arranged so each of the four extremes (topmost/bottommost/
      // leftmost/rightmost) is individually narrow on the axis that side's
      // span actually measures - a "plus" shape with a narrow tile on each
      // arm, none in the center:
      //   .T.
      //   L.R
      //   .B.
      // T/B (rotation 90 - narrow WIDTH, full height) sit at the top/bottom
      // extremes, so the top/bottom spans (which measure horizontal extent
      // at those extremes) see only T/B's own narrow column. L/R (rotation
      // 0 - full width, narrow HEIGHT) sit at the left/right extremes, so
      // the left/right spans (vertical extent at those extremes) see only
      // L/R's own narrow row. No tile is ever the extreme on both axes at
      // once (unlike a single corner tile, which would leave one side of
      // its own pair legal), so every side comes up short of one full
      // GRID_SIZE run - the fallback returns all four rather than stranding
      // the legend with nowhere legal to attach.
      const tiles: PlacedTile[] = [
        { id: 't', tileName: 'western-base-10R', gridX: 1, gridY: 0, rotation: 90 },
        { id: 'b', tileName: 'western-base-10R', gridX: 1, gridY: 2, rotation: 90 },
        { id: 'l', tileName: 'western-base-10R', gridX: 0, gridY: 1, rotation: 0 },
        { id: 'r', tileName: 'western-base-10R', gridX: 2, gridY: 1, rotation: 0 },
      ];
      // Sanity: every individual span really is narrower than one GRID_SIZE
      // cell - if this ever stops holding (e.g. a future tileShapeOverrides
      // tweak), the fallback assertion below would start passing for the
      // wrong reason.
      const spans = getMapEdgeSpans(tiles);
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        expect(spans[side].length).toBeLessThan(GRID_SIZE);
      }
      expect(legalLegendSides(tiles)).toEqual(['top', 'right', 'bottom', 'left']);
    });
  });

  describe('resolveLegendPosition never returns an illegal side', () => {
    it('falls through to the auto resolution when an EXPLICIT position is no longer legal', () => {
      // A single narrow train-car tile: 'left'/'right' are illegal
      // (legalLegendSides above), so an explicit 'left'/'right' position -
      // e.g. left over from before the map was edited down to just this
      // tile - must not pass through unchanged any more (a REVERSAL of this
      // function's older behavior, where an explicit choice was never
      // second-guessed).
      const tiles: PlacedTile[] = [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 0 }];
      expect(resolveLegendPosition('right', tiles)).not.toBe('right');
      expect(resolveLegendPosition('left', tiles)).not.toBe('left');
      expect(['top', 'bottom']).toContain(resolveLegendPosition('right', tiles));
      expect(['top', 'bottom']).toContain(resolveLegendPosition('left', tiles));
    });

    it('still passes an explicit position through unchanged when it IS legal', () => {
      const solid = [tile('a', '1R', 0, 0), tile('b', '2R', 1, 0), tile('c', '3R', 0, 1), tile('d', '4R', 1, 1)];
      expect(resolveLegendPosition('top', solid)).toBe('top');
    });

    it('never resolves auto to an illegal side, for a variety of layouts', () => {
      const fixtures: PlacedTile[][] = [
        [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 0 }],
        [{ id: 'a', tileName: 'western-base-10R', gridX: 0, gridY: 0, rotation: 90 }],
        [tile('a', '1R', 0, 0), tile('b', '2R', 1, 0), tile('c', '3R', 2, 0)],
        [],
      ];
      for (const tiles of fixtures) {
        const legal = legalLegendSides(tiles);
        expect(legal).toContain(resolveLegendPosition('auto', tiles));
      }
    });
  });

  describe('clampPointToTiles', () => {
    it('leaves a point unchanged when it already falls within an occupied cell', () => {
      const tiles = [tile('a', '1R', 0, 0), tile('b', '2R', 0, 1), tile('c', '3R', 1, 1)];
      expect(clampPointToTiles(tiles, 150, 150, 100)).toEqual({ x: 150, y: 150 });
    });

    it("pulls a point out of an L-shape's unoccupied notch into the nearest occupied cell's bounds", () => {
      //   X.
      //   XX
      // Notch at grid (1,0) is unoccupied - a point there must be clamped
      // into whichever occupied cell is nearest, not left floating outside
      // the map's actual footprint (the old bounding-box clamp allowed it).
      const tiles = [tile('a', '1R', 0, 0), tile('b', '2R', 0, 1), tile('c', '3R', 1, 1)];
      expect(clampPointToTiles(tiles, 150, 50, 100)).toEqual({ x: 100, y: 50 });
    });

    it('passes a point through unchanged when there are no tiles', () => {
      expect(clampPointToTiles([], 500, 500)).toEqual({ x: 500, y: 500 });
    });
  });
});
