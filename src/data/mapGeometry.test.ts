import { describe, expect, it } from 'vitest';
import { MAP_WORLD_LIMIT_CELLS, snapGridCoord } from './mapGeometry';

describe('snapGridCoord', () => {
  it('snaps to half cells and allows negative coords', () => {
    expect(snapGridCoord(64)).toBe(0);
    expect(snapGridCoord(-64)).toBe(-1);
    expect(snapGridCoord(64 + 128 * 7)).toBe(7);
    expect(snapGridCoord(64 + 64)).toBe(0.5);
  });
  it('only clamps to the sanity limit', () => {
    expect(snapGridCoord(-1e9)).toBe(-MAP_WORLD_LIMIT_CELLS);
    expect(snapGridCoord(1e9)).toBe(MAP_WORLD_LIMIT_CELLS);
  });
});
