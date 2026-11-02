import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../../data/mapGeometry';
import type { PlacedTile, PlacedToken } from '../../data/types';
import { buildThumbnailOps } from './thumbnailOps';

const tile = (tileName: string, gridX: number, gridY: number, rotation: PlacedTile['rotation'] = 0): PlacedTile => ({
  id: tileName + gridX + gridY,
  tileName,
  gridX,
  gridY,
  rotation,
});
const token = (tokenName: string, x: number, y: number, order: number): PlacedToken => ({
  id: tokenName + order,
  tokenName,
  x,
  y,
  rotation: 0,
  scale: 1,
  order,
});

describe('buildThumbnailOps', () => {
  it('is null for an empty map', () => {
    expect(buildThumbnailOps({ tiles: [], tokens: [] })).toBeNull();
  });

  it('positions tiles relative to the tile bounds, with rotation', () => {
    const ops = buildThumbnailOps({ tiles: [tile('1R', 1, 2), tile('2V', 2, 2, 90)], tokens: [] })!;
    expect(ops.width).toBe(2 * GRID_SIZE);
    expect(ops.height).toBe(GRID_SIZE);
    expect(ops.tiles[0]).toMatchObject({ cx: GRID_SIZE / 2, cy: GRID_SIZE / 2, w: GRID_SIZE, h: GRID_SIZE, rotation: 0 });
    expect(ops.tiles[1]).toMatchObject({ cx: GRID_SIZE * 1.5, rotation: 90 });
  });

  it('shifts tokens by the bounds origin and orders them', () => {
    const ops = buildThumbnailOps({
      tiles: [tile('1R', 1, 1)],
      tokens: [token('b', 200, 200, 2), token('a', 150, 160, 1)],
    })!;
    expect(ops.tokens.map((t) => t.tokenName)).toEqual(['a', 'b']);
    expect(ops.tokens[0]).toMatchObject({ cx: 150 - GRID_SIZE, cy: 160 - GRID_SIZE });
  });

  it('shrinks narrow train-car tiles', () => {
    const ops = buildThumbnailOps({ tiles: [tile('western-base-10R', 0, 0)], tokens: [] })!;
    expect(ops.tiles[0].h).toBeCloseTo(GRID_SIZE / 3);
  });
});
