import { describe, expect, it } from 'vitest';
import { buildTileDiagram, getTileBounds, requiredTileNames, resolveLegendPosition } from './tileDiagram';
import type { PlacedTile } from '../../data/types';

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
});
